import { join, basename } from "node:path";
import { readFile, mkdir, lstat } from "node:fs/promises";
import atomic from "write-file-atomic";
import { createProject, migrate } from "../../packages/core/project.ts";
import {
  settings,
  request,
  type State,
  type Job,
} from "../../packages/core/ipc.ts";
import { Runner } from "../../packages/jobs/runner.ts";
import { detect } from "../../packages/jobs/detect.ts";
import { generation } from "../../packages/core/scene.ts";
import { Scenes } from "../../packages/jobs/scenes.ts";
import { Pages } from "../../packages/jobs/pages.ts";
import { Stages, printImages } from "../../packages/jobs/stages.ts";
import { setFont, toolMap } from "../../packages/export/pdf.ts";
import { buildPsd } from "../../packages/export/psd.ts";
import { printTemplates } from "../../packages/export/templates.ts";
import { sealSvg, wordmarkSvg } from "../../packages/brand/marks.ts";
import { classify } from "../../packages/imaging/toolmap.ts";
import { segment } from "../../packages/imaging/segment.ts";
import { layout, bbox } from "../../packages/core/layout.ts";
import { findPaper } from "../../packages/core/paper.ts";
import { stageNames } from "../../packages/core/stages.ts";
import { dirname } from "node:path";
import sharp from "sharp";
import { findProfile } from "../../packages/core/materials.ts";
import { stageRequest } from "../../packages/core/stages.ts";
import { presets } from "../../packages/core/paper.ts";
export function service(
  home: string,
  emit: (j: Job) => void,
  browser = false,
  modelPath = join(process.cwd(), "packages/imaging/models/u2netp.onnx"),
) {
  const file = join(home, "settings.json");
  const s: State = {
    settings: {
      locale: "en",
      codex: "",
      claude: "",
      recent: [],
      correction: 1,
      printer: { paper: "iso-a4", margin: 5 },
      profiles: [],
      screen: null,
    },
    jobs: [],
  };
  let scenes: Scenes | undefined,
    pages: Pages | undefined,
    stages: Stages | undefined;
  let runner: Runner | undefined,
    original = "",
    loaded = false;
  const persist = async (value: State["settings"]) => {
    await atomic(file, JSON.stringify(value));
    s.settings = value;
  };
  async function handle(input: unknown, selected?: string): Promise<State> {
    try {
      if (!loaded) {
        await mkdir(home, { recursive: true });
        // Japanese-capable PDF labels: next to the bundled model, or in the source tree.
        for (const f of [
          join(dirname(modelPath), "MPLUS1p-Regular.ttf"),
          join(process.cwd(), "packages/export/fonts/MPLUS1p-Regular.ttf"),
        ]) {
          const bytes = await readFile(f).catch(() => null);
          if (bytes) {
            setFont(bytes);
            break;
          }
        }
        try {
          s.settings = settings.parse(JSON.parse(await readFile(file, "utf8")));
        } catch (e) {
          if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e;
        }
        loaded = true;
      }
      const r = request.parse(input);
      delete s.exported;
      const writeProject = async (next: unknown) => {
        const path = join(s.folder!, "project.json");
        if ((await readFile(path, "utf8")) !== original) return false;
        const value = migrate(next),
          data = JSON.stringify(value, null, 2);
        await atomic(path, data);
        original = data;
        s.project = value;
        return true;
      };
      const profileNow = () =>
        findProfile(s.project?.defaults.materials, s.settings.profiles);
      if (
        r.type === "stageGenerate" ||
        r.type === "stageApprove" ||
        r.type === "stageLoad" ||
        r.type === "stagePreview" ||
        r.type === "projectProfile"
      ) {
        if (!pages || !stages || !scenes || !runner || !s.project)
          return { ...s, error: "invalid" };
        if (r.type === "projectProfile") {
          if (r.id && !findProfile(r.id, s.settings.profiles))
            return { ...s, error: "invalid" };
          if (
            !(await writeProject({
              ...s.project,
              defaults: { ...s.project.defaults, materials: r.id },
            }))
          )
            return { ...s, error: "conflict" };
          return s;
        }
        if (r.type === "stagePreview")
          return { ...s, preview: await stages.preview(r.page, r.version) };
        if (r.type === "stageApprove")
          await stages.approve(r.page, r.panel, r.stage, r.version);
        if (r.type === "stageGenerate") {
          if (runner.pending.size >= 20) return { ...s, error: "busy" };
          await stages.generate(r, {
            page: pages.get(r.page),
            direction: s.project.direction,
            papers: s.project.papers,
            profile: profileNow(),
            scenes,
            runner,
            bin: s.settings.codex,
          });
        }
        s.stages = await stages.load(r.page);
        return s;
      }
      if (
        r.type === "pageCreate" ||
        r.type === "pageSave" ||
        r.type === "pageDelete" ||
        r.type === "pagePrint" ||
        r.type === "pageExport" ||
        r.type === "templatePrint" ||
        r.type === "brandExport" ||
        r.type === "paperSave" ||
        r.type === "paperDelete" ||
        r.type === "testPrint"
      ) {
        if (!pages || !s.project || !s.folder)
          return { ...s, error: "invalid" };
        const papers = s.project.papers;
        const known = (id: string) =>
          [...presets, ...papers].some((p) => p.id === id);
        if (r.type === "pageCreate") {
          if (!known(r.paper)) return { ...s, error: "invalid" };
          await pages.create(r.template, r.paper, r.title);
        } else if (r.type === "pageSave") {
          if (!known(r.page.paper)) return { ...s, error: "invalid" };
          await pages.save(r.page);
        } else if (r.type === "pageDelete") {
          await pages.remove(r.id);
          await stages?.remove(r.id);
          delete s.stages;
        } else if (r.type === "pagePrint") {
          if (!known(r.target)) return { ...s, error: "invalid" };
          s.exported = await pages.print(
            r.id,
            s.project.direction,
            papers,
            r.mode,
            r.target,
            s.settings.correction,
            s.settings.printer.margin,
            r.stage,
            r.stage === "frames" || !stages
              ? {}
              : await printImages(
                  stages,
                  pages.get(r.id),
                  s.project.direction,
                  papers,
                  r.stage,
                  profileNow()?.shading ?? null,
                ),
          );
        } else if (r.type === "templatePrint") {
          if (!known(r.paper)) return { ...s, error: "invalid" };
          const paper = findPaper(r.paper, papers);
          const target = findPaper(s.settings.printer.paper, papers);
          const mode =
            r.mode === "fit"
              ? {
                  kind: "fit" as const,
                  target,
                  margin: s.settings.printer.margin,
                  correction: s.settings.correction,
                }
              : r.mode === "tiled"
                ? {
                    kind: "tiled" as const,
                    target,
                    margin: s.settings.printer.margin,
                    correction: s.settings.correction,
                  }
                : { kind: "true" as const, correction: s.settings.correction };
          s.exported = await pages.write(
            "templates-" +
              (r.ids.length === 1 ? r.ids[0] : "set") +
              "-" +
              paper.id +
              "-" +
              r.mode,
            await printTemplates(
              r.ids,
              paper,
              mode,
              r.fill,
              s.project.direction,
            ),
          );
        } else if (r.type === "brandExport") {
          await pages.write(
            "studio-mirai-wordmark",
            new TextEncoder().encode(wordmarkSvg()),
            ".svg",
          );
          s.exported = await pages.write(
            "studio-mirai-seal",
            new TextEncoder().encode(sealSvg()),
            ".svg",
          );
        } else if (r.type === "pageExport") {
          if (!stages) return { ...s, error: "invalid" };
          const pg = pages.get(r.id);
          const L = layout(pg, s.project.direction, papers);
          if (r.kind === "psd") {
            const imgs: Partial<
              Record<(typeof stageNames)[number], Record<string, Buffer>>
            > = {};
            for (const st of stageNames)
              for (const x of L.panels) {
                const v = await stages.current(pg.id, x.id, st);
                if (v)
                  (imgs[st] ??= {})[x.id] = await readFile(
                    stages.image(pg.id, v.id),
                  );
              }
            s.exported = await pages.write(
              "page-" + pages.number(pg) + "-layers-" + r.dpi + "dpi",
              await buildPsd({
                page: pg,
                direction: s.project.direction,
                papers,
                dpi: r.dpi,
                stages: imgs,
              }),
              ".psd",
            );
          } else {
            const coloured: Record<string, Uint8Array> = {};
            for (const x of L.panels) {
              const v = await stages.current(pg.id, x.id, "ink");
              if (!v) continue;
              const path = stages.image(pg.id, v.id);
              const meta = await sharp(path).metadata();
              const cut = await segment(path, modelPath).catch(() => null);
              const mask = cut
                ? await sharp(cut).extractChannel(3).png().toBuffer()
                : null;
              coloured[x.id] = (
                await classify(
                  await readFile(path),
                  mask,
                  meta.width! / bbox(x.poly).w,
                )
              ).png;
            }
            s.exported = await pages.write(
              "page-" + pages.number(pg) + "-tool-map",
              await toolMap(
                pg,
                s.project.direction,
                papers,
                coloured,
                profileNow(),
                findPaper(s.settings.printer.paper, papers),
              ),
            );
          }
        } else if (r.type === "testPrint") {
          s.exported = await pages.test(
            s.settings.printer.paper,
            papers,
            s.settings.correction,
          );
        } else {
          if (
            presets.some(
              (p) => p.id === (r.type === "paperSave" ? r.paper.id : r.id),
            )
          )
            return { ...s, error: "invalid" };
          const next =
            r.type === "paperSave"
              ? [
                  ...papers.filter((p) => p.id !== r.paper.id),
                  { ...r.paper, custom: true },
                ]
              : papers.filter((p) => p.id !== r.id);
          if (
            r.type === "paperDelete" &&
            pages.all.some((p) => p.paper === r.id)
          )
            return { ...s, error: "busy" };
          if (!(await writeProject({ ...s.project, papers: next })))
            return { ...s, error: "conflict" };
        }
        s.pages = pages.all;
        return s;
      }
      if (
        r.type === "sceneCreate" ||
        r.type === "sceneGenerate" ||
        r.type === "sceneApprove" ||
        r.type === "sceneStar" ||
        r.type === "scenePreview"
      ) {
        if (!scenes || !runner) return { ...s, error: "invalid" };
        if (r.type === "sceneCreate") await scenes.create(r);
        else if (r.type === "scenePreview")
          return {
            ...s,
            preview: await scenes.preview(r.scene, r.asset, r.segment),
          };
        else if (runner.pending.size) return { ...s, error: "busy" };
        else if (r.type === "sceneGenerate")
          await scenes.generate(r, runner, s.settings.codex);
        else {
          const sc = scenes.get(r.scene);
          if (!sc.versions.some((v) => v.id === r.version))
            return { ...s, error: "invalid" };
          await scenes.update(
            r.type === "sceneApprove"
              ? { ...sc, approved: r.version }
              : {
                  ...sc,
                  versions: sc.versions.map((v) =>
                    v.id === r.version ? { ...v, star: !v.star } : v,
                  ),
                },
          );
        }
      } else if (r.type === "settings") {
        if (browser && (r.value.codex || r.value.claude))
          return { ...s, error: "invalid" };
        await persist({ ...s.settings, ...r.value });
      } else if (r.type === "detect") {
        const [codex, claude] = await Promise.all([
          detect("codex", s.settings.codex),
          detect("claude", s.settings.claude),
        ]);
        s.providers = { codex, claude };
      } else if (r.type === "save" && s.project && s.folder) {
        const path = join(s.folder, "project.json");
        if ((await readFile(path, "utf8")) !== original)
          return { ...s, error: "conflict" };
        const next = migrate({
          ...s.project,
          name: r.name,
          direction: r.direction,
          bible: { ...s.project.bible, premise: r.premise },
        });
        const data = JSON.stringify(next, null, 2);
        await atomic(path, data);
        original = data;
        s.project = next;
      } else if (r.type === "run" || r.type === "retry") {
        const previous =
          r.type === "retry" ? s.jobs.find((j) => j.id === r.id) : undefined;
        if (
          r.type === "retry" &&
          (!previous ||
            !["failed", "interrupted", "cancelled"].includes(previous.status))
        )
          return { ...s, error: "invalid" };
        if (
          previous?.page &&
          runner &&
          stages &&
          pages &&
          scenes &&
          s.folder &&
          s.project
        ) {
          const saved = stageRequest.parse(
            JSON.parse(
              await readFile(
                join(
                  s.folder,
                  "jobs",
                  previous.time + "-stage-" + previous.id,
                  "request.json",
                ),
                "utf8",
              ),
            ),
          );
          await stages.generate(saved, {
            page: pages.get(saved.page),
            direction: s.project.direction,
            papers: s.project.papers,
            profile: profileNow(),
            scenes,
            runner,
            bin: s.settings.codex,
          });
          s.stages = await stages.load(saved.page);
          return s;
        }
        if (previous?.scene && runner && scenes && s.folder) {
          if (runner.pending.size) return { ...s, error: "busy" };
          const saved = generation.parse(
            JSON.parse(
              await readFile(
                join(
                  s.folder,
                  "jobs",
                  previous.time + "-scene-" + previous.id,
                  "request.json",
                ),
                "utf8",
              ),
            ),
          );
          await scenes.generate(saved, runner, s.settings.codex);
          return s;
        }
        if (runner && runner.pending.size < 20) await runner.enqueue();
        else return { ...s, error: "busy" };
      } else if (r.type === "cancel") {
        runner?.pending.get(r.id)?.abort();
      } else if (r.type !== "load") {
        if (runner?.pending.size) return { ...s, error: "busy" };
        if (r.type === "close") {
          scenes = undefined;
          pages = undefined;
          stages = undefined;
          delete s.stages;
          delete s.scenes;
          delete s.pages;
          runner = undefined;
          delete s.folder;
          delete s.project;
          s.jobs = [];
          return s;
        }
        const folder =
          r.type === "recent"
            ? s.settings.recent[r.index]
            : browser && r.type === "create"
              ? join(home, r.name + ".mrai")
              : selected;
        if (!folder) return s;
        if (!basename(folder).endsWith(".mrai"))
          return { ...s, error: "invalid" };
        const path = join(folder, "project.json");
        if (r.type === "create") {
          await mkdir(folder);
          await Promise.all(
            [
              "bible/characters",
              "bible/locations",
              "pages",
              "scenes",
              "poses",
              "exports",
              "jobs",
            ].map((d) => mkdir(join(folder, d), { recursive: true })),
          );
          await atomic(
            path,
            JSON.stringify(
              createProject(r.name, s.settings.locale, crypto.randomUUID()),
              null,
              2,
            ),
          );
        }
        if (!(await lstat(path)).isFile()) return { ...s, error: "invalid" };
        const data = await readFile(path, "utf8"),
          project = migrate(JSON.parse(data));
        const jobs = join(folder, "jobs");
        if ((await lstat(jobs).catch(() => null))?.isSymbolicLink())
          return { ...s, error: "invalid" };
        const next = new Runner(jobs, emit);
        await next.restore();
        await persist({
          ...s.settings,
          recent: [
            folder,
            ...s.settings.recent.filter((f) => f !== folder),
          ].slice(0, 8),
        });
        const collection = new Scenes(join(folder, "scenes"), modelPath);
        await collection.restore();
        const sheets = new Pages(
          join(folder, "pages"),
          join(folder, "exports"),
        );
        await sheets.restore();
        pages = sheets;
        stages = new Stages(join(folder, "pages"));
        delete s.stages;
        s.pages = sheets.all;
        scenes = collection;
        s.scenes = collection.all;
        runner = next;
        original = data;
        Object.assign(s, { folder, project, jobs: runner.history });
      }
      return s;
    } catch (e) {
      if (process.env.MRAI_DEBUG) console.error(e);
      return {
        ...s,
        error:
          (e as any).code === "EEXIST"
            ? "exists"
            : e instanceof SyntaxError || (e as Error).name === "ZodError"
              ? "invalid"
              : "failure",
      };
    }
  }
  let tail = Promise.resolve();
  return (input: unknown, selected?: string) => {
    const result = tail
      .then(() => handle(input, selected))
      .then((v) => structuredClone(v));
    tail = result.then(
      () => {},
      () => {},
    );
    return result;
  };
}
