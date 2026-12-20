import { defaultArtStyle } from "../../packages/core/style";
import { useEffect, useMemo, useState } from "react";
import {
  Sparkles,
  Trash2,
  Plus,
  LayoutGrid,
  Check,
  PenLine,
  BookOpen,
} from "lucide-react";
import type { Bridge, Request, State } from "../../packages/core/ipc";
import {
  posePresets,
  templateForCount,
  boardColumns,
  boardColumn,
  type Chapter,
  type ChapterPage,
} from "../../packages/core/plan";
import { newPage, layout, bbox, type Page } from "../../packages/core/layout";
import i18n from "../../packages/i18n";
import { EditorDesk, ReviewCard, Markdown, Sev } from "./EditorDesk";
import { plannedPages, type Target } from "../../packages/core/review";
import { roles } from "../../packages/core/scaffold";
import { boards } from "../../packages/core/preproduction";
import { Guide } from "./Guide";
import { Studio } from "./Studio";
import { Reader } from "./Reader";
import { Documents } from "./Documents";
const t = (k: string, v: Record<string, unknown> = {}) =>
  String(i18n.t(k, v as never));
type Props = {
  api: Bridge;
  s: State;
  call: (r: Request) => Promise<boolean>;
  busy: boolean;
};
type Project = NonNullable<State["project"]>;
const wrap = (text: string, n: number) => {
  const out: string[] = [];
  let line = "";
  for (const w of text.split(/(\s+)/)) {
    if ((line + w).length > n && line) {
      out.push(line.trim());
      line = "";
    }
    line += w;
    while (line.length > n) {
      out.push(line.slice(0, n));
      line = line.slice(n);
    }
  }
  if (line.trim()) out.push(line.trim());
  return out;
};
/** Free name thumbnail: the panel layout with shot notes and dialogue balloons. */
export function NameThumb({
  cp,
  page,
  direction,
  papers,
}: {
  cp: ChapterPage;
  page?: Page;
  direction: "rtl" | "ltr";
  papers: Project["papers"];
}) {
  const pg = useMemo(
    () =>
      page ??
      newPage(
        templateForCount[cp.panels.length] ?? "classic-5",
        "jp-b4-commercial",
        "",
        "00000000-0000-4000-8000-000000000000",
        "",
      ),
    [page, cp.panels.length],
  );
  const L = layout(pg, direction, papers);
  return (
    <svg
      className="nameThumb"
      viewBox={`0 0 ${L.geometry.sheet.w} ${L.geometry.sheet.h}`}
      role="img"
      aria-label={t("pageN", { n: cp.number })}
    >
      <rect width="100%" height="100%" fill="#fff" />
      {L.panels.map((x, i) => {
        const b = bbox(x.poly);
        const p = cp.panels[i];
        const cols = Math.max(8, Math.floor(b.w / 3.2));
        return (
          <g key={x.id}>
            <polygon
              points={x.poly.map((q) => q.join(",")).join(" ")}
              fill="none"
              stroke="#111"
              strokeWidth={0.9}
            />
            <text x={b.x + 2} y={b.y + 6} fontSize={5} fill="#3a9ccc">
              {i + 1}
            </text>
            {p && (
              <>
                <text x={b.x + 8} y={b.y + 6} fontSize={4} fill="#888">
                  {t("cam_" + p.camera)}, {t("ang_" + p.angle)}
                </text>
                {wrap(p.action, cols)
                  .slice(
                    0,
                    Math.max(
                      1,
                      Math.floor((b.h - 20) / 5) - p.dialogue.length * 2,
                    ),
                  )
                  .map((l, k) => (
                    <text
                      key={k}
                      x={b.x + 3}
                      y={b.y + 12 + k * 4.6}
                      fontSize={3.8}
                      fill="#444"
                    >
                      {l}
                    </text>
                  ))}
                {p.dialogue.slice(0, 3).map((d, k) => {
                  const w = Math.min(b.w * 0.44, 46),
                    cx =
                      direction === "rtl"
                        ? b.x + b.w - w / 2 - 3 - k * (w * 0.35)
                        : b.x + w / 2 + 3 + k * (w * 0.35),
                    cy = b.y + b.h - 12 - k * 11;
                  const lines = wrap(d.text, Math.floor(w / 3)).slice(0, 2);
                  return (
                    <g key={"d" + k}>
                      <ellipse
                        cx={cx}
                        cy={cy}
                        rx={w / 2}
                        ry={7}
                        fill="#fff"
                        stroke="#111"
                        strokeWidth={0.5}
                      />
                      {lines.map((l, j) => (
                        <text
                          key={j}
                          x={cx}
                          y={cy - (lines.length - 1) * 2 + j * 4.2 + 1.2}
                          fontSize={3.4}
                          textAnchor="middle"
                        >
                          {l}
                        </text>
                      ))}
                    </g>
                  );
                })}
              </>
            )}
          </g>
        );
      })}
    </svg>
  );
}
export function useName(api: Bridge, version: string | undefined) {
  const [url, set] = useState("");
  useEffect(() => {
    set("");
    if (version)
      void api
        .call({ type: "namePreview", version })
        .then((r) => set(r.preview ?? ""))
        .catch(() => {});
  }, [version]);
  return url;
}
function PageCard({
  api,
  s,
  call,
  busy,
  c,
  cp,
  mode = "all",
}: Props & { c: Chapter; cp: ChapterPage; mode?: ChapterMode }) {
  const [open, setOpen] = useState(false);
  const b = boards(cp);
  const blueUrl = useName(
    api,
    mode === "storyboard" ? (b.blue ?? undefined) : undefined,
  );
  const pencilUrl = useName(
    api,
    mode === "storyboard" ? (b.pencil ?? undefined) : undefined,
  );
  const [sketch, setSketch] = useState(true);
  const [medium, setMedium] = useState<"blue" | "pencil">("pencil");
  const page = s.pages?.find((p) => p.id === cp.layout);
  const name = useName(api, sketch ? cp.names.at(-1) : undefined);
  const running = s.jobs.find(
    (j) =>
      j.chapter === c.id &&
      j.label === "name|" + cp.id &&
      ["queued", "running"].includes(j.status),
  );
  const reviewing = s.jobs.find(
    (j) =>
      j.label === "namereview|" + cp.id &&
      ["queued", "running"].includes(j.status),
  );
  const lastReview = [...c.reviews]
    .reverse()
    .find((r) => r.kind === "name" && r.target === cp.id);
  const [draft, setDraft] = useState(cp);
  useEffect(() => setDraft(cp), [JSON.stringify(cp)]);
  const dirty = JSON.stringify(draft) !== JSON.stringify(cp);
  const direction = s.project?.direction ?? "rtl";
  return (
    <article className="chapterPage">
      <div className="line">
        <strong>{t("pageN", { n: cp.number })}</strong>
        {cp.nameOk && (
          <span className="verdict ready-to-plot">{t("nameOkBadge")}</span>
        )}
        <small>{t("panels", { n: cp.panels.length })}</small>
      </div>
      {mode === "storyboard" ? (
        <div className="boardPair">
          {(["blue", "pencil"] as const).map((k) => {
            const url = k === "blue" ? blueUrl : pencilUrl;
            return (
              <figure key={k}>
                {url ? (
                  <img className="nameThumb" src={url} alt={t("sb_" + k)} />
                ) : (
                  <div className="nameThumb empty">{t("sb_none")}</div>
                )}
                <figcaption>{t("sb_" + k)}</figcaption>
              </figure>
            );
          })}
        </div>
      ) : name && mode === "all" ? (
        <img className="nameThumb" src={name} alt={t("nameSketch")} />
      ) : (
        <NameThumb
          cp={cp}
          page={page}
          direction={direction}
          papers={s.project?.papers ?? []}
        />
      )}
      {cp.names.length > 0 && mode === "all" && (
        <label className="tick">
          <input
            type="checkbox"
            checked={sketch}
            onChange={(e) => setSketch(e.target.checked)}
          />
          {t("showSketch")}
        </label>
      )}
      <p>{cp.purpose}</p>
      {mode === "storyboard" && (
        <div className="actions">
          <button
            className={b.blue && b.pencil ? "" : "primary"}
            disabled={busy || !!running}
            onClick={() =>
              call({
                type: "storyboard",
                chapter: c.id,
                page: cp.id,
                redo: !!(b.blue && b.pencil),
              })
            }
          >
            <PenLine />
            {running
              ? t(running.status) + " " + running.progress + "%"
              : t(b.blue && b.pencil ? "sb_redo" : "sb_draw")}
          </button>
          <button
            disabled={busy || !!reviewing || !cp.names.length}
            onClick={() =>
              call({ type: "nameReview", chapter: c.id, page: cp.id })
            }
          >
            <Sparkles />
            {reviewing
              ? t(reviewing.status) + " " + reviewing.progress + "%"
              : t("reviewName")}
          </button>
          <button
            className={cp.nameOk ? "" : "primary"}
            disabled={busy}
            onClick={() =>
              call({
                type: "nameOk",
                chapter: c.id,
                page: cp.id,
                ok: !cp.nameOk,
              })
            }
          >
            <Check />
            {t(cp.nameOk ? "nameOkUndo" : "nameOkGive")}
          </button>
          <button onClick={() => setOpen(!open)}>
            {t(open ? "closePanels" : "editPanels")}
          </button>
        </div>
      )}
      {mode === "plot" && (
        <div className="actions">
          <button onClick={() => setOpen(!open)}>
            {t(open ? "closePanels" : "editPanels")}
          </button>
        </div>
      )}
      {mode === "all" && (
        <div className="actions">
          <label>
            {t("storyboardMedium")}{" "}
            <select
              value={medium}
              onChange={(e) => setMedium(e.target.value as "blue" | "pencil")}
            >
              <option value="pencil">{t("stage_graphite")}</option>
              <option value="blue">{t("stage_blue")}</option>
            </select>
          </label>
          <button
            disabled={busy || !!running}
            onClick={() =>
              call({ type: "chapterName", chapter: c.id, page: cp.id, medium })
            }
          >
            <PenLine />
            {running
              ? t(running.status) + " " + running.progress + "%"
              : t(cp.names.length ? "redrawName" : "drawName")}
          </button>
          {!cp.layout && (
            <button
              disabled={busy}
              onClick={() =>
                call({ type: "chapterLayout", chapter: c.id, page: cp.id })
              }
            >
              <LayoutGrid />
              {t("layOut")}
            </button>
          )}
          <button onClick={() => setOpen(!open)}>
            {t(open ? "closePanels" : "editPanels")}
          </button>
          <button
            disabled={busy || !!reviewing}
            onClick={() =>
              call({ type: "nameReview", chapter: c.id, page: cp.id })
            }
          >
            <Sparkles />
            {reviewing
              ? t(reviewing.status) + " " + reviewing.progress + "%"
              : t("reviewName")}
          </button>
          <button
            className={cp.nameOk ? "" : "primary"}
            disabled={busy}
            onClick={() =>
              call({
                type: "nameOk",
                chapter: c.id,
                page: cp.id,
                ok: !cp.nameOk,
              })
            }
          >
            <Check />
            {t(cp.nameOk ? "nameOkUndo" : "nameOkGive")}
          </button>
        </div>
      )}
      {lastReview && mode !== "plot" && <ReviewCard r={lastReview} compact />}
      {cp.layout && (
        <small>{t("layoutReady", { name: page?.title ?? "" })}</small>
      )}
      {open && (
        <div className="panelScript">
          <label>
            {t("pagePurpose")}
            <input
              value={draft.purpose}
              maxLength={400}
              onChange={(e) => setDraft({ ...draft, purpose: e.target.value })}
            />
          </label>
          {draft.panels.map((p, i) => (
            <fieldset key={i} className="toolGroup">
              <legend>{t("panelN", { n: i + 1 })}</legend>
              <label>
                {t("panelAction")}
                <textarea
                  rows={2}
                  maxLength={600}
                  value={p.action}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      panels: draft.panels.map((x, j) =>
                        j === i ? { ...x, action: e.target.value } : x,
                      ),
                    })
                  }
                />
              </label>
              <label>
                {t("panelDialogue")}
                <textarea
                  rows={2}
                  value={p.dialogue
                    .map((d) => d.speaker + ": " + d.text)
                    .join("\n")}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      panels: draft.panels.map((x, j) =>
                        j === i
                          ? {
                              ...x,
                              dialogue: e.target.value
                                .split("\n")
                                .filter((l) => l.trim())
                                .slice(0, 6)
                                .map((l) => {
                                  const k = l.indexOf(":");
                                  return k > 0
                                    ? {
                                        speaker: l
                                          .slice(0, k)
                                          .trim()
                                          .slice(0, 60),
                                        text: l
                                          .slice(k + 1)
                                          .trim()
                                          .slice(0, 400),
                                      }
                                    : {
                                        speaker: "",
                                        text: l.trim().slice(0, 400),
                                      };
                                }),
                            }
                          : x,
                      ),
                    })
                  }
                />
              </label>
            </fieldset>
          ))}
          <button
            className="primary"
            disabled={!dirty || busy}
            onClick={() =>
              call({
                type: "chapterSave",
                chapter: {
                  ...c,
                  pages: c.pages.map((x) => (x.id === cp.id ? draft : x)),
                },
              })
            }
          >
            <Check />
            {t("savePage")}
          </button>
          {cp.layout && <small>{t("scriptVsLayout")}</small>}
        </div>
      )}
    </article>
  );
}
export type ChapterMode = "all" | "plot" | "storyboard";
export function Chapters(props: Props & { mode?: ChapterMode }) {
  const mode = props.mode ?? "all";
  const { s, call, busy } = props;
  const chapters = s.project?.series.chapters ?? [];
  const [sel, select] = useState("");
  const [batchMedium, setBatchMedium] = useState<"blue" | "pencil">("pencil");
  const [reading, setReading] = useState(false);
  const c = chapters.find((x) => x.id === sel) ?? chapters.at(-1);
  const next = (chapters.at(-1)?.number ?? 0) + 1;
  const route = (s.project as { route?: Target } | undefined)?.route;
  const [form, setForm] = useState({
    title: "",
    pages: plannedPages(route, 16),
    structure: "kishotenketsu" as Chapter["structure"],
    notes: "",
  });
  const plotReviewing = s.jobs.find(
    (j) =>
      j.label === "plotreview|" + c?.id &&
      ["queued", "running"].includes(j.status),
  );
  const packaging = s.jobs.find(
    (j) =>
      j.label === "package|" + c?.id &&
      ["queued", "running"].includes(j.status),
  );
  const lastPlot = c
    ? [...c.reviews].reverse().find((r) => r.kind === "plot")
    : undefined;
  const planning = s.jobs.find(
    (j) => j.label === "plan" && ["queued", "running"].includes(j.status),
  );
  const failed = s.jobs.find(
    (j) => j.label === "plan" && j.status === "failed",
  );
  const boarded = c
    ? c.pages.filter((p) => {
        const b = boards(p);
        return b.blue && b.pencil;
      }).length
    : 0;
  const storyboarding = s.jobs.some(
    (j) =>
      j.label?.startsWith("name|") &&
      j.chapter === c?.id &&
      ["queued", "running"].includes(j.status),
  );
  return (
    <div className="chapters">
      {mode !== "storyboard" && (
        <form
          className="planForm"
          onSubmit={(e) => {
            e.preventDefault();
            void call({ type: "chapterPlan", number: next, ...form });
          }}
        >
          <h3>{t("planChapterN", { n: next })}</h3>
          {!s.project?.bible.premise && <p>{t("planNoPremise")}</p>}
          <div className="grid3">
            <label>
              {t("chapterTitle")}
              <input
                value={form.title}
                maxLength={120}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
              />
            </label>
            <label>
              {t("pageCount")}
              <input
                type="number"
                min={1}
                max={60}
                value={form.pages}
                onChange={(e) =>
                  setForm({
                    ...form,
                    pages: Math.min(
                      60,
                      Math.max(1, Number(e.target.value) || 1),
                    ),
                  })
                }
              />
            </label>
            <label>
              {t("structure")}
              <select
                value={form.structure}
                onChange={(e) =>
                  setForm({
                    ...form,
                    structure: e.target.value as Chapter["structure"],
                  })
                }
              >
                {(["kishotenketsu", "three-act", "free"] as const).map((k) => (
                  <option key={k} value={k}>
                    {t("struct_" + k)}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <label>
            {t("editorNotes")}
            <textarea
              rows={2}
              maxLength={4000}
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              placeholder={t("editorNotesHint")}
            />
          </label>
          <button className="primary" disabled={busy || !!planning}>
            <Sparkles />
            {planning
              ? t(planning.status) + " " + planning.progress + "%"
              : t("planWithProvider", {
                  provider: s.settings.planner === "codex" ? "Codex" : "Claude",
                })}
          </button>
          {failed && !planning && (
            <small role="alert">
              {t("planFailed", { detail: failed.detail ?? "" })}
            </small>
          )}
        </form>
      )}
      {mode === "storyboard" && !c && <p>{t("sb_noChapter")}</p>}
      {c && (
        <section className="chapterView">
          <div className="line divider">
            <h3>
              {c.title
                ? t("chapterTitled", { n: c.number, title: c.title })
                : t("chapterN", { n: c.number })}
            </h3>
            <div className="actions">
              <button
                className="primary"
                disabled={!c.pages.some((x) => x.names.length)}
                onClick={() => setReading(true)}
              >
                <BookOpen />
                {t("read")}
              </button>
              {chapters.length > 1 && (
                <select
                  aria-label={t("chapters")}
                  value={c.id}
                  onChange={(e) => select(e.target.value)}
                >
                  {chapters.map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.title
                        ? t("chapterTitled", { n: x.number, title: x.title })
                        : t("chapterN", { n: x.number })}
                    </option>
                  ))}
                </select>
              )}
              <button
                disabled={busy}
                onClick={() =>
                  call({ type: "chapterLayout", chapter: c.id, page: null })
                }
              >
                <LayoutGrid />
                {t("layOutAll")}
              </button>
              <button
                disabled={busy}
                onClick={() =>
                  confirm(t("deleteChapterConfirm")) &&
                  call({ type: "chapterDelete", id: c.id })
                }
              >
                <Trash2 />
                {t("delete")}
              </button>
            </div>
          </div>
          {reading && (
            <Reader {...props} chapter={c} close={() => setReading(false)} />
          )}
          <p>{c.synopsis}</p>
          {mode === "storyboard" && (
            <div className="sbAll">
              <button
                className="primary"
                disabled={busy || storyboarding || boarded === c.pages.length}
                onClick={() =>
                  call({
                    type: "storyboard",
                    chapter: c.id,
                    page: null,
                    redo: false,
                  })
                }
              >
                <PenLine />
                {t("sb_all")}
              </button>
              <progress max={c.pages.length} value={boarded} />
              <span>
                {t("sb_progress", { n: boarded, total: c.pages.length })}
              </span>
              {storyboarding && <small>{t("running")}</small>}
            </div>
          )}
          {mode === "all" && (
            <div className="actions">
              <label>
                {t("storyboardMedium")}{" "}
                <select
                  value={batchMedium}
                  onChange={(e) =>
                    setBatchMedium(e.target.value as "blue" | "pencil")
                  }
                >
                  <option value="pencil">{t("stage_graphite")}</option>
                  <option value="blue">{t("stage_blue")}</option>
                </select>
              </label>
              <button
                disabled={busy || !c.pages.some((p) => !p.names.length)}
                onClick={async () => {
                  for (const p of c.pages.filter(
                    (page) => !page.names.length,
                  )) {
                    if (
                      !(await call({
                        type: "chapterName",
                        chapter: c.id,
                        page: p.id,
                        medium: batchMedium,
                      }))
                    )
                      break;
                  }
                }}
              >
                {t("drawMissingNames")}
              </button>
            </div>
          )}
          {mode !== "storyboard" && (
            <div className="actions">
              <button
                disabled={busy || !!plotReviewing}
                onClick={() => call({ type: "chapterReview", chapter: c.id })}
              >
                <Sparkles />
                {plotReviewing
                  ? t(plotReviewing.status) + " " + plotReviewing.progress + "%"
                  : t("reviewPlot")}
              </button>
              {route?.name && (
                <small>
                  {t("aimingFor", { name: route.name, pages: route.pages })}
                </small>
              )}
            </div>
          )}
          {lastPlot && mode !== "storyboard" && <ReviewCard r={lastPlot} />}
          {mode === "all" && (
            <div className="submitBox">
              <div className="actions">
                <button
                  disabled={busy}
                  onClick={() => call({ type: "preflightRun", chapter: c.id })}
                >
                  <Check />
                  {t("runPreflight")}
                </button>
                <button
                  className="primary"
                  disabled={busy || !!packaging}
                  onClick={() =>
                    call({ type: "chapterPackage", chapter: c.id })
                  }
                >
                  <Sparkles />
                  {packaging
                    ? t(packaging.status) + " " + packaging.progress + "%"
                    : t("buildPackage")}
                </button>
              </div>
              {s.preflight?.chapter === c.id &&
                (s.preflight.findings.length ? (
                  <ul className="risks">
                    {s.preflight.findings.map((f, i) => (
                      <li key={i} className={f.severity}>
                        <strong>
                          <Sev s={f.severity} />{" "}
                          {f.page ? "p." + f.page + ": " : ""}
                          {t("pf_" + f.code)}
                        </strong>
                        {f.detail && <span>{f.detail}</span>}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="verdict ready-to-plot">{t("preflightClean")}</p>
                ))}
              {c.lastPackage && (
                <small className="report">
                  {t("lastPackage")} {c.lastPackage}
                </small>
              )}
            </div>
          )}
          <ol className="beats">
            {c.beats.map((b, i) => (
              <li key={i} className={"beat " + b.part}>
                <strong>{t("beat_" + b.part)}</strong>
                <small>
                  {t("pagesRange", { a: b.firstPage, b: b.lastPage })}
                </small>
                <span>{b.summary}</span>
              </li>
            ))}
          </ol>
          <div className="chapterGrid">
            {c.pages.map((cp) => (
              <PageCard key={cp.id} {...props} c={c} cp={cp} mode={mode} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
const detailKeys = [
  "age",
  "height",
  "want",
  "need",
  "flaw",
  "arc",
  "voice",
  "silhouette",
] as const;
type Details = Partial<Record<(typeof detailKeys)[number] | "role", string>>;
export function SheetThumb({
  api,
  character,
  sheet,
}: {
  api: Bridge;
  character: string;
  sheet: string;
}) {
  const [url, set] = useState("");
  useEffect(() => {
    void api
      .call({ type: "sheetPreview", character, sheet })
      .then((r) => set(r.preview ?? ""))
      .catch(() => {});
  }, [sheet]);
  return url ? (
    <a href={url} target="_blank" rel="noreferrer" className="sheetThumb">
      <img src={url} alt={t("refSheet")} />
    </a>
  ) : (
    <span className="sheetThumb" />
  );
}
export function Bible(props: Props & { hideSwitch?: boolean }) {
  const { s, call, busy, api } = props;
  const p = s.project!;
  const from = () => ({
    premise: p.bible.premise,
    themes: p.bible.themes.join(", "),
    tone: p.bible.tone,
    style: p.bible.style,
    setting: p.bible.world.setting,
    era: p.bible.world.era,
    rules: p.bible.world.rules.join("\n"),
    characters: p.characters,
    art: p.bible.art ?? defaultArtStyle(),
  });
  const bibleDraftKey = `mirai:bible-draft:${p.id}`;
  const [d, set] = useState<ReturnType<typeof from>>(() => {
    try {
      const cached = sessionStorage.getItem(bibleDraftKey);
      return cached ? { ...from(), ...JSON.parse(cached) } : from();
    } catch {
      return from();
    }
  });
  const [saved, setSaved] = useState(from);
  useEffect(() => {
    if (JSON.stringify(d) !== JSON.stringify(saved))
      sessionStorage.setItem(bibleDraftKey, JSON.stringify(d));
    else sessionStorage.removeItem(bibleDraftKey);
  }, [d, saved, bibleDraftKey]);
  const dirty = JSON.stringify(d) !== JSON.stringify(saved);
  // the scaffold or a finished sheet changed the project: refresh unless mid-edit
  const key = JSON.stringify([p.bible, p.characters]);
  useEffect(() => {
    const next = from();
    setSaved(next);
    if (!dirty) set(next);
  }, [key]);
  const save = () =>
    call({
      type: "bibleSave",
      premise: d.premise,
      themes: d.themes
        .split(",")
        .map((x) => x.trim())
        .filter(Boolean)
        .slice(0, 30),
      tone: d.tone,
      style: d.style,
      art: d.art,
      world: {
        setting: d.setting,
        era: d.era,
        rules: d.rules
          .split("\n")
          .map((x) => x.trim())
          .filter(Boolean)
          .slice(0, 12),
      },
      characters: d.characters,
      poses: p.poses,
    });
  const ch = (i: number, patch: Partial<(typeof d.characters)[number]>) =>
    set({
      ...d,
      characters: d.characters.map((c, j) =>
        j === i ? { ...c, ...patch } : c,
      ),
    });
  const det = (i: number, k: keyof Details, v: string) =>
    ch(i, {
      details: { ...((d.characters[i].details ?? {}) as Details), [k]: v },
    });
  const sheetJobs = s.jobs.filter(
    (j) =>
      j.label?.startsWith("sheet|") && ["queued", "running"].includes(j.status),
  );
  return (
    <div className="bible">
      <EditorDesk {...props} thread="settings" hideSwitch={props.hideSwitch} />
      <h3>{t("bibleTitle")}</h3>
      <label>
        {t("premise")}
        <textarea
          rows={6}
          value={d.premise}
          maxLength={50000}
          onChange={(e) => set({ ...d, premise: e.target.value })}
        />
      </label>
      <div className="grid3">
        <label>
          {t("themes")}
          <input
            value={d.themes}
            onChange={(e) => set({ ...d, themes: e.target.value })}
            placeholder={t("themesHint")}
          />
        </label>
        <label>
          {t("tone")}
          <input
            value={d.tone}
            maxLength={400}
            onChange={(e) => set({ ...d, tone: e.target.value })}
          />
        </label>
        <label>
          {t("styleGuide")}
          <input
            value={d.style}
            maxLength={1000}
            onChange={(e) => set({ ...d, style: e.target.value })}
          />
        </label>
      </div>
      <fieldset className="artStyle">
        <legend>{t("artStyle")}</legend>
        <div className="grid3">
          {(
            [
              ["detail", ["simple", "standard", "detailed"]],
              ["faces", ["manga", "semi-real"]],
              ["backgrounds", ["minimal", "simplified", "full"]],
              ["line", ["bold", "varied", "scratchy", "fine"]],
              ["blacks", ["light", "balanced", "heavy"]],
            ] as const
          ).map(([k, opts]) => (
            <label key={k}>
              {t("art_" + k)}
              <select
                aria-label={t("art_" + k)}
                value={d.art[k]}
                onChange={(e) =>
                  set({ ...d, art: { ...d.art, [k]: e.target.value } })
                }
              >
                {opts.map((o) => (
                  <option key={o} value={o}>
                    {t("art_" + k + "_" + o)}
                  </option>
                ))}
              </select>
            </label>
          ))}
        </div>
        <label>
          {t("art_notes")}
          <input
            value={d.art.notes}
            maxLength={600}
            placeholder={t("art_notesHint")}
            onChange={(e) =>
              set({ ...d, art: { ...d.art, notes: e.target.value } })
            }
          />
        </label>
      </fieldset>
      <div className="grid3">
        <label>
          {t("worldSetting")}
          <textarea
            rows={3}
            maxLength={1200}
            value={d.setting}
            onChange={(e) => set({ ...d, setting: e.target.value })}
          />
        </label>
        <label>
          {t("worldEra")}
          <input
            value={d.era}
            maxLength={200}
            onChange={(e) => set({ ...d, era: e.target.value })}
          />
        </label>
        <label>
          {t("worldRules")}
          <textarea
            rows={3}
            value={d.rules}
            onChange={(e) => set({ ...d, rules: e.target.value })}
            placeholder={t("oneRulePerLine")}
          />
        </label>
      </div>
      <h3>{t("cast")}</h3>
      {d.characters.map((c, i) => {
        const x = (c.details ?? {}) as Details;
        const drawing = sheetJobs.find((j) => j.label === "sheet|" + c.id);
        return (
          <fieldset key={c.id} className="toolGroup castBlock">
            <legend>{c.name || t("newCharacter")}</legend>
            <div className="grid3">
              <label>
                {t("charName")}
                <input
                  value={c.name}
                  maxLength={60}
                  onChange={(e) => ch(i, { name: e.target.value })}
                />
              </label>
              <label>
                {t("charRole")}
                <select
                  value={x.role ?? ""}
                  onChange={(e) => det(i, "role", e.target.value)}
                >
                  <option value="">{t("assign_none")}</option>
                  {roles.map((r) => (
                    <option key={r} value={r}>
                      {t("role_c_" + r)}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                {t("ageHeight")}
                <span className="pair">
                  <input
                    aria-label={t("age")}
                    value={x.age ?? ""}
                    maxLength={30}
                    onChange={(e) => det(i, "age", e.target.value)}
                  />
                  <input
                    aria-label={t("height")}
                    value={x.height ?? ""}
                    maxLength={30}
                    onChange={(e) => det(i, "height", e.target.value)}
                  />
                </span>
              </label>
            </div>
            <div className="grid3">
              {(
                ["want", "need", "flaw", "arc", "voice", "silhouette"] as const
              ).map((k) => (
                <label key={k}>
                  {t(k === "want" ? "wants" : k === "need" ? "needs" : k)}
                  <textarea
                    rows={2}
                    maxLength={600}
                    value={x[k] ?? ""}
                    onChange={(e) => det(i, k, e.target.value)}
                  />
                </label>
              ))}
            </div>
            <div className="grid2">
              <label>
                {t("profile")}
                <textarea
                  rows={2}
                  maxLength={2000}
                  value={c.profile}
                  onChange={(e) => ch(i, { profile: e.target.value })}
                  placeholder={t("profileHint")}
                />
              </label>
              <label>
                {t("look")}
                <textarea
                  rows={2}
                  maxLength={1000}
                  value={c.look}
                  onChange={(e) => ch(i, { look: e.target.value })}
                  placeholder={t("lookHint")}
                />
              </label>
            </div>
            <div className="sheets">
              {c.sheets.map((sh) => (
                <SheetThumb key={sh} api={api} character={c.id} sheet={sh} />
              ))}
            </div>
            <div className="actions">
              <button
                disabled={
                  busy ||
                  dirty ||
                  !!drawing ||
                  !c.look.trim() ||
                  !p.characters.some((y) => y.id === c.id)
                }
                onClick={() =>
                  call({ type: "characterSheet", character: c.id })
                }
              >
                <Sparkles />
                {drawing
                  ? t(drawing.status) + " " + drawing.progress + "%"
                  : t("drawSheet")}
              </button>
              <small>{t("sheetReferenceNote")}</small>
              <button
                className="icon"
                aria-label={t("remove")}
                onClick={() =>
                  set({
                    ...d,
                    characters: d.characters.filter((_, j) => j !== i),
                  })
                }
              >
                <Trash2 />
              </button>
            </div>
          </fieldset>
        );
      })}
      <div className="actions">
        <button
          onClick={() =>
            set({
              ...d,
              characters: [
                ...d.characters,
                {
                  id: crypto.randomUUID(),
                  name: "",
                  images: [],
                  profile: "",
                  look: "",
                  sheets: [],
                  expressions: [],
                  outfits: [],
                },
              ],
            })
          }
        >
          <Plus />
          {t("addCharacter")}
        </button>
        <button className="primary" disabled={busy || !dirty} onClick={save}>
          <Check />
          {t(dirty ? "saveBible" : "saved")}
        </button>
      </div>
    </div>
  );
}
function Poses({ s, call, busy }: Props) {
  const p = s.project!;
  const [list, set] = useState(p.poses);
  const [form, setForm] = useState({ name: "", tags: "", text: "" });
  const save = (poses: typeof list) =>
    call({
      type: "bibleSave",
      themes: p.bible.themes,
      tone: p.bible.tone,
      style: p.bible.style,
      characters: p.characters,
      poses,
    });
  return (
    <div className="poses">
      <div className="actions">
        <button
          disabled={busy}
          onClick={async () => {
            const have = new Set(list.map((x) => x.id));
            const next = [
              ...list,
              ...posePresets
                .filter((x) => !have.has(x.id))
                .map((x) => ({ ...x, images: [] })),
            ];
            if (await save(next)) set(next);
          }}
        >
          <Plus />
          {t("addPresetPoses", { n: posePresets.length })}
        </button>
      </div>
      <ul className="poseList">
        {list.map((x) => (
          <li key={x.id}>
            <strong>{x.name}</strong> <small>{x.tags.join(", ")}</small>
            <p>{x.text}</p>
            <button
              className="icon"
              aria-label={t("remove")}
              disabled={busy}
              onClick={async () => {
                const next = list.filter((y) => y.id !== x.id);
                if (await save(next)) set(next);
              }}
            >
              <Trash2 />
            </button>
          </li>
        ))}
      </ul>
      <form
        className="grid3"
        onSubmit={async (e) => {
          e.preventDefault();
          const next = [
            ...list,
            {
              id: "pose-" + Date.now().toString(36),
              name: form.name.trim(),
              tags: form.tags
                .split(",")
                .map((x) => x.trim())
                .filter(Boolean),
              text: form.text.trim(),
              images: [],
            },
          ];
          if (await save(next)) {
            set(next);
            setForm({ name: "", tags: "", text: "" });
          }
        }}
      >
        <label>
          {t("poseName")}
          <input
            required
            value={form.name}
            maxLength={80}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
          />
        </label>
        <label>
          {t("poseTags")}
          <input
            value={form.tags}
            onChange={(e) => setForm({ ...form, tags: e.target.value })}
          />
        </label>
        <label>
          {t("poseText")}
          <input
            required
            value={form.text}
            maxLength={600}
            onChange={(e) => setForm({ ...form, text: e.target.value })}
          />
        </label>
        <button disabled={busy}>
          <Plus />
          {t("addPose")}
        </button>
      </form>
    </div>
  );
}
export function Board({ s, call, busy }: Props) {
  const chapters = s.project?.series.chapters ?? [];
  const [sel, select] = useState("");
  const c = chapters.find((x) => x.id === sel) ?? chapters.at(-1);
  useEffect(() => {
    if (c) void call({ type: "boardStatus", chapter: c.id });
  }, [c?.id, s.jobs.filter((j) => j.status === "complete").length]);
  if (!c) return <p>{t("boardEmpty")}</p>;
  const cols = boardColumns.map((col) => ({
    col,
    pages: c.pages.filter(
      (p) => boardColumn(p, s.board?.[p.id] ?? null) === col,
    ),
  }));
  const done = cols.at(-1)!.pages.length;
  return (
    <div className="board">
      <div className="line">
        {chapters.length > 1 && (
          <select
            aria-label={t("chapters")}
            value={c.id}
            onChange={(e) => select(e.target.value)}
          >
            {chapters.map((x) => (
              <option key={x.id} value={x.id}>
                {x.title
                  ? t("chapterTitled", { n: x.number, title: x.title })
                  : t("chapterN", { n: x.number })}
              </option>
            ))}
          </select>
        )}
        <progress
          max={c.pages.length}
          value={done}
          aria-label={t("chapterProgress")}
        />
        <span>{t("pagesDone", { n: done, total: c.pages.length })}</span>
      </div>
      <div className="boardColumns">
        {cols.map(({ col, pages }) => (
          <section key={col} aria-label={t("col_" + col)}>
            <h4>
              {t("col_" + col)} <small>{pages.length}</small>
            </h4>
            {pages.map((p) => {
              const st = s.board?.[p.id];
              const overdue =
                p.due &&
                p.due < new Date().toISOString().slice(0, 10) &&
                col !== "done";
              return (
                <article key={p.id} className={overdue ? "overdue" : ""}>
                  <strong>{t("pageN", { n: p.number })}</strong>
                  <small>{p.purpose}</small>
                  {st && (
                    <small>
                      {t("stageCounts", {
                        b: st.blue,
                        g: st.graphite,
                        i: st.ink,
                        n: st.panels,
                      })}
                    </small>
                  )}
                  <label>
                    {t("due")}
                    <input
                      type="date"
                      disabled={busy}
                      value={p.due ?? ""}
                      onChange={(e) =>
                        call({
                          type: "chapterSave",
                          chapter: {
                            ...c,
                            pages: c.pages.map((x) =>
                              x.id === p.id
                                ? { ...x, due: e.target.value || null }
                                : x,
                            ),
                          },
                        })
                      }
                    />
                  </label>
                </article>
              );
            })}
          </section>
        ))}
      </div>
    </div>
  );
}
function Conversations({ api, s }: Props) {
  const [threads, setThreads] = useState<NonNullable<State["editorHistory"]>>(
    [],
  );
  useEffect(() => {
    let live = true;
    setThreads([]);
    void api
      .call({ type: "editorHistory", thread: "concept" })
      .then((state) => {
        if (live) setThreads(state.editorHistory ?? []);
      });
    return () => {
      live = false;
    };
  }, [
    api,
    s.project?.id,
    s.jobs.filter((j) => j.status === "complete").length,
  ]);
  return (
    <div>
      {threads.length === 0 && <p>{t("historyEmpty")}</p>}
      {threads.map((thread) => (
        <details key={thread.id}>
          <summary>
            {thread.id}{" "}
            <small>{t("messagesCount", { n: thread.messages.length })}</small>
          </summary>
          {thread.messages.map((message, i) => (
            <div className={"msg " + message.role} key={i}>
              <small>
                {t(message.role === "user" ? "you" : "editorName")}{" "}
                <time className="muted">
                  {new Date(message.at).toLocaleString()}
                </time>
              </small>
              <Markdown text={message.text} />
            </div>
          ))}
        </details>
      ))}
    </div>
  );
}
const tabs = [
  "studio",
  "guide",
  "docs",
  "editor",
  "bible",
  "route",
  "chapters",
  "poses",
  "board",
  "history",
] as const;
type Tab = (typeof tabs)[number];
export function StoryDesk(props: Props) {
  const [tab, setTab] = useState<Tab>(() => {
    const saved = sessionStorage.getItem(`mirai:tab:${props.s.project?.id}`);
    return tabs.includes(saved as Tab) ? (saved as Tab) : "studio";
  });
  useEffect(() => {
    if (props.s.project)
      sessionStorage.setItem(`mirai:tab:${props.s.project.id}`, tab);
  }, [tab, props.s.project?.id]);
  if (!props.s.project) return null;
  return (
    <section className="storyDesk">
      <div className="line divider">
        <h2>{t("planning")}</h2>
        <div className="stageTabs" role="tablist" aria-label={t("planning")}>
          {tabs.map((k) => (
            <button
              key={k}
              role="tab"
              aria-selected={tab === k}
              onClick={() => setTab(k)}
            >
              {t("tab_" + k)}
            </button>
          ))}
        </div>
      </div>
      {tab === "studio" ? (
        <Studio {...props} />
      ) : tab === "guide" ? (
        <Guide {...props} />
      ) : tab === "docs" ? (
        <Documents {...props} />
      ) : tab === "editor" ? (
        <EditorDesk
          key={props.s.project.id + ":concept"}
          {...props}
          onPitchApplied={() => setTab("bible")}
        />
      ) : tab === "route" ? (
        <EditorDesk
          key={props.s.project.id + ":route"}
          {...props}
          thread="route"
        />
      ) : tab === "chapters" ? (
        <Chapters {...props} />
      ) : tab === "bible" ? (
        <Bible key={props.s.project.id} {...props} />
      ) : tab === "poses" ? (
        <Poses {...props} />
      ) : tab === "history" ? (
        <Conversations {...props} />
      ) : (
        <Board {...props} />
      )}
    </section>
  );
}
