import { interpretIdea } from "@/lib/ai/operations";
import { projectIdeaRequestSchema } from "@/lib/validation/project-input";
import {
  handleRouteError,
  jsonOk,
  readJsonBody,
  validationErrorResponse,
} from "@/lib/utils/api";

export const maxDuration = 60;

/**
 * POST /api/ai/interpret-idea
 * Body: ProjectIdeaRequest
 * Response: { interpretation: IdeaInterpretation }
 */
export async function POST(request: Request) {
  const bodyResult = await readJsonBody(request);
  if (!bodyResult.ok) return bodyResult.response;

  const validation = projectIdeaRequestSchema.safeParse(bodyResult.body);
  if (!validation.success) return validationErrorResponse(validation.error);

  try {
    const interpretation = await interpretIdea(validation.data);
    return jsonOk({ interpretation });
  } catch (error) {
    return handleRouteError(error, "interpret-idea");
  }
}
