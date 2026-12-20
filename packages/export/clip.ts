import { readFile, writeFile, mkdtemp, rm } from "node:fs/promises";
import { join, dirname } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";
// Turn grey raster layers in a CLIP STUDIO PAINT file into native, editable tone layers.
// See docs/research/clip-format.md. The file must come from CSP itself (we only patch the
// SQLite chunk; pixel chunks are untouched).
let template: Buffer | null = null;
export function setToneTemplate(b: Buffer) {
  template = b;
}
async function toneTemplate() {
  if (template) return template;
  for (const f of [
    join(process.cwd(), "packages/export/clip/tone-effect.b64"),
    typeof __dirname === "string" ? join(__dirname, "tone-effect.b64") : "",
    (() => {
      try {
        return join(
          dirname(fileURLToPath(import.meta.url)),
          "clip/tone-effect.b64",
        );
      } catch {
        return "";
      }
    })(),
  ]) {
    if (!f) continue;
    const t = await readFile(f, "utf8").catch(() => null);
    if (t) return (template = Buffer.from(t.trim(), "base64"));
  }
  throw Error("Tone template missing");
}
/** The EffectTone settings blob: density from the layer's own grey, at this lpi and angle. */
export function toneEffect(
  base: Buffer,
  o: { dpi: number; lpi: number; angle: number },
) {
  const b = Buffer.from(base);
  const key = Buffer.from("EffectTone", "utf16le").swap16();
  const at = b.indexOf(key);
  if (at < 0) throw Error("EffectTone missing from template");
  const k = at + key.length;
  b.writeUInt32BE(1, k); // enabled
  b.writeDoubleBE(o.dpi, k + 4);
  b.writeUInt32BE(0, k + 20); // density: use colour of image
  b.writeDoubleBE(o.lpi, k + 28);
  b.writeUInt32BE(Math.round(o.angle) % 360, k + 48);
  return b;
}
type Chunk = { type: string; at: number; size: number };
export function chunks(d: Buffer): Chunk[] {
  if (d.subarray(0, 8).toString("latin1") !== "CSFCHUNK")
    throw Error("Not a CLIP STUDIO file");
  const out: Chunk[] = [];
  let pos = 24;
  while (pos + 16 <= d.length) {
    if (d.subarray(pos, pos + 4).toString("latin1") !== "CHNK")
      throw Error("Bad chunk at " + pos);
    const type = d.subarray(pos + 4, pos + 8).toString("latin1");
    const size = Number(d.readBigUInt64BE(pos + 8));
    out.push({ type, at: pos, size });
    pos += 16 + size;
  }
  return out;
}
const effectColumns: [string, string, number | null][] = [
  ["EffectRangeType", "", null],
  ["EffectLayerRenderType", "INTEGER", 10],
  ["EffectRenderType", "INTEGER", 10],
  ["EffectReferAreaType", "INTEGER", 10],
  ["EffectSetUpdateRectType", "INTEGER", 10],
  ["EffectOffscreenFixType", "INTEGER", 10],
  ["EffectOffscreenMoveType", "INTEGER", 10],
  ["LayerEffectAttached", "INTEGER", 1],
  ["LayerEffectInfo", "BLOB", null],
  ["LayerEffectEdgeNewRender", "INTEGER", 1],
];
/**
 * Patch tone onto the layers `pick` returns settings for (matched by layer name).
 * Returns the new file and the names of the layers that became tone.
 */
export async function patchTone(
  clip: Buffer,
  pick: (name: string) => { lpi: number; angle: number } | null,
) {
  const list = chunks(clip);
  const sq = list.find((c) => c.type === "SQLi");
  if (!sq) throw Error("No SQLite chunk");
  const tail = list.filter((c) => c.at > sq.at);
  if (tail.some((c) => c.type !== "Foot"))
    throw Error("SQLite chunk isn't last; refusing to move data chunks");
  const dir = await mkdtemp(join(tmpdir(), "clip-"));
  const dbFile = join(dir, "doc.sqlite");
  try {
    await writeFile(dbFile, clip.subarray(sq.at + 16, sq.at + 16 + sq.size));
    const db = new DatabaseSync(dbFile);
    const dpiRow = db
      .prepare("select CanvasResolution r from Canvas limit 1")
      .get() as { r?: number } | undefined;
    const dpi = Number(dpiRow?.r) || 350;
    const have = new Set(
      (db.prepare("pragma table_info(Layer)").all() as { name: string }[]).map(
        (r) => r.name,
      ),
    );
    for (const [name, type] of effectColumns)
      if (!have.has(name))
        db.exec(`alter table Layer add column "${name}" ${type}`);
    const rows = db
      .prepare("select _PW_ID id, LayerName name, LayerType type from Layer")
      .all() as { id: number; name: string; type: number }[];
    const base = await toneTemplate();
    const toned: string[] = [];
    for (const r of rows) {
      const s = r.type === 1 ? pick(r.name ?? "") : null;
      if (!s) continue;
      const blob = toneEffect(base, { dpi, lpi: s.lpi, angle: s.angle });
      const set = effectColumns
        .filter(([, , v]) => v !== null)
        .map(([n]) => `"${n}" = ?`)
        .join(", ");
      db.prepare(
        `update Layer set ${set}, LayerEffectInfo = ? where _PW_ID = ?`,
      ).run(
        ...effectColumns
          .filter(([, , v]) => v !== null)
          .map(([, , v]) => v as number),
        blob,
        r.id,
      );
      toned.push(r.name);
    }
    db.close();
    const sqlite = await readFile(dbFile);
    const head = clip.subarray(0, sq.at);
    const foot = clip.subarray(sq.at + 16 + sq.size);
    const hdr = Buffer.alloc(16);
    hdr.write("CHNKSQLi", 0, "latin1");
    hdr.writeBigUInt64BE(BigInt(sqlite.length), 8);
    const out = Buffer.concat([head, hdr, sqlite, foot]);
    out.writeBigUInt64BE(BigInt(out.length), 8);
    return { clip: out, toned };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
/** "Tone 30% 60lpi" → 60 lpi; angle from "45deg" if present, else 45. */
export function parseToneName(name: string) {
  const m =
    /^Tone\s+(\d{1,3})%\s+(\d{2,3}(?:\.\d)?)\s*lpi(?:\s+(\d{1,3})deg)?/i.exec(
      name.replace(/^トーン\s*/, ""),
    );
  return m
    ? {
        percent: Number(m[1]),
        lpi: Number(m[2]),
        angle: m[3] ? Number(m[3]) : 45,
      }
    : null;
}
