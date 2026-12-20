import { spawn } from "node:child_process";
import { createWriteStream } from "node:fs";
import { readFile, readdir, lstat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { homedir } from "node:os";
import { createInterface } from "node:readline";
import sharp from "sharp";
import { detect } from "./detect.ts";
import type { Task } from "./runner";
/** Model for Codex image jobs; empty strings fall back to the user's Codex defaults. */
export const imageModel = { model: "gpt-6.2-sol", effort: "low" };
export async function render(
  task: Task,
  override: string,
  prompt: string,
  attachments: string[],
) {
  const { dir, signal } = task;
  await writeFile(join(dir, "prompt.md"), prompt);
  const { path: bin } = await detect("codex", override);
  if (!bin) throw Error("Codex executable unavailable");
  const args = [
    "exec",
    // image jobs only need the model to call the image tool: a fast model at low effort
    ...(imageModel.model ? ["-m", imageModel.model] : []),
    ...(imageModel.effort
      ? ["-c", `model_reasoning_effort="${imageModel.effort}"`]
      : []),
    "--json",
    "--skip-git-repo-check",
    "--sandbox",
    "workspace-write",
    "-o",
    "result.md",
    ...attachments.flatMap((f) => ["-i", f]),
    // -i takes several values; end option parsing so "-" stays the stdin prompt.
    "--",
    "-",
  ];
  const shim = process.platform === "win32" && /\.cmd$/i.test(bin);
  if (shim && /[%!^"&|<>\r\n]/.test(bin))
    throw Error("Unsupported executable path");
  const child = spawn(
    shim ? "cmd.exe" : bin,
    shim ? ["/d", "/s", "/c", '""' + bin + '" ' + args.join(" ") + '"'] : args,
    {
      cwd: dir,
      windowsHide: true,
      windowsVerbatimArguments: shim,
      stdio: ["pipe", "pipe", "pipe"],
      signal,
    },
  );
  const log = createWriteStream(join(dir, "codex.jsonl"));
  const err = createWriteStream(join(dir, "stderr.log"));
  child.stdout.pipe(log);
  child.stderr.pipe(err);
  child.stdin.on("error", () => {});
  let thread = "",
    detail = "";
  createInterface({ input: child.stdout }).on("line", (line) => {
    try {
      const e = JSON.parse(line);
      if (e.type === "thread.started" && /^[a-f0-9-]{36}$/i.test(e.thread_id))
        thread = e.thread_id;
      if (e.type === "error" || e.type === "turn.failed")
        detail = String(e.message || e.error?.message || "");
    } catch {}
  });
  const exit = new Promise<number | null>((resolve, reject) => {
    child.once("error", reject);
    child.once("close", resolve);
  });
  child.stdin.end(prompt);
  const code = await exit;
  signal.throwIfAborted();
  if (code !== 0)
    throw Error(
      detail ||
        (await readFile(join(dir, "stderr.log"), "utf8")).trim().slice(-800) ||
        "Codex exited with code " + code,
    );
  await task.report(85);
  const candidates = [join(dir, "out", "generated.png")];
  if (thread) {
    const root = join(
      process.env.CODEX_HOME || join(homedir(), ".codex"),
      "generated_images",
      thread,
    );
    for (const f of (await readdir(root).catch(() => [])).sort().reverse())
      if (/\.(png|webp|jpe?g)$/i.test(f)) candidates.push(join(root, f));
  }
  for (const path of candidates) {
    if (!(await lstat(path).catch(() => null))?.isFile()) continue;
    await sharp(path, { limitInputPixels: 64e6 })
      .rotate()
      .png()
      .toFile(join(dir, "out", "image.png"));
    return;
  }
  throw Error(
    detail ||
      (await readFile(join(dir, "result.md"), "utf8").catch(() => "")).slice(
        0,
        1000,
      ) ||
      "Codex returned no image",
  );
}
