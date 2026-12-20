import sharp from "sharp";
import { distance } from "./align.ts";
// Screentone regions: the closed white areas of the author's own line art, inside the panels.
export type Region = {
  id: number;
  area: number;
  x: number;
  y: number;
  w: number;
  h: number;
  cx: number;
  cy: number;
  panel: string | null;
};
export type RegionMap = {
  w: number;
  h: number;
  labels: Int32Array;
  regions: Region[];
};
type Poly = { id: string; poly: [number, number][] };
function inside(px: number, py: number, poly: [number, number][]) {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i],
      [xj, yj] = poly[j];
    if (yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi)
      c = !c;
  }
  return c;
}
/**
 * Label closed regions at a working resolution. `gap` closes breaks in the line art up to that
 * many working pixels; panels are polygons in mm on a sheet of `sheet` mm.
 */
export async function findRegions(
  drawing: Buffer,
  panels: Poly[],
  sheet: { w: number; h: number },
  workDpi = 150,
  gap = 2,
): Promise<RegionMap> {
  const w = Math.round((sheet.w / 25.4) * workDpi),
    h = Math.round((sheet.h / 25.4) * workDpi);
  const k = w / sheet.w;
  const g = await sharp(drawing, { limitInputPixels: 300e6 })
    .resize(w, h, { fit: "fill" })
    .greyscale()
    .raw()
    .toBuffer();
  const ink = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) ink[i] = g[i] < 128 ? 1 : 0;
  const d = distance({ w, h, on: ink });
  // inside any panel?
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="100%" height="100%" fill="#000"/>${panels
    .map(
      (p) =>
        `<polygon fill="#fff" points="${p.poly.map(([x, y]) => (x * k).toFixed(1) + "," + (y * k).toFixed(1)).join(" ")}"/>`,
    )
    .join("")}</svg>`;
  const inPanel = await sharp(Buffer.from(svg)).greyscale().raw().toBuffer();
  const labels = new Int32Array(w * h);
  const open = (i: number) => labels[i] === 0 && inPanel[i] > 127 && d[i] > gap;
  const regions: Region[] = [];
  const min = Math.max(20, Math.round(w * h * 0.0003));
  const stack = new Int32Array(w * h);
  let next = 1;
  for (let start = 0; start < w * h; start++) {
    if (!open(start)) continue;
    const id = next++;
    let top = 0,
      area = 0,
      sx = 0,
      sy = 0,
      x0 = w,
      y0 = h,
      x1 = 0,
      y1 = 0;
    stack[top++] = start;
    labels[start] = id;
    while (top) {
      const i = stack[--top];
      const x = i % w,
        y = (i / w) | 0;
      area++;
      sx += x;
      sy += y;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
      for (const n of [
        x > 0 ? i - 1 : -1,
        x < w - 1 ? i + 1 : -1,
        y > 0 ? i - w : -1,
        y < h - 1 ? i + w : -1,
      ])
        if (n >= 0 && open(n)) {
          labels[n] = id;
          stack[top++] = n;
        }
    }
    regions.push({
      id,
      area,
      x: x0,
      y: y0,
      w: x1 - x0 + 1,
      h: y1 - y0 + 1,
      cx: Math.round(sx / area),
      cy: Math.round(sy / area),
      panel: null,
    });
  }
  // drop specks: their pixels go back to 0 (unassigned)
  const keep = new Set(regions.filter((r) => r.area >= min).map((r) => r.id));
  for (let i = 0; i < w * h; i++)
    if (labels[i] && !keep.has(labels[i])) labels[i] = 0;
  // renumber 1..n in reading-friendly order (top to bottom, then by panel x)
  const kept = regions
    .filter((r) => keep.has(r.id))
    .sort((a, b) => a.cy - b.cy || b.cx - a.cx);
  const remap = new Map(kept.map((r, n) => [r.id, n + 1]));
  for (let i = 0; i < w * h; i++)
    if (labels[i]) labels[i] = remap.get(labels[i])!;
  return {
    w,
    h,
    labels,
    regions: kept.map((r, n) => ({
      ...r,
      id: n + 1,
      panel: panels.find((p) => inside(r.cx / k, r.cy / k, p.poly))?.id ?? null,
    })),
  };
}
const hue = (id: number) => (id * 137.508) % 360;
/** The drawing with each region tinted and numbered: for the author and for the editor to read. */
export async function overlay(
  drawing: Buffer,
  map: RegionMap,
  percent: Record<number, number> = {},
) {
  const { w, h, labels, regions } = map;
  const base = await sharp(drawing, { limitInputPixels: 300e6 })
    .resize(w, h, { fit: "fill" })
    .greyscale()
    .raw()
    .toBuffer();
  const rgb = Buffer.alloc(w * h * 3);
  const col = new Map(
    regions.map((r) => {
      const a = (hue(r.id) * Math.PI) / 180;
      return [
        r.id,
        [
          180 + 60 * Math.cos(a),
          180 + 60 * Math.cos(a + 2.1),
          180 + 60 * Math.cos(a + 4.2),
        ].map(Math.round),
      ];
    }),
  );
  for (let i = 0; i < w * h; i++) {
    const v = base[i];
    const c = labels[i] ? col.get(labels[i]) : null;
    const p = labels[i] ? (percent[labels[i]] ?? -1) : -1;
    // assigned tone shows as grey; unassigned regions keep their tint
    const t =
      p > 0
        ? [255 - p * 2.2, 255 - p * 2.2, 255 - p * 2.2]
        : c && p !== 0
          ? c
          : [255, 255, 255];
    const m = v < 128 ? 0 : 1;
    rgb[i * 3] = m ? t[0] : 0;
    rgb[i * 3 + 1] = m ? t[1] : 0;
    rgb[i * 3 + 2] = m ? t[2] : 0;
  }
  const fs = Math.max(12, Math.round(w / 70));
  const nums = regions
    .map(
      (r) =>
        `<g><circle cx="${r.cx}" cy="${r.cy}" r="${fs * 0.85}" fill="#fff" stroke="#c8312b" stroke-width="2"/><text x="${r.cx}" y="${r.cy + fs * 0.36}" font-family="Arial" font-weight="700" font-size="${fs}" text-anchor="middle" fill="#c8312b">${r.id}</text></g>`,
    )
    .join("");
  return sharp(rgb, { raw: { width: w, height: h, channels: 3 } })
    .composite([
      {
        input: Buffer.from(
          `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">${nums}</svg>`,
        ),
      },
    ])
    .png()
    .toBuffer();
}
/**
 * One tone value's coverage at output size: its regions, grown under the ink lines (never into
 * another region), as a 0/255 mask.
 */
export function toneMask(
  map: RegionMap,
  ids: Set<number>,
  outW: number,
  outH: number,
  tuck = 3,
) {
  const { w, h, labels } = map;
  const own = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) own[i] = ids.has(labels[i]) ? 1 : 0;
  const d = distance({ w, h, on: own });
  const grown = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++)
    grown[i] = own[i] || (labels[i] === 0 && d[i] <= tuck) ? 255 : 0;
  // nearest-neighbour upscale; the edges fall inside the ink lines
  const out = Buffer.alloc(outW * outH);
  for (let y = 0; y < outH; y++) {
    const sy = Math.min(h - 1, ((y * h) / outH) | 0) * w;
    for (let x = 0; x < outW; x++)
      out[y * outW + x] = grown[sy + Math.min(w - 1, ((x * w) / outW) | 0)];
  }
  return out;
}
/** Printed dots: an AM halftone at `lpi` and `angle` over a mask, black on white, at `dpi`. */
export function dots(
  mask: Uint8Array | Buffer,
  w: number,
  h: number,
  percent: number,
  lpi: number,
  angle: number,
  dpi: number,
) {
  const out = Buffer.alloc(w * h, 255);
  const cell = dpi / lpi;
  const r2 = (cell * cell * (percent / 100)) / Math.PI;
  const a = (angle * Math.PI) / 180,
    c = Math.cos(a),
    s = Math.sin(a);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (!mask[i]) continue;
      const u = (x * c + y * s) / cell,
        v = (-x * s + y * c) / cell;
      const du = (u - Math.round(u)) * cell,
        dv = (v - Math.round(v)) * cell;
      if (du * du + dv * dv <= r2) out[i] = 0;
    }
  return out;
}
