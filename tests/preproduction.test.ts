import { describe, expect, it } from "vitest";
import {
  preChecks,
  preReady,
  nextStep,
  boards,
  type PreInput,
} from "../packages/core/preproduction.ts";
const empty: PreInput = {
  conceptPitch: false,
  pitchApplied: false,
  scaffoldDrafted: false,
  world: { setting: "" },
  art: false,
  characters: [],
  route: null,
  chapters: [],
};
describe("pre-production guide", () => {
  it("walks the steps in order", () => {
    expect(nextStep("concept")).toBe("world");
    expect(nextStep("storyboard")).toBe("board");
    expect(nextStep("board")).toBeNull();
  });
  it("gates each step on what it needs", () => {
    expect(preReady("concept", empty)).toBe(false);
    expect(preReady("concept", { ...empty, conceptPitch: true })).toBe(true);
    expect(preReady("world", { ...empty, scaffoldDrafted: true })).toBe(true);
    expect(preReady("target", { ...empty, route: { name: "Award" } })).toBe(
      true,
    );
    const cast = [{ name: "Aoi", look: "bob", sheets: [] as string[] }];
    const c = preChecks("characters", { ...empty, characters: cast });
    expect(c.find((x) => x.key === "chk_sheets")).toMatchObject({
      ok: false,
      detail: "Aoi",
    });
    expect(
      preReady("characters", {
        ...empty,
        characters: [{ ...cast[0], sheets: ["s"] }],
      }),
    ).toBe(true);
    expect(
      preReady("plot", {
        ...empty,
        chapters: [{ pages: [], plotReviewed: false }],
      }),
    ).toBe(true);
  });
  it("needs a blue and a pencil storyboard for every page", () => {
    const page = (names: string[], m: Record<string, string>) => ({
      names,
      nameMedium: m,
    });
    const half = {
      ...empty,
      chapters: [
        {
          plotReviewed: true,
          pages: [page(["a"], { a: "blue" }), page([], {})],
        },
      ],
    };
    const checks = preChecks("storyboard", half);
    expect(checks.find((x) => x.key === "chk_blueBoards")).toMatchObject({
      ok: false,
      detail: "1",
    });
    expect(checks.find((x) => x.key === "chk_pencilBoards")).toMatchObject({
      ok: false,
      detail: "2",
    });
    const full = {
      ...empty,
      chapters: [
        {
          plotReviewed: true,
          pages: [page(["a", "b"], { a: "blue", b: "pencil" })],
        },
      ],
    };
    expect(preReady("storyboard", full)).toBe(true);
    expect(boards(full.chapters[0].pages[0])).toEqual({
      blue: "a",
      pencil: "b",
    });
    // old sketches without a medium count as pencil
    expect(boards({ names: ["x"] })).toEqual({ blue: null, pencil: "x" });
  });
});
