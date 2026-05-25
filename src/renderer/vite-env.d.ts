/// <reference types="vite/client" />

import type { TelemetryDebugState, TelemetryFrame } from "../shared/telemetryTypes";
import type { AppConfig } from "../shared/appConfig";

declare global {
  interface Window {
    telemetry: {
      getLatest: () => Promise<TelemetryFrame | undefined>;
      getDebugState: () => Promise<TelemetryDebugState>;
      getConfig: () => Promise<AppConfig>;
      onFrame: (callback: (frame: TelemetryFrame) => void) => () => void;
      onDebug: (callback: (state: TelemetryDebugState) => void) => () => void;
    };
  }
}
