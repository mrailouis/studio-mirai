import { test, expect, afterEach } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  scaffold,
  scaffoldJsonSchema,
  scaffoldRequest,
  sheetPrompt,
  mergeCast,
  type Scaffold,
} from "../packages/core/scaffold";
import { Editor } from "../packages/jobs/editor";
import { Characters } from "../packages/jobs/characters";
import { Runner, type Task } from "../packages/jobs/runner";
import { migrate, createProject } from "../packages/core/project";
import sharp from "sharp";
const roots: string[] = [];
afterEach(async () => {
  for (const d of roots.splice(0))
    await rm(d, { recursive: true, force: true });
});
const sample: Scaffold = {
  world: {
    setting: "A rainy coastal town with an old girls' school.",
    era: "Present day",
    rules: ["No supernatural elements"],
    locations: [
      {
        name: "School roof",
        description: "Where Aoi waits",
        look: "water tank, chain-link fence",
      },
    ],
    props: [{ name: "Clear umbrella", description: "Haru's, never returned" }],
  },
  cast: [
    {
      name: "Aoi",
      role: "protagonist",
      age: "15",
      height: "152 cm",
      want: "Return the umbrella",
      need: "Say what she feels",
      flaw: "Waits instead of acting",
      arc: "From waiting to choosing",
      voice: "Quiet, formal; 一人称 私",
      look: "short black bob, navy sailor uniform",
      silhouette: "small frame under a big round umbrella",
      relationships: [{ with: "Haru", relation: "owes him an umbrella" }],
    },
  ],
  issues: [
    {
      severity: "major",
      issue: "No antagonist",
      fix: "Give the weather a deadline",
    },
  ],
  strengths: ["Clear image"],
};
test("scaffold schema, request and sheet prompt", () => {
  expect(scaffold.safeParse(sample).success).toBe(true);
  expect((scaffoldJsonSchema() as { required: string[] }).required).toEqual(
    expect.arrayContaining(["world", "cast", "issues"]),
  );
  expect(scaffoldRequest).toMatch(/first-person pronoun/);
  expect(scaffoldRequest).toMatch(/look-alike silhouettes/);
  const p = sheetPrompt(
    {
      name: "Aoi",
      look: "short black bob",
      silhouette: "big umbrella",
      age: "15",
    },
    "clean shoujo",
  );
  expect(p).toMatch(/turnaround/);
  expect(p).toMatch(/six head-and-shoulders expressions/);
  expect(p).toMatch(/Fully clothed, non-explicit/);
  expect(p).toMatch(/Art style: clean shoujo/);
});
test("merging the cast keeps what the author wrote", () => {
  const existing = [
    {
      id: "a",
      name: "aoi",
      profile: "My own words",
      look: "",
      images: [],
      expressions: [],
      outfits: [],
    },
  ];
  const merged = mergeCast(
    existing,
    [
      ...sample.cast,
      { ...sample.cast[0], name: "Haru", role: "love-interest" },
    ],
    () => "new",
  );
  expect(merged).toHaveLength(2);
  expect(merged[0].profile).toBe("My own words");
  expect(merged[0].look).toBe("short black bob, navy sailor uniform");
  expect((merged[0] as { details?: { flaw?: string } }).details?.flaw).toBe(
    "Waits instead of acting",
  );
  expect(merged[1]).toMatchObject({ id: "new", name: "Haru" });
  // old projects without the new fields still load
  const raw = JSON.parse(
    JSON.stringify(createProject("x", "en", crypto.randomUUID())),
  );
  delete raw.bible.world;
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
  raw.locations = [{ id: "l", name: "Roof", images: [] }];
  const m = migrate(raw);
  expect(m.bible.world).toEqual({ setting: "", era: "", rules: [] });
  expect(m.characters[0].sheets).toEqual([]);
  expect(m.locations[0].description).toBe("");
});
test("scaffold job and reference sheets", async () => {
  const root = await mkdtemp(join(tmpdir(), "scaffold "));
  roots.push(root);
  const runner = new Runner(join(root, "jobs"), () => {});
  await runner.restore();
  const ed = new Editor(join(root, "editor"));
  expect((await ed.thread("settings")).stage).toBe("settings");
  const ask = (async (o: { schema?: object }) =>
    o.schema
      ? { text: "", structured: sample, session: "s2", cost: 0 }
      : {
          text: "Who wants what?",
          structured: undefined,
          session: "s2",
          cost: 0,
        }) as never;
  await ed.chat("settings", "A girl, a roof, rain.", "brief", runner, "", ask);
  await runner.tail;
  await ed.draftScaffold("settings", "brief", runner, "", ask);
  await runner.tail;
  expect(runner.history[0].status).toBe("complete");
  expect(
    scaffold.parse((await ed.thread("settings")).scaffold).cast[0].name,
  ).toBe("Aoi");
  const chars = new Characters(join(root, "characters"));
  let got = "";
  await expect(
    chars.draw(
      { id: "c1", name: "Aoi", look: " " },
      "",
      runner,
      "",
      async () => {},
    ),
  ).rejects.toThrow(/looks/);
  await chars.draw(
    { id: "c1", name: "Aoi", look: "short black bob" },
    "",
    runner,
    "",
    async (sh) => {
      got = sh;
    },
    async (task: Task, _bin, prompt) => {
      expect(prompt).toMatch(/Aoi\. Look: short black bob/);
      await sharp({
        create: { width: 64, height: 32, channels: 3, background: "#fff" },
      })
        .png()
        .toFile(join(task.dir, "out", "image.png"));
    },
  );
  await runner.tail;
  expect(runner.history[0].status).toBe("complete");
  expect((await chars.preview("c1", got)).startsWith("data:image/webp")).toBe(
    true,
  );
});
