/**
 * FORGE Studio Phase 4 deterministic simulation models.
 *
 * Internal engineering convention:
 * - lengths: metres (m)
 * - mass: kilograms (kg)
 * - force: newtons (N)
 * - torque: newton-metres (N·m)
 * - speed: metres per second (m/s) or radians per second (rad/s)
 * - electrical: amperes (A), volts (V), watts (W), watt-hours (Wh)
 * - time: seconds (s)
 *
 * Configuration fields keep explicit unit suffixes (Deg, Kg, Ml, etc.) so the
 * presentation layer can edit student-friendly values without mixing units.
 */

export const STUDIO_SIMULATION_TYPES = ["mechanical", "electrical", "structural"] as const;
export type StudioSimulationType = (typeof STUDIO_SIMULATION_TYPES)[number];

export const STUDIO_SIMULATION_TYPE_LABELS: Record<StudioSimulationType, string> = {
  mechanical: "Mechanical performance",
  electrical: "Electrical power & battery",
  structural: "Structural load & stability",
};

export const STUDIO_SIMULATION_MODEL_VERSIONS: Record<StudioSimulationType, string> = {
  mechanical: "studio-mechanical-1.0",
  electrical: "studio-electrical-1.0",
  structural: "studio-structural-1.0",
};

/** How a data value was obtained. Unknown values are never silently replaced. */
export type StudioSimulationDataSource =
  | "verified"
  | "catalog"
  | "user"
  | "estimated"
  | "assumed"
  | "unknown";

export const STUDIO_SIMULATION_SOURCE_LABELS: Record<StudioSimulationDataSource, string> = {
  verified: "Verified",
  catalog: "Catalog-provided",
  user: "User-provided",
  estimated: "Estimated",
  assumed: "Assumed",
  unknown: "Unknown",
};

export interface StudioSimulationInput {
  id: string;
  label: string;
  /** Display-ready value. Numeric values stay in the stated unit. */
  value: number | string | null;
  unit: string;
  source: StudioSimulationDataSource;
  detail?: string;
}

export interface StudioSimulationOutput {
  id: string;
  label: string;
  /** SI value used by the deterministic engine, or null when not calculable. */
  value: number | string | null;
  unit: string;
  source: StudioSimulationDataSource;
  detail?: string;
}

export interface StudioSimulationContribution {
  instanceId: string;
  name: string;
  role:
    | "battery"
    | "motor"
    | "driver"
    | "controller"
    | "sensor"
    | "load"
    | "wheel"
    | "component";
  currentA?: number | null;
  powerW?: number | null;
  massKg?: number | null;
  torqueNm?: number | null;
  source: StudioSimulationDataSource;
  note?: string;
}

export type StudioMechanicalSurface = "smooth" | "wood" | "carpet" | "gravel";
export type StudioMechanicalOperatingCondition = "intermittent-start" | "continuous";

export interface StudioMechanicalConfig {
  surface: StudioMechanicalSurface;
  inclineAngleDeg: number;
  payloadMassKg: number;
  /** Fraction 0..1. Undefined/null uses the documented model default (0.70). */
  efficiencyFraction?: number | null;
  operatingCondition: StudioMechanicalOperatingCondition;
  /** Number of wheels driven by motors. Defaults to the number of placed wheels. */
  drivenWheelCount?: number | null;
  /** Optional total assembly mass override in kg. Must be labelled user-provided. */
  assemblyMassOverrideKg?: number | null;
}

export interface StudioElectricalConfig {
  operatingDurationMin: number;
  activeMotorCount?: number | null;
  motorLoadPercent: number;
  sensorActivityPercent: number;
  additionalLoadMa: number;
  /** Fraction 0..1. Undefined/null uses the documented model default (0.85). */
  usableBatteryFraction?: number | null;
}

export type StudioStructuralLoadDirection = "down" | "up";

export interface StudioStructuralConfig {
  appliedLoadN: number;
  loadDirection: StudioStructuralLoadDirection;
  /** Load position along Studio X in metres. Null/undefined uses center of mass. */
  loadPositionXM?: number | null;
  /** Support positions along Studio X in metres. Null/undefined uses assembly bounds. */
  supportLeftXM?: number | null;
  supportRightXM?: number | null;
  safetyFactorTarget: number;
  /** User-provided masses for components missing catalog mass, keyed by instance id (kg). */
  componentMassOverridesKg?: Record<string, number>;
}

export type StudioSimulationConfig =
  | StudioMechanicalConfig
  | StudioElectricalConfig
  | StudioStructuralConfig;

export interface StudioSimulationRequirement {
  id: string;
  label: string;
  detail: string;
  instanceIds: string[];
  action: "enter-mass" | "enter-value" | "inspect-component" | "select-component";
}

export interface StudioSimulationRun {
  id: string;
  projectId: string;
  designId: string;
  designRevision: number;
  designUpdatedAt: string;
  designFingerprint: string;
  simulationType: StudioSimulationType;
  modelVersion: string;
  scenarioName: string | null;
  configuration: StudioSimulationConfig;
  inputs: StudioSimulationInput[];
  outputs: StudioSimulationOutput[];
  contributions: StudioSimulationContribution[];
  assumptions: string[];
  warnings: string[];
  limitations: string[];
  missingInputs: string[];
  approximate: boolean;
  status: "completed" | "limited";
  reviewNeeded: boolean;
  reviewSummary: string | null;
  componentIds: string[];
  createdAt: string;
}

export interface StudioSimulationOutcome {
  available: boolean;
  requirements: StudioSimulationRequirement[];
  run: StudioSimulationRun | null;
}

export interface StudioSimulationEvaluationInput {
  projectId: string;
  design: {
    id: string;
    revision?: number;
    updatedAt?: string;
    components: ReadonlyArray<{
      id: string;
      catalogComponentId: string;
      position: { x: number; y: number; z: number };
      rotation: { x: number; y: number; z: number };
      scale: number;
      configuration?: Record<string, unknown>;
    }>;
    connections: ReadonlyArray<{
      id: string;
      sourceInstanceId: string;
      targetInstanceId: string;
      connectionType: string;
    }>;
  };
  config?: Partial<StudioSimulationConfig>;
  scenarioName?: string | null;
  now?: string;
  runId?: string;
}

/** Proposed design change. `apply` is present only when all values are grounded in catalog data. */
export interface StudioProposedDesignChange {
  id: string;
  simulationType: StudioSimulationType;
  title: string;
  reason: string;
  currentConfiguration: string;
  proposedConfiguration: string;
  expectedImpact: string;
  tradeoffs: string[];
  newCostUsd: number | null;
  costDeltaUsd: number | null;
  newMassG: number | null;
  massDeltaG: number | null;
  compatibilityConsequences: string[];
  kind: "component-replacement" | "guidance";
  apply?: {
    instanceId: string;
    catalogComponentId: string;
  };
}

export interface StudioSimulationRecommendation {
  id: string;
  title: string;
  detail: string;
  tradeoff?: string;
  proposedChanges: StudioProposedDesignChange[];
}

export interface StudioSimulationComparison {
  sameSimulationType: boolean;
  sameConfiguration: boolean;
  configurationDifferences: Array<{
    key: string;
    label: string;
    from: string;
    to: string;
  }>;
  outputComparisons: Array<{
    id: string;
    label: string;
    unit: string;
    from: number | string | null;
    to: number | string | null;
    delta: number | null;
    direction: "improved" | "worsened" | "neutral" | "unknown";
    note: string | null;
  }>;
  designChanged: boolean;
  summary: string;
}

export interface StudioSimulationAiExplanation {
  summary: string;
  calculatedResults: Array<{ label: string; statement: string }>;
  engineeringAssumptions: string[];
  suggestedImprovements: Array<{ title: string; rationale: string; tradeoff: string | null }>;
  requiresVerification: string[];
  limitations: string[];
}

/** Structured, deterministic context sent to the server-side AI explanation route. */
export interface StudioSimulationAiContext {
  projectTitle: string;
  simulationType: StudioSimulationType;
  designRevision: number;
  scenarioName: string | null;
  status: "completed" | "limited";
  approximate: boolean;
  inputs: Array<{
    label: string;
    value: number | string | null;
    unit: string;
    source: string;
  }>;
  outputs: Array<{
    label: string;
    value: number | string | null;
    unit: string;
    source: string;
    detail?: string | null;
  }>;
  assumptions: string[];
  warnings: string[];
  limitations: string[];
  improvements: Array<{
    title: string;
    detail: string;
    tradeoff?: string | null;
  }>;
}
