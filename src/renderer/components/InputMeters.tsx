interface InputMetersProps {
  throttle?: number;
  brake?: number;
  handbrake?: number;
  steering?: number;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function percent(value?: number): number {
  return Math.round(clamp(value ?? 0, 0, 1) * 100);
}

function PedalMeter({ label, value, className }: { label: string; value?: number; className: string }): JSX.Element {
  const width = percent(value);

  return (
    <div className="inputMeter">
      <div className="inputMeterLabel">
        <span>{label}</span>
        <strong>{width}%</strong>
      </div>
      <div className="inputTrack">
        <div className={`inputFill ${className}`} style={{ width: `${width}%` }} />
      </div>
    </div>
  );
}

function HandbrakeIndicator({ value }: { value?: number }): JSX.Element {
  const active = (value ?? 0) > 0.5;

  return (
    <div className={`handbrakeIndicator ${active ? "active" : ""}`}>
      <span>H-BRK</span>
      <strong>{active ? "ON" : "OFF"}</strong>
    </div>
  );
}

function SteeringMeter({ value }: { value?: number }): JSX.Element {
  const steering = clamp(value ?? 0, -1, 1);
  const width = Math.abs(steering) * 50;
  const style = steering >= 0 ? { left: "50%", width: `${width}%` } : { right: "50%", width: `${width}%` };

  return (
    <div className="inputMeter">
      <div className="inputMeterLabel">
        <span>STEER</span>
        <strong>{Math.round(steering * 100)}%</strong>
      </div>
      <div className="steerTrack">
        <div className="steerCenter" />
        <div className="steerFill" style={style} />
      </div>
    </div>
  );
}

export function InputMeters({ throttle, brake, handbrake, steering }: InputMetersProps): JSX.Element {
  return (
    <div className="inputMeters">
      <div className="inputBars">
        <PedalMeter label="ACCEL" value={throttle} className="throttle" />
        <PedalMeter label="BRAKE" value={brake} className="brake" />
        <SteeringMeter value={steering} />
      </div>
      <HandbrakeIndicator value={handbrake} />
    </div>
  );
}
