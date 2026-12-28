import { generateBlueprintGuidance } from "@/lib/ai/operations";
import { blueprintGuidanceRequestSchema } from "@/lib/validation/blueprint-ai";
import {
  handleRouteError,
  jsonOk,
  readJsonBody,
  validationErrorResponse,
} from "@/lib/utils/api";

export const maxDuration = 60;

/**
 * POST /api/ai/blueprint-guidance
 * Body: BlueprintGuidanceContext (project + deterministic task data)
 * Response: { guidance: BlueprintGuidanceResponse }
 *
 * Additive guidance only. The route never changes task status, dependencies,
 * completion criteria, or compatibility results.
 */
export async function POST(request: Request) {
  const bodyResult = await readJsonBody(request);
  if (!bodyResult.ok) return bodyResult.response;

  const validation = blueprintGuidanceRequestSchema.safeParse(bodyResult.body);
  if (!validation.success) return validationErrorResponse(validation.error);

  try {
    const guidance = await generateBlueprintGuidance({ context: validation.data });
    return jsonOk({ guidance });
  } catch (error) {
    return handleRouteError(error, "blueprint-guidance");
  }
}
