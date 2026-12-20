import { useEffect } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Circle,
  Sparkles,
  PenLine,
} from "lucide-react";
import type { Bridge, Request, State } from "../../packages/core/ipc";
import { preSteps, type PreStep } from "../../packages/core/preproduction";
import i18n from "../../packages/i18n";
import { EditorDesk, PlannerSwitch } from "./EditorDesk";
import { Bible, Board, Chapters, SheetThumb } from "./StoryDesk";
const t = (k: string, v: Record<string, unknown> = {}) =>
  String(i18n.t(k, v as never));
type Props = {
  api: Bridge;
  s: State;
  call: (r: Request) => Promise<boolean>;
  busy: boolean;
};
/** Every character's reference sheets, with one button to draw the missing ones. */
export function CharacterSheets(props: Props & { toWorld: () => void }) {
  const { s, call, busy, api } = props;
  const cast = s.project?.characters ?? [];
  const drawing = (id: string) =>
    s.jobs.find(
      (j) =>
        j.label === "sheet|" + id && ["queued", "running"].includes(j.status),
    );
  const missing = cast.filter((c) => c.look.trim() && !c.sheets.length);
  const noLook = cast.filter((c) => !c.look.trim());
  return (
    <div className="castSheets">
      <div className="sbAll">
        <button
          className="primary"
          disabled={busy || !missing.length || cast.some((c) => drawing(c.id))}
          onClick={() => call({ type: "sheetsAll" })}
        >
          <Sparkles />
          {t("sheetsAll", { n: missing.length })}
        </button>
        <small>{t("sheetsAllHint")}</small>
      </div>
      {noLook.length > 0 && (
        <p role="note">
          {t("sheetsNoLook", { names: noLook.map((c) => c.name).join(", ") })}{" "}
          <button onClick={props.toWorld}>{t("pre_world")}</button>
        </p>
      )}
      {!cast.length && <p>{t("sheetsNoCast")}</p>}
      <div className="castGrid">
        {cast.map((c) => {
          const job = drawing(c.id);
          return (
            <article key={c.id} className="castBlock">
              <div className="line">
                <strong>{c.name}</strong>
                <small>{c.profile}</small>
              </div>
              <p>{c.look || t("sheetsLookMissing")}</p>
              <div className="sheetRow">
                {c.sheets.map((sh) => (
                  <SheetThumb key={sh} api={api} character={c.id} sheet={sh} />
                ))}
              </div>
              <button
                disabled={busy || !!job || !c.look.trim()}
                onClick={() =>
                  call({ type: "characterSheet", character: c.id })
                }
              >
                <PenLine />
                {job
                  ? t(job.status) + " · " + job.progress + "%"
                  : t(c.sheets.length ? "sheetAnother" : "refSheetDraw")}
              </button>
            </article>
          );
        })}
      </div>
    </div>
  );
}
/** Pre-production, one step at a time: the editor drafts, the author decides, then Proceed. */
export function Guide(props: Props) {
  const { s, call, busy } = props;
  const pre = s.pre;
  // any project change (target chosen, sheets drawn, plan saved …) re-checks the step
  const projectKey = JSON.stringify(s.project);
  const done = s.jobs.filter((j) => j.status === "complete").length;
  useEffect(() => {
    void call({ type: "preLoad" });
  }, [s.project?.id, projectKey, done]);
  const step: PreStep = pre?.step ?? s.project?.pre.step ?? "concept";
  // the checklist from the service describes the current step only
  const current = pre?.step === step ? pre : undefined;
  const go = (k: PreStep) => void call({ type: "preGo", step: k });
  const i = preSteps.indexOf(step);
  const next = preSteps[i + 1];
  const prev = preSteps[i - 1];
  const editorBusy = s.jobs.some(
    (j) =>
      ["queued", "running"].includes(j.status) &&
      /^(editor|pitch|scaffold|route|scan|plan|plotreview|namereview)\|?/.test(
        j.label ?? "",
      ),
  );
  return (
    <div className="guide">
      <nav className="guideSteps" aria-label={t("guide")}>
        <ol>
          {preSteps.map((k, n) => {
            const isDone = !!(s.project?.pre.done ?? {})[k];
            return (
              <li key={k}>
                <button
                  aria-current={k === step ? "step" : undefined}
                  className={k === step ? "current" : isDone ? "done" : ""}
                  onClick={() => go(k)}
                >
                  {isDone ? <Check /> : <Circle />}
                  <span>
                    {n + 1}. {t("pre_" + k)}
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
        <small>{t("guideSaved")}</small>
      </nav>
      <section className="guideMain">
        <header className="line divider">
          <h3>
            {i + 1}. {t("pre_" + step)}
          </h3>
          <PlannerSwitch s={s} call={call} disabled={busy || editorBusy} />
        </header>
        <div className="guideHow">
          <p>{t("pre_" + step + "_what")}</p>
          <ol>
            {t("pre_" + step + "_do")
              .split("|")
              .map((x, n) => (
                <li key={n}>{x}</li>
              ))}
          </ol>
        </div>
        <div className="guideBody">
          {step === "concept" && (
            <EditorDesk
              key={s.project?.id + ":concept"}
              {...props}
              hideSwitch
            />
          )}
          {step === "world" && (
            <Bible key={s.project?.id} {...props} hideSwitch />
          )}
          {step === "target" && (
            <EditorDesk
              key={s.project?.id + ":route"}
              {...props}
              thread="route"
              hideSwitch
            />
          )}
          {step === "characters" && (
            <CharacterSheets {...props} toWorld={() => go("world")} />
          )}
          {step === "plot" && <Chapters {...props} mode="plot" />}
          {step === "storyboard" && <Chapters {...props} mode="storyboard" />}
          {step === "board" && (
            <>
              <p className="verdict ready-to-plot">{t("pre_boardReady")}</p>
              <Board {...props} />
            </>
          )}
        </div>
        <footer className="guideFooter">
          {current && current.checks.length > 0 && (
            <ul className="checks">
              {current.checks.map((c) => (
                <li
                  key={c.key}
                  className={c.ok ? "ok" : c.need ? "need" : "advice"}
                >
                  {c.ok ? <Check /> : <Circle />}
                  <span>
                    {t(c.key)}
                    {!c.ok && c.detail ? " · " + c.detail : ""}
                    {!c.ok && !c.need ? " · " + t("pre_optional") : ""}
                  </span>
                </li>
              ))}
            </ul>
          )}
          {!current && step !== "board" && (
            <small>{t("guideNotCurrent")}</small>
          )}
          <div className="actions">
            {prev && (
              <button onClick={() => go(prev)}>
                <ArrowLeft />
                {t("pre_back")}
              </button>
            )}
            {next && current && (
              <>
                <button
                  className="primary"
                  disabled={busy || !current.ready}
                  onClick={() =>
                    call({ type: "preProceed", step, force: false })
                  }
                >
                  {t("pre_proceed", { next: t("pre_" + next) })}
                  <ArrowRight />
                </button>
                {!current.ready && (
                  <button
                    disabled={busy}
                    onClick={() =>
                      confirm(t("pre_forceConfirm")) &&
                      call({ type: "preProceed", step, force: true })
                    }
                  >
                    {t("pre_force")}
                  </button>
                )}
              </>
            )}
            {next && !current && (
              <button className="primary" onClick={() => go(step)}>
                {t("guideWorkHere")}
              </button>
            )}
          </div>
        </footer>
      </section>
    </div>
  );
}
