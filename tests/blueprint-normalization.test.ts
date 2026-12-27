import { describe, expect, it } from "vitest";
import { normalizeBlueprintDraft } from "@/lib/engineering/components/normalize";
import { validateBlueprintIntegrity } from "@/lib/engineering/validation/blueprint";
import {
  assertStageStarted,
} from "./helpers";
import { validBlueprintDraft } from "./fixtures";

describe("normalizeBlueprintDraft", () => {
  it("normalizes a valid draft into a clean blueprint", () => {
    const blueprint = normalizeBlueprintDraft(validBlueprintDraft);
    expect(blueprint.components.map((component) => component.id)).toEqual([
      "comp-sensor",
      "comp-mcu",
      "comp-wires",
    ]);
    expect(blueprint.stages.every((stage) => stage.status === "not-started")).toBe(true);
    expect(blueprint.requiredMaterials).toEqual(["Electrical tape"]);
    expect(blueprint.estimatedTotalHours).toBe(7.5);
    expect(blueprint.assumptions.some((item) => item.toLowerCase().includes("ai preliminary"))).toBe(
      true,
    );
    expect(blueprint.unverifiedItems.some((item) => item.includes("unverified AI estimates"))).toBe(
      true,
    );
    expect(validateBlueprintIntegrity(blueprint)).toEqual([]);
  });

  it("makes duplicate and invalid IDs unique", () => {
    const draft = structuredClone(validBlueprintDraft);
    draft.subsystems[1].id = draft.subsystems[0].id;
    draft.components[1].id = draft.components[0].id;
    draft.components[2].id = "!!!";
    draft.stages[1].id = draft.stages[0].id;

    const blueprint = normalizeBlueprintDraft(draft);
    expect(new Set(blueprint.subsystems.map((s) => s.id)).size).toBe(2);
    expect(new Set(blueprint.components.map((c) => c.id)).size).toBe(3);
    expect(new Set(blueprint.stages.map((s) => s.id)).size).toBe(2);
    expect(blueprint.components[2].id).toMatch(/^comp/);
    expect(validateBlueprintIntegrity(blueprint)).toEqual([]);
  });

  it("resolves subsystem dependencies by id or name and drops unknown/self references", () => {
    const draft = structuredClone(validBlueprintDraft);
    draft.subsystems[1].dependencies = ["sub-sensing", "Sub-Sensing", "feedback", "ghost-system"];
    const blueprint = normalizeBlueprintDraft(draft);
    expect(blueprint.subsystems[1].dependencies).toEqual(["sub-sensing"]);
  });

  it("merges duplicate component names, adding quantities and keeping the higher estimate", () => {
    const draft = structuredClone(validBlueprintDraft);
    draft.components.push({
      id: "comp-sensor-2",
      name: "  ultrasonic   DISTANCE sensor ",
      category: "sensors",
      quantity: 2,
      purpose: "A spare sensor for testing.",
      estimatedCost: 6,
      specifications: ["Water resistant"],
      compatibilityRequirements: ["3.3 V or 5 V supply"],
      verificationStatus: "ai-estimated",
    });

    const blueprint = normalizeBlueprintDraft(draft);
    expect(blueprint.components).toHaveLength(3);
    const sensor = blueprint.components.find((c) => c.id === "comp-sensor")!;
    expect(sensor.quantity).toBe(3);
    expect(sensor.estimatedCost).toBe(6); // conservative: higher unit estimate kept
    expect(sensor.specifications).toContain("Water resistant");
    expect(sensor.compatibilityRequirements).toContain("3.3 V or 5 V supply");
    expect(blueprint.components.some((c) => c.id === "comp-sensor-2")).toBe(false);
  });

  it("resolves stage requiredComponents by id or name and drops unknown references", () => {
    const draft = structuredClone(validBlueprintDraft);
    draft.stages[1].requiredComponents = [
      "Microcontroller board",
      "comp-wires",
      "Nonexistent widget",
      "comp-mcu",
    ];
    const blueprint = normalizeBlueprintDraft(draft);
    const stage = blueprint.stages[1];
    expect(stage.requiredComponents).toEqual(["comp-mcu", "comp-wires"]);
    expect(validateBlueprintIntegrity(blueprint)).toEqual([]);
  });

  it("converts invalid costs and durations to explicit unknown values", () => {
    const draft = structuredClone(validBlueprintDraft);
    draft.components[0].estimatedCost = -12;
    draft.components[1].estimatedCost = Number.NaN;
    draft.stages[0].estimatedDurationHours = -3;
    draft.stages[1].estimatedDurationHours = null;
    draft.stages[0].estimatedDuration = "";

    const blueprint = normalizeBlueprintDraft(draft);
    expect(blueprint.components[0].estimatedCost).toBeNull();
    expect(blueprint.components[0].verificationStatus).toBe("unverified");
    expect(blueprint.components[1].estimatedCost).toBeNull();
    expect(blueprint.components[2].estimatedCost).toBeNull();
    expect(blueprint.stages[0].estimatedDurationHours).toBeNull();
    expect(blueprint.stages[0].estimatedDuration).toBe("Not estimated");
    expect(blueprint.estimatedTotalHours).toBeNull();
  });

  it("uses a computed label when estimatedDuration is missing but hours are known", () => {
    const draft = structuredClone(validBlueprintDraft);
    draft.stages[0].estimatedDuration = "";
    const blueprint = normalizeBlueprintDraft(draft);
    expect(blueprint.stages[0].estimatedDuration).toBe("About 2.5 hours");
  });

  it("derives verificationStatus from cost availability", () => {
    const draft = structuredClone(validBlueprintDraft);
    draft.components[0].verificationStatus = "unverified"; // claims no estimate, but has a cost
    const blueprint = normalizeBlueprintDraft(draft);
    expect(blueprint.components[0].verificationStatus).toBe("ai-estimated");
    expect(blueprint.components[2].verificationStatus).toBe("unverified");
  });

  it("does not duplicate the standard disclaimers", () => {
    const draft = structuredClone(validBlueprintDraft);
    const first = normalizeBlueprintDraft(draft);
    const second = normalizeBlueprintDraft({
      ...draft,
      assumptions: [...draft.assumptions, ...first.assumptions],
      unverifiedItems: [...draft.unverifiedItems, ...first.unverifiedItems],
    });
    expect(second.assumptions.filter((a) => a.toLowerCase().includes("ai preliminary"))).toHaveLength(
      1,
    );
    expect(second.unverifiedItems.filter((u) => u.includes("unverified AI estimates"))).toHaveLength(
      1,
    );
  });

  it("starts every stage as not started", () => {
    const blueprint = normalizeBlueprintDraft(structuredClone(validBlueprintDraft));
    for (const stage of blueprint.stages) {
      assertStageStarted(stage.status);
    }
  });
});

describe("validateBlueprintIntegrity", () => {
  it("reports duplicate IDs and broken references", () => {
    const blueprint = normalizeBlueprintDraft(validBlueprintDraft);
    const broken = structuredClone(blueprint);
    broken.subsystems[1].id = broken.subsystems[0].id;
    broken.subsystems[1].dependencies = ["missing-subsystem"];
    broken.stages[0].requiredComponents = ["missing-component"];
    broken.components[0].quantity = 0;
    broken.components[0].estimatedCost = -1;

    const issues = validateBlueprintIntegrity(broken);
    const codes = issues.map((issue) => issue.code);
    expect(codes).toContain("DUPLICATE_ID");
    expect(codes).toContain("BROKEN_REFERENCE");
    expect(codes).toContain("INVALID_QUANTITY");
    expect(codes).toContain("INVALID_COST");
  });
});
