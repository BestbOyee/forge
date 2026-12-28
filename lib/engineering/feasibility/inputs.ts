import type { EngineeringBlueprint, FeasibilityInput } from "@/types/engineering";
import type { ProjectCompatibilityReport } from "@/types/compatibility";
import type { ProjectConstraints } from "@/types/project";
import { summarizeStageHours } from "@/lib/engineering/calculations/time";

export type FeasibilityConstraintSource = Pick<
  ProjectConstraints,
  | "discipline"
  | "experienceLevel"
  | "budget"
  | "availableTools"
  | "availableMaterials"
  | "availableTime"
  | "availableSoftware"
  | "possessedSkills"
>;

/**
 * Translate a blueprint and student constraints into the explicit input of the
 * deterministic feasibility engine. Shared by the client workflow and the
 * server-side operations (assistant tool, alternatives) so both use one rule set.
 */
export function buildFeasibilityInputFromBlueprint(
  blueprint: EngineeringBlueprint | null,
  constraints: FeasibilityConstraintSource,
  compatibilityReport?: ProjectCompatibilityReport | null,
): FeasibilityInput {
  const stageHours = summarizeStageHours(blueprint?.stages ?? []);

  return {
    ...(compatibilityReport ? { compatibilityReport } : {}),
    components: blueprint?.components ?? [],
    availableBudget: constraints.budget,
    requiredTools: blueprint?.requiredTools ?? [],
    availableTools: constraints.availableTools,
    requiredMaterials: blueprint?.requiredMaterials ?? [],
    availableMaterials: constraints.availableMaterials,
    availableTimeHours: constraints.availableTime.totalHours,
    estimatedDurationHours: stageHours.estimatedDurationHours,
    stagesWithoutTimeEstimate: stageHours.stagesWithoutEstimate,
    technicalRisks: blueprint?.technicalRisks ?? [],
    requiredSoftware: blueprint?.requiredSoftware ?? [],
    availableSoftware: constraints.availableSoftware ?? [],
    requiredSkills: blueprint?.requiredSkills ?? [],
    possessedSkills: constraints.possessedSkills ?? [],
    experienceLevel: constraints.experienceLevel,
    stages: (blueprint?.stages ?? []).map((stage) => ({
      id: stage.id,
      title: stage.title,
      description: stage.description,
      estimatedDurationHours: stage.estimatedDurationHours,
      prerequisites: stage.prerequisites,
      requiredComponents: stage.requiredComponents,
      phase: stage.phase,
    })),
  };
}
