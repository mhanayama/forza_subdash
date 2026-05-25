interface PowerTorqueProps {
  powerKw?: number;
  torqueNm?: number;
}

function formatValue(value?: number): string {
  return value === undefined ? "" : Math.round(value).toLocaleString();
}

export function PowerTorque({ powerKw, torqueNm }: PowerTorqueProps): JSX.Element {
  return (
    <div className="powerTorque">
      <div>
        <span>PWR</span>
        <strong>{formatValue(powerKw)}</strong>
        <small>kW</small>
      </div>
      <div>
        <span>TRQ</span>
        <strong>{formatValue(torqueNm)}</strong>
        <small>Nm</small>
      </div>
    </div>
  );
}
