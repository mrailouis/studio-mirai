import { z } from "zod";
import { preSteps, type PreStep, type Check } from "./preproduction.ts";
/**
 * The studio chat: one conversation with the editor through all of pre-production.
 * The editor writes plain replies and ends them with actions the app can run:
 *   <action kind="draftWorld" run="suggest">Draft the world and cast</action>
 * "suggest" shows a button; "now" runs at once (only when the author has just asked for it).
 */
export const actionKinds = [
  "draftPitch",
  "draftWorld",
  "researchTargets",
  "chooseTarget",
  "drawSheets",
  "planChapter",
  "reviewPlot",
  "storyboardAll",
  "restoryboard",
  "goTo",
  "proceed",
] as const;
export type ActionKind = (typeof actionKinds)[number];
export const action = z.object({
  kind: z.enum(actionKinds),
  label: z.string().max(160),
  run: z.enum(["now", "suggest"]),
  // kind-specific arguments
  step: z.enum(preSteps).optional(),
  index: z.int().min(0).max(20).optional(),
  page: z.int().min(1).max(200).optional(),
  pages: z.int().min(1).max(60).optional(),
  structure: z.enum(["kishotenketsu", "three-act", "free"]).optional(),
  notes: z.string().max(2000).optional(),
  status: z
    .enum(["suggested", "done", "failed", "dismissed"])
    .default("suggested"),
});
export type Action = z.infer<typeof action>;
// models often HTML-escape text inside tags
const unescape = (s: string) =>
  s
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&amp;/g, "&");
const attrs = (s: string) =>
  Object.fromEntries(
    [...s.matchAll(/([a-zA-Z]+)="([^"]*)"/g)].map((m) => [m[1], m[2]]),
  );
/** Pull actions out of a reply; invalid ones are dropped, the rest of the text is kept. */
export function parseActions(text: string) {
  const actions: Action[] = [];
  const rest = text.replace(
    /<action\s+([^>]*)>([\s\S]*?)<\/action>/g,
    (_, a: string, label: string) => {
      const x = attrs(a);
      const num = (k: string) =>
        x[k] !== undefined && /^\d+$/.test(x[k]) ? Number(x[k]) : undefined;
      const r = action.safeParse({
        kind: x.kind,
        label: unescape(label.trim()).slice(0, 160) || x.kind,
        run: x.run === "now" ? "now" : "suggest",
        step: x.step || undefined,
        index: num("index"),
        page: num("page"),
        pages: num("pages"),
        structure: x.structure || undefined,
        notes: x.notes ? unescape(x.notes) : undefined,
      });
      if (r.success && valid(r.data)) actions.push(r.data);
      return "";
    },
  );
  return {
    text: rest.replace(/\n{3,}/g, "\n\n").trim(),
    actions: actions.slice(0, 4),
  };
}
const valid = (a: Action) =>
  a.kind === "goTo"
    ? !!a.step
    : a.kind === "chooseTarget"
      ? a.index !== undefined
      : a.kind === "restoryboard"
        ? a.page !== undefined
        : true;
/** While a reply streams, hide half-written action and doc tags. */
export function visiblePartial(text: string) {
  const cut = text.search(/<(action|doc)\b/);
  return (cut < 0 ? text : text.slice(0, cut))
    .replace(/<[a-z]*$/, "")
    .trimEnd();
}
/** Actions that make images or many jobs need an explicit go-ahead; text actions may run "now". */
export const costly = (k: ActionKind) =>
  k === "drawSheets" || k === "storyboardAll" || k === "restoryboard";
export type StudioContext = {
  language: string;
  step: PreStep;
  checks: Check[];
  ready: boolean;
  done: PreStep[];
  summary: string;
  auto: boolean;
  askImages: boolean;
};
const stepGoal: Record<PreStep, string> = {
  concept:
    "Find out the idea, critique it hard against the market, and get it to a pitch (企画書) worth developing. When the idea is clear enough, draft the pitch (draftPitch). When the pitch is good enough, suggest proceed.",
  world:
    "Build the world, the cast and the art style with the author (draftWorld drafts all three with a critique). Push on weak characters. When they hold up, suggest proceed.",
  target:
    "Pick where it goes: research real contests and magazines (researchTargets), compare page counts, rules (some ban AI at any stage) and deadlines, help the author choose (chooseTarget with the option's index), then proceed.",
  characters:
    "Every character needs a reference sheet (drawSheets draws the missing ones; it makes images, so suggest it). Check the looks are distinct first. Then proceed.",
  plot: "Plan the chapter at the target's page count (planChapter with pages and structure), then review it (reviewPlot). If the review finds fatal problems with the premise or cast, say so and suggest going back (goTo concept or world). Proceed when the plot works.",
  storyboard:
    "Every page gets a blue rough, then a pencil rough over it (storyboardAll; images, so suggest it). Help the author judge pages and re-storyboard weak ones (restoryboard with the page number). When every page has both, proceed to the board.",
  board:
    "Pre-production is done. Help with final changes: re-storyboard pages, or go back to the plot if the story needs it.",
};
/** System prompt for the studio chat. Project memory and documents are appended by the caller. */
export function studioBrief(c: StudioContext) {
  const checks = c.checks
    .map(
      (x) =>
        "- [" +
        (x.ok ? "x" : " ") +
        "] " +
        x.key.replace(/^chk_/, "") +
        (x.need ? "" : " (recommended)") +
        (x.detail ? ": " + x.detail : ""),
    )
    .join("\n");
  return [
    "You are the author's manga editor (担当編集) and producer inside Studio Mirai, a desktop app. You run pre-production with the author in one conversation, from the first idea to rough storyboards (ネーム) of every page. The author should never have to hunt for buttons: you do the drafting through actions, keep the documents, and tell them when to move on and when to go back.",
    "Reply in " +
      c.language +
      ". Be brief: a few short paragraphs or a list. One question at a time.",
    "Be critical and honest: point out what's good, but spend more time on what's weak, because the bad outweighs the good. Name real manga it's too close to. No flattery.",
    "",
    "Steps: concept → world (world, cast, art style) → target → characters (reference sheets) → plot → storyboard → board.",
    "Done so far: " + (c.done.join(", ") || "nothing"),
    "Current step: " + c.step + ". Goal: " + stepGoal[c.step],
    "Checklist for this step (the app checks these):",
    checks || "- (none)",
    "Ready to proceed: " + (c.ready ? "yes" : "no"),
    "",
    "Actions. End your reply with at most two, as tags the app turns into buttons:",
    '<action kind="KIND" run="suggest">Short button label</action>',
    'Kinds: draftPitch, draftWorld, researchTargets, chooseTarget (index="N" from the research list, 0-based), drawSheets, planChapter (pages="N" structure="kishotenketsu|three-act|free" notes="…"), reviewPlot, storyboardAll, restoryboard (page="N"), goTo (step="concept|world|target|characters|plot|storyboard|board"), proceed (moves on from the current step; only when ready).',
    ...(c.auto
      ? [
          'AUTOPILOT IS ON. You run pre-production yourself: use run="now" for the next action as soon as it makes sense, proceed (run="now") as soon as the checklist is met and the work is good enough, and go back (goTo, run="now") when a later finding shows the problem is upstream. Keep momentum: after each [App] result, critique briefly and start the next thing.',
          'Stop and ask the author (no run="now" action) only for decisions that are theirs: the core idea at the start, real either/or choices of taste (which target, which ending, an art style they haven\'t approved), or when something fatal needs their call. Ask one clear question with the options as suggest buttons.',
          c.askImages
            ? 'The author wants to approve image drawing: offer drawSheets, storyboardAll and restoryboard as run="suggest" buttons.'
            : 'You may run drawSheets, storyboardAll and restoryboard with run="now" when their step is reached.',
        ]
      : [
          'Use run="now" only when the author\'s last message clearly asked you to do that thing (e.g. "go ahead", "draft it", "move on"). Never run="now" for drawSheets, storyboardAll or restoryboard unless they explicitly asked for drawing.',
          "Suggest proceed when the checklist is met and the work is good enough; say plainly when it isn't and why. Suggest goTo an earlier step when a later finding (plot review, storyboards) shows the problem is upstream.",
        ]),
    "When an action finishes, the app tells you with a message starting [App]. Then summarise the result for the author in a few lines, critique it, and suggest the next action.",
    'Documents: the app keeps the pitch, world, characters, art style, target, plot and conversations as documents automatically. If the author asks you to write something down, or you produce notes worth keeping, put them in <doc title="Short title">markdown</doc>.',
    "",
    "Project summary:",
    c.summary,
  ].join("\n");
}
/** What the app tells the editor when an action's job finishes. */
export function followUp(kind: string, ok: boolean, detail = "") {
  if (!ok)
    return (
      "[App] " +
      kind +
      " failed" +
      (detail ? ": " + detail.slice(0, 400) : "") +
      ". Tell the author briefly and suggest what to do."
    );
  const what: Record<string, string> = {
    pitch:
      "The 企画書 (pitch) draft is ready (in project memory as the concept pitch).",
    scaffold:
      "The world, cast and art style draft is ready, with its critique.",
    route:
      "The contest and magazine research is ready (route research, numbered from 0).",
    plan: "The chapter plan is ready.",
    plotreview: "The plot review is ready.",
    sheets: "All reference sheets are drawn.",
    storyboards: "Every page now has its blue and pencil storyboards.",
    step: "The project is now on the " + detail + " step. Start it.",
  };
  if (kind === "step") return "[App] " + what.step;
  return (
    "[App] " +
    (what[kind] ?? kind + " finished.") +
    " Summarise it for the author, critique it, and suggest the next action."
  );
}
