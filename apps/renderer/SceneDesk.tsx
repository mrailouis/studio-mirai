import { useEffect, useRef, useState } from "react";
import { Plus, Star, Check, Undo2 } from "lucide-react";
import type { Bridge, Request, State } from "../../packages/core/ipc";
import type { Mark, Scene } from "../../packages/core/scene";
import i18n from "../../packages/i18n";
const t = (k: string) => i18n.t(k);
type Props = {
  api: Bridge;
  s: State;
  call: (r: Request) => Promise<boolean>;
  busy: boolean;
};
async function encode(file: File) {
  if (file.size > 12_000_000) throw Error("imageSize");
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(Error("failure"));
    reader.readAsDataURL(file);
  });
}
function Importer({ call, done }: { call: Props["call"]; done: () => void }) {
  const [who, person] = useState<"self" | "other" | "none">("other"),
    [working, lock] = useState(false),
    [err, error] = useState("");
  return (
    <form
      className="importer"
      onSubmit={async (e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        lock(true);
        error("");
        try {
          const files = f.getAll("subject") as File[],
            bg = f.get("background") as File;
          if (files.length > 5) throw Error("imageSize");
          if (
            await call({
              type: "sceneCreate",
              title: String(f.get("title")),
              subject: await Promise.all(files.map(encode)),
              background: bg.size ? await encode(bg) : undefined,
              notes: String(f.get("notes")),
              who,
              consent: who !== "none" && f.has("consent"),
              likeness: who !== "none" && f.has("likeness"),
            })
          )
            done();
        } catch (e) {
          error((e as Error).message === "imageSize" ? "imageSize" : "failure");
        } finally {
          lock(false);
        }
      }}
    >
      <label>
        {t("sceneTitle")}
        <input name="title" maxLength={120} required />
      </label>
      <label>
        {t("subjectImages")}
        <input
          name="subject"
          type="file"
          accept="image/png,image/jpeg,image/webp"
          required
          multiple
        />
      </label>
      <label>
        {t("backgroundImage")}
        <input
          name="background"
          type="file"
          accept="image/png,image/jpeg,image/webp"
        />
      </label>
      <label>
        {t("sceneNotes")}
        <textarea name="notes" maxLength={8000} rows={2} />
      </label>
      <label>
        {t("referenceWho")}
        <select
          value={who}
          onChange={(e) => person(e.target.value as typeof who)}
        >
          {(["other", "self", "none"] as const).map((k) => (
            <option value={k} key={k}>
              {t("who" + k)}
            </option>
          ))}
        </select>
      </label>
      {who !== "none" && (
        <>
          <label className="tick">
            <input name="consent" type="checkbox" required />
            {t("consentText")}
          </label>
          <label className="tick">
            <input name="likeness" type="checkbox" defaultChecked />
            {t("likeness")}
          </label>
        </>
      )}
      {err && <p role="alert">{t(err)}</p>}
      <div className="actions">
        <button disabled={working} className="primary">
          {t("importScene")}
        </button>
        <button type="button" disabled={working} onClick={done}>
          {t("cancel")}
        </button>
      </div>
    </form>
  );
}
function usePreview(
  api: Bridge,
  scene: string,
  id: string | undefined,
  mask = false,
) {
  const [value, set] = useState({ url: "", error: false });
  useEffect(() => {
    let alive = true;
    set({ url: "", error: false });
    if (id)
      api
        .call({ type: "scenePreview", scene, asset: id, segment: mask })
        .then((r) => {
          if (alive) set({ url: r.preview || "", error: !r.preview });
        })
        .catch(() => {
          if (alive) set({ url: "", error: true });
        });
    return () => {
      alive = false;
    };
  }, [api, scene, id, mask]);
  return value;
}
function Editor({ sc, api, call, s, busy }: Props & { sc: Scene }) {
  const [id, select] = useState(sc.versions.at(-1)?.id || sc.refs[0]),
    [mode, compare] = useState("edit"),
    [other, pair] = useState(""),
    [slide, swipe] = useState(50);
  const [tool, choose] = useState<Mark["tool"]>("pin"),
    [note, annotate] = useState(""),
    [marks, mark] = useState<Mark[]>([]),
    [draft, draw] = useState<Mark | null>(null);
  const [aspect, setAspect] = useState(1);
  const [instruction, write] = useState(""),
    [guides, guide] = useState(false),
    [mask, segment] = useState(false),
    [ratio, crop] = useState(""),
    [horizon, setHorizon] = useState(42),
    [vp, setVp] = useState(50);
  const version = sc.versions.find((v) => v.id === id),
    previous = version?.parent || sc.refs[0],
    refs = [...sc.refs, ...(sc.background ? [sc.background] : [])];
  const a = usePreview(api, sc.id, id, mask),
    b = usePreview(api, sc.id, mode === "edit" ? undefined : other || previous);
  const latest = sc.versions.at(-1)?.id,
    last = useRef(latest);
  function selectAsset(v: string) {
    select(v);
    segment(false);
    mark([]);
    draw(null);
    pair("");
  }
  useEffect(() => {
    if (latest && latest !== last.current) {
      selectAsset(latest);
      write("");
    }
    last.current = latest;
  }, [latest]);
  const active = s.jobs.find(
    (j) => j.scene === sc.id && ["queued", "running"].includes(j.status),
  );
  const pending = s.jobs.some((j) => ["queued", "running"].includes(j.status));
  const nameOf = (key: string) => {
    const n = sc.versions.findIndex((v) => v.id === key);
    return n >= 0
      ? "v" + (n + 1)
      : key === sc.background
        ? t("backgroundShort")
        : t("subjectShort") + " " + (1 + sc.refs.indexOf(key));
  };
  const choices = [...refs, ...sc.versions.map((v) => v.id)];
  function xy(e: React.PointerEvent<SVGSVGElement>): [number, number] {
    const r = e.currentTarget.getBoundingClientRect();
    return [
      Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)),
      Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)),
    ];
  }
  const editable = mode === "edit" && !mask && (!!version || id === sc.refs[0]);
  return (
    <div className="sceneEditor">
      <div className="sceneCanvas">
        <div className="sceneBar">
          <label>
            {t("viewAsset")}
            <select
              aria-label={t("viewAsset")}
              value={id}
              onChange={(e) => selectAsset(e.target.value)}
            >
              {choices.map((k) => (
                <option key={k} value={k}>
                  {nameOf(k)}
                </option>
              ))}
            </select>
          </label>
          <label>
            {t("display")}
            <select
              aria-label={t("display")}
              value={mode}
              onChange={(e) => {
                compare(e.target.value);
                segment(false);
              }}
            >
              {["edit", "side", "swipe"].map((k) => (
                <option value={k} key={k}>
                  {t(k)}
                </option>
              ))}
            </select>
          </label>
          {mode !== "edit" && (
            <label>
              {t("compareWith")}
              <select
                value={other || previous}
                onChange={(e) => pair(e.target.value)}
              >
                {choices.map((k) => (
                  <option key={k} value={k}>
                    {nameOf(k)}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
        <div className={"stage " + mode}>
          {mode === "side" && b.url && (
            <img src={b.url} alt={nameOf(other || previous)} />
          )}
          {a.url ? (
            <div className="imageWrap">
              <img
                src={a.url}
                alt={nameOf(id)}
                onLoad={(e) =>
                  setAspect(
                    e.currentTarget.naturalWidth /
                      e.currentTarget.naturalHeight,
                  )
                }
              />
              {mode === "swipe" && b.url && (
                <img
                  className="swipeImg"
                  src={b.url}
                  alt={nameOf(other || previous)}
                  style={{ clipPath: "inset(0 " + (100 - slide) + "% 0 0)" }}
                />
              )}
              {mode === "edit" && (
                <svg
                  viewBox="0 0 1000 1000"
                  preserveAspectRatio="none"
                  className="drawSurface"
                  onPointerDown={(e) => {
                    if (!editable || !note.trim() || marks.length >= 40) return;
                    e.currentTarget.setPointerCapture(e.pointerId);
                    draw({ tool, note: note.trim(), points: [xy(e)] });
                  }}
                  onPointerMove={(e) => {
                    if (!draft) return;
                    const p = xy(e);
                    draw({
                      ...draft,
                      points:
                        tool === "pin"
                          ? [p]
                          : tool === "box"
                            ? [draft.points[0], p]
                            : [...draft.points.slice(0, 1999), p],
                    });
                  }}
                  onPointerCancel={() => draw(null)}
                  onPointerUp={(e) => {
                    if (!draft) return;
                    const p = xy(e);
                    mark([
                      ...marks,
                      {
                        ...draft,
                        points:
                          draft.tool === "pin"
                            ? [p]
                            : draft.tool === "box"
                              ? [draft.points[0], p]
                              : [...draft.points.slice(0, 1999), p],
                      },
                    ]);
                    draw(null);
                    annotate("");
                  }}
                >
                  {guides && (
                    <g stroke="#65d4ef" fill="none" strokeWidth="2">
                      <path d="M333 0v1000M667 0v1000M0 333h1000M0 667h1000" />
                      <path
                        d={`M0 ${horizon * 10}h1000 M0 1000 L${vp * 10} ${horizon * 10} L1000 1000`}
                      />
                    </g>
                  )}
                  {[...marks, ...(draft ? [draft] : [])].map((m, i) => {
                    const [x, y] = m.points[0],
                      [u, v] = m.points.at(-1)!;
                    return (
                      <g key={i} fill="none" stroke="#ea3751" strokeWidth="4">
                        {m.tool === "box" ? (
                          <rect
                            x={Math.min(x, u) * 1000}
                            y={Math.min(y, v) * 1000}
                            width={Math.abs(x - u) * 1000}
                            height={Math.abs(y - v) * 1000}
                          />
                        ) : (
                          <polyline
                            points={(m.tool === "lasso"
                              ? [...m.points, m.points[0]]
                              : m.points
                            )
                              .map(([a, b]) => [a * 1000, b * 1000].join(","))
                              .join(" ")}
                            strokeWidth={m.tool === "brush" ? 16 : 4}
                            opacity=".8"
                          />
                        )}
                        <circle
                          cx={x * 1000}
                          cy={y * 1000}
                          r="18"
                          fill="#ae2033"
                        />
                        <text
                          x={x * 1000}
                          y={y * 1000 + 9}
                          textAnchor="middle"
                          fontSize="26"
                          fill="white"
                          stroke="none"
                        >
                          {i + 1}
                        </text>
                      </g>
                    );
                  })}
                </svg>
              )}
              {mode === "edit" && ratio && (
                <div
                  className="cropGuide"
                  style={{
                    aspectRatio: ratio,
                    width: 90 * Math.min(1, Number(ratio) / aspect) + "%",
                  }}
                />
              )}
            </div>
          ) : (
            <p>{t(a.error ? "failure" : "checking")}</p>
          )}
        </div>
        {mode === "swipe" && (
          <label>
            {t("swipe")}
            <input
              type="range"
              value={slide}
              onChange={(e) => swipe(+e.target.value)}
            />
          </label>
        )}
        {mode === "edit" && (
          <div className="sceneBar">
            <label className="tick">
              <input
                type="checkbox"
                checked={mask}
                onChange={(e) => segment(e.target.checked)}
              />
              {t("segmentation")}
            </label>
            <label className="tick">
              <input
                type="checkbox"
                checked={guides}
                onChange={(e) => guide(e.target.checked)}
              />
              {t("guides")}
            </label>
            <label>
              {t("crop")}
              <select value={ratio} onChange={(e) => crop(e.target.value)}>
                {["", "1", "1.5", "0.6667", "1.7778"].map((v, i) => (
                  <option key={v} value={v}>
                    {[t("off"), "1∶1", "3∶2", "2∶3", "16∶9"][i]}
                  </option>
                ))}
              </select>
            </label>
            {guides && (
              <>
                {[
                  [t("horizon"), horizon, setHorizon],
                  [t("vp"), vp, setVp] as const,
                ].map(([label, val, set]) => (
                  <label key={String(label)}>
                    {String(label)}
                    <input
                      type="range"
                      value={Number(val)}
                      onChange={(e) => (set as typeof setVp)(+e.target.value)}
                    />
                  </label>
                ))}
              </>
            )}
          </div>
        )}
        {sc.versions.length > 0 && (
          <>
            <h3>{t("versions")}</h3>
            <ul className="versionList">
              {sc.versions.map((v) => (
                <li key={v.id}>
                  <button
                    aria-pressed={id === v.id}
                    onClick={() => selectAsset(v.id)}
                  >
                    <b>{nameOf(v.id)}</b>{" "}
                    <small>
                      {i18n.t("fromVersion", {
                        name: nameOf(v.parent || sc.refs[0]),
                      })}
                    </small>{" "}
                    {v.instruction}
                    {v.star && <Star fill="currentColor" />}
                    {v.id === sc.approved && <Check />}
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
      <aside>
        <h3>{sc.title}</h3>
        <p>{sc.notes}</p>
        {version && (
          <div className="actions">
            <button
              disabled={busy || pending}
              onClick={() =>
                call({ type: "sceneStar", scene: sc.id, version: id })
              }
            >
              <Star fill={version.star ? "currentColor" : "none"} />
              {t("star")}
            </button>
            <button
              disabled={busy || pending || sc.approved === id}
              onClick={() =>
                call({ type: "sceneApprove", scene: sc.id, version: id })
              }
            >
              <Check />
              {t(sc.approved === id ? "approved" : "approve")}
            </button>
          </div>
        )}
        {editable && (
          <details>
            <summary>{t("regions")}</summary>
            <label>
              {t("tool")}
              <select
                value={tool}
                onChange={(e) => choose(e.target.value as Mark["tool"])}
              >
                {["pin", "box", "lasso", "brush"].map((v) => (
                  <option key={v} value={v}>
                    {t(v)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {t("regionNote")}
              <input
                value={note}
                maxLength={500}
                onChange={(e) => annotate(e.target.value)}
              />
            </label>
            <ol>
              {marks.map((m, i) => (
                <li key={i}>{m.note}</li>
              ))}
            </ol>
            {marks.length > 0 && (
              <button onClick={() => mark(marks.slice(0, -1))}>
                <Undo2 />
                {t("undo")}
              </button>
            )}
          </details>
        )}
        <label>
          {t(version ? "editInstruction" : "composition")}
          <textarea
            rows={4}
            maxLength={8000}
            value={instruction}
            onChange={(e) => write(e.target.value)}
          />
        </label>
        <button
          className="primary"
          disabled={busy || pending || !editable || !instruction.trim()}
          onClick={() =>
            call({
              type: "sceneGenerate",
              scene: sc.id,
              parent: version?.id || null,
              instruction,
              marks,
            })
          }
        >
          {t(version ? "generateEdit" : "generateScene")}
        </button>
        {active && (
          <p role="status">
            {t(active.status)} {active.progress}%
          </p>
        )}
        {s.jobs
          .filter((j) => j.scene === sc.id && j.status === "failed")
          .slice(0, 1)
          .map((j) => (
            <p role="alert" key={j.id}>
              {j.detail || t("failure")}
            </p>
          ))}
      </aside>
    </div>
  );
}
export function SceneDesk(props: Props) {
  const { s, call } = props,
    [creating, create] = useState(false),
    [sel, select] = useState("");
  const list = s.scenes || [],
    sc = list.find((s) => s.id === sel) || list[0];
  return (
    <section>
      <div className="line divider">
        <h2>{t("scenes")}</h2>
        <button onClick={() => create(true)} disabled={creating || props.busy}>
          <Plus />
          {t("newScene")}
        </button>
      </div>
      {creating ? (
        <Importer
          call={call}
          done={() => {
            create(false);
            select("");
          }}
        />
      ) : sc ? (
        <>
          {list.length > 1 && (
            <label>
              {t("scenes")}
              <select value={sc.id} onChange={(e) => select(e.target.value)}>
                {list.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.title}
                  </option>
                ))}
              </select>
            </label>
          )}
          <Editor key={sc.id} sc={sc} {...props} />
        </>
      ) : (
        <p>{t("sceneHint")}</p>
      )}
    </section>
  );
}
