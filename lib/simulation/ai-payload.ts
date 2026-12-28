import type {
  ExperimentComparison,
  SimulationResult,
} from "@/types/simulation";
import type { SimulationAnalysisContext } from "@/types/ai";
import type { ExperienceLevel } from "@/types/engineering";
import { requireSimulationDefinition } from "./engine";

export interface SimulationAiContextInput {
  result: SimulationResult;
  question?: string | null;
  projectTitle?: string | null;
  experienceLevel?: ExperienceLevel;
  comparison?: ExperimentComparison | null;
}

function formatComparisonValue(value: number | string | null, unit: string): string {
  if (value == null) return "not set";
  if (typeof value === "number") {
    const digits = Math.abs(value) >= 100 ? 1 : Math.abs(value) >= 1 ? 3 : 4;
    const rounded = Number(value.toFixed(digits)).toString();
    return unit ? `${rounded} ${unit}` : rounded;
  }
  return value;
}

/**
 * Build the compact, deterministic simulation context sent to Gemini. It
 * contains only actual inputs, outputs, model metadata, assumptions,
 * limitations, and events. The server validates and re-checks that the
 * response does not contradict the calculated values.
 */
export function buildSimulationAiContext(
  input: SimulationAiContextInput,
): SimulationAnalysisContext {
  const { result } = input;
  const definition = requireSimulationDefinition(result.simulationId);

  const usesProjectValues = Object.values(result.parameterSources).some(
    (source) => source.source === "catalog-derived" || source.source === "project-data",
  );

  const seriesSummaries = result.series.map((series) => {
    const points = series.points.filter(
      (point) => Number.isFinite(point.x) && Number.isFinite(point.y),
    );
    const ys = points.map((point) => point.y);
    return {
      label: series.label,
      xLabel: series.xLabel,
      xUnit: series.xUnit,
      yLabel: series.yLabel,
      yUnit: series.yUnit,
      pointCount: points.length,
      first: points.length > 0 ? { x: points[0].x, y: points[0].y } : null,
      last: points.length > 0 ? { x: points[points.length - 1].x, y: points[points.length - 1].y } : null,
      minY: ys.length > 0 ? Math.min(...ys) : null,
      maxY: ys.length > 0 ? Math.max(...ys) : null,
    };
  });

  const comparison = input.comparison
    ? {
        experimentNames: input.comparison.seriesByExperiment.map((entry) => entry.experimentName),
        changedParameters: input.comparison.parameterDifferences
          .filter((difference) => difference.changed)
          .map((difference) => ({
            label: difference.label,
            values: difference.values.map((value) => formatComparisonValue(value, difference.unit)),
          })),
        changedOutputs: input.comparison.outputDifferences
          .filter((difference) => difference.changed)
          .map((difference) => ({
            label: difference.label,
            values: difference.values.map((value) => formatComparisonValue(value, difference.unit)),
          })),
        multipleVariablesChanged: input.comparison.multipleVariablesChanged,
      }
    : null;

  return {
    question: input.question?.trim() ? input.question.trim().slice(0, 500) : null,
    projectTitle: input.projectTitle?.trim() ? input.projectTitle.trim().slice(0, 160) : null,
    experienceLevel: input.experienceLevel ?? "beginner",
    availability: usesProjectValues ? "project-values" : "illustrative-values",
    simulation: {
      id: definition.id,
      name: definition.name,
      modelVersion: result.modelVersion,
      modelKind: result.modelKind,
      modelLabel: result.modelLabel,
      summary: definition.summary,
      purpose: definition.purpose,
      equations: definition.equations.map((equation) => ({
        title: equation.title,
        expression: equation.expression,
      })),
      assumptions: [...result.assumptions],
      limitations: [...result.limitations],
      parameters: definition.parameters.map((parameter) => ({
        id: parameter.id,
        label: parameter.label,
        unit: parameter.unit,
        min: parameter.kind === "number" ? parameter.min ?? null : null,
        max: parameter.kind === "number" ? parameter.max ?? null : null,
        description: parameter.description,
        options:
          parameter.kind === "select"
            ? (parameter.options ?? []).map((option) => option.value)
            : null,
      })),
      outputs: definition.outputs.map((output) => ({
        id: output.id,
        label: output.label,
        unit: output.unit,
        description: output.description,
      })),
    },
    inputs: definition.parameters.map((parameter) => {
      const source = result.parameterSources[parameter.id];
      return {
        id: parameter.id,
        label: parameter.label,
        value: result.parameters[parameter.id],
        unit: parameter.unit,
        source: source?.source ?? "definition-default",
        sourceNote: source?.note ?? null,
      };
    }),
    outputs: result.outputs.map((output) => ({
      id: output.id,
      label: output.label,
      value: output.value,
      unit: output.unit,
      note: output.note ?? null,
    })),
    warnings: [...result.warnings],
    events: result.events.slice(0, 30).map((event) => ({
      time: event.time,
      label: event.label,
      detail: event.detail,
    })),
    seriesSummaries,
    comparison,
  };
}
