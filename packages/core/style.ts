import { z } from "zod";
/** How the page is drawn: fed into the pencil and ink stages so every page shares one look. */
export const artStyle = z.object({
  // how much the drawing simplifies what the reference shows
  detail: z.enum(["simple", "standard", "detailed"]).default("simple"),
  line: z.enum(["bold", "varied", "scratchy", "fine"]).default("varied"),
  blacks: z.enum(["light", "balanced", "heavy"]).default("balanced"),
  backgrounds: z.enum(["minimal", "simplified", "full"]).default("simplified"),
  faces: z.enum(["manga", "semi-real"]).default("manga"),
  notes: z.string().max(600).default(""),
});
export type ArtStyle = z.infer<typeof artStyle>;
export const defaultArtStyle = (): ArtStyle => artStyle.parse({});
const detail = {
  simple:
    "Simplify hard, like a working manga artist on a weekly deadline: draw only the lines needed to read the form. Big shapes first, small detail left out. A reference photo is something to interpret, not copy: no pores, no individual hair strands, no fabric texture, no leaf-by-leaf foliage, no brick-by-brick walls.",
  standard:
    "Moderate detail, like a monthly magazine manga: clear forms with selective detail where the eye goes (face, hands, the main prop) and simplified everywhere else. Interpret the reference, don't copy it.",
  detailed:
    "Dense seinen manga detail, fully hand drawn: build form and shadow with many short, scratchy, energetic pen strokes and layered hatching that follows the form (cheek and eye-socket shadows on faces, folds and seams in clothing, bark and leaf clusters in trees, grain on wood and paving). Rough, gritty texture and visible pen energy, like a real inked page. It must still read as drawing, not a photo: stylised manga eyes, simplified noses and mouths, no smooth grey gradients, no airbrushing, no photographic lighting.",
};
const line = {
  bold: "Confident, bold pen lines with a strong thick-to-thin taper; thick outer contours, few interior lines.",
  varied:
    "G-pen line work with clear weight variation: heavier outer contours and shadow sides, thinner interior lines, tapered stroke ends. Lines look drawn by hand in one stroke, slightly imperfect, never mechanically uniform.",
  scratchy:
    "Scratchy, nervous G-pen line work: contours built from several overlapping strokes, broken and re-stated lines, heavy pressure in shadows and quick flicked hatching. Raw and hand-made, never clean vector-like lines.",
  fine: "Fine, delicate pen lines with gentle taper, like shoujo manga; light touch, airy interiors.",
};
const blacks = {
  light:
    "Very little solid black: hair and dark clothing as outlines with a few spotted blacks; mostly open white.",
  balanced:
    "Spot solid blacks (ベタ) deliberately for contrast: dark hair, dark clothing, the deepest shadows. Leave the rest open white. Clear black/white design rather than grey rendering.",
  heavy:
    "Heavy, dramatic solid blacks: black hair with streaked white highlight strands, dark clothing almost fully black with thin white seam and fold lines, strong cast shadows. Bold black/white design.",
};
const backgrounds = {
  minimal:
    "Backgrounds are minimal: a few lines to place the figure (horizon, a bench edge, a lamp post silhouette) and lots of white space.",
  simplified:
    "Backgrounds are simplified: clean outline shapes for buildings, trees as clustered scalloped silhouettes with a few interior marks, windows as simple rectangles, ruled straight edges. Lighter line weight than the figures so they stand out.",
  full: "Full manga backgrounds: ruled perspective for buildings with windows and structure drawn in, trees with hatched shadow sides and leaf clusters, textured ground (paving joints, grass strokes), directional hatching for shadow areas. Kept lighter in line weight than the figures.",
};
const faces = {
  manga:
    "Faces in manga style: simplified nose and mouth (a few marks), clear stylised eyes with highlights, hair drawn as grouped clumps and flowing strands. Keep the person recognisable through face shape, hairstyle, expression and outfit, not through photographic rendering.",
  "semi-real":
    "Semi-realistic manga faces: more structure in nose, lips, eyelids and cheekbones, with hatching for shadows under the eyes and on the cheek, but still drawn line art with manga eyes, not photographic shading.",
};
/** Prompt lines for a stage. Blue lines are construction and ignore the style. */
export function styleRules(
  s: ArtStyle,
  stage: "blue" | "graphite" | "ink",
): string[] {
  if (stage === "blue") return [];
  const out = [
    "Art style: Japanese black-and-white manga, hand drawn.",
    detail[s.detail],
    faces[s.faces],
    backgrounds[s.backgrounds],
  ];
  if (stage === "ink") out.push(line[s.line], blacks[s.blacks]);
  // dense rendering drifts toward realistic portraits: keep the people manga
  if (s.detail === "detailed" && s.faces === "manga")
    out.push(
      "However dense the rendering, people stay manga characters: manga proportions, larger eyes drawn with bold upper lash lines and solid irises with highlights, a simple angular nose and small mouth, hair as inked clumps with black masses. Skin gets only hatched shadow shapes, never modelled realistic skin. It should look like a page from a serialised seinen manga, not a pen portrait or an engraving.",
    );
  if (s.notes.trim()) out.push("Artist's style notes: " + s.notes.trim());
  return out;
}
/** Hatching level the style allows; simple styles keep hatching to a few accents. */
export function shadingNote(s: ArtStyle) {
  return s.detail === "detailed"
    ? "Hatching may build values where the drawing needs it."
    : "Use hatching sparingly: short accent strokes in key shadows only, never covering whole surfaces. No stippling, no photographic grey rendering.";
}
