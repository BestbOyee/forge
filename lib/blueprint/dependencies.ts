import type {
  BlueprintNextSteps,
  BlueprintStage,
  BlockedTaskSummary,
  BuildTask,
  BuildTaskStatus,
  ReadyTaskSummary,
  TaskBlockingPrerequisite,
  TaskDependency,
  TaskDependencySubject,
} from "@/types/blueprint";

/* -------------------------------------------------------------------------- */
/* Validation and cycle detection                                             */
/* -------------------------------------------------------------------------- */

export interface DependencyError {
  code: "UNKNOWN_TASK" | "SELF_DEPENDENCY" | "DUPLICATE_DEPENDENCY" | "CYCLE" | "MISMATCH";
  message: string;
  taskIds: string[];
}

export interface DependencyValidation {
  valid: boolean;
  errors: DependencyError[];
  edges: { taskId: string; dependsOnTaskId: string }[];
}

function edgeKey(edge: { taskId: string; dependsOnTaskId: string }): string {
  return `${edge.taskId}->${edge.dependsOnTaskId}`;
}

/** Find cycles in task -> prerequisite edges. Returns each cycle as a task-id path. */
export function detectCircularDependencies(
  edges: ReadonlyArray<{ taskId: string; dependsOnTaskId: string }>,
): string[][] {
  const prereqs = new Map<string, string[]>();
  for (const edge of edges) {
    const list = prereqs.get(edge.taskId) ?? [];
    if (!list.includes(edge.dependsOnTaskId)) list.push(edge.dependsOnTaskId);
    prereqs.set(edge.taskId, list);
  }
  const state = new Map<string, 0 | 1 | 2>();
  const stack: string[] = [];
  const cycles: string[][] = [];
  const seenCycleKeys = new Set<string>();

  const visit = (id: string) => {
    state.set(id, 1);
    stack.push(id);
    for (const dep of prereqs.get(id) ?? []) {
      const depState = state.get(dep) ?? 0;
      if (depState === 1) {
        const start = stack.indexOf(dep);
        if (start >= 0) {
          const cycle = [...stack.slice(start), dep];
          const canonical = [...cycle].sort().join("|");
          if (!seenCycleKeys.has(canonical)) {
            seenCycleKeys.add(canonical);
            cycles.push(cycle);
          }
        }
      } else if (depState === 0) {
        visit(dep);
      }
    }
    stack.pop();
    state.set(id, 2);
  };

  for (const id of prereqs.keys()) {
    if ((state.get(id) ?? 0) === 0) visit(id);
  }
  return cycles;
}

/**
 * Validate task prerequisites. Checks self-dependencies, missing tasks,
 * duplicates, cycles, and disagreement between `task.prerequisiteTaskIds`
 * and the explicit TaskDependency list.
 */
export function validateTaskDependencies(
  tasks: ReadonlyArray<TaskDependencySubject>,
  dependencies: ReadonlyArray<TaskDependency> = [],
): DependencyValidation {
  const errors: DependencyError[] = [];
  const ids = new Set(tasks.map((task) => task.id));
  const edges: { taskId: string; dependsOnTaskId: string }[] = [];
  const edgeSource = new Map<string, "task" | "dependency">();
  const explicitKeys = new Set<string>();

  for (const dependency of dependencies) {
    const key = edgeKey(dependency);
    if (explicitKeys.has(key)) {
      errors.push({
        code: "DUPLICATE_DEPENDENCY",
        message: `Duplicate dependency edge ${key}.`,
        taskIds: [dependency.taskId, dependency.dependsOnTaskId],
      });
    }
    explicitKeys.add(key);
    if (!ids.has(dependency.taskId) || !ids.has(dependency.dependsOnTaskId)) {
      errors.push({
        code: "UNKNOWN_TASK",
        message: `Dependency ${dependency.id} references a task that does not exist.`,
        taskIds: [dependency.taskId, dependency.dependsOnTaskId],
      });
    }
    if (dependency.taskId === dependency.dependsOnTaskId) {
      errors.push({
        code: "SELF_DEPENDENCY",
        message: `Task "${dependency.taskId}" depends on itself.`,
        taskIds: [dependency.taskId],
      });
    }
    if (!edgeSource.has(key)) edgeSource.set(key, "dependency");
  }

  for (const task of tasks) {
    const seenPrereqs = new Set<string>();
    for (const prereqId of task.prerequisiteTaskIds) {
      const key = `${task.id}->${prereqId}`;
      if (seenPrereqs.has(prereqId)) {
        errors.push({
          code: "DUPLICATE_DEPENDENCY",
          message: `Task "${task.id}" lists prerequisite "${prereqId}" more than once.`,
          taskIds: [task.id, prereqId],
        });
        continue;
      }
      seenPrereqs.add(prereqId);
      if (prereqId === task.id) {
        errors.push({
          code: "SELF_DEPENDENCY",
          message: `Task "${task.id}" depends on itself.`,
          taskIds: [task.id],
        });
        continue;
      }
      if (!ids.has(prereqId)) {
        errors.push({
          code: "UNKNOWN_TASK",
          message: `Task "${task.id}" depends on missing task "${prereqId}".`,
          taskIds: [task.id, prereqId],
        });
      }
      const existingSource = edgeSource.get(key);
      if (existingSource !== "dependency") {
        errors.push({
          code: "MISMATCH",
          message: `Dependency list is missing the edge ${key} declared on the task.`,
          taskIds: [task.id, prereqId],
        });
      }
      const edge = { taskId: task.id, dependsOnTaskId: prereqId };
      if (!edges.some((item) => edgeKey(item) === key)) edges.push(edge);
    }
  }

  for (const dependency of dependencies) {
    const task = tasks.find((item) => item.id === dependency.taskId);
    if (task && !task.prerequisiteTaskIds.includes(dependency.dependsOnTaskId)) {
      errors.push({
        code: "MISMATCH",
        message: `Task "${dependency.taskId}" does not list "${dependency.dependsOnTaskId}" in prerequisiteTaskIds.`,
        taskIds: [dependency.taskId, dependency.dependsOnTaskId],
      });
    }
  }

  const cycles = detectCircularDependencies(edges);
  for (const cycle of cycles) {
    errors.push({
      code: "CYCLE",
      message: `Circular task dependency: ${cycle.join(" → ")}.`,
      taskIds: cycle,
    });
  }

  return { valid: errors.length === 0, errors, edges };
}

/* -------------------------------------------------------------------------- */
/* Readiness and blockers                                                     */
/* -------------------------------------------------------------------------- */

const STATUS_TEXT: Record<BuildTaskStatus, string> = {
  "not-started": "not started",
  ready: "ready",
  "in-progress": "in progress",
  blocked: "blocked",
  completed: "completed",
  "needs-revision": "needs revision",
};

export function isTaskCompletionValid(task: Pick<BuildTask, "status" | "completedValidity">): boolean {
  if (task.status !== "completed") return false;
  if (task.completedValidity === "must-be-repeated" || task.completedValidity === "no-longer-relevant") {
    return false;
  }
  return true;
}

function prerequisiteBlockers(
  task: Pick<BuildTask, "prerequisiteTaskIds">,
  byId: ReadonlyMap<string, BuildTask>,
): TaskBlockingPrerequisite[] {
  const blockers: TaskBlockingPrerequisite[] = [];
  for (const prereqId of task.prerequisiteTaskIds) {
    const prereq = byId.get(prereqId);
    if (!prereq) {
      blockers.push({
        taskId: prereqId,
        title: `Missing prerequisite (${prereqId})`,
        status: "missing",
        reason: "missing",
        note: `Prerequisite task "${prereqId}" is not in this blueprint. Regenerate the blueprint or fix the dependency.`,
      });
      continue;
    }
    if (prereq.status !== "completed") {
      blockers.push({
        taskId: prereq.id,
        title: prereq.title,
        status: prereq.status,
        reason: "not-completed",
        note: `"${prereq.title}" is ${STATUS_TEXT[prereq.status]}. Complete it first.`,
      });
      continue;
    }
    if (prereq.completedValidity === "must-be-repeated") {
      blockers.push({
        taskId: prereq.id,
        title: prereq.title,
        status: prereq.status,
        reason: "invalid",
        note: `"${prereq.title}" is marked as work that must be repeated before dependent tasks continue.`,
      });
      continue;
    }
    if (prereq.completedValidity === "no-longer-relevant") {
      blockers.push({
        taskId: prereq.id,
        title: prereq.title,
        status: prereq.status,
        reason: "invalid",
        note: `"${prereq.title}" is no longer relevant, so dependent tasks need to be re-planned before continuing.`,
      });
    }
  }
  return blockers;
}

export function getTaskBlockers(
  task: Pick<BuildTask, "prerequisiteTaskIds">,
  tasks: ReadonlyArray<BuildTask>,
): TaskBlockingPrerequisite[] {
  return prerequisiteBlockers(task, new Map(tasks.map((item) => [item.id, item])));
}

/**
 * Recompute the derived task statuses from actual prerequisites.
 * - Completed and in-progress tasks are never changed automatically.
 * - A not-started/ready/blocked task becomes ready only when every
 *   prerequisite is completed and still valid.
 * - Missing or invalidated prerequisites produce explicit blockers.
 */
export function computeTaskStatuses(
  tasks: ReadonlyArray<BuildTask>,
): { tasks: BuildTask[]; blockers: Map<string, TaskBlockingPrerequisite[]> } {
  const byId = new Map(tasks.map((task) => [task.id, task]));
  const blockers = new Map<string, TaskBlockingPrerequisite[]>();
  const next = tasks.map((task) => {
    if (task.status === "completed" || task.status === "in-progress" || task.status === "needs-revision") {
      return task;
    }
    // A student-reported blocker is kept until the student explicitly unblocks it.
    if (task.status === "blocked" && task.blockedReason?.trim()) {
      blockers.set(task.id, prerequisiteBlockers(task, byId));
      return task;
    }
    const taskBlockers = prerequisiteBlockers(task, byId);
    blockers.set(task.id, taskBlockers);
    const status: BuildTaskStatus = taskBlockers.length === 0 ? "ready" : "blocked";
    return status === task.status ? task : { ...task, status };
  });
  return { tasks: next, blockers };
}

export function getTaskDescendants(taskId: string, tasks: ReadonlyArray<BuildTask>): string[] {
  const dependents = new Map<string, string[]>();
  for (const task of tasks) {
    for (const prereqId of task.prerequisiteTaskIds) {
      const list = dependents.get(prereqId) ?? [];
      list.push(task.id);
      dependents.set(prereqId, list);
    }
  }
  const found = new Set<string>();
  const queue = [...(dependents.get(taskId) ?? [])];
  while (queue.length > 0) {
    const current = queue.shift()!;
    if (found.has(current)) continue;
    found.add(current);
    queue.push(...(dependents.get(current) ?? []));
  }
  return [...found];
}

export function getReadyTasks(tasks: ReadonlyArray<BuildTask>): BuildTask[] {
  const order = new Map(tasks.map((task, index) => [task.id, index]));
  return tasks
    .filter((task) => task.status === "ready")
    .sort((a, b) => {
      const aUnblocks = getTaskDescendants(a.id, tasks).length;
      const bUnblocks = getTaskDescendants(b.id, tasks).length;
      return bUnblocks - aUnblocks || (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0);
    });
}

export function getBlockedTasks(
  tasks: ReadonlyArray<BuildTask>,
): { task: BuildTask; blockers: TaskBlockingPrerequisite[] }[] {
  const byId = new Map(tasks.map((task) => [task.id, task]));
  return tasks
    .filter((task) => task.status === "blocked")
    .map((task) => ({ task, blockers: prerequisiteBlockers(task, byId) }));
}

/**
 * Build the compact "Next Steps" view: ready tasks (highest unblock count
 * first), blocked tasks with missing prerequisites, and one recommended action.
 */
export function getBlueprintNextSteps(
  tasks: ReadonlyArray<BuildTask>,
  stages: ReadonlyArray<Pick<BlueprintStage, "id" | "title">> = [],
): BlueprintNextSteps {
  const stageTitle = new Map(stages.map((stage) => [stage.id, stage.title]));
  const ready = getReadyTasks(tasks);
  const blocked = getBlockedTasks(tasks);

  const readyTasks: ReadyTaskSummary[] = ready.map((task, index) => {
    const unblocks = getTaskDescendants(task.id, tasks).length;
    return {
      taskId: task.id,
      title: task.title,
      stageId: task.stageId,
      stageTitle: stageTitle.get(task.stageId) ?? task.stageId,
      subsystemName: task.subsystemName,
      unblocks,
      why:
        index === 0
          ? unblocks > 0
            ? `It is ready now and unblocks ${unblocks} downstream task${unblocks === 1 ? "" : "s"}.`
            : "It is ready now and has no downstream blockers."
          : unblocks > 0
            ? `It is also ready and unblocks ${unblocks} downstream task${unblocks === 1 ? "" : "s"}.`
            : "It is also ready to begin.",
    };
  });

  const blockedTasks: BlockedTaskSummary[] = blocked.map(({ task, blockers }) => ({
    taskId: task.id,
    title: task.title,
    stageId: task.stageId,
    stageTitle: stageTitle.get(task.stageId) ?? task.stageId,
    missingPrerequisites: blockers,
  }));

  const missingSet = new Set<string>();
  for (const blockedTask of blockedTasks) {
    for (const blocker of blockedTask.missingPrerequisites) {
      if (blocker.reason === "missing") {
        missingSet.add(`Missing prerequisite task "${blocker.taskId}" for "${blockedTask.title}".`);
      } else if (blocker.reason === "invalid") {
        missingSet.add(blocker.note);
      } else {
        missingSet.add(`Complete "${blocker.title}" before "${blockedTask.title}".`);
      }
    }
  }

  const recommendedTask = ready[0] ?? null;
  const recommended = recommendedTask
    ? {
        taskId: recommendedTask.id,
        title: recommendedTask.title,
        why: readyTasks[0]?.why ?? "It is ready to begin.",
        unblocks: readyTasks[0]?.unblocks ?? 0,
      }
    : null;

  const allComplete =
    tasks.length > 0 &&
    tasks.every((task) => task.status === "completed" && isTaskCompletionValid(task));

  return {
    readyTasks,
    blockedTasks,
    missingPrerequisites: [...missingSet],
    recommended,
    allComplete,
  };
}

/**
 * Rebuild TaskDependency records from each task's prerequisiteTaskIds so the
 * graph stays consistent after a project or blueprint update.
 */
export function tasksToDependencies(
  tasks: ReadonlyArray<Pick<BuildTask, "id" | "prerequisiteTaskIds">>,
  existing: ReadonlyArray<TaskDependency> = [],
): TaskDependency[] {
  const reasons = new Map(
    existing.map((dependency) => [
      `${dependency.taskId}->${dependency.dependsOnTaskId}`,
      dependency.reason,
    ]),
  );
  const dependencies: TaskDependency[] = [];
  const usedIds = new Set<string>();
  for (const task of tasks) {
    for (const prereqId of task.prerequisiteTaskIds) {
      const key = `${task.id}->${prereqId}`;
      let id = `dep-${task.id}-${prereqId}`.slice(0, 180);
      let suffix = 2;
      while (usedIds.has(id)) {
        id = `dep-${task.id}-${prereqId}-${suffix}`.slice(0, 180);
        suffix += 1;
      }
      usedIds.add(id);
      dependencies.push({
        id,
        taskId: task.id,
        dependsOnTaskId: prereqId,
        reason: reasons.get(key) ?? "This prerequisite must be completed first.",
      });
    }
  }
  return dependencies;
}

/** Small helper used by workflow merges to keep prerequisite lists consistent. */
export function sanitizePrerequisites(
  tasks: ReadonlyArray<BuildTask>,
  removeTaskIds: ReadonlySet<string> = new Set(),
): BuildTask[] {
  const validIds = new Set(
    tasks.filter((task) => !removeTaskIds.has(task.id)).map((task) => task.id),
  );
  return tasks
    .filter((task) => validIds.has(task.id))
    .map((task) => ({
      ...task,
      prerequisiteTaskIds: task.prerequisiteTaskIds.filter((id) => validIds.has(id) && id !== task.id),
    }));
}
