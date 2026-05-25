import { useMemo, useRef } from "react";
import type { TelemetryFrame } from "../../shared/telemetryTypes";

interface TireStatusProps {
  temps?: TelemetryFrame["tireTempC"];
  smoothingFactor: number;
}

type TirePosition = "frontLeft" | "frontRight" | "rearLeft" | "rearRight";
type TireTempState = "unknown" | "cold" | "warming" | "optimal" | "hot" | "overheated";

interface SmoothedTireState {
  smoothed?: number;
  state: TireTempState;
}

const HYSTERESIS_C = 2;
const THRESHOLDS = {
  coldToWarming: 60,
  warmingToOptimal: 80,
  optimalToHot: 99,
  hotToOverheated: 109
} as const;

function formatTemp(value?: number): string {
  return value === undefined ? "" : Math.round(value).toString();
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function updateSmoothedState(previous: SmoothedTireState | undefined, rawValue: number | undefined, smoothingFactor: number) {
  if (rawValue === undefined) {
    return {
      smoothed: undefined,
      state: "unknown" as TireTempState
    };
  }

  const alpha = clamp(smoothingFactor, 0.01, 1);
  const smoothed = previous?.smoothed === undefined ? rawValue : previous.smoothed + alpha * (rawValue - previous.smoothed);

  return {
    smoothed,
    state: getNextTemperatureState(previous?.state ?? "unknown", smoothed)
  };
}

function getNextTemperatureState(previous: TireTempState, value: number): TireTempState {
  switch (previous) {
    case "cold":
      return value >= THRESHOLDS.coldToWarming + HYSTERESIS_C ? "warming" : "cold";
    case "warming":
      if (value < THRESHOLDS.coldToWarming - HYSTERESIS_C) {
        return "cold";
      }
      return value >= THRESHOLDS.warmingToOptimal + HYSTERESIS_C ? "optimal" : "warming";
    case "optimal":
      if (value < THRESHOLDS.warmingToOptimal - HYSTERESIS_C) {
        return "warming";
      }
      return value >= THRESHOLDS.optimalToHot + HYSTERESIS_C ? "hot" : "optimal";
    case "hot":
      if (value < THRESHOLDS.optimalToHot - HYSTERESIS_C) {
        return "optimal";
      }
      return value >= THRESHOLDS.hotToOverheated + HYSTERESIS_C ? "overheated" : "hot";
    case "overheated":
      return value < THRESHOLDS.hotToOverheated - HYSTERESIS_C ? "hot" : "overheated";
    case "unknown":
      return getInitialTemperatureState(value);
  }
}

function getInitialTemperatureState(value: number): TireTempState {
  if (value < THRESHOLDS.coldToWarming) {
    return "cold";
  }
  if (value < THRESHOLDS.warmingToOptimal) {
    return "warming";
  }
  if (value < THRESHOLDS.optimalToHot) {
    return "optimal";
  }
  if (value < THRESHOLDS.hotToOverheated) {
    return "hot";
  }
  return "overheated";
}

function TireCell({ label, value, state }: { label: string; value?: number; state: TireTempState }): JSX.Element {
  return (
    <div className={`tireCell ${state}`}>
      <span>{label}</span>
      <strong>{formatTemp(value)}</strong>
    </div>
  );
}

export function TireStatus({ temps, smoothingFactor }: TireStatusProps): JSX.Element {
  const stateRef = useRef<Record<TirePosition, SmoothedTireState>>({
    frontLeft: { state: "unknown" },
    frontRight: { state: "unknown" },
    rearLeft: { state: "unknown" },
    rearRight: { state: "unknown" }
  });

  const display = useMemo(() => {
    const current = stateRef.current;
    current.frontLeft = updateSmoothedState(current.frontLeft, temps?.frontLeft, smoothingFactor);
    current.frontRight = updateSmoothedState(current.frontRight, temps?.frontRight, smoothingFactor);
    current.rearLeft = updateSmoothedState(current.rearLeft, temps?.rearLeft, smoothingFactor);
    current.rearRight = updateSmoothedState(current.rearRight, temps?.rearRight, smoothingFactor);
    return current;
  }, [smoothingFactor, temps?.frontLeft, temps?.frontRight, temps?.rearLeft, temps?.rearRight]);

  return (
    <div className="tireStatus">
      <div className="tireStatusTitle">TIRES C</div>
      <div className="tireGrid">
        <TireCell label="FL" value={display.frontLeft.smoothed} state={display.frontLeft.state} />
        <TireCell label="FR" value={display.frontRight.smoothed} state={display.frontRight.state} />
        <TireCell label="RL" value={display.rearLeft.smoothed} state={display.rearLeft.state} />
        <TireCell label="RR" value={display.rearRight.smoothed} state={display.rearRight.state} />
      </div>
    </div>
  );
}
