import { z } from "zod";
import type { ClarifyingQuestionsResult } from "@/types/ai";

export const clarifyingQuestionsSchema = z.object({
  needsClarification: z
    .boolean()
    .describe("True only when missing essential information stops FORGE from designing a useful plan."),
  summary: z
    .string()
    .trim()
    .min(10)
    .max(400)
    .describe(
      "One or two plain sentences about how well the idea is defined, and what (if anything) is missing. Do not repeat the student's whole idea.",
    ),
  questions: z
    .array(
      z.object({
        id: z
          .string()
          .trim()
          .min(1)
          .max(32)
          .describe("Short lowercase kebab-case id, for example 'autonomy-mode'."),
        question: z
          .string()
          .trim()
          .min(5)
          .max(240)
          .describe("A short, specific question the student can answer in a sentence or two."),
        whyItMatters: z
          .string()
          .trim()
          .min(5)
          .max(240)
          .describe("Why this answer changes the engineering plan. Use plain language."),
        required: z
          .boolean()
          .describe("True only if FORGE truly needs this answer before designing. Optional questions can be skipped."),
        hint: z
          .string()
          .trim()
          .max(180)
          .describe("A short hint or example answer. Use an empty string when no hint is useful."),
      }),
    )
    .max(4)
    .describe("At most three or four targeted questions. Use an empty array when needsClarification is false."),
});

export type ClarifyingQuestionsSchemaOutput = z.infer<typeof clarifyingQuestionsSchema>;
const _typeCheck: ClarifyingQuestionsResult = {} as ClarifyingQuestionsSchemaOutput;
void _typeCheck;
