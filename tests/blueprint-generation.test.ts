import { describe, expect, it } from "vitest";
import { BUILD_TASK_STATUSES, TASK_SCOPES } from "@/types/blueprint";
import { generateBuildBlueprint, formatEstimatedDuration } from "@/lib/blueprint/generate";
import {
  computeTaskStatuses,
  validateTaskDependencies,
} from "@/lib/blueprint/dependencies";
import { generateProjectBuildBlueprint } from "@/lib/blueprint/workflow";
import { FIXED_TIME, makeProject } from "./fixtures";

describe("engineering blueprint generation", () => {
  it("builds the blueprint from the real project architecture, components, and constraints", () => {
    const project = makeProject();
    const blueprint = generateBuildBlueprint(project, {
      now: FIXED_TIME,
      revision: 1,
      changeSummary: null,
    });
    expect(blueprint).not.toBeNull();
    if (!blueprint) return;

    expect(blueprint.projectId).toBe(project.id);
    expect(blueprint.revision).toBe(1);
    expect(blueprint.source).toBe("forge-deterministic-blueprint-generator");
    expect(blueprint.generatedAt).toBe(FIXED_TIME);
    expect(blueprint.overview.objective).toBe(project.blueprint!.objective);
    expect(blueprint.overview.majorSystems.length).toBe(project.blueprint!.subsystems.length);
    for (const subsystem of project.blueprint!.subsystems) {
      expect(
        blueprint.overview.majorSystems.some((system) => system.startsWith(subsystem.name)),
      ).toBe(true);
    }
    expect(blueprint.overview.keyConstraints.length).toBeGreaterThan(0);
    expect(blueprint.overview.expectedFinalOutcome.length).toBeGreaterThan(0);

    // Architecture references the project subsystems and selected components.
    expect(blueprint.architecture.subsystems.map((subsystem) => subsystem.id)).toEqual(
      project.blueprint!.subsystems.map((subsystem) => subsystem.id),
    );
    expect(blueprint.architecture.components.map((component) => component.id)).toEqual(
      project.blueprint!.components.map((component) => component.id),
    );
    expect(blueprint.architecture.components.map((component) => component.name)).toEqual(
      project.blueprint!.components.map((component) => component.name),
    );
    expect(Array.isArray(blueprint.architecture.relationships)).toBe(true);
    expect(blueprint.architecture.integrationRequirements.length).toBeGreaterThan(0);

    // Resources come from project tools, materials, software, and skills.
    expect(blueprint.resources.components.map((line) => line.name)).toEqual(
      project.blueprint!.components.map((component) => component.name),
    );
    expect(blueprint.resources.tools).toContain("Multimeter");
    expect(blueprint.resources.materials).toContain("Electrical tape");
    expect(blueprint.resources.missingResources).toContain("Soldering iron");
    expect(blueprint.resources.technicalKnowledge).toEqual(
      expect.arrayContaining(["Reading a simple wiring diagram", "Basic programming"]),
    );

    // Stages appear in order and only depend on earlier stages.
    expect(blueprint.stages.length).toBeGreaterThanOrEqual(2);
    blueprint.stages.forEach((stage, index) => {
      expect(stage.order).toBe(index + 1);
      for (const prerequisiteId of stage.prerequisiteStageIds) {
        const prerequisite = blueprint.stages.find((item) => item.id === prerequisiteId);
        expect(prerequisite).toBeDefined();
        expect(prerequisite!.order).toBeLessThan(stage.order);
      }
      for (const taskId of stage.taskIds) {
        expect(blueprint.tasks.some((task) => task.id === taskId)).toBe(true);
      }
    });
    const earlierTaskIds = new Set<string>();
    for (const stage of [...blueprint.stages].sort((a, b) => a.order - b.order)) {
      for (const taskId of stage.taskIds) {
        const task = blueprint.tasks.find((item) => item.id === taskId)!;
        for (const prereqId of task.prerequisiteTaskIds) {
          expect(earlierTaskIds.has(prereqId)).toBe(true);
        }
        earlierTaskIds.add(taskId);
      }
    }
  });

  it("creates dependency-valid tasks with every required field and no auto-completed work", () => {
    const project = makeProject();
    const blueprint = generateBuildBlueprint(project, { now: FIXED_TIME, revision: 1 });
    expect(blueprint).not.toBeNull();
    if (!blueprint) return;

    const validation = validateTaskDependencies(blueprint.tasks, blueprint.taskDependencies);
    expect(validation.valid).toBe(true);
    expect(validation.errors).toEqual([]);
    expect(blueprint.taskDependencies.length).toBe(validation.edges.length);

    const ids = new Set<string>();
    for (const task of blueprint.tasks) {
      expect(task.id).toBeTruthy();
      expect(ids.has(task.id)).toBe(false);
      ids.add(task.id);
      expect(task.title.length).toBeGreaterThan(3);
      expect(task.description.length).toBeGreaterThan(5);
      expect(task.purpose.length).toBeGreaterThan(5);
      expect(BUILD_TASK_STATUSES).toContain(task.status);
      expect(TASK_SCOPES).toContain(task.scope);
      expect(blueprint.stages.some((stage) => stage.id === task.stageId)).toBe(true);
      expect(Array.isArray(task.requiredComponents)).toBe(true);
      expect(Array.isArray(task.requiredTools)).toBe(true);
      expect(Array.isArray(task.requiredMaterials)).toBe(true);
      expect(Array.isArray(task.requiredSkills)).toBe(true);
      expect(task.instructions.length).toBeGreaterThan(0);
      expect(task.expectedResult.length).toBeGreaterThan(5);
      expect(task.completionCriteria.length).toBeGreaterThan(0);
      expect(task.verification.procedure.length).toBeGreaterThan(0);
      expect(task.verification.expectedObservation.length).toBeGreaterThan(5);
      expect(task.safetyConsiderations.length).toBeGreaterThan(0);
      expect(task.estimatedDuration).toBeTruthy();
      expect(typeof task.estimatedDurationHours === "number" || task.estimatedDurationHours === null).toBe(
        true,
      );
      expect(task.status).not.toBe("completed");
      for (const prereqId of task.prerequisiteTaskIds) {
        expect(ids.has(prereqId) || blueprint.tasks.some((item) => item.id === prereqId)).toBe(true);
      }
      for (const learningId of task.learningRequirementIds) {
        expect(blueprint.learningPathway.some((item) => item.id === learningId)).toBe(true);
      }
    }
    // Initial blueprint: nothing is completed or in progress.
    expect(blueprint.tasks.every((task) => task.status !== "completed")).toBe(true);
    expect(blueprint.tasks.every((task) => task.status !== "in-progress")).toBe(true);
    // The first task is ready and the stored statuses match deterministic readiness.
    const firstTask = blueprint.tasks.find((task) => task.prerequisiteTaskIds.length === 0)!;
    expect(firstTask.status).toBe("ready");
    expect(blueprint.tasks.some((task) => task.status === "blocked")).toBe(true);
    expect(
      computeTaskStatuses(blueprint.tasks).tasks.map((task) => task.status),
    ).toEqual(blueprint.tasks.map((task) => task.status));

    // Testing and final integration sections reference real tasks.
    const allTests = [
      ...blueprint.testing.subsystemTests,
      ...blueprint.testing.integrationTests,
      ...blueprint.testing.finalTests,
    ];
    expect(allTests.length).toBeGreaterThan(0);
    for (const test of allTests) {
      expect(blueprint.tasks.some((task) => task.id === test.taskId)).toBe(true);
      expect(test.procedure.length).toBeGreaterThan(0);
      expect(test.expectedObservations.length).toBeGreaterThan(0);
      expect(test.failureConditions.length).toBeGreaterThan(0);
    }
    expect(blueprint.finalIntegration.systemOperation.length).toBeGreaterThan(0);
    expect(blueprint.finalIntegration.verificationRequirements.length).toBeGreaterThan(0);
    expect(blueprint.testing.finalTests.length).toBeGreaterThan(0);
  });

  it("references the actual selected components and clearly marks missing technical information", () => {
    const project = makeProject();
    const blueprint = generateBuildBlueprint(project, { now: FIXED_TIME, revision: 1 })!;
    const sensor = project.blueprint!.components.find((component) => component.id === "comp-sensor")!;
    const componentTasks = blueprint.tasks.filter(
      (task) => task.scope === "component" && task.primaryComponentId === sensor.id,
    );
    expect(componentTasks.length).toBeGreaterThan(0);
    for (const task of componentTasks) {
      expect(task.requiredComponents).toContain(sensor.id);
      expect(task.resources.some((resource) => resource.kind === "component" && resource.componentId === sensor.id)).toBe(
        true,
      );
      const text = `${task.title} ${task.description} ${task.purpose} ${task.instructions.join(" ")}`;
      expect(text).toContain(sensor.name);
      // The project components are not linked to verified catalog records.
      expect(["unlinked", "project-plan"]).toContain(task.documentationBasis);
      expect(task.missingInformation.length).toBeGreaterThan(0);
      expect(task.documentationNotes.join(" ").toLowerCase()).toContain("catalog");
      expect(task.documentationNotes.join(" ").toLowerCase()).toContain("manufacturer");
    }

    // Verification tasks mention each stage's components and the full testing procedure.
    const verifyTasks = blueprint.tasks.filter((task) => task.scope === "verify");
    expect(verifyTasks.length).toBeGreaterThan(0);
    for (const task of verifyTasks) {
      expect(task.verification.procedure.length).toBeGreaterThan(0);
      expect(task.verification.failureConditions.length).toBeGreaterThan(0);
      expect(task.verification.troubleshooting.length).toBeGreaterThan(0);
    }

    // No invented pin numbers or manufacturer procedures.
    const fullText = JSON.stringify(blueprint);
    expect(fullText).not.toMatch(/\bpin\s+\d+\b/i);
    expect(fullText).not.toMatch(/\bGPIO\s*\d+\b/i);
    expect(blueprint.assumptions.length).toBeGreaterThan(0);
    expect(
      blueprint.tasks.some(
        (task) =>
          task.instructions.join(" ").toLowerCase().includes("documentation") ||
          task.instructions.join(" ").toLowerCase().includes("datasheet"),
      ),
    ).toBe(true);
  });

  it("adapts the learning pathway to experience level and links concepts to real tasks", () => {
    const beginnerProject = makeProject({ experienceLevel: "beginner" });
    const advancedProject = makeProject({ experienceLevel: "advanced" });
    const beginner = generateBuildBlueprint(beginnerProject, { now: FIXED_TIME, revision: 1 })!;
    const advanced = generateBuildBlueprint(advancedProject, { now: FIXED_TIME, revision: 1 })!;

    expect(beginner.learningPathway.length).toBeGreaterThan(0);
    expect(advanced.learningPathway.length).toBeGreaterThanOrEqual(
      beginner.learningPathway.length,
    );
    const taskIds = new Set(beginner.tasks.map((task) => task.id));
    for (const requirement of beginner.learningPathway) {
      expect(requirement.concept.length).toBeGreaterThan(3);
      expect(requirement.explanation.length).toBeGreaterThan(20);
      expect(requirement.whyItMatters.length).toBeGreaterThan(15);
      expect(["beginner", "intermediate", "advanced"]).toContain(requirement.difficulty);
      expect(requirement.suggestedActivity.length).toBeGreaterThan(10);
      expect(requirement.relatedTaskIds.length).toBeGreaterThan(0);
      for (const taskId of requirement.relatedTaskIds) {
        expect(taskIds.has(taskId)).toBe(true);
      }
      for (const prereqName of requirement.prerequisiteConcepts) {
        expect(
          beginner.learningPathway.some((item) => item.concept === prereqName),
        ).toBe(true);
      }
      expect(requirement.relatedStageIds.length).toBeGreaterThan(0);
    }
    expect(beginner.learningPathway.some((requirement) => requirement.source === "challenge")).toBe(
      true,
    );
    expect(beginner.tasks.some((task) => task.learningRequirementIds.length > 0)).toBe(true);

    // Same concept gets a different explanation for beginner vs advanced students.
    const shared = beginner.learningPathway.find((item) =>
      advanced.learningPathway.some((advancedItem) => advancedItem.concept === item.concept),
    )!;
    expect(shared).toBeDefined();
    const advancedShared = advanced.learningPathway.find(
      (item) => item.concept === shared.concept,
    )!;
    expect(advancedShared.explanation).not.toBe(shared.explanation);
    expect(advancedShared.whyItMatters).toBeTruthy();
    // Advanced students get trade-off reasoning that beginners do not.
    expect(advanced.learningPathway.some((item) => item.concept.includes("trade-off"))).toBe(true);
    expect(beginner.learningPathway.some((item) => item.concept.includes("trade-off"))).toBe(false);
  });

  it("generates an initial version, records task creation history, and never overwrites an existing plan", () => {
    const project = makeProject();
    const next = generateProjectBuildBlueprint(project, FIXED_TIME);
    expect(next.buildBlueprint?.revision).toBe(1);
    expect(next.blueprintVersions).toHaveLength(1);
    expect(next.blueprintVersions?.[0].revision).toBe(1);
    expect(next.blueprintVersions?.[0].approvedBy).toBeNull();
    expect(next.blueprintVersions?.[0].buildBlueprint.tasks).toHaveLength(
      next.buildBlueprint!.tasks.length,
    );
    expect(next.taskHistory?.filter((entry) => entry.type === "created")).toHaveLength(
      next.buildBlueprint!.tasks.length,
    );
    expect(next.projectChanges).toEqual([]);
    expect(next.troubleshootingHistory).toEqual([]);

    // Calling generation again must not silently replace existing work.
    const again = generateProjectBuildBlueprint(next, "2026-12-28T10:00:00.000Z");
    expect(again).toBe(next);
    expect(again.updatedAt).toBe(next.updatedAt);
  });

  it("formats duration estimates without false precision", () => {
    expect(formatEstimatedDuration(null)).toMatch(/not estimated/i);
    expect(formatEstimatedDuration(0.5)).toMatch(/about|minute/i);
    expect(formatEstimatedDuration(2)).toMatch(/hour/i);
    expect(formatEstimatedDuration(6)).toMatch(/hour/i);
  });
});
