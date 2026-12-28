import { describe, expect, it } from "vitest";
import type { AlternativesDraft } from "@/types/ai";
import {
  buildAssistantContext,
  restoreOriginalProjectDesign,
  selectProjectAlternative,
  setProjectAlternatives,
  shouldSuggestAlternatives,
} from "@/lib/projects/workflow";
import { normalizeAlternativesDraft } from "@/lib/engineering/alternatives/normalize";
import { normalizeBlueprintDraft } from "@/lib/engineering/components/normalize";
import { evaluateFeasibility } from "@/lib/engineering/feasibility/evaluate";
import { assistantProjectContextSchema } from "@/lib/validation/assistant";
import {
  FIXED_TIME,
  makeProject,
  validAlternativeDraft,
  validBlueprintDraft,
  validConstraints,
  validIdeaRequest,
  validInterpretation,
} from "./fixtures";

const SELECTED_AT = "2026-12-27T13:00:00.000Z";
const RESTORED_AT = "2026-12-27T13:30:00.000Z";

const tightConstraints = {
  ...validConstraints,
  budget: 20,
  availableTools: ["Multimeter"],
  availableMaterials: [],
  availableSoftware: [],
  possessedSkills: ["Basic programming"],
};

describe("normalizeAlternativesDraft", () => {
  it("normalizes each alternative blueprint and computes deterministic feasibility", () => {
    const alternatives = normalizeAlternativesDraft(
      validAlternativeDraft,
      tightConstraints,
      FIXED_TIME,
    );

    expect(alternatives).toHaveLength(2);
    expect(alternatives.map((item) => item.id)).toEqual([
      "simplified-distance-alert",
      "sensor-only-distance-probe",
    ]);

    const first = alternatives[0];
    expect(first.name).toBe("Simplified distance alert");
    expect(first.changes).toContain("Remove the display from the first version");
    expect(first.remainsSame).toContain("Ultrasonic distance sensing");
    expect(first.capabilitiesLost).toContain("Displaying the live distance value");
    expect(first.capabilitiesPreserved).toContain("Calibrating a sensor");
    expect(first.fitsConstraintsBecause.length).toBeGreaterThan(0);
    expect(first.newComponents).toContain("Buzzer");
    expect(first.newSkills.length).toBeGreaterThan(0);
    expect(first.evolutionPath).toContain("Add a display later");

    expect(first.blueprint.subsystems.map((item) => item.id)).toEqual(["sub-sensing", "sub-alert"]);
    expect(first.blueprint.subsystems.map((item) => item.name)).toEqual(["Sensing", "Alert"]);
    expect(first.blueprint.components.map((item) => item.name)).toEqual([
      "Ultrasonic distance sensor",
      "Microcontroller board",
      "Piezo buzzer",
    ]);
    expect(first.blueprint.dependencyDetails).toHaveLength(1);
    expect(first.blueprint.dependencyDetails?.[0]).toMatchObject({
      subsystemId: "sub-alert",
      dependsOnId: "sub-sensing",
    });
    expect(first.blueprint.stages[0].status).toBe("not-started");

    // Known costs: sensor $4 + board $15 + buzzer $2 = $21 against a $20 budget.
    expect(first.feasibility.source).toBe("forge-deterministic-engine");
    expect(first.feasibility.generatedAt).toBe(FIXED_TIME);
    expect(first.feasibility.budgetAssessment.knownEstimatedCost).toBe(21);
    expect(first.feasibility.budgetAssessment.availableBudget).toBe(20);
    expect(first.feasibility.budgetAssessment.status).toBe("over-budget");
    expect(first.feasibility.budgetAssessment.overrunAmount).toBe(1);
    expect(first.feasibility.resourceAssessment.missingMaterials).toEqual(["Electrical tape"]);
    expect(first.feasibility.resourceAnalysis?.requiredSoftware).toEqual([]);
    expect(first.feasibility.overallAssessment.status).toBe("not-feasible");
    expect(first.feasibility.skillAssessment?.skillsToLearn).toEqual([
      "Reading a simple wiring diagram",
    ]);
  });

  it("drops invalid and restricted alternatives, deduplicates IDs, and keeps at most three", () => {
    const draft = structuredClone(validAlternativeDraft);

    const broken = structuredClone(draft.alternatives[0]);
    broken.id = "broken";
    broken.blueprint.subsystems = [];
    const restricted = structuredClone(draft.alternatives[0]);
    restricted.id = "restricted";
    restricted.blueprint.safetyStatus = "restricted";
    draft.alternatives.push(broken, restricted);

    const cleaned = normalizeAlternativesDraft(draft, validConstraints, FIXED_TIME);
    expect(cleaned.map((item) => item.id)).toEqual([
      "simplified-distance-alert",
      "sensor-only-distance-probe",
    ]);

    const duplicates: AlternativesDraft = {
      alternatives: [
        { ...structuredClone(draft.alternatives[0]), id: "same-option" },
        { ...structuredClone(draft.alternatives[0]), id: "same-option" },
      ],
    };
    const deduped = normalizeAlternativesDraft(duplicates, validConstraints, FIXED_TIME);
    expect(deduped.map((item) => item.id)).toEqual(["same-option", "same-option-2"]);

    const many: AlternativesDraft = {
      alternatives: ["a", "b", "c", "d"].map((id) => ({
        ...structuredClone(draft.alternatives[0]),
        id,
        name: `Option ${id.toUpperCase()}`,
      })),
    };
    expect(normalizeAlternativesDraft(many, validConstraints, FIXED_TIME)).toHaveLength(3);
  });
});

describe("shouldSuggestAlternatives", () => {
  it("is true for constraint failures and false for feasible or missing reports", () => {
    expect(shouldSuggestAlternatives(null)).toBe(false);

    const affordable = makeProject({ budget: 10 });
    expect(affordable.feasibility?.overallAssessment.status).toBe("not-feasible");
    expect(shouldSuggestAlternatives(affordable.feasibility)).toBe(true);

    const missingResource = makeProject();
    expect(missingResource.feasibility?.resourceAssessment.status).toBe("missing-resources");
    expect(shouldSuggestAlternatives(missingResource.feasibility)).toBe(true);

    const feasibleProject = makeProject({ availableTools: ["Multimeter", "Soldering iron"] });
    feasibleProject.blueprint = {
      ...feasibleProject.blueprint!,
      components: feasibleProject.blueprint!.components.filter(
        (component) => component.estimatedCost != null,
      ),
      stages: feasibleProject.blueprint!.stages.map((stage) => ({
        ...stage,
        requiredComponents: stage.requiredComponents.filter((id) => id !== "comp-wires"),
      })),
    };
    const feasibleReport = evaluateFeasibility({
      components: feasibleProject.blueprint.components,
      availableBudget: feasibleProject.budget,
      requiredTools: feasibleProject.blueprint.requiredTools,
      availableTools: feasibleProject.availableTools,
      requiredMaterials: feasibleProject.blueprint.requiredMaterials,
      availableMaterials: feasibleProject.availableMaterials,
      availableTimeHours: feasibleProject.availableTime.totalHours,
      estimatedDurationHours: feasibleProject.blueprint.estimatedTotalHours,
      stagesWithoutTimeEstimate: 0,
      technicalRisks: feasibleProject.blueprint.technicalRisks,
      generatedAt: FIXED_TIME,
    });
    expect(feasibleReport.overallAssessment.status).toBe("feasible");
    expect(shouldSuggestAlternatives(feasibleReport)).toBe(false);
  });
});

describe("alternative selection and restoration", () => {
  function projectWithAlternatives() {
    const project = makeProject();
    const alternatives = normalizeAlternativesDraft(
      validAlternativeDraft,
      {
        discipline: project.discipline,
        experienceLevel: project.experienceLevel,
        budget: project.budget,
        availableTools: project.availableTools,
        availableMaterials: project.availableMaterials,
        availableTime: project.availableTime,
        desiredOutcome: project.desiredOutcome,
        availableSoftware: project.availableSoftware,
        possessedSkills: project.possessedSkills,
      },
      FIXED_TIME,
    );
    return { project, withAlternatives: setProjectAlternatives(project, alternatives, FIXED_TIME) };
  }

  it("selects an alternative, updates architecture and feasibility, and preserves the original", () => {
    const { project, withAlternatives } = projectWithAlternatives();
    const originalBlueprint = project.blueprint!;
    const selected = selectProjectAlternative(
      withAlternatives,
      "simplified-distance-alert",
      "Lower cost and simpler wiring for a beginner.",
      SELECTED_AT,
    );

    expect(selected).not.toBe(withAlternatives);
    expect(selected.selectedAlternative).toEqual({
      alternativeId: "simplified-distance-alert",
      alternativeName: "Simplified distance alert",
      selectedAt: SELECTED_AT,
      reason: "Lower cost and simpler wiring for a beginner.",
    });

    // Architecture and component list come from the chosen alternative.
    expect(selected.blueprint?.subsystems.map((item) => item.name)).toEqual(["Sensing", "Alert"]);
    expect(selected.blueprint?.components.map((item) => item.name)).toEqual([
      "Ultrasonic distance sensor",
      "Microcontroller board",
      "Piezo buzzer",
    ]);
    expect(selected.blueprint?.components.some((item) => item.name === "Jumper wires")).toBe(false);

    // Feasibility is recalculated deterministically for the new design.
    expect(selected.feasibility?.source).toBe("forge-deterministic-engine");
    expect(selected.feasibility?.generatedAt).toBe(SELECTED_AT);
    expect(selected.feasibility?.budgetAssessment.knownEstimatedCost).toBe(21);
    expect(selected.feasibility?.budgetAssessment.status).toBe("within-budget");
    expect(selected.feasibility?.budgetAssessment.unknownCostComponents).toEqual([]);
    // Phase 3: unlinked blueprint components yield Unknown compatibility, so a
    // cost-feasible design is reported with that caveat until parts are linked.
    expect(selected.compatibility?.results.length).toBeGreaterThan(0);
    expect(selected.feasibility?.compatibilityAssessment?.status).toBe("unknown");
    expect(selected.feasibility?.overallAssessment.status).toBe("feasible-with-caveats");

    // The original idea, objective, interpretation, and first blueprint stay intact.
    expect(selected.originalIdea).toBe(validIdeaRequest.idea);
    expect(selected.objective).toBe(validInterpretation.primaryObjective);
    expect(selected.interpretation).toEqual(project.interpretation);
    expect(selected.originalBlueprint).toEqual(originalBlueprint);
    expect(selected.originalBlueprint?.subsystems.map((item) => item.name)).toEqual([
      "Sensing",
      "Feedback",
    ]);
    expect(selected.alternatives).toHaveLength(2);
    expect(selected.status).toBe("blueprint-ready");

    // Selecting again keeps the first blueprint as the original.
    expect(selected.originalBlueprint).not.toBe(selected.blueprint);

    // Blank reasons fall back to the first constraint-fit reason and unknown IDs are ignored.
    const fallback = selectProjectAlternative(
      withAlternatives,
      "sensor-only-distance-probe",
      "   ",
      SELECTED_AT,
    );
    expect(fallback.selectedAlternative?.reason).toBe(
      "Fewer parts and simpler code fit a tight budget",
    );
    expect(selectProjectAlternative(withAlternatives, "missing-option", "x", SELECTED_AT)).toBe(
      withAlternatives,
    );
  });

  it("restores the preserved original design and recomputes feasibility", () => {
    const { project, withAlternatives } = projectWithAlternatives();
    const selected = selectProjectAlternative(
      withAlternatives,
      "simplified-distance-alert",
      "Simpler build.",
      SELECTED_AT,
    );
    const restored = restoreOriginalProjectDesign(selected, RESTORED_AT);

    expect(restored.selectedAlternative).toBeNull();
    expect(restored.blueprint).toEqual(project.blueprint);
    expect(restored.originalBlueprint).toEqual(project.blueprint);
    expect(restored.blueprint?.subsystems.map((item) => item.name)).toEqual([
      "Sensing",
      "Feedback",
    ]);
    expect(restored.feasibility?.generatedAt).toBe(RESTORED_AT);
    expect(restored.feasibility?.budgetAssessment.knownEstimatedCost).toBe(19);
    expect(restored.feasibility?.budgetAssessment.unknownCostComponents).toEqual(["Jumper wires"]);
    expect(restored.originalIdea).toBe(validIdeaRequest.idea);
    expect(restored.objective).toBe(validInterpretation.primaryObjective);

    const withoutOriginal = makeProject({ originalBlueprint: null });
    expect(restoreOriginalProjectDesign(withoutOriginal, RESTORED_AT)).toBe(withoutOriginal);
  });

  it("builds a validated assistant context that includes analysis, dependencies, and the selected alternative", () => {
    const { withAlternatives } = projectWithAlternatives();
    const selected = selectProjectAlternative(
      withAlternatives,
      "simplified-distance-alert",
      "Lower cost.",
      SELECTED_AT,
    );
    const context = buildAssistantContext(selected);

    expect(context.originalIdea).toBe(validIdeaRequest.idea);
    expect(context.projectMode).toBe("individual");
    expect(context.availableSoftware).toEqual([]);
    expect(context.engineeringAnalysis?.requirements.problemStatement).toContain(
      "measure distance and get a clear alert",
    );
    expect(context.engineeringAnalysis?.disciplines.length).toBeGreaterThan(1);
    expect(context.engineeringAnalysis?.challenges[0].title).toBe("Noisy distance readings");
    expect(context.dependencies).toEqual([
      {
        subsystem: "Alert",
        dependsOn: "Sensing",
        description: "Distance readings from the sensor feed the alert logic.",
        ifUnavailable:
          "Without distance readings, the alert subsystem cannot trigger the buzzer.",
      },
    ]);
    expect(context.subsystems.find((item) => item.name === "Alert")?.purpose).toContain("buzzer");
    expect(
      context.components.find((item) => item.name === "Piezo buzzer")?.subsystemName,
    ).toBe("Alert");
    expect(context.components.find((item) => item.name === "Microcontroller board")?.whyNeeded).toContain(
      "runs the distance logic",
    );
    expect(context.alternatives?.map((item) => item.name)).toEqual([
      "Simplified distance alert",
      "Sensor-only distance probe",
    ]);
    expect(context.selectedAlternative).toMatchObject({
      alternativeName: "Simplified distance alert",
      reason: "Lower cost.",
    });
    expect(context.selectedAlternative?.capabilitiesLost).toContain(
      "Displaying the live distance value",
    );
    expect(context.learning?.skillsToLearn).toEqual([
      "Reading a simple wiring diagram",
      "Basic programming",
    ]);
    expect(context.feasibilityInput.requiredSkills).toEqual(
      normalizeBlueprintDraft(validBlueprintDraft).requiredSkills,
    );

    expect(assistantProjectContextSchema.safeParse(context).success).toBe(true);
  });
});
