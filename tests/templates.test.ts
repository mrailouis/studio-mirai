import { test, expect } from "vitest";
import { readFile } from "node:fs/promises";
import { PDFDocument } from "pdf-lib";
import { presets, findPaper } from "../packages/core/paper";
import {
  template,
  templateIds,
  extent,
  titles,
  type Cmd,
} from "../packages/core/templates";
import { printTemplates } from "../packages/export/templates";
import { setFont } from "../packages/export/pdf";
const near = (a: number, b: number, d = 1e-3) =>
  expect(Math.abs(a - b)).toBeLessThan(d);
test("every template fits every paper preset and is bilingual", () => {
  for (const p of presets)
    for (const id of templateIds) {
      const cmds = template(id, p, { project: "雨の屋上" });
      const e = extent(cmds);
      const where = id + " on " + p.id;
      expect(e.x, where).toBeGreaterThanOrEqual(0);
      expect(e.y, where).toBeGreaterThanOrEqual(0);
      expect(e.x + e.w, where).toBeLessThanOrEqual(p.sheet.w + 1e-6);
      expect(e.y + e.h, where).toBeLessThanOrEqual(p.sheet.h + 1e-6);
      const bi = cmds.filter(
        (c): c is Extract<Cmd, { kind: "text" }> =>
          c.kind === "text" && typeof c.text !== "string",
      );
      expect(bi.length, where).toBeGreaterThan(0);
      for (const c of bi) {
        const t = c.text as { ja: string; en: string };
        expect(t.ja.length, where).toBeGreaterThan(0);
      }
      expect(
        cmds.some((c) => c.kind === "wordmark"),
        where,
      ).toBe(true);
    }
  for (const id of templateIds)
    expect(titles[id].ja && titles[id].en).toBeTruthy();
});
test("timesheet has 144 frames with heavy lines each second", () => {
  const cmds = template("timesheet", findPaper("jp-b4-commercial"));
  const heavy = cmds.filter((c) => c.kind === "line" && c.width === 0.45);
  // per half: frames 0, 24, 48, 72 boundaries (72 counted in both halves)
  expect(heavy.length).toBe(8);
  const labels = cmds.filter((c) => c.kind === "text" && c.text === "144");
  expect(labels.length).toBe(1);
});
test("name sheet reads right page first in rtl", () => {
  const p = findPaper("jp-b4-commercial");
  const page1 = (dir: "rtl" | "ltr") =>
    template("name", p, {}, dir).find(
      (c): c is Extract<Cmd, { kind: "text" }> =>
        c.kind === "text" &&
        typeof c.text !== "string" &&
        c.text.en === "Page 1",
    )!.at[0];
  expect(page1("rtl")).toBeGreaterThan(page1("ltr"));
});
test("templates print at every preset, true size, with Japanese text", async () => {
  setFont(await readFile("packages/export/fonts/MPLUS1p-Regular.ttf"));
  for (const p of presets) {
    const doc = await PDFDocument.load(
      await printTemplates(
        [...templateIds],
        p,
        { kind: "true" },
        { project: "雨の屋上" },
      ),
    );
    expect(doc.getPageCount()).toBe(templateIds.length);
    near(doc.getPage(0).getWidth(), (p.sheet.w * 72) / 25.4);
    near(doc.getPage(0).getHeight(), (p.sheet.h * 72) / 25.4);
  }
  const tiled = await PDFDocument.load(
    await printTemplates(["slate"], findPaper("jp-b4-commercial"), {
      kind: "tiled",
      target: findPaper("iso-a4"),
    }),
  );
  expect(tiled.getPageCount()).toBe(2);
  setFont(null);
});
