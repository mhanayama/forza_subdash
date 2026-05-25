interface GearDisplayProps {
  gear?: number;
}

function formatGear(gear?: number): string {
  if (gear === undefined) {
    return "-";
  }

  if (gear === 0) {
    return "R";
  }

  return String(gear);
}

export function GearDisplay({ gear }: GearDisplayProps): JSX.Element {
  return (
    <div className="gearDisplay">
      <div className="gearLabel">GEAR</div>
      <div className="gearValue">{formatGear(gear)}</div>
    </div>
  );
}
