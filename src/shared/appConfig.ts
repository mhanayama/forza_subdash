export interface WindowBounds {
  x?: number;
  y?: number;
  width: number;
  height: number;
}

export interface VoiceAlertConfig {
  enabled: boolean;
  volume: number;
}

export interface AppConfig {
  udpPort: number;
  parserName: "forza-horizon-6" | "forza-horizon-5";
  rawPacketLogging: boolean;
  debugTelemetryLogging: boolean;
  debugTelemetrySampleEvery: number;
  tireTempSmoothingFactor: number;
  voiceAlerts: {
    shift: VoiceAlertConfig;
    reverse: VoiceAlertConfig;
    tireHot: VoiceAlertConfig;
    tireCold: VoiceAlertConfig;
  };
  telemetryRelay: {
    enabled: boolean;
    host: string;
    port: number;
    historySeconds: number;
  };
  historyWindow: {
    enabled: boolean;
    bounds: WindowBounds;
  };
  window: {
    frameless: boolean;
    fullscreen: boolean;
    alwaysOnTop: boolean;
    bounds: WindowBounds;
  };
}

export const defaultAppConfig: AppConfig = {
  udpPort: 5300,
  parserName: "forza-horizon-6",
  rawPacketLogging: false,
  debugTelemetryLogging: false,
  debugTelemetrySampleEvery: 15,
  tireTempSmoothingFactor: 0.25,
  voiceAlerts: {
    shift: {
      enabled: true,
      volume: 0.85
    },
    reverse: {
      enabled: true,
      volume: 0.85
    },
    tireHot: {
      enabled: true,
      volume: 0.85
    },
    tireCold: {
      enabled: true,
      volume: 0.85
    }
  },
  telemetryRelay: {
    enabled: true,
    host: "0.0.0.0",
    port: 5311,
    historySeconds: 60
  },
  historyWindow: {
    enabled: false,
    bounds: {
      width: 1400,
      height: 820
    }
  },
  window: {
    frameless: true,
    fullscreen: false,
    alwaysOnTop: false,
    bounds: {
      width: 2194,
      height: 629
    }
  }
};
