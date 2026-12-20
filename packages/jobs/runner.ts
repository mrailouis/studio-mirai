import {
  mkdir,
  writeFile,
  readFile,
  readdir,
  appendFile,
  stat,
} from "node:fs/promises";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import atomic from "write-file-atomic";
import { job, type Job } from "../core/ipc.ts";
export type Task = {
  id: string;
  dir: string;
  signal: AbortSignal;
  report: (progress: number) => Promise<void>;
  // live text for the UI (chat replies); not persisted
  stream?: (text: string) => void;
};
export const fake = async ({ dir, signal, report }: Task) => {
  for (let i = 1; i <= 9; i++) {
    await delay(350, null, { signal });
    await report(i * 10);
  }
  await writeFile(
    join(dir, "out", "proof.svg"),
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><rect width="120" height="120" fill="#f7f3ea"/><circle cx="60" cy="60" r="40" fill="#c8312b"/></svg>',
    { flag: "wx" },
  );
  await writeFile(join(dir, "result.md"), "Offline proof: out/proof.svg");
};
export class Runner {
  history: Job[] = [];
  pending = new Map<string, AbortController>();
  tail = Promise.resolve();
  // text jobs (chat, plans, reviews) don't wait behind image jobs, and vice versa
  private lanes = new Map<string, Promise<void>>();
  constructor(
    private root: string,
    private emit: (j: Job) => void,
    private provider = fake,
    private timeout = 30000,
  ) {}
  async restore() {
    await mkdir(this.root, { recursive: true });
    for (const entry of await readdir(this.root, { withFileTypes: true })) {
      if (
        !entry.isDirectory() ||
        !/^\d+-(?:fake|scene|stage|plan|name|chat)-[a-f0-9-]{36}$/.test(
          entry.name,
        )
      )
        continue;
      const file = join(this.root, entry.name, "status.json");
      const item = job.parse(JSON.parse(await readFile(file, "utf8")));
      if (["running", "queued"].includes(item.status)) {
        item.status = "interrupted";
        await atomic(file, JSON.stringify(item));
      }
      this.history.push(item);
    }
    this.history.sort((a, b) => b.time - a.time);
  }
  async enqueue(options?: {
    scene?: string;
    page?: string;
    chapter?: string;
    label?: string;
    // job kind in the folder name, and the file that must exist when it succeeds
    kind?: "scene" | "stage" | "plan" | "name" | "chat";
    expect?: string;
    request: unknown;
    run: (task: Task) => Promise<void>;
  }) {
    const item: Job = {
      id: crypto.randomUUID(),
      time: Date.now(),
      scene: options?.scene,
      page: options?.page,
      chapter: options?.chapter,
      label: options?.label,
      progress: 0,
      status: "queued",
    };
    const dir = join(
      this.root,
      item.time +
        "-" +
        (options
          ? (options.kind ?? (options.page ? "stage" : "scene"))
          : "fake") +
        "-" +
        item.id,
    );
    await mkdir(dir);
    const save = async () => {
      await atomic(join(dir, "status.json"), JSON.stringify(item));
      this.emit({ ...item });
    };
    await Promise.all([
      mkdir(join(dir, "inputs")),
      mkdir(join(dir, "out")),
      options
        ? writeFile(
            join(dir, "request.json"),
            JSON.stringify(options.request),
            { flag: "wx" },
          )
        : writeFile(join(dir, "prompt.md"), "Create a local seal proof."),
    ]);
    const controller = new AbortController();
    this.pending.set(item.id, controller);
    this.history.unshift(item);
    await save();
    const lane =
      options?.kind === "chat" || options?.kind === "plan" ? "text" : "main";
    const queue = (this.lanes.get(lane) ?? Promise.resolve())
      .then(async () => {
        const timer = AbortSignal.timeout(options ? 600000 : this.timeout);
        const signal = AbortSignal.any([timer, controller.signal]);
        async function report(progress: number) {
          signal.throwIfAborted();
          item.progress = progress;
          await appendFile(
            join(dir, options ? "progress.jsonl" : "fake.jsonl"),
            JSON.stringify({ progress }) + "\n",
          );
          await save();
        }
        try {
          item.status = "running";
          await report(0);
          let last = 0;
          const emit = this.emit;
          await (options?.run ?? this.provider)({
            id: item.id,
            dir,
            signal,
            report,
            stream(text: string) {
              const now = Date.now();
              if (now - last < 120) return;
              last = now;
              emit({ ...item, partial: text.slice(-20000) });
            },
          });
          signal.throwIfAborted();
          if (
            !(
              await stat(
                join(
                  dir,
                  options
                    ? (options.expect ?? "out/image.png")
                    : "out/proof.svg",
                ),
              ).catch(() => null)
            )?.size
          ) {
            item.reason = "missing";
            item.status = "failed";
          } else {
            item.status = "complete";
            item.progress = 100;
          }
        } catch (e) {
          if (options && e instanceof Error)
            item.detail = e.message.slice(0, 1200);
          item.status = controller.signal.aborted ? "cancelled" : "failed";
          if (item.status === "failed")
            item.reason = timer.aborted
              ? "timeout"
              : e instanceof Error && e.message === "refused"
                ? "refused"
                : e instanceof Error &&
                    /usage limit|rate limit|quota|too many requests/i.test(
                      e.message,
                    )
                  ? "limit"
                  : "failure";
        } finally {
          this.pending.delete(item.id);
          await save();
        }
      })
      .catch(console.error);
    this.lanes.set(lane, queue);
    // settles when every lane has drained
    this.tail = Promise.all([...this.lanes.values()]).then(() => {});
  }
}
