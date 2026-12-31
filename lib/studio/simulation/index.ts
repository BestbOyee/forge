/** Studio simulation registry, scenario presets, and public dispatch API. */

import type { StudioComponentInstance } from "@/types/studio";
import type {
  StudioElectricalConfig,
  StudioMechanicalConfig,
  StudioSimulationConfig,
  StudioSimulationEvaluationInput,
  StudioSimulationOutcome,
  StudioSimulationType,
  StudioStructuralConfig,
} from "@/types/studio-simulation";
import { STUDIO_SIMULATION_TYPES } from "@/types/studio-simulation";
import { getBoundsForInstances } from "@/lib/studio/spatial";
import {
  DEFAULT_MECHANICAL_CONFIG,
  runMechanicalSimulation,
} from "./mechanical";
import {
  DEFAULT_ELECTRICAL_CONFIG,
  runElectricalSimulation,
} from "./electrical";
import {
  DEFAULT_STRUCTURAL_CONFIG,
  runStructuralSimulation,
} from "./structural";
import {
  cmToM,
  minutesToSeconds,
  roundValue,
} from "./units";
import type { CatalogLookup, StudioDesignInput } from "./shared";

export interface StudioSimulationTypeInfo {
  type: StudioSimulationType;
  label: string;
  shortLabel: string;
  purpose: string;
  requires: string[];
}

export const STUDIO_SIMULATION_TYPE_INFO: Record<StudioSimulationType, StudioSimulationTypeInfo> = {
  mechanical: {
    type: "mechanical",
    label: "Mechanical performance",
    shortLabel: "Mechanical",
    purpose: "Estimate torque, wheel speed, tractive force, incline load, and simplified acceleration.",
    requires: [
      "At least one DC motor with catalog stall torque and no-load speed",
      "At least one wheel with a positive catalog diameter",
      "Component masses or a user-provided total assembly mass",
    ],
  },
  electrical: {
    type: "electrical",
    label: "Electrical power & battery",
    shortLabel: "Electrical",
    purpose: "Estimate current demand, power, battery energy, runtime, voltage compatibility, and current limits.",
    requires: [
      "A battery with catalog voltage and capacity",
      "Active motor current ratings or other electrical load data",
      "Component supply/motor voltage ranges for compatibility checks",
    ],
  },
  structural: {
    type: "structural",
    label: "Structural load & stability",
    shortLabel: "Structural",
    purpose: "Estimate center of mass, weight, support reactions, moments, and simple stability.",
    requires: [
      "Component masses (catalog or user-provided)",
      "Valid component placement geometry",
      "Two support positions along Studio X (defaults to assembly bounds)",
    ],
  },
};

export function getDefaultSimulationConfig(
  type: StudioSimulationType,
): StudioSimulationConfig {
  if (type === "mechanical") return { ...DEFAULT_MECHANICAL_CONFIG };
  if (type === "electrical") return { ...DEFAULT_ELECTRICAL_CONFIG };
  return {
    ...DEFAULT_STRUCTURAL_CONFIG,
    componentMassOverridesKg: {},
  };
}

export interface StudioSimulationScenarioPreset {
  id: string;
  name: string;
  description: string;
  config: StudioSimulationConfig;
}

function structuralBounds(design: StudioDesignInput | undefined): {
  leftM: number;
  rightM: number;
} | null {
  if (!design || design.components.length === 0) return null;
  try {
    const bounds = getBoundsForInstances(
      design.components as unknown as StudioComponentInstance[],
    ).bounds;
    if (!bounds) return null;
    return { leftM: cmToM(bounds.min.x), rightM: cmToM(bounds.max.x) };
  } catch {
    return null;
  }
}

export function listSimulationScenarios(
  type: StudioSimulationType,
  design?: StudioDesignInput,
): StudioSimulationScenarioPreset[] {
  if (type === "mechanical") {
    const base: StudioMechanicalConfig = {
      ...DEFAULT_MECHANICAL_CONFIG,
    };
    return [
      {
        id: "flat",
        name: "Flat surface",
        description: "Smooth hard floor, 0° incline, no extra payload.",
        config: { ...base, surface: "smooth", inclineAngleDeg: 0, payloadMassKg: 0 },
      },
      {
        id: "moderate-incline",
        name: "Moderate incline",
        description: "Wood/laminate, 15° incline, no extra payload.",
        config: { ...base, surface: "wood", inclineAngleDeg: 15, payloadMassKg: 0 },
      },
      {
        id: "steep-incline",
        name: "Steep incline",
        description: "Low-pile carpet, 30° incline, no extra payload.",
        config: { ...base, surface: "carpet", inclineAngleDeg: 30, payloadMassKg: 0 },
      },
      {
        id: "extra-payload",
        name: "Additional payload",
        description: "Flat smooth floor with 0.5 kg extra payload.",
        config: { ...base, surface: "smooth", inclineAngleDeg: 0, payloadMassKg: 0.5 },
      },
    ];
  }
  if (type === "electrical") {
    const base: StudioElectricalConfig = { ...DEFAULT_ELECTRICAL_CONFIG };
    return [
      {
        id: "low-load",
        name: "Low load",
        description: "10% estimated motor load, 50% sensor activity, 30 min target.",
        config: {
          ...base,
          motorLoadPercent: 10,
          sensorActivityPercent: 50,
          operatingDurationMin: 30,
        },
      },
      {
        id: "typical-load",
        name: "Typical load",
        description: "30% estimated motor load, 100% sensor activity, 30 min target.",
        config: {
          ...base,
          motorLoadPercent: 30,
          sensorActivityPercent: 100,
          operatingDurationMin: 30,
        },
      },
      {
        id: "high-load",
        name: "High load",
        description: "70% estimated motor load, 100% sensor activity, 30 min target.",
        config: {
          ...base,
          motorLoadPercent: 70,
          sensorActivityPercent: 100,
          operatingDurationMin: 30,
        },
      },
      {
        id: "long-duration",
        name: "Longer operating duration",
        description: "30% motor load, 100% sensor activity, 120 min target.",
        config: {
          ...base,
          motorLoadPercent: 30,
          sensorActivityPercent: 100,
          operatingDurationMin: 120,
        },
      },
    ];
  }
  const base: StudioStructuralConfig = {
    ...DEFAULT_STRUCTURAL_CONFIG,
    componentMassOverridesKg: {},
  };
  const bounds = structuralBounds(design);
  const offsetLoadX = bounds
    ? roundValue(bounds.leftM + 0.8 * (bounds.rightM - bounds.leftM), 4)
    : 0.05;
  return [
    {
      id: "unloaded",
      name: "Unloaded",
      description: "Only component weight; load applied at center of mass for reference.",
      config: { ...base, appliedLoadN: 0, loadDirection: "down", loadPositionXM: null },
    },
    {
      id: "light-load",
      name: "Light load",
      description: "5 N downward load applied at the center of mass.",
      config: { ...base, appliedLoadN: 5, loadDirection: "down", loadPositionXM: null },
    },
    {
      id: "heavy-load",
      name: "Heavy load",
      description: "20 N downward load applied at the center of mass.",
      config: { ...base, appliedLoadN: 20, loadDirection: "down", loadPositionXM: null },
    },
    {
      id: "offset-load",
      name: "Offset load",
      description: "10 N downward load near the right side of the assembly.",
      config: {
        ...base,
        appliedLoadN: 10,
        loadDirection: "down",
        loadPositionXM: offsetLoadX,
      },
    },
  ];
}

export function simulationScenarioConfigLabel(
  type: StudioSimulationType,
  config: StudioSimulationConfig,
): string {
  const c = config as unknown as Record<string, unknown>;
  if (type === "mechanical") {
    return `${c.surface} · ${c.inclineAngleDeg}° · payload ${c.payloadMassKg} kg`;
  }
  if (type === "electrical") {
    return `${c.motorLoadPercent}% motor load · ${c.operatingDurationMin} min target · ${c.additionalLoadMa} mA extra`;
  }
  return `${c.appliedLoadN} N ${c.loadDirection} · SF target ${c.safetyFactorTarget}`;
}

export function isMechanicalConfig(
  type: StudioSimulationType,
  config: StudioSimulationConfig,
): config is StudioMechanicalConfig {
  void config;
  return type === "mechanical";
}

export function isElectricalConfig(
  type: StudioSimulationType,
  config: StudioSimulationConfig,
): config is StudioElectricalConfig {
  void config;
  return type === "electrical";
}

export function isStructuralConfig(
  type: StudioSimulationType,
  config: StudioSimulationConfig,
): config is StudioStructuralConfig {
  void config;
  return type === "structural";
}

export function runStudioSimulation(params: {
  type: StudioSimulationType;
  input: StudioSimulationEvaluationInput;
  catalogLookup?: CatalogLookup;
}): StudioSimulationOutcome {
  const { type, input, catalogLookup } = params;
  try {
    if (type === "mechanical") return runMechanicalSimulation(input, catalogLookup);
    if (type === "electrical") return runElectricalSimulation(input, catalogLookup);
    if (type === "structural") return runStructuralSimulation(input, catalogLookup);
    return {
      available: false,
      requirements: [
        {
          id: "unknown-simulation-type",
          label: "Unsupported simulation type",
          detail: `Simulation type “${String(type)}” is not implemented.`,
          instanceIds: [],
          action: "select-component",
        },
      ],
      run: null,
    };
  } catch (error) {
    return {
      available: false,
      requirements: [
        {
          id: "simulation-error",
          label: "Simulation could not run",
          detail:
            error instanceof Error
              ? error.message
              : "FORGE could not evaluate this simulation with the current design data.",
          instanceIds: [],
          action: "inspect-component",
        },
      ],
      run: null,
    };
  }
}

export function allSimulationTypes(): readonly StudioSimulationType[] {
  return STUDIO_SIMULATION_TYPES;
}

export { runMechanicalSimulation } from "./mechanical";
export { runElectricalSimulation } from "./electrical";
export { runStructuralSimulation } from "./structural";
export {
  normalizeMechanicalConfig,
  SURFACE_ROLLING_COEFFICIENTS,
} from "./mechanical";
export { normalizeElectricalConfig } from "./electrical";
export { normalizeStructuralConfig, calculateStructuralStatics } from "./structural";
export {
  compareStudioSimulationRuns,
  isRunOutdated,
  latestRunForType,
  latestRunPerType,
  normalizeStudioSimulationRuns,
} from "./history";
export {
  formatSimulationInput,
  formatSimulationOutput,
  formatSimulationValue,
  simulationKeyResult,
  deterministicResultExplanation,
} from "./format";
export { studioDesignFingerprint } from "./shared";
export { minutesToSeconds };
