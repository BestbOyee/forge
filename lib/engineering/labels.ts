import type {
  BudgetStatus,
  EvidenceConfidence,
  ProjectComponent,
  BuildPhase,
  ComponentCategory,
  OverallStatus,
  RequirementSource,
  ResourceStatus,
  RiskSeverity,
  SkillStatus,
  StageStatus,
  TechnicalStatus,
  TimeStatus,
  UnresolvedCategory,
  UnresolvedSeverity,
} from "@/types/engineering";
import type { CatalogComponent, CatalogVerificationStatus } from "@/types/catalog";
import type { CompatibilityStatus } from "@/types/compatibility";
import type { ParameterSourceInfo } from "@/types/simulation";

export const COMPONENT_CATEGORY_LABELS: Record<ComponentCategory, string> = {
  electronics: "Electronics",
  sensors: "Sensors",
  actuators: "Actuators",
  power: "Power",
  mechanical: "Mechanical",
  structural: "Structural",
  materials: "Materials",
  software: "Software",
  other: "Other",
};

export const OVERALL_STATUS_LABELS: Record<OverallStatus, string> = {
  feasible: "Feasible",
  "feasible-with-caveats": "Feasible with modifications",
  "not-feasible": "Significant constraints",
  unknown: "Insufficient information",
};

export const BUDGET_STATUS_LABELS: Record<BudgetStatus, string> = {
  "within-budget": "Within budget",
  "over-budget": "Over budget",
  unknown: "Unknown",
};

export const RESOURCE_STATUS_LABELS: Record<ResourceStatus, string> = {
  "all-available": "All available",
  "missing-resources": "Missing resources",
  unknown: "Not checked",
};

export const TIME_STATUS_LABELS: Record<TimeStatus, string> = {
  sufficient: "Time sufficient",
  insufficient: "Not enough time",
  unknown: "Unknown",
};

export const TECHNICAL_STATUS_LABELS: Record<TechnicalStatus, string> = {
  unverified: "Unverified",
  "partially-verified": "Partly verified",
  verified: "Verified",
};

export const SKILL_STATUS_LABELS: Record<SkillStatus, string> = {
  "skills-available": "Skills covered",
  "skills-to-learn": "Skills to learn",
  unknown: "Not assessed",
};

export const STAGE_STATUS_LABELS: Record<StageStatus, string> = {
  "not-started": "Not started",
  "in-progress": "In progress",
  completed: "Completed",
};

export const UNRESOLVED_CATEGORY_LABELS: Record<UnresolvedCategory, string> = {
  budget: "Budget",
  tools: "Tools",
  materials: "Materials",
  software: "Software",
  time: "Time",
  technical: "Technical",
  information: "Information",
};

export const SEVERITY_LABELS: Record<RiskSeverity | UnresolvedSeverity, string> = {
  low: "Low",
  medium: "Medium",
  high: "High",
  info: "Info",
  warning: "Warning",
  critical: "Critical",
};

export const BUILD_PHASE_LABELS: Record<BuildPhase, string> = {
  design: "Design",
  acquisition: "Component acquisition",
  construction: "Construction",
  programming: "Programming",
  integration: "Integration",
  testing: "Testing",
  iteration: "Iteration",
};

export const REQUIREMENT_SOURCE_LABELS: Record<RequirementSource, string> = {
  student: "Provided by you",
  assumption: "Assumption",
  "needs-clarification": "Needs clarification",
};

export const EVIDENCE_CONFIDENCE_LABELS: Record<EvidenceConfidence, string> = {
  verified: "Verified",
  estimated: "Estimated",
  assumed: "Assumed",
  unknown: "Unknown",
};

export const EVIDENCE_CONFIDENCE_DESCRIPTIONS: Record<EvidenceConfidence, string> = {
  verified: "Supported by a recorded source or documented measurement.",
  estimated: "Calculated or approximated from available information.",
  assumed: "Used because the information is missing.",
  unknown: "Not enough information for a reliable claim.",
};

export const EVIDENCE_CONFIDENCE_TITLES: Record<EvidenceConfidence, string> = {
  verified: "Verified: supported by a recorded source or documented measurement.",
  estimated: "Estimated: calculated or approximated from available information.",
  assumed: "Assumed: used because the information is missing.",
  unknown: "Unknown: not enough information for a reliable claim.",
};

/** Map a catalog verification status to the shared four-level evidence model. */
export function catalogEvidenceConfidence(
  status: CatalogVerificationStatus,
  hasSource: boolean,
): EvidenceConfidence {
  if (status === "verified" || status === "partially-verified") {
    return hasSource ? "verified" : "unknown";
  }
  if (status === "estimated") return "estimated";
  return "unknown";
}

/** Evidence label for a project component or its catalog record. */
export function componentEvidenceConfidence(
  component: Pick<ProjectComponent, "verificationStatus">,
  catalog?: CatalogComponent | null,
): EvidenceConfidence {
  if (catalog) {
    return catalogEvidenceConfidence(catalog.verificationStatus, catalog.sources.length > 0);
  }
  if (component.verificationStatus === "verified") return "verified";
  if (component.verificationStatus === "ai-estimated") return "estimated";
  return "unknown";
}

/** Evidence label for a component's cost, using source-backed catalog prices. */
export function componentPriceConfidence(
  component: Pick<ProjectComponent, "estimatedCost" | "verificationStatus">,
  catalog?: CatalogComponent | null,
): EvidenceConfidence {
  if (component.estimatedCost == null) return "unknown";
  if (catalog) {
    if (catalog.estimatedCostUsd == null) return "unknown";
    return catalogEvidenceConfidence(catalog.verificationStatus, catalog.sources.length > 0);
  }
  return component.verificationStatus === "verified" ? "verified" : "estimated";
}

/**
 * Evidence label for a simulation input parameter. Direct catalog values keep
 * their catalog support; derived approximations, calculated sums, and saved
 * predictions are estimates; defaults and illustrative values are assumptions.
 */
export function simulationParameterConfidence(
  info: ParameterSourceInfo | undefined,
): EvidenceConfidence {
  if (!info) return "assumed";
  switch (info.source) {
    case "catalog-derived": {
      const note = `${info.label} ${info.note ?? ""}`;
      if (/verification status:\s*unverified/i.test(note)) return "unknown";
      if (/derived|simplified|approximat|not a datasheet/i.test(note)) return "estimated";
      return "verified";
    }
    case "project-data":
      return "estimated";
    case "student":
    case "illustrative":
    case "definition-default":
      return "assumed";
    case "experiment":
      return "estimated";
    default:
      return "assumed";
  }
}

/** Evidence label for a deterministic compatibility result. */
export function compatibilityEvidenceConfidence(
  status: CompatibilityStatus,
  evidenceStatus: CatalogVerificationStatus | "unknown",
): EvidenceConfidence {
  if (status === "unknown" || evidenceStatus === "unknown") return "unknown";
  if (status === "incompatible") {
    // A known conflict is based on the listed evidence; if that evidence is
    // unverified it remains an estimate rather than a confirmed fact.
    return evidenceStatus === "unverified" ? "estimated" : catalogEvidenceConfidence(evidenceStatus, true);
  }
  if (status === "compatible-with-conditions") {
    return evidenceStatus === "unverified" ? "estimated" : catalogEvidenceConfidence(evidenceStatus, true);
  }
  return catalogEvidenceConfidence(evidenceStatus, true);
}
