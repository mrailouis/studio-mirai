import { test, expect, afterEach } from "vitest";
import { mkdtemp, rm, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import sharp from "sharp";
import { readPsd } from "ag-psd";
import { findRegions, toneMask, dots } from "../packages/imaging/regions";
import {
  toneEffect,
  patchTone,
  parseToneName,
  chunks,
} from "../packages/export/clip";
import { palette, suggestPrompt, toneLayerName } from "../packages/core/tone";
import { service } from "../apps/desktop/service";
import { layout } from "../packages/core/layout";
const roots: string[] = [];
afterEach(async () => {
  for (const d of roots.splice(0))
    await rm(d, { recursive: true, force: true });
});
const sheet = { w: 257, h: 364 };
const k = 4;
async function page(panels: { poly: [number, number][] }[]) {
  const polys = panels
    .map(
      (p) =>
        `<polygon fill="none" stroke="#000" stroke-width="5" points="${p.poly.map(([x, y]) => x * k + "," + y * k).join(" ")}"/>`,
    )
    .join("");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${257 * k}" height="${364 * k}"><rect width="100%" height="100%" fill="#fff"/>${polys}
    <circle cx="400" cy="420" r="110" fill="none" stroke="#000" stroke-width="5"/>
    <path d="M600 330 L700 330 L700 520 L600 520 Z" fill="none" stroke="#000" stroke-width="5"/></svg>`;
  return sharp(Buffer.from(svg)).png().toBuffer();
}
const panel = {
  id: "p1",
  poly: [
    [38.5, 47],
    [218.5, 47],
    [218.5, 160],
    [38.5, 160],
  ] as [number, number][],
};
test("regions: closed shapes inside panels, tone tucks under lines but not into neighbours", async () => {
  const map = await findRegions(await page([panel]), [panel], sheet, 100, 2);
  // the circle, the box, and the panel background around them
  expect(map.regions.length).toBe(3);
  expect(map.regions.every((r) => r.panel === "p1")).toBe(true);
  const circle = map.regions.find(
    (r) => Math.abs(r.cx - (400 / k) * (100 / 25.4)) < 15,
  )!;
  const W = 300,
    H = Math.round((300 * 364) / 257);
  const m = toneMask(map, new Set([circle.id]), W, H, 3);
  const at = (xmm: number, ymm: number) =>
    m[Math.round((ymm / 364) * H) * W + Math.round((xmm / 257) * W)];
  expect(at(100, 105)).toBe(255); // circle centre
  expect(at(162, 105)).toBe(0); // inside the box: another region
  expect(at(60, 60)).toBe(0); // panel background
  // dot density follows the percentage
  const full = Buffer.alloc(200 * 200, 255);
  for (const p of [10, 30, 60]) {
    const d = dots(full, 200, 200, p, 60, 45, 600);
    const black = d.filter((v) => v === 0).length / d.length;
    expect(Math.abs(black - p / 100)).toBeLessThan(0.05);
  }
});
test("clip patch: CSP-made file, grey layers become native tone", async () => {
  const src = await readFile("tests/fixtures/csp-tonetest.clip");
  expect(chunks(src).at(-1)!.type).toBe("Foot");
  const blob = toneEffect(
    Buffer.from(
      await readFile("packages/export/clip/tone-effect.b64", "utf8"),
      "base64",
    ),
    { dpi: 600, lpi: 55, angle: 30 },
  );
  const key = Buffer.from("EffectTone", "utf16le").swap16();
  const at = blob.indexOf(key) + key.length;
  expect(blob.readDoubleBE(at + 4)).toBe(600);
  expect(blob.readUInt32BE(at + 20)).toBe(0);
  expect(blob.readDoubleBE(at + 28)).toBe(55);
  expect(blob.readUInt32BE(at + 48)).toBe(30);
  const { clip, toned } = await patchTone(src, (n) => parseToneName(n));
  expect(toned.sort()).toEqual(["Tone 30% 60lpi", "Tone 60% 60lpi"]);
  expect(Number(clip.readBigUInt64BE(8))).toBe(clip.length);
  // read the patched database back
  const dir = await mkdtemp(join(tmpdir(), "clipdb "));
  roots.push(dir);
  const sq = chunks(clip).find((c) => c.type === "SQLi")!;
  const f = join(dir, "db.sqlite");
  await (
    await import("node:fs/promises")
  ).writeFile(f, clip.subarray(sq.at + 16, sq.at + 16 + sq.size));
  const db = new DatabaseSync(f);
  const rows = db
    .prepare(
      "select LayerName n, LayerEffectAttached a, EffectRenderType r from Layer where LayerEffectInfo is not null",
    )
    .all() as { n: string; a: number; r: number }[];
  db.close();
  expect(rows.map((x) => [x.n, x.a, x.r]).sort()).toEqual([
    ["Tone 30% 60lpi", 1, 10],
    ["Tone 60% 60lpi", 1, 10],
  ]);
  expect(parseToneName(toneLayerName(30, 60, 45))).toEqual({
    percent: 30,
    lpi: 60,
    angle: 45,
  });
  expect(parseToneName("Ink")).toBeNull();
});
test("tone flow through the service: find, assign, PSD layers, printed dots", async () => {
  const home = await mkdtemp(join(tmpdir(), "tone "));
  roots.push(home);
  const call = service(home, () => {}, true);
  await call({ type: "create", name: "Tone" });
  const pg = (
    await call({
      type: "pageCreate",
      template: "splash",
      paper: "jp-b4-commercial",
      title: "",
    })
  ).pages![0];
  const L = layout(pg, "rtl");
  const img = await page(
    L.panels.map((p) => ({ poly: p.poly as [number, number][] })),
  );
  await call({
    type: "drawingImport",
    page: pg.id,
    data: "data:image/png;base64," + img.toString("base64"),
    fileName: "p.png",
    source: "digital",
    options: {
      dropBlue: true,
      threshold: 150,
      despeckle: false,
      deskew: false,
    },
  });
  const found = await call({
    type: "toneFind",
    page: pg.id,
    gap: 2,
    lpi: 60,
    angle: 45,
  });
  const regions = found.tone!.regions;
  expect(regions.length).toBeGreaterThanOrEqual(3);
  const assign = Object.fromEntries(
    regions.map((r, i) => [
      String(r.id),
      { label: "object" as const, percent: i === 0 ? 30 : i === 1 ? 60 : 0 },
    ]),
  );
  await call({ type: "toneAssign", page: pg.id, assign, lpi: 60, angle: 45 });
  const psd = await call({
    type: "toneExport",
    page: pg.id,
    kind: "psd",
    mode: "fit",
    dpi: 350,
  });
  const names = readPsd(await readFile(psd.exported!), {
    skipLayerImageData: true,
    skipCompositeImageData: true,
    skipThumbnail: true,
  }).children!.map((l) => l.name);
  expect(names).toEqual([
    "用紙 Paper",
    "Tone 30% 60lpi 45deg",
    "Tone 60% 60lpi 45deg",
    "手描き Your drawing",
  ]);
  const pdf = await call({
    type: "toneExport",
    page: pg.id,
    kind: "print",
    mode: "fit",
    dpi: 350,
  });
  expect(pdf.exported!.endsWith(".pdf")).toBe(true);
  expect(palette([])).toEqual([0, 10, 20, 30, 40, 50, 60]);
  expect(
    suggestPrompt({
      regions: [1, 2],
      palette: [0, 30],
      toolset: "",
      style: "",
      direction: "rtl",
    }),
  ).toMatch(/regions\.png/);
});
