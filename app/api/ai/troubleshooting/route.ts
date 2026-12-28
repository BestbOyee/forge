import { suggestTroubleshooting } from "@/lib/ai/operations";
import { troubleshootingRequestSchema } from "@/lib/validation/blueprint-ai";
import {
  handleRouteError,
  jsonOk,
  readJsonBody,
  validationErrorResponse,
} from "@/lib/utils/api";

export const maxDuration = 60;

/**
 * POST /api/ai/troubleshooting
 * Body: { context: TroubleshootingAiContext, deterministic: TroubleshootingDeterministicSummary }
 * Response: { suggestions: TroubleshootingSuggestionResponse }
 *
 * Suggestions are validated and normalized server-side. Hypotheses are only
 * "plausible" or "unverified"; unsafe diagnostic steps are removed.
 */
export async function POST(request: Request) {
  const bodyResult = await readJsonBody(request);
  if (!bodyResult.ok) return bodyResult.response;

  const validation = troubleshootingRequestSchema.safeParse(bodyResult.body);
  if (!validation.success) return validationErrorResponse(validation.error);

  try {
    const suggestions = await suggestTroubleshooting({
      context: validation.data.context,
      deterministic: validation.data.deterministic,
    });
    return jsonOk({ suggestions });
  } catch (error) {
    return handleRouteError(error, "troubleshooting");
  }
}
