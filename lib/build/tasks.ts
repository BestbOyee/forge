/**
 * Phase 6 task controls layered on the Phase 4 build blueprint.
 *
 * All state changes are recorded in taskHistory. Manual blockers and
 * needs-revision states are preserved by dependency recomputation until the
 * student resolves them.
 */

import type { EngineeringProject } from "@/types/project";
import type { BuildTask, TaskHistoryEntry, TaskHistoryEventType } from "@/types/blueprint";
import { computeTaskStatuses, getTaskBlockers, tasksToDependencies } from "@/lib/blueprint/dependencies";
import { refreshProjectStatus } from "@/lib/projects/workflow";
import { createId } from "@/lib/utils/id";
import { cleanText } from "./shared";

function requireTasks(project: EngineeringProject) {
  if (!project.buildBlueprint) {
    throw new Error("Generate the build blueprint before working on construction tasks.");
  }
  return project.buildBlueprint;
}

function writeUpdatedTasks(
  project: EngineeringProject,
  tasks: BuildTask[],
  timestamp: string,
  historyInput: {
    task: BuildTask;
    type: TaskHistoryEventType;
    previousStatus: BuildTask["status"];
    nextStatus: BuildTask["status"];
    note: string;
  },
): EngineeringProject {
  const blueprint = requireTasks(project);
  const statuses = computeTaskStatuses(tasks);
  const entry: TaskHistoryEntry = {
    id: createId("th"),
    taskId: historyInput.task.id,
    taskTitle: historyInput.task.title,
    at: timestamp,
    type: historyInput.type,
    previousStatus: historyInput.previousStatus,
    nextStatus: historyInput.nextStatus,
    validity: historyInput.task.completedValidity ?? null,
    note: historyInput.note.slice(0, 500),
    revision: blueprint.revision,
  };
  const nextProject: EngineeringProject = {
    ...project,
    buildBlueprint: {
      ...blueprint,
      tasks: statuses.tasks,
      taskDependencies: tasksToDependencies(statuses.tasks, blueprint.taskDependencies),
    },
    taskHistory: [...(project.taskHistory ?? []), entry].slice(-300),
    updatedAt: timestamp,
  };
  return { ...nextProject, status: refreshProjectStatus(nextProject) };
}

/** Record partial progress (1-99%) on a ready, in-progress, or needs-revision task. */
export function recordBuildTaskProgress(
  project: EngineeringProject,
  taskId: string,
  input: { percent: number; note?: string },
  now?: string,
): EngineeringProject {
  const blueprint = requireTasks(project);
  const timestamp = now ?? new Date().toISOString();
  const percent = Number(input.percent);
  if (!Number.isFinite(percent) || !Number.isInteger(percent) || percent < 1 || percent > 99) {
    throw new Error("Progress must be a whole number from 1 to 99. Use Mark complete for finished tasks.");
  }
  const computed = computeTaskStatuses(blueprint.tasks);
  const task = computed.tasks.find((item) => item.id === taskId);
  if (!task) throw new Error("That build task was not found in the current blueprint.");
  if (task.status === "completed") {
    throw new Error("This task is completed. Reopen it or mark it as needing revision before recording more progress.");
  }
  if (task.status === "blocked") {
    const blockers = getTaskBlockers(task, computed.tasks);
    throw new Error(
      task.blockedReason
        ? `This task is marked blocked: ${task.blockedReason}. Unblock it before recording progress.`
        : `This task is blocked by incomplete prerequisites: ${blockers.map((blocker) => blocker.title).join(", ") || "unknown prerequisite"}.`,
    );
  }
  const note = cleanText(input.note, 400);
  const updated: BuildTask = {
    ...task,
    status: "in-progress",
    progressPercent: percent,
    progressNote: note || task.progressNote || null,
    blockedReason: null,
    updatedAt: timestamp,
  };
  const nextTasks = computed.tasks.map((item) => (item.id === taskId ? updated : item));
  return writeUpdatedTasks(project, nextTasks, timestamp, {
    task,
    type: "progress",
    previousStatus: task.status,
    nextStatus: "in-progress",
    note: `Partial progress recorded at ${percent}%${note ? `: ${note}` : "."}`,
  });
}

/** Mark a task blocked with a student-reported reason. */
export function blockBuildTask(
  project: EngineeringProject,
  taskId: string,
  reason: string,
  now?: string,
): EngineeringProject {
  const blueprint = requireTasks(project);
  const timestamp = now ?? new Date().toISOString();
  const text = cleanText(reason, 300);
  if (!text) throw new Error("Describe what blocks this task before saving.");
  const computed = computeTaskStatuses(blueprint.tasks);
  const task = computed.tasks.find((item) => item.id === taskId);
  if (!task) throw new Error("That build task was not found in the current blueprint.");
  if (task.status === "completed") {
    throw new Error("This task is already completed. Reopen it or mark it as needing revision first.");
  }
  if (task.status === "blocked" && task.blockedReason === text) return project;
  const updated: BuildTask = {
    ...task,
    status: "blocked",
    blockedReason: text,
    updatedAt: timestamp,
  };
  const nextTasks = computed.tasks.map((item) => (item.id === taskId ? updated : item));
  return writeUpdatedTasks(project, nextTasks, timestamp, {
    task,
    type: "blocked",
    previousStatus: task.status,
    nextStatus: "blocked",
    note: `Task marked blocked: ${text}`,
  });
}

/** Clear a student-reported blocker and let prerequisites decide readiness again. */
export function unblockBuildTask(
  project: EngineeringProject,
  taskId: string,
  now?: string,
): EngineeringProject {
  const blueprint = requireTasks(project);
  const timestamp = now ?? new Date().toISOString();
  const computed = computeTaskStatuses(blueprint.tasks);
  const task = computed.tasks.find((item) => item.id === taskId);
  if (!task) throw new Error("That build task was not found in the current blueprint.");
  if (task.status !== "blocked" || !task.blockedReason) {
    throw new Error("Only tasks with a student-reported blocker can be unblocked here.");
  }
  const cleared: BuildTask = { ...task, blockedReason: null, status: "ready", updatedAt: timestamp };
  const nextTasks = computed.tasks.map((item) => (item.id === taskId ? cleared : item));
  const statuses = computeTaskStatuses(nextTasks);
  const finalTask = statuses.tasks.find((item) => item.id === taskId)!;
  return writeUpdatedTasks(project, statuses.tasks, timestamp, {
    task: finalTask,
    type: "unblocked",
    previousStatus: "blocked",
    nextStatus: finalTask.status,
    note: "Student-reported blocker cleared.",
  });
}

/** Mark a task as needing revision from new evidence (test failure, observation, issue). */
export function markBuildTaskNeedsRevision(
  project: EngineeringProject,
  taskId: string,
  reason: string,
  now?: string,
): EngineeringProject {
  const blueprint = requireTasks(project);
  const timestamp = now ?? new Date().toISOString();
  const text = cleanText(reason, 400);
  if (!text) throw new Error("Describe why this task needs revision before saving.");
  const computed = computeTaskStatuses(blueprint.tasks);
  const task = computed.tasks.find((item) => item.id === taskId);
  if (!task) throw new Error("That build task was not found in the current blueprint.");
  if (task.status === "needs-revision") return project;
  const updated: BuildTask = {
    ...task,
    status: "needs-revision",
    revisionReason: text,
    blockedReason: null,
    completedAt: null,
    completedValidity: null,
    validityReason: null,
    updatedAt: timestamp,
  };
  const nextTasks = computed.tasks.map((item) => (item.id === taskId ? updated : item));
  return writeUpdatedTasks(project, nextTasks, timestamp, {
    task: updated,
    type: "needs-revision",
    previousStatus: task.status,
    nextStatus: "needs-revision",
    note: `Task needs revision: ${text}`,
  });
}

/** Tasks directly affected when a specific task is reopened/revised (used by UI hints). */
export function taskDependentTitles(project: EngineeringProject, taskId: string): string[] {
  const tasks = project.buildBlueprint?.tasks ?? [];
  return tasks.filter((task) => task.prerequisiteTaskIds.includes(taskId)).map((task) => task.title);
}
