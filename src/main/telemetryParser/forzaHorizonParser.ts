import type { TelemetryFrame } from "../../shared/telemetryTypes";
import type { TelemetryParser } from "./types";

const HORIZON_DASH_PACKET_LENGTH = 323;

const OFFSETS = {
  // Forza Data Out uses little-endian primitives. The first 232 bytes mirror
  // the documented Sled structure; current FH6 captures match the compact
  // Horizon/FH5-style Dash packet for these shared fields.
  isRaceOn: 0,
  timestampMs: 4,
  engineMaxRpm: 8,
  engineIdleRpm: 12,
  currentEngineRpm: 16,
  accelerationX: 20,
  accelerationY: 24,
  accelerationZ: 28,

  // Horizon adds car category/unknown bytes before the dash values. In the 323
  // byte Dash packet, position starts at 244 and speed follows at 256.
  speedMetersPerSecond: 256,
  powerWatts: 260,
  torqueNm: 264,
  tireTempFrontLeftF: 268,
  tireTempFrontRightF: 272,
  tireTempRearLeftF: 276,
  tireTempRearRightF: 280,
  throttleU8: 315,
  brakeU8: 316,
  clutchU8: 317,
  handbrakeU8: 318,
  gearU8: 319,
  steeringS8: 320
} as const;

function readFloat(buffer: Buffer, offset: number): number | undefined {
  if (offset + 4 > buffer.length) {
    return undefined;
  }

  const value = buffer.readFloatLE(offset);
  return Number.isFinite(value) ? value : undefined;
}

function readInt32(buffer: Buffer, offset: number): number | undefined {
  if (offset + 4 > buffer.length) {
    return undefined;
  }

  return buffer.readInt32LE(offset);
}

function readUInt8(buffer: Buffer, offset: number): number | undefined {
  if (offset + 1 > buffer.length) {
    return undefined;
  }

  return buffer.readUInt8(offset);
}

function readInt8(buffer: Buffer, offset: number): number | undefined {
  if (offset + 1 > buffer.length) {
    return undefined;
  }

  return buffer.readInt8(offset);
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function normalizePedal(value?: number): number | undefined {
  return value === undefined ? undefined : clamp(value / 255, 0, 1);
}

function normalizeSteering(value?: number): number | undefined {
  // Forza sends steering as signed byte in the Dash tail: -128 left, 127 right.
  return value === undefined ? undefined : clamp(value / 127, -1, 1);
}

function normalizeTireTempC(value?: number): number | undefined {
  if (value === undefined || value <= 1) {
    return undefined;
  }

  // Horizon reports tire temperature in Fahrenheit and sends 0 while in menus.
  return (value - 32) * (5 / 9);
}

function safePositive(value?: number): number | undefined {
  if (value === undefined || value < 0) {
    return undefined;
  }

  return value;
}

export class ForzaHorizonParser implements TelemetryParser {
  readonly name = "forza-horizon-6";

  canParse(buffer: Buffer): boolean {
    // Current FH6 captures and known FH5 community captures use 323 byte Dash
    // packets for these offsets. Longer packets are accepted so future Horizon
    // revisions can still surface shared early fields.
    return buffer.length >= HORIZON_DASH_PACKET_LENGTH;
  }

  parse(buffer: Buffer, receivedAt = Date.now()): TelemetryFrame {
    const speedMps = readFloat(buffer, OFFSETS.speedMetersPerSecond);
    const isRaceOn = readInt32(buffer, OFFSETS.isRaceOn);
    const powerWatts = readFloat(buffer, OFFSETS.powerWatts);

    return {
      timestamp: receivedAt,
      isRaceOn: isRaceOn === undefined ? undefined : isRaceOn === 1,
      speedKmh: speedMps === undefined ? undefined : Math.max(0, speedMps * 3.6),
      rpm: safePositive(readFloat(buffer, OFFSETS.currentEngineRpm)),
      maxRpm: safePositive(readFloat(buffer, OFFSETS.engineMaxRpm)),
      idleRpm: safePositive(readFloat(buffer, OFFSETS.engineIdleRpm)),
      powerKw: powerWatts === undefined ? undefined : powerWatts / 1000,
      torqueNm: readFloat(buffer, OFFSETS.torqueNm),
      gear: readUInt8(buffer, OFFSETS.gearU8),
      throttle: normalizePedal(readUInt8(buffer, OFFSETS.throttleU8)),
      brake: normalizePedal(readUInt8(buffer, OFFSETS.brakeU8)),
      clutch: normalizePedal(readUInt8(buffer, OFFSETS.clutchU8)),
      handbrake: normalizePedal(readUInt8(buffer, OFFSETS.handbrakeU8)),
      steering: normalizeSteering(readInt8(buffer, OFFSETS.steeringS8)),
      tireTempC: {
        frontLeft: normalizeTireTempC(readFloat(buffer, OFFSETS.tireTempFrontLeftF)),
        frontRight: normalizeTireTempC(readFloat(buffer, OFFSETS.tireTempFrontRightF)),
        rearLeft: normalizeTireTempC(readFloat(buffer, OFFSETS.tireTempRearLeftF)),
        rearRight: normalizeTireTempC(readFloat(buffer, OFFSETS.tireTempRearRightF))
      },
      acceleration: {
        x: readFloat(buffer, OFFSETS.accelerationX),
        y: readFloat(buffer, OFFSETS.accelerationY),
        z: readFloat(buffer, OFFSETS.accelerationZ)
      },
      rawPacketLength: buffer.length
    };
  }
}
