import { join } from "node:path";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import sharp from "sharp";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";
import { zipSync } from "fflate";
import { layout, type Page } from "../core/layout.ts";
import { findPaper, geometry, type Paper } from "../core/paper.ts";
import {
  lettersSvg,
  layoutText,
  readingOrder,
  type Letter,
} from "../core/letters.ts";
import { preflight, type PageFacts, type Finding } from "../core/preflight.ts";
import type { Chapter } from "../core/plan.ts";
import { printSheetImage, fontBytes, type PrintMode } from "../export/pdf.ts";
// The finished pages and the contest submission package.
export type PageSource = {
  page: Page;
  number: number;
  nameOk: boolean;
  planned: number;
  // cleaned drawing (600 dpi 1-bit) and, when toned, the printed-dots version of it
  drawing: string | null;
  toned: Buffer | null;
  toneStale: boolean;
};
const DPI = 600;
/** One finished page: your ink (+ tone dots) + lettering, 1-bit at 600 dpi. */
export async function finalPage(
  src: PageSource,
  papers: Paper[],
  direction: "rtl" | "ltr",
) {
  const paper = findPaper(src.page.paper, papers);
  const W = Math.round((paper.sheet.w / 25.4) * DPI),
    H = Math.round((paper.sheet.h / 25.4) * DPI);
  const base = src.toned ?? (src.drawing ? await readFile(src.drawing) : null);
  const k = DPI / 25.4;
  const letters = src.page.letters as unknown as Letter[];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">${lettersSvg(letters, k)}</svg>`;
  const img = base
    ? sharp(base, { limitInputPixels: 300e6 }).resize(W, H, { fit: "fill" })
    : sharp({
        create: { width: W, height: H, channels: 3, background: "#fff" },
      });
  const png = await img
    .composite(letters.length ? [{ input: Buffer.from(svg) }] : [])
    .flatten({ background: "#fff" })
    .greyscale()
    .threshold(128)
    .toColourspace("b-w")
    .png({ compressionLevel: 9 })
    .toBuffer();
  void direction;
  return png;
}
/** Facts about one page for preflight. */
export async function facts(
  src: PageSource,
  papers: Paper[],
  direction: "rtl" | "ltr",
): Promise<PageFacts> {
  const paper = findPaper(src.page.paper, papers);
  const g = geometry(paper);
  const L = layout(src.page, direction, papers);
  const letters = src.page.letters as unknown as Letter[];
  let beyond = 0;
  if (src.drawing && g.bleed) {
    // ink outside the bleed line gets cut off: sample at 75 dpi
    const w = Math.round((paper.sheet.w / 25.4) * 75),
      h = Math.round((paper.sheet.h / 25.4) * 75),
      k = w / paper.sheet.w;
    const px = await sharp(src.drawing, { limitInputPixels: 300e6 })
      .resize(w, h, { fit: "fill" })
      .greyscale()
      .raw()
      .toBuffer();
    const b = g.bleed;
    let n = 0;
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const mx = x / k,
          my = y / k;
        if (mx >= b.x && mx <= b.x + b.w && my >= b.y && my <= b.y + b.h)
          continue;
        if (px[y * w + x] < 100) n++;
      }
    beyond = n / (w * h);
  }
  const f = L.frame;
  return {
    number: src.number,
    hasDrawing: !!src.drawing,
    dpi: src.drawing ? DPI : null,
    nameOk: src.nameOk,
    planned: src.planned,
    letters: letters.length,
    overflow: letters.filter((l) => !layoutText(l).fits).length,
    outsideFrame: letters.filter(
      (l) =>
        l.kind !== "sfx" &&
        (l.x - l.w / 2 < f.x - 1 ||
          l.x + l.w / 2 > f.x + f.w + 1 ||
          l.y - l.h / 2 < f.y - 1 ||
          l.y + l.h / 2 > f.y + f.h + 1),
    ).length,
    inkBeyondBleed: beyond,
    toneStale: src.toneStale,
  };
}
export function report(findings: Finding[], label: (f: Finding) => string) {
  if (!findings.length) return "Preflight: nothing found.\n";
  return (
    findings
      .map(
        (f) =>
          "[" +
          f.severity.toUpperCase() +
          "] " +
          (f.page ? "p." + f.page + " " : "") +
          label(f),
      )
      .join("\n") + "\n"
  );
}
/** 写植指定: each page's lettering, numbered in reading order, next to a small copy of the page. */
async function letteringSheet(
  pages: {
    number: number;
    png: Buffer;
    letters: Letter[];
    order: Map<string, number>;
  }[],
  direction: "rtl" | "ltr",
) {
  const doc = await PDFDocument.create();
  const bytes = fontBytes();
  let font;
  if (bytes) {
    doc.registerFontkit(fontkit);
    font = await doc.embedFont(bytes, { subset: false });
  } else font = await doc.embedFont(StandardFonts.Helvetica);
  const mm = (v: number) => (v * 72) / 25.4;
  for (const p of pages) {
    const page = doc.addPage([mm(210), mm(297)]);
    const thumb = await sharp(p.png, { limitInputPixels: 300e6 })
      .resize({ width: 600 })
      .png()
      .toBuffer();
    const img = await doc.embedPng(thumb);
    const w = mm(85),
      h = (w * img.height) / img.width;
    page.drawImage(img, {
      x: mm(15),
      y: mm(297 - 20) - h,
      width: w,
      height: h,
    });
    page.drawText("STUDIO MIRAI  写植指定  p." + p.number, {
      x: mm(15),
      y: mm(287),
      size: 11,
      font,
      color: rgb(0, 0, 0),
    });
    let y = mm(277);
    readingOrder(p.letters, p.order, direction).forEach((l, i) => {
      const line =
        i +
        1 +
        ". [" +
        l.kind +
        (l.speaker ? " · " + l.speaker : "") +
        (l.vertical ? " · 縦" : "") +
        " · " +
        l.size +
        "pt] " +
        l.text.replace(/\s+/g, " ");
      for (let j = 0; j < line.length && y > mm(15); j += 34) {
        page.drawText(line.slice(j, j + 34), {
          x: mm(105),
          y,
          size: 9,
          font,
          color: rgb(0, 0, 0),
        });
        y -= 13;
      }
      y -= 4;
    });
  }
  return doc.save();
}
export async function buildPackage(o: {
  chapter: Chapter;
  sources: PageSource[];
  papers: Paper[];
  direction: "rtl" | "ltr";
  route: {
    name?: string;
    pages?: string;
    deadline?: string;
    requirements?: string;
  } | null;
  pitch: { title?: string; logline?: string } | null;
  provenance: unknown[];
  label: (f: Finding) => string;
  out: string;
}) {
  await mkdir(join(o.out, "pages"), { recursive: true });
  const files: Record<string, Uint8Array> = {};
  const chapterPdf = await PDFDocument.create();
  const sheetPages: {
    number: number;
    png: Buffer;
    letters: Letter[];
    order: Map<string, number>;
  }[] = [];
  const pageFacts: PageFacts[] = [];
  for (const src of o.sources) {
    const png = await finalPage(src, o.papers, o.direction);
    const name = "pages/" + String(src.number).padStart(3, "0") + ".png";
    await writeFile(join(o.out, name), png);
    files[name] = png;
    const paper = findPaper(src.page.paper, o.papers);
    const single = await PDFDocument.load(
      await printSheetImage(
        png,
        paper,
        { kind: "true" } as PrintMode,
        "p." + src.number,
      ),
    );
    for (const pg of await chapterPdf.copyPages(
      single,
      single.getPageIndices(),
    ))
      chapterPdf.addPage(pg);
    const L = layout(src.page, o.direction, o.papers);
    sheetPages.push({
      number: src.number,
      png,
      letters: src.page.letters as unknown as Letter[],
      order: new Map(L.panels.map((p) => [p.id, p.order])),
    });
    pageFacts.push(await facts(src, o.papers, o.direction));
  }
  const title = (o.pitch?.title || o.chapter.title || "manga").replace(
    /[\\/:*?"<>|]/g,
    "_",
  );
  const pdf = await chapterPdf.save();
  files[title + ".pdf"] = pdf;
  await writeFile(join(o.out, title + ".pdf"), pdf);
  const sheet = await letteringSheet(sheetPages, o.direction);
  files["写植指定.pdf"] = sheet;
  await writeFile(join(o.out, "写植指定.pdf"), sheet);
  const findings = preflight({
    pages: pageFacts,
    route: o.route,
    today: new Date().toISOString().slice(0, 10),
  });
  const pre = new TextEncoder().encode(report(findings, o.label));
  files["preflight.txt"] = pre;
  await writeFile(join(o.out, "preflight.txt"), pre);
  const entry = new TextEncoder().encode(
    [
      "Title / 作品名: " + (o.pitch?.title || o.chapter.title),
      "Pages / ページ数: " + o.sources.length,
      "Target / 応募先: " +
        (o.route?.name ?? "") +
        (o.route?.pages ? " (" + o.route.pages + ")" : ""),
      "Deadline / 締切: " + (o.route?.deadline ?? ""),
      "Logline: " + (o.pitch?.logline ?? ""),
      "Synopsis / あらすじ:",
      o.chapter.synopsis,
      "",
      "Fill in yourself / ご自身で記入:",
      "Pen name / ペンネーム:",
      "Real name / 本名:",
      "Age / 年齢:",
      "Contact / 連絡先:",
      "",
      "Requirements noted by the editor (check the official page): " +
        (o.route?.requirements ?? ""),
    ].join("\n") + "\n",
  );
  files["entry.txt"] = entry;
  await writeFile(join(o.out, "entry.txt"), entry);
  const prov = new TextEncoder().encode(JSON.stringify(o.provenance, null, 2));
  files["provenance.json"] = prov;
  await writeFile(join(o.out, "provenance.json"), prov);
  const zip = zipSync(
    Object.fromEntries(
      Object.entries(files).map(([k, v]) => [
        k,
        [v, { level: k.endsWith(".png") || k.endsWith(".pdf") ? 0 : 6 }],
      ]),
    ) as never,
  );
  await writeFile(o.out + ".zip", zip);
  return { findings, zip: o.out + ".zip", folder: o.out };
}
