import { describe, expect, it } from "vitest";
import type { FeasibilityInput, ProjectComponent } from "@/types/engineering";
import {
  calculateLineTotal,
  calculateRemainingBudget,
  summarizeComponentCosts,
} from "@/lib/engineering/calculations/money";
import { computeTotalHours, summarizeStageHours } from "@/lib/engineering/calculations/time";
import { findMissingResources, resourceMatches } from "@/lib/engineering/components/matching";
import { evaluateFeasibility } from "@/lib/engineering/feasibility/evaluate";
import { runFeasibilityScenario } from "@/lib/engineering/feasibility/scenario";

const NOW = "2026-12-27T12:00:00.000Z";

function component(overrides: Partial<ProjectComponent> = {}): ProjectComponent {
  return {
    id: "comp-1",
    name: "Ultrasonic distance sensor",
    category: "sensors",
    quantity: 1,
    purpose: "Measure distance to an obstacle.",
    estimatedCost: 4,
    specifications: [],
    compatibilityRequirements: [],
    verificationStatus: "ai-estimated",
    ...overrides,
  };
}

function input(overrides: Partial<FeasibilityInput> = {}): FeasibilityInput {
  return {
    components: [component()],
    availableBudget: 50,
    requiredTools: ["Multimeter"],
    availableTools: ["Multimeter"],
    requiredMaterials: ["Electrical tape"],
    availableMaterials: ["Electrical tape"],
    availableTimeHours: 10,
    estimatedDurationHours: 6,
    stagesWithoutTimeEstimate: 0,
    technicalRisks: [],
    generatedAt: NOW,
    ...overrides,
  };
}

describe("cost calculations", () => {
  it("calculates a line total from unit cost and quantity", () => {
    expect(calculateLineTotal({ quantity: 3, estimatedCost: 12.5 })).toBe(37.5);
    expect(calculateLineTotal({ quantity: 2, estimatedCost: 0.1 })).toBe(0.2);
  });

  it("returns null for unknown or invalid costs and quantities", () => {
    expect(calculateLineTotal({ quantity: 2, estimatedCost: null })).toBeNull();
    expect(calculateLineTotal({ quantity: 2, estimatedCost: -1 })).toBeNull();
    expect(calculateLineTotal({ quantity: 0, estimatedCost: 5 })).toBeNull();
    expect(calculateLineTotal({ quantity: 2, estimatedCost: Number.NaN })).toBeNull();
  });

  it("sums known costs and reports unknown-cost components explicitly", () => {
    const summary = summarizeComponentCosts([
      component({ id: "a", name: "Sensor", quantity: 2, estimatedCost: 4.25 }),
      component({ id: "b", name: "Cable", quantity: 1, estimatedCost: null }),
      component({ id: "c", name: "Battery", quantity: 3, estimatedCost: 1.1 }),
    ]);

    expect(summary.knownTotal).toBe(11.8);
    expect(summary.unknownCostComponents).toEqual(["Cable"]);
    expect(summary.itemCount).toBe(3);
    expect(summary.lineItems[0]).toMatchObject({ name: "Sensor", unitCost: 4.25, lineTotal: 8.5 });
    expect(summary.lineItems[1]).toMatchObject({ name: "Cable", unitCost: null, lineTotal: null });
  });

  it("computes remaining budget and overrun without negative overrun", () => {
    expect(calculateRemainingBudget(50, 30)).toEqual({ remainingBudget: 20, overrunAmount: 0 });
    expect(calculateRemainingBudget(20, 30)).toEqual({ remainingBudget: -10, overrunAmount: 10 });
    expect(calculateRemainingBudget(null, 30)).toEqual({ remainingBudget: null, overrunAmount: 0 });
  });
});

describe("time calculations", () => {
  it("computes total hours from hours per week and weeks", () => {
    expect(computeTotalHours(4, 3)).toBe(12);
    expect(computeTotalHours(1.25, 3)).toBe(3.8);
    expect(computeTotalHours(null, 3)).toBeNull();
    expect(computeTotalHours(0, 3)).toBeNull();
  });

  it("sums known stage hours and counts stages without estimates", () => {
    const summary = summarizeStageHours([
      { estimatedDurationHours: 2 },
      { estimatedDurationHours: null },
      { estimatedDurationHours: 1.5 },
    ]);
    expect(summary.estimatedDurationHours).toBe(3.5);
    expect(summary.stagesWithoutEstimate).toBe(1);

    expect(summarizeStageHours([{ estimatedDurationHours: null }])).toEqual({
      estimatedDurationHours: null,
      stagesWithoutEstimate: 1,
    });
  });
});

describe("resource matching", () => {
  it("matches names case-insensitively and ignores punctuation", () => {
    expect(resourceMatches("Multimeter", "digital multimeter")).toBe(true);
    expect(resourceMatches("Hot-glue gun", "hot glue gun")).toBe(true);
    expect(resourceMatches("9V battery", "9V battery (rechargeable)")).toBe(true);
    expect(resourceMatches("Soldering iron", "Multimeter")).toBe(false);
  });

  it("does not treat a shorter available name as covering a more specific requirement", () => {
    expect(resourceMatches("Temperature-controlled soldering iron", "Soldering iron")).toBe(false);
  });

  it("finds missing tools and materials deterministically", () => {
    const missing = findMissingResources(
      ["Multimeter", "Soldering iron", "3D printer", "soldering iron"],
      ["Digital multimeter (auto-ranging)", "3D Printer"],
    );
    expect(missing).toEqual(["Soldering iron"]);
  });
});

describe("evaluateFeasibility", () => {
  it("marks a plan feasible on paper when budget, time, and resources fit", () => {
    const report = evaluateFeasibility(input());
    expect(report.source).toBe("forge-deterministic-engine");
    expect(report.generatedAt).toBe(NOW);
    expect(report.budgetAssessment.status).toBe("within-budget");
    expect(report.budgetAssessment.knownEstimatedCost).toBe(4);
    expect(report.budgetAssessment.remainingBudget).toBe(46);
    expect(report.resourceAssessment.status).toBe("all-available");
    expect(report.timeAssessment.status).toBe("sufficient");
    expect(report.timeAssessment.marginHours).toBe(4);
    // Technical data is never verified by the AI in Phase 1.
    expect(report.technicalAssessment.status).toBe("unverified");
    expect(report.overallAssessment.status).toBe("feasible");
    expect(report.overallAssessment.assumptions.length).toBeGreaterThan(3);
  });

  it("detects a budget overrun and returns not-feasible", () => {
    const report = evaluateFeasibility(
      input({
        components: [component({ quantity: 4, estimatedCost: 12.5 })],
        availableBudget: 30,
      }),
    );
    expect(report.budgetAssessment.status).toBe("over-budget");
    expect(report.budgetAssessment.knownEstimatedCost).toBe(50);
    expect(report.budgetAssessment.remainingBudget).toBe(-20);
    expect(report.budgetAssessment.overrunAmount).toBe(20);
    expect(report.overallAssessment.status).toBe("not-feasible");
    expect(report.recommendations.join(" ")).toContain("$20");
    expect(report.identifiedRisks.join(" ")).toContain("Budget overrun");
  });

  it("reports unknown cost components instead of inventing costs", () => {
    const report = evaluateFeasibility(
      input({
        components: [
          component({ id: "a", name: "Sensor", quantity: 1, estimatedCost: 4 }),
          component({ id: "b", name: "Custom bracket", quantity: 1, estimatedCost: null }),
        ],
        availableBudget: 50,
      }),
    );
    expect(report.budgetAssessment.status).toBe("unknown");
    expect(report.budgetAssessment.knownEstimatedCost).toBe(4);
    expect(report.budgetAssessment.remainingBudget).toBe(46);
    expect(report.budgetAssessment.unknownCostComponents).toEqual(["Custom bracket"]);
    expect(report.overallAssessment.status).toBe("feasible-with-caveats");
    expect(
      report.unresolvedRequirements.some(
        (item) => item.category === "budget" && item.description.includes("Custom bracket"),
      ),
    ).toBe(true);
    expect(report.unresolvedQuestions.join(" ")).toContain("Custom bracket");
  });

  it("returns unknown budget status when no budget was provided", () => {
    const report = evaluateFeasibility(input({ availableBudget: null }));
    expect(report.budgetAssessment.status).toBe("unknown");
    expect(report.budgetAssessment.remainingBudget).toBeNull();
    expect(report.overallAssessment.status).toBe("feasible-with-caveats");
  });

  it("detects missing tools and missing materials", () => {
    const report = evaluateFeasibility(
      input({
        requiredTools: ["Multimeter", "Soldering iron", "Hot glue gun"],
        availableTools: ["Multimeter"],
        requiredMaterials: ["Electrical tape", "Cardboard", "Wooden dowels"],
        availableMaterials: ["Electrical tape", "cardboard sheet"],
      }),
    );
    expect(report.resourceAssessment.status).toBe("missing-resources");
    expect(report.resourceAssessment.missingTools).toEqual(["Soldering iron", "Hot glue gun"]);
    expect(report.resourceAssessment.missingMaterials).toEqual(["Wooden dowels"]);
    expect(report.identifiedRisks.join(" ")).toContain("Soldering iron");
    expect(report.unresolvedRequirements.filter((item) => item.category === "tools")).toHaveLength(2);
    expect(
      report.unresolvedRequirements.filter((item) => item.category === "materials"),
    ).toHaveLength(1);
    expect(report.overallAssessment.status).toBe("feasible-with-caveats");
  });

  it("marks the time check insufficient when the known estimate is longer than available time", () => {
    const report = evaluateFeasibility(
      input({ availableTimeHours: 10, estimatedDurationHours: 13.5 }),
    );
    expect(report.timeAssessment.status).toBe("insufficient");
    expect(report.timeAssessment.marginHours).toBe(-3.5);
    expect(report.overallAssessment.status).toBe("not-feasible");
    expect(report.identifiedRisks.join(" ")).toContain("Time shortfall");
  });

  it("marks time unknown when a stage has no estimate, but keeps known fit", () => {
    const report = evaluateFeasibility(
      input({ availableTimeHours: 10, estimatedDurationHours: 6, stagesWithoutTimeEstimate: 2 }),
    );
    expect(report.timeAssessment.status).toBe("unknown");
    expect(report.timeAssessment.stagesWithoutEstimates).toBe(2);
    expect(report.timeAssessment.marginHours).toBe(4);
    expect(report.unresolvedRequirements.some((item) => item.category === "time")).toBe(true);
  });

  it("marks time unknown when availability is missing", () => {
    const report = evaluateFeasibility(input({ availableTimeHours: null }));
    expect(report.timeAssessment.status).toBe("unknown");
    expect(report.timeAssessment.marginHours).toBeNull();
  });

  it("returns an unknown overall status when there is no information at all", () => {
    const report = evaluateFeasibility({
      components: [],
      availableBudget: null,
      requiredTools: [],
      availableTools: [],
      requiredMaterials: [],
      availableMaterials: [],
      availableTimeHours: null,
      estimatedDurationHours: null,
      stagesWithoutTimeEstimate: 0,
      technicalRisks: [],
      generatedAt: NOW,
    });
    expect(report.overallAssessment.status).toBe("unknown");
    expect(report.budgetAssessment.status).toBe("unknown");
    expect(report.resourceAssessment.status).toBe("unknown");
    expect(report.timeAssessment.status).toBe("unknown");
    expect(report.technicalAssessment.status).toBe("unverified");
  });

  it("counts compatibility requirements as unresolved technical checks", () => {
    const report = evaluateFeasibility(
      input({
        components: [
          component({
            id: "a",
            name: "Sensor",
            compatibilityRequirements: ["3.3 V logic", "5 V supply"],
            verificationStatus: "ai-estimated",
          }),
          component({ id: "b", name: "Buzzer", estimatedCost: 2, verificationStatus: "unverified" }),
        ],
      }),
    );
    expect(report.technicalAssessment.totalComponents).toBe(2);
    expect(report.technicalAssessment.verifiedComponents).toBe(0);
    expect(report.technicalAssessment.componentsWithCompatibilityChecks).toBe(1);
    expect(report.technicalAssessment.status).toBe("unverified");
    const techItems = report.unresolvedRequirements.filter(
      (item) => item.category === "technical",
    );
    expect(techItems.some((item) => item.description.includes("3.3 V logic"))).toBe(true);
    expect(techItems.some((item) => item.description.includes("AI preliminary"))).toBe(true);
  });

  it("includes AI-identified risks, clearly labelled, alongside computed risks", () => {
    const report = evaluateFeasibility(
      input({
        technicalRisks: [
          {
            title: "Sensor noise",
            description: "Echo readings may be noisy near soft surfaces.",
            severity: "medium",
            mitigation: "Take several readings and use a median.",
          },
        ],
      }),
    );
    expect(report.identifiedRisks[0]).toContain("AI-identified risk: Sensor noise");
  });

  it("is deterministic for the same input and timestamp", () => {
    const first = evaluateFeasibility(input());
    const second = evaluateFeasibility(input());
    expect(second).toEqual(first);
  });
});

describe("runFeasibilityScenario", () => {
  const base = input({
    components: [
      component({ id: "comp-1", name: "Sensor", quantity: 1, estimatedCost: 40 }),
      component({ id: "comp-2", name: "Display", quantity: 1, estimatedCost: 20 }),
    ],
    availableBudget: 50,
    availableTools: ["Multimeter"],
    requiredTools: ["Multimeter", "Soldering iron"],
    availableMaterials: [],
    requiredMaterials: [],
    availableTimeHours: 10,
    estimatedDurationHours: 6,
  });

  it("tests a lower budget without changing the original input", () => {
    const report = runFeasibilityScenario(base, { availableBudget: 30 }, NOW);
    expect(report.budgetAssessment.availableBudget).toBe(30);
    expect(report.budgetAssessment.overrunAmount).toBe(30);
    expect(report.budgetAssessment.status).toBe("over-budget");
    expect(base.availableBudget).toBe(50);
  });

  it("excludes components by name for a what-if scenario", () => {
    const report = runFeasibilityScenario(base, { excludeComponentNames: ["Display"] }, NOW);
    expect(report.budgetAssessment.knownEstimatedCost).toBe(40);
    expect(report.budgetAssessment.status).toBe("within-budget");
    expect(report.overallAssessment.status).toBe("feasible-with-caveats"); // missing soldering iron
  });

  it("adds borrowed tools to the available list", () => {
    const report = runFeasibilityScenario(
      base,
      { additionalAvailableTools: ["Soldering iron"] },
      NOW,
    );
    expect(report.resourceAssessment.missingTools).toEqual([]);
    expect(report.resourceAssessment.status).toBe("all-available");
  });

  it("ignores invalid tool parameters instead of crashing", () => {
    const report = runFeasibilityScenario(
      base,
      { availableBudget: -10, excludeComponentNames: "Display", additionalAvailableTools: [42] },
      NOW,
    );
    expect(report.budgetAssessment.availableBudget).toBe(50);
    expect(report.budgetAssessment.knownEstimatedCost).toBe(60);
  });
});
