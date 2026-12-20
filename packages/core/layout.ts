import { z } from "zod";
import { geometry, findPaper, grow, type Paper, type Rect } from "./paper.ts";
// Page layout as a split tree. Panels are convex polygons in mm on the sheet.
export type Pt = [number, number];
const edges = z.object({
  top: z.boolean(),
  right: z.boolean(),
  bottom: z.boolean(),
  left: z.boolean(),
});
export type Edges = z.infer<typeof edges>;
const none: Edges = { top: false, right: false, bottom: false, left: false };
const id = z.string().regex(/^[a-z0-9-]{1,40}$/);
export type Leaf = { kind: "panel"; id: string; border: boolean; bleed: Edges };
export type Split = {
  kind: "split";
  id: string;
  // rows: stacked tiers (horizontal cut); cols: side by side (vertical cut)
  axis: "rows" | "cols";
  ratio: number;
  // mm the cut's far end moves past its near end: diagonal panels
  tilt: number;
  gutter: number;
  a: Node;
  b: Node;
};
export type Node = Leaf | Split;
const leaf = z.object({
  kind: z.literal("panel"),
  id,
  border: z.boolean(),
  bleed: edges,
});
export const node: z.ZodType<Node> = z.lazy(() =>
  z.union([
    leaf,
    z.object({
      kind: z.literal("split"),
      id,
      axis: z.enum(["rows", "cols"]),
      ratio: z.number().min(0.05).max(0.95),
      tilt: z.number().min(-200).max(200),
      gutter: z.number().min(0).max(30),
      a: node,
      b: node,
    }),
  ]),
);
export const camera = z.enum(["establishing", "mid", "close", "extreme"]);
export const angle = z.enum(["eye", "high", "low", "dutch", "bird", "worm"]);
export const assignment = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("scene"),
    scene: z.uuid(),
    version: z.uuid(),
    // crop: centre (0..1) and zoom (1 = cover)
    x: z.number().min(0).max(1),
    y: z.number().min(0).max(1),
    zoom: z.number().min(1).max(8),
  }),
  z.object({
    kind: z.literal("shot"),
    text: z.string().trim().min(1).max(2000),
    camera,
    angle,
  }),
  z.object({ kind: z.literal("pose"), pose: z.string().min(1).max(100) }),
]);
export type Assignment = z.infer<typeof assignment>;
export const inset = z.object({
  id,
  // relative to the basic frame, 0..1
  x: z.number().min(0).max(1),
  y: z.number().min(0).max(1),
  w: z.number().min(0.05).max(1),
  h: z.number().min(0.05).max(1),
  border: z.boolean(),
});
export const page = z.object({
  id: z.uuid(),
  title: z.string().trim().max(120),
  paper: z.string().regex(/^[a-z0-9-]{1,40}$/),
  spread: z.boolean(),
  template: z.string().max(40),
  border: z.number().min(0).max(5),
  root: node,
  insets: z.array(inset).max(8),
  assign: z.record(z.string(), assignment),
  created: z.string(),
  // lettering (写植), see letters.ts; kept loose here to avoid an import cycle
  letters: z
    .array(z.looseObject({ id: z.string() }))
    .max(300)
    .default([]),
});
export type Page = z.infer<typeof page>;
export const defaults = { border: 0.8, cols: 2.5, rows: 6 };
// ---------- convex polygon helpers ----------
const EPS = 1e-6;
export function rectPoly(r: Rect): Pt[] {
  return [
    [r.x, r.y],
    [r.x + r.w, r.y],
    [r.x + r.w, r.y + r.h],
    [r.x, r.y + r.h],
  ];
}
export function bbox(poly: Pt[]): Rect {
  const xs = poly.map((p) => p[0]),
    ys = poly.map((p) => p[1]);
  const x = Math.min(...xs),
    y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}
/** Keep the part of `poly` where n·p ≥ c (Sutherland–Hodgman, one plane). */
export function clip(poly: Pt[], n: Pt, c: number): Pt[] {
  const out: Pt[] = [];
  const side = (p: Pt) => n[0] * p[0] + n[1] * p[1] - c;
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i],
      q = poly[(i + 1) % poly.length],
      sp = side(p),
      sq = side(q);
    if (sp >= -EPS) out.push(p);
    if (sp >= -EPS !== sq >= -EPS) {
      const t = sp / (sp - sq);
      out.push([p[0] + t * (q[0] - p[0]), p[1] + t * (q[1] - p[1])]);
    }
  }
  return out.filter(
    (p, i) =>
      Math.hypot(
        p[0] - out[(i + 1) % out.length][0],
        p[1] - out[(i + 1) % out.length][1],
      ) > EPS,
  );
}
export function area(poly: Pt[]) {
  let s = 0;
  for (let i = 0; i < poly.length; i++) {
    const [x, y] = poly[i],
      [u, v] = poly[(i + 1) % poly.length];
    s += x * v - u * y;
  }
  return Math.abs(s) / 2;
}
export function centroid(poly: Pt[]): Pt {
  const n = poly.length;
  return [
    poly.reduce((s, p) => s + p[0], 0) / n,
    poly.reduce((s, p) => s + p[1], 0) / n,
  ];
}
/** The cut line of a split inside its region's bounding box. */
export function cut(s: Split, region: Pt[]): [Pt, Pt] {
  const b = bbox(region);
  if (s.axis === "rows") {
    const y = b.y + s.ratio * b.h;
    return [
      [b.x, y - s.tilt / 2],
      [b.x + b.w, y + s.tilt / 2],
    ];
  }
  const x = b.x + s.ratio * b.w;
  return [
    [x - s.tilt / 2, b.y],
    [x + s.tilt / 2, b.y + b.h],
  ];
}
function halves(s: Split, region: Pt[]): [Pt[], Pt[]] {
  const [p, q] = cut(s, region);
  const len = Math.hypot(q[0] - p[0], q[1] - p[1]);
  // unit normal pointing toward side b (below for rows, right for cols)
  let n: Pt = [-(q[1] - p[1]) / len, (q[0] - p[0]) / len];
  if (s.axis === "cols") n = [-n[0], -n[1]];
  const c = n[0] * p[0] + n[1] * p[1];
  return [
    clip(region, [-n[0], -n[1]], -c + s.gutter / 2),
    clip(region, n, c + s.gutter / 2),
  ];
}
export type Laid = {
  id: string;
  poly: Pt[];
  border: boolean;
  bleed: Edges;
  inset: boolean;
  order: number;
};
export type Handle = {
  id: string;
  axis: Split["axis"];
  line: [Pt, Pt];
  region: Rect;
};
export function frameRect(p: Page, papers: Paper[] = []): Rect {
  const g = geometry(findPaper(p.paper, papers));
  return p.spread ? { ...g.frame, w: g.sheet.w * 2 - 2 * g.frame.x } : g.frame;
}
/** Lay out panels in reading order. rtl reads the right column first. */
export function layout(
  p: Page,
  direction: "rtl" | "ltr",
  papers: Paper[] = [],
) {
  const paperDef = findPaper(p.paper, papers),
    g = geometry(paperDef),
    frame = frameRect(p, papers);
  const outer = g.bleed ?? { x: 0, y: 0, w: g.sheet.w, h: g.sheet.h };
  const limit = p.spread ? { ...outer, w: g.sheet.w * 2 - 2 * outer.x } : outer;
  const panels: Laid[] = [],
    handles: Handle[] = [];
  function walk(n: Node, region: Pt[]) {
    if (region.length < 3) return;
    if (n.kind === "panel") {
      panels.push({
        id: n.id,
        poly: extend(region, frame, limit, n.bleed),
        border: n.border,
        bleed: n.bleed,
        inset: false,
        order: 0,
      });
      return;
    }
    handles.push({
      id: n.id,
      axis: n.axis,
      line: cut(n, region),
      region: bbox(region),
    });
    const [a, b] = halves(n, region);
    const first = n.axis === "cols" && direction === "rtl";
    if (first) {
      walk(n.b, b);
      walk(n.a, a);
    } else {
      walk(n.a, a);
      walk(n.b, b);
    }
  }
  walk(p.root, rectPoly(frame));
  for (const i of p.insets)
    panels.push({
      id: i.id,
      poly: rectPoly({
        x: frame.x + i.x * frame.w,
        y: frame.y + i.y * frame.h,
        w: Math.min(i.w, 1 - i.x) * frame.w,
        h: Math.min(i.h, 1 - i.y) * frame.h,
      }),
      border: i.border,
      bleed: none,
      inset: true,
      order: 0,
    });
  panels.forEach((x, i) => (x.order = i + 1));
  return { panels, handles, frame, geometry: g, paper: paperDef };
}
/** Push vertices lying on a frame edge out to the bleed line for edges marked to bleed. */
export function extend(
  poly: Pt[],
  frame: Rect,
  outer: Rect,
  bleed: Edges,
): Pt[] {
  const on = (a: number, b: number) => Math.abs(a - b) < 1e-3;
  return poly.map(([x, y]) => [
    bleed.left && on(x, frame.x)
      ? outer.x
      : bleed.right && on(x, frame.x + frame.w)
        ? outer.x + outer.w
        : x,
    bleed.top && on(y, frame.y)
      ? outer.y
      : bleed.bottom && on(y, frame.y + frame.h)
        ? outer.y + outer.h
        : y,
  ]);
}
/** Which frame edges a panel touches (only those may bleed). */
export function touching(poly: Pt[], frame: Rect): Edges {
  const on = (a: number, b: number) => Math.abs(a - b) < 1e-3;
  const count = (f: (p: Pt) => boolean) => poly.filter(f).length >= 2;
  return {
    top: count(([, y]) => on(y, frame.y)),
    bottom: count(([, y]) => on(y, frame.y + frame.h)),
    left: count(([x]) => on(x, frame.x)),
    right: count(([x]) => on(x, frame.x + frame.w)),
  };
}
// ---------- tree edits (pure) ----------
let seq = 0;
export const uid = (prefix: string) =>
  prefix +
  "-" +
  Date.now().toString(36) +
  (seq++).toString(36) +
  Math.random().toString(36).slice(2, 6);
export const panel = (pid = uid("p"), bleed: Partial<Edges> = {}): Leaf => ({
  kind: "panel",
  id: pid,
  border: true,
  bleed: { ...none, ...bleed },
});
export const split = (
  axis: Split["axis"],
  a: Node,
  b: Node,
  ratio = 0.5,
  tilt = 0,
): Split => ({
  kind: "split",
  id: uid("s"),
  axis,
  ratio,
  tilt,
  gutter: axis === "rows" ? defaults.rows : defaults.cols,
  a,
  b,
});
function map(n: Node, f: (n: Node) => Node | undefined): Node {
  const r = f(n);
  if (r) return r;
  return n.kind === "split" ? { ...n, a: map(n.a, f), b: map(n.b, f) } : n;
}
export function splitPanel(root: Node, pid: string, axis: Split["axis"]) {
  return map(root, (n) =>
    n.kind === "panel" && n.id === pid
      ? split(axis, n, panel(undefined, n.bleed))
      : undefined,
  );
}
/** Merge a panel with its sibling: the panel takes over the parent's whole region. */
export function mergePanel(root: Node, pid: string) {
  return map(root, (n) =>
    n.kind === "split" &&
    ((n.a.kind === "panel" && n.a.id === pid) ||
      (n.b.kind === "panel" && n.b.id === pid))
      ? n.a.kind === "panel" && n.a.id === pid
        ? n.a
        : n.b
      : undefined,
  );
}
export function editSplit(
  root: Node,
  sid: string,
  patch: Partial<Pick<Split, "ratio" | "tilt" | "gutter">>,
) {
  return map(root, (n) =>
    n.kind === "split" && n.id === sid
      ? {
          ...n,
          ...patch,
          ratio: Math.min(0.95, Math.max(0.05, patch.ratio ?? n.ratio)),
        }
      : undefined,
  );
}
export function editPanel(
  root: Node,
  pid: string,
  patch: Partial<Pick<Leaf, "border" | "bleed">>,
) {
  return map(root, (n) =>
    n.kind === "panel" && n.id === pid ? { ...n, ...patch } : undefined,
  );
}
export function leaves(n: Node): Leaf[] {
  return n.kind === "panel" ? [n] : [...leaves(n.a), ...leaves(n.b)];
}
/** Ratio for a gutter dragged to point `p`, measured in the split's region. */
export function ratioAt(h: Handle, p: Pt) {
  return h.axis === "rows"
    ? (p[1] - h.region.y) / h.region.h
    : (p[0] - h.region.x) / h.region.w;
}
// ---------- templates ----------
export type Mood = "calm" | "action" | "dramatic";
const tiers = (n: number, make = (_: number) => panel() as Node): Node =>
  n === 1
    ? make(0)
    : split(
        "rows",
        make(0),
        tiers(n - 1, (i) => make(i + 1)),
        1 / n,
      );
const pair = (ratio = 0.5, tilt = 0) =>
  split("cols", panel(), panel(), ratio, tilt);
export const templates: {
  id: string;
  count: number;
  mood: Mood;
  spread?: boolean;
  make: () => { root: Node; insets?: Page["insets"] };
}[] = [
  { id: "splash", count: 1, mood: "dramatic", make: () => ({ root: panel() }) },
  {
    id: "splash-bleed",
    count: 1,
    mood: "dramatic",
    make: () => ({
      root: panel(undefined, {
        top: true,
        right: true,
        bottom: true,
        left: true,
      }),
    }),
  },
  {
    id: "spread",
    count: 3,
    mood: "dramatic",
    spread: true,
    make: () => ({ root: split("rows", panel(), pair(0.4), 0.62) }),
  },
  { id: "tier-2", count: 2, mood: "calm", make: () => ({ root: tiers(2) }) },
  { id: "tier-3", count: 3, mood: "calm", make: () => ({ root: tiers(3) }) },
  { id: "tier-4", count: 4, mood: "calm", make: () => ({ root: tiers(4) }) },
  {
    id: "classic-5",
    count: 5,
    mood: "calm",
    make: () => ({
      root: split(
        "rows",
        pair(0.4),
        split("rows", panel(), pair(0.6), 0.5),
        0.3,
      ),
    }),
  },
  {
    id: "classic-6",
    count: 6,
    mood: "calm",
    make: () => ({ root: tiers(3, (i) => pair(i === 1 ? 0.6 : 0.4)) }),
  },
  {
    id: "classic-7",
    count: 7,
    mood: "action",
    make: () => ({
      root: tiers(3, (i) =>
        i === 1
          ? split("cols", panel(), pair(0.5), 1 / 3)
          : pair(i ? 0.55 : 0.45),
      ),
    }),
  },
  {
    id: "yonkoma",
    count: 8,
    mood: "calm",
    make: () => {
      const strip = () => {
        const s = tiers(4);
        return s;
      };
      return { root: { ...split("cols", strip(), strip()), gutter: 10 } };
    },
  },
  {
    id: "diagonal-4",
    count: 4,
    mood: "action",
    make: () => ({
      root: split(
        "rows",
        pair(0.55, 18),
        split("rows", panel(), panel(), 0.5, -14),
        0.33,
        12,
      ),
    }),
  },
  {
    id: "diagonal-2",
    count: 2,
    mood: "dramatic",
    make: () => ({ root: split("cols", panel(), panel(), 0.5, 14) }),
  },
  {
    id: "inset-2",
    count: 2,
    mood: "dramatic",
    make: () => ({
      root: panel(undefined, { top: true, right: true, left: true }),
      insets: [
        { id: uid("i"), x: 0.06, y: 0.66, w: 0.42, h: 0.28, border: true },
      ],
    }),
  },
  {
    id: "break-5",
    count: 5,
    mood: "action",
    make: () => ({
      root: split(
        "rows",
        panel(undefined, { top: true, left: true, right: true }),
        split("rows", pair(0.45, -10), pair(0.6), 0.5),
        0.4,
        8,
      ),
    }),
  },
];
export function newPage(
  template: string,
  paperId: string,
  title: string,
  pid: string,
  created: string,
): Page {
  const t = templates.find((x) => x.id === template) ?? templates[0];
  const { root, insets = [] } = t.make();
  return page.parse({
    id: pid,
    title,
    paper: paperId,
    spread: !!t.spread,
    template: t.id,
    border: defaults.border,
    root,
    insets,
    assign: {},
    created,
  });
}
/** Edge-to-edge gap between two parallel polygon edges, for tests and the inspector. */
export function gap(a: Pt[], b: Pt[], axis: Split["axis"]) {
  const A = bbox(a),
    B = bbox(b);
  return axis === "rows"
    ? Math.max(B.y - (A.y + A.h), A.y - (B.y + B.h))
    : Math.max(B.x - (A.x + A.w), A.x - (B.x + B.w));
}
export { grow };
/** Which panel (1-based, reading order) a point on the page falls in; x, y are fractions of the sheet. */
export function panelAt(
  page: Page,
  direction: "rtl" | "ltr",
  papers: Paper[],
  x: number,
  y: number,
): number | null {
  const L = layout(page, direction, papers);
  const px = x * L.geometry.sheet.w,
    py = y * L.geometry.sheet.h;
  const inside = (poly: [number, number][]) => {
    let hit = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const [xi, yi] = poly[i],
        [xj, yj] = poly[j];
      if (yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi)
        hit = !hit;
    }
    return hit;
  };
  const i = L.panels.findIndex((p) => inside(p.poly as [number, number][]));
  return i < 0 ? null : i + 1;
}
