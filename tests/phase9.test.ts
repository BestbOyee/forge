import { describe, expect, it, beforeEach } from "vitest";
import type { EngineeringBlueprint, ProjectAlternative } from "@/types/engineering";
import type { EngineeringProject } from "@/types/project";
import {
  addCatalogComponentToProject,
  refreshProjectStatus,
  rerunProjectCompatibility,
  selectCatalogComponentForProject,
  selectProjectAlternative,
  setProjectAlternatives,
} from "@/lib/projects/workflow";
import {
  completeBuildTask,
  generateProjectBuildBlueprint,
  startBuildTask,
} from "@/lib/blueprint/workflow";
import { applyGeneratedProjectPackage } from "@/lib/projects/package";
import { normalizeBlueprintDraft } from "@/lib/engineering/components/normalize";
import {
  LocalStorageProjectRepository,
  PROJECTS_STORAGE_KEY,
  ProjectStorageError,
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
  return project;
}

function makeInterpretedProject(): EngineeringProject {
  return {
    ...makeProject(),
    blueprint: null,
    feasibility: null,
    status: "interpreted",
  };
}

describe("Phase 9 generation reliability", () => {
  it("regenerating after a failed save replaces the previous unsaved design and build plan", () => {
    const interpreted = makeInterpretedProject();
    const firstBlueprint = normalizeBlueprintDraft(structuredClone(validBlueprintDraft));
    const first = applyGeneratedProjectPackage(interpreted, firstBlueprint, { now: TIME });
    expect(first.buildBlueprint).toBeTruthy();
    const firstTaskTitles = first.buildBlueprint!.tasks.map((task) => task.title);
    const firstVersionId = first.buildBlueprint!.versionId;

    const secondDraft = structuredClone(validBlueprintDraft);
    secondDraft.components[0].name = "Time-of-flight distance sensor";
    secondDraft.stages[0].title = "Mount and test the new sensor";
    const secondBlueprint = normalizeBlueprintDraft(secondDraft);
    const second = applyGeneratedProjectPackage(first, secondBlueprint, { now: LATER });

    expect(second.blueprint).toEqual(secondBlueprint);
    expect(second.originalBlueprint).toEqual(secondBlueprint);
    expect(second.buildBlueprint).toBeTruthy();
    expect(second.buildBlueprint!.projectId).toBe(second.id);
    expect(second.buildBlueprint!.versionId).toBeTruthy();
    expect(second.buildBlueprint!.generatedAt).toBe(LATER);
    expect(second.blueprintVersions).toHaveLength(1);
    expect(second.blueprintVersions![0].versionId).toBe(second.buildBlueprint!.versionId);
    expect(second.blueprintVersions![0].createdAt).toBe(LATER);
    void firstVersionId;
    expect(second.taskHistory?.every((entry) => entry.revision === 1)).toBe(true);
    expect(second.buildBlueprint!.tasks.map((task) => task.title)).not.toEqual(firstTaskTitles);
    expect(
      second.buildBlueprint!.tasks.some((task) =>
        task.title.includes("Time-of-flight distance sensor"),
      ),
    ).toBe(true);
    // The student's brief is preserved through regeneration.
    expect(second.originalIdea).toBe(interpreted.originalIdea);
    expect(second.interpretation).toEqual(interpreted.interpretation);
  });

  it("rejects incomplete or structurally invalid blueprints before touching the project", () => {
    const interpreted = makeInterpretedProject();
    const blueprint = normalizeBlueprintDraft(structuredClone(validBlueprintDraft));
    const incomplete = {
      ...blueprint,
      subsystems: [],
    } as EngineeringBlueprint;
    const brokenReference = {
      ...blueprint,
      stages: [
        {
          ...blueprint.stages[0],
          requiredComponents: ["missing-component"],
        },
      ],
    } as EngineeringBlueprint;
    const duplicateIds = {
      ...blueprint,
      components: [blueprint.components[0], blueprint.components[0]],
    } as EngineeringBlueprint;

    for (const candidate of [incomplete, brokenReference, duplicateIds]) {
      expect(() => applyGeneratedProjectPackage(interpreted, candidate, { now: TIME })).toThrow(
        /invalid project data from the AI service/i,
      );
    }
    expect(interpreted.blueprint).toBeNull();
    expect(interpreted.buildBlueprint).toBeUndefined();
  });
});

describe("Phase 9 connected project data and progress", () => {
  it("rejects a legacy alternative that introduces a new incompatibility without changing the design", () => {
    const linked = makeLinkedProject();
    const incompatible = selectCatalogComponentForProject(
      linked,
      "comp-mcu",
      "raspberry-pi-pico",
      LATER,
    );
    expect(incompatible.compatibility!.summary.incompatible).toBeGreaterThan(0);

    const alternative: ProjectAlternative = {
      id: "incompatible-controller",
      name: "Swap to Raspberry Pi Pico",
      summary: "Replace the Arduino Uno with a Raspberry Pi Pico.",
      changes: ["Replace the controller"],
      remainsSame: ["Sensor"],
      capabilitiesLost: [],
      capabilitiesPreserved: ["Distance sensing"],
      fitsConstraintsBecause: ["Lower cost"],
      newComponents: ["Raspberry Pi Pico"],
      newSkills: [],
      evolutionPath: "Return to the original controller if needed.",
      blueprint: incompatible.blueprint!,
      feasibility: incompatible.feasibility!,
    };
    const legacy: EngineeringProject = {
      ...linked,
      buildBlueprint: null,
      blueprintVersions: undefined,
      projectChanges: undefined,
      taskHistory: undefined,
    };
    const withAlternative = setProjectAlternatives(legacy, [alternative], LATER);

    expect(() =>
      selectProjectAlternative(withAlternative, alternative.id, "Try the Pico", LATER),
    ).toThrow(/incompatible and was not applied/i);
    expect(withAlternative.selectedAlternative).toBeNull();
    expect(withAlternative.blueprint!.components.find((c) => c.id === "comp-mcu")!.catalogComponentId).toBe(
      "arduino-uno-r3",
    );
  });

  it("keeps project status consistent with real build-plan progress", () => {
    const generated = generateProjectBuildBlueprint(makeProject(), TIME);
    const firstReady = generated.buildBlueprint!.tasks.find((task) => task.status === "ready")!;
    expect(firstReady).toBeTruthy();

    const started = startBuildTask(generated, firstReady.id, LATER);
    expect(started.status).toBe("in-progress");
    // Progress persists on the project record used by reload and project cards.
    expect(started.buildBlueprint!.tasks.find((task) => task.id === firstReady.id)!.status).toBe(
      "in-progress",
    );

    const completed = completeBuildTask(started, firstReady.id, { confirm: true }, LATER);
    expect(completed.status).toBe("in-progress");

    const allDone: EngineeringProject = {
      ...generated,
      buildBlueprint: {
        ...generated.buildBlueprint!,
        tasks: generated.buildBlueprint!.tasks.map((task) => ({
          ...task,
          status: "completed" as const,
          completedValidity: "still-valid" as const,
        })),
      },
    };
    expect(refreshProjectStatus(allDone)).toBe("completed");
  });

  it("keeps a recommended simulation available after component changes", () => {
    const linked = makeLinkedProject();
    const changed = selectCatalogComponentForProject(linked, "comp-mcu", "arduino-uno-r3", LATER);
    expect(changed.recommendedSimulationId).toBeTruthy();
  });
});

describe("Phase 9 storage safety", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("refuses to overwrite damaged stored projects instead of silently losing them", async () => {
    const damaged = "[{\"id\":\"p1\",\"title\":";
    window.localStorage.setItem(PROJECTS_STORAGE_KEY, damaged);
    const repo = new LocalStorageProjectRepository();
    await expect(repo.save(makeProject())).rejects.toBeInstanceOf(ProjectStorageError);
    expect(window.localStorage.getItem(PROJECTS_STORAGE_KEY)).toBe(damaged);

    const mixed = JSON.stringify([{ nope: true }, makeProject({ id: "good" })]);
    window.localStorage.setItem(PROJECTS_STORAGE_KEY, mixed);
    await expect(repo.save(makeProject({ id: "another" }))).rejects.toBeInstanceOf(
      ProjectStorageError,
    );
    expect(window.localStorage.getItem(PROJECTS_STORAGE_KEY)).toBe(mixed);
  });
});
