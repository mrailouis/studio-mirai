import { useEffect, useState, useRef, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import {
  Settings,
  Plus,
  FolderOpen,
  House,
  Globe,
  X,
  Play,
  HardDrive,
  Check,
  Layers,
} from "lucide-react";
import {
  state,
  job,
  TERMS_VERSION,
  type Bridge,
  type Request,
  type State,
} from "../../packages/core/ipc";
import { name } from "../../packages/core/project";
import i18n, { locales } from "../../packages/i18n";
import { Landscape } from "../../packages/brand/Landscape";
// macOS: the window has no title bar; the app bar hosts the traffic lights
if (
  (window as Window & { studio?: unknown }).studio &&
  /Mac/.test(navigator.userAgent)
)
  document.documentElement.classList.add("macFrame");
import "./style.css";
import { SceneDesk } from "./SceneDesk";
import { PageDesk } from "./PageDesk";
import { StoryDesk } from "./StoryDesk";
import { Legal } from "./Legal";

const desktop = (window as Window & { studio?: Bridge }).studio;
const api: Bridge = desktop ?? {
  async call(input) {
    return (
      await fetch("/api/call", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      })
    ).json();
  },
  listen(fn) {
    const events = new EventSource("/api/events");
    events.onmessage = (e) => fn(job.parse(JSON.parse(e.data)));
    return () => events.close();
  },
};
function Modal({
  title,
  close,
  children,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  return (
    <dialog ref={ref} onCancel={close} aria-label={title}>
      <div className="line">
        <h2>{title}</h2>
        <button className="icon" onClick={close} aria-label={i18n.t("close")}>
          <X />
        </button>
      </div>
      {children}
    </dialog>
  );
}
// HTTP replies and streamed events can arrive out of order.
type Job = State["jobs"][number];
function newer(previous: Job | undefined, incoming: Job) {
  if (!previous) return incoming;
  if (!["queued", "running"].includes(previous.status)) return previous;
  if (
    incoming.status === "queued" ||
    (incoming.status === "running" && previous.progress > incoming.progress)
  )
    return previous;
  return incoming;
}
const workspaces = ["planning", "scenes", "pages", "notes"] as const;
/** Project folder name without the .mrai suffix. */
const folderName = (folder: string) =>
  folder
    .split(/[\\/]/)
    .pop()
    ?.replace(/\.mrai$/, "") ?? folder;
type Workspace = (typeof workspaces)[number];
function App() {
  const [s, set] = useState<State>({
    settings: {
      locale: "en",
      recent: [],
      codex: "",
      claude: "",
      planner: "claude",
      correction: 1,
      printer: { paper: "iso-a4", margin: 5 },
      profiles: [],
      screen: null,
      accepted: null,
    },
    jobs: [],
  });
  const [booted, setBooted] = useState(false);
  const [modal, show] = useState(""),
    [error, warn] = useState(""),
    [busy, lock] = useState(false);
  const [title, type] = useState(""),
    [paths, edit] = useState({ codex: "", claude: "" });
  const [draft, write] = useState({
    name: "",
    premise: "",
    direction: "rtl" as "rtl" | "ltr",
  });
  const p = s.project,
    lang = s.settings.locale,
    t = (key: string) => i18n.t(key);
  const dirty =
    p &&
    (p.name !== draft.name ||
      p.direction !== draft.direction ||
      p.bible.premise !== draft.premise);
  const close = () => {
    show("");
    warn("");
  };
  async function call(input: Request) {
    warn("");
    lock(true);
    try {
      const next = state.parse(await api.call(input));
      if (next.error) {
        warn(next.error);
        return false;
      }
      const locale = next.settings.locale;
      if (locale !== i18n.language) await i18n.changeLanguage(locale);
      document.documentElement.lang = locale;
      document.documentElement.dir = i18n.dir(locale);
      if (
        next.project &&
        (next.folder !== s.folder ||
          input.type === "save" ||
          input.type === "load" ||
          // the saved story notes changed elsewhere (e.g. a 企画書 applied) and nothing is being edited
          (!dirty &&
            (next.project.name !== p?.name ||
              next.project.bible.premise !== p?.bible.premise ||
              next.project.direction !== p?.direction)))
      )
        write({
          name: next.project.name,
          premise: next.project.bible.premise,
          direction: next.project.direction,
        });
      set((old) => {
        const byId = new Map(old.jobs.map((j) => [j.id, j]));
        // screen data one request loads must survive another screen's request (same project only)
        const kept =
          old.folder === next.folder
            ? Object.fromEntries(
                (["editor", "editorHistory", "pre", "docs", "board"] as const)
                  .filter((k) => next[k] === undefined && old[k] !== undefined)
                  .map((k) => [k, old[k]]),
              )
            : {};
        return {
          ...kept,
          ...next,
          jobs: next.jobs.map((j) => newer(byId.get(j.id), j)),
        };
      });
      return true;
    } catch {
      warn("failure");
      return false;
    } finally {
      lock(false);
    }
  }
  useEffect(() => {
    const stop = api.listen((value) => {
      const item = job.parse(value);
      if (
        (item.scene ||
          item.chapter ||
          item.label?.startsWith("sheet|") ||
          item.label?.startsWith("scaffold|")) &&
        item.status === "complete"
      ) {
        void api
          .call({ type: "load" })
          .then((result) =>
            set((old) =>
              old.folder === result.folder
                ? {
                    ...old,
                    scenes: result.scenes,
                    project: result.project,
                    pages: result.pages,
                  }
                : old,
            ),
          )
          .catch(() => warn("failure"));
      }
      set((old) => ({
        ...old,
        jobs: old.jobs.map((j) => (j.id === item.id ? newer(j, item) : j)),
      }));
    });
    void call({ type: "load" }).then(() => setBooted(true));
    return stop;
  }, []);
  useEffect(() => {
    const guard = (e: BeforeUnloadEvent) => {
      if (dirty) {
        e.preventDefault();
        e.returnValue = true;
      }
    };
    window.addEventListener("beforeunload", guard);
    return () => window.removeEventListener("beforeunload", guard);
  }, [dirty]);
  const alert = error && <p role="alert">{t(error)}</p>;
  const [legal, showLegal] = useState<"" | "terms" | "privacy">("");
  const [ws, pickWs] = useState<Workspace>("planning");
  useEffect(() => {
    const saved = p && sessionStorage.getItem(`mirai:ws:${p.id}`);
    pickWs(
      workspaces.includes(saved as Workspace)
        ? (saved as Workspace)
        : "planning",
    );
  }, [p?.id]);
  const setWs = (k: Workspace) => {
    pickWs(k);
    if (p) sessionStorage.setItem(`mirai:ws:${p.id}`, k);
  };
  const openSettings = (doc: "" | "terms" | "privacy" = "") => {
    edit({ codex: s.settings.codex, claude: s.settings.claude });
    showLegal(doc);
    show("settings");
    call({ type: "detect" });
  };
  const newProject = () => {
    type("");
    warn("");
    show("new");
  };
  const closeProject = () => {
    if (!dirty || confirm(t("discard"))) call({ type: "close" });
  };
  // native application menu (File / View / Help …) commands
  const onMenu = useRef((_: string) => {});
  onMenu.current = (action) => {
    if (action.startsWith("workspace:")) {
      const k = action.slice(10) as Workspace;
      if (p && workspaces.includes(k)) setWs(k);
      return;
    }
    if (action === "settings") return openSettings();
    if (action === "terms" || action === "privacy") return openSettings(action);
    if (busy) return;
    if (action === "new") newProject();
    else if (action === "open" && (!dirty || confirm(t("discard"))))
      call({ type: "open" });
    else if (action === "close" && p) closeProject();
  };
  useEffect(() => api.onMenu?.((a) => onMenu.current(a)), []);
  if (booted && s.settings.accepted !== TERMS_VERSION)
    return (
      <main className="legalGate">
        <Legal
          mode="agree"
          agree={() =>
            call({
              type: "settings",
              value: { ...s.settings, accepted: TERMS_VERSION },
            })
          }
        />
      </main>
    );
  return (
    <>
      <header className="appBar">
        <div className="logo" title={t("jp")}>
          <b>{t("seal")}</b>
          {!p && <strong>{t("brand")}</strong>}
        </div>
        {p && (
          <>
            <button
              className="icon home"
              aria-label={t("desk")}
              title={t("desk")}
              disabled={busy}
              onClick={closeProject}
            >
              <House />
            </button>
            <h1 className="projectName" title={s.folder}>
              {p.name}
            </h1>
            <nav className="workspaces" role="tablist" aria-label={p.name}>
              {workspaces.map((k, i) => (
                <button
                  key={k}
                  role="tab"
                  aria-selected={ws === k}
                  title={`${t(k === "notes" ? "story" : k)} (${/Mac/.test(navigator.userAgent) ? "⌘" : "Ctrl+"}${i + 1})`}
                  onClick={() => setWs(k)}
                >
                  {t(k === "notes" ? "story" : k)}
                </button>
              ))}
            </nav>
          </>
        )}
        <span className="appBarSpacer" />
        <button
          className="icon"
          aria-label={t("settings")}
          title={t("settings")}
          disabled={busy}
          onClick={() => openSettings()}
        >
          <Settings />
        </button>
      </header>
      <main className={p ? "project" : "start"}>
        {!modal && alert}
        {!p ? (
          <>
            <aside className="homeRail">
              <button className="primary" disabled={busy} onClick={newProject}>
                <Plus />
                {t("new")}
              </button>
              {desktop && (
                <button disabled={busy} onClick={() => call({ type: "open" })}>
                  <FolderOpen />
                  {t("open")}
                </button>
              )}
              <span className="appBarSpacer" />
              <div className="railBrand">
                <strong>{t("brand")}</strong>
                <span>{t("jp")}</span>
              </div>
            </aside>
            <div className="homeMain">
              <section className="hero">
                <div className="copy">
                  <small>{t("studio")}</small>
                  <h1>{t("home")}</h1>
                  <p>{t("intro")}</p>
                </div>
                <Landscape />
              </section>
              <div className="line divider">
                <h2>{t("recent")}</h2>
                <code>{s.settings.recent.length}</code>
              </div>
              {s.settings.recent.length > 0 && (
                <div className="recentGrid">
                  {s.settings.recent.map((folder, index) => (
                    <button
                      key={folder}
                      className="recent"
                      disabled={busy}
                      title={folder}
                      onClick={() => call({ type: "recent", index })}
                    >
                      <span className="thumb" aria-hidden>
                        <span className="sheet">
                          <i />
                          <i />
                          <i />
                          <em>{[...folderName(folder)][0]}</em>
                        </span>
                      </span>
                      <span className="meta">
                        <strong>{folderName(folder)}</strong>
                        <small>{folder}</small>
                      </span>
                    </button>
                  ))}
                </div>
              )}
              {!s.settings.recent.length && (
                <div className="empty">
                  <FolderOpen />
                  <strong>{t("empty")}</strong>
                  <p>{t("emptyHint")}</p>
                </div>
              )}
            </div>
          </>
        ) : (
          <>
            <div className="workspace" hidden={ws !== "planning"}>
              <StoryDesk api={api} s={s} call={call} busy={busy} />
            </div>
            <div className="workspace" hidden={ws !== "scenes"}>
              <SceneDesk key={p.id} api={api} s={s} call={call} busy={busy} />
            </div>
            <div className="workspace" hidden={ws !== "pages"}>
              <PageDesk
                key={"pages-" + p.id}
                api={api}
                s={s}
                call={call}
                busy={busy}
              />
            </div>
            <div className="workspace columns" hidden={ws !== "notes"}>
              <section>
                <div className="line divider">
                  <h2>{t("story")}</h2>
                  <span>{t(dirty ? "unsaved" : "saved")}</span>
                </div>
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    await call({ type: "save", ...draft });
                  }}
                >
                  <label>
                    {t("name")}
                    <input
                      required
                      maxLength={100}
                      disabled={busy}
                      value={draft.name}
                      onChange={(e) =>
                        write({ ...draft, name: e.target.value })
                      }
                    />
                  </label>
                  <label>
                    {t("direction")}
                    <select
                      value={draft.direction}
                      disabled={busy}
                      onChange={() =>
                        write({
                          ...draft,
                          direction: draft.direction === "rtl" ? "ltr" : "rtl",
                        })
                      }
                    >
                      <option value="rtl">{t("rtl")}</option>
                      <option value="ltr">{t("ltr")}</option>
                    </select>
                  </label>
                  <label>
                    {t("premise")}
                    <textarea
                      rows={6}
                      maxLength={50000}
                      disabled={busy}
                      placeholder={t("placeholder")}
                      value={draft.premise}
                      onChange={(e) =>
                        write({ ...draft, premise: e.target.value })
                      }
                    />
                  </label>
                  <button disabled={!dirty || busy} className="primary">
                    <Check />
                    {t("save")}
                  </button>
                </form>
              </section>
              <section>
                <div className="line divider">
                  <h2>{t("jobs")}</h2>
                  <Layers />
                </div>
                <p>{t("offline")}</p>
                <button disabled={busy} onClick={() => call({ type: "run" })}>
                  <Play />
                  {t("run")}
                </button>
                {!s.jobs.length && <div className="empty">{t("noJobs")}</div>}
                {s.jobs.map((j) => {
                  const active = ["queued", "running"].includes(j.status);
                  return (
                    <article key={j.id}>
                      <div className="line">
                        <strong>
                          {j.label?.startsWith("sheet|")
                            ? t("jobSheet")
                            : /^(editor|pitch|scan|scaffold|route|plotreview|namereview|pagereview|tone|clip|package)\|/.test(
                                  j.label ?? "",
                                )
                              ? t("jobEditor")
                              : j.chapter
                                ? t(j.label === "plan" ? "jobPlan" : "jobName")
                                : j.page
                                  ? t(
                                      "stage_" +
                                        (j.label?.split("|")[0] ?? "job"),
                                    )
                                  : t(j.scene ? "scenes" : "proof")}
                        </strong>
                        <span role="status">
                          {t(j.status)} {j.progress}%
                        </span>
                      </div>
                      <progress
                        aria-label={t("proof")}
                        max="100"
                        value={j.progress}
                      />
                      <div className="line">
                        <span>
                          {new Date(j.time).toLocaleString(lang)}{" "}
                          {j.reason && t(j.reason)}
                        </span>
                        {j.status !== "complete" && (
                          <button
                            disabled={busy}
                            onClick={() =>
                              call({
                                type: active ? "cancel" : "retry",
                                id: j.id,
                              })
                            }
                          >
                            {t(active ? "cancel" : "retry")}
                          </button>
                        )}
                      </div>
                    </article>
                  );
                })}
              </section>
            </div>
          </>
        )}
      </main>
      <footer className="statusBar">
        <HardDrive />
        {t(desktop ? "local" : "dev")}
        {p && <span className="statusPath">{s.folder}</span>}
        <label className="languagePick">
          <Globe />
          <select
            className="language"
            aria-label={t("language")}
            value={lang}
            disabled={busy}
            onChange={(e) =>
              call({
                type: "settings",
                value: { ...s.settings, locale: e.target.value },
              })
            }
          >
            {locales.map((l) => (
              <option key={l} value={l}>
                {new Intl.DisplayNames([l], { type: "language" }).of(l)}
              </option>
            ))}
          </select>
        </label>
      </footer>
      {modal === "new" && (
        <Modal title={t("new")} close={close}>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (await call({ type: "create", name: title })) close();
            }}
          >
            <label>
              {t("name")}
              <input
                autoFocus
                required
                value={title}
                maxLength={100}
                onChange={(e) => type(e.target.value)}
              />
            </label>
            <p>
              {t(
                title && !name.safeParse(title).success
                  ? "invalidName"
                  : desktop
                    ? "location"
                    : "dev",
              )}
            </p>
            {alert}
            <button
              className="primary"
              disabled={busy || !name.safeParse(title).success}
            >
              {t("create")}
            </button>
          </form>
        </Modal>
      )}
      {modal === "settings" && (
        <Modal title={t("settings")} close={close}>
          <div className="actions">
            <button onClick={() => showLegal("terms")}>
              {t("termsOfUse")}
            </button>
            <button onClick={() => showLegal("privacy")}>
              {t("privacyPolicy")}
            </button>
          </div>
          {legal && (
            <Legal key={legal} mode={legal} close={() => showLegal("")} />
          )}
          <label>
            {t("plannerProvider")}
            <select
              value={s.settings.planner}
              onChange={(e) =>
                void call({
                  type: "settings",
                  value: {
                    ...s.settings,
                    planner: e.target.value as "claude" | "codex",
                  },
                })
              }
            >
              <option value="claude">Claude CLI</option>
              <option value="codex">Codex CLI</option>
            </select>
          </label>
          <small>{t("usageUnknown")}</small>
          <small>{t("providers")}</small>
          {(["codex", "claude"] as const).map((k) => {
            const d = s.providers?.[k];
            return (
              <article key={k}>
                <strong>
                  {t(k)} <small>{t(k === "codex" ? "draw" : "plan")}</small>
                </strong>
                <p>
                  {busy
                    ? t("checking")
                    : d?.version
                      ? d.version +
                        ", " +
                        t(
                          d.signedIn === undefined
                            ? "unknown"
                            : d.signedIn
                              ? "yes"
                              : "no",
                        )
                      : t("absent")}
                </p>
                {k === "codex" &&
                  d?.usage &&
                  (d.usage.primary || d.usage.secondary) && (
                    <p>
                      {[d.usage.primary, d.usage.secondary]
                        .filter((w) => w !== null)
                        .map(
                          (w) =>
                            `${Math.round(w.usedPercent)}% ${t("usageUsed")}${w.resetsAt ? ", " + t("usageResets") + " " + new Date(w.resetsAt * 1000).toLocaleString() : ""}`,
                        )
                        .join(" / ")}
                    </p>
                  )}
                {desktop && (
                  <label>
                    {t("path")}
                    <input
                      value={paths[k]}
                      placeholder={d?.path || t("auto")}
                      onChange={(e) => edit({ ...paths, [k]: e.target.value })}
                    />
                  </label>
                )}
              </article>
            );
          })}
          {alert}
          <button
            disabled={busy}
            className="primary"
            onClick={async () => {
              if (
                await call({
                  type: "settings",
                  value: { ...s.settings, ...paths },
                })
              )
                await call({ type: "detect" });
            }}
          >
            {t(desktop ? "save" : "refresh")}
          </button>
        </Modal>
      )}
    </>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
