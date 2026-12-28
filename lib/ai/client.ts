import "server-only";

import { GoogleGenAI } from "@google/genai";
import type { z } from "zod";
import { AiError, logAiError } from "@/lib/ai/errors";
import {
  AI_THINKING_LEVEL,
  DEFAULT_AI_TIMEOUT_MS,
  getAiModelConfig,
} from "@/lib/ai/model-config";
import { toGeminiJsonSchema } from "@/lib/ai/schemas/json-schema";

/* -------------------------------------------------------------------------- */
/* One reusable, server-only Gemini client                                    */
/* -------------------------------------------------------------------------- */

let cachedClient: { apiKey: string; client: GoogleGenAI } | null = null;

/**
 * Return the shared Google Gen AI client. The client is created once per
 * server process (or recreated only if the configured key changes).
 */
export function getGeminiClient(apiKey: string): GoogleGenAI {
  if (!apiKey) {
    throw new AiError("AI_NOT_CONFIGURED", "AI features are not configured on the server.");
  }
  if (!cachedClient || cachedClient.apiKey !== apiKey) {
    cachedClient = { apiKey, client: new GoogleGenAI({ apiKey }) };
  }
  return cachedClient.client;
}

/** Test helper only. Clears the cached SDK client. */
export function resetGeminiClientCache(): void {
  cachedClient = null;
}

/* -------------------------------------------------------------------------- */
/* Error classification and timeout handling                                  */
/* -------------------------------------------------------------------------- */

type ProviderErrorLike = {
  status?: unknown;
  code?: unknown;
  name?: unknown;
  message?: unknown;
};

/** Convert any SDK, network, or timeout failure into a user-safe AiError. */
export function classifyAiError(error: unknown): AiError {
  if (error instanceof AiError) return error;

  const providerError = (error ?? {}) as ProviderErrorLike;
  const status =
    typeof providerError.status === "number"
      ? providerError.status
      : typeof providerError.code === "number"
        ? providerError.code
        : undefined;
  const name = typeof providerError.name === "string" ? providerError.name : "";
  const message = typeof providerError.message === "string" ? providerError.message : "";

  if (
    status === 401 ||
    status === 403 ||
    /api[\s_-]?key|unauthenticated|permission[\s_-]?denied|unauthorized|invalid credential/i.test(message)
  ) {
    return new AiError(
      "AI_AUTH_FAILED",
      "The AI service rejected the server credentials. Check GEMINI_API_KEY and try again.",
      { cause: error },
    );
  }

  if (status === 429 || /rate limit|resource[\s_-]?exhausted|quota|too many requests/i.test(message)) {
    return new AiError(
      "AI_RATE_LIMITED",
      "The AI service is busy right now. Wait a moment and try again.",
      { cause: error },
    );
  }

  if (
    status === 408 ||
    status === 504 ||
    name === "TimeoutError" ||
    /timed? ?out|timeout|aborted|deadline exceeded/i.test(message)
  ) {
    return new AiError(
      "AI_TIMEOUT",
      "The AI service took too long to respond. Please try again.",
      { cause: error },
    );
  }

  if (
    status === 400 ||
    status === 404 ||
    /invalid_argument|not found|model .* is not|unsupported/i.test(message)
  ) {
    return new AiError(
      "AI_REQUEST_REJECTED",
      "The AI service rejected the request. Check that GEMINI_MODEL names an available model and try again.",
      { cause: error },
    );
  }

  if (status !== undefined && status >= 500) {
    return new AiError(
      "AI_UNAVAILABLE",
      "The AI service is temporarily unavailable. Please try again.",
      { cause: error },
    );
  }

  if (
    name === "TypeError" ||
    name === "FetchError" ||
    /fetch failed|network|econn|enotfound|socket|connection|dns/i.test(message)
  ) {
    return new AiError(
      "AI_NETWORK",
      "FORGE could not reach the AI service. Check the internet connection and try again.",
      { cause: error },
    );
  }

  return new AiError(
    "AI_UNAVAILABLE",
    "The AI service is temporarily unavailable. Please try again.",
    { cause: error },
  );
}

function timeoutError(): AiError {
  return new AiError(
    "AI_TIMEOUT",
    "The AI service took too long to respond. Please try again.",
  );
}

function remainingTimeOrThrow(deadline: number): number {
  const remaining = deadline - Date.now();
  if (remaining <= 0) throw timeoutError();
  return remaining;
}

async function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(timeoutError()), Math.max(1, timeoutMs));
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/* -------------------------------------------------------------------------- */
/* Structured generation with optional function tool rounds                  */
/* -------------------------------------------------------------------------- */

interface FunctionCallLike {
  type: "function_call";
  id: string;
  name: string;
  arguments?: Record<string, unknown>;
}

interface InteractionLike {
  id: string;
  status: string;
  output_text?: string;
  steps?: Array<FunctionCallLike | { type: string; [key: string]: unknown }>;
}

interface ToolResultLike {
  type: "function_result";
  name: string;
  call_id: string;
  result: string;
  is_error?: boolean;
}

export interface AiFunctionTool {
  name: string;
  description: string;
  /** JSON Schema for the tool parameters (object type). */
  parameters: Record<string, unknown>;
}

export interface StructuredGenerationOptions<T> {
  systemInstruction: string;
  userPrompt: string;
  schema: z.ZodType<T>;
  /** Short name used in logs. */
  operation: string;
  temperature?: number;
  maxOutputTokens?: number;
  /** Overall time budget in milliseconds for the whole call, including tool rounds. */
  timeoutMs?: number;
  tools?: AiFunctionTool[];
  executeTool?: (call: {
    name: string;
    arguments: Record<string, unknown>;
  }) => Promise<string> | string;
  maxToolRounds?: number;
}

const MAX_TOOL_ROUNDS_DEFAULT = 2;

function invalidResponseError(detail: string): AiError {
  return new AiError(
    "AI_INVALID_RESPONSE",
    "The AI service returned an unexpected response. Please try again.",
    { cause: new Error(detail) },
  );
}

function assertCompleted(status: string): void {
  if (status === "failed" || status === "cancelled" || status === "budget_exceeded") {
    throw new AiError(
      "AI_UNAVAILABLE",
      "The AI service could not complete the request. Please try again.",
    );
  }
}

/**
 * Call Gemini with a structured output schema and validate the result locally.
 *
 * - Uses the server-side Interactions API with a JSON schema response format.
 * - Supports bounded function-tool rounds (used by the contextual assistant
 *   to run deterministic feasibility scenarios).
 * - Handles invalid JSON, schema mismatches, empty responses, timeouts, rate
 *   limits, auth failures, and network failures with user-safe errors.
 */
export async function generateStructured<T>(
  options: StructuredGenerationOptions<T>,
): Promise<T> {
  const config = getAiModelConfig();
  const ai = getGeminiClient(config.apiKey);
  const timeoutMs = options.timeoutMs ?? DEFAULT_AI_TIMEOUT_MS;
  const deadline = Date.now() + timeoutMs;
  const maxToolRounds = options.maxToolRounds ?? MAX_TOOL_ROUNDS_DEFAULT;

  const tools = options.tools?.map((tool) => ({
    type: "function" as const,
    name: tool.name,
    description: tool.description,
    parameters: tool.parameters,
  }));

  const responseFormat = {
    type: "text" as const,
    mime_type: "application/json",
    schema: toGeminiJsonSchema(options.schema),
  };

  const generationConfig = {
    temperature: options.temperature ?? 0.4,
    max_output_tokens: options.maxOutputTokens ?? 4096,
    thinking_level: AI_THINKING_LEVEL,
  };

  const requestBase = {
    model: config.model,
    input: options.userPrompt,
    response_format: responseFormat,
    generation_config: generationConfig,
    ...(tools && tools.length > 0 ? { tools } : {}),
  };

  let interaction: InteractionLike;
  try {
    const remaining = remainingTimeOrThrow(deadline);
    interaction = (await withTimeout(
      ai.interactions.create(
        {
          ...requestBase,
          system_instruction: options.systemInstruction,
        },
        { timeout_ms: remaining },
      ),
      remaining,
    )) as unknown as InteractionLike;
  } catch (error) {
    const aiError = classifyAiError(error);
    logAiError(aiError, options.operation);
    throw aiError;
  }

  for (let round = 0; round <= maxToolRounds; round += 1) {
    assertCompleted(interaction.status);

    const steps = interaction.steps ?? [];
    const toolCalls = steps.filter(
      (step): step is FunctionCallLike => step.type === "function_call",
    );
    if (toolCalls.length === 0) break;

    if (!options.executeTool || !tools || tools.length === 0) {
      const error = invalidResponseError("Model requested a tool call, but no tools are allowed.");
      logAiError(error, options.operation);
      throw error;
    }
    if (round === maxToolRounds) {
      const error = invalidResponseError("Model exceeded the maximum number of tool rounds.");
      logAiError(error, options.operation);
      throw error;
    }

    const toolResults: ToolResultLike[] = await Promise.all(
      toolCalls.map(async (call): Promise<ToolResultLike> => {
        const args =
          call.arguments && typeof call.arguments === "object"
            ? call.arguments
            : {};
        try {
          const result = await options.executeTool!({ name: call.name, arguments: args });
          return {
            type: "function_result",
            name: call.name,
            call_id: call.id,
            result: typeof result === "string" ? result : JSON.stringify(result),
          };
        } catch {
          return {
            type: "function_result",
            name: call.name,
            call_id: call.id,
            result:
              "The deterministic check could not run. Tell the student the check failed and continue with the available project data.",
            is_error: true,
          };
        }
      }),
    );

    try {
      const remaining = remainingTimeOrThrow(deadline);
      interaction = (await withTimeout(
        ai.interactions.create(
          {
            model: config.model,
            previous_interaction_id: interaction.id,
            input: toolResults,
            response_format: responseFormat,
            generation_config: generationConfig,
            ...(tools.length > 0 ? { tools } : {}),
          },
          { timeout_ms: remaining },
        ),
        remaining,
      )) as unknown as InteractionLike;
    } catch (error) {
      const aiError = classifyAiError(error);
      logAiError(aiError, options.operation);
      throw aiError;
    }
  }

  assertCompleted(interaction.status);

  const outputText = interaction.output_text;
  if (typeof outputText !== "string" || outputText.trim().length === 0) {
    const error = invalidResponseError("Model returned no output text.");
    logAiError(error, options.operation);
    throw error;
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(outputText);
  } catch {
    const error = invalidResponseError("Model returned invalid JSON.");
    logAiError(error, options.operation);
    throw error;
  }

  const parsed = options.schema.safeParse(parsedJson);
  if (!parsed.success) {
    const failedPaths = parsed.error.issues
      .slice(0, 5)
      .map((issue) => issue.path.join(".") || "(root)")
      .join(", ");
    const error = invalidResponseError(`Schema validation failed at: ${failedPaths}`);
    console.error(`[forge-ai] invalid-response detail: ${failedPaths}`);
    logAiError(error, options.operation);
    throw error;
  }

  return parsed.data;
}
