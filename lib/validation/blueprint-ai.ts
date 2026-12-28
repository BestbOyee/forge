import { z } from "zod";
import {
  compatibilityStatusSchema,
  disciplineSchema,
  experienceLevelSchema,
  safetyStatusSchema,
} from "@/lib/validation/blueprint-ai-primitives";

const shortString = (max: number) => z.string().trim().max(max);
const shortList = (maxItems: number, maxLength: number) =>
  z.array(shortString(maxLength)).max(maxItems);

const compatibilitySummarySchema = z.object({
  compatible: z.number().int().min(0).max(100_000),
  conditional: z.number().int().min(0).max(100_000),
  incompatible: z.number().int().min(0).max(100_000),
  unknown: z.number().int().min(0).max(100_000),
  total: z.number().int().min(0).max(100_000),
});

/* -------------------------------------------------------------------------- */
/* Blueprint guidance request (= BlueprintGuidanceContext)                    */
/* -------------------------------------------------------------------------- */

const guidanceComponentSchema = z.object({
  name: shortString(160),
  catalogComponentId: shortString(100).nullable(),
  verificationStatus: shortString(40),
  role: shortString(60),
  purpose: shortString(500),
  specificationNotes: shortList(12, 300),
  documentationSources: shortList(8, 400),
  missingInformation: shortList(10, 400),
});

const guidanceVerificationSchema = z.object({
  procedure: shortList(16, 500),
  expectedObservation: shortString(800),
  failureConditions: shortList(12, 400),
  troubleshooting: shortList(12, 400),
});

const guidanceTaskSchema = z.object({
  id: z.string().trim().min(1).max(160),
  title: shortString(240),
  scope: shortString(40),
  subsystemName: shortString(140).nullable(),
  purpose: shortString(800),
  requiredComponentNames: shortList(20, 160),
  components: z.array(guidanceComponentSchema).max(20),
  prerequisiteTitles: shortList(20, 240),
  instructions: shortList(20, 600),
  expectedResult: shortString(800),
  completionCriteria: shortList(16, 400),
  verification: guidanceVerificationSchema,
  commonProblems: shortList(12, 400),
  safetyConsiderations: shortList(10, 500),
  documentationBasis: shortString(40),
  documentationNotes: shortList(10, 500),
  missingInformation: shortList(10, 500),
});

export const blueprintGuidanceRequestSchema = z.object({
  projectTitle: z.string().trim().min(1).max(240),
  experienceLevel: experienceLevelSchema,
  discipline: disciplineSchema,
  objective: shortString(1000),
  safetyStatus: safetyStatusSchema,
  safetyNotes: shortList(12, 500),
  compatibility: z
    .object({
      status: shortString(40),
      summaryText: shortString(1200),
      summary: compatibilitySummarySchema,
      issueResults: z
        .array(
          z.object({
            title: shortString(240),
            status: compatibilityStatusSchema,
            dimension: shortString(40),
            summary: shortString(1000),
            nextSteps: shortList(10, 400),
          }),
        )
        .max(30),
    })
    .nullable(),
  tasks: z.array(guidanceTaskSchema).min(1).max(8),
});

/* -------------------------------------------------------------------------- */
/* Troubleshooting request                                                    */
/* -------------------------------------------------------------------------- */

const troubleshootingResultSchema = z.object({
  title: shortString(240),
  status: compatibilityStatusSchema,
  dimension: shortString(40),
  summary: shortString(1000),
  nextSteps: shortList(10, 400),
});

const troubleshootingContextSchema = z.object({
  projectTitle: z.string().trim().min(1).max(240),
  experienceLevel: experienceLevelSchema,
  discipline: disciplineSchema,
  safetyStatus: safetyStatusSchema,
  safetyNotes: shortList(12, 500),
  budget: z.number().finite().min(0).max(10_000_000).nullable(),
  availableTools: shortList(50, 160),
  availableMaterials: shortList(50, 160),
  subsystems: z
    .array(
      z.object({
        name: shortString(140),
        function: shortString(600),
        componentNames: shortList(30, 160),
        completionCriteria: shortList(12, 400),
      }),
    )
    .max(20),
  components: z
    .array(
      z.object({
        name: shortString(160),
        catalogComponentId: shortString(100).nullable(),
        verificationStatus: shortString(40),
        category: shortString(60),
        purpose: shortString(500),
        subsystemName: shortString(140).nullable(),
        specificationNotes: shortList(12, 300),
        missingInformation: shortList(10, 400),
      }),
    )
    .max(60),
  compatibility: z
    .object({
      status: shortString(40),
      summary: compatibilitySummarySchema,
      summaryText: shortString(1200),
      results: z.array(troubleshootingResultSchema).max(60),
    })
    .nullable(),
  tasks: z
    .array(
      z.object({
        id: z.string().trim().min(1).max(160),
        title: shortString(240),
        status: shortString(40),
        scope: shortString(40),
        subsystemName: shortString(140).nullable(),
        requiredComponentNames: shortList(20, 160),
        prerequisiteTitles: shortList(20, 240),
        completionCriteria: shortList(12, 400),
        missingInformation: shortList(8, 400),
        completedValidity: shortString(40).nullable(),
      }),
    )
    .max(80),
  feasibility: z
    .object({
      overallStatus: z.enum(["feasible", "feasible-with-caveats", "not-feasible", "unknown"]),
      summary: shortString(1200),
      missingTools: shortList(40, 160),
      missingMaterials: shortList(40, 160),
      missingSoftware: shortList(40, 160),
    })
    .nullable(),
});

const troubleshootingDeterministicSummarySchema = z.object({
  problem: z.string().trim().min(6).max(1400),
  affectedSubsystem: shortString(140).nullable(),
  causes: z
    .array(
      z.object({
        title: shortString(240),
        certainty: shortString(40),
        explanation: shortString(1400),
      }),
    )
    .max(20),
  diagnosticQuestions: shortList(20, 500),
  diagnosticSteps: shortList(20, 600),
  conflictingEvidence: shortList(12, 600),
  supervisionRecommended: z.boolean(),
});

export const troubleshootingRequestSchema = z.object({
  context: troubleshootingContextSchema,
  deterministic: troubleshootingDeterministicSummarySchema,
});
