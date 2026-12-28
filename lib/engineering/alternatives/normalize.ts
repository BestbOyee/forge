import type { AlternativesDraft } from "@/types/ai";
import type { ProjectAlternative } from "@/types/engineering";
import type { ProjectConstraints } from "@/types/project";
import {
  cleanTextList,
  normalizeBlueprintDraft,
} from "@/lib/engineering/components/normalize";
import { validateBlueprintIntegrity } from "@/lib/engineering/validation/blueprint";
import { buildFeasibilityInputFromBlueprint } from "@/lib/engineering/feasibility/inputs";
import { evaluateFeasibility } from "@/lib/engineering/feasibility/evaluate";

function slugifyId(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
}

/**
 * Turn an AI alternatives draft into normalized alternatives. Each alternative
 * gets a deterministic blueprint and a fresh deterministic feasibility report
 * evaluated against the student's constraints. Invalid alternatives are dropped
 * instead of shown with broken data.
 */
export function normalizeAlternativesDraft(
  draft: AlternativesDraft,
  constraints: ProjectConstraints,
  generatedAt?: string,
): ProjectAlternative[] {
  const usedIds = new Set<string>();
  const alternatives: ProjectAlternative[] = [];

  for (const [index, raw] of draft.alternatives.entries()) {
    let blueprint;
    try {
      blueprint = normalizeBlueprintDraft(raw.blueprint);
    } catch {
      continue;
    }
    if (blueprint.safetyStatus === "restricted") continue;
    if (validateBlueprintIntegrity(blueprint).length > 0) continue;

    const baseId = slugifyId(raw.id) || `alternative-${index + 1}`;
    let id = baseId;
    let suffix = 2;
    while (usedIds.has(id)) {
      id = `${baseId}-${suffix}`;
      suffix += 1;
    }
    usedIds.add(id);

    const feasibilityInput = buildFeasibilityInputFromBlueprint(blueprint, constraints);
    const feasibility = evaluateFeasibility({
      ...feasibilityInput,
      ...(generatedAt !== undefined ? { generatedAt } : {}),
    });

    const summary = raw.summary.trim();
    const evolutionPath = raw.evolutionPath.trim();
    if (!raw.name.trim() || !summary || !evolutionPath) continue;

    alternatives.push({
      id,
      name: raw.name.trim(),
      summary,
      changes: cleanTextList(raw.changes ?? []),
      remainsSame: cleanTextList(raw.remainsSame ?? []),
      capabilitiesLost: cleanTextList(raw.capabilitiesLost ?? []),
      capabilitiesPreserved: cleanTextList(raw.capabilitiesPreserved ?? []),
      fitsConstraintsBecause: cleanTextList(raw.fitsConstraintsBecause ?? []),
      newComponents: cleanTextList(raw.newComponents ?? []),
      newSkills: cleanTextList(raw.newSkills ?? []),
      evolutionPath,
      blueprint,
      feasibility,
    });

    if (alternatives.length >= 3) break;
  }

  return alternatives;
}
