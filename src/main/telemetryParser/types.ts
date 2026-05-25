import type { TelemetryFrame } from "../../shared/telemetryTypes";

export interface TelemetryParser {
  readonly name: string;
  canParse(buffer: Buffer): boolean;
  parse(buffer: Buffer, receivedAt?: number): TelemetryFrame;
}
