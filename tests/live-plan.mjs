// Opt-in: a real Claude chapter plan, then Codex name sketches for the first pages.
// Bundle like build.mjs does (sharp/onnxruntime external, createRequire + __filename banner), then: node dist/live-plan.mjs OUT_DIR [sketches]
import { mkdtemp, copyFile, mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { setTimeout as delay } from "node:timers/promises";
import { service } from "../apps/desktop/service.ts";
const out = process.argv[2];
const sketches = Number(process.argv[3] ?? 2);
await mkdir(out, { recursive: true });
const home = await mkdtemp(join(tmpdir(), "studio-mirai-plan-"));
const call = service(home, () => {}, true);
const ok = async (r) => {
  const s = await call(r);
  if (s.error) throw Error(r.type + ": " + s.error);
  return s;
};
const wait = async () => {
  for (;;) {
    await delay(3000);
    const s = await call({ type: "load" });
    const j = s.jobs[0];
    if (!["queued", "running"].includes(j.status)) {
      if (j.status !== "complete")
        throw Error(j.label + " " + j.status + " " + (j.detail || ""));
      return s;
    }
  }
};
await ok({ type: "create", name: "Live plan" });
await ok({
  type: "save",
  name: "Live plan",
  direction: "rtl",
  premise:
    "A first-year girl who climbs to the school roof every rainy day, waiting for the senior who once lent her an umbrella and then transferred away without saying goodbye.",
});
await ok({
  type: "bibleSave",
  themes: ["waiting", "first love", "rain"],
  tone: "quiet, bittersweet, small moments",
  style: "clean shoujo line art, lots of white space",
  characters: [
    {
      id: crypto.randomUUID(),
      name: "Aoi",
      images: [],
      profile: "First-year, shy, stubborn about small promises.",
      look: "short black bob, navy sailor uniform, clear vinyl umbrella",
      expressions: [],
      outfits: [],
    },
    {
      id: crypto.randomUUID(),
      name: "Haru",
      images: [],
      profile: "Third-year who transferred away; only appears in memory.",
      look: "tall, messy light hair, gakuran jacket open",
      expressions: [],
      outfits: [],
    },
  ],
  poses: [],
});
let t0 = Date.now();
await ok({
  type: "chapterPlan",
  number: 1,
  title: "",
  pages: 4,
  structure: "kishotenketsu",
  notes: "End on a small hopeful image.",
});
let s = await wait();
const c = s.project.series.chapters[0];
console.log(
  "plan done in",
  Math.round((Date.now() - t0) / 1000) + "s:",
  c.title,
  "|",
  c.pages.length,
  "pages,",
  c.pages.map((p) => p.panels.length).join("/"),
  "panels",
);
await writeFile(join(out, "chapter.json"), JSON.stringify(c, null, 2));
for (const cp of c.pages.slice(0, sketches)) {
  t0 = Date.now();
  await ok({ type: "chapterName", chapter: c.id, page: cp.id });
  s = await wait();
  const now = s.project.series.chapters[0].pages.find((p) => p.id === cp.id);
  await copyFile(
    join(s.folder, "names", now.names.at(-1) + ".png"),
    join(out, "name-p" + cp.number + ".png"),
  );
  console.log(
    "name p" + cp.number,
    "done in",
    Math.round((Date.now() - t0) / 1000) + "s",
  );
}
console.log("project:", s.folder);
