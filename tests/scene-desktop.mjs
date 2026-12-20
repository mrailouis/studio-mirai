// Exercise desktop IPC and the actual CLI adapter with a deterministic executable.
import { _electron } from "playwright";
import {
  mkdtemp,
  rm,
  readFile,
  writeFile,
  readdir,
  chmod,
} from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import assert from "node:assert/strict";
import sharp from "sharp";
const home = await mkdtemp(join(tmpdir(), "mrai scene "));
await (
  await import("node:fs/promises")
).writeFile(
  join(home, "settings.json"),
  JSON.stringify({
    locale: "en",
    codex: "",
    claude: "",
    recent: [],
    accepted: 1,
  }),
);
const testCLI = join(home, "codex-fixture.cjs");
await writeFile(
  testCLI,
  `#!/usr/bin/env node
const fs=require('node:fs')
if(process.argv.includes('--version'))console.log('codex fixture')
else if(process.argv.includes('status'))console.log('Logged in')
else{fs.copyFileSync('inputs/subject-1.png','out/generated.png');fs.writeFileSync('result.md','Image ready')}
`,
);
await chmod(testCLI, 0o755);
const windows = process.platform === "win32";
if (windows)
  await writeFile(
    testCLI + ".cmd",
    '@echo off\r\nnode "%~dp0codex-fixture.cjs" %*\r\n',
  );
const app = await _electron.launch({
  args: ["."],
  env: {
    ...process.env,
    MRAI_TEST_HOME: home,
    CODEX_BIN: testCLI + (windows ? ".cmd" : ""),
  },
});
try {
  const page = await app.firstWindow();
  page.setDefaultTimeout(20000);
  page.on("pageerror", console.error);
  const click = (n) =>
    page.getByRole("button", { name: n, exact: true }).click();
  await click("New project");
  await page.locator("dialog input").fill("未来 Test");
  await click("Create project");
  await page.getByRole("tab", { name: "Scene builder", exact: true }).click();
  await click("New scene");
  await page.getByLabel("Scene title").fill("Portrait");
  const image = await sharp({
    create: { width: 170, height: 120, channels: 3, background: "#492840" },
  })
    .png()
    .toBuffer();
  for (const field of ["subject", "background"])
    await page.locator("input[name=" + field + "]").setInputFiles({
      name: "fixture.png",
      mimeType: "image/png",
      buffer: image,
    });
  await click("Import scene");
  assert.equal(
    await page
      .locator("input[name=consent]")
      .evaluate((e) => e.validity.valueMissing),
    true,
  );
  await page.locator("input[name=consent]").check();
  await click("Import scene");
  await page.getByLabel("Subject cutout").check();
  await page.locator('.imageWrap img[src^="data:image/png"]').waitFor();
  await page.getByLabel("Subject cutout").uncheck();
  await page.getByLabel("Composition instruction").fill("Compose portrait");
  await click("Generate composite · Codex");
  await page.getByLabel("Edit this version").waitFor();
  const first = await page.getByLabel("Image", { exact: true }).inputValue();
  for (const [i, instruction] of [
    "Edit one",
    "Edit two",
    "Branch from first",
  ].entries()) {
    if (i === 2)
      await page.getByLabel("Image", { exact: true }).selectOption(first);
    if (i === 0) {
      await page.getByText("Annotate regions", { exact: true }).click();
      await page
        .getByLabel("Enter a note, then mark the image")
        .fill("Adjust light here");
      await page.locator(".drawSurface").click({ position: { x: 35, y: 30 } });
    }
    await page.getByLabel("Edit this version").fill(instruction);
    await click("Generate edit · Codex");
    await page
      .locator(".versionList li")
      .nth(i + 1)
      .waitFor();
  }
  await click("Favourite");
  await click("Approve");
  await page.getByRole("button", { name: "Approved", exact: true }).waitFor();
  const folder = join(home, "未来 Test.mrai"),
    [id] = await readdir(join(folder, "scenes"));
  const scene = JSON.parse(
    await readFile(join(folder, "scenes", id, "scene.json"), "utf8"),
  );
  assert.equal(scene.versions.length, 4);
  assert.equal(scene.versions[1].marks[0].note, "Adjust light here");
  assert.equal(scene.versions[3].parent, first);
  assert.equal(scene.approved, scene.versions[3].id);
  assert.ok(scene.versions[3].star && scene.consentAt);
  await page.getByLabel("View", { exact: true }).selectOption("side");
  await page.locator(".stage.side img").nth(1).waitFor();
  await page.getByLabel("View", { exact: true }).selectOption("swipe");
  await page.locator(".swipeImg").waitFor();
  await click("Project desk");
  await click("Open folder");
  await page.getByRole("button", { name: "Approved", exact: true }).waitFor();
  console.log("Scene desktop workflow passed");
} finally {
  await app.close();
  await rm(home, { recursive: true, force: true });
}
