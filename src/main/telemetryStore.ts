import { EventEmitter } from "node:events";
import type { TelemetryDebugState, TelemetryFrame } from "../shared/telemetryTypes";

export class TelemetryStore extends EventEmitter {
  private latestFrame?: TelemetryFrame;
  private debugState: TelemetryDebugState;

  constructor(parserName: string, udpPort: number, rawPacketLogging: boolean, debugTelemetryLogging = false) {
    super();
    this.debugState = {
      packetCount: 0,
      parserName,
      parseErrorCount: 0,
      unknownPacketCount: 0,
      udpPort,
      rawPacketLogging,
      debugTelemetryLogging
    };
  }

  recordPacket(length: number, receivedAt: number): void {
    this.debugState = {
      ...this.debugState,
      packetCount: this.debugState.packetCount + 1,
      lastReceivedAt: receivedAt,
      lastPacketLength: length
    };
    this.emit("debug", this.getDebugState());
  }

  recordFrame(frame: TelemetryFrame): void {
    this.latestFrame = frame;
    this.emit("frame", frame);
  }

  recordParseError(): void {
    this.debugState = {
      ...this.debugState,
      parseErrorCount: this.debugState.parseErrorCount + 1
    };
    this.emit("debug", this.getDebugState());
  }

  recordUnknownPacket(): void {
    this.debugState = {
      ...this.debugState,
      unknownPacketCount: this.debugState.unknownPacketCount + 1
    };
    this.emit("debug", this.getDebugState());
  }

  getLatestFrame(): TelemetryFrame | undefined {
    return this.latestFrame;
  }

  getDebugState(): TelemetryDebugState {
    return { ...this.debugState };
  }
}
