import type { EngineeringAnalysis, EngineeringBlueprint } from "@/types/engineering";
import type { EngineeringProject } from "@/types/project";
import { generateProjectBuildBlueprint } from "@/lib/blueprint/workflow";
import { validateBlueprintIntegrity } from "@/lib/engineering/validation/blueprint";
import { recommendSimulationId } from "@/lib/simulation/recommendation";
import { applyBlueprintToProject } from "./workflow";

export interface GeneratedPackageOptions {
  now?: string;
  interpretation?: EngineeringProject["interpretation"];
  analysis?: EngineeringAnalysis | null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value != null && typeof value === "object" && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function hasUniqueIds(items: ReadonlyArray<Record<string, unknown>>): boolean {
  const ids = new Set<string>();
  for (const item of items) {
    if (!isNonEmptyString(item.id) || ids.has(item.id.trim())) return false;
    ids.add(item.id.trim());
  }
  return true;
}

function invalidBlueprintError(): Error {
  return new Error(
    "FORGE received invalid project data from the AI service. Your original brief is preserved; nothing was saved. Please try again.",
  );
}

/**
 * Check the runtime shape of a blueprint before deterministic normalization
 * helpers touch nested fields. Server-side validation already runs, but the
 * client must not trust a malformed or partial network response.
 */
function assertValidBlueprintShape(blueprint: unknown): asserts blueprint is EngineeringBlueprint {
  if (!isRecord(blueprint)) throw invalidBlueprintError();

  const subsystems = blueprint.subsystems;
  const components = blueprint.components;
  const stages = blueprint.stages;
  if (
    !Array.isArray(subsystems) ||
    subsystems.length === 0 ||
    !Array.isArray(components) ||
    components.length === 0 ||
    !Array.isArray(stages) ||
    stages.length === 0
  ) {
    throw invalidBlueprintError();
  }

  if (
    !subsystems.every(
      (item) =>
        isRecord(item) &&
        isNonEmptyString(item.id) &&
        isNonEmptyString(item.name) &&
        Array.isArray(item.dependencies),
    ) ||
    !hasUniqueIds(subsystems as Record<string, unknown>[])
  ) {
    throw invalidBlueprintError();
  }

  if (
    !components.every(
      (item) =>
        isRecord(item) &&
        isNonEmptyString(item.id) &&
        isNonEmptyString(item.name) &&
        Number.isInteger(item.quantity) &&
        (item.quantity as number) >= 1,
    ) ||
    !hasUniqueIds(components as Record<string, unknown>[])
  ) {
    throw invalidBlueprintError();
  }

  if (
    !stages.every(
      (item) =>
        isRecord(item) &&
        isNonEmptyString(item.id) &&
        isNonEmptyString(item.title) &&
        Array.isArray(item.requiredComponents),
    ) ||
    !hasUniqueIds(stages as Record<string, unknown>[])
  ) {
    throw invalidBlueprintError();
  }
}

/**
 * Turn a validated AI blueprint into one connected initial project package:
 * blueprint data, deterministic compatibility/feasibility, a project-specific
 * visual build plan with tasks and dependencies, and the relevant simulation.
 * Any earlier unsaved design on the brief is discarded so a retry after a
 * failed save never reuses a stale blueprint or build plan.
 * Throws instead of returning a project that only appears complete.
 */
export function applyGeneratedProjectPackage(
  project: EngineeringProject,
  blueprint: EngineeringBlueprint,
  options: GeneratedPackageOptions = {},
): EngineeringProject {
  // Runtime guard: the AI response may be incomplete or shaped wrongly.
  assertValidBlueprintShape(blueprint);
  const issues = validateBlueprintIntegrity(blueprint);
  if (issues.length > 0) {
    throw invalidBlueprintError();
  }

  // Keep the student's brief, constraints, interpretation, and analysis only.
  // Regenerating a design must not inherit an old build plan, revision history,
  // compatibility report, or completed work from an earlier unsaved attempt.
  const {
    blueprint: _blueprint,
    originalBlueprint: _originalBlueprint,
    buildBlueprint: _buildBlueprint,
    blueprintVersions: _blueprintVersions,
    projectChanges: _projectChanges,
    taskHistory: _taskHistory,
    troubleshootingHistory: _troubleshootingHistory,
    componentHistory: _componentHistory,
    compatibility: _compatibility,
    feasibility: _feasibility,
    alternatives: _alternatives,
    selectedAlternative: _selectedAlternative,
    experiments: _experiments,
    buildWorkspace: _buildWorkspace,
    recommendedSimulationId: _recommendedSimulationId,
    ...brief
  } = project;

  void [
    _blueprint,
    _originalBlueprint,
    _buildBlueprint,
    _blueprintVersions,
    _projectChanges,
    _taskHistory,
    _troubleshootingHistory,
    _componentHistory,
    _compatibility,
    _feasibility,
    _alternatives,
    _selectedAlternative,
    _experiments,
    _buildWorkspace,
    _recommendedSimulationId,
  ];

  const base: EngineeringProject = {
    ...brief,
    blueprint: null,
    feasibility: null,
    status: "interpreted",
    alternatives: [],
    selectedAlternative: null,
    ...(options.analysis !== undefined ? { engineeringAnalysis: options.analysis } : {}),
  };

  const withDesign = applyBlueprintToProject(base, blueprint, {
    now: options.now,
    interpretation: options.interpretation ?? base.interpretation ?? undefined,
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
