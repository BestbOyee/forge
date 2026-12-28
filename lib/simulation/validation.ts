import type {
  SimulationDefinition,
  SimulationParameter,
  SimulationParameterValues,
  SimulationValidationIssue,
} from "@/types/simulation";

export type SimulationParameterValidation =
  | { ok: true; parameters: SimulationParameterValues }
  | { ok: false; errors: SimulationValidationIssue[] };

function formatRange(parameter: SimulationParameter): string {
  const unit = parameter.unit ? ` ${parameter.unit}` : "";
  return `${parameter.min ?? "?"} to ${parameter.max ?? "?"}${unit}`;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Validate raw simulation parameters against a definition.
 *
 * Values are never clamped. Missing, unknown, non-numeric, non-finite,
 * out-of-range, and invalid select values each produce explicit errors.
 */
export function validateSimulationParameters(
  definition: SimulationDefinition,
  raw: unknown,
): SimulationParameterValidation {
  if (!isPlainObject(raw)) {
    return {
      ok: false,
      errors: [{ parameterId: "_form", message: "Simulation parameters must be an object." }],
    };
  }

  const errors: SimulationValidationIssue[] = [];
  const parameters: SimulationParameterValues = {};
  const knownIds = new Set(definition.parameters.map((parameter) => parameter.id));

  for (const key of Object.keys(raw)) {
    if (!knownIds.has(key)) {
      errors.push({
        parameterId: key,
        message: `Unknown parameter "${key}" is not part of this simulation.`,
      });
    }
  }

  for (const parameter of definition.parameters) {
    const value = raw[parameter.id];
    if (value === undefined || value === null) {
      errors.push({
        parameterId: parameter.id,
        message: `${parameter.label} is required. Enter a value from ${formatRange(parameter)}.`,
      });
      continue;
    }

    if (parameter.kind === "number") {
      if (typeof value !== "number" || !Number.isFinite(value)) {
        errors.push({
          parameterId: parameter.id,
          message: `${parameter.label} must be a finite number (${formatRange(parameter)}).`,
        });
        continue;
      }
      const min = parameter.min ?? Number.NEGATIVE_INFINITY;
      const max = parameter.max ?? Number.POSITIVE_INFINITY;
      if (value < min || value > max) {
        errors.push({
          parameterId: parameter.id,
          message: `${parameter.label} must be between ${formatRange(parameter)}. The value ${value} is outside the validated model range.`,
        });
        continue;
      }
      parameters[parameter.id] = value;
    } else {
      if (typeof value !== "string") {
        errors.push({
          parameterId: parameter.id,
          message: `${parameter.label} must be one of the listed options.`,
        });
        continue;
      }
      const options = parameter.options ?? [];
      if (!options.some((option) => option.value === value)) {
        errors.push({
          parameterId: parameter.id,
          message: `${parameter.label} must be one of: ${options.map((option) => option.label).join(", ")}.`,
        });
        continue;
      }
      parameters[parameter.id] = value;
    }
  }

  if (errors.length > 0) return { ok: false, errors };
  return { ok: true, parameters };
}

export function getParameter(
  definition: SimulationDefinition,
  parameterId: string,
): SimulationParameter | null {
  return definition.parameters.find((parameter) => parameter.id === parameterId) ?? null;
}

export function numericParameter(parameters: SimulationParameterValues, id: string): number {
  const value = parameters[id];
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new Error(`Simulation parameter "${id}" is not a finite number.`);
  }
  return value;
}

export function selectParameter(parameters: SimulationParameterValues, id: string): string {
  const value = parameters[id];
  if (typeof value !== "string") {
    throw new Error(`Simulation parameter "${id}" is not a select value.`);
  }
  return value;
}
