import { z } from "zod";
import type { EngineeringAnalysis } from "@/types/engineering";
import {
  disciplineSchema,
  requirementSourceSchema,
} from "@/lib/validation/primitives";

const shortList = (maxItems: number, maxLength = 240) =>
  z.array(z.string().trim().min(1).max(maxLength)).max(maxItems);

const optionalId = z
  .string()
  .trim()
  .min(1)
  .max(48)
  .describe("Short lowercase kebab-case identifier.");

export const engineeringAnalysisSchema = z.object({
  requirements: z.object({
    problemStatement: z
      .string()
      .trim()
      .min(15)
      .max(700)
      .describe("The primary engineering problem the project addresses, as a problem statement rather than a product description."),
    objective: z
      .string()
      .trim()
      .min(10)
      .max(400)
      .describe("The intended engineering objective. Keep it aligned with the interpretation."),
    expectedCapabilities: shortList(8).describe(
      "Concrete capabilities the finished project should have, for example 'stops before a wall'. Avoid vague claims.",
    ),
    operatingEnvironment: z
      .string()
      .trim()
      .min(5)
      .max(400)
      .describe("Where and how the finished project will operate: surface, indoor/outdoor, lighting, users, and so on. State assumptions in the items list."),
    performanceRequirements: shortList(8).describe(
      "Important performance requirements (range, speed, accuracy, runtime, payload, and similar). Only give numbers the student provided; otherwise phrase as a requirement to determine, not a fact.",
    ),
    knownConstraints: shortList(8).describe(
      "Limits the student stated or that follow directly from their context: budget, time, tools, materials, experience, team size, safety.",
    ),
    technicalUncertainties: shortList(8).describe(
      "The major technical unknowns that could change the design.",
    ),
    items: z
      .array(
        z.object({
          id: optionalId,
          text: z
            .string()
            .trim()
            .min(5)
            .max(260)
            .describe("One requirement, capability, constraint, or unknown stated clearly."),
          source: requirementSourceSchema.describe(
            "'student' when the student stated it or it follows directly from their provided constraints; 'assumption' when it is a reasonable but unconfirmed working assumption; 'needs-clarification' when it is unknown and still needs a decision.",
          ),
        }),
      )
      .min(3)
      .max(18)
      .describe(
        "Mixed list covering the key requirements. Label assumptions and unknowns honestly. Never present an assumption as a student-provided fact.",
      ),
  }),
  disciplines: z
    .array(
      z.object({
        discipline: disciplineSchema.describe("One of the four supported FORGE engineering disciplines."),
        role: z
          .string()
          .trim()
          .min(3)
          .max(160)
          .describe("The role this discipline plays in the project, for example 'Chassis and wheel mounting'."),
        whyRelevant: z
          .string()
          .trim()
          .min(10)
          .max(360)
          .describe("Why this project needs this discipline, with a concrete engineering reason."),
      }),
    )
    .min(1)
    .max(5)
    .describe(
      "Every engineering discipline involved. Always include the student's primary discipline and add other disciplines that are genuinely needed.",
    ),
  challenges: z
    .array(
      z.object({
        id: optionalId,
        title: z.string().trim().min(3).max(100).describe("Short name for the challenge, for example 'Reliable obstacle detection'."),
        description: z
          .string()
          .trim()
          .min(15)
          .max(360)
          .describe("What the challenge involves, in concrete technical terms. Avoid vague statements such as 'electronics may be difficult'."),
        whyItMatters: z
          .string()
          .trim()
          .min(10)
          .max(300)
          .describe("Why the challenge matters for the project's objective."),
        subsystem: z
          .string()
          .trim()
          .min(2)
          .max(80)
          .describe("The subsystem responsible for handling the challenge. Use a subsystem name from the interpretation."),
        whatToLearn: shortList(5, 160).describe("The concepts or skills the student needs to learn for this challenge."),
        approaches: shortList(5, 220).describe("Potential concrete approaches or strategies to solve it."),
      }),
    )
    .min(2)
    .max(8)
    .describe("The major technical challenges of the project."),
  assumptions: shortList(8).describe(
    "Key working assumptions used in this analysis. Use an empty array when there are none.",
  ),
  missingInformation: shortList(8, 220).describe(
    "Information that is still missing and would improve or change the design. Use an empty array when the idea is clear enough.",
  ),
});

export type EngineeringAnalysisSchemaOutput = z.infer<typeof engineeringAnalysisSchema>;
const _typeCheck: EngineeringAnalysis = {} as EngineeringAnalysisSchemaOutput;
void _typeCheck;
