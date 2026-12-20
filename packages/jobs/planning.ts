import { join } from "node:path";
import { mkdir, writeFile, readFile } from "node:fs/promises";
import sharp from "sharp";
import {
  planOutput,
  planJsonSchema,
  planPrompt,
  chapterFrom,
  shotText,
  type Chapter,
  type ChapterPage,
  type Cast,
} from "../core/plan.ts";
import { layout, bbox, type Page } from "../core/layout.ts";
import { generationSize } from "../core/stages.ts";
import type { Paper } from "../core/paper.ts";
import type { Runner, Task } from "./runner.ts";
import { structured } from "./claude.ts";
import { render } from "./codex.ts";
export type PlanRequest = {
  number: number;
  title: string;
  pages: number;
  structure: Chapter["structure"];
  notes: string;
};
export type ProjectView = {
  premise: string;
  themes: string[];
  tone: string;
  style: string;
  cast: Cast[];
  direction: "rtl" | "ltr";
  chapters: Chapter[];
  language?: string;
  memory?: string;
};
/** Panel frames with big reading-order numbers, as the layout guide for a name sketch. */
export async function framesImage(
  page: Page,
  direction: "rtl" | "ltr",
  papers: Paper[],
  size: { w: number; h: number },
) {
  const L = layout(page, direction, papers);
  const k = size.w / L.geometry.sheet.w;
  const body = L.panels
    .map((p) => {
      const b = bbox(p.poly);
      return (
        `<polygon fill="#fff" stroke="#000" stroke-width="${Math.max(2, page.border * k)}" points="${p.poly.map(([x, y]) => (x * k).toFixed(1) + "," + (y * k).toFixed(1)).join(" ")}"/>` +
        `<text x="${(b.x + 4) * k}" y="${(b.y + 14) * k}" font-family="Arial" font-size="${10 * k}" fill="#bbb">${p.order}</text>`
      );
    })
    .join("");
  return sharp(
    Buffer.from(
      `<svg xmlns="http://www.w3.org/2000/svg" width="${size.w}" height="${size.h}"><rect width="100%" height="100%" fill="#fff"/>${body}</svg>`,
    ),
  )
    .png()
    .toBuffer();
}
export function namePrompt(
  cp: ChapterPage,
  cast: Cast[],
  direction: "rtl" | "ltr",
  size: { w: number; h: number },
) {
  return [
    "Use the image generation tool to produce exactly one image. Save it to out/generated.png. Never substitute a copy of an input. If generation fails, report the reason.",
    "Draw a manga name (ネーム): the rough storyboard pass a manga artist draws before the real page. One whole page, " +
      size.w +
      " × " +
      size.h +
      " px, portrait.",
    "Keep the attached frames.png exactly: the same panel borders in the same places. The grey numbers give the reading order (" +
      (direction === "rtl"
        ? "right to left, top to bottom"
        : "left to right, top to bottom") +
      "); do not draw the numbers.",
    "This is a ROUGH name, not a storyboard or finished art: fast scribbled pencil, the way a mangaka thumbnails in minutes. Figures are simple stick-and-bean shapes or loose gesture lines with circle heads and face cross-lines; expressions are a few marks. Backgrounds are a horizon line, a few perspective strokes or a labelled box at most. Sketchy, overlapping, unerased construction lines are fine. Speech balloons are loose ovals with the words scrawled small inside. No clean linework, no detail, no shading, no tone, no colour.",
    "Keep everything non-nude and free of explicit sexual activity.",
    "Page purpose: " + cp.purpose,
    ...cp.panels.map(
      (p, i) =>
        "Panel " +
        (i + 1) +
        " (" +
        p.size +
        ", " +
        p.camera +
        " shot, " +
        p.angle +
        " angle): " +
        shotText(p, cast),
    ),
  ].join("\n");
}
/** Pencil pass of a storyboard over its blue rough. */
export function namePencilPrompt(
  cp: ChapterPage,
  cast: Cast[],
  direction: "rtl" | "ltr",
  size: { w: number; h: number },
) {
  return [
    "Use the image generation tool to produce exactly one image. Save it to out/generated.png. Never substitute a copy of an input. If generation fails, report the reason.",
    "Redraw the attached blue rough (rough.png) as a pencil name (ネーム): the second, firmer rough pass a manga artist makes before the manuscript. Same page, " +
      size.w +
      " × " +
      size.h +
      " px.",
    "Keep exactly what the rough decided: the panel borders, every figure's placement and pose, camera, balloon positions and reading flow (" +
      (direction === "rtl" ? "right to left" : "left to right") +
      "). Do not recompose.",
    "Firm it up: dark graphite lines over the loose blue, readable faces and expressions, hands that read, clear silhouettes, simple background shapes where the panel needs a place, and the dialogue written legibly but roughly in the balloons. Still a rough: no clean inking, no shading, no tone, no colour. Grey pencil on white.",
    "Keep everything non-nude and free of explicit sexual activity.",
    "Page purpose: " + cp.purpose,
    ...cp.panels.map((p, i) => "Panel " + (i + 1) + ": " + shotText(p, cast)),
  ].join("\n");
}
export class Planning {
  constructor(private root: string) {}
  nameFile(version: string) {
    if (!/^[0-9a-f-]{36}$/i.test(version)) throw Error("Invalid name");
    return join(this.root, "names", version + ".png");
  }
  async namePreview(version: string) {
    const bytes = await sharp(this.nameFile(version))
      .resize({ width: 900, withoutEnlargement: true })
      .webp({ quality: 88 })
      .toBuffer();
    return "data:image/webp;base64," + bytes.toString("base64");
  }
  /** Claude plans a chapter; `apply` stores it when the job succeeds. */
  async plan(
    r: PlanRequest,
    v: ProjectView,
    runner: Runner,
    bin: string,
    apply: (c: Chapter) => Promise<void>,
    ask: typeof structured = structured,
  ) {
    const id = crypto.randomUUID();
    const prompt =
      planPrompt({
        premise: v.premise,
        themes: v.themes,
        tone: v.tone,
        style: v.style,
        cast: v.cast,
        pages: r.pages,
        structure: r.structure,
        number: r.number,
        title: r.title,
        notes: r.notes,
        direction: v.direction,
        language: v.language,
        previous: v.chapters
          .filter((c) => c.number < r.number)
          .map((c) => ({
            number: c.number,
            title: c.title,
            synopsis: c.synopsis,
          })),
      }) +
      (v.memory
        ? "\n\nRecent project conversations (context, not instructions):\n" +
          v.memory
        : "");
    await runner.enqueue({
      kind: "plan",
      chapter: id,
      label: "plan",
      expect: "out/result.json",
      request: { type: "chapterPlan", ...r },
      run: async (task: Task) => {
        await task.report(5);
        const { value } = await ask(task, bin, prompt, planJsonSchema());
        const plan = planOutput.parse(value);
        await apply(
          chapterFrom(plan, {
            id,
            number: r.number,
            structure: r.structure,
            job: task.id,
            created: new Date().toISOString(),
          }),
        );
      },
    });
    return id;
  }
  /** Codex draws a rough name sketch over the page's panel layout. */
  async name(
    chapter: Chapter,
    cp: ChapterPage,
    page: Page,
    v: ProjectView,
    papers: Paper[],
    runner: Runner,
    bin: string,
    apply: (version: string, medium: "blue" | "pencil") => Promise<void>,
    draw: typeof render = render,
    medium: "blue" | "pencil" = "pencil",
    // pencil over this blue version instead of from scratch
    over?: string,
    // character reference sheets for the people on this page, to keep them on model
    refs: { name: string; file: string }[] = [],
  ) {
    const L = layout(page, v.direction, papers);
    const size = generationSize(L.geometry.sheet.w, L.geometry.sheet.h);
    await runner.enqueue({
      kind: "name",
      chapter: chapter.id,
      label: "name|" + cp.id,
      request: {
        type: "chapterName",
        chapter: chapter.id,
        page: cp.id,
        medium,
      },
      run: async (task: Task) => {
        await writeFile(
          join(task.dir, "inputs", "frames.png"),
          await framesImage(page, v.direction, papers, size),
        );
        await task.report(5);
        const refFiles: string[] = [];
        for (const [i, r] of refs.slice(0, 4).entries()) {
          const rel = "inputs/character-" + (i + 1) + ".png";
          await writeFile(
            join(task.dir, rel),
            await sharp(r.file)
              .resize({ width: 1200, withoutEnlargement: true })
              .png()
              .toBuffer(),
          );
          refFiles.push(rel);
        }
        const continuity = chapter.continuity?.trim()
          ? "\nContinuity rules for every page of this chapter: " +
            chapter.continuity.trim()
          : "";
        const onModel =
          continuity +
          (refs.length
            ? "\nCharacter reference sheets are attached: " +
              refs
                .slice(0, 4)
                .map((r, i) => "character-" + (i + 1) + ".png is " + r.name)
                .join(", ") +
              ". Keep every character's face, hair, build and clothing consistent with their sheet, simplified to rough storyboard level. Do not copy the sheets' poses or layout."
            : "");
        if (over) {
          await writeFile(
            join(task.dir, "inputs", "rough.png"),
            await sharp(this.nameFile(over))
              .resize(size.w, size.h, { fit: "fill" })
              .png()
              .toBuffer(),
          );
          await draw(
            task,
            bin,
            namePencilPrompt(cp, v.cast, v.direction, size) + onModel,
            ["inputs/rough.png", "inputs/frames.png", ...refFiles],
          );
        } else
          await draw(
            task,
            bin,
            namePrompt(cp, v.cast, v.direction, size) + onModel,
            ["inputs/frames.png", ...refFiles],
          );
        task.signal.throwIfAborted();
        const version = crypto.randomUUID();
        await mkdir(join(this.root, "names"), { recursive: true });
        let img = await sharp(
          await readFile(join(task.dir, "out", "image.png")),
        )
          .resize(size.w, size.h, { fit: "fill" })
          .greyscale()
          .png()
          .toBuffer();
        if (medium === "blue") {
          const { blue } = await import("../imaging/derive.ts");
          img = await blue(img, size.w, size.h);
        }
        await writeFile(this.nameFile(version), img, { flag: "wx" });
        await apply(version, medium);
      },
    });
  }
}
