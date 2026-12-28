import { z } from "zod";

export const buildAssistantSchema = z.object({
  summary: z
    .string()
    .trim()
    .min(10)
    .max(1200)
    .describe("Two or three sentences answering the student using only the provided build context."),
  knownFacts: z
    .array(z.string().trim().min(5).max(500))
    .min(1)
    .max(8)
    .describe("Facts directly supported by the provided project, measurement, simulation, and test data."),
  missingInformation: z
    .array(z.string().trim().min(5).max(500))
    .max(8)
    .describe("Information that is absent and needed before reaching a stronger conclusion. Empty array when none."),
  possibleCauses: z
    .array(
      z.object({
        title: z.string().trim().min(3).max(160),
        explanation: z.string().trim().min(10).max(900),
        certainty: z
          .enum(["possible", "unverified"])
          .describe("AI explanations are possible causes or unverified hypotheses, never established facts."),
      }),
    )
    .max(6)
    .describe("Possible causes or explanations ordered by relevance. Empty array when not explaining a problem."),
  diagnosticSteps: z
    .array(
      z.object({
        title: z.string().trim().min(3).max(160),
        whyItMatters: z.string().trim().min(8).max(700),
        whatItTests: z.string().trim().min(5).max(500),
        safetyNote: z.string().trim().max(400).nullable(),
      }),
    )
    .max(8)
    .describe("Safe, logical diagnostic or verification steps that explain what to check and why. Use an empty array only when no step applies; the server adds a task-based fallback. No unsafe procedures."),
  recommendations: z
    .array(z.string().trim().min(5).max(500))
    .min(1)
    .max(8)
    .describe("Practical next steps the student can take in the Build Workspace."),
  safetyNotes: z
    .array(z.string().trim().min(5).max(400))
    .max(6)
    .describe("Contextual safety cautions for this task, issue, discrepancy, or test. Empty array when none are needed."),
});

export type BuildAssistantSchemaOutput = z.infer<typeof buildAssistantSchema>;
