import { describe, expect, it } from "vitest";
import { normalizeBlueprintDraft } from "@/lib/engineering/components/normalize";
import { validateBlueprintIntegrity } from "@/lib/engineering/validation/blueprint";
import { validBlueprintDraft } from "./fixtures";

describe("Phase 2 blueprint normalization", () => {
  it("preserves Phase 2 subsystem, component, dependency, and stage fields", () => {
    const blueprint = normalizeBlueprintDraft({
      ...structuredClone(validBlueprintDraft),
      requiredSoftware: ["Arduino IDE"],
    });

    const sensing = blueprint.subsystems.find((item) => item.id === "sub-sensing")!;
    expect(sensing.purpose).toBe("Turn distance into an electrical signal the controller can read.");
    expect(sensing.requiredFunctions).toEqual([
      "Emit and receive ultrasonic pulses",
      "Report distance values to the controller",
    ]);
    expect(sensing.componentIds).toEqual(["comp-sensor", "comp-wires"]);
    expect(sensing.majorChallenges).toEqual([
      "Ultrasonic readings can be noisy near soft or angled surfaces.",
    ]);
    expect(sensing.completionCriteria).toEqual([
      "Readings change reliably as a hand moves closer and farther.",
    ]);

    const sensor = blueprint.components.find((item) => item.id === "comp-sensor")!;
    expect(sensor).toMatchObject({
      whyNeeded: "The microcontroller cannot measure distance without a sensor.",
      subsystemId: "sub-sensing",
      costBasis: "Typical low-cost educational sensor module price range; not a quote.",
      supportingComponents: ["Jumper wires"],
    });

    expect(blueprint.dependencyDetails).toEqual([
      {
        id: "dep-sub-feedback-sub-sensing",
        subsystemId: "sub-feedback",
        dependsOnId: "sub-sensing",
        description: "Distance measurements from the sensing subsystem feed the control logic.",
        ifUnavailable:
          "Without valid distance readings, the feedback subsystem cannot show values or trigger the buzzer.",
      },
    ]);
    expect(blueprint.requiredSoftware).toEqual(["Arduino IDE"]);
    expect(blueprint.stages.map((stage) => stage.phase)).toEqual(["testing", "integration"]);
    expect(validateBlueprintIntegrity(blueprint)).toEqual([]);
  });

  it("synthesizes dependency explanations and drops dependency details for missing links", () => {
    const draft = structuredClone(validBlueprintDraft);
    draft.dependencyDetails = [
      {
        subsystem: "Feedback",
        dependsOn: "Sensing",
        description: "",
        ifUnavailable: "",
      },
      {
        subsystem: "Sensing",
        dependsOn: "Missing subsystem",
        description: "Should be dropped.",
        ifUnavailable: "Should be dropped.",
      },
    ];
    const blueprint = normalizeBlueprintDraft(draft);
    expect(blueprint.dependencyDetails).toHaveLength(1);
    expect(blueprint.dependencyDetails?.[0].description).toContain("relies on");
    expect(blueprint.dependencyDetails?.[0].ifUnavailable).toContain("cannot perform its function reliably");
    expect(validateBlueprintIntegrity(blueprint)).toEqual([]);
  });

  it("breaks circular subsystem dependencies deterministically", () => {
    const draft = structuredClone(validBlueprintDraft);
    draft.subsystems[0].dependencies = ["sub-feedback"];
    draft.subsystems[1].dependencies = ["sub-sensing"];
    draft.dependencyDetails = [
      {
        subsystem: "sub-sensing",
        dependsOn: "sub-feedback",
        description: "Sensing depends on feedback.",
        ifUnavailable: "Sensing stops.",
      },
      {
        subsystem: "sub-feedback",
        dependsOn: "sub-sensing",
        description: "Feedback depends on sensing.",
        ifUnavailable: "Feedback stops.",
      },
    ];

    const blueprint = normalizeBlueprintDraft(draft);
    const sensing = blueprint.subsystems.find((item) => item.id === "sub-sensing")!;
    const feedback = blueprint.subsystems.find((item) => item.id === "sub-feedback")!;
    expect(sensing.dependencies).toEqual(["sub-feedback"]);
    expect(feedback.dependencies).toEqual([]);
    expect(blueprint.dependencyDetails?.map((item) => [item.subsystemId, item.dependsOnId])).toEqual([
      ["sub-sensing", "sub-feedback"],
    ]);
    expect(validateBlueprintIntegrity(blueprint)).toEqual([]);
  });
});

describe("Phase 2 blueprint integrity checks", () => {
  it("reports missing subsystems, components, and stages", () => {
    const blueprint = normalizeBlueprintDraft(validBlueprintDraft);
    const issues = validateBlueprintIntegrity({ ...blueprint, subsystems: [], components: [], stages: [] });
    expect(issues.filter((issue) => issue.code === "EMPTY_COLLECTION").map((issue) => issue.path)).toEqual([
      "subsystems",
      "components",
      "stages",
    ]);
  });

  it("reports circular dependencies in a raw blueprint", () => {
    const blueprint = normalizeBlueprintDraft(validBlueprintDraft);
    const cyclic = {
      ...blueprint,
      subsystems: blueprint.subsystems.map((subsystem) =>
        subsystem.id === "sub-sensing"
          ? { ...subsystem, dependencies: ["sub-feedback"] }
          : subsystem,
      ),
    };
    expect(validateBlueprintIntegrity(cyclic).some((issue) => issue.code === "CYCLIC_DEPENDENCY")).toBe(
      true,
    );
  });

  it("reports dependency explanations that do not match a declared dependency", () => {
    const blueprint = normalizeBlueprintDraft(validBlueprintDraft);
    const mismatched = {
      ...blueprint,
      dependencyDetails: [
        ...(blueprint.dependencyDetails ?? []),
        {
          id: "dep-bogus",
          subsystemId: "sub-sensing",
          dependsOnId: "sub-feedback",
          description: "Not declared on the subsystem.",
          ifUnavailable: "Not applicable.",
        },
      ],
    };
    const issues = validateBlueprintIntegrity(mismatched);
    expect(issues.some((issue) => issue.code === "BROKEN_REFERENCE" && issue.path === "dependencyDetails")).toBe(
      true,
    );
  });
});
