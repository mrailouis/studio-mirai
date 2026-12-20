import { z } from "zod";
import { paper } from "./paper.ts";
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
const panel = z.looseObject({
  id: z.string(),
  shot: z.string(),
  camera: z.string(),
  characters: strings,
  action: z.string(),
  dialogue: strings,
  sfx: strings,
  stages: z.record(z.string(), z.string()),
});
const page = z.looseObject({ id: z.string(), panels: z.array(panel) });
const chapter = z.looseObject({
  id: z.string(),
  title: z.string(),
  pages: z.array(page),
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
  }),
  characters: z.array(
    asset.extend({
      profile: z.string(),
      expressions: strings,
      outfits: strings,
    }),
  ),
  locations: z.array(asset),
  props: z.array(asset),
  poses: z.array(asset.extend({ tags: strings })),
  series: z.looseObject({ chapters: z.array(chapter) }),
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
