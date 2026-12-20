// Studio Mirai identity as SVG: 未来 hanko seal and the STUDIO MIRAI / スタジオ未来 wordmark.
export const tokens = {
  sealRed: "#C8312B",
  ink: "#111111",
  paper: "#F7F3EA",
  nonPhotoBlue: "#7FC8E8",
};
const serif = "'Hiragino Mincho ProN','Yu Mincho','Noto Serif JP',serif";
const sans = "'Hiragino Sans','Yu Gothic','Noto Sans JP',sans-serif";
export function sealSvg(size = 120) {
  const s = size,
    i = s * 0.08;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${s}" height="${s}" viewBox="0 0 ${s} ${s}"><title>未来 seal</title><rect width="${s}" height="${s}" rx="${s * 0.03}" fill="${tokens.sealRed}"/><rect x="${i}" y="${i}" width="${s - 2 * i}" height="${s - 2 * i}" fill="none" stroke="#fff" stroke-width="${s * 0.025}"/><g fill="#fff" font-family="${serif}" font-weight="700" font-size="${s * 0.38}" text-anchor="middle"><text x="${s / 2}" y="${s * 0.46}">未</text><text x="${s / 2}" y="${s * 0.85}">来</text></g></svg>`;
}
export function wordmarkSvg(height = 60) {
  const h = height,
    w = h * 9.2;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><title>STUDIO MIRAI スタジオ未来</title><text x="0" y="${h * 0.78}" font-family="Arial,Helvetica,sans-serif" font-weight="900" font-size="${h * 0.72}" letter-spacing="${-h * 0.02}" fill="${tokens.ink}">STUDIO MIRAI</text><line x1="${h * 5.55}" y1="${h * 0.1}" x2="${h * 5.55}" y2="${h * 0.9}" stroke="${tokens.ink}" stroke-width="${h * 0.03}"/><text x="${h * 5.9}" y="${h * 0.74}" font-family="${sans}" font-weight="700" font-size="${h * 0.48}" fill="${tokens.ink}">スタジオ未来</text></svg>`;
}
