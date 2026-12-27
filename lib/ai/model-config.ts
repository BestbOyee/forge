import { AiError } from "@/lib/ai/errors";

/**
 * Verified stable Gemini model at the time of implementation (December 2026).
 * Gemini 3.5 Flash-Lite is listed as a stable model in the Gemini API model
 * catalogue and was verified live with the Interactions API, JSON-schema
 * structured output, and function tools. Schema-constrained requests on other
 * available models (Gemini Helium, Gemini 4 Hydrogen) stalled during testing,
 * so Flash-Lite is the default. It is fast and supports larger models later.
 *
 * Change the model with the GEMINI_MODEL environment variable; no code change
 * is needed. A missing GEMINI_MODEL uses this verified default. An explicitly
 * configured model is never replaced silently.
 */
export const DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite";

/** Upper bound for a single Gemini request, including tool rounds. */
export const DEFAULT_AI_TIMEOUT_MS = 60_000;

/** Reasoning level passed to Gemini's generation config for these tasks. */
export const AI_THINKING_LEVEL = "low" as const;

export interface AiModelConfig {
  apiKey: string;
  model: string;
}

/**
 * Read and validate server-side AI settings from an environment object.
 * Pass a custom object in tests. The API key is never logged or returned to clients.
 */
export function getAiModelConfig(
  env: Record<string, string | undefined> = process.env,
): AiModelConfig {
  const apiKey = env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new AiError(
      "AI_NOT_CONFIGURED",
      "AI features are not configured. Set GEMINI_API_KEY in .env.local and restart the server.",
    );
  }

  const model = env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL;
  return { apiKey, model };
}
