// Opt-in: one real editor turn (with web search), the 企画書, and a market scan.
// Bundle like build.mjs does, then: node dist/live-editor.mjs OUT_DIR
import { mkdtemp, mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { setTimeout as delay } from "node:timers/promises";
import { service } from "../apps/desktop/service.ts";
const out = process.argv[2];
await mkdir(out, { recursive: true });
const home = await mkdtemp(join(tmpdir(), "studio-mirai-editor-"));
const call = service(home, () => {}, true);
const ok = async (r) => {
  const s = await call(r);
  if (s.error) throw Error(r.type + ": " + s.error);
  return s;
};
const wait = async (label) => {
  const t0 = Date.now();
  for (;;) {
    await delay(3000);
    const s = await call({ type: "load" });
    const j = s.jobs[0];
    if (!["queued", "running"].includes(j.status)) {
      if (j.status !== "complete")
        throw Error(j.label + " " + j.status + " " + (j.detail || ""));
      console.log(label, "done in", Math.round((Date.now() - t0) / 1000) + "s");
      return;
    }
  }
};
await ok({ type: "create", name: "Live editor" });
await ok({
  type: "editorSend",
  thread: "concept",
  text: "I want to make a 45-page shonen one-shot for a newcomer contest: a high-school boy discovers he can rewind time by 10 seconds, and uses it to become the best goalkeeper in Japan. Be honest.",
});
await wait("reply");
let s = await ok({ type: "editorLoad", thread: "concept" });
await writeFile(join(out, "reply.md"), s.editor.thread.messages.at(-1).text);
await ok({ type: "editorPitch", thread: "concept" });
await wait("pitch");
await ok({ type: "editorScan", thread: "concept" });
await wait("scan");
s = await ok({ type: "editorLoad", thread: "concept" });
await writeFile(
  join(out, "pitch.json"),
  JSON.stringify(s.editor.thread.pitch, null, 2),
);
await writeFile(
  join(out, "library.json"),
  JSON.stringify(
    s.editor.library.map((r) => r.title + " (" + r.year + ") " + r.url),
    null,
    2,
  ),
);
console.log(
  "costs",
  s.editor.thread.messages.map((m) => m.cost ?? 0),
);
