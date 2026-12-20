import { contextBridge, ipcRenderer } from "electron";
import type { Bridge, Job } from "../../packages/core/ipc";
contextBridge.exposeInMainWorld("studio", {
  call: (input) => ipcRenderer.invoke("studio", input),
  listen: (fn) => {
    const listener = (_: unknown, j: Job) => fn(j);
    ipcRenderer.on("progress", listener);
    return () => ipcRenderer.removeListener("progress", listener);
  },
} satisfies Bridge);
