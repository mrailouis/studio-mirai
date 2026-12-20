// M3: one page through blue → pencils → ink with a deterministic codex stand-in.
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
import { PDFDocument, PDFName } from "pdf-lib";
import { readPsd } from "ag-psd";
const home = await mkdtemp(join(tmpdir(), "mrai stage "));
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
const art = join(home, "drawing.png");
await sharp(
  Buffer.from(
    '<svg xmlns="http://www.w3.org/2000/svg" width="1536" height="768"><rect width="100%" height="100%" fill="#fff"/><g stroke="#000" stroke-width="6" fill="none"><rect x="300" y="150" width="900" height="480"/><circle cx="700" cy="380" r="160"/><path d="M100 700 L1400 90"/></g></svg>',
  ),
)
  .png()
  .toFile(art);
const cli = join(home, "codex-fixture.cjs");
await writeFile(
  cli,
  `#!/usr/bin/env node
const fs=require('node:fs')
if(process.argv.includes('--version'))console.log('codex fixture')
else if(process.argv.includes('status'))console.log('Logged in')
else{const src=['inputs/edit-base.png','inputs/previous.png'].find(f=>fs.existsSync(f))||process.env.FIXTURE_IMG
fs.copyFileSync(src,'out/generated.png');fs.writeFileSync('result.md','Image ready')}
`,
);
await chmod(cli, 0o755);
const app = await _electron.launch({
  args: ["."],
  env: {
    ...process.env,
    MRAI_TEST_HOME: home,
    CODEX_BIN: cli,
    FIXTURE_IMG: art,
  },
});
const shots = process.env.MRAI_SHOTS;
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
  await page.locator("dialog input").fill("未来 Test");
  await click("Create project");
  await page.getByRole("tab", { name: "Pages", exact: true }).click();
  // toolset: copy a suggestion, tweak it, use it
  await click("Toolsets");
  await page.getByText("No toolset chosen", { exact: false }).waitFor();
  await page
    .locator(".workflowCard")
    .filter({ hasText: "Fineliner starter" })
    .getByRole("button", { name: "Copy and edit" })
    .click();
  await page.getByLabel("Toolset name").fill("Desk at home");
  await page
    .locator(".chip")
    .filter({ hasText: "Lightbox" })
    .locator("input")
    .check();
  await page.getByLabel("How values are shown").selectOption("hatching");
  await click("Save toolset");
  await page
    .locator(".workflowCard")
    .filter({ hasText: "Desk at home" })
    .getByRole("button", { name: "Use for this project" })
    .click();
  await page.getByText("This project uses: Desk at home").waitFor();
  await click("Close");
  // a two-tier page with a described shot
  await click("New page");
  await page.getByRole("radio", { name: "Two tiers" }).click();
  await click("Create page");
  const canvas = page.getByRole("img", { name: "Page layout" });
  await canvas.getByRole("button", { name: "Panel 1" }).click();
  await page.getByLabel("Panel content").selectOption("shot");
  await page.getByLabel("Shot description").fill("Rooftop in the rain");
  await click("Save page");
  await page.getByRole("button", { name: "Saved", exact: true }).waitFor();
  const panelBox = page.locator(".stagePanel");
  for (const [tab, label] of [
    ["Blue lines", "Draw Blue lines · Codex"],
    ["Pencils", "Draw Pencils · Codex"],
    ["Ink", "Draw Ink · Codex"],
  ]) {
    await panelBox.getByRole("tab", { name: tab }).click();
    await click(label);
    await panelBox.locator(".versionList li").first().waitFor();
    await panelBox.locator(".stageImage img.over").waitFor();
  }
  console.log(await panelBox.locator("figcaption").innerText());
  await panelBox.getByText(/Lined up · drift/).waitFor();
  // pin edit on the ink
  await page.getByLabel("Note for a pin").fill("Heavier blacks here");
  await panelBox.locator(".stageImage").click({ position: { x: 40, y: 20 } });
  await panelBox.locator(".pinList li").waitFor();
  await click("Edit · Codex");
  await panelBox.locator(".versionList li").nth(1).waitFor();
  // show the ink on the page and look at it at real size
  await page.getByLabel("Show on page").selectOption("ink");
  await canvas.locator("image").first().waitFor();
  if (shots)
    await page.screenshot({ path: join(shots, "stages.png"), fullPage: true });
  await click("Real size");
  await click("Save screen size");
  const width = await page
    .locator(".realScroll > div")
    .evaluate((e) => e.getBoundingClientRect().width);
  assert.ok(
    Math.abs(width - 257 * (96 / 25.4)) < 2,
    "real size width " + width,
  );
  await page
    .getByRole("dialog", { name: "Real size" })
    .getByRole("button", { name: "Close" })
    .click();
  // print the ink stage and a transfer sheet
  for (const what of ["ink", "transfer"]) {
    await page.getByLabel("What to print").selectOption(what);
    await click("Print · fit to ISO A4 plain (PDF)");
    await page
      .locator(".exported code")
      .filter({ hasText: "-" + what })
      .waitFor();
    const file = await page.locator(".exported code").innerText();
    const doc = await PDFDocument.load(await readFile(file));
    const xobjects = doc
      .getPage(0)
      .node.Resources()
      .lookup(PDFName.of("XObject"));
    assert.ok(
      xobjects && xobjects.keys().length >= 1,
      what + " PDF has panel images",
    );
  }
  // M4 exports: tiled true size, tool map, layered PSD
  const exported = async (button, part) => {
    await click(button);
    await page.locator(".exported code").filter({ hasText: part }).waitFor();
    return page.locator(".exported code").innerText();
  };
  const tiled = await PDFDocument.load(
    await readFile(
      await exported(
        "True size on ISO A4 plain sheets (tiled)",
        "tiled-iso-a4",
      ),
    ),
  );
  assert.equal(tiled.getPageCount(), 2);
  const map = await PDFDocument.load(
    await readFile(await exported("Tool map + value key (PDF)", "tool-map")),
  );
  assert.equal(map.getPageCount(), 2);
  await page.getByLabel("PSD resolution").selectOption("300");
  const psd = readPsd(
    await readFile(
      await exported("Layered PSD (Clip Studio / Photoshop)", ".psd"),
    ),
    {
      skipLayerImageData: true,
      skipCompositeImageData: true,
      skipThumbnail: true,
    },
  );
  assert.deepEqual(
    psd.children.map((l) => l.name),
    [
      "用紙 Paper",
      "青線 Blue lines",
      "下描き Pencils",
      "ペン入れ Ink",
      "トーン Tone",
      "枠線 Panel borders",
      "ガイド Guides (non-photo blue)",
    ],
  );
  assert.equal(psd.imageResources.resolutionInfo.horizontalResolution, 300);
  // M10: import the author's own drawing; the PSD then keeps AI stages only as hidden reference
  await page.locator(".drawingPanel input[name=file]").setInputFiles(art);
  await click("Import and clean");
  await page.locator(".drawingPanel .report").waitFor();
  await page.getByLabel("Show on page").selectOption("drawing");
  await page.locator("img.drawingView").waitFor();
  await page.getByLabel("PSD resolution").selectOption("300");
  await click("Layered PSD (Clip Studio / Photoshop)");
  await page.locator(".exported code").filter({ hasText: ".psd" }).waitFor();
  await page.waitForTimeout(300);
  const psd2 = readPsd(
    await readFile(await page.locator(".exported code").innerText()),
    {
      skipLayerImageData: true,
      skipCompositeImageData: true,
      skipThumbnail: true,
    },
  );
  const names2 = psd2.children.map((l) => l.name);
  assert.ok(names2.includes("手描き Your drawing"), names2.join(" | "));
  assert.ok(
    psd2.children
      .filter((l) => /AI reference/.test(l.name))
      .every((l) => l.hidden),
  );
  assert.ok(psd2.children.some((l) => /AI reference/.test(l.name)));
  await click("Provenance record (JSON)");
  await page
    .locator(".exported code")
    .filter({ hasText: "provenance" })
    .waitFor();
  const prov = JSON.parse(
    await readFile(await page.locator(".exported code").innerText(), "utf8"),
  );
  assert.equal(prov.finalArt.kind, "hand-drawn");
  assert.ok(prov.aiReference.length >= 3);
  // M11: screentone on the author's drawing
  await click("Find regions");
  await page.locator("img.toneOverlay").waitFor();
  await page.locator(".tonePanel summary").click();
  await page.locator(".regionList button").first().click();
  await page.getByLabel("Tone", { exact: true }).selectOption("30");
  await click("Save tones");
  await page
    .locator(".tonePanel")
    .getByRole("button", { name: "Saved", exact: true })
    .waitFor();
  await click("Layered PSD with tone layers");
  await page.locator(".exported code").filter({ hasText: "toned" }).waitFor();
  const tonePsd = readPsd(
    await readFile(await page.locator(".exported code").innerText()),
    {
      skipLayerImageData: true,
      skipCompositeImageData: true,
      skipThumbnail: true,
    },
  );
  assert.ok(
    tonePsd.children.some((l) => /^Tone 30% 60lpi/.test(l.name)),
    tonePsd.children.map((l) => l.name).join(" | "),
  );
  await click("Print toned page (PDF)");
  await page
    .locator(".exported code")
    .filter({ hasText: /toned-fit\.pdf|toned-fit-/ })
    .waitFor();
  // the ink prompt followed the toolset
  const jobs = join(home, "未来 Test.mrai", "jobs");
  const prompts = await Promise.all(
    (await readdir(jobs))
      .filter((d) => d.includes("-stage-"))
      .map((d) => readFile(join(jobs, d, "prompt.md"), "utf8")),
  );
  const ink = prompts.find((p) =>
    p.includes("Ink (ペン入れ) the attached pencils"),
  );
  assert.ok(
    ink &&
      /0\.5 mm fineliner/.test(ink) &&
      /hatching/.test(ink) &&
      /Rooftop in the rain/.test(prompts.join("\n")),
  );
  assert.ok(prompts.some((p) => p.includes("Region 1: Heavier blacks here")));
  // Japanese
  await page.getByLabel("Language").selectOption("ja");
  await page
    .locator(".stagePanel")
    .getByRole("tab", { name: "ペン入れ" })
    .waitFor();
  console.log("Stage desktop workflow passed");
} finally {
  await app.close();
  await rm(home, { recursive: true, force: true });
}
