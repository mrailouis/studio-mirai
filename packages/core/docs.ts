/**
 * Project documents: readable markdown made from the project (regenerated, read-only) plus
 * notes the author or the editor writes (docs/notes/*.md). Agents read the notes as context.
 */
export type Doc = {
  path: string;
  title: string;
  kind: "generated" | "note";
  text: string;
};
const label = (k: string) =>
  k.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/^./, (c) => c.toUpperCase());
/** Any JSON-ish value as markdown: fields as bold labels, arrays as lists, objects nested. */
export function toMarkdown(v: unknown, depth = 0): string {
  if (v === null || v === undefined || v === "") return "";
  if (typeof v !== "object") return String(v);
  const pad = "  ".repeat(depth);
  if (Array.isArray(v))
    return v
      .map((x) =>
        typeof x === "object" && x
          ? pad + "- " + toMarkdown(x, depth + 1).trimStart()
          : pad + "- " + String(x),
      )
      .join("\n");
  return Object.entries(v as Record<string, unknown>)
    .filter(
      ([, x]) =>
        x !== null &&
        x !== undefined &&
        x !== "" &&
        !(Array.isArray(x) && !x.length),
    )
    .map(([k, x]) =>
      typeof x === "object"
        ? pad + "**" + label(k) + ":**\n" + toMarkdown(x, depth + 1)
        : pad + "**" + label(k) + ":** " + String(x),
    )
    .join("\n");
}
export const slug = (s: string) =>
  s
    .normalize("NFKC")
    .replace(/[\\/:*?"<>|\x00-\x1f]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 80) || "Untitled";
type Thread = {
  id: string;
  messages: { role: string; text: string; at: string }[];
  pitch?: unknown;
  scaffold?: unknown;
  route?: unknown;
};
type Character = {
  id: string;
  name: string;
  profile: string;
  look: string;
  details?: Record<string, unknown>;
  expressions: string[];
  outfits: string[];
  sheets: string[];
};
export type DocInput = {
  name: string;
  pitch?: unknown;
  bible: {
    premise: string;
    themes: string[];
    tone: string;
    style: string;
    world: { setting: string; era: string; rules: string[] };
    art?: Record<string, unknown>;
  };
  characters: Character[];
  locations: { name: string; description?: string; look?: string }[];
  props: { name: string; description?: string }[];
  route?: unknown;
  chapters: {
    number: number;
    title: string;
    synopsis: string;
    beats: {
      part: string;
      summary: string;
      firstPage: number;
      lastPage: number;
    }[];
    pages: {
      number: number;
      purpose: string;
      nameOk: boolean;
      pins?: {
        x: number;
        y: number;
        panel: number | null;
        text: string;
        done: boolean;
      }[];
      pageNote?: string;
      panels: {
        action: string;
        dialogue: { speaker: string; text: string }[];
        sfx?: string[];
      }[];
    }[];
    reviews: {
      kind: string;
      target?: string | null;
      verdict?: string;
      summary?: string;
      issues?: unknown[];
    }[];
  }[];
  threads: Thread[];
  library: {
    title: string;
    year?: number | null;
    url?: string;
    summary?: string;
  }[];
};
/** Every generated document, in reading order. */
export function generatedDocs(p: DocInput): Doc[] {
  const docs: Doc[] = [];
  const add = (path: string, title: string, body: string) =>
    docs.push({
      path,
      title,
      kind: "generated",
      text: "# " + title + "\n\n" + body.trim() + "\n",
    });
  const concept = p.threads.find((t) => t.id === "concept");
  const pitch = p.pitch ?? concept?.pitch;
  add(
    "01 Pitch.md",
    "Pitch (企画書)",
    pitch
      ? toMarkdown(pitch)
      : "Not drafted yet. Talk to the editor in the Concept step, then draft the pitch.",
  );
  const b = p.bible;
  const scaffold = p.threads.find((t) => t.id === "settings")?.scaffold as
    { issues?: unknown[]; strengths?: unknown[] } | undefined;
  add(
    "02 World.md",
    "World (設定)",
    [
      toMarkdown({
        premise: b.premise,
        themes: b.themes,
        tone: b.tone,
        styleGuide: b.style,
      }),
      "## Setting\n\n" + toMarkdown(b.world),
      p.locations.length
        ? "## Locations\n\n" +
          p.locations
            .map(
              (l) =>
                "### " +
                l.name +
                "\n\n" +
                toMarkdown({ description: l.description, look: l.look }),
            )
            .join("\n\n")
        : "",
      p.props.length
        ? "## Props\n\n" +
          p.props
            .map(
              (x) =>
                "- **" +
                x.name +
                "**" +
                (x.description ? ": " + x.description : ""),
            )
            .join("\n")
        : "",
      // drafted but not yet taken into the project: show the draft itself
      scaffold && !p.characters.length
        ? "## Editor's draft (not applied yet)\n\n" +
          toMarkdown({
            world: (scaffold as Record<string, unknown>).world,
            cast: (scaffold as Record<string, unknown>).cast,
            art: (scaffold as Record<string, unknown>).art,
          })
        : "",
      scaffold?.issues?.length
        ? "## Editor's critique\n\n" +
          toMarkdown({ issues: scaffold.issues, strengths: scaffold.strengths })
        : "",
    ]
      .filter(Boolean)
      .join("\n\n"),
  );
  for (const c of p.characters)
    add(
      "03 Characters/" + slug(c.name) + ".md",
      c.name,
      [
        toMarkdown({
          profile: c.profile,
          look: c.look,
          ...(c.details ?? {}),
          expressions: c.expressions,
          outfits: c.outfits,
        }),
        c.sheets.length
          ? "## Reference sheets\n\n" +
            c.sheets
              .map(
                (s, i) =>
                  `![Sheet ${i + 1}](../../bible/characters/${c.id}/${s}.png)`,
              )
              .join("\n")
          : "## Reference sheets\n\n_None yet: draw one in the Character sheets step._",
      ].join("\n\n"),
    );
  add(
    "04 Art style.md",
    "Art style (絵柄)",
    b.art ? toMarkdown(b.art) : "Default style.",
  );
  const research = p.threads.find((t) => t.id === "route")?.route;
  add(
    "05 Target.md",
    "Target magazine or contest",
    [
      p.route ? "## Chosen\n\n" + toMarkdown(p.route) : "No target chosen yet.",
      research ? "## Research\n\n" + toMarkdown(research) : "",
    ]
      .filter(Boolean)
      .join("\n\n"),
  );
  for (const ch of p.chapters)
    add(
      "06 Chapters/Chapter " + ch.number + ".md",
      "Chapter " + ch.number + (ch.title ? ": " + ch.title : ""),
      [
        ch.synopsis,
        ch.beats.length
          ? "## Plot (プロット)\n\n" +
            ch.beats
              .map(
                (x) =>
                  `- **${x.part}** (pp. ${x.firstPage}–${x.lastPage}): ${x.summary}`,
              )
              .join("\n")
          : "",
        "## Pages\n\n" +
          ch.pages
            .map(
              (pg) =>
                `### Page ${pg.number}${pg.nameOk ? " (ネームOK)" : ""}\n\n${pg.purpose}\n\n` +
                pg.panels
                  .map(
                    (x, i) =>
                      `${i + 1}. ${x.action}` +
                      x.dialogue
                        .map(
                          (d) =>
                            `\n   - ${d.speaker ? d.speaker + ": " : ""}「${d.text}」`,
                        )
                        .join("") +
                      ((x.sfx ?? []).length
                        ? `\n   - SFX: ${(x.sfx ?? []).join(" ")}`
                        : ""),
                  )
                  .join("\n") +
                // the author's review notes from the reader
                (pg.pageNote ? `\n\n**Page note:** ${pg.pageNote}` : "") +
                ((pg.pins ?? []).length
                  ? "\n\n**Notes:**\n" +
                    (pg.pins ?? [])
                      .map(
                        (n, i) =>
                          `${i + 1}. ${n.done ? "[done] " : ""}${n.panel ? "Panel " + n.panel + ": " : ""}${n.text || "(empty)"}`,
                      )
                      .join("\n")
                  : ""),
            )
            .join("\n\n"),
        ch.reviews.length
          ? "## Editor's reviews\n\n" +
            ch.reviews
              .map(
                (r) =>
                  `### ${r.kind}${r.target ? ", " + r.target : ""}: ${r.verdict ?? ""}\n\n${r.summary ?? ""}\n\n${toMarkdown({ issues: r.issues })}`,
              )
              .join("\n\n")
          : "",
      ]
        .filter(Boolean)
        .join("\n\n"),
    );
  if (p.library.length)
    add(
      "07 Market references.md",
      "Market references",
      p.library
        .map(
          (r) =>
            `- [${r.title}](${r.url ?? ""})${r.year ? " (" + r.year + ")" : ""}${r.summary ? ": " + r.summary.slice(0, 280) : ""}`,
        )
        .join("\n"),
    );
  for (const t of p.threads)
    if (t.messages.length)
      add(
        "Conversations/" + t.id + ".md",
        "Conversation: " + t.id,
        t.messages
          .map(
            (m) =>
              `**${m.role === "user" ? "You" : "Editor"}**, ${m.at}\n\n${m.text}`,
          )
          .join("\n\n---\n\n"),
      );
  return docs;
}
/** Documents the editor files from a reply: <doc title="…">markdown</doc>. */
export function docBlocks(text: string) {
  const docs: { title: string; text: string }[] = [];
  const rest = text.replace(
    /<doc\s+title="([^"]{1,120})"\s*>([\s\S]*?)<\/doc>/g,
    (_, title: string, body: string) => {
      docs.push({ title: slug(title), text: body.trim() });
      return "(Saved to documents: " + slug(title) + ")";
    },
  );
  return { docs, text: rest };
}
export const docInstruction =
  'When the author asks you to write something down, or you produce reference material worth keeping (a character bio, glossary, research notes, a checklist, a plot outline), put it inside <doc title="Short title">markdown</doc>. The app files it in the project\'s documents, where every later step can read it. Documents the author and you saved earlier are included in the project context.';
/** Notes as agent context, newest edits first, within a budget. */
export function notesContext(
  notes: { title: string; text: string }[],
  budget = 40000,
) {
  let out = "";
  for (const n of notes) {
    const block = "## " + n.title + "\n\n" + n.text.trim() + "\n\n";
    if (out.length + block.length > budget) break;
    out += block;
  }
  return out.trim();
}
