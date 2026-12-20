// M2 acceptance: a B4 page with 5 panels prints at true size with correct frames.
import { _electron } from "playwright";
import { mkdtemp, rm, readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import assert from "node:assert/strict";
import { PDFDocument } from "pdf-lib";
const home = await mkdtemp(join(tmpdir(), "mrai page "));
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
const app = await _electron.launch({
  args: ["."],
  env: { ...process.env, MRAI_TEST_HOME: home },
});
const shots = process.env.MRAI_SHOTS;
const near = (a, b, d = 0.01) => assert.ok(Math.abs(a - b) < d, a + " ≉ " + b);
const mmPt = (v) => (v * 72) / 25.4;
try {
  const page = await app.firstWindow();
  page.setDefaultTimeout(20000);
  page.on("pageerror", (e) => {
    console.error(e);
    process.exitCode = 1;
  });
  await page.setViewportSize?.({ width: 1280, height: 900 });
  const click = (n) =>
    page.getByRole("button", { name: n, exact: true }).click();
  await click("New project");
  await page.locator("dialog input").fill("未来 Test");
  await click("Create project");
  await page.getByRole("tab", { name: "Pages", exact: true }).click();
  await click("New page");
  await page.getByRole("radio", { name: "Classic five" }).click();
  await page.getByLabel("Page title (optional)").fill("Opening");
  await click("Create page");
  const canvas = page.getByRole("img", { name: "Page layout" });
  await canvas.waitFor();
  const panels = () => canvas.getByRole("button").count();
  assert.equal(await panels(), 5);
  // split then merge back
  await canvas.getByRole("button", { name: "Panel 1" }).click();
  await click("Split side by side");
  assert.equal(await panels(), 6);
  await click("Merge with neighbour");
  assert.equal(await panels(), 5);
  // drag the first tier gutter down
  const gutter = canvas.getByRole("slider", { name: "Gutter" }).first();
  const before = Number(await gutter.getAttribute("aria-valuenow"));
  const b = await gutter.boundingBox();
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2 + 40, {
    steps: 5,
  });
  await page.mouse.up();
  const after = Number(
    await canvas
      .getByRole("slider", { name: "Gutter" })
      .first()
      .getAttribute("aria-valuenow"),
  );
  assert.ok(after > before, "gutter moved " + before + " → " + after);
  await page.getByLabel("Gutter width (mm)").fill("7");
  // assign panel 2 a new shot, bleed panel 3 off both sides
  await canvas.getByRole("button", { name: "Panel 2" }).click();
  await page.getByLabel("Panel content").selectOption("shot");
  await page.getByLabel("Shot description").fill("She looks up at the rain");
  await page.getByLabel("Shot size").selectOption("close");
  await canvas.getByRole("button", { name: "Panel 3" }).click();
  assert.equal(
    await page.getByLabel("Top", { exact: true }).isDisabled(),
    true,
  );
  await page.getByLabel("Left", { exact: true }).check();
  await page.getByLabel("Right", { exact: true }).check();
  await click("Save page");
  await page.getByRole("button", { name: "Saved", exact: true }).waitFor();
  if (shots)
    await page.screenshot({
      path: join(shots, "page-editor.png"),
      fullPage: true,
    });
  // true size
  await click("True size (PDF)");
  const status = page.locator(".exported code");
  await status.waitFor();
  const truePath = await status.innerText();
  const doc = await PDFDocument.load(await readFile(truePath));
  near(doc.getPage(0).getWidth(), mmPt(257));
  near(doc.getPage(0).getHeight(), mmPt(364));
  // fit to A4
  await click("Print · fit to ISO A4 plain (PDF)");
  await page.waitForFunction(
    (p) => document.querySelector(".exported code")?.textContent !== p,
    truePath,
  );
  const fit = await PDFDocument.load(await readFile(await status.innerText()));
  near(fit.getPage(0).getWidth(), mmPt(210));
  near(fit.getPage(0).getHeight(), mmPt(297));
  // stored page
  const folder = join(home, "未来 Test.mrai");
  const [file] = await readdir(join(folder, "pages"));
  const stored = JSON.parse(
    await readFile(join(folder, "pages", file), "utf8"),
  );
  assert.equal(stored.title, "Opening");
  assert.equal(stored.paper, "jp-b4-commercial");
  assert.equal(Object.values(stored.assign)[0].camera, "close");
  assert.ok(
    Math.abs(stored.root.gutter - 7) < 1e-9 ||
      JSON.stringify(stored.root).includes('"gutter":7'),
  );
  // calibration and a custom paper
  await click("Paper & calibration");
  await click("Print test sheet (PDF)");
  await page
    .locator(".exported code")
    .filter({ hasText: "calibration-" })
    .waitFor();
  await page.getByLabel("Measured ruler length (mm)").fill("99.5");
  await click("Save correction");
  await page.getByText("Current correction ×1.005").waitFor();
  await page.getByLabel("Preset name").fill("My B4 pad");
  await page.getByLabel("Basic frame width (mm)").fill("178");
  await click("Save preset");
  await page.locator(".calibration").waitFor({ state: "detached" });
  const project = JSON.parse(
    await readFile(join(folder, "project.json"), "utf8"),
  );
  assert.equal(project.papers[0].frame.w, 178);
  // M5 templates: all seven, true size on A4 manuscript paper, plus brand files
  await click("Templates");
  await page.getByLabel("How to print").selectOption("true");
  await page
    .locator(".templatesDesk")
    .getByLabel("Paper")
    .selectOption("jp-a4-manuscript");
  await page.getByLabel("Artist (prefill)").fill("mrai");
  await click("Select all");
  await click("Print 7 templates (PDF)");
  await page
    .locator(".exported code")
    .filter({ hasText: "templates-set-jp-a4-manuscript-true" })
    .waitFor();
  const set = await PDFDocument.load(
    await readFile(await page.locator(".exported code").innerText()),
  );
  assert.equal(set.getPageCount(), 7);
  near(set.getPage(0).getWidth(), mmPt(210));
  near(set.getPage(6).getHeight(), mmPt(297));
  await click("Logo and seal (SVG)");
  await page
    .locator(".exported code")
    .filter({ hasText: "studio-mirai-seal" })
    .waitFor();
  assert.match(
    await readFile(await page.locator(".exported code").innerText(), "utf8"),
    /未/,
  );
  if (shots)
    await page.screenshot({
      path: join(shots, "templates.png"),
      fullPage: true,
    });
  await click("Close");
  // Japanese switches the page desk too
  await page.getByLabel("Language").selectOption("ja");
  await page.getByRole("heading", { name: "ページ" }).waitFor();
  await page.getByRole("img", { name: "ページレイアウト" }).waitFor();
  if (shots)
    await page.screenshot({
      path: join(shots, "page-editor-ja.png"),
      fullPage: true,
    });
  await page.getByLabel("言語").selectOption("en");
  // reopen
  await page.getByRole("button", { name: "Project desk", exact: true }).click();
  await click("Open folder");
  await canvas.waitFor();
  assert.equal(await panels(), 5);
  await canvas.getByRole("button", { name: "Panel 2" }).click();
  assert.equal(
    await page.getByLabel("Shot description").inputValue(),
    "She looks up at the rain",
  );
  console.log("Page desktop workflow passed");
} finally {
  await app.close();
  await rm(home, { recursive: true, force: true });
}
