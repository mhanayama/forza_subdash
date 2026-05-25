import type { TelemetryFrame } from "../../shared/telemetryTypes";

interface GForceMeterProps {
  acceleration?: TelemetryFrame["acceleration"];
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function GForceMeter({ acceleration }: GForceMeterProps): JSX.Element {
  const x = acceleration?.x ?? 0;
  const z = acceleration?.z ?? 0;
  const lateralG = -x / 9.80665;
  const longitudinalG = z / 9.80665;
  const dotX = 50 + clamp(lateralG / 1.5, -1, 1) * 42;
  const dotY = 50 + clamp(longitudinalG / 1.5, -1, 1) * 42;

  return (
    <div className="gForceMeter">
      <div className="gForcePlot">
        <div className="gForceAxis horizontal" />
        <div className="gForceAxis vertical" />
        <div className="gForceDot" style={{ left: `${dotX}%`, top: `${dotY}%` }} />
      </div>
    </div>
  );
}
