import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { app, type BrowserWindow } from "electron";
import { defaultAppConfig, type AppConfig } from "../shared/appConfig";

export function loadConfig(): AppConfig {
  const configPath = getConfigPath();
  if (!existsSync(configPath)) {
    return defaultAppConfig;
  }

  try {
    const parsed = JSON.parse(readFileSync(configPath, "utf-8")) as Partial<AppConfig>;
    return mergeConfig(parsed);
  } catch (error) {
    console.error("[config] failed to read config, using defaults", error);
    return defaultAppConfig;
  }
}

export async function ensureConfig(config: AppConfig): Promise<void> {
  const configPath = getConfigPath();
  await mkdir(path.dirname(configPath), { recursive: true });
  if (!existsSync(configPath)) {
    writeFileSync(configPath, JSON.stringify(config, null, 2));
  }
}

export function saveWindowState(window: BrowserWindow, config: AppConfig): void {
  if (window.isDestroyed()) {
    return;
  }

  const bounds = window.getBounds();
  const nextConfig: AppConfig = {
    ...config,
    window: {
      ...config.window,
      fullscreen: window.isFullScreen(),
      bounds
    }
  };

  writeFileSync(getConfigPath(), JSON.stringify(nextConfig, null, 2));
}

export function getConfigPath(): string {
  if (app.isPackaged) {
    return path.join(path.dirname(app.getPath("exe")), "config.json");
  }

  return path.join(app.getAppPath(), "config.json");
}

function mergeConfig(partial: Partial<AppConfig>): AppConfig {
  return {
    ...defaultAppConfig,
    ...partial,
    window: {
      ...defaultAppConfig.window,
      ...partial.window,
      bounds: {
        ...defaultAppConfig.window.bounds,
        ...partial.window?.bounds
      }
    },
    telemetryRelay: {
      ...defaultAppConfig.telemetryRelay,
      ...partial.telemetryRelay
    },
    voiceAlerts: {
      shift: {
        ...defaultAppConfig.voiceAlerts.shift,
        ...partial.voiceAlerts?.shift
      },
      reverse: {
        ...defaultAppConfig.voiceAlerts.reverse,
        ...partial.voiceAlerts?.reverse
      },
      tireHot: {
        ...defaultAppConfig.voiceAlerts.tireHot,
        ...partial.voiceAlerts?.tireHot
      },
      tireCold: {
        ...defaultAppConfig.voiceAlerts.tireCold,
        ...partial.voiceAlerts?.tireCold
      }
    },
    historyWindow: {
      ...defaultAppConfig.historyWindow,
      ...partial.historyWindow,
      bounds: {
        ...defaultAppConfig.historyWindow.bounds,
        ...partial.historyWindow?.bounds
      }
    }
  };
}
