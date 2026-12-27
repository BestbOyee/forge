import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  applyBlueprintToProject,
  buildAssistantContext,
  buildFeasibilityInput,
  computeProjectFeasibility,
  createProjectFromInterpretation,
  getNextRecommendedAction,
  getProjectProgress,
  updateStageStatus,
} from "@/lib/projects/workflow";
import { normalizeBlueprintDraft } from "@/lib/engineering/components/normalize";
import { assistantProjectContextSchema } from "@/lib/validation/assistant";
import {
  LocalStorageProjectRepository,
  MemoryProjectRepository,
  PROJECTS_STORAGE_KEY,
  ProjectStorageError,
} from "@/lib/storage/project-repository";
import {
  FIXED_TIME,
  makeProject,
  validBlueprintDraft,
  validIdeaRequest,
  validInterpretation,
} from "./fixtures";

const blueprint = normalizeBlueprintDraft(structuredClone(validBlueprintDraft));

describe("project creation workflow", () => {
  it("creates a project from an interpretation without inventing a blueprint", () => {
    const project = createProjectFromInterpretation({
      id: "proj-1",
      request: validIdeaRequest,
      interpretation: validInterpretation,
      now: FIXED_TIME,
    });

    expect(project).toMatchObject({
      id: "proj-1",
      title: validInterpretation.title,
      description: validInterpretation.summary,
      objective: validInterpretation.primaryObjective,
      discipline: "robotics-electronics",
      originalIdea: validIdeaRequest.idea,
      experienceLevel: "beginner",
      budget: 50,
      complexity: "low",
      status: "interpreted",
      createdAt: FIXED_TIME,
      updatedAt: FIXED_TIME,
    });
    expect(project.availableTime.totalHours).toBe(12);
    expect(project.blueprint).toBeNull();
    expect(project.feasibility).toBeNull();
    expect(project.interpretation).toEqual(validInterpretation);
    expect(project.assistantHistory).toEqual([]);
  });

  it("applies a blueprint, computes feasibility, and sets status", () => {
    const interpreted = createProjectFromInterpretation({
      id: "proj-1",
      request: validIdeaRequest,
      interpretation: validInterpretation,
      now: FIXED_TIME,
    });
    const later = "2026-12-27T13:00:00.000Z";
    const ready = applyBlueprintToProject(interpreted, blueprint, { now: later });

    expect(ready.status).toBe("blueprint-ready");
    expect(ready.blueprint).toEqual(blueprint);
    expect(ready.complexity).toBe("low");
    expect(ready.updatedAt).toBe(later);
    expect(ready.feasibility).not.toBeNull();
    expect(ready.feasibility!.source).toBe("forge-deterministic-engine");
    expect(ready.feasibility!.generatedAt).toBe(later);
    expect(ready.feasibility!.budgetAssessment.knownEstimatedCost).toBe(19);
    expect(ready.feasibility!.budgetAssessment.unknownCostComponents).toEqual(["Jumper wires"]);
    expect(ready.feasibility!.resourceAssessment.missingTools).toEqual(["Soldering iron"]);
    expect(ready.feasibility!.timeAssessment.status).toBe("sufficient");
    expect(ready.feasibility!.overallAssessment.status).toBe("feasible-with-caveats");
  });

  it("uses a reviewed interpretation override when the student edits the objective", () => {
    const interpreted = createProjectFromInterpretation({
      id: "proj-1",
      request: validIdeaRequest,
      interpretation: validInterpretation,
      now: FIXED_TIME,
    });
    const edited = {
      ...validInterpretation,
      title: "Edited title",
      primaryObjective: "Edited objective for the distance module.",
    };
    const ready = applyBlueprintToProject(interpreted, blueprint, {
      interpretation: edited,
      now: FIXED_TIME,
    });
    expect(ready.title).toBe("Edited title");
    expect(ready.objective).toBe("Edited objective for the distance module.");
    expect(ready.interpretation).toEqual(edited);
  });

  it("flags an over-budget project as not feasible", () => {
    const project = makeProject({ budget: 10 });
    expect(project.feasibility!.budgetAssessment.status).toBe("over-budget");
    expect(project.feasibility!.budgetAssessment.overrunAmount).toBe(9);
    expect(project.feasibility!.overallAssessment.status).toBe("not-feasible");
  });

  it("updates stage status and derives project status", () => {
    const project = makeProject();
    const [first, second] = project.blueprint!.stages;

    const started = updateStageStatus(project, first.id, "in-progress", FIXED_TIME);
    expect(started.status).toBe("in-progress");
    expect(started.blueprint!.stages[0].status).toBe("in-progress");
    expect(started.blueprint!.stages[1].status).toBe("not-started");
    // Original object is not mutated.
    expect(project.blueprint!.stages[0].status).toBe("not-started");

    const completedFirst = updateStageStatus(started, first.id, "completed", FIXED_TIME);
    expect(completedFirst.status).toBe("in-progress");

    const allComplete = updateStageStatus(completedFirst, second.id, "completed", FIXED_TIME);
    expect(allComplete.status).toBe("completed");

    const reopened = updateStageStatus(allComplete, first.id, "not-started", FIXED_TIME);
    expect(reopened.status).toBe("in-progress");

    const bothReset = updateStageStatus(reopened, second.id, "not-started", FIXED_TIME);
    expect(bothReset.status).toBe("blueprint-ready");
  });

  it("computes progress percentages", () => {
    const project = makeProject();
    expect(getProjectProgress(project)).toEqual({
      hasBlueprint: true,
      completedStages: 0,
      totalStages: 2,
      percent: 0,
    });
    const firstDone = updateStageStatus(project, project.blueprint!.stages[0].id, "completed");
    expect(getProjectProgress(firstDone).percent).toBe(50);
    const bothDone = updateStageStatus(firstDone, project.blueprint!.stages[1].id, "completed");
    expect(getProjectProgress(bothDone).percent).toBe(100);

    const interpreted = { ...project, blueprint: null, status: "interpreted" as const };
    expect(getProjectProgress(interpreted).percent).toBe(0);
  });

  it("recommends the next action clearly", () => {
    const project = makeProject();
    const interpreted = { ...project, blueprint: null, status: "interpreted" as const };
    expect(getNextRecommendedAction(interpreted).kind).toBe("generate-blueprint");

    const ready = getNextRecommendedAction(project);
    expect(ready.kind).toBe("start-stage");
    expect(ready.stageId).toBe(project.blueprint!.stages[0].id);

    const started = updateStageStatus(project, project.blueprint!.stages[0].id, "in-progress");
    expect(getNextRecommendedAction(started).kind).toBe("continue-stage");

    const secondStarted = updateStageStatus(started, project.blueprint!.stages[0].id, "completed");
    expect(getNextRecommendedAction(secondStarted).kind).toBe("start-stage");
    expect(getNextRecommendedAction(secondStarted).stageId).toBe(project.blueprint!.stages[1].id);

    const done = updateStageStatus(secondStarted, project.blueprint!.stages[1].id, "completed");
    expect(getNextRecommendedAction(done).kind).toBe("complete");
  });
});

describe("feasibility input from a project", () => {
  it("maps blueprint data and constraints into the deterministic engine input", () => {
    const project = makeProject();
    const input = buildFeasibilityInput(project);
    expect(input.components).toHaveLength(3);
    expect(input.availableBudget).toBe(50);
    expect(input.requiredTools).toEqual(["Multimeter", "Soldering iron"]);
    expect(input.availableTools).toEqual(["Multimeter"]);
    expect(input.requiredMaterials).toEqual(["Electrical tape"]);
    expect(input.availableMaterials).toEqual(["Electrical tape"]);
    expect(input.availableTimeHours).toBe(12);
    expect(input.estimatedDurationHours).toBe(7.5);
    expect(input.stagesWithoutTimeEstimate).toBe(0);
    expect(input.technicalRisks).toHaveLength(1);
  });

  it("counts stages without time estimates", () => {
    const project = makeProject();
    const stages = project.blueprint!.stages.map((stage, index) =>
      index === 1 ? { ...stage, estimatedDurationHours: null } : stage,
    );
    const modified = { ...project, blueprint: { ...project.blueprint!, stages } };
    const input = buildFeasibilityInput(modified);
    expect(input.estimatedDurationHours).toBe(2.5);
    expect(input.stagesWithoutTimeEstimate).toBe(1);
  });

  it("returns a deterministic report for the same timestamp", () => {
    const project = makeProject();
    expect(computeProjectFeasibility(project, FIXED_TIME)).toEqual(
      computeProjectFeasibility(project, FIXED_TIME),
    );
  });
});

describe("assistant project context", () => {
  it("builds a context that passes validation and resolves component names", () => {
    const project = makeProject();
    const context = buildAssistantContext(project);
    expect(assistantProjectContextSchema.safeParse(context).success).toBe(true);
    expect(context.components).toHaveLength(3);
    expect(context.stages[1].requiredComponentNames).toEqual([
      "Ultrasonic distance sensor",
      "Microcontroller board",
      "Jumper wires",
    ]);
    expect(context.feasibility?.overallStatus).toBe("feasible-with-caveats");
    expect(context.feasibilityInput.components).toHaveLength(3);
    expect(context.availableTimeHours).toBe(12);
  });

  it("supports projects that only have an interpretation", () => {
    const project = {
      ...makeProject(),
      blueprint: null,
      feasibility: null,
      status: "interpreted" as const,
    };
    const context = buildAssistantContext(project);
    expect(assistantProjectContextSchema.safeParse(context).success).toBe(true);
    expect(context.components).toEqual([]);
    expect(context.stages).toEqual([]);
    expect(context.feasibility).toBeNull();
  });
});

describe("project repositories", () => {
  it("stores, lists, updates, and deletes projects in memory", async () => {
    const repo = new MemoryProjectRepository();
    const older = makeProject({ id: "a", title: "Older", updatedAt: "2026-12-01T10:00:00.000Z" });
    const newer = makeProject({ id: "b", title: "Newer", updatedAt: "2026-12-10T10:00:00.000Z" });

    await repo.save(older);
    await repo.save(newer);
    const list = await repo.list();
    expect(list.map((p) => p.id)).toEqual(["b", "a"]);
    expect(await repo.get("a")).toEqual(older);
    expect(await repo.get("missing")).toBeNull();

    await repo.save({ ...older, title: "Updated" });
    expect((await repo.get("a"))?.title).toBe("Updated");

    await repo.delete("a");
    expect(await repo.get("a")).toBeNull();
    expect(await repo.list()).toHaveLength(1);
  });

  describe("localStorage repository", () => {
    beforeEach(() => {
      window.localStorage.clear();
    });

    it("persists projects across repository instances", async () => {
      const writer = new LocalStorageProjectRepository();
      const project = makeProject({ id: "local-1" });
      await writer.save(project);

      const reader = new LocalStorageProjectRepository();
      expect(await reader.get("local-1")).toEqual(project);
      expect(await reader.list()).toHaveLength(1);

      await reader.delete("local-1");
      expect(await new LocalStorageProjectRepository().list()).toEqual([]);
      expect(window.localStorage.getItem(PROJECTS_STORAGE_KEY)).toBe("[]");
    });

    it("falls back to an empty list for corrupt storage", async () => {
      window.localStorage.setItem(PROJECTS_STORAGE_KEY, "{not json");
      expect(await new LocalStorageProjectRepository().list()).toEqual([]);

      window.localStorage.setItem(
        PROJECTS_STORAGE_KEY,
        JSON.stringify([{ nope: true }, makeProject({ id: "good" })]),
      );
      const list = await new LocalStorageProjectRepository().list();
      expect(list.map((p) => p.id)).toEqual(["good"]);
    });

    it("raises a user-facing storage error when saving fails", async () => {
      const repo = new LocalStorageProjectRepository();
      const spy = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
        throw new Error("QuotaExceededError");
      });
      await expect(repo.save(makeProject())).rejects.toBeInstanceOf(ProjectStorageError);
      spy.mockRestore();
    });
  });
});
