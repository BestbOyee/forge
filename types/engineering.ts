/**
 * Core engineering domain types for FORGE.
 *
 * These types are shared by the AI layer, the deterministic engineering engine,
 * the persistence layer, and the UI. They must not import from any other layer.
 */

import type { CompatibilityAssessment, ProjectCompatibilityReport } from "./compatibility";

export const ENGINEERING_DISCIPLINES = [
  "robotics-electronics",
  "aerospace",
  "mechanical",
  "environmental",
] as const;
export type EngineeringDiscipline = (typeof ENGINEERING_DISCIPLINES)[number];

export const EXPERIENCE_LEVELS = ["beginner", "intermediate", "advanced"] as const;
export type ExperienceLevel = (typeof EXPERIENCE_LEVELS)[number];

export const PROJECT_MODES = ["individual", "team"] as const;
export type ProjectMode = (typeof PROJECT_MODES)[number];

export const COMPLEXITY_LEVELS = ["low", "moderate", "high", "very-high"] as const;
export type ComplexityLevel = (typeof COMPLEXITY_LEVELS)[number];

export const COMPONENT_CATEGORIES = [
  "electronics",
  "sensors",
  "actuators",
  "power",
  "mechanical",
  "structural",
  "materials",
  "software",
  "other",
] as const;
export type ComponentCategory = (typeof COMPONENT_CATEGORIES)[number];

/**
 * - `ai-estimated`: proposed by AI with a rough estimate. Not checked.
 * - `unverified`: no cost/specification data is available yet.
 * - `verified`: checked against real data (curated or student-verified).
 */
export const VERIFICATION_STATUSES = ["ai-estimated", "unverified", "verified"] as const;
export type VerificationStatus = (typeof VERIFICATION_STATUSES)[number];

/**
 * Shared evidence/confidence labels used across the blueprint, components,
 * feasibility, simulations, and report: 
 * - verified: supported by a recorded source or documented measurement.
 * - estimated: calculated or approximated from available information.
 * - assumed: used because information is missing.
 * - unknown: not enough information for a reliable claim.
 */
export const EVIDENCE_CONFIDENCE_LEVELS = ["verified", "estimated", "assumed", "unknown"] as const;
export type EvidenceConfidence = (typeof EVIDENCE_CONFIDENCE_LEVELS)[number];

export const RISK_SEVERITIES = ["low", "medium", "high"] as const;
export type RiskSeverity = (typeof RISK_SEVERITIES)[number];

export const STAGE_STATUSES = ["not-started", "in-progress", "completed"] as const;
export type StageStatus = (typeof STAGE_STATUSES)[number];

export const SAFETY_STATUSES = ["standard", "supervision-advised", "restricted"] as const;
export type SafetyStatus = (typeof SAFETY_STATUSES)[number];

/** Build phases used for the deterministic time breakdown. */
export const BUILD_PHASES = [
  "design",
  "acquisition",
  "construction",
  "programming",
  "integration",
  "testing",
  "iteration",
] as const;
export type BuildPhase = (typeof BUILD_PHASES)[number];

/** Where a requirement came from. Assumptions are never shown as facts. */
export const REQUIREMENT_SOURCES = ["student", "assumption", "needs-clarification"] as const;
export type RequirementSource = (typeof REQUIREMENT_SOURCES)[number];

/* -------------------------------------------------------------------------- */
/* Engineering analysis (Phase 2)                                             */
/* -------------------------------------------------------------------------- */

export interface RequirementItem {
  id: string;
  text: string;
  source: RequirementSource;
}

export interface EngineeringRequirements {
  /** The engineering problem the project addresses. */
  problemStatement: string;
  /** Intended engineering objective. */
  objective: string;
  expectedCapabilities: string[];
  operatingEnvironment: string;
  performanceRequirements: string[];
  knownConstraints: string[];
  technicalUncertainties: string[];
  /** All requirements, each marked as student-provided, assumed, or still unclear. */
  items: RequirementItem[];
}

export interface DisciplineRole {
  discipline: EngineeringDiscipline;
  /** The role this discipline plays in the project. */
  role: string;
  /** Why this discipline is relevant. */
  whyRelevant: string;
}

export interface EngineeringChallenge {
  id: string;
  title: string;
  /** What the challenge involves. */
  description: string;
  /** Why the challenge matters. */
  whyItMatters: string;
  /** The subsystem responsible for handling it. */
  subsystem: string;
  /** What the student needs to learn to handle it. */
  whatToLearn: string[];
  /** Concrete approaches to solving it. */
  approaches: string[];
}

export interface EngineeringAnalysis {
  requirements: EngineeringRequirements;
  /** Every discipline involved, including the primary discipline. */
  disciplines: DisciplineRole[];
  challenges: EngineeringChallenge[];
  assumptions: string[];
  missingInformation: string[];
}

/* -------------------------------------------------------------------------- */
/* Blueprint data structures                                                  */
/* -------------------------------------------------------------------------- */

export interface ProjectSubsystem {
  id: string;
  name: string;
  /** Why this subsystem exists in the system. */
  purpose?: string;
  description: string;
  /** Short statement of the subsystem's job. */
  function: string;
  /** Functions the subsystem must perform. */
  requiredFunctions?: string[];
  /** Canonical component IDs associated with this subsystem. */
  componentIds?: string[];
  /** Subsystem IDs this subsystem depends on. */
  dependencies: string[];
  /** Major technical challenges handled by this subsystem. */
  majorChallenges?: string[];
  /** Observable criteria that show the subsystem is complete. */
  completionCriteria?: string[];
}

/** An explained dependency between two subsystems. */
export interface ProjectDependency {
  id: string;
  /** The subsystem that depends on another. */
  subsystemId: string;
  /** The subsystem it depends on. */
  dependsOnId: string;
  description: string;
  /** What happens if the dependency is unavailable or incompatible. */
  ifUnavailable: string;
}

export interface ProjectComponent {
  id: string;
  name: string;
  category: ComponentCategory;
  quantity: number;
  purpose: string;
  /** Why the project needs this part (broader than its immediate purpose). */
  whyNeeded?: string;
  /** Canonical subsystem ID this part belongs to, or null when shared/unknown. */
  subsystemId?: string | null;
  /**
   * Rough estimated cost for ONE unit, in US dollars.
   * `null` means the cost is unknown. Never a verified supplier price.
   */
  estimatedCost: number | null;
  /** Short explanation of the basis for the cost estimate, when one exists. */
  costBasis?: string | null;
  /** Requirement-level things to investigate; not verified specifications. */
  specifications: string[];
  compatibilityRequirements: string[];
  /** Other parts or accessories needed to use this component. */
  supportingComponents?: string[];
  verificationStatus: VerificationStatus;
  /** Phase 3: linked global catalog record, when the student selected one. */
  catalogComponentId?: string | null;
}

export interface TechnicalRisk {
  title: string;
  description: string;
  severity: RiskSeverity;
  mitigation: string;
}

export interface ProjectStage {
  id: string;
  title: string;
  description: string;
  prerequisites: string[];
  /** IDs of components from the blueprint component list. */
  requiredComponents: string[];
  completionCriteria: string[];
  expectedResult: string;
  /** Human-readable estimate, for example "2-3 evenings". */
  estimatedDuration: string;
  /** Rough hands-on time estimate in hours, or null when unknown. */
  estimatedDurationHours: number | null;
  /** Build phase used for deterministic time analysis. */
  phase?: BuildPhase;
  status: StageStatus;
}

export interface EngineeringBlueprint {
  objective: string;
  systemOverview: string;
  subsystems: ProjectSubsystem[];
  components: ProjectComponent[];
  /** Explained subsystem dependencies (one entry per dependency). */
  dependencyDetails?: ProjectDependency[];
  requiredTools: string[];
  requiredMaterials: string[];
  /** Software or development environments needed to build or program the project. */
  requiredSoftware?: string[];
  requiredSkills: string[];
  stages: ProjectStage[];
  estimatedDifficulty: ComplexityLevel;
  technicalRisks: TechnicalRisk[];
  testingObjectives: string[];
  safetyNotes: string[];
  safetyStatus: SafetyStatus;
  assumptions: string[];
  unverifiedItems: string[];
  /** Sum of known stage estimates. `null` when no stage has an estimate. */
  estimatedTotalHours: number | null;
}

/** Project-level view of the architecture (subsystems + explained dependencies). */
export interface ProjectArchitecture {
  overview: string;
  subsystems: ProjectSubsystem[];
  dependencies: ProjectDependency[];
}

/* -------------------------------------------------------------------------- */
/* Deterministic feasibility report                                           */
/* -------------------------------------------------------------------------- */

export type OverallStatus = "feasible" | "feasible-with-caveats" | "not-feasible" | "unknown";
export type BudgetStatus = "within-budget" | "over-budget" | "unknown";
export type ResourceStatus = "all-available" | "missing-resources" | "unknown";
export type TimeStatus = "sufficient" | "insufficient" | "unknown";
export type TechnicalStatus = "unverified" | "partially-verified" | "verified";
export type SkillStatus = "skills-available" | "skills-to-learn" | "unknown";

export interface OverallAssessment {
  status: OverallStatus;
  summary: string;
  /** Explicit assumptions behind the deterministic checks. */
  assumptions: string[];
}

export interface PotentiallyUnnecessaryExpense {
  name: string;
  lineTotal: number | null;
  reason: string;
}

export interface BudgetAssessment {
  status: BudgetStatus;
  currency: "USD";
  availableBudget: number | null;
  /** Sum of known line totals (unit cost x quantity). */
  knownEstimatedCost: number;
  /** Names of components that have no cost estimate. */
  unknownCostComponents: string[];
  /** availableBudget - knownEstimatedCost, or `null` without a budget. */
  remainingBudget: number | null;
  /** Amount by which known costs exceed the budget (0 when not over). */
  overrunAmount: number;
  summary: string;
}

/** Extra deterministic budget details (Phase 2). */
export interface BudgetAnalysis {
  knownEstimatedCost: number;
  availableBudget: number | null;
  remainingBudget: number | null;
  overrunAmount: number;
  unknownCostComponents: string[];
  /** Sum of line totals that are AI estimates (not verified). */
  estimatedCostTotal: number;
  /** Sum of line totals marked verified. */
  confirmedCostTotal: number;
  /** True when every known cost is an unverified estimate. */
  costsAreEstimatesOnly: boolean;
  /** Components that no build stage references, so they may not be needed. */
  potentiallyUnnecessary: PotentiallyUnnecessaryExpense[];
}

export interface ResourceAssessment {
  status: ResourceStatus;
  requiredTools: string[];
  availableTools: string[];
  missingTools: string[];
  requiredMaterials: string[];
  availableMaterials: string[];
  missingMaterials: string[];
  summary: string;
}

export interface ClassifiedMissingResource {
  name: string;
  kind: "tool" | "material" | "software";
  /** Blocking items must be obtained; substitutable items have an alternative approach. */
  priority: "blocking" | "substitutable";
  note: string;
}

/** Extra deterministic resource details (Phase 2). */
export interface ResourceAnalysis {
  requiredSoftware: string[];
  availableSoftware: string[];
  missingSoftware: string[];
  classifiedMissing: ClassifiedMissingResource[];
  blockingResources: string[];
  substitutableResources: string[];
  notes: string[];
}

export interface TimeAssessment {
  status: TimeStatus;
  availableHours: number | null;
  estimatedHours: number | null;
  /** Number of build stages that have no time estimate. */
  stagesWithoutEstimates: number;
  /** availableHours - estimatedHours, or `null` when not computable. */
  marginHours: number | null;
  summary: string;
}

export interface TimePhaseBreakdown {
  phase: BuildPhase;
  /** Sum of known stage estimates in this phase, or null when none are known. */
  estimatedHours: number | null;
  stages: string[];
}

/** Extra deterministic time details (Phase 2). All values are estimates. */
export interface TimeAnalysis {
  phases: TimePhaseBreakdown[];
  stagesWithoutEstimates: string[];
  isEstimate: true;
  note: string;
}

/** A skill the student should learn, in a suggested order. */
export interface LearningRequirement {
  id: string;
  order: number;
  skill: string;
  whyNeeded: string;
  /** Stage that motivates the learning step, when one applies. */
  relatedStageId: string | null;
  relatedStageTitle: string | null;
}

export interface SkillAssessment {
  status: SkillStatus;
  requiredSkills: string[];
  possessedSkills: string[];
  skillsToLearn: string[];
  /** Skills likely to need extra practice, based on fixed keyword rules. */
  difficultConcepts: string[];
  /** Knowledge the blueprint expects before starting. */
  prerequisites: string[];
  learningSequence: LearningRequirement[];
  summary: string;
  /** Encouraging, concrete guidance. Beginners are not discouraged. */
  guidance: string;
}

export interface TechnicalAssessment {
  status: TechnicalStatus;
  totalComponents: number;
  verifiedComponents: number;
  /** Components that list at least one compatibility requirement. */
  componentsWithCompatibilityChecks: number;
  summary: string;
  notes: string[];
}

export type UnresolvedCategory =
  | "budget"
  | "tools"
  | "materials"
  | "software"
  | "time"
  | "technical"
  | "information";
export type UnresolvedSeverity = "info" | "warning" | "critical";

export interface UnresolvedRequirement {
  id: string;
  category: UnresolvedCategory;
  severity: UnresolvedSeverity;
  description: string;
}

export type BatteryRuntimeStatus = "within-estimate" | "short-runtime" | "unknown";

/**
 * Deterministic battery-runtime estimate derived from linked catalog components.
 * Phase 5 informational estimate; it never replaces the overall feasibility status.
 */
export interface BatteryFeasibilityAssessment {
  status: BatteryRuntimeStatus;
  batteryName: string | null;
  capacityMah: number | null;
  nominalVoltage: number | null;
  averageCurrentMa: number | null;
  estimatedRuntimeHours: number | null;
  usableCapacityFraction: number;
  regulatorEfficiency: number;
  knownLoadComponents: string[];
  unknownCurrentComponents: string[];
  summary: string;
  assumptions: string[];
  unknowns: string[];
}

export interface FeasibilityReport {
  source: "forge-deterministic-engine";
  generatedAt: string;
  overallAssessment: OverallAssessment;
  budgetAssessment: BudgetAssessment;
  technicalAssessment: TechnicalAssessment;
  resourceAssessment: ResourceAssessment;
  timeAssessment: TimeAssessment;
  /** Phase 2 additions. Older stored reports may not have these fields. */
  budgetAnalysis?: BudgetAnalysis;
  resourceAnalysis?: ResourceAnalysis;
  skillAssessment?: SkillAssessment;
  timeAnalysis?: TimeAnalysis;
  /** Phase 3: deterministic component compatibility summary (when run). */
  compatibilityAssessment?: CompatibilityAssessment;
  /** Phase 5: rough battery runtime estimate from linked catalog data. */
  batteryAssessment?: BatteryFeasibilityAssessment;
  identifiedRisks: string[];
  recommendations: string[];
  unresolvedQuestions: string[];
  unresolvedRequirements: UnresolvedRequirement[];
}

/** Stage summary passed to the deterministic engine for skill/time analysis. */
export interface FeasibilityStageInput {
  id?: string;
  title: string;
  description?: string;
  estimatedDurationHours: number | null;
  prerequisites?: string[];
  requiredComponents?: string[];
  phase?: BuildPhase;
}

/**
 * Input for the deterministic feasibility engine.
 * Every value here is evaluated with arithmetic and string matching only.
 */
export interface FeasibilityInput {
  components: ProjectComponent[];
  availableBudget: number | null;
  requiredTools: string[];
  availableTools: string[];
  requiredMaterials: string[];
  availableMaterials: string[];
  availableTimeHours: number | null;
  /** Known build time estimate in hours. `null` when no stage has an estimate. */
  estimatedDurationHours: number | null;
  /** Number of stages that have no numeric time estimate. */
  stagesWithoutTimeEstimate: number;
  technicalRisks: TechnicalRisk[];
  /* Phase 2 optional inputs. Older callers can omit them. */
  requiredSoftware?: string[];
  availableSoftware?: string[];
  requiredSkills?: string[];
  possessedSkills?: string[];
  experienceLevel?: ExperienceLevel;
  stages?: FeasibilityStageInput[];
  /** Phase 3 optional input: deterministic compatibility results to include. */
  compatibilityReport?: ProjectCompatibilityReport | null;
  /** Injectable timestamp for deterministic tests. */
  generatedAt?: string;
}

/* -------------------------------------------------------------------------- */
/* Adaptive project alternatives (Phase 2)                                    */
/* -------------------------------------------------------------------------- */

export interface ProjectAlternative {
  id: string;
  name: string;
  summary: string;
  /** What changes compared with the current design. */
  changes: string[];
  /** What stays the same. */
  remainsSame: string[];
  /** Original capabilities or objective parts that are reduced or removed. */
  capabilitiesLost: string[];
  /** Original capabilities or objective parts that are kept. */
  capabilitiesPreserved: string[];
  /** Why this option better fits the student's constraints. */
  fitsConstraintsBecause: string[];
  /** New component names this alternative introduces. */
  newComponents: string[];
  /** New skills the student would need. */
  newSkills: string[];
  /** How the student could evolve this option toward the original idea. */
  evolutionPath: string;
  /** Complete normalized architecture and build plan for this alternative. */
  blueprint: EngineeringBlueprint;
  /** Deterministic feasibility of this alternative with the same constraints. */
  feasibility: FeasibilityReport;
}

export interface AlternativeSelection {
  alternativeId: string;
  alternativeName: string;
  selectedAt: string;
  reason: string;
}

/* -------------------------------------------------------------------------- */
/* Future simulation interfaces (later phases)                                */
/* -------------------------------------------------------------------------- */

/**
 * Simulation modules will plug into this interface later.
 * No 3D or physics simulations run yet.
 */
export interface SimulationRequest<TParameters = unknown> {
  projectId: string;
  blueprint: EngineeringBlueprint;
  parameters: TParameters;
}

export interface SimulationResult<TOutput = unknown> {
  moduleId: string;
  status: "completed" | "failed" | "unsupported";
  output: TOutput | null;
  warnings: string[];
  computedAt: string;
}

export interface SimulationModule<TParameters = unknown, TOutput = unknown> {
  id: string;
  name: string;
  description: string;
  disciplines: EngineeringDiscipline[];
  /** Deterministic validation of simulation parameters. */
  validateParameters(input: unknown): input is TParameters;
  run(request: SimulationRequest<TParameters>): Promise<SimulationResult<TOutput>>;
}
