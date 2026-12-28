import { z } from "zod";
import type { BlueprintGuidanceResponse } from "@/types/ai";

export const blueprintGuidanceSchema = z.object({
  taskGuidance: z
    .array(
      z.object({
        taskId: z
          .string()
          .trim()
          .min(1)
          .max(160)
          .describe("The exact task id from the provided build task list."),
        summary: z
          .string()
          .trim()
          .min(10)
          .max(600)
          .describe("A short explanation of the task in the student's own terms."),
        whyItMatters: z
          .string()
          .trim()
          .min(10)
          .max(700)
          .describe("Why this task matters for this specific project."),
        procedure: z
          .array(z.string().trim().min(8).max(500))
          .min(1)
          .max(10)
          .describe(
            "A clear step-by-step procedure based only on the provided task and component context. Never invent pin numbers, wiring, or limits.",
          ),
        verificationSteps: z
          .array(z.string().trim().min(5).max(400))
          .max(8)
          .describe("How to confirm the task result against the existing completion criteria."),
        commonProblems: z
          .array(z.string().trim().min(5).max(400))
          .max(8)
          .describe("Likely problems and safe diagnostic checks grounded in the provided context."),
        safetyNotes: z
          .array(z.string().trim().min(5).max(400))
          .max(6)
          .describe("Safety cautions for this task. Never remove or weaken the provided safety considerations."),
      }),
    )
    .min(1)
    .max(8)
    .describe("Guidance for every provided task, using the exact task ids."),
  notes: z
    .array(z.string().trim().min(1).max(400))
    .max(5)
    .describe("Optional short notes about missing information or assumptions. Use an empty array when none."),
});

export type BlueprintGuidanceSchemaOutput = z.infer<typeof blueprintGuidanceSchema>;
const _typeCheck: BlueprintGuidanceResponse = {} as BlueprintGuidanceSchemaOutput;
void _typeCheck;
