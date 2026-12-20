// Opt-in acceptance run. Each successful pass calls Codex image generation once.
import { createServer } from "vite";
import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
const root = await mkdtemp(join(tmpdir(), "studio-mrai-live-"));
const server = await createServer({ server: { middlewareMode: true } });
try {
  const { service } = await server.ssrLoadModule(
    "/@fs/" + join(process.cwd(), "apps/desktop/service.ts"),
  );
  const [subject, background] = await Promise.all(
    process.argv
      .slice(2, 4)
      .map(
        async (p) =>
          "data:image/png;base64," + (await readFile(p)).toString("base64"),
      ),
  );
  if (!subject || !background)
    throw Error("Supply two non-person fixture photo paths");
  let finish;
  const call = service(
    root,
    (j) => {
      if (["failed", "complete", "cancelled"].includes(j.status)) finish(j);
    },
    true,
  );
  await call({ type: "create", name: "Acceptance" });
  let state = await call({
    type: "sceneCreate",
    title: "Cat in a garden",
    subject: [subject],
    background,
    notes: "A natural outdoor photograph",
    who: "none",
    consent: false,
    likeness: false,
  });
  const id = state.scenes[0].id;
  console.log(root);
  let parent = null;
  for (const instruction of [
    "Place the cat on the grass in daylight.",
    "Place a small red ball beside the cat.",
    "Make the ball blue.",
    "Add one fallen autumn leaf beside the ball.",
  ]) {
    const done = new Promise((resolve) => (finish = resolve));
    state = await call({
      type: "sceneGenerate",
      scene: id,
      parent,
      instruction,
      marks: [],
    });
    if (state.error) throw Error(state.error);
    const j = await done;
    if (j.status !== "complete") throw Error(j.detail || j.reason);
    state = await call({ type: "load" });
    parent = state.scenes[0].versions.at(-1).id;
    console.log("Completed", instruction);
  }
  state = await call({ type: "sceneApprove", scene: id, version: parent });
  if (state.scenes[0].approved !== parent) throw Error("Approval failed");
} finally {
  await server.close();
}
