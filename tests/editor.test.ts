import { test, expect, afterEach } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  editorBrief,
  pitch,
  pitchJsonSchema,
  critiqueRules,
  libraryMerge,
  type Pitch,
} from "../packages/core/editor";
import { Editor, anilist, resetAnilistCache } from "../packages/jobs/editor";
import { Runner } from "../packages/jobs/runner";
const roots: string[] = [];
afterEach(async () => {
  for (const d of roots.splice(0))
    await rm(d, { recursive: true, force: true });
});
export const samplePitch: Pitch = {
  title: "The Umbrella We Never Closed",
  logline:
    "A first-year waits on the roof every rainy day to return an umbrella.",
  format: "one-shot",
  demographic: "shojo",
  genres: ["Romance", "Slice of Life"],
  premise:
    "Aoi waits on the school roof for the senior who lent her an umbrella.",
  hook: "The note inside the umbrella.",
  themes: ["waiting", "first love"],
  tone: "quiet",
  targets: [
    {
      name: "Bessatsu Margaret newcomer award",
      why: "short shojo one-shots",
      pages: "31-45",
    },
  ],
  comparables: [
    {
      title: "Kimi ni Todoke",
      closeness: "shares-elements",
      overlap: "shy heroine",
      differ: "single-day structure",
      url: "https://anilist.co/manga/33378",
    },
  ],
  strengths: ["Clear central image"],
  risks: [
    {
      severity: "major",
      issue: "Passive heroine",
      why: "Waiting isn't a goal readers follow",
      fix: "Give her an active choice by page 8",
    },
    {
      severity: "fatal",
      issue: "No antagonist or obstacle",
      why: "Nothing to overcome",
      fix: "Add a deadline",
    },
  ],
  scores: { originality: 4, hook: 5, marketFit: 5, clarity: 7, feasibility: 8 },
  verdict: "not-ready",
  nextSteps: ["Define the obstacle"],
};
test("editor brief: blunt rules, market search, project context, library", () => {
  const b = editorBrief({
    stage: "concept",
    project: {
      name: "Rain",
      premise: "A girl waits.",
      themes: ["waiting"],
      tone: "quiet",
      style: "",
      cast: [{ name: "Aoi", profile: "shy" }],
    },
    library: [
      {
        id: "anilist-1",
        source: "anilist",
        title: "Kimi ni Todoke",
        year: 2005,
        genres: ["Romance"],
        tags: [],
        popularity: 90000,
        score: 80,
        url: "https://anilist.co/manga/1",
        summary: "",
        via: "Romance",
      },
    ],
    language: "English",
  });
  for (const r of critiqueRules) expect(b).toContain(r);
  expect(b).toMatch(/one fatal flaw outweighs several strengths/);
  expect(b).toMatch(/Reply in English/);
  expect(b).toMatch(/Premise: A girl waits\./);
  expect(b).toMatch(/Kimi ni Todoke \(2005\)/);
  expect(b).toMatch(/commercial magazine or contest submission/);
  expect(pitch.safeParse(samplePitch).success).toBe(true);
  expect((pitchJsonSchema() as { required: string[] }).required).toContain(
    "risks",
  );
  expect(
    libraryMerge(
      [{ ...samplePitch, id: "a" } as never],
      [{ id: "a" } as never, { id: "b" } as never],
    ).length,
  ).toBe(2);
});
test("anilist mapping keeps metadata only and survives errors", async () => {
  const fake = (async (_url: string, init: { body: string }) => {
    const body = JSON.parse(init.body);
    if (body.variables.s === "broken") throw Error("offline");
    return new Response(
      JSON.stringify({
        data: {
          Page: {
            media: [
              {
                id: 7,
                title: {
                  romaji: "Kimi ni Todoke",
                  english: "Kimi ni Todoke: From Me to You",
                  native: "君に届け",
                },
                format: "MANGA",
                startDate: { year: 2005 },
                genres: ["Romance", "Drama"],
                tags: [
                  { name: "School", rank: 90 },
                  { name: "Rare", rank: 20 },
                ],
                popularity: 90000,
                meanScore: 80,
                siteUrl: "https://anilist.co/manga/7",
                description: "<b>Sawako</b> is misunderstood.",
              },
            ],
          },
        },
      }),
    );
  }) as unknown as typeof fetch;
  resetAnilistCache();
  const refs = await anilist(
    { genres: ["Romance"], tags: ["School"], searches: ["broken", "umbrella"] },
    fake,
  );
  // found by tag and by title: one entry, ranked as a named title
  expect(refs).toHaveLength(1);
  expect(refs[0]).toMatchObject({
    id: "anilist-7",
    title: "Kimi ni Todoke: From Me to You",
    native: "君に届け",
    tags: ["School"],
    summary: "Sawako is misunderstood.",
  });
  expect(refs[0].via).toMatch(/tag: School; title: umbrella/);
});
test("editor jobs: chat streams and resumes, pitch and scan land", async () => {
  const root = await mkdtemp(join(tmpdir(), "editor "));
  roots.push(root);
  const events: { partial?: string }[] = [];
  const runner = new Runner(join(root, "jobs"), (j) => events.push(j));
  await runner.restore();
  const ed = new Editor(join(root, "editor"));
  const calls: { resume?: string | null; tools?: string[]; schema?: object }[] =
    [];
  const ask = (async (o: {
    task: { stream?: (t: string) => void };
    resume?: string | null;
    tools?: string[];
    schema?: object;
    onText?: (t: string) => void;
    prompt: string;
  }) => {
    calls.push({ resume: o.resume, tools: o.tools, schema: o.schema });
    o.onText?.("Honestly, ");
    await new Promise((r) => setTimeout(r, 150));
    o.onText?.("Honestly, this is close to Kimi ni Todoke.");
    if (o.schema && o.prompt.startsWith("Draft"))
      return { text: "", structured: samplePitch, session: "s1", cost: 0.1 };
    if (o.schema)
      return {
        text: "",
        structured: { genres: ["Romance"], tags: ["School"], searches: [] },
        session: "s1",
        cost: 0,
      };
    return {
      text: "Honestly, this is close to Kimi ni Todoke.",
      structured: undefined,
      session: "s1",
      cost: 0.05,
    };
  }) as never;
  await ed.chat("concept", "A girl waits on a roof.", "brief", runner, "", ask);
  await runner.tail;
  await ed.chat("concept", "What about a deadline?", "brief", runner, "", ask);
  await runner.tail;
  const t = await ed.thread("concept");
  expect(t.messages.map((m) => m.role)).toEqual([
    "user",
    "editor",
    "user",
    "editor",
  ]);
  expect(t.session).toBe("s1");
  expect(calls[0]).toMatchObject({
    resume: null,
    tools: ["WebSearch", "WebFetch"],
  });
  expect(calls[1].resume).toBe("s1");
  expect(events.some((e) => e.partial?.startsWith("Honestly"))).toBe(true);
  await ed.draftPitch("concept", "brief", runner, "", ask);
  await runner.tail;
  expect((await ed.thread("concept")).pitch?.verdict).toBe("not-ready");
  const fake = (async () =>
    new Response(
      JSON.stringify({
        data: {
          Page: {
            media: [
              {
                id: 1,
                title: { romaji: "X" },
                genres: [],
                tags: [],
                siteUrl: "https://anilist.co/manga/1",
              },
            ],
          },
        },
      }),
    )) as unknown as typeof fetch;
  resetAnilistCache();
  await ed.scan("concept", "brief", runner, "", ask, fake);
  await runner.tail;
  expect((await ed.library()).map((r) => r.id)).toEqual(["anilist-1"]);
  // a retried send doesn't duplicate the author's message
  const before = (await ed.thread("concept")).messages.length;
  await ed.chat("concept", "again", "brief", runner, "", (async () => {
    throw Error("usage limit reached");
  }) as never);
  await runner.tail;
  expect(runner.history[0].reason).toBe("limit");
  await ed.chat("concept", "again", "brief", runner, "", ask);
  await runner.tail;
  expect((await ed.thread("concept")).messages.length).toBe(before + 2);
});
