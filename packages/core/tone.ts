import { z } from "zod";
// Screentone for the author's own page: which closed region gets which tone.
export const regionLabels = [
  "skin",
  "hair",
  "clothing",
  "sky",
  "background",
  "floor",
  "shadow",
  "object",
  "effect",
  "none",
] as const;
export const toneState = z.object({
  page: z.uuid(),
  // the drawing version the regions were found on
  drawing: z.uuid(),
  gap: z.int().min(0).max(8),
  lpi: z.number().min(20).max(120),
  angle: z.int().min(0).max(179),
  regions: z.array(
    z.object({
      id: z.int(),
      area: z.int(),
      cx: z.int(),
      cy: z.int(),
      x: z.int(),
      y: z.int(),
      w: z.int(),
      h: z.int(),
      panel: z.string().nullable(),
    }),
  ),
  assign: z.record(
    z.string(),
    z.object({ label: z.enum(regionLabels), percent: z.int().min(0).max(90) }),
  ),
  suggested: z.boolean(),
  // last native .clip written for this page
  lastClip: z.string().max(1000).optional(),
});
export type ToneState = z.infer<typeof toneState>;
export const suggestion = z.object({
  regions: z
    .array(
      z.object({
        region: z.int(),
        label: z.enum(regionLabels),
        percent: z.int().min(0).max(90),
        why: z.string().max(200),
      }),
    )
    .max(400),
});
export const suggestionJsonSchema = () =>
  z.toJSONSchema(suggestion, { target: "draft-7" });
/** Tone values to offer: the toolset's sheets, else a standard set. */
export function palette(
  tones: { percent: number; lpi: number; name: string }[],
) {
  const set = tones.length
    ? [...new Set(tones.map((t) => t.percent))].sort((a, b) => a - b)
    : [10, 20, 30, 40, 50, 60];
  return [0, ...set];
}
export function suggestPrompt(o: {
  regions: number[];
  palette: number[];
  toolset: string;
  style: string;
  direction: "rtl" | "ltr";
}) {
  return [
    "You are a manga finishing assistant (仕上げ) planning screentone for a page the author inked by hand.",
    "Read the image file regions.png in the current folder: the author's line art with each closed region tinted and numbered in a red circle.",
    "For every numbered region decide what it is (" +
      regionLabels.join(", ") +
      ") and which tone density it should get, choosing only from these values (percent): " +
      o.palette.join(", ") +
      ". Use 0 for no tone (paper white).",
    "Think like a manga finisher: keep faces mostly white, use a light tone for skin shadows only where the line art marks them, medium for hair or dark clothing if it isn't solid black, light or gradient-like values for skies and walls, darker for shadowed areas and night. Keep enough white for contrast and readability; don't tone everything.",
    o.toolset ? "Author's tools: " + o.toolset : "",
    o.style ? "Style: " + o.style : "",
    "Regions to assign: " + o.regions.join(", ") + ".",
    "Return only the structured result, one entry per region.",
  ]
    .filter(Boolean)
    .join("\n");
}
/** Layer name the .clip patcher recognises: "Tone 30% 60lpi 45deg". */
export const toneLayerName = (percent: number, lpi: number, angle: number) =>
  "Tone " + percent + "% " + lpi + "lpi " + angle + "deg";
