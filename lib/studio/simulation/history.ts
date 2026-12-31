/** Simulation history normalization, outdated detection, and run comparison. */

import type {
  StudioSimulationComparison,
  StudioSimulationConfig,
  StudioSimulationOutput,
  StudioSimulationRun,
  StudioSimulationType,
} from "@/types/studio-simulation";
import { STUDIO_SIMULATION_TYPES } from "@/types/studio-simulation";
import { studioDesignFingerprint, type StudioDesignInput } from "./shared";

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

export function isStudioSimulationType(value: unknown): value is StudioSimulationType {
  return (
    typeof value === "string" &&
    (STUDIO_SIMULATION_TYPES as readonly string[]).includes(value)
  );
}

/** Drop malformed history records while preserving every valid saved run. */
export function normalizeStudioSimulationRuns(raw: unknown): StudioSimulationRun[] {
  if (!Array.isArray(raw)) return [];
  const runs: StudioSimulationRun[] = [];
  for (const item of raw) {
    if (!isRecord(item)) continue;
    if (
      typeof item.id !== "string" ||
      typeof item.projectId !== "string" ||
      typeof item.designId !== "string" ||
      !isStudioSimulationType(item.simulationType) ||
      !isRecord(item.configuration) ||
      !Array.isArray(item.inputs) ||
      !Array.isArray(item.outputs) ||
      typeof item.createdAt !== "string"
    ) {
      continue;
    }
    runs.push({
      ...(item as unknown as StudioSimulationRun),
      scenarioName: typeof item.scenarioName === "string" ? item.scenarioName : null,
      designRevision:
        typeof item.designRevision === "number" && Number.isFinite(item.designRevision)
          ? item.designRevision
          : 1,
      designUpdatedAt:
        typeof item.designUpdatedAt === "string" ? item.designUpdatedAt : "",
      designFingerprint:
        typeof item.designFingerprint === "string" ? item.designFingerprint : "",
      modelVersion: typeof item.modelVersion === "string" ? item.modelVersion : "",
      assumptions: Array.isArray(item.assumptions) ? item.assumptions : [],
      warnings: Array.isArray(item.warnings) ? item.warnings : [],
      limitations: Array.isArray(item.limitations) ? item.limitations : [],
      missingInputs: Array.isArray(item.missingInputs) ? item.missingInputs : [],
      contributions: Array.isArray(item.contributions) ? item.contributions : [],
      approximate: item.approximate !== false,
      status: item.status === "limited" ? "limited" : "completed",
      reviewNeeded: item.reviewNeeded === true,
      reviewSummary:
        typeof item.reviewSummary === "string" ? item.reviewSummary : null,
      componentIds: Array.isArray(item.componentIds)
        ? item.componentIds.filter((id): id is string => typeof id === "string")
        : [],
    });
  }
  return runs.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

export function isRunOutdated(
  run: StudioSimulationRun,
  design: StudioDesignInput | null | undefined,
  currentRevision?: number | null,
): boolean {
  if (!design) return true;
  const revision =
    currentRevision ??
    (typeof design.revision === "number" && Number.isFinite(design.revision)
      ? design.revision
      : 1);
  if (run.projectId && design.id && run.designId !== design.id) return true;
  if (run.designRevision !== revision) return true;
  const fingerprint = studioDesignFingerprint(design);
  if (run.designFingerprint && run.designFingerprint !== fingerprint) return true;
  if (!run.designFingerprint && design.updatedAt && run.designUpdatedAt) {
    return run.designUpdatedAt !== design.updatedAt;
  }
  return false;
}

export function latestRunForType(
  runs: ReadonlyArray<StudioSimulationRun>,
  type: StudioSimulationType,
): StudioSimulationRun | null {
  return (
    [...runs]
      .filter((run) => run.simulationType === type)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0] ?? null
  );
}

export function latestRunPerType(
  runs: ReadonlyArray<StudioSimulationRun>,
): Array<{ type: StudioSimulationType; run: StudioSimulationRun | null }> {
  return STUDIO_SIMULATION_TYPES.map((type) => ({
    type,
    run: latestRunForType(runs, type),
  }));
}

export function findRunOutput(
  run: StudioSimulationRun,
  id: string,
): StudioSimulationOutput | null {
  return run.outputs.find((output) => output.id === id) ?? null;
}

/* -------------------------------------------------------------------------- */
/* Configuration formatting for comparison                                    */
/* -------------------------------------------------------------------------- */

export const SIMULATION_CONFIG_LABELS: Record<StudioSimulationType, Record<string, string>> = {
  mechanical: {
    surface: "Surface",
    inclineAngleDeg: "Incline angle (°)",
    payloadMassKg: "Payload mass (kg)",
    efficiencyFraction: "Mechanical efficiency",
    operatingCondition: "Operating condition",
    drivenWheelCount: "Driven wheels",
    assemblyMassOverrideKg: "Assembly mass override (kg)",
  },
  electrical: {
    operatingDurationMin: "Requested duration (min)",
    activeMotorCount: "Active motors",
    motorLoadPercent: "Estimated motor load (%)",
    sensorActivityPercent: "Sensor activity (%)",
    additionalLoadMa: "Additional load (mA)",
    usableBatteryFraction: "Usable battery fraction",
  },
  structural: {
    appliedLoadN: "Applied load (N)",
    loadDirection: "Load direction",
    loadPositionXM: "Load position x (m)",
    supportLeftXM: "Left support x (m)",
    supportRightXM: "Right support x (m)",
    safetyFactorTarget: "Safety factor target",
    componentMassOverridesKg: "Component mass overrides (kg)",
  },
};

export function formatConfigValue(value: unknown): string {
  if (value == null) return "default / automatic";
  if (typeof value === "number") {
    if (!Number.isFinite(value)) return "invalid";
    return Number.isInteger(value) ? String(value) : String(Number(value.toFixed(4)));
  }
  if (typeof value === "boolean") return value ? "yes" : "no";
  if (typeof value === "string") return value;
  if (typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>);
    if (entries.length === 0) return "none";
    return entries
      .map(([key, item]) => `${key}=${formatConfigValue(item)}`)
      .join(", ");
  }
  return String(value);
}

function configValueEqual(a: unknown, b: unknown): boolean {
  if (a == null && b == null) return true;
  if (typeof a === "number" && typeof b === "number") {
    return Math.abs(a - b) < 1e-9;
  }
  return JSON.stringify(a) === JSON.stringify(b);
}

export function configurationDifferences(
  typeA: StudioSimulationType,
  configA: StudioSimulationConfig,
  configB: StudioSimulationConfig,
): StudioSimulationComparison["configurationDifferences"] {
  const labels = SIMULATION_CONFIG_LABELS[typeA] ?? {};
  const recordA = configA as unknown as Record<string, unknown>;
  const recordB = configB as unknown as Record<string, unknown>;
  const keys = Array.from(
    new Set([...Object.keys(recordA), ...Object.keys(recordB)]),
  ).sort();
  const differences: StudioSimulationComparison["configurationDifferences"] = [];
  for (const key of keys) {
    if (configValueEqual(recordA[key], recordB[key])) continue;
    differences.push({
      key,
      label: labels[key] ?? key,
      from: formatConfigValue(recordA[key]),
      to: formatConfigValue(recordB[key]),
    });
  }
  return differences;
}

const LOWER_IS_BETTER = new Set([
  "totalCurrentA",
  "totalPowerW",
  "requiredForceN",
  "powerRequiredW",
  "powerDemandRatio",
  "momentAboutLeftSupportNm",
]);

const HIGHER_IS_BETTER = new Set([
  "maxLinearSpeedMps",
  "availableTractiveForceN",
  "netTractiveForceN",
  "accelerationMps2",
  "estimatedRuntimeS",
  "usableBatteryEnergyWh",
  "stabilityMarginM",
]);

const NON_DIRECTIONAL = new Set([
  "outputTorquePerMotorNm",
  "totalOutputTorqueNm",
  "wheelAngularVelocityRadS",
  "totalMassKg",
  "centerOfMassXM",
  "centerOfMassYM",
  "centerOfMassZM",
  "totalWeightN",
  "appliedLoadDownN",
  "supportLeftXM",
  "supportRightXM",
  "supportSpanM",
  "leftReactionN",
  "rightReactionN",
  "batteryEnergyWh",
  "batteryDischargeLimitA",
  "batteryPowerLimitW",
  "requestedDurationS",
  "stabilityStatus",
  "voltageCompatibility",
  "safetyFactor",
]);

function outputDirection(
  id: string,
  from: number,
  to: number,
): { direction: StudioSimulationComparison["outputComparisons"][number]["direction"]; note: string | null } {
  if (Math.abs(to - from) < 1e-9) {
    return { direction: "neutral", note: "No change." };
  }
  if (NON_DIRECTIONAL.has(id)) {
    return { direction: "neutral", note: "Changed value; judge against your requirements." };
  }
  const higher = to > from;
  if (LOWER_IS_BETTER.has(id)) {
    return higher
      ? { direction: "worsened", note: "Higher value is generally less desirable for this output." }
      : { direction: "improved", note: "Lower value is generally more desirable for this output." };
  }
  if (HIGHER_IS_BETTER.has(id)) {
    return higher
      ? { direction: "improved", note: "Higher value is generally more desirable for this output." }
      : { direction: "worsened", note: "Lower value is generally less desirable for this output." };
  }
  return { direction: "neutral", note: "Changed value; judge against your requirements." };
}

/**
 * Compare two saved runs. Configuration differences are always reported
 * explicitly, and no overall "better" claim is made when conditions differ.
 */
export function compareStudioSimulationRuns(
  runA: StudioSimulationRun,
  runB: StudioSimulationRun,
): StudioSimulationComparison {
  const sameSimulationType = runA.simulationType === runB.simulationType;
  const configDiffs = sameSimulationType
    ? configurationDifferences(runA.simulationType, runA.configuration, runB.configuration)
    : [];
  const sameConfiguration = sameSimulationType && configDiffs.length === 0;
  const outputComparisons: StudioSimulationComparison["outputComparisons"] = [];
  if (sameSimulationType) {
    const outputIds = new Set([
      ...runA.outputs.map((output) => output.id),
      ...runB.outputs.map((output) => output.id),
    ]);
    for (const id of outputIds) {
      const a = runA.outputs.find((output) => output.id === id);
      const b = runB.outputs.find((output) => output.id === id);
      if (!a || !b) continue;
      let delta: number | null = null;
      let direction: StudioSimulationComparison["outputComparisons"][number]["direction"] =
        "neutral";
      let note: string | null = null;
      if (typeof a.value === "number" && typeof b.value === "number") {
        delta = b.value - a.value;
        const evaluated = outputDirection(id, a.value, b.value);
        direction = evaluated.direction;
        note = evaluated.note;
      } else if (a.value !== b.value) {
        direction = "neutral";
        note = "Text result changed; review the result details.";
      } else {
        direction = "neutral";
        note = "No change.";
      }
      if (!sameConfiguration && direction === "improved") {
        note = `${note ?? ""} Configurations differ, so this change cannot be attributed to the design alone.`.trim();
      }
      outputComparisons.push({
        id,
        label: a.label,
        unit: a.unit,
        from: a.value,
        to: b.value,
        delta,
        direction,
        note,
      });
    }
  }
  const designChanged =
    runA.designId !== runB.designId ||
    runA.designRevision !== runB.designRevision ||
    (Boolean(runA.designFingerprint) &&
      runA.designFingerprint !== runB.designFingerprint);
  let summary: string;
  if (!sameSimulationType) {
    summary = "These runs are different simulation types and cannot be compared numerically.";
  } else if (!sameConfiguration) {
    summary =
      "Configurations differ between these runs. Output changes may come from the configuration, the design, or both; they cannot be attributed to one variable.";
  } else if (designChanged) {
    summary =
      "The simulation configuration is the same, so output changes reflect the design change (within model assumptions).";
  } else {
    summary = "Same design revision and configuration; only timestamps differ.";
  }
  return {
    sameSimulationType,
    sameConfiguration,
    configurationDifferences: configDiffs,
    outputComparisons,
    designChanged,
    summary,
  };
}

export function simulationRunConfig(
  run: StudioSimulationRun,
): StudioSimulationConfig {
  return run.configuration as StudioSimulationConfig;
}
