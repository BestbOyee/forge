import type {
  ComponentCategory,
  ComplexityLevel,
  EngineeringDiscipline,
  ExperienceLevel,
  FeasibilityInput,
  OverallStatus,
  ProjectSubsystem,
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
/* Blueprint draft (AI output before deterministic normalization)             */
/* -------------------------------------------------------------------------- */

export interface BlueprintDraftComponent {
  id: string;
  name: string;
  category: ComponentCategory;
  quantity: number;
  purpose: string;
  estimatedCost: number | null;
  specifications: string[];
  compatibilityRequirements: string[];
  verificationStatus: "ai-estimated" | "unverified";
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
}

export interface BlueprintDraft {
  objective: string;
  systemOverview: string;
  subsystems: ProjectSubsystem[];
  components: BlueprintDraftComponent[];
  requiredTools: string[];
  requiredMaterials: string[];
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
  subsystems: { name: string; function: string }[];
  components: {
    name: string;
    category: ComponentCategory;
    quantity: number;
    estimatedCost: number | null;
    purpose: string;
    verificationStatus: string;
    compatibilityRequirements: string[];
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
