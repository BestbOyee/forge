import type {
  ComplexityLevel,
  EngineeringBlueprint,
  EngineeringDiscipline,
  ExperienceLevel,
  FeasibilityReport,
} from "./engineering";
import type { AssistantMessage, IdeaInterpretation } from "./ai";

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

/** Constraints and preferences that shape an engineering project. */
export interface ProjectConstraints {
  discipline: EngineeringDiscipline;
  experienceLevel: ExperienceLevel;
  /** Available budget in USD, or null when the student did not provide one. */
  budget: number | null;
  availableTools: string[];
  availableMaterials: string[];
  availableTime: TimeAvailable;
  desiredOutcome: string;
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
}
