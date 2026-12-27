import { z } from "zod";
import type { IdeaInterpretation } from "@/types/ai";
import {
  complexitySchema,
  disciplineSchema,
  safetyStatusSchema,
} from "@/lib/validation/primitives";

const shortList = (maxItems: number, maxLength = 240) =>
  z.array(z.string().trim().min(1).max(maxLength)).max(maxItems);

export const ideaInterpretationSchema = z.object({
  title: z
    .string()
    .trim()
    .min(3)
    .max(90)
    .describe("Short, specific engineering project title. No hype or slogan."),
  summary: z
    .string()
    .trim()
    .min(20)
    .max(900)
    .describe(
      "Two to four plain-language sentences that summarize the student's idea as stated. Keep the student's original intention.",
    ),
  primaryObjective: z
    .string()
    .trim()
    .min(10)
    .max(400)
    .describe(
      "One clear, testable engineering objective for the project. It must describe what the student will build and how success can be observed.",
    ),
  discipline: disciplineSchema.describe(
    "The engineering discipline that best fits the idea. Use the student's selected discipline unless the idea clearly belongs to another of the four.",
  ),
  proposedSystem: z
    .string()
    .trim()
    .min(1)
    .max(900)
    .describe(
      "A block-level description of the proposed system: what goes in, what happens, and what comes out. No step-by-step build instructions. When safetyAssessment.status is 'restricted', briefly state that the system is not described.",
    ),
  mainSubsystems: z
    .array(
      z.object({
        name: z.string().trim().min(2).max(80).describe("Subsystem name."),
        description: z.string().trim().min(10).max(280).describe("What the subsystem is and what it contains."),
        function: z.string().trim().min(5).max(240).describe("What the subsystem does for the whole system."),
      }),
    )
    .max(8)
    .describe(
      "The main subsystems of the proposed system. Include at least 2 subsystems unless safetyAssessment.status is 'restricted', in which case use an empty array.",
    ),
  initialTechnicalChallenges: shortList(6).describe(
    "The main technical challenges the student will face. Be specific.",
  ),
  requiredInformation: shortList(6).describe(
    "Information the student still needs before or during the build.",
  ),
  safetyConsiderations: shortList(6).describe(
    "Safety considerations for this project. Use an empty array only when there are no meaningful hazards.",
  ),
  preliminaryComplexity: complexitySchema.describe(
    "Preliminary difficulty for a student at the stated experience level.",
  ),
  realism: z.object({
    assessment: z
      .enum(["realistic", "challenging", "unrealistic"])
      .describe("Whether the idea is realistic with the stated constraints."),
    explanation: z
      .string()
      .trim()
      .min(20)
      .max(600)
      .describe("Why the idea is realistic, challenging, or unrealistic. Be honest and constructive."),
    suggestedModifications: shortList(5).describe(
      "Ways to make the idea more achievable without replacing it with an unrelated project. Use an empty array when none are needed.",
    ),
  }),
  safetyAssessment: z.object({
    status: safetyStatusSchema.describe(
      "'standard' for low-risk educational builds. 'supervision-advised' for safety-critical or regulated systems that need qualified supervision and established standards. 'restricted' for weapons, harmful devices, or dangerous construction instructions that FORGE cannot support.",
    ),
    guidance: z
      .string()
      .trim()
      .min(10)
      .max(500)
      .describe("Short safety guidance for the student. For restricted ideas, explain what is not supported."),
  }),
});

/** Compile-time check that the schema and the domain interface stay aligned. */
export type IdeaInterpretationSchemaOutput = z.infer<typeof ideaInterpretationSchema>;
const _typeCheck: IdeaInterpretation = {} as IdeaInterpretationSchemaOutput;
void _typeCheck;
