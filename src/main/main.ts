import path from "node:path";
import { app, BrowserWindow, ipcMain } from "electron";
import { loadConfig, ensureConfig, saveWindowState } from "./config";
import { registerIpc } from "./ipc";
import { createTelemetryParser } from "./telemetryParser";
import { TelemetryRelay } from "./telemetryRelay";
import { TelemetryStore } from "./telemetryStore";
import { UdpReceiver } from "./udpReceiver";

let receiver: UdpReceiver | undefined;
let relay: TelemetryRelay | undefined;

async function createWindow(): Promise<void> {
  const userDataPath = app.getPath("userData");
  const config = loadConfig();
  await ensureConfig(config);

  const mainWindow = new BrowserWindow({
    ...config.window.bounds,
    frame: !config.window.frameless,
    fullscreen: config.window.fullscreen,
    alwaysOnTop: config.window.alwaysOnTop,
    backgroundColor: "#05070a",
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      nodeIntegration: false,
      contextIsolation: true
    }
  });

  mainWindow.setMenuBarVisibility(false);
  mainWindow.on("close", () => saveWindowState(mainWindow, config));

  const parser = createTelemetryParser(config.parserName);
  const store = new TelemetryStore(
    parser.name,
    config.udpPort,
    config.rawPacketLogging,
    config.debugTelemetryLogging
  );
  registerIpc(ipcMain, mainWindow, store, config);

  receiver = new UdpReceiver({
    port: config.udpPort,
    parser,
    store,
    dumpDirectory: path.join(userDataPath, "packet-dumps"),
    rawPacketLogging: config.rawPacketLogging,
    debugTelemetryLogging: config.debugTelemetryLogging,
    debugTelemetrySampleEvery: config.debugTelemetrySampleEvery
  });
  receiver.start();

  if (config.telemetryRelay.enabled) {
    relay = new TelemetryRelay(store, config.telemetryRelay);
    relay.start();
  }

  const devServerUrl = process.env.VITE_DEV_SERVER_URL;
  if (devServerUrl) {
    await mainWindow.loadURL(devServerUrl);
  } else {
    await mainWindow.loadFile(path.join(__dirname, "../renderer/index.html"));
  }

  if (config.historyWindow.enabled || process.env.FORZA_HISTORY_WINDOW === "1") {
    await createHistoryWindow(config, devServerUrl);
  }
}

async function createHistoryWindow(config: ReturnType<typeof loadConfig>, devServerUrl?: string): Promise<void> {
  const historyWindow = new BrowserWindow({
    ...config.historyWindow.bounds,
    frame: true,
    backgroundColor: "#05070a",
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      nodeIntegration: false,
      contextIsolation: true
    }
  });

  historyWindow.setMenuBarVisibility(false);
  if (devServerUrl) {
    await historyWindow.loadURL(`${devServerUrl}/#history`);
  } else {
    await historyWindow.loadFile(path.join(__dirname, "../renderer/index.html"), { hash: "history" });
  }
}

app.whenReady().then(() => {
  void createWindow();

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      void createWindow();
    }
  });
});

app.on("window-all-closed", () => {
  receiver?.stop();
  relay?.stop();
  if (process.platform !== "darwin") {
    app.quit();
  }
});
