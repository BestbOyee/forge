import type {
  BlueprintProgress,
  BlueprintStage,
  BlueprintStageProgress,
  BuildTask,
  BuildTaskStatus,
} from "@/types/blueprint";
import { isTaskCompletionValid } from "./dependencies";

export function getStageStatusFromTasks(tasks: ReadonlyArray<BuildTask>): BuildTaskStatus {
  if (tasks.length === 0) return "not-started";
  if (tasks.every((task) => task.status === "completed" && isTaskCompletionValid(task))) {
    return "completed";
  }
  if (tasks.some((task) => task.status === "needs-revision")) return "needs-revision";
  if (tasks.some((task) => task.status === "in-progress")) return "in-progress";
  if (tasks.some((task) => task.status === "ready")) return "ready";
  if (
    tasks.some((task) => task.status === "blocked") ||
    tasks.some((task) => task.status === "completed" && !isTaskCompletionValid(task))
  ) {
    return "blocked";
  }
  return "not-started";
}

export function getBlueprintStageProgress(
  stages: ReadonlyArray<BlueprintStage>,
  tasks: ReadonlyArray<BuildTask>,
): BlueprintStageProgress[] {
  const stageTitle = new Map(stages.map((stage) => [stage.id, stage.title]));
  return [...stages]
    .sort((a, b) => a.order - b.order)
    .map((stage) => {
      const stageTasks = stage.taskIds
        .map((taskId) => tasks.find((task) => task.id === taskId))
        .filter((task): task is BuildTask => task != null);
      const hours = stageTasks.reduce((total, task) => total + (task.estimatedDurationHours ?? 0), 0);
      return {
        stageId: stage.id,
        title: stage.title,
        order: stage.order,
        status: getStageStatusFromTasks(stageTasks),
        totalTasks: stageTasks.length,
        completedTasks: stageTasks.filter((task) => task.status === "completed").length,
        inProgressTasks: stageTasks.filter((task) => task.status === "in-progress").length,
        readyTasks: stageTasks.filter((task) => task.status === "ready").length,
        blockedTasks: stageTasks.filter((task) => task.status === "blocked").length,
        estimatedDurationHours: stageTasks.some((task) => task.estimatedDurationHours != null)
          ? Math.round(hours * 10) / 10
          : stage.estimatedDurationHours,
        prerequisiteStageIds: [...stage.prerequisiteStageIds],
        prerequisiteStageTitles: stage.prerequisiteStageIds.map(
          (id) => stageTitle.get(id) ?? id,
        ),
      };
    });
}

/**
 * Progress is calculated only from actual task statuses. There is no random
 * or AI-generated completion percentage.
 */
export function getBlueprintProgress(
  tasks: ReadonlyArray<BuildTask>,
  stages: ReadonlyArray<BlueprintStage> = [],
): BlueprintProgress {
  const total = tasks.length;
  const completedTasks = tasks.filter((task) => task.status === "completed").length;
  const validCompleted = tasks.filter((task) => isTaskCompletionValid(task)).length;
  const completedNeedingVerification = tasks.filter(
    (task) => task.status === "completed" && task.completedValidity === "requires-verification",
  ).length;
  const invalidatedCompletedTasks = tasks.filter(
    (task) =>
      task.status === "completed" &&
      (task.completedValidity === "must-be-repeated" || task.completedValidity === "no-longer-relevant"),
  ).length;
  const inProgressTasks = tasks.filter((task) => task.status === "in-progress").length;
  const readyTasks = tasks.filter((task) => task.status === "ready").length;
  const blockedTasks = tasks.filter((task) => task.status === "blocked").length;
  const notStartedTasks = tasks.filter((task) => task.status === "not-started").length;
  const needsRevisionTasks = tasks.filter((task) => task.status === "needs-revision").length;

  const sortedStages = [...stages].sort((a, b) => a.order - b.order);
  let currentStage: BlueprintProgress["currentStage"] = null;
  for (const stage of sortedStages) {
    const stageTasks = stage.taskIds
      .map((taskId) => tasks.find((task) => task.id === taskId))
      .filter((task): task is BuildTask => task != null);
    const stageDone =
      stageTasks.length > 0 &&
      stageTasks.every((task) => task.status === "completed" && isTaskCompletionValid(task));
    if (!stageDone) {
      currentStage = { stageId: stage.id, title: stage.title, order: stage.order };
      break;
    }
  }
  if (!currentStage && sortedStages.length > 0 && readyTasks === 0 && blockedTasks === 0 && invalidatedCompletedTasks === 0 && inProgressTasks === 0 && notStartedTasks === 0) {
    currentStage = null;
  }

  const outstanding: string[] = [];
  if (completedNeedingVerification > 0) {
    outstanding.push(
      `${completedNeedingVerification} completed task${completedNeedingVerification === 1 ? "" : "s"} need verification after a project change.`,
    );
  }
  if (invalidatedCompletedTasks > 0) {
    outstanding.push(
      `${invalidatedCompletedTasks} previously completed task${invalidatedCompletedTasks === 1 ? "" : "s"} must be repeated or are no longer relevant.`,
    );
  }
  const withoutInfo = tasks.filter((task) => task.missingInformation.length > 0).length;
  if (withoutInfo > 0) {
    outstanding.push(
      `${withoutInfo} task${withoutInfo === 1 ? "" : "s"} list missing technical information to confirm from documentation.`,
    );
  }
  if (blockedTasks > 0) {
    outstanding.push(`${blockedTasks} task${blockedTasks === 1 ? "" : "s"} are blocked by prerequisites.`);
  }
  if (needsRevisionTasks > 0) {
    outstanding.push(
      `${needsRevisionTasks} task${needsRevisionTasks === 1 ? "" : "s"} need revision from new build evidence.`,
    );
  }
  if (total > 0 && validCompleted === total) {
    outstanding.push("All build tasks are complete and valid.");
  } else if (total === 0) {
    outstanding.push("No build tasks exist yet. Generate the build blueprint from the project architecture.");
  }

  return {
    totalTasks: total,
    completedTasks,
    completedNeedingVerification,
    invalidatedCompletedTasks,
    inProgressTasks,
    readyTasks,
    blockedTasks,
    notStartedTasks,
    percent: total > 0 ? Math.round((validCompleted / total) * 100) : 0,
    currentStage,
    blockedTaskIds: tasks.filter((task) => task.status === "blocked").map((task) => task.id),
    outstandingRequirements: outstanding,
  };
}

export function getTaskCounts(tasks: ReadonlyArray<BuildTask>): Record<BuildTaskStatus, number> {
  return {
    "not-started": tasks.filter((task) => task.status === "not-started").length,
    ready: tasks.filter((task) => task.status === "ready").length,
    "in-progress": tasks.filter((task) => task.status === "in-progress").length,
    blocked: tasks.filter((task) => task.status === "blocked").length,
    completed: tasks.filter((task) => task.status === "completed").length,
    "needs-revision": tasks.filter((task) => task.status === "needs-revision").length,
  };
}
