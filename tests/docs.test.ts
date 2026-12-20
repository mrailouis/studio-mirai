import { describe, expect, it } from "vitest";
import {
  generatedDocs,
  docBlocks,
  toMarkdown,
  notesContext,
  slug,
  type DocInput,
} from "../packages/core/docs.ts";
const input: DocInput = {
  name: "Rain",
  bible: {
    premise: "Aoi waits.",
    themes: ["waiting"],
    tone: "quiet",
    style: "",
    world: { setting: "Coastal town", era: "Now", rules: ["No magic"] },
    art: { detail: "detailed" },
  },
  characters: [
    {
      id: "c1",
      name: "Aoi / 葵",
      profile: "lead",
      look: "bob",
      details: { want: "the umbrella back" },
      expressions: [],
      outfits: [],
      sheets: ["s1"],
    },
  ],
  locations: [{ name: "Roof", description: "Where she waits" }],
  props: [],
  route: { name: "Newcomer Award", pages: "31-45" },
  chapters: [
    {
      number: 1,
      title: "Roof",
      synopsis: "She waits.",
      beats: [{ part: "ki", summary: "Climbs", firstPage: 1, lastPage: 1 }],
      pages: [
        {
          number: 1,
          purpose: "Mood",
          nameOk: true,
          panels: [
            {
              action: "Rain",
              dialogue: [{ speaker: "Aoi", text: "遅い" }],
              sfx: ["ザー"],
            },
          ],
        },
      ],
      reviews: [
        { kind: "plot", verdict: "revise", summary: "Hook late", issues: [] },
      ],
    },
  ],
  threads: [
    {
      id: "concept",
      messages: [{ role: "user", text: "idea", at: "t" }],
      pitch: { title: "Umbrella" },
    },
  ],
  library: [],
};
describe("project documents", () => {
  it("renders the whole project as documents", () => {
    const docs = generatedDocs(input);
    const paths = docs.map((d) => d.path);
    expect(paths).toEqual([
      "01 Pitch.md",
      "02 World.md",
      "03 Characters/Aoi 葵.md",
      "04 Art style.md",
      "05 Target.md",
      "06 Chapters/Chapter 1.md",
      "Conversations/concept.md",
    ]);
    const ch = docs.find((d) => d.path.startsWith("06"))!.text;
    expect(ch).toMatch(/Page 1 \(ネームOK\)/);
    expect(ch).toMatch(/Aoi: 「遅い」/);
    expect(docs[2].text).toMatch(/bible\/characters\/c1\/s1\.png/);
    expect(docs[2].text).toMatch(/\*\*Want:\*\* the umbrella back/);
    expect(docs[0].text).toMatch(/\*\*Title:\*\* Umbrella/);
  });
  it("files documents the editor writes", () => {
    const r = docBlocks(
      'Here.\n<doc title="Aoi bio">## Aoi\nShy.</doc>\nDone.',
    );
    expect(r.docs).toEqual([{ title: "Aoi bio", text: "## Aoi\nShy." }]);
    expect(r.text).toMatch(/Saved to documents: Aoi bio/);
    expect(r.text).not.toMatch(/<doc/);
  });
  it("keeps names safe and notes within budget", () => {
    expect(slug('a/b:c*?"d')).toBe("a b c d");
    expect(toMarkdown({ a: [1, 2], b: { c: "x" } })).toBe(
      "**A:**\n  - 1\n  - 2\n**B:**\n  **C:** x",
    );
    expect(
      notesContext(
        [
          { title: "A", text: "x".repeat(50) },
          { title: "B", text: "y" },
        ],
        60,
      ),
    ).toMatch(/^## A/);
    expect(
      notesContext(
        [
          { title: "A", text: "x".repeat(50) },
          { title: "B", text: "y" },
        ],
        60,
      ),
    ).not.toMatch(/## B/);
  });
});
