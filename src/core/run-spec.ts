// Keep the declaration and constants available while the ceiling and
// floor modules are loading. Neither needs to construct a flight.
import type { Space } from "./model.js";

export type RunDevice = "stair" | "ramp" | "escalator" | "lift";
export const RUN_KEYS: readonly RunDevice[] = ["stair", "ramp", "escalator", "lift"];
export interface RunDecl {
  device: RunDevice;
  value: string;
}

export function runDecls(s: Space): RunDecl[] {
  const out: RunDecl[] = [];
  for (const k of RUN_KEYS) {
    const v = s.attrs[k];
    if (v !== undefined) out.push({ device: k, value: String(v) });
  }
  return out;
}

export const DEFAULT_RISER_MAX = 180;
export const TREAD_TARGET = 300;
export const CUT_HEIGHT = 1200;
export const LANDING_MIN = 1100;
export const ENTRY_LANDING = 1100;
export const LANE_ESCALATOR = 1200;
export const STEP_MARK = 400;
export const TREAD_SOLID = 200;
export const SLAB_T = 200;
/** A visible interval must strictly exceed this length to carry an arrow. */
export const ARROW_SPAN_MIN = 900;
