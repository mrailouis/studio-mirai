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
import { tilePlan, type Tile } from "../core/tiles.ts";
import fontkit from "@pdf-lib/fontkit";
import en from "../i18n/locales/en.json" with { type: "json" };
import ja from "../i18n/locales/ja.json" with { type: "json" };
import {
  resolveRoles,
  sortGreys,
  type Profile,
  type Role,
} from "../core/materials.ts";
import {
  toolClasses,
  toolColours,
  type ToolClass,
} from "../imaging/toolmap.ts";
// Non-photo blue: guides that disappear when scanned in monochrome.
export const blue = rgb(0.4, 0.73, 0.88);
export const black = rgb(0, 0, 0);
export type PrintMode =
  | { kind: "true"; correction?: number }
  | { kind: "fit"; target: Paper; margin?: number; correction?: number }
  // true size, split across smaller printer sheets with overlap and registration marks
  | {
      kind: "tiled";
      target: Paper;
      margin?: number;
      overlap?: number;
      correction?: number;
    };
// A Unicode font (M PLUS 1p) for Japanese labels; Helvetica + ASCII when absent.
let unicodeFont: Uint8Array | null = null;
export function setFont(bytes: Uint8Array | null) {
  unicodeFont = bytes;
}
export const unicodeReady = () => !!unicodeFont;
export const fontBytes = () => unicodeFont;
export type Pen = {
  page: PDFPage;
  font: PDFFont;
  // mm on the source sheet → PDF points on the output page
  map: (p: Pt) => { x: number; y: number };
  s: number;
};
export function pen(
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
export function line(d: Pen, a: Pt, b: Pt, width: number, color = blue) {
  d.page.drawLine({
    start: d.map(a),
    end: d.map(b),
    thickness: pt(width * d.s),
    color,
    lineCap: LineCapStyle.Butt,
  });
}
export function poly(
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
export function text(
  d: Pen,
  value: string,
  at: Pt,
  size: number,
  color = blue,
) {
  // Helvetica is WinAnsi only; with the Unicode font everything prints as written.
  const safe = unicodeFont
    ? value
    : value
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
export function cropMarks(d: Pen, trim: Rect, bleed: number) {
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
export function sheetGuides(d: Pen, paper: Paper, dx: number) {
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
async function embedFont(doc: PDFDocument) {
  if (!unicodeFont) return doc.embedFont(StandardFonts.Helvetica);
  doc.registerFontkit(fontkit);
  // Full embed: pdf-lib's fontkit subsetting drops glyphs from this font.
  return doc.embedFont(unicodeFont, { subset: false });
}
export type Entry = {
  d: Pen;
  // which sheet of a spread
  sheet: number;
  tile?: { t: Tile; plan: ReturnType<typeof tilePlan>; page: Pen };
};
export async function document(
  sheets: { w: number; h: number },
  mode: PrintMode,
  count: number,
) {
  const doc = await PDFDocument.create();
  doc.setTitle("Studio Mirai print");
  doc.setCreator("STUDIO MIRAI");
  doc.setProducer("STUDIO MIRAI");
  const font = await embedFont(doc);
  const entries: Entry[] = [];
  let label: string;
  let s: number;
  if (mode.kind === "tiled") {
    s = mode.correction ?? 1;
    const plan = tilePlan(
      sheets,
      mode.target.sheet,
      mode.margin ?? 5,
      mode.overlap ?? 10,
    );
    for (let sheet = 0; sheet < count; sheet++)
      for (const t of plan.tiles) {
        const page = doc.addPage([pt(plan.sheet.w), pt(plan.sheet.h)]);
        entries.push({
          d: pen(
            page,
            font,
            s,
            plan.margin - t.x * s,
            plan.margin - t.y * s,
            plan.sheet.h,
          ),
          sheet,
          tile: { t, plan, page: pen(page, font, 1, 0, 0, plan.sheet.h) },
        });
      }
    label =
      "True size 1:1 on " +
      plan.tiles.length +
      " sheets of " +
      mode.target.name +
      " - print at 100%, trim each sheet on the dashed line, align the crosses";
  } else {
    const out = mode.kind === "fit" ? mode.target.sheet : sheets;
    s =
      mode.kind === "fit"
        ? fitScale(sheets, out, mode.margin ?? 5) * (mode.correction ?? 1)
        : (mode.correction ?? 1);
    const ox = (out.w - sheets.w * s) / 2,
      oy = (out.h - sheets.h * s) / 2;
    for (let sheet = 0; sheet < count; sheet++) {
      const page = doc.addPage([pt(out.w), pt(out.h)]);
      entries.push({ d: pen(page, font, s, ox, oy, out.h), sheet });
    }
    label =
      mode.kind === "fit"
        ? "Scaled " +
          round(s * 100, 1) +
          "% (x" +
          round(s, 4) +
          ") to " +
          mode.target.name
        : mode.correction && mode.correction !== 1
          ? "True size 1:1 with printer correction x" +
            round(mode.correction, 4)
          : "True size 1:1 (100%) - disable 'fit to page' when printing";
  }
  return { doc, entries, s, label, font };
}
/** Clip a tile page to its printable area so neighbours overlap cleanly. */
export function clipTile(e: Entry) {
  const { plan, page } = e.tile!;
  const m = plan.margin;
  const a = page.map([m, m]),
    b = page.map([plan.sheet.w - m, plan.sheet.h - m]);
  e.d.page.pushOperators(
    pushGraphicsState(),
    moveTo(a.x, a.y),
    lineTo(b.x, a.y),
    lineTo(b.x, b.y),
    lineTo(a.x, b.y),
    closePath(),
    clip(),
    endPath(),
  );
}
/** Registration crosses in the overlap bands (same source spot on both sheets), cut lines, label. */
export function tileMarks(e: Entry, label: string) {
  const { t, plan, page } = e.tile!;
  const d = e.d;
  const cross = (x: number, y: number) => {
    line(d, [x - 4, y], [x + 4, y], 0.15, black);
    line(d, [x, y - 4], [x, y + 4], 0.15, black);
    poly(
      d,
      [
        [x - 1.5, y - 1.5],
        [x + 1.5, y - 1.5],
        [x + 1.5, y + 1.5],
        [x - 1.5, y + 1.5],
      ],
      0.12,
      black,
    );
  };
  clipTile(e);
  const ox = plan.overlap.x,
    oy = plan.overlap.y;
  if (t.col < plan.cols - 1) {
    const x = t.x + t.w - ox / 2;
    for (const f of [0.2, 0.5, 0.8]) cross(x, t.y + t.h * f);
    line(d, [x, t.y], [x, t.y + t.h], 0.1, blue);
  }
  if (t.col > 0) {
    const x = t.x + ox / 2;
    for (const f of [0.2, 0.5, 0.8]) cross(x, t.y + t.h * f);
    poly(
      d,
      [
        [x, t.y],
        [x, t.y + t.h],
        [x, t.y + t.h],
        [x, t.y],
      ],
      0.2,
      black,
      [2, 1.5],
    );
  }
  if (t.row < plan.rows - 1) {
    const y = t.y + t.h - oy / 2;
    for (const f of [0.2, 0.5, 0.8]) cross(t.x + t.w * f, y);
    line(d, [t.x, y], [t.x + t.w, y], 0.1, blue);
  }
  if (t.row > 0) {
    const y = t.y + oy / 2;
    for (const f of [0.2, 0.5, 0.8]) cross(t.x + t.w * f, y);
    poly(
      d,
      [
        [t.x, y],
        [t.x + t.w, y],
        [t.x + t.w, y],
        [t.x, y],
      ],
      0.2,
      black,
      [2, 1.5],
    );
  }
  d.page.pushOperators(popGraphicsState());
  const m = plan.margin;
  text(
    page,
    "STUDIO MIRAI  |  sheet " +
      t.id +
      " (" +
      (plan.tiles.indexOf(t) + 1) +
      "/" +
      plan.tiles.length +
      ")  |  " +
      label,
    [m, plan.sheet.h - m / 2 + 1],
    2.2,
  );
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
  const { doc, entries, label } = await document(sheet, mode, n);
  const embedded = Object.fromEntries(
    await Promise.all(
      Object.entries(images).map(
        async ([k, v]) => [k, await doc.embedPng(v)] as const,
      ),
    ),
  );
  const lines = stage === "transfer" ? blue : black;
  entries.forEach((e) => {
    const { d, sheet: i } = e;
    if (e.tile) clipTile(e);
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
        (stage === "frames" ? "" : "  |  " + stage) +
        (p.title ? "  |  " + p.title : ""),
      [left, Math.min(sheet.h - 2, foot + 6)],
      2.4,
    );
    if (e.tile) {
      d.page.pushOperators(popGraphicsState());
      tileMarks(e, label);
    }
  });
  return doc.save();
}
/** Calibration test sheet: rulers on both axes, frame and trim outlines. */
export async function testSheet(paper: Paper, mode: PrintMode) {
  const { doc, entries, label } = await document(paper.sheet, mode, 1);
  const d = entries[0].d,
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
// ---------- tool map + value key ----------
const both = (k: string) => {
  const e = (en as Record<string, string>)[k] ?? k,
    j = (ja as Record<string, string>)[k];
  return unicodeFont && j && j !== e ? e + " / " + j : e;
};
const roleOfClass: Record<ToolClass, Role> = {
  black: "black",
  figure: "figure",
  face: "face",
  background: "background",
};
/** Approximate grey % of a grey marker value (N0 lightest … N10 darkest). */
export const greyPercent = (g: string) =>
  Math.min(95, 5 + Number(g.slice(1)) * 9);
function swatch(
  d: Pen,
  x: number,
  y: number,
  w: number,
  h: number,
  grey: number,
) {
  const a = d.map([x, y + h]),
    b = d.map([x + w, y]);
  d.page.drawRectangle({
    x: a.x,
    y: a.y,
    width: b.x - a.x,
    height: b.y - a.y,
    color: rgb(1 - grey, 1 - grey, 1 - grey),
    borderColor: black,
    borderWidth: pt(0.15),
  });
}
function dots(
  d: Pen,
  x: number,
  y: number,
  w: number,
  h: number,
  percent: number,
  lpi: number,
) {
  // draw at 1/3 density so the sample reads at any printer resolution
  const pitch = (25.4 / lpi) * 3,
    r = pitch * Math.sqrt(percent / 100 / Math.PI);
  for (let yy = y + pitch / 2; yy < y + h; yy += pitch)
    for (let xx = x + pitch / 2; xx < x + w; xx += pitch) {
      const c = d.map([xx, yy]);
      d.page.drawCircle({ x: c.x, y: c.y, size: pt(r), color: black });
    }
  poly(
    d,
    [
      [x, y],
      [x + w, y],
      [x + w, y + h],
      [x, y + h],
    ],
    0.15,
    black,
  );
}
function hatch(
  d: Pen,
  x: number,
  y: number,
  w: number,
  h: number,
  gap: number,
  cross: boolean,
) {
  for (let k = -h; k < w; k += gap) {
    const a: Pt = [x + Math.max(0, k), y + Math.max(0, -k)];
    const len = Math.min(w - a[0] + x, h - a[1] + y);
    line(d, a, [a[0] + len, a[1] + len], 0.12, black);
    if (cross)
      line(
        d,
        [x + w - (a[0] - x), a[1]],
        [x + w - (a[0] - x) - len, a[1] + len],
        0.12,
        black,
      );
  }
  poly(
    d,
    [
      [x, y],
      [x + w, y],
      [x + w, y + h],
      [x, y + h],
    ],
    0.15,
    black,
  );
}
/**
 * Two pages: the ink coloured by suggested tool, scaled onto the printer sheet; then a key
 * with the tool legend, value key and order of work. Labels in English and Japanese.
 */
export async function toolMap(
  p: Page,
  direction: "rtl" | "ltr",
  papers: Paper[],
  coloured: Record<string, Uint8Array>,
  profile: Profile | null,
  target: Paper,
) {
  const { panels, paper } = layout(p, direction, papers);
  const { doc, entries, label, font } = await document(
    paper.sheet,
    { kind: "fit", target },
    1,
  );
  const d = entries[0].d;
  sheetGuides(d, paper, 0);
  for (const panel of panels) {
    const img = coloured[panel.id] && (await doc.embedPng(coloured[panel.id]));
    const b = bbox(panel.poly);
    if (img) {
      const pts = panel.poly.map(d.map);
      d.page.pushOperators(
        pushGraphicsState(),
        moveTo(pts[0].x, pts[0].y),
        ...pts.slice(1).map((q) => lineTo(q.x, q.y)),
        closePath(),
        clip(),
        endPath(),
      );
      const lo = d.map([b.x, b.y + b.h]),
        hi = d.map([b.x + b.w, b.y]);
      d.page.drawImage(img, {
        x: lo.x,
        y: lo.y,
        width: hi.x - lo.x,
        height: hi.y - lo.y,
      });
      d.page.pushOperators(popGraphicsState());
    }
    poly(d, panel.poly, 0.3, rgb(0.6, 0.6, 0.6));
    text(d, String(panel.order), [b.x + 2.5, b.y + 5], 3.2);
  }
  text(
    d,
    "STUDIO MIRAI  |  " +
      both("toolMapTitle") +
      "  |  " +
      label +
      (p.title ? "  |  " + p.title : ""),
    [10, paper.sheet.h - 6],
    3,
  );
  // key page on the printer sheet itself, at 1:1
  const page = doc.addPage([pt(target.sheet.w), pt(target.sheet.h)]);
  const k = pen(page, font, 1, 0, 0, target.sheet.h);
  let y = 18;
  const head = (s: string) => {
    text(k, s, [15, y], 5, black);
    y += 9;
  };
  const row = (s: string, size = 3.6) => {
    text(k, s, [22, y], size, black);
    y += size + 2.6;
  };
  head("STUDIO MIRAI  " + both("toolMapTitle"));
  row(
    profile
      ? both("toolsetLabel") + ": " + profile.name
      : both("noToolsetLabel"),
  );
  y += 3;
  const roles = profile ? resolveRoles(profile) : null;
  const toolName = (id: string | null) =>
    id ? both("tool_" + id) : both("noTool");
  for (const c of toolClasses) {
    const [r, g, b] = toolColours[c];
    const a = k.map([15, y - 1.6]);
    page.drawRectangle({
      x: a.x,
      y: a.y - pt(1),
      width: pt(5),
      height: pt(3.5),
      color: rgb(r / 255, g / 255, b / 255),
    });
    row(both("map_" + c) + "  →  " + toolName(roles?.[roleOfClass[c]] ?? null));
  }
  if (roles?.white) row(both("role_white") + "  →  " + toolName(roles.white));
  if (profile?.effects && roles?.effects)
    row(both("role_effects") + "  →  " + toolName(roles.effects));
  y += 4;
  head(both("valueKey"));
  const shade = profile?.shading ?? "hatching";
  row(both("shade_" + shade));
  y += 1;
  if (shade === "grey" && profile) {
    let x = 22;
    for (const g of sortGreys(profile.greys)) {
      swatch(k, x, y, 14, 10, greyPercent(g) / 100);
      text(k, g, [x, y + 14], 3, black);
      x += 18;
    }
    y += 22;
  } else if (shade === "tone" && profile) {
    let x = 22;
    for (const t of profile.tones.slice(0, 8)) {
      dots(k, x, y, 18, 12, t.percent, t.lpi);
      text(k, t.name, [x, y + 16], 2.6, black);
      text(k, t.percent + "% " + t.lpi + " lpi", [x, y + 19.5], 2.4, black);
      x += 22;
    }
    y += 26;
  } else if (shade === "digital-tone") {
    swatch(k, 22, y, 20, 10, 1 - 200 / 255);
    text(k, both("toneLater"), [46, y + 6], 3.2, black);
    y += 16;
  } else if (shade === "hatching") {
    [
      [2, false],
      [1.2, false],
      [1, true],
      [0.6, true],
    ].forEach(([gap, cross], i) =>
      hatch(k, 22 + i * 20, y, 16, 12, gap as number, cross as boolean),
    );
    y += 18;
  }
  y += 4;
  head(both("orderOfWork"));
  orderOfWork(profile).forEach((step, i) => row(i + 1 + ".  " + both(step)));
  y += 4;
  text(
    k,
    both("toolMapNote"),
    [15, Math.min(target.sheet.h - 12, y + 4)],
    2.8,
    blue,
  );
  return doc.save();
}
/** Steps for a page, from the toolset: the usual pro order. */
export function orderOfWork(p: Profile | null) {
  const has = new Set(p?.tools ?? []);
  const steps = [
    "step_blue",
    "step_pencil",
    "step_figure",
    "step_face",
    "step_background",
  ];
  if (p?.effects) steps.push("step_effects");
  steps.push("step_black", "step_erase");
  const s = p?.shading ?? "hatching";
  steps.push(
    s === "tone"
      ? "step_tone"
      : s === "grey"
        ? "step_grey"
        : s === "digital-tone"
          ? "step_scan"
          : s === "hatching"
            ? "step_hatch"
            : "step_check",
  );
  if (
    [...has].some((t) =>
      ["white-ink", "white-gel", "correction-pen", "posca"].includes(t),
    )
  )
    steps.push("step_white");
  return steps;
}
/** A whole-sheet image (the author's toned page) printed at true size, fitted or tiled, with guides. */
export async function printSheetImage(
  png: Uint8Array,
  paper: Paper,
  mode: PrintMode,
  title = "",
) {
  const { doc, entries, label } = await document(paper.sheet, mode, 1);
  const img = await doc.embedPng(png);
  for (const e of entries) {
    const d = e.d;
    if (e.tile) clipTile(e);
    const lo = d.map([0, paper.sheet.h]),
      hi = d.map([paper.sheet.w, 0]);
    d.page.drawImage(img, {
      x: lo.x,
      y: lo.y,
      width: hi.x - lo.x,
      height: hi.y - lo.y,
    });
    const g = sheetGuides(d, paper, 0);
    const left = g.trim ? g.trim.x : g.frame.x;
    text(
      d,
      "STUDIO MIRAI  |  " +
        paper.name +
        "  |  " +
        label +
        (title ? "  |  " + title : ""),
      [left, paper.sheet.h - 3],
      2.4,
    );
    if (e.tile) {
      d.page.pushOperators(popGraphicsState());
      tileMarks(e, label);
    }
  }
  return doc.save();
}
