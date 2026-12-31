import { askStudioAssistant } from "@/lib/ai/operations";
import { studioAiRequestSchema } from "@/lib/validation/studio-ai";
import {
  handleRouteError,
  jsonOk,
  readJsonBody,
  validationErrorResponse,
} from "@/lib/utils/api";

export const maxDuration = 60;

/**
 * POST /api/ai/studio-assistant
 * Body: StudioAiRequest (message, history, designContext, projectContext, activeProposal, availableTools)
 * Response: { reply: StudioAiAssistantReply }
 *
 * The assistant reads the structured design context and deterministic tools,
 * and returns text plus an optional validated design proposal. It never
 * mutates the authoritative design; the browser shows the proposal for review.
 */
export async function POST(request: Request) {
  const bodyResult = await readJsonBody(request, { maxBytes: 400_000 });
  if (!bodyResult.ok) return bodyResult.response;

  const validation = studioAiRequestSchema.safeParse(bodyResult.body);
  if (!validation.success) return validationErrorResponse(validation.error);

  try {
    const reply = await askStudioAssistant({
      message: validation.data.message,
      history: validation.data.history,
      designContext: validation.data.designContext,
      projectContext: validation.data.projectContext,
      activeProposal: validation.data.activeProposal,
      availableTools: validation.data.availableTools,
    });
    return jsonOk({ reply });
  } catch (error) {
    return handleRouteError(error, "studio-assistant");
  }
}
