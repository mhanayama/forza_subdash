import { useRef } from "react";
import type { TelemetryFrame } from "../../shared/telemetryTypes";

interface PowerPeak {
  rpm: number;
  powerKw: number;
}

interface TorquePeak {
  rpm: number;
  torqueNm: number;
}

interface GearShiftStats {
  powerPeak?: PowerPeak;
  torquePeak?: TorquePeak;
  lastRpm?: number;
  lastPowerKw?: number;
  powerDeltaEma: number;
  updatedAt: number;
}

interface RpmDropRatioStats {
  ratio: number;
  samples: number;
  updatedAt: number;
}

interface PendingShiftSample {
  fromGear: number;
  toGear: number;
  rpmBeforeShift: number;
  startedAt: number;
  afterShiftRpms: number[];
}

interface PowerBucketStats {
  powerKw: number;
  samples: number;
  updatedAt: number;
}

interface PreviousFrameSample {
  gear?: number;
  rpm?: number;
}

interface ShiftAdvisorState {
  lastMaxRpm?: number;
  statsByGear: Record<number, GearShiftStats | undefined>;
  rpmDropRatios: Record<string, RpmDropRatioStats | undefined>;
  powerCurve: Record<number, PowerBucketStats | undefined>;
  pendingShift?: PendingShiftSample;
  previousFrame?: PreviousFrameSample;
}

export interface ShiftAdvisorDebug {
  learnedRpmDropRatio?: number;
  predictedRpmAfterShift?: number;
  currentCurvePowerKw?: number;
  predictedCurvePowerKw?: number;
  shiftReason?: "rpm-drop-power-curve" | "power-peak" | "torque-peak";
}

export interface ShiftAdvisorResult {
  shouldShift: boolean;
  debug: ShiftAdvisorDebug;
}

const MIN_THROTTLE_FOR_SHIFT = 0.65;
const POWER_DROP_RATIO = 0.97;
const TORQUE_DROP_RATIO = 0.9;
const RPM_AFTER_POWER_PEAK_MARGIN = 180;
const RPM_AFTER_TORQUE_PEAK_MARGIN = 450;
const POWER_DELTA_EMA_WEIGHT = 0.2;
const STALE_GEAR_STATS_MS = 3 * 60 * 1000;
const RPM_BUCKET_SIZE = 250;
const RPM_DROP_EMA_WEIGHT = 0.25;
const SHIFT_SETTLE_DELAY_MS = 180;
const SHIFT_SETTLE_WINDOW_MS = 720;
const POWER_ADVANTAGE_RATIO = 1.015;

export function useShiftAdvisor(frame?: TelemetryFrame): ShiftAdvisorResult {
  const stateRef = useRef<ShiftAdvisorState>({
    statsByGear: {},
    rpmDropRatios: {},
    powerCurve: {}
  });
  const now = Date.now();
  const state = stateRef.current;

  resetLearnedDataIfCarChanged(state, frame);
  updateShiftLearning(state, frame, now);
  learnPowerCurve(state, frame, now);
  pruneStaleGearStats(state, now);

  const result = calculateShiftFromRpmDrop(state, frame);
  if (result.shouldShift || result.debug.learnedRpmDropRatio !== undefined) {
    return result;
  }

  return calculateFallbackShiftFromPeaks(state, frame, now);
}

function updateShiftLearning(state: ShiftAdvisorState, frame: TelemetryFrame | undefined, now: number): void {
  if (!frame?.rpm || frame.gear === undefined) {
    return;
  }

  const previous = state.previousFrame;
  if (
    previous?.gear !== undefined &&
    previous.rpm !== undefined &&
    frame.gear === previous.gear + 1 &&
    previous.gear > 0 &&
    previous.rpm > 1200 &&
    frame.rpm < previous.rpm
  ) {
    state.pendingShift = {
      fromGear: previous.gear,
      toGear: frame.gear,
      rpmBeforeShift: previous.rpm,
      startedAt: now,
      afterShiftRpms: []
    };
  }

  collectPendingShiftSample(state, frame, now);
  state.previousFrame = {
    gear: frame.gear,
    rpm: frame.rpm
  };
}

function collectPendingShiftSample(state: ShiftAdvisorState, frame: TelemetryFrame, now: number): void {
  const pending = state.pendingShift;
  if (!pending) {
    return;
  }

  if (frame.gear !== pending.toGear || !frame.rpm) {
    state.pendingShift = undefined;
    return;
  }

  const elapsedMs = now - pending.startedAt;
  if (elapsedMs >= SHIFT_SETTLE_DELAY_MS) {
    pending.afterShiftRpms.push(frame.rpm);
  }

  if (elapsedMs < SHIFT_SETTLE_WINDOW_MS) {
    return;
  }

  const stableRpm = average(pending.afterShiftRpms.slice(-8));
  const ratio = stableRpm === undefined ? undefined : stableRpm / pending.rpmBeforeShift;
  if (ratio !== undefined && ratio > 0.25 && ratio < 0.95) {
    const key = getRpmDropKey(pending.fromGear, pending.toGear);
    const existing = state.rpmDropRatios[key];
    state.rpmDropRatios[key] = {
      ratio: existing ? existing.ratio * (1 - RPM_DROP_EMA_WEIGHT) + ratio * RPM_DROP_EMA_WEIGHT : ratio,
      samples: (existing?.samples ?? 0) + 1,
      updatedAt: now
    };
  }

  state.pendingShift = undefined;
}

function learnPowerCurve(state: ShiftAdvisorState, frame: TelemetryFrame | undefined, now: number): void {
  if (!frame?.rpm || !frame.powerKw || (frame.throttle ?? 0) < MIN_THROTTLE_FOR_SHIFT || frame.powerKw <= 0) {
    return;
  }

  const bucket = getRpmBucket(frame.rpm);
  const existing = state.powerCurve[bucket];
  state.powerCurve[bucket] = {
    // Store the best observed full-throttle power for this RPM bucket.
    powerKw: existing ? Math.max(existing.powerKw, frame.powerKw) : frame.powerKw,
    samples: (existing?.samples ?? 0) + 1,
    updatedAt: now
  };
}

function calculateShiftFromRpmDrop(state: ShiftAdvisorState, frame: TelemetryFrame | undefined): ShiftAdvisorResult {
  const debug: ShiftAdvisorDebug = {};
  if (!frame?.rpm || frame.gear === undefined || frame.gear <= 0 || (frame.throttle ?? 0) < MIN_THROTTLE_FOR_SHIFT) {
    return { shouldShift: false, debug };
  }

  const ratio = state.rpmDropRatios[getRpmDropKey(frame.gear, frame.gear + 1)]?.ratio;
  if (ratio === undefined) {
    return { shouldShift: false, debug };
  }

  const predictedRpmAfterShift = frame.rpm * ratio;
  const currentCurvePowerKw = getPowerAtRpm(state, frame.rpm);
  const predictedCurvePowerKw = getPowerAtRpm(state, predictedRpmAfterShift);

  debug.learnedRpmDropRatio = ratio;
  debug.predictedRpmAfterShift = predictedRpmAfterShift;
  debug.currentCurvePowerKw = currentCurvePowerKw;
  debug.predictedCurvePowerKw = predictedCurvePowerKw;

  const shouldShift =
    currentCurvePowerKw !== undefined &&
    predictedCurvePowerKw !== undefined &&
    predictedCurvePowerKw > currentCurvePowerKw * POWER_ADVANTAGE_RATIO;

  return {
    shouldShift,
    debug: {
      ...debug,
      shiftReason: shouldShift ? "rpm-drop-power-curve" : undefined
    }
  };
}

function calculateFallbackShiftFromPeaks(
  state: ShiftAdvisorState,
  frame: TelemetryFrame | undefined,
  now: number
): ShiftAdvisorResult {
  const debug: ShiftAdvisorDebug = {};
  if (!frame?.rpm || !frame.maxRpm || !frame.powerKw || frame.maxRpm <= 0) {
    return { shouldShift: false, debug };
  }

  const gear = frame.gear;
  const throttle = frame.throttle ?? 0;

  if (gear === undefined || gear <= 0 || throttle < MIN_THROTTLE_FOR_SHIFT) {
    return { shouldShift: false, debug };
  }

  const stats = state.statsByGear[gear] ?? {
    powerDeltaEma: 0,
    updatedAt: now
  };
  state.statsByGear[gear] = stats;
  stats.updatedAt = now;

  const torqueNm = frame.torqueNm;
  const isPulling = frame.powerKw > 0 && (torqueNm ?? 0) > 0;
  if (!isPulling) {
    stats.lastRpm = frame.rpm;
    stats.lastPowerKw = frame.powerKw;
    return { shouldShift: false, debug };
  }

  if (stats.lastPowerKw !== undefined && frame.rpm >= (stats.lastRpm ?? 0)) {
    const powerDelta = frame.powerKw - stats.lastPowerKw;
    stats.powerDeltaEma =
      stats.powerDeltaEma * (1 - POWER_DELTA_EMA_WEIGHT) + powerDelta * POWER_DELTA_EMA_WEIGHT;
  }

  if (!stats.powerPeak || frame.powerKw > stats.powerPeak.powerKw) {
    stats.powerPeak = {
      rpm: frame.rpm,
      powerKw: frame.powerKw
    };
  }

  if (torqueNm !== undefined && (!stats.torquePeak || torqueNm > stats.torquePeak.torqueNm)) {
    stats.torquePeak = {
      rpm: frame.rpm,
      torqueNm
    };
  }

  stats.lastRpm = frame.rpm;
  stats.lastPowerKw = frame.powerKw;

  const hasPassedPowerPeak =
    stats.powerPeak !== undefined && frame.rpm > stats.powerPeak.rpm + RPM_AFTER_POWER_PEAK_MARGIN;
  const powerHasDropped =
    stats.powerPeak !== undefined && frame.powerKw < stats.powerPeak.powerKw * POWER_DROP_RATIO;
  const hasPassedTorquePeak =
    stats.torquePeak !== undefined && frame.rpm > stats.torquePeak.rpm + RPM_AFTER_TORQUE_PEAK_MARGIN;
  const torqueHasDropped =
    stats.torquePeak !== undefined && torqueNm !== undefined && torqueNm < stats.torquePeak.torqueNm * TORQUE_DROP_RATIO;
  const powerIsFlattening = stats.powerDeltaEma <= 0.35;

  const shiftedByPowerPeak = hasPassedPowerPeak && powerHasDropped;
  const shiftedByTorquePeak = hasPassedTorquePeak && torqueHasDropped && powerIsFlattening;

  return {
    shouldShift: shiftedByPowerPeak || shiftedByTorquePeak,
    debug: {
      shiftReason: shiftedByPowerPeak ? "power-peak" : shiftedByTorquePeak ? "torque-peak" : undefined
    }
  };
}

function resetLearnedDataIfCarChanged(state: ShiftAdvisorState, frame: TelemetryFrame | undefined): void {
  if (!frame?.maxRpm || frame.maxRpm <= 0) {
    return;
  }

  if (state.lastMaxRpm !== undefined && Math.abs(state.lastMaxRpm - frame.maxRpm) > 500) {
    state.statsByGear = {};
    state.rpmDropRatios = {};
    state.powerCurve = {};
    state.pendingShift = undefined;
  }

  state.lastMaxRpm = frame.maxRpm;
}

function getPowerAtRpm(state: ShiftAdvisorState, rpm: number): number | undefined {
  const bucket = getRpmBucket(rpm);
  const exact = state.powerCurve[bucket];
  if (exact && exact.samples >= 2) {
    return exact.powerKw;
  }

  const lower = state.powerCurve[bucket - RPM_BUCKET_SIZE];
  const upper = state.powerCurve[bucket + RPM_BUCKET_SIZE];
  if (lower && upper && lower.samples >= 2 && upper.samples >= 2) {
    return (lower.powerKw + upper.powerKw) / 2;
  }

  return undefined;
}

function pruneStaleGearStats(state: ShiftAdvisorState, now: number): void {
  for (const [gear, stats] of Object.entries(state.statsByGear)) {
    if (stats && now - stats.updatedAt > STALE_GEAR_STATS_MS) {
      delete state.statsByGear[Number(gear)];
    }
  }

  for (const [key, stats] of Object.entries(state.rpmDropRatios)) {
    if (stats && now - stats.updatedAt > STALE_GEAR_STATS_MS) {
      delete state.rpmDropRatios[key];
    }
  }

  for (const [bucket, stats] of Object.entries(state.powerCurve)) {
    if (stats && now - stats.updatedAt > STALE_GEAR_STATS_MS) {
      delete state.powerCurve[Number(bucket)];
    }
  }
}

function getRpmDropKey(fromGear: number, toGear: number): string {
  return `${fromGear}->${toGear}`;
}

function getRpmBucket(rpm: number): number {
  return Math.round(rpm / RPM_BUCKET_SIZE) * RPM_BUCKET_SIZE;
}

function average(values: number[]): number | undefined {
  if (values.length === 0) {
    return undefined;
  }

  return values.reduce((sum, value) => sum + value, 0) / values.length;
}
