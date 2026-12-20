import { describe, expect, it } from "vitest";
import { stagePrompt } from "../packages/core/stages.ts";
import {
  artStyle,
  defaultArtStyle,
  styleRules,
} from "../packages/core/style.ts";
import { findProfile } from "../packages/core/materials.ts";
import { project } from "../packages/core/project.ts";
const base = {
  size: { w: 1088, h: 1536 },
  people: [],
  instruction: "",
  marks: [],
  edit: false,
  backDerive: false,
  hasPrevious: true,
};
describe("art style", () => {
  it("defaults to simple, hand-drawn manga", () => {
    const s = defaultArtStyle();
    expect(s).toMatchObject({
      detail: "simple",
      faces: "manga",
      backgrounds: "simplified",
    });
    expect(artStyle.parse({ detail: "detailed" }).line).toBe("varied");
  });
  it("leaves blue construction alone and styles pencils and ink", () => {
    const s = defaultArtStyle();
    expect(styleRules(s, "blue")).toEqual([]);
    expect(styleRules(s, "graphite").join(" ")).toMatch(/Simplify hard/);
    expect(styleRules(s, "graphite").join(" ")).not.toMatch(/G-pen/);
    expect(styleRules(s, "ink").join(" ")).toMatch(/G-pen/);
    const p = stagePrompt({ ...base, stage: "blue", profile: null });
    expect(p).not.toMatch(/Simplify hard/);
  });
  it("replaces blanket hatching and stippling in simple styles", () => {
    const profile = findProfile("pro-classic", []);
    const hatch = { ...profile!, shading: "hatching" as const };
    const simple = stagePrompt({ ...base, stage: "ink", profile: hatch });
    expect(simple).not.toMatch(/cross-hatching and stippling/);
    expect(simple).toMatch(/hatching sparingly/);
    const rich = stagePrompt({
      ...base,
      stage: "ink",
      profile: hatch,
      art: artStyle.parse({ detail: "detailed" }),
    });
    expect(rich).toMatch(/Hatching may build values/);
    expect(stagePrompt({ ...base, stage: "ink", profile: null })).not.toMatch(
      /hatching for values/,
    );
  });
  it("keeps garment identity and darks from the photo after the blue stage", () => {
    const scene = { kind: "scene" } as never;
    for (const stage of ["graphite", "ink"] as const)
      expect(
        stagePrompt({ ...base, stage, profile: null, assignment: scene }),
      ).toMatch(/trousers stay trousers/);
    expect(
      stagePrompt({
        ...base,
        stage: "blue",
        hasPrevious: false,
        profile: null,
        assignment: scene,
      }),
    ).not.toMatch(/trousers stay/);
  });
  it("adds the artist's notes", () => {
    const p = stagePrompt({
      ...base,
      stage: "ink",
      profile: null,
      art: artStyle.parse({ notes: "Like my sample page" }),
    });
    expect(p).toMatch(/Artist's style notes: Like my sample page/);
  });
  it("old projects get the default style", () => {
    const shape = project.shape.bible.parse({
      premise: "",
      themes: [],
      tone: "",
      style: "",
    });
    expect(shape.art).toEqual(defaultArtStyle());
  });
});
