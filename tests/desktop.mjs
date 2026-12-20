import { _electron } from "playwright";
import { mkdtemp, rm, readdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";
const home = await mkdtemp(join(tmpdir(), "mrai "));
let app;
async function launch() {
  app = await _electron.launch({
    args: ["."],
    env: { ...process.env, MRAI_TEST_HOME: home },
  });
  const w = await app.firstWindow();
  w.setDefaultTimeout(10000);
  w.on("pageerror", console.error);
  return w;
}
try {
  let page = await launch();
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).click();
  // first launch: terms and privacy must be accepted
  await page.getByText("Before you start").waitFor();
  await click("Terms of Use");
  await page.getByText(/accept no responsibility or liability/).waitFor();
  assert.equal(
    await page.getByRole("button", { name: "Agree and continue" }).isDisabled(),
    true,
  );
  await page.getByLabel(/I've read and agree/).check();
  await click("Agree and continue");
  await page.getByText("Project desk").waitFor();
  await page.screenshot({ path: join(tmpdir(), "mrai-screen.png") });
  await click("New project");
  await page.locator("input").fill("未来 Test");
  await click("Create project");
  await page.getByRole("tab", { name: "Story notes", exact: true }).click();
  await page.getByLabel("Premise").fill("Opening scene");
  await click("Save changes");
  await page.getByText("Saved", { exact: true }).waitFor();
  await click("Run test job");
  await page.getByText(/Running( ·)? [1-9]/).waitFor();
  await page.locator(".language").selectOption("ja");
  await page.getByText(/完了( ·)? 100%/).waitFor();
  assert.equal((await readdir(join(home, "未来 Test.mrai/jobs"))).length, 1);
  await app.close();
  page = await launch();
  await click("フォルダーを開く");
  await page.getByRole("tab", { name: "物語のメモ", exact: true }).click();
  await page.getByText(/完了( ·)? 100%/).waitFor();
  assert.equal(await page.getByLabel("あらすじ").inputValue(), "Opening scene");
  await click("設定");
  await page.getByText("変更を保存", { exact: true }).last().waitFor();
  await page
    .locator("dialog button.primary:enabled")
    .waitFor({ timeout: 30000 });
  console.log(await page.locator("dialog p").allTextContents());
  console.log("Electron smoke passed");
} finally {
  await app?.close();
  await rm(home, { recursive: true, force: true });
}
