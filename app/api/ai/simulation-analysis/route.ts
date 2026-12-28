import { explainSimulation } from "@/lib/ai/operations";
import { simulationAnalysisRequestSchema } from "@/lib/validation/simulation-ai";
import {
  handleRouteError,
  jsonOk,
  readJsonBody,
  validationErrorResponse,
} from "@/lib/utils/api";

export const maxDuration = 60;

/**
 * POST /api/ai/simulation-analysis
 * Body: { context: SimulationAnalysisContext }
 * Response: SimulationAnalysisResponse
 *
 * Gemini only explains actual deterministic inputs, outputs, assumptions, and
 * limitations. It never recomputes or alters calculated values. The response
 * is validated against the real parameter definitions before it is returned.
 */
export async function POST(request: Request) {
  const bodyResult = await readJsonBody(request);
  if (!bodyResult.ok) return bodyResult.response;

  const validation = simulationAnalysisRequestSchema.safeParse(bodyResult.body);
  if (!validation.success) return validationErrorResponse(validation.error);

  try {
    const analysis = await explainSimulation({ context: validation.data.context });
    return jsonOk({ analysis });
  } catch (error) {
    return handleRouteError(error, "simulation-analysis");
  }
}
