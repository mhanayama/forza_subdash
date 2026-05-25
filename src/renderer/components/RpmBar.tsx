import type { CSSProperties } from "react";

interface RpmBarProps {
  rpm?: number;
  maxRpm?: number;
  idleRpm?: number;
}

export function RpmBar({ rpm, maxRpm, idleRpm }: RpmBarProps): JSX.Element {
  const range = maxRpm && maxRpm > 0 ? maxRpm : 9000;
  const percent = rpm === undefined ? 0 : Math.min(100, Math.max(0, (rpm / range) * 100));
  const idlePercent =
    idleRpm !== undefined && idleRpm > 0 ? Math.min(40, Math.max(8, (idleRpm / range) * 100)) : 10;
  const rpmLabel = rpm === undefined ? "----" : Math.round(rpm).toLocaleString();
  const maxLabel = maxRpm === undefined ? "----" : Math.round(maxRpm).toLocaleString();
  const idleLabel = idleRpm === undefined ? "----" : Math.round(idleRpm).toLocaleString();
  const percentLabel = `${Math.round(percent)}%`;
  const rpmFillStyle = {
    transform: `scaleX(${percent / 100})`,
    "--idle-percent": `${idlePercent}%`
  } as CSSProperties & Record<"--idle-percent", string>;

  return (
    <header className="rpmHeader">
      <div className="rpmLabels">
        <span>RPM {rpmLabel}</span>
        <span>LOAD {percentLabel}</span>
        <span>IDLE {idleLabel}</span>
        <span>MAX {maxLabel}</span>
      </div>
      <div className="rpmTrack">
        <div className="rpmFill" style={rpmFillStyle} />
      </div>
    </header>
  );
}
