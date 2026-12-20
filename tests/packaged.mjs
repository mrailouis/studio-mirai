// Smoke-test the packaged app: native modules, model, fonts and PDF output inside the .app.
// node tests/packaged.mjs "release/mac-arm64/Studio Mirai.app/Contents/MacOS/Studio Mirai"
import { _electron } from "playwright";
import { mkdtemp, rm, readFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import assert from "node:assert/strict";
import sharp from "sharp";
import { PDFDocument, PDFName } from "pdf-lib";
const exe = process.argv[2];
const home = await mkdtemp(join(tmpdir(), "mrai packaged "));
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
  executablePath: exe,
  env: { ...process.env, MRAI_TEST_HOME: home },
});
try {
  const page = await app.firstWindow();
  page.setDefaultTimeout(30000);
  page.on("pageerror", (e) => {
    console.error(e);
    process.exitCode = 1;
  });
  const click = (n) =>
    page.getByRole("button", { name: n, exact: true }).click();
  await click("New project");
  await page.locator("dialog input").fill("Packaged");
  await click("Create project");
  // sharp + onnxruntime: import a scene and show the subject cutout
  await click("New scene");
  await page.getByLabel("Scene title").fill("Cutout");
  const img = await sharp({
    create: { width: 160, height: 120, channels: 3, background: "#7a5c40" },
  })
    .png()
    .toBuffer();
  await page
    .locator("input[name=subject]")
    .setInputFiles({ name: "s.png", mimeType: "image/png", buffer: img });
  await page
    .locator("select")
    .filter({ hasText: "No real people" })
    .first()
    .selectOption("none")
    .catch(() => {});
  await page.getByLabel("People in the references").selectOption("none");
  await click("Import scene");
  await page.getByLabel("Subject cutout").check();
  await page.locator('.imageWrap img[src^="data:image/png"]').waitFor();
  // pdf-lib + bundled font: templates on A4
  await click("Templates");
  await click("Print 1 template (PDF)");
  const out = await page.locator(".exported code").innerText();
  const pdf = await PDFDocument.load(await readFile(out));
  assert.equal(pdf.getPageCount(), 1);
  // the Japanese font must be embedded, not the ASCII fallback
  const fonts = [];
  pdf.context.enumerateIndirectObjects().forEach(([, o]) => {
    const name = o?.get?.(PDFName.of("BaseFont"));
    if (name) fonts.push(name.toString());
  });
  assert.ok(
    fonts.some((f) => /MPLUS/.test(f)),
    fonts.join(","),
  );
  console.log("Packaged app smoke passed");
} finally {
  await app.close();
  await rm(home, { recursive: true, force: true });
}
