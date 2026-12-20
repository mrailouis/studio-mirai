import { z } from "zod";
import { mark, type Mark } from "./scene.ts";
import { inkRules, type Profile } from "./materials.ts";
import type { Assignment } from "./layout.ts";
import {
  styleRules,
  shadingNote,
  defaultArtStyle,
  type ArtStyle,
} from "./style.ts";
export const stageNames = ["blue", "graphite", "ink"] as const;
export type StageName = (typeof stageNames)[number];
export const stageVersion = z.object({
  id: z.uuid(),
  parent: z.uuid().nullable(),
  job: z.uuid().nullable(),
  instruction: z.string(),
  marks: z.array(mark),
  created: z.string(),
  // mean line distance to the previous stage after alignment, % of panel diagonal
  drift: z.number().nullable(),
  // previous-stage version this was drawn over
  source: z.uuid().nullable(),
  // made locally from the ink (back-derive) rather than generated
  derived: z.boolean(),
});
export type StageVersion = z.infer<typeof stageVersion>;
const track = z.object({
  approved: z.uuid().nullable(),
  versions: z.array(stageVersion),
});
export const emptyTrack = () => ({
  approved: null,
  versions: [] as StageVersion[],
});
export const panelStages = z.object({
  blue: track,
  graphite: track,
  ink: track,
});
export type PanelStages = z.infer<typeof panelStages>;
export const stageStore = z.object({
  page: z.uuid(),
  panels: z.record(z.string(), panelStages),
});
export type StageStore = z.infer<typeof stageStore>;
export const stageRequest = z.object({
  type: z.literal("stageGenerate"),
  page: z.uuid(),
  panel: z.string().regex(/^[a-z0-9-]{1,40}$/),
  stage: z.enum(stageNames),
  // edit an existing version of this stage
  parent: z.uuid().nullable(),
  instruction: z.string().max(8000),
  marks: z.array(mark).max(40),
  // ink first, then pencils and blue derived locally from it
  backDerive: z.boolean(),
});
export type StageRequest = z.infer<typeof stageRequest>;
/** Drift above this (% of panel diagonal) triggers one retry, then a warning. */
export const DRIFT_LIMIT = 1.5;
export function previousStage(s: StageName): StageName | null {
  return s === "ink" ? "graphite" : s === "graphite" ? "blue" : null;
}
const camera: Record<string, string> = {
  establishing: "an establishing wide shot",
  mid: "a mid shot",
  close: "a close-up",
  extreme: "an extreme close-up",
};
const angle: Record<string, string> = {
  eye: "at eye level",
  high: "from a high angle",
  low: "from a low angle",
  dutch: "with a tilted dutch angle",
  bird: "from directly above",
  worm: "from directly below",
};
export function describe(a: Assignment | undefined, poseText = "") {
  if (!a) return "";
  if (a.kind === "shot")
    return "Shot: " + camera[a.camera] + " " + angle[a.angle] + ". " + a.text;
  if (a.kind === "scene")
    return "Follow the attached reference.png for composition, figures and setting.";
  return "Figure pose: " + (poseText || "as in the pose reference") + ".";
}
export function stagePrompt(o: {
  stage: StageName;
  size: { w: number; h: number };
  assignment?: Assignment;
  people: string[];
  profile: Profile | null;
  instruction: string;
  marks: Mark[];
  edit: boolean;
  backDerive: boolean;
  hasPrevious: boolean;
  poseText?: string;
  art?: ArtStyle;
}) {
  const art = o.art ?? defaultArtStyle();
  const frame =
    "One manga panel, " +
    o.size.w +
    " × " +
    o.size.h +
    " px (" +
    (o.size.w >= o.size.h ? "landscape" : "portrait") +
    "). Fill the whole canvas edge to edge; no panel border, no margins, no text, no speech balloons, no signature.";
  const common = [
    "Use the image generation tool to produce exactly one image. Save it to out/generated.png. Never substitute a copy of an input. If generation fails, report the reason.",
    frame,
    ...o.people,
    "Keep the scene non-nude and free of explicit sexual activity.",
  ];
  // the photo reference stays the authority on what things are; the previous stage on where they are
  const fidelity =
    o.assignment?.kind === "scene" && o.hasPrevious && !o.backDerive
      ? "reference.png is the source photo. Take from it what each thing is: garment types and cut (trousers stay trousers, skirts stay skirts), stripes, prints and logos as simple shapes, accessories, and which objects are dark. Dark objects and dark clothing in the photo become solid black (ベタ) or are marked for it. previous.png decides placement and line; the photo decides identity and value."
      : "";
  const trace =
    "Use previous.png as the composition guide: keep the same canvas, framing, positions and proportions. Retain the subject and real scene objects, but omit all temporary drawing guides and annotations.";
  let body: string[];
  if (o.stage === "blue")
    body = [
      "Draw the construction underdrawing (アタリ) a manga artist makes before pencils: gesture lines, figure construction with simple masses, centre lines and joints, face guide lines, a perspective grid with the horizon line and vanishing points, and rough blocks for props and background.",
      "Black lines only on pure white. Light, loose, searching lines, like a quick layout sketch. Simple shapes only: no shading, no hatching, no texture, no weather or particle effects, no finished faces or detail.",
      describe(o.assignment, o.poseText),
    ];
  else if (o.stage === "graphite")
    body = [
      "Draw clean pencils (下描き) over the attached construction.",
      trace,
      fidelity,
      "Do not trace construction: erase perspective rays across the sky, horizon extensions, joint circles, face crosshairs and gesture lines. Only draw lines belonging to actual visible objects.",
      ...styleRules(art, "graphite"),
      "Line pencils only: clean contours with the intended line weight, clothing folds, hair flow, faces and background lines. No tonal shading, no hatching, no smudging. Mark areas meant to be solid black with clearly visible × marks and areas meant for tone or grey with a few light diagonal strokes.",
      "Graphite pencil, grayscale on white.",
      describe(o.assignment, o.poseText),
    ];
  else
    body = [
      o.hasPrevious && !o.backDerive
        ? "Ink (ペン入れ) the attached pencils."
        : "Draw the finished inked manga panel (ペン入れ).",
      ...(o.hasPrevious && !o.backDerive
        ? [
            trace,
            fidelity,
            "Drop the × and diagonal marks; turn them into the fills they stand for.",
          ]
        : [describe(o.assignment, o.poseText)]),
      ...styleRules(art, "ink"),
      "Do not ink construction lines, perspective rays, crosshairs, joint circles or other drawing guides.",
      "Keep the art edge to edge, without an added white border or blank strip; preserve the framing. Keep each garment clearly identifiable.",
      ...(o.profile ? inkRules(o.profile) : ["Pure black ink on white."]).map(
        (l) =>
          /hatching, cross-hatching and stippling/.test(l)
            ? "Show values with solid blacks and hatching only; no grey, no screentone. " +
              shadingNote(art)
            : l,
      ),
      ...(o.profile?.shading === "hatching" || !o.profile
        ? []
        : [shadingNote(art)]),
      o.profile?.mode === "digital"
        ? "Crisp, even digital line art."
        : "It should look hand-inked on paper, scanned clean.",
    ];
  if (o.edit)
    body.unshift("Edit edit-base.png. Preserve everything not mentioned.");
  const notes = [
    o.instruction.trim() && "Direction: " + o.instruction.trim(),
    ...o.marks.map((m, i) => "Region " + (i + 1) + ": " + m.note),
    o.marks.length && "Do not reproduce annotation marks.",
  ].filter(Boolean) as string[];
  return [...common, ...body.filter(Boolean), ...notes].join("\n");
}
/** Pixel size to request for a panel: long side 1536, same aspect as the panel. */
export function generationSize(w: number, h: number, long = 1536) {
  const s = long / Math.max(w, h);
  return { w: Math.round((w * s) / 16) * 16, h: Math.round((h * s) / 16) * 16 };
}
/** Pixel size of a panel at print resolution. */
export function printSize(mmW: number, mmH: number, dpi: number) {
  return {
    w: Math.round((mmW / 25.4) * dpi),
    h: Math.round((mmH / 25.4) * dpi),
  };
}
export const printStages = [
  "frames",
  "blue",
  "graphite",
  "ink",
  "transfer",
] as const;
export type PrintStage = (typeof printStages)[number];
export const stageDpi: Record<StageName, number> = {
  blue: 300,
  graphite: 300,
  ink: 600,
};
