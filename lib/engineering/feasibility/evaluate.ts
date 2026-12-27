import type {
  BudgetAssessment,
  FeasibilityInput,
  FeasibilityReport,
  OverallAssessment,
  OverallStatus,
  ProjectComponent,
  ResourceAssessment,
  TechnicalAssessment,
  TimeAssessment,
  UnresolvedRequirement,
} from "@/types/engineering";
import {
  calculateRemainingBudget,
  summarizeComponentCosts,
  type CostSummary,
} from "@/lib/engineering/calculations/money";
import { roundHours } from "@/lib/engineering/calculations/time";
import { cleanResourceList, findMissingResources } from "@/lib/engineering/components/matching";
import { formatHours, formatUsd } from "@/lib/utils/format";

const ENGINE_ASSUMPTIONS: string[] = [
  "All component costs are rough AI estimates in US dollars for one unit. Prices, shipping, taxes, and spare parts are not verified.",
  "Known estimated cost = sum of (estimated unit cost x quantity) for components that have a cost estimate.",
  "Build time estimates are rough AI estimates. Real build time, especially for beginners, can be longer.",
  "Tools and materials are matched by name only. Condition, quality, and consumable quantities are not checked.",
  "Technical specifications and component compatibility have not been verified by FORGE.",
  "This report checks project constraints. It is not a professional engineering or safety review.",
];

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
  const availableTools = cleanResourceList(input.availableTools);
  const availableMaterials = cleanResourceList(input.availableMaterials);
  const missingTools = findMissingResources(requiredTools, availableTools);
  const missingMaterials = findMissingResources(requiredMaterials, availableMaterials);
  const missingCount = missingTools.length + missingMaterials.length;
  const requirementCount = requiredTools.length + requiredMaterials.length;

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
      summary: "No required tools or materials are listed yet.",
    };
  }

  if (missingCount > 0) {
    const parts: string[] = [];
    if (missingTools.length > 0) parts.push(`tools: ${missingTools.join(", ")}`);
    if (missingMaterials.length > 0) parts.push(`materials: ${missingMaterials.join(", ")}`);
    return {
      ...base,
      status: "missing-resources",
      summary: `${missingCount} required resource(s) are not in your available list (${parts.join("; ")}).`,
    };
  }

  return {
    ...base,
    status: "all-available",
    summary: "Every listed required tool and material matches an item in your available list (by name).",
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

function assessTechnical(components: ReadonlyArray<ProjectComponent>): TechnicalAssessment {
  const totalComponents = components.length;
  const verifiedComponents = components.filter(
    (component) => component.verificationStatus === "verified",
  ).length;
  const componentsWithCompatibilityChecks = components.filter(
    (component) => component.compatibilityRequirements.length > 0,
  ).length;

  const notes: string[] = [];
  if (totalComponents > 0) {
    notes.push(
      "Check voltage, current, logic levels, dimensions, mounting, and operating limits against real datasheets before you buy parts.",
    );
  }
  if (componentsWithCompatibilityChecks > 0) {
    notes.push(
      `${componentsWithCompatibilityChecks} component(s) list compatibility requirements. None have been checked yet.`,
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
): OverallAssessment {
  let status: OverallStatus;
  const hardFailure = budget.status === "over-budget" || time.status === "insufficient";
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
    cost.unknownCostComponents.length === 0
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
    summary = `This plan does not fit your stated constraints: ${reasons.join("; ")}. Adjust the plan or your constraints, then check again.`;
  } else if (status === "unknown") {
    summary =
      "There is not enough information to judge feasibility yet. Add a budget, available time, and a blueprint with components.";
  } else if (status === "feasible") {
    summary =
      "The plan fits your stated budget, time, and available tools and materials. The technical design is still AI preliminary and has not been verified.";
  } else {
    summary =
      "No hard budget or time conflict was found, but some items are unknown, missing, or unverified. Review the unresolved requirements below.";
  }

  return { status, summary, assumptions: [...ENGINE_ASSUMPTIONS] };
}

function buildRisks(t: {
  budget: BudgetAssessment;
  resources: ResourceAssessment;
  time: TimeAssessment;
  technical: TechnicalAssessment;
  cost: CostSummary;
  input: FeasibilityInput;
}): string[] {
  const risks: string[] = [];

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

  if (t.resources.missingTools.length > 0) {
    risks.push(`Missing tools: ${t.resources.missingTools.join(", ")}.`);
  }
  if (t.resources.missingMaterials.length > 0) {
    risks.push(`Missing materials: ${t.resources.missingMaterials.join(", ")}.`);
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

function buildUnresolved(t: {
  budget: BudgetAssessment;
  resources: ResourceAssessment;
  time: TimeAssessment;
  technical: TechnicalAssessment;
  cost: CostSummary;
  input: FeasibilityInput;
}): UnresolvedRequirement[] {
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
  for (const tool of t.resources.missingTools) {
    add("tools", "warning", `Tool not in your available list: "${tool}".`);
  }
  for (const material of t.resources.missingMaterials) {
    add("materials", "warning", `Material not in your available list: "${material}".`);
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

  for (const component of t.input.components) {
    if (component.compatibilityRequirements.length > 0) {
      add(
        "technical",
        "info",
        `Verify compatibility for "${component.name}": ${component.compatibilityRequirements.join("; ")}.`,
      );
    }
  }
  if (t.technical.status !== "verified" && t.input.components.length > 0) {
    add(
      "technical",
      "info",
      "Component specifications, prices, and availability are AI preliminary and must be verified before purchase.",
    );
  }

  return items;
}

function buildRecommendations(t: {
  budget: BudgetAssessment;
  resources: ResourceAssessment;
  time: TimeAssessment;
  technical: TechnicalAssessment;
  cost: CostSummary;
  input: FeasibilityInput;
}): string[] {
  const recommendations: string[] = [];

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

function buildQuestions(t: {
  budget: BudgetAssessment;
  resources: ResourceAssessment;
  time: TimeAssessment;
  cost: CostSummary;
  input: FeasibilityInput;
}): string[] {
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
  if (t.input.availableTimeHours == null) {
    questions.push("How many hours per week and how many weeks can you work on this project?");
  }
  if (t.resources.missingTools.length > 0) {
    questions.push(
      `How can you borrow or book access to: ${t.resources.missingTools.join(", ")}?`,
    );
  }
  if (t.resources.missingMaterials.length > 0) {
    questions.push(
      `Where can you get: ${t.resources.missingMaterials.join(", ")}?`,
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
  const technical = assessTechnical(input.components);

  const context = { budget, resources, time, technical, cost, input };

  return {
    source: "forge-deterministic-engine",
    generatedAt: input.generatedAt ?? new Date().toISOString(),
    overallAssessment: buildOverallAssessment(budget, resources, time, cost, input),
    budgetAssessment: budget,
    technicalAssessment: technical,
    resourceAssessment: resources,
    timeAssessment: time,
    identifiedRisks: buildRisks(context),
    recommendations: buildRecommendations(context),
    unresolvedQuestions: buildQuestions(context),
    unresolvedRequirements: buildUnresolved(context),
  };
}

export type { CostSummary };
