import { useEffect, useMemo, useState } from "react";
import {
  Plus,
  Printer,
  Trash2,
  Check,
  Ruler,
  Rows3,
  Columns3,
  Merge,
  Square,
  Sparkles,
  Maximize,
  Wrench,
  Stamp,
} from "lucide-react";
import { StagePanel, RealSize, useStageImages, currentOf } from "./StagePanel";
import { Workflows } from "./Workflows";
import { DrawingPanel, useDrawingPreview } from "./DrawingPanel";
import { lettersSvg, type Letter } from "../../packages/core/letters";
import { TonePanel } from "./TonePanel";
import { LetterPanel } from "./LetterPanel";
import { Templates } from "./Templates";
import {
  stageNames,
  previousStage,
  printStages,
  type StageName,
  type PrintStage,
} from "../../packages/core/stages";
import { findProfile, needsTransfer } from "../../packages/core/materials";
import type { Bridge, Request, State } from "../../packages/core/ipc";
import {
  templates,
  newPage,
  layout,
  splitPanel,
  mergePanel,
  editSplit,
  editPanel,
  leaves,
  touching,
  bbox,
  ratioAt,
  uid,
  type Page,
  type Pt,
  type Assignment,
  type Edges,
  type Mood,
} from "../../packages/core/layout";
import {
  presets,
  findPaper,
  fitScale,
  printable,
  correction,
  round,
  type Paper,
  type Rect,
} from "../../packages/core/paper";
import i18n from "../../packages/i18n";
const t = (k: string, v: Record<string, unknown> = {}) =>
  String(i18n.t(k, v as never));
type Props = {
  api: Bridge;
  s: State;
  call: (r: Request) => Promise<boolean>;
  busy: boolean;
};
const points = (poly: Pt[]) =>
  poly.map((p) => p.map((v) => round(v, 3)).join(",")).join(" ");
const box = (r: Rect, cls: string) => (
  <rect className={cls} x={r.x} y={r.y} width={r.w} height={r.h} />
);
/** The sheet with paper guides and panels, in mm. */
function Sheet({
  p,
  direction,
  papers,
  children,
  thumb,
  selected,
  pick,
  images = {},
  layers = {},
  selectedLetter,
}: {
  selectedLetter?: string;
  p: Page;
  direction: "rtl" | "ltr";
  papers: Paper[];
  children?: React.ReactNode;
  thumb?: boolean;
  selected?: string;
  pick?: (id: string) => void;
  images?: Record<string, string>;
  // stage image per panel id, drawn instead of the scene crop
  layers?: Record<string, string>;
}) {
  const { panels, geometry: g } = layout(p, direction, papers);
  const sheets = p.spread ? [0, 1] : [0];
  const W = g.sheet.w * sheets.length;
  return (
    <svg
      className={thumb ? "pageThumb" : "pageSheet"}
      viewBox={"0 0 " + W + " " + g.sheet.h}
      role={thumb ? "presentation" : "img"}
      aria-label={thumb ? undefined : t("pageCanvas")}
    >
      {sheets.map((i) => (
        <g key={i} transform={"translate(" + i * g.sheet.w + " 0)"}>
          <rect className="paper" width={g.sheet.w} height={g.sheet.h} />
          {!thumb && g.bleed && box(g.bleed, "guide thin")}
          {!thumb && g.trim && box(g.trim, "guide")}
          {!thumb && box(g.frame, "guide dash")}
        </g>
      ))}
      <defs>
        {panels.map((x) => (
          <clipPath key={x.id} id={"clip-" + x.id}>
            <polygon points={points(x.poly)} />
          </clipPath>
        ))}
      </defs>
      {panels.map((x) => {
        const b = bbox(x.poly),
          a = p.assign[x.id],
          src = a?.kind === "scene" ? images[a.version] : undefined;
        let img = null;
        if (layers[x.id])
          img = (
            <image
              href={layers[x.id]}
              x={b.x}
              y={b.y}
              width={b.w}
              height={b.h}
              preserveAspectRatio="none"
              clipPath={"url(#clip-" + x.id + ")"}
            />
          );
        else if (src && a?.kind === "scene") {
          const w = b.w * a.zoom,
            h = b.h * a.zoom;
          const ix = Math.min(
              b.x,
              Math.max(b.x + b.w - w, b.x + b.w / 2 - w * a.x),
            ),
            iy = Math.min(
              b.y,
              Math.max(b.y + b.h - h, b.y + b.h / 2 - h * a.y),
            );
          img = (
            <image
              href={src}
              x={ix}
              y={iy}
              width={w}
              height={h}
              preserveAspectRatio="xMidYMid slice"
              clipPath={"url(#clip-" + x.id + ")"}
            />
          );
        }
        return (
          <g key={x.id}>
            {img}
            <polygon
              className={
                "panel" +
                (x.border ? "" : " borderless") +
                (selected === x.id ? " on" : "")
              }
              points={points(x.poly)}
              style={{ strokeWidth: x.border ? p.border : 0.3 }}
              onClick={pick && (() => pick(x.id))}
              aria-label={pick ? t("panelN", { n: x.order }) : undefined}
              role={pick ? "button" : undefined}
            />
            {!thumb && (
              <text className="num" x={b.x + 3} y={b.y + 8}>
                {x.order}
                {a
                  ? " · " +
                    (a.kind === "shot"
                      ? t("cam_" + a.camera)
                      : t("assign_" + a.kind))
                  : ""}
              </text>
            )}
          </g>
        );
      })}
      {!thumb && p.letters.length > 0 && (
        <g
          className="letters"
          dangerouslySetInnerHTML={{
            __html: lettersSvg(
              p.letters as unknown as Letter[],
              1,
              selectedLetter,
            ),
          }}
        />
      )}
      {children}
    </svg>
  );
}
function Picker({
  s,
  call,
  done,
}: {
  s: State;
  call: Props["call"];
  done: () => void;
}) {
  const papers = s.project?.papers ?? [];
  const [paper, setPaper] = useState(
      s.project?.defaults.paper ?? presets[0].id,
    ),
    [count, setCount] = useState("all"),
    [mood, setMood] = useState<"all" | Mood>("all"),
    [title, setTitle] = useState(""),
    [choice, choose] = useState("classic-5");
  const direction = s.project?.direction ?? "rtl";
  const shown = templates.filter(
    (x) =>
      (mood === "all" || x.mood === mood) &&
      (count === "all" ||
        (count === "1" && x.count === 1) ||
        (count === "2-3" && x.count >= 2 && x.count <= 3) ||
        (count === "4-5" && x.count >= 4 && x.count <= 5) ||
        (count === "6+" && x.count >= 6)),
  );
  // Thumbnails are stable per mount; ids inside are throwaway.
  const samples = useMemo(
    () =>
      Object.fromEntries(
        templates.map((x) => [
          x.id,
          newPage(x.id, paper, "", crypto.randomUUID(), ""),
        ]),
      ),
    [paper],
  );
  return (
    <form
      className="picker"
      onSubmit={async (e) => {
        e.preventDefault();
        if (await call({ type: "pageCreate", template: choice, paper, title }))
          done();
      }}
    >
      <div className="sceneBar">
        <label>
          {t("paper")}
          <select value={paper} onChange={(e) => setPaper(e.target.value)}>
            {[...presets, ...papers].map((x) => (
              <option key={x.id} value={x.id}>
                {x.custom ? x.name : t("paper_" + x.id)}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t("panelCount")}
          <select value={count} onChange={(e) => setCount(e.target.value)}>
            {["all", "1", "2-3", "4-5", "6+"].map((k) => (
              <option key={k} value={k}>
                {k === "all" ? t("any") : k}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t("mood")}
          <select
            value={mood}
            onChange={(e) => setMood(e.target.value as typeof mood)}
          >
            {(["all", "calm", "action", "dramatic"] as const).map((k) => (
              <option key={k} value={k}>
                {k === "all" ? t("any") : t("mood_" + k)}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="templateGrid" role="radiogroup" aria-label={t("layouts")}>
        {shown.map((x) => (
          <button
            type="button"
            key={x.id}
            role="radio"
            aria-checked={choice === x.id}
            aria-label={t("tpl_" + x.id)}
            onClick={() => choose(x.id)}
          >
            <Sheet
              p={samples[x.id]}
              direction={direction}
              papers={papers}
              thumb
            />
            <span>{t("tpl_" + x.id)}</span>
            <small>{t("panels", { n: x.count })}</small>
          </button>
        ))}
      </div>
      <label>
        {t("pageTitle")}
        <input
          value={title}
          maxLength={120}
          onChange={(e) => setTitle(e.target.value)}
        />
      </label>
      <div className="actions">
        <button
          className="primary"
          disabled={!shown.some((x) => x.id === choice)}
        >
          {t("createPage")}
        </button>
        <button type="button" onClick={done}>
          {t("cancel")}
        </button>
      </div>
    </form>
  );
}
function Assign({
  value,
  set,
  s,
}: {
  value: Assignment | undefined;
  set: (a: Assignment | undefined) => void;
  s: State;
}) {
  const scenes = (s.scenes ?? []).filter((x) => x.versions.length);
  const poses = s.project?.poses ?? [];
  const kind = value?.kind ?? "none";
  return (
    <>
      <label>
        {t("assignment")}
        <select
          value={kind}
          onChange={(e) => {
            const k = e.target.value;
            const sc = scenes[0];
            set(
              k === "scene" && sc
                ? {
                    kind: "scene",
                    scene: sc.id,
                    version: sc.approved ?? sc.versions.at(-1)!.id,
                    x: 0.5,
                    y: 0.5,
                    zoom: 1,
                  }
                : k === "shot"
                  ? {
                      kind: "shot",
                      text: t("shotDefault"),
                      camera: "mid",
                      angle: "eye",
                    }
                  : k === "pose" && poses[0]
                    ? { kind: "pose", pose: poses[0].id }
                    : undefined,
            );
          }}
        >
          <option value="none">{t("assign_none")}</option>
          <option value="scene" disabled={!scenes.length}>
            {t("assign_scene")}
          </option>
          <option value="shot">{t("assign_shot")}</option>
          <option value="pose" disabled={!poses.length}>
            {t("assign_pose")}
          </option>
        </select>
      </label>
      {!scenes.length && <small>{t("noScenesYet")}</small>}
      {value?.kind === "scene" && (
        <>
          <label>
            {t("scenes")}
            <select
              value={value.scene}
              onChange={(e) => {
                const sc = scenes.find((x) => x.id === e.target.value)!;
                set({
                  ...value,
                  scene: sc.id,
                  version: sc.approved ?? sc.versions.at(-1)!.id,
                });
              }}
            >
              {scenes.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.title}
                </option>
              ))}
            </select>
          </label>
          <label>
            {t("image")}
            <select
              value={value.version}
              onChange={(e) => set({ ...value, version: e.target.value })}
            >
              {scenes
                .find((x) => x.id === value.scene)
                ?.versions.map((v, i) => (
                  <option key={v.id} value={v.id}>
                    v{i + 1}
                    {scenes.find((x) => x.id === value.scene)?.approved === v.id
                      ? " · " + t("approved")
                      : ""}
                  </option>
                ))}
            </select>
          </label>
          {(["x", "y", "zoom"] as const).map((k) => (
            <label key={k}>
              {t("crop_" + k)}
              <input
                type="range"
                min={k === "zoom" ? 1 : 0}
                max={k === "zoom" ? 4 : 1}
                step={0.01}
                value={value[k]}
                onChange={(e) => set({ ...value, [k]: Number(e.target.value) })}
              />
            </label>
          ))}
        </>
      )}
      {value?.kind === "shot" && (
        <>
          <label>
            {t("shotText")}
            <textarea
              rows={3}
              maxLength={2000}
              value={value.text}
              onChange={(e) => set({ ...value, text: e.target.value })}
            />
          </label>
          <label>
            {t("camera")}
            <select
              value={value.camera}
              onChange={(e) =>
                set({ ...value, camera: e.target.value as typeof value.camera })
              }
            >
              {(["establishing", "mid", "close", "extreme"] as const).map(
                (k) => (
                  <option key={k} value={k}>
                    {t("cam_" + k)}
                  </option>
                ),
              )}
            </select>
          </label>
          <label>
            {t("angle")}
            <select
              value={value.angle}
              onChange={(e) =>
                set({ ...value, angle: e.target.value as typeof value.angle })
              }
            >
              {(["eye", "high", "low", "dutch", "bird", "worm"] as const).map(
                (k) => (
                  <option key={k} value={k}>
                    {t("ang_" + k)}
                  </option>
                ),
              )}
            </select>
          </label>
        </>
      )}
      {value?.kind === "pose" && (
        <label>
          {t("pose")}
          <select
            value={value.pose}
            onChange={(e) => set({ ...value, pose: e.target.value })}
          >
            {poses.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}
              </option>
            ))}
          </select>
        </label>
      )}
    </>
  );
}
function Editor({ saved, api, s, call, busy }: Props & { saved: Page }) {
  const [draft, write] = useState(saved),
    [sel, select] = useState<{ kind: "panel" | "split"; id: string } | null>(
      null,
    ),
    [images, store] = useState<Record<string, string>>({});
  const [view, setView] = useState<"layout" | "drawing" | StageName>("layout"),
    [real, showReal] = useState(false),
    [printStage, setPrintStage] = useState<PrintStage>("frames"),
    [letterSel, selectLetter] = useState<string | null>(null),
    [dragLetter, setDragLetter] = useState<{
      id: string;
      x: number;
      y: number;
    } | null>(null),
    [batch, setBatch] = useState<StageName>("blue"),
    [dpi, setDpi] = useState<300 | 350 | 600>(350);
  // Every state refresh is a fresh copy; only reset the draft when the saved page really changed.
  const savedKey = JSON.stringify(saved);
  useEffect(() => write(saved), [savedKey]);
  // Stage data for this page: on open, and whenever one of its jobs finishes.
  const finished = s.jobs.filter(
    (j) => j.page === saved.id && j.status === "complete",
  ).length;
  useEffect(() => {
    void call({ type: "stageLoad", page: saved.id });
  }, [saved.id, finished]);
  const stageStore = s.stages?.page === saved.id ? s.stages : undefined;
  const profile = findProfile(
    s.project?.defaults.materials,
    s.settings.profiles,
  );
  const papers = s.project?.papers ?? [],
    direction = s.project?.direction ?? "rtl";
  const dirty = JSON.stringify(draft) !== JSON.stringify(saved);
  const L = layout(draft, direction, papers);
  const layerIds = L.panels.map((x) =>
    view === "layout" || view === "drawing"
      ? null
      : currentOf(stageStore, x.id, view)?.id,
  );
  const drawingUrl = useDrawingPreview(
    api,
    saved.id,
    s.drawing?.page === saved.id ? s.drawing.current : null,
  );
  const stageImg = useStageImages(api, saved.id, layerIds);
  const layers = Object.fromEntries(
    L.panels.flatMap((x, i) => {
      const url = stageImg(layerIds[i]);
      return url ? [[x.id, url]] : [];
    }),
  );
  const panel =
    sel?.kind === "panel" ? L.panels.find((x) => x.id === sel.id) : undefined;
  const handle =
    sel?.kind === "split" ? L.handles.find((x) => x.id === sel.id) : undefined;
  const splitNode = (() => {
    const find = (n: Page["root"]): Page["root"] | undefined =>
      n.kind === "split"
        ? n.id === sel?.id
          ? n
          : (find(n.a) ?? find(n.b))
        : undefined;
    return handle ? find(draft.root) : undefined;
  })();
  const inset = panel?.inset
    ? draft.insets.find((i) => i.id === panel.id)
    : undefined;
  const edges: Edges | undefined =
    panel && !panel.inset
      ? touching(
          layout(
            {
              ...draft,
              root: editPanel(draft.root, panel.id, {
                bleed: { top: false, right: false, bottom: false, left: false },
              }),
            },
            direction,
            papers,
          ).panels.find((x) => x.id === panel.id)!.poly,
          L.frame,
        )
      : undefined;
  // Load scene images used by assignments.
  useEffect(() => {
    for (const a of Object.values(draft.assign))
      if (a.kind === "scene" && !images[a.version])
        void api
          .call({ type: "scenePreview", scene: a.scene, asset: a.version })
          .then(
            (r) =>
              r.preview && store((m) => ({ ...m, [a.version]: r.preview! })),
          )
          .catch(() => {});
  }, [draft.assign]);
  const svgPoint = (e: React.PointerEvent): Pt => {
    const el = (e.currentTarget as SVGElement).ownerSVGElement!;
    const m = el.getScreenCTM()!.inverse();
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m);
    return [p.x, p.y];
  };
  const leafIds = leaves(draft.root).map((l) => l.id);
  const canMerge = panel && !panel.inset && leafIds.length > 1;
  return (
    <div className="sceneEditor">
      <div className="sceneCanvas">
        <div
          className="pageStage"
          onPointerDown={(e) => {
            const g = (e.target as Element).closest("[data-letter]");
            const svgEl = (e.currentTarget as HTMLElement).querySelector(
              "svg.pageSheet",
            ) as SVGSVGElement | null;
            if (!g || !svgEl) return;
            const pt = new DOMPoint(e.clientX, e.clientY).matrixTransform(
              svgEl.getScreenCTM()!.inverse(),
            );
            const id = g.getAttribute("data-letter")!;
            selectLetter(id);
            setDragLetter({ id, x: pt.x, y: pt.y });
            (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
            e.stopPropagation();
          }}
          onPointerMove={(e) => {
            if (!dragLetter) return;
            const svgEl = (e.currentTarget as HTMLElement).querySelector(
              "svg.pageSheet",
            ) as SVGSVGElement | null;
            if (!svgEl) return;
            const pt = new DOMPoint(e.clientX, e.clientY).matrixTransform(
              svgEl.getScreenCTM()!.inverse(),
            );
            const dx = pt.x - dragLetter.x,
              dy = pt.y - dragLetter.y;
            setDragLetter({ ...dragLetter, x: pt.x, y: pt.y });
            write({
              ...draft,
              letters: (draft.letters as unknown as Letter[]).map((l) =>
                l.id === dragLetter.id
                  ? {
                      ...l,
                      x: l.x + dx,
                      y: l.y + dy,
                      tail: l.tail ? [l.tail[0] + dx, l.tail[1] + dy] : null,
                    }
                  : l,
              ) as unknown as Page["letters"],
            });
          }}
          onPointerUp={() => setDragLetter(null)}
        >
          {view === "drawing" && drawingUrl ? (
            <img
              className="drawingView"
              src={drawingUrl}
              alt={t("yourDrawing")}
            />
          ) : (
            <Sheet
              p={draft}
              direction={direction}
              papers={papers}
              selected={sel?.kind === "panel" ? sel.id : undefined}
              pick={(id) => select({ kind: "panel", id })}
              images={images}
              layers={layers}
              selectedLetter={letterSel ?? undefined}
            >
              {L.handles.map((h) => (
                <line
                  key={h.id}
                  className={"gutter" + (sel?.id === h.id ? " on" : "")}
                  x1={h.line[0][0]}
                  y1={h.line[0][1]}
                  x2={h.line[1][0]}
                  y2={h.line[1][1]}
                  role="slider"
                  aria-label={t("gutterHandle")}
                  aria-valuenow={Math.round(
                    ratioAt(h, [
                      (h.line[0][0] + h.line[1][0]) / 2,
                      (h.line[0][1] + h.line[1][1]) / 2,
                    ]) * 100,
                  )}
                  tabIndex={0}
                  onPointerDown={(e) => {
                    (e.currentTarget as Element).setPointerCapture(e.pointerId);
                    select({ kind: "split", id: h.id });
                  }}
                  onPointerMove={(e) => {
                    if (
                      !(e.currentTarget as Element).hasPointerCapture(
                        e.pointerId,
                      )
                    )
                      return;
                    const ratio = ratioAt(h, svgPoint(e));
                    write((d) => ({
                      ...d,
                      root: editSplit(d.root, h.id, { ratio }),
                    }));
                  }}
                  onKeyDown={(e) => {
                    const step = {
                      ArrowUp: -0.01,
                      ArrowLeft: -0.01,
                      ArrowDown: 0.01,
                      ArrowRight: 0.01,
                    }[e.key];
                    if (!step) return;
                    e.preventDefault();
                    select({ kind: "split", id: h.id });
                    write((d) => {
                      const find = (n: Page["root"]): number | undefined =>
                        n.kind === "split"
                          ? n.id === h.id
                            ? n.ratio
                            : (find(n.a) ?? find(n.b))
                          : undefined;
                      return {
                        ...d,
                        root: editSplit(d.root, h.id, {
                          ratio: (find(d.root) ?? 0.5) + step,
                        }),
                      };
                    });
                  }}
                />
              ))}
            </Sheet>
          )}
        </div>
        <div className="sceneBar">
          <label>
            {t("showOnPage")}
            <select
              value={view}
              onChange={(e) => setView(e.target.value as typeof view)}
            >
              <option value="layout">{t("view_layout")}</option>
              <option value="drawing">{t("yourDrawing")}</option>
              {stageNames.map((n) => (
                <option key={n} value={n}>
                  {t("stage_" + n)}
                </option>
              ))}
            </select>
          </label>
          <button onClick={() => showReal(true)}>
            <Maximize />
            {t("realSize")}
          </button>
        </div>
        {real && (
          <RealSize
            s={s}
            call={call}
            sheetW={L.geometry.sheet.w * (draft.spread ? 2 : 1)}
            close={() => showReal(false)}
          >
            <Sheet
              p={draft}
              direction={direction}
              papers={papers}
              images={images}
              layers={layers}
            />
          </RealSize>
        )}
        <p className="pageNote">
          {t("paper_" + L.paper.id, { defaultValue: L.paper.name })} ·{" "}
          {t("frameSize", { w: L.paper.frame.w, h: L.paper.frame.h })} ·{" "}
          {t(direction)}
        </p>
      </div>
      <aside>
        <label>
          {t("pageTitle")}
          <input
            value={draft.title}
            maxLength={120}
            onChange={(e) => write({ ...draft, title: e.target.value })}
          />
        </label>
        <label>
          {t("paper")}
          <select
            value={draft.paper}
            onChange={(e) => write({ ...draft, paper: e.target.value })}
          >
            {[...presets, ...papers].map((x) => (
              <option key={x.id} value={x.id}>
                {x.custom ? x.name : t("paper_" + x.id)}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t("borderWidth")}
          <input
            type="number"
            min={0}
            max={5}
            step={0.1}
            value={draft.border}
            onChange={(e) =>
              write({
                ...draft,
                border: Math.min(5, Math.max(0, Number(e.target.value))),
              })
            }
          />
        </label>
        <button
          onClick={() => {
            const id = uid("i");
            write({
              ...draft,
              insets: [
                ...draft.insets,
                { id, x: 0.55, y: 0.05, w: 0.4, h: 0.25, border: true },
              ],
            });
            select({ kind: "panel", id });
          }}
          disabled={draft.insets.length >= 8}
        >
          <Square />
          {t("addInset")}
        </button>
        {panel && (
          <>
            <h3>{t("panelN", { n: panel.order })}</h3>
            {!panel.inset && (
              <div className="actions">
                <button
                  onClick={() =>
                    write({
                      ...draft,
                      root: splitPanel(draft.root, panel.id, "rows"),
                    })
                  }
                >
                  <Rows3 />
                  {t("splitRows")}
                </button>
                <button
                  onClick={() =>
                    write({
                      ...draft,
                      root: splitPanel(draft.root, panel.id, "cols"),
                    })
                  }
                >
                  <Columns3 />
                  {t("splitCols")}
                </button>
                <button
                  disabled={!canMerge}
                  onClick={() => {
                    write({ ...draft, root: mergePanel(draft.root, panel.id) });
                  }}
                >
                  <Merge />
                  {t("merge")}
                </button>
              </div>
            )}
            <label className="tick">
              <input
                type="checkbox"
                checked={panel.border}
                onChange={(e) =>
                  write(
                    inset
                      ? {
                          ...draft,
                          insets: draft.insets.map((i) =>
                            i.id === inset.id
                              ? { ...i, border: e.target.checked }
                              : i,
                          ),
                        }
                      : {
                          ...draft,
                          root: editPanel(draft.root, panel.id, {
                            border: e.target.checked,
                          }),
                        },
                  )
                }
              />
              {t("panelBorder")}
            </label>
            {edges && (
              <fieldset className="bleedEdges">
                <legend>{t("bleed")}</legend>
                {(["top", "right", "bottom", "left"] as const).map((k) => (
                  <label className="tick" key={k}>
                    <input
                      type="checkbox"
                      disabled={!edges[k]}
                      checked={panel.bleed[k]}
                      onChange={(e) =>
                        write({
                          ...draft,
                          root: editPanel(draft.root, panel.id, {
                            bleed: { ...panel.bleed, [k]: e.target.checked },
                          }),
                        })
                      }
                    />
                    {t("edge_" + k)}
                  </label>
                ))}
              </fieldset>
            )}
            {inset && (
              <>
                {(["x", "y", "w", "h"] as const).map((k) => (
                  <label key={k}>
                    {t("inset_" + k)}
                    <input
                      type="range"
                      min={k === "w" || k === "h" ? 0.05 : 0}
                      max={1}
                      step={0.01}
                      value={inset[k]}
                      onChange={(e) =>
                        write({
                          ...draft,
                          insets: draft.insets.map((i) =>
                            i.id === inset.id
                              ? { ...i, [k]: Number(e.target.value) }
                              : i,
                          ),
                        })
                      }
                    />
                  </label>
                ))}
                <button
                  onClick={() => (
                    write({
                      ...draft,
                      insets: draft.insets.filter((i) => i.id !== inset.id),
                    }),
                    select(null)
                  )}
                >
                  <Trash2 />
                  {t("removeInset")}
                </button>
              </>
            )}
            <Assign
              s={s}
              value={draft.assign[panel.id]}
              set={(a) => {
                const next = { ...draft.assign };
                if (a) next[panel.id] = a;
                else delete next[panel.id];
                write({ ...draft, assign: next });
              }}
            />
            <StagePanel
              api={api}
              s={s}
              call={call}
              busy={busy}
              page={saved}
              panel={panel}
              dirty={dirty}
            />
          </>
        )}
        {splitNode?.kind === "split" && (
          <>
            <h3>
              {t(splitNode.axis === "rows" ? "tierGutter" : "panelGutter")}
            </h3>
            <label>
              {t("gutterMm")}
              <input
                type="number"
                min={0}
                max={30}
                step={0.5}
                value={splitNode.gutter}
                onChange={(e) =>
                  write({
                    ...draft,
                    root: editSplit(draft.root, splitNode.id, {
                      gutter: Math.min(30, Math.max(0, Number(e.target.value))),
                    }),
                  })
                }
              />
            </label>
            <label>
              {t("tiltMm")}
              <input
                type="number"
                min={-200}
                max={200}
                step={1}
                value={splitNode.tilt}
                onChange={(e) =>
                  write({
                    ...draft,
                    root: editSplit(draft.root, splitNode.id, {
                      tilt: Math.min(
                        200,
                        Math.max(-200, Number(e.target.value)),
                      ),
                    }),
                  })
                }
              />
            </label>
            <small>
              {t("ratioNow", { n: Math.round(splitNode.ratio * 100) })}
            </small>
          </>
        )}
        {!sel && <p>{t("pageHint")}</p>}
        <div className="actions">
          <button
            className="primary"
            disabled={!dirty || busy}
            onClick={() => call({ type: "pageSave", page: draft })}
          >
            <Check />
            {t(dirty ? "savePage" : "saved")}
          </button>
          <button
            disabled={busy}
            onClick={() =>
              confirm(t("deletePageConfirm")) &&
              call({ type: "pageDelete", id: saved.id })
            }
          >
            <Trash2 />
            {t("deletePage")}
          </button>
        </div>
        {dirty && <small>{t("printNeedsSave")}</small>}
        <fieldset className="toolGroup">
          <legend>{t("wholePage")}</legend>
          <label>
            {t("stage")}
            <select
              value={batch}
              onChange={(e) => setBatch(e.target.value as StageName)}
            >
              {stageNames.map((n) => (
                <option key={n} value={n}>
                  {t("stage_" + n)}
                </option>
              ))}
            </select>
          </label>
          <button
            disabled={busy || dirty}
            onClick={async () => {
              const prev = previousStage(batch);
              for (const x of L.panels)
                if (!prev || currentOf(stageStore, x.id, prev))
                  await call({
                    type: "stageGenerate",
                    page: saved.id,
                    panel: x.id,
                    stage: batch,
                    parent: null,
                    instruction: "",
                    marks: [],
                    backDerive: false,
                  });
            }}
          >
            <Sparkles />
            {t("drawAllPanels", { stage: t("stage_" + batch) })}
          </button>
          <small>{t("drawAllHint")}</small>
        </fieldset>
        <LetterPanel
          s={s}
          draft={draft}
          write={write}
          panels={L.panels}
          frame={L.frame}
          direction={direction}
          selected={letterSel}
          select={selectLetter}
        />
        <DrawingPanel api={api} s={s} call={call} busy={busy} page={saved.id} />
        <TonePanel api={api} s={s} call={call} busy={busy} page={saved.id} />
        <fieldset className="toolGroup">
          <legend>{t("printTitle")}</legend>
          <label>
            {t("printWhat")}
            <select
              aria-label={t("printWhat")}
              value={printStage}
              onChange={(e) => setPrintStage(e.target.value as PrintStage)}
            >
              {printStages.map((n) => (
                <option key={n} value={n}>
                  {t("print_" + n)}
                  {n === "transfer" && profile && needsTransfer(profile)
                    ? " · " + t("suggested")
                    : ""}
                </option>
              ))}
            </select>
          </label>
          <small>{t("printHint_" + printStage)}</small>
          <div className="actions">
            <button
              className="primary"
              disabled={dirty || busy}
              onClick={() =>
                call({
                  type: "pagePrint",
                  id: saved.id,
                  mode: "fit",
                  target: s.settings.printer.paper,
                  stage: printStage,
                })
              }
            >
              <Printer />
              {t("printFit", { paper: t("paper_" + s.settings.printer.paper) })}
            </button>
            <button
              disabled={dirty || busy}
              onClick={() =>
                call({
                  type: "pagePrint",
                  id: saved.id,
                  mode: "true",
                  target: saved.paper,
                  stage: printStage,
                })
              }
            >
              <Printer />
              {t("printTrue")}
            </button>
            <button
              disabled={dirty || busy}
              onClick={() =>
                call({
                  type: "pagePrint",
                  id: saved.id,
                  mode: "tiled",
                  target: s.settings.printer.paper,
                  stage: printStage,
                })
              }
            >
              <Printer />
              {t("printTiled", {
                paper: t("paper_" + s.settings.printer.paper),
              })}
            </button>
          </div>
        </fieldset>
        <fieldset className="toolGroup">
          <legend>{t("exportTitle")}</legend>
          <label>
            {t("psdDpi")}
            <select
              value={dpi}
              onChange={(e) =>
                setDpi(Number(e.target.value) as 300 | 350 | 600)
              }
            >
              {[300, 350, 600].map((d) => (
                <option key={d} value={d}>
                  {d} dpi
                </option>
              ))}
            </select>
          </label>
          {dpi === 600 && <small>{t("dpi600Hint")}</small>}
          <button
            disabled={dirty || busy || draft.spread}
            onClick={() =>
              call({ type: "pageExport", id: saved.id, kind: "psd", dpi })
            }
          >
            {t("exportPsdNow")}
          </button>
          <small>{t("psdHint")}</small>
          <button
            disabled={dirty || busy}
            onClick={() =>
              call({ type: "pageExport", id: saved.id, kind: "toolmap", dpi })
            }
          >
            {t("exportToolMap")}
          </button>
        </fieldset>
        <fieldset className="toolGroup">
          <legend>{t("digitalTitle")}</legend>
          <button disabled title={t("comingLater")}>
            {t("digitalTone")} <em>{t("later")}</em>
          </button>
          <small>
            {t(profile?.mode === "digital" ? "digitalHintOn" : "digitalHint")}
          </small>
        </fieldset>
      </aside>
    </div>
  );
}
function Calibration({
  s,
  call,
  done,
}: {
  s: State;
  call: Props["call"];
  done: () => void;
}) {
  const papers = s.project?.papers ?? [];
  const [base, setBase] = useState(s.project?.defaults.paper ?? presets[0].id);
  const from = findPaper(base, papers);
  const [form, setForm] = useState({
    name: "",
    sw: from.sheet.w,
    sh: from.sheet.h,
    trim: !!from.trim,
    tw: from.trim?.w ?? from.sheet.w,
    th: from.trim?.h ?? from.sheet.h,
    bleed: from.bleed,
    fw: from.frame.w,
    fh: from.frame.h,
  });
  const [measured, measure] = useState("");
  const current = s.settings.correction;
  useEffect(() => {
    setForm((f) => ({
      ...f,
      sw: from.sheet.w,
      sh: from.sheet.h,
      trim: !!from.trim,
      tw: from.trim?.w ?? from.sheet.w,
      th: from.trim?.h ?? from.sheet.h,
      bleed: from.bleed,
      fw: from.frame.w,
      fh: from.frame.h,
    }));
  }, [base]);
  const num = (k: keyof typeof form, label: string) => (
    <label>
      {t(label)}
      <input
        type="number"
        step={0.5}
        min={1}
        max={2000}
        value={form[k] as number}
        onChange={(e) => setForm({ ...form, [k]: Number(e.target.value) })}
      />
    </label>
  );
  let factor: number | null = null;
  try {
    factor = measured ? correction(Number(measured)) * current : null;
  } catch {}
  return (
    <div className="calibration">
      <section>
        <h3>{t("printerCheck")}</h3>
        <p>{t("printerCheckHint")}</p>
        <div className="grid2">
          <label>
            {t("printerPaper")}
            <select
              value={s.settings.printer.paper}
              onChange={(e) =>
                call({
                  type: "settings",
                  value: {
                    ...s.settings,
                    printer: {
                      ...s.settings.printer,
                      paper: e.target.value as (typeof printable)[number],
                    },
                  },
                })
              }
            >
              {printable.map((id) => (
                <option key={id} value={id}>
                  {t("paper_" + id)}
                </option>
              ))}
            </select>
          </label>
          <label>
            {t("printerMargin")}
            <input
              type="number"
              min={0}
              max={20}
              step={0.5}
              value={s.settings.printer.margin}
              onChange={(e) =>
                call({
                  type: "settings",
                  value: {
                    ...s.settings,
                    printer: {
                      ...s.settings.printer,
                      margin: Math.min(20, Math.max(0, Number(e.target.value))),
                    },
                  },
                })
              }
            />
          </label>
        </div>
        <small>
          {t("b4Scale", {
            n: round(
              fitScale(
                findPaper("jp-b4-commercial").sheet,
                findPaper(s.settings.printer.paper).sheet,
                s.settings.printer.margin,
              ) * 100,
              1,
            ),
          })}
        </small>
        <button onClick={() => call({ type: "testPrint" })}>
          <Ruler />
          {t("printTest")}
        </button>
        <label>
          {t("measuredRuler")}
          <input
            type="number"
            step={0.1}
            min={90}
            max={110}
            value={measured}
            onChange={(e) => measure(e.target.value)}
          />
        </label>
        <small>{t("correctionNow", { n: round(current, 4) })}</small>
        <div className="actions">
          <button
            className="primary"
            disabled={!factor || factor < 0.9 || factor > 1.1}
            onClick={() =>
              factor &&
              call({
                type: "settings",
                value: { ...s.settings, correction: round(factor, 5) },
              })
            }
          >
            {t("saveCorrection")}
          </button>
          <button
            disabled={current === 1}
            onClick={() =>
              call({
                type: "settings",
                value: { ...s.settings, correction: 1 },
              })
            }
          >
            {t("resetCorrection")}
          </button>
        </div>
      </section>
      <section>
        <h3>{t("customPaper")}</h3>
        <p>{t("customPaperHint")}</p>
        <label>
          {t("startFrom")}
          <select value={base} onChange={(e) => setBase(e.target.value)}>
            {[...presets, ...papers].map((x) => (
              <option key={x.id} value={x.id}>
                {x.custom ? x.name : t("paper_" + x.id)}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t("paperName")}
          <input
            value={form.name}
            maxLength={80}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
          />
        </label>
        <div className="grid2">
          {num("sw", "sheetW")}
          {num("sh", "sheetH")}
        </div>
        <label className="tick">
          <input
            type="checkbox"
            checked={form.trim}
            onChange={(e) => setForm({ ...form, trim: e.target.checked })}
          />
          {t("hasTrim")}
        </label>
        {form.trim && (
          <div className="grid2">
            {num("tw", "trimW")}
            {num("th", "trimH")}
            {num("bleed", "bleedMm")}
          </div>
        )}
        <div className="grid2">
          {num("fw", "frameW")}
          {num("fh", "frameH")}
        </div>
        <div className="actions">
          <button
            className="primary"
            disabled={!form.name.trim()}
            onClick={async () => {
              const ok = await call({
                type: "paperSave",
                paper: {
                  id: from.custom
                    ? from.id
                    : "custom-" + Date.now().toString(36),
                  name: form.name.trim(),
                  sheet: { w: form.sw, h: form.sh },
                  trim: form.trim ? { w: form.tw, h: form.th } : null,
                  bleed: form.trim ? form.bleed : 0,
                  frame: { w: form.fw, h: form.fh },
                  custom: true,
                },
              });
              if (ok) done();
            }}
          >
            {t(from.custom ? "updatePaper" : "savePaper")}
          </button>
          {from.custom && (
            <button
              onClick={() =>
                call({ type: "paperDelete", id: from.id }).then(
                  (ok) => ok && setBase(presets[0].id),
                )
              }
            >
              <Trash2 />
              {t("deletePaper")}
            </button>
          )}
          <button onClick={done}>{t("close")}</button>
        </div>
      </section>
    </div>
  );
}
export function PageDesk(props: Props) {
  const { s, call, busy } = props;
  const [mode, setMode] = useState<
      "" | "new" | "paper" | "tools" | "templates"
    >(""),
    [sel, select] = useState(
      () => sessionStorage.getItem(`mirai:page:${s.project?.id}`) ?? "",
    );
  useEffect(() => {
    if (s.project && sel)
      sessionStorage.setItem(`mirai:page:${s.project.id}`, sel);
  }, [sel, s.project?.id]);
  const list = s.pages ?? [];
  const current = list.find((p) => p.id === sel) ?? list[0];
  const papers = s.project?.papers ?? [];
  useEffect(() => {
    if (sel && !list.some((p) => p.id === sel)) select("");
  }, [list]);
  return (
    <section className="pageDesk">
      <div className="line divider">
        <h2>{t("pages")}</h2>
        <div className="actions">
          <button
            onClick={() => setMode("templates")}
            disabled={busy || mode === "templates"}
          >
            <Stamp />
            {t("templates")}
          </button>
          <button
            onClick={() => setMode("tools")}
            disabled={busy || mode === "tools"}
          >
            <Wrench />
            {t("toolsets")}
          </button>
          <button
            onClick={() => setMode("paper")}
            disabled={busy || mode === "paper"}
          >
            <Ruler />
            {t("paperCalibration")}
          </button>
          <button
            onClick={() => {
              select("");
              setMode("new");
            }}
            disabled={busy || mode === "new"}
          >
            <Plus />
            {t("newPage")}
          </button>
        </div>
      </div>
      {s.exported && (
        <p role="status" className="exported">
          {t("exported")} <code>{s.exported}</code>
        </p>
      )}
      {mode === "new" ? (
        <Picker s={s} call={call} done={() => setMode("")} />
      ) : mode === "templates" ? (
        <Templates s={s} call={call} busy={busy} done={() => setMode("")} />
      ) : mode === "tools" ? (
        <Workflows s={s} call={call} busy={busy} done={() => setMode("")} />
      ) : mode === "paper" ? (
        <Calibration s={s} call={call} done={() => setMode("")} />
      ) : current ? (
        <>
          {list.length > 1 && (
            <div className="pageStrip" role="tablist" aria-label={t("pages")}>
              {[...list].reverse().map((p, i) => (
                <button
                  key={p.id}
                  role="tab"
                  aria-selected={p.id === current.id}
                  aria-label={
                    t("pageN", { n: i + 1 }) + (p.title ? " · " + p.title : "")
                  }
                  onClick={() => select(p.id)}
                >
                  <Sheet
                    p={p}
                    direction={s.project?.direction ?? "rtl"}
                    papers={papers}
                    thumb
                  />
                  <small>{i + 1}</small>
                </button>
              ))}
            </div>
          )}
          <Editor key={current.id} saved={current} {...props} />
        </>
      ) : (
        <p>{t("pagesHint")}</p>
      )}
    </section>
  );
}
