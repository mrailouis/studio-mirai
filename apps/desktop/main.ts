import {
  app,
  BrowserWindow,
  ipcMain,
  dialog,
  utilityProcess,
  shell,
  Menu,
  type MenuItemConstructorOptions,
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
const REPO = "https://github.com/mrailouis/studio-mirai";
/** Native menu label: the current locale's string, else English, else the fallback until the key lands. */
function label(key: string, fallback: string) {
  const pick = (strings: object) =>
    (strings as Record<string, string | undefined>)[key];
  return (
    (locale === "ja" ? pick(jaStrings) : undefined) ??
    pick(enStrings) ??
    fallback
  );
}
/** Application menu. UI actions go to the renderer as `menu` messages. */
function buildMenu(win: BrowserWindow) {
  const mac = process.platform === "darwin";
  const send = (action: string) => () => {
    if (!win.isDestroyed()) win.webContents.send("menu", action);
  };
  const settings: MenuItemConstructorOptions = {
    label: label("menuSettings", "Settings…"),
    accelerator: "CmdOrCtrl+,",
    click: send("settings"),
  };
  const workspace = (id: string, key: string, fallback: string, n: number) => ({
    label: label(key, fallback),
    accelerator: `CmdOrCtrl+${n}`,
    click: send("workspace:" + id),
  });
  const template: MenuItemConstructorOptions[] = [
    ...(mac
      ? [
          {
            label: app.name,
            submenu: [
              {
                role: "about",
                label: label("menuAbout", "About Studio Mirai"),
              },
              { type: "separator" },
              settings,
              { type: "separator" },
              { role: "services", label: label("menuServices", "Services") },
              { type: "separator" },
              { role: "hide", label: label("menuHide", "Hide Studio Mirai") },
              {
                role: "hideOthers",
                label: label("menuHideOthers", "Hide Others"),
              },
              { role: "unhide", label: label("menuShowAll", "Show All") },
              { type: "separator" },
              { role: "quit", label: label("menuQuit", "Quit Studio Mirai") },
            ],
          } satisfies MenuItemConstructorOptions,
        ]
      : []),
    {
      label: label("menuFile", "File"),
      submenu: [
        {
          label: label("menuNew", "New Project…"),
          accelerator: "CmdOrCtrl+N",
          click: send("new"),
        },
        {
          label: label("menuOpen", "Open Project…"),
          accelerator: "CmdOrCtrl+O",
          click: send("open"),
        },
        { type: "separator" },
        {
          label: label("menuClose", "Close Project"),
          accelerator: "CmdOrCtrl+W",
          click: send("close"),
        },
        ...(mac
          ? []
          : ([
              { type: "separator" },
              { role: "quit", label: label("menuExit", "Exit") },
            ] satisfies MenuItemConstructorOptions[])),
      ],
    },
    {
      label: label("edit", "Edit"),
      submenu: [
        { role: "undo", label: label("menuUndo", "Undo") },
        { role: "redo", label: label("menuRedo", "Redo") },
        { type: "separator" },
        { role: "cut", label: label("menuCut", "Cut") },
        { role: "copy", label: label("menuCopy", "Copy") },
        { role: "paste", label: label("menuPaste", "Paste") },
        { role: "selectAll", label: label("menuSelectAll", "Select All") },
        // Windows and Linux keep preferences under Edit, as Adobe apps do
        ...(mac
          ? []
          : ([
              { type: "separator" },
              settings,
            ] satisfies MenuItemConstructorOptions[])),
      ],
    },
    {
      label: label("menuView", "View"),
      submenu: [
        workspace("planning", "planning", "Story and Planning", 1),
        workspace("scenes", "scenes", "Scene Builder", 2),
        workspace("pages", "pages", "Pages", 3),
        workspace("notes", "story", "Story Notes", 4),
        { type: "separator" },
        { role: "zoomIn", label: label("menuZoomIn", "Zoom In") },
        { role: "zoomOut", label: label("menuZoomOut", "Zoom Out") },
        { role: "resetZoom", label: label("menuActualSize", "Actual Size") },
        { type: "separator" },
        {
          role: "togglefullscreen",
          label: label("menuFullScreen", "Toggle Full Screen"),
        },
        ...(app.isPackaged
          ? []
          : ([
              { type: "separator" },
              { role: "reload" },
              { role: "toggleDevTools" },
            ] satisfies MenuItemConstructorOptions[])),
      ],
    },
    {
      label: label("menuWindow", "Window"),
      submenu: [
        { role: "minimize", label: label("menuMinimize", "Minimize") },
        { role: "zoom", label: label("menuZoom", "Zoom") },
        ...(mac
          ? ([
              { type: "separator" },
              {
                role: "front",
                label: label("menuFront", "Bring All to Front"),
              },
            ] satisfies MenuItemConstructorOptions[])
          : []),
      ],
    },
    {
      role: "help",
      label: label("menuHelp", "Help"),
      submenu: [
        {
          label: label("menuGitHub", "Studio Mirai on GitHub"),
          click: () => void shell.openExternal(REPO),
        },
        { type: "separator" },
        { label: label("termsOfUse", "Terms of Use"), click: send("terms") },
        {
          label: label("privacyPolicy", "Privacy Policy"),
          click: send("privacy"),
        },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}
if (!app.requestSingleInstanceLock()) app.quit();
else
  app.whenReady().then(() => {
    const win = new BrowserWindow({
      width: 1180,
      height: 800,
      minWidth: 780,
      minHeight: 580,
      backgroundColor: "#1e1e1e",
      // macOS: traffic lights sit inside the app bar, as in Adobe apps
      ...(process.platform === "darwin"
        ? {
            titleBarStyle: "hidden" as const,
            trafficLightPosition: { x: 14, y: 13 },
          }
        : {}),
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
    app.setAboutPanelOptions({
      applicationName: "Studio Mirai",
      applicationVersion: app.getVersion(),
      website: REPO,
    });
    buildMenu(win);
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
        if (value && value.settings.locale !== locale) {
          locale = value.settings.locale;
          buildMenu(win);
        }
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
