import { beforeEach, describe, expect, it, vi } from "vitest";

const { generateStructuredMock } = vi.hoisted(() => ({
  generateStructuredMock: vi.fn(),
}));

vi.mock("@/lib/ai/client", () => ({
  generateStructured: generateStructuredMock,
}));

import {
  analyzeIdea,
  askEngineeringAssistant,
  clarifyIdea,
  generateAlternatives,
  generateBlueprint,
  interpretIdea,
  normalizeClarifyingResult,
  normalizeEngineeringAnalysis,
} from "@/lib/ai/operations";
import { AiError } from "@/lib/ai/errors";
import { normalizeBlueprintDraft } from "@/lib/engineering/components/normalize";
import {
  makeAssistantContext,
  validAlternativeDraft,
  validAssistantResponse,
  validBlueprintDraft,
  validClarificationResult,
  validConstraints,
  validEngineeringAnalysis,
  validIdeaRequest,
  validInterpretation,
} from "./fixtures";

beforeEach(() => {
  generateStructuredMock.mockReset();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("interpretIdea", () => {
  it("returns the validated interpretation from structured generation", async () => {
    generateStructuredMock.mockResolvedValue(validInterpretation);
    const result = await interpretIdea(validIdeaRequest);
    expect(result).toEqual(validInterpretation);

    const call = generateStructuredMock.mock.calls[0][0];
    expect(call.operation).toBe("interpret-idea");
    expect(call.systemInstruction).toContain("FORGE");
    expect(call.systemInstruction).toContain("weapons");
    expect(call.userPrompt).toContain(validIdeaRequest.idea);
    expect(call.userPrompt).toContain("USD 50");
    expect(call.userPrompt).toContain("4 hours per week");
    expect(call.schema).toBeDefined();
    expect(call.tools).toBeUndefined();
  });

  it("propagates AI errors without swallowing them", async () => {
    generateStructuredMock.mockRejectedValue(new AiError("AI_TIMEOUT", "Timed out"));
    await expect(interpretIdea(validIdeaRequest)).rejects.toMatchObject({ code: "AI_TIMEOUT" });
  });
});

describe("clarifyIdea", () => {
  it("asks for targeted questions and normalizes ids, blanks, and extra questions", async () => {
    const five = Array.from({ length: 5 }, (_, index) => ({
      ...validClarificationResult.questions[0],
      id: `Question ${index + 1}`,
    }));
    generateStructuredMock.mockResolvedValue({
      ...validClarificationResult,
      questions: five,
    });

    const result = await clarifyIdea(validIdeaRequest);
    expect(result.needsClarification).toBe(true);
    expect(result.questions).toHaveLength(4);
    expect(result.questions[0].id).toBe("question-1");
    expect(result.questions[3].id).toBe("question-4");

    const call = generateStructuredMock.mock.calls[0][0];
    expect(call.operation).toBe("clarify-idea");
    expect(call.schema).toBeDefined();
    expect(call.userPrompt).toContain(validIdeaRequest.idea);
    expect(call.userPrompt).toContain("USD 50");
    expect(call.systemInstruction).toContain("Do NOT ask for information the student already provided");
  });

  it("drops questions when the model says no clarification is needed", () => {
    const result = normalizeClarifyingResult({
      ...validClarificationResult,
      needsClarification: false,
    });
    expect(result.needsClarification).toBe(false);
    expect(result.questions).toEqual([]);
  });
});

describe("analyzeIdea", () => {
  it("normalizes the analysis, includes clarifications, and always keeps the primary discipline", async () => {
    const analysis = structuredClone(validEngineeringAnalysis);
    analysis.disciplines = [analysis.disciplines[1]];
    analysis.requirements.items[0].id = "Req Objective";
    analysis.challenges[0].approaches = ["Take several readings", " take several readings "];
    generateStructuredMock.mockResolvedValue(analysis);

    const result = await analyzeIdea({
      interpretation: validInterpretation,
      constraints: { ...validConstraints, clarifications: [] },
      clarifications: [
        { questionId: "alert-behavior", question: "What should it do?", answer: "Beep below 30 cm." },
      ],
    });

    expect(result.requirements.items[0].id).toBe("req-objective");
    expect(result.disciplines.map((item) => item.discipline)).toEqual([
      "robotics-electronics",
      "mechanical",
    ]);
    expect(result.disciplines[0].role).toBe("Primary engineering discipline");
    expect(result.challenges[0].approaches).toEqual(["Take several readings"]);

    const call = generateStructuredMock.mock.calls[0][0];
    expect(call.operation).toBe("analyze-idea");
    expect(call.userPrompt).toContain("Beep below 30 cm.");
    expect(call.userPrompt).toContain("Reviewed interpretation");
  });

  it("prioritizes the reviewed interpretation discipline and handles duplicates", () => {
    const result = normalizeEngineeringAnalysis(
      {
        ...structuredClone(validEngineeringAnalysis),
        disciplines: [
          { discipline: "robotics-electronics", role: "Control", whyRelevant: "Uses a microcontroller." },
          { discipline: "robotics-electronics", role: "Duplicate", whyRelevant: "Repeated entry." },
        ],
      },
      "robotics-electronics",
    );
    expect(result.disciplines).toEqual([
      { discipline: "robotics-electronics", role: "Control", whyRelevant: "Uses a microcontroller." },
    ]);
  });

  it("blocks restricted ideas without calling the AI layer", async () => {
    const restricted = {
      ...validInterpretation,
      safetyAssessment: { status: "restricted" as const, guidance: "Not supported." },
    };
    await expect(
      analyzeIdea({ interpretation: restricted, constraints: validConstraints }),
    ).rejects.toMatchObject({ code: "AI_SAFETY_BLOCKED", httpStatus: 422 });
    expect(generateStructuredMock).not.toHaveBeenCalled();
  });
});

describe("generateBlueprint", () => {
  it("normalizes the AI draft into a clean blueprint", async () => {
    const draft = structuredClone(validBlueprintDraft);
    draft.stages[1].requiredComponents = ["Microcontroller board", "comp-wires", "Unknown part"];
    generateStructuredMock.mockResolvedValue(draft);

    const blueprint = await generateBlueprint({
      interpretation: validInterpretation,
      constraints: validConstraints,
    });

    expect(blueprint.components).toHaveLength(3);
    expect(blueprint.stages).toHaveLength(2);
    expect(blueprint.stages[1].requiredComponents).toEqual(["comp-mcu", "comp-wires"]);
    expect(blueprint.stages[0].status).toBe("not-started");
    expect(blueprint.estimatedTotalHours).toBe(7.5);
    expect(blueprint.requiredMaterials).toEqual(["Electrical tape"]);

    const call = generateStructuredMock.mock.calls[0][0];
    expect(call.operation).toBe("generate-blueprint");
    expect(call.userPrompt).toContain("Reviewed interpretation");
    expect(call.userPrompt).toContain("Ultrasonic distance sensor");
    expect(call.userPrompt).toContain("Multimeter");
  });

  it("includes the engineering analysis and clarification answers in the prompt", async () => {
    generateStructuredMock.mockResolvedValue(structuredClone(validBlueprintDraft));
    const blueprint = await generateBlueprint({
      interpretation: validInterpretation,
      constraints: validConstraints,
      analysis: validEngineeringAnalysis,
      clarifications: [
        { questionId: "alert-behavior", question: "What should it do?", answer: "Beep below 30 cm." },
      ],
    });
    expect(blueprint.requiredSkills).toEqual([
      "Reading a simple wiring diagram",
      "Basic programming",
    ]);
    expect(blueprint.subsystems[0].requiredFunctions).toContain("Emit and receive ultrasonic pulses");
    expect(blueprint.dependencyDetails?.[0].ifUnavailable).toContain("Without valid distance readings");

    const call = generateStructuredMock.mock.calls[0][0];
    expect(call.userPrompt).toContain("Engineering analysis (JSON)");
    expect(call.userPrompt).toContain("Noisy distance readings");
    expect(call.userPrompt).toContain("Beep below 30 cm.");
  });

  it("blocks blueprint generation for restricted interpretations without calling Gemini", async () => {
    const restricted = {
      ...validInterpretation,
      safetyAssessment: { status: "restricted" as const, guidance: "Not supported." },
    };
    await expect(
      generateBlueprint({ interpretation: restricted, constraints: validConstraints }),
    ).rejects.toMatchObject({ code: "AI_SAFETY_BLOCKED", httpStatus: 422 });
    expect(generateStructuredMock).not.toHaveBeenCalled();
  });

  it("blocks blueprints that the model marks as restricted", async () => {
    generateStructuredMock.mockResolvedValue({
      ...structuredClone(validBlueprintDraft),
      safetyStatus: "restricted",
    });
    await expect(
      generateBlueprint({ interpretation: validInterpretation, constraints: validConstraints }),
    ).rejects.toMatchObject({ code: "AI_SAFETY_BLOCKED" });
  });

  it("rejects a blueprint with missing subsystems before returning it", async () => {
    const draft = structuredClone(validBlueprintDraft);
    draft.subsystems = [];
    generateStructuredMock.mockResolvedValue(draft);
    await expect(
      generateBlueprint({ interpretation: validInterpretation, constraints: validConstraints }),
    ).rejects.toMatchObject({ code: "AI_INVALID_RESPONSE" });
  });

  it("retries once after an invalid AI blueprint response and returns the complete retry", async () => {
    generateStructuredMock
      .mockRejectedValueOnce(new AiError("AI_INVALID_RESPONSE", "Malformed structured output."))
      .mockResolvedValueOnce(structuredClone(validBlueprintDraft));
    const blueprint = await generateBlueprint({
      interpretation: validInterpretation,
      constraints: validConstraints,
    });
    expect(blueprint.components).toHaveLength(3);
    expect(generateStructuredMock).toHaveBeenCalledTimes(2);
    const retryPrompt = generateStructuredMock.mock.calls[1][0].userPrompt as string;
    expect(retryPrompt).toMatch(/Return one complete blueprint/i);
  });
});

describe("generateAlternatives", () => {
  const blueprint = normalizeBlueprintDraft(validBlueprintDraft);

  it("returns normalized alternatives with deterministic feasibility for each option", async () => {
    generateStructuredMock.mockResolvedValue(structuredClone(validAlternativeDraft));
    const alternatives = await generateAlternatives({
      interpretation: validInterpretation,
      constraints: validConstraints,
      blueprint,
    });

    expect(alternatives).toHaveLength(2);
    expect(alternatives[0].blueprint.subsystems.map((item) => item.name)).toEqual([
      "Sensing",
      "Alert",
    ]);
    expect(alternatives[0].feasibility.source).toBe("forge-deterministic-engine");
    expect(alternatives[0].feasibility.budgetAssessment.knownEstimatedCost).toBe(21);
    expect(alternatives[0].feasibility.budgetAssessment.availableBudget).toBe(50);
    expect(alternatives[1].capabilitiesLost).toContain("Audible buzzer alert below a threshold");

    const call = generateStructuredMock.mock.calls[0][0];
    expect(call.operation).toBe("generate-alternatives");
    expect(call.schema).toBeDefined();
    expect(call.maxOutputTokens).toBeGreaterThanOrEqual(8192);
    expect(call.userPrompt).toContain("Deterministic feasibility findings");
    expect(call.userPrompt).toContain("Known costs ($19) fit the budget");
    expect(call.userPrompt).toContain("\"knownEstimatedCost\":19");
  });

  it("rejects a draft where no alternative passes integrity checks", async () => {
    const draft = structuredClone(validAlternativeDraft);
    for (const item of draft.alternatives) item.blueprint.subsystems = [];
    generateStructuredMock.mockResolvedValue(draft);
    await expect(
      generateAlternatives({
        interpretation: validInterpretation,
        constraints: validConstraints,
        blueprint,
      }),
    ).rejects.toMatchObject({ code: "AI_INVALID_RESPONSE" });
  });

  it("blocks alternatives for restricted ideas or designs without calling the AI layer", async () => {
    const restrictedInterpretation = {
      ...validInterpretation,
      safetyAssessment: { status: "restricted" as const, guidance: "Not supported." },
    };
    await expect(
      generateAlternatives({
        interpretation: restrictedInterpretation,
        constraints: validConstraints,
        blueprint,
      }),
    ).rejects.toMatchObject({ code: "AI_SAFETY_BLOCKED" });
    await expect(
      generateAlternatives({
        interpretation: validInterpretation,
        constraints: validConstraints,
        blueprint: { ...blueprint, safetyStatus: "restricted" },
      }),
    ).rejects.toMatchObject({ code: "AI_SAFETY_BLOCKED" });
    expect(generateStructuredMock).not.toHaveBeenCalled();
  });
});

describe("askEngineeringAssistant", () => {
  const input = {
    message: "What if my budget is only $10?",
    history: [{ role: "user" as const, content: "Hello" }],
    projectContext: makeAssistantContext(),
  };

  it("passes project context, history and the deterministic tool", async () => {
    generateStructuredMock.mockResolvedValue(validAssistantResponse);
    const reply = await askEngineeringAssistant(input);
    expect(reply).toEqual(validAssistantResponse);

    const call = generateStructuredMock.mock.calls[0][0];
    expect(call.operation).toBe("engineering-assistant");
    expect(call.userPrompt).toContain("Ultrasonic distance sensor");
    expect(call.userPrompt).toContain("What if my budget is only $10?");
    expect(call.userPrompt).toContain("Student: Hello");
    expect(call.tools).toHaveLength(1);
    expect(call.tools[0].name).toBe("run_feasibility_check");
    expect(typeof call.executeTool).toBe("function");
  });

  it("runs the deterministic engine for tool calls instead of trusting model arithmetic", async () => {
    generateStructuredMock.mockResolvedValue(validAssistantResponse);
    await askEngineeringAssistant(input);
    const { executeTool } = generateStructuredMock.mock.calls[0][0];

    const raw = await executeTool({
      name: "run_feasibility_check",
      arguments: { availableBudget: 10 },
    });
    const report = JSON.parse(raw);
    // Known cost: sensor $4 x 1 + microcontroller $15 x 1 = $19. Jumper wires are unpriced.
    expect(report.budget.availableBudget).toBe(10);
    expect(report.budget.knownEstimatedCost).toBe(19);
    expect(report.budget.overrunAmount).toBe(9);
    expect(report.budget.status).toBe("over-budget");
    expect(report.overall).toBe("not-feasible");
    expect(report.resources.missingTools).toEqual(["Soldering iron"]);
  });

  it("returns an error payload for unknown tool names", async () => {
    generateStructuredMock.mockResolvedValue(validAssistantResponse);
    await askEngineeringAssistant(input);
    const { executeTool } = generateStructuredMock.mock.calls[0][0];
    const raw = await executeTool({ name: "some_other_tool", arguments: {} });
    expect(JSON.parse(raw).error).toContain("Unknown tool");
  });

  it("grounds the prompt in the analysis, dependency explanations, and selected alternative", async () => {
    generateStructuredMock.mockResolvedValue(validAssistantResponse);
    await askEngineeringAssistant({
      ...input,
      message: "Why did my design change?",
      projectContext: {
        ...makeAssistantContext(),
        originalIdea: validIdeaRequest.idea,
        projectMode: "team",
        availableSoftware: ["Arduino IDE"],
        engineeringAnalysis: {
          requirements: validEngineeringAnalysis.requirements,
          disciplines: validEngineeringAnalysis.disciplines,
          challenges: validEngineeringAnalysis.challenges,
        },
        dependencies: [
          {
            subsystem: "Alert",
            dependsOn: "Sensing",
            description: "Distance readings from the sensor feed the alert logic.",
            ifUnavailable: "Without distance readings, the alert cannot trigger.",
          },
        ],
        selectedAlternative: {
          alternativeName: "Simplified distance alert",
          reason: "Lower cost and simpler wiring.",
          capabilitiesLost: ["Displaying the live distance value"],
          capabilitiesPreserved: ["Calibrating a sensor"],
        },
        learning: {
          skillsToLearn: ["Basic programming"],
          difficultConcepts: ["Basic programming"],
          prerequisites: ["Reading a simple wiring diagram"],
        },
      },
    });

    const call = generateStructuredMock.mock.calls[0][0];
    expect(call.userPrompt).toContain("measure distance and get a clear alert");
    expect(call.userPrompt).toContain("Noisy distance readings");
    expect(call.userPrompt).toContain("Simplified distance alert");
    expect(call.userPrompt).toContain("Lower cost and simpler wiring.");
    expect(call.userPrompt).toContain("Without distance readings, the alert cannot trigger.");
    expect(call.userPrompt).toContain("Displaying the live distance value");
    expect(call.userPrompt).toContain("Arduino IDE");
    expect(call.systemInstruction).toContain("mention the selected alternative");
  });
});
