import { describe, expect, it } from "vitest";
import {
  buildStudioDesignContext,
  type StudioAiProjectInput,
} from "@/lib/studio/ai-context";
import { analyzeStudioDesign } from "@/lib/studio/analysis";
import type { StudioDocument } from "@/lib/studio/design";
import {
  applyProposalOperations,
  applyProposalToDocument,
  buildProposalPreview,
  normalizeStudioProposal,
  StudioProposalError,
  validateProposalForApplication,
} from "@/lib/studio/proposal";
import type {
  StudioAiDesignContext,
  StudioAiProposalDraft,
} from "@/types/studio-ai";
import type { StudioComponentInstance, StudioDesign } from "@/types/studio";

const PROJECT: StudioAiProjectInput = {
  id: "project-rover",
  title: "Phase 6 rover",
  description: "A small rover.",
  originalIdea: "Build a rover.",
  objective: "Carry a camera.",
  discipline: "robotics-electronics",
  experienceLevel: "intermediate",
  budget: 100,
  desiredOutcome: "Working prototype.",
  availableTools: [],
  availableMaterials: [],
  availableTime: null,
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
    components: [
      instance("controller-1", "arduino-uno-r3"),
      instance("battery-1", "lipo-3v7-2000mah", { x: 6, y: 0, z: 0 }),
      instance("motor-1", "pololu-3704-20d-100-1", { x: 0, y: 0, z: 8 }),
      instance("driver-1", "tb6612fng", { x: 10, y: 0, z: 0 }),
      instance("sensor-1", "hc-sr04", { x: 14, y: 0, z: 0 }),
    ],
    connections: [],
  };
}

function makeContext(document: StudioDocument): StudioAiDesignContext {
  const design: Pick<StudioDesign, "id" | "projectId" | "name" | "description" | "revision" | "updatedAt"> = {
    id: "design-rover",
    projectId: PROJECT.id,
    name: document.name,
    description: document.description,
    revision: 4,
    updatedAt: "2026-12-31T12:00:00.000Z",
  };
  return buildStudioDesignContext({
    design,
    document,
    project: PROJECT,
    analysis: analyzeStudioDesign(document),
    simulationRuns: [],
  });
}

function replaceDraft(overrides: Partial<StudioAiProposalDraft> = {}): StudioAiProposalDraft {
  return {
    mode: "replace",
    title: "Four-wheel rover",
    description: "A small four-wheel rover with a controller, battery, driver, and distance sensor.",
    rationale: "Combines real catalog parts into a compact assembly.",
    discipline: "robotics-electronics",
    assumptions: ["Flat indoor floor", "Battery is charged"],
    unresolvedRequirements: ["Camera not selected yet"],
    warnings: [],
    components: [
      {
        instanceId: "rover-controller",
        catalogComponentId: "arduino-uno-r3",
        position: { x: 0, y: 0, z: 0 },
        rotation: { x: 0, y: 0, z: 0 },
        scale: 1,
      },
      {
        instanceId: "rover-battery",
        catalogComponentId: "lipo-3v7-2000mah",
        position: { x: 12, y: 0, z: 0 },
        rotation: { x: 0, y: 0, z: 0 },
        scale: 1,
      },
      {
        instanceId: "rover-sensor",
        catalogComponentId: "hc-sr04",
        position: { x: -12, y: 0, z: 0 },
        rotation: { x: 0, y: 0, z: 0 },
        scale: 1,
      },
    ],
    connections: [],
    groups: [{ name: "Electronics", instanceIds: ["rover-controller", "rover-battery"] }],
    operations: [],
    ...overrides,
  };
}

function modifyDraft(operations: StudioAiProposalDraft["operations"], overrides: Partial<StudioAiProposalDraft> = {}): StudioAiProposalDraft {
  return {
    mode: "modify",
    title: "Improve the rover",
    description: "Move the battery and change the motor.",
    rationale: "Better balance and more torque.",
    discipline: "robotics-electronics",
    assumptions: ["Same chassis"],
    unresolvedRequirements: [],
    warnings: [],
    components: [],
    connections: [],
    groups: [],
    operations,
    ...overrides,
  };
}

describe("Studio AI proposal normalization", () => {
  it("normalizes a complete replacement design with real catalog ids, groups, and base revision", () => {
    const context = makeContext(makeDocument());
    const proposal = normalizeStudioProposal(replaceDraft(), {
      context,
      proposalId: "proposal-test",
      now: "2026-12-31T12:05:00.000Z",
    });
    expect(proposal).toMatchObject({
      id: "proposal-test",
      projectId: "project-rover",
      baseDesignId: "design-rover",
      baseRevision: 4,
      mode: "replace",
      title: "Four-wheel rover",
      createdAt: "2026-12-31T12:05:00.000Z",
    });
    expect(proposal.components.map((component) => component.catalogComponentId)).toEqual([
      "arduino-uno-r3",
      "lipo-3v7-2000mah",
      "hc-sr04",
    ]);
    expect(proposal.components.every((component) => component.modelReference != null)).toBe(true);
    expect(proposal.groups).toEqual([
      expect.objectContaining({
        name: "Electronics",
        instanceIds: ["rover-controller", "rover-battery"],
      }),
    ]);
    expect(proposal.assumptions).toEqual(["Flat indoor floor", "Battery is charged"]);
  });

  it("rejects proposals that invent catalog ids", () => {
    const context = makeContext(makeDocument());
    const draft = replaceDraft({
      components: [
        {
          instanceId: "fake-motor",
          catalogComponentId: "not-a-real-catalog-part",
          position: { x: 0, y: 0, z: 0 },
          rotation: { x: 0, y: 0, z: 0 },
          scale: 1,
        },
      ],
    });
    expect(() => normalizeStudioProposal(draft, { context })).toThrow(StudioProposalError);
    try {
      normalizeStudioProposal(draft, { context });
    } catch (error) {
      expect(error).toBeInstanceOf(StudioProposalError);
      expect((error as StudioProposalError).issues.join(" ")).toMatch(/Unknown catalog component id/i);
    }
  });

  it("rejects invalid positions, scales, and duplicate instance ids", () => {
    const context = makeContext(makeDocument());
    expect(() =>
      normalizeStudioProposal(
        replaceDraft({
          components: [
            {
              instanceId: "part-a",
              catalogComponentId: "arduino-uno-r3",
              position: { x: Number.NaN, y: 0, z: 0 },
              rotation: { x: 0, y: 0, z: 0 },
              scale: 1,
            },
          ],
        }),
        { context },
      ),
    ).toThrow(/position must be finite/i);

    expect(() =>
      normalizeStudioProposal(
        replaceDraft({
          components: [
            {
              instanceId: "part-a",
              catalogComponentId: "arduino-uno-r3",
              position: { x: 0, y: 0, z: 0 },
              rotation: { x: 0, y: 0, z: 0 },
              scale: 500,
            },
          ],
        }),
        { context },
      ),
    ).toThrow(/scale must be between/i);

    const duplicateIds = replaceDraft();
    duplicateIds.components = [
      {
        instanceId: "same-id",
        catalogComponentId: "arduino-uno-r3",
        position: { x: 0, y: 0, z: 0 },
        rotation: { x: 0, y: 0, z: 0 },
        scale: 1,
      },
      {
        instanceId: "same-id",
        catalogComponentId: "hc-sr04",
        position: { x: 12, y: 0, z: 0 },
        rotation: { x: 0, y: 0, z: 0 },
        scale: 1,
      },
    ];
    const normalized = normalizeStudioProposal(duplicateIds, { context });
    expect(new Set(normalized.components.map((component) => component.id)).size).toBe(2);
    expect(normalized.components[1].id).toBe("same-id-2");
  });

  it("drops unsupported connections with a warning instead of inventing one", () => {
    const context = makeContext(makeDocument());
    const draft = replaceDraft({
      components: replaceDraft().components,
      connections: [
        {
          sourceInstanceId: "rover-controller",
          targetInstanceId: "rover-battery",
          connectionType: "not-a-connection-type",
        },
        {
          sourceInstanceId: "rover-controller",
          targetInstanceId: "missing-part",
          connectionType: "electrical-signal",
        },
      ],
    });
    const proposal = normalizeStudioProposal(draft, { context });
    expect(proposal.connections).toEqual([]);
    expect(proposal.warnings.join(" ")).toMatch(/unsupported type|not supported|Skipped connection/i);
  });

  it("normalizes modify operations in order and supports add, move, replace, connect, and groups", () => {
    const context = makeContext(makeDocument());
    const proposal = normalizeStudioProposal(
      modifyDraft([
        {
          type: "move-component",
          summary: "Move battery to the chassis center",
          instanceId: "battery-1",
          position: { x: 0, y: 0, z: 0 },
        },
        {
          type: "replace-component",
          summary: "Use a lower-speed, higher-torque motor",
          instanceId: "motor-1",
          catalogComponentId: "pololu-3702-20d-63-1",
        },
        {
          type: "add-component",
          summary: "Add a second distance sensor",
          instanceId: "sensor-2",
          catalogComponentId: "hc-sr04",
          position: { x: 0, y: 4, z: 14 },
          rotation: { x: 0, y: 0, z: 0 },
          scale: 1,
        },
        {
          type: "rotate-component",
          summary: "Rotate the second sensor",
          instanceId: "sensor-2",
          rotation: { x: 0, y: 15, z: 0 },
        },
        {
          type: "create-connection",
          summary: "Connect the battery to the motor driver",
          sourceInstanceId: "battery-1",
          targetInstanceId: "driver-1",
          connectionType: "electrical-power",
        },
        {
          type: "group-components",
          summary: "Group the power components",
          groupId: "power-system",
          groupName: "Power system",
          instanceIds: ["battery-1", "driver-1"],
        },
      ]),
      { context },
    );
    expect(proposal.mode).toBe("modify");
    expect(proposal.components).toEqual([]);
    expect(proposal.operations.map((operation) => operation.type)).toEqual([
      "move-component",
      "replace-component",
      "add-component",
      "rotate-component",
      "create-connection",
      "group-components",
    ]);
    expect(proposal.operations.map((operation) => operation.id)).toEqual([
      "op-1",
      "op-2",
      "op-3",
      "op-4",
      "op-5",
      "op-6",
    ]);
  });

  it("rejects modify operations that reference unknown instances, invalid catalog ids, or missing connections", () => {
    const context = makeContext(makeDocument());
    expect(() =>
      normalizeStudioProposal(
        modifyDraft([
          {
            type: "remove-component",
            summary: "Remove a component that does not exist",
            instanceId: "ghost-part",
          },
        ]),
        { context },
      ),
    ).toThrow(/unknown instance/i);

    expect(() =>
      normalizeStudioProposal(
        modifyDraft([
          {
            type: "replace-component",
            summary: "Replace with an invented part",
            instanceId: "motor-1",
            catalogComponentId: "invented-motor-id",
          },
        ]),
        { context },
      ),
    ).toThrow(/unknown catalog component id/i);

    expect(() =>
      normalizeStudioProposal(
        modifyDraft([
          {
            type: "remove-connection",
            summary: "Remove a missing connection",
            connectionId: "does-not-exist",
          },
        ]),
        { context },
      ),
    ).toThrow(/unknown connection/i);

    expect(() =>
      normalizeStudioProposal(modifyDraft([]), { context }),
    ).toThrow(/at least one operation/i);
  });

  it("builds an isolated preview and applies only selected operations without mutating the base", () => {
    const base = makeDocument();
    const baseBefore = JSON.stringify(base);
    const context = makeContext(base);
    const proposal = normalizeStudioProposal(
      modifyDraft([
        {
          type: "move-component",
          summary: "Move battery to the chassis center",
          instanceId: "battery-1",
          position: { x: 0, y: 0, z: 0 },
        },
        {
          type: "replace-component",
          summary: "Use a higher-torque motor",
          instanceId: "motor-1",
          catalogComponentId: "pololu-3702-20d-63-1",
        },
        {
          type: "add-component",
          summary: "Add a second distance sensor",
          instanceId: "sensor-2",
          catalogComponentId: "hc-sr04",
          position: { x: 0, y: 4, z: 14 },
          rotation: { x: 0, y: 0, z: 0 },
          scale: 1,
        },
      ]),
      { context },
    );

    const preview = buildProposalPreview(proposal, base);
    expect(preview.changedInstanceIds).toEqual(
      expect.arrayContaining(["battery-1", "motor-1", "sensor-2"]),
    );
    expect(preview.movedInstanceIds).toContain("battery-1");
    expect(preview.replacedInstanceIds).toEqual(["motor-1"]);
    expect(preview.addedInstanceIds).toEqual(["sensor-2"]);
    expect(preview.appliedOperationIds).toEqual(["op-1", "op-2", "op-3"]);
    expect(preview.skippedOperationIds).toEqual([]);
    expect(preview.document.components.find((component) => component.id === "battery-1")?.position).toEqual({
      x: 0,
      y: 0,
      z: 0,
    });
    expect(
      preview.document.components.find((component) => component.id === "motor-1")?.catalogComponentId,
    ).toBe("pololu-3702-20d-63-1");
    expect(preview.document.components.some((component) => component.id === "sensor-2")).toBe(true);
    // Preview isolation: the authoritative document is untouched.
    expect(JSON.stringify(base)).toBe(baseBefore);

    // Rejecting is simply discarding the preview; the base remains untouched.
    const rejectedBase = makeDocument();
    validateProposalForApplication(proposal, rejectedBase);
    expect(JSON.stringify(base)).toBe(baseBefore);

    // Partial application: accept only the battery move.
    const partial = applyProposalToDocument(base, proposal, ["op-1"]);
    expect(partial.ok).toBe(true);
    expect(partial.appliedOperationIds).toEqual(["op-1"]);
    expect(partial.skippedOperationIds).toEqual(["op-2", "op-3"]);
    expect(partial.document?.components.find((component) => component.id === "battery-1")?.position).toEqual({
      x: 0,
      y: 0,
      z: 0,
    });
    expect(
      partial.document?.components.find((component) => component.id === "motor-1")?.catalogComponentId,
    ).toBe("pololu-3704-20d-100-1");
    expect(partial.document?.components.some((component) => component.id === "sensor-2")).toBe(false);
    expect(JSON.stringify(base)).toBe(baseBefore);

    // Full application applies every operation on a copy.
    const full = applyProposalToDocument(base, proposal);
    expect(full.ok).toBe(true);
    expect(full.appliedOperationIds).toEqual(["op-1", "op-2", "op-3"]);
    expect(full.document?.components).toHaveLength(6);
    expect(JSON.stringify(base)).toBe(baseBefore);
  });

  it("applies replacement proposals and refuses conflicts with changed designs", () => {
    const base = makeDocument();
    const baseBefore = JSON.stringify(base);
    const context = makeContext(base);
    const proposal = normalizeStudioProposal(replaceDraft(), { context });
    const preview = buildProposalPreview(proposal, base);
    expect(preview.changedInstanceIds).toEqual(["rover-controller", "rover-battery", "rover-sensor"]);
    expect(preview.removedInstanceIds).toEqual([
      "controller-1",
      "battery-1",
      "motor-1",
      "driver-1",
      "sensor-1",
    ]);
    expect(preview.document.groups).toEqual([
      expect.objectContaining({ name: "Electronics" }),
    ]);

    const applied = applyProposalToDocument(base, proposal);
    expect(applied.ok).toBe(true);
    expect(applied.document?.components.map((component) => component.id)).toEqual([
      "rover-controller",
      "rover-battery",
      "rover-sensor",
    ]);
    expect(applied.document?.name).toBe("Four-wheel rover");
    expect(applied.document?.description).toMatch(/four-wheel rover/i);
    expect(applied.document?.groups?.[0].name).toBe("Electronics");
    expect(JSON.stringify(base)).toBe(baseBefore);

    // A design revision conflict or a changed base design blocks application.
    const changedBase = makeDocument();
    changedBase.components = [
      instance("controller-1", "arduino-uno-r3"),
      instance("only-part", "hc-sr04"),
    ];
    const modify = normalizeStudioProposal(
      modifyDraft([
        {
          type: "remove-component",
          summary: "Remove the battery",
          instanceId: "battery-1",
        },
      ]),
      { context },
    );
    const conflict = applyProposalToDocument(changedBase, modify);
    expect(conflict.ok).toBe(false);
    expect(conflict.errors.join(" ")).toMatch(/not found/i);
    expect(changedBase.components.some((component) => component.id === "only-part")).toBe(true);
  });

  it("rejects invalid selections without partially mutating the result", () => {
    const base = makeDocument();
    const result = applyProposalOperations(
      base,
      [
        {
          id: "op-1",
          type: "move-component",
          summary: "Move battery",
          instanceId: "battery-1",
          position: { x: 0, y: 0, z: 0 },
          rotation: null,
        },
      ],
      { selectedOperationIds: [], strict: true },
    );
    expect(result.appliedOperationIds).toEqual([]);
    expect(result.skippedOperationIds).toEqual(["op-1"]);
    expect(result.document.components.find((component) => component.id === "battery-1")?.position).toEqual({
      x: 6,
      y: 0,
      z: 0,
    });
  });
});
