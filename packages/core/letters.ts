import { z } from "zod";
import { bbox, type Pt } from "./layout.ts";
// Lettering (写植): balloons, narration and sound effects as editable text on the page, in mm.
export const letter = z.object({
  id: z.string().regex(/^[a-z0-9-]{1,40}$/),
  panel: z.string().max(40).nullable(),
  kind: z.enum(["speech", "thought", "narration", "sfx"]),
  speaker: z.string().max(60),
  text: z.string().max(400),
  // balloon centre and size, mm on the sheet
  x: z.number(),
  y: z.number(),
  w: z.number().min(4).max(200),
  h: z.number().min(4).max(300),
  // Japanese is set top-to-bottom in columns read right to left (縦書き)
  vertical: z.boolean(),
  // type size in points
  size: z.number().min(4).max(72),
  // tail tip, mm; null = no tail
  tail: z.tuple([z.number(), z.number()]).nullable(),
});
export type Letter = z.infer<typeof letter>;
/** Mostly Japanese text reads vertically. */
export const isJapanese = (s: string) => {
  const ja = (s.match(/[\u3040-\u30ff\u3400-\u9fff\uff00-\uffef]/g) ?? [])
    .length;
  return ja > 0 && ja >= s.replace(/\s/g, "").length * 0.5;
};
const PT = 25.4 / 72;
/** Break text into columns (vertical) or lines (horizontal) that fit the balloon. */
export function layoutText(
  l: Pick<Letter, "text" | "w" | "h" | "vertical" | "size">,
) {
  const em = l.size * PT; // mm per character cell
  if (l.vertical) {
    const perCol = Math.max(1, Math.floor((l.h * 0.78) / em));
    const chars = [...l.text.replace(/\s+/g, "")];
    const cols: string[] = [];
    // 禁則: closing punctuation and small kana never start a column; they hang on the one before
    const noStart =
      /^[、。，．」』）)！？!?ー…‥ぁぃぅぇぉっゃゅょァィゥェォッャュョ]$/;
    let cur: string[] = [];
    for (const ch of chars) {
      if (cur.length >= perCol && !noStart.test(ch)) {
        cols.push(cur.join(""));
        cur = [];
      }
      cur.push(ch);
    }
    if (cur.length) cols.push(cur.join(""));
    return { lines: cols, em, fits: cols.length * em * 1.15 <= l.w * 0.85 };
  }
  // horizontal: wrap on spaces at ~0.55 em per Latin character
  const perLine = Math.max(4, Math.floor((l.w * 0.78) / (em * 0.55)));
  const lines: string[] = [];
  let cur = "";
  for (const word of l.text.split(/\s+/)) {
    if ((cur + " " + word).trim().length > perLine && cur) {
      lines.push(cur);
      cur = word;
    } else cur = (cur + " " + word).trim();
  }
  if (cur) lines.push(cur);
  return { lines, em, fits: lines.length * em * 1.2 <= l.h * 0.8 };
}
/** Balloon size that holds the text comfortably at this type size. */
export function sizeFor(text: string, vertical: boolean, size: number) {
  const em = size * PT;
  const n = [...text.replace(/\s+/g, "")].length;
  if (vertical) {
    const perCol = Math.min(10, Math.max(3, Math.ceil(Math.sqrt(n * 1.6))));
    const cols = Math.max(1, Math.ceil(n / perCol));
    return {
      w: Math.max(10, cols * em * 1.2 + 6),
      h: Math.max(12, perCol * em + 8),
    };
  }
  const len = text.length;
  const perLine = Math.min(22, Math.max(6, Math.ceil(Math.sqrt(len * 3))));
  const lines = Math.max(1, Math.ceil(len / perLine));
  return {
    w: Math.max(14, perLine * em * 0.55 + 8),
    h: Math.max(9, lines * em * 1.2 + 6),
  };
}
let seq = 0;
const lid = () => "l-" + Date.now().toString(36) + (seq++).toString(36);
/**
 * First placement from the planned dialogue: in each panel, balloons go along the top edge in
 * reading order (right to left for rtl), sfx near the middle, tails pointing down into the panel.
 */
export function placeLetters(
  panels: { id: string; poly: Pt[]; order: number }[],
  script: { dialogue: { speaker: string; text: string }[]; sfx: string[] }[],
  direction: "rtl" | "ltr",
  size = 8,
): Letter[] {
  const out: Letter[] = [];
  const ordered = [...panels].sort((a, b) => a.order - b.order);
  ordered.forEach((p, i) => {
    const s = script[i];
    if (!s) return;
    const b = bbox(p.poly);
    let cursor = direction === "rtl" ? b.x + b.w - 3 : b.x + 3;
    for (const d of s.dialogue) {
      const vertical = isJapanese(d.text);
      const isThought = /^[（(].*[）)]$/.test(d.text.trim());
      const isNarration = !d.speaker.trim();
      const text = isThought ? d.text.trim().slice(1, -1) : d.text;
      const { w, h } = sizeFor(text, vertical, size);
      const cw = Math.min(w, b.w * 0.6),
        ch = Math.min(h, b.h * 0.7);
      const x = direction === "rtl" ? cursor - cw / 2 : cursor + cw / 2;
      const y = b.y + 3 + ch / 2;
      out.push({
        id: lid(),
        panel: p.id,
        kind: isNarration ? "narration" : isThought ? "thought" : "speech",
        speaker: d.speaker,
        text,
        x,
        y,
        w: cw,
        h: ch,
        vertical,
        size,
        tail: isNarration
          ? null
          : [
              x + (direction === "rtl" ? -cw * 0.2 : cw * 0.2),
              y + ch / 2 + Math.min(10, b.h * 0.15),
            ],
      });
      cursor += direction === "rtl" ? -(cw + 3) : cw + 3;
    }
    s.sfx.forEach((t, j) => {
      const vertical = isJapanese(t);
      const { w, h } = sizeFor(t, vertical, size * 1.8);
      out.push({
        id: lid(),
        panel: p.id,
        kind: "sfx",
        speaker: "",
        text: t,
        x: b.x + b.w * (0.3 + 0.4 * ((j + 1) / (s.sfx.length + 1))),
        y: b.y + b.h * 0.62,
        w: Math.min(w, b.w * 0.5),
        h: Math.min(h, b.h * 0.5),
        vertical,
        size: size * 1.8,
        tail: null,
      });
    });
  });
  return out;
}
/** Letters in reading order: panel order, then top to bottom in bands, then right-to-left (rtl). */
export function readingOrder(
  letters: Letter[],
  panelOrder: Map<string, number>,
  direction: "rtl" | "ltr",
) {
  return [...letters].sort((a, b) => {
    const pa = panelOrder.get(a.panel ?? "") ?? 99,
      pb = panelOrder.get(b.panel ?? "") ?? 99;
    if (pa !== pb) return pa - pb;
    const top = a.y - a.h / 2 - (b.y - b.h / 2);
    if (Math.abs(top) > 6) return top;
    return direction === "rtl" ? b.x - a.x : a.x - b.x;
  });
}
// Vertical presentation forms for 縦書き punctuation.
const verticalForms: Record<string, string> = {
  ー: "丨",
  "—": "︱",
  "―": "︱",
  "～": "≀",
  "〜": "≀",
  "…": "︙",
  "‥": "︰",
  "「": "﹁",
  "」": "﹂",
  "『": "﹃",
  "』": "﹄",
  "（": "︵",
  "）": "︶",
  "(": "︵",
  ")": "︶",
  "！": "︕",
  "？": "︖",
  "、": "︑",
  "。": "︒",
};
const esc = (s: string) =>
  s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
export const letterFont =
  "'Hiragino Sans','Yu Gothic','M PLUS 1p','Noto Sans JP',Arial,sans-serif";
/** SVG for the lettering layer at k px per mm (black on transparent). */
export function lettersSvg(letters: Letter[], k: number, selected?: string) {
  return letters
    .map((l) => {
      const cx = l.x * k,
        cy = l.y * k,
        rx = (l.w / 2) * k,
        ry = (l.h / 2) * k;
      const stroke = Math.max(1, 0.25 * k);
      let shape = "";
      if (l.kind === "speech" || l.kind === "thought") {
        if (l.tail) {
          const [tx, ty] = [l.tail[0] * k, l.tail[1] * k];
          const ang = Math.atan2(ty - cy, tx - cx),
            spread = 0.18;
          const p1 = [
              cx + rx * 0.8 * Math.cos(ang - spread),
              cy + ry * 0.8 * Math.sin(ang - spread),
            ],
            p2 = [
              cx + rx * 0.8 * Math.cos(ang + spread),
              cy + ry * 0.8 * Math.sin(ang + spread),
            ];
          shape += `<path d="M${p1[0].toFixed(1)} ${p1[1].toFixed(1)} L${tx.toFixed(1)} ${ty.toFixed(1)} L${p2[0].toFixed(1)} ${p2[1].toFixed(1)}" fill="#fff" stroke="#000" stroke-width="${stroke}" stroke-linejoin="round"${l.kind === "thought" ? ` stroke-dasharray="${2 * k} ${1.2 * k}"` : ""}/>`;
        }
        shape += `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="#fff" stroke="#000" stroke-width="${stroke}"${l.kind === "thought" ? ` stroke-dasharray="${2 * k} ${1.2 * k}"` : ""}/>`;
        // cover the tail's join so the outline reads as one shape
        if (l.tail)
          shape += `<ellipse cx="${cx}" cy="${cy}" rx="${rx - stroke}" ry="${ry - stroke}" fill="#fff"/>`;
      } else if (l.kind === "narration")
        shape = `<rect x="${cx - rx}" y="${cy - ry}" width="${2 * rx}" height="${2 * ry}" fill="#fff" stroke="#000" stroke-width="${stroke}"/>`;
      const { lines, em } = layoutText(l);
      const fs = em * k;
      const weight = l.kind === "sfx" ? 900 : 500;
      let text = "";
      if (l.vertical) {
        const colW = fs * 1.15;
        const x0 = cx + ((lines.length - 1) * colW) / 2;
        lines.forEach((col, c) => {
          const chars = [...col];
          const y0 = cy - ((chars.length - 1) * fs) / 2;
          chars.forEach((ch, i) => {
            const g = verticalForms[ch] ?? ch;
            text += `<text x="${(x0 - c * colW).toFixed(1)}" y="${(y0 + i * fs + fs * 0.36).toFixed(1)}" font-size="${fs.toFixed(1)}" font-weight="${weight}" text-anchor="middle" font-family="${letterFont}"${l.kind === "sfx" ? ` stroke="#fff" stroke-width="${fs * 0.12}" paint-order="stroke"` : ""}>${esc(g)}</text>`;
          });
        });
      } else {
        const lh = fs * 1.2;
        const y0 = cy - ((lines.length - 1) * lh) / 2 + fs * 0.35;
        lines.forEach((ln, i) => {
          text += `<text x="${cx.toFixed(1)}" y="${(y0 + i * lh).toFixed(1)}" font-size="${fs.toFixed(1)}" font-weight="${weight}" text-anchor="middle" font-family="${letterFont}"${l.kind === "sfx" ? ` stroke="#fff" stroke-width="${fs * 0.12}" paint-order="stroke"` : ""}>${esc(ln)}</text>`;
        });
      }
      const sel =
        selected === l.id
          ? `<rect x="${cx - rx - 2}" y="${cy - ry - 2}" width="${2 * rx + 4}" height="${2 * ry + 4}" fill="none" stroke="#c8312b" stroke-width="${stroke}" stroke-dasharray="4 3"/>`
          : "";
      return `<g data-letter="${esc(l.id)}">${shape}${text}${sel}</g>`;
    })
    .join("");
}
