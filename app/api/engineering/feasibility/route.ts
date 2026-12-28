import { evaluateFeasibility } from "@/lib/engineering/feasibility/evaluate";
import { feasibilityInputSchema } from "@/lib/validation/primitives";
import {
  handleRouteError,
  jsonOk,
  readJsonBody,
  validationErrorResponse,
} from "@/lib/utils/api";

export const maxDuration = 10;

/**
 * POST /api/engineering/feasibility
 * Body: FeasibilityInput
 * Response: { report: FeasibilityReport }
 *
 * Deterministic only: no AI is called. The same pure engine is used in the
 * browser workflow and in this route.
 */
export async function POST(request: Request) {
  const bodyResult = await readJsonBody(request);
  if (!bodyResult.ok) return bodyResult.response;

  const validation = feasibilityInputSchema.safeParse(bodyResult.body);
  if (!validation.success) return validationErrorResponse(validation.error);

  try {
    const report = evaluateFeasibility(validation.data);
    return jsonOk({ report });
  } catch (error) {
    return handleRouteError(error, "engineering-feasibility");
  }
}
