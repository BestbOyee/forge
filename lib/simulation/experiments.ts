import type {
  EngineeringExperiment,
  ExperimentComparison,
  ExperimentComparisonDifference,
  ParameterSourceInfo,
  ReloadedExperiment,
  RoverObstacle,
} from "@/types/simulation";
import type { EngineeringProject } from "@/types/project";
import { createId } from "@/lib/utils/id";
import { getSimulationDefinition, requireSimulationDefinition, runSimulation } from "./engine";

export const MAX_EXPERIMENTS_PER_PROJECT = 50;
const MAX_EXPERIMENT_JSON_LENGTH = 300_000;
const MAX_NAME_LENGTH = 120;
const MAX_HYPOTHESIS_LENGTH = 1000;
const MAX_NOTES_LENGTH = 2000;

export interface CreateExperimentInput {
  simulationId: string;
  name: string;
  hypothesis?: string;
  notes?: string;
  parameters: unknown;
  obstacles?: RoverObstacle[];
  parameterSources?: Record<string, ParameterSourceInfo>;
  projectId?: string | null;
  projectTitle?: string | null;
  subsystemId?: string | null;
  subsystemName?: string | null;
  taskId?: string | null;
  taskTitle?: string | null;
  now?: string;
}

function cleanText(value: string | undefined, max: number): string {
  return (value ?? "").trim().slice(0, max);
}

/**
 * Run the deterministic model and create a reproducible experiment record.
 * Saved results always keep the model version they were computed with.
 */
export function createExperiment(input: CreateExperimentInput): EngineeringExperiment {
  const simulationId = input.simulationId.trim();
  const name = cleanText(input.name, MAX_NAME_LENGTH);
  if (!name) throw new Error("Give the experiment a name before saving it.");
  const definition = requireSimulationDefinition(simulationId);
  const hypothesis = cleanText(input.hypothesis, MAX_HYPOTHESIS_LENGTH);
  const notes = cleanText(input.notes, MAX_NOTES_LENGTH);

  const result = runSimulation(simulationId, input.parameters, {
    obstacles: input.obstacles,
    parameterSources: input.parameterSources,
    now: input.now,
  });

  const timestamp = input.now ?? new Date().toISOString();
  const obstacles =
    result.scenario.kind === "rover-arena" && result.scenario.obstacles
      ? result.scenario.obstacles.map((obstacle) => ({ ...obstacle }))
      : undefined;

  const experiment: EngineeringExperiment = {
    id: createId("exp"),
    name,
    hypothesis,
    notes,
    simulationId,
    simulationName: definition.name,
    modelVersion: result.modelVersion,
    projectId: input.projectId ?? null,
    projectTitle: input.projectTitle ?? null,
    subsystemId: input.subsystemId ?? null,
    subsystemName: input.subsystemName ?? null,
    taskId: input.taskId ?? null,
    taskTitle: input.taskTitle ?? null,
    configuration: {
      simulationId,
      modelVersion: result.modelVersion,
      parameters: { ...result.parameters },
      ...(obstacles ? { obstacles } : {}),
    },
    result,
    assumptions: [...result.assumptions],
    limitations: [...result.limitations],
    createdAt: timestamp,
    updatedAt: timestamp,
    appliedChangeId: null,
    supportingChangeIds: [],
  };

  if (JSON.stringify(experiment).length > MAX_EXPERIMENT_JSON_LENGTH) {
    throw new Error(
      "The experiment data is too large to save. Try a shorter simulation or fewer obstacles.",
    );
  }
  return experiment;
}

/** Attach an experiment to a project, capping stored history at 50 entries. */
export function saveExperimentToProject(
  project: EngineeringProject,
  experiment: EngineeringExperiment,
): EngineeringProject {
  if (experiment.projectId && experiment.projectId !== project.id) {
    throw new Error("This experiment belongs to a different project.");
  }
  const withoutSame = (project.experiments ?? []).filter((item) => item.id !== experiment.id);
  const stored: EngineeringExperiment = {
    ...experiment,
    projectId: project.id,
    projectTitle: experiment.projectTitle ?? project.title,
  };
  const next = [...withoutSame, stored].slice(-MAX_EXPERIMENTS_PER_PROJECT);
  return {
    ...project,
    experiments: next,
    updatedAt: new Date().toISOString(),
  };
}

export function removeExperimentFromProject(
  project: EngineeringProject,
  experimentId: string,
): EngineeringProject {
  const existing = project.experiments ?? [];
  if (!existing.some((item) => item.id === experimentId)) return project;
  return {
    ...project,
    experiments: existing.filter((item) => item.id !== experimentId),
    updatedAt: new Date().toISOString(),
  };
}

/** Record that an approved project change used this experiment as evidence. */
export function linkExperimentToChange(
  project: EngineeringProject,
  experimentId: string,
  changeId: string,
): EngineeringProject {
  const existing = project.experiments ?? [];
  if (!existing.some((item) => item.id === experimentId)) return project;
  return {
    ...project,
    experiments: existing.map((item) =>
      item.id === experimentId
        ? {
            ...item,
            appliedChangeId: changeId,
            supportingChangeIds: Array.from(new Set([...(item.supportingChangeIds ?? []), changeId])),
            updatedAt: new Date().toISOString(),
          }
        : item,
    ),
  };
}

/**
 * Reload a saved experiment exactly as originally computed. The stored result
 * and model version are never recomputed; if the engine version changed, a
 * clear note explains that the original result is preserved.
 */
export function reloadExperiment(experiment: EngineeringExperiment): ReloadedExperiment {
  const definition = getSimulationDefinition(experiment.simulationId);
  const savedVersion = experiment.modelVersion;
  const currentModelVersion = definition?.modelVersion ?? null;
  const modelVersionChanged =
    currentModelVersion != null && currentModelVersion !== savedVersion;
  const note = !definition
    ? `The simulation "${experiment.simulationId}" is no longer registered. The saved result from model version ${savedVersion} is preserved.`
    : modelVersionChanged
      ? `This experiment was computed with model version ${savedVersion}. The current model version is ${currentModelVersion}; the saved result and configuration are preserved unchanged. Load the parameters to run a new experiment with the current model.`
      : `Saved result from model version ${savedVersion}; this experiment is reproducible with the current model.`;
  return {
    experiment: JSON.parse(JSON.stringify(experiment)) as EngineeringExperiment,
    modelVersionChanged,
    currentModelVersion: currentModelVersion ?? savedVersion,
    note,
  };
}

function valuesDiffer(values: ReadonlyArray<number | string | null>): boolean {
  if (values.length < 2) return false;
  const first = values[0];
  for (const value of values.slice(1)) {
    if (typeof first === "number" && typeof value === "number") {
      if (Math.abs(first - value) > 1e-9) return true;
    } else if (first !== value) {
      return true;
    }
  }
  return false;
}

/**
 * Compare saved experiments from the same simulation using their stored
 * results. Parameter and output differences are deterministic; when more than
 * one parameter differs, the comparison warns that causation cannot be
 * attributed to one variable.
 */
export function compareExperiments(
  experiments: ReadonlyArray<EngineeringExperiment>,
): ExperimentComparison {
  if (experiments.length < 2) {
    throw new Error("Select at least two experiments to compare.");
  }
  if (experiments.length > 6) {
    throw new Error("Compare at most six experiments at once.");
  }
  const simulationId = experiments[0].simulationId;
  if (!experiments.every((experiment) => experiment.simulationId === simulationId)) {
    throw new Error("Choose experiments from the same simulation to compare.");
  }
  const definition = requireSimulationDefinition(simulationId);

  const parameterDifferences: ExperimentComparisonDifference[] = definition.parameters.map(
    (parameter) => {
      const values = experiments.map((experiment) => {
        const value = experiment.configuration.parameters[parameter.id];
        return value === undefined ? null : value;
      });
      return {
        key: parameter.id,
        label: parameter.label,
        unit: parameter.unit,
        values,
        changed: valuesDiffer(values),
      };
    },
  );

  const outputIds: string[] = [];
  const outputMeta = new Map<string, { label: string; unit: string }>();
  for (const experiment of experiments) {
    for (const output of experiment.result.outputs) {
      if (!outputMeta.has(output.id)) {
        outputMeta.set(output.id, { label: output.label, unit: output.unit });
        outputIds.push(output.id);
      }
    }
  }
  for (const definitionOutput of definition.outputs) {
    if (!outputMeta.has(definitionOutput.id)) {
      outputMeta.set(definitionOutput.id, {
        label: definitionOutput.label,
        unit: definitionOutput.unit,
      });
      outputIds.push(definitionOutput.id);
    }
  }

  const outputDifferences: ExperimentComparisonDifference[] = outputIds.map((outputId) => {
    const meta = outputMeta.get(outputId)!;
    const values = experiments.map((experiment) => {
      const found = experiment.result.outputs.find((output) => output.id === outputId);
      return found?.value ?? null;
    });
    return {
      key: outputId,
      label: meta.label,
      unit: meta.unit,
      values,
      changed: valuesDiffer(values),
    };
  });

  const changedParameterIds = parameterDifferences
    .filter((difference) => difference.changed)
    .map((difference) => difference.key);
  const multipleVariablesChanged = changedParameterIds.length > 1;
  const modelVersions = Array.from(new Set(experiments.map((experiment) => experiment.modelVersion)));
  const notes: string[] = [];
  if (modelVersions.length > 1) {
    notes.push(
      `These experiments used different model versions (${modelVersions.join(", ")}). Compare them as historical records; differences may come from the model version as well as the parameters.`,
    );
  }
  if (experiments.some((experiment) => experiment.result.warnings.length > 0)) {
    notes.push("At least one experiment has model warnings. Check each experiment's warnings before comparing results.");
  }

  const caution = multipleVariablesChanged
    ? `More than one parameter changed between these experiments (${parameterDifferences
        .filter((difference) => difference.changed)
        .map((difference) => difference.label)
        .join(", ")}). You cannot attribute the output differences to one variable. Change one parameter at a time to isolate its effect.`
    : changedParameterIds.length === 0
      ? "No parameter values differ between the selected experiments, so any output differences come from the model version or saved configuration differences such as obstacles."
      : null;

  return {
    simulationId,
    simulationName: definition.name,
    experimentIds: experiments.map((experiment) => experiment.id),
    changedParameterIds,
    parameterDifferences,
    outputDifferences,
    seriesByExperiment: experiments.map((experiment) => ({
      experimentId: experiment.id,
      experimentName: experiment.name,
      series: experiment.result.series.map((series) => ({
        ...series,
        points: series.points.map((point) => ({ ...point })),
      })),
    })),
    multipleVariablesChanged,
    caution,
    notes,
    assumptions: definition.assumptions.map((assumption) => assumption.statement),
    modelVersions,
  };
}
