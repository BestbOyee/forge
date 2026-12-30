import { beforeEach, describe, expect, it } from "vitest";
import { getProjectRepository } from "@/lib/storage/project-repository";
import { rerunProjectCompatibility } from "@/lib/projects/workflow";
import {
  completeBuildTask,
  generateProjectBuildBlueprint,
  startBuildTask,
} from "@/lib/blueprint/workflow";
import { blockBuildTask } from "@/lib/build/tasks";
import { buildProjectRoadmap, getWorkflowStage } from "@/lib/workflow/roadmap";
import {
  clearRoadmapStepSubtasks,
  getRoadmapSubtaskCompletion,
  getRoadmapSubtaskRecords,
  roadmapSubtaskKey,
  setRoadmapSubtaskCompletion,
  setRoadmapTaskCompletion,
} from "@/lib/workflow/tasks";
import {
  TASK_STATE_LABELS,
  deriveTaskState,
  findNextActionableTask,
  findStepForAction,
  findStepInStage,
} from "@/lib/workflow/task-state";
import type { ProjectRoadmap, WorkflowStage, WorkflowStageStep } from "@/types/workflow";
import { makeProject } from "./fixtures";

const TIME = "2026-12-28T12:00:00.000Z";
const LATER = "2026-12-28T12:30:00.000Z";

function plannedProject() {
  return generateProjectBuildBlueprint(rerunProjectCompatibility(makeProject(), TIME), TIME);
}

function deriveForStep(
  project: ReturnType<typeof plannedProject>,
  stageId: "design" | "simulate" | "build",
  stepId: string,
) {
  const roadmap = buildProjectRoadmap(project);
  const stageIndex = roadmap.stages.findIndex((stage) => stage.id === stageId);
  const stage = roadmap.stages[stageIndex];
  const step = stage.steps.find((item) => item.id === stepId)!;
  return {
    roadmap,
    stage,
    step,
    derived: deriveTaskState({
      step,
      stage,
      stageIndex,
      stages: roadmap.stages,
      buildTasks: project.buildBlueprint?.tasks ?? [],
    }),
  };
}

describe("Workflow task state and subtasks", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("derives consistent task states and labels for non-build tasks", () => {
    const project = makeProject();
    const planned = plannedProject();
    const design = deriveForStep(planned, "design", "design-compatibility");
    // Use the unplanned project for a blocked/not-ready compatibility task.
    const roadmap = buildProjectRoadmap(project);
    const designStage = getWorkflowStage(roadmap, "design")!;
    const stageIndex = roadmap.stages.findIndex((stage) => stage.id === "design");
    const compatibility = designStage.steps.find((step) => step.id === "design-compatibility")!;
    const blockedStage = deriveTaskState({
      step: compatibility,
      stage: designStage,
      stageIndex,
      stages: roadmap.stages,
      buildTasks: [],
    });
    expect(blockedStage.state).toBe("in-progress");
    expect(blockedStage.canComplete).toBe(false);
    expect(blockedStage.outstanding.length).toBeGreaterThan(0);

    const simulateStage = getWorkflowStage(roadmap, "simulate")!;
    const simulateIndex = roadmap.stages.findIndex((stage) => stage.id === "simulate");
    const simulateStep = simulateStage.steps.find((step) => step.id === "simulate-run")!;
    const upcoming = deriveTaskState({
      step: simulateStep,
      stage: simulateStage,
      stageIndex: simulateIndex,
      stages: roadmap.stages,
      buildTasks: [],
    });
    expect(upcoming.state).toBe("blocked");
    expect(upcoming.blockers[0]?.kind).toBe("dependency");
    expect(upcoming.blockers[0]?.message).toMatch(/Complete Design/);

    expect(design.derived.completed).toBe(true);
    expect(TASK_STATE_LABELS).toEqual({
      "not-started": "Not started",
      "in-progress": "In progress",
      ready: "Ready to complete",
      completed: "Completed",
      blocked: "Blocked",
    });
  });

  it("tracks build task start, manual checklist progress, completion, and reopen", () => {
    let project = plannedProject();
    const readyTask = project.buildBlueprint!.tasks.find((task) => task.status === "ready")!;
    expect(readyTask).toBeDefined();
    const stepId = `build-task-${readyTask.id}`;

    const initial = deriveForStep(project, "build", stepId);
    expect(initial.step.subtasks.length).toBeGreaterThan(0);
    expect(initial.step.subtasks.every((subtask) => subtask.kind === "manual")).toBe(true);
    expect(initial.derived.state).toBe("not-started");
    expect(initial.derived.canStart).toBe(true);
    expect(initial.derived.canComplete).toBe(false);

    project = startBuildTask(project, readyTask.id, LATER);
    const started = deriveForStep(project, "build", stepId);
    expect(started.derived.state).toBe("in-progress");
    expect(started.derived.requirementsMet).toBe(0);
    expect(started.derived.canComplete).toBe(false);

    const subtasks = started.step.subtasks;
    for (const [index, subtask] of subtasks.entries()) {
      project = setRoadmapSubtaskCompletion(
        project,
        "build",
        stepId,
        subtask.id,
        true,
        `${LATER}-${index}`,
      );
      const partial = deriveForStep(project, "build", stepId);
      if (index < subtasks.length - 1) {
        expect(partial.derived.state).toBe("in-progress");
        expect(partial.derived.canComplete).toBe(false);
      }
    }
    const checked = deriveForStep(project, "build", stepId);
    expect(checked.derived.state).toBe("ready");
    expect(checked.derived.canComplete).toBe(true);
    expect(checked.derived.requirementsMet).toBe(subtasks.length);
    expect(checked.derived.outstanding).toEqual([]);

    // Manually checking subtasks does not bypass build-task validation.
    expect(checked.derived.completed).toBe(false);

    project = completeBuildTask(
      project,
      readyTask.id,
      { confirm: true, note: "Checked all instructions." },
      LATER,
    );
    const completed = deriveForStep(project, "build", stepId);
    expect(completed.derived.state).toBe("completed");
    expect(completed.derived.completed).toBe(true);

    project = clearRoadmapStepSubtasks(project, "build", stepId);
    expect(getRoadmapSubtaskRecords(project)).toEqual({});
  });

  it("persists manual subtask completion in the project repository and preserves task records", async () => {
    let project = plannedProject();
    const readyTask = project.buildBlueprint!.tasks.find((task) => task.status === "ready")!;
    const stepId = `build-task-${readyTask.id}`;
    project = setRoadmapTaskCompletion(project, "define", "define-objective", false, LATER);
    project = setRoadmapSubtaskCompletion(
      project,
      "build",
      stepId,
      "instruction-0",
      true,
      LATER,
    );
    await getProjectRepository().save(project);

    const loaded = await getProjectRepository().get(project.id);
    expect(loaded).not.toBeNull();
    expect(getRoadmapSubtaskCompletion(loaded!, "build", stepId, "instruction-0")).toBe(true);
    expect(
      getRoadmapSubtaskRecords(loaded!)[roadmapSubtaskKey("build", stepId, "instruction-0")]
        ?.completed,
    ).toBe(true);
    expect(loaded!.roadmapTasks?.records["define:define-objective"]?.status).toBe("reopened");

    const roadmap = buildProjectRoadmap(loaded!);
    const buildStage = getWorkflowStage(roadmap, "build")!;
    const step = buildStage.steps.find((item) => item.id === stepId)!;
    expect(step.subtasks[0]?.done).toBe(true);
  });

  it("reports build task blockers with actionable targets", () => {
    let project = plannedProject();
    const readyTask = project.buildBlueprint!.tasks.find((task) => task.status === "ready")!;
    project = blockBuildTask(project, readyTask.id, "Missing safety glasses.", LATER);
    const derived = deriveForStep(project, "build", `build-task-${readyTask.id}`).derived;
    expect(derived.state).toBe("blocked");
    expect(derived.blockers.some((blocker) => /Missing safety glasses/.test(blocker.message))).toBe(
      true,
    );
    expect(derived.canStart).toBe(false);
    expect(derived.canComplete).toBe(false);
  });

  it("skips blocked build tasks when choosing the next actionable task", () => {
    const step = (id: string, taskId: string | null): WorkflowStageStep =>
      ({
        id,
        label: id,
        done: false,
        required: true,
        taskId,
        subtasks: [],
      }) as unknown as WorkflowStageStep;
    const stage = {
      id: "build",
      title: "Build",
      requiredTasksComplete: false,
      steps: [step("blocked-step", "task-blocked"), step("ready-step", "task-ready")],
    } as unknown as WorkflowStage;
    const roadmap = {
      currentStageId: "build",
      stages: [stage],
    } as unknown as ProjectRoadmap;
    const next = findNextActionableTask(roadmap, [
      { id: "task-blocked", status: "blocked" },
      { id: "task-ready", status: "ready" },
    ] as never);
    expect(next?.step.id).toBe("ready-step");

    const blockedOnly = findNextActionableTask(
      { ...roadmap, stages: [{ ...stage, steps: [step("blocked-step", "task-blocked")] }] } as ProjectRoadmap,
      [{ id: "task-blocked", status: "blocked" }] as never,
    );
    expect(blockedOnly).toBeNull();
  });

  it("resolves actions and URLs to the matching roadmap task", () => {
    const roadmap = buildProjectRoadmap(makeProject());
    const action = roadmap.topAction!;
    const target = findStepForAction(roadmap, action);
    expect(target?.step.id).toBe("design-compatibility");
    expect(findStepInStage(target!.stage, { taskId: "design-compatibility" })?.id).toBe(
      "design-compatibility",
    );
    expect(
      findStepInStage(target!.stage, { tool: "compatibility", buildSection: null })?.id,
    ).toBe("design-compatibility");
  });
});
