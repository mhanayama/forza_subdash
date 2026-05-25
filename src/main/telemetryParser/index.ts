import { ForzaHorizonParser } from "./forzaHorizonParser";
import type { TelemetryParser } from "./types";

export function createTelemetryParser(name = "forza-horizon-6"): TelemetryParser {
  switch (name) {
    case "forza-horizon-6":
    case "forza-horizon-5":
      return new ForzaHorizonParser();
    default:
      return new ForzaHorizonParser();
  }
}

export type { TelemetryParser };
