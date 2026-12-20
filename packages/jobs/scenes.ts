import { join } from "node:path";
import {
  mkdir,
  writeFile,
  readFile,
  readdir,
  copyFile,
  rm,
  rename,
  realpath,
  lstat,
} from "node:fs/promises";
import atomic from "write-file-atomic";
import sharp from "sharp";
import { scene, type Scene, type Mark } from "../core/scene.ts";
import type { Request } from "../core/ipc";
import type { Runner } from "./runner";
import { render } from "./codex.ts";
import { segment } from "../imaging/segment.ts";
type Create = Extract<Request, { type: "sceneCreate" }>;
type Generate = Extract<Request, { type: "sceneGenerate" }>;
export function markup(marks: Mark[], w: number, h: number) {
  return Buffer.from(
    '<svg xmlns="http://www.w3.org/2000/svg" width="' +
      w +
      '" height="' +
      h +
      '">' +
      marks
        .map((m, i) => {
          const pts = m.points.map(([x, y]) => [x * w, y * h]),
            [x, y] = pts[0],
            [u, v] = pts.at(-1)!;
          const stroke =
            ' stroke="#eb2643" stroke-width="' +
            (m.tool === "brush" ? w * 0.016 : Math.max(3, w / 250)) +
            '"';
          const shape =
            m.tool === "box"
              ? '<rect fill="none" x="' +
                Math.min(x, u) +
                '" y="' +
                Math.min(y, v) +
                '" width="' +
                Math.abs(u - x) +
                '" height="' +
                Math.abs(v - y) +
                '"' +
                stroke +
                "/>"
              : m.tool === "pin"
                ? ""
                : '<polyline fill="none" points="' +
                  (m.tool === "lasso" ? [...pts, pts[0]] : pts)
                    .map((p) => p.join(","))
                    .join(" ") +
                  '"' +
                  stroke +
                  "/>";
          const r = Math.max(12, w / 45);
          return (
            shape +
            '<circle cx="' +
            x +
            '" cy="' +
            y +
            '" r="' +
            r +
            '" fill="#bf1933"/><text text-anchor="middle" x="' +
            x +
            '" y="' +
            (y + r * 0.4) +
            '" font-size="' +
            r * 1.3 +
            '" fill="white">' +
            (i + 1) +
            "</text>"
          );
        })
        .join("") +
      "</svg>",
  );
}
export class Scenes {
  all: Scene[] = [];
  constructor(
    private root: string,
    private model: string,
  ) {}
  async restore() {
    await mkdir(this.root, { recursive: true });
    if ((await lstat(this.root)).isSymbolicLink()) throw Error();
    for (const e of await readdir(this.root, { withFileTypes: true })) {
      if (e.isDirectory() && /^[0-9a-f-]{36}$/i.test(e.name)) {
        const obj = scene.parse(
          JSON.parse(
            await readFile(await this.safe(e.name, "scene.json"), "utf8"),
          ),
        );
        if (obj.id !== e.name) throw Error();
        this.all.push(obj);
      }
    }
  }
  private async safe(...parts: string[]) {
    const file = join(this.root, ...parts);
    if ((await realpath(file)) !== join(await realpath(this.root), ...parts))
      throw Error("Invalid asset path");
    return file;
  }
  async create(r: Create) {
    const id = crypto.randomUUID(),
      tmp = join(this.root, ".import-" + id);
    await mkdir(tmp);
    try {
      for (const d of ["inputs", "versions", "annotations"])
        await mkdir(join(tmp, d));
      async function save(uri: string) {
        const id = crypto.randomUUID(),
          bytes = Buffer.from(uri.slice(uri.indexOf(",") + 1), "base64");
        const source = sharp(bytes, { limitInputPixels: 50e6 });
        if (
          !["jpeg", "webp", "png"].includes(
            (await source.metadata()).format || "",
          )
        )
          throw Error("Invalid image");
        await source
          .rotate()
          .png()
          .toFile(join(tmp, "inputs", id + ".png"));
        return id;
      }
      const refs: string[] = [];
      for (const image of r.subject) refs.push(await save(image));
      const value: Scene = {
        id,
        title: r.title,
        notes: r.notes,
        refs,
        background: r.background ? await save(r.background) : undefined,
        who: r.who,
        consentAt: r.consent ? new Date().toISOString() : null,
        likeness: r.likeness,
        approved: null,
        versions: [],
      };
      await writeFile(join(tmp, "scene.json"), JSON.stringify(value, null, 2));
      await rename(tmp, join(this.root, id));
      this.all.unshift(value);
    } finally {
      await rm(tmp, { recursive: true, force: true });
    }
  }
  get(id: string) {
    const value = this.all.find((s) => s.id === id);
    if (!value) throw Error("Unknown scene");
    return value;
  }
  async update(value: Scene) {
    await atomic(
      await this.safe(value.id, "scene.json"),
      JSON.stringify(value, null, 2),
    );
    this.all[this.all.findIndex((s) => s.id === value.id)] = value;
  }
  async asset(s: Scene, id: string) {
    const sub =
      s.refs.includes(id) || s.background === id
        ? "inputs"
        : s.versions.some((v) => v.id === id)
          ? "versions"
          : null;
    if (!sub) throw Error("Unknown image");
    return this.safe(s.id, sub, id + ".png");
  }
  async preview(sceneId: string, asset: string, mask = false) {
    const path = await this.asset(this.get(sceneId), asset);
    const bytes = mask
      ? await segment(path, this.model)
      : await sharp(path)
          .resize({
            width: 1500,
            height: 1500,
            fit: "inside",
            withoutEnlargement: true,
          })
          .webp({ quality: 88 })
          .toBuffer();
    return (
      "data:image/" +
      (mask ? "png" : "webp") +
      ";base64," +
      bytes.toString("base64")
    );
  }
  async generate(r: Generate, runner: Runner, bin: string) {
    const s = this.get(r.scene);
    if (s.who !== "none" && !s.consentAt) throw Error("Consent required");
    if (r.parent && !s.versions.some((v) => v.id === r.parent))
      throw Error("Invalid parent");
    await runner.enqueue({
      scene: s.id,
      request: r,
      run: async (task) => {
        const { dir } = task;
        const files: string[] = [];
        async function attach(src: string, name: string) {
          const rel = "inputs/" + name + ".png";
          await copyFile(src, join(dir, rel));
          files.push(rel);
        }
        if (r.parent) await attach(await this.asset(s, r.parent), "edit-base");
        for (const [i, id] of s.refs.entries())
          await attach(await this.asset(s, id), "subject-" + (i + 1));
        if (s.background)
          await attach(await this.asset(s, s.background), "background");
        if (r.marks.length) {
          const base = await this.asset(s, r.parent || s.refs[0]),
            { width, height } = await sharp(base).metadata();
          await sharp(base)
            .composite([{ input: markup(r.marks, width!, height!) }])
            .png()
            .toFile(join(dir, "inputs", "annotations.png"));
          files.push("inputs/annotations.png");
        }
        const prompt = [
          "Use the image generation tool to produce exactly one finished photographic scene. Save it to out/generated.png. Never substitute a copy of the input. If generation fails, report the reason.",
          r.parent
            ? "Edit edit-base.png. Preserve the composition and all unrequested details."
            : "Composite the subject into the supplied or described setting. Match perspective, scale, light direction, colour temperature, grain and contact shadows.",
          s.who === "none"
            ? "Use the reference subject."
            : s.likeness
              ? "Keep the consenting adult recognisable."
              : "Use pose, build and clothes only. Invent a fictional face.",
          "Keep the scene non-nude and free of explicit sexual activity.",
          "Scene brief: " + s.notes,
          "Requested change or composition: " + r.instruction,
          ...r.marks.map((m, i) => "Region " + (i + 1) + ": " + m.note),
          "Do not reproduce annotation marks.",
        ]
          .filter(Boolean)
          .join("\n");
        await task.report(10);
        await render(task, bin, prompt, files);
        task.signal.throwIfAborted();
        const id = crypto.randomUUID(),
          ver = await this.safe(s.id, "versions"),
          ann = await this.safe(s.id, "annotations");
        await copyFile(
          join(dir, "out", "image.png"),
          join(ver, id + ".png"),
          1,
        );
        await writeFile(join(ann, id + ".json"), JSON.stringify(r.marks), {
          flag: "wx",
        });
        const current = this.get(s.id);
        await this.update({
          ...current,
          versions: [
            ...current.versions,
            {
              id,
              parent: r.parent,
              job: task.id,
              instruction: r.instruction,
              marks: r.marks,
              star: false,
              created: new Date().toISOString(),
            },
          ],
        });
      },
    });
  }
}
