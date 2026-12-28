import type {
  BuildPhase,
  ComponentCategory,
  ComplexityLevel,
  EngineeringAnalysis,
  EngineeringDiscipline,
  ExperienceLevel,
  FeasibilityInput,
  OverallStatus,
  ProjectMode,
  SafetyStatus,
  TechnicalRisk,
} from "./engineering";

/* -------------------------------------------------------------------------- */
/* Idea interpretation                                                        */
/* -------------------------------------------------------------------------- */

export interface ProposedSubsystem {
  name: string;
  description: string;
  function: string;
}

export interface IdeaInterpretation {
  title: string;
  summary: string;
  primaryObjective: string;
  discipline: EngineeringDiscipline;
  proposedSystem: string;
  mainSubsystems: ProposedSubsystem[];
  initialTechnicalChallenges: string[];
  requiredInformation: string[];
  safetyConsiderations: string[];
  preliminaryComplexity: ComplexityLevel;
  realism: {
    assessment: "realistic" | "challenging" | "unrealistic";
    explanation: string;
    suggestedModifications: string[];
  };
  safetyAssessment: {
    status: SafetyStatus;
    guidance: string;
  };
}

/* -------------------------------------------------------------------------- */
/* Clarifying questions                                                       */
/* -------------------------------------------------------------------------- */

export interface ClarifyingQuestion {
  id: string;
  question: string;
  whyItMatters: string;
  /** Essential questions should be answered; optional ones can be skipped. */
  required: boolean;
  /** Optional short hint or example. Empty string when none. */
  hint: string;
}

export interface ClarifyingQuestionsResult {
  needsClarification: boolean;
  summary: string;
  questions: ClarifyingQuestion[];
}

export interface ClarificationAnswer {
  questionId: string;
  question: string;
  answer: string;
}

/* -------------------------------------------------------------------------- */
/* Blueprint draft (AI output before deterministic normalization)             */
/* -------------------------------------------------------------------------- */

export interface BlueprintDraftSubsystem {
  id: string;
  name: string;
  purpose?: string;
  description: string;
  function: string;
  requiredFunctions?: string[];
  /** Component IDs or names associated with this subsystem. */
  associatedComponents?: string[];
  dependencies: string[];
  majorChallenges?: string[];
  completionCriteria?: string[];
}

export interface BlueprintDraftComponent {
  id: string;
  name: string;
  category: ComponentCategory;
  quantity: number;
  purpose: string;
  whyNeeded?: string;
  /** Subsystem ID or name this component belongs to. Empty string when shared. */
  subsystem?: string;
  estimatedCost: number | null;
  costBasis?: string | null;
  specifications: string[];
  compatibilityRequirements: string[];
  supportingComponents?: string[];
  verificationStatus: "ai-estimated" | "unverified";
}

export interface BlueprintDraftDependency {
  /** Subsystem that depends on another (ID or name). */
  subsystem: string;
  /** Subsystem it depends on (ID or name). */
  dependsOn: string;
  description: string;
  ifUnavailable: string;
}

export interface BlueprintDraftStage {
  id: string;
  title: string;
  description: string;
  prerequisites: string[];
  requiredComponents: string[];
  completionCriteria: string[];
  expectedResult: string;
  estimatedDuration: string;
  estimatedDurationHours: number | null;
  phase?: BuildPhase;
}

export interface BlueprintDraft {
  objective: string;
  systemOverview: string;
  subsystems: BlueprintDraftSubsystem[];
  components: BlueprintDraftComponent[];
  dependencyDetails?: BlueprintDraftDependency[];
  requiredTools: string[];
  requiredMaterials: string[];
  requiredSoftware?: string[];
  requiredSkills: string[];
  stages: BlueprintDraftStage[];
  estimatedDifficulty: ComplexityLevel;
  technicalRisks: TechnicalRisk[];
  testingObjectives: string[];
  safetyNotes: string[];
  safetyStatus: SafetyStatus;
  assumptions: string[];
  unverifiedItems: string[];
}

/* -------------------------------------------------------------------------- */
/* Adaptive alternatives draft                                                */
/* -------------------------------------------------------------------------- */

export interface AlternativeDraft {
  id: string;
  name: string;
  summary: string;
  changes: string[];
  remainsSame: string[];
  capabilitiesLost: string[];
  capabilitiesPreserved: string[];
  fitsConstraintsBecause: string[];
  newComponents: string[];
  newSkills: string[];
  evolutionPath: string;
  blueprint: BlueprintDraft;
}

export interface AlternativesDraft {
  alternatives: AlternativeDraft[];
}

/* -------------------------------------------------------------------------- */
/* Contextual engineering assistant                                           */
/* -------------------------------------------------------------------------- */

export interface AssistantMessage {
  id: string;
  role: "user" | "assistant";
  /** The main answer text for assistant messages, or the question for user messages. */
  content: string;
  createdAt: string;
  keyPoints?: string[];
  followUpQuestions?: string[];
  safetyNotes?: string[];
}

export interface AssistantResponse {
  answer: string;
  keyPoints: string[];
  followUpQuestions: string[];
  safetyNotes: string[];
}

/**
 * Compact project snapshot sent from the browser to the assistant route.
 * Local projects live in the browser, so the server receives this context with
 * each request instead of reading the database.
 */
export interface AssistantProjectContext {
  projectId: string;
  title: string;
  discipline: EngineeringDiscipline;
  experienceLevel: ExperienceLevel;
  summary: string;
  objective: string;
  budget: number | null;
  availableTimeHours: number | null;
  subsystems: {
    name: string;
    function: string;
    purpose?: string;
    dependencies?: string[];
    componentNames?: string[];
    completionCriteria?: string[];
    majorChallenges?: string[];
  }[];
  components: {
    name: string;
    category: ComponentCategory;
    quantity: number;
    estimatedCost: number | null;
    purpose: string;
    verificationStatus: string;
    compatibilityRequirements: string[];
    whyNeeded?: string;
    subsystemName?: string | null;
    specifications?: string[];
    supportingComponents?: string[];
  }[];
  stages: {
    title: string;
    description: string;
    status: string;
    completionCriteria: string[];
    estimatedDurationHours: number | null;
    requiredComponentNames: string[];
  }[];
  safetyNotes: string[];
  unverifiedItems: string[];
  feasibility: {
    overallStatus: OverallStatus;
    summary: string;
    recommendations: string[];
  } | null;
  feasibilityInput: FeasibilityInput;
  /* Phase 2 context (optional so older stored projects still validate). */
  originalIdea?: string;
  projectMode?: ProjectMode;
  availableTools?: string[];
  availableMaterials?: string[];
  availableSoftware?: string[];
  engineeringAnalysis?: Pick<
    EngineeringAnalysis,
    "requirements" | "disciplines" | "challenges"
  > | null;
  dependencies?: {
    subsystem: string;
    dependsOn: string;
    description: string;
    ifUnavailable: string;
  }[];
  alternatives?: { id: string; name: string; summary: string }[];
  selectedAlternative?: {
    alternativeName: string;
    reason: string;
    capabilitiesLost: string[];
    capabilitiesPreserved: string[];
  } | null;
  learning?: {
    skillsToLearn: string[];
    difficultConcepts: string[];
    prerequisites: string[];
  } | null;
}

/* -------------------------------------------------------------------------- */
/* API request / response contracts                                           */
/* -------------------------------------------------------------------------- */

export type AiErrorCode =
  | "AI_NOT_CONFIGURED"
  | "AI_AUTH_FAILED"
  | "AI_RATE_LIMITED"
  | "AI_TIMEOUT"
  | "AI_NETWORK"
  | "AI_INVALID_RESPONSE"
  | "AI_UNAVAILABLE"
  | "AI_REQUEST_REJECTED"
  | "AI_SAFETY_BLOCKED"
  | "VALIDATION_ERROR"
  | "NOT_FOUND"
  | "INTERNAL_ERROR";

export interface ApiErrorBody {
  error: {
    code: AiErrorCode | string;
    message: string;
    details?: Record<string, string[]>;
  };
}

