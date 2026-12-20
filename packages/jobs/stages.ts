import { join } from "node:path";
import {
  mkdir,
  readFile,
  writeFile,
  copyFile,
  lstat,
  rm,
} from "node:fs/promises";
import atomic from "write-file-atomic";
import sharp from "sharp";
import {
  stageStore,
  emptyTrack,
  stagePrompt,
  generationSize,
  previousStage,
  DRIFT_LIMIT,
  type StageStore,
  type StageRequest,
  type StageName,
  type StageVersion,
} from "../core/stages.ts";
import { layout, bbox, type Page } from "../core/layout.ts";
import type { Paper } from "../core/paper.ts";
import type { Profile } from "../core/materials.ts";
import type { Runner, Task } from "./runner.ts";
import type { Scenes } from "./scenes.ts";
import { markup } from "./scenes.ts";
import { render } from "./codex.ts";
import { align, warp, coversCanvas } from "../imaging/align.ts";
import * as derive from "../imaging/derive.ts";
import type { ArtStyle } from "../core/style.ts";
export type Context = {
  page: Page;
  direction: "rtl" | "ltr";
  papers: Paper[];
  profile: Profile | null;
  scenes: Scenes;
  runner: Runner;
  bin: string;
  // swap in a fake renderer for tests
  draw?: typeof render;
  poses?: { id: string; text: string }[];
  art?: ArtStyle;
};
// pages/<page>/stages.json plus pages/<page>/stages/<version>.png
export class Stages {
  private cache = new Map<string, StageStore>();
  constructor(private root: string) {}
  private dir(page: string) {
    if (!/^[0-9a-f-]{36}$/i.test(page)) throw Error("Invalid page");
    return join(this.root, page);
  }
  async load(page: string): Promise<StageStore> {
    const hit = this.cache.get(page);
    if (hit) return hit;
    const file = join(this.dir(page), "stages.json");
    const value = (await lstat(file).catch(() => null))
      ? stageStore.parse(JSON.parse(await readFile(file, "utf8")))
      : { page, panels: {} };
    this.cache.set(page, value);
    return value;
  }
  private async save(value: StageStore) {
    await mkdir(join(this.dir(value.page), "stages"), { recursive: true });
    await atomic(
      join(this.dir(value.page), "stages.json"),
      JSON.stringify(value, null, 2),
    );
    this.cache.set(value.page, value);
  }
  async remove(page: string) {
    this.cache.delete(page);
    await rm(this.dir(page), { recursive: true, force: true });
  }
  image(page: string, version: string) {
    if (!/^[0-9a-f-]{36}$/i.test(version)) throw Error("Invalid version");
    return join(this.dir(page), "stages", version + ".png");
  }
  /** The version a later stage builds on: the approved one, else the newest. */
  async current(page: string, panel: string, stage: StageName) {
    const t = (await this.load(page)).panels[panel]?.[stage];
    if (!t) return null;
    return (
      t.versions.find((v) => v.id === t.approved) ?? t.versions.at(-1) ?? null
    );
  }
  async approve(
    page: string,
    panel: string,
    stage: StageName,
    version: string,
  ) {
    const store = structuredClone(await this.load(page));
    const t = store.panels[panel]?.[stage];
    if (!t?.versions.some((v) => v.id === version))
      throw Error("Unknown version");
    t.approved = version;
    await this.save(store);
  }
  async preview(page: string, version: string, width = 1200) {
    const bytes = await sharp(this.image(page, version))
      .resize({ width, withoutEnlargement: true })
      .webp({ quality: 90 })
      .toBuffer();
    return "data:image/webp;base64," + bytes.toString("base64");
  }
  private async add(
    page: string,
    panel: string,
    stage: StageName,
    v: StageVersion,
    bytes: Buffer,
    approve = false,
  ) {
    await mkdir(join(this.dir(page), "stages"), { recursive: true });
    await writeFile(this.image(page, v.id), bytes, { flag: "wx" });
    const store = structuredClone(await this.load(page));
    const p = (store.panels[panel] ??= {
      blue: emptyTrack(),
      graphite: emptyTrack(),
      ink: emptyTrack(),
    });
    p[stage].versions.push(v);
    if (approve || !p[stage].approved) p[stage].approved = v.id;
    await this.save(store);
  }
  async generate(r: StageRequest, c: Context) {
    const L = layout(c.page, c.direction, c.papers);
    const panel = L.panels.find((p) => p.id === r.panel);
    if (!panel) throw Error("Unknown panel");
    const box = bbox(panel.poly);
    const size = generationSize(box.w, box.h);
    const a = c.page.assign[r.panel];
    const people: string[] = [];
    let reference: string | null = null;
    if (a?.kind === "scene") {
      const sc = c.scenes.get(a.scene);
      if (sc.who !== "none") {
        if (!sc.consentAt) throw Error("Consent required");
        people.push(
          sc.likeness
            ? "Keep the consenting adult recognisable; stylise the drawing, not the identity."
            : "Use pose, build and clothes only. Invent a fictional face.",
        );
      }
      reference = await c.scenes.asset(sc, a.version);
    }
    const prevName = r.backDerive ? null : previousStage(r.stage);
    const prev = prevName
      ? await this.current(r.page, r.panel, prevName)
      : null;
    if (prevName && !prev) throw Error("Previous stage missing");
    const parent = r.parent
      ? (await this.load(r.page)).panels[r.panel]?.[r.stage].versions.find(
          (v) => v.id === r.parent,
        )
      : null;
    if (r.parent && !parent) throw Error("Invalid parent");
    await c.runner.enqueue({
      page: r.page,
      label: r.stage + "|" + r.panel,
      request: r,
      run: async (task: Task) => {
        const files: string[] = [];
        const attach = async (src: string | Buffer, name: string) => {
          const rel = "inputs/" + name + ".png";
          if (typeof src === "string") await copyFile(src, join(task.dir, rel));
          else await writeFile(join(task.dir, rel), src);
          files.push(rel);
        };
        if (parent) await attach(this.image(r.page, parent.id), "edit-base");
        if (prev) await attach(this.image(r.page, prev.id), "previous");
        if (reference && a?.kind === "scene")
          await attach(await crop(reference, size, a), "reference");
        if (r.marks.length) {
          const base = parent
            ? this.image(r.page, parent.id)
            : prev
              ? this.image(r.page, prev.id)
              : null;
          if (base)
            await attach(
              await sharp(base)
                .resize(size.w, size.h, { fit: "fill" })
                .composite([{ input: markup(r.marks, size.w, size.h) }])
                .png()
                .toBuffer(),
              "annotations",
            );
        }
        const prompt = stagePrompt({
          stage: r.stage,
          size,
          assignment: a,
          people,
          profile: c.profile,
          instruction: r.instruction,
          marks: r.marks,
          edit: !!parent,
          backDerive: r.backDerive,
          hasPrevious: !!prev,
          art: c.art,
          poseText:
            a?.kind === "pose"
              ? c.poses?.find((p) => p.id === a.pose)?.text
              : undefined,
        });
        await task.report(5);
        const draw = c.draw ?? render;
        const once = async () => {
          await draw(task, c.bin, prompt, files);
          task.signal.throwIfAborted();
          const raw = await readFile(join(task.dir, "out", "image.png"));
          const out =
            r.stage === "blue"
              ? await derive.blue(raw, size.w, size.h)
              : r.stage === "graphite"
                ? await derive.graphite(raw, size.w, size.h)
                : await derive.ink(
                    raw,
                    size.w,
                    size.h,
                    c.profile?.shading ?? null,
                  );
          if (!prev) return { out, drift: null as number | null };
          const ref = await readFile(this.image(r.page, prev.id));
          const { fit, drift } = await align(ref, out, size.w / size.h);
          if (!coversCanvas(fit)) {
            const unwarped = await align(ref, out, size.w / size.h, false);
            return { out, drift: unwarped.drift };
          }
          return { out: await warp(out, size.w, size.h, fit), drift };
        };
        let best = await once();
        // One automatic retry when the stage drifted off the one below.
        if (best.drift !== null && best.drift > DRIFT_LIMIT) {
          await task.report(55);
          await rm(join(task.dir, "out", "image.png"), { force: true });
          const second = await once().catch(() => null);
          if (second && second.drift !== null && second.drift < best.drift)
            best = second;
        }
        await writeFile(join(task.dir, "out", "image.png"), best.out);
        await writeFile(
          join(task.dir, "drift.json"),
          JSON.stringify({ drift: best.drift }),
        );
        const now = new Date().toISOString();
        const v: StageVersion = {
          id: crypto.randomUUID(),
          parent: r.parent,
          job: task.id,
          instruction: r.instruction,
          marks: r.marks,
          created: now,
          drift:
            best.drift === null ? null : Math.round(best.drift * 100) / 100,
          source: prev?.id ?? null,
          derived: false,
        };
        await this.add(r.page, r.panel, r.stage, v, best.out, true);
        if (r.backDerive && r.stage === "ink") {
          const { pencil, blue } = await derive.fromInk(
            best.out,
            size.w,
            size.h,
          );
          const made = (source: string): StageVersion => ({
            ...v,
            id: crypto.randomUUID(),
            parent: null,
            job: null,
            instruction: "",
            marks: [],
            drift: 0,
            source,
            derived: true,
          });
          const g = made(v.id);
          await this.add(r.page, r.panel, "graphite", g, pencil, true);
          await this.add(r.page, r.panel, "blue", made(g.id), blue, true);
        }
      },
    });
  }
}
/** Crop a scene image to the panel's aspect around the assignment's centre and zoom. */
export async function crop(
  path: string,
  size: { w: number; h: number },
  a: { x: number; y: number; zoom: number },
) {
  const meta = await sharp(path).metadata();
  const W = meta.width!,
    H = meta.height!,
    aspect = size.w / size.h;
  let cw = W,
    ch = W / aspect;
  if (ch > H) {
    ch = H;
    cw = H * aspect;
  }
  // Same maths as the editor: cover the panel, then a zoomed window centred at (x, y) of that.
  const x0 = (W - cw) / 2,
    y0 = (H - ch) / 2,
    ww = cw / a.zoom,
    wh = ch / a.zoom;
  const left = x0 + Math.max(0, Math.min(cw - ww, a.x * cw - ww / 2)),
    top = y0 + Math.max(0, Math.min(ch - wh, a.y * ch - wh / 2));
  cw = ww;
  ch = wh;
  return sharp(path)
    .extract({
      left: Math.round(left),
      top: Math.round(top),
      width: Math.round(cw),
      height: Math.round(ch),
    })
    .resize(size.w, size.h, { fit: "fill" })
    .png()
    .toBuffer();
}
/** Panel images for printing a stage, at print resolution where it matters. */
export async function printImages(
  stages: Stages,
  page: Page,
  direction: "rtl" | "ltr",
  papers: Paper[],
  stage: "blue" | "graphite" | "ink" | "transfer",
  shading: Profile["shading"] | null,
) {
  const out: Record<string, Uint8Array> = {};
  for (const panel of layout(page, direction, papers).panels) {
    const order: StageName[] =
      stage === "transfer" ? ["ink", "graphite", "blue"] : [stage];
    let v: StageVersion | null = null;
    for (const s of order)
      if ((v = await stages.current(page.id, panel.id, s))) break;
    if (!v) continue;
    const b = bbox(panel.poly);
    const file = await readFile(stages.image(page.id, v.id));
    if (stage === "ink") {
      const px = printSizeMm(b.w, b.h, 600);
      out[panel.id] = await derive.upscale(
        file,
        px.w,
        px.h,
        shading === "hatching" || shading === "none" || !shading,
      );
    } else if (stage === "transfer") {
      const m = await sharp(file).metadata();
      out[panel.id] = await derive.transfer(file, m.width!, m.height!);
    } else out[panel.id] = file;
  }
  return out;
}
const printSizeMm = (w: number, h: number, dpi: number) => ({
  w: Math.round((w / 25.4) * dpi),
  h: Math.round((h / 25.4) * dpi),
});
