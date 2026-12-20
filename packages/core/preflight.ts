// Preflight: what a contest editor (or the printer) would bounce, checked before submission.
export type Finding = {
  severity: "fatal" | "major" | "minor";
  page: number | null;
  code: string;
  detail: string;
};
export type PageFacts = {
  number: number;
  hasDrawing: boolean;
  dpi: number | null;
  nameOk: boolean;
  planned: number; // dialogue lines + sfx in the plan
  letters: number;
  overflow: number;
  outsideFrame: number;
  inkBeyondBleed: number; // fraction of the page area
  toneStale: boolean;
};
/** "9–50 incl. title", "16", "31-45" → [min, max]; null when there's no number. */
export function pageRule(
  rule: string | undefined | null,
): [number, number] | null {
  const n =
    (rule ?? "")
      .match(/\d+/g)
      ?.map(Number)
      .filter((x) => x > 0 && x < 400) ?? [];
  if (!n.length) return null;
  if (n.length === 1) return [n[0], n[0]];
  return [Math.min(n[0], n[1]), Math.max(n[0], n[1])];
}
export function preflight(o: {
  pages: PageFacts[];
  route: {
    name?: string;
    pages?: string;
    deadline?: string;
    requirements?: string;
  } | null;
  today: string;
}): Finding[] {
  const out: Finding[] = [];
  const add = (
    severity: Finding["severity"],
    page: number | null,
    code: string,
    detail = "",
  ) => out.push({ severity, page, code, detail });
  for (const p of o.pages) {
    if (!p.hasDrawing) add("fatal", p.number, "noArt");
    else if ((p.dpi ?? 0) < 600)
      add("major", p.number, "lowRes", String(p.dpi));
    if (!p.nameOk) add("minor", p.number, "nameNotOk");
    if (p.letters < p.planned)
      add("major", p.number, "missingLetters", p.letters + "/" + p.planned);
    if (p.overflow) add("major", p.number, "overflow", String(p.overflow));
    if (p.outsideFrame)
      add("major", p.number, "outsideFrame", String(p.outsideFrame));
    if (p.inkBeyondBleed > 0.0005)
      add(
        "major",
        p.number,
        "inkBeyondBleed",
        (p.inkBeyondBleed * 100).toFixed(2) + "%",
      );
    if (p.toneStale) add("minor", p.number, "toneStale");
  }
  const rule = pageRule(o.route?.pages);
  const n = o.pages.length;
  if (rule && (n < rule[0] || n > rule[1]))
    add("fatal", null, "pageCount", n + " / " + rule[0] + "–" + rule[1]);
  if (o.route?.deadline && /^\d{4}-\d{2}-\d{2}$/.test(o.route.deadline)) {
    const days = Math.round(
      (Date.parse(o.route.deadline) - Date.parse(o.today)) / 86400000,
    );
    if (days < 0) add("fatal", null, "deadlinePassed", o.route.deadline);
    else if (days <= 7)
      add("major", null, "deadlineSoon", o.route.deadline + " (" + days + ")");
  }
  if (o.route?.requirements && /生成AI|AI/i.test(o.route.requirements))
    add("major", null, "aiRule", o.route.requirements.slice(0, 200));
  if (!o.route?.name) add("minor", null, "noRoute");
  const order = { fatal: 0, major: 1, minor: 2 };
  return out.sort(
    (a, b) =>
      order[a.severity] - order[b.severity] || (a.page ?? 0) - (b.page ?? 0),
  );
}
export const findingText: Record<string, string> = {
  noArt: "No final art: import your drawing for this page.",
  lowRes: "Final art under 600 dpi.",
  nameNotOk: "Name not approved (ネームOK).",
  missingLetters: "Fewer lettered balloons than planned dialogue lines.",
  overflow: "Text overflows its balloon.",
  outsideFrame: "Lettering outside the basic frame may be trimmed.",
  inkBeyondBleed: "Ink beyond the bleed line will be cut off.",
  toneStale: "Tone was planned on an older version of the drawing.",
  pageCount: "Page count outside the target's rule.",
  deadlinePassed: "The deadline has passed.",
  deadlineSoon: "The deadline is within a week.",
  aiRule: "The target mentions AI rules: check that this workflow is allowed.",
  noRoute: "No target chosen (Route tab).",
};
