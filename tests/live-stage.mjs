// Opt-in: one panel through blue → pencils → ink with the real codex CLI (3 generations).
// Bundle like build.mjs does (sharp/onnxruntime external, createRequire + __filename banner), then: node dist/live-stage.mjs OUT_DIR
import { mkdtemp, copyFile, mkdir } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { setTimeout as delay } from "node:timers/promises";
import { service } from "../apps/desktop/service.ts";
const out = process.argv[2];
if (!out) throw Error("usage: live-stage.mjs OUT_DIR");
await mkdir(out, { recursive: true });
const home = await mkdtemp(join(tmpdir(), "studio-mirai-live-"));
const call = service(home, () => {}, true);
const ok = async (r) => {
  const s = await call(r);
  if (s.error) throw Error(r.type + ": " + s.error);
  return s;
};
await ok({ type: "create", name: "Live stages" });
await ok({ type: "projectProfile", id: "fineliner-starter" });
let s = await ok({
  type: "pageCreate",
  template: "tier-2",
  paper: "jp-b4-commercial",
  title: "",
});
const page = s.pages[0];
const panel = page.root.a.id;
page.assign[panel] = {
  kind: "shot",
  text: "A teenage girl in a school uniform stands on a rooftop under an umbrella in heavy rain, looking out over the city at dusk.",
  camera: "mid",
  angle: "low",
};
await ok({ type: "pageSave", page });
for (const stage of ["blue", "graphite", "ink"]) {
  const t0 = Date.now();
  await ok({
    type: "stageGenerate",
    page: page.id,
    panel,
    stage,
    parent: null,
    instruction: "",
    marks: [],
    backDerive: false,
  });
  for (;;) {
    await delay(3000);
    s = await call({ type: "load" });
    const j = s.jobs[0];
    if (!["queued", "running"].includes(j.status)) {
      if (j.status !== "complete")
        throw Error(stage + " " + j.status + " " + (j.detail || ""));
      break;
    }
  }
  s = await ok({ type: "stageLoad", page: page.id });
  const v = s.stages.panels[panel][stage].versions.at(-1);
  await copyFile(
    join(s.folder, "pages", page.id, "stages", v.id + ".png"),
    join(out, stage + ".png"),
  );
  console.log(
    stage,
    "done in",
    Math.round((Date.now() - t0) / 1000) + "s",
    "drift",
    v.drift,
  );
}
s = await ok({
  type: "pagePrint",
  id: page.id,
  mode: "fit",
  target: "iso-a4",
  stage: "ink",
});
await copyFile(s.exported, join(out, "ink-a4.pdf"));
s = await ok({
  type: "pagePrint",
  id: page.id,
  mode: "fit",
  target: "iso-a4",
  stage: "transfer",
});
await copyFile(s.exported, join(out, "transfer-a4.pdf"));
console.log("project:", s.folder);
