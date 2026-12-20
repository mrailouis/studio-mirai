import sharp from "sharp";
// Register one stage onto the previous one: uniform scale + translation found by
// coarse-to-fine chamfer matching of line pixels. No quota, no native deps beyond sharp.
export type Fit = { s: number; tx: number; ty: number };
type Mask = { w: number; h: number; on: Uint8Array; pts: Int32Array };
async function mask(input: Buffer, w: number, h: number): Promise<Mask> {
  const px = await sharp(input)
    .flatten({ background: "#fff" })
    .resize(w, h, { fit: "fill" })
    .greyscale()
    .normalise()
    .raw()
    .toBuffer();
  const on = new Uint8Array(w * h);
  const list: number[] = [];
  for (let i = 0; i < w * h; i++)
    if (px[i] < 170) {
      on[i] = 1;
      list.push(i % w, (i / w) | 0);
    }
  return { w, h, on, pts: Int32Array.from(list) };
}
/** Two-pass chamfer distance transform (1, √2). */
export function distance(m: { w: number; h: number; on: Uint8Array }) {
  const { w, h, on } = m,
    d = new Float32Array(w * h),
    INF = 1e6,
    r2 = Math.SQRT2;
  for (let i = 0; i < w * h; i++) d[i] = on[i] ? 0 : INF;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      let v = d[i];
      if (x > 0) v = Math.min(v, d[i - 1] + 1);
      if (y > 0) {
        v = Math.min(v, d[i - w] + 1);
        if (x > 0) v = Math.min(v, d[i - w - 1] + r2);
        if (x < w - 1) v = Math.min(v, d[i - w + 1] + r2);
      }
      d[i] = v;
    }
  for (let y = h - 1; y >= 0; y--)
    for (let x = w - 1; x >= 0; x--) {
      const i = y * w + x;
      let v = d[i];
      if (x < w - 1) v = Math.min(v, d[i + 1] + 1);
      if (y < h - 1) {
        v = Math.min(v, d[i + w] + 1);
        if (x < w - 1) v = Math.min(v, d[i + w + 1] + r2);
        if (x > 0) v = Math.min(v, d[i + w - 1] + r2);
      }
      d[i] = v;
    }
  return d;
}
/** Mean distance from moving line pixels, mapped by f, to the reference lines. */
function score(
  dt: Float32Array,
  ref: Mask,
  mov: Mask,
  f: Fit,
  cap: number,
  step = 1,
) {
  const { w, h } = ref,
    cx = w / 2,
    cy = h / 2,
    ox = f.tx * w,
    oy = f.ty * h;
  let sum = 0,
    n = 0;
  for (let k = 0; k < mov.pts.length; k += 2 * step) {
    const x = Math.round(f.s * (mov.pts[k] - cx) + cx + ox),
      y = Math.round(f.s * (mov.pts[k + 1] - cy) + cy + oy);
    sum +=
      x < 0 || y < 0 || x >= w || y >= h ? cap : Math.min(cap, dt[y * w + x]);
    n++;
  }
  return n ? sum / n : cap;
}
function search(
  dt: Float32Array,
  ref: Mask,
  mov: Mask,
  around: Fit,
  scales: number[],
  shift: number,
  cap: number,
) {
  let best = { f: around, v: Infinity };
  const step = Math.max(1, Math.floor(mov.pts.length / 2 / 3000));
  for (const ds of scales)
    for (let dy = -shift; dy <= shift; dy++)
      for (let dx = -shift; dx <= shift; dx++) {
        const f = {
          s: around.s + ds,
          tx: around.tx + dx / ref.w,
          ty: around.ty + dy / ref.h,
        };
        const v = score(dt, ref, mov, f, cap, step);
        if (v < best.v) best = { f, v };
      }
  return best.f;
}
const range = (a: number, b: number, n: number) =>
  Array.from({ length: n }, (_, i) => a + ((b - a) * i) / (n - 1));
/** Find the fit of `moving` onto `reference` (same aspect) and the drift that remains. */
export async function align(
  reference: Buffer,
  moving: Buffer,
  aspect: number,
  allowFit = true,
) {
  let fit: Fit = { s: 1, tx: 0, ty: 0 };
  const plan: [number, number[], number][] = [
    [96, range(-0.15, 0.15, 13), 14],
    [192, range(-0.02, 0.02, 5), 3],
    [384, range(-0.01, 0.01, 5), 2],
  ];
  let last: { ref: Mask; mov: Mask; dt: Float32Array } | null = null;
  for (const [w, scales, shift] of plan) {
    const h = Math.max(8, Math.round(w / aspect));
    const [ref, mov] = await Promise.all([
      mask(reference, w, h),
      mask(moving, w, h),
    ]);
    if (!ref.pts.length || !mov.pts.length) return { fit, drift: null };
    const dt = distance(ref);
    if (allowFit) fit = search(dt, ref, mov, fit, scales, shift, w / 10);
    last = { ref, mov, dt };
  }
  const { ref, mov, dt } = last!;
  // symmetric: moving → reference and reference → moving (inverse fit)
  const inv: Fit = { s: 1 / fit.s, tx: -fit.tx / fit.s, ty: -fit.ty / fit.s };
  const cap = ref.w / 10;
  const mean =
    (score(dt, ref, mov, fit, cap) + score(distance(mov), mov, ref, inv, cap)) /
    2;
  return { fit, drift: (100 * mean) / Math.hypot(ref.w, ref.h) };
}
/** A transform is safe for full-bleed art only if it covers the whole canvas. */
export function coversCanvas(f: Fit) {
  return (
    f.s >= 1 &&
    Math.abs(f.tx) <= (f.s - 1) / 2 &&
    Math.abs(f.ty) <= (f.s - 1) / 2
  );
}
/** Apply a fit to an image of size w × h, filling uncovered canvas with white. */
export async function warp(input: Buffer, w: number, h: number, f: Fit) {
  const sw = Math.max(1, Math.round(w * f.s)),
    sh = Math.max(1, Math.round(h * f.s));
  const src = await sharp(input)
    .flatten({ background: "#fff" })
    .resize(w, h, { fit: "fill" })
    .resize(sw, sh, { fit: "fill" })
    .removeAlpha()
    .raw()
    .toBuffer();
  const out = Buffer.alloc(w * h * 3, 255);
  const left = Math.round(w / 2 - (f.s * w) / 2 + f.tx * w),
    top = Math.round(h / 2 - (f.s * h) / 2 + f.ty * h);
  for (let y = 0; y < sh; y++) {
    const oy = y + top;
    if (oy < 0 || oy >= h) continue;
    const x0 = Math.max(0, -left),
      x1 = Math.min(sw, w - left);
    if (x1 <= x0) continue;
    src.copy(
      out,
      (oy * w + left + x0) * 3,
      (y * sw + x0) * 3,
      (y * sw + x1) * 3,
    );
  }
  return sharp(out, { raw: { width: w, height: h, channels: 3 } })
    .png()
    .toBuffer();
}
