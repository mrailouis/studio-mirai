import { useEffect, useRef, useState, type ReactNode } from "react";
import { Send, FileText, Search, Check } from "lucide-react";
import type { Bridge, Request, State } from "../../packages/core/ipc";
import type { Pitch } from "../../packages/core/editor";
import type { Scaffold } from "../../packages/core/scaffold";
import type { RoutePlan, StoredReview } from "../../packages/core/review";
import i18n from "../../packages/i18n";
const t = (k: string, v: Record<string, unknown> = {}) =>
  String(i18n.t(k, v as never));
/** Severity as a small badge before the issue text. */
export function Sev({ s }: { s: "fatal" | "major" | "minor" }) {
  return (
    <span
      className={
        "verdict sev " +
        (s === "fatal" ? "not-ready" : s === "major" ? "promising" : "")
      }
    >
      {t("sev_" + s)}
    </span>
  );
}
type Props = {
  api: Bridge;
  s: State;
  call: (r: Request) => Promise<boolean>;
  busy: boolean;
};
/** Small, safe Markdown: paragraphs, lists, **bold**, *italic*, `code`, [links](https://…). */
function inline(text: string): ReactNode[] {
  const out: ReactNode[] = [];
  const re =
    /\*\*([^*]+)\*\*|\*([^*]+)\*|`([^`]+)`|\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g;
  let last = 0,
    m: RegExpExecArray | null,
    k = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    if (m[1]) out.push(<strong key={k++}>{m[1]}</strong>);
    else if (m[2]) out.push(<em key={k++}>{m[2]}</em>);
    else if (m[3]) out.push(<code key={k++}>{m[3]}</code>);
    else
      out.push(
        <a key={k++} href={m[5]} target="_blank" rel="noreferrer">
          {m[4]}
        </a>,
      );
    last = re.lastIndex;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}
export function Markdown({ text }: { text: string }) {
  const blocks = text.replace(/\r/g, "").split(/\n{2,}/);
  return (
    <>
      {blocks.map((b, i) => {
        const lines = b.split("\n");
        if (lines.every((l) => /^\s*[-*•]\s+/.test(l)))
          return (
            <ul key={i}>
              {lines.map((l, j) => (
                <li key={j}>{inline(l.replace(/^\s*[-*•]\s+/, ""))}</li>
              ))}
            </ul>
          );
        if (lines.every((l) => /^\s*\d+[.)]\s+/.test(l)))
          return (
            <ol key={i}>
              {lines.map((l, j) => (
                <li key={j}>{inline(l.replace(/^\s*\d+[.)]\s+/, ""))}</li>
              ))}
            </ol>
          );
        const h = /^#{1,4}\s+(.*)$/.exec(lines[0]);
        if (h && lines.length === 1) return <h4 key={i}>{inline(h[1])}</h4>;
        return (
          <p key={i}>
            {lines.map((l, j) => (
              <span key={j}>
                {j > 0 && <br />}
                {inline(l.replace(/^#{1,4}\s+/, ""))}
              </span>
            ))}
          </p>
        );
      })}
    </>
  );
}
function Score({ label, n }: { label: string; n: number }) {
  return (
    <div className="score">
      <span>{label}</span>
      <meter
        min={0}
        max={10}
        low={4}
        high={7}
        optimum={10}
        value={n}
        aria-label={label}
      />
      <strong>{n}</strong>
    </div>
  );
}
function PitchCard({
  p,
  apply,
  busy,
}: {
  p: Pitch;
  apply: () => void;
  busy: boolean;
}) {
  const order = { fatal: 0, major: 1, minor: 2 } as const;
  return (
    <article className="pitch">
      <div className="line">
        <h3>{p.title}</h3>
        <span className={"verdict " + p.verdict}>
          {t("verdict_" + p.verdict)}
        </span>
      </div>
      <p className="logline">{p.logline}</p>
      <small>
        {[
          t("demo_" + p.demographic),
          t("format_" + p.format),
          ...p.genres,
        ].join(", ")}
      </small>
      <div className="scores">
        {(Object.keys(p.scores) as (keyof Pitch["scores"])[]).map((k) => (
          <Score key={k} label={t("score_" + k)} n={p.scores[k]} />
        ))}
      </div>
      <h4>{t("risks")}</h4>
      <ul className="risks">
        {[...p.risks]
          .sort((a, b) => order[a.severity] - order[b.severity])
          .map((r, i) => (
            <li key={i} className={r.severity}>
              <strong>
                <Sev s={r.severity} /> {r.issue}
              </strong>
              <span>{r.why}</span>
              <span className="fix">{r.fix}</span>
            </li>
          ))}
      </ul>
      {p.strengths.length > 0 && (
        <>
          <h4>{t("strengths")}</h4>
          <ul>
            {p.strengths.map((x, i) => (
              <li key={i}>{x}</li>
            ))}
          </ul>
        </>
      )}
      {p.comparables.length > 0 && (
        <>
          <h4>{t("comparables")}</h4>
          <ul className="comparables">
            {p.comparables.map((c, i) => (
              <li key={i} className={c.closeness}>
                <strong>
                  {c.url ? (
                    <a href={c.url} target="_blank" rel="noreferrer">
                      {c.title}
                    </a>
                  ) : (
                    c.title
                  )}
                </strong>{" "}
                <span
                  className={
                    "verdict " +
                    (c.closeness === "near-copy"
                      ? "not-ready"
                      : c.closeness === "close"
                        ? "promising"
                        : "")
                  }
                >
                  {t("close_" + c.closeness)}
                </span>
                <span>{c.overlap}</span>
                <span className="fix">{c.differ}</span>
              </li>
            ))}
          </ul>
        </>
      )}
      {p.targets.length > 0 && (
        <>
          <h4>{t("targets")}</h4>
          <ul>
            {p.targets.map((x, i) => (
              <li key={i}>
                <strong>{x.name}</strong> ({x.pages}): {x.why}
              </li>
            ))}
          </ul>
        </>
      )}
      <h4>{t("nextSteps")}</h4>
      <ol>
        {p.nextSteps.map((x, i) => (
          <li key={i}>{x}</li>
        ))}
      </ol>
      <button className="primary" disabled={busy} onClick={apply}>
        <Check />
        {t("applyPitch")}
      </button>
    </article>
  );
}
function ScaffoldCard({
  sc,
  apply,
  busy,
}: {
  sc: Scaffold;
  apply: () => void;
  busy: boolean;
}) {
  const order = { fatal: 0, major: 1, minor: 2 } as const;
  return (
    <article className="pitch">
      <h3>{t("worldAndCast")}</h3>
      <p>{sc.world.setting}</p>
      {sc.world.era && <small>{sc.world.era}</small>}
      {sc.world.rules.length > 0 && (
        <>
          <h4>{t("worldRules")}</h4>
          <ul>
            {sc.world.rules.map((r, i) => (
              <li key={i}>{r}</li>
            ))}
          </ul>
        </>
      )}
      <h4>{t("risks")}</h4>
      <ul className="risks">
        {[...sc.issues]
          .sort((a, b) => order[a.severity] - order[b.severity])
          .map((r, i) => (
            <li key={i} className={r.severity}>
              <strong>
                <Sev s={r.severity} /> {r.issue}
              </strong>
              <span className="fix">{r.fix}</span>
            </li>
          ))}
      </ul>
      <h4>{t("cast")}</h4>
      {sc.cast.map((c) => (
        <div key={c.name} className="castCard">
          <strong>
            {c.name} <span className="verdict">{t("role_c_" + c.role)}</span>
          </strong>
          <small>{[c.age, c.height].filter(Boolean).join(", ")}</small>
          <span>
            {t("wants")}: {c.want}
          </span>
          <span>
            {t("needs")}: {c.need}
          </span>
          <span>
            {t("flaw")}: {c.flaw}
          </span>
          <span>
            {t("voice")}: {c.voice}
          </span>
          <span>
            {t("look")}: {c.look}
          </span>
          <span>
            {t("silhouette")}: {c.silhouette}
          </span>
        </div>
      ))}
      {sc.world.locations.length > 0 && (
        <>
          <h4>{t("locations")}</h4>
          <ul>
            {sc.world.locations.map((l) => (
              <li key={l.name}>
                <strong>{l.name}</strong>: {l.description}
              </li>
            ))}
          </ul>
        </>
      )}
      {sc.strengths.length > 0 && (
        <>
          <h4>{t("strengths")}</h4>
          <ul>
            {sc.strengths.map((x, i) => (
              <li key={i}>{x}</li>
            ))}
          </ul>
        </>
      )}
      <button className="primary" disabled={busy} onClick={apply}>
        <Check />
        {t("applyScaffold")}
      </button>
    </article>
  );
}
/** An editor review: verdict, scores, issues worst first. */
export function ReviewCard({
  r,
  compact,
}: {
  r: StoredReview;
  compact?: boolean;
}) {
  const order = { fatal: 0, major: 1, minor: 2 } as const;
  const issues = [...r.issues].sort(
    (a, b) => order[a.severity] - order[b.severity],
  );
  return (
    <article className="pitch review">
      <div className="line">
        <strong>
          {t(
            r.kind === "plot"
              ? "plotReview"
              : r.kind === "page"
                ? "pageReviewTitle"
                : "nameReviewTitle",
          )}
        </strong>
        <span
          className={
            "verdict " +
            (r.verdict === "ok"
              ? "ready-to-plot"
              : r.verdict === "revise"
                ? "promising"
                : "not-ready")
          }
        >
          {t("rv_" + r.verdict)}
        </span>
      </div>
      <p>{r.summary}</p>
      {!compact && (
        <div className="scores">
          {Object.entries(r.scores).map(([k, n]) => (
            <Score key={k} label={t("sc_" + k, { defaultValue: k })} n={n} />
          ))}
        </div>
      )}
      <ul className="risks">
        {(compact ? issues.slice(0, 3) : issues).map((x, i) => (
          <li key={i} className={x.severity}>
            <strong>
              <Sev s={x.severity} /> {x.where ? x.where + ": " : ""}
              {x.issue}
            </strong>
            <span className="fix">{x.fix}</span>
          </li>
        ))}
      </ul>
      {!compact && r.strengths.length > 0 && (
        <>
          <h4>{t("strengths")}</h4>
          <ul>
            {r.strengths.map((x, i) => (
              <li key={i}>{x}</li>
            ))}
          </ul>
        </>
      )}
    </article>
  );
}
function RouteCard({
  plan,
  chosen,
  pick,
  busy,
}: {
  plan: RoutePlan;
  chosen?: string;
  pick: (i: number) => void;
  busy: boolean;
}) {
  const order = { fatal: 0, major: 1, minor: 2 } as const;
  return (
    <article className="pitch">
      <h3>{t("routeTitle")}</h3>
      <p>{plan.recommendation}</p>
      {plan.targets.map((x, i) => (
        <div
          key={i}
          className={"castCard target" + (chosen === x.name ? " on" : "")}
        >
          <strong>
            {x.url ? (
              <a href={x.url} target="_blank" rel="noreferrer">
                {x.name}
              </a>
            ) : (
              x.name
            )}
          </strong>
          <small>
            {[
              x.publisher,
              t("kind_" + x.kind),
              x.pages + " " + t("pagesWord"),
              x.deadline ? t("deadline") + " " + x.deadline : "",
              x.verify ? t("toVerify") : "",
            ]
              .filter(Boolean)
              .join(", ")}
          </small>
          <span>{x.fit}</span>
          <span className="fix">{x.requirements}</span>
          <button disabled={busy || chosen === x.name} onClick={() => pick(i)}>
            <Check />
            {t(chosen === x.name ? "aimingHere" : "aimHere")}
          </button>
        </div>
      ))}
      {plan.risks.length > 0 && (
        <>
          <h4>{t("risks")}</h4>
          <ul className="risks">
            {[...plan.risks]
              .sort((a, b) => order[a.severity] - order[b.severity])
              .map((r, i) => (
                <li key={i} className={r.severity}>
                  <strong>
                    <Sev s={r.severity} /> {r.issue}
                  </strong>
                  <span className="fix">{r.fix}</span>
                </li>
              ))}
          </ul>
        </>
      )}
    </article>
  );
}
/** Claude or Codex plans; both read the same project conversations and documents. */
export function PlannerSwitch({
  s,
  call,
  disabled,
  compact,
}: Pick<Props, "s" | "call"> & { disabled?: boolean; compact?: boolean }) {
  return (
    <div
      className="actions plannerSwitch"
      role="group"
      aria-label={t("plannerProvider")}
    >
      <span>{t("plannerProvider")}</span>
      {(["claude", "codex"] as const).map((provider) => (
        <button
          key={provider}
          type="button"
          aria-pressed={s.settings.planner === provider}
          disabled={disabled}
          className={s.settings.planner === provider ? "primary" : ""}
          onClick={() =>
            void call({
              type: "settings",
              value: { ...s.settings, planner: provider },
            })
          }
        >
          {provider === "claude" ? "Claude" : "Codex"}
        </button>
      ))}
    </div>
  );
}
export function EditorDesk({
  s,
  call,
  busy,
  thread = "concept",
  onPitchApplied,
  hideSwitch,
}: Props & {
  thread?: "concept" | "settings" | "route";
  onPitchApplied?: () => void;
  hideSwitch?: boolean;
}) {
  const id = thread;
  const concept = thread === "concept";
  const draftKey = `mirai:chat:${s.project?.id}:${id}`;
  const [text, write] = useState(() => sessionStorage.getItem(draftKey) ?? "");
  useEffect(() => {
    write(sessionStorage.getItem(draftKey) ?? "");
  }, [draftKey]);
  useEffect(() => {
    sessionStorage.setItem(draftKey, text);
  }, [draftKey, text]);
  const ed = s.editor?.thread.id === id ? s.editor : undefined;
  const jobs = s.jobs.filter((j) => j.label?.endsWith("|" + id));
  const running = jobs.find((j) => ["queued", "running"].includes(j.status));
  const failed = jobs[0] && jobs[0].status === "failed" ? jobs[0] : undefined;
  const done = jobs.filter((j) => j.status === "complete").length;
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    void call({ type: "editorLoad", thread: id });
  }, [done, id, s.project?.id]);
  const partial = running?.partial;

  const messages = ed?.thread.messages ?? [];
  const kind = running?.label?.split("|")[0];
  return (
    <div className="editorDesk">
      <div className="chat">
        {!hideSwitch && (
          <PlannerSwitch s={s} call={call} disabled={busy || !!running} />
        )}
        <div className="messages" aria-live="polite">
          {messages.map((m, i) => (
            <div key={i} className={"msg " + m.role}>
              <small>{t(m.role === "user" ? "you" : "editorName")}</small>
              {m.role === "editor" ? (
                <Markdown text={m.text} />
              ) : (
                <p>{m.text}</p>
              )}
            </div>
          ))}
          {running && (
            <div className="msg editor pending">
              <small>
                {t(
                  kind === "pitch"
                    ? "draftingPitch"
                    : kind === "scan"
                      ? "scanning"
                      : "thinking",
                )}
              </small>
              {partial ? (
                <Markdown text={partial} />
              ) : (
                <p className="dots">…</p>
              )}
            </div>
          )}
          {failed && !running && (
            <p role="alert">
              {t("editorFailed", {
                detail: failed.detail ?? t(failed.reason ?? "failure"),
              })}
            </p>
          )}
          <div ref={end} />
        </div>
        <form
          className="composer"
          onSubmit={async (e) => {
            e.preventDefault();
            if (
              text.trim() &&
              (await call({ type: "editorSend", thread: id, text }))
            )
              write("");
          }}
        >
          <textarea
            rows={3}
            maxLength={8000}
            value={text}
            aria-label={t("messageEditor")}
            placeholder={t(
              messages.length
                ? "replyHint"
                : concept
                  ? "firstMessageHint"
                  : thread === "route"
                    ? "routeFirstHint"
                    : "settingsFirstHint",
            )}
            onChange={(e) => write(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.metaKey || e.ctrlKey))
                (e.currentTarget.form as HTMLFormElement).requestSubmit();
            }}
          />
          <div className="actions">
            <button
              className="primary"
              disabled={busy || !!running || !text.trim()}
            >
              <Send />
              {t("send")}
            </button>
            {concept ? (
              <>
                <button
                  type="button"
                  disabled={busy || !!running || !ed?.thread.session}
                  onClick={() => call({ type: "editorPitch", thread: id })}
                >
                  <FileText />
                  {t("draftPitch")}
                </button>
                <button
                  type="button"
                  disabled={busy || !!running || !ed?.thread.session}
                  onClick={() => call({ type: "editorScan", thread: id })}
                >
                  <Search />
                  {t("scanMarket")}
                </button>
              </>
            ) : thread === "route" ? (
              <button
                type="button"
                disabled={busy || !!running}
                onClick={() => call({ type: "editorRoute", thread: id })}
              >
                <Search />
                {t("researchRoute")}
              </button>
            ) : (
              <button
                type="button"
                disabled={busy || !!running}
                onClick={() => call({ type: "editorScaffold", thread: id })}
              >
                <FileText />
                {t("draftScaffold")}
              </button>
            )}
          </div>
          <small>{t("editorCostNote")}</small>
        </form>
      </div>
      <aside className="editorSide">
        {thread === "route" ? (
          ed?.thread.route ? (
            <RouteCard
              plan={ed.thread.route as unknown as RoutePlan}
              busy={busy}
              chosen={
                (s.project as { route?: { name?: string } } | undefined)?.route
                  ?.name
              }
              pick={(index) => call({ type: "routeChoose", thread: id, index })}
            />
          ) : (
            <p className="emptyStage">{t("noRouteYet")}</p>
          )
        ) : !concept ? (
          ed?.thread.scaffold ? (
            <ScaffoldCard
              sc={ed.thread.scaffold as unknown as Scaffold}
              busy={busy}
              apply={() => call({ type: "scaffoldApply", thread: id })}
            />
          ) : (
            <p className="emptyStage">{t("noScaffoldYet")}</p>
          )
        ) : ed?.thread.pitch ? (
          <PitchCard
            p={ed.thread.pitch}
            busy={busy}
            apply={async () => {
              if (await call({ type: "pitchApply", thread: id }))
                onPitchApplied?.();
            }}
          />
        ) : (
          <p className="emptyStage">{t("noPitchYet")}</p>
        )}
        {concept && <h3>{t("library")}</h3>}
        {concept && !ed?.library.length && <small>{t("libraryEmpty")}</small>}
        <ul className="library">
          {(concept ? (ed?.library ?? []) : []).map((r) => (
            <li key={r.id}>
              <a href={r.url} target="_blank" rel="noreferrer">
                {r.title}
              </a>
              {r.native && r.native !== r.title ? (
                <small> {r.native}</small>
              ) : null}
              <small>
                {" "}
                {[
                  r.year,
                  ...r.genres.slice(0, 3),
                  r.popularity ? "♥ " + r.popularity.toLocaleString() : "",
                ]
                  .filter(Boolean)
                  .join(", ")}
              </small>
            </li>
          ))}
        </ul>
      </aside>
    </div>
  );
}
