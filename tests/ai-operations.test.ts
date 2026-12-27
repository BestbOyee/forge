import { beforeEach, describe, expect, it, vi } from "vitest";

const { generateStructuredMock } = vi.hoisted(() => ({
  generateStructuredMock: vi.fn(),
}));

vi.mock("@/lib/ai/client", () => ({
  generateStructured: generateStructuredMock,
}));

import {
  askEngineeringAssistant,
  generateBlueprint,
  interpretIdea,
} from "@/lib/ai/operations";
import { AiError } from "@/lib/ai/errors";
import {
  makeAssistantContext,
  validAssistantResponse,
  validBlueprintDraft,
  validConstraints,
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
});
