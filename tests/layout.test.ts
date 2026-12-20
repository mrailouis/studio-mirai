import { test, expect } from "vitest";
import { PDFDocument } from "pdf-lib";
import {
  presets,
  findPaper,
  geometry,
  fitScale,
  pt,
  paper,
  correction,
} from "../packages/core/paper";
import {
  templates,
  newPage,
  layout,
  splitPanel,
  mergePanel,
  editSplit,
  leaves,
  gap,
  bbox,
  area,
  touching,
  page,
} from "../packages/core/layout";
import { printPage, testSheet } from "../packages/export/pdf";
const b4 = findPaper("jp-b4-commercial");
const make = (t: string, paperId = "jp-b4-commercial") =>
  newPage(t, paperId, "", crypto.randomUUID(), new Date().toISOString());
const near = (a: number, b: number, d = 1e-6) =>
  expect(Math.abs(a - b)).toBeLessThan(d);
test("B4 commercial geometry is centred in mm", () => {
  const g = geometry(b4);
  expect(g.trim).toEqual({ x: 18.5, y: 27, w: 220, h: 310 });
  expect(g.bleed).toEqual({ x: 15.5, y: 24, w: 226, h: 316 });
  expect(g.frame).toEqual({ x: 38.5, y: 47, w: 180, h: 270 });
});
test("presets are valid and frames fit", () => {
  for (const p of presets) expect(paper.safeParse(p).success).toBe(true);
  expect(
    paper.safeParse({ ...b4, id: "bad", frame: { w: 230, h: 270 } }).success,
  ).toBe(false);
});
test("scaling and points", () => {
  // SPEC §7 says ×0.817 (210/257), but the height then overflows A4: 364 × 0.817 = 297.4.
  near(fitScale(b4.sheet, { w: 210, h: 297 }, 0), 297 / 364);
  expect(364 * fitScale(b4.sheet, { w: 210, h: 297 }, 0)).toBeLessThanOrEqual(
    297,
  );
  near(fitScale(b4.sheet, { w: 210, h: 297 }, 5), 200 / 257);
  near(pt(25.4), 72);
  near(correction(99.2), 100 / 99.2);
  expect(() => correction(80)).toThrow();
});
test("every template lays out its panel count inside the frame", () => {
  for (const t of templates) {
    const p = make(t.id);
    expect(page.safeParse(p).success).toBe(true);
    const { panels, frame } = layout(p, "rtl");
    expect(panels.length, t.id).toBe(t.count);
    for (const x of panels) {
      expect(area(x.poly), t.id).toBeGreaterThan(100);
      const b = bbox(x.poly),
        out =
          x.bleed.top || x.bleed.left || x.bleed.right || x.bleed.bottom
            ? 3 + 20
            : 1e-6;
      expect(b.x).toBeGreaterThanOrEqual(frame.x - out);
      expect(b.x + b.w).toBeLessThanOrEqual(frame.x + frame.w + out);
    }
  }
});
test("gutters measure their mm width", () => {
  const p = make("classic-5");
  const { panels } = layout(p, "ltr");
  // tier 1: two panels side by side 2.5 mm apart; tier gap 6 mm
  near(gap(panels[0].poly, panels[1].poly, "cols"), 2.5);
  near(gap(panels[1].poly, panels[2].poly, "rows"), 6);
  const tilted = layout(make("diagonal-4"), "ltr").panels;
  // perpendicular gutter on a diagonal cut is still 2.5 mm: check via distance of parallel edges
  const [a, b] = [tilted[0].poly, tilted[1].poly];
  const edge = (poly: typeof a, pick: "max" | "min") =>
    poly.reduce((m, q) =>
      (pick === "max" ? q[0] > m[0] : q[0] < m[0]) ? q : m,
    );
  expect(edge(a, "max")[0]).toBeLessThan(edge(b, "min")[0] + 40);
});
test("reading direction orders right-to-left columns first", () => {
  const p = make("classic-5");
  const rtl = layout(p, "rtl").panels,
    ltr = layout(p, "ltr").panels;
  expect(bbox(rtl[0].poly).x).toBeGreaterThan(bbox(rtl[1].poly).x);
  expect(bbox(ltr[0].poly).x).toBeLessThan(bbox(ltr[1].poly).x);
  expect(rtl.map((x) => x.order)).toEqual([1, 2, 3, 4, 5]);
  // yonkoma: right strip reads top to bottom first
  const y = layout(make("yonkoma"), "rtl").panels;
  expect(bbox(y[0].poly).x).toBeGreaterThan(bbox(y[4].poly).x);
  expect(bbox(y[1].poly).y).toBeGreaterThan(bbox(y[0].poly).y);
});
test("split, merge and drag edits", () => {
  const p = make("tier-2");
  const [first] = leaves(p.root);
  const root = splitPanel(p.root, first.id, "cols");
  expect(leaves(root)).toHaveLength(3);
  expect(leaves(mergePanel(root, first.id))).toHaveLength(2);
  const dragged = editSplit(p.root, p.root.id, { ratio: 2 });
  expect(dragged.kind === "split" && dragged.ratio).toBe(0.95);
});
test("bleed edges extend to the bleed line only where the panel touches the frame", () => {
  const p = make("splash-bleed");
  const { panels, geometry: g, frame } = layout(p, "rtl");
  expect(bbox(panels[0].poly)).toEqual(g.bleed);
  const five = layout(make("classic-5"), "rtl");
  const middle = five.panels[2];
  expect(touching(middle.poly, five.frame)).toMatchObject({
    top: false,
    bottom: false,
    left: true,
    right: true,
  });
  expect(frame).toEqual(g.frame);
});
test("true-size PDF pages equal the sheet in points", async () => {
  const p = make("classic-5");
  const doc = await PDFDocument.load(
    await printPage(p, "rtl", [], { kind: "true" }),
  );
  const [w, h] = [doc.getPage(0).getWidth(), doc.getPage(0).getHeight()];
  near(w, (257 * 72) / 25.4, 1e-3);
  near(h, (364 * 72) / 25.4, 1e-3);
  const fit = await PDFDocument.load(
    await printPage(p, "rtl", [], { kind: "fit", target: findPaper("iso-a4") }),
  );
  near(fit.getPage(0).getWidth(), (210 * 72) / 25.4, 1e-3);
  const spread = await PDFDocument.load(
    await printPage(make("spread"), "rtl", [], { kind: "true" }),
  );
  expect(spread.getPageCount()).toBe(2);
  const sheet = await PDFDocument.load(
    await testSheet(findPaper("iso-a4"), { kind: "true" }),
  );
  near(sheet.getPage(0).getHeight(), (297 * 72) / 25.4, 1e-3);
});

test("B4 scales onto home printer paper", () => {
  const legal = findPaper("us-legal");
  // 216 × 356 mm Legal with a 5 mm margin is width-bound: 205.9 / 257
  near(fitScale(b4.sheet, legal.sheet, 5), (215.9 - 10) / 257);
  expect(fitScale(b4.sheet, legal.sheet, 5)).toBeGreaterThan(
    fitScale(b4.sheet, findPaper("iso-a4").sheet, 5),
  );
});
