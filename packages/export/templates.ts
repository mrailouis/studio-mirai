import {
  StandardFonts,
  rgb,
  popGraphicsState,
  type PDFFont,
  type PDFImage,
  type RGB,
} from "pdf-lib";
import { pt, type Paper } from "../core/paper.ts";
import {
  template,
  titles,
  type Cmd,
  type Colour,
  type Bi,
  type Fill,
  type TemplateId,
} from "../core/templates.ts";
import {
  document,
  clipTile,
  tileMarks,
  sheetGuides,
  line,
  poly,
  unicodeReady,
  type Pen,
  type PrintMode,
} from "./pdf.ts";
// Brand tokens (spec §11).
export const SEAL_RED = rgb(0xc8 / 255, 0x31 / 255, 0x2b / 255);
const colours: Record<Colour, RGB> = {
  ink: rgb(0.067, 0.067, 0.067),
  blue: rgb(0.4, 0.73, 0.88),
  red: SEAL_RED,
  grey: rgb(0.45, 0.45, 0.45),
};
type Fonts = { body: PDFFont; latinBold: PDFFont };
const words = (t: string | Bi) =>
  typeof t === "string"
    ? t
    : unicodeReady()
      ? t.en
        ? t.ja + "  " + t.en
        : t.ja
      : t.en || t.ja;
function write(
  d: Pen,
  f: PDFFont,
  value: string,
  at: [number, number],
  size: number,
  colour: RGB,
  align: "left" | "centre" | "right" = "left",
) {
  const sizePt = pt(size * d.s);
  let width = 0;
  try {
    width = f.widthOfTextAtSize(value, sizePt);
  } catch {
    width = 0;
  }
  const p = d.map(at);
  d.page.drawText(value, {
    x: p.x - (align === "centre" ? width / 2 : align === "right" ? width : 0),
    y: p.y,
    size: sizePt,
    font: f,
    color: colour,
  });
}
/** Square red hanko with 未来 stacked, white inner border. */
function seal(d: Pen, fonts: Fonts, at: [number, number], size: number) {
  const [x, y] = at;
  const a = d.map([x, y + size]),
    b = d.map([x + size, y]);
  d.page.drawRectangle({
    x: a.x,
    y: a.y,
    width: b.x - a.x,
    height: b.y - a.y,
    color: SEAL_RED,
  });
  const inset = size * 0.08;
  poly(
    d,
    [
      [x + inset, y + inset],
      [x + size - inset, y + inset],
      [x + size - inset, y + size - inset],
      [x + inset, y + size - inset],
    ],
    size * 0.025,
    rgb(1, 1, 1),
  );
  if (unicodeReady()) {
    const g = size * 0.38;
    // drawn three times with tiny offsets for a carved, heavier look
    for (const o of [0, 0.012, -0.012])
      for (const [ch, row] of [
        ["未", 0],
        ["来", 1],
      ] as const)
        write(
          d,
          fonts.body,
          ch,
          [x + size / 2 + o * size, y + inset + g * 0.95 + row * g * 1.02],
          g,
          rgb(1, 1, 1),
          "centre",
        );
  } else
    write(
      d,
      fonts.latinBold,
      "MR",
      [x + size / 2, y + size * 0.62],
      size * 0.36,
      rgb(1, 1, 1),
      "centre",
    );
}
/** STUDIO MIRAI wordmark with スタジオ未来 after a rule. */
function wordmark(
  d: Pen,
  fonts: Fonts,
  at: [number, number],
  h: number,
  tone: RGB = colours.ink,
) {
  const [x, y] = at;
  const latin = "STUDIO MIRAI";
  const size = h * 0.72;
  write(d, fonts.latinBold, latin, [x, y + h * 0.78], size, tone);
  const w = fonts.latinBold.widthOfTextAtSize(latin, pt(size * d.s)) / pt(d.s);
  const rx = x + w + h * 0.35;
  line(d, [rx, y + h * 0.1], [rx, y + h * 0.9], Math.max(0.15, h * 0.02), tone);
  if (unicodeReady())
    write(
      d,
      fonts.body,
      "スタジオ未来",
      [rx + h * 0.35, y + h * 0.74],
      h * 0.48,
      tone,
    );
}
function stamp(
  d: Pen,
  fonts: Fonts,
  centre: [number, number],
  size: number,
  t: Bi,
) {
  const c = d.map(centre);
  const r = pt((size / 2) * d.s);
  d.page.drawCircle({
    x: c.x,
    y: c.y,
    size: r,
    borderColor: SEAL_RED,
    borderWidth: pt(size * 0.05 * d.s),
  });
  d.page.drawCircle({
    x: c.x,
    y: c.y,
    size: r * 0.84,
    borderColor: SEAL_RED,
    borderWidth: pt(size * 0.015 * d.s),
  });
  if (unicodeReady())
    write(
      d,
      fonts.body,
      t.ja,
      [centre[0], centre[1] + size * 0.07],
      size * (t.ja.length > 2 ? 0.2 : 0.27),
      SEAL_RED,
      "centre",
    );
  write(
    d,
    fonts.latinBold,
    t.en,
    [centre[0], centre[1] + size * 0.26],
    size * 0.1,
    SEAL_RED,
    "centre",
  );
}
function rounded(
  d: Pen,
  r: { x: number; y: number; w: number; h: number },
  radius: number,
  width: number,
  colour: RGB,
  dash?: number[],
) {
  // corners as short chamfers; reads as rounded at sticker sizes
  const k = Math.min(radius, r.w / 4, r.h / 4);
  poly(
    d,
    [
      [r.x + k, r.y],
      [r.x + r.w - k, r.y],
      [r.x + r.w, r.y + k],
      [r.x + r.w, r.y + r.h - k],
      [r.x + r.w - k, r.y + r.h],
      [r.x + k, r.y + r.h],
      [r.x, r.y + r.h - k],
      [r.x, r.y + k],
    ],
    width,
    colour,
    dash,
  );
}
type Picture = { image: PDFImage; w: number; h: number };
function draw(
  d: Pen,
  fonts: Fonts,
  cmds: Cmd[],
  pictures: Map<string, Picture> = new Map(),
) {
  for (const c of cmds) {
    if (c.kind === "image") {
      const pic = pictures.get(pictureKey(c));
      if (!pic) continue;
      // contain inside the box, centred
      const s = Math.min(c.r.w / pic.w, c.r.h / pic.h);
      const w = pic.w * s,
        h = pic.h * s;
      const x = c.r.x + (c.r.w - w) / 2,
        y = c.r.y + (c.r.h - h) / 2;
      const a = d.map([x, y + h]),
        b = d.map([x + w, y]);
      d.page.drawImage(pic.image, {
        x: a.x,
        y: a.y,
        width: b.x - a.x,
        height: b.y - a.y,
      });
    } else if (c.kind === "guides") sheetGuides(d, c.paper, 0);
    else if (c.kind === "rect") {
      if (c.fill) {
        const a = d.map([c.r.x, c.r.y + c.r.h]),
          b = d.map([c.r.x + c.r.w, c.r.y]);
        d.page.drawRectangle({
          x: a.x,
          y: a.y,
          width: b.x - a.x,
          height: b.y - a.y,
          color: colours[c.fill],
        });
      }
      if (c.radius)
        rounded(d, c.r, c.radius, c.width, colours[c.colour], c.dash);
      else
        poly(
          d,
          [
            [c.r.x, c.r.y],
            [c.r.x + c.r.w, c.r.y],
            [c.r.x + c.r.w, c.r.y + c.r.h],
            [c.r.x, c.r.y + c.r.h],
          ],
          c.width,
          colours[c.colour],
          c.dash,
        );
    } else if (c.kind === "line") {
      if (c.dash)
        poly(d, [c.a, c.b, c.b, c.a], c.width, colours[c.colour], c.dash);
      else line(d, c.a, c.b, c.width, colours[c.colour]);
    } else if (c.kind === "text")
      write(
        d,
        fonts.body,
        words(c.text),
        c.at,
        c.size,
        colours[c.colour],
        c.align,
      );
    else if (c.kind === "seal") seal(d, fonts, c.at, c.size);
    else if (c.kind === "wordmark")
      wordmark(
        d,
        fonts,
        c.at,
        c.height,
        c.colour ? colours[c.colour] : colours.ink,
      );
    else stamp(d, fonts, c.centre, c.size, c.text);
  }
}
const pictureKey = (c: Extract<Cmd, { kind: "image" }>) =>
  c.key +
  (c.crop ? "@" + [c.crop.x, c.crop.y, c.crop.w, c.crop.h].join(",") : "");
/**
 * Filled studio sheets (character sheets, name sheets …) as one PDF at true size.
 * `images` maps the keys used in image commands to PNG/JPEG bytes.
 */
export async function printSheets(
  sheets: { title: Bi; cmds: Cmd[] }[],
  paper: Paper,
  images: Record<string, Uint8Array>,
  docTitle: string,
) {
  const { doc, entries, font } = await document(
    paper.sheet,
    { kind: "true" },
    sheets.length,
  );
  const fonts: Fonts = {
    body: font,
    latinBold: await doc.embedFont(StandardFonts.HelveticaBold),
  };
  doc.setTitle(docTitle);
  const pictures = new Map<string, Picture>();
  const sharp = (await import("sharp")).default;
  for (const sh of sheets)
    for (const c of sh.cmds) {
      if (c.kind !== "image" || pictures.has(pictureKey(c))) continue;
      const src = images[c.key];
      if (!src) continue;
      let img = sharp(src);
      const m = await img.metadata();
      if (c.crop) {
        const left = Math.round(c.crop.x * m.width!),
          top = Math.round(c.crop.y * m.height!);
        img = img.extract({
          left,
          top,
          width: Math.max(
            1,
            Math.min(m.width! - left, Math.round(c.crop.w * m.width!)),
          ),
          height: Math.max(
            1,
            Math.min(m.height! - top, Math.round(c.crop.h * m.height!)),
          ),
        });
      }
      const { data, info } = await img
        .png()
        .toBuffer({ resolveWithObject: true });
      pictures.set(pictureKey(c), {
        image: await doc.embedPng(data),
        w: info.width,
        h: info.height,
      });
    }
  entries.forEach((e, i) => {
    draw(e.d, fonts, sheets[i].cmds, pictures);
    write(
      e.d,
      fonts.body,
      "STUDIO MIRAI  |  " + words(sheets[i].title) + "  |  " + paper.name,
      [6, paper.sheet.h - 3],
      2.2,
      colours.blue,
    );
  });
  return doc.save();
}
/** Print templates on a paper, one page each, at true size, fitted or tiled. */
export async function printTemplates(
  ids: TemplateId[],
  paper: Paper,
  mode: PrintMode,
  fill: Fill = {},
  direction: "rtl" | "ltr" = "rtl",
) {
  const { doc, entries, label, font } = await document(
    paper.sheet,
    mode,
    ids.length,
  );
  const fonts: Fonts = {
    body: font,
    latinBold: await doc.embedFont(StandardFonts.HelveticaBold),
  };
  doc.setTitle("Studio Mirai templates");
  const perSheet = entries.length / ids.length;
  entries.forEach((e, i) => {
    const id = ids[Math.floor(i / perSheet)];
    if (e.tile) clipTile(e);
    draw(e.d, fonts, template(id, paper, fill, direction));
    const t = titles[id];
    write(
      e.d,
      fonts.body,
      "STUDIO MIRAI  |  " + words(t) + "  |  " + paper.name + "  |  " + label,
      [6, paper.sheet.h - 3],
      2.2,
      colours.blue,
    );
    if (e.tile) {
      e.d.page.pushOperators(popGraphicsState());
      tileMarks(e, label);
    }
  });
  return doc.save();
}
