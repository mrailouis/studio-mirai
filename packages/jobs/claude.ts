import { spawn } from "node:child_process";
import { createWriteStream } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { detect } from "./detect.ts";
import type { Task } from "./runner";
type Run = {
  task: Task;
  override: string;
  prompt: string;
  // JSON schema for a structured result
  schema?: object;
  // built-in tools to allow, e.g. ["WebSearch", "WebFetch"]; none by default
  tools?: string[];
  system?: string;
  resume?: string | null;
  // keep the session so a chat can resume it
  persist?: boolean;
  onText?: (text: string) => void;
};
/**
 * Claude CLI, headless. Prompt on stdin; stream-json events parsed for text deltas; the final
 * result event gives the text, structured output, session and cost. No MCP servers, no
 * settings files, only the tools named.
 */
export async function runClaude(o: Run) {
  const { dir, signal } = o.task;
  await writeFile(
    join(dir, "prompt.md"),
    (o.system ? "<!-- system -->\n" + o.system + "\n\n<!-- user -->\n" : "") +
      o.prompt,
  );
  const { path: bin } = await detect("claude", o.override);
  if (!bin) throw Error("Claude executable unavailable");
  if (process.platform === "win32" && /\.cmd$/i.test(bin))
    throw Error("Run the Claude CLI from its .exe on Windows");
  const tools = o.tools ?? [];
  const args = [
    "-p",
    "--output-format",
    "stream-json",
    "--verbose",
    "--include-partial-messages",
    "--tools",
    tools.join(","),
    ...(tools.length ? ["--allowedTools", tools.join(" ")] : []),
    "--setting-sources",
    "",
    "--strict-mcp-config",
    ...(o.persist ? [] : ["--no-session-persistence"]),
    ...(o.resume ? ["--resume", o.resume] : []),
    ...(o.system ? ["--append-system-prompt", o.system] : []),
    ...(o.schema ? ["--json-schema", JSON.stringify(o.schema)] : []),
  ];
  if (o.schema)
    await writeFile(join(dir, "schema.json"), JSON.stringify(o.schema));
  const child = spawn(bin, args, {
    cwd: dir,
    windowsHide: true,
    stdio: ["pipe", "pipe", "pipe"],
    signal,
  });
  const log = createWriteStream(join(dir, "claude.jsonl"));
  child.stdout.pipe(log);
  child.stderr.pipe(createWriteStream(join(dir, "stderr.log")));
  child.stdin.on("error", () => {});
  let text = "";
  type Result = {
    is_error?: boolean;
    result?: string;
    structured_output?: unknown;
    total_cost_usd?: number;
    session_id?: string;
  };
  // set from the stream callback, so held in an object TypeScript won't narrow away
  const got: { result: Result | null } = { result: null };
  createInterface({ input: child.stdout }).on("line", (line) => {
    try {
      const e = JSON.parse(line);
      if (
        e.type === "stream_event" &&
        e.event?.type === "content_block_delta" &&
        e.event.delta?.type === "text_delta"
      ) {
        text += e.event.delta.text;
        o.onText?.(text);
      } else if (
        e.type === "stream_event" &&
        e.event?.type === "message_start" &&
        text &&
        !text.endsWith("\n\n")
      ) {
        // a new assistant message after a tool call starts a new paragraph
        text += "\n\n";
      } else if (e.type === "result") got.result = e;
    } catch {}
  });
  const exit = new Promise<number | null>((resolve, reject) => {
    child.once("error", reject);
    child.once("close", resolve);
  });
  child.stdin.end(o.prompt);
  await o.task.report(10);
  const code = await exit;
  signal.throwIfAborted();
  if (!got.result)
    throw Error(
      (await readFile(join(dir, "stderr.log"), "utf8").catch(() => ""))
        .trim()
        .slice(-800) || "Claude exited with code " + code,
    );
  const r = got.result;
  if (r.is_error || (o.schema && r.structured_output === undefined))
    throw Error(String(r.result || "Claude returned no result").slice(0, 1000));
  return {
    text: typeof r.result === "string" && r.result.trim() ? r.result : text,
    structured: r.structured_output,
    session: r.session_id ?? null,
    cost: r.total_cost_usd ?? null,
  };
}
/** Structured JSON back, no tools, nothing persisted. Writes out/result.json. */
export async function structured(
  task: Task,
  override: string,
  prompt: string,
  schema: object,
) {
  const r = await runClaude({ task, override, prompt, schema });
  await writeFile(
    join(task.dir, "out", "result.json"),
    JSON.stringify(r.structured, null, 2),
  );
  await task.report(90);
  return { value: r.structured, cost: r.cost };
}
