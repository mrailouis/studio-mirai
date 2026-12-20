import { z } from "zod";
/**
 * Guided pre-production: concept → world → target → character sheets → plot → storyboards → board.
 * Each step says what it needs before the author can proceed; nothing is wiped by moving on or back.
 */
export const preSteps = [
  "concept",
  "world",
  "target",
  "characters",
  "plot",
  "storyboard",
  "board",
] as const;
export type PreStep = (typeof preSteps)[number];
export const preState = z.object({
  step: z.enum(preSteps).default("concept"),
  // when each step was proceeded from
  done: z.partialRecord(z.enum(preSteps), z.string().max(40)).default({}),
  // the editor runs actions and moves through the steps by itself
  auto: z.boolean().default(true),
  // with autopilot: still ask before actions that draw images
  askImages: z.boolean().default(false),
});
export type PreState = z.infer<typeof preState>;
export const defaultPre = (): PreState => ({
  step: "concept",
  done: {},
  auto: true,
  askImages: false,
});
export const nextStep = (s: PreStep): PreStep | null =>
  preSteps[preSteps.indexOf(s) + 1] ?? null;
/** What the guide checks, from the project and its editor threads. */
export type PreInput = {
  conceptPitch: boolean;
  pitchApplied: boolean;
  scaffoldDrafted: boolean;
  world: { setting: string };
  art: boolean;
  characters: { name: string; look: string; sheets: string[] }[];
  route: { name?: string } | null;
  chapters: {
    pages: { names: string[]; nameMedium?: Record<string, string> }[];
    plotReviewed: boolean;
  }[];
};
export type Check = {
  key: string;
  ok: boolean;
  need: boolean;
  detail?: string;
};
const media = (p: PreInput["chapters"][number]["pages"][number]) => {
  const m = p.nameMedium ?? {};
  return {
    blue: p.names.some((v) => m[v] === "blue"),
    // older sketches have no medium recorded: count them as pencil
    pencil: p.names.some((v) => (m[v] ?? "pencil") === "pencil"),
  };
};
/** Checklist for a step; `need` items gate Proceed, the rest are advice. */
export function preChecks(step: PreStep, x: PreInput): Check[] {
  const chapter = x.chapters.at(-1);
  switch (step) {
    case "concept":
      return [
        {
          key: "chk_pitchDrafted",
          ok: x.conceptPitch || x.pitchApplied,
          need: true,
        },
      ];
    case "world": {
      const looks = x.characters
        .filter((c) => !c.look.trim())
        .map((c) => c.name);
      return [
        {
          key: "chk_scaffold",
          ok: x.scaffoldDrafted || x.characters.length > 0,
          need: true,
        },
        {
          key: "chk_worldSetting",
          ok: !!x.world.setting.trim() || x.scaffoldDrafted,
          need: false,
        },
        { key: "chk_artStyle", ok: x.art, need: false },
        {
          key: "chk_looks",
          ok: x.characters.length > 0 && looks.length === 0,
          need: false,
          detail: looks.join(", "),
        },
      ];
    }
    case "target":
      return [
        {
          key: "chk_target",
          ok: !!x.route?.name,
          need: true,
          detail: x.route?.name,
        },
      ];
    case "characters": {
      const missing = x.characters
        .filter((c) => !c.sheets.length)
        .map((c) => c.name);
      return [
        { key: "chk_cast", ok: x.characters.length > 0, need: true },
        {
          key: "chk_sheets",
          ok: x.characters.length > 0 && !missing.length,
          need: true,
          detail: missing.join(", "),
        },
      ];
    }
    case "plot":
      return [
        { key: "chk_chapter", ok: !!chapter, need: true },
        { key: "chk_plotReview", ok: !!chapter?.plotReviewed, need: false },
      ];
    case "storyboard": {
      const pages = chapter?.pages ?? [];
      const missingBlue = pages.filter((p) => !media(p).blue).length;
      const missingPencil = pages.filter((p) => !media(p).pencil).length;
      return [
        { key: "chk_chapter", ok: !!chapter, need: true },
        {
          key: "chk_blueBoards",
          ok: !!pages.length && !missingBlue,
          need: true,
          detail: missingBlue ? String(missingBlue) : undefined,
        },
        {
          key: "chk_pencilBoards",
          ok: !!pages.length && !missingPencil,
          need: true,
          detail: missingPencil ? String(missingPencil) : undefined,
        },
      ];
    }
    case "board":
      return [];
  }
}
export const preReady = (step: PreStep, x: PreInput) =>
  preChecks(step, x).every((c) => c.ok || !c.need);
/** The latest blue and pencil storyboard versions of a page. */
export function boards(p: {
  names: string[];
  nameMedium?: Record<string, string>;
}) {
  const m = p.nameMedium ?? {};
  const last = (k: string) =>
    [...p.names].reverse().find((v) => (m[v] ?? "pencil") === k) ?? null;
  return { blue: last("blue"), pencil: last("pencil") };
}
