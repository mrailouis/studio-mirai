import { test, expect, afterEach } from "vitest";
import { mkdtemp, rm, writeFile, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import { PDFDocument } from "pdf-lib";
import {
  suggestions,
  resolveRoles,
  inkRules,
  shopping,
  suggestShading,
  profile,
  needsTransfer,
  type Profile,
} from "../packages/core/materials";
import {
  stagePrompt,
  generationSize,
  stageStore,
  DRIFT_LIMIT,
} from "../packages/core/stages";
import { align, warp, coversCanvas } from "../packages/imaging/align";
import * as derive from "../packages/imaging/derive";
import { Stages, printImages } from "../packages/jobs/stages";
import { Runner, type Task } from "../packages/jobs/runner";
import { newPage, leaves, layout } from "../packages/core/layout";
import { printPage } from "../packages/export/pdf";
const roots: string[] = [];
afterEach(async () => {
  for (const d of roots.splice(0))
    await rm(d, { recursive: true, force: true });
});
const pro = suggestions.find((p) => p.id === "pro-classic")!;
const starter = suggestions.find((p) => p.id === "fineliner-starter")!;
test("suggested workflows are valid and pick sensible roles", () => {
  for (const p of suggestions)
    expect(profile.safeParse(p).success, p.id).toBe(true);
  expect(resolveRoles(pro)).toMatchObject({
    figure: "g-pen",
    face: "maru-pen",
    black: "brush-ink",
  });
  expect(resolveRoles(starter)).toMatchObject({
    figure: "liner-05",
    face: "liner-01",
    black: "marker-broad",
  });
  expect(pro.shading).toBe("tone");
  expect(starter.shading).toBe("hatching");
  expect(suggestions.find((p) => p.id === "marker-greys")!.shading).toBe(
    "grey",
  );
});
test("role overrides only stick when the tool is owned", () => {
  const p: Profile = {
    ...pro,
    roles: { figure: "maru-pen", face: "liner-01" },
  };
  expect(resolveRoles(p)).toMatchObject({
    figure: "maru-pen",
    face: "maru-pen",
  });
});
test("ink rules follow the toolset", () => {
  const hatch = inkRules(starter).join(" ");
  expect(hatch).toMatch(/hatching/);
  expect(hatch).not.toMatch(/screentone areas/);
  const greys = inkRules({
    ...starter,
    tools: [...starter.tools, "grey-markers"],
    greys: ["N5", "N1"],
    shading: "grey",
  }).join(" ");
  expect(greys).toMatch(/N1, N5/);
  const bare: Profile = {
    ...starter,
    tools: ["liner-01"],
    shading: "none",
    effects: false,
  };
  const rules = inkRules(bare).join(" ");
  expect(rules).toMatch(/leave highlights as bare paper/);
  expect(rules).toMatch(/No speed lines/);
  expect(shopping(bare).map((x) => x.role)).toContain("black");
  expect(needsTransfer(starter)).toBe(true);
  expect(needsTransfer(pro)).toBe(false);
  expect(
    suggestShading({ tools: ["digital-tone"], greys: [], tones: [] }),
  ).toBe("digital-tone");
});
test("stage prompts carry tracing, consent and materials", () => {
  const ink = stagePrompt({
    stage: "ink",
    size: { w: 1536, h: 1024 },
    people: [
      "Keep the consenting adult recognisable; stylise the drawing, not the identity.",
    ],
    profile: starter,
    instruction: "",
    marks: [],
    edit: false,
    backDerive: false,
    hasPrevious: true,
  });
  expect(ink).toMatch(/previous.png as the composition guide/);
  expect(ink).toMatch(/Do not ink construction lines/);
  expect(ink).toMatch(/non-nude/);
  expect(ink).toMatch(/recognisable/);
  expect(ink).toMatch(/0\.5 mm fineliner/);
  const blue = stagePrompt({
    stage: "blue",
    size: { w: 800, h: 1200 },
    assignment: {
      kind: "shot",
      text: "Rain on the roof",
      camera: "close",
      angle: "low",
    },
    people: [],
    profile: null,
    instruction: "",
    marks: [],
    edit: false,
    backDerive: false,
    hasPrevious: false,
  });
  expect(blue).toMatch(/a close-up from a low angle\. Rain on the roof/);
  expect(blue).toMatch(/portrait/);
  expect(generationSize(180, 90)).toEqual({ w: 1536, h: 768 });
});
test("alignment cannot expose a blank strip around full-bleed art", () => {
  expect(coversCanvas({ s: 1, tx: 0, ty: 0 })).toBe(true);
  expect(coversCanvas({ s: 0.9, tx: 0, ty: 0 })).toBe(false);
  expect(coversCanvas({ s: 1, tx: 0, ty: 0.1 })).toBe(false);
  expect(coversCanvas({ s: 1.2, tx: 0.05, ty: -0.05 })).toBe(true);
});
async function drawing(dx = 0, dy = 0, s = 1) {
  const W = 600,
    H = 400;
  const cx = W / 2,
    cy = H / 2;
  const t = (x: number, y: number) => [
    s * (x - cx) + cx + dx,
    s * (y - cy) + cy + dy,
  ];
  const [a, b] = [t(120, 80), t(480, 330)];
  const [c, d] = [t(300, 60), t(300, 360)];
  const [e] = [t(200, 250)];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><rect width="100%" height="100%" fill="#fff"/>
  <g stroke="#000" stroke-width="4" fill="none"><rect x="${a[0]}" y="${a[1]}" width="${b[0] - a[0]}" height="${b[1] - a[1]}"/>
  <line x1="${c[0]}" y1="${c[1]}" x2="${d[0]}" y2="${d[1]}"/><circle cx="${e[0]}" cy="${e[1]}" r="${50 * s}"/></g></svg>`;
  return sharp(Buffer.from(svg)).png().toBuffer();
}
test("alignment recovers a shift and scale and reports low drift", async () => {
  const ref = await drawing();
  const moved = await drawing(24, -14, 1.06);
  const raw = await align(ref, moved, 1.5);
  expect(raw.drift!).toBeLessThan(DRIFT_LIMIT);
  // un-aligned drift is clearly worse than aligned
  const fixed = await warp(moved, 600, 400, raw.fit);
  const after = await align(ref, fixed, 1.5);
  expect(Math.abs(after.fit.s - 1)).toBeLessThan(0.02);
  expect(Math.abs(after.fit.tx) * 600).toBeLessThan(3);
  const unrelated = await sharp(
    Buffer.from(
      `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="400"><rect width="100%" height="100%" fill="#fff"/><path d="M0 0 L600 400 M600 0 L0 400" stroke="#000" stroke-width="4"/></svg>`,
    ),
  )
    .png()
    .toBuffer();
  expect((await align(ref, unrelated, 1.5)).drift!).toBeGreaterThan(
    DRIFT_LIMIT,
  );
});
test("blue recolour and ink threshold", async () => {
  const img = await drawing();
  const b = await sharp(await derive.blue(img, 600, 400))
    .raw()
    .toBuffer();
  // a line pixel on the rectangle's top edge is blue, background stays white
  const at = (x: number, y: number) => [
    ...b.subarray((y * 600 + x) * 3, (y * 600 + x) * 3 + 3),
  ];
  expect(at(200, 80)[2]).toBeGreaterThan(at(200, 80)[0]);
  expect(at(10, 10)).toEqual([255, 255, 255]);
  const ink = await sharp(await derive.ink(img, 600, 400, "hatching"))
    .raw()
    .toBuffer();
  expect(new Set(ink).size).toBeLessThanOrEqual(2);
});
test("stage pipeline: blue → graphite → ink with alignment, back-derive and print", async () => {
  const root = await mkdtemp(join(tmpdir(), "stages "));
  roots.push(root);
  const runner = new Runner(join(root, "jobs"), () => {});
  await runner.restore();
  const stages = new Stages(join(root, "pages"));
  const page = newPage(
    "tier-2",
    "jp-b4-commercial",
    "",
    crypto.randomUUID(),
    "x",
  );
  const [p1, p2] = leaves(page.root).map((l) => l.id);
  page.assign[p1] = { kind: "shot", text: "Rain", camera: "mid", angle: "eye" };
  let n = 0;
  const draw = async (task: Task) => {
    // each stage drifts a little, like a real redraw
    n++;
    await writeFile(
      join(task.dir, "out", "image.png"),
      await drawing(n * 6, -n * 4, 1 + n * 0.01),
    );
    await writeFile(join(task.dir, "prompt-used.md"), "fake");
  };
  const ctx = {
    page,
    direction: "rtl" as const,
    papers: [],
    profile: starter,
    scenes: null as never,
    runner,
    bin: "",
    draw,
  };
  const req = (
    stage: "blue" | "graphite" | "ink",
    panel = p1,
    backDerive = false,
  ) => ({
    type: "stageGenerate" as const,
    page: page.id,
    panel,
    stage,
    parent: null,
    instruction: "",
    marks: [],
    backDerive,
  });
  await expect(stages.generate(req("ink"), ctx)).rejects.toThrow(
    "Previous stage missing",
  );
  for (const s of ["blue", "graphite", "ink"] as const) {
    await stages.generate(req(s), ctx);
    await runner.tail;
    expect(runner.history[0].status, s).toBe("complete");
  }
  const store = stageStore.parse(
    JSON.parse(
      await readFile(join(root, "pages", page.id, "stages.json"), "utf8"),
    ),
  );
  const track = store.panels[p1];
  expect(track.blue.versions[0].drift).toBeNull();
  expect(track.graphite.versions[0].drift!).toBeLessThan(DRIFT_LIMIT);
  expect(track.ink.versions[0].source).toBe(track.graphite.approved);
  // back-derive on the second panel: one generation, three stages
  await stages.generate(req("ink", p2, true), ctx);
  await runner.tail;
  const after = await stages.load(page.id);
  expect(after.panels[p2].graphite.versions[0].derived).toBe(true);
  expect(after.panels[p2].blue.approved).toBeTruthy();
  // print the ink stage at true size with images clipped into panels
  const images = await printImages(stages, page, "rtl", [], "ink", "hatching");
  expect(Object.keys(images).sort()).toEqual([p1, p2].sort());
  const box = layout(page, "rtl").panels[0].poly;
  const meta = await sharp(Buffer.from(images[p1])).metadata();
  expect(meta.width).toBeGreaterThan(3000); // 600 dpi across a ~180 mm panel
  void box;
  const pdf = await PDFDocument.load(
    await printPage(page, "rtl", [], { kind: "true" }, "ink", images),
  );
  expect(pdf.getPageCount()).toBe(1);
  const transfer = await printImages(stages, page, "rtl", [], "transfer", null);
  expect(Object.keys(transfer)).toHaveLength(2);
});
