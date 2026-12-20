import sharp, { type OverlayOptions } from "sharp";
import { writePsdBuffer, type Layer, type Psd } from "ag-psd";
import { layout, bbox, type Page, type Pt } from "../core/layout.ts";
import { geometry, findPaper, type Paper } from "../core/paper.ts";
import type { StageName } from "../core/stages.ts";
import { NON_PHOTO_BLUE } from "../imaging/derive.ts";
// Layered PSD for Clip Studio Paint / Photoshop: one sheet, real dpi, named layers.
export type PsdInput = {
  page: Page;
  direction: "rtl" | "ltr";
  papers: Paper[];
  dpi: number;
  // panel id → stage image bytes
  stages: Partial<Record<StageName, Record<string, Buffer>>>;
  // the author's own cleaned drawing of the whole sheet (1-bit PNG); AI stages become hidden reference
  drawing?: Buffer;
};
const names: Record<string, string> = {
  paper: "用紙 Paper",
  blue: "青線 Blue lines",
  graphite: "下描き Pencils",
  ink: "ペン入れ Ink",
  drawing: "手描き Your drawing",
  tone: "トーン Tone",
  frames: "枠線 Panel borders",
  guides: "ガイド Guides (non-photo blue)",
};
const points = (poly: Pt[], k: number) =>
  poly.map(([x, y]) => (x * k).toFixed(2) + "," + (y * k).toFixed(2)).join(" ");
/** Stage images pasted into their panels on a transparent sheet, lines kept as alpha. */
async function stageLayer(
  W: number,
  H: number,
  k: number,
  panels: ReturnType<typeof layout>["panels"],
  images: Record<string, Buffer>,
  tint: [number, number, number] | "keep",
) {
  const parts: OverlayOptions[] = [];
  for (const p of panels) {
    const img = images[p.id];
    if (!img) continue;
    const b = bbox(p.poly);
    const left = Math.max(0, Math.round(b.x * k)),
      top = Math.max(0, Math.round(b.y * k));
    const w = Math.min(W - left, Math.round(b.w * k)),
      h = Math.min(H - top, Math.round(b.h * k));
    if (w < 2 || h < 2) continue;
    const grey = await sharp(img)
      .flatten({ background: "#fff" })
      .resize(w, h, { fit: "fill" })
      .greyscale()
      .raw()
      .toBuffer();
    // clip to the panel polygon
    const mask = await sharp(
      Buffer.from(
        `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><polygon fill="#fff" points="${points(
          p.poly.map(([x, y]) => [x - left / k, y - top / k] as Pt),
          k,
        )}"/></svg>`,
      ),
    )
      .greyscale()
      .raw()
      .toBuffer();
    const rgba = Buffer.alloc(w * h * 4);
    for (let i = 0; i < w * h; i++) {
      const dark = 255 - grey[i];
      const a = Math.round((dark * mask[i]) / 255);
      const [r, g, bl] = tint === "keep" ? [0, 0, 0] : tint;
      rgba[i * 4] = r;
      rgba[i * 4 + 1] = g;
      rgba[i * 4 + 2] = bl;
      rgba[i * 4 + 3] = a;
    }
    parts.push({
      input: rgba,
      raw: { width: w, height: h, channels: 4 },
      left,
      top,
    });
  }
  return sharp({
    create: {
      width: W,
      height: H,
      channels: 4,
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    },
  })
    .composite(parts)
    .raw()
    .toBuffer();
}
async function svgLayer(W: number, H: number, body: string) {
  return sharp(
    Buffer.from(
      `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">${body}</svg>`,
    ),
  )
    .ensureAlpha()
    .raw()
    .toBuffer();
}
const asLayer = (
  name: string,
  W: number,
  H: number,
  data: Buffer,
  hidden = false,
): Layer => ({
  name,
  hidden,
  top: 0,
  left: 0,
  bottom: H,
  right: W,
  imageData: {
    width: W,
    height: H,
    data: new Uint8ClampedArray(data.buffer, data.byteOffset, data.length),
  },
});
export async function buildPsd(o: PsdInput) {
  const paper = findPaper(o.page.paper, o.papers);
  const g = geometry(paper);
  const { panels } = layout(o.page, o.direction, o.papers);
  if (o.page.spread) throw Error("Spreads export one PSD per sheet later");
  const k = o.dpi / 25.4;
  const W = Math.round(g.sheet.w * k),
    H = Math.round(g.sheet.h * k);
  const white = await sharp({
    create: { width: W, height: H, channels: 4, background: "#fff" },
  })
    .raw()
    .toBuffer();
  const layers: Layer[] = [asLayer(names.paper, W, H, white)];
  const blue: [number, number, number] = [
    NON_PHOTO_BLUE.r,
    NON_PHOTO_BLUE.g,
    NON_PHOTO_BLUE.b,
  ];
  const order: [StageName, [number, number, number] | "keep"][] = [
    ["blue", blue],
    ["graphite", [70, 70, 70]],
    ["ink", "keep"],
  ];
  const stageData: Buffer[] = [];
  for (const [s, tint] of order) {
    const imgs = o.stages[s];
    if (!imgs || !Object.keys(imgs).length) continue;
    const data = await stageLayer(W, H, k, panels, imgs, tint);
    if (o.drawing)
      layers.push(
        asLayer(names[s] + " · AI参考 AI reference", W, H, data, true),
      );
    else {
      stageData.push(data);
      layers.push(asLayer(names[s], W, H, data));
    }
  }
  if (o.drawing) {
    // black ink on transparency, from the 1-bit page
    const g = await sharp(o.drawing, { limitInputPixels: 300e6 })
      .resize(W, H, { fit: "fill" })
      .greyscale()
      .raw()
      .toBuffer();
    const rgba = Buffer.alloc(W * H * 4);
    for (let i = 0; i < W * H; i++) rgba[i * 4 + 3] = 255 - g[i];
    stageData.push(rgba);
    layers.push(asLayer(names.drawing, W, H, rgba));
  }
  // empty layer for digital tone later
  layers.push({ name: names.tone, top: 0, left: 0, bottom: 0, right: 0 });
  const stroke = (o.page.border * k).toFixed(2);
  const frames = await svgLayer(
    W,
    H,
    panels
      .map(
        (p) =>
          `<polygon fill="none" stroke="${p.border ? "#000" : "none"}" stroke-width="${stroke}" stroke-linejoin="miter" points="${points(p.poly, k)}"/>`,
      )
      .join(""),
  );
  layers.push(asLayer(names.frames, W, H, frames));
  const r = (x: { x: number; y: number; w: number; h: number }, dash = "") =>
    `<rect fill="none" stroke="#6cbee4" stroke-width="${(0.25 * k).toFixed(2)}" ${dash} x="${x.x * k}" y="${x.y * k}" width="${x.w * k}" height="${x.h * k}"/>`;
  const guides = await svgLayer(
    W,
    H,
    (g.bleed ? r(g.bleed) : "") +
      (g.trim ? r(g.trim) : "") +
      r(g.frame, `stroke-dasharray="${2 * k} ${k}"`),
  );
  layers.push(asLayer(names.guides, W, H, guides));
  // composite for previews: paper + stages + frames + guides
  const composite = await sharp(white, {
    raw: { width: W, height: H, channels: 4 },
  })
    .composite(
      [...stageData, frames, guides].map((d) => ({
        input: d,
        raw: { width: W, height: H, channels: 4 as const },
      })),
    )
    .raw()
    .toBuffer();
  const psd: Psd = {
    width: W,
    height: H,
    channels: 3,
    bitsPerChannel: 8,
    colorMode: 3,
    children: layers,
    imageData: {
      width: W,
      height: H,
      data: new Uint8ClampedArray(
        composite.buffer,
        composite.byteOffset,
        composite.length,
      ),
    },
    imageResources: {
      resolutionInfo: {
        horizontalResolution: o.dpi,
        horizontalResolutionUnit: "PPI",
        widthUnit: "Centimeters",
        verticalResolution: o.dpi,
        verticalResolutionUnit: "PPI",
        heightUnit: "Centimeters",
      },
    },
  };
  return writePsdBuffer(psd, { generateThumbnail: false });
}
/**
 * The author's toned page for CLIP STUDIO / Photoshop: one grey layer per tone value (density =
 * darkness, cropped to its regions), the author's ink on top. Names follow toneLayerName so the
 * .clip patcher can turn them into native tone layers.
 */
export async function buildTonePsd(o: {
  ink: Buffer;
  width: number;
  height: number;
  dpi: number;
  tones: { name: string; percent: number; mask: Buffer }[];
}) {
  const { width: W, height: H } = o;
  // white paper at the bottom so the page isn't transparent in CLIP STUDIO
  const paper = new Uint8ClampedArray(W * H * 4).fill(255);
  const layers: Layer[] = [
    {
      name: "用紙 Paper",
      left: 0,
      top: 0,
      right: W,
      bottom: H,
      imageData: { width: W, height: H, data: paper },
    },
  ];
  for (const t of o.tones) {
    let x0 = W,
      y0 = H,
      x1 = -1,
      y1 = -1;
    for (let y = 0; y < H; y++) {
      const row = y * W;
      for (let x = 0; x < W; x++)
        if (t.mask[row + x]) {
          if (x < x0) x0 = x;
          if (x > x1) x1 = x;
          if (y < y0) y0 = y;
          if (y > y1) y1 = y;
        }
    }
    if (x1 < 0) continue;
    const w = x1 - x0 + 1,
      h = y1 - y0 + 1;
    const grey = Math.round(255 * (1 - t.percent / 100));
    const data = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        data[i] = data[i + 1] = data[i + 2] = grey;
        data[i + 3] = t.mask[(y0 + y) * W + x0 + x];
      }
    layers.push({
      name: t.name,
      left: x0,
      top: y0,
      right: x0 + w,
      bottom: y0 + h,
      imageData: { width: w, height: h, data },
    });
  }
  const g = await sharp(o.ink, { limitInputPixels: 300e6 })
    .resize(W, H, { fit: "fill" })
    .greyscale()
    .raw()
    .toBuffer();
  const ink = new Uint8ClampedArray(W * H * 4);
  for (let i = 0; i < W * H; i++) ink[i * 4 + 3] = 255 - g[i];
  layers.push({
    name: "手描き Your drawing",
    left: 0,
    top: 0,
    right: W,
    bottom: H,
    imageData: { width: W, height: H, data: ink },
  });
  // composite: ink over white (tone shows once CLIP STUDIO renders the tone layers)
  const comp = new Uint8ClampedArray(W * H * 4);
  for (let i = 0; i < W * H; i++) {
    comp[i * 4] = comp[i * 4 + 1] = comp[i * 4 + 2] = g[i];
    comp[i * 4 + 3] = 255;
  }
  const psd: Psd = {
    width: W,
    height: H,
    channels: 3,
    bitsPerChannel: 8,
    colorMode: 3,
    children: layers,
    imageData: { width: W, height: H, data: comp },
    imageResources: {
      resolutionInfo: {
        horizontalResolution: o.dpi,
        horizontalResolutionUnit: "PPI",
        widthUnit: "Centimeters",
        verticalResolution: o.dpi,
        verticalResolutionUnit: "PPI",
        heightUnit: "Centimeters",
      },
    },
  };
  return writePsdBuffer(psd, { generateThumbnail: false });
}
