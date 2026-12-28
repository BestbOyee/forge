import { z } from "zod";
import {
  BUILD_PHASES,
  COMPONENT_CATEGORIES,
  COMPLEXITY_LEVELS,
  ENGINEERING_DISCIPLINES,
  EXPERIENCE_LEVELS,
  PROJECT_MODES,
  REQUIREMENT_SOURCES,
  RISK_SEVERITIES,
  SAFETY_STATUSES,
  STAGE_STATUSES,
  VERIFICATION_STATUSES,
} from "@/types/engineering";

export const disciplineSchema = z.enum(ENGINEERING_DISCIPLINES);
export const experienceLevelSchema = z.enum(EXPERIENCE_LEVELS);
export const projectModeSchema = z.enum(PROJECT_MODES);
export const complexitySchema = z.enum(COMPLEXITY_LEVELS);
export const componentCategorySchema = z.enum(COMPONENT_CATEGORIES);
export const verificationStatusSchema = z.enum(VERIFICATION_STATUSES);
export const riskSeveritySchema = z.enum(RISK_SEVERITIES);
export const stageStatusSchema = z.enum(STAGE_STATUSES);
export const safetyStatusSchema = z.enum(SAFETY_STATUSES);
export const buildPhaseSchema = z.enum(BUILD_PHASES);
export const requirementSourceSchema = z.enum(REQUIREMENT_SOURCES);

export const clarificationAnswerSchema = z.object({
  questionId: z.string().trim().max(60).default(""),
  question: z.string().trim().min(1, "A clarification question is required.").max(300),
  answer: z.string().trim().min(1, "A clarification answer is required.").max(1000),
});

export const clarificationAnswersSchema = z
  .array(clarificationAnswerSchema)
  .max(6, "At most six clarification answers are allowed.")
  .default([]);

export const technicalRiskSchema = z.object({
  title: z.string().trim().min(1).max(120),
  description: z.string().trim().min(1).max(400),
  severity: riskSeveritySchema,
  mitigation: z.string().trim().min(1).max(400),
});

export const projectComponentSchema = z.object({
  id: z.string().trim().min(1).max(60),
  name: z.string().trim().min(1).max(120),
  category: componentCategorySchema,
  quantity: z.number().int().min(1).max(500),
  purpose: z.string().trim().max(400),
  whyNeeded: z.string().trim().max(400).optional(),
  subsystemId: z.string().trim().max(60).nullable().optional(),
  estimatedCost: z.number().finite().min(0).max(1_000_000).nullable(),
  costBasis: z.string().trim().max(240).nullable().optional(),
  specifications: z.array(z.string().trim().max(200)).max(12),
  compatibilityRequirements: z.array(z.string().trim().max(200)).max(12),
  supportingComponents: z.array(z.string().trim().max(160)).max(12).optional(),
  verificationStatus: verificationStatusSchema,
  catalogComponentId: z.string().trim().max(80).nullable().optional(),
});

export const feasibilityStageInputSchema = z.object({
  id: z.string().trim().max(60).optional(),
  title: z.string().trim().min(1).max(160),
  description: z.string().trim().max(600).optional(),
  estimatedDurationHours: z.number().finite().min(0).max(1000).nullable(),
  prerequisites: z.array(z.string().trim().max(200)).max(12).optional(),
  requiredComponents: z.array(z.string().trim().max(60)).max(20).optional(),
  phase: buildPhaseSchema.optional(),
});

/** Feasibility input sent inside the assistant context (validated server-side). */
export const feasibilityInputSchema = z.object({
  components: z.array(projectComponentSchema).max(100),
  availableBudget: z.number().finite().min(0).max(10_000_000).nullable(),
  requiredTools: z.array(z.string().trim().max(120)).max(60),
  availableTools: z.array(z.string().trim().max(120)).max(60),
  requiredMaterials: z.array(z.string().trim().max(120)).max(60),
  availableMaterials: z.array(z.string().trim().max(120)).max(60),
  availableTimeHours: z.number().finite().min(0).max(100_000).nullable(),
  estimatedDurationHours: z.number().finite().min(0).max(100_000).nullable(),
  stagesWithoutTimeEstimate: z.number().int().min(0).max(100),
  technicalRisks: z.array(technicalRiskSchema).max(30),
  requiredSoftware: z.array(z.string().trim().max(120)).max(60).optional(),
  availableSoftware: z.array(z.string().trim().max(120)).max(60).optional(),
  requiredSkills: z.array(z.string().trim().max(160)).max(40).optional(),
  possessedSkills: z.array(z.string().trim().max(160)).max(40).optional(),
  experienceLevel: experienceLevelSchema.optional(),
  stages: z.array(feasibilityStageInputSchema).max(30).optional(),
});
