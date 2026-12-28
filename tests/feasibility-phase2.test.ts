import { describe, expect, it } from "vitest";
import type {
  FeasibilityInput,
  FeasibilityStageInput,
  ProjectComponent,
} from "@/types/engineering";
import { evaluateFeasibility } from "@/lib/engineering/feasibility/evaluate";
import { inferStagePhase } from "@/lib/engineering/feasibility/analysis";
import { buildFeasibilityInputFromBlueprint } from "@/lib/engineering/feasibility/inputs";
import { normalizeBlueprintDraft } from "@/lib/engineering/components/normalize";
import {
  OVERALL_STATUS_LABELS,
  SKILL_STATUS_LABELS,
} from "@/lib/engineering/labels";
import { validBlueprintDraft, validConstraints } from "./fixtures";

const NOW = "2026-12-27T12:00:00.000Z";

function component(overrides: Partial<ProjectComponent> = {}): ProjectComponent {
  return {
    id: "comp-sensor",
    name: "Ultrasonic distance sensor",
    category: "sensors",
    quantity: 1,
    purpose: "Measure distance to an obstacle.",
    whyNeeded: "The controller cannot measure distance alone.",
    subsystemId: null,
    estimatedCost: 4,
    costBasis: "Typical low-cost module range; not a quote.",
    specifications: [],
    compatibilityRequirements: [],
    supportingComponents: [],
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

describe("Phase 2 feasibility: budget analysis", () => {
  it("reports a feasible plan within budget and separates estimated from confirmed costs", () => {
    const report = evaluateFeasibility(
      input({
        components: [
          component({ id: "comp-sensor", estimatedCost: 4, verificationStatus: "ai-estimated" }),
          component({
            id: "comp-mcu",
            name: "Microcontroller board",
            estimatedCost: 15,
            verificationStatus: "verified",
          }),
        ],
        availableBudget: 30,
        requiredSoftware: ["Arduino IDE"],
        availableSoftware: ["Arduino IDE"],
        requiredSkills: ["Basic programming"],
        possessedSkills: ["Basic programming"],
        experienceLevel: "intermediate",
      }),
    );

    expect(report.budgetAssessment.status).toBe("within-budget");
    expect(report.budgetAssessment.remainingBudget).toBe(11);
    expect(report.budgetAnalysis!.estimatedCostTotal).toBe(4);
    expect(report.budgetAnalysis!.confirmedCostTotal).toBe(15);
    expect(report.budgetAnalysis!.costsAreEstimatesOnly).toBe(false);
    expect(report.resourceAssessment.status).toBe("all-available");
    expect(report.timeAssessment.status).toBe("sufficient");
    expect(report.overallAssessment.status).toBe("feasible");
    expect(OVERALL_STATUS_LABELS[report.overallAssessment.status]).toBe("Feasible");
    expect(report.skillAssessment?.status).toBe("skills-available");
  });

  it("flags a budget overrun, excludes unknown costs from the total, and labels the constraint", () => {
    const report = evaluateFeasibility(
      input({
        components: [
          component({ id: "comp-sensor", estimatedCost: 4 }),
          component({ id: "comp-mcu", name: "Microcontroller board", estimatedCost: 15 }),
          component({
            id: "comp-wires",
            name: "Jumper wires",
            estimatedCost: null,
            verificationStatus: "unverified",
          }),
        ],
        availableBudget: 10,
        stages: [
          {
            id: "stage-1",
            title: "Assemble the prototype",
            estimatedDurationHours: 4,
            requiredComponents: ["comp-sensor", "comp-mcu", "comp-wires"],
          },
        ],
      }),
    );

    expect(report.budgetAssessment.status).toBe("over-budget");
    expect(report.budgetAssessment.knownEstimatedCost).toBe(19);
    expect(report.budgetAssessment.overrunAmount).toBe(9);
    expect(report.budgetAssessment.remainingBudget).toBe(-9);
    expect(report.budgetAssessment.unknownCostComponents).toEqual(["Jumper wires"]);
    expect(report.budgetAnalysis!.knownEstimatedCost).toBe(19);
    expect(report.budgetAnalysis!.costsAreEstimatesOnly).toBe(true);
    expect(report.budgetAnalysis!.unknownCostComponents).toEqual(["Jumper wires"]);
    expect(report.overallAssessment.status).toBe("not-feasible");
    expect(OVERALL_STATUS_LABELS[report.overallAssessment.status]).toBe("Significant constraints");
    expect(report.identifiedRisks.some((risk) => risk.includes("Budget overrun"))).toBe(true);
    expect(report.recommendations.some((item) => item.includes("Cut at least $9"))).toBe(true);
  });

  it("keeps a budget check unknown when no budget or prices are known, without guessing", () => {
    const noBudget = evaluateFeasibility(input({ availableBudget: null }));
    expect(noBudget.budgetAssessment.status).toBe("unknown");
    expect(noBudget.budgetAssessment.remainingBudget).toBeNull();
    expect(noBudget.budgetAnalysis!.availableBudget).toBeNull();
    expect(noBudget.unresolvedQuestions.some((q) => q.includes("most you can spend"))).toBe(true);

    const unknownCost = evaluateFeasibility(
      input({
        components: [component({ estimatedCost: null, verificationStatus: "unverified" })],
      }),
    );
    expect(unknownCost.budgetAssessment.status).toBe("unknown");
    expect(unknownCost.budgetAssessment.knownEstimatedCost).toBe(0);
    expect(unknownCost.budgetAssessment.unknownCostComponents).toEqual([
      "Ultrasonic distance sensor",
    ]);
    expect(unknownCost.budgetAnalysis!.costsAreEstimatesOnly).toBe(false);
    expect(unknownCost.overallAssessment.status).toBe("feasible-with-caveats");
  });

  it("reports insufficient information when there are no components, budget, or time", () => {
    const report = evaluateFeasibility(
      input({
        components: [],
        availableBudget: null,
        availableTimeHours: null,
        estimatedDurationHours: null,
        stagesWithoutTimeEstimate: 0,
        requiredTools: [],
        availableTools: [],
        requiredMaterials: [],
        availableMaterials: [],
      }),
    );

    expect(report.overallAssessment.status).toBe("unknown");
    expect(OVERALL_STATUS_LABELS[report.overallAssessment.status]).toBe("Insufficient information");
    expect(report.overallAssessment.summary).toContain("not enough information");
    expect(report.budgetAssessment.status).toBe("unknown");
    expect(report.timeAssessment.status).toBe("unknown");
    expect(report.resourceAssessment.status).toBe("unknown");
    expect(report.skillAssessment?.status).toBe("unknown");
    expect(report.unresolvedRequirements.some((item) => item.description.includes("No components"))).toBe(
      true,
    );
  });

  it("identifies components that no build stage uses as potentially unnecessary spending", () => {
    const report = evaluateFeasibility(
      input({
        components: [
          component({ id: "comp-sensor", name: "Ultrasonic distance sensor", estimatedCost: 4 }),
          component({ id: "comp-led", name: "Decorative LED strip", estimatedCost: 12 }),
        ],
        stages: [
          {
            id: "stage-1",
            title: "Mount and wire the sensor",
            estimatedDurationHours: 3,
            requiredComponents: ["comp-sensor"],
          },
        ],
      }),
    );

    expect(report.budgetAnalysis!.potentiallyUnnecessary).toEqual([
      {
        name: "Decorative LED strip",
        lineTotal: 12,
        reason: "No build stage in the current plan uses this component.",
      },
    ]);
    expect(report.identifiedRisks.some((risk) => risk.includes("Possibly unnecessary cost"))).toBe(
      true,
    );
    expect(
      report.unresolvedRequirements.some((item) => item.description.includes("Decorative LED strip")),
    ).toBe(true);
    expect(report.recommendations.some((item) => item.includes("Decorative LED strip"))).toBe(true);
  });
});

describe("Phase 2 feasibility: resource analysis", () => {
  it("separates blocking missing resources from substitutable ones, including software", () => {
    const report = evaluateFeasibility(
      input({
        requiredTools: ["Soldering iron", "School workshop lathe"],
        availableTools: [],
        requiredMaterials: ["Electrical tape"],
        availableMaterials: [],
        requiredSoftware: ["MATLAB", "Arduino IDE", "Python"],
        availableSoftware: ["Tinkercad"],
      }),
    );

    expect(report.resourceAssessment.status).toBe("missing-resources");
    expect(report.resourceAnalysis!.requiredSoftware).toEqual(["MATLAB", "Arduino IDE", "Python"]);
    expect(report.resourceAnalysis!.missingSoftware).toEqual(["MATLAB", "Arduino IDE", "Python"]);
    expect(report.identifiedRisks.some((risk) => risk.includes("Missing software"))).toBe(true);
    expect(
      report.unresolvedRequirements.some(
        (item) => item.category === "software" && item.description.includes("MATLAB"),
      ),
    ).toBe(true);

    const byName = new Map(
      report.resourceAnalysis!.classifiedMissing.map((item) => [`${item.kind}:${item.name}`, item]),
    );
    expect(byName.get("tool:Soldering iron")?.priority).toBe("substitutable");
    expect(byName.get("tool:Soldering iron")?.note).toContain("Borrow");
    expect(byName.get("tool:School workshop lathe")?.priority).toBe("blocking");
    expect(byName.get("material:Electrical tape")?.priority).toBe("substitutable");
    expect(byName.get("software:MATLAB")?.priority).toBe("blocking");
    expect(byName.get("software:Arduino IDE")?.priority).toBe("substitutable");
    expect(byName.get("software:Python")?.priority).toBe("substitutable");

    expect(report.resourceAnalysis!.blockingResources).toEqual([
      "School workshop lathe",
      "MATLAB",
    ]);
    expect(report.resourceAnalysis!.substitutableResources).toEqual(
      expect.arrayContaining(["Soldering iron", "Electrical tape", "Arduino IDE", "Python"]),
    );
    expect(report.identifiedRisks.some((risk) => risk.includes("Blocking resources"))).toBe(true);
    expect(report.overallAssessment.status).toBe("feasible-with-caveats");
    expect(OVERALL_STATUS_LABELS[report.overallAssessment.status]).toBe(
      "Feasible with modifications",
    );
  });
});

describe("Phase 2 feasibility: skills analysis", () => {
  it("identifies skills to learn, difficult concepts, and an ordered learning sequence", () => {
    const stages: FeasibilityStageInput[] = [
      {
        id: "stage-1",
        title: "Program the controller",
        description: "Write the control code for the board.",
        estimatedDurationHours: 3,
        prerequisites: ["Basic programming"],
      },
      {
        id: "stage-2",
        title: "Test and tune the loop",
        description: "Calibrate the PID controller on the bench.",
        estimatedDurationHours: 2,
        prerequisites: ["PID control"],
      },
    ];

    const report = evaluateFeasibility(
      input({
        requiredSkills: ["Basic programming", "PID control", "Reading a wiring diagram"],
        possessedSkills: ["basic programming"],
        experienceLevel: "beginner",
        stages,
      }),
    );

    const skills = report.skillAssessment!;
    expect(skills.status).toBe("skills-to-learn");
    expect(SKILL_STATUS_LABELS[skills.status]).toBe("Skills to learn");
    expect(skills.skillsToLearn).toEqual(["PID control", "Reading a wiring diagram"]);
    expect(skills.difficultConcepts).toContain("PID control");
    expect(skills.possessedSkills).toEqual(
      expect.arrayContaining(["basic programming", "Basic measuring"]),
    );
    expect(skills.prerequisites).toEqual(["Basic programming", "PID control"]);
    expect(skills.learningSequence.map((step) => step.skill)).toEqual([
      "Reading a wiring diagram",
      "PID control",
    ]);
    expect(skills.learningSequence.map((step) => step.order)).toEqual([1, 2]);
    expect(skills.learningSequence.map((step) => step.relatedStageId)).toEqual([
      "stage-1",
      "stage-2",
    ]);
    expect(skills.guidance).toContain("fine to start as a beginner");
    expect(skills.summary).toContain("2 of 3 required skill");
  });

  it("marks skills as covered when the student already lists every required skill", () => {
    const report = evaluateFeasibility(
      input({
        requiredSkills: ["Python", "Soldering"],
        possessedSkills: ["python", "soldering"],
        experienceLevel: "intermediate",
      }),
    );
    expect(report.skillAssessment?.status).toBe("skills-available");
    expect(report.skillAssessment?.skillsToLearn).toEqual([]);
    expect(report.skillAssessment?.learningSequence).toEqual([]);
  });
});

describe("Phase 2 feasibility: time analysis", () => {
  it("infers build phases from stage text when no phase is provided", () => {
    expect(inferStagePhase({ title: "Calibrate the sensor" })).toBe("testing");
    expect(inferStagePhase({ title: "Program the navigation logic" })).toBe("programming");
    expect(inferStagePhase({ title: "Buy the missing parts" })).toBe("acquisition");
    expect(inferStagePhase({ title: "Sketch the chassis layout" })).toBe("design");
    expect(inferStagePhase({ title: "Assemble the chassis" })).toBe("integration");
    expect(inferStagePhase({ title: "Tune the alert threshold" })).toBe("iteration");
    expect(inferStagePhase({ title: "Build the frame" })).toBe("construction");
    expect(inferStagePhase({ title: "Calibrate the sensor", phase: "design" })).toBe("design");
  });

  it("groups estimated hours by phase and lists stages without estimates", () => {
    const stages: FeasibilityStageInput[] = [
      {
        id: "stage-1",
        title: "Sketch the mounting layout",
        description: "Plan where the sensor and board sit.",
        estimatedDurationHours: 1.5,
        requiredComponents: ["comp-sensor"],
        phase: "design",
      },
      {
        id: "stage-2",
        title: "Program the controller",
        description: "Write firmware to read the sensor.",
        estimatedDurationHours: 3,
        requiredComponents: ["comp-sensor"],
      },
      {
        id: "stage-3",
        title: "Calibrate the sensor",
        description: "Record readings at fixed distances.",
        estimatedDurationHours: 2,
        requiredComponents: ["comp-sensor"],
      },
      {
        id: "stage-4",
        title: "Mount the enclosure",
        description: "Fit the parts into the case.",
        estimatedDurationHours: null,
        requiredComponents: ["comp-sensor"],
      },
    ];
    const report = evaluateFeasibility(input({ stages }));
    const phases = Object.fromEntries(
      (report.timeAnalysis?.phases ?? []).map((phase) => [phase.phase, phase]),
    );

    expect(report.timeAnalysis?.isEstimate).toBe(true);
    expect(report.timeAnalysis?.note).toContain("estimates");
    expect(phases.design.estimatedHours).toBe(1.5);
    expect(phases.programming.estimatedHours).toBe(3);
    expect(phases.testing.estimatedHours).toBe(2);
    expect(phases.integration.estimatedHours).toBeNull();
    expect(phases.integration.stages).toEqual(["Mount the enclosure"]);
    expect(report.timeAnalysis?.stagesWithoutEstimates).toEqual(["Mount the enclosure"]);
  });

  it("builds feasibility input from a normalized blueprint with software and skills", () => {
    const blueprint = normalizeBlueprintDraft({
      ...structuredClone(validBlueprintDraft),
      requiredSoftware: ["Arduino IDE"],
    });
    const feasibilityInput = buildFeasibilityInputFromBlueprint(blueprint, {
      ...validConstraints,
      availableSoftware: ["Arduino IDE"],
      possessedSkills: ["Basic programming"],
    });

    expect(feasibilityInput.requiredSoftware).toEqual(["Arduino IDE"]);
    expect(feasibilityInput.availableSoftware).toEqual(["Arduino IDE"]);
    expect(feasibilityInput.requiredSkills).toEqual(blueprint.requiredSkills);
    expect(feasibilityInput.possessedSkills).toEqual(["Basic programming"]);
    expect(feasibilityInput.experienceLevel).toBe("beginner");
    expect(feasibilityInput.stages).toHaveLength(2);
    expect(feasibilityInput.stages?.[0]).toMatchObject({
      id: "stage-1",
      phase: "testing",
      estimatedDurationHours: 2.5,
    });

    const report = evaluateFeasibility({ ...feasibilityInput, generatedAt: NOW });
    expect(report.resourceAssessment.status).toBe("missing-resources");
    expect(report.resourceAnalysis!.missingSoftware).toEqual([]);
    expect(report.skillAssessment?.skillsToLearn).toEqual(["Reading a simple wiring diagram"]);
  });
});
