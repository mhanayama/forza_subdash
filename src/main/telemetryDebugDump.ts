import { appendFile, mkdir } from "node:fs/promises";
import path from "node:path";
import type { TelemetryFrame } from "../shared/telemetryTypes";

interface DebugSample {
  timestamp: number;
  isoTime: string;
  packetLength: number;
  parsed: TelemetryFrame;
  raw: {
    isRaceOn?: number;
    timestampMs?: number;
    engineMaxRpm?: number;
    engineIdleRpm?: number;
    currentEngineRpm?: number;
    speedMps?: number;
    speedKmh?: number;
    powerWatts?: number;
    torqueNm?: number;
    tireTempF?: Record<string, number | undefined>;
    tireTempC?: Record<string, number | undefined>;
    throttleU8?: number;
    brakeU8?: number;
    clutchU8?: number;
    handbrakeU8?: number;
    gearU8?: number;
    steeringS8?: number;
  };
  rpmCandidates: Array<{ offset: number; value: number }>;
  tailFloatCandidates: Array<{ offset: number; value: number }>;
  tailByteCandidates: Array<{ offset: number; value: number }>;
}

const OFFSETS = {
  isRaceOn: 0,
  timestampMs: 4,
  engineMaxRpm: 8,
  engineIdleRpm: 12,
  currentEngineRpm: 16,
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
  return offset + 4 > buffer.length ? undefined : buffer.readInt32LE(offset);
}

function readUInt32(buffer: Buffer, offset: number): number | undefined {
  return offset + 4 > buffer.length ? undefined : buffer.readUInt32LE(offset);
}

function readUInt8(buffer: Buffer, offset: number): number | undefined {
  return offset + 1 > buffer.length ? undefined : buffer.readUInt8(offset);
}

function readInt8(buffer: Buffer, offset: number): number | undefined {
  return offset + 1 > buffer.length ? undefined : buffer.readInt8(offset);
}

function fahrenheitToCelsius(value?: number): number | undefined {
  if (value === undefined || value <= 1) {
    return undefined;
  }

  return (value - 32) * (5 / 9);
}

function round(value?: number, digits = 3): number | undefined {
  if (value === undefined) {
    return undefined;
  }

  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

function findFloatCandidates(buffer: Buffer, start: number, end: number, min: number, max: number) {
  const candidates: Array<{ offset: number; value: number }> = [];
  const last = Math.min(end, buffer.length - 4);

  for (let offset = start; offset <= last; offset += 4) {
    const value = readFloat(buffer, offset);
    if (value !== undefined && value >= min && value <= max) {
      candidates.push({ offset, value: round(value) ?? value });
    }
  }

  return candidates;
}

function readTailBytes(buffer: Buffer, start: number, end: number) {
  const candidates: Array<{ offset: number; value: number }> = [];
  const last = Math.min(end, buffer.length - 1);

  for (let offset = start; offset <= last; offset += 1) {
    candidates.push({ offset, value: buffer.readUInt8(offset) });
  }

  return candidates;
}

export async function appendTelemetryDebugDump(
  dumpDirectory: string,
  buffer: Buffer,
  frame: TelemetryFrame,
  receivedAt: number
): Promise<void> {
  const directory = path.join(dumpDirectory, "debug");
  await mkdir(directory, { recursive: true });

  const speedMps = readFloat(buffer, OFFSETS.speedMetersPerSecond);
  const tireTempF = {
    frontLeft: readFloat(buffer, OFFSETS.tireTempFrontLeftF),
    frontRight: readFloat(buffer, OFFSETS.tireTempFrontRightF),
    rearLeft: readFloat(buffer, OFFSETS.tireTempRearLeftF),
    rearRight: readFloat(buffer, OFFSETS.tireTempRearRightF)
  };

  const sample: DebugSample = {
    timestamp: receivedAt,
    isoTime: new Date(receivedAt).toISOString(),
    packetLength: buffer.length,
    parsed: frame,
    raw: {
      isRaceOn: readInt32(buffer, OFFSETS.isRaceOn),
      timestampMs: readUInt32(buffer, OFFSETS.timestampMs),
      engineMaxRpm: round(readFloat(buffer, OFFSETS.engineMaxRpm)),
      engineIdleRpm: round(readFloat(buffer, OFFSETS.engineIdleRpm)),
      currentEngineRpm: round(readFloat(buffer, OFFSETS.currentEngineRpm)),
      speedMps: round(speedMps),
      speedKmh: speedMps === undefined ? undefined : round(speedMps * 3.6),
      powerWatts: round(readFloat(buffer, OFFSETS.powerWatts)),
      torqueNm: round(readFloat(buffer, OFFSETS.torqueNm)),
      tireTempF: {
        frontLeft: round(tireTempF.frontLeft),
        frontRight: round(tireTempF.frontRight),
        rearLeft: round(tireTempF.rearLeft),
        rearRight: round(tireTempF.rearRight)
      },
      tireTempC: {
        frontLeft: round(fahrenheitToCelsius(tireTempF.frontLeft)),
        frontRight: round(fahrenheitToCelsius(tireTempF.frontRight)),
        rearLeft: round(fahrenheitToCelsius(tireTempF.rearLeft)),
        rearRight: round(fahrenheitToCelsius(tireTempF.rearRight))
      },
      throttleU8: readUInt8(buffer, OFFSETS.throttleU8),
      brakeU8: readUInt8(buffer, OFFSETS.brakeU8),
      clutchU8: readUInt8(buffer, OFFSETS.clutchU8),
      handbrakeU8: readUInt8(buffer, OFFSETS.handbrakeU8),
      gearU8: readUInt8(buffer, OFFSETS.gearU8),
      steeringS8: readInt8(buffer, OFFSETS.steeringS8)
    },
    rpmCandidates: findFloatCandidates(buffer, 0, 232, 300, 14000),
    tailFloatCandidates: findFloatCandidates(buffer, 232, Math.min(buffer.length, 312), -1000, 20000),
    tailByteCandidates: readTailBytes(buffer, 300, Math.min(buffer.length, 323))
  };

  await appendFile(path.join(directory, "telemetry-debug.jsonl"), `${JSON.stringify(sample)}\n`, "utf-8");
}
