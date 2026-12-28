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

const compatibilityStatusSchema = z.enum([
  "compatible",
  "compatible-with-conditions",
  "incompatible",
  "unknown",
]);

const compatibilityContextSchema = z.object({
  status: z.enum(["pass", "conditional", "conflict", "unknown"]),
  summary: z.object({
    compatible: z.number().int().min(0).max(10_000),
    conditional: z.number().int().min(0).max(10_000),
    incompatible: z.number().int().min(0).max(10_000),
    unknown: z.number().int().min(0).max(10_000),
    total: z.number().int().min(0).max(10_000),
  }),
  summaryText: shortString(1000),
  results: z
    .array(
      z.object({
        id: shortString(140),
        status: compatibilityStatusSchema,
        dimension: z.enum(["electrical", "power", "mechanical", "communication", "resources"]),
        ruleId: shortString(80),
        title: shortString(200),
        summary: shortString(800),
        explanation: shortString(1400),
        components: shortList(12, 120),
        nextSteps: shortList(8, 300),
      }),
    )
    .max(80),
  alternatives: z
    .array(
      z.object({
        id: shortString(160),
        kind: shortString(40),
        title: shortString(240),
        summary: shortString(700),
        actionable: z.boolean(),
        simulatedIssueStatus: compatibilityStatusSchema.nullable(),
      }),
    )
    .max(30),
  unmatchedComponentNames: shortList(60, 120),
  missingSpecifications: z
    .array(
      z.object({
        componentName: shortString(120),
        missing: shortList(20, 120),
      }),
    )
    .max(60),
  supportingComponents: z
    .array(
      z.object({
        name: shortString(160),
        neededBy: shortList(20, 120),
        presentInProject: z.boolean(),
      }),
    )
    .max(40),
  recentChanges: z
    .array(
      z.object({
        summary: shortString(300),
        timestamp: shortString(40),
      }),
    )
    .max(10),
});

const assistantBuildPlanContextSchema = z
  .object({
    revision: z.number().int().min(1).max(100_000),
    versionId: shortString(120),
    progress: z.object({
      completedTasks: z.number().int().min(0).max(10_000),
      totalTasks: z.number().int().min(0).max(10_000),
      percent: z.number().min(0).max(100),
      currentStage: shortString(160).nullable(),
      blockedTasks: z.number().int().min(0).max(10_000),
      readyTasks: z.number().int().min(0).max(10_000),
      invalidatedCompletedTasks: z.number().int().min(0).max(10_000),
      completedNeedingVerification: z.number().int().min(0).max(10_000),
    }),
    nextSteps: z.object({
      readyTaskTitles: shortList(12, 200),
      blockedTaskTitles: shortList(12, 200),
      recommendedTaskTitle: shortString(200).nullable(),
      recommendedWhy: shortString(500).nullable(),
      missingPrerequisites: shortList(15, 260),
    }),
    stages: z
      .array(
        z.object({
          title: shortString(160),
          order: z.number().int().min(1).max(1000),
          status: shortString(30),
          completedTasks: z.number().int().min(0).max(10_000),
          totalTasks: z.number().int().min(0).max(10_000),
        }),
      )
      .max(40),
    tasks: z
      .array(
        z.object({
          id: shortString(140),
          title: shortString(200),
          status: shortString(30),
          scope: shortString(30),
          subsystemName: shortString(120).nullable(),
          purpose: shortString(500),
          prerequisiteTaskIds: shortList(15, 140),
          requiredComponentNames: shortList(15, 120),
          documentationBasis: shortString(40),
          missingInformation: shortList(6, 300),
          completedValidity: shortString(30).nullable(),
        }),
      )
      .max(80),
    learning: z
      .array(
        z.object({
          concept: shortString(160),
          whyItMatters: shortString(500),
          difficulty: shortString(30),
          relatedTaskTitles: shortList(10, 200),
        }),
      )
      .max(24),
    recentTroubleshooting: z
      .array(
        z.object({
          problem: shortString(500),
          subsystemName: shortString(120).nullable(),
          status: shortString(30),
          createdAt: shortString(40),
          topCauses: z
            .array(z.object({ title: shortString(200), certainty: shortString(30) }))
            .max(5),
        }),
      )
      .max(8),
    versions: z
      .array(
        z.object({
          versionId: shortString(120),
          revision: z.number().int().min(1).max(100_000),
          reason: shortString(300),
          createdAt: shortString(40),
        }),
      )
      .max(8),
    recentChanges: z
      .array(
        z.object({
          title: shortString(200),
          summary: shortString(500),
          timestamp: shortString(40),
        }),
      )
      .max(8),
  })
  .nullable()
  .optional();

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
  compatibility: compatibilityContextSchema.nullable().optional(),
  buildPlan: assistantBuildPlanContextSchema,
  workflow: z
    .object({
      activeTasks: z
        .array(
          z.object({
            id: shortString(140),
            title: shortString(200),
            status: shortString(30),
            purpose: shortString(500),
            missingInformation: shortList(8, 300),
          }),
        )
        .max(30),
      recentMeasurements: z
        .array(
          z.object({
            name: shortString(200),
            value: z.number().finite(),
            unit: shortString(40),
            valueKind: shortString(40),
            mode: shortString(40),
            conditions: shortString(500),
            recordedAt: shortString(40),
          }),
        )
        .max(12),
      recentTests: z
        .array(
          z.object({
            name: shortString(200),
            objective: shortString(600),
            status: shortString(30),
            resultStatus: shortString(30).nullable(),
            actualResults: shortString(1000).nullable(),
            conclusions: shortString(1000).nullable(),
            nextSteps: shortString(1000).nullable(),
          }),
        )
        .max(12),
      recentExperiments: z
        .array(
          z.object({
            name: shortString(200),
            simulationName: shortString(160),
            modelVersion: shortString(60),
            outputs: z
              .array(
                z.object({
                  label: shortString(160),
                  value: z.union([z.number().finite(), z.string().max(200)]).nullable(),
                  unit: shortString(40),
                }),
              )
              .max(15),
            assumptions: shortList(10, 300),
            limitations: shortList(10, 300),
            createdAt: shortString(40),
          }),
        )
        .max(8),
      openIssues: z
        .array(
          z.object({
            title: shortString(200),
            description: shortString(1000),
            severity: shortString(30),
            status: shortString(30),
            evidence: shortString(1000),
          }),
        )
        .max(12),
      recentBuildLogs: z
        .array(
          z.object({
            workPerformed: shortString(1000),
            changesMade: shortString(1000),
            observations: shortString(1000),
            unexpectedProblems: shortString(1000),
            occurredAt: shortString(40),
          }),
        )
        .max(8),
      recentRevisions: z
        .array(
          z.object({
            title: shortString(200),
            summary: shortString(1000),
            kind: shortString(40),
            createdAt: shortString(40),
          }),
        )
        .max(8),
      openTroubleshooting: z
        .array(
          z.object({
            problem: shortString(600),
            status: shortString(30),
            subsystemName: shortString(120).nullable(),
          }),
        )
        .max(8),
    })
    .nullable()
    .optional(),
  workflowFocus: z
    .object({
      stageId: shortString(60),
      stageTitle: shortString(120),
      stageObjective: shortString(600),
      nextActionTitle: shortString(200).nullable(),
      nextActionDescription: shortString(700).nullable(),
      blockers: shortList(8, 400),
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
