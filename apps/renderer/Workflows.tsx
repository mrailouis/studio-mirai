import { useState } from "react";
import { Copy, Trash2, Check, ShoppingBag } from "lucide-react";
import type { Request, State } from "../../packages/core/ipc";
import {
  catalog,
  categories,
  roles,
  shading,
  greyValues,
  suggestions,
  resolveRoles,
  suggestShading,
  shopping,
  needsTransfer,
  findProfile,
  type Profile,
} from "../../packages/core/materials";
import i18n from "../../packages/i18n";
const t = (k: string, v: Record<string, unknown> = {}) =>
  String(i18n.t(k, v as never));
type Props = {
  s: State;
  call: (r: Request) => Promise<boolean>;
  busy: boolean;
  done: () => void;
};
function Editor({
  start,
  s,
  call,
  done,
}: Omit<Props, "busy"> & { start: Profile }) {
  const [p, set] = useState<Profile>(start);
  const has = new Set(p.tools);
  const resolved = resolveRoles(p);
  const toggle = (id: string) =>
    set({
      ...p,
      tools: has.has(id) ? p.tools.filter((x) => x !== id) : [...p.tools, id],
    });
  const buys = shopping(p);
  const suggested = suggestShading(p);
  return (
    <form
      className="workflowEditor"
      onSubmit={async (e) => {
        e.preventDefault();
        const others = s.settings.profiles.filter((x) => x.id !== p.id);
        if (
          await call({
            type: "settings",
            value: { ...s.settings, profiles: [...others, p] },
          })
        )
          done();
      }}
    >
      <div className="grid2">
        <label>
          {t("workflowName")}
          <input
            required
            maxLength={80}
            value={p.name}
            onChange={(e) => set({ ...p, name: e.target.value })}
          />
        </label>
        <label>
          {t("workflowMode")}
          <select
            value={p.mode}
            onChange={(e) =>
              set({ ...p, mode: e.target.value as Profile["mode"] })
            }
          >
            {(["traditional", "hybrid", "digital"] as const).map((m) => (
              <option key={m} value={m}>
                {t("mode_" + m)}
              </option>
            ))}
          </select>
        </label>
      </div>
      <small>{t("modeHint_" + p.mode)}</small>
      {categories.map((c) => (
        <fieldset key={c} className="toolGroup">
          <legend>{t("cat_" + c)}</legend>
          {catalog
            .filter((x) => x.category === c)
            .map((x) => (
              <label className="chip" key={x.id}>
                <input
                  type="checkbox"
                  checked={has.has(x.id)}
                  onChange={() => toggle(x.id)}
                />
                {t("tool_" + x.id)}
                {(x.id === "digital-tone" || x.id === "digital-colour") && (
                  <em>{t("later")}</em>
                )}
              </label>
            ))}
          {c === "tone" && has.has("grey-markers") && (
            <div className="subgroup">
              <span>{t("greysOwned")}</span>
              {greyValues.map((g) => (
                <label className="chip" key={g}>
                  <input
                    type="checkbox"
                    checked={p.greys.includes(g)}
                    onChange={() =>
                      set({
                        ...p,
                        greys: p.greys.includes(g)
                          ? p.greys.filter((x) => x !== g)
                          : [...p.greys, g],
                      })
                    }
                  />
                  {g}
                </label>
              ))}
            </div>
          )}
          {c === "tone" && has.has("tone-sheets") && (
            <div className="subgroup tones">
              <span>{t("toneSheets")}</span>
              {p.tones.map((tone, i) => (
                <div className="toneRow" key={i}>
                  <input
                    aria-label={t("toneName")}
                    value={tone.name}
                    maxLength={60}
                    onChange={(e) =>
                      set({
                        ...p,
                        tones: p.tones.map((x, j) =>
                          j === i ? { ...x, name: e.target.value } : x,
                        ),
                      })
                    }
                  />
                  <input
                    aria-label={t("tonePercent")}
                    type="number"
                    min={1}
                    max={100}
                    value={tone.percent}
                    onChange={(e) =>
                      set({
                        ...p,
                        tones: p.tones.map((x, j) =>
                          j === i
                            ? { ...x, percent: Number(e.target.value) }
                            : x,
                        ),
                      })
                    }
                  />
                  <input
                    aria-label={t("toneLpi")}
                    type="number"
                    min={10}
                    max={150}
                    value={tone.lpi}
                    onChange={(e) =>
                      set({
                        ...p,
                        tones: p.tones.map((x, j) =>
                          j === i ? { ...x, lpi: Number(e.target.value) } : x,
                        ),
                      })
                    }
                  />
                  <select
                    aria-label={t("toneKind")}
                    value={tone.kind}
                    onChange={(e) =>
                      set({
                        ...p,
                        tones: p.tones.map((x, j) =>
                          j === i
                            ? { ...x, kind: e.target.value as typeof tone.kind }
                            : x,
                        ),
                      })
                    }
                  >
                    {(["flat", "gradient", "pattern"] as const).map((k) => (
                      <option key={k} value={k}>
                        {t("tone_" + k)}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    className="icon"
                    aria-label={t("remove")}
                    onClick={() =>
                      set({ ...p, tones: p.tones.filter((_, j) => j !== i) })
                    }
                  >
                    <Trash2 />
                  </button>
                </div>
              ))}
              <button
                type="button"
                disabled={p.tones.length >= 40}
                onClick={() =>
                  set({
                    ...p,
                    tones: [
                      ...p.tones,
                      {
                        name: "Flat " + (10 + 10 * p.tones.length) + "%",
                        lpi: 60,
                        percent: 10 + 10 * p.tones.length,
                        kind: "flat",
                      },
                    ],
                  })
                }
              >
                {t("addTone")}
              </button>
            </div>
          )}
        </fieldset>
      ))}
      <fieldset className="toolGroup">
        <legend>{t("shadingTitle")}</legend>
        <select
          value={p.shading}
          onChange={(e) =>
            set({ ...p, shading: e.target.value as Profile["shading"] })
          }
          aria-label={t("shadingTitle")}
        >
          {shading.map((k) => (
            <option key={k} value={k}>
              {t("shade_" + k)}
              {k === suggested ? " · " + t("suggested") : ""}
            </option>
          ))}
        </select>
        <label className="tick">
          <input
            type="checkbox"
            checked={p.effects}
            onChange={(e) => set({ ...p, effects: e.target.checked })}
          />
          {t("effectsLines")}
        </label>
      </fieldset>
      <fieldset className="toolGroup roles">
        <legend>{t("whoDoesWhat")}</legend>
        {roles.map((r) => {
          const options = catalog.filter((x) => has.has(x.id));
          return (
            <label key={r}>
              {t("role_" + r)}
              <select
                value={p.roles[r] && has.has(p.roles[r]!) ? p.roles[r] : ""}
                onChange={(e) => {
                  const next = { ...p.roles };
                  if (e.target.value) next[r] = e.target.value;
                  else delete next[r];
                  set({ ...p, roles: next });
                }}
              >
                <option value="">
                  {t("suggestedTool", {
                    tool: resolved[r] ? t("tool_" + resolved[r]) : t("noTool"),
                  })}
                </option>
                {options.map((x) => (
                  <option key={x.id} value={x.id}>
                    {t("tool_" + x.id)}
                  </option>
                ))}
              </select>
            </label>
          );
        })}
      </fieldset>
      <label className="tick">
        <input
          type="checkbox"
          checked={p.suggestBuys}
          onChange={(e) => set({ ...p, suggestBuys: e.target.checked })}
        />
        {t("suggestBuys")}
      </label>
      {p.suggestBuys && buys.length > 0 && (
        <div className="shopping" role="note">
          <ShoppingBag />
          <div>
            <strong>{t("worthGetting")}</strong>
            <ul>
              {buys.map((b) => (
                <li key={b.role}>
                  {t("tool_" + b.tool)} · {t("role_" + b.role)}
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
      {needsTransfer(p) && <small>{t("noLightboxHint")}</small>}
      <div className="actions">
        <button className="primary">
          <Check />
          {t("saveWorkflow")}
        </button>
        <button type="button" onClick={done}>
          {t("cancel")}
        </button>
      </div>
    </form>
  );
}
export function Workflows({ s, call, busy, done }: Props) {
  const [editing, edit] = useState<Profile | null>(null);
  const mine = s.settings.profiles;
  const active = s.project?.defaults.materials ?? null;
  const current = findProfile(active, mine);
  if (editing)
    return <Editor start={editing} s={s} call={call} done={() => edit(null)} />;
  const card = (p: Profile, own: boolean) => (
    <article
      key={p.id}
      className={"workflowCard" + (p.id === active ? " on" : "")}
    >
      <div className="line">
        <strong>{p.name}</strong>
        <small>{t("mode_" + p.mode)}</small>
      </div>
      <p>
        {t("shade_" + p.shading)} · {t("toolsCount", { n: p.tools.length })}
      </p>
      <div className="actions">
        <button
          disabled={busy || p.id === active}
          onClick={() => call({ type: "projectProfile", id: p.id })}
        >
          <Check />
          {t(p.id === active ? "inUse" : "useForProject")}
        </button>
        <button
          disabled={busy}
          onClick={() =>
            edit(
              own
                ? p
                : {
                    ...structuredClone(p),
                    id: "my-" + Date.now().toString(36),
                    name: p.name + " · " + t("mine"),
                    roles: { ...p.roles },
                  },
            )
          }
        >
          <Copy />
          {t(own ? "edit" : "copyEdit")}
        </button>
        {own && (
          <button
            disabled={busy}
            onClick={async () => {
              if (!confirm(t("deleteWorkflowConfirm"))) return;
              if (p.id === active)
                await call({ type: "projectProfile", id: null });
              await call({
                type: "settings",
                value: {
                  ...s.settings,
                  profiles: mine.filter((x) => x.id !== p.id),
                },
              });
            }}
          >
            <Trash2 />
            {t("delete")}
          </button>
        )}
      </div>
    </article>
  );
  return (
    <div className="workflows">
      <p>{t("workflowsHint")}</p>
      {current ? (
        <p role="status">{t("activeWorkflow", { name: current.name })}</p>
      ) : (
        <p role="status">{t("noWorkflow")}</p>
      )}
      {mine.length > 0 && (
        <>
          <h3>{t("myWorkflows")}</h3>
          <div className="workflowGrid">{mine.map((p) => card(p, true))}</div>
        </>
      )}
      <h3>{t("suggestedWorkflows")}</h3>
      <div className="workflowGrid">
        {suggestions.map((p) => card(p, false))}
      </div>
      <div className="actions">
        <button
          onClick={() =>
            edit({
              id: "my-" + Date.now().toString(36),
              name: t("newWorkflowName"),
              mode: "traditional",
              tools: [],
              greys: [],
              tones: [],
              shading: "hatching",
              roles: {},
              effects: true,
              suggestBuys: true,
            })
          }
        >
          {t("blankWorkflow")}
        </button>
        <button onClick={done}>{t("close")}</button>
      </div>
    </div>
  );
}
