import { join, dirname, relative, sep } from "node:path";
import {
  mkdir,
  readFile,
  readdir,
  rm,
  stat,
  writeFile,
  lstat,
} from "node:fs/promises";
import atomic from "write-file-atomic";
import { generatedDocs, slug, type Doc, type DocInput } from "../core/docs.ts";
/** docs/ in the project: generated markdown (rewritten on sync) and notes/ (the author's and the editor's). */
export class Docs {
  constructor(private root: string) {}
  private get dir() {
    return join(this.root, "docs");
  }
  private safe(path: string) {
    const full = join(this.dir, path);
    const rel = relative(this.dir, full);
    if (
      !path ||
      rel.startsWith("..") ||
      rel.includes(".." + sep) ||
      !/\.md$/.test(path)
    )
      throw Error("Invalid document");
    return full;
  }
  /** Rewrite the generated documents and drop ones that no longer exist. */
  async sync(input: DocInput) {
    const docs = generatedDocs(input);
    const manifest = join(this.dir, ".generated.json");
    const before: string[] = JSON.parse(
      await readFile(manifest, "utf8").catch(() => "[]"),
    );
    for (const d of docs) {
      const f = this.safe(d.path);
      await mkdir(dirname(f), { recursive: true });
      const old = await readFile(f, "utf8").catch(() => null);
      if (old !== d.text) await atomic(f, d.text);
    }
    const now = new Set(docs.map((d) => d.path));
    for (const p of before)
      if (!now.has(p)) await rm(this.safe(p), { force: true });
    await mkdir(this.dir, { recursive: true });
    await atomic(manifest, JSON.stringify([...now]));
    return docs;
  }
  async notes(): Promise<(Doc & { updated: string })[]> {
    const d = join(this.dir, "notes");
    const names = await readdir(d).catch(() => [] as string[]);
    const out: (Doc & { updated: string })[] = [];
    for (const n of names.filter((x) => x.endsWith(".md"))) {
      const f = join(d, n);
      const st = await stat(f);
      out.push({
        path: "notes/" + n,
        title: n.slice(0, -3),
        kind: "note",
        text: await readFile(f, "utf8"),
        updated: st.mtime.toISOString(),
      });
    }
    return out.sort((a, b) => b.updated.localeCompare(a.updated));
  }
  /** Save a note; a new title that's taken gets a number. Returns its path. */
  async saveNote(title: string, text: string, path?: string) {
    let p = path;
    if (!p) {
      const base = slug(title);
      p = "notes/" + base + ".md";
      for (let i = 2; await lstat(this.safe(p)).catch(() => null); i++)
        p = "notes/" + base + " " + i + ".md";
    }
    if (!p.startsWith("notes/")) throw Error("Only notes can be edited");
    await mkdir(join(this.dir, "notes"), { recursive: true });
    await atomic(this.safe(p), text.slice(0, 200000));
    return p;
  }
  async deleteNote(path: string) {
    if (!path.startsWith("notes/")) throw Error("Only notes can be deleted");
    await rm(this.safe(path), { force: true });
  }
  async read(path: string) {
    return readFile(this.safe(path), "utf8");
  }
  folder() {
    return this.dir;
  }
}
