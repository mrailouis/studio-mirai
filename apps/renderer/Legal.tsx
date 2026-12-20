import { useState } from "react";
import { Check } from "lucide-react";
import terms from "../../TERMS.md?raw";
import privacy from "../../PRIVACY.md?raw";
import { Markdown } from "./EditorDesk";
import i18n from "../../packages/i18n";
const t = (k: string) => String(i18n.t(k));
/** First-run (and changed-terms) agreement, and the full documents from Settings. */
export function Legal({
  mode,
  agree,
  close,
}: {
  mode: "agree" | "terms" | "privacy";
  agree?: () => void;
  close?: () => void;
}) {
  const [ok, setOk] = useState(false);
  const [doc, setDoc] = useState<"terms" | "privacy" | null>(
    mode === "agree" ? null : mode,
  );
  return (
    <div className="legal">
      {mode === "agree" && (
        <>
          <h2>{t("legalTitle")}</h2>
          <ul className="legalPoints">
            {["legal1", "legal2", "legal3", "legal4", "legal5"].map((k) => (
              <li key={k}>{t(k)}</li>
            ))}
          </ul>
        </>
      )}
      <div className="actions">
        <button
          aria-pressed={doc === "terms"}
          onClick={() => setDoc(doc === "terms" ? null : "terms")}
        >
          {t("termsOfUse")}
        </button>
        <button
          aria-pressed={doc === "privacy"}
          onClick={() => setDoc(doc === "privacy" ? null : "privacy")}
        >
          {t("privacyPolicy")}
        </button>
      </div>
      {doc && (
        <div className="legalDoc">
          <Markdown
            text={(doc === "terms" ? terms : privacy).replace(
              /^\|.*\|$/gm,
              (row) => row.replace(/\|/g, " · ").replace(/^ · | · $/g, ""),
            )}
          />
        </div>
      )}
      {mode === "agree" ? (
        <>
          <label className="tick">
            <input
              type="checkbox"
              checked={ok}
              onChange={(e) => setOk(e.target.checked)}
            />
            {t("legalAgreeBox")}
          </label>
          <button className="primary" disabled={!ok} onClick={agree}>
            <Check />
            {t("legalAgree")}
          </button>
        </>
      ) : (
        <button onClick={close}>{t("close")}</button>
      )}
    </div>
  );
}
