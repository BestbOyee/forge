import type { FeasibilityInput, FeasibilityReport } from "@/types/engineering";
import {
  cleanResourceList,
  normalizeResourceName,
} from "@/lib/engineering/components/matching";
import { evaluateFeasibility } from "@/lib/engineering/feasibility/evaluate";

/**
 * Parameters for a deterministic "what if" scenario requested by the assistant.
 * None of these values come from the model's own arithmetic.
 */
export interface FeasibilityScenarioParams {
  availableBudget?: number | null;
  excludeComponentNames?: string[];
  additionalAvailableTools?: string[];
  additionalAvailableMaterials?: string[];
}

export const FEASIBILITY_SCENARIO_PARAMETERS = {
  type: "object",
  properties: {
    availableBudget: {
      type: "number",
      description:
        "Optional alternate budget in USD to test. Omit to use the student's stated budget.",
    },
    excludeComponentNames: {
      type: "array",
      items: { type: "string" },
      description:
        "Optional component names to remove from the cost estimate for this scenario.",
    },
    additionalAvailableTools: {
      type: "array",
      items: { type: "string" },
      description: "Optional extra tools the student could borrow or access in this scenario.",
    },
    additionalAvailableMaterials: {
      type: "array",
      items: { type: "string" },
      description:
        "Optional extra materials the student could get in this scenario.",
    },
  },
  additionalProperties: false,
} as const;

/**
 * Re-run the deterministic feasibility engine on a copy of the project input
 * with optional scenario changes. Unknown extra fields are ignored.
 */
export function runFeasibilityScenario(
  baseInput: FeasibilityInput,
  rawParams: unknown,
  generatedAt?: string,
): FeasibilityReport {
  const params =
    rawParams && typeof rawParams === "object" ? (rawParams as Record<string, unknown>) : {};

  const newBudget =
    typeof params.availableBudget === "number" &&
    Number.isFinite(params.availableBudget) &&
    params.availableBudget >= 0
      ? params.availableBudget
      : baseInput.availableBudget;

  const excludeNames = Array.isArray(params.excludeComponentNames)
    ? (params.excludeComponentNames as unknown[])
        .filter((name): name is string => typeof name === "string")
        .map((name) => normalizeResourceName(name))
        .filter(Boolean)
    : [];

  const components = baseInput.components.filter((component) => {
    if (excludeNames.length === 0) return true;
    const normalized = normalizeResourceName(component.name);
    return !excludeNames.some(
      (excluded) => normalized === excluded || normalized.includes(excluded),
    );
  });

  const extraTools = Array.isArray(params.additionalAvailableTools)
    ? (params.additionalAvailableTools as unknown[]).filter(
        (item): item is string => typeof item === "string",
      )
    : [];
  const extraMaterials = Array.isArray(params.additionalAvailableMaterials)
    ? (params.additionalAvailableMaterials as unknown[]).filter(
        (item): item is string => typeof item === "string",
      )
    : [];

  const scenarioInput: FeasibilityInput = {
    ...baseInput,
    components,
    availableBudget: newBudget,
    availableTools: cleanResourceList([...baseInput.availableTools, ...extraTools]),
    availableMaterials: cleanResourceList([...baseInput.availableMaterials, ...extraMaterials]),
    generatedAt: generatedAt ?? new Date().toISOString(),
  };

  return evaluateFeasibility(scenarioInput);
}

/** Compact text version of a report for a function tool result. */
export function summarizeReportForTool(report: FeasibilityReport): string {
  return JSON.stringify({
    overall: report.overallAssessment.status,
    summary: report.overallAssessment.summary,
    budget: {
      status: report.budgetAssessment.status,
      availableBudget: report.budgetAssessment.availableBudget,
      knownEstimatedCost: report.budgetAssessment.knownEstimatedCost,
      remainingBudget: report.budgetAssessment.remainingBudget,
      overrunAmount: report.budgetAssessment.overrunAmount,
      unknownCostComponents: report.budgetAssessment.unknownCostComponents,
      summary: report.budgetAssessment.summary,
    },
    resources: {
      status: report.resourceAssessment.status,
      missingTools: report.resourceAssessment.missingTools,
      missingMaterials: report.resourceAssessment.missingMaterials,
      missingSoftware: report.resourceAnalysis?.missingSoftware ?? [],
      blockingResources: report.resourceAnalysis?.blockingResources ?? [],
      summary: report.resourceAssessment.summary,
    },
    time: {
      status: report.timeAssessment.status,
      availableHours: report.timeAssessment.availableHours,
      estimatedHours: report.timeAssessment.estimatedHours,
      stagesWithoutEstimates: report.timeAssessment.stagesWithoutEstimates,
      marginHours: report.timeAssessment.marginHours,
      summary: report.timeAssessment.summary,
    },
    technical: {
      status: report.technicalAssessment.status,
      summary: report.technicalAssessment.summary,
    },
    skills: report.skillAssessment
      ? {
          status: report.skillAssessment.status,
          skillsToLearn: report.skillAssessment.skillsToLearn,
          summary: report.skillAssessment.summary,
        }
      : null,
    recommendations: report.recommendations,
  });
}
