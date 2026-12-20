import { describe, expect, it } from "vitest";
import {
  parseActions,
  visiblePartial,
  studioBrief,
  followUp,
  costly,
} from "../packages/core/studio.ts";
describe("studio chat", () => {
  it("turns action tags into buttons and keeps the text", () => {
    const r = parseActions(
      'The cast works.\n\n<action kind="proceed" run="suggest">Move on to the target</action>\n<action kind="goTo" step="concept" run="suggest">Rethink the hook</action>',
    );
    expect(r.text).toBe("The cast works.");
    expect(r.actions.map((a) => [a.kind, a.step, a.label])).toEqual([
      ["proceed", undefined, "Move on to the target"],
      ["goTo", "concept", "Rethink the hook"],
    ]);
    expect(r.actions[0].status).toBe("suggested");
  });
  it("reads arguments and drops invalid actions", () => {
    const r = parseActions(
      '<action kind="planChapter" pages="16" structure="three-act" run="now">Plan it</action><action kind="goTo">x</action><action kind="nuke">x</action><action kind="chooseTarget" index="1">Aim</action>',
    );
    expect(r.actions).toHaveLength(2);
    expect(r.actions[0]).toMatchObject({
      kind: "planChapter",
      pages: 16,
      structure: "three-act",
      run: "now",
    });
    expect(r.actions[1]).toMatchObject({
      kind: "chooseTarget",
      index: 1,
      run: "suggest",
    });
  });
  it("decodes escaped labels", () => {
    expect(
      parseActions('<action kind="proceed" run="now">World &amp; cast</action>')
        .actions[0].label,
    ).toBe("World & cast");
  });
  it("hides half-written tags while streaming", () => {
    expect(visiblePartial("Good idea.\n<act")).toBe("Good idea.");
    expect(visiblePartial('Good.\n<action kind="proceed">Mo')).toBe("Good.");
    expect(visiblePartial('A <doc title="x">notes')).toBe("A");
  });
  it("briefs the editor with the step, checklist and rules", () => {
    const b = studioBrief({
      language: "English",
      step: "plot",
      checks: [{ key: "chk_chapter", ok: false, need: true }],
      ready: false,
      done: ["concept"],
      summary: "Rain",
      auto: false,
      askImages: false,
    });
    expect(b).toMatch(/Current step: plot/);
    const auto = studioBrief({
      language: "English",
      step: "plot",
      checks: [],
      ready: true,
      done: [],
      summary: "",
      auto: true,
      askImages: true,
    });
    expect(auto).toMatch(/AUTOPILOT IS ON/);
    expect(auto).toMatch(
      /offer drawSheets, storyboardAll and restoryboard as run="suggest"/,
    );
    expect(followUp("step", true, "plot")).toBe(
      "[App] The project is now on the plot step. Start it.",
    );
    expect(b).toMatch(/- \[ \] chapter/);
    expect(b).toMatch(/Never run="now" for drawSheets/);
    expect(followUp("pitch", true)).toMatch(/^\[App\] The 企画書/);
    expect(followUp("plan", false, "limit")).toMatch(/failed: limit/);
    expect(costly("storyboardAll")).toBe(true);
    expect(costly("draftPitch")).toBe(false);
  });
});
