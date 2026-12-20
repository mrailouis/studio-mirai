import sharp from "sharp";
import { InferenceSession, Tensor } from "onnxruntime-node";
let session: Promise<InferenceSession> | undefined;
export async function segment(path: string, model: string) {
  session ??= InferenceSession.create(model, { intraOpNumThreads: 2 });
  const net = await session;
  const side = 320,
    pixels = side * side;
  const src = await sharp(path)
    .resize(side, side, { fit: "fill" })
    .removeAlpha()
    .toColourspace("srgb")
    .raw()
    .toBuffer();
  const data = new Float32Array(3 * pixels);
  for (let c = 0; c < 3; c++)
    for (let i = 0; i < pixels; i++)
      data[c * pixels + i] =
        (src[i * 3 + c] / 255 - [0.485, 0.456, 0.406][c]) /
        [0.229, 0.224, 0.225][c];
  const result = await net.run({
    [net.inputNames[0]]: new Tensor("float32", data, [1, 3, side, side]),
  });
  const mask = result[net.outputNames[0]].data as Float32Array;
  const base = await sharp(path)
    .resize({
      width: 1024,
      height: 1024,
      fit: "inside",
      withoutEnlargement: true,
    })
    .removeAlpha()
    .png()
    .toBuffer({ resolveWithObject: true });
  const alpha = await sharp(
    Buffer.from(mask.map((v) => Math.round(255 * Math.max(0, Math.min(1, v))))),
    { raw: { width: side, height: side, channels: 1 } },
  )
    .resize(base.info.width, base.info.height, { fit: "fill" })
    .greyscale()
    .raw()
    .toBuffer();
  return sharp(base.data)
    .joinChannel(alpha, {
      raw: { width: base.info.width, height: base.info.height, channels: 1 },
    })
    .png()
    .toBuffer();
}
