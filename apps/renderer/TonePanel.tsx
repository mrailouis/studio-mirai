import { useEffect, useState } from "react";
import { Scan, Sparkles, Check, Printer, FileDown } from "lucide-react";
import type { Request, State, Bridge } from "../../packages/core/ipc";
import {
  regionLabels,
  palette,
  type ToneState,
} from "../../packages/core/tone";
import { findProfile } from "../../packages/core/materials";
import i18n from "../../packages/i18n";
const t = (k: string, v: Record<string, unknown> = {}) =>
  String(i18n.t(k, v as never));
const mac =
  typeof navigator !== "undefined" &&
  /Mac/i.test(navigator.platform || navigator.userAgent);
export function TonePanel({
  api,
  s,
  call,
  busy,
  page,
}: {
  api: Bridge;
  s: State;
  call: (r: Request) => Promise<boolean>;
  busy: boolean;
  page: string;
}) {
  const tone = s.tone && s.tone.page === page ? s.tone : null;
  const drawing = s.drawing?.page === page ? s.drawing : undefined;
  const profile = findProfile(
    s.project?.defaults.materials,
    s.settings.profiles,
  );
  const values = palette(profile?.tones ?? []);
  const [gap, setGap] = useState(2);
  const [lpi, setLpi] = useState(profile?.tones[0]?.lpi ?? 60);
  const [angle, setAngle] = useState(45);
  const [assign, setAssign] = useState<ToneState["assign"]>({});
  const [sel, select] = useState<number | null>(null);
  const [img, setImg] = useState("");
  const [mode, setMode] = useState<"fit" | "true" | "tiled">("fit");
  const [dpi, setDpi] = useState<350 | 600>(600);
  const key = JSON.stringify(tone?.assign ?? {}) + (tone?.drawing ?? "");
  useEffect(() => {
    void call({ type: "toneLoad", page });
  }, [page]);
  useEffect(() => {
    if (!tone) return;
    setAssign(tone.assign);
    setLpi(tone.lpi);
    setAngle(tone.angle);
    setGap(tone.gap);
    void api
      .call({ type: "toneOverlay", page })
      .then((r) => setImg(r.preview ?? ""))
      .catch(() => {});
  }, [key]);
  const jobs = s.jobs.filter(
    (j) =>
      (j.label === "tone|" + page || j.label === "clip|" + page) &&
      ["queued", "running"].includes(j.status),
  );
  const done = s.jobs.filter(
    (j) =>
      (j.label === "tone|" + page || j.label === "clip|" + page) &&
      j.status === "complete",
  ).length;
  useEffect(() => {
    if (done) void call({ type: "toneLoad", page });
  }, [done]);
  if (!drawing?.current) return null;
  const stale = tone && tone.drawing !== drawing.current;
  const dirty =
    tone &&
    (JSON.stringify(assign) !== JSON.stringify(tone.assign) ||
      lpi !== tone.lpi ||
      angle !== tone.angle);
  const set = (id: number, patch: Partial<ToneState["assign"][string]>) =>
    setAssign({
      ...assign,
      [id]: {
        label: assign[id]?.label ?? "none",
        percent: assign[id]?.percent ?? 0,
        ...patch,
      },
    });
  const region = tone?.regions.find((r) => r.id === sel);
  return (
    <fieldset className="toolGroup tonePanel">
      <legend>{t("screentone")}</legend>
      <div className="grid3">
        <label>
          {t("gapClose", { n: gap })}
          <input
            type="range"
            min={0}
            max={6}
            value={gap}
            onChange={(e) => setGap(Number(e.target.value))}
          />
        </label>
        <label>
          {t("toneLpiShort")}
          <input
            type="number"
            min={20}
            max={120}
            value={lpi}
            onChange={(e) => setLpi(Number(e.target.value) || 60)}
          />
        </label>
        <label>
          {t("toneAngle")}
          <input
            type="number"
            min={0}
            max={179}
            value={angle}
            onChange={(e) => setAngle(Number(e.target.value) || 0)}
          />
        </label>
      </div>
      <div className="actions">
        <button
          disabled={busy}
          onClick={() => call({ type: "toneFind", page, gap, lpi, angle })}
        >
          <Scan />
          {t(tone ? "refindRegions" : "findRegions")}
        </button>
        {tone && (
          <button
            disabled={busy || !!jobs.length || !tone.regions.length}
            onClick={() => call({ type: "toneSuggest", page })}
          >
            <Sparkles />
            {jobs.some((j) => j.label?.startsWith("tone|"))
              ? t("thinking")
              : t("suggestTones")}
          </button>
        )}
      </div>
      {stale && <small role="alert">{t("toneStale")}</small>}
      {tone && (
        <>
          {img && (
            <img
              className="toneOverlay"
              src={img}
              alt={t("regionsOverlay")}
              onClick={(e) => {
                const el = e.currentTarget;
                const x =
                    ((e.nativeEvent.offsetX / el.clientWidth) *
                      el.naturalWidth) |
                    0,
                  y =
                    ((e.nativeEvent.offsetY / el.clientHeight) *
                      el.naturalHeight) |
                    0;
                const hits = tone.regions.filter(
                  (r) => x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h,
                );
                const best = hits.sort((a, b) => a.area - b.area)[0];
                if (best) select(best.id);
              }}
            />
          )}
          <small>{t("regionsFound", { n: tone.regions.length })}</small>
          {region && (
            <div className="regionEdit">
              <strong>{t("regionN", { n: region.id })}</strong>
              <select
                aria-label={t("regionLabel")}
                value={assign[region.id]?.label ?? "none"}
                onChange={(e) =>
                  set(region.id, {
                    label: e.target
                      .value as ToneState["assign"][string]["label"],
                  })
                }
              >
                {regionLabels.map((l) => (
                  <option key={l} value={l}>
                    {t("rl_" + l)}
                  </option>
                ))}
              </select>
              <select
                aria-label={t("toneValue")}
                value={assign[region.id]?.percent ?? 0}
                onChange={(e) =>
                  set(region.id, { percent: Number(e.target.value) })
                }
              >
                {values.map((v) => (
                  <option key={v} value={v}>
                    {v ? v + "%" : t("noTone")}
                  </option>
                ))}
              </select>
            </div>
          )}
          <details>
            <summary>{t("allRegions")}</summary>
            <ul className="regionList">
              {tone.regions.map((r) => (
                <li key={r.id}>
                  <button
                    aria-pressed={sel === r.id}
                    onClick={() => select(r.id)}
                  >
                    {"#" +
                      r.id +
                      " " +
                      t("rl_" + (assign[r.id]?.label ?? "none")) +
                      ", " +
                      (assign[r.id]?.percent
                        ? assign[r.id].percent + "%"
                        : t("noTone"))}
                  </button>
                </li>
              ))}
            </ul>
          </details>
          <button
            className="primary"
            disabled={busy || !dirty}
            onClick={() =>
              call({ type: "toneAssign", page, assign, lpi, angle })
            }
          >
            <Check />
            {t(dirty ? "saveTones" : "saved")}
          </button>
          <div className="grid2">
            <label>
              {t("printHow")}
              <select
                value={mode}
                onChange={(e) => setMode(e.target.value as typeof mode)}
              >
                <option value="fit">
                  {t("printFit", {
                    paper: t("paper_" + s.settings.printer.paper),
                  })}
                </option>
                <option value="true">{t("printTrue")}</option>
                <option value="tiled">
                  {t("printTiled", {
                    paper: t("paper_" + s.settings.printer.paper),
                  })}
                </option>
              </select>
            </label>
            <label>
              {t("resolution")}
              <select
                value={dpi}
                onChange={(e) => setDpi(Number(e.target.value) as 350 | 600)}
              >
                <option value={600}>600 dpi</option>
                <option value={350}>350 dpi</option>
              </select>
            </label>
          </div>
          <div className="actions">
            <button
              disabled={
                busy ||
                !!dirty ||
                !mac ||
                jobs.some((j) => j.label?.startsWith("clip|"))
              }
              title={mac ? "" : t("macOnly")}
              onClick={() =>
                call({ type: "toneExport", page, kind: "clip", mode, dpi })
              }
            >
              <FileDown />
              {jobs.some((j) => j.label?.startsWith("clip|"))
                ? t("cspWorking")
                : t("exportClip")}
            </button>
            <button
              disabled={busy || !!dirty}
              onClick={() =>
                call({ type: "toneExport", page, kind: "psd", mode, dpi })
              }
            >
              <FileDown />
              {t("exportTonePsd")}
            </button>
            <button
              disabled={busy || !!dirty}
              onClick={() =>
                call({ type: "toneExport", page, kind: "print", mode, dpi })
              }
            >
              <Printer />
              {t("printToned")}
            </button>
          </div>
          <small>{t("clipNote")}</small>
          {tone.lastClip && (
            <small className="report">
              {t("lastClip")} {tone.lastClip}
            </small>
          )}
        </>
      )}
    </fieldset>
  );
}
