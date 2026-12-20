import { chromium } from "playwright";
import { createServer } from "vite";
import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
const home = await mkdtemp(join(tmpdir(), "studio-dev-"));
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
process.env.MRAI_DEV_HOME = home;
const server = await createServer();
let browser;
try {
  await server.listen();
  browser = await chromium.launch({ channel: "chrome" });
  const page = await browser.newPage();
  page.setDefaultTimeout(12000);
  page.on("pageerror", console.error);
  await page.goto("http://127.0.0.1:5184");
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).click();
  await click("New project");
  await page.locator("input").fill("Proof 未来");
  await click("Create project");
  await click("Run test job");
  await page.getByText(/Running · [1-9]/).waitFor();
  await click("Cancel");
  await click("Retry");
  await page.getByText("Complete · 100%").waitFor();
  await page.reload();
  await page.getByText("Complete · 100%").waitFor();
  console.log("Browser smoke passed");
} finally {
  await browser?.close();
  await server.close();
  await rm(home, { recursive: true, force: true });
}
