import { useEffect, useState, type ReactNode } from "react";
import { Sparkles, Check, X } from "lucide-react";
import type { Bridge, Request, State } from "../../packages/core/ipc";
import type { Page, Laid } from "../../packages/core/layout";
import type { Mark } from "../../packages/core/scene";
import {
  DRIFT_LIMIT,
  previousStage,
  stageNames,
  type StageName,
  type StageStore,
} from "../../packages/core/stages";
import { round } from "../../packages/core/paper";
import i18n from "../../packages/i18n";
const t = (k: string, v: Record<string, unknown> = {}) =>
  String(i18n.t(k, v as never));
// Stage previews by version id; versions never change, so the cache never goes stale.
const cache = new Map<string, string>();
export function useStageImages(
  api: Bridge,
  page: string,
  ids: (string | null | undefined)[],
) {
  const [, tick] = useState(0);
  const key = ids.filter(Boolean).join(",");
  useEffect(() => {
    let alive = true;
    for (const id of ids)
      if (id && !cache.has(id))
        void api
          .call({ type: "stagePreview", page, version: id })
          .then((r) => {
            if (r.preview) cache.set(id, r.preview);
            if (alive) tick((n) => n + 1);
          })
          .catch(() => {});
    return () => {
      alive = false;
    };
  }, [page, key]);
  return (id: string | null | undefined) => (id ? cache.get(id) : undefined);
}
export function currentOf(
  store: StageStore | undefined,
  panel: string,
  stage: StageName,
) {
  const tr = store?.panels[panel]?.[stage];
  if (!tr) return null;
  return (
    tr.versions.find((v) => v.id === tr.approved) ?? tr.versions.at(-1) ?? null
  );
}
type Props = {
  api: Bridge;
  s: State;
  call: (r: Request) => Promise<boolean>;
  busy: boolean;
  page: Page;
  panel: Laid;
  dirty: boolean;
};
export function StagePanel({ api, s, call, busy, page, panel, dirty }: Props) {
  const store = s.stages?.page === page.id ? s.stages : undefined;
  const [stage, setStage] = useState<StageName>("blue"),
    [chosen, choose] = useState(""),
    [instruction, write] = useState(""),
    [note, setNote] = useState(""),
    [pins, setPins] = useState<Mark[]>([]),
    [onion, setOnion] = useState(40),
    [editMode, setEdit] = useState(false),
    [backDerive, setBack] = useState(false);
  const track = store?.panels[panel.id]?.[stage];
  const versions = track?.versions ?? [];
  const selected =
    versions.find((v) => v.id === chosen) ??
    versions.find((v) => v.id === track?.approved) ??
    versions.at(-1);
  const prevName = previousStage(stage);
  const prev = prevName ? currentOf(store, panel.id, prevName) : null;
  const img = useStageImages(api, page.id, [selected?.id, prev?.id]);
  const running = s.jobs.find(
    (j) =>
      j.page === page.id &&
      j.label === stage + "|" + panel.id &&
      ["queued", "running"].includes(j.status),
  );
  useEffect(() => {
    choose("");
    setPins([]);
    setEdit(false);
  }, [stage, panel.id]);
  useEffect(() => {
    setPins([]);
  }, [selected?.id]);
  const needsPrev = !!prevName && !prev && !(stage === "ink" && backDerive);
  const assigned = !!page.assign[panel.id];
  const tabs: ReactNode = (
    <div className="stageTabs" role="tablist" aria-label={t("stages")}>
      {stageNames.map((n) => {
        const has = !!store?.panels[panel.id]?.[n].versions.length;
        return (
          <button
            key={n}
            role="tab"
            aria-selected={n === stage}
            onClick={() => setStage(n)}
          >
            {t("stage_" + n)}
            {has && <Check aria-hidden />}
          </button>
        );
      })}
    </div>
  );
  return (
    <div className="stagePanel">
      <h3>{t("stagesFor", { n: panel.order })}</h3>
      {tabs}
      {selected ? (
        <figure className="stageView">
          <div
            className="stageImage"
            onClick={(e) => {
              if (!note.trim() || !selected) return;
              const r = e.currentTarget.getBoundingClientRect();
              setPins([
                ...pins,
                {
                  tool: "pin",
                  note: note.trim(),
                  points: [
                    [
                      (e.clientX - r.left) / r.width,
                      (e.clientY - r.top) / r.height,
                    ],
                  ],
                },
              ]);
              setNote("");
              setEdit(true);
            }}
          >
            {prev && onion > 0 && img(prev.id) && (
              <img
                className="under"
                src={img(prev.id)}
                alt=""
                style={{ opacity: onion / 100 }}
              />
            )}
            {img(selected.id) && (
              <img
                className="over"
                src={img(selected.id)}
                alt={t("stage_" + stage)}
              />
            )}
            {pins.map((m, i) => (
              <span
                key={i}
                className="pin"
                style={{
                  left: m.points[0][0] * 100 + "%",
                  top: m.points[0][1] * 100 + "%",
                }}
              >
                {i + 1}
              </span>
            ))}
          </div>
          <figcaption>
            {selected.derived
              ? t("derivedFromInk")
              : selected.drift === null
                ? t("noDrift")
                : t(selected.drift > DRIFT_LIMIT ? "driftHigh" : "driftOk", {
                    n: round(selected.drift, 2),
                    max: DRIFT_LIMIT,
                  })}
          </figcaption>
        </figure>
      ) : (
        <p className="emptyStage">
          {t(needsPrev ? "needsPrevious" : "noStageYet", {
            prev: t("stage_" + (prevName ?? "blue")),
          })}
        </p>
      )}
      {prev && (
        <label>
          {t("onionSkin", { stage: t("stage_" + prevName) })}
          <input
            type="range"
            min={0}
            max={100}
            value={onion}
            onChange={(e) => setOnion(Number(e.target.value))}
          />
        </label>
      )}
      {versions.length > 0 && (
        <ul className="versionList">
          {versions.map((v, i) => (
            <li key={v.id}>
              <button
                aria-pressed={v.id === selected?.id}
                onClick={() => choose(v.id)}
              >
                {"v" + (i + 1)}
                {(() => {
                  const flags = [
                    v.id === track?.approved
                      ? t("approved").toLocaleLowerCase()
                      : "",
                    v.derived ? t("derived") : "",
                    v.drift !== null && v.drift > DRIFT_LIMIT
                      ? t("drifted")
                      : "",
                  ].filter(Boolean);
                  return flags.length ? " (" + flags.join(", ") + ")" : "";
                })()}
                {v.instruction ? ": " + v.instruction.slice(0, 40) : ""}
              </button>
            </li>
          ))}
        </ul>
      )}
      {selected && selected.id !== track?.approved && (
        <button
          disabled={busy}
          onClick={() =>
            call({
              type: "stageApprove",
              page: page.id,
              panel: panel.id,
              stage,
              version: selected.id,
            })
          }
        >
          <Check />
          {t("useThisVersion")}
        </button>
      )}
      {selected && (
        <label>
          {t("pinNote")}
          <input
            value={note}
            maxLength={500}
            placeholder={t("pinNoteHint")}
            onChange={(e) => setNote(e.target.value)}
          />
        </label>
      )}
      {pins.length > 0 && (
        <ol className="pinList">
          {pins.map((m, i) => (
            <li key={i}>
              {m.note}{" "}
              <button
                className="icon"
                aria-label={t("remove")}
                onClick={() => setPins(pins.filter((_, j) => j !== i))}
              >
                <X />
              </button>
            </li>
          ))}
        </ol>
      )}
      <label>
        {t("stageDirection")}
        <textarea
          rows={2}
          maxLength={8000}
          value={instruction}
          onChange={(e) => write(e.target.value)}
          placeholder={t("stageDirectionHint_" + stage)}
        />
      </label>
      {selected && (
        <label className="tick">
          <input
            type="checkbox"
            checked={editMode}
            onChange={(e) => setEdit(e.target.checked)}
          />
          {t("editSelected")}
        </label>
      )}
      {stage === "ink" && (
        <label className="tick">
          <input
            type="checkbox"
            checked={backDerive}
            onChange={(e) => setBack(e.target.checked)}
          />
          {t("backDerive")}
        </label>
      )}
      {!assigned && stage === "blue" && <small>{t("assignFirstHint")}</small>}
      {dirty && <small>{t("printNeedsSave")}</small>}
      <button
        className="primary"
        disabled={
          busy ||
          dirty ||
          needsPrev ||
          !!running ||
          (editMode && !instruction.trim() && !pins.length)
        }
        onClick={async () => {
          if (
            await call({
              type: "stageGenerate",
              page: page.id,
              panel: panel.id,
              stage,
              parent: editMode && selected ? selected.id : null,
              instruction,
              marks: editMode ? pins : [],
              backDerive: stage === "ink" && backDerive,
            })
          ) {
            write("");
            setPins([]);
            setEdit(false);
          }
        }}
      >
        <Sparkles />
        {running
          ? t(running.status) + " " + running.progress + "%"
          : t(editMode ? "editStage" : "drawStage", {
              stage: t("stage_" + stage).toLocaleLowerCase(),
            })}
      </button>
    </div>
  );
}
/** The page at its physical size on this screen. */
export function RealSize({
  s,
  call,
  sheetW,
  close,
  children,
}: {
  s: State;
  call: (r: Request) => Promise<boolean>;
  sheetW: number;
  close: () => void;
  children: ReactNode;
}) {
  const [calibrating, calibrate] = useState(!s.settings.screen);
  const [ppm, setPpm] = useState(s.settings.screen ?? 96 / 25.4);
  return (
    <div className="realSize" role="dialog" aria-label={t("realSize")}>
      <div className="realBar">
        <strong>{t("realSize")}</strong>
        <span>{t("realScale", { n: round(ppm, 3) })}</span>
        <button onClick={() => calibrate(!calibrating)}>
          {t("calibrateScreen")}
        </button>
        <button className="icon" aria-label={t("close")} onClick={close}>
          <X />
        </button>
      </div>
      {calibrating ? (
        <div className="cardCalibration">
          <p>{t("cardHint")}</p>
          <div
            className="card"
            style={{
              width: 85.6 * ppm,
              height: 53.98 * ppm,
              borderRadius: 3.18 * ppm,
            }}
          >
            85.6 × 54 mm
          </div>
          <label>
            {t("cardSize")}
            <input
              type="range"
              min={2}
              max={12}
              step={0.005}
              value={ppm}
              onChange={(e) => setPpm(Number(e.target.value))}
            />
          </label>
          <div className="actions">
            <button
              className="primary"
              onClick={async () => {
                if (
                  await call({
                    type: "settings",
                    value: { ...s.settings, screen: round(ppm, 4) },
                  })
                )
                  calibrate(false);
              }}
            >
              {t("saveScreen")}
            </button>
          </div>
        </div>
      ) : (
        <div className="realScroll">
          <div style={{ width: sheetW * (s.settings.screen ?? ppm) }}>
            {children}
          </div>
        </div>
      )}
    </div>
  );
}
