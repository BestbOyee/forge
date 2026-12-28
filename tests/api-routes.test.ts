import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  interpretIdeaMock,
  generateBlueprintMock,
  askEngineeringAssistantMock,
  clarifyIdeaMock,
  analyzeIdeaMock,
  generateAlternativesMock,
} = vi.hoisted(() => ({
  interpretIdeaMock: vi.fn(),
  generateBlueprintMock: vi.fn(),
  askEngineeringAssistantMock: vi.fn(),
  clarifyIdeaMock: vi.fn(),
  analyzeIdeaMock: vi.fn(),
  generateAlternativesMock: vi.fn(),
}));

vi.mock("@/lib/ai/operations", () => ({
  interpretIdea: interpretIdeaMock,
  generateBlueprint: generateBlueprintMock,
  askEngineeringAssistant: askEngineeringAssistantMock,
  clarifyIdea: clarifyIdeaMock,
  analyzeIdea: analyzeIdeaMock,
  generateAlternatives: generateAlternativesMock,
}));

import { POST as interpretPOST } from "@/app/api/ai/interpret-idea/route";
import { POST as blueprintPOST } from "@/app/api/ai/generate-blueprint/route";
import { POST as assistantPOST } from "@/app/api/ai/engineering-assistant/route";
import { POST as clarifyPOST } from "@/app/api/ai/clarify-idea/route";
import { POST as analyzePOST } from "@/app/api/ai/analyze-idea/route";
import { POST as alternativesPOST } from "@/app/api/ai/generate-alternatives/route";
import { POST as feasibilityPOST } from "@/app/api/engineering/feasibility/route";
import { AiError } from "@/lib/ai/errors";
import { normalizeBlueprintDraft } from "@/lib/engineering/components/normalize";
import { normalizeAlternativesDraft } from "@/lib/engineering/alternatives/normalize";
import {
  FIXED_TIME,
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

function postJson(path: string, body: unknown): Request {
  return new Request(`http://localhost${path}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

beforeEach(() => {
  interpretIdeaMock.mockReset();
  generateBlueprintMock.mockReset();
  askEngineeringAssistantMock.mockReset();
  clarifyIdeaMock.mockReset();
  analyzeIdeaMock.mockReset();
  generateAlternativesMock.mockReset();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("POST /api/ai/interpret-idea", () => {
  it("returns the interpretation for valid input", async () => {
    interpretIdeaMock.mockResolvedValue(validInterpretation);
    const response = await interpretPOST(postJson("/api/ai/interpret-idea", validIdeaRequest));
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual({ interpretation: validInterpretation });
    expect(interpretIdeaMock).toHaveBeenCalledWith(
      expect.objectContaining({ idea: validIdeaRequest.idea, discipline: "robotics-electronics" }),
    );
  });

  it("returns 400 for invalid JSON", async () => {
    const request = new Request("http://localhost/api/ai/interpret-idea", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{broken",
    });
    const response = await interpretPOST(request);
    expect(response.status).toBe(400);
    const body = await response.json();
    expect(body.error.code).toBe("VALIDATION_ERROR");
    expect(interpretIdeaMock).not.toHaveBeenCalled();
  });

  it("returns 400 with field details for invalid project input", async () => {
    const response = await interpretPOST(
      postJson("/api/ai/interpret-idea", { ...validIdeaRequest, idea: "too short", budget: -3 }),
    );
    expect(response.status).toBe(400);
    const body = await response.json();
    expect(body.error.code).toBe("VALIDATION_ERROR");
    expect(body.error.details.idea).toBeDefined();
    expect(body.error.details.budget).toBeDefined();
    expect(interpretIdeaMock).not.toHaveBeenCalled();
  });

  it("returns a useful 503 error when the API key is missing", async () => {
    interpretIdeaMock.mockRejectedValue(
      new AiError("AI_NOT_CONFIGURED", "AI features are not configured. Set GEMINI_API_KEY in .env.local."),
    );
    const response = await interpretPOST(postJson("/api/ai/interpret-idea", validIdeaRequest));
    expect(response.status).toBe(503);
    const body = await response.json();
    expect(body.error.code).toBe("AI_NOT_CONFIGURED");
    expect(body.error.message).toContain("GEMINI_API_KEY");
  });

  it("returns 429 for rate limits and 504 for timeouts", async () => {
    interpretIdeaMock.mockRejectedValueOnce(new AiError("AI_RATE_LIMITED", "Busy"));
    let response = await interpretPOST(postJson("/api/ai/interpret-idea", validIdeaRequest));
    expect(response.status).toBe(429);

    interpretIdeaMock.mockRejectedValueOnce(new AiError("AI_TIMEOUT", "Slow"));
    response = await interpretPOST(postJson("/api/ai/interpret-idea", validIdeaRequest));
    expect(response.status).toBe(504);
  });

  it("does not crash on unknown errors and hides internals", async () => {
    interpretIdeaMock.mockRejectedValue(new Error("database password leaked"));
    const response = await interpretPOST(postJson("/api/ai/interpret-idea", validIdeaRequest));
    expect(response.status).toBe(500);
    const body = await response.json();
    expect(body.error.code).toBe("INTERNAL_ERROR");
    expect(JSON.stringify(body)).not.toContain("database password");
  });
});

describe("POST /api/ai/clarify-idea", () => {
  it("returns targeted clarifying questions for a valid idea", async () => {
    clarifyIdeaMock.mockResolvedValue(validClarificationResult);
    const response = await clarifyPOST(postJson("/api/ai/clarify-idea", validIdeaRequest));
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual({ clarification: validClarificationResult });
    expect(clarifyIdeaMock).toHaveBeenCalledWith(
      expect.objectContaining({ idea: validIdeaRequest.idea, budget: 50 }),
    );
  });

  it("rejects an invalid idea payload before calling the AI layer", async () => {
    const response = await clarifyPOST(
      postJson("/api/ai/clarify-idea", { ...validIdeaRequest, idea: "drone", discipline: "nope" }),
    );
    expect(response.status).toBe(400);
    expect((await response.json()).error.code).toBe("VALIDATION_ERROR");
    expect(clarifyIdeaMock).not.toHaveBeenCalled();
  });
});

describe("POST /api/ai/analyze-idea", () => {
  const body = {
    interpretation: validInterpretation,
    constraints: validConstraints,
    clarifications: [
      { questionId: "alert-behavior", question: "What should it do?", answer: "Beep below 30 cm." },
    ],
  };

  it("returns the engineering analysis for valid input", async () => {
    analyzeIdeaMock.mockResolvedValue(validEngineeringAnalysis);
    const response = await analyzePOST(postJson("/api/ai/analyze-idea", body));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ analysis: validEngineeringAnalysis });
    expect(analyzeIdeaMock).toHaveBeenCalledWith(
      expect.objectContaining({ clarifications: body.clarifications }),
    );
  });

  it("rejects malformed requests and maps safety blocks to 422", async () => {
    const invalid = await analyzePOST(
      postJson("/api/ai/analyze-idea", { interpretation: {}, constraints: validConstraints }),
    );
    expect(invalid.status).toBe(400);
    expect(analyzeIdeaMock).not.toHaveBeenCalled();

    analyzeIdeaMock.mockRejectedValue(
      new AiError("AI_SAFETY_BLOCKED", "FORGE cannot analyze this idea."),
    );
    const blocked = await analyzePOST(postJson("/api/ai/analyze-idea", body));
    expect(blocked.status).toBe(422);
    expect((await blocked.json()).error.code).toBe("AI_SAFETY_BLOCKED");
  });
});

describe("POST /api/ai/generate-alternatives", () => {
  const blueprint = normalizeBlueprintDraft(validBlueprintDraft);
  const body = {
    interpretation: validInterpretation,
    constraints: validConstraints,
    blueprint,
  };

  it("returns alternatives with deterministic feasibility", async () => {
    const alternatives = normalizeAlternativesDraft(validAlternativeDraft, validConstraints, FIXED_TIME);
    generateAlternativesMock.mockResolvedValue(alternatives);
    const response = await alternativesPOST(postJson("/api/ai/generate-alternatives", body));
    expect(response.status).toBe(200);
    const json = await response.json();
    expect(json.alternatives).toHaveLength(2);
    expect(json.alternatives[0].feasibility.source).toBe("forge-deterministic-engine");
    expect(generateAlternativesMock).toHaveBeenCalledWith(
      expect.objectContaining({ blueprint: expect.objectContaining({ subsystems: expect.any(Array) }) }),
    );
  });

  it("rejects broken blueprint payloads and maps invalid AI responses to 502", async () => {
    const invalid = await alternativesPOST(
      postJson("/api/ai/generate-alternatives", { ...body, blueprint: { subsystems: [] } }),
    );
    expect(invalid.status).toBe(400);
    expect(generateAlternativesMock).not.toHaveBeenCalled();

    generateAlternativesMock.mockRejectedValue(
      new AiError("AI_INVALID_RESPONSE", "Broken alternatives."),
    );
    const failed = await alternativesPOST(postJson("/api/ai/generate-alternatives", body));
    expect(failed.status).toBe(502);
    expect((await failed.json()).error.code).toBe("AI_INVALID_RESPONSE");
  });
});

describe("POST /api/engineering/feasibility", () => {
  const validBody = {
    components: [
      {
        id: "comp-sensor",
        name: "Ultrasonic distance sensor",
        category: "sensors",
        quantity: 1,
        purpose: "Measure distance.",
        whyNeeded: "Distance readings are required.",
        subsystemId: null,
        estimatedCost: 4,
        costBasis: "Rough estimate.",
        specifications: [],
        compatibilityRequirements: [],
        supportingComponents: [],
        verificationStatus: "ai-estimated",
      },
    ],
    availableBudget: 20,
    requiredTools: ["Multimeter"],
    availableTools: ["Multimeter"],
    requiredMaterials: [],
    availableMaterials: [],
    availableTimeHours: 10,
    estimatedDurationHours: 4,
    stagesWithoutTimeEstimate: 0,
    technicalRisks: [],
    requiredSoftware: ["Arduino IDE"],
    availableSoftware: ["Arduino IDE"],
    requiredSkills: ["Basic programming"],
    possessedSkills: ["Basic programming"],
    experienceLevel: "beginner",
    stages: [
      { title: "Assemble the sensor circuit", estimatedDurationHours: 4, requiredComponents: ["comp-sensor"] },
    ],
  };

  it("evaluates feasibility deterministically without AI", async () => {
    const response = await feasibilityPOST(postJson("/api/engineering/feasibility", validBody));
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    const json = await response.json();
    expect(json.report.source).toBe("forge-deterministic-engine");
    expect(json.report.budgetAssessment.status).toBe("within-budget");
    expect(json.report.budgetAssessment.remainingBudget).toBe(16);
    expect(json.report.overallAssessment.status).toBe("feasible");
    expect(json.report.skillAssessment.status).toBe("skills-available");
    expect(json.report.resourceAnalysis.missingSoftware).toEqual([]);
    expect(json.report.timeAnalysis.phases).toHaveLength(1);
    expect(interpretIdeaMock).not.toHaveBeenCalled();
    expect(generateBlueprintMock).not.toHaveBeenCalled();
  });

  it("rejects invalid feasibility input with 400", async () => {
    const response = await feasibilityPOST(
      postJson("/api/engineering/feasibility", { ...validBody, availableBudget: -1 }),
    );
    expect(response.status).toBe(400);
    expect((await response.json()).error.code).toBe("VALIDATION_ERROR");
  });
});

describe("POST /api/ai/generate-blueprint", () => {
  const blueprint = normalizeBlueprintDraft(validBlueprintDraft);

  it("returns a normalized blueprint for valid input", async () => {
    generateBlueprintMock.mockResolvedValue(blueprint);
    const response = await blueprintPOST(
      postJson("/api/ai/generate-blueprint", {
        interpretation: validInterpretation,
        constraints: validConstraints,
      }),
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ blueprint });
    expect(generateBlueprintMock).toHaveBeenCalledTimes(1);
  });

  it("rejects an invalid interpretation payload before calling the AI layer", async () => {
    const response = await blueprintPOST(
      postJson("/api/ai/generate-blueprint", {
        interpretation: { title: "x" },
        constraints: validConstraints,
      }),
    );
    expect(response.status).toBe(400);
    expect(generateBlueprintMock).not.toHaveBeenCalled();
  });

  it("returns 422 when the safety system blocks the idea", async () => {
    generateBlueprintMock.mockRejectedValue(
      new AiError("AI_SAFETY_BLOCKED", "FORGE cannot generate build steps for this idea."),
    );
    const response = await blueprintPOST(
      postJson("/api/ai/generate-blueprint", {
        interpretation: validInterpretation,
        constraints: validConstraints,
      }),
    );
    expect(response.status).toBe(422);
    expect((await response.json()).error.code).toBe("AI_SAFETY_BLOCKED");
  });
});

describe("POST /api/ai/engineering-assistant", () => {
  const validBody = {
    message: "Why do I need the ultrasonic sensor?",
    history: [],
    projectContext: makeAssistantContext(),
  };

  it("returns the structured assistant reply", async () => {
    askEngineeringAssistantMock.mockResolvedValue(validAssistantResponse);
    const response = await assistantPOST(
      postJson("/api/ai/engineering-assistant", validBody),
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ reply: validAssistantResponse });
    expect(askEngineeringAssistantMock).toHaveBeenCalledWith(
      expect.objectContaining({ message: validBody.message }),
    );
  });

  it("rejects empty messages and missing project context", async () => {
    const emptyMessage = await assistantPOST(
      postJson("/api/ai/engineering-assistant", { ...validBody, message: " " }),
    );
    expect(emptyMessage.status).toBe(400);

    const noContext = await assistantPOST(
      postJson("/api/ai/engineering-assistant", { message: "Hello", history: [] }),
    );
    expect(noContext.status).toBe(400);
    expect(askEngineeringAssistantMock).not.toHaveBeenCalled();
  });

  it("maps network failures to 502", async () => {
    askEngineeringAssistantMock.mockRejectedValue(
      new AiError("AI_NETWORK", "FORGE could not reach the AI service."),
    );
    const response = await assistantPOST(
      postJson("/api/ai/engineering-assistant", validBody),
    );
    expect(response.status).toBe(502);
    expect((await response.json()).error.code).toBe("AI_NETWORK");
  });
});
