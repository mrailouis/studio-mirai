import { test, expect } from "vitest";
import sharp from "sharp";
import { cleanup, defaultCleanup } from "../packages/imaging/cleanup";
// A fake scanned page: panel borders + a drawing + blue pencil + specks, then skewed and shifted.
const W = 1028,
  H = 1456; // 257 × 364 mm at ~4 px/mm
const borders = `<rect x="154" y="188" width="720" height="500" fill="none" stroke="#000" stroke-width="6"/><rect x="154" y="712" width="720" height="556" fill="none" stroke="#000" stroke-width="6"/>`;
const frames = () =>
  sharp(
    Buffer.from(
      `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><rect width="100%" height="100%" fill="#fff"/>${borders}</svg>`,
    ),
  )
    .png()
    .toBuffer();
async function scan() {
  const page = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><rect width="100%" height="100%" fill="#fff"/>
    ${borders}
    <circle cx="400" cy="420" r="120" fill="none" stroke="#111" stroke-width="5"/>
    <path d="M200 1100 L800 900" stroke="#111" stroke-width="5"/>
    <path d="M180 300 L860 650 M500 760 L500 1240" stroke="#6cbee4" stroke-width="3"/>
    <circle cx="950" cy="80" r="2" fill="#000"/><circle cx="60" cy="1400" r="2" fill="#000"/></svg>`;
  const flat = await sharp(Buffer.from(page)).png().toBuffer();
  // skew 1.5°, shrink a little and offset like a careless scan
  // rotate, crop back to the page like a scanner bed, then shrink uniformly
  const rot = await sharp(flat)
    .rotate(-1.5, { background: "#fff" })
    .png()
    .toBuffer();
  const m = await sharp(rot).metadata();
  const crop = await sharp(rot)
    .extract({
      left: Math.floor((m.width! - W) / 2),
      top: Math.floor((m.height! - H) / 2),
      width: W,
      height: H,
    })
    .png()
    .toBuffer();
  const turned = await sharp(crop)
    .resize(Math.round(W * 0.97), Math.round(H * 0.97), { fit: "fill" })
    .png()
    .toBuffer();
  return sharp({
    create: { width: W, height: H, channels: 3, background: "#fff" },
  })
    .composite([{ input: turned, left: 12, top: 20 }])
    .jpeg({ quality: 85 })
    .toBuffer();
}
test("scan clean-up: blue dropped, deskewed, registered to the borders, 1-bit", async () => {
  const { png, report } = await cleanup(
    await scan(),
    await frames(),
    { w: 257, h: 364 },
    100,
    defaultCleanup,
  );
  const meta = await sharp(png).metadata();
  expect([meta.width, meta.height]).toEqual([
    Math.round((257 / 25.4) * 100),
    Math.round((364 / 25.4) * 100),
  ]);
  expect(report.rotation).toBe(1.5);
  expect(report.drift!).toBeLessThan(1);
  expect(report.scale).toBeGreaterThan(1.02);
  expect(report.scale).toBeLessThan(1.045);
  expect(report.steps.join(" ")).toMatch(/dropped non-photo blue/);
  expect(report.inputSha256).toMatch(/^[0-9a-f]{64}$/);
  // only black and white remain, and a border line sits where the frames say
  const { data, info } = await sharp(png)
    .greyscale()
    .raw()
    .toBuffer({ resolveWithObject: true });
  expect(new Set(data).size).toBeLessThanOrEqual(2);
  const k = info.width / W;
  const at = (x: number, y: number) =>
    data[Math.round(y * k) * info.width + Math.round(x * k)];
  // left border of the top panel, sampled across its width
  const col = [-3, -2, -1, 0, 1, 2, 3].map((d) => at(154 + d, 400));
  expect(col.some((v) => v === 0)).toBe(true);
  // the blue diagonal is gone: a point on it, away from ink, is white
  expect(at(520, 465)).toBe(255);
});
