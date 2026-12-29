import { beforeEach, describe, expect, it } from "vitest";
import type { EngineeringBlueprint } from "@/types/engineering";
import type { EngineeringExperiment } from "@/types/simulation";
import type { EngineeringProject } from "@/types/project";
import {
  addCatalogComponentToProject,
  applyBlueprintToProject,
  rerunProjectCompatibility,
  selectCatalogComponentForProject,
} from "@/lib/projects/workflow";
import { generateProjectBuildBlueprint, applyApprovedProjectChange, previewProjectChange } from "@/lib/blueprint/workflow";
import { validateTaskDependencies } from "@/lib/blueprint/dependencies";
import { applyGeneratedProjectPackage } from "@/lib/projects/package";
import { normalizeBlueprintDraft } from "@/lib/engineering/components/normalize";
import { affectedSimulationIds, markOutdatedExperiments } from "@/lib/simulation/impact";
import { recommendSimulationId } from "@/lib/simulation/recommendation";
import { buildProjectRoadmap } from "@/lib/workflow/roadmap";
import {
  LocalStorageProjectRepository,
  MemoryProjectRepository,
  PROJECTS_STORAGE_KEY,
  ProjectConflictError,
} from "@/lib/storage/project-repository";
import { makeProject, validBlueprintDraft } from "./fixtures";

const TIME = "2026-12-28T10:00:00.000Z";
const LATER = "2026-12-28T11:00:00.000Z";

function makeLinkedProject(motorId = "pololu-3702-20d-63-1"): EngineeringProject {
  let project = makeProject();
  project = selectCatalogComponentForProject(project, "comp-sensor", "hc-sr04", TIME);
  project = selectCatalogComponentForProject(project, "comp-mcu", "arduino-uno-r3", TIME);
  project = selectCatalogComponentForProject(project, "comp-wires", "generic-jumper-wires", TIME);
  project = addCatalogComponentToProject(project, motorId, { subsystemId: "sub-feedback", now: TIME });
  project = rerunProjectCompatibility(project, TIME);
  return generateProjectBuildBlueprint(project, TIME);
}

function makeExperiment(project: EngineeringProject, simulationId = "dc-motor"): EngineeringExperiment {
  return {
    id: `exp-${simulationId}`,
    name: "Baseline run",
    hypothesis: "Baseline hypothesis",
    notes: "Saved before the design change.",
    simulationId,
    simulationName: simulationId === "dc-motor" ? "DC motor behavior" : "Saved simulation",
    modelVersion: `${simulationId}-v1`,
    projectId: project.id,
    projectTitle: project.title,
    subsystemId: null,
    subsystemName: null,
    taskId: null,
    taskTitle: null,
    configuration: { simulationId, modelVersion: `${simulationId}-v1`, parameters: { supplyVoltage: 6 } },
    result: {
      simulationId,
      definitionName: simulationId,
      modelVersion: `${simulationId}-v1`,
      modelKind: "analytical",
      modelLabel: "Analytical model",
      computedAt: TIME,
      status: "completed",
      parameters: { supplyVoltage: 6 },
      parameterSources: {},
      outputs: [{ id: "speed", label: "Speed", value: 120, unit: "rpm" }],
      series: [],
      events: [],
      scenario: { kind: "none" },
      warnings: [],
      assumptions: ["Saved assumption"],
      limitations: ["Saved limitation"],
    },
    assumptions: ["Saved assumption"],
    limitations: ["Saved limitation"],
    createdAt: TIME,
    updatedAt: TIME,
  };
}

describe("Phase 8 unified project generation", () => {
  it("builds a connected project package with a valid build plan and recommended simulation", () => {
    const interpreted: EngineeringProject = {
      ...makeProject(),
      blueprint: null,
      feasibility: null,
      status: "interpreted",
    };
    const blueprint = normalizeBlueprintDraft(structuredClone(validBlueprintDraft));
    const generated = applyGeneratedProjectPackage(interpreted, blueprint, { now: TIME });

    expect(generated.blueprint).toEqual(blueprint);
    expect(generated.feasibility?.source).toBe("forge-deterministic-engine");
    expect(generated.buildBlueprint).toBeTruthy();
    expect(generated.buildBlueprint!.tasks.length).toBeGreaterThan(0);
    expect(generated.buildBlueprint!.stages.length).toBeGreaterThan(0);
    expect(
      validateTaskDependencies(generated.buildBlueprint!.tasks, generated.buildBlueprint!.taskDependencies).valid,
    ).toBe(true);
    expect(generated.buildBlueprint!.versionId).toBe(generated.blueprintVersions?.[0]?.versionId);
    expect(generated.recommendedSimulationId).toBe(recommendSimulationId(generated));
    // The original interpreted brief is not mutated.
    expect(interpreted.blueprint).toBeNull();
    expect(interpreted.originalIdea).toBe(generated.originalIdea);
  });

  it("rejects malformed AI blueprint data instead of returning a partial project", () => {
    const interpreted = { ...makeProject(), blueprint: null, feasibility: null, status: "interpreted" as const };
    expect(() =>
      applyGeneratedProjectPackage(interpreted, {
        subsystems: "not-an-array",
        components: [],
        stages: [],
      } as unknown as EngineeringBlueprint),
    ).toThrow(/invalid project data from the AI service/i);
    expect(() => applyGeneratedProjectPackage(interpreted, null as unknown as EngineeringBlueprint)).toThrow(
      /invalid project data from the AI service/i,
    );
    expect(() =>
      applyGeneratedProjectPackage(
        interpreted,
        { ...validBlueprintDraft, components: [null] } as unknown as EngineeringBlueprint,
      ),
    ).toThrow(/invalid project data from the AI service/i);
  });

  it("keeps applyBlueprintToProject free of automatic build-plan side effects", () => {
    const applied = applyBlueprintToProject(makeProject(), normalizeBlueprintDraft(structuredClone(validBlueprintDraft)), {
      now: TIME,
    });
    expect(applied.buildBlueprint).toBeUndefined();
  });
});

describe("Phase 8 simulation recommendation and impact analysis", () => {
  it("recommends a relevant simulation from deterministic project facts", () => {
    expect(recommendSimulationId(makeProject())).toBe("rover-movement");
    expect(recommendSimulationId({ ...makeProject(), discipline: "aerospace", title: "Model glider", originalIdea: "glider", objective: "glide", desiredOutcome: "flight", blueprint: null })).toBe(
      "projectile",
    );
    const battery = makeProject({
      title: "Power pack",
      originalIdea: "Portable power pack",
      objective: "Size the battery",
      desiredOutcome: "Long runtime",
    });
    expect(
      recommendSimulationId({
        ...battery,
        blueprint: { ...battery.blueprint!, components: [{ ...battery.blueprint!.components[0], category: "power" }] },
      }),
    ).toBe("battery-life");
    const motor = makeProject({
      title: "Pump drive",
      originalIdea: "Small pump drive",
      objective: "Drive a pump",
      desiredOutcome: "Steady flow",
    });
    expect(
      recommendSimulationId({
        ...motor,
        blueprint: { ...motor.blueprint!, components: [{ ...motor.blueprint!.components[0], category: "actuators" }] },
      }),
    ).toBe("dc-motor");
    expect(recommendSimulationId(null)).toBe("dc-motor");
  });

  it("marks affected experiments outdated without changing saved results, parameters, or unaffected simulations", () => {
    const linked = makeLinkedProject();
    const withExperiments: EngineeringProject = {
      ...linked,
      experiments: [makeExperiment(linked, "dc-motor"), makeExperiment(linked, "projectile")],
    };
    const previousMotor = withExperiments.blueprint!.components.find(
      (c) => c.catalogComponentId === "pololu-3702-20d-63-1",
    )!;
    const change = {
      kind: "replace-component" as const,
      componentId: previousMotor.id,
      catalogComponentId: "pololu-3704-20d-100-1",
    };
    const preview = previewProjectChange(withExperiments, change, LATER);
    expect(preview.report.affected.componentIds).toContain(previousMotor.id);
    expect(preview.report.requiresApproval).toBe(true);
    // Preview does not modify the saved project.
    expect(withExperiments.experiments![0].invalidatedByChangeId).toBeUndefined();

    const applied = applyApprovedProjectChange(withExperiments, change, LATER);
    const motorExperiment = applied.project.experiments!.find((exp) => exp.simulationId === "dc-motor")!;
    const projectileExperiment = applied.project.experiments!.find((exp) => exp.simulationId === "projectile")!;
    const originalMotorExperiment = withExperiments.experiments!.find((exp) => exp.simulationId === "dc-motor")!;

    expect(motorExperiment.invalidatedByChangeId).toBe(applied.change.id);
    expect(motorExperiment.invalidatedAt).toBe(LATER);
    expect(motorExperiment.invalidationReason).toMatch(/design changed after this experiment was saved/i);
    expect(motorExperiment.result).toEqual(originalMotorExperiment.result);
    expect(motorExperiment.configuration).toEqual(originalMotorExperiment.configuration);
    expect(projectileExperiment.invalidatedByChangeId).toBeUndefined();
    expect(applied.project.projectChanges?.at(-1)?.kind).toBe("replace-component");
    expect(affectedSimulationIds(withExperiments, applied.project, change)).toContain("dc-motor");
    expect(
      buildProjectRoadmap(applied.project).stages.find((stage) => stage.id === "simulate")?.status,
    ).not.toBe("completed");
  });

  it("does not mark experiments outdated when no relevant input or subsystem changed", () => {
    const project = makeProject();
    const experiment = makeExperiment(project, "projectile");
    const before: EngineeringProject = { ...project, experiments: [experiment] };
    const after: EngineeringProject = { ...project, title: "Renamed project" };
    const marked = markOutdatedExperiments(before, after, "pchg-1", { kind: "requirements" }, LATER);
    expect(marked.experiments![0].invalidatedByChangeId).toBeUndefined();
  });
});

describe("Phase 8 approved change workflow", () => {
  it("rejects a change that introduces a new incompatibility and leaves the project intact", () => {
    const linked = makeLinkedProject();
    const change = {
      kind: "replace-component" as const,
      componentId: "comp-mcu",
      catalogComponentId: "raspberry-pi-pico",
    };
    expect(() => previewProjectChange(linked, change, LATER)).toThrow(/incompatible and was not applied/i);
    expect(linked.blueprint!.components.find((c) => c.id === "comp-mcu")!.catalogComponentId).toBe("arduino-uno-r3");
    expect(linked.buildBlueprint!.revision).toBe(1);
  });

  it("applies settings only after approval, recalculates feasibility, and revises affected tasks", () => {
    const planned = generateProjectBuildBlueprint(makeProject(), TIME);
    const change = {
      kind: "settings" as const,
      budget: 5,
      availableTools: [],
    };
    const preview = previewProjectChange(planned, change, LATER);
    expect(preview.report.change.kind).toBe("settings");
    expect(preview.report.feasibilityChange?.afterStatus).toBe("not-feasible");
    expect(preview.report.feasibilityChange?.beforeStatus).toBe(planned.feasibility?.overallAssessment.status);
    expect(planned.budget).toBe(50);
    expect(planned.availableTools).toEqual(["Multimeter"]);

    const applied = applyApprovedProjectChange(planned, change, LATER);
    expect(applied.project.budget).toBe(5);
    expect(applied.project.availableTools).toEqual([]);
    expect(applied.project.feasibility?.budgetAssessment.status).toBe("over-budget");
    expect(applied.project.feasibility?.resourceAssessment.missingTools).toContain("Multimeter");
    expect(applied.project.buildBlueprint!.revision).toBeGreaterThan(planned.buildBlueprint!.revision);
    expect(applied.change.kind).toBe("settings");
    expect(applied.change.approval.approvedBy).toBe("student");
    expect(applied.change.affectedTaskIds.length).toBeGreaterThan(0);
    expect(
      validateTaskDependencies(applied.project.buildBlueprint!.tasks, applied.project.buildBlueprint!.taskDependencies)
        .valid,
    ).toBe(true);
  });
});

describe("Phase 8 optimistic concurrency", () => {
  it("rejects stale saves in memory without overwriting the newer project", async () => {
    const repo = new MemoryProjectRepository();
    const initial = makeProject({ id: "p1", updatedAt: TIME });
    await repo.save(initial);
    await repo.save({ ...initial, title: "Newer", updatedAt: LATER });
    await expect(
      repo.save({ ...initial, title: "Stale" }, { expectedUpdatedAt: TIME }),
    ).rejects.toBeInstanceOf(ProjectConflictError);
    expect((await repo.get("p1"))?.title).toBe("Newer");
  });

  describe("localStorage conflict handling", () => {
    beforeEach(() => {
      window.localStorage.clear();
    });

    it("rejects stale saves and keeps the newer stored project", async () => {
      const repo = new LocalStorageProjectRepository();
      const initial = makeProject({ id: "p1", updatedAt: TIME });
      await repo.save(initial);
      await repo.save({ ...initial, title: "Newer", updatedAt: LATER }, { expectedUpdatedAt: TIME });
      await expect(
        repo.save({ ...initial, title: "Stale" }, { expectedUpdatedAt: TIME }),
      ).rejects.toBeInstanceOf(ProjectConflictError);
      expect((await repo.get("p1"))?.title).toBe("Newer");
    });

    it("allows saves when the expected timestamp matches", async () => {
      const repo = new LocalStorageProjectRepository();
      const initial = makeProject({ id: "p1", updatedAt: TIME });
      await repo.save(initial);
      await repo.save({ ...initial, title: "Updated", updatedAt: LATER }, { expectedUpdatedAt: TIME });
      expect((await new LocalStorageProjectRepository().get("p1"))?.title).toBe("Updated");
      expect(window.localStorage.getItem(PROJECTS_STORAGE_KEY)).toContain("Updated");
    });
  });
});
