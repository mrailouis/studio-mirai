import { z } from "zod";
// Toolset workflows (道具): what the artist owns and how each job on the page gets done.
export const categories = [
  "construction",
  "pencil",
  "eraser",
  "nib",
  "ink",
  "liner",
  "black",
  "white",
  "tone",
  "paper",
  "gear",
  "digital",
] as const;
export type Category = (typeof categories)[number];
export type Tool = {
  id: string;
  category: Category;
  // how the tool's marks look, for the ink prompt
  look?: string;
};
const tool = (id: string, category: Category, look?: string): Tool => ({
  id,
  category,
  look,
});
export const catalog: Tool[] = [
  tool("blue-pencil", "construction"),
  tool("blue-lead-05", "construction"),
  tool("blue-lead-07", "construction"),
  tool("colour-pencil", "construction"),
  tool("print-blue", "construction"),
  ...["2h", "h", "hb", "b", "2b", "4b"].map((g) =>
    tool("pencil-" + g, "pencil"),
  ),
  ...["03", "05", "07", "09"].map((s) => tool("mech-" + s, "pencil")),
  ...["plastic", "kneaded", "pen", "electric"].map((e) =>
    tool("eraser-" + e, "eraser"),
  ),
  tool("g-pen", "nib", "bold dip-pen lines that swell and taper with pressure"),
  tool("maru-pen", "nib", "very fine, even, delicate dip-pen lines"),
  tool("saji-pen", "nib", "medium, steady dip-pen lines with slight taper"),
  tool("kabura-pen", "nib", "firm, medium, fairly even dip-pen lines"),
  tool("school-pen", "nib", "uniform hard-nib lines"),
  tool("ink-pigment", "ink"),
  tool("ink-sumi", "ink"),
  tool("ink-india", "ink"),
  ...["003", "005", "01", "02", "03", "05", "08"].map((s) =>
    tool(
      "liner-" + s,
      "liner",
      "uniform 0." + s.slice(1) + " mm fineliner lines",
    ),
  ),
  tool(
    "liner-brush",
    "liner",
    "flexible brush-tip lines with thick-thin variation",
  ),
  tool("brush-pen-hard", "black", "crisp brush-pen strokes"),
  tool("brush-pen-soft", "black", "expressive soft brush strokes"),
  tool("brush-ink", "black", "brush and ink"),
  tool("marker-fine", "black", "fine black marker"),
  tool("marker-broad", "black", "broad black marker"),
  tool("white-ink", "white"),
  tool("white-gel", "white"),
  tool("correction-pen", "white"),
  tool("posca", "white"),
  tool("tone-sheets", "tone"),
  tool("tone-cutter", "tone"),
  tool("burnisher", "tone"),
  tool("grey-markers", "tone"),
  tool("manuscript-paper", "paper"),
  tool("copy-paper", "paper"),
  tool("marker-paper", "paper"),
  tool("bristol", "paper"),
  tool("lightbox", "gear"),
  tool("ruler", "gear"),
  tool("french-curves", "gear"),
  tool("ellipse-guides", "gear"),
  tool("digital-ink", "digital", "clean digital pen lines"),
  tool("digital-tone", "digital"),
  tool("digital-colour", "digital"),
];
export const roles = [
  "construction",
  "pencil",
  "figure",
  "face",
  "background",
  "effects",
  "black",
  "white",
] as const;
export type Role = (typeof roles)[number];
export const shading = [
  "hatching",
  "grey",
  "tone",
  "digital-tone",
  "none",
] as const;
export const greyValues = [
  "N0",
  "N1",
  "N2",
  "N3",
  "N4",
  "N5",
  "N6",
  "N7",
  "N8",
  "N9",
  "N10",
];
const id = z.string().regex(/^[a-z0-9-]{1,40}$/);
export const profile = z.object({
  id,
  name: z.string().trim().min(1).max(80),
  // traditional: draw everything; hybrid: print stages, ink by hand, finish digitally; digital: all on screen
  mode: z.enum(["traditional", "hybrid", "digital"]),
  tools: z.array(id).max(200),
  greys: z.array(z.enum(greyValues as [string, ...string[]])).max(11),
  tones: z
    .array(
      z.object({
        name: z.string().trim().min(1).max(60),
        lpi: z.number().min(10).max(150),
        percent: z.number().min(1).max(100),
        kind: z.enum(["flat", "gradient", "pattern"]),
      }),
    )
    .max(40),
  shading: z.enum(shading),
  // empty = use the suggestion
  roles: z.partialRecord(z.enum(roles), z.string().max(40)),
  effects: z.boolean(),
  suggestBuys: z.boolean(),
});
export type Profile = z.infer<typeof profile>;
// Best-first choices for each role; the first owned one wins.
const prefer: Record<Role, string[]> = {
  construction: [
    "blue-pencil",
    "blue-lead-05",
    "blue-lead-07",
    "colour-pencil",
    "print-blue",
  ],
  pencil: [
    "mech-05",
    "mech-03",
    "pencil-hb",
    "pencil-h",
    "mech-07",
    "pencil-b",
    "pencil-2h",
    "pencil-2b",
    "mech-09",
    "pencil-4b",
  ],
  figure: [
    "g-pen",
    "kabura-pen",
    "liner-brush",
    "liner-05",
    "liner-03",
    "brush-pen-hard",
    "saji-pen",
    "liner-08",
    "digital-ink",
  ],
  face: [
    "maru-pen",
    "saji-pen",
    "school-pen",
    "liner-01",
    "liner-005",
    "liner-02",
    "liner-003",
    "g-pen",
    "digital-ink",
  ],
  background: [
    "liner-01",
    "liner-02",
    "maru-pen",
    "school-pen",
    "liner-005",
    "liner-03",
    "saji-pen",
    "digital-ink",
  ],
  effects: [
    "maru-pen",
    "liner-005",
    "liner-01",
    "school-pen",
    "g-pen",
    "liner-003",
    "digital-ink",
  ],
  black: [
    "brush-ink",
    "brush-pen-soft",
    "brush-pen-hard",
    "marker-broad",
    "marker-fine",
    "liner-brush",
    "g-pen",
    "digital-ink",
  ],
  white: ["white-ink", "white-gel", "posca", "correction-pen", "digital-ink"],
};
// What to buy first when a role has nothing.
const starter: Record<Role, string> = {
  construction: "blue-pencil",
  pencil: "mech-05",
  figure: "g-pen",
  face: "maru-pen",
  background: "liner-01",
  effects: "liner-005",
  black: "brush-pen-soft",
  white: "white-gel",
};
export function owned(p: Pick<Profile, "tools">) {
  return new Set(p.tools);
}
export function resolveRoles(p: Profile) {
  const has = owned(p);
  return Object.fromEntries(
    roles.map((r) => {
      const chosen = p.roles[r];
      if (chosen && has.has(chosen)) return [r, chosen];
      return [r, prefer[r].find((t) => has.has(t)) ?? null];
    }),
  ) as Record<Role, string | null>;
}
export function suggestShading(
  p: Pick<Profile, "tools" | "greys" | "tones">,
): Profile["shading"] {
  const has = owned(p);
  if (has.has("tone-sheets") && p.tones.length) return "tone";
  if (has.has("grey-markers") && p.greys.length) return "grey";
  if (has.has("digital-tone")) return "digital-tone";
  return "hatching";
}
/** Missing roles and the tool to get for each, when the profile asks for suggestions. */
export function shopping(p: Profile) {
  const r = resolveRoles(p);
  return roles
    .filter((k) => !r[k] && !(k === "construction" && p.mode === "digital"))
    .map((k) => ({ role: k, tool: starter[k] }));
}
/** Workflows where the drawing needs a light source to trace through, or a printed transfer. */
export function needsTransfer(p: Profile) {
  return p.mode !== "digital" && !owned(p).has("lightbox");
}
const look = (toolId: string | null) =>
  catalog.find((t) => t.id === toolId)?.look ?? "clean ink lines";
/** Ink-stage rules: only techniques the profile's tools can make. */
export function inkRules(p: Profile): string[] {
  const r = resolveRoles(p);
  const lines = [
    "Figure contours: " + look(r.figure) + ".",
    "Faces, eyes and hair: " + look(r.face) + ".",
    "Backgrounds and architecture: " +
      look(r.background) +
      (owned(p).has("ruler") ? ", ruled straight edges." : "."),
  ];
  if (p.effects)
    lines.push(
      "Speed lines and focus lines (集中線), if the shot needs them: " +
        look(r.effects) +
        ".",
    );
  else lines.push("No speed lines or focus lines.");
  lines.push(
    r.black
      ? "Solid black areas (ベタ) are filled as with " + look(r.black) + "."
      : "Keep solid black areas small: they are filled with the pen.",
  );
  lines.push(
    r.white
      ? "White highlights over black are allowed (white ink)."
      : "No white over black: leave highlights as bare paper.",
  );
  const s = p.shading;
  if (s === "hatching")
    lines.push(
      "Show values only with hatching, cross-hatching and stippling. No grey, no screentone. Pure black on white.",
    );
  else if (s === "grey")
    lines.push(
      "Show values with flat grey marker zones using only these values: " +
        sortGreys(p.greys).join(", ") +
        " (N0 lightest). No screentone, minimal hatching.",
    );
  else if (s === "tone")
    lines.push(
      "Mark screentone areas as flat grey zones matching these sheets: " +
        p.tones
          .map(
            (t) =>
              t.name +
              " " +
              t.percent +
              "%" +
              (t.kind === "flat" ? "" : " " + t.kind),
          )
          .join(", ") +
        ". Everything else pure black on white.",
    );
  else if (s === "digital-tone")
    lines.push(
      "Leave areas meant for screentone as flat light grey (#C8C8C8) placeholders; tone is added digitally later. No hatching for values.",
    );
  else lines.push("Line art and solid blacks only. No shading.");
  return lines;
}
export function sortGreys(g: string[]) {
  return [...g].sort((a, b) => Number(a.slice(1)) - Number(b.slice(1)));
}
const base = (
  pid: string,
  name: string,
  mode: Profile["mode"],
  tools: string[],
  extra: Partial<Profile> = {},
): Profile => {
  const p: Profile = {
    id: pid,
    name,
    mode,
    tools,
    greys: [],
    tones: [],
    shading: "hatching",
    roles: {},
    effects: true,
    suggestBuys: true,
    ...extra,
  };
  return { ...p, shading: extra.shading ?? suggestShading(p) };
};
// Suggested starting points; users copy one and edit it.
export const suggestions: Profile[] = [
  base(
    "pro-classic",
    "Classic pro (dip pen + tone)",
    "traditional",
    [
      "blue-pencil",
      "mech-05",
      "eraser-kneaded",
      "eraser-plastic",
      "g-pen",
      "maru-pen",
      "saji-pen",
      "ink-pigment",
      "brush-ink",
      "white-ink",
      "tone-sheets",
      "tone-cutter",
      "burnisher",
      "manuscript-paper",
      "ruler",
      "french-curves",
      "lightbox",
    ],
    {
      tones: [
        { name: "Flat 10%", lpi: 60, percent: 10, kind: "flat" },
        { name: "Flat 30%", lpi: 60, percent: 30, kind: "flat" },
        { name: "Gradient", lpi: 60, percent: 50, kind: "gradient" },
      ],
    },
  ),
  base("fineliner-starter", "Fineliner starter", "traditional", [
    "colour-pencil",
    "pencil-hb",
    "eraser-plastic",
    "liner-005",
    "liner-01",
    "liner-03",
    "liner-05",
    "liner-08",
    "marker-broad",
    "white-gel",
    "copy-paper",
    "ruler",
  ]),
  base(
    "marker-greys",
    "Liners + grey markers",
    "traditional",
    [
      "blue-lead-05",
      "mech-05",
      "eraser-kneaded",
      "liner-005",
      "liner-01",
      "liner-03",
      "liner-05",
      "brush-pen-soft",
      "grey-markers",
      "white-gel",
      "marker-paper",
      "ruler",
    ],
    { greys: ["N1", "N3", "N5", "N7"] },
  ),
  base("brush-ink", "Brush and ink", "traditional", [
    "blue-pencil",
    "pencil-hb",
    "eraser-kneaded",
    "brush-ink",
    "brush-pen-soft",
    "liner-01",
    "liner-005",
    "ink-sumi",
    "white-ink",
    "bristol",
  ]),
  base("hybrid", "Hybrid: print, ink by hand, tone digitally", "hybrid", [
    "print-blue",
    "mech-05",
    "eraser-plastic",
    "g-pen",
    "maru-pen",
    "ink-pigment",
    "brush-pen-hard",
    "white-gel",
    "manuscript-paper",
    "ruler",
    "digital-tone",
  ]),
  base("full-digital", "Full digital", "digital", [
    "digital-ink",
    "digital-tone",
  ]),
];
export function findProfile(
  pid: string | null | undefined,
  custom: Profile[] = [],
) {
  return [...custom, ...suggestions].find((p) => p.id === pid) ?? null;
}
