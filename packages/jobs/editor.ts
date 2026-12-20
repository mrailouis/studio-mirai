import { parseActions, type Action } from "../core/studio.ts";
import { join } from "node:path";
import { mkdir, readFile, writeFile, lstat, readdir } from "node:fs/promises";
import atomic from "write-file-atomic";
import {
  thread,
  reference,
  pitch,
  pitchJsonSchema,
  pitchRequest,
  scanQuery,
  scanJsonSchema,
  scanRequest,
  libraryMerge,
  type Thread,
  type Reference,
} from "../core/editor.ts";
import {
  scaffold,
  scaffoldJsonSchema,
  scaffoldRequest,
} from "../core/scaffold.ts";
import { routePlan, routeJsonSchema, routeRequest } from "../core/review.ts";
import type { Runner, Task } from "./runner.ts";
import { docBlocks } from "../core/docs.ts";
import { runClaude } from "./claude.ts";
type Ask = typeof runClaude;
const WEB = ["WebSearch", "WebFetch"];
let tagNames: Promise<Set<string>> | null = null;
/**
 * AniList public GraphQL: manga metadata only (titles, genres, tags, popularity).
 * Each tag is queried on its own (AniList ANDs a tag list), titles are searched by name,
 * and results are ranked by how many of the concept's genres and tags they share.
 */
export async function anilist(
  q: { genres: string[]; tags: string[]; searches: string[] },
  get: typeof fetch = fetch,
) {
  const fields =
    "id title{romaji english native} format startDate{year} genres tags{name rank} popularity meanScore siteUrl description(asHtml:false)";
  const post = async (query: string, variables: object) => {
    try {
      const res = await get("https://graphql.anilist.co", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({ query, variables }),
        signal: AbortSignal.timeout(15000),
      });
      if (!res.ok) return null;
      return (await res.json()) as { data?: any };
    } catch {
      return null;
    }
  };
  tagNames ??= post("{MediaTagCollection{name}}", {}).then(
    (d) =>
      new Set<string>(
        (d?.data?.MediaTagCollection ?? []).map(
          (t: { name: string }) => t.name,
        ),
      ),
  );
  const known = await tagNames;
  const lower = new Map([...known].map((n) => [n.toLowerCase(), n]));
  // keep only real AniList tags (case-insensitive); if the list didn't load, try them as given
  const tags = known.size
    ? q.tags
        .map((t) => lower.get(t.toLowerCase()))
        .filter((t): t is string => !!t)
    : q.tags;
  const map = (m: any, via: string): Reference =>
    reference.parse({
      id: "anilist-" + m.id,
      source: "anilist",
      title: m.title.english || m.title.romaji,
      native: m.title.native ?? undefined,
      format: m.format ?? undefined,
      year: m.startDate?.year ?? null,
      genres: (m.genres ?? []).slice(0, 20),
      tags: (m.tags ?? [])
        .filter((t: { rank: number }) => t.rank >= 40)
        .map((t: { name: string }) => t.name)
        .slice(0, 30),
      popularity: m.popularity ?? null,
      score: m.meanScore ?? null,
      url: m.siteUrl,
      summary: String(m.description ?? "")
        .replace(/<[^>]+>/g, "")
        .replace(/\s+/g, " ")
        .slice(0, 1200),
      via,
    });
  const found = new Map<string, { ref: Reference; named: boolean }>();
  const add = (list: any[] | undefined, via: string, named = false) => {
    for (const m of list ?? []) {
      const r = map(m, via);
      const had = found.get(r.id);
      found.set(r.id, {
        ref: had ? { ...had.ref, via: had.ref.via + "; " + via } : r,
        named: named || !!had?.named,
      });
    }
  };
  const genre = q.genres.slice(0, 1);
  for (const t of tags.slice(0, 6)) {
    const d = await post(
      `query($t:[String],$g:[String]){Page(perPage:10){media(type:MANGA,tag_in:$t,genre_in:$g,sort:POPULARITY_DESC){${fields}}}}`,
      { t: [t], g: genre.length ? genre : undefined },
    );
    add(d?.data?.Page?.media, "tag: " + t);
  }
  if (!tags.length && q.genres.length) {
    const d = await post(
      `query($g:[String]){Page(perPage:12){media(type:MANGA,genre_in:$g,sort:POPULARITY_DESC){${fields}}}}`,
      { g: q.genres.slice(0, 2) },
    );
    add(d?.data?.Page?.media, "genres: " + q.genres.slice(0, 2).join(", "));
  }
  for (const s of q.searches.slice(0, 6)) {
    const d = await post(
      `query($s:String){Page(perPage:3){media(type:MANGA,search:$s,sort:SEARCH_MATCH){${fields}}}}`,
      { s },
    );
    add(d?.data?.Page?.media, "title: " + s, true);
  }
  const overlap = (r: Reference) =>
    r.genres.filter((g) => q.genres.includes(g)).length +
    r.tags.filter((t) => tags.includes(t)).length;
  return [...found.values()]
    .sort(
      (a, b) =>
        Number(b.named) - Number(a.named) ||
        overlap(b.ref) - overlap(a.ref) ||
        (b.ref.popularity ?? 0) - (a.ref.popularity ?? 0),
    )
    .slice(0, 30)
    .map((x) => x.ref);
}
/** For tests: forget the cached tag list. */
export function resetAnilistCache() {
  tagNames = null;
}
export class Editor {
  constructor(private root: string) {}
  private file(id: string) {
    if (!/^[a-z0-9-]{1,40}$/.test(id)) throw Error("Invalid thread");
    return join(this.root, "threads", id + ".json");
  }
  async thread(
    id: string,
    // a thread named after a stage (e.g. "settings") is that stage's conversation
    stage: Thread["stage"] = ([
      "concept",
      "settings",
      "route",
      "plot",
      "name",
      "pages",
    ].includes(id)
      ? id
      : "concept") as Thread["stage"],
  ): Promise<Thread> {
    const f = this.file(id);
    if (await lstat(f).catch(() => null))
      return thread.parse(JSON.parse(await readFile(f, "utf8")));
    return {
      id,
      stage,
      session: null,
      messages: [],
      pitch: null,
      scaffold: null,
      route: null,
      updated: new Date().toISOString(),
    };
  }
  /** Conversations belong to the project, independent of CLI sessions. */
  async conversations(): Promise<Thread[]> {
    const names = await readdir(join(this.root, "threads")).catch(
      () => [] as string[],
    );
    const threads: Thread[] = [];
    for (const name of names.sort()) {
      if (!/^[a-z0-9-]{1,40}\.json$/.test(name)) continue;
      const id = name.slice(0, -5);
      threads.push(await this.thread(id));
    }
    return threads;
  }
  async save(t: Thread) {
    await mkdir(join(this.root, "threads"), { recursive: true });
    await atomic(
      this.file(t.id),
      JSON.stringify(
        thread.parse({ ...t, updated: new Date().toISOString() }),
        null,
        2,
      ),
    );
  }
  async library(): Promise<Reference[]> {
    const f = join(this.root, "library.json");
    if (!(await lstat(f).catch(() => null))) return [];
    return reference.array().parse(JSON.parse(await readFile(f, "utf8")));
  }
  async saveLibrary(list: Reference[]) {
    await mkdir(this.root, { recursive: true });
    await atomic(
      join(this.root, "library.json"),
      JSON.stringify(list, null, 2),
    );
  }
  /** One chat turn with the editor; the reply streams while it's written. */
  async chat(
    id: string,
    text: string,
    brief: string,
    runner: Runner,
    bin: string,
    ask: Ask = runClaude,
    // file <doc> blocks from the reply in the project's documents
    file?: (docs: { title: string; text: string }[]) => Promise<void>,
    studio?: {
      // who wrote `text`: the author, or the app reporting a finished action
      role: "user" | "app";
      // actions the editor marked run="now", with the index of the reply they belong to
      act: (actions: Action[], message: number) => Promise<void>;
    },
  ) {
    const t = await this.thread(id);
    const role = studio?.role ?? "user";
    // record the message right away so it survives a failed turn (not twice on retry)
    const last = t.messages.at(-1);
    if (!(last?.role === role && last.text === text))
      await this.save({
        ...t,
        messages: [...t.messages, { role, text, at: new Date().toISOString() }],
      });
    await runner.enqueue({
      kind: "chat",
      label: "editor|" + id,
      expect: "out/reply.md",
      request: { type: "editorSend", thread: id, text },
      run: async (task: Task) => {
        const r = await ask({
          task,
          override: bin,
          prompt: text,
          system: brief,
          tools: WEB,
          resume: t.session,
          persist: true,
          onText: (x) => task.stream?.(x),
        });
        await writeFile(join(task.dir, "out", "reply.md"), r.text);
        const filed = docBlocks(r.text);
        if (filed.docs.length && file) await file(filed.docs);
        const parsed = studio ? parseActions(filed.text) : null;
        const now = await this.thread(id);
        await this.save({
          ...now,
          session: r.session ?? now.session,
          messages: [
            ...now.messages,
            {
              role: "editor",
              text: parsed ? parsed.text : file ? filed.text : r.text,
              at: new Date().toISOString(),
              cost: r.cost,
              ...(parsed?.actions.length ? { actions: parsed.actions } : {}),
            },
          ],
        });
        if (studio && parsed) {
          const now2 = await this.thread(id);
          const now = parsed.actions.filter((x) => x.run === "now");
          if (now.length) await studio.act(now, now2.messages.length - 1);
        }
      },
    });
  }
  /** The editor drafts the 企画書 with scores from the conversation. */
  async draftPitch(
    id: string,
    brief: string,
    runner: Runner,
    bin: string,
    ask: Ask = runClaude,
  ) {
    const t = await this.thread(id);
    await runner.enqueue({
      kind: "chat",
      label: "pitch|" + id,
      expect: "out/result.json",
      request: { type: "editorPitch", thread: id },
      run: async (task: Task) => {
        const r = await ask({
          task,
          override: bin,
          prompt: pitchRequest,
          system: brief,
          tools: WEB,
          resume: t.session,
          persist: true,
          schema: pitchJsonSchema(),
          onText: (x) => task.stream?.(x),
        });
        const p = pitch.parse(r.structured);
        await writeFile(
          join(task.dir, "out", "result.json"),
          JSON.stringify(p, null, 2),
        );
        const now = await this.thread(id);
        await this.save({
          ...now,
          pitch: p,
          session: r.session ?? now.session,
        });
      },
    });
  }
  /** The editor drafts the world and cast, with its critique, from the settings conversation. */
  async draftScaffold(
    id: string,
    brief: string,
    runner: Runner,
    bin: string,
    ask: Ask = runClaude,
  ) {
    const t = await this.thread(id, "settings");
    await runner.enqueue({
      kind: "chat",
      label: "scaffold|" + id,
      expect: "out/result.json",
      request: { type: "editorScaffold", thread: id },
      run: async (task: Task) => {
        const r = await ask({
          task,
          override: bin,
          prompt: scaffoldRequest,
          system: brief,
          tools: WEB,
          resume: t.session,
          persist: true,
          schema: scaffoldJsonSchema(),
          onText: (x) => task.stream?.(x),
        });
        const sc = scaffold.parse(r.structured);
        await writeFile(
          join(task.dir, "out", "result.json"),
          JSON.stringify(sc, null, 2),
        );
        const now = await this.thread(id, "settings");
        await this.save({
          ...now,
          scaffold: sc,
          session: r.session ?? now.session,
        });
      },
    });
  }
  /** The editor researches contests and magazines that fit, with page counts and deadlines. */
  async draftRoute(
    id: string,
    brief: string,
    runner: Runner,
    bin: string,
    ask: Ask = runClaude,
  ) {
    const t = await this.thread(id, "route");
    await runner.enqueue({
      kind: "chat",
      label: "route|" + id,
      expect: "out/result.json",
      request: { type: "editorRoute", thread: id },
      run: async (task: Task) => {
        // works without a prior conversation: the brief carries the concept
        const r = await ask({
          task,
          override: bin,
          prompt: routeRequest,
          system: brief,
          tools: WEB,
          resume: t.session,
          persist: true,
          schema: routeJsonSchema(),
          onText: (x) => task.stream?.(x),
        });
        const plan = routePlan.parse(r.structured);
        await writeFile(
          join(task.dir, "out", "result.json"),
          JSON.stringify(plan, null, 2),
        );
        const now = await this.thread(id, "route");
        await this.save({
          ...now,
          route: plan,
          session: r.session ?? now.session,
        });
      },
    });
  }
  /** Turn the concept into AniList queries and add what they find to the library. */
  async scan(
    id: string,
    brief: string,
    runner: Runner,
    bin: string,
    ask: Ask = runClaude,
    get: typeof fetch = fetch,
  ) {
    const t = await this.thread(id);
    await runner.enqueue({
      kind: "chat",
      label: "scan|" + id,
      expect: "out/result.json",
      request: { type: "editorScan", thread: id },
      run: async (task: Task) => {
        // fork the session so the scan doesn't add a turn to the conversation
        const r = await ask({
          task,
          override: bin,
          prompt: scanRequest,
          system: brief,
          resume: t.session,
          schema: scanJsonSchema(),
        });
        const q = scanQuery.parse(r.structured);
        await task.report(50);
        const found = await anilist(q, get);
        await writeFile(
          join(task.dir, "out", "result.json"),
          JSON.stringify({ query: q, found: found.length }, null, 2),
        );
        await this.saveLibrary(libraryMerge(await this.library(), found));
      },
    });
  }
}
