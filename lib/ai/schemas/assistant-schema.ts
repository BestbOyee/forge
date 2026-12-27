import { z } from "zod";
import type { AssistantResponse } from "@/types/ai";

export const assistantResponseSchema = z.object({
  answer: z
    .string()
    .trim()
    .min(10)
    .max(4000)
    .describe(
      "The answer in plain text. Short paragraphs, no markdown headings, no tables, no code blocks unless essential. Match the student's experience level.",
    ),
  keyPoints: z
    .array(z.string().trim().min(1).max(220))
    .max(5)
    .describe("Up to five short takeaway points. Use an empty array when not needed."),
  followUpQuestions: z
    .array(z.string().trim().min(1).max(200))
    .max(3)
    .describe("Up to three useful next questions the student could ask. Use an empty array when none fit."),
  safetyNotes: z
    .array(z.string().trim().min(1).max(240))
    .max(3)
    .describe("Short safety cautions for this answer. Use an empty array when there are none."),
});

export type AssistantResponseSchemaOutput = z.infer<typeof assistantResponseSchema>;
const _typeCheck: AssistantResponse = {} as AssistantResponseSchemaOutput;
void _typeCheck;
