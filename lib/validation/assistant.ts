import { z } from "zod";
import {
  componentCategorySchema,
  disciplineSchema,
  experienceLevelSchema,
  feasibilityInputSchema,
  projectModeSchema,
  requirementSourceSchema,
  stageStatusSchema,
  verificationStatusSchema,
} from "@/lib/validation/primitives";

const shortString = (max: number) => z.string().trim().max(max);
const shortList = (maxItems: number, maxLength: number) =>
  z.array(shortString(maxLength)).max(maxItems);

const engineeringAnalysisContextSchema = z.object({
  requirements: z.object({
    problemStatement: shortString(800),
    objective: shortString(500),
    expectedCapabilities: shortList(10, 260),
    operatingEnvironment: shortString(500),
    performanceRequirements: shortList(10, 260),
    knownConstraints: shortList(10, 260),
    technicalUncertainties: shortList(10, 260),
    items: z
      .array(
        z.object({
          id: shortString(60),
          text: shortString(300),
          source: requirementSourceSchema,
        }),
      )
      .max(20),
  }),
  disciplines: z
    .array(
      z.object({
        discipline: disciplineSchema,
        role: shortString(200),
        whyRelevant: shortString(420),
      }),
    )
    .max(6),
  challenges: z
    .array(
      z.object({
        id: shortString(60),
        title: shortString(140),
        description: shortString(420),
        whyItMatters: shortString(340),
        subsystem: shortString(120),
        whatToLearn: shortList(8, 200),
        approaches: shortList(8, 260),
      }),
    )
    .max(10),
});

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
        purpose: shortString(300).optional(),
        dependencies: shortList(20, 100).optional(),
        componentNames: shortList(40, 120).optional(),
        completionCriteria: shortList(12, 240).optional(),
        majorChallenges: shortList(12, 300).optional(),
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
        compatibilityRequirements: shortList(12, 200),
        whyNeeded: shortString(400).optional(),
        subsystemName: shortString(120).nullable().optional(),
        specifications: shortList(12, 200).optional(),
        supportingComponents: shortList(12, 160).optional(),
      }),
    )
    .max(60),
  stages: z
    .array(
      z.object({
        title: shortString(120),
        description: shortString(600),
        status: stageStatusSchema,
        completionCriteria: shortList(10, 220),
        estimatedDurationHours: z.number().finite().min(0).max(1000).nullable(),
        requiredComponentNames: z.array(shortString(120)).max(20),
      }),
    )
    .max(20),
  safetyNotes: shortList(12, 300),
  unverifiedItems: shortList(12, 300),
  feasibility: z
    .object({
      overallStatus: z.enum(["feasible", "feasible-with-caveats", "not-feasible", "unknown"]),
      summary: shortString(1000),
      recommendations: shortList(12, 500),
    })
    .nullable(),
  feasibilityInput: feasibilityInputSchema,
  /* Phase 2 optional context. */
  originalIdea: shortString(4000).optional(),
  projectMode: projectModeSchema.optional(),
  availableTools: shortList(40, 120).optional(),
  availableMaterials: shortList(40, 120).optional(),
  availableSoftware: shortList(40, 120).optional(),
  engineeringAnalysis: engineeringAnalysisContextSchema.nullable().optional(),
  dependencies: z
    .array(
      z.object({
        subsystem: shortString(120),
        dependsOn: shortString(120),
        description: shortString(400),
        ifUnavailable: shortString(400),
      }),
    )
    .max(30)
    .optional(),
  alternatives: z
    .array(
      z.object({
        id: shortString(60),
        name: shortString(120),
        summary: shortString(500),
      }),
    )
    .max(5)
    .optional(),
  selectedAlternative: z
    .object({
      alternativeName: shortString(120),
      reason: shortString(700),
      capabilitiesLost: shortList(10, 240),
      capabilitiesPreserved: shortList(10, 240),
    })
    .nullable()
    .optional(),
  learning: z
    .object({
      skillsToLearn: shortList(20, 160),
      difficultConcepts: shortList(20, 160),
      prerequisites: shortList(20, 200),
    })
    .nullable()
    .optional(),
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
