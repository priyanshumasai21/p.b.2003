// Minimal, explicit bridge exposed to the web studio as window.pb2003Desktop
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("pb2003Desktop", {
  isDesktop: true,
  creator: "Priyanshu Bhatia",
  saveRender: (url, suggestedName) => ipcRenderer.invoke("pb:save-render", { url, suggestedName }),
  setProgress: (value) => ipcRenderer.send("pb:progress", value),
  notify: (title, body) => ipcRenderer.send("pb:notify", { title, body }),
  retry: () => ipcRenderer.send("pb:retry"),
});
