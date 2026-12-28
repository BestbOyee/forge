import { z } from "zod";

export const simulationAnalysisSchema = z.object({
  summary: z
    .string()
    .trim()
    .min(10)
    .max(1200)
    .describe("Two or three sentences explaining what the calculated simulation result shows."),
  explanation: z
    .string()
    .trim()
    .min(20)
    .max(3000)
    .describe(
      "Student-friendly explanation that connects the actual inputs, equations, assumptions, and calculated outputs. Cite concrete values from the provided outputs only.",
    ),
  parameterInsights: z
    .array(
      z.object({
        parameter: z
          .string()
          .trim()
          .min(1)
          .max(120)
          .describe("Parameter id or label from the provided simulation parameter list."),
        explanation: z
          .string()
          .trim()
          .min(5)
          .max(800)
          .describe("How this parameter affects the calculated behavior in this run."),
      }),
    )
    .max(6)
    .describe("Insights for up to six parameters that matter in this run."),
  hypothesisSuggestion: z
    .string()
    .trim()
    .min(5)
    .max(500)
    .nullable()
    .describe("A testable hypothesis the student could record for a follow-up experiment, or null."),
  followUpExperiments: z
    .array(
      z.object({
        title: z.string().trim().min(4).max(160),
        reason: z.string().trim().min(8).max(500),
        suggestedChanges: z
          .array(
            z.object({
              parameter: z
                .string()
                .trim()
                .min(1)
                .max(120)
                .describe("Parameter id or label from the provided simulation parameter list."),
              value: z
                .union([
                  z.number().finite(),
                  z.string().trim().min(1).max(40),
                ])
                .describe("New value for the parameter. Numeric parameters need a number."),
              unit: z.string().trim().max(20),
            }),
          )
          .max(4)
          .describe("Only parameters from the provided list that differ from the current run."),
      }),
    )
    .max(4)
    .describe("Up to four concrete follow-up experiments using this same model."),
  designConsiderations: z
    .array(
      z.object({
        title: z.string().trim().min(4).max(160),
        explanation: z.string().trim().min(10).max(900),
        tradeoffs: z.array(z.string().trim().min(5).max(400)).max(5),
        subsystems: z.array(z.string().trim().min(1).max(120)).max(5),
      }),
    )
    .max(4)
    .describe("Up to four possible design considerations grounded in the calculated result."),
  safetyNotes: z
    .array(z.string().trim().min(5).max(400))
    .max(5)
    .describe("Relevant cautions, including that a model is not physical testing. Empty array when none."),
});

export type SimulationAnalysisSchemaOutput = z.infer<typeof simulationAnalysisSchema>;
