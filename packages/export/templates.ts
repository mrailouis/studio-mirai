import {
  StandardFonts,
  rgb,
  popGraphicsState,
  type PDFFont,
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
function draw(d: Pen, fonts: Fonts, cmds: Cmd[]) {
  for (const c of cmds) {
    if (c.kind === "guides") sheetGuides(d, c.paper, 0);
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
