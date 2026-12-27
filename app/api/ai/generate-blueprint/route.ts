import { generateBlueprint } from "@/lib/ai/operations";
import { blueprintRequestSchema } from "@/lib/validation/project-input";
import {
  handleRouteError,
  jsonOk,
  readJsonBody,
  validationErrorResponse,
} from "@/lib/utils/api";

export const maxDuration = 60;

/**
 * POST /api/ai/generate-blueprint
 * Body: { interpretation: IdeaInterpretation, constraints: ProjectConstraints }
 * Response: { blueprint: EngineeringBlueprint } (normalized, deterministic IDs)
 */
export async function POST(request: Request) {
  const bodyResult = await readJsonBody(request);
  if (!bodyResult.ok) return bodyResult.response;

  const validation = blueprintRequestSchema.safeParse(bodyResult.body);
  if (!validation.success) return validationErrorResponse(validation.error);

  try {
    const blueprint = await generateBlueprint({
      interpretation: validation.data.interpretation,
      constraints: validation.data.constraints,
    });
    return jsonOk({ blueprint });
  } catch (error) {
    return handleRouteError(error, "generate-blueprint");
  }
}
