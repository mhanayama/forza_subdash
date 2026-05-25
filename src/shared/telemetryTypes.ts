export interface TelemetryFrame {
  timestamp: number;
  isRaceOn?: boolean;
  speedKmh?: number;
  rpm?: number;
  maxRpm?: number;
  idleRpm?: number;
  powerKw?: number;
  torqueNm?: number;
  gear?: number;
  throttle?: number;
  brake?: number;
  clutch?: number;
  handbrake?: number;
  steering?: number;
  tireTempC?: {
    frontLeft?: number;
    frontRight?: number;
    rearLeft?: number;
    rearRight?: number;
  };
  acceleration?: {
    x?: number;
    y?: number;
    z?: number;
  };
  rawPacketLength: number;
}

export interface TelemetryDebugState {
  packetCount: number;
  lastReceivedAt?: number;
  lastPacketLength?: number;
  parserName: string;
  parseErrorCount: number;
  unknownPacketCount: number;
  udpPort: number;
  rawPacketLogging: boolean;
  debugTelemetryLogging?: boolean;
}
