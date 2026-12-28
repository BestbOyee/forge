import { analyzeIdea } from "@/lib/ai/operations";
import { analyzeIdeaRequestSchema } from "@/lib/validation/project-input";
import {
  handleRouteError,
  jsonOk,
  readJsonBody,
  validationErrorResponse,
} from "@/lib/utils/api";

export const maxDuration = 60;

/**
 * POST /api/ai/analyze-idea
 * Body: { interpretation, constraints, clarifications? }
 * Response: { analysis: EngineeringAnalysis }
 */
export async function POST(request: Request) {
  const bodyResult = await readJsonBody(request);
  if (!bodyResult.ok) return bodyResult.response;

  const validation = analyzeIdeaRequestSchema.safeParse(bodyResult.body);
  if (!validation.success) return validationErrorResponse(validation.error);

  try {
    const analysis = await analyzeIdea({
      interpretation: validation.data.interpretation,
      constraints: validation.data.constraints,
      clarifications: validation.data.clarifications,
    });
    return jsonOk({ analysis });
  } catch (error) {
    return handleRouteError(error, "analyze-idea");
  }
}
