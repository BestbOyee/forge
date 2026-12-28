import { z } from "zod";
import type { TroubleshootingSuggestionResponse } from "@/types/ai";

export const troubleshootingResponseSchema = z.object({
  summary: z
    .string()
    .trim()
    .min(10)
    .max(1200)
    .describe("One or two sentences summarizing the plausible explanations and what to check first."),
  hypotheses: z
    .array(
      z.object({
        title: z.string().trim().min(3).max(180).describe("Short name for the hypothesis."),
        explanation: z
          .string()
          .trim()
          .min(10)
          .max(900)
          .describe("Plain-language explanation of how this could cause the described problem."),
        certainty: z
          .enum(["confirmed", "plausible", "unverified"])
          .describe(
            "AI hypotheses are never confirmed. Use plausible (supported by the provided project data) or unverified (a guess needing measurement or documentation). Anything marked confirmed is downgraded deterministically.",
          ),
        rationale: z
          .string()
          .trim()
          .min(5)
          .max(600)
          .describe("Which provided project facts support this hypothesis."),
        safetyNote: z
          .string()
          .trim()
          .max(400)
          .nullable()
          .describe("A safety caution for checking this hypothesis, or null when none is needed."),
      }),
    )
    .min(1)
    .max(5)
    .describe("One to five plausible hypotheses ordered from most to least supported by evidence."),
  diagnosticQuestions: z
    .array(z.string().trim().min(8).max(400))
    .max(5)
    .describe("Additional questions whose answers would separate the hypotheses."),
  diagnosticSteps: z
    .array(z.string().trim().min(8).max(500))
    .max(5)
    .describe(
      "Safe diagnostic steps that explain what to observe. Never include dangerous, mains, bypass, short-circuit, or battery-opening instructions.",
    ),
  safetyNotes: z
    .array(z.string().trim().min(5).max(400))
    .max(5)
    .describe("Safety cautions for this diagnosis. Use an empty array when none are needed."),
});

export type TroubleshootingResponseSchemaOutput = z.infer<typeof troubleshootingResponseSchema>;
const _typeCheck: TroubleshootingSuggestionResponse = {
  summary: "",
  hypotheses: [],
  diagnosticQuestions: [],
  diagnosticSteps: [],
  safetyNotes: [],
};
void _typeCheck;
