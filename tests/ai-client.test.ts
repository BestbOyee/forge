import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

const { createMock, ctorMock } = vi.hoisted(() => ({
  createMock: vi.fn(),
  ctorMock: vi.fn(),
}));

vi.mock("@google/genai", () => ({
  GoogleGenAI: class MockGoogleGenAI {
    interactions = { create: createMock };
    constructor(options: unknown) {
      ctorMock(options);
    }
  },
}));

import {
  classifyAiError,
  generateStructured,
  resetGeminiClientCache,
} from "@/lib/ai/client";
import { AiError } from "@/lib/ai/errors";
import { DEFAULT_GEMINI_MODEL, getAiModelConfig } from "@/lib/ai/model-config";
import { assistantResponseSchema } from "@/lib/ai/schemas/assistant-schema";
import { validAssistantResponse } from "./fixtures";

const originalKey = process.env.GEMINI_API_KEY;
const originalModel = process.env.GEMINI_MODEL;

function completed(outputText: string, extra: Record<string, unknown> = {}) {
  return { id: "int-1", status: "completed", output_text: outputText, steps: [], ...extra };
}

const validReply = JSON.stringify(validAssistantResponse);

beforeEach(() => {
  createMock.mockReset();
  ctorMock.mockReset();
  resetGeminiClientCache();
  process.env.GEMINI_API_KEY = "test-key-not-real";
  delete process.env.GEMINI_MODEL;
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  resetGeminiClientCache();
  if (originalKey === undefined) delete process.env.GEMINI_API_KEY;
  else process.env.GEMINI_API_KEY = originalKey;
  if (originalModel === undefined) delete process.env.GEMINI_MODEL;
  else process.env.GEMINI_MODEL = originalModel;
});

describe("model configuration", () => {
  it("throws a clear configuration error when the API key is missing", () => {
    expect(() => getAiModelConfig({})).toThrowError(AiError);
    try {
      getAiModelConfig({});
    } catch (error) {
      expect(error).toBeInstanceOf(AiError);
      expect((error as AiError).code).toBe("AI_NOT_CONFIGURED");
      expect((error as AiError).httpStatus).toBe(503);
      expect((error as AiError).userMessage).toContain("GEMINI_API_KEY");
      expect((error as AiError).userMessage).not.toMatch(/sk-|AIza/);
    }
  });

  it("uses the verified default model when GEMINI_MODEL is not set", () => {
    expect(getAiModelConfig({ GEMINI_API_KEY: "  test-key  " })).toEqual({
      apiKey: "test-key",
      model: DEFAULT_GEMINI_MODEL,
    });
    expect(DEFAULT_GEMINI_MODEL).toBe("gemini-3.5-flash-lite");
  });

  it("uses a configured GEMINI_MODEL without substitution", () => {
    expect(getAiModelConfig({ GEMINI_API_KEY: "k", GEMINI_MODEL: "my-custom-model" }).model).toBe(
      "my-custom-model",
    );
  });

  it("rejects an invalid GEMINI_MODEL value with a clear configuration error", () => {
    try {
      getAiModelConfig({ GEMINI_API_KEY: "k", GEMINI_MODEL: "not a model!" });
      throw new Error("Expected getAiModelConfig to fail");
    } catch (error) {
      expect(error).toBeInstanceOf(AiError);
      expect((error as AiError).code).toBe("AI_NOT_CONFIGURED");
      expect((error as AiError).userMessage).toContain("GEMINI_MODEL");
    }
  });
});

describe("classifyAiError", () => {
  it("maps provider statuses to safe error codes", () => {
    expect(classifyAiError({ status: 401 }).code).toBe("AI_AUTH_FAILED");
    expect(classifyAiError({ status: 403 }).code).toBe("AI_AUTH_FAILED");
    expect(classifyAiError({ status: 429 }).code).toBe("AI_RATE_LIMITED");
    expect(classifyAiError({ status: 404 }).code).toBe("AI_REQUEST_REJECTED");
    expect(classifyAiError({ status: 400 }).code).toBe("AI_REQUEST_REJECTED");
    expect(classifyAiError({ status: 503 }).code).toBe("AI_UNAVAILABLE");
    expect(classifyAiError(new TypeError("fetch failed")).code).toBe("AI_NETWORK");
    expect(classifyAiError({ name: "TimeoutError" }).code).toBe("AI_TIMEOUT");
  });

  it("passes existing AiError instances through unchanged", () => {
    const original = new AiError("AI_SAFETY_BLOCKED", "Blocked");
    expect(classifyAiError(original)).toBe(original);
  });
});

describe("generateStructured", () => {
  const baseOptions = {
    systemInstruction: "You are a test assistant.",
    userPrompt: "Respond with JSON.",
    schema: assistantResponseSchema,
    operation: "test-operation",
  };

  it("calls Gemini with structured output settings and returns validated data", async () => {
    createMock.mockResolvedValue(completed(validReply));

    const result = await generateStructured(baseOptions);

    expect(result).toEqual(validAssistantResponse);
    expect(ctorMock).toHaveBeenCalledWith({ apiKey: "test-key-not-real" });
    expect(createMock).toHaveBeenCalledTimes(1);
    const request = createMock.mock.calls[0][0];
    expect(request.model).toBe(DEFAULT_GEMINI_MODEL);
    expect(request.system_instruction).toBe("You are a test assistant.");
    expect(request.input).toBe("Respond with JSON.");
    expect(request.response_format.mime_type).toBe("application/json");
    expect(request.response_format.type).toBe("text");
    expect(request.response_format.schema.type).toBe("object");
    expect(request.response_format.schema.$schema).toBeUndefined();
    expect(request.generation_config.temperature).toBe(0.4);
  });

  it("uses GEMINI_MODEL when configured", async () => {
    process.env.GEMINI_MODEL = "configured-model";
    createMock.mockResolvedValue(completed(validReply));
    await generateStructured(baseOptions);
    expect(createMock.mock.calls[0][0].model).toBe("configured-model");
  });

  it("refuses to call the API when credentials are missing", async () => {
    delete process.env.GEMINI_API_KEY;
    await expect(generateStructured(baseOptions)).rejects.toMatchObject({
      code: "AI_NOT_CONFIGURED",
    });
    expect(createMock).not.toHaveBeenCalled();
  });

  it("rejects invalid JSON with a useful error", async () => {
    createMock.mockResolvedValue(completed("not valid json {"));
    await expect(generateStructured(baseOptions)).rejects.toMatchObject({
      code: "AI_INVALID_RESPONSE",
      httpStatus: 502,
    });
  });

  it("rejects JSON that does not match the schema", async () => {
    createMock.mockResolvedValue(completed(JSON.stringify({ answer: 42 })));
    await expect(generateStructured(baseOptions)).rejects.toMatchObject({
      code: "AI_INVALID_RESPONSE",
    });
  });

  it("rejects empty responses", async () => {
    createMock.mockResolvedValue(completed("   "));
    await expect(generateStructured(baseOptions)).rejects.toMatchObject({
      code: "AI_INVALID_RESPONSE",
    });
  });

  it("rejects responses with a failed interaction status", async () => {
    createMock.mockResolvedValue({
      id: "int-1",
      status: "failed",
      output_text: validReply,
      steps: [],
    });
    await expect(generateStructured(baseOptions)).rejects.toMatchObject({
      code: "AI_UNAVAILABLE",
    });
  });

  it("times out slow requests", async () => {
    createMock.mockImplementation(() => new Promise(() => {}));
    await expect(generateStructured({ ...baseOptions, timeoutMs: 20 })).rejects.toMatchObject({
      code: "AI_TIMEOUT",
      httpStatus: 504,
    });
  });

  it("passes a request timeout to the SDK within the overall budget", async () => {
    createMock.mockResolvedValue(completed(validReply));
    await generateStructured({ ...baseOptions, timeoutMs: 5_000 });
    const requestOptions = createMock.mock.calls[0][1];
    expect(typeof requestOptions.timeout_ms).toBe("number");
    expect(requestOptions.timeout_ms).toBeGreaterThan(0);
    expect(requestOptions.timeout_ms).toBeLessThanOrEqual(5_000);
  });

  it("uses one shared time budget across tool rounds", async () => {
    let round = 0;
    createMock.mockImplementation(async () => {
      round += 1;
      if (round === 1) {
        await new Promise((resolve) => setTimeout(resolve, 30));
        return {
          id: "int-1",
          status: "requires_action",
          steps: [
            { type: "function_call", id: "call-1", name: "run_feasibility_check", arguments: {} },
          ],
        };
      }
      return new Promise(() => {});
    });
    const startedAt = Date.now();
    await expect(
      generateStructured({
        ...baseOptions,
        timeoutMs: 80,
        tools: [{ name: "run_feasibility_check", description: "check", parameters: {} }],
        executeTool: () => "{}",
      }),
    ).rejects.toMatchObject({ code: "AI_TIMEOUT" });
    expect(Date.now() - startedAt).toBeLessThan(500);
    const firstBudget = createMock.mock.calls[0][1].timeout_ms as number;
    const secondBudget = createMock.mock.calls[1][1].timeout_ms as number;
    expect(secondBudget).toBeLessThan(firstBudget);
  });

  it("maps rate limit, auth, network, and server failures", async () => {
    createMock.mockRejectedValueOnce(Object.assign(new Error("Too Many Requests"), { status: 429 }));
    await expect(generateStructured(baseOptions)).rejects.toMatchObject({ code: "AI_RATE_LIMITED" });

    createMock.mockRejectedValueOnce(
      Object.assign(new Error("API key not valid. Please pass a valid API key."), { status: 400 }),
    );
    await expect(generateStructured(baseOptions)).rejects.toMatchObject({ code: "AI_AUTH_FAILED" });

    createMock.mockRejectedValueOnce(new TypeError("fetch failed"));
    await expect(generateStructured(baseOptions)).rejects.toMatchObject({ code: "AI_NETWORK" });

    createMock.mockRejectedValueOnce(Object.assign(new Error("Service unavailable"), { status: 503 }));
    await expect(generateStructured(baseOptions)).rejects.toMatchObject({ code: "AI_UNAVAILABLE" });
  });

  it("never exposes the API key in thrown error messages", async () => {
    process.env.GEMINI_API_KEY = "super-secret-test-key";
    createMock.mockRejectedValue(
      Object.assign(new Error("API key super-secret-test-key is invalid"), { status: 401 }),
    );
    try {
      await generateStructured(baseOptions);
      throw new Error("Expected generateStructured to fail");
    } catch (error) {
      expect(error).toBeInstanceOf(AiError);
      const aiError = error as AiError;
      expect(aiError.message).not.toContain("super-secret-test-key");
      expect(aiError.userMessage).not.toContain("super-secret-test-key");
    }
  });

  it("runs a tool round and sends the function result back to the model", async () => {
    const executeTool = vi.fn().mockReturnValue('{"overall":"not-feasible"}');
    createMock
      .mockResolvedValueOnce({
        id: "int-1",
        status: "requires_action",
        output_text: "",
        steps: [
          {
            type: "function_call",
            id: "call-1",
            name: "run_feasibility_check",
            arguments: { availableBudget: 10 },
          },
        ],
      })
      .mockResolvedValueOnce(completed(validReply));

    const result = await generateStructured({
      ...baseOptions,
      tools: [
        {
          name: "run_feasibility_check",
          description: "Run a deterministic check.",
          parameters: { type: "object", properties: {}, additionalProperties: false },
        },
      ],
      executeTool,
    });

    expect(result).toEqual(validAssistantResponse);
    expect(executeTool).toHaveBeenCalledWith({
      name: "run_feasibility_check",
      arguments: { availableBudget: 10 },
    });
    expect(createMock).toHaveBeenCalledTimes(2);
    const followUp = createMock.mock.calls[1][0];
    expect(followUp.previous_interaction_id).toBe("int-1");
    expect(followUp.input).toEqual([
      {
        type: "function_result",
        name: "run_feasibility_check",
        call_id: "call-1",
        result: '{"overall":"not-feasible"}',
      },
    ]);
    expect(followUp.response_format.mime_type).toBe("application/json");
    expect(followUp.tools).toHaveLength(1);
  });

  it("returns a tool error result instead of crashing when a tool fails", async () => {
    const executeTool = vi.fn().mockImplementation(() => {
      throw new Error("tool failed");
    });
    createMock
      .mockResolvedValueOnce({
        id: "int-1",
        status: "requires_action",
        steps: [{ type: "function_call", id: "call-1", name: "run_feasibility_check", arguments: {} }],
      })
      .mockResolvedValueOnce(completed(validReply));

    const result = await generateStructured({
      ...baseOptions,
      tools: [{ name: "run_feasibility_check", description: "check", parameters: {} }],
      executeTool,
    });

    expect(result).toEqual(validAssistantResponse);
    const followUpInput = createMock.mock.calls[1][0].input;
    expect(followUpInput[0].is_error).toBe(true);
    expect(followUpInput[0].result).toContain("could not run");
  });

  it("stops when the model exceeds the allowed tool rounds", async () => {
    const toolStep = {
      type: "function_call",
      id: "call-1",
      name: "run_feasibility_check",
      arguments: {},
    };
    createMock.mockResolvedValue({
      id: "int-1",
      status: "requires_action",
      steps: [toolStep],
    });
    await expect(
      generateStructured({
        ...baseOptions,
        tools: [{ name: "run_feasibility_check", description: "check", parameters: {} }],
        executeTool: () => "{}",
        maxToolRounds: 1,
      }),
    ).rejects.toMatchObject({ code: "AI_INVALID_RESPONSE" });
  });

  it("works with any Zod schema, including nested objects", async () => {
    const schema = z.object({
      title: z.string(),
      scores: z.array(z.number()),
    });
    createMock.mockResolvedValue(completed(JSON.stringify({ title: "Test", scores: [1, 2] })));
    const result = await generateStructured({ ...baseOptions, schema });
    expect(result).toEqual({ title: "Test", scores: [1, 2] });
    expect(createMock.mock.calls[0][0].response_format.schema.properties.scores.type).toBe("array");
  });
});
