import { useEffect, useRef, useState } from "react";
import { Check, Circle, Send, X } from "lucide-react";
import type { Bridge, Request, State } from "../../packages/core/ipc";
import { preSteps, type PreStep } from "../../packages/core/preproduction";
import { costly, visiblePartial } from "../../packages/core/studio";
import "./studio.css";
import i18n from "../../packages/i18n";
import { Markdown, PlannerSwitch } from "./EditorDesk";
import { Chapters } from "./StoryDesk";
import { CharacterSheets } from "./Guide";
const t = (k: string, v: Record<string, unknown> = {}) =>
  String(i18n.t(k, v as never));
type Props = {
  api: Bridge;
  s: State;
  call: (r: Request) => Promise<boolean>;
  busy: boolean;
};
const stepDoc: Partial<Record<PreStep, string>> = {
  concept: "01 Pitch.md",
  world: "02 World.md",
  target: "05 Target.md",
  plot: "06 Chapters/Chapter {n}.md",
};
/** What the current step has produced: its document, the sheets, or the storyboards. */
function StepPanel(props: Props & { step: PreStep }) {
  const { api, s, step } = props;
  const [text, setText] = useState("");
  const chapter = s.project?.series.chapters.at(-1);
  const path = stepDoc[step]?.replace("{n}", String(chapter?.number ?? 1));
  const done = s.jobs.filter((j) => j.status === "complete").length;
  const key = JSON.stringify(s.project);
  useEffect(() => {
    if (!path) return;
    let live = true;
    void (async () => {
      await api.call({ type: "docsList" });
      const st = await api.call({ type: "docRead", path }).catch(() => null);
      if (live) setText(st?.doc?.text ?? "");
    })();
    return () => {
      live = false;
    };
  }, [path, done, key]);
  if (step === "characters")
    return (
      <CharacterSheets
        {...props}
        toWorld={() => props.call({ type: "preGo", step: "world" })}
      />
    );
  if (step === "storyboard" || step === "board")
    return <Chapters {...props} mode="storyboard" />;
  if (step === "plot" && !chapter)
    return <p className="muted">{t("studioNothingYet")}</p>;
  return text ? (
    <Markdown text={text} />
  ) : (
    <p className="muted">{t("studioNothingYet")}</p>
  );
}
/** Pre-production as one conversation: the editor drafts, keeps the documents and says when to move on. */
export function Studio(props: Props) {
  const { s, call, busy } = props;
  const [text, write] = useState(
    () => sessionStorage.getItem("mirai:studio:" + s.project?.id) ?? "",
  );
  useEffect(() => {
    sessionStorage.setItem("mirai:studio:" + s.project?.id, text);
  }, [text]);
  const jobs = s.jobs.filter((j) => j.label === "editor|studio");
  const running = jobs.find((j) => ["queued", "running"].includes(j.status));
  const failed = jobs[0]?.status === "failed" ? jobs[0] : undefined;
  const finished = s.jobs.filter((j) => j.status === "complete").length;
  useEffect(() => {
    void call({ type: "editorLoad", thread: "studio" });
    void call({ type: "preLoad" });
  }, [s.project?.id, finished, s.project?.pre.step]);
  const thread = s.editor?.thread.id === "studio" ? s.editor.thread : undefined;
  const messages = thread?.messages ?? [];
  const lastEditor = messages.map((m) => m.role).lastIndexOf("editor");
  const step: PreStep = s.pre?.step ?? s.project?.pre.step ?? "concept";
  const working = s.jobs.filter(
    (j) =>
      ["queued", "running"].includes(j.status) &&
      j.label &&
      j.label !== "editor|studio",
  );
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // newer Chromium returns a promise here; an effect must not return it
    void end.current?.scrollIntoView({ block: "end" });
  }, [messages.length, running?.partial]);
  const send = async (value = text) => {
    if (!value.trim()) return;
    if (await call({ type: "studioSend", text: value.trim() })) write("");
  };
  const boards = step === "storyboard" || step === "board";
  // switches answer at once; the project catches up when the save returns
  const [mode, setMode] = useState<{
    auto: boolean;
    askImages: boolean;
  } | null>(null);
  const auto = mode?.auto ?? s.project?.pre.auto ?? true;
  const askImages = mode?.askImages ?? s.project?.pre.askImages ?? false;
  const setModeNow = (next: { auto: boolean; askImages: boolean }) => {
    setMode(next);
    void call({ type: "studioMode", ...next }).then(() => setMode(null));
  };
  return (
    <div className="studio">
      <header className="studioTop">
        <ol className="rail" aria-label={t("guide")}>
          {preSteps.map((k, n) => {
            const isDone = !!(s.project?.pre.done ?? {})[k];
            return (
              <li key={k}>
                <button
                  aria-current={k === step ? "step" : undefined}
                  className={k === step ? "current" : isDone ? "done" : ""}
                  title={t("studioJump")}
                  onClick={() => call({ type: "preGo", step: k })}
                >
                  {isDone ? <Check /> : <Circle />}
                  {n + 1}. {t("pre_" + k)}
                </button>
              </li>
            );
          })}
        </ol>
        <div className="studioTools">
          <label className="toggle" title={t("autopilotHint")}>
            <input
              type="checkbox"
              checked={auto}
              onChange={(e) =>
                setModeNow({ auto: e.target.checked, askImages })
              }
            />
            {t("autopilot")}
          </label>
          {auto && (
            <label className="toggle">
              <input
                type="checkbox"
                checked={askImages}
                onChange={(e) =>
                  setModeNow({ auto, askImages: e.target.checked })
                }
              />
              {t("askImages")}
            </label>
          )}
          <PlannerSwitch s={s} call={call} disabled={!!running} compact />
        </div>
      </header>
      <div className={"studioBody" + (boards ? " boards" : "")}>
        <section className="studioChat" aria-label={t("studioChat")}>
          <div className="messages" aria-live="polite">
            {!messages.length && (
              <div className="msg editor">
                <small>{t("editorName")}</small>
                <Markdown text={t("studioHello")} />
                <div className="actions">
                  {["studioStart1", "studioStart2"].map((k) => (
                    <button key={k} onClick={() => write(t(k + "Text"))}>
                      {t(k)}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {messages.map((m, i) =>
              m.role === "app" ? (
                <p key={i} className="appNote">
                  {t(
                    / failed/.test(m.text)
                      ? "studioAppFailed"
                      : "studioAppNote",
                  )}
                </p>
              ) : (
                <div key={i} className={"msg " + m.role}>
                  <small>{t(m.role === "user" ? "you" : "editorName")}</small>
                  {m.role === "editor" ? (
                    <Markdown text={m.text} />
                  ) : (
                    <p>{m.text}</p>
                  )}
                  {!!m.actions?.length && (
                    <div className="actions studioActions">
                      {m.actions.map((a, k) =>
                        a.status === "dismissed" ? null : a.status ===
                          "done" ? (
                          <span key={k} className="actionDone">
                            <Check /> {a.label}
                          </span>
                        ) : (
                          <span key={k} className="actionOffer">
                            <button
                              className={
                                k === 0 && a.status === "suggested"
                                  ? "primary"
                                  : ""
                              }
                              disabled={busy || i !== lastEditor}
                              onClick={() =>
                                call({
                                  type: "studioAct",
                                  message: i,
                                  action: k,
                                })
                              }
                            >
                              {a.label}
                              {a.status === "failed"
                                ? " · " + t("studioRetry")
                                : ""}
                            </button>
                            {costly(a.kind) && (
                              <small>{t("studioMakesImages")}</small>
                            )}
                            {i === lastEditor && (
                              <button
                                className="dismiss"
                                aria-label={t("studioDismiss")}
                                disabled={busy}
                                onClick={() =>
                                  call({
                                    type: "studioDismiss",
                                    message: i,
                                    action: k,
                                  })
                                }
                              >
                                <X />
                              </button>
                            )}
                          </span>
                        ),
                      )}
                    </div>
                  )}
                </div>
              ),
            )}
            {running && (
              <div className="msg editor pending">
                <small>
                  {t("editorName")} · {t("thinking")}
                </small>
                {running.partial ? (
                  <Markdown text={visiblePartial(running.partial)} />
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
            {working.length > 0 && (
              <p className="appNote working">
                {t("studioWorking", { n: working.length })} ·{" "}
                {working
                  .map((j) => t("job_" + j.label!.split("|")[0]))
                  .filter((x, i, a) => a.indexOf(x) === i)
                  .join(", ")}
              </p>
            )}
            <div ref={end} />
          </div>
          <form
            className="composer"
            onSubmit={(e) => {
              e.preventDefault();
              void send();
            }}
          >
            {messages.length > 0 && (
              <div className="quick">
                {["studioQuickGo", "studioQuickWeak", "studioQuickNext"].map(
                  (k) => (
                    <button
                      key={k}
                      type="button"
                      disabled={busy || !!running}
                      onClick={() => send(t(k))}
                    >
                      {t(k)}
                    </button>
                  ),
                )}
              </div>
            )}
            <textarea
              aria-label={t("messageEditor")}
              rows={3}
              value={text}
              placeholder={t("studioPlaceholder")}
              onChange={(e) => write(e.target.value)}
              onKeyDown={(e) => {
                if (
                  e.key === "Enter" &&
                  !e.shiftKey &&
                  !e.nativeEvent.isComposing
                ) {
                  e.preventDefault();
                  void send();
                }
              }}
            />
            <button
              className="primary"
              disabled={busy || !!running || !text.trim()}
            >
              <Send />
              {t("send")}
            </button>
          </form>
        </section>
        <aside className="studioSide" aria-label={t("pre_" + step)}>
          <h3>{t("pre_" + step)}</h3>
          <StepPanel {...props} step={step} />
        </aside>
      </div>
    </div>
  );
}
