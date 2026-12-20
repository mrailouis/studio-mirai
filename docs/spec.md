# Studio Mirai · スタジオ未来 — Product & Technical Spec

> Status: draft. M0–M12 are built. Roadmap from M7 on: editor agent (M7), settings and character scaffolding (M8), route + plot + name reviews (M9), hand-drawn round trip (M10), CSP screentone automation (M11), lettering + preflight + publishing (M12), packaging (M13). AI output is reference only; final pages are the author's own drawing.
> Sister project with reusable patterns: `../character-studio/` (see its `CONTEXT.md`).
> 未来 (*mirai*, "future") is the studio's Japanese name and seal.

---

## 0. One-paragraph pitch

A desktop app for **Windows and macOS** that turns a photo of a person (plus an optional background
shot) into a naturally composited scene, lets the user iterate on it in plain language, then
redraws it as a **manga page in three traceable stages** — blue-pencil construction,
clean graphite, final ink — tuned to the **art materials the user actually owns**, laid out on
**real Japanese manuscript paper standards** (B4 default) in full-page or paneled layouts,
and exported as a **print-ready, bilingual PDF**. Around that core it grows into an
all-in-one manga production studio: planning, characters, reusable poses, page boards,
studio paperwork (timesheets, slates, decals), with Codex CLI and Claude CLI as the AI workers
and Clip Studio Paint as the eventual finishing tool.

---

## 1. Goals and non-goals

### Goals (v1)
1. **Scene**: subject photo + optional background → Codex composite → iterative edits with a
   version tree and region annotations.
2. **Page**: choose paper standard and a panel layout (visual picker); place the scene (or
   crops of it) into panels.
3. **Stages**: generate blue → graphite → ink, each built on the previous, each iterable,
   each aligned so it can be traced.
4. **Materials profile**: the ink stage (and the tool map) only uses tools the user owns:
   screentone vs hatching, G-pen / maru / saji, fineliners, gray markers, brush pen, white.
5. **Export**: PDF at true size (1:1), scaled (e.g. B4 → A4), or tiled for a home printer,
   with crop marks, a tool map and a value key; layered PSD for CSP.
6. **Bilingual everything**: global UI language toggle (EN/JA shipped, architecture for any
   locale) and bilingual labels on printed sheets.
7. **Studio identity**: Studio Mirai / スタジオ未来 branding on all printed templates.

### Scaffolding in v1, full features later
- Manga planning (series → chapter → page → panel), script / ネーム, character bible,
  character sheets, reusable pose library, location boards.
- Claude CLI as planner/writer; Codex CLI as image worker; a provider interface so more can
  be added.
- Import from Character Studio (body spec, sheets, models, poses).
- CSP integration beyond PSD round-trip.

### Non-goals (for now)
- Being a drawing app. The user draws by hand or in CSP; Studio Mirai produces guides,
  plans and paperwork.
- Cloud sync, multi-user, accounts, publishing.
- Animation, though the timesheet template and data model leave room for it (and the VTuber
  direction from Character Studio).

---

## 2. Platform recommendation

### Recommendation: **Electron + Vite + TypeScript + React**, npm workspaces monorepo

Why Electron over the alternatives:

| Option | Verdict |
|---|---|
| **Electron** | ✅ The whole job system is "spawn a CLI, stream JSONL, watch files" — that's Node, and Character Studio's `codexBridge.mjs` already does it. Mature native-module story (`sharp`, `better-sqlite3`), same Chromium everywhere (identical canvas/PDF preview), easy packaging for macOS and Windows. Cost: ~150 MB installer — irrelevant for a power tool. |
| Tauri | Smaller and nicer security model, but the backend is Rust; we'd re-implement the CLI bridge and image pipeline or ship a Node sidecar anyway. Revisit only if size matters. |
| Plain web app + local server (Character Studio style) | Fastest to start but no file dialogs, no proper windows, localStorage-per-browser problem already hit in Character Studio. Keep it only as a **dev mode** (the renderer runs in a browser against the same IPC API over HTTP). |

Why React: the app has many complex panels (version tree, layout editor, kanban, forms,
inspectors). React + a small store (Zustand) + a headless component set (Radix) gives the
most ecosystem. Svelte would also work; pick once and don't mix.

### Platform rules
- **Targets: Windows 10/11 (x64) and macOS (Apple Silicon + Intel).** No Linux: Clip
  Studio Paint and the Adobe tools it would sit next to don't run there. Paths, CLI
  discovery (`codex`, `claude`, `.exe` / `.cmd` shims on Windows), fonts and file
  associations only need to handle these two.
- **No macOS-only tools.** Character Studio used `sips`, `unzip`, `swiftc` / Apple Vision.
  Replace with `sharp` (libvips) for images, `yauzl` for zips, and MediaPipe Tasks (WASM)
  for face/person detection and segmentation when needed.
- Electron security: `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true` in
  the renderer; a typed preload bridge; all file and process access lives in the main
  process / utility processes. Strict Content-Security-Policy.
- Long work (image processing, PDF writing, CLI jobs) runs in Electron
  **`utilityProcess`** workers, never in the main process.

---

## 3. Architecture

```
studio-mirai/
  apps/
    desktop/            Electron main + preload (windows, menus, IPC, dialogs, updater)
    renderer/           React UI (Vite). Also runs in a browser in dev mode.
  packages/
    core/               Pure TS, no Node/DOM: project model, paper standards, layout
                        geometry (mm), stage/material logic, prompt builders, schema+migrations
    jobs/               Job runner + providers (codex, claude, fake). Node only.
    imaging/            sharp-based ops: recolour, align, upscale hooks, tiling, vectorise
    export/             PDF (pdf-lib + fontkit), PSD (ag-psd), PNG, CSV/JSON
    i18n/               Message catalogs (ICU), locale metadata, font map, coverage checks
    brand/              Studio Mirai logo SVGs, seal, colour tokens, print templates
  tests/                Vitest (unit) + Playwright for Electron (e2e) + fake CLIs
  docs/                 ARCHITECTURE.md, decisions (ADR-style), prompt notes
  docs/spec.md          this file
```

**Rule carried from Character Studio:** geometry and anything that prints a number lives in
`packages/core` as pure functions with tests. Every printed mm value comes from one source.

### Process model
```
Renderer (React) ──typed IPC──▶ Main ──▶ utilityProcess: jobs   (spawns codex / claude)
                                    └──▶ utilityProcess: imaging/export
```
- IPC is defined once as a TypeScript contract (`packages/core/ipc.ts`), validated with zod
  at the boundary.
- Job progress is pushed to the renderer (no 3-second polling like Character Studio).

---

## 4. Project format (on disk)

A project is a folder, `MyStory.mrai/`, so it is inspectable, backup-friendly and
git-friendly:

```
MyStory.mrai/
  project.json            id, name, schemaVersion, languages, defaults (paper, materials)
  bible/                  premise.md, characters/*.json, locations/*.json, style.json
  scenes/<sceneId>/
    scene.json            inputs, consent record, version tree
    versions/<vId>.png    every composite/edit result (immutable)
    annotations/<vId>.json
  pages/<pageId>/
    page.json             paper, layout, panels, assignments, stage status
    stages/blue|graphite|ink|tone/<runId>/…   per-stage outputs (immutable runs)
  poses/                  reusable pose library (image + metadata)
  exports/                PDFs, PSDs (generated, can be deleted)
  jobs/<stamp>-<kind>/    prompt.md, inputs/, codex.jsonl|claude.jsonl, status.json, out/
```

- `schemaVersion` + migration functions in `core`; never break old projects.
- Generated images are **append-only**; "current" is a pointer in JSON. Nothing is
  overwritten, so every iteration can be compared or reverted.
- App-level settings (CLI paths, UI language, materials profiles, recent projects) live in the
  OS app-data folder, not in localStorage.

---

## 5. AI providers and the job system

### Provider interface
```ts
interface Provider {
  id: 'codex' | 'claude' | 'fake';
  capabilities: { text: boolean; vision: boolean; imageGen: boolean };
  detect(): Promise<{ ok: boolean; version?: string; path?: string; signedIn?: boolean }>;
  run(job: JobSpec, signal: AbortSignal, onEvent: (e: JobEvent) => void): Promise<JobResult>;
}
```

| Provider | Used for | Invocation (pin exact flags in the adapter; check `--help` at build time) |
|---|---|---|
| **Codex CLI** (ChatGPT sign-in, image gen) | composites, edits, every drawing stage, name thumbnails, character sheets | As Character Studio: `codex exec --json --skip-git-repo-check --sandbox workspace-write -C <jobDir> -o result.md -i <images…> -` with the prompt on stdin. Collect images from `~/.codex/generated_images/<thread_id>/` into `out/raw/`. |
| **Claude CLI** (Claude Code, headless) | planning, script, panel breakdown, critique of a stage vs. the brief, translation drafts, structured JSON | `claude -p` with `--output-format stream-json`, run in the job folder with tools restricted. **No image generation** — Claude plans and judges, Codex draws. |
| **Fake** | tests and offline UI work | Scripted binary that emits JSONL and copies fixture images, as in Character Studio's tests. |

### Job runner
- Queue with per-provider concurrency (default 1 for Codex — quota), cancel, retry,
  "interrupted" state after restart (as Character Studio).
- Every job: `prompt.md`, `inputs/`, raw event log, `status.json`, `result.md`, `out/`.
- Jobs declare **expected outputs**; missing outputs = failed with a readable reason
  (including image-tool refusals, surfaced in the UI).
- Settings screen detects both CLIs, versions and sign-in state, and lets the user override
  paths (`CODEX_BIN`, `CLAUDE_BIN`). Show a quota note before batch runs.

---

## 6. Feature: Scene builder (composite + iterate)

### Inputs
- **Subject**: one or more photos of the person (main + extra angles for likeness).
- **Background** (optional): a photo, or a text description to generate one.
- **Scene notes**: time of day, lens/camera feel, mood, what the subject is doing.

### Flow
1. **Composite** job: Codex places the subject into the background, matching perspective,
   scale, light direction, colour temperature, contact shadows and grain. Output is
   v1 of the scene.
2. **Iterate**: the user writes what to change. Optional **region annotations** drawn on the
   image (box, lasso, pin with note, brush mask), sent as an overlay image plus a numbered
   list in the prompt ("① move her left hand to the railing").
3. **Version tree**: every result is a node (parent, instruction, annotations, job link).
   Branch from any node, side-by-side and swipe compare, star favourites.
4. **Approve** a version → it becomes the scene's reference for pages.

### Local helpers (no quota)
- Person segmentation preview, horizon line / vanishing point overlay, and crop guides
  (rule of thirds, panel aspect ratios) drawn in the app.

### People and consent
- Importing a photo of a real person needs a consent tick: the person is an adult and agreed
  to their likeness being used. Record who (self / other) and when in `scene.json`.
- **Likeness on**: keep the person recognisable; stylise the rendering, not the identity.
  Allow any non-nude depiction the adult subject has agreed to, including sexualised scenes,
  provided the scene does not show explicit sexual activity. Assess the scene as a whole.
- **Likeness off**: use the photo only for pose, build and clothing; draw a fictional face.

---

## 7. Feature: Paper standards

All geometry in millimetres in `core`. Each standard defines the sheet, trim (仕上がり),
bleed (裁ち落とし), basic frame (基本枠 / inner frame) and safe area. **Defaults below are
the common values; the user can measure their own manuscript paper and save a custom
preset** (calibration screen: enter the frame sizes, or print a test sheet and adjust).

| Preset | Sheet | Trim | Bleed | Basic frame | Notes |
|---|---|---|---|---|---|
| **JP B4 manuscript, commercial (投稿用) — default** | 257 × 364 | 220 × 310 | +3 mm | 180 × 270 | Standard pro / contest manuscript paper. |
| JP B4 → B5 doujinshi | 257 × 364 | 182 × 257 | +3 mm | 150 × 220 | Doujinshi printed at B5. |
| JP A4 manuscript | 210 × 297 | 182 × 257 | +3 mm | 150 × 220 | A4 manuscript paper, B5 output. |
| B5 / A5 / B6 tankōbon | per size | per size | +3 mm | derived | Reprint and digest formats. |
| ISO A4 / US Letter plain | 210 × 297 / 216 × 279 | — | — | scaled | For home printing. |
| Webtoon (vertical) | 800 px × n | — | — | — | Later; a different layout engine. |

- Resolution targets: **600 dpi** for monochrome line work, 1200 dpi for tone-heavy work
  (export option), 350 dpi for colour.
- Templates draw crop marks (トンボ), centre marks, trim, bleed and basic frame in non-photo
  blue, plus a Studio Mirai title block (§11).
- **Scaling**: B4 → A4 is ×0.816 (297/364; 210/257 = 0.817 would overflow the height by 0.4 mm),
  or ×0.778 with the default 5 mm printer margin. Export always states its scale on the sheet.

---

## 8. Feature: Page layout

### Visual layout picker
Thumbnail grid of templates, filtered by panel count and mood:
- **Full page / splash** (one panel, basic frame or full bleed).
- **Double-page spread** (見開き).
- **2, 3, 4-tier** standard grids; **5–7 panel** classic manga pages.
- **Yonkoma** (4コマ) strip.
- **Dynamic**: diagonal cuts, inset panel, borderless panel, panel breaking into the bleed.

### Editor
- Panels are polygons in mm, snapped to the basic frame. Drag gutters, split / merge panels,
  set bleed per edge.
- Defaults (editable, stored per project): border line 0.8 mm; gutter between side-by-side
  panels ~2–3 mm; gutter between tiers ~5–7 mm.
- **Reading direction**: right-to-left (Japanese, default) or left-to-right, separate from UI
  language. Panel numbers follow it.
- **Assign** each panel: a crop of the approved scene, a new shot described in text
  (camera: establishing / mid / close-up / extreme close-up, angle), or a pose from the library.
- **Per-panel generation**: each panel is generated at the image tool's full resolution and
  placed into the page, instead of one image squeezed onto a whole page. This keeps detail.

---

## 9. Feature: Stages (blue → graphite → ink)

Each stage is a job that takes the **previous stage** (and the approved scene / panel
references) as input, and outputs **one image per panel**. Every stage has its own iteration
loop (notes + annotations + version tree), the same as scenes.

| Stage | Content | Rendering rules |
|---|---|---|
| **1 · Blue (construction / 下描きアタリ)** | Gesture lines, figure construction (masses, centre line, joints), face guides, perspective grid with horizon and vanishing points, rough props and background blocks, panel-composition arrows. | Codex outputs **black-on-white lines**; the app recolours them locally to non-photo blue. Overlay perspective grid drawn by the app from the scene's VP estimate. |
| **2 · Graphite (clean pencils / 下描き)** | Clean contours, intended line weight, folds, hair flow, background lines; shadow shapes marked: **× marks for solid-black (ベタ) areas**, light diagonal marks or numbers for tone/marker areas. | Grayscale on white, built over stage 1. |
| **3 · Ink (ペン入れ)** | Final lines plus fills, using only owned tools (§10): contours, inner lines, hatching / cross-hatching or tone areas, ベタ, white highlights, effects (speed lines, focus lines 集中線) if enabled. | Pure black/white (or gray marker values if the profile uses markers). Exported as separate layers where possible: lines, ベタ, hatching, tone/markers, white. |
| **4 · Tone & letters (optional)** | Screentone placement with % and line counts, or gray-marker value zones; speech balloons, SFX. | Lettering is text in the app (both languages), never baked into the image. |

### Keeping stages aligned (key technical risk)
Image models redraw rather than trace, so stage 2 may drift from stage 1. Mitigations, in
order:
1. Prompt: same canvas size, same framing, "trace over the input; do not move anything".
2. **Local registration**: after each stage, the app aligns it to the previous one
   (feature matching + affine/ECC in `imaging`) and shows an **onion-skin overlay** and a
   drift score. Above a threshold → auto-retry once, then ask the user.
3. **Back-derive mode** (alternative pipeline): generate the ink first, then derive graphite
   and blue from it (simplify lines, extract construction). Perfect alignment; less
   authentic construction. Offer both; default to forward mode.
4. Local derivations need no quota: non-photo-blue recolour, line thinning, vectorising ink
   lines (potrace) for crisp 1:1 prints.

### Resolution
The image tool's output is far below B4 at 600 dpi (≈ 6070 × 8600 px). Per-panel
generation helps; then **upscale** (pluggable: plain Lanczos by default, optional
Real-ESRGAN anime model via its ncnn binaries for Windows and macOS) and **vectorise** the ink stage.
Blue and graphite only need to be good enough to trace, so ~200 dpi is fine.

---

## 10. Feature: Materials profile (道具)

A profile ("toolset") lists what the user owns. Several can be saved ("desk at home", "travel kit"); one
is active per project. Built-in suggestions are starting points the user copies and edits; roles
(figure, face, background, effects, ベタ, white, blue, pencil) resolve to the best owned tool unless
overridden.

| Category | Examples of entries |
|---|---|
| Construction | non-photo blue pencil / lead (e.g. 0.5 / 0.7 mm), colour pencil |
| Graphite | H / HB / B / 2B, mechanical 0.3 / 0.5, eraser types |
| Dip pens | G-pen, maru pen, saji pen, kabura pen, school pen; ink type |
| Fineliners | sizes owned (0.03 … 0.8, brush tip) |
| Brush / markers | brush pen (hard / soft), black marker (fine / broad) for ベタ |
| Gray markers | brand + exact values owned (e.g. N1, N3, N5, N7) |
| White | white ink, gel pen, correction pen |
| Screentone | none / owned sheets (brand, number, lpi, %, gradients, patterns) |
| Paper & gear | manuscript paper brand and size, copy paper, marker paper, lightbox (yes/no), printer max size |

### What the profile changes
- **Ink prompt**: only describe techniques possible with owned tools.
  - No screentone → values by hatching, cross-hatching, stippling or gray marker.
  - Gray markers owned → value zones limited to the owned values.
  - No brush pen → ベタ filled with marker or G-pen.
  - No lightbox → the PDF adds a "transfer" variant (light blue lines for printing straight
    onto manuscript paper).
- **Tool map page** (exported per page): the ink stage with colour-coded overlays showing
  which tool goes where (e.g. G-pen = figure contours, maru pen = hair and faces,
  0.1 liner = background, brush pen = ベタ, N3 = skin shadow), plus a legend in both languages.
- **Value key**: swatch strip of the tones or marker values used, with their names / numbers.
- **Order of work** checklist per page, derived from the profile (pencil → ink contours →
  ベタ → hatching → white → tone).

---

## 11. Studio Mirai identity and printed templates

### Identity
- Wordmark: **STUDIO MIRAI** with **スタジオ未来** as the Japanese form; a square red seal
  (hanko style) with **未来**. Delivered as SVG in `packages/brand`.
- Tokens: non-photo blue `#7FC8E8` (approx., tune for printers), ink black `#111`, paper
  cream `#F7F3EA`, seal red `#C8312B`. Fonts: Noto Sans JP / Noto Serif JP (CJK), a Latin
  display face for the wordmark; all embedded and subset in PDFs.
- Seal and wordmark live in `packages/brand` (marks.ts, seal.svg, wordmark.svg); PDFs draw them
  with the embedded M PLUS 1p font.

### Templates (all bilingual, all with the studio title block)
- **Manuscript sheet** for each paper preset (frames, crop marks, page number box).
- **Production slate / title block**: project, chapter (話), page, panel, stage, artist, date,
  version, scale.
- **Timesheet (タイムシート / X-sheet)**: the standard Japanese animation layout (6 seconds =
  144 frames at 24 fps per sheet; action, cel columns A–F, camera). Included for the
  future animation / VTuber direction.
- **Character sheet** (turnaround + expressions + outfit notes) and **pose sheet**.
- **Name / storyboard** thumbnail sheet.
- **Decals / stickers / seal**: logo sheet, folder labels, "approved / 承認" stamps.
- Templates are data (`core`) + SVG/PDF renderers (`export`), so they print at any paper size.

---

## 12. Export

### PDF (pdf-lib + fontkit, CJK fonts subset-embedded)
Options in the export dialog:
- **Pages**: which stages (blue / graphite / ink / tone), tool map, value key, order-of-work,
  cover sheet.
- **Arrangement**: one stage per page (for tracing), or all stages side by side (for
  review).
- **Scale**: **1:1 true size** (default), **fit to paper** (e.g. B4 → A4, with the scale
  printed), or **tiled** (B4 onto A4 / Letter with overlap and registration marks for
  taping together).
- **Marks**: crop marks, basic frame, centre marks, page numbers, title block.
- **Labels**: UI language, or bilingual (primary / secondary).
- **Transfer mode**: blue stage only, aligned to the user's calibrated manuscript-paper
  frames, to print directly onto manuscript paper.

### Other exports
- **Layered PSD** (ag-psd) at 600 dpi: one layer per stage and per ink sub-layer, named in
  both languages. This is the first CSP route (§14).
- PNG per stage / per layer; JSON of the page (panels in mm); CSV of production status.

---

## 13. Internationalisation

- **UI**: i18next with ICU message format; catalogs in `packages/i18n/locales/<lang>.json`.
  Ship **en** and **ja** complete; the language menu lists every catalog present.
- **Global toggle** in the title bar; changes UI, templates and default label language at
  once. Locale-aware numbers, dates and units.
- **Any language**: catalogs can be added without code changes. The app can draft a new
  catalog with Claude, marked "machine-drafted, unreviewed" until edited. Layout uses CSS
  logical properties so right-to-left scripts work; a font map picks the right Noto family
  per script for both UI and PDF.
- **Separate settings**: UI language ≠ story / dialogue language ≠ reading direction.
- **Tests**: every key exists in every shipped catalog; no hard-coded UI strings (lint rule).
- Manga terms appear with both forms where useful (e.g. "Solid black · ベタ").

---

## 14. Production planning scaffold (later features, model now)

Data model in `core` from day one, UI built in phases:

```
Project ─ Bible (premise, themes, tone, style guide)
        ├ Characters (profile, sheets, expressions, outfits, Character Studio import)
        ├ Locations / props (boards, reference images)
        ├ Poses (library: image, skeleton JSON later, tags)
        └ Series → Chapter (話) → Page → Panel
             Panel: shot, camera, characters, action, dialogue[], SFX[], stage status
```

- **Planner (Claude)**: premise → chapter outline (起承転結 option) → page breakdown → panel
  script (structured JSON matching the schema, validated with zod).
- **Name / storyboard (Codex)**: rough thumbnails per page from the panel script.
- **Character sheets (Codex)**: turnaround, expression sheet, outfit sheet, reusing Character
  Studio's measured body sheets and prompt rules where available.
- **Pose library**: Character Studio's 18 presets as a seed; poses saved from any panel.
- **Board**: kanban per chapter (page × stage), deadlines, progress per page.

### Clip Studio Paint integration (research, do not promise yet)
1. **Now**: layered PSD export → open in CSP → the user sets the blue layer as a draft layer and
   traces. Re-import a saved PSD/PNG to compare with the plan (round trip).
2. **Investigate later**: CSP's official plug-in SDK (believed to be filter-only), the
   `.clip` file format (unofficial, community reverse-engineered), CSP story/multi-page
   import, and a watched-folder workflow. Record findings as an ADR before building
   anything.

### Character Studio integration
- Import a Character Studio JSON spec / sheet PNGs / saved model as a character.
- Later: share `packages/core` pieces (PDF, poses, prompt rules) or merge the apps.

---

## 15. Roadmap

Each milestone ends with working, tested software.

| # | Milestone | Done when |
|---|---|---|
| M0 | **Skeleton** — monorepo, Electron + React, typed IPC, project open/save, settings, EN/JA i18n, job runner with the fake provider, CLI detection | A project opens, a fake job runs with live progress, language toggle switches everything |
| M1 | **Scene builder** — import, consent, composite job, edit loop, annotations, version tree, compare, approve | A real photo + background composite and 3 iterations work end to end |
| M2 | **Paper & layout** — presets, calibration, layout picker, panel editor, reading direction, panel assignment | A B4 page with 5 panels prints at true size with correct frames |
| M3 | **Stages** — blue / graphite / ink jobs, materials profile, alignment + onion skin, local recolour, per-stage iteration | One page goes through all 3 stages with drift under threshold |
| M4 | **Export** — PDF (1:1, fit, tiled, transfer), tool map, value key, layered PSD | PDF opens correctly in Preview/Acrobat; PSD opens in CSP with named layers |
| M5 | **Studio Mirai identity** — logo, seal, all templates (slate, timesheet, character sheet, name sheet, decals) | Every template prints bilingual at every paper preset |
| M6 | **Planning scaffold** — bible, characters, poses, chapter/page/panel model, Claude planner, name thumbnails, board | A premise becomes a paneled chapter plan with name thumbnails |
| M7 | **Integrations** — Character Studio import, CSP research ADR | — |
| M8 | **Packaging** — signed and notarised macOS build (dmg), signed Windows installer, auto-update | Installers on both platforms |

---

## 16. Testing

- **Unit (Vitest)**: paper geometry, layout maths, scaling and tiling, prompt builders per
  stage × materials profile, schema migrations, i18n coverage.
- **Job tests**: fake `codex` and `claude` binaries (as in Character Studio) for success,
  refusal, timeout, cancel and missing outputs.
- **Imaging**: alignment on synthetic shifted images; recolour; tiling overlap.
- **Export**: PDF structure, page sizes in points exactly equal to the mm spec, fonts
  embedded, CJK text extractable; PSD layer names and sizes.
- **E2E (Playwright for Electron)**: open project → composite (fake) → layout → stages
  (fake) → export.
- **Both platforms**: the test suite runs on Windows and macOS (paths with spaces and
  non-ASCII characters, CLI shims, font embedding).
- **Golden prints**: a 1:1 PDF of each preset kept as a reference, checked by a ruler once by
  hand and then by snapshot.

---

## 17. Risks

| Risk | Mitigation |
|---|---|
| Stage drift (redraws instead of traces) | §9: registration, onion skin, retry, back-derive mode |
| Low generation resolution | Per-panel generation, upscale, vectorised ink |
| Image tool refuses some real-person edits | Show the refusal; offer likeness-off; keep job logs |
| Quota cost (many Codex passes per page) | Local derivations where possible, batch preview before run, concurrency 1, cache inputs |
| CLI flags change between versions | One adapter per provider, flags pinned, version checked at startup, fake-binary tests |
| CSP has no usable API | PSD round trip first; research before promising more |
| Manuscript paper sizes differ by brand | Calibration screen and custom presets |

---

## 18. Open questions for the user

1. **Exact materials inventory**: which pens, nib types, liner sizes, marker brand and gray
   values, screentone numbers (if any)? This seeds the default profile.
2. Which **manuscript paper** do you own (brand, commercial / doujin, B4 / A4)?
3. **Printer**: biggest size it prints (A4? A3? B4)? Decides whether tiling is the default.
4. Do you want lettering (balloons and SFX) in v1, or in a later milestone?
5. React OK, or do you prefer another UI framework?
6. Should the logo be designed in-app (generated options), or will you supply one?
7. Single project at a time, or several open in tabs?

---

## 19. Reuse from Character Studio (`../character-studio/`)

| Piece | Where | How to reuse |
|---|---|---|
| Codex job bridge | `server/codexBridge.mjs` | Port into `packages/jobs` as the Codex provider; keep job-folder layout, states, raw-image collection |
| Fake codex tests | `tests/bridge.test.mjs` | Same pattern for codex and claude |
| PDF writer | `src/engine/pdf.ts` | Reference only; use pdf-lib for CJK fonts and multi-page |
| Sheet layout | `src/engine/sheet.ts` | Pattern for page-as-draw-commands; mm helpers |
| Prompt rules | `src/engine/prompt.ts` | Adult-only, likeness on/off, consent; manga 3-stage prompt was prototyped here |
| Poses | `src/engine/poses.ts` | Seed the pose library |
| Model pipeline | `server/modelPipeline.mjs` | Later, for building characters from photo sets (replace Apple Vision with MediaPipe) |
