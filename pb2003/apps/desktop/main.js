// P.B.2003 desktop shell — Created by Priyanshu Bhatia
// Wraps the web studio in a native window with OS file dialogs, native "save as" for renders,
// and a dock/taskbar progress bar driven by the live render progress.
const { app, BrowserWindow, Menu, dialog, ipcMain, shell, Notification, net } = require("electron");
const path = require("path");
const fs = require("fs");

// Installed builds open the address in package.json "pbWebUrl" (set it to your deployed site before `npm run dist`).
const WEB_URL = process.env.PB_WEB_URL || require("./package.json").pbWebUrl || "http://localhost:3000";
const ORIGIN = new URL(WEB_URL).origin;
let win;

function createWindow() {
  win = new BrowserWindow({
    width: 1440,
    height: 940,
    minWidth: 980,
    minHeight: 640,
    title: "P.B.2003",
    backgroundColor: "#07090E",
    titleBarStyle: process.platform === "darwin" ? "hiddenInset" : "default",
    trafficLightPosition: { x: 16, y: 20 },
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
    },
  });

  win.loadURL(WEB_URL).catch(() => win.loadFile(path.join(__dirname, "offline.html")));
  win.webContents.on("did-fail-load", (_e, code) => {
    if (code !== -3) win.loadFile(path.join(__dirname, "offline.html"));
  });

  // keep navigation inside the studio; open everything else in the system browser
  win.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: "deny" };
  });
  win.webContents.on("will-navigate", (e, url) => {
    if (!url.startsWith(ORIGIN) && !url.startsWith("file://")) {
      e.preventDefault();
      shell.openExternal(url);
    }
  });
}

ipcMain.handle("pb:save-render", async (_e, { url, suggestedName }) => {
  const { canceled, filePath } = await dialog.showSaveDialog(win, {
    title: "Save render",
    defaultPath: path.join(app.getPath("videos"), suggestedName || "pb2003-render.mp4"),
  });
  if (canceled || !filePath) return { saved: false };
  const res = await net.fetch(url);
  if (!res.ok) throw new Error(`Download failed (${res.status})`);
  fs.writeFileSync(filePath, Buffer.from(await res.arrayBuffer()));
  shell.showItemInFolder(filePath);
  return { saved: true, filePath };
});

ipcMain.on("pb:progress", (_e, value) => {
  // value 0..1 shows a taskbar / dock progress bar; -1 clears it
  if (win && typeof value === "number") win.setProgressBar(value < 0 ? -1 : Math.min(1, value));
});

ipcMain.on("pb:retry", () => win && win.loadURL(WEB_URL).catch(() => {}));

ipcMain.on("pb:notify", (_e, { title, body }) => {
  if (Notification.isSupported()) new Notification({ title, body, silent: false }).show();
});

function about() {
  dialog.showMessageBox(win, {
    type: "info",
    title: "About P.B.2003",
    message: "P.B.2003",
    detail: "Next-Gen AI Video & Image Studio — Animate, Enhance, Swap & Create.\n\nCreated by Priyanshu Bhatia\n© 2026 P.B.2003",
  });
}

app.whenReady().then(() => {
  app.setAboutPanelOptions({
    applicationName: "P.B.2003",
    applicationVersion: app.getVersion(),
    copyright: "© 2026 P.B.2003 • Created by Priyanshu Bhatia",
    credits: "Created by Priyanshu Bhatia",
  });

  const isMac = process.platform === "darwin";
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      ...(isMac ? [{ role: "appMenu" }] : []),
      { role: "fileMenu" },
      { role: "editMenu" },
      { role: "viewMenu" },
      { role: "windowMenu" },
      { role: "help", submenu: [{ label: "About P.B.2003", click: about }] },
    ]),
  );

  createWindow();
  app.on("activate", () => BrowserWindow.getAllWindows().length === 0 && createWindow());
});

app.on("window-all-closed", () => process.platform !== "darwin" && app.quit());
