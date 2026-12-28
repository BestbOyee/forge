import type { BlueprintDraft, BlueprintDraftDependency } from "@/types/ai";
import type {
  ComponentCategory,
  EngineeringBlueprint,
  ProjectComponent,
  ProjectDependency,
  ProjectStage,
  ProjectSubsystem,
} from "@/types/engineering";
import { BUILD_PHASES, COMPONENT_CATEGORIES, STAGE_STATUSES } from "@/types/engineering";
import { isValidCost, roundCurrency } from "@/lib/engineering/calculations/money";
import { roundHours, summarizeStageHours } from "@/lib/engineering/calculations/time";
import { cleanResourceList, normalizeResourceName } from "@/lib/engineering/components/matching";
import { inferStagePhase } from "@/lib/engineering/feasibility/analysis";

export const BLUEPRINT_ASSUMPTION =
  "Blueprint details are AI preliminary estimates. Component prices, specifications, durations, and availability are not verified.";
export const BLUEPRINT_UNVERIFIED_NOTE =
  "Component prices, specifications, availability, and compatibility are unverified AI estimates.";

function slugifyId(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
}

function uniqueId(preferred: string, fallbackPrefix: string, index: number, used: Set<string>): string {
  const fallback = `${fallbackPrefix}-${index + 1}`;
  const base = slugifyId(preferred) || fallback;
  let candidate = base;
  let suffix = 2;
  while (used.has(candidate)) {
    candidate = `${base}-${suffix}`;
    suffix += 1;
  }
  used.add(candidate);
  return candidate;
}

/** Trim, collapse spaces, drop blanks, remove case-insensitive duplicates. */
export function cleanTextList(items: ReadonlyArray<string>): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of items) {
    const cleaned = item.trim().replace(/\s+/g, " ");
    if (!cleaned) continue;
    const key = cleaned.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(cleaned);
  }
  return result;
}

function normalizeQuantity(value: number): number {
  if (!Number.isFinite(value) || value < 1) return 1;
  return Math.min(500, Math.round(value));
}

function normalizeCost(value: number | null): number | null {
  if (value == null || !isValidCost(value)) return null;
  return roundCurrency(Math.min(value, 1_000_000));
}

function normalizeCategory(value: string): ComponentCategory {
  return (COMPONENT_CATEGORIES as ReadonlyArray<string>).includes(value)
    ? (value as ComponentCategory)
    : "other";
}

function mergeCost(existing: number | null, incoming: number | null): number | null {
  if (existing == null) return incoming;
  if (incoming == null) return existing;
  // Conservative: when duplicates disagree, keep the higher unit estimate.
  return Math.max(existing, incoming);
}

function unionLists(a: string[], b: string[]): string[] {
  return cleanTextList([...a, ...b]);
}

function normalizeHours(value: number | null): number | null {
  if (value == null || !Number.isFinite(value) || value <= 0) return null;
  return roundHours(Math.min(value, 1000));
}

function cleanOptionalText(value: string | null | undefined): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim().replace(/\s+/g, " ");
  return trimmed.length > 0 ? trimmed : null;
}

/** Remove back edges so the subsystem dependency graph is acyclic. */
function breakDependencyCycles(subsystems: ProjectSubsystem[]): ProjectSubsystem[] {
  const depsById = new Map<string, string[]>(subsystems.map((s) => [s.id, [...s.dependencies]]));
  const state = new Map<string, 0 | 1 | 2>();

  const visit = (id: string) => {
    state.set(id, 1);
    const deps = depsById.get(id) ?? [];
    for (const dep of [...deps]) {
      const depState = state.get(dep) ?? 0;
      if (depState === 1) {
        // Back edge: remove id -> dep to keep the graph acyclic.
        depsById.set(
          id,
          (depsById.get(id) ?? []).filter((item) => item !== dep),
        );
      } else if (depState === 0) {
        visit(dep);
      }
    }
    state.set(id, 2);
  };

  for (const subsystem of subsystems) {
    if ((state.get(subsystem.id) ?? 0) === 0) visit(subsystem.id);
  }

  return subsystems.map((subsystem) => ({
    ...subsystem,
    dependencies: depsById.get(subsystem.id) ?? [],
  }));
}

/**
 * Turn an AI blueprint draft into a clean, deterministic EngineeringBlueprint.
 *
 * - IDs are slugified and made unique.
 * - Dependencies, dependency details, component subsystem links, and stage
 *   component references are resolved to canonical IDs.
 *   References that cannot be resolved are removed instead of invented.
 * - Dependency cycles are broken deterministically.
 * - Duplicate component names are merged (quantities added, higher cost kept).
 * - Stages start as "not-started"; verification status is derived from data.
 */
export function normalizeBlueprintDraft(draft: BlueprintDraft): EngineeringBlueprint {
  /* ----------------------------- Subsystems ------------------------------ */
  const usedSubsystemIds = new Set<string>();
  const rawSubsystems = draft.subsystems.map((subsystem, index) => ({
    original: subsystem,
    id: uniqueId(subsystem.id, "sub", index, usedSubsystemIds),
  }));

  const subsystemLookup = new Map<string, string>();
  for (const { original, id } of rawSubsystems) {
    for (const candidate of [original.id, original.name, id]) {
      const key = candidate.trim().toLowerCase();
      if (key && !subsystemLookup.has(key)) subsystemLookup.set(key, id);
    }
  }
  const resolveSubsystem = (reference: string | null | undefined): string | null => {
    if (!reference) return null;
    const key = reference.trim().toLowerCase();
    if (!key) return null;
    return subsystemLookup.get(key) ?? subsystemLookup.get(normalizeResourceName(reference)) ?? null;
  };

  /* ----------------------------- Components ------------------------------ */
  const usedComponentIds = new Set<string>();
  const merged = new Map<string, ProjectComponent>();

  draft.components.forEach((raw, index) => {
    const name = raw.name.trim().replace(/\s+/g, " ");
    if (!name) return;
    const key = normalizeResourceName(name) || name.toLowerCase();
    const quantity = normalizeQuantity(raw.quantity);
    const cost = normalizeCost(raw.estimatedCost);
    const specifications = cleanTextList(raw.specifications ?? []);
    const compatibilityRequirements = cleanTextList(raw.compatibilityRequirements ?? []);
    const supportingComponents = cleanResourceList(raw.supportingComponents ?? []);
    const purpose = raw.purpose.trim();
    const whyNeeded = cleanOptionalText(raw.whyNeeded) ?? purpose;
    const subsystemId = resolveSubsystem(raw.subsystem);
    const costBasis = cost != null ? cleanOptionalText(raw.costBasis) : null;

    const existing = merged.get(key);
    if (existing) {
      existing.quantity = normalizeQuantity(existing.quantity + quantity);
      existing.estimatedCost = mergeCost(existing.estimatedCost, cost);
      existing.specifications = unionLists(existing.specifications, specifications);
      existing.compatibilityRequirements = unionLists(
        existing.compatibilityRequirements,
        compatibilityRequirements,
      );
      existing.supportingComponents = unionLists(
        existing.supportingComponents ?? [],
        supportingComponents,
      );
      existing.subsystemId = existing.subsystemId ?? subsystemId;
      if (purpose.length > existing.purpose.length) existing.purpose = purpose;
      if (whyNeeded.length > (existing.whyNeeded ?? "").length) existing.whyNeeded = whyNeeded;
      if (!existing.costBasis && costBasis) existing.costBasis = costBasis;
      existing.verificationStatus = existing.estimatedCost != null ? "ai-estimated" : "unverified";
      return;
    }

    merged.set(key, {
      id: uniqueId(raw.id, "comp", index, usedComponentIds),
      name,
      category: normalizeCategory(raw.category),
      quantity,
      purpose,
      whyNeeded,
      subsystemId,
      estimatedCost: cost,
      costBasis,
      specifications,
      compatibilityRequirements,
      supportingComponents,
      verificationStatus: cost != null ? "ai-estimated" : "unverified",
    });
  });

  const components = Array.from(merged.values());

  /* --------------------------- Component lookup --------------------------- */
  const componentLookup = new Map<string, string>();
  draft.components.forEach((raw) => {
    const key = raw.id.trim().toLowerCase();
    const nameKey = normalizeResourceName(raw.name);
    const mergedEntry = merged.get(nameKey || raw.name.trim().toLowerCase()) ?? null;
    if (!mergedEntry) return;
    if (key && !componentLookup.has(key)) componentLookup.set(key, mergedEntry.id);
    if (nameKey && !componentLookup.has(nameKey)) componentLookup.set(nameKey, mergedEntry.id);
  });
  for (const component of components) {
    const nameKey = normalizeResourceName(component.name);
    if (nameKey && !componentLookup.has(nameKey)) componentLookup.set(nameKey, component.id);
  }
  const resolveComponent = (reference: string): string | null => {
    const trimmed = reference.trim();
    if (!trimmed) return null;
    return (
      componentLookup.get(trimmed.toLowerCase()) ??
      componentLookup.get(normalizeResourceName(trimmed)) ??
      null
    );
  };

  /* ----------------------- Dependencies from details ---------------------- */
  const details = draft.dependencyDetails ?? [];
  const resolveDetailPair = (
    detail: BlueprintDraftDependency,
  ): { subsystemId: string; dependsOnId: string } | null => {
    const subsystemId = resolveSubsystem(detail.subsystem);
    const dependsOnId = resolveSubsystem(detail.dependsOn);
    if (!subsystemId || !dependsOnId || subsystemId === dependsOnId) return null;
    return { subsystemId, dependsOnId };
  };

  const detailPairsBySubsystem = new Map<string, string[]>();
  for (const detail of details) {
    const pair = resolveDetailPair(detail);
    if (!pair) continue;
    const list = detailPairsBySubsystem.get(pair.subsystemId) ?? [];
    if (!list.includes(pair.dependsOnId)) list.push(pair.dependsOnId);
    detailPairsBySubsystem.set(pair.subsystemId, list);
  }

  /* --------------------------- Subsystem shape ---------------------------- */
  const withDeps: ProjectSubsystem[] = rawSubsystems.map(({ original, id }) => {
    const associated = cleanTextList(
      (original.associatedComponents ?? [])
        .map((reference) => resolveComponent(reference))
        .filter((value): value is string => Boolean(value)),
    );
    const fromComponents = components
      .filter((component) => component.subsystemId === id)
      .map((component) => component.id);
    const dependencies = cleanTextList(
      [
        ...(original.dependencies ?? [])
          .map((dependency) => resolveSubsystem(dependency))
          .filter((value): value is string => Boolean(value) && value !== id),
        ...(detailPairsBySubsystem.get(id) ?? []).filter((value) => value !== id),
      ],
    );
    const requiredFunctions = cleanTextList(original.requiredFunctions ?? []);
    const functionText = original.function.trim();
    return {
      id,
      name: original.name.trim(),
      purpose: cleanOptionalText(original.purpose) ?? functionText,
      description: original.description.trim(),
      function: functionText,
      requiredFunctions:
        requiredFunctions.length > 0 ? requiredFunctions : functionText ? [functionText] : [],
      componentIds: cleanTextList([...associated, ...fromComponents]),
      dependencies,
      majorChallenges: cleanTextList(original.majorChallenges ?? []),
      completionCriteria: cleanTextList(original.completionCriteria ?? []),
    };
  });

  const subsystems = breakDependencyCycles(withDeps);
  const subsystemName = new Map(subsystems.map((subsystem) => [subsystem.id, subsystem.name]));

  /* ------------------------- Dependency details --------------------------- */
  const usedDependencyIds = new Set<string>();
  const dependencyDetails: ProjectDependency[] = [];
  for (const subsystem of subsystems) {
    for (const dependsOnId of subsystem.dependencies) {
      const matching = details.filter((detail) => {
        const pair = resolveDetailPair(detail);
        return pair?.subsystemId === subsystem.id && pair.dependsOnId === dependsOnId;
      });
      const source = matching[0];
      const dependsOnName = subsystemName.get(dependsOnId) ?? dependsOnId;
      const description =
        cleanOptionalText(source?.description) ??
        `"${subsystem.name}" relies on "${dependsOnName}" for part of its function.`;
      const ifUnavailable =
        cleanOptionalText(source?.ifUnavailable) ??
        `If "${dependsOnName}" is unavailable or incompatible, "${subsystem.name}" cannot perform its function reliably.`;
      const baseId = `dep-${subsystem.id}-${dependsOnId}`.slice(0, 70);
      let dependencyId = baseId;
      let suffix = 2;
      while (usedDependencyIds.has(dependencyId)) {
        dependencyId = `${baseId}-${suffix}`;
        suffix += 1;
      }
      usedDependencyIds.add(dependencyId);
      dependencyDetails.push({
        id: dependencyId,
        subsystemId: subsystem.id,
        dependsOnId,
        description,
        ifUnavailable,
      });
    }
  }

  /* ------------------------------- Stages -------------------------------- */
  const usedStageIds = new Set<string>();
  const stages: ProjectStage[] = draft.stages.map((raw, index) => {
    const hours = normalizeHours(raw.estimatedDurationHours);
    const requiredComponents = cleanTextList(
      (raw.requiredComponents ?? [])
        .map((reference) => resolveComponent(reference))
        .filter((value): value is string => Boolean(value)),
    );
    const estimatedDuration =
      raw.estimatedDuration.trim() || (hours ? `About ${hours} hours` : "Not estimated");
    const validPhase =
      raw.phase && (BUILD_PHASES as ReadonlyArray<string>).includes(raw.phase) ? raw.phase : undefined;
    return {
      id: uniqueId(raw.id, "stage", index, usedStageIds),
      title: raw.title.trim(),
      description: raw.description.trim(),
      prerequisites: cleanResourceList(raw.prerequisites ?? []),
      requiredComponents,
      completionCriteria: cleanTextList(raw.completionCriteria ?? []),
      expectedResult: raw.expectedResult.trim(),
      estimatedDuration,
      estimatedDurationHours: hours,
      phase: inferStagePhase({
        title: raw.title,
        description: raw.description,
        phase: validPhase,
      }),
      status: STAGE_STATUSES[0],
    };
  });

  /* ------------------------- Assumptions and notes ----------------------- */
  const assumptions = cleanTextList(draft.assumptions ?? []);
  if (!assumptions.some((item) => item.toLowerCase().includes("ai preliminary"))) {
    assumptions.push(BLUEPRINT_ASSUMPTION);
  }

  const unverifiedItems = cleanTextList(draft.unverifiedItems ?? []);
  if (!unverifiedItems.some((item) => item.toLowerCase().includes("unverified ai estimates"))) {
    unverifiedItems.push(BLUEPRINT_UNVERIFIED_NOTE);
  }

  const { estimatedDurationHours } = summarizeStageHours(stages);

  return {
    objective: draft.objective.trim(),
    systemOverview: draft.systemOverview.trim(),
    subsystems,
    components,
    dependencyDetails,
    requiredTools: cleanResourceList(draft.requiredTools ?? []),
    requiredMaterials: cleanResourceList(draft.requiredMaterials ?? []),
    requiredSoftware: cleanResourceList(draft.requiredSoftware ?? []),
    requiredSkills: cleanTextList(draft.requiredSkills ?? []),
    stages,
    estimatedDifficulty: draft.estimatedDifficulty,
    technicalRisks: draft.technicalRisks.map((risk) => ({
      title: risk.title.trim(),
      description: risk.description.trim(),
      severity: risk.severity,
      mitigation: risk.mitigation.trim(),
    })),
    testingObjectives: cleanTextList(draft.testingObjectives ?? []),
    safetyNotes: cleanTextList(draft.safetyNotes ?? []),
    safetyStatus: draft.safetyStatus,
    assumptions,
    unverifiedItems,
    estimatedTotalHours: estimatedDurationHours,
  };
}
