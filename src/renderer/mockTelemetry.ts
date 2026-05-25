import type { TelemetryDebugState, TelemetryFrame } from "../shared/telemetryTypes";
import { defaultAppConfig } from "../shared/appConfig";

type TelemetryApi = Window["telemetry"];

export function createMockTelemetryApi(): TelemetryApi {
  const startedAt = Date.now();

  return {
    getLatest: async () => buildFrame(startedAt),
    getDebugState: async () => buildDebugState(startedAt, 0),
    getConfig: async () => defaultAppConfig,
    onFrame: (callback) => {
      let ticks = 0;
      const timer = window.setInterval(() => {
        ticks += 1;
        callback(buildFrame(startedAt + ticks * 100, ticks));
      }, 100);
      return () => window.clearInterval(timer);
    },
    onDebug: (callback) => {
      let packets = 0;
      const timer = window.setInterval(() => {
        packets += 6;
        callback(buildDebugState(Date.now(), packets));
      }, 1000);
      return () => window.clearInterval(timer);
    }
  };
}

function buildFrame(timestamp: number, ticks = 0): TelemetryFrame {
  const wave = (Math.sin(ticks / 18) + 1) / 2;
  const rpm = 1200 + wave * 6200;

  return {
    timestamp,
    isRaceOn: true,
    speedKmh: 40 + wave * 210,
    rpm,
    maxRpm: 8200,
    idleRpm: 900,
    powerKw: 90 + wave * 310,
    torqueNm: 180 + wave * 420,
    gear: Math.max(1, Math.min(6, Math.floor(rpm / 1400))),
    throttle: wave,
    brake: Math.max(0, 1 - wave * 1.4),
    clutch: 0,
    handbrake: 0,
    steering: Math.sin(ticks / 24),
    tireTempC: {
      frontLeft: 84 + wave * 18,
      frontRight: 86 + wave * 17,
      rearLeft: 81 + wave * 15,
      rearRight: 82 + wave * 16
    },
    acceleration: {
      x: Math.sin(ticks / 24) * 0.8,
      y: 0,
      z: wave * 1.2
    },
    rawPacketLength: 323
  };
}

function buildDebugState(lastReceivedAt: number, packetCount: number): TelemetryDebugState {
  return {
    packetCount,
    lastReceivedAt,
    lastPacketLength: 323,
    parserName: "mock-preview",
    parseErrorCount: 0,
    unknownPacketCount: 0,
    udpPort: 5300,
    rawPacketLogging: false,
    debugTelemetryLogging: true
  };
}
