/**
 * FORGE Phase 5: Interactive Engineering Simulation Lab.
 *
 * Simulation definitions, validated parameters, deterministic engine results,
 * saved experiments, comparisons, and design-change proposals. All numerical
 * results come from deterministic TypeScript models, never from AI.
 */

import type { EngineeringDiscipline } from "./engineering";
import type { ProposedChange } from "./blueprint";

/* -------------------------------------------------------------------------- */
/* Definitions                                                                */
/* -------------------------------------------------------------------------- */

export const SIMULATION_CATEGORIES = [
  "robotics-electronics",
  "mechanical",
  "aerospace",
  "environmental",
] as const;
export type SimulationCategory = (typeof SIMULATION_CATEGORIES)[number];

export const SIMULATION_CATEGORY_LABELS: Record<SimulationCategory, string> = {
  "robotics-electronics": "Robotics & Electronics",
  mechanical: "Mechanical Engineering",
  aerospace: "Aerospace Engineering",
  environmental: "Environmental Engineering",
};

export const SIMULATION_MODEL_KINDS = [
  "analytical",
  "simplified-physical",
  "numerical-approximation",
  "illustrative-demonstration",
] as const;
export type SimulationModelKind = (typeof SIMULATION_MODEL_KINDS)[number];

export const SIMULATION_MODEL_KIND_LABELS: Record<SimulationModelKind, string> = {
  analytical: "Analytical model",
  "simplified-physical": "Simplified physical model",
  "numerical-approximation": "Numerical approximation",
  "illustrative-demonstration": "Illustrative demonstration",
};

export type SimulationParameterValue = number | string;
export type SimulationParameterValues = Record<string, SimulationParameterValue>;

export interface SimulationParameterSelectOption {
  value: string;
  label: string;
}

export interface SimulationParameter {
  id: string;
  label: string;
  description: string;
  unit: string;
  kind: "number" | "select";
  /** Inclusive numeric bounds. Required for `number` parameters. */
  min?: number;
  max?: number;
  /** Slider step for numeric parameters. */
  step?: number;
  options?: SimulationParameterSelectOption[];
  defaultValue: SimulationParameterValue;
  /** Advanced parameters are hidden behind progressive disclosure. */
  advanced?: boolean;
  /** True when the default is an illustrative example, not a verified spec. */
  illustrativeDefault?: boolean;
}

export interface SimulationEquationVariable {
  symbol: string;
  meaning: string;
  unit: string;
}

export interface SimulationEquation {
  id: string;
  title: string;
  expression: string;
  variables: SimulationEquationVariable[];
}

export interface SimulationAssumption {
  id: string;
  statement: string;
}

export interface SimulationOutputDefinition {
  id: string;
  label: string;
  unit: string;
  description: string;
}

export type SimulationVisualization = "chart" | "motor-diagram" | "circuit-diagram" | "rover-arena" | "trajectory" | "battery";

export interface SimulationDefinition {
  id: string;
  name: string;
  category: SimulationCategory;
  disciplines: EngineeringDiscipline[];
  summary: string;
  purpose: string;
  modelKind: SimulationModelKind;
  modelLabel: string;
  modelVersion: string;
  parameters: SimulationParameter[];
  equations: SimulationEquation[];
  assumptions: SimulationAssumption[];
  limitations: string[];
  outputs: SimulationOutputDefinition[];
  visualizations: SimulationVisualization[];
  /** Catalog categories that can supply project values to this simulation. */
  relatedCatalogCategories: string[];
}

export interface SimulationModelVersion {
  simulationId: string;
  version: string;
  releasedAt: string;
  notes: string;
}

/* -------------------------------------------------------------------------- */
/* Deterministic results                                                      */
/* -------------------------------------------------------------------------- */

export interface SimulationOutput {
  id: string;
  label: string;
  value: number | null;
  unit: string;
  note?: string | null;
}

export interface SimulationSeriesPoint {
  x: number;
  y: number;
  /** Optional heading in radians (used by the rover trail). */
  heading?: number;
}

export interface SimulationSeries {
  id: string;
  label: string;
  xLabel: string;
  xUnit: string;
  yLabel: string;
  yUnit: string;
  points: SimulationSeriesPoint[];
}

export const SIMULATION_EVENT_KINDS = [
  "collision",
  "sensor-detection",
  "obstacle-avoidance",
  "ground-impact",
  "model-warning",
] as const;
export type SimulationEventKind = (typeof SIMULATION_EVENT_KINDS)[number];

export interface SimulationEvent {
  id: string;
  kind: SimulationEventKind;
  /** Time in seconds from the start of the simulation. */
  time: number;
  label: string;
  detail: string;
}

export interface RoverObstacle {
  id: string;
  x: number;
  y: number;
  radius: number;
}

export interface SimulationArena {
  widthM: number;
  heightM: number;
}

export interface SimulationScenario {
  kind: "rover-arena" | "trajectory" | "none";
  arena?: SimulationArena;
  obstacles?: RoverObstacle[];
}

export interface SimulationRunOptions {
  /** Rover obstacles to use instead of the illustrative default obstacle. */
  obstacles?: RoverObstacle[];
  /** Parameter source metadata supplied by the UI or project loader. */
  parameterSources?: Record<string, ParameterSourceInfo>;
  /** Injectable timestamp for deterministic tests. */
  now?: string;
}

export type ParameterSourceKind =
  | "definition-default"
  | "illustrative"
  | "project-data"
  | "catalog-derived"
  | "student"
  | "experiment";

export interface ParameterSourceInfo {
  source: ParameterSourceKind;
  label: string;
  note?: string;
}

export interface SimulationResult {
  simulationId: string;
  definitionName: string;
  modelVersion: string;
  modelKind: SimulationModelKind;
  modelLabel: string;
  computedAt: string;
  status: "completed";
  parameters: SimulationParameterValues;
  parameterSources: Record<string, ParameterSourceInfo>;
  outputs: SimulationOutput[];
  series: SimulationSeries[];
  events: SimulationEvent[];
  scenario: SimulationScenario;
  warnings: string[];
  assumptions: string[];
  limitations: string[];
}

export interface SimulationValidationIssue {
  parameterId: string;
  message: string;
}

/* -------------------------------------------------------------------------- */
/* Project-loaded inputs                                                      */
/* -------------------------------------------------------------------------- */

export interface LoadedSimulationInput {
  parameters: SimulationParameterValues;
  sources: Record<string, ParameterSourceInfo>;
  loadedNotes: string[];
  missingInformation: string[];
}

/* -------------------------------------------------------------------------- */
/* Experiments                                                                */
/* -------------------------------------------------------------------------- */

export interface ExperimentConfiguration {
  simulationId: string;
  modelVersion: string;
  parameters: SimulationParameterValues;
  obstacles?: RoverObstacle[];
}

export interface EngineeringExperiment {
  id: string;
  name: string;
  hypothesis: string;
  notes: string;
  simulationId: string;
  simulationName: string;
  modelVersion: string;
  projectId: string | null;
  projectTitle: string | null;
  subsystemId: string | null;
  subsystemName: string | null;
  taskId: string | null;
  taskTitle: string | null;
  configuration: ExperimentConfiguration;
  result: SimulationResult;
  assumptions: string[];
  limitations: string[];
  createdAt: string;
  updatedAt: string;
  appliedChangeId?: string | null;
  supportingChangeIds?: string[];
  /** Set when an approved design change made this saved prediction outdated. */
  invalidatedByChangeId?: string | null;
  invalidatedAt?: string | null;
  invalidationReason?: string | null;
}

export interface ExperimentComparisonDifference {
  key: string;
  label: string;
  unit: string;
  values: (number | string | null)[];
  changed: boolean;
}

export interface ExperimentComparisonSeries {
  experimentId: string;
  experimentName: string;
  series: SimulationSeries[];
}

export interface ExperimentComparison {
  simulationId: string;
  simulationName: string;
  experimentIds: string[];
  changedParameterIds: string[];
  parameterDifferences: ExperimentComparisonDifference[];
  outputDifferences: ExperimentComparisonDifference[];
  seriesByExperiment: ExperimentComparisonSeries[];
  multipleVariablesChanged: boolean;
  caution: string | null;
  notes: string[];
  assumptions: string[];
  modelVersions: string[];
}

export interface ReloadedExperiment {
  experiment: EngineeringExperiment;
  /** True when the saved result was produced by a different engine version. */
  modelVersionChanged: boolean;
  currentModelVersion: string;
  note: string;
}

/* -------------------------------------------------------------------------- */
/* Design change proposals                                                    */
/* -------------------------------------------------------------------------- */

export interface DesignChangeEvidenceItem {
  label: string;
  value: string;
}

export interface DesignChangeParameterRecommendation {
  parameterId: string;
  label: string;
  currentValue: string;
  suggestedValue: string;
  reason: string;
}

export interface DesignChangeProposal {
  id: string;
  simulationId: string;
  simulationName: string;
  experimentId: string | null;
  title: string;
  summary: string;
  reasoning: string[];
  evidence: DesignChangeEvidenceItem[];
  tradeoffs: string[];
  affectedSubsystems: string[];
  /** Deterministic project changes that can be previewed and approved. */
  proposedChanges: ProposedChange[];
  parameterRecommendations: DesignChangeParameterRecommendation[];
  requiresApproval: true;
  createdAt: string;
}

/* -------------------------------------------------------------------------- */
/* Engine internal contracts                                                  */
/* -------------------------------------------------------------------------- */

export interface SimulationRunnerContext {
  obstacles?: RoverObstacle[];
}

export interface SimulationRunnerOutput {
  outputs: SimulationOutput[];
  series: SimulationSeries[];
  events: SimulationEvent[];
  warnings: string[];
  scenario: SimulationScenario;
  /** Runner-specific model label/kind overrides (for example no-drag vs drag). */
  modelKind?: SimulationModelKind;
  modelLabel?: string;
}

export interface SimulationModelModule {
  definition: SimulationDefinition;
  run(parameters: SimulationParameterValues, context: SimulationRunnerContext): SimulationRunnerOutput;
}

export interface SimulationModelVersionEntry extends SimulationModelVersion {
  kind: SimulationModelKind;
}
