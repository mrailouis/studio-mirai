import { describe, expect, it } from "vitest";
import {
  character,
  nameSheet,
  wrapText,
  area,
  extent,
} from "../packages/core/templates.ts";
import { presets } from "../packages/core/paper.ts";
import { printSheets } from "../packages/export/templates.ts";
import { PDFDocument } from "pdf-lib";
import sharp from "sharp";
const a4 = presets.find((p) => p.id === "iso-a4")!;
const inside = (r: { x: number; y: number; w: number; h: number }) => {
  const a = area(a4);
  return (
    r.x >= a.x - 0.01 &&
    r.y >= a.y - 0.01 &&
    r.x + r.w <= a.x + a.w + 0.01 &&
    r.y + r.h <= a.y + a.h + 0.01
  );
};
describe("filled studio sheets", () => {
  it("fills a character sheet with facts and the reference drawing", () => {
    const cmds = character(
      a4,
      { project: "eighteen" },
      {
        name: "Haruka Sato",
        age: "18",
        height: "156 cm",
        outfit: "Oversized sweatshirt",
        notes: "私",
        image: "haruka",
      },
    );
    const texts = cmds
      .filter((c) => c.kind === "text")
      .map((c) => (c as { text: unknown }).text);
    expect(texts).toContain("Haruka Sato");
    expect(texts).toContain("156 cm");
    const imgs = cmds.filter((c) => c.kind === "image") as Extract<
      (typeof cmds)[number],
      { kind: "image" }
    >[];
    expect(imgs).toHaveLength(2);
    expect(imgs.every((c) => c.key === "haruka" && inside(c.r))).toBe(true);
    // turnaround above expressions, crops cover the whole drawing
    expect(imgs[0].r.y).toBeLessThan(imgs[1].r.y);
    expect(imgs[0].crop!.h + imgs[1].crop!.h).toBeCloseTo(1);
    const blank = extent(character(a4));
    const e = extent(cmds);
    expect(
      e.x >= blank.x - 0.01 &&
        e.y >= blank.y - 0.01 &&
        e.x + e.w <= blank.x + blank.w + 0.01 &&
        e.y + e.h <= blank.y + blank.h + 0.01,
    ).toBe(true);
  });
  it("puts storyboards or beats on a name sheet, page numbers kept", () => {
    const cmds = nameSheet(a4, {}, "rtl", [
      { number: 5, image: "p5" },
      {
        number: 6,
        beat: "Silence. She turns the TV on, muted.",
        dialogue: ["Kenji: 誕生日おめでとう"],
      },
      { number: 7 },
    ]);
    const imgs = cmds.filter((c) => c.kind === "image");
    expect(imgs).toHaveLength(1);
    const pageLabels = cmds
      .filter(
        (c) =>
          c.kind === "text" &&
          typeof (c as { text: unknown }).text === "object",
      )
      .map((c) => (c as { text: { en: string } }).text.en);
    expect(pageLabels).toEqual(
      expect.arrayContaining(["Page 5", "Page 6", "Page 7"]),
    );
    expect(pageLabels).not.toContain("Page 8");
    const said = cmds
      .filter((c) => c.kind === "text")
      .map((c) => (c as { text: unknown }).text);
    expect(said).toContain("Kenji: 誕生日おめでとう");
    const blank = extent(nameSheet(a4));
    const e = extent(cmds);
    expect(
      e.x >= blank.x - 0.01 &&
        e.y >= blank.y - 0.01 &&
        e.x + e.w <= blank.x + blank.w + 0.01 &&
        e.y + e.h <= blank.y + blank.h + 0.01,
    ).toBe(true);
  });
  it("wraps Latin by words and Japanese by characters", () => {
    expect(wrapText("one two three four", 13, 2.5)).toEqual([
      "one two",
      "three four",
    ]);
    expect(wrapText("あいうえおかきくけこ", 10, 2)).toEqual([
      "あいうえお",
      "かきくけこ",
    ]);
  });
  it("prints filled sheets with the pictures embedded", async () => {
    const png = await sharp({
      create: { width: 400, height: 300, channels: 3, background: "#fff" },
    })
      .png()
      .toBuffer();
    const bytes = await printSheets(
      [
        {
          title: { ja: "キャラクター表", en: "Character sheet" },
          cmds: character(a4, {}, { name: "Aoi", image: "a" }),
        },
      ],
      a4,
      { a: png },
      "test",
    );
    const doc = await PDFDocument.load(bytes);
    expect(doc.getPageCount()).toBe(1);
  });
});
import { scriptSheet } from "../packages/core/templates.ts";
describe("panel script sheet", () => {
  it("places whole pages until the sheet is full, then reports how many", () => {
    const pg = (n: number) => ({
      number: n,
      purpose: "Beat " + n,
      panels: Array.from({ length: 5 }, (_, i) => ({
        shot: "mid, eye level",
        action:
          "Action of panel " +
          (i + 1) +
          " ".repeat(1) +
          "with some longer description to wrap across lines",
        said: ["Kenji: 「誕生日おめでとう」"],
      })),
    });
    const pages = Array.from({ length: 10 }, (_, i) => pg(i + 1));
    const r = scriptSheet(
      presets.find((p) => p.id === "iso-a4")!,
      { project: "eighteen" },
      pages,
    );
    expect(r.placed).toBeGreaterThan(0);
    expect(r.placed).toBeLessThan(10);
    const blank = extent(
      scriptSheet(
        presets.find((p) => p.id === "iso-a4")!,
        {},
        [],
      ).cmds,
    );
    const e = extent(r.cmds);
    expect(e.y + e.h).toBeLessThanOrEqual(
      blank.y +
        Math.max(blank.h, area(presets.find((p) => p.id === "iso-a4")!).h) +
        0.01,
    );
    const texts = r.cmds
      .filter((c) => c.kind === "text")
      .map((c) => (c as { text: unknown }).text);
    expect(texts).toContain("Page 1  Beat 1");
  });
});
