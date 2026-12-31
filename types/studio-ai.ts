/**
 * FORGE Studio Phase 6: AI engineering assistant contracts.
 *
 * The browser sends a compact, structured design context to the server route.
 * Gemini only returns validated text and structured proposals; it never
 * changes the authoritative design directly.
 */

import type { EngineeringDiscipline } from "./engineering";
import type {
  StudioComponentGroup,
  StudioComponentInstance,
  StudioConnection,
  StudioConnectionType,
  StudioVector3,
} from "./studio";

export const STUDIO_AI_SUGGESTED_PROMPTS = [
  "Analyze my current design.",
  "Generate a design from an idea.",
  "Improve my current assembly.",
  "Check component compatibility.",
  "Explain how my design works.",
] as const;

export const STUDIO_AI_TRUST_LEVELS = [
  "VERIFIED",
  "CALCULATED",
  "ESTIMATED",
  "ASSUMED",
  "UNKNOWN",
] as const;
export type StudioAiTrustLevel = (typeof STUDIO_AI_TRUST_LEVELS)[number];

export const STUDIO_AI_TOOL_NAMES = [
  "get_current_design",
  "search_component_catalog",
  "get_component_details",
  "calculate_total_mass",
  "calculate_total_cost",
  "check_component_compatibility",
  "calculate_electrical_requirements",
  "calculate_mechanical_performance",
  "run_design_simulation",
  "inspect_design_constraints",
  "generate_design_proposal",
  "propose_design_modification",
] as const;
export type StudioAiToolName = (typeof STUDIO_AI_TOOL_NAMES)[number];

export interface StudioAiSpecRow {
  label: string;
  value: string;
}

export interface StudioAiConnectedComponent {
  instanceId: string;
  name: string;
  connectionId: string;
  connectionType: StudioConnectionType;
}

export interface StudioAiComponentContext {
  instanceId: string;
  catalogComponentId: string;
  name: string;
  manufacturer: string | null;
  model: string | null;
  category: string;
  categoryLabel: string;
  subcategory: string | null;
  group: string | null;
  dimensions: {
    label: string;
    source: string;
    boxCm: { x: number; y: number; z: number };
    geometryConfidence: string;
  };
  massG: number | null;
  priceUsd: number | null;
  verificationStatus: string;
  specifications: StudioAiSpecRow[];
  electricalSpecifications: StudioAiSpecRow[];
  mechanicalSpecifications: StudioAiSpecRow[];
  connectionTypes: StudioConnectionType[];
  position: StudioVector3;
  rotation: StudioVector3;
  scale: number;
  configuration?: Record<string, string | number | boolean>;
  connectedComponents: StudioAiConnectedComponent[];
  /** Saved persisted connections are echoed so the server can rebuild the document. */
  connectionPoints: {
    connectionId: string;
    sourcePointId: string;
    targetPointId: string;
    connectionType: StudioConnectionType;
  }[];
}

export interface StudioAiDesignContext {
  design: {
    designId: string;
    projectId: string;
    name: string;
    description: string;
    discipline: EngineeringDiscipline;
    revision: number;
    updatedAt: string;
    objectives: string[];
    constraints: {
      budgetUsd: number | null;
      availableTools: string[];
      availableMaterials: string[];
      desiredOutcome: string;
    };
  };
  components: StudioAiComponentContext[];
  /** Persisted connections with point ids. Used by the server to rebuild the document. */
  connections: StudioConnection[];
  groups: StudioComponentGroup[];
  assembly: {
    componentCount: number;
    truncated: boolean;
    knownMassG: number;
    unknownMassCount: number;
    knownCostUsd: number;
    unknownCostCount: number;
    dimensionsCm: { x: number; y: number; z: number } | null;
    relationships: {
      connectionId: string;
      sourceInstanceId: string;
      targetInstanceId: string;
      connectionType: StudioConnectionType;
    }[];
    connectionGraph: {
      instanceId: string;
      connections: { connectionId: string; withInstanceId: string; connectionType: string }[];
    }[];
    unconnectedInstanceIds: string[];
    compatibilityWarnings: {
      status: string;
      title: string;
      explanation: string;
      suggestedAction: string;
      affectedInstanceIds: string[];
    }[];
    unresolvedRequirements: string[];
  };
  engineering: {
    analysisStatus: string;
    checkCounts: { pass: number; warning: number; fail: number; unknown: number; total: number };
    activeWarnings: {
      status: string;
      category: string;
      title: string;
      explanation: string;
      suggestedAction: string;
      affectedInstanceIds: string[];
    }[];
    missingSpecifications: { componentName: string; missing: string[] }[];
    simulationRuns: {
      id: string;
      simulationType: string;
      designRevision: number;
      outdated: boolean;
      status: string;
      scenarioName: string | null;
      createdAt: string;
      keyOutputs: { label: string; value: number | string | null; unit: string; source: string }[];
      warnings: string[];
      missingInputs: string[];
    }[];
  };
}

export interface StudioAiProjectContext {
  projectId: string;
  title: string;
  description: string;
  originalIdea: string;
  objective: string;
  discipline: EngineeringDiscipline;
  experienceLevel: string;
  budgetUsd: number | null;
  desiredOutcome: string;
  availableTools: string[];
  availableMaterials: string[];
  availableTimeHours: number | null;
}

/* -------------------------------------------------------------------------- */
/* Gemini draft proposal schema (validated and normalized on the server)      */
/* -------------------------------------------------------------------------- */

export const STUDIO_AI_PROPOSAL_MODES = ["replace", "modify"] as const;
export type StudioAiProposalMode = (typeof STUDIO_AI_PROPOSAL_MODES)[number];

export const STUDIO_AI_OPERATION_TYPES = [
  "add-component",
  "remove-component",
  "replace-component",
  "move-component",
  "rotate-component",
  "modify-properties",
  "create-connection",
  "remove-connection",
  "group-components",
  "ungroup-components",
] as const;
export type StudioAiOperationType = (typeof STUDIO_AI_OPERATION_TYPES)[number];

export interface StudioAiConfigurationEntry {
  key: string;
  value: string;
}

export interface StudioAiProposalDraftComponent {
  instanceId: string;
  catalogComponentId: string;
  position: StudioVector3;
  rotation: StudioVector3;
  scale: number;
  configuration?: StudioAiConfigurationEntry[] | Record<string, string | number | boolean> | null;
}

export interface StudioAiProposalDraftConnection {
  sourceInstanceId: string;
  targetInstanceId: string;
  connectionType: string;
  sourcePointId?: string | null;
  targetPointId?: string | null;
}

export interface StudioAiProposalDraftGroup {
  groupId?: string | null;
  name: string;
  instanceIds: string[];
}

/** Flat operation shape so the Gemini JSON schema stays simple and reliable. */
export interface StudioAiOperationDraft {
  type: string;
  summary?: string | null;
  instanceId?: string | null;
  catalogComponentId?: string | null;
  position?: StudioVector3 | null;
  rotation?: StudioVector3 | null;
  scale?: number | null;
  configuration?: StudioAiConfigurationEntry[] | Record<string, string | number | boolean> | null;
  sourceInstanceId?: string | null;
  targetInstanceId?: string | null;
  sourcePointId?: string | null;
  targetPointId?: string | null;
  connectionType?: string | null;
  connectionId?: string | null;
  groupId?: string | null;
  groupName?: string | null;
  instanceIds?: string[] | null;
}

export interface StudioAiProposalDraft {
  mode: StudioAiProposalMode;
  title: string;
  description: string;
  rationale: string;
  discipline: EngineeringDiscipline;
  assumptions: string[];
  unresolvedRequirements: string[];
  warnings: string[];
  components: StudioAiProposalDraftComponent[];
  connections: StudioAiProposalDraftConnection[];
  groups: StudioAiProposalDraftGroup[];
  operations: StudioAiOperationDraft[];
}

/* -------------------------------------------------------------------------- */
/* Normalized, validated proposal                                              */
/* -------------------------------------------------------------------------- */

export interface StudioAiProposalComponent extends StudioComponentInstance {
  /** Short explanation of why this part is in the proposal. */
  reason?: string;
}

export type StudioProposalOperation =
  | {
      id: string;
      type: "add-component";
      summary: string;
      component: StudioAiProposalComponent;
    }
  | { id: string; type: "remove-component"; summary: string; instanceId: string }
  | {
      id: string;
      type: "replace-component";
      summary: string;
      instanceId: string;
      catalogComponentId: string;
    }
  | {
      id: string;
      type: "move-component";
      summary: string;
      instanceId: string;
      position: StudioVector3;
      rotation: StudioVector3 | null;
    }
  | {
      id: string;
      type: "rotate-component";
      summary: string;
      instanceId: string;
      rotation: StudioVector3;
    }
  | {
      id: string;
      type: "modify-properties";
      summary: string;
      instanceId: string;
      configuration: Record<string, string | number | boolean> | null;
      scale: number | null;
    }
  | {
      id: string;
      type: "create-connection";
      summary: string;
      sourceInstanceId: string;
      targetInstanceId: string;
      connectionType: StudioConnectionType;
      sourcePointId: string | null;
      targetPointId: string | null;
    }
  | { id: string; type: "remove-connection"; summary: string; connectionId: string }
  | {
      id: string;
      type: "group-components";
      summary: string;
      groupId: string;
      groupName: string;
      instanceIds: string[];
    }
  | { id: string; type: "ungroup-components"; summary: string; groupId: string };

export interface StudioDesignProposal {
  id: string;
  projectId: string;
  baseDesignId: string;
  baseRevision: number;
  mode: StudioAiProposalMode;
  title: string;
  description: string;
  rationale: string;
  discipline: EngineeringDiscipline;
  assumptions: string[];
  unresolvedRequirements: string[];
  warnings: string[];
  /** Full replacement assembly for "replace" proposals (empty for "modify"). */
  components: StudioAiProposalComponent[];
  connections: StudioConnection[];
  groups: StudioComponentGroup[];
  /** Reviewable operations for "modify" proposals (empty for "replace"). */
  operations: StudioProposalOperation[];
  createdAt: string;
}

/* -------------------------------------------------------------------------- */
/* Assistant reply and session UI types                                       */
/* -------------------------------------------------------------------------- */

export interface StudioAiClaim {
  statement: string;
  level: StudioAiTrustLevel;
  basis: string;
}

export interface StudioAiAssistantReply {
  content: string;
  claims: StudioAiClaim[];
  referencedInstanceIds: string[];
  clarifyingQuestions: string[];
  proposal: StudioDesignProposal | null;
}

export interface StudioAiHistoryItem {
  role: "user" | "assistant";
  content: string;
}

/** Compact summary of the current proposal sent back for follow-up refinement. */
export interface StudioAiActiveProposalContext {
  proposalId: string;
  title: string;
  description: string;
  mode: StudioAiProposalMode;
  baseRevision: number;
  components: { instanceId: string; catalogComponentId: string; name: string; position: StudioVector3 }[];
  operations: { id: string; type: string; summary: string }[];
}

export interface StudioAiChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  createdAt: string;
  claims?: StudioAiClaim[];
  referencedInstanceIds?: string[];
  clarifyingQuestions?: string[];
  proposalId?: string | null;
  proposalTitle?: string | null;
  /** True when this assistant turn produced the active proposal. */
  hasProposal?: boolean;
}

export interface StudioAiRequest {
  message: string;
  history: StudioAiHistoryItem[];
  designContext: StudioAiDesignContext;
  projectContext: StudioAiProjectContext;
  activeProposal: StudioAiActiveProposalContext | null;
  availableTools?: StudioAiToolName[];
}

export interface StudioAiResponse {
  reply: StudioAiAssistantReply;
}

export interface StudioAiProposalPreview {
  document: {
    name: string;
    description?: string;
    components: StudioAiProposalComponent[];
    connections: StudioConnection[];
    groups?: StudioComponentGroup[];
  };
  changedInstanceIds: string[];
  addedInstanceIds: string[];
  removedInstanceIds: string[];
  replacedInstanceIds: string[];
  movedInstanceIds: string[];
  appliedOperationIds: string[];
  skippedOperationIds: string[];
  warnings: string[];
}

export interface StudioAiApplyResult {
  ok: boolean;
  document?: {
    name: string;
    description?: string;
    components: StudioComponentInstance[];
    connections: StudioConnection[];
    groups?: StudioComponentGroup[];
  };
  appliedOperationIds: string[];
  skippedOperationIds: string[];
  errors: string[];
}
