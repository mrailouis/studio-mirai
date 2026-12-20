import { test, expect, vi } from "vitest";
import { mkdtemp, rm, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import type { Pitch } from "../packages/core/editor";
const samplePitch: Pitch = {
  title: "Test",
  logline: "A story",
  format: "one-shot",
  demographic: "general",
  genres: [],
  premise: "A saved story",
  hook: "A choice",
  themes: ["trust"],
  tone: "quiet",
  targets: [],
  comparables: [],
  strengths: [],
  risks: [],
  scores: { originality: 5, hook: 5, marketFit: 5, clarity: 5, feasibility: 5 },
  verdict: "promising",
  nextSteps: [],
};
const seen = vi.hoisted(
  () =>
    [] as Array<{
      provider: string;
      system: string;
      prompt: string;
      resume: unknown;
    }>,
);
vi.mock("../packages/jobs/planner.ts", () => ({
  plannerFor:
    (provider: string) =>
    async (o: { system: string; prompt: string; resume: unknown }) => {
      seen.push({
        provider,
        system: o.system,
        prompt: o.prompt,
        resume: o.resume,
      });
      return {
        text: "A response from " + provider,
        structured: undefined,
        session: null,
        cost: null,
      };
    },
}));
import { Editor } from "../packages/jobs/editor";
import { service } from "../apps/desktop/service";

test("pitch reaches the bible and project conversations are readable", async () => {
  const root = await mkdtemp(join(tmpdir(), "mirai-handoff-"));
  try {
    const call = service(root, () => {}, true);
    let s = await call({ type: "create", name: "Story" });
    expect(s.error).toBeUndefined();
    const editor = new Editor(join(s.folder!, "editor"));
    const thread = await editor.thread("concept");
    await editor.save({
      ...thread,
      pitch: samplePitch,
      messages: [
        {
          role: "user",
          text: "A project decision",
          at: new Date().toISOString(),
        },
      ],
    });
    s = await call({ type: "pitchApply", thread: "concept" });
    expect(s.error).toBeUndefined();
    expect(s.project?.bible.premise).toBe(samplePitch.premise);
    expect(s.project?.bible.themes).toEqual(samplePitch.themes);
    const stored = JSON.parse(
      await readFile(join(s.folder!, "project.json"), "utf8"),
    );
    expect(stored.bible.premise).toBe(samplePitch.premise);
    s = await call({ type: "editorHistory", thread: "concept" });
    expect(s.editorHistory?.[0].messages[0].text).toBe("A project decision");
    s = await call({
      type: "bibleSave",
      premise: "Edited premise",
      themes: [],
      tone: "",
      style: "",
      characters: [],
      poses: [],
    });
    expect(s.project?.bible.premise).toBe("Edited premise");
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("switching planner carries prior project and cross-thread history", async () => {
  const root = await mkdtemp(join(tmpdir(), "mirai-switch-"));
  try {
    const call = service(root, () => {}, true);
    let state = await call({ type: "create", name: "Switch" });
    const editor = new Editor(join(state.folder!, "editor"));
    const settingsThread = await editor.thread("settings");
    await editor.save({
      ...settingsThread,
      messages: [
        {
          role: "user",
          text: "The protagonist wants to reach the cape.",
          at: "2026-01-01T00:00:00.000Z",
        },
      ],
    });
    state = await call({
      type: "editorSend",
      thread: "concept",
      text: "Remember the red coat",
    });
    for (let i = 0; i < 100; i++) {
      await delay(20);
      state = await call({ type: "load" });
      if (state.jobs[0]?.status === "complete") break;
    }
    expect(state.jobs[0].status).toBe("complete");
    state = await call({
      type: "settings",
      value: { ...state.settings, planner: "codex" },
    });
    state = await call({
      type: "editorSend",
      thread: "concept",
      text: "Continue",
    });
    for (let i = 0; i < 100; i++) {
      await delay(20);
      state = await call({ type: "load" });
      if (state.jobs[0]?.status === "complete") break;
    }
    expect(state.jobs[0].status).toBe("complete");
    const callToCodex = seen.findLast((x) => x.provider === "codex")!;
    expect(callToCodex.system).toContain("Remember the red coat");
    expect(callToCodex.system).toContain("protagonist wants to reach the cape");
    expect(callToCodex.system).toContain("A response from claude");
    expect(callToCodex.resume).toBeNull();
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
