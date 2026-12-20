// Tile a large sheet (e.g. B4) at true size across smaller printer sheets (e.g. A4).
export type Tile = {
  id: string;
  col: number;
  row: number;
  // region of the source sheet this tile prints, mm
  x: number;
  y: number;
  w: number;
  h: number;
};
export function tilePlan(
  source: { w: number; h: number },
  target: { w: number; h: number },
  margin = 5,
  overlap = 10,
) {
  const aw = target.w - 2 * margin,
    ah = target.h - 2 * margin;
  if (aw <= overlap || ah <= overlap) throw Error("Printable area too small");
  // try both orientations, keep the one with fewer sheets
  const plan = (pw: number, ph: number) => {
    const cols = Math.max(1, Math.ceil((source.w - overlap) / (pw - overlap)));
    const rows = Math.max(1, Math.ceil((source.h - overlap) / (ph - overlap)));
    return { cols, rows, pw, ph, count: cols * rows };
  };
  const portrait = plan(aw, ah),
    landscape = plan(ah, aw);
  const best = landscape.count < portrait.count ? landscape : portrait;
  const sheet =
    best === landscape
      ? { w: target.h, h: target.w }
      : { w: target.w, h: target.h };
  // spread tiles evenly so overlaps are equal and nothing hangs off the end
  const stepX = best.cols > 1 ? (source.w - best.pw) / (best.cols - 1) : 0,
    stepY = best.rows > 1 ? (source.h - best.ph) / (best.rows - 1) : 0;
  const tiles: Tile[] = [];
  for (let r = 0; r < best.rows; r++)
    for (let c = 0; c < best.cols; c++)
      tiles.push({
        id: String.fromCharCode(65 + r) + (c + 1),
        col: c,
        row: r,
        x: best.cols > 1 ? c * stepX : (source.w - best.pw) / 2,
        y: best.rows > 1 ? r * stepY : (source.h - best.ph) / 2,
        w: best.pw,
        h: best.ph,
      });
  return {
    cols: best.cols,
    rows: best.rows,
    sheet,
    margin,
    overlap: {
      x: best.cols > 1 ? best.pw - stepX : 0,
      y: best.rows > 1 ? best.ph - stepY : 0,
    },
    tiles,
  };
}
