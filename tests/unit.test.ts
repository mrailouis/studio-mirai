import { test, expect, afterEach } from "vitest";
import { mkdtemp, rm, readFile, writeFile, readdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Runner } from "../packages/jobs/runner";
import { service } from "../apps/desktop/service";
import { name, migrate } from "../packages/core/project";
import en from "../packages/i18n/locales/en.json";
import ja from "../packages/i18n/locales/ja.json";
const roots: string[] = [];
async function root() {
  const dir = await mkdtemp(join(tmpdir(), "未来 Space "));
  roots.push(dir);
  return dir;
}
afterEach(async () => {
  for (const d of roots.splice(0))
    await rm(d, { recursive: true, force: true });
});
test("catalog parity", () => {
  expect(Object.keys(ja).sort()).toEqual(Object.keys(en).sort());
  expect(Object.values(ja).every(Boolean)).toBe(true);
});
test("portable names and unknown versions", () => {
  for (const v of ["CON", "../test", "a:b", "a.", "a\\b", ""])
    expect(name.safeParse(v).success).toBe(false);
  expect(() => migrate({ schemaVersion: 2 })).toThrow();
});
test("create, save, reopen, avoid collisions and stale writes", async () => {
  const dir = await root(),
    call = service(dir, () => {}, true);
  const create = { type: "create", name: "夏 1" };
  const { folder } = await call(create);
  expect((await call(create)).error).toBe("exists");
  const save = {
    type: "save",
    name: "Summer",
    premise: "Sun",
    direction: "ltr",
  };
  expect((await call(save)).project?.name).toBe("Summer");
  await call({ type: "close" });
  expect(
    (await call({ type: "recent", index: 0 })).project?.bible.premise,
  ).toBe("Sun");
  const file = join(folder!, "project.json");
  await writeFile(file, "changed");
  expect((await call(save)).error).toBe("conflict");
  expect(await readFile(file, "utf8")).toBe("changed");
});
test.each(["timeout", "refused", "missing", "limit"])(
  "reports %s",
  async (reason) => {
    const runner = new Runner(
      await root(),
      () => {},
      async ({ signal }) => {
        if (reason === "timeout")
          await new Promise((_, reject) =>
            signal.addEventListener("abort", reject),
          );
        if (reason === "refused") throw Error("refused");
        if (reason === "limit")
          throw Error(
            "Image generation failed because the image tool's usage limit has been reached.",
          );
      },
      // only the timeout case needs a short timeout; slow disks under load shouldn't trip the others
      reason === "timeout" ? 50 : 10000,
    );
    await runner.enqueue();
    await runner.tail;
    expect(runner.history[0]).toMatchObject({ status: "failed", reason });
  },
);
test("queue, cancel and recover interrupted job", async () => {
  const dir = await root();
  const runner = new Runner(dir, () => {});
  await runner.enqueue();
  await runner.enqueue();
  expect(runner.history[0].status).toBe("queued");
  runner.pending.forEach((c) => c.abort());
  await runner.tail;
  expect(runner.history.map((j) => j.status)).toEqual([
    "cancelled",
    "cancelled",
  ]);
  const file = join(dir, (await readdir(dir))[0], "status.json");
  await writeFile(
    file,
    JSON.stringify({
      ...JSON.parse(await readFile(file, "utf8")),
      status: "running",
    }),
  );
  const restarted = new Runner(dir, () => {});
  await restarted.restore();
  expect(restarted.history.some((j) => j.status === "interrupted")).toBe(true);
});
