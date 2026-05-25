import type { BrowserWindow, IpcMain } from "electron";
import type { AppConfig } from "../shared/appConfig";
import type { TelemetryDebugState, TelemetryFrame } from "../shared/telemetryTypes";
import type { TelemetryStore } from "./telemetryStore";

export function registerIpc(ipcMain: IpcMain, window: BrowserWindow, store: TelemetryStore, config: AppConfig): void {
  ipcMain.handle("telemetry:get-latest", () => store.getLatestFrame());
  ipcMain.handle("telemetry:get-debug-state", () => store.getDebugState());
  ipcMain.handle("app:get-config", () => config);

  store.on("frame", (frame: TelemetryFrame) => {
    window.webContents.send("telemetry:frame", frame);
  });

  store.on("debug", (state: TelemetryDebugState) => {
    window.webContents.send("telemetry:debug", state);
  });
}
