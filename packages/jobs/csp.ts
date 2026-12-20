import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { lstat, readdir } from "node:fs/promises";
import { join, dirname, basename } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
// Let CLIP STUDIO PAINT itself turn a PSD into a .clip (macOS: open + Save As through the
// accessibility API; the app needs Accessibility permission in System Settings).
const run = promisify(execFile);
export async function findCsp() {
  if (process.platform !== "darwin") return null;
  const roots = ["/Applications"];
  for (const r of roots) {
    const entries = await readdir(r).catch(() => [] as string[]);
    for (const e of entries.filter((x) => /CLIP STUDIO/i.test(x))) {
      for (const p of [
        join(r, e),
        join(r, e, "App", "CLIP STUDIO PAINT.app"),
      ]) {
        if (
          p.endsWith("CLIP STUDIO PAINT.app") &&
          (await lstat(p).catch(() => null))
        )
          return p;
      }
    }
  }
  return null;
}
const esc = (s: string) => s.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
/** Open `psd` in CSP and save it as `clip` (same folder); resolves when the .clip exists. */
export async function convertToClip(
  psd: string,
  clip: string,
  signal?: AbortSignal,
) {
  const app = await findCsp();
  if (!app) throw Error("CLIP STUDIO PAINT not found (macOS only)");
  if (dirname(psd) !== dirname(clip)) throw Error("Save next to the PSD");
  await run("open", ["-a", app, psd]);
  const title = basename(psd);
  // wait for the document window
  for (let i = 0; i < 60; i++) {
    signal?.throwIfAborted();
    const { stdout } = await run("osascript", [
      "-e",
      'tell application "System Events" to tell process "CLIP STUDIO PAINT" to get name of every window',
    ]).catch(() => ({ stdout: "" }));
    if (stdout.includes(title.replace(/\.psd$/i, ""))) break;
    await delay(1000);
  }
  await delay(1500);
  const script = `
tell application "CLIP STUDIO PAINT" to activate
delay 0.5
tell application "System Events" to tell process "CLIP STUDIO PAINT"
  click menu item "Save As..." of menu 1 of menu bar item "File" of menu bar 1
  delay 2
  set p to pop up button "File Type:" of splitter group 1 of window "Save as"
  click p
  delay 0.8
  click menu item "CLIP STUDIO FORMAT" of menu 1 of p
  delay 0.8
  set value of text field 1 of splitter group 1 of window "Save as" to "${esc(basename(clip))}"
  delay 0.5
  keystroke "g" using {command down, shift down}
  delay 1
  keystroke "${esc(dirname(clip))}"
  delay 0.8
  keystroke return
  delay 1.2
  keystroke return
end tell`;
  try {
    await run("osascript", ["-e", script], { timeout: 60000 });
  } catch (e) {
    const msg = String((e as { stderr?: string }).stderr ?? e);
    if (/not allowed|assistive|1002|-25211/i.test(msg))
      throw Error(
        "Allow Studio Mirai in System Settings → Privacy & Security → Accessibility to drive CLIP STUDIO PAINT",
      );
    throw Error("CLIP STUDIO PAINT automation failed: " + msg.slice(0, 300));
  }
  for (let i = 0; i < 60; i++) {
    signal?.throwIfAborted();
    if ((await lstat(clip).catch(() => null))?.size) break;
    await delay(1000);
  }
  if (!(await lstat(clip).catch(() => null))?.size)
    throw Error("CLIP STUDIO PAINT didn't save the .clip");
  await delay(1000);
  // close the document we opened
  await run("osascript", [
    "-e",
    'tell application "System Events" to tell process "CLIP STUDIO PAINT" to click menu item "Close" of menu 1 of menu bar item "File" of menu bar 1',
  ]).catch(() => {});
}
