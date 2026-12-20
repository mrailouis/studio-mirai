# studio mirai · スタジオ未来

Desktop app for making manga pages by hand, with Codex doing the reference work. Photos go in, get
composited into a scene, then the scene gets cut into panels on real manuscript paper and printed
as blue line / pencil / ink sheets to draw over.

Electron + React + TypeScript. English and Japanese UI.

## Status

- [x] M0 project files, settings, job runner, EN/JA
- [x] M1 scene builder (composite, edits, version tree, compare, approve)
- [x] M2 paper presets, page layouts, panel editor, true-size and scaled PDF print, calibration
- [ ] M3 blue / graphite / ink stages
- [ ] M4 export (tiled PDF, PSD for Clip Studio)
- [ ] M5 printed templates (slates, timesheets, character sheets)

Full plan in [docs/spec.md](docs/spec.md).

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

## Projects

A project is a `.mrai` folder: `project.json`, `scenes/`, `pages/`, `jobs/`, `exports/`. Generated
images are never overwritten; every edit is a new version.

## Credits

Subject cutout uses U²-Net (small), Apache 2.0, see `packages/imaging/models/`.

## License

BSD 3-Clause.
