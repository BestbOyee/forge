import { generateAlternatives } from "@/lib/ai/operations";
import { generateAlternativesRequestSchema } from "@/lib/validation/project-input";
import {
  handleRouteError,
  jsonOk,
  readJsonBody,
  validationErrorResponse,
} from "@/lib/utils/api";

export const maxDuration = 60;

/**
 * POST /api/ai/generate-alternatives
 * Body: { interpretation, constraints, blueprint }
 * Response: { alternatives: ProjectAlternative[] } (normalized blueprints with
 * deterministic feasibility for each alternative)
 */
export async function POST(request: Request) {
  const bodyResult = await readJsonBody(request);
  if (!bodyResult.ok) return bodyResult.response;

  const validation = generateAlternativesRequestSchema.safeParse(bodyResult.body);
  if (!validation.success) return validationErrorResponse(validation.error);

  try {
    const alternatives = await generateAlternatives({
      interpretation: validation.data.interpretation,
      constraints: validation.data.constraints,
      blueprint: validation.data.blueprint,
    });
    return jsonOk({ alternatives });
  } catch (error) {
    return handleRouteError(error, "generate-alternatives");
  }
}
