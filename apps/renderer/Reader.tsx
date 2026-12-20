import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, X, Trash2, Check } from "lucide-react";
import type { Bridge, Request, State } from "../../packages/core/ipc";
import type { Chapter, ChapterPage } from "../../packages/core/plan";
import { panelAt } from "../../packages/core/layout";
import { boards } from "../../packages/core/preproduction";
import i18n from "../../packages/i18n";
import { useName } from "./StoryDesk";
import "./reader.css";
const t = (k: string, v: Record<string, unknown> = {}) =>
  String(i18n.t(k, v as never));
type Props = {
  api: Bridge;
  s: State;
  call: (r: Request) => Promise<boolean>;
  chapter: Chapter;
  close: () => void;
};
type Pin = ChapterPage["pins"][number];
/** One page of the book: its storyboard with the author's pins over it. */
function Leaf({
  api,
  s,
  call,
  chapter,
  cp,
  medium,
  selected,
  select,
}: Omit<Props, "close"> & {
  cp: ChapterPage;
  medium: "blue" | "pencil";
  selected: string | null;
  select: (id: string | null) => void;
}) {
  const b = boards(cp);
  const url = useName(
    api,
    (medium === "blue" ? b.blue : b.pencil) ?? b.pencil ?? b.blue ?? undefined,
  );
  const page = s.pages?.find((x) => x.id === cp.layout);
  const save = (pins: Pin[]) =>
    call({
      type: "pageNotes",
      chapter: chapter.id,
      page: cp.id,
      pins,
      pageNote: cp.pageNote,
    });
  return (
    <figure className="leaf">
      {url ? (
        <div
          className="leafArt"
          onClick={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            const x = (e.clientX - r.left) / r.width,
              y = (e.clientY - r.top) / r.height;
            const pin: Pin = {
              id: crypto.randomUUID().slice(0, 8),
              x,
              y,
              panel: page
                ? panelAt(
                    page,
                    s.project?.direction ?? "rtl",
                    s.project?.papers ?? [],
                    x,
                    y,
                  )
                : null,
              text: "",
              done: false,
              at: new Date().toISOString(),
            };
            void save([...cp.pins, pin]).then(() => select(pin.id));
          }}
        >
          <img src={url} alt={t("pageN", { n: cp.number })} draggable={false} />
          {cp.pins.map((p, i) => (
            <button
              key={p.id}
              className={
                "pin" +
                (p.done ? " done" : "") +
                (selected === p.id ? " selected" : "")
              }
              style={{ left: p.x * 100 + "%", top: p.y * 100 + "%" }}
              aria-label={t("readerPin", { n: i + 1 })}
              onClick={(e) => {
                e.stopPropagation();
                select(p.id);
              }}
            >
              {i + 1}
            </button>
          ))}
        </div>
      ) : (
        <div className="leafArt empty">{t("sb_none")}</div>
      )}
      <figcaption>{t("pageN", { n: cp.number })}</figcaption>
    </figure>
  );
}
/** Notes for one page: the page note, then each pin. */
function PageNotes({
  call,
  chapter,
  cp,
  selected,
  select,
}: Pick<Props, "call" | "chapter"> & {
  cp: ChapterPage;
  selected: string | null;
  select: (id: string | null) => void;
}) {
  const [note, setNote] = useState(cp.pageNote);
  const [texts, setTexts] = useState<Record<string, string>>({});
  useEffect(() => setNote(cp.pageNote), [cp.pageNote]);
  const save = (pins: Pin[], pageNote = note) =>
    call({
      type: "pageNotes",
      chapter: chapter.id,
      page: cp.id,
      pins,
      pageNote,
    });
  const withText = (pins: Pin[]) =>
    pins.map((p) =>
      texts[p.id] !== undefined ? { ...p, text: texts[p.id] } : p,
    );
  return (
    <section className="pageNotes">
      <h4>{t("pageN", { n: cp.number })}</h4>
      <label>
        {t("readerPageNote")}
        <textarea
          rows={2}
          value={note}
          placeholder={t("readerPageNoteHint")}
          onChange={(e) => setNote(e.target.value)}
          onBlur={() => note !== cp.pageNote && save(withText(cp.pins), note)}
        />
      </label>
      <ol className="pinList">
        {cp.pins.map((p, i) => (
          <li
            key={p.id}
            className={
              (p.done ? "done " : "") + (selected === p.id ? "selected" : "")
            }
            onClick={() => select(p.id)}
          >
            <span className="pinNo">{i + 1}</span>
            <div>
              <small>
                {p.panel ? t("panelN", { n: p.panel }) : t("readerNoPanel")}
              </small>
              <textarea
                rows={2}
                aria-label={t("readerPin", { n: i + 1 })}
                autoFocus={selected === p.id && !p.text}
                value={texts[p.id] ?? p.text}
                placeholder={t("readerPinHint")}
                onChange={(e) => setTexts({ ...texts, [p.id]: e.target.value })}
                onBlur={() =>
                  (texts[p.id] ?? p.text) !== p.text && save(withText(cp.pins))
                }
              />
            </div>
            <button
              aria-label={t(p.done ? "readerReopen" : "readerResolve")}
              aria-pressed={p.done}
              onClick={(e) => {
                e.stopPropagation();
                void save(
                  withText(cp.pins).map((x) =>
                    x.id === p.id ? { ...x, done: !x.done } : x,
                  ),
                );
              }}
            >
              <Check />
            </button>
            <button
              aria-label={t("delete")}
              onClick={(e) => {
                e.stopPropagation();
                void save(withText(cp.pins).filter((x) => x.id !== p.id));
              }}
            >
              <Trash2 />
            </button>
          </li>
        ))}
      </ol>
    </section>
  );
}
/** Read the storyboards as a book (right to left), pin notes on panels, write page notes. */
export function Reader(props: Props) {
  const { chapter, close } = props;
  const rtl = (props.s.project?.direction ?? "rtl") === "rtl";
  const spreads: ChapterPage[][] = [];
  for (let i = 0; i < chapter.pages.length; i += 2)
    spreads.push(chapter.pages.slice(i, i + 2));
  const [at, setAt] = useState(0);
  const [medium, setMedium] = useState<"blue" | "pencil">("pencil");
  const [selected, select] = useState<string | null>(null);
  const spread = spreads[Math.min(at, spreads.length - 1)] ?? [];
  const next = () => setAt((a) => Math.min(spreads.length - 1, a + 1));
  const prev = () => setAt((a) => Math.max(0, a - 1));
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest("textarea, input")) return;
      if (e.key === "Escape") close();
      else if (e.key === "ArrowLeft") (rtl ? next : prev)();
      else if (e.key === "ArrowRight") (rtl ? prev : next)();
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [rtl, spreads.length]);
  const open = chapter.pages.reduce(
    (n, p) => n + p.pins.filter((x) => !x.done).length,
    0,
  );
  return (
    <div className="reader" role="dialog" aria-label={t("readerTitle")}>
      <header>
        <strong>
          {t("chapterN", { n: chapter.number })} {chapter.title}
        </strong>
        <div className="seg" role="group" aria-label={t("readerShow")}>
          {(["pencil", "blue"] as const).map((k) => (
            <button
              key={k}
              aria-pressed={medium === k}
              onClick={() => setMedium(k)}
            >
              {t("sb_" + k)}
            </button>
          ))}
        </div>
        <span>
          {t("readerSpread", {
            a: spread[0]?.number ?? 0,
            b: spread.at(-1)?.number ?? 0,
            total: chapter.pages.length,
          })}
        </span>
        <span>{t("readerOpen", { n: open })}</span>
        <button aria-label={t("close")} onClick={close}>
          <X />
        </button>
      </header>
      <div className="readerBody">
        <button
          className="turn"
          aria-label={t(rtl ? "readerNext" : "readerPrev")}
          onClick={rtl ? next : prev}
        >
          <ChevronLeft />
        </button>
        <div className={"spread" + (rtl ? " rtl" : "")}>
          {spread.map((cp) => (
            <Leaf
              key={cp.id}
              {...props}
              cp={cp}
              medium={medium}
              selected={selected}
              select={select}
            />
          ))}
        </div>
        <button
          className="turn"
          aria-label={t(rtl ? "readerPrev" : "readerNext")}
          onClick={rtl ? prev : next}
        >
          <ChevronRight />
        </button>
        <aside className="readerNotes">
          <p className="muted">{t("readerHint")}</p>
          {spread.map((cp) => (
            <PageNotes
              key={cp.id}
              {...props}
              cp={cp}
              selected={selected}
              select={select}
            />
          ))}
        </aside>
      </div>
    </div>
  );
}
