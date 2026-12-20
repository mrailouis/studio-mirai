import { geometry, type Paper, type Rect } from "./paper.ts";
// Printed templates as data: draw commands in mm on the chosen sheet. Every label is
// bilingual (Japanese first, as on studio paperwork). The PDF renderer lives in export.
export type Colour = "ink" | "blue" | "red" | "grey";
export type Bi = { ja: string; en: string };
export type Cmd =
  | {
      kind: "rect";
      r: Rect;
      colour: Colour;
      width: number;
      dash?: number[];
      fill?: Colour;
      radius?: number;
    }
  | {
      kind: "line";
      a: [number, number];
      b: [number, number];
      colour: Colour;
      width: number;
      dash?: number[];
    }
  | {
      kind: "text";
      at: [number, number];
      size: number;
      text: string | Bi;
      colour: Colour;
      align?: "left" | "centre" | "right";
    }
  | { kind: "seal"; at: [number, number]; size: number }
  | { kind: "wordmark"; at: [number, number]; height: number; colour?: Colour }
  | { kind: "guides"; paper: Paper }
  | { kind: "stamp"; centre: [number, number]; size: number; text: Bi }
  // a picture fitted (contain) inside r; crop selects part of the source (fractions 0..1)
  | {
      kind: "image";
      r: Rect;
      key: string;
      crop?: { x: number; y: number; w: number; h: number };
    };
export const templateIds = [
  "manuscript",
  "slate",
  "timesheet",
  "character",
  "pose",
  "name",
  "decals",
] as const;
export type TemplateId = (typeof templateIds)[number];
export type Fill = { project?: string; artist?: string; chapter?: string };
const L = {
  script: { ja: "脚本", en: "Panel script" },
  shot: { ja: "画面", en: "Shot" },
  said: { ja: "台詞・効果音", en: "Dialogue and SFX" },
  turnaround: { ja: "三面図", en: "Turnaround" },
  expressions: { ja: "表情", en: "Expressions" },
  project: { ja: "作品名", en: "Project" },
  chapter: { ja: "話", en: "Chapter" },
  page: { ja: "ページ", en: "Page" },
  panel: { ja: "コマ", en: "Panel" },
  stage: { ja: "工程", en: "Stage" },
  artist: { ja: "作画", en: "Artist" },
  date: { ja: "日付", en: "Date" },
  version: { ja: "版", en: "Version" },
  scale: { ja: "倍率", en: "Scale" },
  notes: { ja: "備考", en: "Notes" },
  name: { ja: "名前", en: "Name" },
  cut: { ja: "カット", en: "Cut" },
  sheet: { ja: "シート", en: "Sheet" },
  time: { ja: "秒数", en: "Time" },
  action: { ja: "アクション", en: "Action" },
  camera: { ja: "撮影", en: "Camera" },
  dialogue: { ja: "セリフ", en: "Dialogue" },
  age: { ja: "年齢", en: "Age" },
  height: { ja: "身長", en: "Height" },
  outfit: { ja: "衣装メモ", en: "Outfit notes" },
  colours: { ja: "色・トーン指定", en: "Colour and tone" },
  front: { ja: "正面", en: "Front" },
  threeq: { ja: "斜め", en: "3/4" },
  side: { ja: "横", en: "Side" },
  backq: { ja: "斜め後ろ", en: "3/4 back" },
  back: { ja: "後ろ", en: "Back" },
  neutral: { ja: "普通", en: "Neutral" },
  happy: { ja: "喜", en: "Happy" },
  angry: { ja: "怒", en: "Angry" },
  sad: { ja: "哀", en: "Sad" },
  surprised: { ja: "驚き", en: "Surprised" },
  shy: { ja: "照れ", en: "Embarrassed" },
  pose: { ja: "ポーズ", en: "Pose" },
  nombre: { ja: "ノンブル", en: "Page no." },
  manuscript: { ja: "原稿用紙", en: "Manuscript sheet" },
  slate: { ja: "制作伝票", en: "Production slate" },
  timesheet: { ja: "タイムシート", en: "Timesheet" },
  character: { ja: "キャラクター設定", en: "Character sheet" },
  poseSheet: { ja: "ポーズ集", en: "Pose sheet" },
  nameSheet: { ja: "ネーム", en: "Name (storyboard)" },
  decals: { ja: "シール・ラベル", en: "Decals and labels" },
  approved: { ja: "承認", en: "APPROVED" },
  revise: { ja: "要修正", en: "REVISE" },
  done: { ja: "完成", en: "DONE" },
  folder: { ja: "原稿袋", en: "Manuscript folder" },
  volume: { ja: "巻", en: "Volume" },
  blue: { ja: "青線", en: "Blue" },
  pencils: { ja: "下描き", en: "Pencils" },
  inkStage: { ja: "ペン入れ", en: "Ink" },
  tone: { ja: "トーン", en: "Tone" },
  finish: { ja: "仕上げ", en: "Finish" },
  cutLine: { ja: "切り取り線", en: "Cut here" },
  sec: { ja: "秒", en: "s" },
} satisfies Record<string, Bi>;
export const titles: Record<TemplateId, Bi> = {
  manuscript: L.manuscript,
  slate: L.slate,
  timesheet: L.timesheet,
  character: L.character,
  pose: L.poseSheet,
  name: L.nameSheet,
  decals: L.decals,
};
const rect = (
  r: Rect,
  width = 0.25,
  colour: Colour = "ink",
  extra: Partial<Extract<Cmd, { kind: "rect" }>> = {},
): Cmd => ({
  kind: "rect",
  r,
  colour,
  width,
  ...extra,
});
const line = (
  a: [number, number],
  b: [number, number],
  width = 0.2,
  colour: Colour = "ink",
  dash?: number[],
): Cmd => ({
  kind: "line",
  a,
  b,
  colour,
  width,
  dash,
});
const text = (
  at: [number, number],
  size: number,
  t: string | Bi,
  colour: Colour = "ink",
  align: "left" | "centre" | "right" = "left",
): Cmd => ({
  kind: "text",
  at,
  size,
  text: t,
  colour,
  align,
});
/** Labelled box: label top-left in small type, optional value. */
function field(
  r: Rect,
  label: Bi,
  value = "",
  size = 2.6,
  tone: Colour = "ink",
): Cmd[] {
  const out: Cmd[] = [
    rect(r, 0.25, tone),
    text(
      [r.x + 1.2, r.y + size + 0.8],
      size,
      label,
      tone === "ink" ? "grey" : tone,
    ),
  ];
  // value sits below the label: baseline near the bottom edge, sized to the space left
  if (value)
    out.push(
      text(
        [r.x + 2, r.y + r.h - 1.2],
        Math.max(2, Math.min(4.2, (r.h - size - 2) * 0.85)),
        value,
        tone,
      ),
    );
  return out;
}
/** The working area for non-manuscript templates: sheet less a 10 mm margin (or the frame). */
export function area(p: Paper): Rect {
  const m = Math.max(8, Math.min(p.sheet.w, p.sheet.h) * 0.05);
  return { x: m, y: m, w: p.sheet.w - 2 * m, h: p.sheet.h - 2 * m };
}
/** Studio header: wordmark, seal, template title. Returns the y where content can start. */
function header(a: Rect, title: Bi): { cmds: Cmd[]; y: number } {
  const h = Math.max(7, Math.min(12, a.w * 0.045));
  return {
    cmds: [
      { kind: "wordmark", at: [a.x, a.y], height: h },
      {
        kind: "seal",
        at: [a.x + a.w - h * 1.25, a.y - h * 0.1],
        size: h * 1.25,
      },
      text(
        [a.x + a.w - h * 1.6, a.y + h * 0.78],
        h * 0.5,
        title,
        "ink",
        "right",
      ),
      line([a.x, a.y + h * 1.35], [a.x + a.w, a.y + h * 1.35], 0.4),
    ],
    y: a.y + h * 1.35 + 3,
  };
}
/** A row of equal labelled fields. */
function fields(
  x: number,
  y: number,
  w: number,
  h: number,
  items: [Bi, string?][],
  tone: Colour = "ink",
): Cmd[] {
  const cw = w / items.length;
  const size = Math.min(2.6, h * 0.32);
  return items.flatMap(([l, v], i) =>
    field({ x: x + i * cw, y, w: cw, h }, l, v ?? "", size, tone),
  );
}
export function manuscript(p: Paper, f: Fill = {}): Cmd[] {
  const g = geometry(p);
  const out: Cmd[] = [{ kind: "guides", paper: p }];
  // ノンブル box at the bottom outside corner, title strip in the top margin
  const base = g.trim ?? g.frame;
  // keep clear of the crop marks, which reach 9 mm beyond the bleed line
  const marks = g.trim ? 10 : 2;
  const outerBottom = base.y + base.h + (p.bleed || 0) + marks;
  const boxH = Math.min(8, p.sheet.h - outerBottom - 6);
  // Tight paper: no room outside the marks, so title and ノンブル go between trim and
  // frame in non-photo blue, where they vanish from a scan.
  const inside = g.trim && g.trim !== g.frame;
  if (boxH >= 4)
    out.push(
      ...field(
        { x: base.x + base.w - 32, y: outerBottom, w: 26, h: boxH },
        L.nombre,
      ),
    );
  else if (inside) {
    const gap = g.trim!.y + g.trim!.h - (g.frame.y + g.frame.h);
    const h = Math.min(7, gap - 4);
    if (h >= 4)
      out.push(
        ...field(
          {
            x: g.frame.x + g.frame.w - 26,
            y: g.frame.y + g.frame.h + 2,
            w: 26,
            h,
          },
          L.nombre,
          "",
          2,
          "blue",
        ),
      );
  }
  const top = base.y - (p.bleed || 0) - marks;
  const strip = Math.min(9, top - 4);
  if (strip >= 4) {
    const y = 3;
    out.push({
      kind: "wordmark",
      at: [base.x, y + strip * 0.15],
      height: strip * 0.7,
    });
    out.push(
      ...fields(base.x + base.w * 0.38, y, base.w * 0.62, strip, [
        [L.project, f.project],
        [L.chapter, f.chapter],
        [L.page],
        [L.name, f.artist],
      ]),
    );
  } else if (inside) {
    const gap = g.frame.y - g.trim!.y;
    const h = Math.min(7, gap - 4);
    const y = g.trim!.y + 2;
    out.push({
      kind: "wordmark",
      at: [g.trim!.x + 3, y + h * 0.2],
      height: Math.max(3, h * 0.6),
      colour: "blue",
    });
    out.push(
      ...fields(
        g.trim!.x + g.trim!.w * 0.4,
        y,
        g.trim!.w * 0.6 - 3,
        h,
        [
          [L.project, f.project],
          [L.chapter, f.chapter],
          [L.page],
          [L.name, f.artist],
        ],
        "blue",
      ),
    );
  }
  return out;
}
export function slate(p: Paper, f: Fill = {}): Cmd[] {
  const a = area(p);
  const { cmds, y: y0 } = header(a, L.slate);
  const row = Math.min(16, (a.h - (y0 - a.y)) / 9);
  let y = y0;
  const out = [...cmds];
  out.push(
    ...fields(a.x, y, a.w, row, [
      [L.project, f.project],
      [L.chapter, f.chapter],
    ]),
  );
  y += row;
  out.push(...fields(a.x, y, a.w, row, [[L.page], [L.panel], [L.version]]));
  y += row;
  out.push(
    ...fields(a.x, y, a.w, row, [[L.artist, f.artist], [L.date], [L.scale]]),
  );
  y += row;
  // stage tick boxes
  out.push(
    rect({ x: a.x, y, w: a.w, h: row }),
    text([a.x + 1.2, y + 3.4], 2.6, L.stage, "grey"),
  );
  const stages = [L.blue, L.pencils, L.inkStage, L.tone, L.finish];
  const sw = a.w / stages.length;
  stages.forEach((s, i) => {
    const bx = a.x + i * sw + 3,
      by = y + row / 2 - 1;
    out.push(
      rect({ x: bx, y: by, w: 4, h: 4 }),
      text([bx + 6, by + 3.4], 3, s),
    );
  });
  y += row;
  out.push(...field({ x: a.x, y, w: a.w, h: a.y + a.h - y }, L.notes));
  // writing lines in the notes box
  for (let ly = y + 12; ly < a.y + a.h - 4; ly += 8)
    out.push(line([a.x + 3, ly], [a.x + a.w - 3, ly], 0.1, "grey"));
  return out;
}
/** Japanese animation timesheet: 6 s = 144 frames at 24 fps, two 72-frame halves side by side. */
export function timesheet(p: Paper, f: Fill = {}): Cmd[] {
  const a = area(p);
  const { cmds, y: y0 } = header(a, L.timesheet);
  const out = [...cmds];
  const fh = Math.min(12, (a.h - (y0 - a.y)) * 0.07);
  out.push(
    ...fields(a.x, y0, a.w, fh, [
      [L.project, f.project],
      [L.chapter, f.chapter],
      [L.cut],
      [L.time],
      [L.sheet],
    ]),
  );
  const top = y0 + fh + 2,
    colsH = 6;
  const rowH = (a.y + a.h - top - colsH) / 72;
  const half = (a.w - 4) / 2;
  const columns: Bi[] = [
    L.action,
    { ja: "A", en: "" },
    { ja: "B", en: "" },
    { ja: "C", en: "" },
    { ja: "D", en: "" },
    { ja: "E", en: "" },
    { ja: "F", en: "" },
    L.camera,
  ];
  const weights = [2.2, 1, 1, 1, 1, 1, 1, 1.6];
  const total = weights.reduce((s, x) => s + x, 0);
  for (const h of [0, 1]) {
    const x0 = a.x + h * (half + 4);
    const numW = 7;
    const cw = (half - numW) / total;
    // column heads
    let x = x0 + numW;
    out.push(rect({ x: x0, y: top, w: half, h: colsH + rowH * 72 }, 0.35));
    columns.forEach((c, i) => {
      const w = weights[i] * cw;
      out.push(rect({ x, y: top, w, h: colsH }, 0.25));
      out.push(
        text(
          [x + w / 2, top + colsH - 1.8],
          2.3,
          c.en ? c : c.ja,
          "ink",
          "centre",
        ),
      );
      out.push(line([x, top + colsH], [x, top + colsH + rowH * 72], 0.2));
      x += w;
    });
    for (let r = 0; r <= 72; r++) {
      const frame = h * 72 + r;
      const yy = top + colsH + r * rowH;
      const heavy = frame % 24 === 0,
        mid = frame % 6 === 0;
      out.push(
        line(
          [x0, yy],
          [x0 + half, yy],
          heavy ? 0.45 : mid ? 0.22 : 0.08,
          heavy || mid ? "ink" : "grey",
        ),
      );
      if (r < 72 && ((frame + 1) % 6 === 0 || r === 0))
        out.push(
          text(
            [x0 + numW - 1, yy + rowH * 0.85],
            Math.min(2.2, rowH * 0.9),
            String(frame + 1),
            "grey",
            "right",
          ),
        );
      if (heavy && r < 72 && frame > 0)
        out.push(
          text(
            [x0 + 0.6, yy + rowH * 0.85],
            Math.min(2.2, rowH * 0.9),
            frame / 24 + "s",
            "red",
          ),
        );
    }
  }
  return out;
}
/** What fills a character sheet: the character's facts and, optionally, a reference drawing. */
export type CharacterFill = {
  name: string;
  age?: string;
  height?: string;
  outfit?: string;
  notes?: string;
  // key of a reference sheet image: turnaround above, expressions below
  image?: string;
  // where the drawing's turnaround row ends (fraction of its height)
  split?: number;
};
export function character(p: Paper, f: Fill = {}, c?: CharacterFill): Cmd[] {
  const a = area(p);
  const { cmds, y: y0 } = header(a, L.character);
  const out = [...cmds];
  const fh = 11;
  out.push(
    ...fields(a.x, y0, a.w, fh, [
      [L.name, c?.name],
      [L.project, f.project],
      [L.age, c?.age],
      [L.height, c?.height],
    ]),
  );
  // turnaround with 8-head height guides
  const ty = y0 + fh + 3,
    th = (a.h - (ty - a.y)) * 0.5;
  const views = [L.front, L.threeq, L.side, L.backq, L.back];
  const vw = a.w / views.length;
  if (c?.image)
    out.push(...field({ x: a.x, y: ty, w: a.w, h: th }, L.turnaround));
  else
    views.forEach((v, i) => {
      out.push(rect({ x: a.x + i * vw, y: ty, w: vw, h: th }, 0.25));
      out.push(
        text([a.x + i * vw + vw / 2, ty + th - 2], 2.6, v, "grey", "centre"),
      );
    });
  for (let k = 0; k <= 8 && !c?.image; k++) {
    const yy = ty + 4 + ((th - 10) * k) / 8;
    out.push(
      line(
        [a.x, yy],
        [a.x + a.w, yy],
        k % 4 === 0 ? 0.2 : 0.1,
        "blue",
        k % 4 === 0 ? undefined : [1.5, 1.5],
      ),
    );
    out.push(text([a.x - 1, yy + 1], 2, String(k), "blue", "right"));
  }
  // expressions 3×2 and notes
  const ey = ty + th + 3,
    eh = (a.y + a.h - ey) * 0.62;
  const ex = [L.neutral, L.happy, L.angry, L.sad, L.surprised, L.shy];
  const ew = (a.w * 0.62) / 3;
  if (c?.image)
    out.push(...field({ x: a.x, y: ey, w: ew * 3, h: eh }, L.expressions));
  else
    ex.forEach((e, i) => {
      const r = {
        x: a.x + (i % 3) * ew,
        y: ey + Math.floor(i / 3) * (eh / 2),
        w: ew,
        h: eh / 2,
      };
      out.push(rect(r), text([r.x + 1.2, r.y + 3.4], 2.6, e, "grey"));
    });
  const nx = a.x + a.w * 0.62 + 3;
  const outfitBox = { x: nx, y: ey, w: a.x + a.w - nx, h: eh };
  const notesBox = {
    x: a.x,
    y: ey + eh + 3,
    w: a.w,
    h: a.y + a.h - (ey + eh + 3),
  };
  out.push(...field(outfitBox, L.outfit));
  out.push(...field(notesBox, c?.notes ? L.notes : L.colours));
  if (c?.outfit) out.push(...paragraph(outfitBox, c.outfit, 2.6, 5));
  if (c?.notes) out.push(...paragraph(notesBox, c.notes, 2.6, 5));
  if (c?.image) {
    const split = Math.min(0.85, Math.max(0.3, c.split ?? 0.6));
    // the reference drawing: turnaround row over the view boxes, expressions over the grid
    out.push({
      kind: "image",
      r: { x: a.x + 1, y: ty + 5, w: a.w - 2, h: th - 6 },
      key: c.image,
      crop: { x: 0, y: 0, w: 1, h: split },
    });
    out.push({
      kind: "image",
      r: { x: a.x + 1, y: ey + 5, w: ew * 3 - 2, h: eh - 6 },
      key: c.image,
      crop: { x: 0, y: split, w: 1, h: 1 - split },
    });
  }
  return out;
}
/** Approximate wrap: CJK glyphs are about one em wide, Latin about half. */
export function wrapText(value: string, width: number, size: number) {
  const unit = (ch: string) =>
    /[\u3000-\u9fff\uff00-\uffef]/.test(ch) ? 1 : 0.52;
  const lines: string[] = [];
  for (const para of value.split("\n")) {
    let line = "",
      w = 0;
    for (const word of para.split(/(?<=\s)|(?=[\u3000-\u9fff])/)) {
      const ww = [...word].reduce((n, ch) => n + unit(ch), 0) * size;
      if (w + ww > width && line.trim()) {
        lines.push(line.trimEnd());
        line = word.trimStart();
        w = [...line].reduce((n, ch) => n + unit(ch), 0) * size;
      } else {
        line += word;
        w += ww;
      }
    }
    lines.push(line.trimEnd());
  }
  return lines;
}
/** Text set inside a labelled box, below its label, cut to fit. */
function paragraph(r: Rect, value: string, size: number, top: number): Cmd[] {
  const lead = size * 1.45;
  const max = Math.max(0, Math.floor((r.h - top - 1) / lead));
  return wrapText(value, r.w - 4, size)
    .slice(0, max)
    .map((l, i) => text([r.x + 2, r.y + top + size + i * lead], size, l));
}
export function pose(p: Paper, f: Fill = {}): Cmd[] {
  const a = area(p);
  const { cmds, y: y0 } = header(a, L.poseSheet);
  const out = [
    ...cmds,
    ...fields(a.x, y0, a.w, 11, [[L.name], [L.project, f.project]]),
  ];
  const gy = y0 + 14,
    cols = 3,
    rows = 3;
  const cw = a.w / cols,
    ch = (a.y + a.h - gy) / rows;
  for (let i = 0; i < cols * rows; i++) {
    const r = {
      x: a.x + (i % cols) * cw,
      y: gy + Math.floor(i / cols) * ch,
      w: cw,
      h: ch,
    };
    out.push(
      rect(r),
      text(
        [r.x + 1.2, r.y + 3.4],
        2.6,
        { ja: L.pose.ja + " " + (i + 1), en: L.pose.en + " " + (i + 1) },
        "grey",
      ),
    );
    out.push(
      line(
        [r.x + 3, r.y + r.h - 6],
        [r.x + r.w - 3, r.y + r.h - 6],
        0.1,
        "grey",
      ),
    );
  }
  return out;
}
/** Name (ネーム): two spreads per sheet, right page read first, page outlines at manuscript aspect. */
/** One storyboard page on a name sheet: its number, drawing, or the beat until there is one. */
export type NamePage = {
  number: number;
  image?: string;
  beat?: string;
  dialogue?: string[];
};
export function nameSheet(
  p: Paper,
  f: Fill = {},
  direction: "rtl" | "ltr" = "rtl",
  pages?: NamePage[],
): Cmd[] {
  const a = area(p);
  const { cmds, y: y0 } = header(a, L.nameSheet);
  const out = [
    ...cmds,
    ...fields(a.x, y0, a.w, 11, [
      [L.project, f.project],
      [L.chapter, f.chapter],
      [L.name, f.artist],
    ]),
  ];
  const top = y0 + 15;
  const aspect = 270 / 180; // basic frame of commercial B4
  const rowH = (a.y + a.h - top) / 2;
  const pageH = rowH - 16,
    pageW = Math.min(pageH / aspect, (a.w * 0.64 - 2) / 2);
  const h = pageW * aspect;
  const spreadW = pageW * 2 + 2;
  for (let s = 0; s < 2; s++) {
    const y = top + s * rowH;
    // spreads centred in two columns of a row: one spread per row
    const x0 = a.x + (a.w - spreadW) / 2;
    for (let k = 0; k < 2; k++) {
      const right = direction === "rtl" ? k === 0 : k === 1;
      const x = right ? x0 + pageW + 2 : x0;
      const slot = s * 2 + k;
      const pg = pages?.[slot];
      const n = pg?.number ?? slot + 1;
      if (pages && !pg) continue;
      out.push(rect({ x, y, w: pageW, h }, 0.3));
      out.push(
        text(
          [x + pageW / 2, y + h + 4],
          2.6,
          { ja: L.page.ja + " " + n, en: L.page.en + " " + n },
          "grey",
          "centre",
        ),
      );
      if (pg?.image)
        out.push({
          kind: "image",
          r: { x: x + 0.4, y: y + 0.4, w: pageW - 0.8, h: h - 0.8 },
          key: pg.image,
        });
      else if (pg?.beat)
        out.push(...paragraph({ x, y, w: pageW, h }, pg.beat, 2.4, 2));
    }
    out.push(
      line(
        [x0 + pageW + 1, y - 2],
        [x0 + pageW + 1, y + h + 2],
        0.1,
        "blue",
        [1, 1],
      ),
    );
    // dialogue lines beside the spread
    const lx = x0 + spreadW + 6;
    if (lx < a.x + a.w - 20) {
      out.push(text([lx, y + 3], 2.6, L.dialogue, "grey"));
      // this spread's dialogue, right page first in RTL, written on the rules
      const said = [0, 1]
        .map((k) => pages?.[s * 2 + k])
        .flatMap((pg) =>
          pg?.dialogue?.length
            ? [L.page.en + " " + pg.number, ...pg.dialogue]
            : [],
        )
        .flatMap((l) => wrapText(l, a.x + a.w - lx - 1, 2.3));
      let i = 0;
      for (let ly = y + 9; ly < y + h; ly += 7) {
        out.push(line([lx, ly], [a.x + a.w, ly], 0.1, "grey"));
        if (said[i]) out.push(text([lx + 0.5, ly - 1.2], 2.3, said[i]));
        i++;
      }
    }
  }
  return out;
}
export function decals(p: Paper, f: Fill = {}): Cmd[] {
  const a = area(p);
  const { cmds, y: y0 } = header(a, L.decals);
  const out = [...cmds];
  let y = y0 + 2;
  const cut = (r: Rect) =>
    out.push(rect(r, 0.15, "grey", { dash: [1.5, 1.2], radius: 2 }));
  // wordmarks and seals at several sizes
  for (const s of [14, 9, 6]) {
    cut({ x: a.x, y, w: a.w * 0.62, h: s * 1.5 });
    out.push({ kind: "wordmark", at: [a.x + 3, y + s * 0.25], height: s });
    y += s * 1.5 + 3;
  }
  let sx = a.x + a.w * 0.66;
  let sy = y0 + 2;
  for (const s of [26, 16, 10]) {
    if (sx + s + 4 > a.x + a.w) {
      sx = a.x + a.w * 0.66;
      sy += 30;
    }
    cut({ x: sx, y: sy, w: s + 4, h: s + 4 });
    out.push({ kind: "seal", at: [sx + 2, sy + 2], size: s });
    sx += s + 8;
  }
  y = Math.max(y, sy + 34);
  // stamps
  const stamps = [L.approved, L.revise, L.done];
  const d = Math.min(34, (a.w - 12) / 3);
  stamps.forEach((st, i) => {
    const cx = a.x + d / 2 + i * (d + 6),
      cy = y + d / 2;
    cut({ x: cx - d / 2 - 1, y: cy - d / 2 - 1, w: d + 2, h: d + 2 });
    out.push({ kind: "stamp", centre: [cx, cy], size: d, text: st });
  });
  y += d + 6;
  // folder labels
  const lh = Math.min(28, (a.y + a.h - y - 4) / 2);
  for (let i = 0; i < 2 && y + lh <= a.y + a.h; i++) {
    const r = { x: a.x, y, w: a.w, h: lh };
    cut(r);
    out.push({
      kind: "seal",
      at: [r.x + 3, r.y + 3],
      size: Math.min(lh - 6, 14),
    });
    out.push(text([r.x + 22, r.y + 7], 3.6, L.folder));
    out.push(
      ...fields(r.x + 22, r.y + 10, r.w - 25, lh - 13, [
        [L.project, f.project],
        [L.volume],
        [L.chapter, f.chapter],
        [L.page],
      ]),
    );
    y += lh + 4;
  }
  void f;
  return out;
}
export function template(
  id: TemplateId,
  p: Paper,
  f: Fill = {},
  direction: "rtl" | "ltr" = "rtl",
): Cmd[] {
  return id === "manuscript"
    ? manuscript(p, f)
    : id === "slate"
      ? slate(p, f)
      : id === "timesheet"
        ? timesheet(p, f)
        : id === "character"
          ? character(p, f)
          : id === "pose"
            ? pose(p, f)
            : id === "name"
              ? nameSheet(p, f, direction)
              : decals(p, f);
}
/** Bounding box of every command, for layout tests. */
export function extent(cmds: Cmd[]): Rect {
  const xs: number[] = [],
    ys: number[] = [];
  for (const c of cmds) {
    if (c.kind === "rect")
      (xs.push(c.r.x, c.r.x + c.r.w), ys.push(c.r.y, c.r.y + c.r.h));
    else if (c.kind === "line")
      (xs.push(c.a[0], c.b[0]), ys.push(c.a[1], c.b[1]));
    else if (c.kind === "seal")
      (xs.push(c.at[0], c.at[0] + c.size), ys.push(c.at[1], c.at[1] + c.size));
    else if (c.kind === "stamp")
      (xs.push(c.centre[0] - c.size / 2, c.centre[0] + c.size / 2),
        ys.push(c.centre[1] - c.size / 2, c.centre[1] + c.size / 2));
    else if (c.kind === "text" || c.kind === "wordmark")
      (xs.push(c.at[0]), ys.push(c.at[1]));
  }
  const x = Math.min(...xs),
    y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}
/** One page of a panel script: purpose, then each panel's shot, action and words. */
export type ScriptPage = {
  number: number;
  purpose: string;
  panels: { shot: string; action: string; said: string[] }[];
};
/**
 * Panel script sheets (脚本): as many pages as fit, top to bottom, one row per panel.
 * Returns the commands and how many pages were placed, so the caller can continue.
 */
export function scriptSheet(
  p: Paper,
  f: Fill,
  pages: ScriptPage[],
): { cmds: Cmd[]; placed: number } {
  const a = area(p);
  const { cmds, y: y0 } = header(a, L.script);
  const out = [
    ...cmds,
    ...fields(a.x, y0, a.w, 11, [
      [L.project, f.project],
      [L.chapter, f.chapter],
    ]),
  ];
  const size = 2.5,
    lead = size * 1.4;
  const cols = [
    { x: a.x, w: 9 },
    { x: a.x + 9, w: 30 },
    { x: a.x + 39, w: (a.w - 39) * 0.55 },
    { x: a.x + 39 + (a.w - 39) * 0.55, w: (a.w - 39) * 0.45 },
  ];
  let y = y0 + 15;
  const bottom = a.y + a.h;
  let placed = 0;
  for (const pg of pages) {
    const rows = pg.panels.map((x) => {
      const lines = [
        wrapText(x.shot, cols[1].w - 2, size),
        wrapText(x.action, cols[2].w - 2, size),
        x.said.flatMap((l) => wrapText(l, cols[3].w - 2, size)),
      ];
      return {
        x,
        lines,
        h: Math.max(1, ...lines.map((l) => l.length)) * lead + 2,
      };
    });
    const title = wrapText(
      L.page.en + " " + pg.number + "  " + pg.purpose,
      a.w - 4,
      3.2,
    ).slice(0, 3);
    const head = 3 + title.length * 4.6;
    const need = head + rows.reduce((n, r) => n + r.h, 0);
    if (y + need > bottom && placed > 0) break;
    out.push(line([a.x, y + head], [a.x + a.w, y + head], 0.4));
    title.forEach((l, i) =>
      out.push(text([a.x + 2, y + 5.6 + i * 4.6], 3.2, l)),
    );
    y += head;
    rows.forEach((r, i) => {
      out.push(rect({ x: a.x, y, w: a.w, h: r.h }, 0.2));
      for (const c of cols.slice(1))
        out.push(line([c.x, y], [c.x, y + r.h], 0.1, "grey"));
      out.push(
        text([a.x + 4.5, y + lead], size, String(i + 1), "grey", "centre"),
      );
      r.lines.forEach((ls, k) =>
        ls.forEach((l, j) =>
          out.push(text([cols[k + 1].x + 1, y + lead * (j + 1)], size, l)),
        ),
      );
      y += r.h;
    });
    y += 4;
    placed++;
  }
  return { cmds: out, placed };
}
