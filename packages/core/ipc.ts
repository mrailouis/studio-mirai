import { preSteps } from "./preproduction.ts";
import { chapterPage } from "./plan.ts";
import { artStyle } from "./style.ts";
import { z } from "zod";
import { name, project } from "./project.ts";
import { sceneCommands, scene } from "./scene.ts";
import { page } from "./layout.ts";
import { paper } from "./paper.ts";
import { profile } from "./materials.ts";
import { templateIds } from "./templates.ts";
import { chapter } from "./plan.ts";
import { storedReview } from "./review.ts";
import { toneState } from "./tone.ts";
// mirrors packages/jobs/drawings.ts (kept here so the renderer doesn't import node code)
const cleanupOptions = z.object({
  dropBlue: z.boolean(),
  threshold: z.int().min(1).max(254),
  despeckle: z.boolean(),
  deskew: z.boolean(),
});
const drawingStore = z.object({
  page: z.uuid(),
  current: z.uuid().nullable(),
  versions: z.array(
    z.looseObject({
      id: z.uuid(),
      imported: z.string(),
      source: z.string(),
      fileName: z.string(),
      original: z.string(),
      options: cleanupOptions,
      report: z.looseObject({}),
    }),
  ),
  reviews: z.array(storedReview).default([]),
});
import { thread, reference } from "./editor.ts";
const threadId = z.string().regex(/^[a-z0-9-]{1,40}$/);
import { stageRequest, stageStore, stageNames, printStages } from "./stages.ts";
const paperId = z.string().regex(/^[a-z0-9-]{1,40}$/);
export const preferences = z.object({
  locale: z.string().regex(/^[a-zA-Z-]{2,20}$/),
  codex: z.string().max(1024),
  claude: z.string().max(1024),
  planner: z.enum(["claude", "codex"]).default("claude"),
  // Printer scale correction from the calibration test sheet.
  correction: z.number().min(0.9).max(1.1).default(1),
  // What the home printer takes; manuscript pages scale down onto it.
  printer: z
    .object({
      paper: z.enum(["iso-a4", "us-letter", "us-legal"]),
      margin: z.number().min(0).max(20),
    })
    .default({ paper: "iso-a4", margin: 5 }),
  // Saved toolset workflows (the suggestions live in code).
  profiles: z.array(profile).max(40).default([]),
  // CSS px per mm on this screen, from the card calibration; null = not calibrated.
  screen: z.number().min(1).max(30).nullable().default(null),
  // version of TERMS.md / PRIVACY.md the user agreed to
  accepted: z.int().nullable().default(null),
});
export const TERMS_VERSION = 1;
export const settings = preferences.extend({ recent: z.array(z.string()) });
export const request = z.discriminatedUnion("type", [
  ...sceneCommands,
  z.object({ type: z.enum(["load", "open", "close", "run", "detect"]) }),
  z.object({ type: z.literal("create"), name }),
  z.object({ type: z.literal("recent"), index: z.int().nonnegative() }),
  z.object({
    type: z.literal("save"),
    name,
    premise: z.string().max(50000),
    direction: z.enum(["rtl", "ltr"]),
  }),
  z.object({ type: z.literal("settings"), value: preferences }),
  z.object({ type: z.enum(["cancel", "retry"]), id: z.uuid() }),
  z.object({
    type: z.literal("pageCreate"),
    template: z.string().max(40),
    paper: paperId,
    title: z.string().trim().max(120),
  }),
  z.object({ type: z.literal("pageSave"), page }),
  z.object({ type: z.literal("pageDelete"), id: z.uuid() }),
  z.object({
    type: z.literal("pagePrint"),
    id: z.uuid(),
    mode: z.enum(["true", "fit", "tiled"]),
    target: paperId,
    stage: z.enum(printStages).default("frames"),
  }),
  stageRequest,
  z.object({
    type: z.literal("pageExport"),
    id: z.uuid(),
    kind: z.enum(["psd", "toolmap"]),
    dpi: z.union([z.literal(300), z.literal(350), z.literal(600)]).default(350),
  }),
  z.object({
    type: z.literal("stageApprove"),
    page: z.uuid(),
    panel: z.string().max(40),
    stage: z.enum(stageNames),
    version: z.uuid(),
  }),
  z.object({ type: z.literal("stageLoad"), page: z.uuid() }),
  z.object({
    type: z.literal("stagePreview"),
    page: z.uuid(),
    version: z.uuid(),
  }),
  z.object({ type: z.literal("projectProfile"), id: paperId.nullable() }),
  z.object({
    type: z.literal("templatePrint"),
    ids: z.array(z.enum(templateIds)).min(1).max(templateIds.length),
    paper: paperId,
    mode: z.enum(["true", "fit", "tiled"]),
    fill: z.object({
      project: z.string().max(80).optional(),
      chapter: z.string().max(40).optional(),
      artist: z.string().max(60).optional(),
    }),
  }),
  z.object({ type: z.literal("brandExport") }),
  z.object({
    type: z.literal("chapterPlan"),
    number: z.int().min(1).max(999),
    title: z.string().max(120),
    pages: z.int().min(1).max(60),
    structure: z.enum(["kishotenketsu", "three-act", "free"]),
    notes: z.string().max(4000),
  }),
  z.object({ type: z.literal("chapterSave"), chapter }),
  z.object({ type: z.literal("chapterDelete"), id: z.uuid() }),
  z.object({
    type: z.literal("chapterLayout"),
    chapter: z.uuid(),
    page: z.string().max(40).nullable(),
  }),
  z.object({
    type: z.literal("chapterName"),
    chapter: z.uuid(),
    page: z.string().max(40),
    medium: z.enum(["blue", "pencil"]).default("pencil"),
  }),
  z.object({ type: z.literal("namePreview"), version: z.uuid() }),
  z.object({ type: z.literal("boardStatus"), chapter: z.uuid() }),
  z.object({
    type: z.enum([
      "editorLoad",
      "editorHistory",
      "editorPitch",
      "editorScan",
      "pitchApply",
      "editorScaffold",
      "scaffoldApply",
      "editorRoute",
    ]),
    thread: threadId,
  }),
  z.object({
    type: z.literal("characterSheet"),
    character: z.string().max(40),
  }),
  z.object({
    type: z.literal("routeChoose"),
    thread: threadId,
    index: z.int().min(0).max(20),
  }),
  z.object({ type: z.literal("chapterReview"), chapter: z.uuid() }),
  z.object({
    type: z.enum(["preflightRun", "chapterPackage"]),
    chapter: z.uuid(),
  }),
  z.object({ type: z.enum(["drawingLoad", "pageReview"]), page: z.uuid() }),
  z.object({
    type: z.literal("drawingImport"),
    page: z.uuid(),
    data: z
      .string()
      .max(110_000_000)
      .regex(/^data:image\/(png|jpeg|tiff|webp);base64,/),
    fileName: z.string().max(200),
    source: z.enum(["scan", "digital"]),
    options: cleanupOptions,
  }),
  z.object({
    type: z.literal("drawingClean"),
    page: z.uuid(),
    version: z.uuid(),
    options: cleanupOptions,
  }),
  z.object({
    type: z.enum(["drawingUse", "drawingPreview"]),
    page: z.uuid(),
    version: z.uuid(),
  }),
  z.object({ type: z.literal("provenanceExport"), page: z.uuid() }),
  z.object({
    type: z.enum(["toneLoad", "toneOverlay", "toneSuggest"]),
    page: z.uuid(),
  }),
  z.object({
    type: z.literal("toneFind"),
    page: z.uuid(),
    gap: z.int().min(0).max(8),
    lpi: z.number().min(20).max(120),
    angle: z.int().min(0).max(179),
  }),
  z.object({
    type: z.literal("toneAssign"),
    page: z.uuid(),
    assign: toneState.shape.assign,
    lpi: z.number().min(20).max(120),
    angle: z.int().min(0).max(179),
  }),
  z.object({
    type: z.literal("toneExport"),
    page: z.uuid(),
    kind: z.enum(["psd", "clip", "print"]),
    mode: z.enum(["true", "fit", "tiled"]).default("fit"),
    dpi: z.union([z.literal(350), z.literal(600)]).default(600),
  }),
  z.object({
    type: z.literal("nameReview"),
    chapter: z.uuid(),
    page: z.string().max(40),
  }),
  z.object({
    type: z.literal("nameOk"),
    chapter: z.uuid(),
    page: z.string().max(40),
    ok: z.boolean(),
  }),
  z.object({
    type: z.literal("sheetPreview"),
    character: z.string().max(40),
    sheet: z.uuid(),
  }),
  z.object({
    type: z.literal("editorSend"),
    thread: threadId,
    text: z.string().trim().min(1).max(8000),
  }),
  z.object({
    type: z.literal("bibleSave"),
    premise: z.string().max(50000).optional(),
    themes: z.array(z.string().max(80)).max(30),
    tone: z.string().max(400),
    style: z.string().max(1000),
    world: z
      .object({
        setting: z.string().max(1200),
        era: z.string().max(200),
        rules: z.array(z.string().max(400)).max(12),
      })
      .optional(),
    characters: project.shape.characters,
    poses: project.shape.poses,
    art: artStyle.optional(),
  }),
  // guided pre-production
  // reader: the author's pins and page note on one storyboard page
  z.object({
    type: z.literal("pageNotes"),
    chapter: z.uuid(),
    page: z.string().max(40),
    pins: chapterPage.shape.pins,
    pageNote: z.string().max(4000),
  }),
  z.object({ type: z.literal("preLoad") }),
  // the studio chat: one conversation through pre-production
  z.object({
    type: z.literal("studioSend"),
    text: z.string().min(1).max(20000),
  }),
  z.object({
    type: z.literal("studioAct"),
    message: z.int().min(0),
    action: z.int().min(0).max(3),
  }),
  // internal: an action's jobs finished; the editor reports on it
  z.object({
    type: z.literal("studioFollow"),
    kind: z.string().max(40),
    ok: z.boolean(),
    detail: z.string().max(2000),
  }),
  z.object({
    type: z.literal("studioMode"),
    auto: z.boolean(),
    askImages: z.boolean(),
  }),
  z.object({
    type: z.literal("studioDismiss"),
    message: z.int().min(0),
    action: z.int().min(0).max(3),
  }),
  z.object({ type: z.literal("preGo"), step: z.enum(preSteps) }),
  z.object({
    type: z.literal("preProceed"),
    step: z.enum(preSteps),
    // proceed although a required check isn't met
    force: z.boolean().default(false),
  }),
  z.object({ type: z.literal("sheetsAll") }),
  z.object({
    type: z.literal("storyboard"),
    chapter: z.uuid(),
    // null: every page that still needs a blue or pencil storyboard
    page: z.string().max(40).nullable(),
    // redraw blue and pencil even if they exist
    redo: z.boolean().default(false),
  }),
  // project documents
  z.object({ type: z.literal("docsList") }),
  z.object({ type: z.literal("docRead"), path: z.string().max(400) }),
  z.object({
    type: z.literal("noteSave"),
    path: z.string().max(400).nullable(),
    title: z.string().min(1).max(120),
    text: z.string().max(200000),
  }),
  z.object({ type: z.literal("noteDelete"), path: z.string().max(400) }),
  z.object({ type: z.literal("paperSave"), paper }),
  z.object({ type: z.literal("paperDelete"), id: paperId }),
  z.object({ type: z.literal("testPrint") }),
]);
export const job = z.object({
  id: z.uuid(),
  time: z.number(),
  progress: z.number(),
  status: z.enum([
    "queued",
    "running",
    "complete",
    "cancelled",
    "failed",
    "interrupted",
  ]),
  scene: z.uuid().optional(),
  page: z.uuid().optional(),
  chapter: z.uuid().optional(),
  label: z.string().max(120).optional(),
  // streamed chat text while a job runs
  partial: z.string().max(20000).optional(),
  detail: z.string().optional(),
  reason: z
    .enum(["missing", "timeout", "failure", "refused", "limit"])
    .optional(),
});
const detection = z.object({
  path: z.string().optional(),
  version: z.string().optional(),
  signedIn: z.boolean().optional(),
  usage: z
    .object({
      primary: z
        .object({ usedPercent: z.number(), resetsAt: z.number().nullable() })
        .nullable(),
      secondary: z
        .object({ usedPercent: z.number(), resetsAt: z.number().nullable() })
        .nullable(),
    })
    .nullable()
    .optional(),
});
export const state = z.object({
  scenes: z.array(scene).optional(),
  pages: z.array(page).optional(),
  stages: stageStore.optional(),
  drawing: drawingStore.optional(),
  tone: toneState.nullable().optional(),
  preflight: z
    .object({
      chapter: z.uuid(),
      findings: z.array(
        z.object({
          severity: z.enum(["fatal", "major", "minor"]),
          page: z.int().nullable(),
          code: z.string(),
          detail: z.string(),
        }),
      ),
    })
    .optional(),
  editor: z.object({ thread, library: z.array(reference) }).optional(),
  editorHistory: z.array(thread).optional(),
  // guided pre-production checklist for the current step
  pre: z
    .object({
      step: z.enum(preSteps),
      done: z.partialRecord(z.enum(preSteps), z.string()),
      checks: z.array(
        z.object({
          key: z.string(),
          ok: z.boolean(),
          need: z.boolean(),
          detail: z.string().optional(),
        }),
      ),
      ready: z.boolean(),
    })
    .optional(),
  docs: z
    .object({
      folder: z.string(),
      list: z.array(
        z.object({
          path: z.string(),
          title: z.string(),
          kind: z.enum(["generated", "note"]),
          updated: z.string().optional(),
        }),
      ),
      images: z.array(
        z.object({
          kind: z.enum(["sheet", "storyboard"]),
          title: z.string(),
          character: z.string().optional(),
          id: z.string(),
        }),
      ),
    })
    .optional(),
  doc: z.object({ path: z.string(), text: z.string() }).optional(),
  // per chapter page: panels in its layout and how many have each stage
  board: z
    .record(
      z.string(),
      z.object({
        panels: z.int(),
        blue: z.int(),
        graphite: z.int(),
        ink: z.int(),
      }),
    )
    .optional(),
  exported: z.string().optional(),
  preview: z.string().optional(),
  settings,
  folder: z.string().optional(),
  project: project.optional(),
  jobs: z.array(job),
  providers: z.object({ codex: detection, claude: detection }).optional(),
  error: z
    .enum([
      "invalid",
      "exists",
      "failure",
      "busy",
      "conflict",
      "nameGate",
      "notReady",
    ])
    .optional(),
});
export type Job = z.infer<typeof job>;
export type Request = z.infer<typeof request>;
export type State = z.infer<typeof state>;
export interface Bridge {
  call: (value: Request) => Promise<State>;
  listen: (fn: (value: Job) => void) => () => void;
  /** Native application menu commands (desktop only). */
  onMenu?: (fn: (action: string) => void) => () => void;
}
