import { test, expect, afterEach } from "vitest";
import { mkdtemp, rm, writeFile, readFile, readdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import {
  planOutput,
  planJsonSchema,
  planPrompt,
  chapterFrom,
  shotText,
  boardColumn,
  posePresets,
  templateForCount,
  chapter,
  type PlanOutput,
} from "../packages/core/plan";
import { templates, newPage } from "../packages/core/layout";
import { migrate, createProject } from "../packages/core/project";
import { Planning, framesImage, namePrompt } from "../packages/jobs/planning";
import { Runner, type Task } from "../packages/jobs/runner";
const roots: string[] = [];
afterEach(async () => {
  for (const d of roots.splice(0))
    await rm(d, { recursive: true, force: true });
});
export const samplePlan: PlanOutput = {
  title: "Rain on the Roof",
  synopsis: "Aoi waits on the school roof for someone who never comes.",
  beats: [
    {
      part: "ki",
      summary: "Aoi climbs to the roof in the rain.",
      firstPage: 1,
      lastPage: 1,
    },
    { part: "ten", summary: "The door opens.", firstPage: 2, lastPage: 2 },
  ],
  pages: [
    {
      number: 1,
      purpose: "Set the mood",
      panels: [
        {
          size: "large",
          camera: "establishing",
          angle: "high",
          characters: [],
          action: "A school roof in heavy rain at dusk.",
          dialogue: [],
          sfx: ["ザーッ"],
        },
        {
          size: "medium",
          camera: "mid",
          angle: "eye",
          characters: ["Aoi"],
          action: "Aoi holds an umbrella at the railing.",
          dialogue: [{ speaker: "Aoi", text: "Late again." }],
          sfx: [],
        },
      ],
    },
    {
      number: 2,
      purpose: "The reveal",
      panels: [
        {
          size: "splash",
          camera: "close",
          angle: "low",
          characters: ["Aoi"],
          action: "Aoi turns as the door bangs open.",
          dialogue: [],
          sfx: ["バン"],
        },
      ],
    },
  ],
};
const cast = [
  {
    name: "Aoi",
    profile: "A quiet first-year.",
    look: "short black bob, navy sailor uniform",
  },
];
test("plan schema: valid sample, JSON Schema for the CLI, every count has a template", () => {
  expect(planOutput.safeParse(samplePlan).success).toBe(true);
  expect(
    planOutput.safeParse({
      ...samplePlan,
      pages: [{ ...samplePlan.pages[0], panels: [] }],
    }).success,
  ).toBe(false);
  const schema = planJsonSchema() as { type: string; required: string[] };
  expect(schema.type).toBe("object");
  expect(schema.required).toEqual(
    expect.arrayContaining(["title", "beats", "pages"]),
  );
  for (let n = 1; n <= 8; n++)
    expect(templates.find((x) => x.id === templateForCount[n])?.count).toBe(n);
});
test("planner prompt carries premise, cast, structure and page count", () => {
  const p = planPrompt({
    premise: "A girl waits on a roof.",
    themes: ["loneliness"],
    tone: "quiet",
    style: "shoujo",
    cast,
    pages: 16,
    structure: "kishotenketsu",
    number: 2,
    title: "",
    notes: "end on a cliffhanger",
    direction: "rtl",
    previous: [{ number: 1, title: "Start", synopsis: "They meet." }],
    language: "English",
  });
  expect(p).toMatch(/in English\. Use the cast names exactly/);
  expect(p).toMatch(/exactly 16 pages/);
  expect(p).toMatch(/起承転結/);
  expect(p).toMatch(/Aoi: A quiet first-year\. Look: short black bob/);
  expect(p).toMatch(/Chapter 1 Start: They meet\./);
  expect(p).toMatch(/right to left/);
  expect(p).toMatch(/no nudity/);
});
test("chapters renumber pages; shot text carries looks and dialogue", () => {
  const c = chapterFrom(
    { ...samplePlan, pages: [samplePlan.pages[1], samplePlan.pages[0]] },
    {
      id: crypto.randomUUID(),
      number: 1,
      structure: "kishotenketsu",
      job: null,
      created: "x",
    },
  );
  expect(c.pages.map((p) => p.number)).toEqual([1, 2]);
  expect(chapter.safeParse(c).success).toBe(true);
  const text = shotText(samplePlan.pages[0].panels[1], cast);
  expect(text).toMatch(/Aoi \(short black bob/);
  expect(text).toMatch(/Aoi: Late again\./);
});
test("board columns follow the work", () => {
  const c = chapterFrom(samplePlan, {
    id: crypto.randomUUID(),
    number: 1,
    structure: "free",
    job: null,
    created: "x",
  });
  const p = c.pages[0];
  expect(boardColumn(p, null)).toBe("planned");
  expect(boardColumn({ ...p, names: [crypto.randomUUID()] }, null)).toBe(
    "name",
  );
  const laid = { ...p, layout: crypto.randomUUID() };
  expect(boardColumn(laid, { panels: 2, blue: 0, graphite: 0, ink: 0 })).toBe(
    "layout",
  );
  expect(boardColumn(laid, { panels: 2, blue: 2, graphite: 1, ink: 0 })).toBe(
    "graphite",
  );
  expect(boardColumn(laid, { panels: 2, blue: 2, graphite: 2, ink: 2 })).toBe(
    "done",
  );
});
test("old projects still load; pose presets are unique", () => {
  const old = createProject("x", "en", crypto.randomUUID());
  const raw = JSON.parse(JSON.stringify(old));
  delete raw.papers;
  raw.poses = [{ id: "p", name: "P", images: [], tags: [] }];
  raw.characters = [
    {
      id: "c",
      name: "C",
      images: [],
      profile: "",
      expressions: [],
      outfits: [],
    },
  ];
  const m = migrate(raw);
  expect(m.poses[0].text).toBe("");
  expect(m.characters[0].look).toBe("");
  expect(new Set(posePresets.map((x) => x.id)).size).toBe(posePresets.length);
});
test("planning jobs: Claude plan applied, Codex name saved over the frames", async () => {
  const root = await mkdtemp(join(tmpdir(), "plan "));
  roots.push(root);
  const runner = new Runner(join(root, "jobs"), () => {});
  await runner.restore();
  const planning = new Planning(root);
  const view = {
    premise: "roof",
    themes: [],
    tone: "",
    style: "",
    cast,
    direction: "rtl" as const,
    chapters: [],
  };
  let applied: ReturnType<typeof chapterFrom> | null = null;
  let seen = "";
  await planning.plan(
    { number: 1, title: "", pages: 2, structure: "kishotenketsu", notes: "" },
    view,
    runner,
    "",
    async (c) => {
      applied = c;
    },
    async (task: Task, _bin, prompt) => {
      seen = prompt;
      await writeFile(
        join(task.dir, "out", "result.json"),
        JSON.stringify(samplePlan),
      );
      return { value: samplePlan, cost: 0 };
    },
  );
  await runner.tail;
  expect(runner.history[0].status).toBe("complete");
  expect(seen).toMatch(/exactly 2 pages/);
  expect(applied!.pages).toHaveLength(2);
  // a bad plan fails the job with a readable reason
  await planning.plan(
    { number: 2, title: "", pages: 1, structure: "free", notes: "" },
    view,
    runner,
    "",
    async () => {},
    async () => ({ value: { title: "" }, cost: 0 }),
  );
  await runner.tail;
  expect(runner.history[0].status).toBe("failed");
  // name sketch
  const c = applied!;
  const page = newPage(
    templateForCount[c.pages[0].panels.length],
    "jp-b4-commercial",
    "",
    crypto.randomUUID(),
    "x",
  );
  let version = "";
  await planning.name(
    c,
    c.pages[0],
    page,
    view,
    [],
    runner,
    "",
    async (v) => {
      version = v;
    },
    async (task: Task, _bin, prompt, files) => {
      expect(files).toEqual(["inputs/frames.png"]);
      expect(prompt).toMatch(
        /Panel 2 \(medium, mid shot, eye angle\): Aoi holds/,
      );
      await sharp(join(task.dir, "inputs", "frames.png")).toFile(
        join(task.dir, "out", "image.png"),
      );
    },
  );
  await runner.tail;
  expect(runner.history[0].status).toBe("complete");
  expect(await readdir(join(root, "names"))).toEqual([version + ".png"]);
  expect(
    (await planning.namePreview(version)).startsWith("data:image/webp"),
  ).toBe(true);
  const frames = await sharp(
    await framesImage(page, "rtl", [], { w: 400, h: 566 }),
  ).metadata();
  expect([frames.width, frames.height]).toEqual([400, 566]);
  expect(namePrompt(c.pages[1], cast, "rtl", { w: 10, h: 10 })).toMatch(
    /splash/,
  );
  expect(
    JSON.parse(
      await readFile(
        join(
          root,
          "jobs",
          (await readdir(join(root, "jobs"))).sort()[0],
          "request.json",
        ),
        "utf8",
      ),
    ).type,
  ).toBe("chapterPlan");
});
