import { test, expect, afterEach } from "vitest";
import { mkdtemp, rm, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import { unzipSync } from "fflate";
import { PDFDocument } from "pdf-lib";
import {
  isJapanese,
  layoutText,
  sizeFor,
  placeLetters,
  readingOrder,
  lettersSvg,
  letter,
} from "../packages/core/letters";
import { pageRule, preflight } from "../packages/core/preflight";
import { newPage, layout } from "../packages/core/layout";
import { chapterFrom } from "../packages/core/plan";
import { service } from "../apps/desktop/service";
import { samplePlan } from "./fixtures/plan";
const roots: string[] = [];
afterEach(async () => {
  for (const d of roots.splice(0))
    await rm(d, { recursive: true, force: true });
});
test("lettering: vertical Japanese, sizes, placement in reading order", () => {
  expect(isJapanese("また遅刻だ")).toBe(true);
  expect(isJapanese("Late again.")).toBe(false);
  const v = layoutText({
    text: "あいうえおかきくけこ",
    w: 20,
    h: 30,
    vertical: true,
    size: 8,
  });
  expect(v.lines.length).toBeGreaterThan(1);
  expect([...v.lines.join("")].length).toBe(10);
  const s = sizeFor("あいうえおかきくけこ", true, 8);
  expect(
    layoutText({ text: "あいうえおかきくけこ", ...s, vertical: true, size: 8 })
      .fits,
  ).toBe(true);
  const page = newPage(
    "tier-2",
    "jp-b4-commercial",
    "",
    crypto.randomUUID(),
    "x",
  );
  const L = layout(page, "rtl");
  const placed = placeLetters(
    L.panels,
    [
      {
        dialogue: [
          { speaker: "Aoi", text: "まただ" },
          { speaker: "Haru", text: "ごめん" },
        ],
        sfx: ["ザーッ"],
      },
    ],
    "rtl",
  );
  expect(placed.map((l) => l.kind)).toEqual(["speech", "speech", "sfx"]);
  expect(placed.every((l) => letter.safeParse(l).success)).toBe(true);
  // right to left: the first line sits right of the second
  expect(placed[0].x).toBeGreaterThan(placed[1].x);
  const order = readingOrder(
    placed,
    new Map(L.panels.map((p) => [p.id, p.order])),
    "rtl",
  );
  expect(order[0].text).toBe("まただ");
  expect(lettersSvg(placed, 1)).toMatch(/﹁|ま/);
  const escaped = lettersSvg([{ ...placed[0], text: "<b>&" }], 1);
  expect(escaped).toContain("&lt;");
  expect(escaped).toContain("&amp;");
  expect(escaped).not.toContain("<b>");
  expect(
    lettersSvg([{ ...placed[0], vertical: false, text: "<b>&" }], 1),
  ).toContain("&lt;b&gt;&amp;");
});
test("preflight rules", () => {
  expect(pageRule("9–50 incl. title")).toEqual([9, 50]);
  expect(pageRule("16")).toEqual([16, 16]);
  expect(pageRule("varies")).toBeNull();
  const base = {
    number: 1,
    hasDrawing: true,
    dpi: 600,
    nameOk: true,
    planned: 2,
    letters: 2,
    overflow: 0,
    outsideFrame: 0,
    inkBeyondBleed: 0,
    toneStale: false,
  };
  expect(
    preflight({
      pages: [base],
      route: { name: "A", pages: "1", deadline: "2030-01-01" },
      today: "2027-01-01",
    }),
  ).toEqual([]);
  const f = preflight({
    pages: [
      { ...base, hasDrawing: false, letters: 0 },
      { ...base, number: 2, inkBeyondBleed: 0.01 },
    ],
    route: {
      name: "Award",
      pages: "16",
      deadline: "2027-01-03",
      requirements: "生成AIの使用不可",
    },
    today: "2027-01-01",
  });
  const codes = f.map((x) => x.code);
  expect(codes).toEqual(
    expect.arrayContaining([
      "noArt",
      "missingLetters",
      "inkBeyondBleed",
      "pageCount",
      "deadlineSoon",
      "aiRule",
    ]),
  );
  expect(f[0].severity).toBe("fatal");
});
test("contest package: finished pages, PDF, 写植 sheet, entry, preflight, provenance", async () => {
  const home = await mkdtemp(join(tmpdir(), "submit "));
  roots.push(home);
  const call = service(home, () => {}, true);
  const s0 = await call({ type: "create", name: "Submit" });
  const c = chapterFrom(samplePlan, {
    id: crypto.randomUUID(),
    number: 1,
    structure: "kishotenketsu",
    job: null,
    created: "x",
  });
  const file = join(s0.folder!, "project.json");
  const project = JSON.parse(await readFile(file, "utf8"));
  project.series.chapters = [c];
  project.route = {
    name: "Award",
    pages: "2",
    deadline: "2099-01-01",
    requirements: "B4",
  };
  await writeFile(file, JSON.stringify(project));
  await call({ type: "close" });
  await call({ type: "recent", index: 0 });
  const laid = await call({ type: "chapterLayout", chapter: c.id, page: null });
  const ch = laid.project!.series.chapters[0];
  const p1 = laid.pages!.find((p) => p.id === ch.pages[0].layout)!;
  // draw page 1 (borders + a shape) and letter it from the plan
  const L = layout(p1, "rtl");
  const k = 4;
  const polys = L.panels
    .map(
      (p) =>
        `<polygon fill="none" stroke="#000" stroke-width="5" points="${p.poly.map(([x, y]) => x * k + "," + y * k).join(" ")}"/>`,
    )
    .join("");
  const png = await sharp(
    Buffer.from(
      `<svg xmlns="http://www.w3.org/2000/svg" width="${257 * k}" height="${364 * k}"><rect width="100%" height="100%" fill="#fff"/>${polys}<circle cx="500" cy="500" r="80" fill="none" stroke="#000" stroke-width="5"/></svg>`,
    ),
  )
    .png()
    .toBuffer();
  await call({
    type: "drawingImport",
    page: p1.id,
    data: "data:image/png;base64," + png.toString("base64"),
    fileName: "p1.png",
    source: "digital",
    options: {
      dropBlue: true,
      threshold: 150,
      despeckle: false,
      deskew: false,
    },
  });
  const letters = placeLetters(L.panels, ch.pages[0].panels, "rtl");
  await call({ type: "pageSave", page: { ...p1, letters: letters as never } });
  // preflight: page 2 has no art and no lettering
  const pf = await call({ type: "preflightRun", chapter: c.id });
  const codes = pf.preflight!.findings.map((f) => f.page + ":" + f.code);
  expect(codes).toEqual(
    expect.arrayContaining(["2:noArt", "2:missingLetters"]),
  );
  expect(codes).not.toContain("1:noArt");
  // package
  await call({ type: "chapterPackage", chapter: c.id });
  let zip = "";
  for (let i = 0; i < 300 && !zip; i++) {
    await new Promise((r) => setTimeout(r, 200));
    const st = await call({ type: "load" });
    if (st.jobs[0]?.status === "failed") throw Error(st.jobs[0].detail);
    zip = st.project!.series.chapters[0].lastPackage ?? "";
  }
  const files = unzipSync(await readFile(zip));
  expect(Object.keys(files).sort()).toEqual(
    [
      "entry.txt",
      "pages/001.png",
      "pages/002.png",
      "preflight.txt",
      "provenance.json",
      "写植指定.pdf",
      samplePlan.title + ".pdf",
    ].sort(),
  );
  const meta = await sharp(Buffer.from(files["pages/001.png"])).metadata();
  expect([meta.width, meta.height]).toEqual([
    Math.round((257 / 25.4) * 600),
    Math.round((364 / 25.4) * 600),
  ]);
  const pdf = await PDFDocument.load(files[samplePlan.title + ".pdf"]);
  expect(pdf.getPageCount()).toBe(2);
  expect(new TextDecoder().decode(files["entry.txt"])).toMatch(/Pen name/);
  expect(new TextDecoder().decode(files["preflight.txt"])).toMatch(
    /\[FATAL\] p\.2 No final art/,
  );
  expect(
    JSON.parse(new TextDecoder().decode(files["provenance.json"]))[0].finalArt
      .kind,
  ).toBe("hand-drawn");
});
