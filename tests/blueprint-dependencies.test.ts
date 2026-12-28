import { describe, expect, it } from "vitest";
import type { BuildTask } from "@/types/blueprint";
import {
  computeTaskStatuses,
  detectCircularDependencies,
  getBlueprintNextSteps,
  getBlockedTasks,
  getReadyTasks,
  getTaskBlockers,
  getTaskDescendants,
  tasksToDependencies,
  validateTaskDependencies,
} from "@/lib/blueprint/dependencies";
import {
  addBuildTaskNote,
  completeBuildTask,
  generateProjectBuildBlueprint,
  reopenBuildTask,
  startBuildTask,
} from "@/lib/blueprint/workflow";
import { FIXED_TIME, makeProject } from "./fixtures";

function task(id: string, prerequisiteTaskIds: string[] = [], overrides: Partial<BuildTask> = {}): BuildTask {
  return {
    id,
    title: `Task ${id}`,
    description: `Description for ${id}`,
    purpose: `Purpose for ${id}`,
    stageId: "stage-1",
    subsystemId: null,
    subsystemName: null,
    scope: "component",
    primaryComponentId: null,
    requiredComponents: [],
    requiredTools: [],
    requiredMaterials: [],
    requiredSkills: [],
    requiredSoftware: [],
    resources: [],
    estimatedDurationHours: 1,
    estimatedDuration: "About 1 hour",
    prerequisiteTaskIds,
    instructions: ["Do the task carefully."],
    expectedResult: "The task result is observed.",
    completionCriteria: ["Result matches the expected outcome."],
    verification: {
      procedure: ["Check the result."],
      expectedObservation: "Result is correct.",
      failureConditions: [],
      troubleshooting: [],
    },
    commonProblems: [],
    safetyConsiderations: ["Disconnect power before changing wiring."],
    learningRequirementIds: [],
    status: "not-started",
    documentationBasis: "project-plan",
    documentationNotes: [],
    missingInformation: [],
    notes: [],
    ...overrides,
  };
}

describe("dependency engine", () => {
  it("marks root tasks ready and dependents blocked until every prerequisite is completed", () => {
    let tasks = [task("a"), task("b", ["a"]), task("c", ["a", "b"])];
    let computed = computeTaskStatuses(tasks);
    expect(computed.tasks.find((item) => item.id === "a")?.status).toBe("ready");
    expect(computed.tasks.find((item) => item.id === "b")?.status).toBe("blocked");
    expect(computed.tasks.find((item) => item.id === "c")?.status).toBe("blocked");
    expect(computed.blockers.get("c")?.map((blocker) => blocker.taskId)).toEqual(["a", "b"]);

    tasks = computed.tasks.map((item) =>
      item.id === "a" ? { ...item, status: "completed", completedValidity: "still-valid" } : item,
    );
    computed = computeTaskStatuses(tasks);
    expect(computed.tasks.find((item) => item.id === "b")?.status).toBe("ready");
    expect(computed.tasks.find((item) => item.id === "c")?.status).toBe("blocked");

    tasks = computed.tasks.map((item) =>
      item.id === "b" ? { ...item, status: "completed", completedValidity: "still-valid" } : item,
    );
    computed = computeTaskStatuses(tasks);
    expect(computed.tasks.find((item) => item.id === "c")?.status).toBe("ready");
  });

  it("validates a valid dependency graph and rejects cycles, self-dependencies, duplicates, and unknown tasks", () => {
    const validTasks = [task("a"), task("b", ["a"]), task("c", ["a", "b"])];
    const valid = validateTaskDependencies(validTasks, tasksToDependencies(validTasks));
    expect(valid.valid).toBe(true);
    expect(valid.errors).toEqual([]);
    expect(valid.edges).toHaveLength(3);

    const cycleTasks = [task("a"), task("b", ["a"]), task("c", ["b", "a"])];
    // Replace c's prerequisites to create a -> c -> b -> a cycle.
    const cyclic = [task("a", ["c"]), task("b", ["a"]), task("c", ["b"])];
    const cycleResult = validateTaskDependencies(cyclic);
    expect(cycleResult.valid).toBe(false);
    expect(cycleResult.errors.some((error) => error.code === "CYCLE")).toBe(true);
    const detected = detectCircularDependencies([
      { taskId: "a", dependsOnTaskId: "c" },
      { taskId: "b", dependsOnTaskId: "a" },
      { taskId: "c", dependsOnTaskId: "b" },
    ]);
    expect(detected).toHaveLength(1);
    expect(new Set(detected[0])).toEqual(new Set(["a", "b", "c"]));

    const selfResult = validateTaskDependencies([task("a", ["a"])]);
    expect(selfResult.valid).toBe(false);
    expect(selfResult.errors.some((error) => error.code === "SELF_DEPENDENCY")).toBe(true);

    const duplicateResult = validateTaskDependencies([task("a"), task("b", ["a", "a"])]);
    expect(duplicateResult.valid).toBe(false);
    expect(duplicateResult.errors.some((error) => error.code === "DUPLICATE_DEPENDENCY")).toBe(true);
    void cycleTasks;

    const unknownResult = validateTaskDependencies([task("a", ["ghost"])]);
    expect(unknownResult.valid).toBe(false);
    expect(unknownResult.errors.some((error) => error.code === "UNKNOWN_TASK")).toBe(true);

    const explicit = tasksToDependencies(validTasks);
    const mismatch = validateTaskDependencies(
      validTasks,
      explicit.filter((dependency) => dependency.taskId !== "c"),
    );
    expect(mismatch.valid).toBe(false);
    expect(mismatch.errors.some((error) => error.code === "MISMATCH")).toBe(true);
  });

  it("identifies missing and invalidated prerequisites as explicit blockers", () => {
    const missing = [task("a", ["ghost"])];
    const computedMissing = computeTaskStatuses(missing);
    expect(computedMissing.tasks[0].status).toBe("blocked");
    expect(getTaskBlockers(missing[0], missing)[0]).toMatchObject({
      taskId: "ghost",
      reason: "missing",
    });

    const invalid = [
      task("a", [], {
        status: "completed",
        completedValidity: "must-be-repeated",
        validityReason: "The component was replaced.",
      }),
      task("b", ["a"]),
    ];
    const computedInvalid = computeTaskStatuses(invalid);
    // Completed work is never automatically changed.
    expect(computedInvalid.tasks.find((item) => item.id === "a")?.status).toBe("completed");
    expect(computedInvalid.tasks.find((item) => item.id === "b")?.status).toBe("blocked");
    const blockers = getBlockedTasks(computedInvalid.tasks);
    expect(blockers[0].blockers[0]).toMatchObject({ taskId: "a", reason: "invalid" });
    const nextSteps = getBlueprintNextSteps(computedInvalid.tasks);
    expect(nextSteps.recommended).toBeNull();
    expect(nextSteps.blockedTasks).toHaveLength(1);
    expect(nextSteps.missingPrerequisites.join(" ")).toContain("must be repeated");
  });

  it("prioritizes ready tasks that unblock the most downstream tasks and lists missing prerequisites", () => {
    const tasks = computeTaskStatuses([
      task("root-many"),
      task("root-none"),
      task("child-1", ["root-many"]),
      task("child-2", ["root-many"]),
      task("grandchild", ["child-2"]),
      task("blocked-root", ["ghost"]),
    ]).tasks;
    expect(getTaskDescendants("root-many", tasks)).toEqual(
      expect.arrayContaining(["child-1", "child-2", "grandchild"]),
    );
    const ready = getReadyTasks(tasks);
    expect(ready.map((item) => item.id)).toEqual(["root-many", "root-none"]);
    const nextSteps = getBlueprintNextSteps(tasks, [{ id: "stage-1", title: "Stage one" }]);
    expect(nextSteps.recommended?.taskId).toBe("root-many");
    expect(nextSteps.recommended?.unblocks).toBe(3);
    expect(nextSteps.recommended?.why).toContain("unblocks 3 downstream tasks");
    expect(nextSteps.readyTasks[0]).toMatchObject({
      taskId: "root-many",
      stageTitle: "Stage one",
    });
    expect(nextSteps.blockedTasks.map((item) => item.taskId)).toContain("blocked-root");
    expect(nextSteps.missingPrerequisites.join(" ")).toContain("ghost");
  });

  it("rebuilds TaskDependency records from prerequisiteTaskIds while keeping reasons", () => {
    const tasks = [task("a"), task("b", ["a"])];
    const existing = [
      {
        id: "dep-b-a",
        taskId: "b",
        dependsOnTaskId: "a",
        reason: "Custom prerequisite reason.",
      },
    ];
    const rebuilt = tasksToDependencies(tasks, existing);
    expect(rebuilt).toHaveLength(1);
    expect(rebuilt[0]).toMatchObject({
      taskId: "b",
      dependsOnTaskId: "a",
      reason: "Custom prerequisite reason.",
    });
    expect(validateTaskDependencies(tasks, rebuilt).valid).toBe(true);
  });
});

describe("task state transitions with generated blueprints", () => {
  it("requires explicit confirmation, blocks invalid completion, and recalculates dependents", () => {
    const project = generateProjectBuildBlueprint(makeProject(), FIXED_TIME);
    const blueprint = project.buildBlueprint!;
    const first = blueprint.tasks.find((item) => item.status === "ready")!;
    expect(first).toBeDefined();

    // A blocked task cannot be started or completed.
    const blocked = blueprint.tasks.find((item) => item.status === "blocked")!;
    expect(() => startBuildTask(project, blocked.id, FIXED_TIME)).toThrow(/blocked/i);
    expect(() =>
      completeBuildTask(project, blocked.id, { confirm: true }, FIXED_TIME),
    ).toThrow(/prerequisites/i);

    // Starting does not complete the task; completion needs confirm: true.
    let next = startBuildTask(project, first.id, FIXED_TIME);
    expect(next.buildBlueprint?.tasks.find((item) => item.id === first.id)?.status).toBe(
      "in-progress",
    );
    expect(project.buildBlueprint?.tasks.find((item) => item.id === first.id)?.status).toBe("ready");
    expect(() =>
      completeBuildTask(next, first.id, { confirm: false }, FIXED_TIME),
    ).toThrow(/confirmation is required/i);
    expect(next.buildBlueprint?.tasks.find((item) => item.id === first.id)?.status).toBe(
      "in-progress",
    );

    // Find a task that depends on the first one to check readiness updates.
    const dependent = blueprint.tasks.find((item) =>
      item.prerequisiteTaskIds.includes(first.id),
    )!;
    expect(dependent.status).toBe("blocked");

    next = completeBuildTask(
      next,
      first.id,
      { confirm: true, note: "Discussed requirements and constraints." },
      FIXED_TIME,
    );
    const completed = next.buildBlueprint!.tasks.find((item) => item.id === first.id)!;
    expect(completed.status).toBe("completed");
    expect(completed.completedValidity).toBe("still-valid");
    expect(completed.completedAt).toBe(FIXED_TIME);
    expect(completed.notes.at(-1)?.text).toBe("Discussed requirements and constraints.");
    expect(next.buildBlueprint?.tasks.find((item) => item.id === dependent.id)?.status).toBe(
      "ready",
    );

    // Notes and issues never change task status.
    next = addBuildTaskNote(next, first.id, { kind: "issue", text: "Missing a ruler." }, FIXED_TIME);
    expect(next.buildBlueprint?.tasks.find((item) => item.id === first.id)?.status).toBe(
      "completed",
    );
    expect(next.buildBlueprint?.tasks.find((item) => item.id === first.id)?.notes).toHaveLength(2);

    // Reopening clears completion metadata and updates dependents again.
    next = reopenBuildTask(next, first.id, "Need to revise the requirements.", FIXED_TIME);
    const reopened = next.buildBlueprint!.tasks.find((item) => item.id === first.id)!;
    expect(reopened.status).toBe("ready");
    expect(reopened.completedAt).toBeNull();
    expect(reopened.completedValidity).toBeNull();
    expect(next.buildBlueprint?.tasks.find((item) => item.id === dependent.id)?.status).toBe(
      "blocked",
    );
    expect(next.taskHistory?.some((entry) => entry.type === "reopened")).toBe(true);
  });
});
