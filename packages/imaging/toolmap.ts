import sharp from "sharp";
import { distance } from "./align.ts";
// Suggested tool map: colour each inked pixel by the job it does, from stroke width and
// whether it sits on the figure. A guide for which tool goes where, not a ground truth.
export const toolClasses = ["black", "figure", "face", "background"] as const;
export type ToolClass = (typeof toolClasses)[number];
export const toolColours: Record<ToolClass, [number, number, number]> = {
  black: [34, 139, 34],
  figure: [214, 39, 40],
  face: [148, 103, 189],
  background: [31, 119, 180],
};
/** Grow a mask by r pixels (distance transform from the mask). */
function grow(on: Uint8Array, w: number, h: number, r: number) {
  const d = distance({ w, h, on });
  const out = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) out[i] = d[i] <= r ? 1 : 0;
  return out;
}
export async function classify(
  ink: Buffer,
  // figure mask (white = figure), same aspect; null treats everything as figure
  figure: Buffer | null,
  pxPerMm: number,
) {
  const { data, info } = await sharp(ink)
    .flatten({ background: "#fff" })
    .greyscale()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const w = info.width,
    h = info.height,
    n = w * h;
  const on = new Uint8Array(n),
    white = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    on[i] = data[i] < 128 ? 1 : 0;
    white[i] = 1 - on[i];
  }
  // distance from each ink pixel to the paper = half the stroke width there
  const half = distance({ w, h, on: white });
  const core = (mm: number) => {
    const m = new Uint8Array(n);
    for (let i = 0; i < n; i++) m[i] = on[i] && half[i] > mm * pxPerMm ? 1 : 0;
    return grow(m, w, h, mm * pxPerMm + 1);
  };
  const fills = core(0.6); // strokes wider than ~1.2 mm are filled areas (ベタ)
  const bold = core(0.17); // wider than ~0.35 mm: contour pens
  let fg: Uint8Array | null = null;
  if (figure) {
    const m = await sharp(figure)
      .resize(w, h, { fit: "fill" })
      .greyscale()
      .raw()
      .toBuffer();
    fg = new Uint8Array(n);
    for (let i = 0; i < n; i++) fg[i] = m[i] > 127 ? 1 : 0;
  }
  const out = Buffer.alloc(n * 3, 255);
  const counts: Record<ToolClass, number> = {
    black: 0,
    figure: 0,
    face: 0,
    background: 0,
  };
  for (let i = 0; i < n; i++) {
    if (!on[i]) continue;
    const c: ToolClass = fills[i]
      ? "black"
      : fg && !fg[i]
        ? "background"
        : bold[i]
          ? "figure"
          : "face";
    counts[c]++;
    const [r, g, b] = toolColours[c];
    out[i * 3] = r;
    out[i * 3 + 1] = g;
    out[i * 3 + 2] = b;
  }
  return {
    png: await sharp(out, { raw: { width: w, height: h, channels: 3 } })
      .png()
      .toBuffer(),
    counts,
  };
}
