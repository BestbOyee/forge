import type {
  AssistantProjectContext,
  IdeaInterpretation,
} from "@/types/ai";
import type {
  EngineeringBlueprint,
  FeasibilityInput,
  FeasibilityReport,
  StageStatus,
} from "@/types/engineering";
import type {
  EngineeringProject,
  ProjectIdeaRequest,
  ProjectStatus,
} from "@/types/project";
import { summarizeStageHours } from "@/lib/engineering/calculations/time";
import { evaluateFeasibility } from "@/lib/engineering/feasibility/evaluate";

/* -------------------------------------------------------------------------- */
/* Project creation and updates                                               */
/* -------------------------------------------------------------------------- */

export interface CreateProjectInput {
  id: string;
  request: ProjectIdeaRequest;
  interpretation: IdeaInterpretation;
  now?: string;
}

export function createProjectFromInterpretation({
  id,
  request,
  interpretation,
  now,
}: CreateProjectInput): EngineeringProject {
  const timestamp = now ?? new Date().toISOString();
  return {
    id,
    title: interpretation.title,
    description: interpretation.summary,
    discipline: interpretation.discipline,
    originalIdea: request.idea,
    objective: interpretation.primaryObjective,
    experienceLevel: request.experienceLevel,
    budget: request.budget,
    availableTools: [...request.availableTools],
    availableMaterials: [...request.availableMaterials],
    availableTime: { ...request.availableTime },
    desiredOutcome: request.desiredOutcome,
    complexity: interpretation.preliminaryComplexity,
    status: "interpreted",
    createdAt: timestamp,
    updatedAt: timestamp,
    interpretation,
    blueprint: null,
    feasibility: null,
    assistantHistory: [],
  };
}

export interface ApplyBlueprintOptions {
  /** Updated interpretation (for example after the student edited title or objective). */
  interpretation?: IdeaInterpretation;
  now?: string;
}

/**
 * Attach a blueprint to a project, compute the deterministic feasibility report,
 * and mark the project as blueprint-ready.
 */
export function applyBlueprintToProject(
  project: EngineeringProject,
  blueprint: EngineeringBlueprint,
  options: ApplyBlueprintOptions = {},
): EngineeringProject {
  const timestamp = options.now ?? new Date().toISOString();
  const interpretation = options.interpretation ?? project.interpretation;

  const base: EngineeringProject = {
    ...project,
    interpretation,
    title: interpretation?.title ?? project.title,
    description: interpretation?.summary ?? project.description,
    objective: interpretation?.primaryObjective ?? project.objective,
    discipline: interpretation?.discipline ?? project.discipline,
    complexity: blueprint.estimatedDifficulty,
    blueprint,
  };

  const feasibility = computeProjectFeasibility(base, timestamp);
  const next: EngineeringProject = {
    ...base,
    feasibility,
    status: "blueprint-ready",
    updatedAt: timestamp,
  };
  return { ...next, status: refreshProjectStatus(next) };
}

/** Derive the project status from blueprint and stage states. */
export function refreshProjectStatus(project: EngineeringProject): ProjectStatus {
  if (!project.blueprint) return "interpreted";
  const stages = project.blueprint.stages;
  if (stages.length === 0) return "blueprint-ready";
  if (stages.every((stage) => stage.status === "completed")) return "completed";
  if (stages.some((stage) => stage.status !== "not-started")) return "in-progress";
  return "blueprint-ready";
}

/** Update one stage's status and persist the derived project status. */
export function updateStageStatus(
  project: EngineeringProject,
  stageId: string,
  status: StageStatus,
  now?: string,
): EngineeringProject {
  if (!project.blueprint) return project;
  const stages = project.blueprint.stages.map((stage) =>
    stage.id === stageId ? { ...stage, status } : stage,
  );
  const next: EngineeringProject = {
    ...project,
    blueprint: { ...project.blueprint, stages },
    updatedAt: now ?? new Date().toISOString(),
  };
  return { ...next, status: refreshProjectStatus(next) };
}

/* -------------------------------------------------------------------------- */
/* Feasibility helpers                                                        */
/* -------------------------------------------------------------------------- */

/** Translate a project into the explicit input of the deterministic engine. */
export function buildFeasibilityInput(project: EngineeringProject): FeasibilityInput {
  const blueprint = project.blueprint;
  const stageHours = summarizeStageHours(blueprint?.stages ?? []);

  return {
    components: blueprint?.components ?? [],
    availableBudget: project.budget,
    requiredTools: blueprint?.requiredTools ?? [],
    availableTools: project.availableTools,
    requiredMaterials: blueprint?.requiredMaterials ?? [],
    availableMaterials: project.availableMaterials,
    availableTimeHours: project.availableTime.totalHours,
    estimatedDurationHours: stageHours.estimatedDurationHours,
    stagesWithoutTimeEstimate: stageHours.stagesWithoutEstimate,
    technicalRisks: blueprint?.technicalRisks ?? [],
  };
}

export function computeProjectFeasibility(
  project: EngineeringProject,
  generatedAt?: string,
): FeasibilityReport {
  const input = buildFeasibilityInput(project);
  return evaluateFeasibility({
    ...input,
    ...(generatedAt !== undefined ? { generatedAt } : {}),
  });
}

/* -------------------------------------------------------------------------- */
/* Progress and next-step guidance                                            */
/* -------------------------------------------------------------------------- */

export interface ProjectProgress {
  hasBlueprint: boolean;
  completedStages: number;
  totalStages: number;
  /** 0-100 */
  percent: number;
}

export function getProjectProgress(project: EngineeringProject): ProjectProgress {
  const stages = project.blueprint?.stages ?? [];
  const totalStages = stages.length;
  const completedStages = stages.filter((stage) => stage.status === "completed").length;
  return {
    hasBlueprint: project.blueprint != null,
    completedStages,
    totalStages,
    percent: totalStages === 0 ? 0 : Math.round((completedStages / totalStages) * 100),
  };
}

export type NextActionKind =
  | "generate-blueprint"
  | "start-stage"
  | "continue-stage"
  | "complete";

export interface NextRecommendedAction {
  kind: NextActionKind;
  title: string;
  description: string;
  stageId?: string;
}

/** Tell the student clearly what to do next in the workspace. */
export function getNextRecommendedAction(project: EngineeringProject): NextRecommendedAction {
  const blueprint = project.blueprint;
  if (!blueprint) {
    return {
      kind: "generate-blueprint",
      title: "Generate your blueprint",
      description:
        "Your idea is interpreted. Generate a preliminary blueprint to see components, build stages, and a feasibility check.",
    };
  }

  const inProgressIndex = blueprint.stages.findIndex((stage) => stage.status === "in-progress");
  if (inProgressIndex >= 0) {
    const stage = blueprint.stages[inProgressIndex];
    return {
      kind: "continue-stage",
      title: `Continue stage ${inProgressIndex + 1}: ${stage.title}`,
      description:
        stage.completionCriteria[0] != null
          ? `Finish when: ${stage.completionCriteria[0]}`
          : stage.description,
      stageId: stage.id,
    };
  }

  const notStartedIndex = blueprint.stages.findIndex((stage) => stage.status === "not-started");
  if (notStartedIndex >= 0) {
    const stage = blueprint.stages[notStartedIndex];
    return {
      kind: "start-stage",
      title: `Start stage ${notStartedIndex + 1}: ${stage.title}`,
      description:
        stage.completionCriteria[0] != null
          ? `Finish when: ${stage.completionCriteria[0]}`
          : stage.description,
      stageId: stage.id,
    };
  }

  return {
    kind: "complete",
    title: "All build stages are complete",
    description:
      "Record your test results, note what changed from the blueprint, and write a short summary of what you learned.",
  };
}

/* -------------------------------------------------------------------------- */
/* Assistant context                                                          */
/* -------------------------------------------------------------------------- */

/**
 * Build the compact project snapshot sent with each assistant question.
 * The feasibility inputs travel with it so the assistant route can run
 * deterministic what-if checks without database access.
 */
export function buildAssistantContext(project: EngineeringProject): AssistantProjectContext {
  const blueprint = project.blueprint;
  const componentNames = new Map(
    (blueprint?.components ?? []).map((component) => [component.id, component.name]),
  );
  const feasibility = project.feasibility ?? (blueprint ? computeProjectFeasibility(project) : null);

  return {
    projectId: project.id,
    title: project.title,
    discipline: project.discipline,
    experienceLevel: project.experienceLevel,
    summary: project.description,
    objective: project.objective,
    budget: project.budget,
    availableTimeHours: project.availableTime.totalHours,
    subsystems: (blueprint?.subsystems ?? []).map((subsystem) => ({
      name: subsystem.name,
      function: subsystem.function,
    })),
    components: (blueprint?.components ?? []).map((component) => ({
      name: component.name,
      category: component.category,
      quantity: component.quantity,
      estimatedCost: component.estimatedCost,
      purpose: component.purpose,
      verificationStatus: component.verificationStatus,
      compatibilityRequirements: component.compatibilityRequirements,
    })),
    stages: (blueprint?.stages ?? []).map((stage) => ({
      title: stage.title,
      description: stage.description,
      status: stage.status,
      completionCriteria: stage.completionCriteria,
      estimatedDurationHours: stage.estimatedDurationHours,
      requiredComponentNames: stage.requiredComponents
        .map((id) => componentNames.get(id))
        .filter((name): name is string => Boolean(name)),
    })),
    safetyNotes: blueprint?.safetyNotes ?? [],
    unverifiedItems: blueprint?.unverifiedItems ?? [],
    feasibility: feasibility
      ? {
          overallStatus: feasibility.overallAssessment.status,
          summary: feasibility.overallAssessment.summary,
          recommendations: feasibility.recommendations,
        }
      : null,
    feasibilityInput: buildFeasibilityInput(project),
  };
}
