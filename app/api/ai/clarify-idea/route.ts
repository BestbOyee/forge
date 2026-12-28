import { clarifyIdea } from "@/lib/ai/operations";
import { projectIdeaRequestSchema } from "@/lib/validation/project-input";
import {
  handleRouteError,
  jsonOk,
  readJsonBody,
  validationErrorResponse,
} from "@/lib/utils/api";

export const maxDuration = 60;

/**
 * POST /api/ai/clarify-idea
 * Body: ProjectIdeaRequest
 * Response: { clarification: ClarifyingQuestionsResult }
 */
export async function POST(request: Request) {
  const bodyResult = await readJsonBody(request);
  if (!bodyResult.ok) return bodyResult.response;

  const validation = projectIdeaRequestSchema.safeParse(bodyResult.body);
  if (!validation.success) return validationErrorResponse(validation.error);

  try {
    const clarification = await clarifyIdea(validation.data);
    return jsonOk({ clarification });
  } catch (error) {
    return handleRouteError(error, "clarify-idea");
  }
}
