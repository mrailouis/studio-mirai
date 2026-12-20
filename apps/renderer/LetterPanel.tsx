import { Plus, Trash2, Type } from "lucide-react";
import type { State } from "../../packages/core/ipc";
import type { Page, Laid } from "../../packages/core/layout";
import { bbox } from "../../packages/core/layout";
import {
  placeLetters,
  layoutText,
  readingOrder,
  sizeFor,
  isJapanese,
  type Letter,
} from "../../packages/core/letters";
import i18n from "../../packages/i18n";
const t = (k: string, v: Record<string, unknown> = {}) =>
  String(i18n.t(k, v as never));
type Props = {
  s: State;
  draft: Page;
  write: (p: Page) => void;
  panels: Laid[];
  frame: { x: number; y: number; w: number; h: number };
  direction: "rtl" | "ltr";
  selected: string | null;
  select: (id: string | null) => void;
};
export function LetterPanel({
  s,
  draft,
  write,
  panels,
  frame,
  direction,
  selected,
  select,
}: Props) {
  const letters = draft.letters as unknown as Letter[];
  const set = (next: Letter[]) =>
    write({ ...draft, letters: next as unknown as Page["letters"] });
  const edit = (id: string, patch: Partial<Letter>) =>
    set(letters.map((l) => (l.id === id ? { ...l, ...patch } : l)));
  // the chapter page this layout came from carries the dialogue
  const plan = s.project?.series.chapters
    .flatMap((c) => c.pages)
    .find((cp) => cp.layout === draft.id);
  const order = new Map(panels.map((p) => [p.id, p.order]));
  const sorted = readingOrder(letters, order, direction);
  const add = (kind: Letter["kind"]) => {
    const target =
      panels.find(
        (p) => p.id === letters.find((l) => l.id === selected)?.panel,
      ) ?? panels[0];
    const b = target ? bbox(target.poly) : frame;
    const text = kind === "sfx" ? "ドン" : "";
    const size = kind === "sfx" ? 14 : 8;
    const { w, h } = sizeFor(text || "あいうえお", true, size);
    const l: Letter = {
      id: "l-" + Date.now().toString(36),
      panel: target?.id ?? null,
      kind,
      speaker: "",
      text,
      x: b.x + b.w / 2,
      y: b.y + h / 2 + 4,
      w,
      h,
      vertical: kind === "sfx" || s.settings.locale === "ja",
      size,
      tail:
        kind === "speech" || kind === "thought"
          ? [b.x + b.w / 2, b.y + h + 12]
          : null,
    };
    set([...letters, l]);
    select(l.id);
  };
  return (
    <fieldset className="toolGroup letterPanel">
      <legend>{t("lettering")}</legend>
      <small>{t("letteringHint")}</small>
      <div className="actions">
        <button
          disabled={
            !plan || !plan.panels.some((p) => p.dialogue.length || p.sfx.length)
          }
          onClick={() => {
            if (letters.length && !confirm(t("replaceLetters"))) return;
            set(
              placeLetters(
                panels.filter((p) => !p.inset),
                plan!.panels,
                direction,
              ),
            );
          }}
        >
          <Type />
          {t("letterFromPlan")}
        </button>
        {(["speech", "thought", "narration", "sfx"] as const).map((k) => (
          <button key={k} onClick={() => add(k)}>
            <Plus />
            {t("lk_" + k)}
          </button>
        ))}
      </div>
      <ol className="letterList">
        {sorted.map((l) => {
          const fits = layoutText(l).fits;
          const outside =
            l.x - l.w / 2 < frame.x - 1 ||
            l.x + l.w / 2 > frame.x + frame.w + 1 ||
            l.y - l.h / 2 < frame.y - 1 ||
            l.y + l.h / 2 > frame.y + frame.h + 1;
          return (
            <li
              key={l.id}
              className={selected === l.id ? "on" : ""}
              onClick={() => select(l.id)}
            >
              <div className="letterRow">
                <select
                  aria-label={t("letterKind")}
                  value={l.kind}
                  onChange={(e) =>
                    edit(l.id, {
                      kind: e.target.value as Letter["kind"],
                      tail:
                        e.target.value === "narration" ||
                        e.target.value === "sfx"
                          ? null
                          : l.tail,
                    })
                  }
                >
                  {(["speech", "thought", "narration", "sfx"] as const).map(
                    (k) => (
                      <option key={k} value={k}>
                        {t("lk_" + k)}
                      </option>
                    ),
                  )}
                </select>
                <input
                  aria-label={t("letterSpeaker")}
                  placeholder={t("letterSpeaker")}
                  value={l.speaker}
                  maxLength={60}
                  onChange={(e) => edit(l.id, { speaker: e.target.value })}
                />
                <button
                  className="icon"
                  aria-label={t("remove")}
                  onClick={() => set(letters.filter((x) => x.id !== l.id))}
                >
                  <Trash2 />
                </button>
              </div>
              <textarea
                aria-label={t("letterText")}
                rows={2}
                maxLength={400}
                value={l.text}
                onChange={(e) => {
                  const text = e.target.value;
                  edit(l.id, {
                    text,
                    vertical:
                      l.kind === "sfx"
                        ? l.vertical
                        : isJapanese(text) || (!text && l.vertical),
                  });
                }}
              />
              <div className="letterRow">
                <label className="tick">
                  <input
                    type="checkbox"
                    checked={l.vertical}
                    onChange={(e) => edit(l.id, { vertical: e.target.checked })}
                  />
                  {t("vertical")}
                </label>
                <label>
                  {t("typeSize")}
                  <input
                    type="number"
                    min={4}
                    max={72}
                    step={0.5}
                    value={l.size}
                    onChange={(e) =>
                      edit(l.id, {
                        size: Math.min(
                          72,
                          Math.max(4, Number(e.target.value) || 8),
                        ),
                      })
                    }
                  />
                </label>
                <button
                  onClick={() =>
                    edit(l.id, sizeFor(l.text || "…", l.vertical, l.size))
                  }
                >
                  {t("fitBalloon")}
                </button>
                {(l.kind === "speech" || l.kind === "thought") && (
                  <select
                    aria-label={t("tail")}
                    value={
                      !l.tail
                        ? "none"
                        : l.tail[1] > l.y + l.h / 2
                          ? "down"
                          : l.tail[1] < l.y - l.h / 2
                            ? "up"
                            : l.tail[0] < l.x
                              ? "left"
                              : "right"
                    }
                    onChange={(e) => {
                      const d = e.target.value;
                      const len = 10;
                      edit(l.id, {
                        tail:
                          d === "none"
                            ? null
                            : d === "down"
                              ? [l.x, l.y + l.h / 2 + len]
                              : d === "up"
                                ? [l.x, l.y - l.h / 2 - len]
                                : d === "left"
                                  ? [l.x - l.w / 2 - len, l.y]
                                  : [l.x + l.w / 2 + len, l.y],
                      });
                    }}
                  >
                    {["down", "up", "left", "right", "none"].map((d) => (
                      <option key={d} value={d}>
                        {t("tail_" + d)}
                      </option>
                    ))}
                  </select>
                )}
              </div>
              {!fits && <small role="alert">{t("letterOverflow")}</small>}
              {outside && <small role="alert">{t("letterOutside")}</small>}
            </li>
          );
        })}
      </ol>
      {letters.length > 0 && <small>{t("dragLetters")}</small>}
    </fieldset>
  );
}
