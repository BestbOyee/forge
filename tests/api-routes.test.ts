import { beforeEach, describe, expect, it, vi } from "vitest";

const { interpretIdeaMock, generateBlueprintMock, askEngineeringAssistantMock } = vi.hoisted(() => ({
  interpretIdeaMock: vi.fn(),
  generateBlueprintMock: vi.fn(),
  askEngineeringAssistantMock: vi.fn(),
}));

vi.mock("@/lib/ai/operations", () => ({
  interpretIdea: interpretIdeaMock,
  generateBlueprint: generateBlueprintMock,
  askEngineeringAssistant: askEngineeringAssistantMock,
}));

import { POST as interpretPOST } from "@/app/api/ai/interpret-idea/route";
import { POST as blueprintPOST } from "@/app/api/ai/generate-blueprint/route";
import { POST as assistantPOST } from "@/app/api/ai/engineering-assistant/route";
import { AiError } from "@/lib/ai/errors";
import { normalizeBlueprintDraft } from "@/lib/engineering/components/normalize";
import {
  makeAssistantContext,
  validAssistantResponse,
  validBlueprintDraft,
  validConstraints,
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
