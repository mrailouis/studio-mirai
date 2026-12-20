import { useEffect, useState } from "react";
import { FileText, Image, Plus, Save, Trash2 } from "lucide-react";
import type { Bridge, Request, State } from "../../packages/core/ipc";
import i18n from "../../packages/i18n";
import { Markdown } from "./EditorDesk";
const t = (k: string, v: Record<string, unknown> = {}) =>
  String(i18n.t(k, v as never));
type Props = {
  api: Bridge;
  s: State;
  call: (r: Request) => Promise<boolean>;
  busy: boolean;
};
type Open =
  | { kind: "doc"; path: string }
  | { kind: "image"; image: NonNullable<State["docs"]>["images"][number] }
  | { kind: "new" }
  | null;
/** The project's documents: generated from each step, plus notes the author and the editor write. */
export function Documents({ api, s, call, busy }: Props) {
  const done = s.jobs.filter((j) => j.status === "complete").length;
  useEffect(() => {
    void call({ type: "docsList" });
  }, [s.project?.id, done]);
  const [open, setOpen] = useState<Open>(null);
  const [img, setImg] = useState("");
  const [draft, setDraft] = useState({ title: "", text: "" });
  const docs = s.docs;
  const doc = open?.kind === "doc" && s.doc?.path === open.path ? s.doc : null;
  const isNote = open?.kind === "doc" && open.path.startsWith("notes/");
  useEffect(() => {
    if (open?.kind === "doc") void call({ type: "docRead", path: open.path });
    if (open?.kind === "image") {
      setImg("");
      const r: Request =
        open.image.kind === "sheet"
          ? {
              type: "sheetPreview",
              character: open.image.character!,
              sheet: open.image.id,
            }
          : { type: "namePreview", version: open.image.id };
      void api.call(r).then((st) => setImg(st.preview ?? ""));
    }
  }, [JSON.stringify(open)]);
  useEffect(() => {
    if (doc && isNote)
      setDraft({ title: doc.path.slice(6, -3), text: doc.text });
  }, [doc?.path, doc?.text]);
  const groups = new Map<string, NonNullable<State["docs"]>["list"]>();
  for (const d of docs?.list ?? []) {
    const g =
      d.kind === "note"
        ? t("docsNotes")
        : d.path.includes("/")
          ? d.path.split("/")[0].replace(/^\d+ /, "")
          : t("docsProject");
    groups.set(g, [...(groups.get(g) ?? []), d]);
  }
  return (
    <div className="docsBrowser">
      <nav aria-label={t("docs")}>
        <button
          className="primary"
          onClick={() => {
            setDraft({ title: "", text: "" });
            setOpen({ kind: "new" });
          }}
        >
          <Plus />
          {t("docsNew")}
        </button>
        {[...groups].map(([g, list]) => (
          <section key={g}>
            <h4>{g}</h4>
            <ul>
              {list.map((d) => (
                <li key={d.path}>
                  <button
                    aria-current={
                      open?.kind === "doc" && open.path === d.path
                        ? "page"
                        : undefined
                    }
                    onClick={() => setOpen({ kind: "doc", path: d.path })}
                  >
                    <FileText />
                    {d.title}
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ))}
        {!!docs?.images.length && (
          <section>
            <h4>{t("docsImages")}</h4>
            <ul>
              {docs.images.map((m) => (
                <li key={m.id}>
                  <button
                    aria-current={
                      open?.kind === "image" && open.image.id === m.id
                        ? "page"
                        : undefined
                    }
                    onClick={() => setOpen({ kind: "image", image: m })}
                  >
                    <Image />
                    {m.title}
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
        {docs && (
          <small className="report">
            {t("docsFolder")} {docs.folder}
          </small>
        )}
      </nav>
      <article className="docView">
        {!open && <p>{t("docsHint")}</p>}
        {open?.kind === "image" &&
          (img ? (
            <img src={img} alt={open.image.title} />
          ) : (
            <p className="dots">…</p>
          ))}
        {open?.kind === "doc" && doc && !isNote && (
          <>
            <small>{t("docsGenerated")}</small>
            <Markdown text={doc.text} />
          </>
        )}
        {(open?.kind === "new" || (isNote && doc)) && (
          <div className="noteEdit">
            <label>
              {t("docsTitle")}
              <input
                value={draft.title}
                maxLength={120}
                disabled={isNote}
                onChange={(e) => setDraft({ ...draft, title: e.target.value })}
              />
            </label>
            <label>
              {t("docsText")}
              <textarea
                rows={18}
                value={draft.text}
                onChange={(e) => setDraft({ ...draft, text: e.target.value })}
              />
            </label>
            <div className="actions">
              <button
                className="primary"
                disabled={busy || !draft.title.trim()}
                onClick={async () => {
                  const ok = await call({
                    type: "noteSave",
                    path: isNote && open?.kind === "doc" ? open.path : null,
                    title: draft.title.trim(),
                    text: draft.text,
                  });
                  if (ok && open?.kind === "new") {
                    const st = await api.call({ type: "docsList" });
                    const hit = st.docs?.list.find(
                      (d) =>
                        d.kind === "note" &&
                        d.title.startsWith(draft.title.trim()),
                    );
                    if (hit) setOpen({ kind: "doc", path: hit.path });
                  }
                }}
              >
                <Save />
                {t("docsSave")}
              </button>
              {isNote && open?.kind === "doc" && (
                <button
                  disabled={busy}
                  onClick={async () => {
                    if (!confirm(t("docsDeleteConfirm"))) return;
                    await call({ type: "noteDelete", path: open.path });
                    setOpen(null);
                  }}
                >
                  <Trash2 />
                  {t("delete")}
                </button>
              )}
            </div>
            <small>{t("docsNoteHint")}</small>
            {isNote && <Markdown text={draft.text} />}
          </div>
        )}
      </article>
    </div>
  );
}
