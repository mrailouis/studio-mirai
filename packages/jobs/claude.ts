import { spawn } from "node:child_process";
import { createWriteStream } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { detect } from "./detect.ts";
import type { Task } from "./runner";
/**
 * Claude CLI, headless: prompt on stdin, structured JSON back (--json-schema), no tools,
 * no MCP, no settings, nothing persisted. Writes out/result.json.
 */
export async function structured(
  task: Task,
  override: string,
  prompt: string,
  schema: object,
) {
  const { dir, signal } = task;
  await writeFile(join(dir, "prompt.md"), prompt);
  await writeFile(join(dir, "schema.json"), JSON.stringify(schema));
  const { path: bin } = await detect("claude", override);
  if (!bin) throw Error("Claude executable unavailable");
  const args = [
    "-p",
    "--output-format",
    "json",
    "--json-schema",
    JSON.stringify(schema),
    "--tools",
    "",
    "--no-session-persistence",
    "--setting-sources",
    "",
    "--strict-mcp-config",
  ];
  const shim = process.platform === "win32" && /\.cmd$/i.test(bin);
  if (shim) throw Error("Run the Claude CLI from its .exe on Windows");
  const child = spawn(bin, args, {
    cwd: dir,
    windowsHide: true,
    stdio: ["pipe", "pipe", "pipe"],
    signal,
  });
  const out: Buffer[] = [];
  child.stdout.on("data", (b) => out.push(b));
  child.stderr.pipe(createWriteStream(join(dir, "stderr.log")));
  child.stdin.on("error", () => {});
  const exit = new Promise<number | null>((resolve, reject) => {
    child.once("error", reject);
    child.once("close", resolve);
  });
  child.stdin.end(prompt);
  await task.report(20);
  const code = await exit;
  signal.throwIfAborted();
  const raw = Buffer.concat(out).toString("utf8");
  await writeFile(join(dir, "claude.json"), raw);
  let result: {
    is_error?: boolean;
    result?: string;
    structured_output?: unknown;
    total_cost_usd?: number;
  };
  try {
    result = JSON.parse(raw);
  } catch {
    throw Error(
      (await readFile(join(dir, "stderr.log"), "utf8").catch(() => ""))
        .trim()
        .slice(-800) || "Claude exited with code " + code + " and no JSON",
    );
  }
  if (code !== 0 || result.is_error || result.structured_output === undefined)
    throw Error(
      String(result.result || "Claude returned no structured result").slice(
        0,
        1000,
      ),
    );
  await writeFile(
    join(dir, "out", "result.json"),
    JSON.stringify(result.structured_output, null, 2),
  );
  await task.report(90);
  return {
    value: result.structured_output,
    cost: result.total_cost_usd ?? null,
  };
}
