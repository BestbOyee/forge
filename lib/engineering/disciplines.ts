import type { ComplexityLevel, EngineeringDiscipline, ExperienceLevel } from "@/types/engineering";
import type { ProjectStatus } from "@/types/project";

export interface DisciplineInfo {
  id: EngineeringDiscipline;
  label: string;
  shortLabel: string;
  description: string;
  example: string;
}

export const DISCIPLINE_INFO: Record<EngineeringDiscipline, DisciplineInfo> = {
  "robotics-electronics": {
    id: "robotics-electronics",
    label: "Robotics & Electronics",
    shortLabel: "Robotics",
    description: "Sensors, microcontrollers, motors, power and control code.",
    example: "A small robot that follows a line and logs its sensor readings.",
  },
  aerospace: {
    id: "aerospace",
    label: "Aerospace Engineering",
    shortLabel: "Aerospace",
    description: "Flight, stability, structures and lightweight design.",
    example: "A glider whose center of gravity you can adjust for stable flight.",
  },
  mechanical: {
    id: "mechanical",
    label: "Mechanical Engineering",
    shortLabel: "Mechanical",
    description: "Mechanisms, structures, materials and motion.",
    example: "A hand-cranked lift that moves a small load with gears.",
  },
  environmental: {
    id: "environmental",
    label: "Environmental Engineering",
    shortLabel: "Environmental",
    description: "Water, air, soil, energy and measurement of the environment.",
    example: "A low-cost air quality monitor for your classroom.",
  },
};

export const EXPERIENCE_LEVEL_INFO: Record<
  ExperienceLevel,
  { label: string; description: string; explanationStyle: string }
> = {
  beginner: {
    label: "Beginner",
    description: "New to building things. Little or no experience with tools or circuits.",
    explanationStyle: "Use plain language, define technical terms, and explain each step's purpose.",
  },
  intermediate: {
    label: "Intermediate",
    description: "Built a few projects. Comfortable with basic tools or simple circuits.",
    explanationStyle: "Use correct terms with short explanations. Focus on why choices matter.",
  },
  advanced: {
    label: "Advanced",
    description: "Comfortable with building, testing, and debugging on your own.",
    explanationStyle: "Be precise and technical. Focus on trade-offs, constraints, and verification.",
  },
};

export const COMPLEXITY_INFO: Record<ComplexityLevel, { label: string; description: string }> = {
  low: {
    label: "Low",
    description: "Few parts, simple steps, and standard tools.",
  },
  moderate: {
    label: "Moderate",
    description: "Several subsystems and some testing or calibration work.",
  },
  high: {
    label: "High",
    description: "Multiple subsystems that must work together, with careful testing.",
  },
  "very-high": {
    label: "Very high",
    description: "Ambitious design with major technical and safety challenges.",
  },
};

export const PROJECT_STATUS_INFO: Record<ProjectStatus, { label: string; description: string }> = {
  interpreted: {
    label: "Idea interpreted",
    description: "The idea is interpreted, but the blueprint has not been generated yet.",
  },
  "blueprint-ready": {
    label: "Blueprint ready",
    description: "The preliminary blueprint is ready. No build stage has started.",
  },
  "in-progress": {
    label: "In progress",
    description: "At least one build stage has started.",
  },
  completed: {
    label: "Completed",
    description: "All build stages are marked complete.",
  },
};

export function disciplineLabel(discipline: EngineeringDiscipline): string {
  return DISCIPLINE_INFO[discipline].label;
}

export function experienceLabel(level: ExperienceLevel): string {
  return EXPERIENCE_LEVEL_INFO[level].label;
}

export function statusLabel(status: ProjectStatus): string {
  return PROJECT_STATUS_INFO[status].label;
}
