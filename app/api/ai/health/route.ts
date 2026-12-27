import { connection } from "next/server";
import { getAiModelConfig } from "@/lib/ai/model-config";
import { jsonOk } from "@/lib/utils/api";

export const maxDuration = 10;

/**
 * GET /api/ai/health
 *
 * Reports whether the server-side Gemini configuration is present.
 * Never returns the API key (or any part of it) and never calls Gemini.
 */
export async function GET() {
  // Read the environment at request time so serverless deployments report
  // their current configuration instead of a value frozen at build time.
  await connection();

  try {
    const { model } = getAiModelConfig();
    return jsonOk({
      status: "ok",
      provider: "google-gemini",
      configured: true,
      model,
    });
  } catch {
    return jsonOk(
      {
        status: "not-configured",
        provider: "google-gemini",
        configured: false,
        model: null,
        message:
          "Gemini configuration is missing or invalid. Set GEMINI_API_KEY in the server environment and check GEMINI_MODEL.",
      },
      503,
    );
  }
}
