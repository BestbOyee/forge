import { describe, expect, it } from "vitest";
import type { EngineeringBlueprint, ProjectComponent, ProjectSubsystem } from "@/types/engineering";
import type { EngineeringProject, ProjectIdeaRequest } from "@/types/project";
import { CATALOG_COMPONENTS } from "@/lib/catalog/data";
import { createProjectComponentFromCatalog } from "@/lib/catalog/project-link";
import {
  addCatalogComponentToProject,
  applyBlueprintToProject,
  applyComponentAlternative,
  assignComponentToSubsystem,
  buildAssistantContext,
  computeProjectCompatibility,
  createProjectFromInterpretation,
  getComponentDependents,
  removeProjectComponent,
  rerunProjectCompatibility,
  restoreComponentHistory,
  selectCatalogComponentForProject,
} from "@/lib/projects/workflow";
import { LocalStorageProjectRepository } from "@/lib/storage/project-repository";
import { buildAssistantPrompt } from "@/lib/ai/prompts/engineering-assistant";
import { assistantProjectContextSchema } from "@/lib/validation/assistant";
import { validIdeaRequest, validInterpretation } from "./fixtures";

const NOW = "2026-12-28T10:00:00.000Z";
const LATER = "2026-12-28T11:00:00.000Z";
const LATER2 = "2026-12-28T12:00:00.000Z";
const LATER3 = "2026-12-28T13:00:00.000Z";

const request: ProjectIdeaRequest = {
  ...validIdeaRequest,
  budget: 200,
  availableTools: ["Multimeter", "Soldering iron", "Computer"],
  availableMaterials: ["Electrical tape"],
  availableSoftware: ["Arduino IDE"],
  availableTime: { hoursPerWeek: 5, weeks: 8, totalHours: 40 },
};

function linkedComponent(
  id: string,
  catalogId: string,
  subsystemId: string | null,
  purpose?: string,
): ProjectComponent {
  const catalog = CATALOG_COMPONENTS.find((component) => component.id === catalogId);
  if (!catalog) throw new Error(`Missing catalog fixture ${catalogId}`);
  return createProjectComponentFromCatalog({ id, catalog, subsystemId, purpose });
}

function makeBlueprint(components: ProjectComponent[]): EngineeringBlueprint {
  const subsystems: ProjectSubsystem[] = [
    {
      id: "power",
      name: "Power",
      purpose: "Supply safe power to every subsystem.",
      description: "Battery and power connections.",
      function: "Store and deliver electrical power.",
      componentIds: components.filter((c) => c.subsystemId === "power").map((c) => c.id),
      dependencies: [],
    },
    {
      id: "control",
      name: "Control",
      purpose: "Run the project logic and connect parts.",
      description: "Microcontroller and wiring.",
      function: "Read inputs and control outputs.",
      componentIds: components.filter((c) => c.subsystemId === "control").map((c) => c.id),
      dependencies: ["power"],
    },
    {
      id: "sensing",
      name: "Sensing",
      purpose: "Measure the environment.",
      description: "Sensor subsystem.",
      function: "Turn physical measurements into signals.",
      componentIds: components.filter((c) => c.subsystemId === "sensing").map((c) => c.id),
      dependencies: ["power", "control"],
    },
  ];
  return {
    objective: "Build a small battery-powered microcontroller project safely.",
    systemOverview: "A microcontroller, power source, wiring, and sensor form a small prototype.",
    subsystems,
    components,
    requiredTools: ["Multimeter", "Soldering iron"],
    requiredMaterials: ["Electrical tape"],
    requiredSoftware: ["Arduino IDE"],
    requiredSkills: ["Basic programming"],
    stages: [
      {
        id: "stage-1",
        title: "Assemble the prototype",
        description: "Connect the power source, controller, and wiring on a bench.",
        prerequisites: [],
        requiredComponents: components.map((component) => component.id),
        completionCriteria: ["The controller powers on and runs a blink test."],
        expectedResult: "A powered controller with safe connections.",
        estimatedDuration: "4 hours",
        estimatedDurationHours: 4,
        phase: "construction",
        status: "not-started",
      },
    ],
    estimatedDifficulty: "low",
    technicalRisks: [],
    testingObjectives: ["Confirm the supply voltage before connecting the controller."],
    safetyNotes: ["Check polarity before applying power."],
    safetyStatus: "standard",
    assumptions: [],
    unverifiedItems: [],
    estimatedTotalHours: 4,
  };
}

function makeBaseProject(components: ProjectComponent[]): EngineeringProject {
  const interpreted = createProjectFromInterpretation({
    id: "phase3-project",
    request,
    interpretation: validInterpretation,
    now: NOW,
  });
  return applyBlueprintToProject(interpreted, makeBlueprint(components), { now: NOW });
}

function starterComponents(): ProjectComponent[] {
  return [
    linkedComponent("bat", "lipo-3v7-2000mah", "power"),
    linkedComponent("uno", "arduino-uno-r3", "control"),
    linkedComponent("wires", "generic-jumper-wires", "control"),
  ];
}

describe("project compatibility integration", () => {
  it("runs compatibility when a blueprint is applied and feeds results into feasibility", () => {
    const project = makeBaseProject(starterComponents());
    expect(project.compatibility).not.toBeNull();
    expect(project.compatibility?.source).toBe("forge-deterministic-engine");
    expect(project.compatibility?.generatedAt).toBe(NOW);

    const supplyIssue = project.compatibility!.results.find((r) => r.id === "el-supply-uno");
    expect(supplyIssue?.status).toBe("incompatible");
    expect(project.compatibility!.summary.incompatible).toBeGreaterThan(0);

    // Feasibility recalculated deterministically and includes the compatibility assessment.
    expect(project.feasibility?.generatedAt).toBe(NOW);
    expect(project.feasibility?.compatibilityAssessment?.status).toBe("conflict");
    expect(project.feasibility?.overallAssessment.status).toBe("not-feasible");
    expect(project.feasibility?.overallAssessment.summary).toMatch(/incompatib/i);
    expect(project.feasibility?.compatibilityAssessment?.incompatibleIssues[0]).toContain(
      "Power supply",
    );
    expect(
      project.feasibility?.unresolvedRequirements.some(
        (item) => item.category === "technical" && item.severity === "critical" && /Compatibility conflict/.test(item.description),
      ),
    ).toBe(true);
    expect(project.feasibility?.identifiedRisks.join(" ")).toMatch(/Component incompatibility/);
    expect(project.feasibility?.recommendations.join(" ")).toMatch(/Resolve the known component incompatibility/);
    expect(project.feasibility?.technicalAssessment.notes.join(" ")).toMatch(/compatibility/i);
    expect(project.feasibility?.overallAssessment.assumptions.join(" ")).toMatch(
      /deterministic rules on structured catalog specifications/i,
    );
    expect(project.componentHistory).toEqual([]);
  });

  it("suggests catalog matches conservatively for unlinked blueprint components", () => {
    const linked = makeBaseProject(starterComponents());
    const unlinked = makeBaseProject([
      {
        id: "mystery",
        name: "Battery pack",
        category: "power",
        quantity: 1,
        purpose: "Power the project",
        subsystemId: "power",
        estimatedCost: null,
        specifications: [],
        compatibilityRequirements: [],
        verificationStatus: "unverified",
        catalogComponentId: null,
      },
    ]);
    expect(linked.title).toBe(unlinked.title);
    expect(unlinked.compatibility?.unmatchedComponents.map((item) => item.componentName)).toEqual([
      "Battery pack",
    ]);
    expect(unlinked.feasibility?.compatibilityAssessment?.status).toBe("unknown");
  });

  it("lets the student explicitly apply a supported alternative and restores it from history", () => {
    const project = makeBaseProject(starterComponents());
    const report = project.compatibility!;
    const issue = report.results.find((r) => r.id === "el-supply-uno")!;
    const addPsuAlternative = report.alternatives.find(
      (alt) =>
        alt.issueResultId === issue.id &&
        alt.actionable &&
        alt.operations.some(
          (op) => op.type === "add-component" && op.catalogComponentId === "adafruit-5v-2a-power-supply",
        ),
    );
    expect(addPsuAlternative).toBeDefined();
    expect(addPsuAlternative?.kind).toBe("modify-power-system");

    // Nothing changes until the student applies the alternative.
    expect(project.blueprint?.components.map((c) => c.id)).toEqual(["bat", "uno", "wires"]);

    const applied = applyComponentAlternative(project, addPsuAlternative!.id, LATER);
    expect(applied.blueprint?.components.map((c) => c.id)).toEqual([
      "bat",
      "uno",
      "wires",
      "cat-adafruit-5v-2a-power-supply",
    ]);
    const added = applied.blueprint!.components.find(
      (c) => c.id === "cat-adafruit-5v-2a-power-supply",
    )!;
    expect(added.catalogComponentId).toBe("adafruit-5v-2a-power-supply");
    expect(added.subsystemId).toBe("power");
    expect(added.estimatedCost).toBe(7.95);
    expect(applied.blueprint?.subsystems.find((s) => s.id === "power")?.componentIds).toContain(
      "cat-adafruit-5v-2a-power-supply",
    );
    expect(applied.blueprint?.stages[0].requiredComponents).toContain("uno");
    expect(applied.blueprint?.stages[0].requiredComponents).not.toContain(
      "cat-adafruit-5v-2a-power-supply",
    );

    // Compatibility and feasibility are recalculated for the new configuration.
    expect(applied.compatibility?.generatedAt).toBe(LATER);
    expect(applied.compatibility?.summary.incompatible).toBe(0);
    expect(applied.compatibility?.results.find((r) => r.id === "el-supply-uno")?.status).toMatch(
      /^compatible/,
    );
    expect(applied.feasibility?.generatedAt).toBe(LATER);
    expect(applied.feasibility?.compatibilityAssessment?.status).not.toBe("conflict");
    expect(applied.feasibility?.overallAssessment.status).not.toBe("not-feasible");
    expect(applied.feasibility?.budgetAssessment.knownEstimatedCost).toBe(7.95);

    // The previous configuration is preserved in history and the original project is not mutated.
    expect(applied.componentHistory).toHaveLength(1);
    const record = applied.componentHistory![0];
    expect(record.kind).toBe("apply-alternative");
    expect(record.alternativeId).toBe(addPsuAlternative!.id);
    expect(record.resolvedIssueIds).toEqual([issue.id]);
    expect((record.previousComponents as ProjectComponent[]).map((c) => c.id)).toEqual([
      "bat",
      "uno",
      "wires",
    ]);
    expect(project.compatibility?.summary.incompatible).toBeGreaterThan(0);
    expect(project.componentHistory).toEqual([]);

    // Restore the earlier component configuration.
    const restored = restoreComponentHistory(applied, record.id, LATER2);
    expect(restored.blueprint?.components.map((c) => c.id)).toEqual(["bat", "uno", "wires"]);
    expect(restored.compatibility?.results.find((r) => r.id === "el-supply-uno")?.status).toBe(
      "incompatible",
    );
    expect(restored.componentHistory).toHaveLength(2);
    expect(restored.componentHistory![1].kind).toBe("restore-history");
    expect(restored.feasibility?.generatedAt).toBe(LATER2);
    expect(restored.feasibility?.overallAssessment.status).toBe("not-feasible");

    // Applying an information-only recommendation is refused.
    const infoAlt = restored.compatibility!.alternatives.find((alt) => !alt.actionable);
    if (infoAlt) {
      expect(() => applyComponentAlternative(restored, infoAlt.id, LATER3)).toThrow(/information needed/i);
    }
    // Applying an unknown alternative id is refused with a clear message.
    expect(() => applyComponentAlternative(restored, "alt-missing", LATER3)).toThrow(/no longer available/i);
    expect(restored.blueprint?.components.map((c) => c.id)).toEqual(["bat", "uno", "wires"]);
  });

  it("replaces a component via a supported alternative while keeping its id, subsystem, and stage reference", () => {
    const project = makeBaseProject(starterComponents());
    const report = project.compatibility!;
    const replaceUno = report.alternatives.find(
      (alt) =>
        alt.issueResultId === "el-supply-uno" &&
        alt.actionable &&
        alt.operations.some(
          (op) =>
            op.type === "replace-component" &&
            op.componentId === "uno" &&
            op.catalogComponentId === "raspberry-pi-pico",
        ),
    );
    expect(replaceUno).toBeDefined();
    const replaced = applyComponentAlternative(project, replaceUno!.id, LATER);
    const uno = replaced.blueprint!.components.find((c) => c.id === "uno")!;
    expect(uno.catalogComponentId).toBe("raspberry-pi-pico");
    expect(uno.name).toBe("Raspberry Pi Pico");
    expect(uno.subsystemId).toBe("control");
    expect(replaced.blueprint?.stages[0].requiredComponents).toContain("uno");
    expect(replaced.compatibility?.summary.incompatible).toBe(0);
    expect(replaced.feasibility?.compatibilityAssessment?.status).not.toBe("conflict");
    expect(replaced.componentHistory?.[0].kind).toBe("apply-alternative");
  });

  it("links an existing unlinked project component to a catalog part explicitly", () => {
    const project = makeBaseProject([
      linkedComponent("bat", "lipo-3v7-2000mah", "power"),
      {
        id: "mcu",
        name: "Microcontroller board",
        category: "electronics",
        quantity: 1,
        purpose: "Run the control code.",
        subsystemId: "control",
        estimatedCost: 20,
        specifications: ["5 V board"],
        compatibilityRequirements: ["5 V supply"],
        verificationStatus: "ai-estimated",
        catalogComponentId: null,
      },
      linkedComponent("wires", "generic-jumper-wires", "control"),
    ]);
    expect(project.compatibility?.unmatchedComponents.map((c) => c.componentId)).toEqual(["mcu"]);
    expect(project.compatibility?.results.some((r) => r.id === "catalog-data-mcu")).toBe(true);

    const linked = selectCatalogComponentForProject(project, "mcu", "arduino-uno-r3", LATER);
    const mcu = linked.blueprint!.components.find((c) => c.id === "mcu")!;
    expect(mcu.catalogComponentId).toBe("arduino-uno-r3");
    expect(mcu.name).toBe("Arduino Uno Rev3");
    expect(mcu.subsystemId).toBe("control");
    expect(mcu.quantity).toBe(1);
    expect(linked.compatibility?.unmatchedComponents).toEqual([]);
    expect(linked.compatibility?.results.find((r) => r.id === "el-supply-mcu")?.status).toBe(
      "incompatible",
    );
    expect(linked.componentHistory?.[0].kind).toBe("select-catalog-component");
    expect(linked.componentHistory?.[0].summary).toContain("Linked");
    expect(() => selectCatalogComponentForProject(project, "missing", "arduino-uno-r3")).toThrow(
      /not found/i,
    );
    expect(() => selectCatalogComponentForProject(project, "mcu", "not-a-part")).toThrow(/not found/i);
  });

  it("adds catalog components to a subsystem and assigns existing components", () => {
    const project = makeBaseProject(starterComponents());
    const added = addCatalogComponentToProject(project, "adafruit-5v-2a-power-supply", {
      subsystemId: "power",
      now: LATER,
    });
    const addedComponent = added.blueprint!.components.find(
      (c) => c.catalogComponentId === "adafruit-5v-2a-power-supply",
    )!;
    expect(addedComponent.id).toBe("cat-adafruit-5v-2a-power-supply");
    expect(addedComponent.subsystemId).toBe("power");
    expect(added.blueprint?.subsystems.find((s) => s.id === "power")?.componentIds).toContain(
      addedComponent.id,
    );
    expect(added.compatibility?.results.find((r) => r.id === "el-supply-uno")?.status).toBe(
      "compatible",
    );
    expect(added.feasibility?.budgetAssessment.knownEstimatedCost).toBe(7.95);
    expect(added.componentHistory?.[0].kind).toBe("add-component");

    const assigned = assignComponentToSubsystem(added, "wires", "sensing", LATER2);
    expect(assigned.blueprint!.components.find((c) => c.id === "wires")?.subsystemId).toBe(
      "sensing",
    );
    expect(assigned.blueprint?.subsystems.find((s) => s.id === "control")?.componentIds).not.toContain(
      "wires",
    );
    expect(assigned.blueprint?.subsystems.find((s) => s.id === "sensing")?.componentIds).toContain(
      "wires",
    );
    expect(assigned.componentHistory?.[1].kind).toBe("assign-subsystem");

    const unassigned = assignComponentToSubsystem(assigned, "wires", null, LATER3);
    expect(unassigned.blueprint!.components.find((c) => c.id === "wires")?.subsystemId).toBeNull();
    expect(unassigned.blueprint?.subsystems.some((s) => s.componentIds?.includes("wires"))).toBe(
      false,
    );

    expect(() =>
      addCatalogComponentToProject(project, "adafruit-5v-2a-power-supply", { subsystemId: "missing" }),
    ).toThrow(/subsystem was not found/i);
    expect(() => addCatalogComponentToProject(project, "not-a-part")).toThrow(/not found/i);
  });

  it("warns before removing components that others depend on and cleans references when forced", () => {
    const project = makeBaseProject(starterComponents());
    const powerDependents = getComponentDependents(project, "bat");
    expect(powerDependents.componentIds).toEqual(expect.arrayContaining(["uno"]));
    expect(powerDependents.reasons.join(" ")).toMatch(/only power source or regulator/);
    expect(powerDependents.reasons.join(" ")).toMatch(/stage/i);

    const wiresDependents = getComponentDependents(project, "wires");
    expect(wiresDependents.componentIds).toContain("uno");
    expect(wiresDependents.reasons.join(" ")).toMatch(/supporting component/);

    // Refused without force: the project is unchanged.
    const refused = removeProjectComponent(project, "bat");
    expect(refused).toBe(project);
    expect(refused.componentHistory).toEqual([]);

    // Force removes the component, cleans subsystem/stage references, and recalculates.
    const removed = removeProjectComponent(project, "bat", { force: true, now: LATER });
    expect(removed.blueprint?.components.map((c) => c.id)).toEqual(["uno", "wires"]);
    expect(removed.blueprint?.subsystems.find((s) => s.id === "power")?.componentIds).toEqual([]);
    expect(removed.blueprint?.stages[0].requiredComponents).toEqual(["uno", "wires"]);
    // With no power source left, the supply check becomes Unknown (never compatible).
    const supplyAfterRemoval = removed.compatibility?.results.find((r) => r.id === "el-supply-uno");
    expect(supplyAfterRemoval?.status).toBe("unknown");
    expect(supplyAfterRemoval?.summary).toMatch(/no power source/i);
    expect(removed.compatibility?.results.some((r) => r.status === "compatible" && r.id === "el-supply-uno")).toBe(false);
    expect(removed.feasibility?.generatedAt).toBe(LATER);
    expect(removed.componentHistory?.[0].kind).toBe("remove-component");
    expect(removed.componentHistory?.[0].summary).toMatch(/forced removal/i);

    // Restoring puts the battery back in its subsystem.
    const restored = restoreComponentHistory(removed, removed.componentHistory![0].id, LATER2);
    expect(restored.blueprint?.components.map((c) => c.id)).toEqual(["bat", "uno", "wires"]);
    expect(restored.blueprint?.subsystems.find((s) => s.id === "power")?.componentIds).toContain(
      "bat",
    );

    // Removing a component with no dependents works without force.
    const extra = addCatalogComponentToProject(project, "bme280", {
      subsystemId: "sensing",
      now: LATER,
    });
    const sensorDependents = getComponentDependents(extra, "cat-bme280");
    expect(sensorDependents.reasons.join(" ")).not.toMatch(/only power source/);
    const removedExtra = removeProjectComponent(extra, "cat-bme280", { now: LATER2 });
    expect(removedExtra).not.toBe(extra);
    expect(removedExtra.blueprint?.components.some((c) => c.id === "cat-bme280")).toBe(false);
  });

  it("re-runs compatibility checks without changing selections or history", () => {
    const project = makeBaseProject(starterComponents());
    const rerun = rerunProjectCompatibility(project, LATER);
    expect(rerun.compatibility?.generatedAt).toBe(LATER);
    expect(rerun.feasibility?.generatedAt).toBe(LATER);
    expect(rerun.blueprint).toEqual(project.blueprint);
    expect(rerun.componentHistory).toEqual([]);
    expect(rerun.compatibility?.summary).toEqual(project.compatibility?.summary);
    expect(computeProjectCompatibility(project, LATER)?.generatedAt).toBe(LATER);
  });

  it("persists compatibility results and component history in browser localStorage", async () => {
    const project = makeBaseProject(starterComponents());
    const report = project.compatibility!;
    const alt = report.alternatives.find(
      (candidate) =>
        candidate.actionable &&
        candidate.operations.some(
          (op) => op.type === "add-component" && op.catalogComponentId === "adafruit-5v-2a-power-supply",
        ),
    )!;
    const updated = applyComponentAlternative(project, alt.id, LATER);
    const repository = new LocalStorageProjectRepository("forge.test.phase3");
    window.localStorage.removeItem("forge.test.phase3");
    await repository.save(updated);
    const loaded = await repository.get(updated.id);
    expect(loaded).not.toBeNull();
    expect(loaded?.compatibility?.summary).toEqual(updated.compatibility?.summary);
    expect(loaded?.compatibility?.results.length).toBe(updated.compatibility?.results.length);
    expect(loaded?.componentHistory).toEqual(updated.componentHistory);
    expect(loaded?.feasibility?.compatibilityAssessment?.status).toBe(
      updated.feasibility?.compatibilityAssessment?.status,
    );
    // Old projects without Phase 3 fields remain readable.
    const legacy = { ...updated } as Partial<EngineeringProject>;
    delete legacy.compatibility;
    delete legacy.componentHistory;
    await repository.save(legacy as EngineeringProject);
    const legacyLoaded = await repository.get(updated.id);
    expect(legacyLoaded?.compatibility).toBeUndefined();
    window.localStorage.removeItem("forge.test.phase3");
  });
});

describe("assistant compatibility context", () => {
  it("sends deterministic compatibility results to the assistant and validates the context", () => {
    const project = makeBaseProject(starterComponents());
    const context = buildAssistantContext(project);
    expect(assistantProjectContextSchema.safeParse(context).success).toBe(true);
    expect(context.compatibility?.status).toBe("conflict");
    expect(context.compatibility?.summary.incompatible).toBeGreaterThan(0);
    const supply = context.compatibility?.results.find((result) => result.id === "el-supply-uno");
    expect(supply?.status).toBe("incompatible");
    expect(supply?.components).toEqual(
      expect.arrayContaining([expect.stringContaining("Arduino Uno"), expect.stringContaining("battery")]),
    );
    expect(context.compatibility?.results.length).toBe(project.compatibility?.results.length);
    expect(context.compatibility?.alternatives.length).toBeGreaterThan(0);
    expect(context.compatibility?.unmatchedComponentNames).toEqual([]);

    const prompt = buildAssistantPrompt({
      message: "Why is my battery not compatible with the Arduino?",
      history: [],
      projectContext: context,
    });
    expect(prompt.systemInstruction).toMatch(/compatibility is authoritative/i);
    expect(prompt.systemInstruction).toMatch(/never override/i);
    expect(prompt.systemInstruction).toMatch(/never present Unknown as compatible/i);
    expect(prompt.systemInstruction).toMatch(/Do not invent component specifications/i);
    expect(prompt.userPrompt).toContain('"compatibility"');
    expect(prompt.userPrompt).toContain("el-supply-uno");
    expect(prompt.userPrompt).toContain("incompatible");
    expect(prompt.userPrompt).not.toContain("GEMINI_API_KEY");
    const serialized = prompt.userPrompt;
    expect(serialized).not.toMatch(/AIza[0-9A-Za-z_-]{20,}/);
  });

  it("keeps unknown compatibility unknown in the assistant context", () => {
    const project = makeBaseProject([
      {
        id: "mystery",
        name: "Custom controller",
        category: "electronics",
        quantity: 1,
        purpose: "Control the project",
        subsystemId: "control",
        estimatedCost: null,
        specifications: [],
        compatibilityRequirements: [],
        verificationStatus: "unverified",
        catalogComponentId: null,
      },
    ]);
    const context = buildAssistantContext(project);
    expect(assistantProjectContextSchema.safeParse(context).success).toBe(true);
    expect(context.compatibility?.status).toBe("unknown");
    expect(context.compatibility?.unmatchedComponentNames).toEqual(["Custom controller"]);
    expect(
      context.compatibility?.results.every(
        (result) => result.status === "unknown" || result.status === "compatible-with-conditions",
      ),
    ).toBe(true);
    expect(context.compatibility?.results.some((result) => result.status === "compatible")).toBe(
      false,
    );
    const prompt = buildAssistantPrompt({
      message: "Is my custom controller compatible?",
      history: [],
      projectContext: context,
    });
    expect(prompt.userPrompt).toContain("Custom controller");
    expect(prompt.userPrompt).not.toMatch(/"status": "compatible"/);
  });

  it("rejects malformed compatibility context before it reaches the assistant", () => {
    const project = makeBaseProject(starterComponents());
    const context = buildAssistantContext(project);
    const malformed = JSON.parse(JSON.stringify(context));
    malformed.compatibility.status = "compatible";
    expect(assistantProjectContextSchema.safeParse(malformed).success).toBe(false);
    const badResult = JSON.parse(JSON.stringify(context));
    badResult.compatibility.results[0].status = "verified";
    expect(assistantProjectContextSchema.safeParse(badResult).success).toBe(false);
  });

  it("includes recent component changes in the assistant context", () => {
    const project = makeBaseProject(starterComponents());
    const added = addCatalogComponentToProject(project, "adafruit-5v-2a-power-supply", {
      subsystemId: "power",
      now: LATER,
    });
    const context = buildAssistantContext(added);
    expect(assistantProjectContextSchema.safeParse(context).success).toBe(true);
    expect(context.compatibility?.recentChanges.length).toBe(1);
    expect(context.compatibility?.recentChanges[0].summary).toContain("Added");
  });
});
