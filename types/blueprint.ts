/**
 * FORGE Phase 4: adaptive engineering blueprints and build planning.
 *
 * These models extend the existing project model. The Phase 4 `BuildBlueprint`
 * is generated deterministically from an existing `EngineeringBlueprint`
 * (subsystems, selected components, stages) and stored alongside it; it does
 * not replace or duplicate project/component data.
 */

import type {
  ComponentCategory,
  ExperienceLevel,
  OverallStatus,
  ProjectSubsystem,
  VerificationStatus,
} from "./engineering";
import type { CompatibilitySummary, CompatibilityStatus } from "./compatibility";
import type { StudioSimulationType } from "./studio-simulation";

/* -------------------------------------------------------------------------- */
/* Build tasks                                                                */
/* -------------------------------------------------------------------------- */

export const BUILD_TASK_STATUSES = [
  "not-started",
  "ready",
  "in-progress",
  "blocked",
  "completed",
  "needs-revision",
] as const;
export type BuildTaskStatus = (typeof BUILD_TASK_STATUSES)[number];

export const TASK_SCOPES = [
  "prepare",
  "component",
  "subsystem",
  "stage",
  "verify",
  "integration",
  "final-test",
] as const;
export type TaskScope = (typeof TASK_SCOPES)[number];

export const COMPLETED_TASK_VALIDITIES = [
  "still-valid",
  "requires-verification",
  "must-be-repeated",
  "no-longer-relevant",
] as const;
export type CompletedTaskValidity = (typeof COMPLETED_TASK_VALIDITIES)[number];

export const TASK_NOTE_KINDS = ["note", "issue"] as const;
export type TaskNoteKind = (typeof TASK_NOTE_KINDS)[number];

export interface TaskNote {
  id: string;
  kind: TaskNoteKind;
  text: string;
  createdAt: string;
}

export type TaskResourceKind = "component" | "tool" | "material" | "software" | "skill";

/** One required item for a build task, with deterministic availability when checkable. */
export interface TaskResource {
  kind: TaskResourceKind;
  name: string;
  componentId?: string | null;
  quantity?: number;
  /** True/false when FORGE can check the project lists; null when not checkable (e.g. skills). */
  available: boolean | null;
  note?: string | null;
}

export interface TaskVerification {
  procedure: string[];
  expectedObservation: string;
  failureConditions: string[];
  troubleshooting: string[];
}

/** Additive AI guidance. It never replaces deterministic instructions or status. */
export interface TaskAiGuidance {
  summary: string;
  whyItMatters: string;
  procedure: string[];
  verificationSteps: string[];
  commonProblems: string[];
  safetyNotes: string[];
  generatedAt: string;
  source: "ai-guidance";
}

export type TaskDocumentationBasis =
  | "verified-catalog"
  | "partially-verified-catalog"
  | "unverified-catalog"
  | "unlinked"
  | "catalog-mixed"
  | "project-plan";

export interface BuildTask {
  id: string;
  title: string;
  description: string;
  /** Why this task is necessary for the project. */
  purpose: string;
  stageId: string;
  subsystemId: string | null;
  subsystemName: string | null;
  scope: TaskScope;
  primaryComponentId: string | null;
  requiredComponents: string[];
  requiredTools: string[];
  requiredMaterials: string[];
  requiredSkills: string[];
  requiredSoftware: string[];
  resources: TaskResource[];
  estimatedDurationHours: number | null;
  /** Human-readable estimate derived from estimatedDurationHours. */
  estimatedDuration: string;
  prerequisiteTaskIds: string[];
  /** Deterministic technical procedure: a sequence of understandable actions. */
  instructions: string[];
  expectedResult: string;
  completionCriteria: string[];
  verification: TaskVerification;
  commonProblems: string[];
  safetyConsiderations: string[];
  learningRequirementIds: string[];
  status: BuildTaskStatus;
  documentationBasis: TaskDocumentationBasis;
  /** Catalog sources and verification notes used for this task's instructions. */
  documentationNotes: string[];
  missingInformation: string[];
  notes: TaskNote[];
  completedAt?: string | null;
  completedValidity?: CompletedTaskValidity | null;
  validityReason?: string | null;
  aiGuidance?: TaskAiGuidance | null;
  /** Phase 6: partial progress recorded by the student (0-100). */
  progressPercent?: number | null;
  /** Phase 6: note describing the latest partial progress or blocker. */
  progressNote?: string | null;
  /** Phase 6: student-reported blocker reason. Manual blockers stay blocked until unblocked. */
  blockedReason?: string | null;
  /** Phase 6: why a completed task needs revision (e.g. new test evidence). */
  revisionReason?: string | null;
  /**
   * Studio Phase 3: placed assembly instances this task depends on. These are
   * Studio component instance ids from the authoritative 3D design.
   */
  componentInstanceIds?: string[];
  /** True when a design change means this task must be reviewed before it is trusted. */
  designReviewRequired?: boolean;
  /** Plain-language reason the task needs review after a design change. */
  designReviewReason?: string | null;
  /** Studio Phase 4: this task was generated from a deterministic simulation finding. */
  simulationReviewType?: StudioSimulationType | null;
  simulationRunId?: string | null;
  simulationReviewRevision?: number | null;
  simulationDesignFingerprint?: string | null;
  simulationFinding?: string | null;
  updatedAt?: string | null;
}

export interface TaskDependency {
  id: string;
  taskId: string;
  dependsOnTaskId: string;
  reason: string;
}

export interface TaskBlockingPrerequisite {
  taskId: string;
  title: string;
  status: BuildTaskStatus | "missing";
  reason: "not-completed" | "missing" | "invalid";
  note: string;
}

/* -------------------------------------------------------------------------- */
/* Blueprint structure                                                        */
/* -------------------------------------------------------------------------- */

export interface BlueprintStage {
  id: string;
  title: string;
  description: string;
  /** 1-based construction order. */
  order: number;
  sourceStageId: string | null;
  taskIds: string[];
  prerequisiteStageIds: string[];
  estimatedDurationHours: number | null;
}

export interface BlueprintOverview {
  objective: string;
  intendedCapabilities: string[];
  majorSystems: string[];
  expectedFinalOutcome: string;
  keyConstraints: string[];
}

export interface BlueprintArchitectureComponent {
  id: string;
  name: string;
  category: ComponentCategory;
  catalogComponentId: string | null;
  subsystemId: string | null;
  subsystemName: string | null;
  role: string;
  quantity: number;
  purpose: string;
  verificationStatus: VerificationStatus;
  specifications: string[];
}

export interface BlueprintArchitectureRelationship {
  fromComponentId: string;
  fromName: string;
  toComponentId: string;
  toName: string;
  relationship: string;
  label: string;
  explanation: string;
  status: CompatibilityStatus | null;
  crossSubsystem: boolean;
}

export interface BlueprintArchitectureSection {
  subsystems: ProjectSubsystem[];
  components: BlueprintArchitectureComponent[];
  relationships: BlueprintArchitectureRelationship[];
  integrationRequirements: string[];
}

export interface BlueprintResourceLine {
  componentId: string;
  name: string;
  quantity: number;
  catalogComponentId: string | null;
  subsystemId: string | null;
  estimatedCost: number | null;
  verificationStatus: VerificationStatus;
}

export interface BlueprintResourceSection {
  components: BlueprintResourceLine[];
  materials: string[];
  tools: string[];
  software: string[];
  technicalKnowledge: string[];
  missingResources: string[];
  notes: string[];
}

export interface BlueprintTestItem {
  id: string;
  kind: "subsystem" | "integration" | "final";
  title: string;
  subsystemId: string | null;
  subsystemName: string | null;
  taskId: string;
  procedure: string[];
  expectedObservations: string[];
  failureConditions: string[];
  troubleshooting: string[];
}

export interface BlueprintTestingSection {
  subsystemTests: BlueprintTestItem[];
  integrationTests: BlueprintTestItem[];
  finalTests: BlueprintTestItem[];
}

export interface BlueprintIntegrationConnection {
  fromName: string;
  toName: string;
  relationship: string;
  label: string;
  howToConnect: string;
  verify: string;
  status: CompatibilityStatus | null;
}

export interface BlueprintFinalIntegrationSection {
  connections: BlueprintIntegrationConnection[];
  systemOperation: string[];
  verificationRequirements: string[];
}

/** A project-specific concept the student should learn for this blueprint. */
export interface LearningRequirement {
  id: string;
  order: number;
  concept: string;
  explanation: string;
  whyItMatters: string;
  prerequisiteConceptIds: string[];
  prerequisiteConcepts: string[];
  suggestedActivity: string;
  relatedTaskIds: string[];
  relatedStageIds: string[];
  difficulty: ExperienceLevel;
  source: "concept" | "challenge";
}

export interface BuildBlueprint {
  id: string;
  projectId: string;
  revision: number;
  versionId: string;
  generatedAt: string;
  title: string;
  source: "forge-deterministic-blueprint-generator";
  overview: BlueprintOverview;
  architecture: BlueprintArchitectureSection;
  resources: BlueprintResourceSection;
  stages: BlueprintStage[];
  tasks: BuildTask[];
  taskDependencies: TaskDependency[];
  testing: BlueprintTestingSection;
  finalIntegration: BlueprintFinalIntegrationSection;
  learningPathway: LearningRequirement[];
  assumptions: string[];
  missingInformation: string[];
  changeSummary: string | null;
}

/* -------------------------------------------------------------------------- */
/* Versions, history, and change/impact models                                */
/* -------------------------------------------------------------------------- */

export interface BlueprintVersion {
  id: string;
  versionId: string;
  revision: number;
  createdAt: string;
  reason: string;
  changeId: string | null;
  approvedAt: string | null;
  approvedBy: "student" | null;
  summary: string;
  taskCount: number;
  completedTaskCount: number;
  /** Full snapshot of this version, used to inspect earlier revisions. */
  buildBlueprint: BuildBlueprint;
}

export type TaskHistoryEventType =
  | "created"
  | "started"
  | "completed"
  | "reopened"
  | "invalidated"
  | "updated"
  | "removed"
  | "note"
  | "progress"
  | "blocked"
  | "unblocked"
  | "needs-revision";

export interface TaskHistoryEntry {
  id: string;
  taskId: string;
  taskTitle: string;
  at: string;
  type: TaskHistoryEventType;
  previousStatus: BuildTaskStatus | null;
  nextStatus: BuildTaskStatus | null;
  validity: CompletedTaskValidity | null;
  note: string | null;
  revision: number | null;
}

export type ProposedChange =
  | {
      kind: "replace-component";
      componentId: string;
      catalogComponentId: string;
    }
  | {
      kind: "add-component";
      catalogComponentId: string;
      subsystemId?: string | null;
    }
  | {
      kind: "remove-component";
      componentId: string;
    }
  | {
      kind: "assign-subsystem";
      componentId: string;
      subsystemId: string | null;
    }
  | {
      kind: "apply-compatibility-alternative";
      alternativeId: string;
    }
  | {
      kind: "restore-component-history";
      historyId: string;
    }
  | {
      kind: "budget";
      budget: number | null;
    }
  | {
      kind: "tools";
      availableTools: string[];
    }
  | {
      kind: "materials";
      availableMaterials: string[];
    }
  | {
      kind: "requirements";
      objective?: string;
      desiredOutcome?: string;
    }
  | {
      kind: "settings";
      title?: string;
      objective?: string;
      desiredOutcome?: string;
      budget?: number | null;
      availableTools?: string[];
      availableMaterials?: string[];
    }
  | {
      kind: "alternative";
      alternativeId: string;
      reason?: string;
    }
  | {
      kind: "restore-original";
    };

export type ProposedChangeKind = ProposedChange["kind"];

export interface AffectedTaskEntry {
  taskId: string;
  title: string;
  reason: string;
  action: "update" | "add" | "remove";
}

export interface CompletedTaskImpact {
  taskId: string;
  title: string;
  validity: CompletedTaskValidity;
  reason: string;
}

export interface LearningChangeEntry {
  id: string;
  concept: string;
  reason: string;
  action: "update" | "add" | "remove";
}

export interface ChangeImpactReport {
  id: string;
  generatedAt: string;
  change: ProposedChange;
  changeTitle: string;
  summary: string;
  affected: {
    tasks: AffectedTaskEntry[];
    learning: LearningChangeEntry[];
    compatibilityResultIds: string[];
    componentIds: string[];
    subsystemIds: string[];
  };
  unaffectedTaskIds: string[];
  unaffectedSummary: string[];
  completedTaskImpact: CompletedTaskImpact[];
  compatibilityChange: {
    affectedResultIds: string[];
    before: CompatibilitySummary;
    after: CompatibilitySummary;
    summary: string;
  } | null;
  feasibilityChange: {
    beforeStatus: OverallStatus;
    afterStatus: OverallStatus;
    summary: string;
  } | null;
  resourceChanges: string[];
  requiresApproval: true;
  approvalPrompt: string;
}

export interface ProjectChange {
  id: string;
  kind: ProposedChangeKind;
  title: string;
  summary: string;
  timestamp: string;
  status: "applied";
  approval: {
    approvedBy: "student";
    approvedAt: string;
  };
  previousRevision: number | null;
  nextRevision: number | null;
  impactReportId: string | null;
  affectedTaskIds: string[];
  unaffectedTaskIds: string[];
  completedTaskImpact: CompletedTaskImpact[];
  compatibilitySummary: string | null;
  feasibilitySummary: string | null;
}

/* -------------------------------------------------------------------------- */
/* Troubleshooting                                                            */
/* -------------------------------------------------------------------------- */

export const TROUBLESHOOTING_CERTAINTIES = ["confirmed", "plausible", "unverified"] as const;
export type TroubleshootingCertainty = (typeof TROUBLESHOOTING_CERTAINTIES)[number];

export interface TroubleshootingCause {
  id: string;
  title: string;
  certainty: TroubleshootingCertainty;
  explanation: string;
  evidence: string[];
  relatedResultIds: string[];
  relatedComponentIds: string[];
  relatedTaskIds: string[];
}

export interface TroubleshootingDiagnostic {
  id: string;
  kind: "question" | "step";
  prompt: string;
  whyItMatters: string;
  whatItTests: string;
  safetyNote?: string | null;
}

export interface TroubleshootingAiHypothesis {
  id: string;
  title: string;
  explanation: string;
  /** AI suggestions are never "confirmed". */
  certainty: "plausible" | "unverified";
  rationale: string;
  safetyNote?: string | null;
}

export interface TroubleshootingAiRecord {
  summary: string;
  hypotheses: TroubleshootingAiHypothesis[];
  generatedAt: string;
}

export interface TroubleshootingRecord {
  id: string;
  createdAt: string;
  updatedAt: string;
  problem: string;
  subsystemId: string | null;
  subsystemName: string | null;
  componentIds: string[];
  relatedTaskIds: string[];
  causes: TroubleshootingCause[];
  questions: TroubleshootingDiagnostic[];
  steps: TroubleshootingDiagnostic[];
  safetyNotes: string[];
  supervisionRecommended: boolean;
  status: "open" | "resolved";
  resolutionNotes: string | null;
  conflictingEvidence: string[];
  source: "deterministic" | "deterministic-and-ai";
  ai: TroubleshootingAiRecord | null;
}

/* -------------------------------------------------------------------------- */
/* Derived views (not stored separately)                                      */
/* -------------------------------------------------------------------------- */

export interface BlueprintStageProgress {
  stageId: string;
  title: string;
  order: number;
  status: BuildTaskStatus;
  totalTasks: number;
  completedTasks: number;
  inProgressTasks: number;
  readyTasks: number;
  blockedTasks: number;
  estimatedDurationHours: number | null;
  prerequisiteStageIds: string[];
  prerequisiteStageTitles: string[];
}

export interface ReadyTaskSummary {
  taskId: string;
  title: string;
  stageId: string;
  stageTitle: string;
  subsystemName: string | null;
  unblocks: number;
  why: string;
}

export interface BlockedTaskSummary {
  taskId: string;
  title: string;
  stageId: string;
  stageTitle: string;
  missingPrerequisites: TaskBlockingPrerequisite[];
}

export interface BlueprintNextSteps {
  readyTasks: ReadyTaskSummary[];
  blockedTasks: BlockedTaskSummary[];
  missingPrerequisites: string[];
  recommended: {
    taskId: string;
    title: string;
    why: string;
    unblocks: number;
  } | null;
  allComplete: boolean;
}

export interface BlueprintProgress {
  totalTasks: number;
  completedTasks: number;
  completedNeedingVerification: number;
  invalidatedCompletedTasks: number;
  inProgressTasks: number;
  readyTasks: number;
  blockedTasks: number;
  notStartedTasks: number;
  percent: number;
  currentStage: { stageId: string; title: string; order: number } | null;
  blockedTaskIds: string[];
  outstandingRequirements: string[];
}

/** Small component-ish input accepted by task dependency helpers (useful in tests). */
export type TaskDependencySubject = Pick<BuildTask, "id" | "prerequisiteTaskIds">;
