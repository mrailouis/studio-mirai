# CLIP STUDIO PAINT `.clip` files: what we know

Tested against CLIP STUDIO PAINT EX 4.1.4 (macOS), 2026-12-20.

## Container
- Starts with `CSFCHUNK`, then a big-endian u64 total file size, then u64 24 (header size).
- Chunks follow: `CHNK` + 4-byte type + u64 length + data. Types seen: `Head`, `Exta` (many), `SQLi`, `Foot`.
- `Head` data stores the byte offset of the `SQLi` chunk.
- `Exta` chunks hold pixel data (256×256 tiles, compressed). Their offsets are listed in the
  `ExternalChunk` table (`ExternalID`, `Offset`) inside the SQLite database.
- `SQLi` is a complete SQLite 3 database. In files CSP writes it is the last chunk before `Foot`,
  so it can be replaced without moving any `Exta` chunk: rewrite the `SQLi` length, append `Foot`,
  and update the total size in the file header. **CSP opens files rewritten this way.**

## Layers
- `Layer` table, one row per layer (`LayerName`, `LayerType`, `LayerFolder`, opacity, blend, …).
  `LayerType` 1 = raster, 2 = fill, 256 = root folder, 1584 = paper.
- Columns are added lazily: a file only has the columns its features use. The full list of
  known columns lives in `ParamScheme` (`TableName`, column name, type).

## Tone (screentone) effect
- Turning on Layer Property → Tone adds/sets: `LayerEffectAttached = 1`, `LayerEffectInfo` (blob),
  `EffectLayerRenderType = EffectRenderType = EffectReferAreaType = 10`, `LayerEffectEdgeNewRender = 1`.
- `LayerEffectInfo` is a self-describing blob: u32 total length, u32 count, then entries of
  u32 name length + UTF-16BE name + data. Entries seen: `EffectEdge`, `EffectTone`,
  `EffectTextureMap`, `EffectApplyOpacity`, `EffectToneAreaColor`, `EffectTonePosterize`,
  `EffectWaterEdge`, `EffectLine`.
- `EffectTone` data starts: u32 enabled, f64 canvas resolution (dpi), u32 ?, u32 ?, u32 density %,
  f64 frequency (lpi), …, angle (45 seen as 0x2D).
- **Proven:** copying a CSP-made `EffectTone` onto raster layers of another CSP-made file, then
  rewriting the `SQLi` chunk, opens in CSP as native, editable tone layers (shown as
  "60.0 LPI / 40% Circle").
- **Decoded (2026-12-20, from a CSP-made raster tone sample):** after the `EffectTone` name,
  +0 u32 enabled · +4 f64 canvas resolution (dpi) · +16 u32 1 · **+20 u32 density mode**
  (0 = use colour of image, 2 = use specified density) · +24 u32 density % · +28 f64 frequency
  (lpi) · +40 u32 dot type (1 = circle) · +48 u32 angle. A raster layer gets mode 0 by default:
  dots only where the layer has pixels, density from their grey. (Specified density fills whole
  256 px tiles, which is why the first experiment covered a rectangle.)
- The raster sample's whole `LayerEffectInfo` blob is kept as a template in
  `packages/export/clip/tone-effect.b64`; we patch resolution, mode, frequency and angle.

## Route we're taking
1. Studio Mirai writes a layered PSD (ink, one grey layer per tone value, guides).
2. CSP opens it and saves `.clip` (menu automation works: File → Save As → File Type
   "CLIP STUDIO FORMAT" is scriptable through macOS accessibility).
3. Studio Mirai patches the tone effect onto the tone layers in that `.clip`.
4. Fallback that always works: the same PSD with tone value in each layer name, plus
   rendered dot tone for print.
