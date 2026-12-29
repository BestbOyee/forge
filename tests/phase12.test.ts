import { describe, expect, it } from "vitest";
import { buildProjectRoadmap, getWorkflowStage } from "@/lib/workflow/roadmap";
import { rerunProjectCompatibility } from "@/lib/projects/workflow";
import {
  completeBuildTask,
  generateProjectBuildBlueprint,
  startBuildTask,
} from "@/lib/blueprint/workflow";
import type { EngineeringProject } from "@/types/project";
import { FIXED_TIME, makeProject } from "./fixtures";

const TIME = "2026-12-28T12:30:00.000Z";

function plannedProject(): EngineeringProject {
  const compatible = rerunProjectCompatibility(makeProject(), FIXED_TIME);
  return generateProjectBuildBlueprint(compatible, FIXED_TIME);
}

describe("Phase 12 action-driven roadmap", () => {
  it("builds ordered, project-specific steps for each stage", () => {
    const project = makeProject();
    const roadmap = buildProjectRoadmap(project);

    const define = getWorkflowStage(roadmap, "define");
    expect(define.steps.map((step) => step.label)).toEqual([
      "Write the project objective and desired outcome",
      "Define the engineering requirements",
      "Record the system architecture",
    ]);
    expect(define.steps.every((step) => step.done)).toBe(true);
    expect(define.steps[2].detail).toMatch(/2 subsystems/i);

    const design = getWorkflowStage(roadmap, "design");
    expect(design.steps.map((step) => step.label)).toContain("Run compatibility checks");
    expect(design.steps[0].detail).toMatch(
      new RegExp(`${project.blueprint!.components.length} components across 2 subsystems`),
    );
    expect(design.steps[1].done).toBe(false);

    const validate = getWorkflowStage(roadmap, "validate");
    expect(validate.steps.map((step) => step.label)).toContain("Run the feasibility check");
    expect(validate.steps[1].detail).toMatch(/budget|constraint/i);

    const simulate = getWorkflowStage(roadmap, "simulate");
    expect(simulate.steps[0].label).toContain(project.title);
    expect(simulate.steps[0].done).toBe(false);
  });

  it("opens the build plan when missing, then switches to the task workspace once tasks exist", () => {
    const unplanned = makeProject();
    const before = getWorkflowStage(buildProjectRoadmap(unplanned), "build");
    expect(before.primaryTool).toBe("build-plan");
    expect(before.steps[0].label).toBe("Generate the build plan from the current design");
    expect(before.steps[0].detail).toContain(
      `${unplanned.blueprint!.components.length} components`,
    );

    const planned = plannedProject();
    const build = getWorkflowStage(buildProjectRoadmap(planned), "build");
    expect(build.primaryTool).toBe("build-workspace");
    expect(build.steps.some((step) => step.label === planned.buildBlueprint!.tasks[0].title)).toBe(
      true,
    );
    expect(build.steps[0].detail).toMatch(/Missing|available/i);
    expect(build.steps.some((step) => step.label === "Check the required connections before power-on")).toBe(
      true,
    );
  });

  it("updates build checklist steps from real task completion", () => {
    const project = plannedProject();
    const ready = project.buildBlueprint!.tasks.find((task) => task.status === "ready")!;
    expect(ready).toBeDefined();
    const beforeStep = getWorkflowStage(buildProjectRoadmap(project), "build").steps.find(
      (step) => step.id === `build-task-${ready.id}`,
    )!;
    expect(beforeStep.done).toBe(false);

    const started = startBuildTask(project, ready.id, TIME);
    const completed = completeBuildTask(started, ready.id, { confirm: true, note: "Checked" }, TIME);
    const after = getWorkflowStage(buildProjectRoadmap(completed), "build");
    const afterStep = after.steps.find((step) => step.id === `build-task-${ready.id}`)!;
    expect(afterStep.done).toBe(true);
    expect(afterStep.detail).toBe("Completed.");
    expect(after.progressPercent).toBeGreaterThanOrEqual(
      getWorkflowStage(buildProjectRoadmap(project), "build").progressPercent,
    );
  });

  it("derives test and improvement steps from recorded evidence", () => {
    const planned = plannedProject();
    const roadmap = buildProjectRoadmap(planned);
    const test = getWorkflowStage(roadmap, "test");
    expect(test.steps.map((step) => step.label)).toEqual([
      "Record a physical measurement",
      "Run a physical test and record its result",
      "Compare a measurement with a simulation prediction",
      "Resolve failed or inconclusive tests",
    ]);
    expect(test.steps[0].done).toBe(false);
    expect(test.steps[3].detail).toMatch(/No physical tests yet/i);

    const improve = getWorkflowStage(roadmap, "improve");
    expect(improve.steps.map((step) => step.label)).toContain(
      "Decide pending design improvement proposals",
    );
    expect(improve.steps[0].done).toBe(true);
    expect(improve.steps[0].detail).toMatch(/No open issues/i);
  });
});
