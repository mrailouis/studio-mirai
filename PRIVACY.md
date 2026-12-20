# Studio Mirai · Privacy Policy

Version 1 · 20 December 2026

Short version: Studio Mirai keeps your work on your computer, has no account, no server, no
analytics and no tracking. Data only leaves your computer when you use a feature that calls a
third-party service, and then it goes straight from your computer to that service.

## What stays on your computer

- Projects (`.mrai` folders): photos you import, scenes, pages, drawings, plans, chat history with
  the editor, reviews, exports and job logs.
- App settings: language, printer settings, toolsets, screen calibration and recent projects, in
  the app's data folder.
- We (mrailouis) receive none of this. The app has no telemetry.

## What is sent to third parties, and when

| Feature | Service | What is sent |
|---|---|---|
| Scene composites, drawing stages, name sketches, reference sheets | OpenAI Codex (your Codex CLI sign-in) | The prompt, and the images attached to that job (for example your photo and background) |
| Editor chat, 企画書, settings, route, plot / name / page reviews, tone suggestions, chapter plans | Anthropic Claude (your Claude Code CLI sign-in) | The prompt, project text (premise, cast, plans), and for image reviews a copy of the image |
| Editor web search | Through Claude's web search and fetch tools | Search queries derived from your idea |
| Market scan | AniList public API | Genre and tag names and title searches (no account, no personal data) |
| Updates | GitHub (release feed) | A request for the latest release |

Those services process data under their own terms and privacy policies, which you agreed to when
you signed in to them. Check them before sending photos of real people or unpublished work.

## Photos of people

Only import photos of yourself or of adults who agreed to it. Personal details visible in a photo
(ID cards, addresses, screens) are sent along with it: cover them before importing.

## Your control

- Delete a project by deleting its `.mrai` folder.
- Remove settings by deleting the app's data folder (macOS: `~/Library/Application
  Support/Studio Mirai`; Windows: `%APPDATA%\Studio Mirai`).
- Don't use the AI or web features if you don't want data sent to those services; layout, paper,
  printing, templates, clean-up, screentone, lettering and exports work offline.

## Children

The app is not intended for children under 13.

## Changes and contact

We may update this policy; the app shows its version. Questions: open an issue at
https://github.com/mrailouis/studio-mirai.
