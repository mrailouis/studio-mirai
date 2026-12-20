import { test, expect, afterEach } from "vitest";
import { mkdtemp, rm, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import { readPsd } from "ag-psd";
import { service } from "../apps/desktop/service";
import { layout } from "../packages/core/layout";
const roots: string[] = [];
afterEach(async () => {
  for (const d of roots.splice(0))
    await rm(d, { recursive: true, force: true });
});
test("import a drawing, re-clean it, provenance and PSD treat AI as reference", async () => {
  const home = await mkdtemp(join(tmpdir(), "drawing "));
  roots.push(home);
  const call = service(home, () => {}, true);
  await call({ type: "create", name: "Ink" });
  const made = await call({
    type: "pageCreate",
    template: "tier-2",
    paper: "jp-b4-commercial",
    title: "",
  });
  const page = made.pages![0];
  // a "scan": the page's borders in ink + a drawn circle + blue pencil, slightly rotated
  const L = layout(page, "rtl");
  const k = 4;
  const polys = L.panels
    .map(
      (p) =>
        `<polygon fill="none" stroke="#000" stroke-width="5" points="${p.poly.map(([x, y]) => x * k + "," + y * k).join(" ")}"/>`,
    )
    .join("");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${257 * k}" height="${364 * k}"><rect width="100%" height="100%" fill="#fff"/>${polys}<circle cx="500" cy="400" r="90" fill="none" stroke="#111" stroke-width="5"/><path d="M200 300 L800 600" stroke="#6cbee4" stroke-width="3"/></svg>`;
  const scan = await sharp(
    await sharp(Buffer.from(svg))
      .rotate(1, { background: "#fff" })
      .png()
      .toBuffer(),
  )
    .jpeg()
    .toBuffer();
  const data = "data:image/jpeg;base64," + scan.toString("base64");
  const opts = {
    dropBlue: true,
    threshold: 150,
    despeckle: true,
    deskew: true,
  };
  const a = await call({
    type: "drawingImport",
    page: page.id,
    data,
    fileName: "page1.jpg",
    source: "scan",
    options: opts,
  });
  expect(a.error).toBeUndefined();
  const v1 = a.drawing!.versions[0];
  expect((v1.report as { rotation: number }).rotation).toBe(-1);
  const b = await call({
    type: "drawingClean",
    page: page.id,
    version: v1.id,
    options: { ...opts, threshold: 110 },
  });
  expect(b.drawing!.versions).toHaveLength(2);
  expect(b.drawing!.versions[1].original).toBe(v1.original);
  expect(b.drawing!.current).toBe(b.drawing!.versions[1].id);
  // 600 dpi B4 1-bit
  const file = join(
    home,
    "Ink.mrai",
    "pages",
    page.id,
    "drawing",
    b.drawing!.current + ".png",
  );
  const meta = await sharp(file, { limitInputPixels: 300e6 }).metadata();
  expect([meta.width, meta.height]).toEqual([
    Math.round((257 / 25.4) * 600),
    Math.round((364 / 25.4) * 600),
  ]);
  // provenance names the hand-drawn art and the rule
  const p = await call({ type: "provenanceExport", page: page.id });
  const record = JSON.parse(await readFile(p.exported!, "utf8"));
  expect(record.finalArt).toMatchObject({
    kind: "hand-drawn",
    source: "scan",
    fileName: "page1.jpg",
  });
  expect(record.rule).toMatch(/reference only/);
  // the PSD carries the drawing; with no AI stages there are no reference layers
  const psd = await call({
    type: "pageExport",
    id: page.id,
    kind: "psd",
    dpi: 300,
  });
  const parsed = readPsd(await readFile(psd.exported!), {
    skipLayerImageData: true,
    skipCompositeImageData: true,
    skipThumbnail: true,
  });
  expect(parsed.children!.map((l) => l.name)).toContain("手描き Your drawing");
  expect(
    parsed.children!.some((l) => /AI/.test(l.name ?? "") && !l.hidden),
  ).toBe(false);
});
