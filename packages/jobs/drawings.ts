import { join } from "node:path";
import { mkdir, readFile, writeFile, lstat } from "node:fs/promises";
import { createHash } from "node:crypto";
import atomic from "write-file-atomic";
import sharp from "sharp";
import { z } from "zod";
import {
  cleanup,
  type CleanupOptions,
  type CleanupReport,
} from "../imaging/cleanup.ts";
import { storedReview } from "../core/review.ts";
// The author's own drawing of a page: originals kept untouched, cleaned 1-bit versions,
// and the provenance of every version.
const options = z.object({
  dropBlue: z.boolean(),
  threshold: z.int().min(1).max(254),
  despeckle: z.boolean(),
  deskew: z.boolean(),
});
export const drawingVersion = z.object({
  id: z.uuid(),
  imported: z.string(),
  source: z.enum(["scan", "digital"]),
  fileName: z.string().max(200),
  original: z.string().regex(/^[0-9a-f]{64}\.[a-z0-9]{1,5}$/),
  options,
  report: z.looseObject({}),
});
export type DrawingVersion = z.infer<typeof drawingVersion>;
export const drawingStore = z.object({
  page: z.uuid(),
  current: z.uuid().nullable(),
  versions: z.array(drawingVersion).max(200),
  reviews: z.array(storedReview).max(200).default([]),
});
export type DrawingStore = z.infer<typeof drawingStore>;
export { options as cleanupOptions };
export class Drawings {
  constructor(private root: string) {}
  private dir(page: string) {
    if (!/^[0-9a-f-]{36}$/i.test(page)) throw Error("Invalid page");
    return join(this.root, page, "drawing");
  }
  file(page: string, version: string) {
    if (!/^[0-9a-f-]{36}$/i.test(version)) throw Error("Invalid version");
    return join(this.dir(page), version + ".png");
  }
  async load(page: string): Promise<DrawingStore> {
    const f = join(this.dir(page), "drawing.json");
    if (!(await lstat(f).catch(() => null)))
      return { page, current: null, versions: [], reviews: [] };
    return drawingStore.parse(JSON.parse(await readFile(f, "utf8")));
  }
  async save(v: DrawingStore) {
    await mkdir(this.dir(v.page), { recursive: true });
    await atomic(
      join(this.dir(v.page), "drawing.json"),
      JSON.stringify(v, null, 2),
    );
  }
  async current(page: string) {
    const s = await this.load(page);
    return s.versions.find((v) => v.id === s.current) ?? null;
  }
  /** Keep the original bytes (by content hash) and make a cleaned version from them. */
  async import(
    page: string,
    bytes: Buffer,
    fileName: string,
    source: "scan" | "digital",
    o: CleanupOptions,
    frames: Buffer,
    sheet: { w: number; h: number },
    dpi = 600,
  ) {
    const meta = await sharp(bytes, { limitInputPixels: 300e6 }).metadata();
    if (!meta.format || !["jpeg", "png", "tiff", "webp"].includes(meta.format))
      throw Error("Unsupported image");
    const name =
      createHash("sha256").update(bytes).digest("hex") +
      "." +
      (meta.format === "jpeg" ? "jpg" : meta.format);
    await mkdir(join(this.dir(page), "originals"), { recursive: true });
    const orig = join(this.dir(page), "originals", name);
    if (!(await lstat(orig).catch(() => null)))
      await writeFile(orig, bytes, { flag: "wx" });
    return this.clean(page, name, fileName, source, o, frames, sheet, dpi);
  }
  /** Re-run the clean-up on a kept original with other settings: a new version. */
  async clean(
    page: string,
    original: string,
    fileName: string,
    source: "scan" | "digital",
    o: CleanupOptions,
    frames: Buffer,
    sheet: { w: number; h: number },
    dpi = 600,
  ) {
    if (!/^[0-9a-f]{64}\.[a-z0-9]{1,5}$/.test(original))
      throw Error("Invalid original");
    const bytes = await readFile(join(this.dir(page), "originals", original));
    // digital drawings are already straight and on the page grid
    const opts = source === "digital" ? { ...o, deskew: false } : o;
    const { png, report } = await cleanup(bytes, frames, sheet, dpi, opts);
    const v: DrawingVersion = {
      id: crypto.randomUUID(),
      imported: new Date().toISOString(),
      source,
      fileName: fileName.slice(0, 200),
      original,
      options: opts,
      report: report as unknown as Record<string, unknown>,
    };
    await writeFile(this.file(page, v.id), png, { flag: "wx" });
    const s = await this.load(page);
    await this.save({ ...s, current: v.id, versions: [...s.versions, v] });
    return v;
  }
  async preview(page: string, version: string, width = 1400) {
    const bytes = await sharp(this.file(page, version), {
      limitInputPixels: 300e6,
    })
      .resize({ width, withoutEnlargement: true })
      .webp({ quality: 85 })
      .toBuffer();
    return "data:image/webp;base64," + bytes.toString("base64");
  }
}
export type { CleanupReport };
