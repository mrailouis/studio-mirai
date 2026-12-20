import { z as zz } from "zod";
const scaffoldArt = zz.object({
  detail: zz.enum(["simple", "standard", "detailed"]),
  faces: zz.enum(["manga", "semi-real"]),
  backgrounds: zz.enum(["minimal", "simplified", "full"]),
  line: zz.enum(["bold", "varied", "scratchy", "fine"]),
  blacks: zz.enum(["light", "balanced", "heavy"]),
  notes: zz.string().max(600),
});
import { z } from "zod";
import { severity } from "./editor.ts";
// Settings and character scaffolding (設定): the structured world + cast the editor drafts
// from the settings conversation, with its own critique of the result.
export const roles = [
  "protagonist",
  "deuteragonist",
  "antagonist",
  "rival",
  "mentor",
  "love-interest",
  "support",
  "foil",
] as const;
const castMember = z.object({
  name: z.string().min(1).max(60),
  role: z.enum(roles),
  age: z.string().max(30),
  height: z.string().max(30),
  // what they consciously chase vs. what they actually need
  want: z.string().max(400),
  need: z.string().max(400),
  flaw: z.string().max(400),
  arc: z.string().max(600),
  // speech: register, verbal tics, first-person pronoun (一人称: 俺 / 僕 / 私 / あたし …)
  voice: z.string().max(400),
  look: z.string().max(800),
  // what makes them readable as a black silhouette at thumbnail size
  silhouette: z.string().max(300),
  relationships: z
    .array(
      z.object({ with: z.string().max(60), relation: z.string().max(200) }),
    )
    .max(8),
});
export type CastMember = z.infer<typeof castMember>;
export const scaffold = z.object({
  world: z.object({
    setting: z.string().max(1200),
    era: z.string().max(200),
    rules: z.array(z.string().max(400)).max(12),
    locations: z
      .array(
        z.object({
          name: z.string().max(80),
          description: z.string().max(600),
          look: z.string().max(600),
        }),
      )
      .max(12),
    props: z
      .array(
        z.object({
          name: z.string().max(80),
          description: z.string().max(400),
        }),
      )
      .max(12),
  }),
  cast: z.array(castMember).min(1).max(12),
  // the editor's critique of this scaffold, worst first
  issues: z
    .array(
      z.object({
        severity,
        issue: z.string().max(500),
        fix: z.string().max(600),
      }),
    )
    .max(15),
  strengths: z.array(z.string().max(400)).max(5),
  // the editor's proposal for how the pages are drawn; older drafts have none
  art: scaffoldArt.optional(),
});
export type Scaffold = z.infer<typeof scaffold>;
export const scaffoldJsonSchema = () =>
  z.toJSONSchema(scaffold.extend({ art: scaffoldArt }), { target: "draft-7" });
export const scaffoldRequest = [
  "Draft the settings and cast (設定) from our conversation so far, as the structured result.",
  "Fill every field; where the author hasn't decided, propose something specific and say so in the issues.",
  "For each character: a concrete want and a different underlying need, a real flaw that causes trouble on the page, a voice including their first-person pronoun (一人称), a look an artist can draw, and a silhouette note that tells them apart in black at thumbnail size.",
  "Then critique the scaffold strictly, worst first: characters doing the same job, a lead with no flaw or no active goal, an antagonist with no logic, look-alike silhouettes or hair, world rules that remove tension or contradict each other, locations the story never needs, anything too close to an existing manga (name it).",
  "Strengths: at most a few, only real ones.",
  "Art: propose the drawing style that suits this genre, demographic and target magazine: detail (simple weekly, standard monthly or detailed seinen), faces, backgrounds, line, solid blacks, and short notes naming the look in plain words (no artist names).",
].join(" ");
/** Codex prompt for a character reference sheet. It's reference for the artist to redraw. */
export function sheetPrompt(
  c: {
    name: string;
    look: string;
    silhouette?: string;
    age?: string;
    height?: string;
  },
  style: string,
) {
  return [
    "Use the image generation tool to produce exactly one image. Save it to out/generated.png. If generation fails, report the reason.",
    "A manga character design reference sheet on plain white, black-and-white line art with light grey shading only, clean and readable.",
    "Top row: full-body turnaround of the same character, front, three-quarter, side and back, standing in a neutral pose at the same scale on one ground line, with faint horizontal head-height guide lines.",
    "Bottom row: six head-and-shoulders expressions: neutral, happy, angry, sad, surprised, embarrassed.",
    "No text, no labels, no colour, no background scenery.",
    "Character: " +
      c.name +
      (c.age ? ", " + c.age : "") +
      (c.height ? ", " + c.height : "") +
      ". Look: " +
      c.look +
      (c.silhouette ? ". Distinctive silhouette: " + c.silhouette : "") +
      ".",
    style ? "Art style: " + style + "." : "",
    "Fully clothed, non-explicit.",
  ]
    .filter(Boolean)
    .join("\n");
}
/** Merge a scaffold into the project's cast: matched by name, nothing the author wrote is lost. */
export function mergeCast<
  T extends {
    id: string;
    name: string;
    profile: string;
    look: string;
    images: string[];
    expressions: string[];
    outfits: string[];
  },
>(existing: T[], cast: CastMember[], newId: () => string) {
  const out = existing.map((c) => ({ ...c }));
  for (const m of cast) {
    const profile =
      [m.role, m.age, m.height].filter(Boolean).join(", ") +
      ". Wants " +
      m.want +
      ". Needs " +
      m.need +
      ". Flaw: " +
      m.flaw +
      ". Arc: " +
      m.arc +
      ". Voice: " +
      m.voice;
    const hit = out.find(
      (c) => c.name.trim().toLowerCase() === m.name.trim().toLowerCase(),
    );
    const details = {
      role: m.role,
      age: m.age,
      height: m.height,
      want: m.want,
      need: m.need,
      flaw: m.flaw,
      arc: m.arc,
      voice: m.voice,
      silhouette: m.silhouette,
      relationships: m.relationships,
    };
    if (hit)
      Object.assign(hit, {
        profile: hit.profile || profile,
        look: hit.look || m.look,
        details,
      });
    else
      out.push({
        id: newId(),
        name: m.name,
        profile,
        look: m.look,
        images: [],
        expressions: [],
        outfits: [],
        details,
      } as unknown as T);
  }
  return out;
}
