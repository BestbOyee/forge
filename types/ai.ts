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
import type {
  CompatibilityDimension,
  CompatibilityStatus,
  CompatibilitySummary,
} from "./compatibility";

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
  /* Phase 3 context: deterministic compatibility results for this project. */
  compatibility?: AssistantCompatibilityContext | null;
  /* Phase 4 context: deterministic build plan summary for this project. */
  buildPlan?: AssistantBuildPlanContext | null;
  /* Phase 7 context: recent workflow records used by the stage workspace. */
  workflow?: AssistantWorkflowContext | null;
  /* Phase 7 focus: the stage and next action the student is currently viewing. */
  workflowFocus?: AssistantWorkflowFocus | null;
}

/** Recent build, test, and improvement records attached to assistant context. */
export interface AssistantWorkflowContext {
  activeTasks: {
    id: string;
    title: string;
    status: string;
    purpose: string;
    missingInformation: string[];
  }[];
  recentMeasurements: {
    name: string;
    value: number;
    unit: string;
    valueKind: string;
    mode: string;
    conditions: string;
    recordedAt: string;
  }[];
  recentTests: {
    name: string;
    objective: string;
    status: string;
    resultStatus: string | null;
    actualResults: string | null;
    conclusions: string | null;
    nextSteps: string | null;
  }[];
  recentExperiments: {
    name: string;
    simulationName: string;
    modelVersion: string;
    outputs: { label: string; value: number | string | null; unit: string }[];
    assumptions: string[];
    limitations: string[];
    createdAt: string;
  }[];
  openIssues: {
    title: string;
    description: string;
    severity: string;
    status: string;
    evidence: string;
  }[];
  recentBuildLogs: {
    workPerformed: string;
    changesMade: string;
    observations: string;
    unexpectedProblems: string;
    occurredAt: string;
  }[];
  recentRevisions: {
    title: string;
    summary: string;
    kind: string;
    createdAt: string;
  }[];
  openTroubleshooting: {
    problem: string;
    status: string;
    subsystemName: string | null;
  }[];
}

/** The stage, task, and blockers currently in view in the project workspace. */
export interface AssistantWorkflowFocus {
  stageId: string;
  stageTitle: string;
  stageObjective: string;
  nextActionTitle: string | null;
  nextActionDescription: string | null;
  blockers: string[];
}

/** Compact deterministic build-plan context sent to the assistant. */
export interface AssistantBuildPlanContext {
  revision: number;
  versionId: string;
  progress: {
    completedTasks: number;
    totalTasks: number;
    percent: number;
    currentStage: string | null;
    blockedTasks: number;
    readyTasks: number;
    invalidatedCompletedTasks: number;
    completedNeedingVerification: number;
  };
  nextSteps: {
    readyTaskTitles: string[];
    blockedTaskTitles: string[];
    recommendedTaskTitle: string | null;
    recommendedWhy: string | null;
    missingPrerequisites: string[];
  };
  stages: {
    title: string;
    order: number;
    status: string;
    completedTasks: number;
    totalTasks: number;
  }[];
  tasks: {
    id: string;
    title: string;
    status: string;
    scope: string;
    subsystemName: string | null;
    purpose: string;
    prerequisiteTaskIds: string[];
    requiredComponentNames: string[];
    documentationBasis: string;
    missingInformation: string[];
    completedValidity: string | null;
  }[];
  learning: {
    concept: string;
    whyItMatters: string;
    difficulty: string;
    relatedTaskTitles: string[];
  }[];
  recentTroubleshooting: {
    problem: string;
    subsystemName: string | null;
    status: string;
    createdAt: string;
    topCauses: { title: string; certainty: string }[];
  }[];
  versions: { versionId: string; revision: number; reason: string; createdAt: string }[];
  recentChanges: { title: string; summary: string; timestamp: string }[];
}

/* -------------------------------------------------------------------------- */
/* Phase 4 AI guidance contracts                                              */
/* -------------------------------------------------------------------------- */

export interface BlueprintGuidanceComponentContext {
  name: string;
  catalogComponentId: string | null;
  verificationStatus: string;
  role: string;
  purpose: string;
  specificationNotes: string[];
  documentationSources: string[];
  missingInformation: string[];
}

export interface BlueprintGuidanceTaskContext {
  id: string;
  title: string;
  scope: string;
  subsystemName: string | null;
  purpose: string;
  requiredComponentNames: string[];
  components: BlueprintGuidanceComponentContext[];
  prerequisiteTitles: string[];
  instructions: string[];
  expectedResult: string;
  completionCriteria: string[];
  verification: {
    procedure: string[];
    expectedObservation: string;
    failureConditions: string[];
    troubleshooting: string[];
  };
  commonProblems: string[];
  safetyConsiderations: string[];
  documentationBasis: string;
  documentationNotes: string[];
  missingInformation: string[];
}

export interface BlueprintGuidanceContext {
  projectTitle: string;
  experienceLevel: ExperienceLevel;
  discipline: EngineeringDiscipline;
  objective: string;
  safetyStatus: SafetyStatus;
  safetyNotes: string[];
  compatibility: {
    status: string;
    summaryText: string;
    summary: CompatibilitySummary;
    issueResults: {
      title: string;
      status: CompatibilityStatus;
      dimension: string;
      summary: string;
      nextSteps: string[];
    }[];
  } | null;
  tasks: BlueprintGuidanceTaskContext[];
}

export interface BlueprintGuidanceEntry {
  taskId: string;
  summary: string;
  whyItMatters: string;
  procedure: string[];
  verificationSteps: string[];
  commonProblems: string[];
  safetyNotes: string[];
}

export interface BlueprintGuidanceResponse {
  taskGuidance: BlueprintGuidanceEntry[];
  notes: string[];
}

export interface TroubleshootingAiContext {
  projectTitle: string;
  experienceLevel: ExperienceLevel;
  discipline: EngineeringDiscipline;
  safetyStatus: SafetyStatus;
  safetyNotes: string[];
  budget: number | null;
  availableTools: string[];
  availableMaterials: string[];
  subsystems: {
    name: string;
    function: string;
    componentNames: string[];
    completionCriteria: string[];
  }[];
  components: {
    name: string;
    catalogComponentId: string | null;
    verificationStatus: string;
    category: string;
    purpose: string;
    subsystemName: string | null;
    specificationNotes: string[];
    missingInformation: string[];
  }[];
  compatibility: {
    status: string;
    summary: CompatibilitySummary;
    summaryText: string;
    results: {
      title: string;
      status: CompatibilityStatus;
      dimension: string;
      summary: string;
      nextSteps: string[];
    }[];
  } | null;
  tasks: {
    id: string;
    title: string;
    status: string;
    scope: string;
    subsystemName: string | null;
    requiredComponentNames: string[];
    prerequisiteTitles: string[];
    completionCriteria: string[];
    missingInformation: string[];
    completedValidity: string | null;
  }[];
  feasibility: {
    overallStatus: OverallStatus;
    summary: string;
    missingTools: string[];
    missingMaterials: string[];
    missingSoftware: string[];
  } | null;
}

export interface TroubleshootingDeterministicSummary {
  problem: string;
  affectedSubsystem: string | null;
  causes: { title: string; certainty: string; explanation: string }[];
  diagnosticQuestions: string[];
  diagnosticSteps: string[];
  conflictingEvidence: string[];
  supervisionRecommended: boolean;
}

export interface TroubleshootingSuggestionEntry {
  title: string;
  explanation: string;
  certainty: "plausible" | "unverified";
  rationale: string;
  safetyNote: string | null;
}

export interface TroubleshootingSuggestionResponse {
  summary: string;
  hypotheses: TroubleshootingSuggestionEntry[];
  diagnosticQuestions: string[];
  diagnosticSteps: string[];
  safetyNotes: string[];
}

/** Compact deterministic compatibility results sent to the assistant. */
export interface AssistantCompatibilityContext {
  status: "pass" | "conditional" | "conflict" | "unknown";
  summary: CompatibilitySummary;
  summaryText: string;
  results: {
    id: string;
    status: CompatibilityStatus;
    dimension: CompatibilityDimension;
    ruleId: string;
    title: string;
    summary: string;
    explanation: string;
    components: string[];
    nextSteps: string[];
  }[];
  alternatives: {
    id: string;
    kind: string;
    title: string;
    summary: string;
    actionable: boolean;
    simulatedIssueStatus: CompatibilityStatus | null;
  }[];
  unmatchedComponentNames: string[];
  missingSpecifications: { componentName: string; missing: string[] }[];
  supportingComponents: { name: string; neededBy: string[]; presentInProject: boolean }[];
  recentChanges: { summary: string; timestamp: string }[];
}

/* -------------------------------------------------------------------------- */
/* Phase 5: simulation interpretation (never alters calculated values)        */
/* -------------------------------------------------------------------------- */

export interface SimulationAnalysisParameterDefinition {
  id: string;
  label: string;
  unit: string;
  min: number | null;
  max: number | null;
  description: string;
  /** Allowed values for select parameters; null for numeric parameters. */
  options?: string[] | null;
}

export interface SimulationAnalysisContext {
  question: string | null;
  projectTitle: string | null;
  experienceLevel: ExperienceLevel;
  availability: "illustrative-values" | "project-values";
  simulation: {
    id: string;
    name: string;
    modelVersion: string;
    modelKind: string;
    modelLabel: string;
    summary: string;
    purpose: string;
    equations: { title: string; expression: string }[];
    assumptions: string[];
    limitations: string[];
    parameters: SimulationAnalysisParameterDefinition[];
    outputs: { id: string; label: string; unit: string; description: string }[];
  };
  inputs: {
    id: string;
    label: string;
    value: number | string;
    unit: string;
    source: string;
    sourceNote: string | null;
  }[];
  outputs: {
    id: string;
    label: string;
    value: number | null;
    unit: string;
    note: string | null;
  }[];
  warnings: string[];
  events: { time: number; label: string; detail: string }[];
  seriesSummaries: {
    label: string;
    xLabel: string;
    xUnit: string;
    yLabel: string;
    yUnit: string;
    pointCount: number;
    first: { x: number; y: number } | null;
    last: { x: number; y: number } | null;
    minY: number | null;
    maxY: number | null;
  }[];
  comparison: {
    experimentNames: string[];
    changedParameters: { label: string; values: string[] }[];
    changedOutputs: { label: string; values: string[] }[];
    multipleVariablesChanged: boolean;
  } | null;
}

export interface SimulationAnalysisResponse {
  source: "ai-interpretation";
  summary: string;
  explanation: string;
  parameterInsights: { parameter: string; explanation: string }[];
  hypothesisSuggestion: string | null;
  followUpExperiments: {
    title: string;
    reason: string;
    suggestedChanges: { parameter: string; value: number | string; unit: string }[];
  }[];
  designConsiderations: {
    title: string;
    explanation: string;
    tradeoffs: string[];
    subsystems: string[];
  }[];
  safetyNotes: string[];
}

/* -------------------------------------------------------------------------- */
/* Phase 6: Build Workspace assistant                                         */
/* -------------------------------------------------------------------------- */

export type BuildAssistantKind = "task-guidance" | "issue-diagnosis" | "discrepancy" | "test-review";

export interface BuildAssistantComponentContext {
  name: string;
  catalogComponentId: string | null;
  category: string;
  verificationStatus: string;
  subsystemName: string | null;
  role: string;
  purpose: string;
  specificationNotes: string[];
  compatibilitySummary: string | null;
  missingInformation: string[];
}

export interface BuildAssistantMeasurementContext {
  id: string;
  name: string;
  value: number;
  unit: string;
  kind: string;
  mode: string;
  conditions: string;
  method: string;
  instrument: string;
  valueKind: string;
  timestamp: string;
}

export interface BuildAssistantContext {
  kind: BuildAssistantKind;
  question: string | null;
  project: {
    title: string;
    discipline: EngineeringDiscipline;
    experienceLevel: ExperienceLevel;
    objective: string;
    safetyStatus: SafetyStatus;
    safetyNotes: string[];
    subsystems: {
      name: string;
      function: string;
      componentNames: string[];
      dependencies: string[];
    }[];
    components: BuildAssistantComponentContext[];
    compatibility: {
      status: string;
      summaryText: string;
      issues: { title: string; status: string; summary: string; nextSteps: string[] }[];
    } | null;
    feasibility: { overallStatus: string; summary: string } | null;
    currentStage: { title: string; status: string; completedTasks: number; totalTasks: number } | null;
    completedTaskTitles: string[];
    readyTaskTitles: string[];
    blockedTaskTitles: string[];
    openIssues: { title: string; severity: string; status: string }[];
    recentMeasurements: BuildAssistantMeasurementContext[];
    recentSimulationResults: {
      experimentName: string;
      simulationName: string;
      modelVersion: string;
      outputs: { label: string; value: string; unit: string }[];
      assumptions: string[];
      limitations: string[];
    }[];
    recentTests: {
      name: string;
      status: string;
      resultStatus: string | null;
      conclusions: string;
    }[];
    recentBuildLogs: { workPerformed: string; observations: string; occurredAt: string }[];
  };
  task: {
    id: string;
    title: string;
    purpose: string;
    subsystemName: string | null;
    requiredComponentNames: string[];
    prerequisiteTitles: string[];
    instructions: string[];
    expectedResult: string;
    completionCriteria: string[];
    verification: {
      procedure: string[];
      expectedObservation: string;
      failureConditions: string[];
      troubleshooting: string[];
    };
    commonProblems: string[];
    safetyConsiderations: string[];
    documentationBasis: string;
    missingInformation: string[];
  } | null;
  issue: {
    id: string;
    title: string;
    description: string;
    severity: string;
    status: string;
    taskTitle: string | null;
    componentName: string | null;
    subsystemName: string | null;
    evidence: string;
    possibleCauses: string[];
    attempts: { text: string; outcome: string }[];
    relatedMeasurements: BuildAssistantMeasurementContext[];
  } | null;
  comparison: {
    simulationName: string;
    conditionsEquivalent: string;
    conditionNotes: string;
    measurements: BuildAssistantMeasurementContext[];
    entries: {
      experimentName: string;
      measurementName: string;
      measuredValue: number;
      measuredUnit: string;
      measurementMode: string;
      predictedValue: number | null;
      predictedUnit: string | null;
      predictedConvertedToMeasurementUnit: number | null;
      difference: number | null;
      differenceUnit: string | null;
      percentDifference: number | null;
      comparable: boolean;
      status: string;
      notes: string[];
    }[];
    assumptions: string[];
    limitations: string[];
    possibleDiscrepancySources: string[];
    cautionNotes: string[];
  } | null;
  test: {
    id: string;
    name: string;
    objective: string;
    hypothesis: string;
    subsystemName: string | null;
    procedure: string[];
    conditions: string;
    independentVariables: string[];
    dependentVariables: string[];
    controlledVariables: string[];
    expectedResults: string;
    actualResults: string;
    resultStatus: string | null;
    conclusions: string;
    nextSteps: string;
    measurements: BuildAssistantMeasurementContext[];
  } | null;
}

export interface BuildAssistantResponse {
  source: "ai-build-assistant";
  kind: BuildAssistantKind;
  summary: string;
  knownFacts: string[];
  missingInformation: string[];
  possibleCauses: { title: string; explanation: string; certainty: "possible" | "unverified" }[];
  diagnosticSteps: { title: string; whyItMatters: string; whatItTests: string; safetyNote: string | null }[];
  recommendations: string[];
  safetyNotes: string[];
  evidence: { label: string; value: string }[];
  generatedAt: string;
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

