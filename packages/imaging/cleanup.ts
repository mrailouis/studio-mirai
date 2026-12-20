import sharp from "sharp";
import { createHash } from "node:crypto";
import { align, warp } from "./align.ts";
// Scan-in clean-up for the author's own drawing: drop out non-photo blue, deskew and register
// to the page's panel borders, then threshold to clean monochrome at print resolution.
export type CleanupOptions = {
  // remove light-blue construction lines and printed guides
  dropBlue: boolean;
  // 0-255: darker than this becomes ink
  threshold: number;
  // remove isolated specks (median filter)
  despeckle: boolean;
  // search a small rotation range to straighten scans
  deskew: boolean;
};
export const defaultCleanup: CleanupOptions = {
  dropBlue: true,
  threshold: 150,
  despeckle: true,
  deskew: true,
};
export type CleanupReport = {
  inputSha256: string;
  outputSha256: string;
  input: { width: number; height: number; format: string };
  output: { width: number; height: number; dpi: number };
  rotation: number;
  scale: number;
  shift: { x: number; y: number };
  // line distance to the panel borders after registration, % of page diagonal; null = no borders found
  drift: number | null;
  steps: string[];
};
const sha = (b: Buffer) => createHash("sha256").update(b).digest("hex");
/** Pixels where blue clearly dominates (non-photo blue pencil, printed guides) become white. */
async function dropBlue(input: Buffer) {
  const { data, info } = await sharp(input)
    .flatten({ background: "#fff" })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  for (let i = 0; i < data.length; i += 3) {
    const r = data[i],
      g = data[i + 1],
      b = data[i + 2];
    // blue-ish and not dark: construction blue, not black ink
    if (b > r + 25 && b > 110 && b - Math.min(r, g) > 30)
      data[i] = data[i + 1] = data[i + 2] = 255;
  }
  return sharp(data, {
    raw: { width: info.width, height: info.height, channels: 3 },
  })
    .png()
    .toBuffer();
}
/** Skew angle (degrees, to rotate by) that makes the dark pixels' row and column profiles sharpest. */
export async function skew(
  img: Buffer,
  w: number,
  h: number,
  range = 4,
  step = 0.1,
) {
  const px = await sharp(img)
    .resize(w, h, { fit: "fill" })
    .greyscale()
    .raw()
    .toBuffer();
  const xs: number[] = [],
    ys: number[] = [];
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      if (px[y * w + x] < 110) (xs.push(x - w / 2), ys.push(y - h / 2));
  if (xs.length < 50) return 0;
  const size = Math.ceil(Math.hypot(w, h)) + 2;
  let best = 0,
    bestScore = -1;
  for (let a = -range; a <= range + 1e-9; a += step) {
    const t = (a * Math.PI) / 180,
      c = Math.cos(t),
      sn = Math.sin(t);
    const rows = new Float64Array(size),
      cols = new Float64Array(size);
    for (let i = 0; i < xs.length; i++) {
      // where this pixel lands after rotating the image by a (y down, clockwise positive)
      const rx = xs[i] * c - ys[i] * sn,
        ry = xs[i] * sn + ys[i] * c;
      rows[Math.round(ry + size / 2)]++;
      cols[Math.round(rx + size / 2)]++;
    }
    let score = 0;
    for (let i = 0; i < size; i++)
      score += rows[i] * rows[i] + cols[i] * cols[i];
    if (score > bestScore) {
      bestScore = score;
      best = Math.round(a * 10) / 10;
    }
  }
  return best;
}
/** Only long horizontal and vertical ink runs (panel borders), as black on white. */
async function straightRuns(img: Buffer, w: number, h: number) {
  const px = await sharp(img).greyscale().raw().toBuffer();
  const out = Buffer.alloc(w * h, 255);
  const minX = Math.round(w * 0.08),
    minY = Math.round(h * 0.06);
  const dark = (i: number) => px[i] < 128;
  for (let y = 0; y < h; y++) {
    let start = -1;
    for (let x = 0; x <= w; x++) {
      const on = x < w && dark(y * w + x);
      if (on && start < 0) start = x;
      if (!on && start >= 0) {
        if (x - start >= minX) out.fill(0, y * w + start, y * w + x);
        start = -1;
      }
    }
  }
  for (let x = 0; x < w; x++) {
    let start = -1;
    for (let y = 0; y <= h; y++) {
      const on = y < h && dark(y * w + x);
      if (on && start < 0) start = y;
      if (!on && start >= 0) {
        if (y - start >= minY)
          for (let k = start; k < y; k++) out[k * w + x] = 0;
        start = -1;
      }
    }
  }
  return sharp(out, { raw: { width: w, height: h, channels: 1 } })
    .png()
    .toBuffer();
}
/** The w × h window at the centre of an image after sharp's rotate grew its canvas. */
function centre(_img: Buffer, w: number, h: number, angle: number) {
  const t = (Math.abs(angle) * Math.PI) / 180;
  const W = Math.ceil(w * Math.cos(t) + h * Math.sin(t)),
    H = Math.ceil(w * Math.sin(t) + h * Math.cos(t));
  return {
    left: Math.max(0, Math.floor((W - w) / 2)),
    top: Math.max(0, Math.floor((H - h) / 2)),
    width: w,
    height: h,
  };
}
export async function cleanup(
  input: Buffer,
  // the page's panel borders as black lines on white, sheet-sized (any resolution)
  frames: Buffer,
  sheet: { w: number; h: number },
  dpi: number,
  o: CleanupOptions = defaultCleanup,
): Promise<{ png: Buffer; report: CleanupReport }> {
  const meta = await sharp(input).metadata();
  const steps: string[] = [];
  let img = await sharp(input).rotate().png().toBuffer();
  if (o.dropBlue) {
    img = await dropBlue(img);
    steps.push("dropped non-photo blue");
  }
  img = await sharp(img)
    .flatten({ background: "#fff" })
    .greyscale()
    .normalise()
    .png()
    .toBuffer();
  steps.push("greyscale, normalised");
  // work on a small copy to find rotation + fit against the frames
  const aspect = sheet.w / sheet.h;
  const W = 900,
    H = Math.round(W / aspect);
  const small = await sharp(img).resize(W, H, { fit: "fill" }).png().toBuffer();
  const ref = await sharp(frames)
    .resize(W, H, { fit: "fill" })
    .png()
    .toBuffer();
  const angle = o.deskew ? await skew(small, W, H) : 0;
  const turned = angle
    ? await sharp(small)
        .rotate(angle, { background: "#fff" })
        .extract(centre(small, W, H, angle))
        .resize(W, H, { fit: "fill" })
        .png()
        .toBuffer()
    : small;
  // fit the frame lines onto the drawing (every border should land on an inked line; the
  // drawing's interior doesn't pull the fit), then invert it to move the drawing instead
  const a = await align(await straightRuns(turned, W, H), ref, aspect);
  const best = {
    angle,
    fit:
      a.drift === null
        ? { s: 1, tx: 0, ty: 0 }
        : { s: 1 / a.fit.s, tx: -a.fit.tx / a.fit.s, ty: -a.fit.ty / a.fit.s },
    drift: a.drift,
  };
  const outW = Math.round((sheet.w / 25.4) * dpi),
    outH = Math.round((sheet.h / 25.4) * dpi);
  const big = await sharp(img)
    .resize(outW, outH, { fit: "fill" })
    .png()
    .toBuffer();
  let full = best.angle
    ? await sharp(big)
        .rotate(best.angle, { background: "#fff" })
        .extract(centre(big, outW, outH, best.angle))
        .png()
        .toBuffer()
    : big;
  if (best.angle) steps.push("rotated " + best.angle + "°");
  if (
    best.drift !== null &&
    (Math.abs(best.fit.s - 1) > 0.001 ||
      Math.abs(best.fit.tx) > 0.0005 ||
      Math.abs(best.fit.ty) > 0.0005)
  ) {
    full = await warp(full, outW, outH, best.fit);
    steps.push(
      "registered to panel borders (scale " + best.fit.s.toFixed(4) + ")",
    );
  }
  let mono = sharp(full).greyscale();
  if (o.despeckle) {
    mono = mono.median(3);
    steps.push("despeckled");
  }
  const png = await mono
    .threshold(o.threshold)
    .toColourspace("b-w")
    .png({ compressionLevel: 9 })
    .toBuffer();
  steps.push("threshold " + o.threshold + ", 1-bit at " + dpi + " dpi");
  return {
    png,
    report: {
      inputSha256: sha(input),
      outputSha256: sha(png),
      input: {
        width: meta.width ?? 0,
        height: meta.height ?? 0,
        format: meta.format ?? "unknown",
      },
      output: { width: outW, height: outH, dpi },
      rotation: best.angle,
      scale: best.fit.s,
      shift: { x: best.fit.tx, y: best.fit.ty },
      drift: best.drift === null ? null : Math.round(best.drift * 100) / 100,
      steps,
    },
  };
}
