import { z } from "zod";
import { severity, critiqueRules } from "./editor.ts";
// Editor reviews of plots and names, and the route (where the work is going).
export const review = z.object({
  verdict: z.enum(["rework", "revise", "ok"]),
  scores: z.record(z.string().max(40), z.int().min(1).max(10)),
  strengths: z.array(z.string().max(400)).max(5),
  issues: z
    .array(
      z.object({
        severity,
        // where in the work: "p.3", "p.3 panel 2", "beat ten", "whole chapter"
        where: z.string().max(80),
        issue: z.string().max(600),
        fix: z.string().max(600),
      }),
    )
    .max(20),
  summary: z.string().max(1200),
});
export type Review = z.infer<typeof review>;
export const storedReview = review.extend({
  id: z.uuid(),
  kind: z.enum(["plot", "name", "page"]),
  // chapter page id for a name review
  target: z.string().max(60).nullable(),
  at: z.string(),
  cost: z.number().nullable(),
});
export type StoredReview = z.infer<typeof storedReview>;
export const reviewJsonSchema = () =>
  z.toJSONSchema(review, { target: "draft-7" });
const rules = critiqueRules.filter((r) => !/web search/.test(r)).join("\n");
export function plotReviewPrompt(o: {
  chapter: unknown;
  bible: unknown;
  route: string;
}) {
  return [
    "You are a senior manga editor (担当編集) reviewing a chapter plot before the author draws the name.",
    rules,
    "Score 1-10 (5 is an average submission) on: hook (does page 1-3 grab?), pacing, pageTurns (are reveals on page turns), clarity, character (does the lead act and change), ending.",
    "Issues: point to the page or beat. Verdict 'ok' only if no fatal or major issue remains; 'revise' for fixable problems; 'rework' if the structure fails.",
    "Target: " + (o.route || "commercial magazine or contest submission"),
    "Story bible: " + JSON.stringify(o.bible),
    "Chapter plan: " + JSON.stringify(o.chapter),
    "Return only the structured result.",
  ].join("\n");
}
export function nameReviewPrompt(o: {
  page: unknown;
  direction: "rtl" | "ltr";
  hasImage: boolean;
}) {
  return [
    "You are a senior manga editor (担当編集) reviewing one page of a name (ネーム, the rough storyboard) before it is drawn.",
    rules,
    o.hasImage
      ? "Read the image file name.png in the current folder: it is the name page. Judge what is actually drawn."
      : "There is no drawing yet: review the panel script below as a name.",
    "Reading direction: " +
      (o.direction === "rtl"
        ? "right to left, top to bottom (Japanese)"
        : "left to right, top to bottom") +
      ".",
    "Score 1-10 on: readability (can a first-time reader follow it), eyeFlow (does the eye move panel to panel and balloon to balloon in reading order), balloons (order, placement, amount of text), rhythm (panel sizes and pacing), staging (camera, acting, clarity of who is where).",
    "Issues: point to the panel ('panel 2'). Flag crossed balloon order, tangents, talking heads, unclear action, wasted big panels, text overload, a weak last panel before a page turn.",
    "Planned page: " + JSON.stringify(o.page),
    "Return only the structured result.",
  ].join("\n");
}
export function pageReviewPrompt(o: {
  plan: unknown;
  direction: "rtl" | "ltr";
  toolset: string;
}) {
  return [
    "You are a senior manga editor (担当編集) reviewing a finished, hand-drawn manga page before submission.",
    rules,
    "Read the image file page.png in the current folder: it is the author's own inked page, cleaned to black and white.",
    "Reading direction: " +
      (o.direction === "rtl"
        ? "right to left, top to bottom (Japanese)"
        : "left to right, top to bottom") +
      ".",
    "Score 1-10 on: linework (confidence, weight, consistency), storytelling (does each panel read), blacks (ベタ balance and value structure), backgrounds (enough, consistent perspective), finish (stray marks, unfinished areas, anything a contest judge would mark down).",
    "Issues: point to the panel. Compare against the plan where it helps.",
    o.toolset ? "The author's tools: " + o.toolset : "",
    o.plan ? "The plan for this page: " + JSON.stringify(o.plan) : "",
    "Return only the structured result.",
  ]
    .filter(Boolean)
    .join("\n");
}
// ---------- route ----------
export const target = z.object({
  name: z.string().max(160),
  publisher: z.string().max(120),
  kind: z.enum(["contest", "magazine", "web"]),
  pages: z.string().max(60),
  // YYYY-MM-DD, or empty when not confirmed
  deadline: z.string().max(10),
  fit: z.string().max(600),
  requirements: z.string().max(800),
  url: z.string().max(400),
  // the editor couldn't confirm the details on an official page
  verify: z.boolean(),
});
export type Target = z.infer<typeof target>;
export const routePlan = z.object({
  targets: z.array(target).min(1).max(8),
  recommendation: z.string().max(1200),
  risks: z
    .array(
      z.object({
        severity,
        issue: z.string().max(500),
        fix: z.string().max(600),
      }),
    )
    .max(10),
});
export type RoutePlan = z.infer<typeof routePlan>;
export const routeJsonSchema = () =>
  z.toJSONSchema(routePlan, { target: "draft-7" });
export const routeRequest =
  "Recommend where this work should go: real current contests, magazine newcomer awards or web magazines, as the structured result. Search the web for each one's official page: page count, deadline (YYYY-MM-DD) and submission requirements (paper size, digital format, resolution). Set verify true for anything you could not confirm on an official page. Rank the best fit first and say plainly in the risks what about this work would hurt it with these editors.";
/** Page count to plan for: the first number in the target's page rule, else the fallback. */
export function plannedPages(t: Target | null | undefined, fallback = 16) {
  const n = t?.pages.match(/\d+/g)?.map(Number) ?? [];
  if (!n.length) return fallback;
  // a range like "31-45": aim for the top of the range, capped to what the planner takes
  return Math.min(60, Math.max(1, Math.max(...n)));
}
