import type {
  AlternativeSelection,
  ComplexityLevel,
  EngineeringAnalysis,
  EngineeringBlueprint,
  EngineeringDiscipline,
  ExperienceLevel,
  FeasibilityReport,
  ProjectAlternative,
  ProjectMode,
} from "./engineering";
import type {
  AssistantMessage,
  ClarificationAnswer,
  IdeaInterpretation,
} from "./ai";
import type {
  ComponentChangeRecord,
  ProjectCompatibilityReport,
} from "./compatibility";
import type {
  BlueprintVersion,
  BuildBlueprint,
  ProjectChange,
  TaskHistoryEntry,
  TroubleshootingRecord,
} from "./blueprint";
import type { EngineeringExperiment } from "./simulation";
import type { BuildWorkspace } from "./build";
import type { ProjectRoadmapTasks } from "./workflow";
import type {
  StudioDesign,
  StudioDesignChangeRecord,
  StudioDesignRevision,
} from "./studio";
import type { StudioSimulationRun } from "./studio-simulation";

export const PROJECT_STATUSES = [
  "interpreted",
  "blueprint-ready",
  "in-progress",
  "completed",
] as const;
export type ProjectStatus = (typeof PROJECT_STATUSES)[number];

export interface TimeAvailable {
  hoursPerWeek: number | null;
  weeks: number | null;
  /** Computed as hoursPerWeek x weeks when both are known. */
  totalHours: number | null;
}

/**
 * Constraints and preferences that shape an engineering project.
 * Phase 2 fields are optional so Phase 1 fixtures and stored projects stay valid.
 */
export interface ProjectConstraints {
  discipline: EngineeringDiscipline;
  experienceLevel: ExperienceLevel;
  /** Available budget in USD, or null when the student did not provide one. */
  budget: number | null;
  availableTools: string[];
  availableMaterials: string[];
  availableTime: TimeAvailable;
  desiredOutcome: string;
  /** Optional project name. Leave blank to let FORGE suggest one. */
  projectName?: string;
  /** Individual or team project. */
  projectMode?: ProjectMode;
  /** Software or development environments the student can use. */
  availableSoftware?: string[];
  /** Skills the student says they already have. */
  possessedSkills?: string[];
  /** Answers to FORGE's clarifying questions. */
  clarifications?: ClarificationAnswer[];
}

/** Payload sent to the idea interpretation endpoint. */
export interface ProjectIdeaRequest extends ProjectConstraints {
  idea: string;
}

export interface EngineeringProject {
  id: string;
  title: string;
  description: string;
  discipline: EngineeringDiscipline;
  originalIdea: string;
  objective: string;
  experienceLevel: ExperienceLevel;
  budget: number | null;
  availableTools: string[];
  availableMaterials: string[];
  availableTime: TimeAvailable;
  desiredOutcome: string;
  complexity: ComplexityLevel;
  status: ProjectStatus;
  createdAt: string;
  updatedAt: string;
  /** Phase 1 extensions: AI interpretation, blueprint, deterministic report. */
  interpretation: IdeaInterpretation | null;
  blueprint: EngineeringBlueprint | null;
  feasibility: FeasibilityReport | null;
  assistantHistory: AssistantMessage[];
  /* Phase 2 extensions (optional for projects saved before Phase 2). */
  projectMode?: ProjectMode;
  availableSoftware?: string[];
  possessedSkills?: string[];
  clarifications?: ClarificationAnswer[];
  /** AI engineering problem definition, disciplines, and challenges. */
  engineeringAnalysis?: EngineeringAnalysis | null;
  /** Generated adaptive alternatives for the design they were created for. */
  alternatives?: ProjectAlternative[];
  /** The first blueprint, kept when a student selects an alternative. */
  originalBlueprint?: EngineeringBlueprint | null;
  /** Records which alternative is active and why it was selected. */
  selectedAlternative?: AlternativeSelection | null;
  /* Phase 3 extensions (optional for projects saved before Phase 3). */
  /** Latest deterministic component compatibility report. */
  compatibility?: ProjectCompatibilityReport | null;
  /** Replacement and component-change history, newest last. */
  componentHistory?: ComponentChangeRecord[];
  /* Phase 4 extensions (optional for projects saved before Phase 4). */
  /** Current adaptive engineering build blueprint (tasks, stages, learning). */
  buildBlueprint?: BuildBlueprint | null;
  /** Previous build blueprint revisions, oldest first (includes the current one). */
  blueprintVersions?: BlueprintVersion[];
  /** Approved project changes that caused blueprint revisions, oldest first. */
  projectChanges?: ProjectChange[];
  /** Task status and invalidation history, oldest first. */
  taskHistory?: TaskHistoryEntry[];
  /** Project-aware troubleshooting records, oldest first. */
  troubleshootingHistory?: TroubleshootingRecord[];
  /* Phase 5 extensions (optional for projects saved before Phase 5). */
  /** Saved deterministic simulation experiments, oldest first. */
  experiments?: EngineeringExperiment[];
  /** Deterministic recommendation for the most relevant simulation model. */
  recommendedSimulationId?: string | null;
  /* Phase 6 extensions (optional for projects saved before Phase 6). */
  /** Build Workspace records: inventory, logs, measurements, tests, issues, proposals. */
  buildWorkspace?: BuildWorkspace | null;
  /* Phase 15 extensions (optional for projects saved before Phase 15). */
  /** Persisted interactive roadmap subtask completion, scoped to this project. */
  roadmapTasks?: ProjectRoadmapTasks | null;
  /* Studio Phase 1 extension (optional for projects saved before Studio). */
  /** Saved 3D assembly belonging to this project. */
  studioDesign?: StudioDesign | null;
  /* Studio Phase 3 extensions (optional for projects saved before Phase 3). */
  /** Meaningful design revisions, oldest first. Snapshots preserve earlier assemblies. */
  designRevisions?: StudioDesignRevision[];
  /** Concise change summaries for meaningful Studio design updates, oldest first. */
  designChangeHistory?: StudioDesignChangeRecord[];
  /* Studio Phase 4 extensions (optional for projects saved before Phase 4). */
  /** Saved deterministic Studio simulation runs, oldest first. Never overwritten. */
  studioSimulationRuns?: StudioSimulationRun[];
}
