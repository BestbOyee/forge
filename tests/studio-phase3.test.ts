import { describe, expect, it } from "vitest";
import type { EngineeringProject } from "@/types/project";
import type { StudioDesign } from "@/types/studio";
import { makeProject } from "./fixtures";
import {
  addComponentToDocument,
  createEmptyStudioDesign,
  deleteComponentFromDocument,
  replaceCatalogInDocument,
  studioDocumentOf,
  updateInstanceInDocument,
  type StudioDocument,
} from "@/lib/studio/design";
import { addConnectionToDocument } from "@/lib/studio/connections";
import { buildProjectBom, deriveDesignSpecs } from "@/lib/studio/bom";
import { diffStudioDesigns, compareDesignRevisions } from "@/lib/studio/revisions";
import { synchronizeStudioDesign } from "@/lib/studio/sync";
import { getStudioCatalogComponent } from "@/lib/studio/library";
import {
  DemoProjectRepository,
  LocalStorageProjectRepository,
} from "@/lib/storage/project-repository";

const NOW = "2026-12-30T15:00:00.000Z";
const LATER = "2026-12-30T16:00:00.000Z";

function emptyDoc(name = "Phase 3 assembly"): StudioDocument {
  return studioDocumentOf(createEmptyStudioDesign("proj-phase3", name, NOW));
}

function addPart(
  doc: StudioDocument,
  catalogComponentId: string,
  id: string,
  position?: { x: number; y: number; z: number },
): StudioDocument {
  const added = addComponentToDocument(doc, catalogComponentId, { explicitId: id, now: NOW });
  if (!added) throw new Error(`Missing fixture catalog component ${catalogComponentId}`);
  if (!position) return added.document;
  return updateInstanceInDocument(added.document, id, { position }) ?? added.document;
}

function designFromDoc(doc: StudioDocument, id = "design-phase3"): StudioDesign {
  return {
    id,
    projectId: "proj-phase3",
    name: doc.name,
    version: 1,
    createdAt: NOW,
    updatedAt: NOW,
    components: doc.components,
    connections: doc.connections,
  };
}

function projectWithEmptyInventory(overrides: Partial<EngineeringProject> = {}): EngineeringProject {
  const base = makeProject({ id: "proj-phase3", budget: 10, ...overrides });
  if (!base.blueprint) throw new Error("Fixture project needs a blueprint");
  return {
    ...base,
    blueprint: {
      ...base.blueprint,
      components: [],
      stages: [],
      subsystems: [],
      requiredTools: [],
      requiredMaterials: [],
      requiredSkills: [],
    },
    buildBlueprint: null,
    studioDesign: overrides.studioDesign ?? null,
    designRevisions: overrides.designRevisions,
    designChangeHistory: overrides.designChangeHistory,
    buildWorkspace: null,
  };
}

function sync(project: EngineeringProject, doc: StudioDocument, now = NOW) {
  return synchronizeStudioDesign(project, designFromDoc(doc), { now });
}

describe("Studio Phase 3 — automatic BOM and budget", () => {
  it("aggregates identical motors/parts by catalog item and updates quantities when an instance is removed", () => {
    let doc = emptyDoc();
    doc = addPart(doc, "lipo-3v7-2000mah", "battery-1");
    doc = addPart(doc, "lipo-3v7-2000mah", "battery-2", { x: 10, y: 0, z: 0 });
    const first = sync(projectWithEmptyInventory(), doc);
    const bom = buildProjectBom(first.project);
    const battery = bom.lines.find((line) => line.catalogComponentId === "lipo-3v7-2000mah");
    expect(battery?.quantity).toBe(2);
    expect(battery?.instanceIds).toEqual(["battery-1", "battery-2"]);
    expect(bom.knownMassG).toBe(68);
    expect(bom.totalCostStatus).toBe("incomplete");
    expect(bom.unknownCostItemNames).toContain(battery?.name);
    expect(bom.budget.costIncomplete).toBe(true);

    doc = deleteComponentFromDocument(doc, "battery-2")!;
    const second = sync(first.project, doc, LATER);
    expect(second.project.studioDesign?.components).toHaveLength(1);
    const updatedBom = buildProjectBom(second.project);
    expect(updatedBom.lines.find((line) => line.catalogComponentId === "lipo-3v7-2000mah")?.quantity).toBe(1);
    expect(updatedBom.knownMassG).toBe(34);
  });

  it("synchronizes cost and budget, warns when over budget, and never auto-removes parts or changes the limit", () => {
    let doc = emptyDoc();
    doc = addPart(doc, "adafruit-5v-2a-power-supply", "psu-1");
    const first = sync(projectWithEmptyInventory({ budget: 10 }), doc);
    const firstBom = buildProjectBom(first.project);
    expect(firstBom.knownCostUsd).toBeCloseTo(7.95, 2);
    expect(firstBom.budget.status).toBe("within-budget");
    expect(first.project.studioDesign?.components).toHaveLength(1);

    // Add a second identical supply: cost exceeds the $10 budget.
    doc = addPart(doc, "adafruit-5v-2a-power-supply", "psu-2", { x: 8, y: 0, z: 0 });
    const second = sync(first.project, doc, LATER);
    expect(second.project.budget).toBe(10);
    expect(second.project.studioDesign?.components).toHaveLength(2);
    const bom = buildProjectBom(second.project);
    expect(bom.lines[0].quantity).toBe(2);
    expect(bom.knownCostUsd).toBeCloseTo(15.9, 2);
    expect(bom.budget.overBudget).toBe(true);
    expect(bom.budget.overBudgetUsd).toBeCloseTo(5.9, 2);
    expect(bom.budget.message).toContain("exceeds the project budget by $5.90");
    expect(second.project.blueprint?.components).toHaveLength(2);
  });

  it("keeps missing mass/cost out of totals and identifies the missing components", () => {
    let doc = emptyDoc();
    doc = addPart(doc, "lipo-3v7-2000mah", "battery");
    const synced = sync(projectWithEmptyInventory(), doc);
    const bom = buildProjectBom(synced.project);
    expect(bom.knownMassG).toBe(34);
    expect(bom.knownCostUsd).toBe(0);
    expect(bom.totalCostStatus).toBe("incomplete");
    expect(bom.unknownCostCount).toBe(1);
    expect(bom.unknownCostItemNames).toHaveLength(1);
    expect(bom.totalMassStatus).toBe("complete");
  });
});

describe("Studio Phase 3 — Blueprint derivation and sync", () => {
  it("maps Studio instances into the shared blueprint, compatibility, readiness, and build tasks", () => {
    let doc = emptyDoc();
    doc = addPart(doc, "generic-aluminum-extrusion", "frame");
    doc = addPart(doc, "lipo-3v7-2000mah", "battery", { x: 10, y: 0, z: 0 });
    const synced = sync(projectWithEmptyInventory(), doc);
    const project = synced.project;
    expect(project.blueprint?.components.map((component) => component.id)).toEqual([
      "frame",
      "battery",
    ]);
    expect(project.blueprint?.components.every((component) => component.catalogComponentId != null)).toBe(
      true,
    );
    expect(project.compatibility).not.toBeNull();
    expect(project.feasibility).not.toBeNull();
    expect(project.buildBlueprint).not.toBeNull();
    const tasks = project.buildBlueprint?.tasks ?? [];
    expect(tasks.length).toBeGreaterThan(2);
    const frameTask = tasks.find((task) => task.primaryComponentId === "frame");
    const batteryTask = tasks.find((task) => task.primaryComponentId === "battery");
    expect(frameTask?.componentInstanceIds).toEqual(["frame"]);
    expect(batteryTask?.componentInstanceIds).toEqual(["battery"]);
    expect(tasks[0].id).not.toBe(tasks[1].id);
    expect(new Set(tasks.map((task) => task.id)).size).toBe(tasks.length);
    const specs = deriveDesignSpecs(project);
    expect(specs.some((group) => group.id === "power")).toBe(true);
    expect(specs.some((group) => group.id === "mechanical")).toBe(true);
    expect(specs.flatMap((group) => group.rows).some((row) => row.value === "Unknown")).toBe(true);
  });

  it("preserves unrelated completed tasks and flags only affected completed tasks after a replacement", () => {
    let doc = emptyDoc();
    doc = addPart(doc, "generic-aluminum-extrusion", "frame");
    doc = addPart(doc, "lipo-3v7-2000mah", "battery", { x: 10, y: 0, z: 0 });
    const initial = sync(projectWithEmptyInventory(), doc);
    const tasks = initial.project.buildBlueprint!.tasks;
    const frameTask = tasks.find((task) => task.primaryComponentId === "frame")!;
    const batteryTask = tasks.find((task) => task.primaryComponentId === "battery")!;
    const updatedTasks = tasks.map((task) =>
      task.id === frameTask.id || task.id === batteryTask.id
        ? {
            ...task,
            status: "completed" as const,
            completedAt: NOW,
            completedValidity: "still-valid" as const,
            progressPercent: 100,
          }
        : task,
    );
    const completedProject: EngineeringProject = {
      ...initial.project,
      buildBlueprint: { ...initial.project.buildBlueprint!, tasks: updatedTasks },
    };

    doc = replaceCatalogInDocument(doc, "battery", "adafruit-5v-2a-power-supply")!;
    const replaced = sync(completedProject, doc, LATER);
    expect(replaced.change?.kind).toBe("replace");
    expect(replaced.change?.summary).toContain("Replaced");
    expect(replaced.project.designRevisions?.length).toBeGreaterThanOrEqual(2);
    const afterTasks = replaced.project.buildBlueprint!.tasks;
    const frameAfter = afterTasks.find((task) => task.id === frameTask.id)!;
    const batteryAfter = afterTasks.find((task) => task.id === batteryTask.id)!;
    expect(frameAfter.status).toBe("completed");
    expect(frameAfter.designReviewRequired).not.toBe(true);
    expect(frameAfter.completedValidity).toBe("still-valid");
    expect(batteryAfter.status).toBe("completed");
    expect(batteryAfter.completedValidity).toBe("requires-verification");
    expect(batteryAfter.designReviewRequired).toBe(true);
    expect(batteryAfter.designReviewReason).toContain("Replaced");
    expect(replaced.reviewTaskIds).toContain(batteryAfter.id);
    expect(replaced.reviewTaskIds).not.toContain(frameAfter.id);
  });

  it("flags completed system verification work for connection changes without resetting component tasks", () => {
    let doc = emptyDoc();
    doc = addPart(doc, "pololu-3690-multi-hub-wheel", "wheel");
    doc = addPart(doc, "pololu-3704-20d-100-1", "motor", { x: 4, y: 0, z: 0 });
    const initial = sync(projectWithEmptyInventory(), doc);
    const initialTasks = initial.project.buildBlueprint!.tasks;
    const motorTask = initialTasks.find((task) => task.primaryComponentId === "motor")!;
    const systemTasks = initialTasks.filter(
      (task) =>
        task.scope === "verify" || task.scope === "integration" || task.scope === "final-test",
    );
    expect(systemTasks.length).toBeGreaterThan(0);
    const completedIds = new Set([motorTask.id, ...systemTasks.map((task) => task.id)]);
    const completedProject: EngineeringProject = {
      ...initial.project,
      buildBlueprint: {
        ...initial.project.buildBlueprint!,
        tasks: initial.project.buildBlueprint!.tasks.map((task) =>
          completedIds.has(task.id)
            ? {
                ...task,
                status: "completed" as const,
                completedAt: NOW,
                completedValidity: "still-valid" as const,
                progressPercent: 100,
              }
            : task,
        ),
      },
    };
    const connected = addConnectionToDocument(doc, {
      sourceInstanceId: "motor",
      sourcePointId: "motor:shaft",
      targetInstanceId: "wheel",
      targetPointId: "wheel:hub",
      now: NOW,
      explicitId: "conn-motor-wheel",
    });
    expect(connected.ok).toBe(true);
    const connectedDesign = { ...designFromDoc(connected.document), connections: connected.document.connections };
    const synced = synchronizeStudioDesign(completedProject, connectedDesign, { now: LATER });
    expect(synced.change?.kind).toBe("connection");
    expect(synced.change?.summary).toContain("Connections updated");
    expect(synced.revision?.revision).toBeGreaterThan(initial.project.studioDesign!.revision ?? 1);
    const afterTasks = synced.project.buildBlueprint!.tasks;
    expect(new Set(afterTasks.map((task) => task.id)).size).toBe(afterTasks.length);
    const motorAfter = afterTasks.find((task) => task.id === motorTask.id)!;
    expect(motorAfter.status).toBe("completed");
    expect(motorAfter.designReviewRequired).not.toBe(true);
    for (const systemTask of systemTasks) {
      const after = afterTasks.find((task) => task.id === systemTask.id)!;
      expect(after.status).toBe("completed");
      expect(after.designReviewRequired).toBe(true);
      expect(after.designReviewReason).toContain("Connections changed");
      expect(synced.reviewTaskIds).toContain(after.id);
    }
  });

  it("keeps removed-component completed work in history and marks it for review", () => {
    let doc = emptyDoc();
    doc = addPart(doc, "generic-aluminum-extrusion", "frame");
    doc = addPart(doc, "lipo-3v7-2000mah", "battery", { x: 10, y: 0, z: 0 });
    const initial = sync(projectWithEmptyInventory(), doc);
    const batteryTask = initial.project.buildBlueprint!.tasks.find(
      (task) => task.primaryComponentId === "battery",
    )!;
    const completedProject: EngineeringProject = {
      ...initial.project,
      buildBlueprint: {
        ...initial.project.buildBlueprint!,
        tasks: initial.project.buildBlueprint!.tasks.map((task) =>
          task.id === batteryTask.id
            ? {
                ...task,
                status: "completed" as const,
                completedAt: NOW,
                completedValidity: "still-valid" as const,
                progressPercent: 100,
              }
            : task,
        ),
      },
    };

    doc = deleteComponentFromDocument(doc, "battery")!;
    const removed = sync(completedProject, doc, LATER);
    const preserved = removed.project.buildBlueprint!.tasks.find((task) => task.id === batteryTask.id);
    expect(preserved).toBeDefined();
    expect(preserved?.status).toBe("completed");
    expect(preserved?.completedValidity).toBe("no-longer-relevant");
    expect(preserved?.designReviewRequired).toBe(true);
    expect(preserved?.designReviewReason).toContain("Removed");
    expect(removed.project.blueprint?.components.map((component) => component.id)).toEqual(["frame"]);
    expect(removed.project.taskHistory?.some((entry) => entry.taskId === batteryTask.id && entry.type === "invalidated")).toBe(true);
  });

  it("classifies a move as spatial only: no revision, no change banner, no task regeneration or review", () => {
    let doc = emptyDoc();
    doc = addPart(doc, "generic-aluminum-extrusion", "frame");
    const initial = sync(projectWithEmptyInventory(), doc);
    const tasksBefore = initial.project.buildBlueprint!.tasks;
    const completedTasks = tasksBefore.map((task) =>
      task.primaryComponentId === "frame"
        ? { ...task, status: "completed" as const, completedAt: NOW, completedValidity: "still-valid" as const }
        : task,
    );
    const projectBefore: EngineeringProject = {
      ...initial.project,
      buildBlueprint: { ...initial.project.buildBlueprint!, tasks: completedTasks },
    };
    const movedDoc = updateInstanceInDocument(doc, "frame", { position: { x: 5, y: 0, z: 0 } })!;
    const diff = diffStudioDesigns(initial.project.studioDesign ?? null, designFromDoc(movedDoc));
    expect(diff.impact.spatial).toBe(true);
    expect(diff.impact.inventory).toBe(false);
    expect(diff.impact.cost).toBe(false);
    expect(diff.impact.mass).toBe(false);
    expect(diff.impact.buildPlan).toBe(false);
    expect(diff.impact.connection).toBe(false);

    const moved = synchronizeStudioDesign(projectBefore, designFromDoc(movedDoc), { now: LATER });
    expect(moved.change).toBeNull();
    expect(moved.project.studioDesign?.revision).toBe(initial.design.revision);
    expect(moved.project.designRevisions?.length).toBe(initial.project.designRevisions?.length ?? 0);
    expect(moved.project.buildBlueprint?.tasks.find((task) => task.primaryComponentId === "frame")?.status).toBe(
      "completed",
    );
    expect(
      moved.project.buildBlueprint?.tasks.find((task) => task.primaryComponentId === "frame")
        ?.designReviewRequired,
    ).not.toBe(true);
    expect(moved.project.buildBlueprint?.revision).toBe(initial.project.buildBlueprint?.revision);
  });
});

describe("Studio Phase 3 — revisions and comparison", () => {
  it("creates revisions for meaningful changes and named saves, then compares inventory, mass, and cost", () => {
    let doc = emptyDoc();
    doc = addPart(doc, "lipo-3v7-2000mah", "battery");
    const first = sync(projectWithEmptyInventory({ budget: 20 }), doc);
    expect(first.project.designRevisions).toHaveLength(1);
    expect(first.project.designRevisions?.[0].revision).toBe(1);
    const rev1 = first.project.designRevisions![0];

    doc = replaceCatalogInDocument(doc, "battery", "adafruit-5v-2a-power-supply")!;
    const second = synchronizeStudioDesign(first.project, designFromDoc(doc), { now: LATER });
    expect(second.project.designRevisions).toHaveLength(2);
    expect(second.revision?.revision).toBe(2);
    const rev2 = second.project.designRevisions![1];
    expect(rev2.label).toContain("Replaced");
    const comparison = compareDesignRevisions(rev1, rev2);
    expect(comparison.replaced).toHaveLength(1);
    expect(comparison.replaced[0].beforeName).toContain("Lithium");
    expect(comparison.replaced[0].afterName).toContain("5V 2A");
    expect(comparison.massDeltaG).toBeCloseTo(-34, 1);
    expect(comparison.costDeltaUsd).toBeCloseTo(7.95, 2);
    expect(comparison.added).toHaveLength(0);
    expect(comparison.removed).toHaveLength(0);
    expect(comparison.quantityChanges.find((change) => change.catalogComponentId === "adafruit-5v-2a-power-supply")?.after).toBe(1);

    // Add a second supply: quantity change 1 -> 2 and another revision.
    doc = addPart(doc, "adafruit-5v-2a-power-supply", "battery-2", { x: 8, y: 0, z: 0 });
    const third = synchronizeStudioDesign(second.project, designFromDoc(doc), {
      now: "2026-12-30T17:00:00.000Z",
    });
    expect(third.project.designRevisions).toHaveLength(3);
    const rev3 = third.project.designRevisions![2];
    const qtyComparison = compareDesignRevisions(rev2, rev3);
    expect(qtyComparison.quantityChanges.find((change) => change.catalogComponentId === "adafruit-5v-2a-power-supply")).toMatchObject({
      before: 1,
      after: 2,
      delta: 1,
    });
    expect(qtyComparison.costDeltaUsd).toBeCloseTo(7.95, 2);

    // Named revision with no design change still creates a snapshot.
    const named = synchronizeStudioDesign(third.project, third.project.studioDesign!, {
      now: "2026-12-30T18:00:00.000Z",
      explicitRevision: true,
      revisionLabel: "Budget checkpoint",
    });
    expect(named.project.designRevisions).toHaveLength(4);
    expect(named.revision?.label).toBe("Budget checkpoint");
    expect(named.revision?.snapshot.components).toHaveLength(2);
    expect(named.change?.kind).toBe("revision");
  });

  it("preserves previous snapshots when a legacy Phase 1/2 design without revisions is first changed", () => {
    let doc = emptyDoc();
    doc = addPart(doc, "lipo-3v7-2000mah", "battery");
    const phase2Design: StudioDesign = {
      ...designFromDoc(doc),
      // Phase 1/2 designs did not store revision or revision history.
    };
    const legacyProject = projectWithEmptyInventory({
      studioDesign: phase2Design,
      designRevisions: undefined,
      designChangeHistory: undefined,
    });
    const replacedDoc = replaceCatalogInDocument(doc, "battery", "adafruit-5v-2a-power-supply")!;
    const synced = synchronizeStudioDesign(legacyProject, designFromDoc(replacedDoc), { now: LATER });
    expect(synced.project.designRevisions?.map((revision) => revision.revision)).toEqual([1, 2]);
    expect(synced.project.designRevisions?.[0].snapshot.components[0].catalogComponentId).toBe(
      "lipo-3v7-2000mah",
    );
    expect(synced.project.designRevisions?.[1].snapshot.components[0].catalogComponentId).toBe(
      "adafruit-5v-2a-power-supply",
    );
  });
});

describe("Studio Phase 3 — persistence compatibility", () => {
  it("saves and reloads synchronized project data in guest storage and demo storage", async () => {
    window.localStorage.clear();
    let doc = emptyDoc();
    doc = addPart(doc, "adafruit-5v-2a-power-supply", "psu-1");
    const initial = sync(projectWithEmptyInventory({ budget: 10 }), doc);
    const guest = new LocalStorageProjectRepository();
    await guest.save(initial.project);
    const loadedGuest = await guest.get("proj-phase3");
    expect(loadedGuest?.studioDesign?.components[0].catalogComponentId).toBe(
      "adafruit-5v-2a-power-supply",
    );
    expect(loadedGuest?.designRevisions).toHaveLength(1);
    expect(loadedGuest?.designChangeHistory).toHaveLength(1);
    expect(loadedGuest?.buildBlueprint?.tasks.some((task) => task.componentInstanceIds?.includes("psu-1"))).toBe(
      true,
    );

    // Demo repository uses its own isolated localStorage key.
    const demo = new DemoProjectRepository();
    await demo.save({ ...initial.project, id: "demo-phase3", title: "Demo Phase 3" });
    const loadedDemo = await demo.get("demo-phase3");
    expect(loadedDemo?.id).toBe("demo-phase3");
    expect(loadedDemo?.studioDesign?.components).toHaveLength(1);
    expect(loadedGuest?.id).toBe("proj-phase3");
  });

  it("keeps legacy projects without Studio usable through the shared BOM fallback", () => {
    const project = makeProject({ id: "proj-phase3" });
    const bom = buildProjectBom(project);
    expect(bom.source).toBe("blueprint");
    expect(bom.componentCount).toBe(project.blueprint!.components.length);
    expect(bom.lines.length).toBeGreaterThan(0);
    expect(getStudioCatalogComponent("adafruit-5v-2a-power-supply")).not.toBeNull();
  });
});
