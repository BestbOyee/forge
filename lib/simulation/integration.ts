import type { SimulationSeriesPoint } from "@/types/simulation";
import { MAX_SERIES_POINTS } from "./constants";

/** Clamp a number to an inclusive range. Used only for internal step counts. */
export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** Round a number to a fixed number of decimal places. */
export function roundTo(value: number, digits: number): number {
  if (!Number.isFinite(value)) return value;
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

/**
 * One classical fourth-order Runge-Kutta step for a first-order ODE system
 * dy/dt = f(y). The derivative receives the current state vector.
 */
export function rk4Step(
  state: readonly number[],
  derivative: (nextState: readonly number[]) => readonly number[],
  dt: number,
): number[] {
  const k1 = derivative(state);
  const s2 = state.map((value, index) => value + (dt / 2) * k1[index]);
  const k2 = derivative(s2);
  const s3 = state.map((value, index) => value + (dt / 2) * k2[index]);
  const k3 = derivative(s3);
  const s4 = state.map((value, index) => value + dt * k3[index]);
  const k4 = derivative(s4);
  return state.map(
    (value, index) => value + (dt / 6) * (k1[index] + 2 * k2[index] + 2 * k3[index] + k4[index]),
  );
}

export interface StepPlan {
  dt: number;
  steps: number;
}

/**
 * Choose a bounded number of integration steps for a fixed duration.
 * Never returns more than `maxSteps` or fewer than `minSteps`.
 */
export function chooseStepPlan(
  duration: number,
  targetDt: number,
  options: { minSteps?: number; maxSteps?: number } = {},
): StepPlan {
  const minSteps = options.minSteps ?? 200;
  const maxSteps = options.maxSteps ?? 4000;
  if (!Number.isFinite(duration) || duration <= 0) {
    throw new Error("Simulation duration must be a positive number.");
  }
  const safeTarget = Number.isFinite(targetDt) && targetDt > 0 ? targetDt : duration / minSteps;
  const rawSteps = Math.ceil(duration / safeTarget);
  const steps = clamp(rawSteps, minSteps, maxSteps);
  return { dt: duration / steps, steps };
}

/** Keep at most `maxPoints` points, always including the first and last. */
export function downsamplePoints(
  points: readonly SimulationSeriesPoint[],
  maxPoints: number = 200,
): SimulationSeriesPoint[] {
  if (points.length <= maxPoints) return points.map((point) => ({ ...point }));
  if (maxPoints <= 2) {
    const first = points[0];
    const last = points[points.length - 1];
    return [first, last].slice(0, Math.max(1, maxPoints)).map((point) => ({ ...point }));
  }
  const out: SimulationSeriesPoint[] = [];
  const step = (points.length - 1) / (maxPoints - 1);
  let lastIndex = -1;
  for (let i = 0; i < maxPoints; i += 1) {
    const index = i === maxPoints - 1 ? points.length - 1 : Math.round(i * step);
    if (index === lastIndex) continue;
    lastIndex = index;
    out.push({ ...points[index] });
  }
  return out;
}

/** Limit a point array to MAX_SERIES_POINTS. */
export function limitSeriesPoints(
  points: readonly SimulationSeriesPoint[],
): SimulationSeriesPoint[] {
  return downsamplePoints(points, MAX_SERIES_POINTS);
}
