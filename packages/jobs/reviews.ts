import { join } from "node:path";
import { copyFile, writeFile } from "node:fs/promises";
import {
  review,
  reviewJsonSchema,
  plotReviewPrompt,
  nameReviewPrompt,
  type StoredReview,
} from "../core/review.ts";
import { pageReviewPrompt } from "../core/review.ts";
import type { Chapter, ChapterPage } from "../core/plan.ts";
import type { Runner, Task } from "./runner.ts";
import { runClaude } from "./claude.ts";
type Ask = typeof runClaude;
// Editor reviews: the plot of a chapter, and a single name page (which Claude can see).
export async function reviewPlot(
  c: Chapter,
  bible: unknown,
  route: string,
  runner: Runner,
  bin: string,
  apply: (r: StoredReview) => Promise<void>,
  ask: Ask = runClaude,
) {
  const plain = {
    title: c.title,
    synopsis: c.synopsis,
    structure: c.structure,
    beats: c.beats,
    pages: c.pages.map(({ number, purpose, panels }) => ({
      number,
      purpose,
      panels,
    })),
  };
  await runner.enqueue({
    kind: "chat",
    chapter: c.id,
    label: "plotreview|" + c.id,
    expect: "out/result.json",
    request: { type: "chapterReview", chapter: c.id },
    run: async (task: Task) => {
      const r = await ask({
        task,
        override: bin,
        prompt: plotReviewPrompt({ chapter: plain, bible, route }),
        schema: reviewJsonSchema(),
      });
      const v = review.parse(r.structured);
      await writeFile(
        join(task.dir, "out", "result.json"),
        JSON.stringify(v, null, 2),
      );
      await apply({
        ...v,
        id: crypto.randomUUID(),
        kind: "plot",
        target: null,
        at: new Date().toISOString(),
        cost: r.cost,
      });
    },
  });
}
export async function reviewName(
  c: Chapter,
  cp: ChapterPage,
  image: string | null,
  direction: "rtl" | "ltr",
  runner: Runner,
  bin: string,
  apply: (r: StoredReview) => Promise<void>,
  ask: Ask = runClaude,
) {
  await runner.enqueue({
    kind: "chat",
    chapter: c.id,
    label: "namereview|" + cp.id,
    expect: "out/result.json",
    request: { type: "nameReview", chapter: c.id, page: cp.id },
    run: async (task: Task) => {
      // the image sits in the job folder; Claude may only read files there
      if (image) await copyFile(image, join(task.dir, "name.png"));
      const page = {
        number: cp.number,
        purpose: cp.purpose,
        panels: cp.panels,
      };
      const r = await ask({
        task,
        override: bin,
        prompt: nameReviewPrompt({ page, direction, hasImage: !!image }),
        schema: reviewJsonSchema(),
        tools: image ? ["Read"] : [],
      });
      const v = review.parse(r.structured);
      await writeFile(
        join(task.dir, "out", "result.json"),
        JSON.stringify(v, null, 2),
      );
      await apply({
        ...v,
        id: crypto.randomUUID(),
        kind: "name",
        target: cp.id,
        at: new Date().toISOString(),
        cost: r.cost,
      });
    },
  });
}

/** Review the author's own cleaned page; Claude reads a downscaled copy. */
export async function reviewPage(
  page: string,
  image: string,
  plan: unknown,
  direction: "rtl" | "ltr",
  toolset: string,
  runner: Runner,
  bin: string,
  apply: (r: StoredReview) => Promise<void>,
  ask: Ask = runClaude,
) {
  await runner.enqueue({
    kind: "chat",
    page,
    label: "pagereview|" + page,
    expect: "out/result.json",
    request: { type: "pageReview", page },
    run: async (task: Task) => {
      const sharp = (await import("sharp")).default;
      await sharp(image, { limitInputPixels: 300e6 })
        .resize({ width: 1600, withoutEnlargement: true })
        .png()
        .toFile(join(task.dir, "page.png"));
      const r = await ask({
        task,
        override: bin,
        prompt: pageReviewPrompt({ plan, direction, toolset }),
        schema: reviewJsonSchema(),
        tools: ["Read"],
      });
      const v = review.parse(r.structured);
      await writeFile(
        join(task.dir, "out", "result.json"),
        JSON.stringify(v, null, 2),
      );
      await apply({
        ...v,
        id: crypto.randomUUID(),
        kind: "page",
        target: page,
        at: new Date().toISOString(),
        cost: r.cost,
      });
    },
  });
}
