import type { ProjectCompatibilityReport } from "@/types/compatibility";
import { evaluateCompatibilityCore, type CompatibilityInput } from "./evaluate";
import { generateComponentAlternatives } from "./alternatives";

export {
  assessCompatibility,
  evaluateCompatibilityCore,
  summarizeResults,
  type CompatibilityInput,
} from "./evaluate";
export { generateComponentAlternatives } from "./alternatives";
export { applyAlternativeOperations, simulationIdForCatalog } from "./operations";
export { resolveComponents, type ResolvedComponent } from "./context";

/**
 * Full deterministic compatibility evaluation: core checks plus supported
 * component alternatives. Never calls AI.
 */
export function evaluateProjectCompatibility(
  input: CompatibilityInput,
): ProjectCompatibilityReport {
  const base = evaluateCompatibilityCore(input);
  const alternatives = generateComponentAlternatives(input, base);
  return { ...base, alternatives };
}
