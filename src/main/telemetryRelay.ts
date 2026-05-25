import http, { type Server, type ServerResponse } from "node:http";
import type { AppConfig } from "../shared/appConfig";
import type { TelemetryFrame } from "../shared/telemetryTypes";
import type { TelemetryStore } from "./telemetryStore";

type RelayConfig = AppConfig["telemetryRelay"];

export class TelemetryRelay {
  private server?: Server;
  private clients = new Set<ServerResponse>();

  constructor(
    private readonly store: TelemetryStore,
    private readonly config: RelayConfig
  ) {}

  start(): void {
    if (this.server) {
      return;
    }

    this.server = http.createServer((request, response) => {
      const url = new URL(request.url ?? "/", `http://${request.headers.host ?? "localhost"}`);

      if (url.pathname === "/" || url.pathname === "/history") {
        this.handleHistoryPage(response);
        return;
      }

      if (url.pathname === "/health") {
        response.writeHead(200, { "access-control-allow-origin": "*", "content-type": "application/json" });
        response.end(JSON.stringify({ ok: true }));
        return;
      }

      if (url.pathname === "/config") {
        response.writeHead(200, { "access-control-allow-origin": "*", "content-type": "application/json" });
        response.end(JSON.stringify({ historySeconds: this.config.historySeconds }));
        return;
      }

      if (url.pathname === "/telemetry") {
        this.handleTelemetryStream(response);
        request.on("close", () => {
          this.clients.delete(response);
        });
        return;
      }

      response.writeHead(404);
      response.end("Not found");
    });

    this.store.on("frame", (frame: TelemetryFrame) => this.broadcastFrame(frame));
    this.server.listen(this.config.port, this.config.host, () => {
      console.log(
        `[relay] history viewer on http://${this.config.host}:${this.config.port}/history ` +
          `(use this PC's LAN IP from another device)`
      );
    });
  }

  stop(): void {
    for (const client of this.clients) {
      client.end();
    }
    this.clients.clear();
    this.server?.close();
    this.server = undefined;
  }

  private handleHistoryPage(response: ServerResponse): void {
    response.writeHead(200, {
      "cache-control": "no-cache",
      "content-type": "text/html; charset=utf-8"
    });
    response.end(createHistoryHtml(this.config.historySeconds));
  }

  private handleTelemetryStream(response: ServerResponse): void {
    response.writeHead(200, {
      "access-control-allow-origin": "*",
      "cache-control": "no-cache",
      connection: "keep-alive",
      "content-type": "text/event-stream"
    });
    response.write(": connected\n\n");
    this.clients.add(response);

    const latest = this.store.getLatestFrame();
    if (latest) {
      response.write(`event: telemetry\ndata: ${JSON.stringify(latest)}\n\n`);
    }
  }

  private broadcastFrame(frame: TelemetryFrame): void {
    const payload = `event: telemetry\ndata: ${JSON.stringify(frame)}\n\n`;
    for (const client of this.clients) {
      client.write(payload);
    }
  }
}

function createHistoryHtml(historySeconds: number): string {
      const escapedHistorySeconds = Number.isFinite(historySeconds) ? Math.max(10, Math.min(600, historySeconds)) : 30;

  return `<!doctype html>
<html lang="ja">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Forza Telemetry History</title>
    <style>
      :root {
        color: #f4f7fb;
        background: #05070a;
        font-family: "Segoe UI", Roboto, Arial, sans-serif;
      }
      * { box-sizing: border-box; }
      body {
        margin: 0;
        min-height: 100vh;
        background: #05070a;
        overflow: hidden;
      }
      header {
        display: flex;
        align-items: baseline;
        justify-content: space-between;
        gap: 20px;
        padding: 16px 20px 10px;
        border-bottom: 1px solid #17202c;
      }
      h1 {
        margin: 0;
        font-size: 22px;
        letter-spacing: 0;
      }
      .status {
        color: #94a3b8;
        font-size: 14px;
        font-weight: 800;
        font-variant-numeric: tabular-nums;
      }
      .grid {
        display: grid;
        grid-template-rows: minmax(0, 1fr);
        gap: 10px;
        width: 100vw;
        height: calc(100vh - 58px);
        overflow-x: hidden;
        overflow-y: hidden;
        padding: 10px;
      }
      .panel {
        min-width: 0;
        min-height: 0;
        display: grid;
        grid-template-rows: auto minmax(0, 1fr);
        border: 1px solid #1f2b3a;
        border-radius: 6px;
        background: #0b1118;
        overflow: hidden;
      }
      .panelTitle {
        display: grid;
        grid-template-rows: auto auto;
        gap: 4px;
        padding: 10px 10px 0;
        color: #cbd5e1;
        font-size: 13px;
        font-weight: 900;
      }
      .title {
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .value {
        color: #f8fafc;
        font-size: 11px;
        font-variant-numeric: tabular-nums;
        line-height: 1.15;
        min-height: 13px;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .plotArea {
        min-height: 0;
        min-width: 0;
        overflow: hidden;
      }
      canvas {
        display: block;
        width: 100%;
        height: 100%;
        min-height: 0;
        min-width: 0;
      }
      @media (max-width: 900px) {
        .grid {
          height: calc(100vh - 58px);
        }
        canvas {
          height: 100%;
        }
      }
    </style>
  </head>
  <body>
    <header>
      <h1>Forza Telemetry History</h1>
      <div class="status" id="status">connecting...</div>
    </header>
    <main class="grid" id="grid"></main>
    <script>
      const HISTORY_MS = ${escapedHistorySeconds} * 1000;
      const SAMPLE_INTERVAL_MS = 100;
      const MAX_POINTS = Math.ceil(HISTORY_MS / SAMPLE_INTERVAL_MS) + 2;
      const NEUTRAL_AFTER_MS = 500;
      const MIN_THROTTLE_FOR_SHIFT = 0.65;
      const POWER_DROP_RATIO = 0.97;
      const TORQUE_DROP_RATIO = 0.9;
      const RPM_AFTER_POWER_PEAK_MARGIN = 180;
      const RPM_AFTER_TORQUE_PEAK_MARGIN = 450;
      const POWER_DELTA_EMA_WEIGHT = 0.2;
      const STALE_GEAR_STATS_MS = 3 * 60 * 1000;
      const RPM_BUCKET_SIZE = 250;
      const RPM_DROP_EMA_WEIGHT = 0.25;
      const SHIFT_SETTLE_DELAY_MS = 180;
      const SHIFT_SETTLE_WINDOW_MS = 720;
      const POWER_ADVANTAGE_RATIO = 1.015;
      const frames = [];
      const shiftState = {
        statsByGear: {},
        rpmDropRatios: {},
        powerCurve: {}
      };
      let receivedPackets = 0;
      let lastTelemetryAt = 0;
      let latestTelemetryFrame;
      let shiftMarkerUntil = 0;
      const statusEl = document.getElementById("status");
      const grid = document.getElementById("grid");
      const headerEl = document.querySelector("header");
      const charts = [
        { title: "Speed", unit: "km/h", min: 0, max: 360, series: [{ label: "speed", color: "#38bdf8", get: f => f.speedKmh }] },
        { title: "RPM", unit: "rpm", min: 0, dynamicMax: true, shiftMarkers: true, series: [{ label: "rpm", color: "#facc15", get: f => f.rpm }] },
        { title: "Gear", unit: "", min: 0, max: 10, series: [{ label: "gear", color: "#f8fafc", get: f => f.gear }] },
        { title: "Accel", unit: "%", min: 0, max: 100, series: [{ label: "accel", color: "#22c55e", get: f => pct(f.throttle) }] },
        { title: "Brake", unit: "%", min: 0, max: 100, series: [{ label: "brake", color: "#ef4444", get: f => pct(f.brake) }] },
        { title: "H-Brake", unit: "%", min: 0, max: 100, series: [{ label: "hand", color: "#f97316", get: f => pct(f.handbrake) }] },
        { title: "Steering", unit: "%", min: -100, max: 100, series: [{ label: "steer", color: "#e5e7eb", get: f => signedPct(f.steering) }] },
        { title: "Power", unit: "kW", dynamicMin: true, dynamicMax: true, series: [{ label: "power", color: "#a78bfa", get: f => f.powerKw }] },
        { title: "Torque", unit: "Nm", dynamicMin: true, dynamicMax: true, series: [{ label: "torque", color: "#fb7185", get: f => f.torqueNm }] },
        { title: "Tire FL", unit: "C", min: 40, max: 130, series: [{ label: "FL", color: "#60a5fa", get: f => f.tireTempC?.frontLeft }] },
        { title: "Tire FR", unit: "C", min: 40, max: 130, series: [{ label: "FR", color: "#34d399", get: f => f.tireTempC?.frontRight }] },
        { title: "Tire RL", unit: "C", min: 40, max: 130, series: [{ label: "RL", color: "#facc15", get: f => f.tireTempC?.rearLeft }] },
        { title: "Tire RR", unit: "C", min: 40, max: 130, series: [{ label: "RR", color: "#fb7185", get: f => f.tireTempC?.rearRight }] },
        { title: "G Lat", unit: "g", min: -2, max: 2, series: [{ label: "lat", color: "#38bdf8", get: f => f.acceleration?.x === undefined ? undefined : -f.acceleration.x / 9.80665 }] },
        { title: "G Long", unit: "g", min: -2, max: 2, series: [{ label: "long", color: "#f97316", get: f => f.acceleration?.z === undefined ? undefined : f.acceleration.z / 9.80665 }] }
      ];

      const panels = charts.map(chart => {
        const panel = document.createElement("section");
        panel.className = "panel";
        panel.innerHTML = '<div class="panelTitle"><span class="title">' + chart.title + '</span><span class="value"></span></div><div class="plotArea"><canvas></canvas></div>';
        grid.appendChild(panel);
        return {
          chart,
          canvas: panel.querySelector("canvas"),
          plotArea: panel.querySelector(".plotArea"),
          value: panel.querySelector(".value")
        };
      });

      function layoutPanels() {
        const gridStyle = window.getComputedStyle(grid);
        const gap = Number.parseFloat(gridStyle.columnGap) || 0;
        const paddingLeft = Number.parseFloat(gridStyle.paddingLeft) || 0;
        const paddingRight = Number.parseFloat(gridStyle.paddingRight) || 0;
        const paddingTop = Number.parseFloat(gridStyle.paddingTop) || 0;
        const paddingBottom = Number.parseFloat(gridStyle.paddingBottom) || 0;
        const headerHeight = headerEl?.getBoundingClientRect().height ?? 0;
        const gridHeight = Math.max(120, Math.floor(window.innerHeight - headerHeight));
        grid.style.height = gridHeight + "px";
        const availableWidth =
          window.innerWidth - paddingLeft - paddingRight - gap * Math.max(0, charts.length - 1);
        const availableHeight = gridHeight - paddingTop - paddingBottom;
        const panelWidth = Math.max(1, Math.floor(availableWidth / charts.length));
        grid.style.gridTemplateColumns = "repeat(" + charts.length + ", " + panelWidth + "px)";
        grid.style.gridTemplateRows = Math.max(1, Math.floor(availableHeight)) + "px";
      }

      function pct(value) {
        return value === undefined ? undefined : value * 100;
      }

      function signedPct(value) {
        return value === undefined ? undefined : value * 100;
      }

      function pushFrame(frame) {
        frames.push(frame);
        const cutoff = Date.now() - HISTORY_MS;
        while (frames.length > 0 && frames[0].timestamp < cutoff) frames.shift();
        while (frames.length > MAX_POINTS) frames.shift();
      }

      function pushTelemetryFrame(frame) {
        const receivedAt = Date.now();
        receivedPackets += 1;
        lastTelemetryAt = receivedAt;
        const normalizedFrame = {
          ...frame,
          telemetryTimestamp: frame.timestamp,
          timestamp: receivedAt,
          synthetic: false
        };
        normalizedFrame.shouldShift = calculateShiftAdvisor(normalizedFrame, receivedAt);
        if (normalizedFrame.shouldShift) {
          shiftMarkerUntil = receivedAt + 250;
        }
        latestTelemetryFrame = normalizedFrame;
      }

      function sampleHistoryFrame(timestamp) {
        if (!lastTelemetryAt || !latestTelemetryFrame) {
          return undefined;
        }

        if (timestamp - lastTelemetryAt > NEUTRAL_AFTER_MS) {
          return buildNeutralFrame(timestamp);
        }

        return {
          ...latestTelemetryFrame,
          timestamp,
          shouldShift: latestTelemetryFrame.shouldShift || timestamp <= shiftMarkerUntil
        };
      }

      function buildNeutralFrame(timestamp) {
        return {
          timestamp,
          synthetic: true,
          shouldShift: false,
          isRaceOn: false,
          speedKmh: 0,
          rpm: 0,
          maxRpm: 0,
          idleRpm: 0,
          powerKw: 0,
          torqueNm: 0,
          gear: 0,
          throttle: 0,
          brake: 0,
          clutch: 0,
          handbrake: 0,
          steering: 0,
          tireTempC: {},
          acceleration: { x: 0, y: 0, z: 0 },
          rawPacketLength: 0
        };
      }

      function drawPanel(panel) {
        const canvas = panel.canvas;
        const rect = panel.plotArea.getBoundingClientRect();
        const dpr = window.devicePixelRatio || 1;
        canvas.style.width = rect.width + "px";
        canvas.style.height = rect.height + "px";
        canvas.width = Math.max(1, Math.floor(rect.width * dpr));
        canvas.height = Math.max(1, Math.floor(rect.height * dpr));
        const ctx = canvas.getContext("2d");
        ctx.scale(dpr, dpr);
        drawChart(ctx, rect.width, rect.height, panel.chart, panel.value);
      }

      function drawChart(ctx, width, height, chart, valueEl) {
        ctx.clearRect(0, 0, width, height);
        const pad = { left: 42, right: 12, top: 12, bottom: 24 };
        const plotW = width - pad.left - pad.right;
        const plotH = height - pad.top - pad.bottom;
        const now = Date.now();
        const values = [];
        for (const frame of frames) {
          for (const series of chart.series) {
            const value = series.get(frame);
            if (Number.isFinite(value)) values.push(value);
          }
        }
        let min = chart.min ?? Math.min(...values, 0);
        let max = chart.dynamicMax ? Math.max(...values, chart.max ?? 1) : chart.max ?? Math.max(...values, 1);
        if (chart.dynamicMin) min = Math.min(...values, min);
        if (!Number.isFinite(min)) min = 0;
        if (!Number.isFinite(max)) max = 1;
        if (max - min < 1) max = min + 1;

        ctx.strokeStyle = "#1f2b3a";
        ctx.lineWidth = 1;
        for (let i = 0; i <= 4; i += 1) {
          const x = pad.left + (plotW * i) / 4;
          ctx.beginPath();
          ctx.moveTo(x, pad.top);
          ctx.lineTo(x, height - pad.bottom);
          ctx.stroke();
        }
        ctx.strokeStyle = "#334155";
        ctx.strokeRect(pad.left, pad.top, plotW, plotH);

        ctx.fillStyle = "#64748b";
        ctx.font = "11px Segoe UI";
        ctx.textAlign = "right";
        ctx.fillText(formatAxis(max), width - pad.right, height - 8);
        ctx.textAlign = "left";
        ctx.fillText(formatAxis(min), pad.left, height - 8);
        ctx.textAlign = "right";
        ctx.fillText("0s", pad.left - 6, pad.top + 10);
        ctx.fillText("-" + Math.round(HISTORY_MS / 1000) + "s", pad.left - 6, pad.top + plotH);

        const orderedFrames = frames.slice().reverse();
        ctx.save();
        ctx.beginPath();
        ctx.rect(pad.left, pad.top, plotW, plotH);
        ctx.clip();
        if (chart.shiftMarkers) {
          drawShiftMarkers(ctx, pad, plotW, plotH, now);
        }
        for (const series of chart.series) {
          ctx.strokeStyle = series.color;
          ctx.lineWidth = 2;
          ctx.lineJoin = "round";
          ctx.lineCap = "round";
          ctx.beginPath();
          const points = [];
          for (const frame of orderedFrames) {
            const value = series.get(frame);
            if (!Number.isFinite(value)) continue;
            const x = pad.left + ((value - min) / (max - min)) * plotW;
            const y = pad.top + ((now - frame.timestamp) / HISTORY_MS) * plotH;
            if (y < pad.top - 2 || y > pad.top + plotH + 2) continue;
            points.push({ x, y: clamp(y, pad.top, pad.top + plotH) });
          }
          if (points.length === 0) {
            continue;
          }

          const newest = points[0];
          const oldest = points[points.length - 1];
          ctx.moveTo(newest.x, pad.top);
          ctx.lineTo(newest.x, newest.y);
          for (const point of points) {
            ctx.lineTo(point.x, point.y);
          }
          ctx.lineTo(oldest.x, pad.top + plotH);
          ctx.stroke();
        }
        ctx.restore();

        const latest = frames[frames.length - 1];
        if (!latest) {
          valueEl.textContent = "--";
          return;
        }
        valueEl.textContent = chart.series
          .map(series => {
            const value = series.get(latest);
            return series.label + " " + (Number.isFinite(value) ? formatValue(value) : "--");
          })
          .join("   ");
      }

      function drawShiftMarkers(ctx, pad, plotW, plotH, now) {
        ctx.fillStyle = "rgba(239, 68, 68, 0.95)";
        for (const frame of frames) {
          if (!frame.shouldShift) continue;
          const y = pad.top + ((now - frame.timestamp) / HISTORY_MS) * plotH;
          if (y < pad.top || y > pad.top + plotH) continue;
          ctx.fillRect(pad.left, y - 2, plotW, 4);
        }
      }

      function calculateShiftAdvisor(frame, now) {
        resetShiftLearnedDataIfCarChanged(frame);
        updateShiftLearning(frame, now);
        learnPowerCurve(frame, now);
        pruneStaleShiftStats(now);

        const rpmDropResult = calculateShiftFromRpmDrop(frame);
        if (rpmDropResult.shouldShift || rpmDropResult.learnedRatio !== undefined) {
          return rpmDropResult.shouldShift;
        }

        return calculateFallbackShiftFromPeaks(frame, now);
      }

      function updateShiftLearning(frame, now) {
        if (!frame.rpm || frame.gear === undefined) return;

        const previous = shiftState.previousFrame;
        if (
          previous?.gear !== undefined &&
          previous.rpm !== undefined &&
          frame.gear === previous.gear + 1 &&
          previous.gear > 0 &&
          previous.rpm > 1200 &&
          frame.rpm < previous.rpm
        ) {
          shiftState.pendingShift = {
            fromGear: previous.gear,
            toGear: frame.gear,
            rpmBeforeShift: previous.rpm,
            startedAt: now,
            afterShiftRpms: []
          };
        }

        collectPendingShiftSample(frame, now);
        shiftState.previousFrame = {
          gear: frame.gear,
          rpm: frame.rpm
        };
      }

      function collectPendingShiftSample(frame, now) {
        const pending = shiftState.pendingShift;
        if (!pending) return;

        if (frame.gear !== pending.toGear || !frame.rpm) {
          shiftState.pendingShift = undefined;
          return;
        }

        const elapsedMs = now - pending.startedAt;
        if (elapsedMs >= SHIFT_SETTLE_DELAY_MS) {
          pending.afterShiftRpms.push(frame.rpm);
        }

        if (elapsedMs < SHIFT_SETTLE_WINDOW_MS) return;

        const stableRpm = average(pending.afterShiftRpms.slice(-8));
        const ratio = stableRpm === undefined ? undefined : stableRpm / pending.rpmBeforeShift;
        if (ratio !== undefined && ratio > 0.25 && ratio < 0.95) {
          const key = getRpmDropKey(pending.fromGear, pending.toGear);
          const existing = shiftState.rpmDropRatios[key];
          shiftState.rpmDropRatios[key] = {
            ratio: existing ? existing.ratio * (1 - RPM_DROP_EMA_WEIGHT) + ratio * RPM_DROP_EMA_WEIGHT : ratio,
            samples: (existing?.samples ?? 0) + 1,
            updatedAt: now
          };
        }

        shiftState.pendingShift = undefined;
      }

      function learnPowerCurve(frame, now) {
        if (!frame.rpm || !frame.powerKw || (frame.throttle ?? 0) < MIN_THROTTLE_FOR_SHIFT || frame.powerKw <= 0) {
          return;
        }

        const bucket = getRpmBucket(frame.rpm);
        const existing = shiftState.powerCurve[bucket];
        shiftState.powerCurve[bucket] = {
          powerKw: existing ? Math.max(existing.powerKw, frame.powerKw) : frame.powerKw,
          samples: (existing?.samples ?? 0) + 1,
          updatedAt: now
        };
      }

      function calculateShiftFromRpmDrop(frame) {
        if (!frame.rpm || frame.gear === undefined || frame.gear <= 0 || (frame.throttle ?? 0) < MIN_THROTTLE_FOR_SHIFT) {
          return { shouldShift: false };
        }

        const ratio = shiftState.rpmDropRatios[getRpmDropKey(frame.gear, frame.gear + 1)]?.ratio;
        if (ratio === undefined) {
          return { shouldShift: false };
        }

        const predictedRpmAfterShift = frame.rpm * ratio;
        const currentCurvePowerKw = getPowerAtRpm(frame.rpm);
        const predictedCurvePowerKw = getPowerAtRpm(predictedRpmAfterShift);
        const shouldShift =
          currentCurvePowerKw !== undefined &&
          predictedCurvePowerKw !== undefined &&
          predictedCurvePowerKw > currentCurvePowerKw * POWER_ADVANTAGE_RATIO;

        return { shouldShift, learnedRatio: ratio };
      }

      function calculateFallbackShiftFromPeaks(frame, now) {
        if (!frame.rpm || !frame.maxRpm || !frame.powerKw || frame.maxRpm <= 0) {
          return false;
        }

        const gear = frame.gear;
        const throttle = frame.throttle ?? 0;
        if (gear === undefined || gear <= 0 || throttle < MIN_THROTTLE_FOR_SHIFT) {
          return false;
        }

        const stats = shiftState.statsByGear[gear] ?? {
          powerDeltaEma: 0,
          updatedAt: now
        };
        shiftState.statsByGear[gear] = stats;
        stats.updatedAt = now;

        const torqueNm = frame.torqueNm;
        const isPulling = frame.powerKw > 0 && (torqueNm ?? 0) > 0;
        if (!isPulling) {
          stats.lastRpm = frame.rpm;
          stats.lastPowerKw = frame.powerKw;
          return false;
        }

        if (stats.lastPowerKw !== undefined && frame.rpm >= (stats.lastRpm ?? 0)) {
          const powerDelta = frame.powerKw - stats.lastPowerKw;
          stats.powerDeltaEma =
            stats.powerDeltaEma * (1 - POWER_DELTA_EMA_WEIGHT) + powerDelta * POWER_DELTA_EMA_WEIGHT;
        }

        if (!stats.powerPeak || frame.powerKw > stats.powerPeak.powerKw) {
          stats.powerPeak = { rpm: frame.rpm, powerKw: frame.powerKw };
        }

        if (torqueNm !== undefined && (!stats.torquePeak || torqueNm > stats.torquePeak.torqueNm)) {
          stats.torquePeak = { rpm: frame.rpm, torqueNm };
        }

        stats.lastRpm = frame.rpm;
        stats.lastPowerKw = frame.powerKw;

        const hasPassedPowerPeak =
          stats.powerPeak !== undefined && frame.rpm > stats.powerPeak.rpm + RPM_AFTER_POWER_PEAK_MARGIN;
        const powerHasDropped =
          stats.powerPeak !== undefined && frame.powerKw < stats.powerPeak.powerKw * POWER_DROP_RATIO;
        const hasPassedTorquePeak =
          stats.torquePeak !== undefined && frame.rpm > stats.torquePeak.rpm + RPM_AFTER_TORQUE_PEAK_MARGIN;
        const torqueHasDropped =
          stats.torquePeak !== undefined && torqueNm !== undefined && torqueNm < stats.torquePeak.torqueNm * TORQUE_DROP_RATIO;
        const powerIsFlattening = stats.powerDeltaEma <= 0.35;

        return (hasPassedPowerPeak && powerHasDropped) || (hasPassedTorquePeak && torqueHasDropped && powerIsFlattening);
      }

      function resetShiftLearnedDataIfCarChanged(frame) {
        if (!frame.maxRpm || frame.maxRpm <= 0) return;

        if (shiftState.lastMaxRpm !== undefined && Math.abs(shiftState.lastMaxRpm - frame.maxRpm) > 500) {
          shiftState.statsByGear = {};
          shiftState.rpmDropRatios = {};
          shiftState.powerCurve = {};
          shiftState.pendingShift = undefined;
        }

        shiftState.lastMaxRpm = frame.maxRpm;
      }

      function getPowerAtRpm(rpm) {
        const bucket = getRpmBucket(rpm);
        const exact = shiftState.powerCurve[bucket];
        if (exact && exact.samples >= 2) {
          return exact.powerKw;
        }

        const lower = shiftState.powerCurve[bucket - RPM_BUCKET_SIZE];
        const upper = shiftState.powerCurve[bucket + RPM_BUCKET_SIZE];
        if (lower && upper && lower.samples >= 2 && upper.samples >= 2) {
          return (lower.powerKw + upper.powerKw) / 2;
        }

        return undefined;
      }

      function pruneStaleShiftStats(now) {
        for (const key of Object.keys(shiftState.statsByGear)) {
          const stats = shiftState.statsByGear[key];
          if (stats && now - stats.updatedAt > STALE_GEAR_STATS_MS) delete shiftState.statsByGear[key];
        }

        for (const key of Object.keys(shiftState.rpmDropRatios)) {
          const stats = shiftState.rpmDropRatios[key];
          if (stats && now - stats.updatedAt > STALE_GEAR_STATS_MS) delete shiftState.rpmDropRatios[key];
        }

        for (const key of Object.keys(shiftState.powerCurve)) {
          const stats = shiftState.powerCurve[key];
          if (stats && now - stats.updatedAt > STALE_GEAR_STATS_MS) delete shiftState.powerCurve[key];
        }
      }

      function getRpmDropKey(fromGear, toGear) {
        return fromGear + "->" + toGear;
      }

      function getRpmBucket(rpm) {
        return Math.round(rpm / RPM_BUCKET_SIZE) * RPM_BUCKET_SIZE;
      }

      function average(values) {
        if (values.length === 0) return undefined;
        return values.reduce((sum, value) => sum + value, 0) / values.length;
      }

      function formatAxis(value) {
        return Math.abs(value) >= 100 ? Math.round(value).toString() : value.toFixed(1);
      }

      function clamp(value, min, max) {
        return Math.min(max, Math.max(min, value));
      }

      function formatValue(value) {
        return Math.abs(value) >= 100 ? Math.round(value).toString() : value.toFixed(1);
      }

      const source = new EventSource("/telemetry");
      source.addEventListener("telemetry", event => {
        const frame = JSON.parse(event.data);
        pushTelemetryFrame(frame);
        statusEl.textContent = "live   packets " + receivedPackets + "   age 0.0s";
      });
      source.onerror = () => {
        statusEl.textContent = "disconnected";
      };

      setInterval(() => {
        const now = Date.now();
        const frame = sampleHistoryFrame(now);
        if (frame) {
          pushFrame(frame);
        }
        if (lastTelemetryAt) {
          statusEl.textContent = "live   packets " + receivedPackets + "   age " + ((now - lastTelemetryAt) / 1000).toFixed(1) + "s";
        }
        for (const panel of panels) drawPanel(panel);
      }, SAMPLE_INTERVAL_MS);

      window.addEventListener("resize", () => {
        layoutPanels();
        for (const panel of panels) drawPanel(panel);
      });
      if (window.ResizeObserver) {
        const resizeObserver = new ResizeObserver(() => {
          layoutPanels();
          for (const panel of panels) drawPanel(panel);
        });
        resizeObserver.observe(document.body);
        if (headerEl) resizeObserver.observe(headerEl);
      }

      layoutPanels();
    </script>
  </body>
</html>`;
}
