import { test, expect, afterEach } from "vitest";
import { mkdtemp, rm, writeFile, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import {
  review,
  plotReviewPrompt,
  nameReviewPrompt,
  routePlan,
  routeRequest,
  plannedPages,
  type Review,
} from "../packages/core/review";
import { reviewPlot, reviewName, reviewPage } from "../packages/jobs/reviews";
import { Runner } from "../packages/jobs/runner";
import { chapterFrom, chapter } from "../packages/core/plan";
import { service } from "../apps/desktop/service";
import { samplePlan } from "./fixtures/plan";
const roots: string[] = [];
afterEach(async () => {
  for (const d of roots.splice(0))
    await rm(d, { recursive: true, force: true });
});
const sample: Review = {
  verdict: "revise",
  scores: { hook: 4, pacing: 6 },
  strengths: ["Clear first image"],
  issues: [
    {
      severity: "major",
      where: "p.1",
      issue: "Hook arrives on page 3",
      fix: "Open on the umbrella",
    },
  ],
  summary: "Fixable.",
};
test("review and route schemas, prompts, page counts", () => {
  expect(review.safeParse(sample).success).toBe(true);
  const plot = plotReviewPrompt({
    chapter: { title: "X" },
    bible: { premise: "P" },
    route: "JUMP SQ (31 pages)",
  });
  expect(plot).toMatch(/pageTurns/);
  expect(plot).toMatch(/one fatal flaw outweighs/);
  expect(plot).not.toMatch(/web search/);
  expect(plot).toMatch(/JUMP SQ \(31 pages\)/);
  const name = nameReviewPrompt({
    page: { number: 1 },
    direction: "rtl",
    hasImage: true,
  });
  expect(name).toMatch(/name\.png/);
  expect(name).toMatch(/right to left/);
  expect(
    nameReviewPrompt({ page: {}, direction: "ltr", hasImage: false }),
  ).toMatch(/no drawing yet/);
  expect(routeRequest).toMatch(/verify true/);
  const t = {
    name: "Award",
    publisher: "P",
    kind: "contest" as const,
    pages: "31-45",
    deadline: "",
    fit: "",
    requirements: "",
    url: "",
    verify: true,
  };
  expect(
    routePlan.safeParse({ targets: [t], recommendation: "", risks: [] })
      .success,
  ).toBe(true);
  expect(plannedPages(t)).toBe(45);
  expect(plannedPages({ ...t, pages: "31" })).toBe(31);
  expect(plannedPages({ ...t, pages: "varies" }, 16)).toBe(16);
  expect(plannedPages(null, 20)).toBe(20);
  expect(plannedPages({ ...t, pages: "15-80" })).toBe(60);
});
test("review jobs: plot without tools, name reads only its image", async () => {
  const root = await mkdtemp(join(tmpdir(), "reviews "));
  roots.push(root);
  const runner = new Runner(join(root, "jobs"), () => {});
  await runner.restore();
  const c = chapterFrom(samplePlan, {
    id: crypto.randomUUID(),
    number: 1,
    structure: "kishotenketsu",
    job: null,
    created: "x",
  });
  const seen: { tools?: string[]; prompt: string; dir: string }[] = [];
  const ask = (async (o: {
    tools?: string[];
    prompt: string;
    task: { dir: string };
  }) => {
    seen.push({ tools: o.tools, prompt: o.prompt, dir: o.task.dir });
    return { text: "", structured: sample, session: null, cost: 0.02 };
  }) as never;
  const stored: Review[] = [];
  await reviewPlot(
    c,
    { premise: "roof" },
    "",
    runner,
    "",
    async (r) => void stored.push(r),
    ask,
  );
  await runner.tail;
  const img = join(root, "name.png");
  await sharp({
    create: { width: 20, height: 28, channels: 3, background: "#fff" },
  })
    .png()
    .toFile(img);
  await reviewName(
    c,
    c.pages[0],
    img,
    "rtl",
    runner,
    "",
    async (r) => void stored.push(r),
    ask,
  );
  await runner.tail;
  expect(runner.history.map((j) => j.status)).toEqual(["complete", "complete"]);
  expect(seen[0].tools).toBeUndefined();
  expect(seen[1].tools).toEqual(["Read"]);
  expect(await readFile(join(seen[1].dir, "name.png"))).toBeTruthy();
  expect(stored.map((r) => (r as { kind?: string }).kind)).toEqual([
    "plot",
    "name",
  ]);
  expect(chapter.safeParse({ ...c, reviews: stored }).success).toBe(true);
  // a finished page: Claude reads a downscaled page.png
  const big = join(root, "page.png");
  await sharp({
    create: { width: 3000, height: 4200, channels: 3, background: "#fff" },
  })
    .png()
    .toFile(big);
  await reviewPage(
    crypto.randomUUID(),
    big,
    { purpose: "x" },
    "rtl",
    "Fineliner starter (hatching)",
    runner,
    "",
    async (r) => void stored.push(r),
    ask,
  );
  await runner.tail;
  expect(seen[2].tools).toEqual(["Read"]);
  expect(seen[2].prompt).toMatch(/page\.png/);
  expect(seen[2].prompt).toMatch(/Fineliner starter/);
  expect((await sharp(join(seen[2].dir, "page.png")).metadata()).width).toBe(
    1600,
  );
  expect((stored[2] as { kind?: string }).kind).toBe("page");
});
test("ネームOK gate: chapter pages can't be drawn until the name is approved", async () => {
  const home = await mkdtemp(join(tmpdir(), "gate "));
  roots.push(home);
  const call = service(home, () => {}, true);
  const s = await call({ type: "create", name: "Gate" });
  const made = await call({
    type: "pageCreate",
    template: "tier-2",
    paper: "jp-b4-commercial",
    title: "",
  });
  const page = made.pages![0];
  const c = chapterFrom(samplePlan, {
    id: crypto.randomUUID(),
    number: 1,
    structure: "free",
    job: null,
    created: "x",
  });
  c.pages[0].layout = page.id;
  const file = join(s.folder!, "project.json");
  const project = JSON.parse(await readFile(file, "utf8"));
  project.series.chapters = [c];
  await writeFile(file, JSON.stringify(project));
  await call({ type: "close" });
  await call({ type: "recent", index: 0 });
  const panel = (page.root as { a: { id: string } }).a.id;
  const req = {
    type: "stageGenerate",
    page: page.id,
    panel,
    stage: "blue",
    parent: null,
    instruction: "",
    marks: [],
    backDerive: false,
  };
  expect((await call(req)).error).toBe("nameGate");
  expect(
    (
      await call({
        type: "nameOk",
        chapter: c.id,
        page: c.pages[0].id,
        ok: true,
      })
    ).error,
  ).toBeUndefined();
  // approved: the request now gets past the gate (it then fails for want of a codex binary, not the gate)
  expect((await call(req)).error).not.toBe("nameGate");
  // let the queued stage job finish (it fails for want of a codex binary) before cleanup
  for (let i = 0; i < 100; i++) {
    const st = await call({ type: "load" });
    if (!st.jobs.some((j) => ["queued", "running"].includes(j.status))) break;
    await new Promise((r) => setTimeout(r, 100));
  }
});
