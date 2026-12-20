import { z } from "zod";
export const pixelData = z
  .string()
  .max(16_000_000)
  .regex(/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/);
const coordinate = z.number().min(0).max(1);
export const mark = z.object({
  tool: z.enum(["pin", "box", "lasso", "brush"]),
  note: z.string().trim().min(1).max(500),
  points: z
    .array(z.tuple([coordinate, coordinate]))
    .min(1)
    .max(2000),
});
export type Mark = z.infer<typeof mark>;
const who = z.enum(["self", "other", "none"]);
export const createScene = z
  .object({
    type: z.literal("sceneCreate"),
    title: z.string().trim().min(1).max(120),
    subject: z.array(pixelData).min(1).max(5),
    background: pixelData.optional(),
    notes: z.string().max(8000),
    who,
    consent: z.boolean(),
    likeness: z.boolean(),
  })
  .refine((r) => r.who === "none" || r.consent);
export const scene = z.object({
  id: z.uuid(),
  title: z.string(),
  notes: z.string(),
  refs: z.array(z.uuid()),
  background: z.uuid().optional(),
  who,
  consentAt: z.string().nullable(),
  likeness: z.boolean(),
  approved: z.uuid().nullable(),
  versions: z.array(
    z.object({
      id: z.uuid(),
      parent: z.uuid().nullable(),
      job: z.uuid(),
      instruction: z.string(),
      marks: z.array(mark),
      star: z.boolean(),
      created: z.string(),
    }),
  ),
});
export type Scene = z.infer<typeof scene>;
export const generation = z.object({
  type: z.literal("sceneGenerate"),
  scene: z.uuid(),
  parent: z.uuid().nullable(),
  instruction: z.string().trim().min(1).max(8000),
  marks: z.array(mark).max(40),
});
export const sceneCommands = [
  createScene,
  generation,
  z.object({
    type: z.enum(["sceneStar", "sceneApprove"]),
    scene: z.uuid(),
    version: z.uuid(),
  }),
  z.object({
    type: z.literal("scenePreview"),
    scene: z.uuid(),
    asset: z.uuid(),
    segment: z.boolean().optional(),
  }),
] as const;
