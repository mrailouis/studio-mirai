import sharp from "sharp";
import type { Profile } from "../core/materials.ts";
// Local stage derivations: no quota.
export const NON_PHOTO_BLUE = { r: 108, g: 190, b: 228 };
const grey = (input: Buffer, w: number, h: number) =>
  sharp(input)
    .flatten({ background: "#fff" })
    .resize(w, h, { fit: "cover" })
    .greyscale();
/** Fit to the panel canvas and recolour dark lines to non-photo blue on white. */
export async function blue(input: Buffer, w: number, h: number, strength = 1) {
  const g = await grey(input, w, h).normalise().raw().toBuffer();
  const out = Buffer.alloc(w * h * 3);
  for (let i = 0; i < w * h; i++) {
    const d = (1 - g[i] / 255) * strength;
    out[i * 3] = Math.round(255 - d * (255 - NON_PHOTO_BLUE.r));
    out[i * 3 + 1] = Math.round(255 - d * (255 - NON_PHOTO_BLUE.g));
    out[i * 3 + 2] = Math.round(255 - d * (255 - NON_PHOTO_BLUE.b));
  }
  return sharp(out, { raw: { width: w, height: h, channels: 3 } })
    .png()
    .toBuffer();
}
export async function graphite(input: Buffer, w: number, h: number) {
  return grey(input, w, h).normalise().png().toBuffer();
}
/** Ink: pure black/white for line-only workflows, greys kept where the workflow uses them. */
export async function ink(
  input: Buffer,
  w: number,
  h: number,
  shading: Profile["shading"] | null,
) {
  const g = await grey(input, w, h).raw().toBuffer();
  const keepGrey =
    shading === "grey" || shading === "tone" || shading === "digital-tone";
  for (let i = 0; i < g.length; i++) {
    const v = g[i];
    g[i] = v < 96 ? 0 : v > 228 ? 255 : keepGrey ? v : v < 160 ? 0 : 255;
  }
  return sharp(g, { raw: { width: w, height: h, channels: 1 } })
    .png()
    .toBuffer();
}
/** Back-derive: soft pencils and a faint blue construction from the finished ink. */
export async function fromInk(inked: Buffer, w: number, h: number) {
  const g = await sharp(inked)
    .resize(w, h, { fit: "fill" })
    .greyscale()
    .blur(0.8)
    .raw()
    .toBuffer();
  for (let i = 0; i < g.length; i++)
    g[i] = 255 - Math.round((255 - g[i]) * 0.62);
  const pencil = await sharp(g, { raw: { width: w, height: h, channels: 1 } })
    .png()
    .toBuffer();
  const soft = await sharp(inked)
    .resize(w, h, { fit: "fill" })
    .greyscale()
    .blur(2.2)
    .png()
    .toBuffer();
  return { pencil, blue: await blue(soft, w, h, 0.55) };
}
/** Light-blue transfer copy of any stage, for printing straight onto manuscript paper. */
export async function transfer(input: Buffer, w: number, h: number) {
  return blue(input, w, h, 0.7);
}
/** Upscale for print: Lanczos, then re-threshold pure B/W ink so edges stay crisp. */
export async function upscale(
  input: Buffer,
  w: number,
  h: number,
  bw: boolean,
) {
  const img = sharp(input).resize(w, h, { fit: "fill", kernel: "lanczos3" });
  return bw
    ? img.greyscale().threshold(140).png().toBuffer()
    : img.png().toBuffer();
}
