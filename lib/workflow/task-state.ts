/**
 * Deterministic UI state for one roadmap task.
 *
 * Task state is derived from existing project data (roadmap criteria, build
 * task status, prerequisites, and blockers). It is never stored separately.
 */

import type { BuildTask } from "@/types/blueprint";
import type {
  ProjectRoadmap,
  WorkflowAction,
  WorkflowStage,
  WorkflowStageStep,
  WorkflowTaskSubtask,
} from "@/types/workflow";
import { getTaskBlockers, isTaskCompletionValid } from "@/lib/blueprint/dependencies";

export type TaskWorkspaceState =
  | "not-started"
  | "in-progress"
  | "ready"
  | "completed"
  | "blocked";

export const TASK_STATE_LABELS: Record<TaskWorkspaceState, string> = {
  "not-started": "Not started",
  "in-progress": "In progress",
  ready: "Ready to complete",
  completed: "Completed",
  blocked: "Blocked",
};

export interface TaskBlocker {
  id: string;
  message: string;
  kind: "prerequisite" | "dependency" | "blocked" | "revision" | "resource";
  taskId?: string | null;
  stepId?: string | null;
  stageId?: WorkflowStage["id"] | null;
  actionLabel?: string;
}

export interface DerivedTaskState {
  state: TaskWorkspaceState;
  completed: boolean;
  canStart: boolean;
  canComplete: boolean;
  canReopen: boolean;
  needsRevision: boolean;
  requirementsTotal: number;
  requirementsMet: number;
  manualSubtasks: WorkflowTaskSubtask[];
  validatedSubtasks: WorkflowTaskSubtask[];
  outstanding: string[];
  blockers: TaskBlocker[];
  buildTask: BuildTask | null;
}

export function deriveTaskState({
  step,
  stage,
  stageIndex,
  stages,
  buildTasks,
}: {
  step: WorkflowStageStep;
  stage: WorkflowStage;
  stageIndex: number;
  stages: ReadonlyArray<WorkflowStage>;
  buildTasks: ReadonlyArray<BuildTask>;
}): DerivedTaskState {
  const buildTask = step.taskId ? buildTasks.find((task) => task.id === step.taskId) ?? null : null;
  const manualSubtasks = step.subtasks.filter((subtask) => subtask.kind === "manual");
  const validatedSubtasks = step.subtasks.filter((subtask) => subtask.kind === "validated");
  const blockers: TaskBlocker[] = [];
  const completed = step.done;
  const previousStage = stageIndex > 0 ? stages[stageIndex - 1] ?? null : null;
  // Point the dependency blocker at the first incomplete earlier phase, which is
  // the actual prerequisite the student must resolve before this phase opens.
  const blockingStage =
    stages.slice(0, stageIndex).find((item) => !item.requiredTasksComplete) ?? previousStage;

  if (!completed) {
    if (step.id === "build-resources" && !step.done) {
      blockers.push({
        id: "resource-build-resources",
        message:
          step.detail && step.detail !== "All listed resources are available."
            ? `Missing required resources — ${step.detail}`
            : "Required components, tools, or materials are missing. Add them in Project Settings.",
        kind: "resource",
        actionLabel: "Open Project Settings",
      });
    }
    if (stage.status === "upcoming" && !buildTask) {
      blockers.push({
        id: `dependency-${stage.id}`,
        message: `Complete ${blockingStage?.title ?? "the previous phase"} before completing this task.`,
        kind: "dependency",
        stageId: blockingStage?.id ?? null,
        stepId: blockingStage?.nextStepId ?? null,
        actionLabel: blockingStage ? `Open ${blockingStage.title}` : undefined,
      });
    }

    if (buildTask) {
      const prerequisiteBlockers = getTaskBlockers(buildTask, buildTasks);
      if (buildTask.status === "blocked") {
        if (buildTask.blockedReason) {
          blockers.push({
            id: `manual-blocker-${buildTask.id}`,
            message: buildTask.blockedReason,
            kind: "blocked",
            taskId: buildTask.id,
            actionLabel: "Clear reported blocker",
          });
        } else if (prerequisiteBlockers.length > 0) {
          for (const blocker of prerequisiteBlockers) {
            blockers.push({
              id: `prerequisite-${blocker.taskId}`,
              message: `Complete prerequisite: ${blocker.title}.`,
              kind: "prerequisite",
              taskId: blocker.taskId,
            });
          }
        } else {
          blockers.push({
            id: `blocked-${buildTask.id}`,
            message: "A required prerequisite is not complete.",
            kind: "blocked",
          });
        }
      } else if (prerequisiteBlockers.length > 0) {
        for (const blocker of prerequisiteBlockers) {
          blockers.push({
            id: `prerequisite-${blocker.taskId}`,
            message: `Complete prerequisite: ${blocker.title}.`,
            kind: "prerequisite",
            taskId: blocker.taskId,
          });
        }
      }
      if (
        buildTask.status === "completed" &&
        !isTaskCompletionValid(buildTask) &&
        blockers.length === 0
      ) {
        blockers.push({
          id: `revision-${buildTask.id}`,
          message:
            buildTask.validityReason ||
            "Completed work must be verified or repeated after a design change.",
          kind: "revision",
          taskId: buildTask.id,
          actionLabel: "Reopen task",
        });
      }
    }
  }

  const checkedManual = manualSubtasks.filter((subtask) => subtask.done).length;
  const manualDone = manualSubtasks.every((subtask) => subtask.done);
  const validatedDone = validatedSubtasks.filter((subtask) => subtask.done).length;

  let state: TaskWorkspaceState;
  let canStart = false;
  let canComplete = false;
  let canReopen = false;
  let needsRevision = false;

  if (completed) {
    state = "completed";
    canReopen = true;
  } else if (blockers.length > 0) {
    state = "blocked";
  } else if (buildTask) {
    if (buildTask.status === "in-progress") {
      if (manualDone) {
        state = "ready";
        canComplete = true;
      } else {
        state = "in-progress";
      }
    } else if (buildTask.status === "needs-revision") {
      state = "in-progress";
      needsRevision = true;
      canStart = true;
    } else if (buildTask.status === "ready" || buildTask.status === "not-started") {
      state = "not-started";
      canStart = true;
    } else {
      state = "in-progress";
    }
  } else if (step.criteriaMet) {
    state = "ready";
    canComplete = true;
  } else if (step.completionStatus === "reopened" || validatedDone > 0) {
    state = "in-progress";
  } else {
    state = "not-started";
  }

  const outstanding: string[] = [];
  if (!completed) {
    if (buildTask) {
      if (buildTask.status === "needs-revision") {
        outstanding.push(
          buildTask.revisionReason || "Update the task to reflect new evidence.",
        );
      }
      for (const subtask of manualSubtasks) {
        if (!subtask.done) outstanding.push(subtask.label);
      }
    } else {
      for (const criterion of step.criteria) {
        if (!criterion.met) outstanding.push(criterion.label);
      }
    }
  }

  const requirementsTotal = buildTask ? manualSubtasks.length : validatedSubtasks.length;
  const requirementsMet = buildTask
    ? completed
      ? requirementsTotal
      : checkedManual
    : completed
      ? requirementsTotal
      : validatedDone;

  return {
    state,
    completed,
    canStart,
    canComplete,
    canReopen,
    needsRevision,
    requirementsTotal,
    requirementsMet,
    manualSubtasks,
    validatedSubtasks,
    outstanding,
    blockers,
    buildTask,
  };
}

export interface NextTaskTarget {
  stage: WorkflowStage;
  step: WorkflowStageStep;
}

/**
 * Find the next actionable incomplete task in roadmap order. Build tasks that
 * are blocked by an unmet prerequisite are skipped so the student is not sent
 * to a task that cannot be completed yet.
 */
export function findNextActionableTask(
  roadmap: ProjectRoadmap,
  buildTasks: ReadonlyArray<BuildTask>,
): NextTaskTarget | null {
  const buildTaskById = new Map(buildTasks.map((task) => [task.id, task]));
  for (const stage of roadmap.stages) {
    if (stage.requiredTasksComplete) continue;
    const incomplete = stage.steps.filter((step) => step.required && !step.done);
    if (incomplete.length === 0) continue;
    const actionable = incomplete.find((step) => {
      if (step.id === "build-resources" && !step.done) return false;
      if (!step.taskId) return true;
      const buildTask = buildTaskById.get(step.taskId);
      return buildTask?.status !== "blocked";
    });
    if (actionable) return { stage, step: actionable };
    return null;
  }
  return null;
}

/** Find the roadmap task that a next-action recommendation refers to. */
export function findStepForAction(
  roadmap: ProjectRoadmap,
  action: Pick<
    WorkflowAction,
    "id" | "stageId" | "targetStageId" | "tool" | "buildSection" | "taskId"
  >,
): NextTaskTarget | null {
  const stageIds = [action.targetStageId, action.stageId];
  for (const stageId of stageIds) {
    const stage = roadmap.stages.find((item) => item.id === stageId);
    if (!stage) continue;
    if (action.taskId) {
      const byTask = stage.steps.find((step) => step.taskId === action.taskId);
      if (byTask) return { stage, step: byTask };
    }
    const byAction = stage.steps.find((step) => step.actionId === action.id);
    if (byAction) return { stage, step: byAction };
    const byTool = stage.steps.find(
      (step) =>
        step.tool === action.tool &&
        (action.buildSection == null || step.buildSection === action.buildSection),
    );
    if (byTool) return { stage, step: byTool };
    const byToolOnly = stage.steps.find((step) => step.tool === action.tool);
    if (byToolOnly) return { stage, step: byToolOnly };
  }
  return null;
}

/** Resolve a task focus from URL or activity data to a roadmap task. */
export function findStepInStage(
  stage: WorkflowStage,
  focus: {
    taskId?: string | null;
    tool?: string | null;
    buildSection?: string | null;
  },
): WorkflowStageStep | null {
  const { taskId, tool, buildSection } = focus;
  if (taskId) {
    const direct = stage.steps.find((step) => step.id === taskId || step.taskId === taskId);
    if (direct) return direct;
  }
  if (tool) {
    const exact = stage.steps.find(
      (step) =>
        step.tool === tool &&
        (buildSection == null || step.buildSection === buildSection),
    );
    if (exact) return exact;
    const byTool = stage.steps.find((step) => step.tool === tool);
    if (byTool) return byTool;
  }
  return null;
}

/** Find the build-phase roadmap task for a build task id. */
export function findBuildStepForTask(
  roadmap: ProjectRoadmap,
  buildTaskId: string,
): NextTaskTarget | null {
  const stage = roadmap.stages.find((item) => item.id === "build");
  if (!stage) return null;
  const step = stage.steps.find((item) => item.taskId === buildTaskId);
  return step ? { stage, step } : null;
}
