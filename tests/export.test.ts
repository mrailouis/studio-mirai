import { test, expect } from "vitest";
import { readFile } from "node:fs/promises";
import sharp from "sharp";
import { PDFDocument } from "pdf-lib";
import { readPsd, decodeLayerPixels, initializeCanvas } from "ag-psd";
// Reading back only needs plain pixel buffers, not a real canvas.
initializeCanvas(
  () => {
    throw Error("no canvas in tests");
  },
  (width, height) =>
    ({
      width,
      height,
      data: new Uint8ClampedArray(width * height * 4),
    }) as unknown as ImageData,
);
import { tilePlan } from "../packages/core/tiles";
import { findPaper } from "../packages/core/paper";
import { newPage, leaves } from "../packages/core/layout";
import { suggestions } from "../packages/core/materials";
import {
  printPage,
  toolMap,
  setFont,
  orderOfWork,
  greyPercent,
} from "../packages/export/pdf";
import { buildPsd } from "../packages/export/psd";
import { classify, toolColours } from "../packages/imaging/toolmap";
const b4 = findPaper("jp-b4-commercial").sheet,
  a4 = findPaper("iso-a4").sheet;
const near = (a: number, b: number, d = 1e-6) =>
  expect(Math.abs(a - b)).toBeLessThan(d);
test("B4 tiles onto two landscape A4 sheets with equal overlap", () => {
  const plan = tilePlan(b4, a4, 5, 10);
  expect(plan.tiles.length).toBe(2);
  expect(plan.sheet).toEqual({ w: 297, h: 210 });
  expect(plan.cols).toBe(1);
  // tiles cover the whole sheet and overlap by at least the minimum
  const [t1, t2] = plan.tiles;
  expect(t1.y).toBe(0);
  near(t2.y + t2.h, b4.h);
  expect(t1.y + t1.h - t2.y).toBeGreaterThanOrEqual(10);
  near(plan.overlap.y, t1.y + t1.h - t2.y);
  // a big sheet on a small one needs a grid
  const big = tilePlan({ w: 420, h: 594 }, a4, 5, 10);
  expect(big.tiles.length).toBe(big.cols * big.rows);
  expect(big.tiles.map((t) => t.id)).toContain("A1");
  expect(() => tilePlan(b4, { w: 20, h: 20 }, 5, 10)).toThrow();
});
test("tiled and unicode PDFs", async () => {
  setFont(await readFile("packages/export/fonts/MPLUS1p-Regular.ttf"));
  const page = newPage(
    "classic-5",
    "jp-b4-commercial",
    "雨の屋上",
    crypto.randomUUID(),
    "x",
  );
  const doc = await PDFDocument.load(
    await printPage(page, "rtl", [], {
      kind: "tiled",
      target: findPaper("iso-a4"),
    }),
  );
  expect(doc.getPageCount()).toBe(2);
  near(doc.getPage(0).getWidth(), (297 * 72) / 25.4, 1e-3);
  const map = await PDFDocument.load(
    await toolMap(page, "rtl", [], {}, suggestions[1], findPaper("iso-a4")),
  );
  expect(map.getPageCount()).toBe(2);
  setFont(null);
});
test("order of work and value key follow the toolset", () => {
  const pro = suggestions.find((p) => p.id === "pro-classic")!;
  expect(orderOfWork(pro)).toContain("step_tone");
  expect(orderOfWork(pro).at(-1)).toBe("step_white");
  expect(
    orderOfWork(suggestions.find((p) => p.id === "full-digital")!),
  ).toContain("step_scan");
  expect(greyPercent("N0")).toBeLessThan(greyPercent("N5"));
});
test("tool map classes from stroke width and figure mask", async () => {
  // 10 px per mm: a fill, a bold line and a thin line on the figure, a thin line off it
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="200"><rect width="100%" height="100%" fill="#fff"/>
    <rect x="20" y="20" width="60" height="60" fill="#000"/>
    <line x1="100" y1="20" x2="100" y2="180" stroke="#000" stroke-width="6"/>
    <line x1="150" y1="20" x2="150" y2="180" stroke="#000" stroke-width="2"/>
    <line x1="320" y1="20" x2="320" y2="180" stroke="#000" stroke-width="2"/></svg>`;
  const ink = await sharp(Buffer.from(svg)).png().toBuffer();
  const mask = await sharp(
    Buffer.from(
      `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="200"><rect width="100%" height="100%" fill="#000"/><rect width="250" height="200" fill="#fff"/></svg>`,
    ),
  )
    .greyscale()
    .png()
    .toBuffer();
  const { png, counts } = await classify(ink, mask, 10);
  const px = await sharp(png).raw().toBuffer();
  const at = (x: number, y: number) => [
    ...px.subarray((y * 400 + x) * 3, (y * 400 + x) * 3 + 3),
  ];
  expect(at(50, 50)).toEqual(toolColours.black);
  expect(at(100, 100)).toEqual(toolColours.figure);
  expect(at(150, 100)).toEqual(toolColours.face);
  expect(at(320, 100)).toEqual(toolColours.background);
  expect(counts.black).toBeGreaterThan(3000);
});
test("layered PSD: named layers, real size, resolution", async () => {
  const page = newPage(
    "tier-2",
    "jp-b4-commercial",
    "",
    crypto.randomUUID(),
    "x",
  );
  const [p1] = leaves(page.root).map((l) => l.id);
  const img = await sharp({
    create: { width: 300, height: 200, channels: 3, background: "#fff" },
  })
    .composite([
      {
        input: Buffer.from(
          '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="200"><circle cx="150" cy="100" r="60" stroke="#000" stroke-width="8" fill="none"/></svg>',
        ),
      },
    ])
    .png()
    .toBuffer();
  const buf = await buildPsd({
    page,
    direction: "rtl",
    papers: [],
    dpi: 72,
    stages: { blue: { [p1]: img }, ink: { [p1]: img } },
  });
  const psd = readPsd(buf, {
    skipCompositeImageData: true,
    skipThumbnail: true,
    useRawData: true,
  });
  expect(psd.width).toBe(Math.round((257 / 25.4) * 72));
  expect(psd.imageResources?.resolutionInfo?.horizontalResolution).toBe(72);
  expect(psd.children!.map((l) => l.name)).toEqual([
    "用紙 Paper",
    "青線 Blue lines",
    "ペン入れ Ink",
    "トーン Tone",
    "枠線 Panel borders",
    "ガイド Guides (non-photo blue)",
  ]);
  // ink is black lines on transparency
  decodeLayerPixels(psd.children![2], true);
  const ink = psd.children![2].imageData!;
  let opaque = 0;
  for (let i = 3; i < ink.data.length; i += 4) if (ink.data[i] > 200) opaque++;
  expect(opaque).toBeGreaterThan(100);
  expect(opaque).toBeLessThan((ink.width * ink.height) / 10);
});
