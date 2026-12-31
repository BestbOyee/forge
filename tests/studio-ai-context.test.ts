import { describe, expect, it } from "vitest";
import {
  buildStudioDesignContext,
  projectContextFromProject,
  summarizeActiveProposalContext,
  type StudioAiProjectInput,
} from "@/lib/studio/ai-context";
import { analyzeStudioDesign } from "@/lib/studio/analysis";
import type { StudioDocument } from "@/lib/studio/design";
import type { StudioComponentInstance, StudioDesign } from "@/types/studio";
import type { StudioSimulationRun } from "@/types/studio-simulation";
import { normalizeStudioProposal } from "@/lib/studio/proposal";
import { getConnectionPointsForInstance } from "@/lib/studio/connections";

const PROJECT: StudioAiProjectInput = {
  id: "project-rover",
  title: "Phase 6 rover",
  description: "A small four-wheel rover with a camera and sensors.",
  originalIdea: "Build a rover that maps a room.",
  objective: "Carry a camera for 30 minutes on uneven terrain.",
  discipline: "robotics-electronics",
  experienceLevel: "intermediate",
  budget: 100,
  desiredOutcome: "A working prototype and a validated parts list.",
  availableTools: ["3D printer", "multimeter"],
  availableMaterials: ["PLA filament"],
  availableTime: { totalHours: 20 },
};

function instance(
  id: string,
  catalogComponentId: string,
  position: { x: number; y: number; z: number } = { x: 0, y: 0, z: 0 },
): StudioComponentInstance {
  return {
    id,
    catalogComponentId,
    position,
    rotation: { x: 0, y: 0, z: 0 },
    scale: 1,
    modelReference: null,
  };
}

function makeDocument(): StudioDocument {
  return {
    name: "Rover assembly",
    description: "Initial rover layout",
    components: [
      instance("controller-1", "arduino-uno-r3"),
      instance("battery-1", "lipo-3v7-2000mah", { x: 6, y: 0, z: 0 }),
      instance("motor-1", "pololu-3704-20d-100-1", { x: 0, y: 0, z: 8 }),
      instance("motor-2", "pololu-3704-20d-100-1", { x: 0, y: 0, z: -8 }),
      instance("driver-1", "tb6612fng", { x: 10, y: 0, z: 0 }),
      instance("sensor-1", "hc-sr04", { x: 14, y: 0, z: 0 }),
    ],
    connections: [],
  };
}

function makeContext(
  document: StudioDocument,
  options: { revision?: number; simulationRuns?: StudioSimulationRun[]; projectId?: string } = {},
) {
  const revision = options.revision ?? 2;
  const updatedAt = "2026-12-31T12:00:00.000Z";
  const design: Pick<StudioDesign, "id" | "projectId" | "name" | "description" | "revision" | "updatedAt"> = {
    id: "design-rover",
    projectId: options.projectId ?? PROJECT.id,
    name: document.name,
    description: document.description,
    revision,
    updatedAt,
  };
  return buildStudioDesignContext({
    design,
    document,
    project: PROJECT,
    analysis: analyzeStudioDesign(document),
    simulationRuns: options.simulationRuns ?? [],
  });
}

function makeSimulationRun(designRevision: number): StudioSimulationRun {
  return {
    id: "run-1",
    projectId: PROJECT.id,
    designId: "design-rover",
    designRevision,
    designUpdatedAt: "2026-12-31T12:00:00.000Z",
    designFingerprint: "",
    simulationType: "mechanical",
    modelVersion: "test-model",
    scenarioName: "Flat ground",
    configuration: {} as StudioSimulationRun["configuration"],
    inputs: [],
    outputs: [],
    contributions: [],
    assumptions: ["Flat ground"],
    warnings: [],
    limitations: [],
    missingInputs: [],
    approximate: true,
    status: "completed",
    reviewNeeded: false,
    reviewSummary: null,
    componentIds: [],
    createdAt: "2026-12-31T12:01:00.000Z",
  };
}

describe("Studio AI design context", () => {
  it("serializes actual instance ids, catalog specifications, and assembly data", () => {
    const context = makeContext(makeDocument());
    expect(context.design.designId).toBe("design-rover");
    expect(context.design.projectId).toBe("project-rover");
    expect(context.design.name).toBe("Rover assembly");
    expect(context.design.description).toBe("Initial rover layout");
    expect(context.design.revision).toBe(2);
    expect(context.design.objectives).toContain("Carry a camera for 30 minutes on uneven terrain.");
    expect(context.design.constraints).toMatchObject({
      budgetUsd: 100,
      availableTools: ["3D printer", "multimeter"],
      availableMaterials: ["PLA filament"],
    });

    expect(context.components.map((component) => component.instanceId)).toEqual([
      "controller-1",
      "battery-1",
      "motor-1",
      "motor-2",
      "driver-1",
      "sensor-1",
    ]);
    const controller = context.components.find((component) => component.instanceId === "controller-1");
    expect(controller?.catalogComponentId).toBe("arduino-uno-r3");
    expect(controller?.name).toMatch(/Arduino/i);
    expect(controller?.manufacturer).toBeTruthy();
    expect(controller?.specifications.length).toBeGreaterThan(0);
    expect(controller?.dimensions.boxCm.x).toBeGreaterThan(0);
    expect(controller?.massG).toBeTypeOf("number");
    expect(controller?.priceUsd === null || typeof controller?.priceUsd === "number").toBe(true);
    expect(controller?.connectionTypes.length).toBeGreaterThan(0);
    expect(controller?.connectionPoints).toEqual([]);
    expect(controller?.connectedComponents).toEqual([]);

    expect(context.assembly.componentCount).toBe(6);
    expect(context.assembly.truncated).toBe(false);
    expect(context.assembly.knownMassG).toBeGreaterThan(0);
    expect(context.assembly.knownCostUsd).toBeGreaterThanOrEqual(0);
    expect(context.assembly.unknownCostCount).toBeGreaterThan(0);
    expect(context.assembly.dimensionsCm).not.toBeNull();
    expect(context.assembly.unresolvedRequirements.length).toBeGreaterThan(0);
    expect(context.assembly.connectionGraph).toHaveLength(6);
    expect(context.engineering.analysisStatus).toBeTruthy();
    expect(context.engineering.checkCounts.total).toBeGreaterThan(0);
  });

  it("updates component data and revision after the document changes", () => {
    const before = makeDocument();
    const beforeContext = makeContext(before, { revision: 2 });
    const beforeBattery = beforeContext.components.find(
      (component) => component.instanceId === "battery-1",
    );
    expect(beforeBattery?.position).toEqual({ x: 6, y: 0, z: 0 });

    const after = makeDocument();
    after.components = after.components.map((component) =>
      component.id === "battery-1"
        ? { ...component, position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 45 } }
        : component,
    );
    after.components.push(instance("sensor-2", "hc-sr04", { x: 0, y: 4, z: 14 }));
    const afterContext = makeContext(after, { revision: 3 });
    const afterBattery = afterContext.components.find(
      (component) => component.instanceId === "battery-1",
    );
    expect(afterBattery?.position).toEqual({ x: 0, y: 0, z: 0 });
    expect(afterBattery?.rotation).toEqual({ x: 0, y: 0, z: 45 });
    expect(afterContext.design.revision).toBe(3);
    expect(afterContext.assembly.componentCount).toBe(7);
    expect(afterContext.components.some((component) => component.instanceId === "sensor-2")).toBe(true);
  });

  it("exposes connected components and connection relationships from real connections", () => {
    const document = makeDocument();
    const batteryInstance = document.components.find((component) => component.id === "battery-1")!;
    const driverInstance = document.components.find((component) => component.id === "driver-1")!;
    const batteryPoints = getConnectionPointsForInstance(batteryInstance);
    const driverPoints = getConnectionPointsForInstance(driverInstance);
    const pair = batteryPoints
      .flatMap((sourcePoint) =>
        driverPoints.map((targetPoint) => ({ sourcePoint, targetPoint })),
      )
      .find(
        ({ sourcePoint, targetPoint }) =>
          sourcePoint.type === targetPoint.type && sourcePoint.type === "electrical-power",
      );
    expect(pair).toBeTruthy();
    const connectionType = pair ? pair.sourcePoint.type : "electrical-power";
    document.connections = [
      {
        id: "conn-1",
        sourceInstanceId: "battery-1",
        sourcePointId: pair!.sourcePoint.id,
        targetInstanceId: "driver-1",
        targetPointId: pair!.targetPoint.id,
        connectionType,
        createdAt: "2026-12-31T12:00:00.000Z",
      },
    ];
    const context = makeContext(document);
    const batteryAfter = context.components.find((component) => component.instanceId === "battery-1");
    expect(batteryAfter?.connectedComponents).toEqual([
      expect.objectContaining({
        instanceId: "driver-1",
        connectionId: "conn-1",
        connectionType: "electrical-power",
      }),
    ]);
    expect(batteryAfter?.connectionPoints).toEqual([
      expect.objectContaining({ connectionId: "conn-1", connectionType: "electrical-power" }),
    ]);
    expect(context.assembly.relationships).toEqual([
      expect.objectContaining({
        connectionId: "conn-1",
        sourceInstanceId: "battery-1",
        targetInstanceId: "driver-1",
      }),
    ]);
    expect(context.assembly.connectionGraph).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          instanceId: "battery-1",
          connections: [
            expect.objectContaining({ withInstanceId: "driver-1", connectionId: "conn-1" }),
          ],
        }),
      ]),
    );
  });

  it("attaches the design revision to simulations and marks older revisions outdated", () => {
    const fresh = makeContext(makeDocument(), {
      revision: 2,
      simulationRuns: [makeSimulationRun(2)],
    });
    expect(fresh.engineering.simulationRuns).toHaveLength(1);
    expect(fresh.engineering.simulationRuns[0]).toMatchObject({
      id: "run-1",
      designRevision: 2,
      outdated: false,
    });

    const stale = makeContext(makeDocument(), {
      revision: 3,
      simulationRuns: [makeSimulationRun(2)],
    });
    expect(stale.engineering.simulationRuns[0]).toMatchObject({
      id: "run-1",
      designRevision: 2,
      outdated: true,
    });
  });

  it("keeps project and design identity isolated in the serialized context", () => {
    const other = makeContext(makeDocument(), {
      revision: 1,
      projectId: "project-other",
    });
    expect(other.design.projectId).toBe("project-other");
    expect(other.design.designId).toBe("design-rover");
    expect(projectContextFromProject(PROJECT).projectId).toBe("project-rover");
  });

  it("summarizes active proposals and includes previewed components for modify proposals", () => {
    const context = makeContext(makeDocument());
    const replace = normalizeStudioProposal(
      {
        mode: "replace",
        title: "Simple sensor node",
        description: "A controller with a distance sensor.",
        rationale: "Uses a real controller and sensor.",
        discipline: "robotics-electronics",
        assumptions: ["Usable desk surface"],
        unresolvedRequirements: [],
        warnings: [],
        components: [
          {
            instanceId: "node-controller",
            catalogComponentId: "arduino-uno-r3",
            position: { x: 0, y: 0, z: 0 },
            rotation: { x: 0, y: 0, z: 0 },
            scale: 1,
          },
          {
            instanceId: "node-sensor",
            catalogComponentId: "hc-sr04",
            position: { x: 12, y: 0, z: 0 },
            rotation: { x: 0, y: 0, z: 0 },
            scale: 1,
          },
        ],
        connections: [],
        groups: [],
        operations: [],
      },
      { context, now: "2026-12-31T12:00:00.000Z" },
    );
    const replaceSummary = summarizeActiveProposalContext(replace);
    expect(replaceSummary).toMatchObject({
      title: "Simple sensor node",
      mode: "replace",
      baseRevision: 2,
    });
    expect(replaceSummary.components.map((component) => component.instanceId)).toEqual([
      "node-controller",
      "node-sensor",
    ]);
    expect(replaceSummary.components[0].name).toMatch(/Arduino/i);

    const modify = normalizeStudioProposal(
      {
        mode: "modify",
        title: "Move the battery",
        description: "Center the battery.",
        rationale: "Better mass distribution.",
        discipline: "robotics-electronics",
        assumptions: [],
        unresolvedRequirements: [],
        warnings: [],
        components: [],
        connections: [],
        groups: [],
        operations: [
          {
            type: "move-component",
            summary: "Move battery to the center",
            instanceId: "battery-1",
            position: { x: 0, y: 0, z: 0 },
          },
        ],
      },
      { context },
    );
    expect(modify.components).toEqual([]);
    const previewComponents = context.components.map((component) => ({
      id: component.instanceId,
      catalogComponentId: component.catalogComponentId,
      position: component.position,
      rotation: component.rotation,
      scale: component.scale,
      modelReference: null,
    }));
    const modifySummary = summarizeActiveProposalContext(modify, previewComponents);
    expect(modifySummary.components.length).toBeGreaterThan(0);
    expect(modifySummary.operations).toEqual([
      expect.objectContaining({ id: "op-1", type: "move-component" }),
    ]);
  });
});
