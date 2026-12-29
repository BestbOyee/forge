import type {
  BudgetAnalysis,
  BudgetAssessment,
  FeasibilityInput,
  FeasibilityReport,
  OverallAssessment,
  OverallStatus,
  ProjectComponent,
  ResourceAnalysis,
  ResourceAssessment,
  TechnicalAssessment,
  TimeAssessment,
  UnresolvedRequirement,
} from "@/types/engineering";
import type { CompatibilityAssessment } from "@/types/compatibility";
import { assessCompatibility } from "@/lib/engineering/compatibility/evaluate";
import { assessProjectBattery } from "@/lib/engineering/feasibility/battery-project";
import {
  calculateRemainingBudget,
  summarizeComponentCosts,
  type CostSummary,
} from "@/lib/engineering/calculations/money";
import { roundHours } from "@/lib/engineering/calculations/time";
import { cleanResourceList, findMissingResources } from "@/lib/engineering/components/matching";
import {
  assessBudgetDetails,
  assessResourceDetails,
  assessSkills,
  assessTimeDetails,
} from "@/lib/engineering/feasibility/analysis";
import { formatHours, formatUsd } from "@/lib/utils/format";

const ENGINE_ASSUMPTIONS: string[] = [
  "Costs come from saved project components: linked catalog prices are sourced reference prices (labelled Verified), and unlinked costs are rough AI estimates (labelled Estimated). Neither is a live supplier quote. Shipping, taxes, and spare parts are not checked.",
  "Known estimated cost = sum of (unit cost x quantity) for components that have a price. Components without a recorded price stay Unknown and are never guessed.",
  "Build time estimates are AI estimates (Estimated), not completion dates. Real build time, especially for beginners, can be longer.",
  "Tools, materials, and software are matched by name against the student-provided lists only. Condition, quality, licenses, and consumable quantities are not checked.",
  "Component specifications and compatibility are verified only where a linked catalog record has a reliable source; missing or unsourced data stays Unknown and is never treated as compatible.",
  "Skill guidance compares the blueprint's listed skills with the student's stated experience and skills. It is guidance, not a placement test.",
  "This report checks project constraints. It is not a professional engineering or safety review.",
];

interface EvaluationContext {
  budget: BudgetAssessment;
  resources: ResourceAssessment;
  time: TimeAssessment;
  technical: TechnicalAssessment;
  cost: CostSummary;
  input: FeasibilityInput;
  budgetAnalysis: BudgetAnalysis;
  resourceAnalysis: ResourceAnalysis;
  compatibility: CompatibilityAssessment | null;
}

function assessBudget(availableBudget: number | null, cost: CostSummary): BudgetAssessment {
  const budget =
    availableBudget != null && Number.isFinite(availableBudget) && availableBudget >= 0
      ? availableBudget
      : null;
  const unknownCount = cost.unknownCostComponents.length;

  const base = {
    currency: "USD" as const,
    availableBudget: budget,
    knownEstimatedCost: cost.knownTotal,
    unknownCostComponents: cost.unknownCostComponents,
  };

  if (cost.itemCount === 0) {
    return {
      ...base,
      status: "unknown",
      remainingBudget: budget,
      overrunAmount: 0,
      summary: "No components have been proposed yet, so there is no cost to check.",
    };
  }

  if (budget == null) {
    return {
      ...base,
      status: "unknown",
      remainingBudget: null,
      overrunAmount: 0,
      summary: `Known estimated cost is ${formatUsd(cost.knownTotal)}, but no budget was provided.`,
    };
  }

  const { remainingBudget, overrunAmount } = calculateRemainingBudget(budget, cost.knownTotal);

  if (overrunAmount > 0) {
    const unknownNote =
      unknownCount > 0 ? ` ${unknownCount} component(s) also have no cost estimate.` : "";
    return {
      ...base,
      status: "over-budget",
      remainingBudget,
      overrunAmount,
      summary: `Known estimated costs are ${formatUsd(overrunAmount)} over the ${formatUsd(budget)} budget.${unknownNote}`,
    };
  }

  if (unknownCount > 0) {
    return {
      ...base,
      status: "unknown",
      remainingBudget,
      overrunAmount: 0,
      summary: `Known costs (${formatUsd(cost.knownTotal)}) fit the budget with ${formatUsd(remainingBudget)} left, but ${unknownCount} component(s) have no cost estimate.`,
    };
  }

  return {
    ...base,
    status: "within-budget",
    remainingBudget,
    overrunAmount: 0,
    summary: `Known estimated cost is ${formatUsd(cost.knownTotal)}. This leaves ${formatUsd(remainingBudget)} of the ${formatUsd(budget)} budget.`,
  };
}

function assessResources(input: FeasibilityInput): ResourceAssessment {
  const requiredTools = cleanResourceList(input.requiredTools);
  const requiredMaterials = cleanResourceList(input.requiredMaterials);
  const requiredSoftware = cleanResourceList(input.requiredSoftware ?? []);
  const availableTools = cleanResourceList(input.availableTools);
  const availableMaterials = cleanResourceList(input.availableMaterials);
  const availableSoftware = cleanResourceList(input.availableSoftware ?? []);
  const missingTools = findMissingResources(requiredTools, availableTools);
  const missingMaterials = findMissingResources(requiredMaterials, availableMaterials);
  const missingSoftware = findMissingResources(requiredSoftware, availableSoftware);
  const missingCount = missingTools.length + missingMaterials.length + missingSoftware.length;
  const requirementCount =
    requiredTools.length + requiredMaterials.length + requiredSoftware.length;

  const base = {
    requiredTools,
    availableTools,
    missingTools,
    requiredMaterials,
    availableMaterials,
    missingMaterials,
  };

  if (requirementCount === 0) {
    return {
      ...base,
      status: "unknown",
      summary: "No required tools, materials, or software are listed yet.",
    };
  }

  if (missingCount > 0) {
    const parts: string[] = [];
    if (missingTools.length > 0) parts.push(`tools: ${missingTools.join(", ")}`);
    if (missingMaterials.length > 0) parts.push(`materials: ${missingMaterials.join(", ")}`);
    if (missingSoftware.length > 0) parts.push(`software: ${missingSoftware.join(", ")}`);
    return {
      ...base,
      status: "missing-resources",
      summary: `${missingCount} required resource(s) are not in your available list (${parts.join("; ")}).`,
    };
  }

  return {
    ...base,
    status: "all-available",
    summary:
      requiredSoftware.length > 0
        ? "Every listed required tool, material, and software item matches an item in your available list (by name)."
        : "Every listed required tool and material matches an item in your available list (by name).",
  };
}

function assessTime(input: FeasibilityInput): TimeAssessment {
  const availableHours =
    input.availableTimeHours != null &&
    Number.isFinite(input.availableTimeHours) &&
    input.availableTimeHours > 0
      ? roundHours(input.availableTimeHours)
      : null;
  const estimatedHours =
    input.estimatedDurationHours != null &&
    Number.isFinite(input.estimatedDurationHours) &&
    input.estimatedDurationHours > 0
      ? roundHours(input.estimatedDurationHours)
      : null;
  const stagesWithoutEstimates = Math.max(0, Math.trunc(input.stagesWithoutTimeEstimate || 0));

  const base = { availableHours, estimatedHours, stagesWithoutEstimates };

  if (availableHours == null) {
    return {
      ...base,
      status: "unknown",
      marginHours: null,
      summary: "No time availability was provided, so the schedule cannot be checked.",
    };
  }

  if (estimatedHours == null) {
    return {
      ...base,
      status: "unknown",
      marginHours: null,
      summary: `You have ${formatHours(availableHours)} available, but no build time estimate is available yet.`,
    };
  }

  const marginHours = roundHours(availableHours - estimatedHours);

  if (marginHours < 0) {
    const unknownNote =
      stagesWithoutEstimates > 0
        ? ` ${stagesWithoutEstimates} stage(s) also have no time estimate.`
        : "";
    return {
      ...base,
      status: "insufficient",
      marginHours,
      summary: `The estimated build time (${formatHours(estimatedHours)}) is ${formatHours(Math.abs(marginHours))} more than the ${formatHours(availableHours)} you have available.${unknownNote}`,
    };
  }

  if (stagesWithoutEstimates > 0) {
    return {
      ...base,
      status: "unknown",
      marginHours,
      summary: `Known stage estimates (${formatHours(estimatedHours)}) fit within ${formatHours(availableHours)}, but ${stagesWithoutEstimates} stage(s) have no time estimate.`,
    };
  }

  return {
    ...base,
    status: "sufficient",
    marginHours,
    summary: `Estimated build time is ${formatHours(estimatedHours)}. You have ${formatHours(availableHours)} available, leaving a margin of ${formatHours(marginHours)}.`,
  };
}

function assessTechnical(
  components: ReadonlyArray<ProjectComponent>,
  compatibility: CompatibilityAssessment | null,
): TechnicalAssessment {
  const totalComponents = components.length;
  const verifiedComponents = components.filter(
    (component) => component.verificationStatus === "verified",
  ).length;
  const componentsWithCompatibilityChecks = components.filter(
    (component) => component.compatibilityRequirements.length > 0,
  ).length;
  const hasCompatibilityResults = compatibility != null && compatibility.summary.total > 0;

  const notes: string[] = [];
  if (totalComponents > 0) {
    notes.push(
      "Check voltage, current, logic levels, dimensions, mounting, and operating limits against real datasheets before you buy parts.",
    );
  }
  if (hasCompatibilityResults) {
    notes.push(`Component compatibility (deterministic engine): ${compatibility.summaryText}`);
  }
  if (componentsWithCompatibilityChecks > 0) {
    notes.push(
      `${componentsWithCompatibilityChecks} component(s) list compatibility requirements. ${hasCompatibilityResults ? "See the compatibility results for which checks passed, need conditions, failed, or remain unknown." : "None have been checked yet."}`,
    );
  }

  let status: TechnicalAssessment["status"] = "unverified";
  let summary = "No components have been proposed yet.";
  if (totalComponents > 0) {
    if (verifiedComponents === totalComponents) {
      status = "verified";
      summary = `All ${totalComponents} components are marked as verified.`;
    } else if (verifiedComponents > 0) {
      status = "partially-verified";
      summary = `${verifiedComponents} of ${totalComponents} components are verified. The rest are unverified.`;
    } else {
      status = "unverified";
      summary = `None of the ${totalComponents} proposed component(s) are verified against real supplier data or measurements.`;
    }
  }

  return {
    status,
    totalComponents,
    verifiedComponents,
    componentsWithCompatibilityChecks,
    summary,
    notes,
  };
}

function buildOverallAssessment(
  budget: BudgetAssessment,
  resources: ResourceAssessment,
  time: TimeAssessment,
  cost: CostSummary,
  input: FeasibilityInput,
  compatibility: CompatibilityAssessment | null,
): OverallAssessment {
  const hasCompatibility = compatibility != null && compatibility.summary.total > 0;
  let status: OverallStatus;
  const hardFailure =
    budget.status === "over-budget" ||
    time.status === "insufficient" ||
    (hasCompatibility && compatibility.status === "conflict");
  const notEnoughInfo =
    cost.itemCount === 0 && input.availableBudget == null && input.availableTimeHours == null;

  if (hardFailure) {
    status = "not-feasible";
  } else if (notEnoughInfo) {
    status = "unknown";
  } else if (
    budget.status === "within-budget" &&
    time.status === "sufficient" &&
    resources.status === "all-available" &&
    cost.unknownCostComponents.length === 0 &&
    (!hasCompatibility || compatibility.status === "pass")
  ) {
    status = "feasible";
  } else {
    status = "feasible-with-caveats";
  }

  let summary: string;
  if (status === "not-feasible") {
    const reasons: string[] = [];
    if (budget.status === "over-budget") {
      reasons.push(`known costs are ${formatUsd(budget.overrunAmount)} over budget`);
    }
    if (time.status === "insufficient" && time.marginHours != null) {
      reasons.push(
        `the build plan needs ${formatHours(Math.abs(time.marginHours))} more than the time available`,
      );
    }
    if (hasCompatibility && compatibility.status === "conflict") {
      reasons.push(
        `${compatibility.summary.incompatible} known component incompatibility(ies) must be resolved`,
      );
    }
    summary = `This plan does not fit your stated constraints: ${reasons.join("; ")}. Adjust the plan or your constraints, then check again.`;
  } else if (status === "unknown") {
    summary =
      "There is not enough information to judge feasibility yet. Add a budget, available time, and a blueprint with components.";
  } else if (status === "feasible") {
    summary =
      "The plan fits your stated budget, time, and available tools and materials. Only specifications backed by a sourced catalog record are verified; other design details remain estimated or unknown.";
    if (hasCompatibility) {
      summary += ` Compatibility: ${compatibility.summaryText}`;
    }
  } else {
    summary =
      "No hard budget or time conflict was found, but some items are unknown, missing, or unverified. Review the unresolved requirements below.";
    if (hasCompatibility) {
      summary += ` Compatibility: ${compatibility.summaryText}`;
    }
  }

  const assumptions = [...ENGINE_ASSUMPTIONS];
  if (hasCompatibility) {
    assumptions.push(
      "Component compatibility results come from FORGE's deterministic rules on structured catalog specifications. Missing or unverified specifications are not treated as compatible.",
    );
  }
  return { status, summary, assumptions };
}

function buildRisks(t: EvaluationContext): string[] {
  const risks: string[] = [];
  const compatibility = t.compatibility;
  if (compatibility && compatibility.summary.total > 0) {
    if (compatibility.summary.incompatible > 0) {
      risks.push(
        `Component incompatibility: ${compatibility.incompatibleIssues.slice(0, 3).join("; ")}`,
      );
    }
    if (compatibility.summary.conditional > 0) {
      risks.push(
        `Compatibility conditions: ${compatibility.summary.conditional} relationship(s) need specific conditions or supporting parts before building.`,
      );
    }
    if (compatibility.summary.unknown > 0) {
      risks.push(
        `Unverified compatibility: ${compatibility.summary.unknown} relationship(s) are unknown because specifications are missing, unverified, or unmatched.`,
      );
    }
  }

  for (const risk of t.input.technicalRisks) {
    risks.push(`AI-identified risk: ${risk.title} (${risk.severity}) — ${risk.description}`);
  }

  if (t.budget.status === "over-budget") {
    risks.push(
      `Budget overrun: known estimated costs exceed the available budget by ${formatUsd(t.budget.overrunAmount)}.`,
    );
  }
  if (t.budget.unknownCostComponents.length > 0) {
    risks.push(
      `Unpriced components: no cost estimate for ${t.budget.unknownCostComponents.join(", ")}.`,
    );
  }
  if (t.budget.availableBudget == null && t.cost.itemCount > 0) {
    risks.push("Budget not provided: affordability cannot be checked.");
  }
  if (t.budgetAnalysis.potentiallyUnnecessary.length > 0) {
    risks.push(
      `Possibly unnecessary cost: ${t.budgetAnalysis.potentiallyUnnecessary
        .map((item) => item.name)
        .join(", ")} — no build stage uses these components.`,
    );
  }

  if (t.resources.missingTools.length > 0) {
    risks.push(`Missing tools: ${t.resources.missingTools.join(", ")}.`);
  }
  if (t.resources.missingMaterials.length > 0) {
    risks.push(`Missing materials: ${t.resources.missingMaterials.join(", ")}.`);
  }
  if (t.resourceAnalysis.missingSoftware.length > 0) {
    risks.push(`Missing software: ${t.resourceAnalysis.missingSoftware.join(", ")}.`);
  }
  if (t.resourceAnalysis.blockingResources.length > 0) {
    risks.push(
      `Blocking resources: ${t.resourceAnalysis.blockingResources.join(", ")} — get access before starting the related build step.`,
    );
  }

  if (t.time.status === "insufficient") {
    risks.push("Time shortfall: the known build estimate is longer than the available time.");
  }
  if (t.time.stagesWithoutEstimates > 0) {
    risks.push(
      `Unestimated stages: ${t.time.stagesWithoutEstimates} build stage(s) have no time estimate.`,
    );
  }

  if (t.technical.status === "unverified" && t.technical.totalComponents > 0) {
    risks.push(
      "Unverified design: component specifications, compatibility, and safety have not been checked.",
    );
  }

  return Array.from(new Set(risks));
}

function buildUnresolved(t: EvaluationContext): UnresolvedRequirement[] {
  const items: UnresolvedRequirement[] = [];
  let counter = 0;
  const add = (
    category: UnresolvedRequirement["category"],
    severity: UnresolvedRequirement["severity"],
    description: string,
  ) => {
    counter += 1;
    items.push({ id: `req-${counter}`, category, severity, description });
  };

  for (const name of t.budget.unknownCostComponents) {
    add("budget", "warning", `No cost estimate for "${name}".`);
  }
  for (const item of t.budgetAnalysis.potentiallyUnnecessary) {
    add(
      "budget",
      "info",
      `Check whether "${item.name}" is needed: no build stage uses it in the current plan.`,
    );
  }
  for (const tool of t.resources.missingTools) {
    add("tools", "warning", `Tool not in your available list: "${tool}".`);
  }
  for (const material of t.resources.missingMaterials) {
    add("materials", "warning", `Material not in your available list: "${material}".`);
  }
  for (const software of t.resourceAnalysis.missingSoftware) {
    add("software", "warning", `Software not in your available list: "${software}".`);
  }
  if (t.time.stagesWithoutEstimates > 0) {
    add(
      "time",
      "warning",
      `${t.time.stagesWithoutEstimates} build stage(s) have no time estimate.`,
    );
  }
  if (t.input.components.length > 0 && t.input.availableBudget == null) {
    add("information", "info", "No budget was provided, so cost fit cannot be checked.");
  }
  if (t.input.components.length > 0 && t.input.availableTimeHours == null) {
    add("information", "info", "No time availability was provided, so schedule fit cannot be checked.");
  }
  if (t.input.components.length === 0) {
    add("information", "warning", "No components have been proposed yet.");
  }

  const compatibility = t.compatibility;
  const hasCompatibility = compatibility != null && compatibility.summary.total > 0;
  if (hasCompatibility) {
    for (const issue of compatibility.incompatibleIssues.slice(0, 4)) {
      add("technical", "critical", `Compatibility conflict: ${issue}`);
    }
    for (const issue of compatibility.conditionalIssues.slice(0, 4)) {
      add("technical", "warning", `Compatibility condition: ${issue}`);
    }
    for (const issue of compatibility.unknownIssues.slice(0, 4)) {
      add("technical", "warning", `Compatibility unknown: ${issue}`);
    }
    if (
      compatibility.summary.incompatible +
        compatibility.summary.conditional +
        compatibility.summary.unknown >
      12
    ) {
      add(
        "technical",
        "info",
        "More compatibility results need review. Open the Compatibility tab in the workspace for the full list.",
      );
    }
  } else {
    for (const component of t.input.components) {
      if (component.compatibilityRequirements.length > 0) {
        add(
          "technical",
          "info",
          `Verify compatibility for "${component.name}": ${component.compatibilityRequirements.join("; ")}.`,
        );
      }
    }
  }
  if (t.technical.status !== "verified" && t.input.components.length > 0) {
    add(
      "technical",
      "info",
      "Component specifications, prices, and availability are AI preliminary unless backed by a sourced catalog record, and must be verified before purchase.",
    );
  }

  return items;
}

function buildRecommendations(t: EvaluationContext): string[] {
  const recommendations: string[] = [];

  if (t.compatibility && t.compatibility.summary.total > 0) {
    if (t.compatibility.summary.incompatible > 0) {
      recommendations.push(
        "Resolve the known component incompatibility(ies) before building. Open the Compatibility tab to review the cause and supported alternative parts or power-system changes.",
      );
    }
    if (t.compatibility.summary.conditional > 0) {
      recommendations.push(
        "Review the compatibility conditions and add any required supporting parts or configuration notes before building.",
      );
    }
    if (t.compatibility.summary.unknown > 0) {
      recommendations.push(
        "Collect the missing or verified specifications for the unknown compatibility checks, or select matched catalog components.",
      );
    }
  }

  if (t.budget.status === "over-budget") {
    recommendations.push(
      `Cut at least ${formatUsd(t.budget.overrunAmount)} from the plan, find cheaper or reused parts, or raise your budget.`,
    );
  }
  if (t.budget.unknownCostComponents.length > 0) {
    recommendations.push(
      `Find price estimates for: ${t.budget.unknownCostComponents.join(", ")}. Add them to the component list to get a complete budget check.`,
    );
  }
  if (t.budget.availableBudget == null && t.cost.itemCount > 0) {
    recommendations.push("Set a budget to let FORGE check whether the plan is affordable.");
  }
  if (t.budgetAnalysis.potentiallyUnnecessary.length > 0) {
    recommendations.push(
      `Review these components that no build stage uses: ${t.budgetAnalysis.potentiallyUnnecessary
        .map((item) => item.name)
        .join(", ")}. Remove them if they are not needed, or add a stage that uses them.`,
    );
  }
  if (t.resources.missingTools.length > 0) {
    recommendations.push(
      `Borrow, rent, or book access to these tools: ${t.resources.missingTools.join(", ")}.`,
    );
  }
  if (t.resources.missingMaterials.length > 0) {
    recommendations.push(
      `Check whether you already have these materials or can get them: ${t.resources.missingMaterials.join(", ")}.`,
    );
  }
  if (t.resourceAnalysis.missingSoftware.length > 0) {
    recommendations.push(
      `Install or get access to this software (check for free or school-licensed options): ${t.resourceAnalysis.missingSoftware.join(", ")}.`,
    );
  }
  if (t.resourceAnalysis.blockingResources.length > 0) {
    recommendations.push(
      `Plan access to blocking resources before you start: ${t.resourceAnalysis.blockingResources.join(", ")}.`,
    );
  }
  if (t.resourceAnalysis.substitutableResources.length > 0) {
    recommendations.push(
      `Ask about substitutes or borrowed access for: ${t.resourceAnalysis.substitutableResources.join(", ")}.`,
    );
  }
  if (t.time.status === "insufficient" && t.time.marginHours != null) {
    recommendations.push(
      `Reduce the scope, simplify a stage, or find about ${formatHours(Math.abs(t.time.marginHours))} more to match the time estimate.`,
    );
  }
  if (t.time.stagesWithoutEstimates > 0) {
    recommendations.push("Estimate the time needed for each build stage before you start.");
  }
  if (t.technical.status !== "verified" && t.technical.totalComponents > 0) {
    recommendations.push(
      "Verify component specifications, compatibility, and local availability before buying anything.",
    );
  }
  if (recommendations.length === 0) {
    recommendations.push(
      "Continue with the first build stage. Check prices and specifications as you go, and run the feasibility check again after any change.",
    );
  }

  return Array.from(new Set(recommendations));
}

function buildQuestions(t: EvaluationContext): string[] {
  const questions: string[] = [];

  if (t.cost.itemCount > 0) {
    questions.push(
      "Have you confirmed exact part numbers, suppliers, and local availability for each component?",
    );
  }
  if (t.budget.unknownCostComponents.length > 0) {
    questions.push(`What is the approximate price of: ${t.budget.unknownCostComponents.join(", ")}?`);
  }
  if (t.budget.availableBudget == null && t.cost.itemCount > 0) {
    questions.push("What is the most you can spend on this project?");
  }
  if (t.budgetAnalysis.potentiallyUnnecessary.length > 0) {
    questions.push(
      `Do you need these components that no stage uses: ${t.budgetAnalysis.potentiallyUnnecessary
        .map((item) => item.name)
        .join(", ")}?`,
    );
  }
  if (t.input.availableTimeHours == null) {
    questions.push("How many hours per week and how many weeks can you work on this project?");
  }
  if (t.resources.missingTools.length > 0) {
    questions.push(`How can you borrow or book access to: ${t.resources.missingTools.join(", ")}?`);
  }
  if (t.resources.missingMaterials.length > 0) {
    questions.push(`Where can you get: ${t.resources.missingMaterials.join(", ")}?`);
  }
  if (t.resourceAnalysis.missingSoftware.length > 0) {
    questions.push(
      `Can you install or access this software, or use a school computer: ${t.resourceAnalysis.missingSoftware.join(", ")}?`,
    );
  }

  return Array.from(new Set(questions));
}

/**
 * Deterministic feasibility evaluation.
 *
 * This function never calls AI. Every result comes from arithmetic and
 * name matching on the input. Information that is missing is reported as
 * "unknown" or "unverified" instead of being invented.
 */
export function evaluateFeasibility(input: FeasibilityInput): FeasibilityReport {
  const cost = summarizeComponentCosts(input.components);
  const budget = assessBudget(input.availableBudget, cost);
  const resources = assessResources(input);
  const time = assessTime(input);
  const hasCompatibilityReport = input.compatibilityReport != null;
  const compatibility = hasCompatibilityReport ? assessCompatibility(input.compatibilityReport) : null;
  const technical = assessTechnical(input.components, compatibility);
  const budgetAnalysis = assessBudgetDetails({
    cost,
    components: input.components,
    availableBudget: budget.availableBudget,
    budget: { remainingBudget: budget.remainingBudget, overrunAmount: budget.overrunAmount },
    stages: input.stages,
  });
  const resourceAnalysis = assessResourceDetails(input);
  const skillAssessment = assessSkills(input);
  const timeAnalysis = assessTimeDetails(input);

  const batteryAssessment = assessProjectBattery(input.components);

  const context: EvaluationContext = {
    budget,
    resources,
    time,
    technical,
    cost,
    input,
    budgetAnalysis,
    resourceAnalysis,
    compatibility,
  };

  return {
    source: "forge-deterministic-engine",
    generatedAt: input.generatedAt ?? new Date().toISOString(),
    overallAssessment: buildOverallAssessment(budget, resources, time, cost, input, compatibility),
    budgetAssessment: budget,
    technicalAssessment: technical,
    resourceAssessment: resources,
    timeAssessment: time,
    budgetAnalysis,
    resourceAnalysis,
    skillAssessment,
    timeAnalysis,
    ...(compatibility ? { compatibilityAssessment: compatibility } : {}),
    batteryAssessment,
    identifiedRisks: buildRisks(context),
    recommendations: buildRecommendations(context),
    unresolvedQuestions: buildQuestions(context),
    unresolvedRequirements: buildUnresolved(context),
  };
}

export type { CostSummary };
