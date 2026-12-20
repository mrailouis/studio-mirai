import {
  PDFDocument,
  StandardFonts,
  rgb,
  LineCapStyle,
  pushGraphicsState,
  popGraphicsState,
  moveTo,
  lineTo,
  closePath,
  clip,
  endPath,
  type PDFPage,
  type PDFFont,
} from "pdf-lib";
import {
  pt,
  fitScale,
  geometry,
  round,
  type Paper,
  type Rect,
} from "../core/paper.ts";
import { layout, bbox, type Page, type Pt } from "../core/layout.ts";
import type { PrintStage } from "../core/stages.ts";
// Non-photo blue: guides that disappear when scanned in monochrome.
const blue = rgb(0.4, 0.73, 0.88);
const black = rgb(0, 0, 0);
export type PrintMode =
  | { kind: "true"; correction?: number }
  | { kind: "fit"; target: Paper; margin?: number; correction?: number };
type Pen = {
  page: PDFPage;
  font: PDFFont;
  // mm on the source sheet → PDF points on the output page
  map: (p: Pt) => { x: number; y: number };
  s: number;
};
function pen(
  page: PDFPage,
  font: PDFFont,
  s: number,
  ox: number,
  oy: number,
  height: number,
): Pen {
  return {
    page,
    font,
    s,
    map: ([x, y]) => ({ x: pt(ox + x * s), y: pt(height - (oy + y * s)) }),
  };
}
function line(d: Pen, a: Pt, b: Pt, width: number, color = blue) {
  d.page.drawLine({
    start: d.map(a),
    end: d.map(b),
    thickness: pt(width * d.s),
    color,
    lineCap: LineCapStyle.Butt,
  });
}
function poly(
  d: Pen,
  points: Pt[],
  width: number,
  color = blue,
  dash?: number[],
) {
  const [first, ...rest] = points.map(d.map);
  const path =
    "M " +
    first.x +
    " " +
    -first.y +
    rest.map((p) => " L " + p.x + " " + -p.y).join("") +
    " Z";
  d.page.drawSvgPath(path, {
    x: 0,
    y: 0,
    borderWidth: pt(width * d.s),
    borderColor: color,
    borderDashArray: dash?.map((v) => pt(v * d.s)),
    borderLineCap: LineCapStyle.Butt,
  });
}
const rect = (r: Rect): Pt[] => [
  [r.x, r.y],
  [r.x + r.w, r.y],
  [r.x + r.w, r.y + r.h],
  [r.x, r.y + r.h],
];
function text(d: Pen, value: string, at: Pt, size: number, color = blue) {
  // Standard fonts are WinAnsi; CJK labels arrive with font embedding in M4.
  const safe = value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\x20-\x7e\xa0-\xff]/g, "?");
  const p = d.map(at);
  d.page.drawText(safe, {
    x: p.x,
    y: p.y,
    size: pt(size * d.s),
    font: d.font,
    color,
  });
}
/** トンボ: double corner marks at trim and bleed, plus centre marks, outside the bleed. */
function cropMarks(d: Pen, trim: Rect, bleed: number) {
  const len = 9,
    w = 0.1;
  const corners: [number, number, number, number][] = [
    [trim.x, trim.y, -1, -1],
    [trim.x + trim.w, trim.y, 1, -1],
    [trim.x + trim.w, trim.y + trim.h, 1, 1],
    [trim.x, trim.y + trim.h, -1, 1],
  ];
  for (const [x, y, sx, sy] of corners) {
    for (const off of [0, bleed]) {
      // horizontal arms at the trim and bleed lines
      line(
        d,
        [x + sx * bleed, y + sy * off],
        [x + sx * (bleed + len), y + sy * off],
        w,
        black,
      );
      line(
        d,
        [x + sx * off, y + sy * bleed],
        [x + sx * off, y + sy * (bleed + len)],
        w,
        black,
      );
    }
  }
  const cx = trim.x + trim.w / 2,
    cy = trim.y + trim.h / 2;
  for (const sy of [-1, 1]) {
    const y = sy < 0 ? trim.y - bleed : trim.y + trim.h + bleed;
    line(d, [cx, y], [cx, y + sy * len], w, black);
    line(
      d,
      [cx - 5, y + sy * len * 0.5],
      [cx + 5, y + sy * len * 0.5],
      w,
      black,
    );
  }
  for (const sx of [-1, 1]) {
    const x = sx < 0 ? trim.x - bleed : trim.x + trim.w + bleed;
    line(d, [x, cy], [x + sx * len, cy], w, black);
    line(
      d,
      [x + sx * len * 0.5, cy - 5],
      [x + sx * len * 0.5, cy + 5],
      w,
      black,
    );
  }
}
/** A 100 mm check ruler with 1 mm ticks. */
function ruler(d: Pen, at: Pt, vertical = false) {
  const [x, y] = at,
    p = (a: number, b: number): Pt =>
      vertical ? [x + b, y + a] : [x + a, y + b];
  line(d, p(0, 0), p(100, 0), 0.15, black);
  for (let i = 0; i <= 100; i++)
    line(d, p(i, 0), p(i, i % 10 ? -1 : i % 50 ? -2 : -3), 0.1, black);
}
function sheetGuides(d: Pen, paper: Paper, dx: number) {
  const g = geometry(paper);
  const shift = (r: Rect): Rect => ({ ...r, x: r.x + dx });
  if (g.trim && g.bleed) {
    poly(d, rect(shift(g.bleed)), 0.12);
    poly(d, rect(shift(g.trim)), 0.2);
    cropMarks(d, shift(g.trim), paper.bleed);
  }
  poly(d, rect(shift(g.frame)), 0.2, blue, [2, 1]);
  return g;
}
async function document(
  sheets: { w: number; h: number },
  mode: PrintMode,
  count: number,
) {
  const doc = await PDFDocument.create();
  doc.setTitle("Studio Mirai print");
  doc.setCreator("STUDIO MIRAI");
  doc.setProducer("STUDIO MIRAI");
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const out = mode.kind === "fit" ? mode.target.sheet : sheets;
  const s =
    mode.kind === "fit"
      ? fitScale(sheets, out, mode.margin ?? 5) * (mode.correction ?? 1)
      : (mode.correction ?? 1);
  const ox = (out.w - sheets.w * s) / 2,
    oy = (out.h - sheets.h * s) / 2;
  const pages = Array.from({ length: count }, () => {
    const page = doc.addPage([pt(out.w), pt(out.h)]);
    return pen(page, font, s, ox, oy, out.h);
  });
  const label =
    mode.kind === "fit"
      ? "Scaled " +
        round(s * 100, 1) +
        "% (x" +
        round(s, 4) +
        ") to " +
        mode.target.name
      : mode.correction && mode.correction !== 1
        ? "True size 1:1 with printer correction x" + round(mode.correction, 4)
        : "True size 1:1 (100%) - disable 'fit to page' when printing";
  return { doc, pages, s, label };
}
/** Print a page's paper guides and panel borders. Spreads print as two sheets. */
/**
 * Print a page: paper guides, panel borders and, for a stage, each panel's image clipped
 * to its panel. "transfer" prints everything in light blue to draw straight over.
 */
export async function printPage(
  p: Page,
  direction: "rtl" | "ltr",
  papers: Paper[],
  mode: PrintMode,
  stage: PrintStage = "frames",
  images: Record<string, Uint8Array> = {},
) {
  const { panels, paper } = layout(p, direction, papers);
  const sheet = { w: paper.sheet.w, h: paper.sheet.h };
  const n = p.spread ? 2 : 1;
  const { doc, pages, label } = await document(sheet, mode, n);
  const embedded = Object.fromEntries(
    await Promise.all(
      Object.entries(images).map(
        async ([k, v]) => [k, await doc.embedPng(v)] as const,
      ),
    ),
  );
  const lines = stage === "transfer" ? blue : black;
  pages.forEach((d, i) => {
    // Sheet i covers x ∈ [i·w, (i+1)·w] of the spread; draw everything shifted.
    const dx = -i * sheet.w;
    const shifted: Pen = { ...d, map: ([x, y]) => d.map([x + dx, y]) };
    const g = sheetGuides(d, paper, 0);
    for (const panel of panels) {
      const img = embedded[panel.id];
      if (img) {
        const b = bbox(panel.poly);
        const pts = panel.poly.map(shifted.map);
        d.page.pushOperators(
          pushGraphicsState(),
          moveTo(pts[0].x, pts[0].y),
          ...pts.slice(1).map((q) => lineTo(q.x, q.y)),
          closePath(),
          clip(),
          endPath(),
        );
        const lo = shifted.map([b.x, b.y + b.h]),
          hi = shifted.map([b.x + b.w, b.y]);
        d.page.drawImage(img, {
          x: lo.x,
          y: lo.y,
          width: hi.x - lo.x,
          height: hi.y - lo.y,
        });
        d.page.pushOperators(popGraphicsState());
      }
    }
    for (const panel of panels) {
      if (panel.border) poly(shifted, panel.poly, p.border, lines);
      else poly(shifted, panel.poly, 0.15, blue, [1, 1]);
      const [x, y] = panel.poly.reduce((m, q) =>
        q[1] < m[1] || (q[1] === m[1] && q[0] < m[0]) ? q : m,
      );
      text(shifted, String(panel.order), [x + 2.5, y + 5], 3.2);
    }
    const foot =
      (g.trim ? g.trim.y + g.trim.h : g.frame.y + g.frame.h) + paper.bleed + 12;
    const left = g.trim ? g.trim.x : g.frame.x;
    if (foot + 3 < sheet.h) ruler(d, [left, foot]);
    text(
      d,
      "STUDIO MIRAI  |  " +
        paper.name +
        (n > 1 ? "  |  sheet " + (i + 1) + "/2" : "") +
        "  |  " +
        label +
        (stage === "frames" ? "" : "  |  " + stage),
      [left, Math.min(sheet.h - 2, foot + 6)],
      2.4,
    );
  });
  return doc.save();
}
/** Calibration test sheet: rulers on both axes, frame and trim outlines. */
export async function testSheet(paper: Paper, mode: PrintMode) {
  const { doc, pages, label } = await document(paper.sheet, mode, 1);
  const d = pages[0],
    g = sheetGuides(d, paper, 0);
  const f = g.frame;
  ruler(d, [f.x + (f.w - 100) / 2, f.y + 30]);
  ruler(d, [f.x + 30, f.y + (f.h - 100) / 2], true);
  poly(
    d,
    rect({ x: f.x + f.w / 2 - 25, y: f.y + f.h / 2 - 25, w: 50, h: 50 }),
    0.2,
    black,
  );
  text(
    d,
    "Measure each ruler: 100 mm. Square: 50 x 50 mm.",
    [f.x + 8, f.y + 12],
    3.5,
    black,
  );
  text(
    d,
    "Frame " +
      paper.frame.w +
      " x " +
      paper.frame.h +
      " mm" +
      (paper.trim
        ? "  |  Trim " + paper.trim.w + " x " + paper.trim.h + " mm"
        : ""),
    [f.x + 8, f.y + 18],
    3,
    black,
  );
  text(
    d,
    "STUDIO MIRAI  |  " + paper.name + "  |  " + label,
    [f.x + 8, f.y + f.h - 6],
    2.6,
  );
  return doc.save();
}
