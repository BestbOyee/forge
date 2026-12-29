import type { EngineeringAnalysis, EngineeringBlueprint } from "@/types/engineering";
import type { EngineeringProject } from "@/types/project";
import { generateProjectBuildBlueprint } from "@/lib/blueprint/workflow";
import { recommendSimulationId } from "@/lib/simulation/recommendation";
import { applyBlueprintToProject } from "./workflow";

export interface GeneratedPackageOptions {
  now?: string;
  interpretation?: EngineeringProject["interpretation"];
  analysis?: EngineeringAnalysis | null;
}

/**
 * Turn a validated AI blueprint into one connected initial project package:
 * blueprint data, deterministic compatibility/feasibility, a project-specific
 * visual build plan with tasks and dependencies, and the relevant simulation.
 * Throws instead of returning a project that only appears complete.
 */
export function applyGeneratedProjectPackage(
  project: EngineeringProject,
  blueprint: EngineeringBlueprint,
  options: GeneratedPackageOptions = {},
): EngineeringProject {
  if (
    !blueprint ||
    typeof blueprint !== "object" ||
    !Array.isArray(blueprint.subsystems) ||
    !Array.isArray(blueprint.components) ||
    !Array.isArray(blueprint.stages) ||
    !blueprint.subsystems.every((item) => item && typeof item.name === "string") ||
    !blueprint.components.every((item) => item && typeof item.name === "string") ||
    !blueprint.stages.every((item) => item && typeof item.title === "string")
  ) {
    throw new Error(
      "FORGE received invalid project data from the AI service. Your original brief is preserved; nothing was saved. Please try again.",
    );
  }
  const withDesign = applyBlueprintToProject(project, blueprint, {
    now: options.now,
    interpretation: options.interpretation ?? project.interpretation ?? undefined,
    analysis: options.analysis,
  });
  if (!withDesign.blueprint) {
    throw new Error("FORGE generated an empty design. Your original brief is preserved; try again.");
  }
  const withPlan = withDesign.buildBlueprint
    ? withDesign
    : generateProjectBuildBlueprint(withDesign, options.now);
  if (!withPlan.buildBlueprint || withPlan.buildBlueprint.tasks.length === 0) {
    throw new Error(
      "FORGE created the design but could not create a valid build plan. Your original brief is preserved; try again.",
    );
  }
  return {
    ...withPlan,
    recommendedSimulationId: recommendSimulationId(withPlan),
  };
}
