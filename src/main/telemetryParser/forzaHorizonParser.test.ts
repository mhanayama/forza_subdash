import { describe, expect, it } from "vitest";
import { ForzaHorizonParser } from "./forzaHorizonParser";

const OFFSETS = {
  isRaceOn: 0,
  engineMaxRpm: 8,
  engineIdleRpm: 12,
  currentEngineRpm: 16,
  accelerationX: 20,
  accelerationY: 24,
  accelerationZ: 28,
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

function buildPacket(length = 323): Buffer {
  const buffer = Buffer.alloc(length);
  buffer.writeInt32LE(1, OFFSETS.isRaceOn);
  buffer.writeFloatLE(8000, OFFSETS.engineMaxRpm);
  buffer.writeFloatLE(900, OFFSETS.engineIdleRpm);
  buffer.writeFloatLE(4200, OFFSETS.currentEngineRpm);
  buffer.writeFloatLE(1.5, OFFSETS.accelerationX);
  buffer.writeFloatLE(-0.25, OFFSETS.accelerationY);
  buffer.writeFloatLE(0.75, OFFSETS.accelerationZ);
  buffer.writeFloatLE(50, OFFSETS.speedMetersPerSecond);
  buffer.writeFloatLE(250000, OFFSETS.powerWatts);
  buffer.writeFloatLE(480, OFFSETS.torqueNm);
  buffer.writeFloatLE(212, OFFSETS.tireTempFrontLeftF);
  buffer.writeFloatLE(221, OFFSETS.tireTempFrontRightF);
  buffer.writeFloatLE(230, OFFSETS.tireTempRearLeftF);
  buffer.writeFloatLE(239, OFFSETS.tireTempRearRightF);
  buffer.writeUInt8(255, OFFSETS.throttleU8);
  buffer.writeUInt8(128, OFFSETS.brakeU8);
  buffer.writeUInt8(0, OFFSETS.clutchU8);
  buffer.writeUInt8(64, OFFSETS.handbrakeU8);
  buffer.writeUInt8(4, OFFSETS.gearU8);
  buffer.writeInt8(-64, OFFSETS.steeringS8);
  return buffer;
}

describe("ForzaHorizonParser", () => {
  it("does not accept short packets", () => {
    const parser = new ForzaHorizonParser();
    const packet = Buffer.alloc(64);

    expect(parser.canParse(packet)).toBe(false);
    expect(() => parser.parse(packet)).not.toThrow();
    expect(parser.parse(packet).rawPacketLength).toBe(64);
  });

  it("parses and normalizes Horizon Dash length packets", () => {
    const parser = new ForzaHorizonParser();
    const frame = parser.parse(buildPacket(), 1234);

    expect(parser.canParse(buildPacket())).toBe(true);
    expect(frame.timestamp).toBe(1234);
    expect(frame.isRaceOn).toBe(true);
    expect(frame.speedKmh).toBe(180);
    expect(frame.rpm).toBe(4200);
    expect(frame.maxRpm).toBe(8000);
    expect(frame.idleRpm).toBe(900);
    expect(frame.powerKw).toBe(250);
    expect(frame.torqueNm).toBe(480);
    expect(frame.gear).toBe(4);
    expect(frame.throttle).toBe(1);
    expect(frame.brake).toBeCloseTo(128 / 255);
    expect(frame.clutch).toBe(0);
    expect(frame.handbrake).toBeCloseTo(64 / 255);
    expect(frame.steering).toBeCloseTo(-64 / 127);
    expect(frame.tireTempC?.frontLeft).toBe(100);
    expect(frame.acceleration?.x).toBe(1.5);
  });

  it("accepts longer packets without breaking normalized value ranges", () => {
    const parser = new ForzaHorizonParser();
    const frame = parser.parse(buildPacket(340));

    expect(parser.canParse(buildPacket(340))).toBe(true);
    expect(frame.rawPacketLength).toBe(340);
    expect(frame.throttle).toBeGreaterThanOrEqual(0);
    expect(frame.throttle).toBeLessThanOrEqual(1);
    expect(frame.brake).toBeGreaterThanOrEqual(0);
    expect(frame.brake).toBeLessThanOrEqual(1);
    expect(frame.steering).toBeGreaterThanOrEqual(-1);
    expect(frame.steering).toBeLessThanOrEqual(1);
  });

  it("does not turn missing tire temperatures into negative Celsius", () => {
    const parser = new ForzaHorizonParser();
    const packet = buildPacket();
    packet.writeFloatLE(0, OFFSETS.tireTempFrontLeftF);

    const frame = parser.parse(packet);

    expect(frame.tireTempC?.frontLeft).toBeUndefined();
    expect(frame.tireTempC?.frontRight).toBe(105);
  });

  it("keeps signed power and torque values", () => {
    const parser = new ForzaHorizonParser();
    const packet = buildPacket();
    packet.writeFloatLE(-40000, OFFSETS.powerWatts);
    packet.writeFloatLE(-54, OFFSETS.torqueNm);

    const frame = parser.parse(packet);

    expect(frame.powerKw).toBe(-40);
    expect(frame.torqueNm).toBe(-54);
  });
});
