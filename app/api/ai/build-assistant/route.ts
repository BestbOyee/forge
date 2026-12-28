import { askBuildAssistant } from "@/lib/ai/operations";
import { buildAssistantRequestSchema } from "@/lib/validation/build-ai";
import {
  handleRouteError,
  jsonOk,
  readJsonBody,
  validationErrorResponse,
} from "@/lib/utils/api";

export const maxDuration = 60;

/**
 * POST /api/ai/build-assistant
 * Body: { context: BuildAssistantContext }
 * Response: { analysis: BuildAssistantResponse }
 *
 * Gemini explains and suggests only. The deterministic engineering layer
 * supplies all measurements, comparisons, dependencies, and test status.
 * Responses are validated server-side; conflicting or unsafe suggestions are
 * removed or rejected, and deterministic evidence is appended by the server.
 */
export async function POST(request: Request) {
  const bodyResult = await readJsonBody(request);
  if (!bodyResult.ok) return bodyResult.response;

  const validation = buildAssistantRequestSchema.safeParse(bodyResult.body);
  if (!validation.success) return validationErrorResponse(validation.error);

  try {
    const analysis = await askBuildAssistant({ context: validation.data.context });
    return jsonOk({ analysis });
  } catch (error) {
    return handleRouteError(error, "build-assistant");
  }
}
