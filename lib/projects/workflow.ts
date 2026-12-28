import type {
  AssistantProjectContext,
  IdeaInterpretation,
} from "@/types/ai";
import type {
  EngineeringAnalysis,
  EngineeringBlueprint,
  FeasibilityInput,
  FeasibilityReport,
  OverallStatus,
  ProjectAlternative,
  StageStatus,
} from "@/types/engineering";
import type {
  EngineeringProject,
  ProjectConstraints,
  ProjectIdeaRequest,
  ProjectStatus,
} from "@/types/project";
import { evaluateFeasibility } from "@/lib/engineering/feasibility/evaluate";
import { buildFeasibilityInputFromBlueprint } from "@/lib/engineering/feasibility/inputs";

/* -------------------------------------------------------------------------- */
/* Project creation and updates                                               */
/* -------------------------------------------------------------------------- */

export interface CreateProjectInput {
  id: string;
  request: ProjectIdeaRequest;
  interpretation: IdeaInterpretation;
  /** Engineering analysis, when it has already been generated. */
  analysis?: EngineeringAnalysis | null;
  now?: string;
}

export function createProjectFromInterpretation({
  id,
  request,
  interpretation,
  analysis,
  now,
}: CreateProjectInput): EngineeringProject {
  const timestamp = now ?? new Date().toISOString();
  return {
    id,
    title: request.projectName?.trim() || interpretation.title,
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
    projectMode: request.projectMode ?? "individual",
    availableSoftware: [...(request.availableSoftware ?? [])],
    possessedSkills: [...(request.possessedSkills ?? [])],
    clarifications: [...(request.clarifications ?? [])],
    engineeringAnalysis: analysis ?? null,
    alternatives: [],
    originalBlueprint: null,
    selectedAlternative: null,
  };
}

export interface ApplyBlueprintOptions {
  /** Updated interpretation (for example after the student edited title or objective). */
  interpretation?: IdeaInterpretation;
  /** Engineering analysis generated before the blueprint. */
  analysis?: EngineeringAnalysis | null;
  now?: string;
}

/**
 * Attach a blueprint to a project, compute the deterministic feasibility report,
 * and mark the project as blueprint-ready. The first blueprint is preserved as
 * `originalBlueprint` so later adaptive alternatives never erase it.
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
    originalBlueprint: project.originalBlueprint ?? blueprint,
    engineeringAnalysis:
      options.analysis !== undefined ? options.analysis : (project.engineeringAnalysis ?? null),
    alternatives: project.alternatives ?? [],
    selectedAlternative: project.selectedAlternative ?? null,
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

function constraintsFromProject(project: EngineeringProject): ProjectConstraints {
  return {
    discipline: project.discipline,
    experienceLevel: project.experienceLevel,
    budget: project.budget,
    availableTools: project.availableTools,
    availableMaterials: project.availableMaterials,
    availableTime: project.availableTime,
    desiredOutcome: project.desiredOutcome,
    availableSoftware: project.availableSoftware ?? [],
    possessedSkills: project.possessedSkills ?? [],
  };
}

/** Translate a project into the explicit input of the deterministic engine. */
export function buildFeasibilityInput(project: EngineeringProject): FeasibilityInput {
  return buildFeasibilityInputFromBlueprint(project.blueprint, constraintsFromProject(project));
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

/** True when constraints conflict or block progress, so alternatives are useful. */
export function shouldSuggestAlternatives(report: FeasibilityReport | null): boolean {
  if (!report) return false;
  if (report.overallAssessment.status === "not-feasible") return true;
  if (report.resourceAssessment.status === "missing-resources") return true;
  if ((report.resourceAnalysis?.blockingResources.length ?? 0) > 0) return true;
  return false;
}

/* -------------------------------------------------------------------------- */
/* Adaptive alternatives                                                      */
/* -------------------------------------------------------------------------- */

function cloneBlueprint(blueprint: EngineeringBlueprint): EngineeringBlueprint {
  return JSON.parse(JSON.stringify(blueprint)) as EngineeringBlueprint;
}

/** Store generated alternatives without changing the active design. */
export function setProjectAlternatives(
  project: EngineeringProject,
  alternatives: ProjectAlternative[],
  now?: string,
): EngineeringProject {
  return {
    ...project,
    alternatives,
    updatedAt: now ?? new Date().toISOString(),
  };
}

/**
 * Activate a generated alternative. The original idea, interpretation, and
 * first blueprint are kept. The selection reason is recorded, and feasibility
 * is recalculated deterministically for the new design.
 */
export function selectProjectAlternative(
  project: EngineeringProject,
  alternativeId: string,
  reason?: string,
  now?: string,
): EngineeringProject {
  const alternative = (project.alternatives ?? []).find((item) => item.id === alternativeId);
  if (!alternative) return project;

  const timestamp = now ?? new Date().toISOString();
  const trimmedReason = reason?.trim();
  const defaultReason =
    alternative.fitsConstraintsBecause[0] ??
    `Selected "${alternative.name}" because it better fits the stated constraints.`;
  const originalBlueprint = project.originalBlueprint ?? project.blueprint ?? null;

  const base: EngineeringProject = {
    ...project,
    blueprint: cloneBlueprint(alternative.blueprint),
    originalBlueprint,
    complexity: alternative.blueprint.estimatedDifficulty,
    selectedAlternative: {
      alternativeId: alternative.id,
      alternativeName: alternative.name,
      selectedAt: timestamp,
      reason: (trimmedReason && trimmedReason.length > 0 ? trimmedReason : defaultReason).slice(0, 600),
    },
    updatedAt: timestamp,
  };
  const feasibility = computeProjectFeasibility(base, timestamp);
  const next: EngineeringProject = { ...base, feasibility };
  return { ...next, status: refreshProjectStatus(next) };
}

/** Switch back from an alternative to the preserved original blueprint. */
export function restoreOriginalProjectDesign(
  project: EngineeringProject,
  now?: string,
): EngineeringProject {
  if (!project.originalBlueprint) return project;
  const timestamp = now ?? new Date().toISOString();
  const base: EngineeringProject = {
    ...project,
    blueprint: cloneBlueprint(project.originalBlueprint),
    complexity: project.originalBlueprint.estimatedDifficulty,
    selectedAlternative: null,
    updatedAt: timestamp,
  };
  const feasibility = computeProjectFeasibility(base, timestamp);
  const next: EngineeringProject = { ...base, feasibility };
  return { ...next, status: refreshProjectStatus(next) };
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
  const subsystemNames = new Map(
    (blueprint?.subsystems ?? []).map((subsystem) => [subsystem.id, subsystem.name]),
  );
  const feasibility = project.feasibility ?? (blueprint ? computeProjectFeasibility(project) : null);
  const analysis = project.engineeringAnalysis ?? null;
  const selectedAlternative = project.selectedAlternative ?? null;
  const selectedAlternativeRecord = selectedAlternative
    ? (project.alternatives ?? []).find((item) => item.id === selectedAlternative.alternativeId) ?? null
    : null;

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
      purpose: subsystem.purpose,
      dependencies: (subsystem.dependencies ?? []).map(
        (id) => subsystemNames.get(id) ?? id,
      ),
      componentNames: (subsystem.componentIds ?? [])
        .map((id) => componentNames.get(id))
        .filter((name): name is string => Boolean(name)),
      completionCriteria: subsystem.completionCriteria ?? [],
      majorChallenges: subsystem.majorChallenges ?? [],
    })),
    components: (blueprint?.components ?? []).map((component) => ({
      name: component.name,
      category: component.category,
      quantity: component.quantity,
      estimatedCost: component.estimatedCost,
      purpose: component.purpose,
      verificationStatus: component.verificationStatus,
      compatibilityRequirements: component.compatibilityRequirements,
      whyNeeded: component.whyNeeded,
      subsystemName: component.subsystemId
        ? (subsystemNames.get(component.subsystemId) ?? null)
        : null,
      specifications: component.specifications,
      supportingComponents: component.supportingComponents ?? [],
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
    originalIdea: project.originalIdea,
    projectMode: project.projectMode ?? "individual",
    availableTools: project.availableTools,
    availableMaterials: project.availableMaterials,
    availableSoftware: project.availableSoftware ?? [],
    engineeringAnalysis: analysis
      ? {
          requirements: analysis.requirements,
          disciplines: analysis.disciplines,
          challenges: analysis.challenges,
        }
      : null,
    dependencies: (blueprint?.dependencyDetails ?? []).map((dependency) => ({
      subsystem: subsystemNames.get(dependency.subsystemId) ?? dependency.subsystemId,
      dependsOn: subsystemNames.get(dependency.dependsOnId) ?? dependency.dependsOnId,
      description: dependency.description,
      ifUnavailable: dependency.ifUnavailable,
    })),
    alternatives: (project.alternatives ?? []).map((item) => ({
      id: item.id,
      name: item.name,
      summary: item.summary,
    })),
    selectedAlternative: selectedAlternative
      ? {
          alternativeName: selectedAlternative.alternativeName,
          reason: selectedAlternative.reason,
          capabilitiesLost: selectedAlternativeRecord?.capabilitiesLost ?? [],
          capabilitiesPreserved: selectedAlternativeRecord?.capabilitiesPreserved ?? [],
        }
      : null,
    learning: feasibility?.skillAssessment
      ? {
          skillsToLearn: feasibility.skillAssessment.skillsToLearn,
          difficultConcepts: feasibility.skillAssessment.difficultConcepts,
          prerequisites: feasibility.skillAssessment.prerequisites,
        }
      : null,
  };
}

/** Status label helper for the workspace alternatives summary. */
export function isConstraintConflict(status: OverallStatus): boolean {
  return status === "not-feasible" || status === "feasible-with-caveats";
}
