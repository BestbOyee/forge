import { describe, expect, it } from "vitest";
import type { EngineeringProject } from "@/types/project";
import { getCatalogComponent } from "@/lib/catalog/data";
import { validateTaskDependencies } from "@/lib/blueprint/dependencies";
import {
  addBuildTaskNote,
  applyApprovedProjectChange,
  completeBuildTask,
  generateProjectBuildBlueprint,
  previewProjectChange,
  simulateProjectChange,
  startBuildTask,
} from "@/lib/blueprint/workflow";
import { normalizeAlternativesDraft } from "@/lib/engineering/alternatives/normalize";
import {
  rerunProjectCompatibility,
  selectCatalogComponentForProject,
  setProjectAlternatives,
} from "@/lib/projects/workflow";
import {
  FIXED_TIME,
  makeProject,
  validAlternativeDraft,
  validConstraints,
} from "./fixtures";

const CHANGE_TIME = "2026-12-28T10:00:00.000Z";
const SETUP_TIME = "2026-12-27T12:05:00.000Z";

function ensureCompleted(
  project: EngineeringProject,
  taskId: string,
  timestamp = SETUP_TIME,
): EngineeringProject {
  let currentProject = project;
  const task = currentProject.buildBlueprint!.tasks.find((item) => item.id === taskId);
  if (!task) throw new Error(`Missing task ${taskId}`);
  if (task.status === "completed") return currentProject;
  for (const prereqId of task.prerequisiteTaskIds) {
    currentProject = ensureCompleted(currentProject, prereqId, timestamp);
  }
  let updatedTask = currentProject.buildBlueprint!.tasks.find((item) => item.id === taskId)!;
  if (updatedTask.status === "ready") {
    currentProject = startBuildTask(currentProject, taskId, timestamp);
    updatedTask = currentProject.buildBlueprint!.tasks.find((item) => item.id === taskId)!;
  }
  if (updatedTask.status !== "completed") {
    currentProject = completeBuildTask(
      currentProject,
      taskId,
      { confirm: true, note: "Completed during test setup." },
      timestamp,
    );
  }
  return currentProject;
}

function sensorTask(project: EngineeringProject) {
  const task = project.buildBlueprint!.tasks.find(
    (item) => item.scope === "component" && item.primaryComponentId === "comp-sensor",
  );
  if (!task) throw new Error("Missing sensor component task");
  return task;
}

function requirementTask(project: EngineeringProject) {
  const task = project.buildBlueprint!.tasks.find(
    (item) => item.scope === "prepare" && /requirement/i.test(item.title),
  );
  if (!task) throw new Error("Missing requirements task");
  return task;
}

describe("adaptive blueprint change impact", () => {
  it("previews and applies a component replacement with approval, preserving unaffected work", () => {
    const base = generateProjectBuildBlueprint(makeProject(), FIXED_TIME);
    const sensor = sensorTask(base);
    const requirement = requirementTask(base);
    let project = ensureCompleted(base, sensor.id);
    project = addBuildTaskNote(
      project,
      sensor.id,
      { kind: "note", text: "Mounted the sensor at the front of the chassis." },
      "2026-12-27T12:06:00.000Z",
    );
    const beforeSnapshot = JSON.stringify(project);

    const proposed = {
      kind: "replace-component",
      componentId: "comp-sensor",
      catalogComponentId: "hc-sr04",
    } as const;

    const preview = previewProjectChange(project, proposed, CHANGE_TIME);
    // Preparing a preview never mutates the project or its blueprint.
    expect(JSON.stringify(project)).toBe(beforeSnapshot);
    expect(preview.report.requiresApproval).toBe(true);
    expect(preview.report.affected.tasks.some((task) => task.taskId === sensor.id)).toBe(true);
    const affectedTask = preview.report.affected.tasks.find((task) => task.taskId === sensor.id)!;
    expect(affectedTask.action).toBe("update");
    expect(affectedTask.reason.toLowerCase()).toContain("component");
    expect(preview.report.affected.componentIds).toContain("comp-sensor");
    expect(preview.report.unaffectedTaskIds).toContain(requirement.id);
    expect(preview.report.affected.compatibilityResultIds.length).toBeGreaterThanOrEqual(0);
    expect(preview.report.compatibilityChange).not.toBeNull();
    expect(preview.report.resourceChanges.length).toBeGreaterThan(0);
    expect(preview.report.affected.learning.length).toBeGreaterThan(0);

    const completedImpact = preview.report.completedTaskImpact.find(
      (impact) => impact.taskId === sensor.id,
    )!;
    expect(completedImpact.validity).toBe("must-be-repeated");
    expect(completedImpact.reason.toLowerCase()).toContain("replaced");
    const requirementImpact = preview.report.completedTaskImpact.find(
      (impact) => impact.taskId === requirement.id,
    );
    expect(requirementImpact?.validity).toBe("still-valid");

    const simulated = simulateProjectChange(project, proposed, CHANGE_TIME);
    expect(JSON.stringify(project)).toBe(beforeSnapshot);
    expect(
      simulated.nextProject.blueprint!.components.find((component) => component.id === "comp-sensor")
        ?.catalogComponentId,
    ).toBe("hc-sr04");
    expect(simulated.nextBlueprint!.revision).toBe(2);

    const result = applyApprovedProjectChange(project, proposed, CHANGE_TIME);
    const updated = result.project;
    const expectedName = getCatalogComponent("hc-sr04")!.name;

    // Project data, compatibility, and feasibility are recalculated.
    expect(
      updated.blueprint!.components.find((component) => component.id === "comp-sensor")
        ?.catalogComponentId,
    ).toBe("hc-sr04");
    expect(
      updated.blueprint!.components.find((component) => component.id === "comp-sensor")?.name,
    ).toBe(expectedName);
    expect(updated.compatibility?.results.length).toBeGreaterThan(0);
    expect(updated.feasibility?.source).toBe("forge-deterministic-engine");

    // Blueprint revision, version history, change record, and task history are saved.
    expect(updated.buildBlueprint!.revision).toBe(2);
    expect(updated.buildBlueprint!.changeSummary).toContain("HC-SR04");
    expect(updated.blueprintVersions).toHaveLength(2);
    expect(updated.blueprintVersions![0].revision).toBe(1);
    expect(updated.blueprintVersions![0].buildBlueprint.revision).toBe(1);
    expect(
      updated.blueprintVersions![0].buildBlueprint.tasks.some((task) => task.id === sensor.id),
    ).toBe(true);
    expect(updated.blueprintVersions![1].revision).toBe(2);
    expect(
      updated.blueprintVersions![1].buildBlueprint.tasks.find((task) => task.id === sensor.id)
        ?.status,
    ).toBe("completed");
    expect(
      updated.blueprintVersions![1].buildBlueprint.tasks.find((task) => task.id === sensor.id)
        ?.completedValidity,
    ).toBe("must-be-repeated");
    expect(updated.blueprintVersions![1].approvedBy).toBe("student");
    expect(updated.blueprintVersions![1].approvedAt).toBe(CHANGE_TIME);
    expect(updated.projectChanges).toHaveLength(1);
    expect(updated.projectChanges![0].approval).toEqual({
      approvedBy: "student",
      approvedAt: CHANGE_TIME,
    });
    expect(updated.projectChanges![0].title).toBe(
      `Replace Ultrasonic distance sensor with ${expectedName}`,
    );
    expect(updated.projectChanges![0].affectedTaskIds).toContain(sensor.id);
    expect(updated.projectChanges![0].unaffectedTaskIds).toContain(requirement.id);
    expect(updated.blueprintVersions![1].changeId).toBe(updated.projectChanges![0].id);

    // Completed work is never erased. Affected completed work is flagged; unaffected stays valid.
    const mergedSensor = updated.buildBlueprint!.tasks.find((task) => task.id === sensor.id)!;
    expect(mergedSensor.status).toBe("completed");
    expect(mergedSensor.completedValidity).toBe("must-be-repeated");
    expect(mergedSensor.validityReason?.toLowerCase()).toContain("repeat");
    expect(mergedSensor.title).toContain(expectedName);
    expect(mergedSensor.notes.some((note) => note.text.includes("front of the chassis"))).toBe(true);
    const mergedRequirement = updated.buildBlueprint!.tasks.find(
      (task) => task.id === requirement.id,
    )!;
    expect(mergedRequirement.status).toBe("completed");
    expect(mergedRequirement.completedValidity).toBe("still-valid");

    // Dependencies are valid and history includes the invalidation event.
    expect(
      validateTaskDependencies(updated.buildBlueprint!.tasks, updated.buildBlueprint!.taskDependencies)
        .valid,
    ).toBe(true);
    expect(
      updated.taskHistory?.some(
        (entry) =>
          entry.taskId === sensor.id &&
          entry.type === "invalidated" &&
          entry.validity === "must-be-repeated",
      ),
    ).toBe(true);
    expect(updated.taskHistory?.some((entry) => entry.taskId === sensor.id && entry.type === "completed")).toBe(
      true,
    );
  });

  it("handles budget, tools, materials, and requirement changes with recalculated feasibility and preserved completions", () => {
    const base = generateProjectBuildBlueprint(makeProject(), FIXED_TIME);
    const requirement = requirementTask(base);
    let project = ensureCompleted(base, requirement.id);
    project = addBuildTaskNote(
      project,
      requirement.id,
      { kind: "note", text: "Agreed on the 12-hour timeframe." },
      "2026-12-27T12:06:00.000Z",
    );

    // Budget change: preview shows feasibility impact; apply updates budget and revision.
    const budgetProposed = { kind: "budget", budget: 5 } as const;
    const budgetPreview = previewProjectChange(project, budgetProposed, CHANGE_TIME);
    expect(budgetPreview.report.feasibilityChange).not.toBeNull();
    expect(budgetPreview.report.feasibilityChange!.beforeStatus).not.toBe(
      budgetPreview.report.feasibilityChange!.afterStatus,
    );
    expect(budgetPreview.nextFeasibilityStatus).toBe("not-feasible");
    const budgetApplied = applyApprovedProjectChange(project, budgetProposed, CHANGE_TIME);
    project = budgetApplied.project;
    expect(project.budget).toBe(5);
    expect(project.feasibility?.budgetAssessment.status).toBe("over-budget");
    expect(project.buildBlueprint!.revision).toBe(2);
    expect(project.blueprintVersions).toHaveLength(2);
    const afterBudgetRequirement = project.buildBlueprint!.tasks.find(
      (task) => task.id === requirement.id,
    )!;
    expect(afterBudgetRequirement.status).toBe("completed");
    expect(
      project.buildBlueprint!.tasks.filter((task) => task.status === "completed").length,
    ).toBeGreaterThanOrEqual(1);
    expect(afterBudgetRequirement.notes.some((note) => note.text.includes("12-hour timeframe"))).toBe(
      true,
    );
    expect(["still-valid", "requires-verification", "must-be-repeated"]).toContain(
      afterBudgetRequirement.completedValidity,
    );

    // Tools change: add the missing soldering iron; missing-resource list and task availability update.
    const toolsProposed = {
      kind: "tools" as const,
      availableTools: ["Multimeter", "Soldering iron"],
    };
    const toolsPreview = previewProjectChange(project, toolsProposed, CHANGE_TIME);
    expect(toolsPreview.report.resourceChanges.join(" ")).toContain("Soldering iron");
    expect(toolsPreview.report.feasibilityChange).not.toBeNull();
    const toolsApplied = applyApprovedProjectChange(project, toolsProposed, CHANGE_TIME);
    project = toolsApplied.project;
    expect(project.availableTools).toContain("Soldering iron");
    expect(project.feasibility?.resourceAssessment.missingTools).not.toContain("Soldering iron");
    expect(project.buildBlueprint!.revision).toBe(3);
    expect(project.blueprintVersions).toHaveLength(3);
    const solderingResources = project.buildBlueprint!.tasks.flatMap((task) =>
      task.resources.filter((resource) => resource.name === "Soldering iron"),
    );
    expect(solderingResources.length).toBeGreaterThan(0);
    expect(solderingResources.every((resource) => resource.available === true)).toBe(true);

    // Materials change: remove electrical tape; missing resource and availability update.
    const materialsProposed = { kind: "materials" as const, availableMaterials: [] as string[] };
    const materialsPreview = previewProjectChange(project, materialsProposed, CHANGE_TIME);
    expect(materialsPreview.report.resourceChanges.join(" ")).toMatch(/Electrical tape/i);
    const materialsApplied = applyApprovedProjectChange(project, materialsProposed, CHANGE_TIME);
    project = materialsApplied.project;
    expect(project.availableMaterials).toEqual([]);
    expect(project.feasibility?.resourceAssessment.missingMaterials).toContain("Electrical tape");
    expect(project.buildBlueprint!.resources.missingResources).toContain("Electrical tape");
    expect(project.buildBlueprint!.revision).toBe(4);
    expect(project.blueprintVersions).toHaveLength(4);

    // Requirements change: completed requirement task is marked for repetition; plan updates.
    const requirementsProposed = {
      kind: "requirements" as const,
      objective: "Build a distance alert module with a 30 cm fixed threshold.",
      desiredOutcome: "A working alert that beeps at 30 cm.",
    };
    const requirementsPreview = previewProjectChange(project, requirementsProposed, CHANGE_TIME);
    expect(
      requirementsPreview.report.affected.tasks.some((task) => task.taskId === requirement.id),
    ).toBe(true);
    expect(
      requirementsPreview.report.completedTaskImpact.find((impact) => impact.taskId === requirement.id)
        ?.validity,
    ).toBe("must-be-repeated");
    const requirementsApplied = applyApprovedProjectChange(
      project,
      requirementsProposed,
      CHANGE_TIME,
    );
    project = requirementsApplied.project;
    expect(project.objective).toContain("30 cm fixed threshold");
    expect(project.desiredOutcome).toBe("A working alert that beeps at 30 cm.");
    expect(project.blueprint!.objective).toBe(project.objective);
    expect(project.buildBlueprint!.overview.objective).toBe(project.objective);
    expect(project.buildBlueprint!.revision).toBe(5);
    expect(project.blueprintVersions).toHaveLength(5);
    expect(project.projectChanges).toHaveLength(4);
    expect(project.projectChanges!.every((change) => change.approval.approvedBy === "student")).toBe(
      true,
    );
    const repeatedRequirement = project.buildBlueprint!.tasks.find(
      (task) => task.id === requirement.id,
    )!;
    expect(repeatedRequirement.status).toBe("completed");
    expect(repeatedRequirement.completedValidity).toBe("must-be-repeated");
    expect(repeatedRequirement.notes.some((note) => note.text.includes("12-hour timeframe"))).toBe(
      true,
    );
    expect(
      validateTaskDependencies(project.buildBlueprint!.tasks, project.buildBlueprint!.taskDependencies)
        .valid,
    ).toBe(true);
  });

  it("updates subsystem assignments, retains completed work when a component is removed, and keeps revision history", () => {
    const base = generateProjectBuildBlueprint(makeProject(), FIXED_TIME);
    const sensor = sensorTask(base);
    const requirement = requirementTask(base);
    let project = ensureCompleted(base, sensor.id);
    project = addBuildTaskNote(
      project,
      sensor.id,
      { kind: "issue", text: "Sensor cable was slightly short." },
      "2026-12-27T12:06:00.000Z",
    );

    // Move the sensor to the Feedback subsystem.
    const assignProposed = {
      kind: "assign-subsystem",
      componentId: "comp-sensor",
      subsystemId: "sub-feedback",
    } as const;
    const assignPreview = previewProjectChange(project, assignProposed, CHANGE_TIME);
    expect(assignPreview.report.affected.componentIds).toContain("comp-sensor");
    expect(assignPreview.report.affected.subsystemIds).toEqual(
      expect.arrayContaining(["sub-sensing", "sub-feedback"]),
    );
    expect(
      assignPreview.report.completedTaskImpact.find((impact) => impact.taskId === sensor.id)
        ?.validity,
    ).toBe("must-be-repeated");
    const assigned = applyApprovedProjectChange(project, assignProposed, CHANGE_TIME);
    project = assigned.project;
    expect(
      project.blueprint!.components.find((component) => component.id === "comp-sensor")?.subsystemId,
    ).toBe("sub-feedback");
    expect(project.buildBlueprint!.revision).toBe(2);
    expect(project.blueprintVersions).toHaveLength(2);
    const movedTask = project.buildBlueprint!.tasks.find((task) => task.id === sensor.id)!;
    expect(movedTask.status).toBe("completed");
    expect(movedTask.completedValidity).toBe("must-be-repeated");
    expect(movedTask.notes.some((note) => note.text.includes("slightly short"))).toBe(true);

    // Remove the sensor entirely: completed work is retained, never erased.
    const beforeRemoveTaskCount = project.buildBlueprint!.tasks.length;
    const removeProposed = { kind: "remove-component", componentId: "comp-sensor" } as const;
    const removePreview = previewProjectChange(project, removeProposed, CHANGE_TIME);
    const removedEntry = removePreview.report.affected.tasks.find(
      (task) => task.taskId === sensor.id,
    )!;
    expect(removedEntry.action).toBe("remove");
    expect(
      removePreview.report.completedTaskImpact.find((impact) => impact.taskId === sensor.id)
        ?.validity,
    ).toBe("no-longer-relevant");
    expect(removePreview.report.unaffectedTaskIds).toContain(requirement.id);
    const removed = applyApprovedProjectChange(project, removeProposed, CHANGE_TIME);
    project = removed.project;

    expect(project.blueprint!.components.some((component) => component.id === "comp-sensor")).toBe(
      false,
    );
    const retainedSensorTask = project.buildBlueprint!.tasks.find((task) => task.id === sensor.id)!;
    expect(retainedSensorTask).toBeDefined();
    expect(retainedSensorTask.status).toBe("completed");
    expect(retainedSensorTask.completedValidity).toBe("no-longer-relevant");
    expect(retainedSensorTask.prerequisiteTaskIds).toEqual([]);
    expect(retainedSensorTask.notes.some((note) => note.text.includes("slightly short"))).toBe(true);
    expect(project.buildBlueprint!.revision).toBe(3);
    expect(project.buildBlueprint!.tasks.length).toBeGreaterThanOrEqual(beforeRemoveTaskCount - 1);
    expect(project.blueprintVersions).toHaveLength(3);
    expect(project.blueprintVersions![1].buildBlueprint.tasks.find((task) => task.id === sensor.id)).toBeDefined();
    expect(project.projectChanges).toHaveLength(2);
    const retainedRequirement = project.buildBlueprint!.tasks.find(
      (task) => task.id === requirement.id,
    )!;
    expect(retainedRequirement.status).toBe("completed");
    expect(
      project.taskHistory?.some(
        (entry) =>
          entry.taskId === sensor.id &&
          entry.type === "invalidated" &&
          entry.validity === "no-longer-relevant",
      ),
    ).toBe(true);
    expect(
      validateTaskDependencies(project.buildBlueprint!.tasks, project.buildBlueprint!.taskDependencies)
        .valid,
    ).toBe(true);
  });

  it("previews and applies engineering alternative changes and restores the original design", () => {
    const base = generateProjectBuildBlueprint(makeProject(), FIXED_TIME);
    const alternatives = normalizeAlternativesDraft(
      validAlternativeDraft,
      validConstraints,
      FIXED_TIME,
    );
    let project = setProjectAlternatives(base, alternatives, FIXED_TIME);
    expect(project.alternatives).toHaveLength(2);

    const proposed = {
      kind: "alternative",
      alternativeId: "simplified-distance-alert",
      reason: "Cheaper and easier to wire.",
    } as const;
    const preview = previewProjectChange(project, proposed, CHANGE_TIME);
    expect(preview.report.affected.tasks.length).toBeGreaterThan(0);
    expect(preview.report.compatibilityChange).not.toBeNull();
    expect(preview.report.feasibilityChange).not.toBeNull();
    expect(preview.title).toContain("Simplified distance alert");
    expect(preview.report.changeTitle).toContain("Simplified distance alert");
    expect(preview.report.summary.length).toBeGreaterThan(10);

    const applied = applyApprovedProjectChange(project, proposed, CHANGE_TIME);
    project = applied.project;
    expect(project.selectedAlternative?.alternativeId).toBe("simplified-distance-alert");
    expect(project.selectedAlternative?.reason).toBe("Cheaper and easier to wire.");
    expect(project.blueprint!.components.some((component) => /buzzer/i.test(component.name))).toBe(
      true,
    );
    expect(project.blueprint!.subsystems.map((subsystem) => subsystem.name)).toEqual([
      "Sensing",
      "Alert",
    ]);
    expect(project.buildBlueprint!.revision).toBe(2);
    expect(project.buildBlueprint!.tasks.some((task) => /buzzer/i.test(JSON.stringify(task)))).toBe(
      true,
    );
    expect(project.blueprintVersions).toHaveLength(2);
    expect(project.projectChanges).toHaveLength(1);
    expect(project.projectChanges![0].kind).toBe("alternative");

    const restored = applyApprovedProjectChange(
      project,
      { kind: "restore-original" },
      "2026-12-28T11:00:00.000Z",
    );
    const restoredProject = restored.project;
    expect(restoredProject.selectedAlternative).toBeNull();
    expect(restoredProject.blueprint!.subsystems.map((subsystem) => subsystem.name)).toEqual([
      "Sensing",
      "Feedback",
    ]);
    expect(restoredProject.buildBlueprint!.revision).toBe(3);
    expect(restoredProject.blueprintVersions).toHaveLength(3);
    expect(restoredProject.projectChanges).toHaveLength(2);
    expect(restoredProject.projectChanges![1].kind).toBe("restore-original");
    expect(
      validateTaskDependencies(
        restoredProject.buildBlueprint!.tasks,
        restoredProject.buildBlueprint!.taskDependencies,
      ).valid,
    ).toBe(true);
  });

  it("re-runs deterministic compatibility after a linked component change without a build plan", () => {
    // Phase 3 compatibility engine integration still works independently of Phase 4 plans.
    const project = makeProject();
    const linked = selectCatalogComponentForProject(project, "comp-mcu", "raspberry-pi-pico", FIXED_TIME);
    const rerun = rerunProjectCompatibility(linked, FIXED_TIME);
    expect(rerun.compatibility).not.toBeNull();
    expect(rerun.feasibility?.compatibilityAssessment).toBeDefined();
    // No build plan was silently created by a Phase 3 operation.
    expect(rerun.buildBlueprint).toBeUndefined();
  });
});
