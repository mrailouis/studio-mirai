import { spawn } from "node:child_process";
import { createWriteStream } from "node:fs";
import { createInterface } from "node:readline";
import { readFile, writeFile, access } from "node:fs/promises";
import { join } from "node:path";
import { detect } from "./detect.ts";
import { runClaude } from "./claude.ts";

type Options = Parameters<typeof runClaude>[0];
/** Codex planning uses a fresh, read-only session; conversation context is supplied explicitly. */
export async function runCodexPlanner(
  o: Options,
): Promise<Awaited<ReturnType<typeof runClaude>>> {
  const { dir, signal } = o.task;
  const { path } = await detect("codex", o.override);
  if (!path) throw Error("Codex executable unavailable");
  if (process.platform === "win32" && /\.cmd$/i.test(path))
    throw Error("Run the Codex CLI from its executable on Windows");
  const prompt = [o.system, o.prompt].filter(Boolean).join("\n\n");
  await writeFile(join(dir, "prompt.md"), prompt);
  if (o.schema)
    await writeFile(join(dir, "schema.json"), JSON.stringify(o.schema));
  const attachments: string[] = [];
  if (o.tools?.includes("Read"))
    for (const file of ["name.png", "page.png", "regions.png"]) {
      if (
        await access(join(dir, file)).then(
          () => true,
          () => false,
        )
      )
        attachments.push(file);
    }
  const args = [
    ...(o.tools?.includes("WebSearch") ? ["--search"] : []),
    "exec",
    "--json",
    "--ephemeral",
    "--skip-git-repo-check",
    "--sandbox",
    "read-only",
    "-o",
    "result.md",
    ...(o.schema ? ["--output-schema", "schema.json"] : []),
    ...attachments.flatMap((file) => ["-i", file]),
    "--",
    "-",
  ];
  const child = spawn(path, args, {
    cwd: dir,
    windowsHide: true,
    stdio: ["pipe", "pipe", "pipe"],
    signal,
  });
  child.stdout.pipe(createWriteStream(join(dir, "codex.jsonl")));
  let failure = "";
  createInterface({ input: child.stdout }).on("line", (line) => {
    try {
      const event = JSON.parse(line);
      if (event.type === "error" || event.type === "turn.failed")
        failure = String(event.message || event.error?.message || "");
    } catch {
      /* Ignore malformed event lines. */
    }
  });
  child.stderr.pipe(createWriteStream(join(dir, "stderr.log")));
  child.stdin.on("error", () => {});
  const done = new Promise<number | null>((resolve, reject) => {
    child.once("error", reject);
    child.once("close", resolve);
  });
  child.stdin.end(prompt);
  await o.task.report(10);
  const code = await done;
  signal.throwIfAborted();
  const result = await readFile(join(dir, "result.md"), "utf8").catch(() => "");
  if (code !== 0 || !result.trim())
    throw Error(
      failure ||
        (await readFile(join(dir, "stderr.log"), "utf8").catch(() => ""))
          .trim()
          .slice(-1200) ||
        `Codex exited with code ${code}`,
    );
  o.onText?.(result);
  return {
    text: result,
    structured: o.schema ? JSON.parse(result) : undefined,
    session: "codex:transcript",
    cost: null,
  };
}
export const plannerFor = (provider: "claude" | "codex") =>
  provider === "codex" ? runCodexPlanner : runClaude;
