import { z } from "zod";
import {
  COMPONENT_CATEGORIES,
  COMPLEXITY_LEVELS,
  ENGINEERING_DISCIPLINES,
  EXPERIENCE_LEVELS,
  RISK_SEVERITIES,
  SAFETY_STATUSES,
  STAGE_STATUSES,
  VERIFICATION_STATUSES,
} from "@/types/engineering";

export const disciplineSchema = z.enum(ENGINEERING_DISCIPLINES);
export const experienceLevelSchema = z.enum(EXPERIENCE_LEVELS);
export const complexitySchema = z.enum(COMPLEXITY_LEVELS);
export const componentCategorySchema = z.enum(COMPONENT_CATEGORIES);
export const verificationStatusSchema = z.enum(VERIFICATION_STATUSES);
export const riskSeveritySchema = z.enum(RISK_SEVERITIES);
export const stageStatusSchema = z.enum(STAGE_STATUSES);
export const safetyStatusSchema = z.enum(SAFETY_STATUSES);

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
  estimatedCost: z.number().finite().min(0).max(1_000_000).nullable(),
  specifications: z.array(z.string().trim().max(200)).max(12),
  compatibilityRequirements: z.array(z.string().trim().max(200)).max(12),
  verificationStatus: verificationStatusSchema,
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
});
