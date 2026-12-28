import { z } from "zod";
import {
  buildPhaseSchema,
  componentCategorySchema,
  complexitySchema,
  safetyStatusSchema,
  stageStatusSchema,
  technicalRiskSchema,
  verificationStatusSchema,
} from "@/lib/validation/primitives";

/**
 * Runtime validation for normalized blueprints sent back to the server
 * (for example by the alternatives endpoint). The deterministic normalizer
 * already produces this shape; this schema rejects malformed client input.
 */

export const projectSubsystemSchema = z.object({
  id: z.string().trim().min(1).max(60),
  name: z.string().trim().min(1).max(120),
  purpose: z.string().trim().max(300).optional(),
  description: z.string().trim().max(600),
  function: z.string().trim().max(400),
  requiredFunctions: z.array(z.string().trim().max(240)).max(12).optional(),
  componentIds: z.array(z.string().trim().max(60)).max(40).optional(),
  dependencies: z.array(z.string().trim().min(1).max(60)).max(12),
  majorChallenges: z.array(z.string().trim().max(300)).max(10).optional(),
  completionCriteria: z.array(z.string().trim().max(240)).max(10).optional(),
});

export const projectDependencySchema = z.object({
  id: z.string().trim().min(1).max(80),
  subsystemId: z.string().trim().min(1).max(60),
  dependsOnId: z.string().trim().min(1).max(60),
  description: z.string().trim().max(400),
  ifUnavailable: z.string().trim().max(400),
});

export const projectComponentInputSchema = z.object({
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
});

export const projectStageInputSchema = z.object({
  id: z.string().trim().min(1).max(60),
  title: z.string().trim().min(2).max(120),
  description: z.string().trim().max(700),
  prerequisites: z.array(z.string().trim().max(200)).max(12),
  requiredComponents: z.array(z.string().trim().max(60)).max(20),
  completionCriteria: z.array(z.string().trim().max(240)).max(10),
  expectedResult: z.string().trim().max(400),
  estimatedDuration: z.string().trim().max(80),
  estimatedDurationHours: z.number().finite().min(0).max(1000).nullable(),
  phase: buildPhaseSchema.optional(),
  status: stageStatusSchema,
});

export const engineeringBlueprintSchema = z.object({
  objective: z.string().trim().min(10).max(500),
  systemOverview: z.string().trim().min(20).max(1500),
  subsystems: z.array(projectSubsystemSchema).min(1).max(12),
  components: z.array(projectComponentInputSchema).min(1).max(40),
  dependencyDetails: z.array(projectDependencySchema).max(40).optional(),
  requiredTools: z.array(z.string().trim().max(120)).max(30),
  requiredMaterials: z.array(z.string().trim().max(120)).max(30),
  requiredSoftware: z.array(z.string().trim().max(120)).max(20).optional(),
  requiredSkills: z.array(z.string().trim().max(160)).max(20),
  stages: z.array(projectStageInputSchema).min(1).max(12),
  estimatedDifficulty: complexitySchema,
  technicalRisks: z.array(technicalRiskSchema).max(12),
  testingObjectives: z.array(z.string().trim().max(240)).max(10),
  safetyNotes: z.array(z.string().trim().max(260)).max(10),
  safetyStatus: safetyStatusSchema,
  assumptions: z.array(z.string().trim().max(260)).max(12),
  unverifiedItems: z.array(z.string().trim().max(260)).max(12),
  estimatedTotalHours: z.number().finite().min(0).max(5000).nullable(),
});
