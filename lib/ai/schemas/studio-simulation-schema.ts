import { z } from "zod";

export const studioSimulationExplanationSchema = z.object({
  summary: z
    .string()
    .trim()
    .min(10)
    .max(1200)
    .describe("Two or three student-friendly sentences explaining the deterministic simulation result without changing any number."),
  calculatedResults: z
    .array(
      z.object({
        label: z.string().trim().min(1).max(160),
        statement: z
          .string()
          .trim()
          .min(4)
          .max(700)
          .describe("Plain-language explanation of one calculated result, using only the provided output values."),
      }),
    )
    .max(8),
  engineeringAssumptions: z
    .array(z.string().trim().min(4).max(600))
    .max(8),
  suggestedImprovements: z
    .array(
      z.object({
        title: z.string().trim().min(4).max(180),
        rationale: z.string().trim().min(8).max(800),
        tradeoff: z.string().trim().min(4).max(500).nullable(),
      }),
    )
    .max(5),
  requiresVerification: z
    .array(z.string().trim().min(4).max(500))
    .max(8),
  limitations: z.array(z.string().trim().min(4).max(500)).max(6),
});

export type StudioSimulationExplanationSchemaOutput = z.infer<
  typeof studioSimulationExplanationSchema
>;
