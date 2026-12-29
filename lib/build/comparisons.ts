/**
 * Phase 6: deterministic simulation-vs-reality comparisons.
 *
 * Predictions come from saved Phase 5 experiment snapshots. Measurements keep
 * their original units. Only compatible quantities are compared, percentages
 * are calculated only when conditions are equivalent, and original simulation
 * configurations are preserved by deep copy.
 */

import type { EngineeringProject } from "@/types/project";
import type { EngineeringExperiment } from "@/types/simulation";
import type {
  ComparisonDeviationLevel,
  MeasurementComparisonEntry,
  MeasurementComparisonStatus,
  MeasurementKind,
  MeasurementRecord,
  SimulationComparison,
  SimulationExperimentComparison,
  SimulationSnapshot,
} from "@/types/build";
import type { BuildAssistantResponse } from "@/types/ai";
import { createId } from "@/lib/utils/id";
import {
  getUnitDefinition,
  convertUnitValue,
  formatMeasurementValue,
  toCanonicalMeasurement,
} from "./units";
import { appendBuildHistory, ensureBuildWorkspace, saveBuildWorkspace } from "./workspace";
import { makeBuildHistoryEvent, cleanText } from "./shared";

/** Deterministic review thresholds for comparable differences (not statistical tests). */
export const COMPARISON_NOTABLE_DEVIATION_PERCENT = 10;
export const COMPARISON_LARGE_DEVIATION_PERCENT = 20;

function assessDeviation(
  comparable: boolean,
  percentDifference: number | null,
): { level: ComparisonDeviationLevel; note: string | null } {
  if (!comparable || percentDifference == null || !Number.isFinite(percentDifference)) {
    return { level: "not-assessed", note: null };
  }
  if (percentDifference >= COMPARISON_LARGE_DEVIATION_PERCENT) {
    return {
      level: "large",
      note: `Large difference: ${percentDifference.toFixed(1)}% (at or above the ${COMPARISON_LARGE_DEVIATION_PERCENT}% review threshold). Review the possible explanations below; this is a review flag, not a statistical significance test.`,
    };
  }
  if (percentDifference >= COMPARISON_NOTABLE_DEVIATION_PERCENT) {
    return {
      level: "notable",
      note: `Notable difference: ${percentDifference.toFixed(1)}% (at or above the ${COMPARISON_NOTABLE_DEVIATION_PERCENT}% review threshold). Check measurement conditions and the possible explanations below.`,
    };
  }
  return { level: "low", note: null };
}

/** Preferred steady-state simulation outputs for measurement kinds. */
export const SIMULATION_MEASUREMENT_OUTPUTS: Record<string, Partial<Record<MeasurementKind, string[]>>> = {
  "dc-motor": {
    "motor-speed": ["steadyStateRpm", "steadyStateSpeedRadPerS"],
    current: ["steadyStateCurrentA"],
    torque: ["steadyStateTorqueNm"],
    power: ["electricalPowerW", "mechanicalPowerW"],
  },
  "dc-circuit": {
    voltage: ["resistor1VoltageDropV", "resistor2VoltageDropV", "resistor3VoltageDropV"],
    current: ["totalCurrentA"],
    power: ["totalPowerW"],
    resistance: ["equivalentResistanceOhm"],
  },
  "rover-movement": {
    distance: ["distanceTraveledM", "finalX", "finalY"],
    speed: ["averageSpeedMps"],
  },
  "battery-life": {
    current: ["averageBatteryCurrentMa", "averageLoadCurrentMa"],
    power: ["loadPowerW", "batteryPowerW"],
    time: ["estimatedRuntimeHours", "continuousOnlyRuntimeHours"],
  },
  projectile: {
    distance: ["rangeM", "maxHeightM"],
    time: ["flightTimeS"],
    speed: ["impactSpeedMps"],
  },
};

export function preferredSimulationOutputId(
  simulationId: string,
  measurement: Pick<MeasurementRecord, "kind" | "dimension">,
  availableOutputs: { id: string; unit: string }[],
): string | null {
  const preferred = SIMULATION_MEASUREMENT_OUTPUTS[simulationId]?.[measurement.kind] ?? [];
  for (const id of preferred) {
    const output = availableOutputs.find((item) => item.id === id);
    if (!output) continue;
    const outputDimension = getUnitDefinition(output.unit)?.dimension ?? null;
    if (outputDimension === measurement.dimension) return id;
  }
  return null;
}

function isSteadyStateOutput(id: string, label: string): boolean {
  return id.startsWith("steadyState") || /steady[- ]state/i.test(label);
}

function outputModeLabel(id: string, label: string): "steady-state" | "transient" {
  if (isSteadyStateOutput(id, label)) return "steady-state";
  if (/end of simulation|starting|impact|flight|time to|range|maximum/i.test(`${id} ${label}`)) {
    return "transient";
  }
  return "steady-state";
}

function buildEntry(
  measurement: MeasurementRecord,
  experiment: SimulationSnapshot,
  overrideOutputId: string | null | undefined,
): MeasurementComparisonEntry {
  const result = experiment.result;
  const preferredId =
    overrideOutputId !== undefined
      ? overrideOutputId
      : preferredSimulationOutputId(experiment.simulationId, measurement, result.outputs);
  const output = preferredId ? result.outputs.find((item) => item.id === preferredId) ?? null : null;
  const base: MeasurementComparisonEntry = {
    measurementId: measurement.id,
    measurementName: measurement.name,
    measuredValue: measurement.value,
    measuredUnit: measurement.unit,
    measurementMode: measurement.mode,
    simulationOutputId: preferredId,
    simulationOutputLabel: output?.label ?? null,
    predictedValue: output?.value ?? null,
    predictedUnit: output?.unit ?? null,
    predictedConvertedToMeasurementUnit: null,
    difference: null,
    differenceUnit: measurement.unit,
    percentDifference: null,
    status: "missing-prediction",
    comparable: false,
    notes: [],
    measurementConditions: measurement.conditions,
    measurementInstrument: measurement.instrument,
    measurementRecordedAt: measurement.timestamp,
    measurementValueKind: measurement.valueKind,
    deviationLevel: "not-assessed",
    deviationNote: null,
  };

  const computedCanonical = toCanonicalMeasurement(
    measurement.kind,
    measurement.unit,
    measurement.value,
  );
  if (
    !Number.isFinite(measurement.value) ||
    !Number.isFinite(measurement.canonicalValue) ||
    !computedCanonical ||
    !Number.isFinite(computedCanonical.canonicalValue) ||
    !measurement.dimension ||
    measurement.dimension !== computedCanonical.dimension
  ) {
    return {
      ...base,
      status: "invalid-measurement",
      comparable: false,
      notes: [
        "This measurement record is incomplete or invalid (non-finite value or inconsistent unit/dimension). It cannot be compared safely. Edit or re-record it first.",
      ],
    };
  }
  if (!preferredId || !output) {
    return {
      ...base,
      notes: [
        "No compatible simulation output is mapped for this measurement kind in the selected simulation. Choose a different simulation or measurement kind.",
      ],
    };
  }
  if (output.value == null || !Number.isFinite(output.value)) {
    return {
      ...base,
      notes: ["The selected simulation output has no calculated value for this experiment configuration."],
    };
  }
  const outputDimension = getUnitDefinition(output.unit)?.dimension ?? null;
  if (!outputDimension || outputDimension !== measurement.dimension) {
    return {
      ...base,
      status: "incompatible-units",
      notes: [
        `Simulation output "${output.label}" uses ${output.unit || "no unit"} (${outputDimension ?? "unknown dimension"}), which is not compatible with the measurement dimension (${measurement.dimension}).`,
      ],
    };
  }
  const predictedConverted = convertUnitValue(output.value, output.unit, measurement.unit);
  const canonicalPredicted = convertUnitValue(output.value, output.unit, measurement.canonicalUnit);
  if (
    predictedConverted == null ||
    !Number.isFinite(predictedConverted) ||
    canonicalPredicted == null ||
    !Number.isFinite(canonicalPredicted)
  ) {
    return {
      ...base,
      status: "incompatible-units",
      notes: [`Could not convert ${output.unit} to ${measurement.unit} without changing the measured quantity.`],
    };
  }
  // Subtract converted values directly so affine units (for example °C and °F)
  // give the correct interval difference instead of a converted absolute value.
  const differenceInMeasurementUnit = measurement.value - predictedConverted;
  if (!Number.isFinite(differenceInMeasurementUnit)) {
    return {
      ...base,
      status: "incompatible-units",
      notes: ["The converted difference is not a finite number, so this comparison is withheld."],
    };
  }
  const outputMode = outputModeLabel(output.id, output.label);
  let status: MeasurementComparisonStatus = "comparable";
  const notes: string[] = [];
  if (outputMode === "steady-state" && (measurement.mode === "transient" || measurement.mode === "peak")) {
    status = "transient-vs-steady-state";
    notes.push(
      `The simulation predicts a steady-state value, but this measurement is labeled ${measurement.mode}. Do not treat a direct percentage difference as meaningful.`,
    );
  } else if (outputMode === "transient" && measurement.mode === "steady-state") {
    status = "transient-vs-steady-state";
    notes.push("The simulation output represents a transient or event value, while the measurement is labeled steady-state.");
  } else if (measurement.mode === "unspecified") {
    notes.push("Measurement mode was not specified. Confirm the value was recorded under steady conditions before relying on the difference.");
  }
  const comparable = status === "comparable";
  let percentDifference =
    comparable && Math.abs(predictedConverted) > 1e-12
      ? (Math.abs(measurement.value - predictedConverted) / Math.abs(predictedConverted)) * 100
      : null;
  if (percentDifference != null && !Number.isFinite(percentDifference)) {
    percentDifference = null;
    notes.push("Percentage difference could not be calculated reliably from these values and is withheld.");
  }
  if (comparable && percentDifference == null) {
    notes.push("Percentage difference is not mathematically meaningful because the predicted value is zero.");
  }
  if (comparable && percentDifference != null && measurement.dimension === "temperature") {
    notes.push("For temperatures, percentage difference depends on the unit scale; interpret it with care.");
  }
  const deviation = assessDeviation(comparable, percentDifference);
  return {
    ...base,
    predictedConvertedToMeasurementUnit: predictedConverted,
    difference: differenceInMeasurementUnit,
    differenceUnit: measurement.unit,
    percentDifference,
    status,
    comparable,
    notes,
    deviationLevel: deviation.level,
    deviationNote: deviation.note,
  };
}

export interface BuildSimulationComparisonInput {
  experiments: EngineeringExperiment[];
  measurements: MeasurementRecord[];
  conditionsEquivalent?: "yes" | "partial" | "no" | "unknown";
  conditionNotes?: string;
  outputOverrides?: Record<string, string | null>;
}

function discrepancySourcesFor(simulationIds: string[], measurementKinds: MeasurementKind[]): string[] {
  const sources = new Set<string>([
    "Mechanical friction and unmodeled load in the physical build",
    "Electrical resistance in wires, connectors, and contacts",
    "Component tolerances and manufacturer variation",
    "Measurement error, instrument accuracy, and reading timing",
    "Environmental conditions such as temperature, supply voltage, or surface",
    "Incorrect or incomplete model assumptions",
    "Model simplifications",
    "Assembly problems such as loose fasteners, misalignment, or wiring errors",
  ]);
  if (simulationIds.includes("dc-motor")) {
    sources.add("Motor constants derived from catalog gearmotor ratings are approximations, not datasheet Kt/Ke/R values");
    sources.add("Supply voltage sag under load and driver voltage drop");
    sources.add("Gearbox efficiency and static friction are not modeled");
  }
  if (simulationIds.includes("dc-circuit")) {
    sources.add("Resistor tolerance, contact resistance, and supply internal resistance");
  }
  if (simulationIds.includes("rover-movement")) {
    sources.add("Wheel slip, floor surface, and real obstacle geometry differ from the kinematic arena");
  }
  if (simulationIds.includes("battery-life")) {
    sources.add("Battery discharge curve, temperature, and self-discharge differ from the linear estimate");
  }
  if (simulationIds.includes("projectile")) {
    sources.add("Air drag, wind, launch speed variation, and non-point mass effects");
  }
  if (measurementKinds.includes("temperature")) {
    sources.add("Warming during operation changes resistance and performance");
  }
  return Array.from(sources);
}

/** Pure comparison builder. Never modifies the experiment or measurement objects. */
export function buildSimulationComparison(
  projectId: string,
  input: BuildSimulationComparisonInput,
  timestamp: string,
): SimulationComparison {
  const experiments = input.experiments.map(
    (experiment) => JSON.parse(JSON.stringify(experiment)) as EngineeringExperiment,
  );
  const measurements = input.measurements.map((measurement) => ({ ...measurement }));
  const conditionsEquivalent = input.conditionsEquivalent ?? "unknown";
  const snapshots: SimulationSnapshot[] = experiments.map((experiment) => ({
    experimentId: experiment.id,
    experimentName: experiment.name,
    simulationId: experiment.simulationId,
    simulationName: experiment.simulationName,
    modelVersion: experiment.modelVersion,
    modelKind: experiment.result.modelKind,
    modelLabel: experiment.result.modelLabel,
    configuration: JSON.parse(JSON.stringify(experiment.configuration)),
    result: JSON.parse(JSON.stringify(experiment.result)),
    capturedAt: timestamp,
    experimentCreatedAt: experiment.createdAt,
    experimentUpdatedAt: experiment.updatedAt,
    outdated: Boolean(experiment.invalidatedByChangeId),
    invalidationReason: experiment.invalidationReason ?? null,
  }));
  const comparisons: SimulationExperimentComparison[] = snapshots.map((snapshot) => ({
    experimentId: snapshot.experimentId,
    experimentName: snapshot.experimentName,
    entries: measurements.map((measurement) => {
      const entry = buildEntry(measurement, snapshot, input.outputOverrides?.[measurement.id]);
      if (!entry.comparable) return entry;
      if (conditionsEquivalent === "no") {
        return {
          ...entry,
          status: "not-equivalent" as const,
          comparable: false,
          percentDifference: null,
          deviationLevel: "not-assessed" as const,
          deviationNote: null,
          notes: [
            ...entry.notes,
            "The experimental conditions were marked as not equivalent to the simulation conditions, so this comparison is shown for reference only.",
          ],
        };
      }
      if (conditionsEquivalent !== "yes") {
        return {
          ...entry,
          percentDifference: null,
          deviationLevel: "not-assessed" as const,
          deviationNote: null,
          notes: [
            ...entry.notes,
            conditionsEquivalent === "partial"
              ? "Experimental conditions only partially match the simulation. Percentage difference is withheld; treat the raw difference as approximate."
              : "Experimental conditions were not confirmed as equivalent to the simulation. Percentage difference is withheld; treat the raw difference as approximate.",
          ],
        };
      }
      return entry;
    }),
  }));
  const allEntries = comparisons.flatMap((item) => item.entries);
  const hasUsablePrediction = allEntries.some(
    (entry) =>
      entry.status !== "missing-prediction" &&
      entry.status !== "incompatible-units" &&
      entry.status !== "invalid-measurement",
  );
  const cautionNotes: string[] = [];
  if (snapshots.length === 0) {
    cautionNotes.push("No saved simulation experiment was selected. Save an experiment in the Simulation Lab, then compare it with measurements.");
  }
  if (measurements.length === 0) {
    cautionNotes.push("No measurement was selected. Record a physical measurement first.");
  }
  if (conditionsEquivalent === "no") {
    cautionNotes.push("Conditions are not equivalent. Differences and percentages are withheld.");
  } else if (conditionsEquivalent === "partial" || conditionsEquivalent === "unknown") {
    cautionNotes.push("Conditions are not confirmed as equivalent. Treat any difference as approximate.");
  }
  if (allEntries.some((entry) => entry.status === "transient-vs-steady-state")) {
    cautionNotes.push("At least one measurement does not match the steady-state or transient definition of its simulation output.");
  }
  if (allEntries.some((entry) => entry.status === "invalid-measurement")) {
    cautionNotes.push("At least one measurement record is incomplete or invalid; it was not compared. Edit or re-record it safely.");
  }
  const largeDeviationCount = allEntries.filter((entry) => entry.deviationLevel === "large").length;
  if (largeDeviationCount > 0) {
    cautionNotes.push(
      `${largeDeviationCount} comparable row${largeDeviationCount === 1 ? "" : "s"} show a large difference (at or above ${COMPARISON_LARGE_DEVIATION_PERCENT}%). This is a review threshold, not statistical significance; check possible explanations and measurement conditions.`,
    );
  }
  if (
    conditionsEquivalent === "yes" &&
    allEntries.some((entry) => entry.percentDifference == null && entry.comparable)
  ) {
    cautionNotes.push("Some percentage differences are not meaningful because the predicted value is zero.");
  }
  const multiExperiment = new Set(snapshots.map((snapshot) => snapshot.simulationId)).size > 1;
  if (multiExperiment) {
    cautionNotes.push("Experiments from different simulation models are compared side by side; each row keeps its own model version and assumptions.");
  }
  const status: SimulationComparison["status"] =
    snapshots.length === 0 || measurements.length === 0
      ? "missing-simulation-data"
      : hasUsablePrediction
        ? "ready"
        : "no-compatible-measurements";
  const assumptions = Array.from(
    new Set(snapshots.flatMap((snapshot) => snapshot.result.assumptions)),
  ).slice(0, 12);
  const limitations = Array.from(
    new Set(snapshots.flatMap((snapshot) => snapshot.result.limitations)),
  ).slice(0, 12);
  return {
    id: createId("cmp"),
    projectId,
    createdAt: timestamp,
    measurementIds: measurements.map((item) => item.id),
    experimentIds: snapshots.map((item) => item.experimentId),
    experiments: snapshots,
    comparisons,
    conditionNotes: cleanText(input.conditionNotes, 500),
    conditionsEquivalent,
    assumptions,
    limitations,
    possibleDiscrepancySources: discrepancySourcesFor(
      snapshots.map((snapshot) => snapshot.simulationId),
      measurements.map((measurement) => measurement.kind),
    ),
    cautionNotes,
    status,
  };
}

export interface CreateSimulationComparisonInput {
  experimentIds: string[];
  measurementIds: string[];
  conditionsEquivalent?: "yes" | "partial" | "no" | "unknown";
  conditionNotes?: string;
  outputOverrides?: Record<string, string | null>;
}

export function createSimulationComparison(
  project: EngineeringProject,
  input: CreateSimulationComparisonInput,
  now?: string,
): { project: EngineeringProject; comparison: SimulationComparison } {
  const timestamp = now ?? new Date().toISOString();
  const workspace = ensureBuildWorkspace(project, timestamp);
  const experimentIds = Array.from(new Set(input.experimentIds)).slice(0, 4);
  if (experimentIds.length === 0) {
    throw new Error("Select at least one saved simulation experiment to compare.");
  }
  const experiments = experimentIds.map((id) => {
    const found = (project.experiments ?? []).find((experiment) => experiment.id === id);
    if (!found) throw new Error("A selected simulation experiment was not found in this project.");
    return found;
  });
  if (experiments.some((experiment) => exerciseMissing(experiment))) {
    throw new Error("A selected simulation experiment has no recorded output data.");
  }
  const measurementIds = Array.from(new Set(input.measurementIds)).slice(0, 12);
  if (measurementIds.length === 0) {
    throw new Error("Select at least one measurement to compare with the simulation.");
  }
  const measurements = measurementIds.map((id) => {
    const found = workspace.measurements.find((measurement) => measurement.id === id);
    if (!found) throw new Error("A selected measurement was not found in this project.");
    return found;
  });
  const comparison = buildSimulationComparison(
    project.id,
    {
      experiments,
      measurements,
      conditionsEquivalent: input.conditionsEquivalent,
      conditionNotes: input.conditionNotes,
      outputOverrides: input.outputOverrides,
    },
    timestamp,
  );
  const nextWorkspace = appendBuildHistory(
    {
      ...workspace,
      comparisons: [comparison, ...workspace.comparisons].slice(0, 30),
      updatedAt: timestamp,
    },
    [
      makeBuildHistoryEvent({
        at: timestamp,
        kind: "simulation-compared",
        title: `Simulation compared with reality: ${experiments.map((experiment) => experiment.simulationName).join(", ")}`,
        detail: `${measurements.length} measurement${measurements.length === 1 ? "" : "s"} against ${experiments.length} experiment${experiments.length === 1 ? "" : "s"}. Conditions: ${comparison.conditionsEquivalent}.`,
        referenceId: comparison.id,
      }),
    ],
  );
  return {
    project: saveBuildWorkspace(project, nextWorkspace, timestamp),
    comparison,
  };
}

function exerciseMissing(experiment: EngineeringExperiment): boolean {
  return !experiment.result || !Array.isArray(experiment.result.outputs) || experiment.result.outputs.length === 0;
}

export function attachComparisonAiAnalysis(
  project: EngineeringProject,
  comparisonId: string,
  analysis: BuildAssistantResponse,
  now?: string,
): EngineeringProject {
  const timestamp = now ?? new Date().toISOString();
  const workspace = ensureBuildWorkspace(project, timestamp);
  if (!workspace.comparisons.some((item) => item.id === comparisonId)) {
    throw new Error("That simulation comparison was not found.");
  }
  return saveBuildWorkspace(
    project,
    {
      ...workspace,
      comparisons: workspace.comparisons.map((item) =>
        item.id === comparisonId ? { ...item, aiAnalysis: analysis } : item,
      ),
      updatedAt: timestamp,
    },
    timestamp,
  );
}

export function deleteSimulationComparison(
  project: EngineeringProject,
  comparisonId: string,
  now?: string,
): EngineeringProject {
  const timestamp = now ?? new Date().toISOString();
  const workspace = ensureBuildWorkspace(project, timestamp);
  if (!workspace.comparisons.some((item) => item.id === comparisonId)) {
    throw new Error("That simulation comparison was not found.");
  }
  return saveBuildWorkspace(
    project,
    { ...workspace, comparisons: workspace.comparisons.filter((item) => item.id !== comparisonId), updatedAt: timestamp },
    timestamp,
  );
}

export function formatComparisonDifference(entry: MeasurementComparisonEntry): string {
  if (entry.predictedValue == null || entry.predictedConvertedToMeasurementUnit == null) return "No prediction";
  if (entry.difference == null || !Number.isFinite(entry.difference)) return "Not available";
  const sign = entry.difference > 0 ? "+" : "";
  return `${sign}${formatMeasurementValue(entry.difference, entry.measuredUnit)}`;
}

export function formatPercentDifference(entry: MeasurementComparisonEntry): string {
  if (entry.percentDifference == null || !Number.isFinite(entry.percentDifference)) return "—";
  return `${entry.percentDifference.toFixed(2)}%`;
}

/** Derive a deviation level for older saved comparisons that predate the field. */
export function comparisonDeviationLevel(entry: MeasurementComparisonEntry): ComparisonDeviationLevel {
  if (entry.deviationLevel) return entry.deviationLevel;
  if (!entry.comparable || entry.percentDifference == null || !Number.isFinite(entry.percentDifference)) {
    return "not-assessed";
  }
  if (entry.percentDifference >= COMPARISON_LARGE_DEVIATION_PERCENT) return "large";
  if (entry.percentDifference >= COMPARISON_NOTABLE_DEVIATION_PERCENT) return "notable";
  return "low";
}

export function comparisonDeviationLabel(level: ComparisonDeviationLevel): string {
  switch (level) {
    case "large":
      return `Large difference (≥${COMPARISON_LARGE_DEVIATION_PERCENT}%)`;
    case "notable":
      return `Notable difference (≥${COMPARISON_NOTABLE_DEVIATION_PERCENT}%)`;
    case "low":
      return "Below 10% review threshold";
    case "not-assessed":
      return "Deviation not assessed";
  }
}

export function comparisonDisplayStatus(status: MeasurementComparisonStatus): string {
  switch (status) {
    case "comparable":
      return "Comparable";
    case "transient-vs-steady-state":
      return "Steady-state vs transient mismatch";
    case "incompatible-units":
      return "Incompatible units";
    case "missing-prediction":
      return "Missing simulation prediction";
    case "not-equivalent":
      return "Conditions not equivalent";
    case "invalid-measurement":
      return "Invalid measurement";
  }
}
