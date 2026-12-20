import { useEffect, useState } from "react";
import { Upload, RefreshCw, Sparkles, FileCheck } from "lucide-react";
import type { Bridge, Request, State } from "../../packages/core/ipc";
import { ReviewCard } from "./EditorDesk";
import i18n from "../../packages/i18n";
const t = (k: string, v: Record<string, unknown> = {}) =>
  String(i18n.t(k, v as never));
type Options = {
  dropBlue: boolean;
  threshold: number;
  despeckle: boolean;
  deskew: boolean;
};
const defaults: Options = {
  dropBlue: true,
  threshold: 150,
  despeckle: true,
  deskew: true,
};
// Small cache so switching back and forth doesn't refetch big previews.
const cache = new Map<string, string>();
export function useDrawingPreview(
  api: Bridge,
  page: string,
  version: string | null | undefined,
) {
  const [url, set] = useState(version ? (cache.get(version) ?? "") : "");
  useEffect(() => {
    if (!version) return set("");
    if (cache.has(version)) return set(cache.get(version)!);
    void api
      .call({ type: "drawingPreview", page, version })
      .then((r) => {
        if (r.preview) {
          cache.set(version, r.preview);
          set(r.preview);
        }
      })
      .catch(() => {});
  }, [page, version]);
  return url;
}
async function read(file: File) {
  if (file.size > 80_000_000) throw Error("tooBig");
  return new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(Error("failure"));
    r.readAsDataURL(file);
  });
}
export function DrawingPanel({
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
  const d = s.drawing?.page === page ? s.drawing : undefined;
  const [o, setO] = useState<Options>(defaults);
  const [source, setSource] = useState<"scan" | "digital">("scan");
  const [err, setErr] = useState("");
  const [working, setWorking] = useState(false);
  useEffect(() => {
    void call({ type: "drawingLoad", page });
  }, [page]);
  const current = d?.versions.find((v) => v.id === d.current);
  const report = current?.report as
    | {
        rotation?: number;
        scale?: number;
        drift?: number | null;
        steps?: string[];
        output?: { width: number; height: number; dpi: number };
      }
    | undefined;
  const reviewing = s.jobs.find(
    (j) =>
      j.label === "pagereview|" + page &&
      ["queued", "running"].includes(j.status),
  );
  const done = s.jobs.filter(
    (j) => j.label === "pagereview|" + page && j.status === "complete",
  ).length;
  useEffect(() => {
    if (done) void call({ type: "drawingLoad", page });
  }, [done]);
  const lastReview = d?.reviews.at(-1);
  const opts = (
    <div className="cleanupOptions">
      <label className="tick">
        <input
          type="checkbox"
          checked={o.dropBlue}
          onChange={(e) => setO({ ...o, dropBlue: e.target.checked })}
        />
        {t("dropBlue")}
      </label>
      <label className="tick">
        <input
          type="checkbox"
          checked={o.deskew}
          disabled={source === "digital"}
          onChange={(e) => setO({ ...o, deskew: e.target.checked })}
        />
        {t("deskew")}
      </label>
      <label className="tick">
        <input
          type="checkbox"
          checked={o.despeckle}
          onChange={(e) => setO({ ...o, despeckle: e.target.checked })}
        />
        {t("despeckle")}
      </label>
      <label>
        {t("inkThreshold", { n: o.threshold })}
        <input
          type="range"
          min={60}
          max={230}
          value={o.threshold}
          onChange={(e) => setO({ ...o, threshold: Number(e.target.value) })}
        />
      </label>
    </div>
  );
  return (
    <fieldset className="toolGroup drawingPanel">
      <legend>{t("yourDrawing")}</legend>
      <small>{t("yourDrawingHint")}</small>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          const f = (new FormData(e.currentTarget).get("file") as File) ?? null;
          if (!f || !f.size) return;
          setErr("");
          setWorking(true);
          try {
            await call({
              type: "drawingImport",
              page,
              data: await read(f),
              fileName: f.name,
              source,
              options: o,
            });
          } catch (x) {
            setErr((x as Error).message === "tooBig" ? "tooBig" : "failure");
          } finally {
            setWorking(false);
          }
        }}
      >
        <label>
          {t("drawingFile")}
          <input
            name="file"
            type="file"
            accept="image/png,image/jpeg,image/tiff,image/webp"
            required
          />
        </label>
        <label>
          {t("drawingSource")}
          <select
            value={source}
            onChange={(e) => setSource(e.target.value as typeof source)}
          >
            <option value="scan">{t("src_scan")}</option>
            <option value="digital">{t("src_digital")}</option>
          </select>
        </label>
        {opts}
        <button className="primary" disabled={busy || working}>
          <Upload />
          {working ? t("cleaning") : t("importDrawing")}
        </button>
        {err && <small role="alert">{t(err)}</small>}
      </form>
      {current && (
        <>
          <small className="report">
            {t("cleanReport", {
              rot: report?.rotation ?? 0,
              scale: report?.scale ? report.scale.toFixed(3) : "1",
              drift: report?.drift ?? 0,
              dpi: report?.output?.dpi ?? 600,
            })}
          </small>
          {d && d.versions.length > 1 && (
            <label>
              {t("drawingVersion")}
              <select
                value={d.current ?? ""}
                onChange={(e) =>
                  call({ type: "drawingUse", page, version: e.target.value })
                }
              >
                {d.versions.map((v, i) => (
                  <option key={v.id} value={v.id}>
                    {[
                      "v" + (i + 1),
                      v.fileName,
                      t("thresholdShort", { n: v.options.threshold }),
                    ].join(", ")}
                  </option>
                ))}
              </select>
            </label>
          )}
          <div className="actions">
            <button
              disabled={busy || working}
              onClick={() =>
                current &&
                call({
                  type: "drawingClean",
                  page,
                  version: current.id,
                  options: o,
                })
              }
            >
              <RefreshCw />
              {t("recleanDrawing")}
            </button>
            <button
              disabled={busy || !!reviewing}
              onClick={() => call({ type: "pageReview", page })}
            >
              <Sparkles />
              {reviewing
                ? t(reviewing.status) + " " + reviewing.progress + "%"
                : t("reviewPage")}
            </button>
            <button
              disabled={busy}
              onClick={() => call({ type: "provenanceExport", page })}
            >
              <FileCheck />
              {t("exportProvenance")}
            </button>
          </div>
          {lastReview && <ReviewCard r={lastReview} />}
        </>
      )}
    </fieldset>
  );
}
