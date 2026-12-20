import { preState, defaultPre } from "./preproduction.ts";
import { artStyle, defaultArtStyle } from "./style.ts";
import { z } from "zod";
import { paper } from "./paper.ts";
import { chapter } from "./plan.ts";
export const name = z
  .string()
  .trim()
  .min(1)
  .max(100)
  .regex(/^[^<>:"/\\|?*\x00-\x1f]+$/)
  .refine(
    (s) => !s.endsWith(".") && !/^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(s),
  );
const strings = z.array(z.string());
const asset = z.looseObject({
  id: z.string(),
  name: z.string(),
  images: strings.default([]),
});
export const project = z.looseObject({
  schemaVersion: z.literal(1),
  id: z.uuid(),
  name,
  languages: z.looseObject({ story: z.string(), labels: z.string() }),
  direction: z.enum(["rtl", "ltr"]),
  defaults: z.looseObject({
    paper: z.string(),
    materials: z.string().nullable(),
  }),
  bible: z.looseObject({
    premise: z.string(),
    themes: strings,
    tone: z.string(),
    style: z.string(),
    world: z
      .looseObject({ setting: z.string(), era: z.string(), rules: strings })
      .default({ setting: "", era: "", rules: [] }),
    art: artStyle.default(defaultArtStyle),
  }),
  characters: z.array(
    asset.extend({
      profile: z.string(),
      // how they look, fed into drawing prompts
      look: z.string().max(1000).default(""),
      expressions: strings,
      outfits: strings,
      // structured fields from the settings scaffold (role, want, need, flaw, arc, voice …)
      details: z.looseObject({}).optional(),
      // AI reference sheets (characters/<id>/<sheet>.png), for the artist to redraw
      sheets: z.array(z.uuid()).max(40).default([]),
    }),
  ),
  locations: z.array(
    asset.extend({
      description: z.string().max(600).default(""),
      look: z.string().max(600).default(""),
    }),
  ),
  props: z.array(asset),
  poses: z.array(
    asset.extend({ tags: strings, text: z.string().max(600).default("") }),
  ),
  series: z.looseObject({ chapters: z.array(chapter) }),
  // where the author is in guided pre-production
  pre: preState.default(defaultPre),
  // Custom paper presets measured with the calibration screen.
  papers: z.array(paper).max(40).default([]),
});
export function migrate(data: unknown) {
  return project.parse(data);
}
export function createProject(title: string, language: string, id: string) {
  return migrate({
    schemaVersion: 1,
    id,
    name: title,
    languages: { story: language, labels: language },
    direction: "rtl",
    defaults: { paper: "jp-b4-commercial", materials: null },
    bible: { premise: "", themes: [], tone: "", style: "" },
    characters: [],
    locations: [],
    props: [],
    poses: [],
    series: { chapters: [] },
  });
}
