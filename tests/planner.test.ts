import { test, expect, afterEach } from "vitest";
import {
  mkdtemp,
  mkdir,
  writeFile,
  readFile,
  rm,
  chmod,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runCodexPlanner } from "../packages/jobs/planner";
import { codexUsage } from "../packages/jobs/usage";
import { preferences, request } from "../packages/core/ipc";
const roots: string[] = [];
afterEach(async () => {
  for (const r of roots.splice(0))
    await rm(r, { recursive: true, force: true });
});
test("old preferences and storyboard requests migrate without losing defaults", () => {
  expect(
    preferences.parse({ locale: "en", codex: "", claude: "" }).planner,
  ).toBe("claude");
  expect(
    request.parse({
      type: "chapterName",
      chapter: "00000000-0000-4000-8000-000000000000",
      page: "p",
    }),
  ).toMatchObject({ medium: "pencil" });
});
test("Codex planner uses the output schema and passes image references", async () => {
  const dir = await mkdtemp(join(tmpdir(), "mirai-planner-test-"));
  roots.push(dir);
  await mkdir(join(dir, "out"));
  const bin = join(dir, "codex");
  await writeFile(
    bin,
    `#!/usr/bin/env node\nconst fs=require('fs');const a=process.argv.slice(2);if(a.includes('--version')){console.log('codex 1');process.exit()}if(a.includes('status')){console.log('Logged in');process.exit()}fs.writeFileSync('args.json',JSON.stringify(a));fs.writeFileSync('result.md',JSON.stringify({answer:'ok'}));\n`,
  );
  await chmod(bin, 0o755);
  await writeFile(join(dir, "name.png"), "fixture");
  const result = await runCodexPlanner({
    task: {
      id: "test",
      dir,
      signal: new AbortController().signal,
      report: async () => {},
    },
    override: bin,
    prompt: "Test",
    schema: { type: "object" },
    tools: ["Read"],
  });
  expect(result.structured).toEqual({ answer: "ok" });
  const args = JSON.parse(await readFile(join(dir, "args.json"), "utf8"));
  expect(args).toContain("--output-schema");
  expect(args).toContain("name.png");
  expect(args).toContain("read-only");
});
test("Codex account usage is read and missing usage stays unknown", async () => {
  const dir = await mkdtemp(join(tmpdir(), "mirai-usage-test-"));
  roots.push(dir);
  const bin = join(dir, "codex");
  await writeFile(
    bin,
    `#!/usr/bin/env node\nconst rl=require('readline').createInterface({input:process.stdin});rl.on('line',s=>{const x=JSON.parse(s);if(x.id===1)console.log(JSON.stringify({id:1,result:{}}));if(x.id===2)console.log(JSON.stringify({id:2,result:{rateLimits:{primary:{usedPercent:75,resetsAt:123},secondary:null}}}));});\n`,
  );
  await chmod(bin, 0o755);
  expect(await codexUsage(bin)).toEqual({
    primary: { usedPercent: 75, resetsAt: 123 },
    secondary: null,
  });
  expect(await codexUsage(join(dir, "missing"))).toBeNull();
});
