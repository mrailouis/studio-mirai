import { useState } from "react";
import { Printer, Download } from "lucide-react";
import type { Request, State } from "../../packages/core/ipc";
import {
  template,
  templateIds,
  titles,
  type Cmd,
  type Colour,
  type Bi,
  type TemplateId,
} from "../../packages/core/templates";
import {
  presets,
  findPaper,
  geometry,
  type Paper,
} from "../../packages/core/paper";
import { tokens } from "../../packages/brand/marks";
import i18n from "../../packages/i18n";
const t = (k: string, v: Record<string, unknown> = {}) =>
  String(i18n.t(k, v as never));
const hex: Record<Colour, string> = {
  ink: "#111",
  blue: "#66bbe0",
  red: tokens.sealRed,
  grey: "#777",
};
const words = (x: string | Bi) =>
  typeof x === "string" ? x : x.en ? x.ja + "  " + x.en : x.ja;
/** Live preview of a template: the same draw commands the PDF uses, as SVG. */
export function TemplatePreview({
  id,
  paper,
  fill,
}: {
  id: TemplateId;
  paper: Paper;
  fill: Record<string, string>;
}) {
  const cmds = template(id, paper, fill);
  const el = (c: Cmd, i: number) => {
    if (c.kind === "rect")
      return (
        <rect
          key={i}
          x={c.r.x}
          y={c.r.y}
          width={c.r.w}
          height={c.r.h}
          rx={c.radius ?? 0}
          fill={c.fill ? hex[c.fill] : "none"}
          stroke={hex[c.colour]}
          strokeWidth={c.width}
          strokeDasharray={c.dash?.join(" ")}
        />
      );
    if (c.kind === "line")
      return (
        <line
          key={i}
          x1={c.a[0]}
          y1={c.a[1]}
          x2={c.b[0]}
          y2={c.b[1]}
          stroke={hex[c.colour]}
          strokeWidth={c.width}
          strokeDasharray={c.dash?.join(" ")}
        />
      );
    if (c.kind === "text")
      return (
        <text
          key={i}
          x={c.at[0]}
          y={c.at[1]}
          fontSize={c.size}
          fill={hex[c.colour]}
          textAnchor={
            c.align === "centre"
              ? "middle"
              : c.align === "right"
                ? "end"
                : "start"
          }
        >
          {words(c.text)}
        </text>
      );
    if (c.kind === "seal")
      return (
        <g key={i} transform={`translate(${c.at[0]} ${c.at[1]})`}>
          <rect width={c.size} height={c.size} fill={tokens.sealRed} />
          <text
            x={c.size / 2}
            y={c.size * 0.46}
            fontSize={c.size * 0.38}
            fill="#fff"
            textAnchor="middle"
            fontWeight={700}
          >
            未
          </text>
          <text
            x={c.size / 2}
            y={c.size * 0.85}
            fontSize={c.size * 0.38}
            fill="#fff"
            textAnchor="middle"
            fontWeight={700}
          >
            来
          </text>
        </g>
      );
    if (c.kind === "wordmark")
      return (
        <text
          key={i}
          x={c.at[0]}
          y={c.at[1] + c.height * 0.78}
          fontSize={c.height * 0.72}
          fontWeight={900}
          fill={c.colour ? hex[c.colour] : "#111"}
        >
          STUDIO MIRAI{" "}
          <tspan fontSize={c.height * 0.48} fontWeight={600}>
            | スタジオ未来
          </tspan>
        </text>
      );
    if (c.kind === "stamp")
      return (
        <g key={i}>
          <circle
            cx={c.centre[0]}
            cy={c.centre[1]}
            r={c.size / 2}
            fill="none"
            stroke={tokens.sealRed}
            strokeWidth={c.size * 0.05}
          />
          <text
            x={c.centre[0]}
            y={c.centre[1] + c.size * 0.07}
            fontSize={c.size * 0.22}
            fill={tokens.sealRed}
            textAnchor="middle"
          >
            {c.text.ja}
          </text>
        </g>
      );
    if (c.kind === "image")
      return (
        <rect
          key={i}
          x={c.r.x}
          y={c.r.y}
          width={c.r.w}
          height={c.r.h}
          fill="#eee"
        />
      );
    const g = geometry(c.paper);
    return (
      <g key={i} fill="none" stroke="#66bbe0" strokeWidth={0.25}>
        {g.bleed && (
          <rect
            x={g.bleed.x}
            y={g.bleed.y}
            width={g.bleed.w}
            height={g.bleed.h}
          />
        )}
        {g.trim && (
          <rect x={g.trim.x} y={g.trim.y} width={g.trim.w} height={g.trim.h} />
        )}
        <rect
          x={g.frame.x}
          y={g.frame.y}
          width={g.frame.w}
          height={g.frame.h}
          strokeDasharray="2 1"
        />
      </g>
    );
  };
  return (
    <svg
      className="templatePreview"
      viewBox={`0 0 ${paper.sheet.w} ${paper.sheet.h}`}
      role="img"
      aria-label={words(titles[id])}
    >
      <rect width={paper.sheet.w} height={paper.sheet.h} fill="#fff" />
      {cmds.map(el)}
    </svg>
  );
}
export function Templates({
  s,
  call,
  busy,
  done,
}: {
  s: State;
  call: (r: Request) => Promise<boolean>;
  busy: boolean;
  done: () => void;
}) {
  const papers = s.project?.papers ?? [];
  const [paper, setPaper] = useState(
      s.project?.defaults.paper ?? presets[0].id,
    ),
    [chosen, choose] = useState<TemplateId[]>(["manuscript"]),
    [mode, setMode] = useState<"fit" | "true" | "tiled">("fit"),
    [fill, setFill] = useState({
      project: s.project?.name ?? "",
      chapter: "",
      artist: "",
    });
  const P = findPaper(paper, papers);
  const toggle = (id: TemplateId) =>
    choose(
      chosen.includes(id) ? chosen.filter((x) => x !== id) : [...chosen, id],
    );
  const ordered = templateIds.filter((x) => chosen.includes(x));
  return (
    <div className="templatesDesk">
      <p>{t("templatesHint")}</p>
      <div className="sceneBar">
        <label>
          {t("paper")}
          <select value={paper} onChange={(e) => setPaper(e.target.value)}>
            {[...presets, ...papers].map((x) => (
              <option key={x.id} value={x.id}>
                {x.custom ? x.name : t("paper_" + x.id)}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t("printHow")}
          <select
            value={mode}
            onChange={(e) => setMode(e.target.value as typeof mode)}
          >
            <option value="fit">
              {t("printFit", { paper: t("paper_" + s.settings.printer.paper) })}
            </option>
            <option value="true">{t("printTrue")}</option>
            <option value="tiled">
              {t("printTiled", {
                paper: t("paper_" + s.settings.printer.paper),
              })}
            </option>
          </select>
        </label>
      </div>
      <div className="grid3">
        {(["project", "chapter", "artist"] as const).map((k) => (
          <label key={k}>
            {t("fill_" + k)}
            <input
              value={fill[k]}
              maxLength={k === "project" ? 80 : 60}
              onChange={(e) => setFill({ ...fill, [k]: e.target.value })}
            />
          </label>
        ))}
      </div>
      <div
        className="templateGrid big"
        role="group"
        aria-label={t("templates")}
      >
        {templateIds.map((id) => (
          <button
            key={id}
            type="button"
            aria-pressed={chosen.includes(id)}
            aria-label={t("tplx_" + id)}
            onClick={() => toggle(id)}
          >
            <TemplatePreview id={id} paper={P} fill={fill} />
            <span>{t("tplx_" + id)}</span>
          </button>
        ))}
      </div>
      <div className="actions">
        <button
          className="primary"
          disabled={busy || !ordered.length}
          onClick={() =>
            call({
              type: "templatePrint",
              ids: ordered,
              paper,
              mode,
              fill: Object.fromEntries(
                Object.entries(fill).filter(([, v]) => v.trim()),
              ),
            })
          }
        >
          <Printer />
          {t("printTemplates", { n: ordered.length })}
        </button>
        <button
          disabled={busy}
          onClick={() =>
            choose(chosen.length === templateIds.length ? [] : [...templateIds])
          }
        >
          {t(chosen.length === templateIds.length ? "selectNone" : "selectAll")}
        </button>
        <button disabled={busy} onClick={() => call({ type: "brandExport" })}>
          <Download />
          {t("brandFiles")}
        </button>
        <button onClick={done}>{t("close")}</button>
      </div>
    </div>
  );
}
