import type { AssistantBuildPlanContext } from "@/types/ai";
import type { EngineeringProject } from "@/types/project";
import { getBlueprintNextSteps } from "./dependencies";
import { getBlueprintProgress, getBlueprintStageProgress } from "./progress";

/**
 * Compact build-plan snapshot for the contextual engineering assistant.
 * Built from real task statuses; never sent as an instruction to change state.
 */
export function buildBuildPlanAssistantContext(
  project: EngineeringProject,
): AssistantBuildPlanContext | null {
  const blueprint = project.buildBlueprint;
  if (!blueprint) return null;
  const progress = getBlueprintProgress(blueprint.tasks, blueprint.stages);
  const nextSteps = getBlueprintNextSteps(blueprint.tasks, blueprint.stages);
  const stageProgress = getBlueprintStageProgress(blueprint.stages, blueprint.tasks);
  const componentName = new Map(
    (project.blueprint?.components ?? []).map((component) => [component.id, component.name]),
  );
  const taskTitle = new Map(blueprint.tasks.map((task) => [task.id, task.title]));
  const names = (ids: ReadonlyArray<string>) =>
    ids
      .map((id) => componentName.get(id))
      .filter((name): name is string => Boolean(name))
      .slice(0, 8);

  return {
    revision: blueprint.revision,
    versionId: blueprint.versionId,
    progress: {
      completedTasks: progress.completedTasks,
      totalTasks: progress.totalTasks,
      percent: progress.percent,
      currentStage: progress.currentStage?.title ?? null,
      blockedTasks: progress.blockedTasks,
      readyTasks: progress.readyTasks,
      invalidatedCompletedTasks: progress.invalidatedCompletedTasks,
      completedNeedingVerification: progress.completedNeedingVerification,
    },
    nextSteps: {
      readyTaskTitles: nextSteps.readyTasks.slice(0, 8).map((task) => task.title),
      blockedTaskTitles: nextSteps.blockedTasks.slice(0, 8).map((task) => task.title),
      recommendedTaskTitle: nextSteps.recommended?.title ?? null,
      recommendedWhy: nextSteps.recommended?.why ?? null,
      missingPrerequisites: nextSteps.missingPrerequisites.slice(0, 10),
    },
    stages: stageProgress.map((stage) => ({
      title: stage.title,
      order: stage.order,
      status: stage.status,
      completedTasks: stage.completedTasks,
      totalTasks: stage.totalTasks,
    })),
    tasks: blueprint.tasks.slice(0, 80).map((task) => ({
      id: task.id,
      title: task.title,
      status: task.status,
      scope: task.scope,
      subsystemName: task.subsystemName,
      purpose: task.purpose.slice(0, 300),
      prerequisiteTaskIds: task.prerequisiteTaskIds.slice(0, 10),
      requiredComponentNames: names(task.requiredComponents),
      documentationBasis: task.documentationBasis,
      missingInformation: task.missingInformation.slice(0, 3),
      completedValidity: task.status === "completed" ? (task.completedValidity ?? null) : null,
    })),
    learning: blueprint.learningPathway.slice(0, 20).map((requirement) => ({
      concept: requirement.concept,
      whyItMatters: requirement.whyItMatters.slice(0, 300),
      difficulty: requirement.difficulty,
      relatedTaskTitles: requirement.relatedTaskIds
        .map((id) => taskTitle.get(id))
        .filter((title): title is string => Boolean(title))
        .slice(0, 5),
    })),
    recentTroubleshooting: (project.troubleshootingHistory ?? []).slice(-5).map((record) => ({
      problem: record.problem.slice(0, 300),
      subsystemName: record.subsystemName,
      status: record.status,
      createdAt: record.createdAt,
      topCauses: record.causes.slice(0, 3).map((cause) => ({
        title: cause.title,
        certainty: cause.certainty,
      })),
    })),
    versions: (project.blueprintVersions ?? []).slice(-5).map((version) => ({
      versionId: version.versionId,
      revision: version.revision,
      reason: version.reason.slice(0, 200),
      createdAt: version.createdAt,
    })),
    recentChanges: (project.projectChanges ?? []).slice(-5).map((change) => ({
      title: change.title,
      summary: change.summary.slice(0, 300),
      timestamp: change.timestamp,
    })),
  };
}
