import {
  app,
  BrowserWindow,
  ipcMain,
  dialog,
  utilityProcess,
  shell,
} from "electron";
import { autoUpdater } from "electron-updater";
import { join } from "node:path";
import { existsSync, renameSync } from "node:fs";
import { request, state, job, type State } from "../../packages/core/ipc";
import jaStrings from "../../packages/i18n/locales/ja.json";
import enStrings from "../../packages/i18n/locales/en.json";
let locale = "en";
const test = process.env.MRAI_TEST_HOME;
app.setName("Studio Mirai");
const data = join(app.getPath("appData"), "Studio Mirai");
// Carry settings and recent projects over from the old app name.
const legacy = join(app.getPath("appData"), "Studio Mrai");
if (!test && !existsSync(data) && existsSync(legacy)) renameSync(legacy, data);
app.setPath("userData", test || data);
if (!app.requestSingleInstanceLock()) app.quit();
else
  app.whenReady().then(() => {
    const win = new BrowserWindow({
      width: 1180,
      height: 800,
      minWidth: 780,
      minHeight: 580,
      backgroundColor: "#f7f3ea",
      webPreferences: {
        preload: join(__dirname, "preload.cjs"),
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
      },
    });
    win.webContents.on("will-prevent-unload", (event) => {
      const ja = locale === "ja";
      if (
        dialog.showMessageBoxSync(win, {
          message: ja ? jaStrings.discard : enStrings.discard,
          buttons: [
            ja ? jaStrings.cancel : enStrings.cancel,
            ja ? jaStrings.discardAction : enStrings.discardAction,
          ],
          cancelId: 0,
        }) === 1
      )
        event.preventDefault();
    });
    win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
    win.webContents.on("will-navigate", (e) => e.preventDefault());
    const worker = utilityProcess.fork(join(__dirname, "worker.cjs"), [
      app.getPath("userData"),
    ]);
    let id = 0,
      dead = false;
    const pending = new Map<number, (s: State | null) => void>();
    worker.on("exit", () => {
      dead = true;
      pending.forEach((resolve) => resolve(null));
      pending.clear();
    });
    worker.on("message", (m) => {
      if (m.job) {
        if (!win.isDestroyed())
          win.webContents.send("progress", job.parse(m.job));
      } else {
        const value = state.safeParse(m.state).data;
        if (value) locale = value.settings.locale;
        pending.get(m.id)?.(value ?? null);
        pending.delete(m.id);
      }
    });
    ipcMain.handle("studio", async (e, value) => {
      if (e.senderFrame !== win.webContents.mainFrame || dead) throw Error();
      const input = request.parse(value);
      let folder: string | undefined;
      if (input.type === "create" || input.type === "open") {
        const base =
          test ||
          (
            await dialog.showOpenDialog(win, {
              properties: ["openDirectory", "createDirectory"],
            })
          ).filePaths[0];
        if (base)
          folder =
            input.type === "create"
              ? join(base, input.name + ".mrai")
              : test
                ? join(test, "未来 Test.mrai")
                : base;
      }
      const result = await new Promise<State | null>((resolve) => {
        pending.set(++id, resolve);
        worker.postMessage({ id, input, folder });
      });
      // Open freshly written print PDFs in the system viewer.
      if (result?.exported && !test) {
        if (
          input.type === "pagePrint" ||
          input.type === "testPrint" ||
          input.type === "templatePrint"
        )
          void shell.openPath(result.exported);
        else if (input.type === "brandExport")
          shell.showItemInFolder(result.exported);
        else if (input.type === "pageExport") {
          // PDFs open in the viewer; large PSDs are shown in Finder to open in CSP/Photoshop
          if (result.exported.endsWith(".pdf"))
            void shell.openPath(result.exported);
          else shell.showItemInFolder(result.exported);
        }
      }
      return result;
    });
    win.loadFile(join(__dirname, "ui/index.html"));
    // updates from GitHub releases (needs a signed build on macOS; quietly does nothing otherwise)
    if (app.isPackaged && !test)
      autoUpdater.checkForUpdatesAndNotify().catch(() => {});
  });
app.on("window-all-closed", () => app.quit());
