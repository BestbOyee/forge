import { beforeEach, describe, expect, it } from "vitest";
import { makeProject } from "./fixtures";
import {
  buildProjectRoadmap,
  getWorkflowStage,
  isWorkflowStageId,
} from "@/lib/workflow/roadmap";
import {
  buildAssistantContext,
  computeProjectFeasibility,
  rerunProjectCompatibility,
} from "@/lib/projects/workflow";
import {
  completeBuildTask,
  generateProjectBuildBlueprint,
  startBuildTask,
} from "@/lib/blueprint/workflow";
import { addMeasurement } from "@/lib/build/measurements";
import { createPhysicalTest, recordTestResult } from "@/lib/build/tests";
import { assistantRequestSchema } from "@/lib/validation/assistant";
import { getProjectRepository } from "@/lib/storage/project-repository";
import { WORKFLOW_STAGE_IDS } from "@/types/workflow";
import type { EngineeringProject } from "@/types/project";

const TIME = "2026-12-28T12:00:00.000Z";
const LATER = "2026-12-28T12:30:00.000Z";

function readyProject(): EngineeringProject {
  let project = rerunProjectCompatibility(makeProject(), TIME);
  project = generateProjectBuildBlueprint(project, TIME);
  return project;
}

describe("Phase 7 deterministic workflow roadmap", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("derives the seven stages and blocks Design until compatibility checks exist", () => {
    const roadmap = buildProjectRoadmap(makeProject());

    expect(roadmap.stages.map((stage) => stage.id)).toEqual([...WORKFLOW_STAGE_IDS]);
    expect(roadmap.stages.map((stage) => stage.title)).toEqual([
      "Define",
      "Design",
      "Validate",
      "Simulate",
      "Build",
      "Test",
      "Improve",
    ]);
    expect(roadmap.totalStages).toBe(7);
    expect(roadmap.completedStages).toBe(1);
    expect(roadmap.currentStageId).toBe("design");
    expect(getWorkflowStage(roadmap, "define")?.status).toBe("completed");
    expect(getWorkflowStage(roadmap, "design")?.status).toBe("blocked");
    expect(getWorkflowStage(roadmap, "validate")?.status).toBe("upcoming");
    expect(getWorkflowStage(roadmap, "design")?.blockerTitles.join(" ")).toMatch(
      /Compatibility checks have not been run yet/i,
    );

    expect(roadmap.topAction?.id).toBe("design-run-compatibility");
    expect(roadmap.topAction?.targetStageId).toBe("design");
    expect(roadmap.topAction?.tool).toBe("compatibility");
    expect(roadmap.attention.some((item) => item.id === "attention-compatibility-not-run")).toBe(
      true,
    );
    expect(roadmap.attention.some((item) => item.id === "attention-build-plan-missing")).toBe(
      true,
    );
    expect(isWorkflowStageId("design")).toBe(true);
    expect(isWorkflowStageId("unknown")).toBe(false);
  });

  it("advances to Simulate after compatibility checks and keeps later stages upcoming", () => {
    const project = rerunProjectCompatibility(makeProject(), TIME);
    const roadmap = buildProjectRoadmap(project);

    expect(getWorkflowStage(roadmap, "design")?.status).toBe("completed");
    expect(getWorkflowStage(roadmap, "validate")?.status).toBe("completed");
    expect(getWorkflowStage(roadmap, "simulate")?.status).toBe("current");
    expect(getWorkflowStage(roadmap, "build")?.status).toBe("upcoming");
    expect(roadmap.currentStageId).toBe("simulate");
    expect(roadmap.topAction?.id).toBe("simulate-run-experiment");
    expect(roadmap.topAction?.targetStageId).toBe("simulate");
    expect(roadmap.topAction?.tool).toBe("simulation");
    expect(roadmap.topAction?.actionLabel).toBe("Open Simulation Lab");
    expect(roadmap.attention.some((item) => item.id === "attention-compatibility-not-run")).toBe(
      false,
    );
  });

  it("connects the adaptive build plan, blocked tasks, and missing resources to the roadmap", () => {
    const roadmap = buildProjectRoadmap(readyProject());
    const buildStage = getWorkflowStage(roadmap, "build")!;

    expect(buildStage.status).toBe("upcoming");
    expect(buildStage.nextActions.length).toBeGreaterThan(0);
    expect(buildStage.nextActions.every((item) => item.buildSection !== null)).toBe(true);
    expect(
      buildStage.nextActions.some(
        (item) => item.tool === "build-workspace" && item.actionLabel === "Review blocker",
      ),
    ).toBe(true);
    expect(buildStage.nextActions.some((item) => item.buildSection === "resources")).toBe(true);
    expect(buildStage.blockerTitles.length).toBeGreaterThan(0);
    expect(roadmap.attention.some((item) => item.id === "attention-blocked-tasks")).toBe(true);
    expect(roadmap.attention.some((item) => item.id === "attention-missing-resources")).toBe(true);
  });

  it("updates build progress, next actions, and activity when a ready task is completed", () => {
    const project = readyProject();
    const before = buildProjectRoadmap(project);
    const buildBefore = getWorkflowStage(before, "build")!;
    const task = project.buildBlueprint!.tasks.find((item) => item.status === "ready")!;

    let next = startBuildTask(project, task.id, LATER);
    expect(next.buildBlueprint!.tasks.find((item) => item.id === task.id)?.status).toBe(
      "in-progress",
    );
    next = completeBuildTask(next, task.id, { confirm: true, note: "Verified requirements." }, LATER);
    expect(next.buildBlueprint!.tasks.find((item) => item.id === task.id)?.status).toBe(
      "completed",
    );

    const after = buildProjectRoadmap(next);
    const buildAfter = getWorkflowStage(after, "build")!;
    expect(buildAfter.progressPercent).toBeGreaterThan(buildBefore.progressPercent);
    expect(
      buildAfter.nextActions.some(
        (item) => item.taskId === task.id && item.actionLabel === "Start task",
      ),
    ).toBe(false);
    expect(after.activity.some((item) => item.kind === "task-completed")).toBe(true);
    expect(after.activity.find((item) => item.kind === "task-completed")?.targetStageId).toBe(
      "build",
    );
  });

  it("turns a measurement into Test progress and a failed test into an Improve-stage action", () => {
    let project = readyProject();
    const measured = addMeasurement(
      project,
      {
        name: "Supply voltage",
        kind: "voltage",
        value: 5,
        unit: "V",
        valueKind: "measured",
        mode: "steady-state",
        conditions: "Bench supply, no load",
      },
      LATER,
    );
    project = measured.project;

    const afterMeasurement = buildProjectRoadmap(project);
    const testStageAfterMeasurement = getWorkflowStage(afterMeasurement, "test")!;
    expect(testStageAfterMeasurement.criteria[0].met).toBe(true);
    expect(
      testStageAfterMeasurement.nextActions.some((item) => item.id === "test-first-measurement"),
    ).toBe(false);
    expect(
      afterMeasurement.activity.some(
        (item) =>
          item.kind === "measurement-recorded" &&
          item.targetStageId === "test" &&
          item.buildSection === "measurements",
      ),
    ).toBe(true);

    const created = createPhysicalTest(
      project,
      {
        name: "Sensor supply under load",
        objective: "Check whether the sensor supply stays within its rated range.",
        hypothesis: "The supply remains near 5 V while the sensor is active.",
        procedure: "Power the sensor\nMeasure the supply voltage\nRecord the result",
        expectedResults: "Between 4.5 V and 5.5 V",
      },
      LATER,
    );
    project = created.project;
    project = recordTestResult(
      project,
      created.test.id,
      {
        status: "failed",
        actualResults: "Measured 3.1 V while the sensor was active.",
        measurementIds: [measured.measurement.id],
        conclusions: "The supply sags under load.",
      },
      LATER,
    ).project;

    const afterFailure = buildProjectRoadmap(project);
    const testStage = getWorkflowStage(afterFailure, "test")!;
    expect(testStage.blockerTitles.join(" ")).toMatch(/Test failed/i);
    const improveAction = testStage.nextActions.find(
      (item) => item.id === `test-improve-${created.test.id}`,
    );
    expect(improveAction?.targetStageId).toBe("improve");
    expect(improveAction?.tool).toBe("build-workspace");
    expect(improveAction?.buildSection).toBe("issues");
    expect(improveAction?.actionLabel).toBe("Open Improve stage");
    expect(getWorkflowStage(afterFailure, "improve")?.blockerTitles.join(" ")).toMatch(/failed/i);
    expect(
      afterFailure.attention.some(
        (item) => item.id === "attention-failed-tests" && item.severity === "critical",
      ),
    ).toBe(true);
    expect(
      afterFailure.activity.some(
        (item) => item.kind === "test-completed" && item.buildSection === "tests",
      ),
    ).toBe(true);
  });

  it("recalculates Validate when constraints change feasibility", () => {
    let project = rerunProjectCompatibility(makeProject(), TIME);
    expect(getWorkflowStage(buildProjectRoadmap(project), "validate")?.status).toBe("completed");

    project = {
      ...project,
      budget: 1,
      feasibility: null,
    };
    project = {
      ...project,
      feasibility: computeProjectFeasibility(project, LATER),
    };
    project = rerunProjectCompatibility(project, LATER);

    const roadmap = buildProjectRoadmap(project);
    const validateStage = getWorkflowStage(roadmap, "validate")!;
    expect(validateStage.status).toBe("blocked");
    expect(validateStage.blockerTitles.join(" ")).toMatch(/feasibility/i);
    expect(validateStage.nextActions.some((item) => item.id === "validate-resolve-feasibility")).toBe(
      true,
    );
    expect(roadmap.attention.some((item) => item.id === "attention-feasibility-blocked")).toBe(
      true,
    );
  });

  it("persists workflow state through the project repository without duplicate records", async () => {
    const project = readyProject();
    const before = buildProjectRoadmap(project);
    await getProjectRepository().save(project);
    const loaded = await getProjectRepository().get(project.id);
    expect(loaded).not.toBeNull();
    const after = buildProjectRoadmap(loaded!);

    expect(after.stages.map((stage) => `${stage.id}:${stage.status}`)).toEqual(
      before.stages.map((stage) => `${stage.id}:${stage.status}`),
    );
    expect(after.topAction?.id).toBe(before.topAction?.id);
    expect(after.activity.map((item) => item.id)).toEqual(before.activity.map((item) => item.id));

    await getProjectRepository().save(loaded!);
    const reloaded = await getProjectRepository().get(project.id);
    expect(buildProjectRoadmap(reloaded!).activity.map((item) => item.id)).toEqual(
      before.activity.map((item) => item.id),
    );
    expect(reloaded!.buildBlueprint!.revision).toBe(loaded!.buildBlueprint!.revision);
  });

  it("adds workflow focus and recent build records to the assistant context", () => {
    let project = readyProject();
    const measured = addMeasurement(
      project,
      { name: "Supply voltage", kind: "voltage", value: 5, unit: "V", mode: "steady-state" },
      LATER,
    );
    project = measured.project;
    const roadmap = buildProjectRoadmap(project);
    const stage = roadmap.currentStage!;
    const context = buildAssistantContext(project);

    expect(context.workflow?.activeTasks.length).toBeGreaterThan(0);
    expect(context.workflow?.recentMeasurements[0]?.name).toBe("Supply voltage");
    expect(context.workflow?.recentMeasurements[0]?.unit).toBe("V");

    const parsed = assistantRequestSchema.safeParse({
      message: "Why is this the next action for my project?",
      history: [],
      projectContext: {
        ...context,
        workflowFocus: {
          stageId: stage.id,
          stageTitle: stage.title,
          stageObjective: stage.objective,
          nextActionTitle: roadmap.topAction?.title ?? null,
          nextActionDescription: roadmap.topAction?.description ?? null,
          blockers: stage.blockerTitles.slice(0, 4),
        },
      },
    });
    expect(parsed.success).toBe(true);
  });
});
