import { useEffect, useMemo, useRef, useState } from "react";
import type { TelemetryDebugState, TelemetryFrame } from "../shared/telemetryTypes";
import { GearDisplay } from "./components/GearDisplay";
import { GForceMeter } from "./components/GForceMeter";
import { InputMeters } from "./components/InputMeters";
import { PowerTorque } from "./components/PowerTorque";
import { RpmBar } from "./components/RpmBar";
import { SpeedGauge } from "./components/SpeedGauge";
import { TireStatus } from "./components/TireStatus";
import { useShiftAdvisor } from "./hooks/useShiftAdvisor";
import { createMockTelemetryApi } from "./mockTelemetry";
import { defaultAppConfig } from "../shared/appConfig";

const emptyDebug: TelemetryDebugState = {
  packetCount: 0,
  parserName: "forza-horizon-5",
  parseErrorCount: 0,
  unknownPacketCount: 0,
  udpPort: 5300,
  rawPacketLogging: false,
  debugTelemetryLogging: false
};

const TIRE_HOT_ALERT_C = 109;
const TIRE_HOT_REARM_C = 107;
const TIRE_HOT_COOLDOWN_MS = 8000;
const TIRE_COLD_ALERT_C = 60;
const TIRE_COLD_REARM_C = 62;
const TIRE_COLD_COOLDOWN_MS = 8000;

export function App(): JSX.Element {
  const [frame, setFrame] = useState<TelemetryFrame | undefined>();
  const [debug, setDebug] = useState<TelemetryDebugState>(emptyDebug);
  const [now, setNow] = useState(Date.now());
  const [tireTempSmoothingFactor, setTireTempSmoothingFactor] = useState(defaultAppConfig.tireTempSmoothingFactor);
  const [voiceAlerts, setVoiceAlerts] = useState(defaultAppConfig.voiceAlerts);
  const lastShiftSpokenAtRef = useRef(0);
  const lastTireHotSpokenAtRef = useRef(0);
  const lastTireColdSpokenAtRef = useRef(0);
  const wasReverseRef = useRef(false);
  const tireHotArmedRef = useRef(true);
  const tireColdArmedRef = useRef(true);

  useEffect(() => {
    const telemetry = window.telemetry ?? createMockTelemetryApi();

    void telemetry.getLatest().then(setFrame);
    void telemetry.getDebugState().then(setDebug);
    void telemetry.getConfig().then((config) => {
      setTireTempSmoothingFactor(config.tireTempSmoothingFactor);
      setVoiceAlerts(config.voiceAlerts);
    });

    const removeFrameListener = telemetry.onFrame(setFrame);
    const removeDebugListener = telemetry.onDebug(setDebug);

    return () => {
      removeFrameListener();
      removeDebugListener();
    };
  }, []);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(timer);
  }, []);

  const statusText = useMemo(() => {
    if (!debug.lastReceivedAt) {
      return "WAITING";
    }

    const ageMs = Date.now() - debug.lastReceivedAt;
    return ageMs < 1500 ? "LIVE" : "STALE";
  }, [debug.lastReceivedAt, debug.packetCount]);

  const telemetryAgeText = useMemo(() => {
    if (!debug.lastReceivedAt) {
      return "--.-s ago";
    }

    return `${((now - debug.lastReceivedAt) / 1000).toFixed(1)}s ago`;
  }, [debug.lastReceivedAt, now]);

  const shiftAdvisor = useShiftAdvisor(frame);
  const shouldShowShiftAlert = shiftAdvisor.shouldShift;
  const shouldShowReverseAlert = frame?.gear === 0;
  const hottestTireTemp = getHottestTireTemp(frame);
  const coldestTireTemp = getColdestTireTemp(frame);
  const alertClassName = shouldShowShiftAlert ? "shiftAlertActive" : shouldShowReverseAlert ? "reverseAlertActive" : "";
  const alertText = "";

  useEffect(() => {
    if (!shouldShowShiftAlert || !voiceAlerts.shift.enabled) {
      return;
    }

    const spokenAt = Date.now();
    if (spokenAt - lastShiftSpokenAtRef.current < 1000) {
      return;
    }

    lastShiftSpokenAtRef.current = spokenAt;
    speakVoiceAlert("Shift", voiceAlerts.shift.volume);
  }, [shouldShowShiftAlert, voiceAlerts.shift.enabled, voiceAlerts.shift.volume]);

  useEffect(() => {
    if (shouldShowReverseAlert && !wasReverseRef.current && voiceAlerts.reverse.enabled) {
      speakVoiceAlert("Reverse", voiceAlerts.reverse.volume, 2);
    }

    wasReverseRef.current = shouldShowReverseAlert;
  }, [shouldShowReverseAlert, voiceAlerts.reverse.enabled, voiceAlerts.reverse.volume]);

  useEffect(() => {
    if (hottestTireTemp === undefined) {
      tireHotArmedRef.current = true;
      return;
    }

    if (hottestTireTemp < TIRE_HOT_REARM_C) {
      tireHotArmedRef.current = true;
      return;
    }

    if (!voiceAlerts.tireHot.enabled || hottestTireTemp < TIRE_HOT_ALERT_C || !tireHotArmedRef.current) {
      return;
    }

    const spokenAt = Date.now();
    if (spokenAt - lastTireHotSpokenAtRef.current < TIRE_HOT_COOLDOWN_MS) {
      return;
    }

    tireHotArmedRef.current = false;
    lastTireHotSpokenAtRef.current = spokenAt;
    speakVoiceAlert("Tire hot", voiceAlerts.tireHot.volume);
  }, [hottestTireTemp, voiceAlerts.tireHot.enabled, voiceAlerts.tireHot.volume]);

  useEffect(() => {
    if (coldestTireTemp === undefined) {
      tireColdArmedRef.current = true;
      return;
    }

    if (coldestTireTemp >= TIRE_COLD_REARM_C) {
      tireColdArmedRef.current = true;
      return;
    }

    if (!voiceAlerts.tireCold.enabled || coldestTireTemp >= TIRE_COLD_ALERT_C || !tireColdArmedRef.current) {
      return;
    }

    const spokenAt = Date.now();
    if (spokenAt - lastTireColdSpokenAtRef.current < TIRE_COLD_COOLDOWN_MS) {
      return;
    }

    tireColdArmedRef.current = false;
    lastTireColdSpokenAtRef.current = spokenAt;
    speakVoiceAlert("Tire cold", voiceAlerts.tireCold.volume);
  }, [coldestTireTemp, voiceAlerts.tireCold.enabled, voiceAlerts.tireCold.volume]);

  return (
    <main className={`dashboard ${alertClassName}`}>
      <div className="screenAlert" aria-hidden={!alertText}>
        {alertText}
      </div>

      <div className="windowDragBar">
        <span>FORZA SUBDASH</span>
        <span className={`dragStatus ${statusText.toLowerCase()}`}>{statusText}</span>
      </div>

      <RpmBar rpm={frame?.rpm} maxRpm={frame?.maxRpm} idleRpm={frame?.idleRpm} />

      <section className="centerStage" aria-label="Telemetry">
        <div className="leftTelemetry">
          <TireStatus temps={frame?.tireTempC} smoothingFactor={tireTempSmoothingFactor} />
          <GForceMeter acceleration={frame?.acceleration} />
        </div>
        <div className="speedColumn">
          <SpeedGauge speedKmh={frame?.speedKmh} />
          <PowerTorque powerKw={frame?.powerKw} torqueNm={frame?.torqueNm} />
        </div>
        <GearDisplay gear={frame?.gear} />
        <InputMeters
          throttle={frame?.throttle}
          brake={frame?.brake}
          handbrake={frame?.handbrake}
          steering={frame?.steering}
        />
      </section>

      <aside className="debugPanel" aria-label="Debug">
        <div className={`status ${statusText.toLowerCase()}`}>{statusText}</div>
        <dl>
          <dt>Packets</dt>
          <dd>{debug.packetCount}</dd>
          <dt>Last</dt>
          <dd>{debug.lastReceivedAt ? new Date(debug.lastReceivedAt).toLocaleTimeString() : "--:--:--"}</dd>
          <dt>Age</dt>
          <dd>{telemetryAgeText}</dd>
          <dt>Length</dt>
          <dd>{debug.lastPacketLength ?? "-"}</dd>
          <dt>Parser</dt>
          <dd>{debug.parserName}</dd>
          <dt>Errors</dt>
          <dd>{debug.parseErrorCount}</dd>
          <dt>Unknown</dt>
          <dd>{debug.unknownPacketCount}</dd>
          <dt>UDP</dt>
          <dd>{debug.udpPort}</dd>
          <dt>Raw dump</dt>
          <dd>{debug.rawPacketLogging ? "ON" : "OFF"}</dd>
          <dt>Debug log</dt>
          <dd>{debug.debugTelemetryLogging ? "ON" : "OFF"}</dd>
          <dt>Drop</dt>
          <dd>
            {shiftAdvisor.debug.learnedRpmDropRatio === undefined
              ? "-"
              : shiftAdvisor.debug.learnedRpmDropRatio.toFixed(3)}
          </dd>
          <dt>Pred RPM</dt>
          <dd>
            {shiftAdvisor.debug.predictedRpmAfterShift === undefined
              ? "-"
              : Math.round(shiftAdvisor.debug.predictedRpmAfterShift).toLocaleString()}
          </dd>
          <dt>Shift</dt>
          <dd>{shiftAdvisor.debug.shiftReason ?? "-"}</dd>
        </dl>
      </aside>
    </main>
  );
}

function getHottestTireTemp(frame?: TelemetryFrame): number | undefined {
  if (frame?.isRaceOn === false) {
    return undefined;
  }

  const temps = frame?.tireTempC;
  if (!temps) {
    return undefined;
  }

  const values = getValidTireTemps(frame);
  return values.length === 0 ? undefined : Math.max(...values);
}

function getColdestTireTemp(frame?: TelemetryFrame): number | undefined {
  if (frame?.isRaceOn === false) {
    return undefined;
  }

  const values = getValidTireTemps(frame);
  return values.length === 0 ? undefined : Math.min(...values);
}

function getValidTireTemps(frame?: TelemetryFrame): number[] {
  const temps = frame?.tireTempC;
  if (!temps) {
    return [];
  }

  return [temps.frontLeft, temps.frontRight, temps.rearLeft, temps.rearRight].filter(
    (value): value is number => value !== undefined && Number.isFinite(value) && value > 1
  );
}

function speakVoiceAlert(text: string, volume: number, repeat = 1): void {
  if (!("speechSynthesis" in window) || !("SpeechSynthesisUtterance" in window)) {
    return;
  }

  const normalizedVolume = Math.min(1, Math.max(0, volume));
  if (normalizedVolume <= 0) {
    return;
  }

  for (let index = 0; index < repeat; index += 1) {
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = "en-US";
    utterance.volume = normalizedVolume;
    utterance.rate = 1.08;
    utterance.pitch = 1;
    window.speechSynthesis.speak(utterance);
  }
}
