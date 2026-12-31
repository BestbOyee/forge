import { explainStudioSimulation } from "@/lib/ai/operations";
import { studioSimulationAiRequestSchema } from "@/lib/validation/studio-simulation-ai";
import {
  handleRouteError,
  jsonOk,
  readJsonBody,
  validationErrorResponse,
} from "@/lib/utils/api";

export const maxDuration = 60;

/**
 * POST /api/ai/studio-simulation
 * Body: { context: StudioSimulationAiContext }
 * Response: { explanation: StudioSimulationAiExplanation }
 *
 * Gemini only explains deterministic Studio simulation results. It never
 * calculates, replaces, or alters numerical outputs.
 */
export async function POST(request: Request) {
  const bodyResult = await readJsonBody(request);
  if (!bodyResult.ok) return bodyResult.response;

  const validation = studioSimulationAiRequestSchema.safeParse(bodyResult.body);
  if (!validation.success) return validationErrorResponse(validation.error);

  try {
    const explanation = await explainStudioSimulation(validation.data.context);
    return jsonOk({ explanation });
  } catch (error) {
    return handleRouteError(error, "studio-simulation-explanation");
  }
}
