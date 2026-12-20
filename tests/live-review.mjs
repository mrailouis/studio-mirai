// Opt-in: real route research, plot review, a Codex name sketch and a name review Claude reads.
// Bundle like build.mjs does, then: node dist/live-review.mjs OUT_DIR
import { mkdtemp, mkdir, writeFile, copyFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { setTimeout as delay } from "node:timers/promises";
import { service } from "../apps/desktop/service.ts";
const out = process.argv[2];
await mkdir(out, { recursive: true });
const home = await mkdtemp(join(tmpdir(), "studio-mirai-review-"));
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
      return s;
    }
  }
};
await ok({ type: "create", name: "Live review" });
await ok({
  type: "save",
  name: "Live review",
  direction: "rtl",
  premise:
    "A shy first-year waits on the school roof every rainy day to return an umbrella to the senior who lent it and then transferred away. She finds a note inside it: 'Give it back when it's sunny. I'll be on the roof.' She has been waiting on the wrong days all year.",
});
await ok({ type: "editorRoute", thread: "route" });
await wait("route");
let s = await ok({ type: "editorLoad", thread: "route" });
await writeFile(
  join(out, "route.json"),
  JSON.stringify(s.editor.thread.route, null, 2),
);
await ok({ type: "routeChoose", thread: "route", index: 0 });
await ok({
  type: "chapterPlan",
  number: 1,
  title: "",
  pages: 3,
  structure: "kishotenketsu",
  notes: "",
});
s = await wait("plan");
const c = s.project.series.chapters[0];
await ok({ type: "chapterReview", chapter: c.id });
s = await wait("plot review");
await ok({ type: "chapterName", chapter: c.id, page: c.pages[0].id });
s = await wait("name sketch");
const cp = s.project.series.chapters[0].pages[0];
await copyFile(
  join(s.folder, "names", cp.names.at(-1) + ".png"),
  join(out, "name-p1.png"),
);
await ok({ type: "nameReview", chapter: c.id, page: cp.id });
s = await wait("name review");
await writeFile(
  join(out, "reviews.json"),
  JSON.stringify(s.project.series.chapters[0].reviews, null, 2),
);
console.log("project:", s.folder);
