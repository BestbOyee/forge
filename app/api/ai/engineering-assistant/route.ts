import { askEngineeringAssistant } from "@/lib/ai/operations";
import { assistantRequestSchema } from "@/lib/validation/assistant";
import {
  handleRouteError,
  jsonOk,
  readJsonBody,
  validationErrorResponse,
} from "@/lib/utils/api";

export const maxDuration = 60;

/**
 * POST /api/ai/engineering-assistant
 * Body: { message, history, projectContext }
 * Response: { reply: AssistantResponse }
 */
export async function POST(request: Request) {
  const bodyResult = await readJsonBody(request);
  if (!bodyResult.ok) return bodyResult.response;

  const validation = assistantRequestSchema.safeParse(bodyResult.body);
  if (!validation.success) return validationErrorResponse(validation.error);

  try {
    const reply = await askEngineeringAssistant({
      message: validation.data.message,
      history: validation.data.history,
      projectContext: validation.data.projectContext,
    });
    return jsonOk({ reply });
  } catch (error) {
    return handleRouteError(error, "engineering-assistant");
  }
}
