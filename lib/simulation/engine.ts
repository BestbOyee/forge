import type {
  ParameterSourceInfo,
  SimulationDefinition,
  SimulationModelModule,
  SimulationModelVersionEntry,
  SimulationOutput,
  SimulationParameterValues,
  SimulationResult,
  SimulationRunOptions,
  SimulationValidationIssue,
} from "@/types/simulation";
import { MAX_SERIES_POINTS, MAX_SIMULATION_EVENTS, SIMULATION_MODEL_VERSIONS } from "./constants";
import { limitSeriesPoints } from "./integration";
import { DC_MOTOR_MODULE } from "./models/dc-motor";
import { DC_CIRCUIT_MODULE } from "./models/circuit";
import { ROVER_MODULE } from "./models/rover";
import { BATTERY_MODULE } from "./models/battery";
import { PROJECTILE_MODULE } from "./models/projectile";
import { validateSimulationParameters, type SimulationParameterValidation } from "./validation";

/** Ordered simulation modules available in the Simulation Lab. */
const MODULES: readonly SimulationModelModule[] = [
  DC_MOTOR_MODULE,
  DC_CIRCUIT_MODULE,
  ROVER_MODULE,
  BATTERY_MODULE,
  PROJECTILE_MODULE,
];

const MODULE_BY_ID: ReadonlyMap<string, SimulationModelModule> = new Map(
  MODULES.map((module) => [module.definition.id, module]),
);

export class SimulationValidationError extends Error {
  readonly errors: SimulationValidationIssue[];

  constructor(errors: SimulationValidationIssue[]) {
    super(errors[0]?.message ?? "The simulation parameters are invalid.");
    this.name = "SimulationValidationError";
    this.errors = errors;
  }
}

export function listSimulationDefinitions(): SimulationDefinition[] {
  return MODULES.map((module) => module.definition);
}

export function getSimulationDefinition(simulationId: string): SimulationDefinition | null {
  return MODULE_BY_ID.get(simulationId)?.definition ?? null;
}

export function requireSimulationDefinition(simulationId: string): SimulationDefinition {
  const definition = getSimulationDefinition(simulationId);
  if (!definition) throw new Error(`Unknown simulation "${simulationId}".`);
  return definition;
}

export function validateSimulationInput(
  simulationId: string,
  raw: unknown,
): SimulationParameterValidation {
  const definition = getSimulationDefinition(simulationId);
  if (!definition) {
    return {
      ok: false,
      errors: [{ parameterId: "_form", message: `Unknown simulation "${simulationId}".` }],
    };
  }
  return validateSimulationParameters(definition, raw);
}

export function defaultParameterValues(definition: SimulationDefinition): SimulationParameterValues {
  const values: SimulationParameterValues = {};
  for (const parameter of definition.parameters) {
    values[parameter.id] = parameter.defaultValue;
  }
  return values;
}

export function defaultParameterSources(
  definition: SimulationDefinition,
): Record<string, ParameterSourceInfo> {
  const sources: Record<string, ParameterSourceInfo> = {};
  for (const parameter of definition.parameters) {
    if (parameter.illustrativeDefault) {
      sources[parameter.id] = {
        source: "illustrative",
        label: "Illustrative example value",
        note: "This is a teaching example, not a verified manufacturer specification.",
      };
    } else {
      sources[parameter.id] = {
        source: "definition-default",
        label: "Model default",
      };
    }
  }
  return sources;
}

export function listSimulationModelVersions(): SimulationModelVersionEntry[] {
  const releasedAt = "2026-12-28";
  return MODULES.map((module) => ({
    simulationId: module.definition.id,
    version: module.definition.modelVersion,
    releasedAt,
    notes: `${module.definition.modelLabel}. ${module.definition.summary}`,
    kind: module.definition.modelKind,
  }));
}

export function getSimulationModelVersion(simulationId: string): string | null {
  const definition = getSimulationDefinition(simulationId);
  if (!definition) return null;
  return SIMULATION_MODEL_VERSIONS[simulationId as keyof typeof SIMULATION_MODEL_VERSIONS] ?? definition.modelVersion;
}

function normalizeOutputs(
  definition: SimulationDefinition,
  runnerOutputs: SimulationOutput[],
): SimulationOutput[] {
  const byId = new Map(runnerOutputs.map((output) => [output.id, output]));
  return definition.outputs.map((definitionOutput) => {
    const computed = byId.get(definitionOutput.id);
    return {
      id: definitionOutput.id,
      label: definitionOutput.label,
      unit: definitionOutput.unit,
      value: computed?.value ?? null,
      ...(computed?.note ? { note: computed.note } : {}),
    };
  });
}

/**
 * Run a deterministic simulation model with validated parameters.
 *
 * Invalid inputs throw SimulationValidationError with explicit issues; values
 * are never silently clamped. All numerical outputs come from the registered
 * TypeScript model.
 */
export function runSimulation(
  simulationId: string,
  rawParameters: unknown,
  options: SimulationRunOptions = {},
): SimulationResult {
  const modelModule = MODULE_BY_ID.get(simulationId);
  if (!modelModule) throw new Error(`Unknown simulation "${simulationId}".`);
  const { definition } = modelModule;
  const validation = validateSimulationParameters(definition, rawParameters);
  if (!validation.ok) throw new SimulationValidationError(validation.errors);

  const runnerOutput = modelModule.run(validation.parameters, { obstacles: options.obstacles });

  const defaults = defaultParameterSources(definition);
  const sources: Record<string, ParameterSourceInfo> = {};
  for (const parameter of definition.parameters) {
    sources[parameter.id] = options.parameterSources?.[parameter.id] ?? defaults[parameter.id];
  }

  const series = runnerOutput.series.slice(0, 8).map((item) => ({
    ...item,
    points: limitSeriesPoints(item.points).slice(0, MAX_SERIES_POINTS),
  }));

  const events = runnerOutput.events.slice(0, MAX_SIMULATION_EVENTS);
  const warnings = Array.from(
    new Set(runnerOutput.warnings.map((warning) => warning.trim()).filter(Boolean)),
  );

  return {
    simulationId: definition.id,
    definitionName: definition.name,
    modelVersion: definition.modelVersion,
    modelKind: runnerOutput.modelKind ?? definition.modelKind,
    modelLabel: runnerOutput.modelLabel ?? definition.modelLabel,
    computedAt: options.now ?? new Date().toISOString(),
    status: "completed",
    parameters: validation.parameters,
    parameterSources: sources,
    outputs: normalizeOutputs(definition, runnerOutput.outputs),
    series,
    events: events.map((event) => ({ ...event })),
    scenario: { ...runnerOutput.scenario },
    warnings,
    assumptions: definition.assumptions.map((assumption) => assumption.statement),
    limitations: [...definition.limitations],
  };
}

/** Read a computed scalar output by id, or null when missing. */
export function getOutputValue(result: SimulationResult, outputId: string): number | null {
  return result.outputs.find((output) => output.id === outputId)?.value ?? null;
}
