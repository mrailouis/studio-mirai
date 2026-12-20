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
- **Not yet decoded:** the density mode ("use specified density" vs. density from the layer's
  own grey), which we need so one layer can carry several tone values, and why specified-density
  tone filled whole 256 px tiles instead of only painted pixels.
- **Needed:** one CSP-made sample with a raster layer whose Tone density follows the image.

## Route we're taking
1. Studio Mirai writes a layered PSD (ink, one grey layer per tone value, guides).
2. CSP opens it and saves `.clip` (menu automation works: File → Save As → File Type
   "CLIP STUDIO FORMAT" is scriptable through macOS accessibility).
3. Studio Mirai patches the tone effect onto the tone layers in that `.clip`.
4. Fallback that always works: the same PSD with tone value in each layer name, plus
   rendered dot tone for print.
