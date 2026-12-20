import { join } from "node:path";
import { mkdir, readFile, writeFile, lstat } from "node:fs/promises";
import atomic from "write-file-atomic";
import sharp from "sharp";
import {
  toneState,
  suggestion,
  suggestionJsonSchema,
  suggestPrompt,
  toneLayerName,
  type ToneState,
} from "../core/tone.ts";
import { findRegions, overlay, toneMask, dots } from "../imaging/regions.ts";
import { buildTonePsd } from "../export/psd.ts";
import { patchTone, parseToneName } from "../export/clip.ts";
import { convertToClip } from "./csp.ts";
import type { Runner, Task } from "./runner.ts";
import { runClaude } from "./claude.ts";
type Ask = typeof runClaude;
type Panel = { id: string; poly: [number, number][] };
export type Inputs = {
  drawing: string;
  drawingId: string;
  panels: Panel[];
  sheet: { w: number; h: number };
};
const WORK_DPI = 150;
// Screentone on the author's own page: regions, assignments, and the three outputs.
export class Tones {
  constructor(private root: string) {}
  private dir(page: string) {
    if (!/^[0-9a-f-]{36}$/i.test(page)) throw Error("Invalid page");
    return join(this.root, page, "tone");
  }
  async load(page: string): Promise<ToneState | null> {
    const f = join(this.dir(page), "tone.json");
    if (!(await lstat(f).catch(() => null))) return null;
    return toneState.parse(JSON.parse(await readFile(f, "utf8")));
  }
  async save(t: ToneState) {
    await mkdir(this.dir(t.page), { recursive: true });
    await atomic(
      join(this.dir(t.page), "tone.json"),
      JSON.stringify(toneState.parse(t), null, 2),
    );
  }
  /** Find the closed regions of the current drawing (keeps nothing from an older drawing). */
  async find(page: string, i: Inputs, gap: number, lpi: number, angle: number) {
    const map = await findRegions(
      await readFile(i.drawing),
      i.panels,
      i.sheet,
      WORK_DPI,
      gap,
    );
    const t: ToneState = {
      page,
      drawing: i.drawingId,
      gap,
      lpi,
      angle,
      regions: map.regions.map(({ id, area, cx, cy, x, y, w, h, panel }) => ({
        id,
        area,
        cx,
        cy,
        x,
        y,
        w,
        h,
        panel,
      })),
      assign: {},
      suggested: false,
    };
    await this.save(t);
    return t;
  }
  async preview(page: string, i: Inputs) {
    const t = await this.load(page);
    if (!t) throw Error("Find regions first");
    const map = await findRegions(
      await readFile(i.drawing),
      i.panels,
      i.sheet,
      WORK_DPI,
      t.gap,
    );
    const percent = Object.fromEntries(
      Object.entries(t.assign).map(([k, v]) => [Number(k), v.percent]),
    );
    const png = await overlay(await readFile(i.drawing), map, percent);
    return "data:image/png;base64," + png.toString("base64");
  }
  /** The editor (Claude, reading the numbered overlay) suggests a label and tone per region. */
  async suggest(
    page: string,
    i: Inputs,
    palette: number[],
    toolset: string,
    style: string,
    direction: "rtl" | "ltr",
    runner: Runner,
    bin: string,
    ask: Ask = runClaude,
  ) {
    const t = await this.load(page);
    if (!t) throw Error("Find regions first");
    await runner.enqueue({
      kind: "chat",
      page,
      label: "tone|" + page,
      expect: "out/result.json",
      request: { type: "toneSuggest", page },
      run: async (task: Task) => {
        const map = await findRegions(
          await readFile(i.drawing),
          i.panels,
          i.sheet,
          WORK_DPI,
          t.gap,
        );
        await writeFile(
          join(task.dir, "regions.png"),
          await overlay(await readFile(i.drawing), map),
        );
        const r = await ask({
          task,
          override: bin,
          prompt: suggestPrompt({
            regions: t.regions.map((x) => x.id),
            palette,
            toolset,
            style,
            direction,
          }),
          schema: suggestionJsonSchema(),
          tools: ["Read"],
        });
        const v = suggestion.parse(r.structured);
        await writeFile(
          join(task.dir, "out", "result.json"),
          JSON.stringify(v, null, 2),
        );
        const now = await this.load(page);
        if (!now || now.drawing !== t.drawing) return;
        const ids = new Set(now.regions.map((x) => x.id));
        const assign = { ...now.assign };
        for (const s of v.regions)
          if (ids.has(s.region))
            assign[String(s.region)] = {
              label: s.label,
              percent: palette.includes(s.percent)
                ? s.percent
                : nearest(palette, s.percent),
            };
        await this.save({ ...now, assign, suggested: true });
      },
    });
  }
  /** Masks per tone value at output resolution. */
  async masks(t: ToneState, i: Inputs, dpi: number) {
    const map = await findRegions(
      await readFile(i.drawing),
      i.panels,
      i.sheet,
      WORK_DPI,
      t.gap,
    );
    const W = Math.round((i.sheet.w / 25.4) * dpi),
      H = Math.round((i.sheet.h / 25.4) * dpi);
    const by = new Map<number, Set<number>>();
    for (const [id, a] of Object.entries(t.assign))
      if (a.percent > 0)
        (by.get(a.percent) ?? by.set(a.percent, new Set()).get(a.percent)!).add(
          Number(id),
        );
    const tuck = Math.max(1, t.gap + 1);
    return {
      W,
      H,
      tones: [...by.entries()]
        .sort((a, b) => a[0] - b[0])
        .map(([percent, ids]) => ({
          percent,
          mask: toneMask(map, ids, W, H, tuck),
        })),
    };
  }
  async psd(t: ToneState, i: Inputs, dpi = 600) {
    const { W, H, tones } = await this.masks(t, i, dpi);
    return buildTonePsd({
      ink: await readFile(i.drawing),
      width: W,
      height: H,
      dpi,
      tones: tones.map((x) => ({
        name: toneLayerName(x.percent, t.lpi, t.angle),
        percent: x.percent,
        mask: x.mask,
      })),
    });
  }
  /** The finished page as printed dots under the ink, 1-bit at `dpi`. */
  async print(t: ToneState, i: Inputs, dpi = 600) {
    const { W, H, tones } = await this.masks(t, i, dpi);
    const ink = await sharp(await readFile(i.drawing), {
      limitInputPixels: 300e6,
    })
      .resize(W, H, { fit: "fill" })
      .greyscale()
      .raw()
      .toBuffer();
    const out = Buffer.from(ink);
    for (const x of tones) {
      const d = dots(x.mask, W, H, x.percent, t.lpi, t.angle, dpi);
      for (let k = 0; k < out.length; k++) if (d[k] === 0) out[k] = 0;
    }
    return sharp(out, { raw: { width: W, height: H, channels: 1 } })
      .threshold(128)
      .toColourspace("b-w")
      .png({ compressionLevel: 9 })
      .toBuffer();
  }
  /** Native CLIP STUDIO tone: write the PSD, let CSP save it as .clip, patch the tone layers. */
  async clip(
    page: string,
    t: ToneState,
    i: Inputs,
    runner: Runner,
    out: (bytes: Buffer) => Promise<string>,
    dpi = 600,
    convert = convertToClip,
  ) {
    await runner.enqueue({
      kind: "chat",
      page,
      label: "clip|" + page,
      expect: "out/page.clip",
      request: { type: "toneExport", page, kind: "clip" },
      run: async (task: Task) => {
        const psd = join(task.dir, "out", "page.psd");
        await writeFile(psd, await this.psd(t, i, dpi));
        await task.report(30);
        const raw = join(task.dir, "out", "page-csp.clip");
        await convert(psd, raw, task.signal);
        await task.report(80);
        const { clip, toned } = await patchTone(await readFile(raw), (n) =>
          parseToneName(n),
        );
        await writeFile(join(task.dir, "out", "page.clip"), clip);
        await writeFile(
          join(task.dir, "result.md"),
          "Tone layers: " + toned.join(", "),
        );
        await out(clip);
      },
    });
  }
}
function nearest(palette: number[], v: number) {
  return palette.reduce(
    (a, b) => (Math.abs(b - v) < Math.abs(a - v) ? b : a),
    palette[0],
  );
}
