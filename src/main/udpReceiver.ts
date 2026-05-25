import dgram from "node:dgram";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import type { TelemetryParser } from "./telemetryParser";
import type { TelemetryStore } from "./telemetryStore";
import { appendTelemetryDebugDump } from "./telemetryDebugDump";

export interface UdpReceiverOptions {
  port: number;
  parser: TelemetryParser;
  store: TelemetryStore;
  dumpDirectory: string;
  rawPacketLogging: boolean;
  debugTelemetryLogging: boolean;
  debugTelemetrySampleEvery: number;
}

export class UdpReceiver {
  private socket?: dgram.Socket;
  private debugPacketCounter = 0;

  constructor(private readonly options: UdpReceiverOptions) {}

  start(): void {
    if (this.socket) {
      return;
    }

    this.socket = dgram.createSocket("udp4");
    this.socket.on("message", (message) => void this.handlePacket(message));
    this.socket.on("error", (error) => {
      console.error("[udp] socket error", error);
      this.options.store.recordParseError();
    });
    this.socket.bind(this.options.port, () => {
      console.log(`[udp] listening on 0.0.0.0:${this.options.port}`);
    });
  }

  stop(): void {
    if (!this.socket) {
      return;
    }

    this.socket.close();
    this.socket = undefined;
  }

  private async handlePacket(message: Buffer): Promise<void> {
    const receivedAt = Date.now();
    console.log(`[udp] ${new Date(receivedAt).toISOString()} length=${message.length}`);
    this.options.store.recordPacket(message.length, receivedAt);

    if (this.options.rawPacketLogging) {
      await this.savePacket("raw", message, receivedAt);
    }

    if (!this.options.parser.canParse(message)) {
      console.warn(`[udp] unknown packet length=${message.length}`);
      this.options.store.recordUnknownPacket();
      await this.savePacket("unknown", message, receivedAt);
      return;
    }

    try {
      const frame = this.options.parser.parse(message, receivedAt);
      this.options.store.recordFrame(frame);
      await this.saveDebugTelemetry(message, frame, receivedAt);
    } catch (error) {
      console.error("[udp] parse failed", error);
      this.options.store.recordParseError();
      await this.savePacket("parse-error", message, receivedAt);
    }
  }

  private async saveDebugTelemetry(message: Buffer, frame: ReturnType<TelemetryParser["parse"]>, receivedAt: number) {
    if (!this.options.debugTelemetryLogging) {
      return;
    }

    this.debugPacketCounter += 1;
    const sampleEvery = Math.max(1, this.options.debugTelemetrySampleEvery);
    if (this.debugPacketCounter % sampleEvery !== 0) {
      return;
    }

    await appendTelemetryDebugDump(this.options.dumpDirectory, message, frame, receivedAt);
  }

  private async savePacket(kind: string, message: Buffer, receivedAt: number): Promise<void> {
    const directory = path.join(this.options.dumpDirectory, kind);
    await mkdir(directory, { recursive: true });
    const filename = `${receivedAt}-${message.length}.bin`;
    await writeFile(path.join(directory, filename), message);
  }
}
