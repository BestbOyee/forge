/**
 * Bridges the authoritative FORGE compatibility engine to Studio assemblies.
 *
 * Studio instances are adapted to ProjectComponent records and evaluated by
 * the existing deterministic engine. No engineering rules are duplicated here.
 */

import type { ProjectComponent } from "@/types/engineering";
import type {
  StudioCheckCategory,
  StudioCheckStatus,
  StudioEvidenceItem,
  StudioValidationIssue,
} from "@/types/studio";
import type { ProjectCompatibilityReport } from "@/types/compatibility";
import { CATALOG_COMPONENTS } from "@/lib/catalog/data";
import { createProjectComponentFromCatalog } from "@/lib/catalog/project-link";
import { evaluateCompatibilityCore } from "@/lib/engineering/compatibility";
import { getStudioCatalogComponent } from "./library";
import type { StudioDocument } from "./design";

const COMPATIBILITY_STATUS_MAP = {
  compatible: "pass",
  "compatible-with-conditions": "warning",
  incompatible: "fail",
  unknown: "unknown",
} as const satisfies Record<string, StudioCheckStatus>;

function categoryForDimension(dimension: string): StudioCheckCategory {
  if (dimension === "mechanical") return "mechanical";
  if (dimension === "resources") return "role";
  // Electrical, power, and communication checks all belong to electrical compatibility.
  return "electrical";
}

function adaptationForInstance(document: StudioDocument): ProjectComponent[] {
  return document.components.map((instance) => {
    const catalog = getStudioCatalogComponent(instance.catalogComponentId);
    if (catalog) {
      const adapted = createProjectComponentFromCatalog({
        id: instance.id,
        catalog,
        subsystemId: null,
        purpose: `Studio assembly component: ${catalog.primaryFunction}`,
        quantity: 1,
      });
      return adapted;
    }
    return {
      id: instance.id,
      name: `Unknown catalog component (${instance.catalogComponentId})`,
      category: "other",
      quantity: 1,
      purpose: "Component is not linked to a catalog record.",
      estimatedCost: null,
      specifications: [],
      compatibilityRequirements: [],
      verificationStatus: "unverified",
      catalogComponentId: instance.catalogComponentId,
    } satisfies ProjectComponent;
  });
}

export interface StudioCompatibilityEvaluation {
  report: ProjectCompatibilityReport;
  issues: StudioValidationIssue[];
  missingSpecifications: ProjectCompatibilityReport["missingSpecifications"];
  missingRelationships: ProjectCompatibilityReport["missingRelationships"];
}

/**
 * Evaluate the Studio assembly with the existing FORGE compatibility engine.
 * Unknown values stay unknown; missing specifications and missing roles are
 * returned as separate unknown/warning findings.
 */
export function evaluateStudioCompatibility(
  document: StudioDocument,
  options: { now?: string } = {},
): StudioCompatibilityEvaluation {
  const evaluatedAt = options.now ?? new Date().toISOString();
  const instanceIds = new Set(document.components.map((instance) => instance.id));
  const components = adaptationForInstance(document);
  const report = evaluateCompatibilityCore({
    projectId: "studio-assembly",
    title: document.name,
    components,
    subsystems: [],
    catalog: CATALOG_COMPONENTS,
    generatedAt: evaluatedAt,
  });

  const issues: StudioValidationIssue[] = [];

  for (const result of report.results) {
    const affectedInstanceIds = result.components
      .map((component) => component.id)
      .filter((id) => instanceIds.has(id));
    const evidence: StudioEvidenceItem[] = result.relevantSpecs.map((spec) => ({
      label: spec.label,
      value: spec.value,
      component: spec.componentName,
    }));
    const explanationParts = [result.summary, result.explanation].filter(
      (part) => part && part.trim().length > 0,
    );
    issues.push({
      id: `compat-${result.id}`,
      checkId: result.id,
      status: COMPATIBILITY_STATUS_MAP[result.status] ?? "unknown",
      category: categoryForDimension(result.dimension),
      ruleId: result.ruleId,
      title: result.title,
      explanation: explanationParts.join(" "),
      suggestedAction:
        result.nextSteps.length > 0
          ? result.nextSteps.join(" ")
          : "Review the component selection and catalog specifications.",
      affectedInstanceIds,
      connectionId: null,
      evidence,
      approximateLocationCm: null,
      evaluatedAt,
      proposedAdjustment: null,
    });
  }

  for (const missing of report.missingRelationships) {
    issues.push({
      id: `compat-missing-role-${missing.id}`,
      checkId: missing.id,
      status: "warning",
      category: "role",
      ruleId: "role.missing-relationship",
      title: `Missing ${missing.expectedRole.toLowerCase()} for ${missing.componentName}`,
      explanation: `FORGE checked the roles of the placed components. ${missing.description} The assembly cannot perform its intended function without this supporting part.`,
      suggestedAction: `Add a suitable ${missing.expectedRole.toLowerCase()} and connect it in the assembly.`,
      affectedInstanceIds: instanceIds.has(missing.componentId) ? [missing.componentId] : [],
      connectionId: null,
      evidence: [
        { label: "Expected role", value: missing.expectedRole },
        { label: "Component", value: missing.componentName },
      ],
      approximateLocationCm: null,
      evaluatedAt,
      proposedAdjustment: null,
    });
  }

  for (const missing of report.missingSpecifications) {
    issues.push({
      id: `compat-missing-spec-${missing.componentId}`,
      checkId: `missing-spec-${missing.componentId}`,
      status: "unknown",
      category: "information",
      ruleId: "compatibility.missing-specifications",
      title: `Missing specifications for ${missing.componentName}`,
      explanation: `${missing.reason} Missing information: ${missing.missing.join(", ")}. Unknown specifications are never treated as compatible.`,
      suggestedAction: `Find these values in the component datasheet or choose a verified catalog part: ${missing.missing.join(", ")}.`,
      affectedInstanceIds: instanceIds.has(missing.componentId) ? [missing.componentId] : [],
      connectionId: null,
      evidence: missing.missing.map((field) => ({
        label: "Missing specification",
        value: field,
        component: missing.componentName,
      })),
      approximateLocationCm: null,
      evaluatedAt,
      proposedAdjustment: null,
    });
  }

  return {
    report,
    issues,
    missingSpecifications: report.missingSpecifications,
    missingRelationships: report.missingRelationships,
  };
}
