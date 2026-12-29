/**
 * FORGE Phase 6: Build Workspace, physical construction guidance, and experiment tracking.
 *
 * Phase 6 extends the existing project model with build records. Construction
 * stages and build tasks are derived from the Phase 4 build blueprint; this file
 * adds the workspace records for resources, logs, measurements, tests, issues,
 * improvement proposals, simulation comparisons, and revisions.
 */

import type { BuildTaskStatus, ProjectChange, ProposedChange } from "./blueprint";
import type { ComponentCategory, EvidenceConfidence } from "./engineering";
import type { CatalogVerificationStatus } from "./catalog";
import type { ExperimentConfiguration, SimulationResult } from "./simulation";
import type { BuildAssistantResponse } from "./ai";

/* -------------------------------------------------------------------------- */
/* Resource tracking                                                          */
/* -------------------------------------------------------------------------- */

export const RESOURCE_STATUSES = [
  "available",
  "partially-available",
  "missing",
  "installed",
  "consumed",
  "alternative-required",
] as const;
export type ResourceStatus = (typeof RESOURCE_STATUSES)[number];

export type ComponentAcquisitionStatus = "missing" | "partially-available" | "available" | "installed";

export interface ComponentInventoryItem {
  componentId: string;
  catalogComponentId: string | null;
  name: string;
  model: string | null;
  category: ComponentCategory;
  subsystemId: string | null;
  subsystemName: string | null;
  quantityRequired: number;
  quantityAcquired: number;
  quantityInstalled: number;
  acquisitionStatus: ComponentAcquisitionStatus;
  compatibilityStatus: string;
  notes: string;
  updatedAt: string;
}

export interface MaterialInventoryItem {
  id: string;
  name: string;
  quantityRequired: number;
  quantityAvailable: number;
  unit: string;
  alternativeAcceptable: boolean;
  alternativeName: string | null;
  consumed: boolean;
  notes: string;
  updatedAt: string;
}

export interface ToolInventoryItem {
  id: string;
  name: string;
  requiredForTaskIds: string[];
  requiredForTaskTitles: string[];
  available: boolean;
  alternativeToolSuitable: boolean;
  alternativeName: string | null;
  notes: string;
  updatedAt: string;
}

export interface ResourceInventory {
  components: ComponentInventoryItem[];
  materials: MaterialInventoryItem[];
  tools: ToolInventoryItem[];
  updatedAt: string;
}

/* -------------------------------------------------------------------------- */
/* Construction stages (derived from the build blueprint)                     */
/* -------------------------------------------------------------------------- */

export interface ConstructionStage {
  id: string;
  stageId: string;
  title: string;
  objective: string;
  description: string;
  order: number;
  subsystemIds: string[];
  subsystemNames: string[];
  requiredComponents: { id: string; name: string; quantity: number; status: ResourceStatus }[];
  requiredTools: string[];
  requiredMaterials: string[];
  prerequisiteStageIds: string[];
  prerequisiteStageTitles: string[];
  taskIds: string[];
  expectedOutcome: string;
  completionCriteria: string[];
  safetyConsiderations: string[];
  supervisionRequired: boolean;
  status: BuildTaskStatus;
  totalTasks: number;
  completedTasks: number;
  progressPercent: number;
  estimatedDurationHours: number | null;
}

export interface ConstructionInstructionView {
  taskId: string;
  title: string;
  whatBuilding: string;
  whyThisMatters: string;
  stageTitle: string | null;
  subsystemName: string | null;
  status: BuildTaskStatus;
  components: {
    id: string;
    name: string;
    quantity: number;
    catalogComponentId: string | null;
    verificationStatus: string;
    specificationNotes: string[];
    missingInformation: string[];
    compatibilitySummary: string;
  }[];
  materials: string[];
  tools: string[];
  prerequisites: { id: string; title: string; status: BuildTaskStatus }[];
  procedure: string[];
  expectedResult: string;
  verification: { procedure: string[]; expectedObservation: string; failureConditions: string[]; troubleshooting: string[] };
  commonMistakes: string[];
  troubleshooting: string[];
  safetyPrecautions: string[];
  supervisionRequired: boolean;
  documentationBasis: string;
  documentationNotes: string[];
  missingInformation: string[];
  notes: { id: string; kind: string; text: string; createdAt: string }[];
  progressPercent: number | null;
  blockedReason: string | null;
  revisionReason: string | null;
}

/* -------------------------------------------------------------------------- */
/* Build log and history                                                      */
/* -------------------------------------------------------------------------- */

export interface BuildLogAttachment {
  id: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  dataUrl: string;
  addedAt: string;
}

export interface BuildLogEntry {
  id: string;
  projectId: string;
  occurredAt: string;
  stageId: string | null;
  stageTitle: string | null;
  taskId: string | null;
  taskTitle: string | null;
  subsystemId: string | null;
  subsystemName: string | null;
  workPerformed: string;
  componentsUsed: string[];
  changesMade: string;
  observations: string;
  unexpectedProblems: string;
  measurementIds: string[];
  currentStatus: string;
  nextPlannedAction: string;
  attachments: BuildLogAttachment[];
  createdAt: string;
  updatedAt: string;
}

export const BUILD_HISTORY_EVENT_KINDS = [
  "task-completed",
  "task-reopened",
  "task-blocked",
  "task-needs-revision",
  "task-progress",
  "task-unblocked",
  "component-installed",
  "component-replaced",
  "resource-updated",
  "design-modification",
  "measurement-recorded",
  "experiment-conducted",
  "problem-identified",
  "issue-resolved",
  "blueprint-updated",
  "test-created",
  "test-completed",
  "simulation-compared",
  "proposal-created",
  "proposal-approved",
  "build-log",
] as const;
export type BuildHistoryEventKind = (typeof BUILD_HISTORY_EVENT_KINDS)[number];

export interface BuildHistoryEvent {
  id: string;
  at: string;
  kind: BuildHistoryEventKind;
  title: string;
  detail: string;
  taskId: string | null;
  subsystemId: string | null;
  componentId: string | null;
  referenceId: string | null;
  source: "derived" | "workspace";
}

/* -------------------------------------------------------------------------- */
/* Measurements                                                               */
/* -------------------------------------------------------------------------- */

export const MEASUREMENT_KINDS = [
  "voltage",
  "current",
  "temperature",
  "motor-speed",
  "distance",
  "mass",
  "time",
  "power",
  "torque",
  "force",
  "resistance",
  "frequency",
  "speed",
  "environmental",
  "other",
] as const;
export type MeasurementKind = (typeof MEASUREMENT_KINDS)[number];

export const MEASUREMENT_KIND_LABELS: Record<MeasurementKind, string> = {
  voltage: "Voltage",
  current: "Current",
  temperature: "Temperature",
  "motor-speed": "Motor / rotational speed",
  distance: "Distance",
  mass: "Mass",
  time: "Time",
  power: "Power",
  torque: "Torque",
  force: "Force",
  resistance: "Resistance",
  frequency: "Frequency",
  speed: "Linear speed",
  environmental: "Environmental",
  other: "Other (custom unit)",
};

export const MEASUREMENT_MODES = ["steady-state", "transient", "peak", "unspecified"] as const;
export type MeasurementMode = (typeof MEASUREMENT_MODES)[number];

export const MEASUREMENT_MODE_LABELS: Record<MeasurementMode, string> = {
  "steady-state": "Steady-state",
  transient: "Transient",
  peak: "Peak",
  unspecified: "Not specified",
};

export const MEASUREMENT_VALUE_KINDS = ["measured", "calculated", "estimated"] as const;
export type MeasurementValueKind = (typeof MEASUREMENT_VALUE_KINDS)[number];

export interface MeasurementRecord {
  id: string;
  projectId: string;
  name: string;
  kind: MeasurementKind;
  value: number;
  unit: string;
  canonicalValue: number;
  canonicalUnit: string;
  dimension: string;
  timestamp: string;
  subsystemId: string | null;
  subsystemName: string | null;
  componentId: string | null;
  componentName: string | null;
  method: string;
  instrument: string;
  conditions: string;
  notes: string;
  uncertainty: string | null;
  valueKind: MeasurementValueKind;
  mode: MeasurementMode;
  createdAt: string;
  updatedAt: string;
}

export interface MeasurementInput {
  name: string;
  kind: MeasurementKind;
  value: number | string;
  unit: string;
  timestamp?: string;
  subsystemId?: string | null;
  componentId?: string | null;
  method?: string;
  instrument?: string;
  conditions?: string;
  notes?: string;
  uncertainty?: string | null;
  valueKind?: MeasurementValueKind;
  mode?: MeasurementMode;
}

export interface MeasurementValidationIssue {
  field: string;
  message: string;
}

export interface MeasurementTrendPoint {
  timestamp: string;
  value: number;
  unit: string;
  canonicalValue: number;
  canonicalUnit: string;
  valueKind: MeasurementValueKind;
}

export interface MeasurementTrend {
  key: string;
  name: string;
  kind: MeasurementKind;
  unit: string;
  canonicalUnit: string;
  points: MeasurementTrendPoint[];
}

/* -------------------------------------------------------------------------- */
/* Simulation vs reality comparison                                           */
/* -------------------------------------------------------------------------- */

export interface SimulationSnapshot {
  experimentId: string;
  experimentName: string;
  simulationId: string;
  simulationName: string;
  modelVersion: string;
  modelKind: string;
  modelLabel: string;
  configuration: ExperimentConfiguration;
  result: SimulationResult;
  capturedAt: string;
  /** Saved experiment timestamps, preserved from the experiment record. */
  experimentCreatedAt?: string;
  experimentUpdatedAt?: string;
  /** True when a later design change made the saved prediction outdated. */
  outdated?: boolean;
  invalidationReason?: string | null;
}

export type MeasurementComparisonStatus =
  | "comparable"
  | "transient-vs-steady-state"
  | "incompatible-units"
  | "missing-prediction"
  | "not-equivalent"
  | "invalid-measurement";

export type ComparisonDeviationLevel = "not-assessed" | "low" | "notable" | "large";

export interface MeasurementComparisonEntry {
  measurementId: string;
  measurementName: string;
  measuredValue: number;
  measuredUnit: string;
  measurementMode: MeasurementMode;
  simulationOutputId: string | null;
  simulationOutputLabel: string | null;
  predictedValue: number | null;
  predictedUnit: string | null;
  predictedConvertedToMeasurementUnit: number | null;
  difference: number | null;
  differenceUnit: string | null;
  percentDifference: number | null;
  status: MeasurementComparisonStatus;
  comparable: boolean;
  notes: string[];
  /** Measurement context preserved with the comparison. */
  measurementConditions?: string;
  measurementInstrument?: string;
  measurementRecordedAt?: string;
  measurementValueKind?: MeasurementValueKind;
  /** Deterministic review flag, not a statistical significance test. */
  deviationLevel?: ComparisonDeviationLevel;
  deviationNote?: string | null;
}

export interface SimulationExperimentComparison {
  experimentId: string;
  experimentName: string;
  entries: MeasurementComparisonEntry[];
}

export interface SimulationComparison {
  id: string;
  projectId: string;
  createdAt: string;
  measurementIds: string[];
  experimentIds: string[];
  experiments: SimulationSnapshot[];
  comparisons: SimulationExperimentComparison[];
  conditionNotes: string;
  conditionsEquivalent: "yes" | "partial" | "no" | "unknown";
  assumptions: string[];
  limitations: string[];
  possibleDiscrepancySources: string[];
  cautionNotes: string[];
  status: "ready" | "missing-simulation-data" | "no-compatible-measurements";
  aiAnalysis?: BuildAssistantResponse | null;
}

/* -------------------------------------------------------------------------- */
/* Physical tests and iteration                                               */
/* -------------------------------------------------------------------------- */

export const PHYSICAL_TEST_STATUSES = [
  "draft",
  "scheduled",
  "completed",
  "failed",
  "needs-investigation",
] as const;
export type PhysicalTestStatus = (typeof PHYSICAL_TEST_STATUSES)[number];

export type TestResultStatus = "passed" | "failed" | "needs-investigation";
export type PhysicalTestResultStatus = "passed" | "failed" | "needs-investigation";

export interface TestResult {
  id: string;
  testId: string;
  recordedAt: string;
  status: TestResultStatus;
  actualResults: string;
  measurementIds: string[];
  conclusions: string;
  nextSteps: string;
}

export interface PhysicalTest {
  id: string;
  projectId: string;
  name: string;
  objective: string;
  hypothesis: string;
  subsystemId: string | null;
  subsystemName: string | null;
  componentIds: string[];
  procedure: string[];
  conditions: string;
  independentVariables: string[];
  dependentVariables: string[];
  controlledVariables: string[];
  expectedResults: string;
  status: PhysicalTestStatus;
  iteration: number;
  parentTestId: string | null;
  relatedTaskId: string | null;
  scheduledFor: string | null;
  measurementIds: string[];
  result: TestResult | null;
  createdAt: string;
  updatedAt: string;
}

export interface CreatePhysicalTestInput {
  name: string;
  objective: string;
  hypothesis: string;
  subsystemId?: string | null;
  componentIds?: string[];
  procedure: string;
  conditions?: string;
  independentVariables?: string;
  dependentVariables?: string;
  controlledVariables?: string;
  expectedResults?: string;
  scheduledFor?: string | null;
  relatedTaskId?: string | null;
}

export interface RecordTestResultInput {
  status: TestResultStatus;
  actualResults: string;
  measurementIds?: string[];
  conclusions?: string;
  nextSteps?: string;
}

/* -------------------------------------------------------------------------- */
/* Issues and contextual troubleshooting                                      */
/* -------------------------------------------------------------------------- */

export const ISSUE_SEVERITIES = ["low", "medium", "high", "critical"] as const;
export type IssueSeverity = (typeof ISSUE_SEVERITIES)[number];

export const ISSUE_STATUSES = ["open", "investigating", "resolved", "deferred"] as const;
export type IssueStatus = (typeof ISSUE_STATUSES)[number];

export interface IssueAttempt {
  id: string;
  at: string;
  text: string;
  outcome: string;
}

export interface EngineeringIssue {
  id: string;
  projectId: string;
  title: string;
  description: string;
  severity: IssueSeverity;
  status: IssueStatus;
  taskId: string | null;
  componentId: string | null;
  subsystemId: string | null;
  measurementIds: string[];
  relatedTestId: string | null;
  relatedComparisonId: string | null;
  evidence: string;
  possibleCauses: string[];
  attempts: IssueAttempt[];
  resolution: string | null;
  createdAt: string;
  updatedAt: string;
  aiAnalysis?: BuildAssistantResponse | null;
}

/* -------------------------------------------------------------------------- */
/* Design improvement proposals and revisions                                 */
/* -------------------------------------------------------------------------- */

export type ImprovementProposalStatus = "proposed" | "approved" | "rejected";

export interface ImprovementEvidence {
  label: string;
  value: string;
}

export interface DesignImprovementProposal {
  id: string;
  projectId: string;
  createdAt: string;
  updatedAt: string;
  sourceTestId: string | null;
  sourceIssueId: string | null;
  sourceComparisonId: string | null;
  title: string;
  problemSummary: string;
  evidence: ImprovementEvidence[];
  possibleCauses: string[];
  proposedChange: ProposedChange | null;
  proposedChangeDescription: string;
  expectedBenefit: string;
  tradeOffs: string[];
  affectedComponentIds: string[];
  affectedTaskIds: string[];
  affectedSubsystemIds: string[];
  simulationsToRerun: string[];
  status: ImprovementProposalStatus;
  approval: { approvedBy: "student"; approvedAt: string } | null;
  decisionNote: string | null;
  impactReportId: string | null;
  projectChangeId: string | null;
  blueprintRevision: number | null;
  aiAnalysis?: BuildAssistantResponse | null;
}

export const PROJECT_REVISION_KINDS = [
  "build-blueprint",
  "design-change",
  "improvement",
  "component-replacement",
  "resource-change",
] as const;
export type ProjectRevisionKind = (typeof PROJECT_REVISION_KINDS)[number];

export interface ProjectRevision {
  id: string;
  projectId: string;
  createdAt: string;
  kind: ProjectRevisionKind;
  title: string;
  summary: string;
  changeId: string | null;
  blueprintRevision: number | null;
  blueprintVersionId: string | null;
  affectedTaskIds: string[];
  affectedSubsystemIds: string[];
  affectedComponentIds: string[];
  proposalId: string | null;
  snapshotNote: string;
}

/* -------------------------------------------------------------------------- */
/* Workspace container and overview                                           */
/* -------------------------------------------------------------------------- */

export interface BuildWorkspace {
  schemaVersion: 1;
  createdAt: string;
  updatedAt: string;
  inventory: ResourceInventory;
  buildLog: BuildLogEntry[];
  measurements: MeasurementRecord[];
  tests: PhysicalTest[];
  issues: EngineeringIssue[];
  proposals: DesignImprovementProposal[];
  comparisons: SimulationComparison[];
  revisions: ProjectRevision[];
  history: BuildHistoryEvent[];
}

export type BuildSectionId =
  | "overview"
  | "stages"
  | "instructions"
  | "resources"
  | "measurements"
  | "log"
  | "tests"
  | "comparisons"
  | "issues"
  | "history";

export interface NextBuildAction {
  kind: "task" | "resource" | "issue" | "test" | "measurement" | "setup" | "revise" | "continue" | "start" | "blueprint" | "review" | "measure";
  title: string;
  detail: string;
  taskId: string | null;
  section: BuildSectionId;
  priority: "high" | "normal" | "setup";
}

export interface BuildOverview {
  projectId: string;
  projectTitle: string;
  discipline: string;
  currentStage: { stageId: string; title: string; order: number; status: BuildTaskStatus } | null;
  progress: {
    blueprintCompletionPercent: number | null;
    constructionProgressPercent: number | null;
    completedTasks: number;
    totalTasks: number;
    remainingTasks: number;
    blockedTasks: number;
    needsRevisionTasks: number;
    readyTasks: number;
    inProgressTasks: number;
  };
  components: {
    required: number;
    acquired: number;
    installed: number;
    missingNames: string[];
  };
  missingMaterials: string[];
  missingTools: string[];
  blockers: string[];
  latestMeasurement: MeasurementRecord | null;
  recentTests: PhysicalTest[];
  nextAction: NextBuildAction;
  openIssues: EngineeringIssue[];
  progressSummary: BuildProgressSummary;
}

export interface BuildProgressSummary {
  blueprintCompletionPercent: number | null;
  constructionProgressPercent: number | null;
  totalTasks: number;
  completedTasks: number;
  validCompletedTasks: number;
  remainingTasks: number;
  componentsRequired: number;
  componentsAcquired: number;
  componentsInstalled: number;
  experimentsCompleted: number;
  physicalTestsTotal: number;
  physicalTestsPassed: number;
  physicalTestsFailedOrUnresolved: number;
  openIssues: number;
  recentRevisions: number;
  measurementsRecorded: number;
  buildLogEntries: number;
  comparisonsRecorded: number;
  proposalsOpen: number;
}

/* -------------------------------------------------------------------------- */
/* Project report                                                             */
/* -------------------------------------------------------------------------- */

export interface ReportActualMeasurement {
  id: string;
  name: string;
  value: number;
  unit: string;
  valueKind: MeasurementRecord["valueKind"];
  mode: MeasurementRecord["mode"];
  recordedAt: string;
  subsystemName: string | null;
  componentName: string | null;
  method: string;
  instrument: string;
  conditions: string;
  uncertainty: string | null;
  notes: string;
  isActualMeasurement: boolean;
}

export interface ReportTestSummary {
  id: string;
  name: string;
  iteration: number;
  status: PhysicalTestStatus;
  statusLabel: string;
  objective: string;
  hypothesis: string;
  expectedResults: string;
  actualResults: string | null;
  resultStatus: TestResultStatus | null;
  conclusions: string | null;
  nextSteps: string | null;
  recordedAt: string | null;
  measurementIds: string[];
}

export interface ReportExperimentPrediction {
  experimentId: string;
  experimentName: string;
  simulationId: string;
  simulationName: string;
  modelVersion: string;
  createdAt: string;
  updatedAt: string;
  configSummary: string;
  outputs: { id: string; label: string; value: number | null; unit: string }[];
  inputSources: {
    id: string;
    label: string;
    value: string;
    sourceLabel: string | null;
    sourceNote: string | null;
    confidence: EvidenceConfidence;
  }[];
  warnings: string[];
  assumptions: string[];
  limitations: string[];
  outdated: boolean;
  invalidationReason: string | null;
}

export interface ReportComponentRow {
  id: string;
  name: string;
  model: string | null;
  catalogComponentId: string | null;
  subsystemName: string | null;
  quantityRequired: number;
  quantityAcquired: number;
  quantityInstalled: number;
  status: ResourceStatus;
  compatibilityStatus: string;
}

export interface ReportEstimateNote {
  label: string;
  value: string;
}

export interface ReportEvidenceSource {
  id: string;
  title: string;
  publisher: string;
  url: string | null;
  type: string;
  accessedAt: string | null;
}

export interface ReportSpecEvidenceRow {
  id: string;
  label: string;
  value: string;
  confidence: EvidenceConfidence;
  sourceLabel: string | null;
  sourceUrl: string | null;
}

export interface ReportComponentEvidence {
  componentId: string;
  name: string;
  model: string | null;
  quantity: number;
  catalogComponentId: string | null;
  catalogHref: string | null;
  confidence: EvidenceConfidence;
  catalogVerificationStatus: CatalogVerificationStatus | null;
  priceUsd: number | null;
  priceConfidence: EvidenceConfidence;
  priceBasis: string | null;
  specifications: ReportSpecEvidenceRow[];
  sources: ReportEvidenceSource[];
  note: string;
}

export interface ReportEvidenceItem {
  id: string;
  area: string;
  claim: string;
  confidence: EvidenceConfidence;
  basis: string;
}

export interface ProjectReport {
  generatedAt: string;
  mode: "student-record";
  disclaimer: string;
  project: {
    title: string;
    discipline: string;
    objective: string;
    originalIdea: string;
    desiredOutcome: string;
    experienceLevel: string;
    status: string;
    createdAt: string;
    updatedAt: string;
  };
  summary: {
    finalOutcomeStatus:
      | "verified-by-student-tests"
      | "tests-failed-or-needs-investigation"
      | "not-yet-verified"
      | "in-progress";
    finalOutcomeStatement: string;
    testsTotal: number;
    testsPassed: number;
    testsFailedOrUnresolved: number;
    openIssues: number;
    unresolvedItems: string[];
    progress: BuildProgressSummary;
  };
  requirements: {
    problemStatement: string;
    objective: string;
    expectedCapabilities: string[];
    performanceRequirements: string[];
    knownConstraints: string[];
    technicalUncertainties: string[];
    items: { id: string; text: string; source: string }[];
    assumptions: string[];
    missingInformation: string[];
  } | null;
  architecture: {
    systemOverview: string | null;
    subsystems: { id: string; name: string; function: string; componentIds: string[]; completionCriteria: string[] }[];
    components: {
      id: string;
      name: string;
      category: string;
      quantity: number;
      purpose: string;
      subsystemName: string | null;
      estimatedCost: number | null;
      verificationStatus: string;
    }[];
  };
  componentEvidence: ReportComponentEvidence[];
  evidenceSummary: {
    items: ReportEvidenceItem[];
    componentCounts: Record<EvidenceConfidence, number>;
  };
  feasibility: {
    status: string;
    summary: string;
    totalEstimatedCost: number | null;
    budget: number | null;
    budgetStatus: string | null;
  } | null;
  inventory: ReportComponentRow[];
  constructionStages: ConstructionStage[];
  buildLogs: BuildLogEntry[];
  measurements: ReportActualMeasurement[];
  physicalTests: ReportTestSummary[];
  predictions: ReportExperimentPrediction[];
  comparisons: SimulationComparison[];
  issues: EngineeringIssue[];
  troubleshootingAttempts: { issueTitle: string; id: string; at: string; text: string; outcome: string }[];
  revisions: ProjectRevision[];
  projectChanges: ProjectChange[];
  proposals: DesignImprovementProposal[];
  unresolvedIssues: string[];
  estimates: ReportEstimateNote[];
  limitations: string[];
  history: BuildHistoryEvent[];
}

/* -------------------------------------------------------------------------- */
/* Resource substitution support                                              */
/* -------------------------------------------------------------------------- */

export interface ResourceSubstitutionOption {
  kind: "component" | "material" | "tool";
  title: string;
  summary: string;
  proposedChange: ProposedChange;
  catalogComponentId: string | null;
  compatibilitySummary: string | null;
  feasibilitySummary: string | null;
  estimatedCostDeltaUsd: number | null;
  affectedTaskTitles: string[];
  tradeoffs: string[];
}

export interface ResourceSubstitutionReport {
  resourceKind: "component" | "material" | "tool";
  resourceName: string;
  affectedTaskIds: string[];
  affectedTaskTitles: string[];
  affectedSubsystemIds: string[];
  affectedSubsystemNames: string[];
  options: ResourceSubstitutionOption[];
  note: string;
}
