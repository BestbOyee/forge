/** Presentation-boundary formatting. Engine values stay in SI units. */

import type {
  StudioSimulationDataSource,
  StudioSimulationInput,
  StudioSimulationOutput,
  StudioSimulationRun,
} from "@/types/studio-simulation";
import { STUDIO_SIMULATION_SOURCE_LABELS } from "@/types/studio-simulation";

export function formatNumber(value: number, digits = 2): string {
  if (!Number.isFinite(value)) return "—";
  const abs = Math.abs(value);
  if (abs !== 0 && abs < 10 ** -digits) {
    return value.toExponential(1).replace("e+", "×10^").replace("e-", "×10^−");
  }
  const fixed = value.toFixed(digits);
  return fixed.replace(/\.?0+$/, "") || "0";
}

export function formatDurationFromSeconds(seconds: number | null | undefined): string {
  if (seconds == null || !Number.isFinite(seconds)) return "Not calculable";
  if (seconds < 60) return `${formatNumber(seconds, seconds < 10 ? 1 : 0)} s`;
  if (seconds < 3600) return `${formatNumber(seconds / 60, 1)} min`;
  return `${formatNumber(seconds / 3600, 1)} h`;
}

export function formatSimulationValue(
  value: number | string | null,
  unit: string,
): string {
  if (value == null) return "Not calculable";
  if (typeof value === "string") {
    if (!value) return "—";
    if (value === "stable") return "Stable";
    if (value === "marginal") return "Marginal";
    if (value === "unstable") return "Unstable";
    if (value === "compatible") return "Compatible";
    if (value === "incompatible") return "Incompatible";
    if (value === "unknown") return "Unknown";
    return value;
  }
  switch (unit) {
    case "s":
      return formatDurationFromSeconds(value);
    case "ratio":
      return `${formatNumber(value * 100, 0)}%`;
    case "fraction":
      return `${formatNumber(value * 100, 0)}%`;
    case "N·m":
      return `${formatNumber(value, 3)} N·m`;
    case "m/s":
      return `${formatNumber(value, 2)} m/s`;
    case "m/s²":
      return `${formatNumber(value, 2)} m/s²`;
    case "rad/s":
      return `${formatNumber(value, 2)} rad/s`;
    case "m":
      return `${formatNumber(value, 3)} m`;
    case "kg":
      return `${formatNumber(value, 3)} kg`;
    case "W":
      return `${formatNumber(value, value < 10 ? 2 : 1)} W`;
    case "A":
      return `${formatNumber(value, value < 0.1 ? 4 : 2)} A`;
    case "Wh":
      return `${formatNumber(value, 2)} Wh`;
    case "V":
      return `${formatNumber(value, 2)} V`;
    case "°":
      return `${formatNumber(value, 0)}°`;
    case "mm":
      return `${formatNumber(value, 1)} mm`;
    case "rpm":
      return `${formatNumber(value, 0)} rpm`;
    case "kg·cm":
      return `${formatNumber(value, 2)} kg·cm`;
    case ":":
    case ":1":
      return `${formatNumber(value, 0)}:1`;
    case "factor":
      return `${formatNumber(value, 2)}`;
    case "":
      return formatNumber(value, 3);
    default:
      return `${formatNumber(value, 2)} ${unit}`;
  }
}

export function formatSimulationOutput(output: StudioSimulationOutput): string {
  return formatSimulationValue(output.value, output.unit);
}

export function formatSimulationInput(input: StudioSimulationInput): string {
  if (input.value == null) return "Unknown";
  if (typeof input.value === "string") {
    if (!input.unit || input.value.includes(input.unit)) return input.value;
    return `${input.value} ${input.unit}`;
  }
  return formatSimulationValue(input.value, input.unit);
}

export function simulationSourceLabel(source: StudioSimulationDataSource): string {
  return STUDIO_SIMULATION_SOURCE_LABELS[source];
}

export function findOutput(run: StudioSimulationRun, id: string): StudioSimulationOutput | null {
  return run.outputs.find((output) => output.id === id) ?? null;
}

export function findOutputNumber(run: StudioSimulationRun, id: string): number | null {
  const output = findOutput(run, id);
  return output && typeof output.value === "number" && Number.isFinite(output.value)
    ? output.value
    : null;
}

/** Short, measurement-first summary line for Blueprint and history rows. */
export function simulationKeyResult(run: StudioSimulationRun): string {
  if (run.simulationType === "mechanical") {
    const speed = findOutput(run, "maxLinearSpeedMps");
    const force = findOutput(run, "availableTractiveForceN");
    const parts: string[] = [];
    if (speed) parts.push(`Max speed ≈ ${formatSimulationOutput(speed)}`);
    if (force) parts.push(`Tractive force ≈ ${formatSimulationOutput(force)}`);
    return parts.join(" · ") || "Mechanical result";
  }
  if (run.simulationType === "electrical") {
    const runtime = findOutput(run, "estimatedRuntimeS");
    const power = findOutput(run, "totalPowerW");
    const parts: string[] = [];
    if (runtime) parts.push(`Runtime ≈ ${formatSimulationOutput(runtime)}`);
    if (power) parts.push(`Power ≈ ${formatSimulationOutput(power)}`);
    return parts.join(" · ") || "Electrical result";
  }
  const stability = findOutput(run, "stabilityStatus");
  const weight = findOutput(run, "totalWeightN");
  const parts: string[] = [];
  if (stability) parts.push(`Stability: ${formatSimulationOutput(stability)}`);
  if (weight) parts.push(`Weight ${formatSimulationOutput(weight)}`);
  return parts.join(" · ") || "Structural result";
}

/** Deterministic short explanation for “What does this result mean?”. */
export function deterministicResultExplanation(run: StudioSimulationRun): string {
  if (run.simulationType === "mechanical") {
    const speed = findOutputNumber(run, "maxLinearSpeedMps");
    const available = findOutputNumber(run, "availableTractiveForceN");
    const required = findOutputNumber(run, "requiredForceN");
    if (available == null || required == null) return "Mechanical result is incomplete.";
    if (available < required) {
      return `The motor's low-speed tractive force (${formatSimulationValue(
        available,
        "N",
      )}) is lower than the ${formatSimulationValue(
        required,
        "N",
      )} needed on this surface and incline, so the simplified model predicts it cannot start or climb. No-load speed (${formatSimulationValue(
        speed,
        "m/s",
      )}) is only an upper bound.`;
    }
    return `Available low-speed tractive force (${formatSimulationValue(
      available,
      "N",
    )}) exceeds the required force (${formatSimulationValue(
      required,
      "N",
    )}), leaving a simplified initial acceleration estimate. The maximum speed (${formatSimulationValue(
      speed,
      "m/s",
    )}) is a no-load upper bound; real speed falls under load.`;
  }
  if (run.simulationType === "electrical") {
    const power = findOutputNumber(run, "totalPowerW");
    const runtime = findOutputNumber(run, "estimatedRuntimeS");
    const current = findOutputNumber(run, "totalCurrentA");
    return `At an estimated ${formatSimulationValue(
      current,
      "A",
    )} total current, the average power demand is ${formatSimulationValue(
      power,
      "W",
    )}. With the stated usable battery fraction, the estimated runtime is ${formatSimulationValue(
      runtime,
      "s",
    )}. Runtime is an estimate from average load, not a guaranteed operating time.`;
  }
  const stability = findOutput(run, "stabilityStatus");
  const com = findOutput(run, "centerOfMassXM");
  const weight = findOutput(run, "totalWeightN");
  return `The mass-weighted center of mass is at x = ${formatSimulationValue(
    com?.value ?? null,
    "m",
  )} with a total weight of ${formatSimulationValue(
    weight?.value ?? null,
    "N",
  )}. The simplified support check reports “${formatSimulationOutput(
    stability ?? { id: "stabilityStatus", label: "Stability", value: null, unit: "", source: "unknown" },
  )}”. Material stress and safety factor are not calculated because capacity data are unavailable.`;
}
