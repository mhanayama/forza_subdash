import { contextBridge, ipcRenderer } from "electron";
import type { AppConfig } from "../shared/appConfig";
import type { TelemetryDebugState, TelemetryFrame } from "../shared/telemetryTypes";

contextBridge.exposeInMainWorld("telemetry", {
  getLatest: (): Promise<TelemetryFrame | undefined> => ipcRenderer.invoke("telemetry:get-latest"),
  getDebugState: (): Promise<TelemetryDebugState> => ipcRenderer.invoke("telemetry:get-debug-state"),
  getConfig: (): Promise<AppConfig> => ipcRenderer.invoke("app:get-config"),
  onFrame: (callback: (frame: TelemetryFrame) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, frame: TelemetryFrame) => callback(frame);
    ipcRenderer.on("telemetry:frame", listener);
    return () => ipcRenderer.removeListener("telemetry:frame", listener);
  },
  onDebug: (callback: (state: TelemetryDebugState) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, state: TelemetryDebugState) => callback(state);
    ipcRenderer.on("telemetry:debug", listener);
    return () => ipcRenderer.removeListener("telemetry:debug", listener);
  }
});
