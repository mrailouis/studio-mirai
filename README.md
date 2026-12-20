# studio mirai · スタジオ未来

Desktop app for making manga pages by hand, with Codex doing the reference work. Photos go in, get
composited into a scene, then the scene gets cut into panels on real manuscript paper and printed
as blue line / pencil / ink sheets to draw over.

Electron + React + TypeScript. English and Japanese UI.

## Status

- [x] M0 project files, settings, job runner, EN/JA
- [x] M1 scene builder (composite, edits, version tree, compare, approve)
- [x] M2 paper presets, page layouts, panel editor, true-size and scaled PDF print, calibration
- [x] M3 toolsets, blue / pencil / ink stages, alignment, real-size view, stage printing
- [x] M4 export: tiled true-size PDF, tool map + value key, layered PSD, Japanese text in PDFs
- [x] M5 studio identity and printed templates
- [x] M6 story planning: bible, cast, poses, Claude chapter planner, name thumbnails, board
- [x] M7 editor agent: concept chat with live market search, 企画書 with scores and ranked risks, reference library
- [x] M8 settings and cast: editor conversation, drafted world + cast with critique, character details, AI reference sheets
- [x] M9 route research, plot and name reviews, ネームOK gate
- [x] M10 hand-drawn round trip: scan/export import, clean-up to 600 dpi 1-bit, page reviews, provenance record
- [x] M11 screentone on your drawing: regions, editor suggestions, native CLIP STUDIO tone layers (.clip), PSD, printed dots
- [x] M12 lettering (写植), preflight, contest submission package
- [x] M13 installers: macOS dmg and Windows installer via electron-builder, CI on macOS / Windows / Linux, updates from GitHub releases

Full plan in [docs/spec.md](docs/spec.md).

## Studio

Planning opens on the Studio: one conversation with your editor from the first idea to rough
storyboards of every page. The editor drafts the pitch, world, cast, art style, target, plot and
storyboards through actions (buttons under its replies), keeps the documents, and says when to
move on or go back. With **Autopilot** on, it runs the actions and moves through the steps by
itself, stopping only for decisions that are yours; **Ask before drawing images** keeps image
generation behind a click. The step rail shows where the project is; the side panel shows what the
current step has produced.

## Pre-production guide

Planning opens on a step-by-step guide. Each step explains what happens, has the one or two buttons
that do it, and a checklist; **Proceed** carries the step's draft into the project and moves on.
Going back never deletes anything.

1. **Concept**: talk the idea through with the editor, then draft the 企画書 (pitch).
2. **World, cast and art style**: the editor drafts the world, every character and an art style,
   with a critique; edit anything in the bible.
3. **Target magazine**: research contests and magazines, aim for one.
4. **Character sheets**: a reference sheet for every character, in the art style.
5. **Plot**: plan the chapter at the target's page count, then a plot review.
6. **Storyboards**: every page gets a blue rough, then a pencil rough drawn over it.
7. **Board**: every page tracked, ready for re-storyboarding, final changes and inking.

Claude or Codex can plan any step; switching keeps every conversation, because conversations
and documents belong to the project and both models read them.

## Documents

Each project has a document browser (Planning → Documents) and a `docs/` folder: the pitch,
world, each character, art style, target, chapters with every page script, market references and
conversations are written as Markdown after every step. Notes you write there, and notes the
editor files when asked to write something down, are read by the editor and the planner.

## Art style

Each project has an art style in **Planning → Bible and cast**: detail (simple weekly, standard
monthly, detailed seinen), faces, backgrounds, line (bold, varied G-pen, scratchy, fine), solid
blacks and free notes. Pencils and ink follow it on every page; blue lines stay loose
construction. After the blue stage, the photo reference still decides what things are (garments,
patterns, which objects are black) while the previous stage decides where they are.

## Installers

```sh
npm run dist:mac        # release/Studio Mirai-<version>-arm64.dmg
npm run dist:win        # Windows NSIS installer (build on Windows)
node tests/packaged.mjs "release/mac-arm64/Studio Mirai.app/Contents/MacOS/Studio Mirai"
```

Builds are unsigned unless signing secrets are set (`CSC_LINK`, `CSC_KEY_PASSWORD`, and for
notarisation `APPLE_ID`, `APPLE_APP_SPECIFIC_PASSWORD`, `APPLE_TEAM_ID`). Pushing a `v*` tag runs
the release workflow, which builds both installers and attaches them to a draft GitHub release;
the app checks that release feed for updates (macOS needs a signed build for that). An unsigned
macOS build opens with right-click → Open the first time.

## Running

Node 24.

```sh
npm ci
npm start          # build and open the app
npm run dev        # browser preview on 127.0.0.1:5184
npm test           # unit tests
npm run e2e        # electron tests
```

Generation needs the `codex` CLI signed in. Everything else (layout, cutouts, PDFs) runs locally.

## Paper and printing

Pages default to B4 commercial manuscript (257 × 364 sheet, 220 × 310 trim, 180 × 270 basic
frame, 3 mm bleed). Doujin, A4, B5 and book sizes are there too, and you can measure your own
paper and save it as a preset.

Most home printers can't take B4, so the main print button scales the page onto the printer's
paper (A4 by default, Letter or Legal in settings) and writes the scale on the sheet. True size is
there for when you can print B4. Print the calibration sheet once and enter what the 100 mm ruler
actually measures to correct for printer drift.

## Route, reviews and your own pages

- **Route** researches real contests, newcomer awards and web magazines (page rules, deadlines,
  requirements, official links; anything unconfirmed is flagged) and you aim for one. The chapter
  planner then defaults to its page count.
- **Review plot** and **Review name** are editor reviews with scores, ranked issues pinned to pages
  and panels, and a verdict. For a name sketch, Claude reads the image itself.
- **ネームOK**: pages laid out from a chapter can't be drawn until you approve their name.
- **Your drawing** (page editor): import a scan of your paper page or an export from Clip Studio /
  Photoshop. It's cleaned locally: non-photo blue dropped, deskewed, lined up with the panel
  borders, thresholded to 600 dpi 1-bit. The original is kept, so you can re-clean with other
  settings. **Review page** has the editor look at your finished page. Once your drawing is in,
  PSD exports carry it as "手描き Your drawing" and keep AI stages only as hidden reference layers,
  and **Provenance record** writes a JSON of what is yours and what was AI reference.

**Screentone** (page editor, once your drawing is in): **Find regions** detects the closed areas of
your line art inside the panels (with a gap-closing control for lines that don't quite meet).
Click a region or let **Suggest tones** (the editor reads the numbered overlay) propose one, using
your toolset's tone sheets. Then:

- **CLIP STUDIO file (.clip)**: Studio Mirai writes a PSD, has CLIP STUDIO PAINT save it as .clip
  (it opens for a moment; macOS, needs Accessibility permission once) and turns each tone value's
  layer into a native, editable CSP tone layer (density from the layer, your lpi and angle).
- **Layered PSD with tone layers**: the same layers, for Photoshop or a manual CSP round trip.
- **Print toned page**: real dots at your lpi under your ink, 1-bit, true size / fitted / tiled.

How the .clip patch works is written up in `docs/research/clip-format.md`.

**Lettering** (page editor): **Letter from the plan** places speech, thought, narration and sound
effects from the chapter's dialogue, Japanese set vertically (縦書き, with 禁則 and vertical
punctuation) and English horizontally; drag balloons on the page, edit text, size and tails.

**Preflight** (Chapters) lists what an editor or printer would bounce: missing art, unapproved
names, missing or overflowing lettering, ink beyond the bleed, a page count outside the target's
rule, a near or past deadline, and AI rules mentioned by the target. **Build submission package**
writes finished pages (your drawing + tone dots + lettering, 600 dpi 1-bit), a true-size PDF, a
写植指定 sheet, an entry sheet to complete yourself, the preflight report and the provenance
record, zipped under exports/.

Some contests ban generative AI at any stage, including name and layout. Check each contest's
rules: the provenance record documents the workflow, it doesn't make it eligible.

## Toolsets and stages

**Toolsets** is where you say what you draw with: pens and nibs, liners, brush pens, greys,
tone, paper, lightbox, or a digital setup. Start from one of the suggested sets (classic dip
pen, fineliner starter, liners + greys, brush and ink, hybrid, full digital) and edit it. The
app picks which tool does what (figures, faces, backgrounds, blacks, highlights), and you can
override any of them. It can also list what's worth buying. The ink stage only asks for what your
tools can do, e.g. hatching instead of tone if you don't own any.

Each panel then goes blue lines → pencils → ink. Every stage is drawn over the one before it, then
lined up locally with a drift score and an onion skin. If it drifts too far it retries once.
There's also an "ink first" mode that works out the pencils and blue lines from the finished ink,
so they line up exactly. Pins and notes let you ask for edits; every version is kept.

**Show on page** puts any stage into the panels. **Real size** shows the page at its physical
size on screen (calibrate once with a bank card). **Print** does frames, blue, pencils, ink or a
light-blue transfer sheet you can ink straight over without a lightbox, either fitted to your
printer's paper or at true size. Digital screentone is planned for later.

## Export

- **True size, tiled**: B4 at 1:1 split across your printer's sheets (two landscape A4s) with
  registration crosses in the overlap and a dashed trim line. Trim, line up the crosses, tape.
- **Tool map + value key**: the ink coloured by which tool should do it (solid blacks, bold
  contours, faces/hair/fine detail, background), worked out from stroke width and figure vs
  background. A second page lists your tools, a value key (greys, tone samples or hatching
  densities) and the order of work, in English and Japanese.
- **Layered PSD** at 300, 350 or 600 dpi with real physical size set. Layers: paper, blue lines,
  pencils, ink (black on transparent), an empty tone layer, panel borders, guides. Opens in Clip
  Studio Paint (it reads it as B4) and Photoshop.

## Editor (企画)

The **Editor** tab is a conversation with an AI manga editor (the Claude CLI, allowed only web
search). Tell it what you want to make; it asks questions, searches the current market, names
existing manga that are close, and is deliberately blunt: a line on what works, then most of the
reply on what could fail, ranked fatal / major / minor, each with a fix. It's aimed at commercial
magazine and contest submission.

**Draft 企画書** turns the conversation into a pitch: logline, format, demographic, target
magazines and contests with page counts, close titles, ranked risks, strengths and 1–10 scores
(5 is an average submission), with a verdict. **Scan the market** fills a reference library of
similar published manga from AniList (metadata only, no pages). **Use this 企画書** copies the
premise, themes and tone into the story bible.

## Settings and cast (設定)

**Bible and cast** opens with a second editor conversation for the world and characters. **Draft
world + cast** returns a setting, era, world rules, locations, props and a full cast (role, age,
height, want vs need, flaw, arc, voice with 一人称, look, silhouette, relationships), plus the
editor's critique of it: duplicate roles, flawless leads, look-alike silhouettes, rules that kill
tension, anything too close to an existing manga. **Use this world and cast** merges it into the
bible without overwriting what you wrote. **Reference sheet · Codex** draws a turnaround and six
expressions per character, as reference to redraw, never as final art.

## Story and planning

Write a premise, a cast (with how each character looks) and a style guide, then **Plan with
Claude**: the Claude CLI turns it into a chapter with 起承転結 (or three-act) beats, pages and
panels: shot size, angle, who's in it, the action, dialogue and sound effects. The result is
checked against a schema before it's saved. Edit any page's script afterwards.

Every planned page gets a free name thumbnail (frames, shot notes, speech balloons), and
**Name sketch · Codex** draws a rough storyboard over the page's panel layout. **Lay out** turns
planned pages into real layout pages with each panel's shot (and the cast's looks) filled in, ready
for blue lines. The pose library starts with 18 presets; pose descriptions go into the drawing
prompts. The **Board** shows every page by stage, from planned to done, with due dates.

Planning needs the `claude` CLI signed in; it runs with no tools and nothing saved between runs.

## Templates

**Templates** prints studio paperwork with the STUDIO MIRAI wordmark and 未来 seal, labelled in
Japanese and English, on any paper preset (true size, fitted or tiled):

- manuscript sheet with crop marks, title fields and a ノンブル box
- production slate (project, chapter, page, panel, stage ticks, artist, date, version, scale)
- timesheet: 6 seconds / 144 frames at 24 fps, action, cels A–F and camera columns
- character sheet (5-view turnaround with head-height guides, expressions, outfit notes)
- pose sheet, name (storyboard) sheet with right-to-left spreads
- decals: wordmarks, seals, 承認 / 要修正 / 完成 stamps and folder labels

The logo and seal are also in `packages/brand/` as SVG.

## Projects

A project is a `.mrai` folder: `project.json`, `scenes/`, `pages/`, `jobs/`, `exports/`. Generated
images are never overwritten; every edit is a new version.

## Credits

Subject cutout uses U²-Net (small), Apache 2.0, see `packages/imaging/models/`. PDF labels use
M PLUS 1p by The M+ Project Authors, SIL Open Font License 1.1, see `packages/export/fonts/`.

## License

BSD 3-Clause.
