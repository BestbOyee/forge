/**
 * Deterministic compatibility engine types for FORGE Phase 3.
 */

import type { CatalogVerificationStatus } from "./catalog";

export const COMPATIBILITY_STATUSES = [
  "compatible",
  "compatible-with-conditions",
  "incompatible",
  "unknown",
] as const;
export type CompatibilityStatus = (typeof COMPATIBILITY_STATUSES)[number];

export const COMPATIBILITY_DIMENSIONS = [
  "electrical",
  "power",
  "mechanical",
  "communication",
  "resources",
] as const;
export type CompatibilityDimension = (typeof COMPATIBILITY_DIMENSIONS)[number];

export interface CompatibilityComponentRef {
  id: string;
  name: string;
  catalogComponentId: string | null;
}

export interface RelevantSpecValue {
  componentName: string;
  label: string;
  value: string;
  verification: CatalogVerificationStatus | "unknown";
}

export interface CompatibilityResult {
  id: string;
  dimension: CompatibilityDimension;
  status: CompatibilityStatus;
  /** Stable rule identifier, for example `electrical.supply-voltage`. */
  ruleId: string;
  title: string;
  /** One-line result summary. */
  summary: string;
  /** Plain-language explanation of why the rule produced this status. */
  explanation: string;
  nextSteps: string[];
  components: CompatibilityComponentRef[];
  subsystemIds: string[];
  relevantSpecs: RelevantSpecValue[];
  /** Verification quality of the evidence behind this result. */
  evidenceStatus: CatalogVerificationStatus | "unknown";
  severity: "info" | "warning" | "critical";
}

export const CONNECTION_RELATIONSHIPS = [
  "powers",
  "charges",
  "controls",
  "communicates-with",
  "drives",
  "mounts-to",
] as const;
export type ConnectionRelationship = (typeof CONNECTION_RELATIONSHIPS)[number];

export interface ComponentConnection {
  id: string;
  fromComponentId: string;
  toComponentId: string;
  relationship: ConnectionRelationship;
  label: string;
  explanation: string;
  crossSubsystem: boolean;
  fromSubsystemId: string | null;
  toSubsystemId: string | null;
  /** Compatibility status of the rule that evaluated this relationship. */
  status: CompatibilityStatus | null;
  relatedResultIds: string[];
}

export interface MissingRelationship {
  id: string;
  componentId: string;
  componentName: string;
  expectedRole: string;
  description: string;
  subsystemId: string | null;
}

export interface MissingSpecification {
  componentId: string;
  componentName: string;
  catalogComponentId: string | null;
  missing: string[];
  reason: string;
}

export interface SupportingComponentStatus {
  name: string;
  neededBy: string[];
  presentInProject: boolean;
  presentInAvailableMaterials: boolean;
  note: string;
}

export interface CompatibilitySummary {
  compatible: number;
  conditional: number;
  incompatible: number;
  unknown: number;
  total: number;
}

export type ComponentAlternativeKind =
  | "replace-component"
  | "modify-power-system"
  | "change-design"
  | "information-needed";

export type ComponentAlternativeOperation =
  | {
      type: "replace-component";
      componentId: string;
      catalogComponentId: string;
    }
  | {
      type: "add-component";
      catalogComponentId: string;
      subsystemId: string | null;
      purpose: string;
    }
  | {
      type: "change-quantity";
      componentId: string;
      quantity: number;
    };

export interface ComponentAlternative {
  id: string;
  issueResultId: string;
  kind: ComponentAlternativeKind;
  title: string;
  summary: string;
  /** What changes compared with the current design. */
  changes: string[];
  /** What stays the same after applying this option. */
  remainsUnchanged: string[];
  addedComponents: string[];
  /** Cost implication text. Unknown prices stay unknown. */
  costImplication: string;
  costDeltaUsd: number | null;
  newConcerns: string[];
  tradeoffs: string[];
  informationNeeded: string[];
  /** False for information-needed guidance that cannot be applied yet. */
  actionable: boolean;
  operations: ComponentAlternativeOperation[];
  simulatedSummary: CompatibilitySummary | null;
  simulatedIssueStatus: CompatibilityStatus | null;
}

export interface ProjectCompatibilityReport {
  source: "forge-deterministic-engine";
  generatedAt: string;
  catalogVersion: string;
  summary: CompatibilitySummary;
  results: CompatibilityResult[];
  connections: ComponentConnection[];
  missingRelationships: MissingRelationship[];
  missingSpecifications: MissingSpecification[];
  supportingComponents: SupportingComponentStatus[];
  unmatchedComponents: MissingSpecification[];
  alternatives: ComponentAlternative[];
  majorIssues: string[];
  notes: string[];
}

export type ComponentChangeKind =
  | "select-catalog-component"
  | "add-component"
  | "remove-component"
  | "assign-subsystem"
  | "apply-alternative"
  | "restore-history";

export interface ComponentChangeRecord {
  id: string;
  kind: ComponentChangeKind;
  summary: string;
  timestamp: string;
  previousComponents: unknown[];
  nextComponents: unknown[];
  alternativeId?: string | null;
  resolvedIssueIds?: string[];
}

/** Project-level selections and history stored with the project. */
export interface ProjectCompatibilityState {
  report: ProjectCompatibilityReport | null;
}

export interface CompatibilityAssessment {
  summary: CompatibilitySummary;
  status: "pass" | "conditional" | "conflict" | "unknown";
  incompatibleIssues: string[];
  conditionalIssues: string[];
  unknownIssues: string[];
  summaryText: string;
}
