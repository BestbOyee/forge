import { z } from "zod";
import { computeTotalHours } from "@/lib/engineering/calculations/time";
import { ideaInterpretationSchema } from "@/lib/ai/schemas/idea-schema";
import { engineeringAnalysisSchema } from "@/lib/ai/schemas/analysis-schema";
import {
  clarificationAnswersSchema,
  disciplineSchema,
  experienceLevelSchema,
  projectModeSchema,
} from "@/lib/validation/primitives";
import { engineeringBlueprintSchema } from "@/lib/validation/blueprint";

/** Trim, collapse spaces, and remove case-insensitive duplicates from a list. */
function dedupeList(items: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of items) {
    const cleaned = item.trim().replace(/\s+/g, " ");
    if (!cleaned) continue;
    const key = cleaned.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(cleaned);
  }
  return result;
}

const resourceListSchema = z
  .array(z.string().trim().min(1, "Items cannot be empty.").max(80, "Keep each item under 80 characters."))
  .max(40, "List at most 40 items.")
  .transform(dedupeList);

export const timeAvailableSchema = z
  .object({
    hoursPerWeek: z
      .number()
      .finite()
      .positive("Hours per week must be greater than 0.")
      .max(168, "Hours per week cannot be more than 168.")
      .nullable(),
    weeks: z
      .number()
      .finite()
      .int("Weeks must be a whole number.")
      .positive("Weeks must be greater than 0.")
      .max(520, "Weeks cannot be more than 520.")
      .nullable(),
    totalHours: z.number().finite().min(0).nullable().optional(),
  })
  .transform(({ hoursPerWeek, weeks }) => ({
    hoursPerWeek,
    weeks,
    // Always recompute so the client cannot send an inconsistent total.
    totalHours: computeTotalHours(hoursPerWeek, weeks),
  }));

export const projectConstraintsSchema = z.object({
  discipline: disciplineSchema,
  experienceLevel: experienceLevelSchema,
  budget: z
    .number()
    .finite("Budget must be a number.")
    .min(0, "Budget cannot be negative.")
    .max(10_000_000, "Budget is too large.")
    .nullable(),
  availableTools: resourceListSchema,
  availableMaterials: resourceListSchema,
  availableTime: timeAvailableSchema,
  desiredOutcome: z.string().trim().max(600, "Keep the desired outcome under 600 characters.").default(""),
  /* Phase 2 optional idea-studio fields. */
  projectName: z
    .string()
    .trim()
    .max(90, "Keep the project name under 90 characters.")
    .default(""),
  projectMode: projectModeSchema.default("individual"),
  availableSoftware: resourceListSchema.default([]),
  possessedSkills: resourceListSchema.default([]),
  clarifications: clarificationAnswersSchema,
});

export const projectIdeaRequestSchema = projectConstraintsSchema.extend({
  idea: z
    .string()
    .trim()
    .min(15, "Describe your idea in at least 15 characters.")
    .max(4000, "Keep your idea under 4000 characters."),
});

export const blueprintRequestSchema = z.object({
  interpretation: ideaInterpretationSchema,
  constraints: projectConstraintsSchema,
  analysis: engineeringAnalysisSchema.optional(),
  clarifications: clarificationAnswersSchema.optional(),
});

export const analyzeIdeaRequestSchema = z.object({
  interpretation: ideaInterpretationSchema,
  constraints: projectConstraintsSchema,
  clarifications: clarificationAnswersSchema.optional(),
});

export const generateAlternativesRequestSchema = z.object({
  interpretation: ideaInterpretationSchema,
  constraints: projectConstraintsSchema,
  blueprint: engineeringBlueprintSchema,
});
