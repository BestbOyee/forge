import { beforeEach, describe, expect, it } from "vitest";
import { buildProjectRoadmap, getWorkflowStage } from "@/lib/workflow/roadmap";
import {
  getRoadmapTaskRecords,
  reopenRoadmapTask,
  setRoadmapTaskCompletion,
} from "@/lib/workflow/tasks";
import { getProjectRepository } from "@/lib/storage/project-repository";
import { projectRecordSchema } from "@/lib/validation/project-record";
import { createDemoProject } from "@/lib/demo/seed";
import { completeBuildTask, generateProjectBuildBlueprint } from "@/lib/blueprint/workflow";
import { ensureBuildWorkspace } from "@/lib/build/workspace";
import {
  updateComponentInventory,
  updateMaterialInventory,
  updateToolInventory,
} from "@/lib/build/resources";
import { addMeasurement } from "@/lib/build/measurements";
import { createPhysicalTest, recordTestResult } from "@/lib/build/tests";
import { createSimulationComparison } from "@/lib/build/comparisons";
import { createExperiment, saveExperimentToProject } from "@/lib/simulation/experiments";
import { defaultParameterValues, requireSimulationDefinition } from "@/lib/simulation/engine";
import { rerunProjectCompatibility } from "@/lib/projects/workflow";
import { WORKFLOW_TOOL_IDS } from "@/types/workflow";
import type { EngineeringProject } from "@/types/project";
import { FIXED_TIME, makeProject } from "./fixtures";

const LATER = "2026-12-28T12:30:00.000Z";

function legacyProject(project: EngineeringProject): EngineeringProject {
  const legacy = { ...project } as EngineeringProject & { roadmapTasks?: unknown };
  delete legacy.roadmapTasks;
  return legacy;
}

describe("Phase 15 interactive task-based roadmap", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("gives every phase ordered, actionable subtasks with instructions, criteria, and existing tools", () => {
    const roadmap = buildProjectRoadmap(makeProject());

    for (const stage of roadmap.stages) {
      expect(stage.steps.length).toBeGreaterThan(0);
      expect(stage.nextStepId).toBe(
        stage.steps.find((step) => step.required && !step.done)?.id ?? null,
      );
      expect(stage.requiredTasksComplete).toBe(
        stage.steps.filter((step) => step.required).every((step) => step.done),
      );
      expect(stage.progressPercent).toBe(
        Math.round(
          (stage.steps.filter((step) => step.required && step.done).length /
            stage.steps.filter((step) => step.required).length) *
            100,
        ),
      );

      for (const step of stage.steps) {
        expect(step.label.trim().length).toBeGreaterThan(0);
        expect(step.description.trim().length).toBeGreaterThan(0);
        expect(step.instructions.length).toBeGreaterThan(0);
        expect(step.criteria.length).toBeGreaterThan(0);
        // 3D Studio is an optional Design-phase task and never blocks required progress.
        expect(step.required || step.id === "design-studio").toBe(true);
        expect(WORKFLOW_TOOL_IDS).toContain(step.tool);
        expect(step.actionLabel.trim().length).toBeGreaterThan(0);
        expect(step.criteriaMet).toBe(step.criteria.every((criterion) => criterion.met));
      }
    }

    const taskIds = roadmap.stages.flatMap((stage) =>
      stage.steps.map((step) => `${stage.id}:${step.id}`),
    );
    expect(new Set(taskIds).size).toBe(taskIds.length);
    expect(roadmap.completedTasks).toBe(
      roadmap.stages.reduce(
        (sum, stage) => sum + stage.steps.filter((step) => step.required && step.done).length,
        0,
      ),
    );
    expect(roadmap.totalTasks).toBe(
      roadmap.stages.reduce(
        (sum, stage) => sum + stage.steps.filter((step) => step.required).length,
        0,
      ),
    );
    expect(roadmap.overallProgressPercent).toBe(
      Math.round((roadmap.completedTasks / roadmap.totalTasks) * 100),
    );
  });

  it("reopening a completed task updates progress and completing it again persists the saved status", () => {
    const project = makeProject();
    const before = buildProjectRoadmap(project);
    const defineBefore = getWorkflowStage(before, "define");
    const step = defineBefore.steps[0];
    expect(defineBefore.status).toBe("completed");
    expect(step.done).toBe(true);
    expect(step.criteriaMet).toBe(true);

    const reopened = reopenRoadmapTask(project, "define", step.id, LATER);
    expect(reopened.objective).toBe(project.objective);
    expect(reopened.blueprint).toEqual(project.blueprint);
    expect(reopened.assistantHistory).toEqual(project.assistantHistory);
    expect(reopened.interpretation).toEqual(project.interpretation);

    const reopenedRoadmap = buildProjectRoadmap(reopened);
    const defineReopened = getWorkflowStage(reopenedRoadmap, "define");
    const reopenedStep = defineReopened.steps.find((item) => item.id === step.id)!;
    expect(reopenedStep.done).toBe(false);
    expect(reopenedStep.criteriaMet).toBe(true);
    expect(reopenedStep.completionStatus).toBe("reopened");
    expect(defineReopened.requiredTasksComplete).toBe(false);
    expect(defineReopened.status).not.toBe("completed");
    expect(reopenedRoadmap.currentStageId).toBe("define");
    expect(reopenedRoadmap.nextTask?.stageId).toBe("define");
    expect(reopenedRoadmap.nextTask?.stepId).toBe(step.id);
    expect(reopenedRoadmap.topAction?.stageId).toBe("define");
    expect(reopenedRoadmap.overallProgressPercent).toBeLessThan(before.overallProgressPercent);

    const completed = setRoadmapTaskCompletion(reopened, "define", step.id, true, LATER);
    const completedRoadmap = buildProjectRoadmap(completed);
    const defineCompleted = getWorkflowStage(completedRoadmap, "define");
    const completedStep = defineCompleted.steps.find((item) => item.id === step.id)!;
    expect(completedStep.done).toBe(true);
    expect(completedStep.completionStatus).toBe("completed");
    expect(completedStep.completedAt).toBe(LATER);
    expect(defineCompleted.status).toBe("completed");
    expect(completedRoadmap.overallProgressPercent).toBe(before.overallProgressPercent);
    expect(completedRoadmap.currentStageId).toBe(before.currentStageId);
    expect(completedRoadmap.nextActions.some((action) => action.id === "final-report")).toBe(
      before.nextActions.some((action) => action.id === "final-report"),
    );
  });

  it("persists saved completion in the project repository and preserves pre-Phase-15 projects", async () => {
    const project = makeProject();
    const legacy = legacyProject(project);
    await getProjectRepository().save(legacy);

    const loaded = await getProjectRepository().get(project.id);
    expect(loaded).not.toBeNull();
    expect(loaded!.roadmapTasks).toBeUndefined();
    expect(buildProjectRoadmap(loaded!).overallProgressPercent).toBe(
      buildProjectRoadmap(project).overallProgressPercent,
    );

    const reopened = reopenRoadmapTask(loaded!, "define", "define-objective", LATER);
    await getProjectRepository().save(reopened);
    const stored = await getProjectRepository().get(project.id);
    expect(stored?.roadmapTasks?.records["define:define-objective"]?.status).toBe("reopened");
    expect(stored?.blueprint).toEqual(loaded!.blueprint);
    expect(stored?.engineeringAnalysis).toEqual(loaded!.engineeringAnalysis);
    expect(stored?.buildWorkspace).toEqual(loaded!.buildWorkspace);

    const reloadedRoadmap = buildProjectRoadmap(stored!);
    expect(
      getWorkflowStage(reloadedRoadmap, "define").steps.find(
        (step) => step.id === "define-objective",
      )?.done,
    ).toBe(false);

    const completed = setRoadmapTaskCompletion(
      stored!,
      "define",
      "define-objective",
      true,
      "2026-12-28T12:45:00.000Z",
    );
    await getProjectRepository().save(completed);
    const savedAgain = await getProjectRepository().get(project.id);
    expect(savedAgain?.roadmapTasks?.records["define:define-objective"]).toMatchObject({
      status: "completed",
      completedAt: "2026-12-28T12:45:00.000Z",
    });
    expect(
      getWorkflowStage(buildProjectRoadmap(savedAgain!), "define").steps.find(
        (step) => step.id === "define-objective",
      )?.done,
    ).toBe(true);
  });

  it("preserves roadmap task completion when validating a cloud project save", () => {
    const project = reopenRoadmapTask(makeProject(), "define", "define-objective", LATER);
    const parsed = projectRecordSchema.parse(
      JSON.parse(JSON.stringify(project)),
    ) as unknown as {
      roadmapTasks?: unknown;
    };
    expect(parsed.roadmapTasks).toEqual(project.roadmapTasks);
    expect(parsed.roadmapTasks).toEqual({
      version: 1,
      records: {
        "define:define-objective": {
          stageId: "define",
          stepId: "define-objective",
          status: "reopened",
          updatedAt: LATER,
          completedAt: null,
          reopenedAt: LATER,
        },
      },
    });
  });

  it("ignores malformed task records from older or future project data", () => {
    const base = makeProject();
    const malformed = {
      ...base,
      roadmapTasks: {
        version: 1,
        records: {
          broken: {
            stageId: "define",
            stepId: "define-objective",
            status: "unknown-status",
            updatedAt: FIXED_TIME,
            completedAt: null,
            reopenedAt: null,
          },
          "define:define-objective": {
            stageId: "define",
            stepId: "define-objective",
            status: "reopened",
            updatedAt: FIXED_TIME,
            completedAt: null,
            reopenedAt: FIXED_TIME,
          },
        },
      },
    } as unknown as EngineeringProject;

    const records = getRoadmapTaskRecords(malformed);
    expect(Object.keys(records)).toEqual(["define:define-objective"]);
    const roadmap = buildProjectRoadmap(malformed);
    expect(roadmap.stages[0].steps.find((step) => step.id === "define-objective")?.done).toBe(
      false,
    );
  });

  it("completes the workflow from the first phase through the final report", () => {
    let project = makeProject();
    expect(getWorkflowStage(buildProjectRoadmap(project), "define").requiredTasksComplete).toBe(
      true,
    );

    project = rerunProjectCompatibility(project, LATER);
    expect(getWorkflowStage(buildProjectRoadmap(project), "design").requiredTasksComplete).toBe(
      true,
    );
    expect(getWorkflowStage(buildProjectRoadmap(project), "validate").requiredTasksComplete).toBe(
      true,
    );

    const definition = requireSimulationDefinition("dc-motor");
    const experiment = createExperiment({
      simulationId: "dc-motor",
      name: "Baseline",
      parameters: defaultParameterValues(definition),
      projectId: project.id,
      projectTitle: project.title,
      now: LATER,
    });
    project = saveExperimentToProject(project, experiment);
    expect(getWorkflowStage(buildProjectRoadmap(project), "simulate").requiredTasksComplete).toBe(
      true,
    );

    project = generateProjectBuildBlueprint(project, LATER);
    const workspace = ensureBuildWorkspace(project, LATER);
    let inventory = workspace.inventory;
    for (const component of inventory.components) {
      inventory = updateComponentInventory(
        inventory,
        component.componentId,
        {
          quantityAcquired: component.quantityRequired,
          quantityInstalled: component.quantityRequired,
        },
        LATER,
      );
    }
    for (const material of inventory.materials) {
      const quantity = Math.max(material.quantityRequired, 1);
      inventory = updateMaterialInventory(
        inventory,
        material.id,
        { quantityRequired: quantity, quantityAvailable: quantity },
        LATER,
      );
    }
    for (const tool of inventory.tools) {
      inventory = updateToolInventory(inventory, tool.id, { available: true }, LATER);
    }
    project = { ...project, buildWorkspace: { ...workspace, inventory, updatedAt: LATER } };

    for (let guard = 0; guard < 100; guard += 1) {
      const nextTask = project.buildBlueprint!.tasks.find((task) => task.status === "ready");
      if (!nextTask) break;
      project = completeBuildTask(
        project,
        nextTask.id,
        { confirm: true, note: "Checked against the task criteria." },
        LATER,
      );
    }
    expect(project.buildBlueprint!.tasks.every((task) => task.status === "completed")).toBe(true);
    expect(getWorkflowStage(buildProjectRoadmap(project), "build").requiredTasksComplete).toBe(
      true,
    );

    const predicted = experiment.result.outputs.find(
      (output) => output.id === "steadyStateSpeedRpm" || output.unit === "rpm",
    )!;
    expect(predicted.value).not.toBeNull();
    const measured = addMeasurement(
      project,
      {
        name: "Shaft speed",
        kind: "motor-speed",
        value: (predicted.value as number) - 10,
        unit: "rpm",
        valueKind: "measured",
        mode: "steady-state",
        conditions: "6 V supply",
      },
      LATER,
    );
    project = measured.project;
    const createdTest = createPhysicalTest(
      project,
      {
        name: "Bench check",
        objective: "Check the built prototype.",
        hypothesis: "It runs at the predicted speed.",
        procedure: "Apply 6 V\nRecord the shaft speed",
        expectedResults: "Close to the predicted speed",
      },
      LATER,
    );
    project = createdTest.project;
    project = recordTestResult(
      project,
      createdTest.test.id,
      {
        status: "passed",
        actualResults: "Bench check passed.",
        measurementIds: [measured.measurement.id],
      },
      LATER,
    ).project;
    project = createSimulationComparison(
      project,
      {
        experimentIds: [experiment.id],
        measurementIds: [measured.measurement.id],
        conditionsEquivalent: "yes",
        conditionNotes: "Same 6 V supply.",
      },
      LATER,
    ).project;

    const completedRoadmap = buildProjectRoadmap(project);
    expect(completedRoadmap.stages.every((stage) => stage.requiredTasksComplete)).toBe(true);
    expect(completedRoadmap.completedStages).toBe(7);
    expect(completedRoadmap.completedTasks).toBe(completedRoadmap.totalTasks);
    expect(completedRoadmap.overallProgressPercent).toBe(100);
    expect(completedRoadmap.currentStageId).toBeNull();
    expect(completedRoadmap.nextTask).toBeNull();
    expect(completedRoadmap.topAction?.id).toBe("final-report");
  });

  it("keeps demo task progress isolated and resettable", () => {
    const demo = createDemoProject();
    const before = buildProjectRoadmap(demo);
    expect(before.overallProgressPercent).toBeGreaterThan(0);
    expect(before.overallProgressPercent).toBeLessThan(100);

    const completedStage = before.stages.find((stage) =>
      stage.steps.some((step) => step.done),
    )!;
    const completedStep = completedStage.steps.find((step) => step.done)!;
    const edited = reopenRoadmapTask(demo, completedStage.id, completedStep.id, LATER);
    expect(buildProjectRoadmap(edited).overallProgressPercent).toBeLessThan(
      before.overallProgressPercent,
    );

    const fresh = createDemoProject();
    expect(buildProjectRoadmap(fresh).overallProgressPercent).toBe(before.overallProgressPercent);
    expect(fresh.roadmapTasks).toBeUndefined();
  });
});
