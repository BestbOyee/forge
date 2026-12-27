import type { BlueprintDraft } from "@/types/ai";
import type {
  ComponentCategory,
  EngineeringBlueprint,
  ProjectComponent,
  ProjectStage,
  ProjectSubsystem,
} from "@/types/engineering";
import { COMPONENT_CATEGORIES, STAGE_STATUSES } from "@/types/engineering";
import { isValidCost, roundCurrency } from "@/lib/engineering/calculations/money";
import { roundHours, summarizeStageHours } from "@/lib/engineering/calculations/time";
import { cleanResourceList, normalizeResourceName } from "@/lib/engineering/components/matching";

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

function cleanTextList(items: ReadonlyArray<string>): string[] {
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

/**
 * Turn an AI blueprint draft into a clean, deterministic EngineeringBlueprint.
 *
 * - IDs are slugified and made unique.
 * - Dependencies and stage component references are resolved to canonical IDs.
 *   References that cannot be resolved are removed instead of invented.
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

  const subsystems: ProjectSubsystem[] = rawSubsystems.map(({ original, id }) => {
    const dependencies = cleanTextList(
      (original.dependencies ?? [])
        .map((dependency) => subsystemLookup.get(dependency.trim().toLowerCase()))
        .filter((value): value is string => Boolean(value) && value !== id),
    );
    return {
      id,
      name: original.name.trim(),
      description: original.description.trim(),
      function: original.function.trim(),
      dependencies,
    };
  });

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
    const purpose = raw.purpose.trim();

    const existing = merged.get(key);
    if (existing) {
      existing.quantity = normalizeQuantity(existing.quantity + quantity);
      existing.estimatedCost = mergeCost(existing.estimatedCost, cost);
      existing.specifications = unionLists(existing.specifications, specifications);
      existing.compatibilityRequirements = unionLists(
        existing.compatibilityRequirements,
        compatibilityRequirements,
      );
      if (purpose.length > existing.purpose.length) existing.purpose = purpose;
      existing.verificationStatus = existing.estimatedCost != null ? "ai-estimated" : "unverified";
      return;
    }

    merged.set(key, {
      id: uniqueId(raw.id, "comp", index, usedComponentIds),
      name,
      category: normalizeCategory(raw.category),
      quantity,
      purpose,
      estimatedCost: cost,
      specifications,
      compatibilityRequirements,
      verificationStatus: cost != null ? "ai-estimated" : "unverified",
    });
  });

  const components = Array.from(merged.values());

  /* ------------------------------- Stages -------------------------------- */
  const componentLookup = new Map<string, string>();
  draft.components.forEach((raw) => {
    const key = raw.id.trim().toLowerCase();
    const nameKey = normalizeResourceName(raw.name);
    const mergedEntry =
      merged.get(nameKey || raw.name.trim().toLowerCase()) ?? null;
    if (!mergedEntry) return;
    if (key && !componentLookup.has(key)) componentLookup.set(key, mergedEntry.id);
    if (nameKey && !componentLookup.has(nameKey)) componentLookup.set(nameKey, mergedEntry.id);
  });
  for (const component of components) {
    const nameKey = normalizeResourceName(component.name);
    if (nameKey && !componentLookup.has(nameKey)) componentLookup.set(nameKey, component.id);
  }

  const usedStageIds = new Set<string>();
  const stages: ProjectStage[] = draft.stages.map((raw, index) => {
    const hours = normalizeHours(raw.estimatedDurationHours);
    const requiredComponents = cleanTextList(
      (raw.requiredComponents ?? [])
        .map((reference) => {
          const trimmed = reference.trim();
          return (
            componentLookup.get(trimmed.toLowerCase()) ??
            componentLookup.get(normalizeResourceName(trimmed)) ??
            null
          );
        })
        .filter((value): value is string => Boolean(value)),
    );
    const estimatedDuration = raw.estimatedDuration.trim() || (hours ? `About ${hours} hours` : "Not estimated");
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
    requiredTools: cleanResourceList(draft.requiredTools ?? []),
    requiredMaterials: cleanResourceList(draft.requiredMaterials ?? []),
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
