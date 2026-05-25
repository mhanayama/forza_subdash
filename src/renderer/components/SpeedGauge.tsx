interface SpeedGaugeProps {
  speedKmh?: number;
}

export function SpeedGauge({ speedKmh }: SpeedGaugeProps): JSX.Element {
  const speed = speedKmh === undefined ? "---" : Math.round(speedKmh).toString().padStart(3, "0");

  return (
    <div className="speedGauge">
      <div className="speedValue">{speed}</div>
      <div className="speedUnit">km/h</div>
    </div>
  );
}
