/**
 * Core engineering domain types for FORGE.
 *
 * These types are shared by the AI layer, the deterministic engineering engine,
 * the persistence layer, and the UI. They must not import from any other layer.
 */

export const ENGINEERING_DISCIPLINES = [
  "robotics-electronics",
  "aerospace",
  "mechanical",
  "environmental",
] as const;
export type EngineeringDiscipline = (typeof ENGINEERING_DISCIPLINES)[number];

export const EXPERIENCE_LEVELS = ["beginner", "intermediate", "advanced"] as const;
export type ExperienceLevel = (typeof EXPERIENCE_LEVELS)[number];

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
 * - `verified`: checked against real data (not produced in Phase 1).
 */
export const VERIFICATION_STATUSES = ["ai-estimated", "unverified", "verified"] as const;
export type VerificationStatus = (typeof VERIFICATION_STATUSES)[number];

export const RISK_SEVERITIES = ["low", "medium", "high"] as const;
export type RiskSeverity = (typeof RISK_SEVERITIES)[number];

export const STAGE_STATUSES = ["not-started", "in-progress", "completed"] as const;
export type StageStatus = (typeof STAGE_STATUSES)[number];

export const SAFETY_STATUSES = ["standard", "supervision-advised", "restricted"] as const;
export type SafetyStatus = (typeof SAFETY_STATUSES)[number];

/* -------------------------------------------------------------------------- */
/* Blueprint data structures                                                  */
/* -------------------------------------------------------------------------- */

export interface ProjectSubsystem {
  id: string;
  name: string;
  description: string;
  function: string;
  /** Subsystem IDs this subsystem depends on. */
  dependencies: string[];
}

export interface ProjectComponent {
  id: string;
  name: string;
  category: ComponentCategory;
  quantity: number;
  purpose: string;
  /**
   * Rough estimated cost for ONE unit, in US dollars.
   * `null` means the cost is unknown. Never a verified supplier price.
   */
  estimatedCost: number | null;
  specifications: string[];
  compatibilityRequirements: string[];
  verificationStatus: VerificationStatus;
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
  /** Skills, tools, or knowledge to have before starting this stage. */
  prerequisites: string[];
  /** IDs of components from the blueprint component list. */
  requiredComponents: string[];
  completionCriteria: string[];
  expectedResult: string;
  /** Human-readable estimate, for example "2-3 evenings". */
  estimatedDuration: string;
  /** Rough hands-on time estimate in hours, or null when unknown. */
  estimatedDurationHours: number | null;
  status: StageStatus;
}

export interface EngineeringBlueprint {
  objective: string;
  systemOverview: string;
  subsystems: ProjectSubsystem[];
  components: ProjectComponent[];
  requiredTools: string[];
  requiredMaterials: string[];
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

/* -------------------------------------------------------------------------- */
/* Deterministic feasibility report                                           */
/* -------------------------------------------------------------------------- */

export type OverallStatus = "feasible" | "feasible-with-caveats" | "not-feasible" | "unknown";
export type BudgetStatus = "within-budget" | "over-budget" | "unknown";
export type ResourceStatus = "all-available" | "missing-resources" | "unknown";
export type TimeStatus = "sufficient" | "insufficient" | "unknown";
export type TechnicalStatus = "unverified" | "partially-verified" | "verified";

export interface OverallAssessment {
  status: OverallStatus;
  summary: string;
  /** Explicit assumptions behind the deterministic checks. */
  assumptions: string[];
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

export interface FeasibilityReport {
  source: "forge-deterministic-engine";
  generatedAt: string;
  overallAssessment: OverallAssessment;
  budgetAssessment: BudgetAssessment;
  technicalAssessment: TechnicalAssessment;
  resourceAssessment: ResourceAssessment;
  timeAssessment: TimeAssessment;
  identifiedRisks: string[];
  recommendations: string[];
  unresolvedQuestions: string[];
  unresolvedRequirements: UnresolvedRequirement[];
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
  /** Injectable timestamp for deterministic tests. */
  generatedAt?: string;
}

/* -------------------------------------------------------------------------- */
/* Future simulation interfaces (Phase 2+)                                    */
/* -------------------------------------------------------------------------- */

/**
 * Simulation modules will plug into this interface later.
 * Phase 1 only defines the contract; no 3D or physics simulations run yet.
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
