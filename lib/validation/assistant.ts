import { z } from "zod";
import {
  componentCategorySchema,
  disciplineSchema,
  experienceLevelSchema,
  feasibilityInputSchema,
  stageStatusSchema,
  verificationStatusSchema,
} from "@/lib/validation/primitives";

const shortString = (max: number) => z.string().trim().max(max);

export const assistantProjectContextSchema = z.object({
  projectId: z.string().min(1).max(100),
  title: z.string().trim().min(1).max(200),
  discipline: disciplineSchema,
  experienceLevel: experienceLevelSchema,
  summary: shortString(2000),
  objective: shortString(1000),
  budget: z.number().finite().min(0).max(10_000_000).nullable(),
  availableTimeHours: z.number().finite().min(0).max(100_000).nullable(),
  subsystems: z
    .array(
      z.object({
        name: shortString(120),
        function: shortString(400),
      }),
    )
    .max(20),
  components: z
    .array(
      z.object({
        name: shortString(120),
        category: componentCategorySchema,
        quantity: z.number().int().min(1).max(500),
        estimatedCost: z.number().finite().min(0).max(1_000_000).nullable(),
        purpose: shortString(400),
        verificationStatus: verificationStatusSchema,
        compatibilityRequirements: z.array(shortString(200)).max(12),
      }),
    )
    .max(60),
  stages: z
    .array(
      z.object({
        title: shortString(120),
        description: shortString(600),
        status: stageStatusSchema,
        completionCriteria: z.array(shortString(220)).max(10),
        estimatedDurationHours: z.number().finite().min(0).max(1000).nullable(),
        requiredComponentNames: z.array(shortString(120)).max(20),
      }),
    )
    .max(20),
  safetyNotes: z.array(shortString(300)).max(12),
  unverifiedItems: z.array(shortString(300)).max(12),
  feasibility: z
    .object({
      overallStatus: z.enum(["feasible", "feasible-with-caveats", "not-feasible", "unknown"]),
      summary: shortString(1000),
      recommendations: z.array(shortString(500)).max(12),
    })
    .nullable(),
  feasibilityInput: feasibilityInputSchema,
});

export const assistantHistoryItemSchema = z.object({
  role: z.enum(["user", "assistant"]),
  content: z.string().trim().min(1).max(4000),
});

export const assistantRequestSchema = z.object({
  message: z
    .string()
    .trim()
    .min(2, "Type a question with at least 2 characters.")
    .max(2000, "Keep your question under 2000 characters."),
  history: z.array(assistantHistoryItemSchema).max(20).optional().default([]),
  projectContext: assistantProjectContextSchema,
});
