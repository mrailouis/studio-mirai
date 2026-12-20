import { z } from "zod";
// All geometry is millimetres from the sheet's top-left corner.
export type Rect = { x: number; y: number; w: number; h: number };
const mm = z.number().positive().max(2000);
export const paper = z
  .object({
    id: z.string().regex(/^[a-z0-9-]{1,40}$/),
    name: z.string().trim().min(1).max(80),
    sheet: z.object({ w: mm, h: mm }),
    // Plain office paper has no trim; the frame is then centred on the sheet.
    trim: z.object({ w: mm, h: mm }).nullable(),
    bleed: z.number().min(0).max(20),
    frame: z.object({ w: mm, h: mm }),
    custom: z.boolean().default(false),
  })
  .refine(
    (p) =>
      (p.trim ?? p.sheet).w >= p.frame.w &&
      (p.trim ?? p.sheet).h >= p.frame.h &&
      (!p.trim ||
        (p.trim.w + 2 * p.bleed <= p.sheet.w &&
          p.trim.h + 2 * p.bleed <= p.sheet.h)),
    { message: "frame ≤ trim, trim + bleed ≤ sheet" },
  );
export type Paper = z.infer<typeof paper>;
const preset = (
  id: string,
  name: string,
  sheet: [number, number],
  trim: [number, number] | null,
  frame: [number, number],
  bleed = 3,
): Paper => ({
  id,
  name,
  sheet: { w: sheet[0], h: sheet[1] },
  trim: trim && { w: trim[0], h: trim[1] },
  bleed: trim ? bleed : 0,
  frame: { w: frame[0], h: frame[1] },
  custom: false,
});
// Common values (SPEC §7, unverified against a manufacturer); calibrate for real paper.
export const presets: Paper[] = [
  preset(
    "jp-b4-commercial",
    "JP B4 manuscript · commercial",
    [257, 364],
    [220, 310],
    [180, 270],
  ),
  preset(
    "jp-b4-doujin",
    "JP B4 → B5 doujinshi",
    [257, 364],
    [182, 257],
    [150, 220],
  ),
  preset(
    "jp-a4-manuscript",
    "JP A4 manuscript · B5 output",
    [210, 297],
    [182, 257],
    [150, 220],
  ),
  preset(
    "jp-b5-manuscript",
    "JP B5 manuscript · A5 output",
    [182, 257],
    [148, 210],
    [120, 180],
  ),
  preset("b5-tankobon", "B5 tankōbon", [222, 297], [182, 257], [150, 220]),
  preset("a5-tankobon", "A5 tankōbon", [168, 230], [148, 210], [120, 180]),
  preset("b6-tankobon", "B6 tankōbon", [148, 202], [128, 182], [104, 154]),
  preset("iso-a4", "ISO A4 plain", [210, 297], null, scaledFrame([210, 297])),
  preset(
    "us-letter",
    "US Letter plain",
    [215.9, 279.4],
    null,
    scaledFrame([215.9, 279.4]),
  ),
  preset(
    "us-legal",
    "US Legal plain",
    [215.9, 355.6],
    null,
    scaledFrame([215.9, 355.6]),
  ),
];
// Plain office sheets a home printer can take; manuscript pages fit onto these.
export const printable = ["iso-a4", "us-letter", "us-legal"] as const;
// Plain sheets carry the commercial B4 frame reduced to fit the sheet's printable area.
function scaledFrame([w, h]: [number, number]): [number, number] {
  const s = fitScale({ w: 257, h: 364 }, { w, h }, 0);
  return [round(180 * s), round(270 * s)];
}
export function round(v: number, places = 2) {
  return Math.round(v * 10 ** places) / 10 ** places;
}
export function findPaper(id: string, custom: Paper[] = []) {
  return [...presets, ...custom].find((p) => p.id === id) ?? presets[0];
}
const centred = (
  outer: { w: number; h: number },
  w: number,
  h: number,
): Rect => ({
  x: (outer.w - w) / 2,
  y: (outer.h - h) / 2,
  w,
  h,
});
export function geometry(p: Paper) {
  const trim = p.trim ? centred(p.sheet, p.trim.w, p.trim.h) : null;
  const bleed = trim && grow(trim, p.bleed);
  const frame = centred(p.sheet, p.frame.w, p.frame.h);
  return { sheet: { w: p.sheet.w, h: p.sheet.h }, trim, bleed, frame };
}
export type Geometry = ReturnType<typeof geometry>;
export function grow(r: Rect, d: number): Rect {
  return { x: r.x - d, y: r.y - d, w: r.w + 2 * d, h: r.h + 2 * d };
}
/** Largest uniform scale that fits `from` inside `to` less a printer margin on every side. */
export function fitScale(
  from: { w: number; h: number },
  to: { w: number; h: number },
  margin = 5,
) {
  return Math.min((to.w - 2 * margin) / from.w, (to.h - 2 * margin) / from.h);
}
export const pt = (v: number) => (v * 72) / 25.4;
/** A double-page spread joins two sheets at the spine: right page on the right. */
export function spread(g: Geometry) {
  return { ...g, sheet: { w: g.sheet.w * 2, h: g.sheet.h } };
}
/** Printer calibration: measured length of a 100 mm test line → correction factor. */
export function correction(measured: number, expected = 100) {
  if (!(measured > expected * 0.9 && measured < expected * 1.1))
    throw Error("Measurement outside ±10 %");
  return expected / measured;
}
