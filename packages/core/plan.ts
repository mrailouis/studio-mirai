import { z } from "zod";
import { camera, angle } from "./layout.ts";
import { storedReview } from "./review.ts";
// Chapter planning: what the Claude planner returns (validated), and how a chapter is stored.
const line = z.object({
  speaker: z.string().max(60),
  text: z.string().max(400),
});
export const plannedPanel = z.object({
  size: z.enum(["small", "medium", "large", "splash"]),
  camera,
  angle,
  characters: z.array(z.string().max(60)).max(8),
  action: z.string().min(1).max(600),
  dialogue: z.array(line).max(6),
  sfx: z.array(z.string().max(40)).max(6),
});
export const plannedPage = z.object({
  number: z.int().min(1).max(200),
  purpose: z.string().max(400),
  panels: z.array(plannedPanel).min(1).max(8),
});
export const beatParts = [
  "ki",
  "sho",
  "ten",
  "ketsu",
  "setup",
  "confrontation",
  "resolution",
  "beat",
] as const;
export const planOutput = z.object({
  title: z.string().min(1).max(120),
  synopsis: z.string().max(3000),
  beats: z
    .array(
      z.object({
        part: z.enum(beatParts),
        summary: z.string().max(800),
        firstPage: z.int().min(1),
        lastPage: z.int().min(1),
      }),
    )
    .min(1)
    .max(12),
  pages: z.array(plannedPage).min(1).max(60),
});
export type PlanOutput = z.infer<typeof planOutput>;
/** JSON Schema for the CLI's --json-schema flag. */
export const planJsonSchema = () =>
  z.toJSONSchema(planOutput, { target: "draft-7" });
// ---------- stored chapter ----------
export const chapterPage = plannedPage.extend({
  id: z.string().regex(/^[a-z0-9-]{1,40}$/),
  // layout page in pages/ made from this plan page
  layout: z.uuid().nullable(),
  // Codex name sketch (file names/<id>.png), newest last
  names: z.array(z.uuid()).max(40),
  // blue or pencil, per name version (older versions: pencil)
  nameMedium: z.record(z.string(), z.enum(["blue", "pencil"])).default({}),
  // ネームOK: the name is approved; drawing stages wait for this
  nameOk: z.boolean().default(false),
  // the author's review notes: pins on the storyboard (x, y as fractions of the page) and a page note
  pins: z
    .array(
      z.object({
        id: z.string().max(40),
        x: z.number().min(0).max(1),
        y: z.number().min(0).max(1),
        // panel in reading order (1-based), or null outside every panel
        panel: z.int().min(1).max(40).nullable(),
        text: z.string().max(2000),
        done: z.boolean().default(false),
        at: z.string().max(40),
      }),
    )
    .max(100)
    .default([]),
  pageNote: z.string().max(4000).default(""),
  due: z.string().max(10).nullable(),
});
export type ChapterPage = z.infer<typeof chapterPage>;
export const chapter = z.object({
  id: z.uuid(),
  number: z.int().min(1).max(999),
  title: z.string().max(120),
  synopsis: z.string().max(3000),
  structure: z.enum(["kishotenketsu", "three-act", "free"]),
  // rules every storyboard of this chapter must keep (costume, seating, time of day …)
  continuity: z.string().max(3000).default(""),
  beats: planOutput.shape.beats,
  pages: z.array(chapterPage).max(60),
  job: z.uuid().nullable(),
  created: z.string(),
  reviews: z.array(storedReview).max(200).default([]),
  // last contest package written for this chapter
  lastPackage: z.string().max(1000).optional(),
});
export type Chapter = z.infer<typeof chapter>;
export function chapterFrom(
  plan: PlanOutput,
  o: {
    id: string;
    number: number;
    structure: Chapter["structure"];
    job: string | null;
    created: string;
  },
): Chapter {
  return chapter.parse({
    id: o.id,
    number: o.number,
    title: plan.title,
    synopsis: plan.synopsis,
    structure: o.structure,
    beats: plan.beats,
    pages: [...plan.pages]
      .sort((a, b) => a.number - b.number)
      .map((p, i) => ({
        ...p,
        number: i + 1,
        id: "pg-" + o.id.slice(0, 8) + "-" + (i + 1),
        layout: null,
        names: [],
        due: null,
      })),
    job: o.job,
    created: o.created,
  });
}
// ---------- the planner prompt ----------
export type Cast = { name: string; profile: string; look?: string };
export function planPrompt(o: {
  premise: string;
  themes: string[];
  tone: string;
  style: string;
  cast: Cast[];
  pages: number;
  structure: Chapter["structure"];
  number: number;
  title: string;
  notes: string;
  direction: "rtl" | "ltr";
  previous: { number: number; title: string; synopsis: string }[];
  language?: string;
}) {
  const structure =
    o.structure === "kishotenketsu"
      ? "Use 起承転結 (kishōtenketsu): ki (introduction), shō (development), ten (twist), ketsu (conclusion). Label beats ki, sho, ten, ketsu."
      : o.structure === "three-act"
        ? "Use three acts. Label beats setup, confrontation, resolution."
        : "Use whatever beats suit the story. Label them beat.";
  return [
    "You are a manga editor and storyboard writer planning one chapter of a manga.",
    "Return only the structured result.",
    "Write everything (title, synopsis, beats, purposes, actions, dialogue, sound effects) in " +
      (o.language || "the language of the premise") +
      ". Use the cast names exactly as written below, in the same script; do not translate or respell them.",
    "",
    "Premise: " +
      (o.premise.trim() || "(none given: invent a small self-contained story)"),
    o.themes.length ? "Themes: " + o.themes.join(", ") : "",
    o.tone ? "Tone: " + o.tone : "",
    o.style ? "Visual style: " + o.style : "",
    o.cast.length
      ? "Cast (use these names exactly):\n" +
        o.cast
          .map(
            (c) =>
              "- " +
              c.name +
              ": " +
              c.profile +
              (c.look ? " Look: " + c.look : ""),
          )
          .join("\n")
      : "",
    o.previous.length
      ? "Earlier chapters:\n" +
        o.previous
          .map(
            (c) => "- Chapter " + c.number + " " + c.title + ": " + c.synopsis,
          )
          .join("\n")
      : "",
    "",
    "Chapter " +
      o.number +
      (o.title ? " titled " + JSON.stringify(o.title) : "") +
      ", exactly " +
      o.pages +
      " pages.",
    structure,
    "Each beat covers a page range (firstPage..lastPage); together they cover every page in order.",
    "Pages are numbered 1.." +
      o.pages +
      ". Give each page a short purpose and 1 to 8 panels (usually 3 to 6).",
    "Pace like a real manga: a splash or large panel for the big moments, quieter pages with more small panels, a page-turn reveal on odd-to-even turns where it helps.",
    "Reading direction is " +
      (o.direction === "rtl" ? "right to left (Japanese)" : "left to right") +
      "; list panels in reading order.",
    "For each panel: size, camera (establishing, mid, close, extreme), angle (eye, high, low, dutch, bird, worm), the characters in it, the action as a drawable visual description, dialogue lines with speaker, and sound effects.",
    "Keep everything non-explicit: no nudity and no sexual activity.",
    o.notes.trim() ? "Editor's notes: " + o.notes.trim() : "",
  ]
    .filter((x) => x !== "")
    .join("\n");
}
// ---------- turning a planned page into a layout ----------
export const templateForCount: Record<number, string> = {
  1: "splash",
  2: "tier-2",
  3: "tier-3",
  4: "tier-4",
  5: "classic-5",
  6: "classic-6",
  7: "classic-7",
  8: "yonkoma",
};
/** Language name for a locale, for the planner. */
export function languageName(locale: string) {
  try {
    return (
      new Intl.DisplayNames(["en"], { type: "language" }).of(locale) ?? locale
    );
  } catch {
    return locale;
  }
}
export function shotText(p: z.infer<typeof plannedPanel>, cast: Cast[]) {
  const looks = p.characters
    .map((n) => cast.find((c) => c.name.toLowerCase() === n.toLowerCase()))
    .filter((c): c is Cast => !!c && !!c.look)
    .map((c) => c.name + " (" + c.look + ")");
  return [
    p.action,
    looks.length
      ? "Characters: " + looks.join("; ") + "."
      : p.characters.length
        ? "Characters: " + p.characters.join(", ") + "."
        : "",
    p.dialogue.length
      ? "Leave room for speech balloons: " +
        p.dialogue.map((d) => d.speaker + ": " + d.text).join(" / ")
      : "",
    p.sfx.length ? "Sound effects: " + p.sfx.join(", ") : "",
  ]
    .filter(Boolean)
    .join(" ")
    .slice(0, 2000);
}
// ---------- board ----------
export const boardColumns = [
  "planned",
  "name",
  "layout",
  "blue",
  "graphite",
  "ink",
  "done",
] as const;
export type BoardColumn = (typeof boardColumns)[number];
/** Where a page is, from what exists: approved ink everywhere = done. */
export function boardColumn(
  p: ChapterPage,
  stages: {
    blue: number;
    graphite: number;
    ink: number;
    panels: number;
  } | null,
): BoardColumn {
  if (p.layout && stages && stages.panels > 0) {
    if (stages.ink >= stages.panels) return "done";
    if (stages.ink > 0) return "ink";
    if (stages.graphite > 0) return "graphite";
    if (stages.blue > 0) return "blue";
  }
  if (p.layout) return "layout";
  if (p.names.length) return "name";
  return "planned";
}
// ---------- pose library seed (shared with Character Studio) ----------
export const posePresets: {
  id: string;
  name: string;
  tags: string[];
  text: string;
}[] = [
  [
    "contrapposto",
    "Relaxed standing",
    "standing",
    "relaxed contrapposto stand, weight on one leg, one hand resting on the hip",
  ],
  [
    "three-quarter",
    "Three-quarter turn",
    "standing",
    "body angled three-quarter to camera, one foot forward, shoulders back, chin slightly down",
  ],
  [
    "walk",
    "Walking",
    "motion",
    "mid-stride walk toward the viewer, arms swinging naturally",
  ],
  [
    "over-shoulder",
    "Over the shoulder",
    "standing",
    "standing with the back mostly to the viewer, looking back over the shoulder",
  ],
  [
    "lounging",
    "Lounging",
    "sitting",
    "lounging on a sofa, reclining on one elbow, legs extended and crossed at the ankles",
  ],
  [
    "sitting-chair",
    "Sitting on a chair",
    "sitting",
    "sitting upright on a chair, legs crossed at the knee, hands in the lap",
  ],
  [
    "sitting-floor",
    "Sitting on the floor",
    "sitting",
    "sitting on the floor with knees drawn up and arms loosely around them",
  ],
  [
    "leaning",
    "Leaning on a wall",
    "standing",
    "leaning a shoulder against a wall, arms folded, one ankle crossed over the other",
  ],
  [
    "stretch",
    "Stretching",
    "standing",
    "standing overhead stretch, arms raised and hands clasped, slight side bend",
  ],
  [
    "action",
    "Action stance",
    "action",
    "dynamic action stance, low wide stance, one fist forward, body twisted toward the viewer",
  ],
  [
    "running",
    "Running",
    "motion",
    "running at full stride, side-on, arms pumping",
  ],
  ["jumping", "Jumping", "motion", "jump in mid-air, knees tucked, arms up"],
  [
    "peace-sign",
    "Peace sign",
    "gesture",
    "leaning slightly toward the viewer, a peace sign beside the face, a wink",
  ],
  [
    "kneeling",
    "Kneeling",
    "low",
    "kneeling on one knee, the forearm resting on the raised knee",
  ],
  [
    "thinking",
    "Thinking",
    "gesture",
    "standing, one arm across the waist supporting the other elbow, fingers at the chin",
  ],
  [
    "pointing",
    "Pointing",
    "gesture",
    "pointing sharply at something off-panel, other hand on the hip",
  ],
  [
    "looking-up",
    "Looking up",
    "standing",
    "standing still, head tilted back, looking up at the sky",
  ],
  [
    "crouching",
    "Crouching",
    "low",
    "crouching low, one hand on the ground, ready to spring",
  ],
].map(([id, name, tag, text]) => ({ id, name, tags: [tag], text }));
