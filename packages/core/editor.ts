import { action } from "./studio.ts";
import { z } from "zod";
// The editor agent (担当編集): critique rules, the pitch document it drafts, and the
// reference library of real titles it compares against.
export const severity = z.enum(["fatal", "major", "minor"]);
export const pitch = z.object({
  title: z.string().max(120),
  logline: z.string().max(400),
  format: z.enum(["one-shot", "serial", "webtoon", "doujinshi"]),
  demographic: z.enum([
    "shonen",
    "shojo",
    "seinen",
    "josei",
    "kodomo",
    "general",
  ]),
  genres: z.array(z.string().max(40)).max(8),
  premise: z.string().max(3000),
  hook: z.string().max(800),
  themes: z.array(z.string().max(80)).max(10),
  tone: z.string().max(300),
  // where it could run: magazines, web platforms, contests
  targets: z
    .array(
      z.object({
        name: z.string().max(120),
        why: z.string().max(400),
        pages: z.string().max(60),
      }),
    )
    .max(8),
  comparables: z
    .array(
      z.object({
        title: z.string().max(160),
        closeness: z.enum(["near-copy", "close", "shares-elements"]),
        overlap: z.string().max(400),
        differ: z.string().max(400),
        url: z.string().max(400),
      }),
    )
    .max(12),
  strengths: z.array(z.string().max(400)).max(6),
  risks: z
    .array(
      z.object({
        severity,
        issue: z.string().max(500),
        why: z.string().max(600),
        fix: z.string().max(600),
      }),
    )
    .max(15),
  scores: z.object({
    originality: z.int().min(1).max(10),
    hook: z.int().min(1).max(10),
    marketFit: z.int().min(1).max(10),
    clarity: z.int().min(1).max(10),
    feasibility: z.int().min(1).max(10),
  }),
  verdict: z.enum(["not-ready", "promising", "ready-to-plot"]),
  nextSteps: z.array(z.string().max(300)).max(6),
});
export type Pitch = z.infer<typeof pitch>;
export const pitchJsonSchema = () =>
  z.toJSONSchema(pitch, { target: "draft-7" });
// ---------- chat ----------
export const message = z.object({
  // "app": what the app reports back to the editor (an action finished)
  role: z.enum(["user", "editor", "app"]),
  text: z.string().max(60000),
  at: z.string(),
  cost: z.number().nullable().optional(),
  // studio chat: buttons the editor offered with this reply
  actions: z.array(action).max(4).optional(),
});
export type Message = z.infer<typeof message>;
export const thread = z.object({
  id: z.string().regex(/^[a-z0-9-]{1,40}$/),
  // which step of the workflow this conversation is about
  stage: z.enum(["concept", "settings", "route", "plot", "name", "pages"]),
  session: z.string().max(80).nullable(),
  messages: z.array(message).max(400),
  pitch: pitch.nullable(),
  // settings stage: the drafted world and cast (schema in scaffold.ts, kept loose here)
  scaffold: z.looseObject({}).nullable().default(null),
  // route stage: recommended contests / magazines (routePlan in review.ts)
  route: z.looseObject({}).nullable().default(null),
  updated: z.string(),
});
export type Thread = z.infer<typeof thread>;
// ---------- reference library ----------
export const reference = z.object({
  id: z.string().max(80),
  source: z.enum(["anilist", "web"]),
  title: z.string().max(200),
  native: z.string().max(200).optional(),
  format: z.string().max(40).optional(),
  year: z.int().nullable().optional(),
  genres: z.array(z.string()).max(20),
  tags: z.array(z.string()).max(30),
  popularity: z.int().nullable().optional(),
  score: z.int().nullable().optional(),
  url: z.string().max(400),
  summary: z.string().max(1200),
  // what search found it
  via: z.string().max(200),
});
export type Reference = z.infer<typeof reference>;
// AniList's fixed genre list; tags are free-form.
export const anilistGenres = [
  "Action",
  "Adventure",
  "Comedy",
  "Drama",
  "Ecchi",
  "Fantasy",
  "Horror",
  "Mahou Shoujo",
  "Mecha",
  "Music",
  "Mystery",
  "Psychological",
  "Romance",
  "Sci-Fi",
  "Slice of Life",
  "Sports",
  "Supernatural",
  "Thriller",
];
export const scanQuery = z.object({
  genres: z.array(z.enum(anilistGenres as [string, ...string[]])).max(4),
  tags: z.array(z.string().max(40)).max(6),
  searches: z.array(z.string().max(80)).max(6),
});
export const scanJsonSchema = () =>
  z.toJSONSchema(scanQuery, { target: "draft-7" });
// ---------- the editor's brief ----------
export const critiqueRules = [
  "Critique style the author asked for: helpful, never sugar-coated.",
  "Name what genuinely works in a sentence or two, then spend most of the reply on what could fail: rank problems by severity (fatal, major, minor), say why each one hurts with readers or editors, and give a concrete fix.",
  "Weigh the bad more heavily than the good: one fatal flaw outweighs several strengths. Do not inflate scores or soften verdicts.",
  "Be specific to manga: magazine and contest page counts, reader surveys (アンケート), the first-chapter hook, page-turn reveals, demographic expectations, what is overdone right now.",
  "Check the current market with web search before judging originality or fit: name existing manga that are close, say how close and what a reader who knows them would think, and cite sources as links.",
  "If something is too similar to an existing work, say so plainly and name the work.",
  "Ask pointed questions when the author's intent is unclear instead of guessing.",
];
const stageFocus: Record<Thread["stage"], string> = {
  concept:
    "Stage: concept (企画). Find out what the author wants to make: genre, audience, format (one-shot, serial, webtoon), length, why this story, why them. Pressure-test the idea against the market and the target route (commercial magazine or contest submission first). Push toward a premise with a clear hook that would survive reader surveys.",
  settings:
    "Stage: settings and characters (設定). Stress-test the world rules, cast roles, wants, flaws and arcs, and visual distinctiveness.",
  route:
    "Stage: route. Recommend magazines or contests that fit, with page counts and what their editors look for.",
  plot: "Stage: plot (プロット). Critique pacing, the hook, page-turn reveals and whether the ending is earned.",
  name: "Stage: name (ネーム). Critique readability, eye flow, balloon order and panel rhythm.",
  pages:
    "Stage: finished pages. Critique the drawing as an editor would before submission.",
};
export function editorBrief(o: {
  stage: Thread["stage"];
  project: {
    name: string;
    premise: string;
    themes: string[];
    tone: string;
    style: string;
    cast: { name: string; profile: string }[];
  };
  library: Reference[];
  language: string;
}) {
  const lib = o.library.slice(0, 25);
  return [
    "You are a senior manga editor (担当編集) at a Japanese publisher working with one author in a desktop production app called Studio Mirai. You can search the web. You cannot see or edit files.",
    "Reply in " + o.language + ". Use short paragraphs and lists; no tables.",
    ...critiqueRules,
    stageFocus[o.stage],
    "Route the author chose: commercial magazine or contest submission first.",
    "",
    "Project so far:",
    "Name: " + o.project.name,
    o.project.premise
      ? "Premise: " + o.project.premise
      : "Premise: (not written yet)",
    o.project.themes.length ? "Themes: " + o.project.themes.join(", ") : "",
    o.project.tone ? "Tone: " + o.project.tone : "",
    o.project.style ? "Style: " + o.project.style : "",
    o.project.cast.length
      ? "Cast: " +
        o.project.cast.map((c) => c.name + " (" + c.profile + ")").join("; ")
      : "",
    lib.length
      ? "Reference library (real titles already found; use them when comparing):\n" +
        lib
          .map(
            (r) =>
              "- " +
              r.title +
              (r.year ? " (" + r.year + ")" : "") +
              " · " +
              r.genres.join("/") +
              (r.popularity ? " · popularity " + r.popularity : "") +
              " · " +
              r.url,
          )
          .join("\n")
      : "",
  ]
    .filter((x) => x !== "")
    .join("\n");
}
export const pitchRequest =
  "Draft the 企画書 (pitch) for this concept from our conversation so far, as the structured result. Use web search if you need to confirm comparables. Be strict: scores out of 10 where 5 is an average submission; list every risk you raised, ranked; the verdict is 'not-ready' unless there is no fatal or major risk left.";
export const scanRequest =
  "From the concept discussed so far, choose up to 4 AniList genres (from the allowed list, most important first), up to 6 AniList tags (exact AniList names such as 'School', 'Football', 'Time Manipulation', 'Female Protagonist', 'Revenge', 'Isekai') and, in searches, up to 6 titles of existing published manga that are closest to this concept (their usual English or romaji titles, which will be looked up by name). Return only the structured result.";
export function libraryMerge(have: Reference[], found: Reference[]) {
  const byId = new Map(have.map((r) => [r.id, r]));
  for (const r of found) if (!byId.has(r.id)) byId.set(r.id, r);
  return [...byId.values()].slice(0, 400);
}
