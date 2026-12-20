import { join } from "node:path";
import {
  mkdir,
  readFile,
  readdir,
  rm,
  lstat,
  writeFile,
} from "node:fs/promises";
import atomic from "write-file-atomic";
import { page, newPage, leaves, type Page } from "../core/layout.ts";
import { letter } from "../core/letters.ts";
import { findPaper, type Paper } from "../core/paper.ts";
import { printPage, testSheet, type PrintMode } from "../export/pdf.ts";
import type { PrintStage } from "../core/stages.ts";
// One JSON file per page under pages/, newest first.
export class Pages {
  all: Page[] = [];
  constructor(
    private root: string,
    private exports: string,
  ) {}
  async restore() {
    await mkdir(this.root, { recursive: true });
    if ((await lstat(this.root)).isSymbolicLink()) throw Error();
    for (const f of await readdir(this.root))
      if (/^[0-9a-f-]{36}\.json$/i.test(f)) {
        const value = page.parse(
          JSON.parse(await readFile(join(this.root, f), "utf8")),
        );
        if (value.id + ".json" !== f) throw Error();
        this.all.push(value);
      }
    this.all.sort((a, b) => b.created.localeCompare(a.created));
  }
  private file(id: string) {
    if (!/^[0-9a-f-]{36}$/i.test(id)) throw Error("Invalid page");
    return join(this.root, id + ".json");
  }
  get(id: string) {
    const value = this.all.find((p) => p.id === id);
    if (!value) throw Error("Unknown page");
    return value;
  }
  async create(template: string, paper: string, title: string) {
    const value = newPage(
      template,
      paper,
      title,
      crypto.randomUUID(),
      new Date().toISOString(),
    );
    await writeFile(this.file(value.id), JSON.stringify(value, null, 2), {
      flag: "wx",
    });
    this.all.unshift(value);
    return value;
  }
  async save(input: Page) {
    const old = this.get(input.id);
    const value = page.parse({ ...input, created: old.created });
    // lettering is validated strictly here (the page schema keeps it loose)
    letter.array().max(300).parse(value.letters);
    const ids = new Set([
      ...leaves(value.root).map((l) => l.id),
      ...value.insets.map((i) => i.id),
    ]);
    if (ids.size !== leaves(value.root).length + value.insets.length)
      throw Error("Duplicate panel");
    // Assignments of removed panels are dropped.
    value.assign = Object.fromEntries(
      Object.entries(value.assign).filter(([k]) => ids.has(k)),
    );
    await atomic(this.file(value.id), JSON.stringify(value, null, 2));
    this.all = this.all.map((p) => (p.id === value.id ? value : p));
  }
  /** Page number in creation order, for export names. */
  number(p: Page) {
    return String(this.all.length - this.all.indexOf(p)).padStart(2, "0");
  }
  async remove(id: string) {
    this.get(id);
    await rm(this.file(id));
    this.all = this.all.filter((p) => p.id !== id);
  }
  async write(name: string, bytes: Uint8Array, ext = ".pdf") {
    await mkdir(this.exports, { recursive: true });
    const stamp = new Date().toISOString().replace(/[-:.Z]/g, "");
    const path = join(this.exports, name + "-" + stamp + ext);
    await writeFile(path, bytes, { flag: "wx" });
    return path;
  }
  async print(
    id: string,
    direction: "rtl" | "ltr",
    papers: Paper[],
    mode: "true" | "fit" | "tiled",
    target: string,
    correction: number,
    margin = 5,
    stage: PrintStage = "frames",
    images: Record<string, Uint8Array> = {},
  ) {
    const p = this.get(id);
    const m: PrintMode =
      mode === "fit"
        ? { kind: "fit", target: findPaper(target, papers), margin, correction }
        : mode === "tiled"
          ? {
              kind: "tiled",
              target: findPaper(target, papers),
              margin,
              correction,
            }
          : { kind: "true", correction };
    const index = this.number(p);
    return this.write(
      "page-" +
        index +
        "-" +
        (mode === "fit"
          ? "fit-" + target
          : mode === "tiled"
            ? "tiled-" + target
            : "true-size") +
        (stage === "frames" ? "" : "-" + stage),
      await printPage(p, direction, papers, m, stage, images),
    );
  }
  async test(paperId: string, papers: Paper[], correction: number) {
    return this.write(
      "calibration-" + paperId,
      await testSheet(findPaper(paperId, papers), { kind: "true", correction }),
    );
  }
}
