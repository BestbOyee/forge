import { z } from "zod";
import type { AlternativesDraft } from "@/types/ai";
import { alternativeBlueprintDraftSchema } from "@/lib/ai/schemas/blueprint-schema";

const shortList = (maxItems: number, maxLength = 220) =>
  z.array(z.string().trim().min(1).max(maxLength)).max(maxItems);

const alternativeDraftSchema = z.object({
  id: z
    .string()
    .trim()
    .min(1)
    .max(40)
    .describe("Short lowercase kebab-case id, for example 'simplified-navigation'."),
  name: z.string().trim().min(3).max(90).describe("Short descriptive name for this option."),
  summary: z
    .string()
    .trim()
    .min(15)
    .max(360)
    .describe("Two plain sentences describing what this option is and who it fits."),
  changes: shortList(6).describe("What changes compared with the original design."),
  remainsSame: shortList(6).describe("What stays the same, especially the core engineering purpose."),
  capabilitiesLost: shortList(6).describe(
    "Original capabilities that this option reduces or removes. Be honest. Use an empty array only when nothing meaningful is lost.",
  ),
  capabilitiesPreserved: shortList(6).describe(
    "Original capabilities or engineering learning goals that this option keeps.",
  ),
  fitsConstraintsBecause: shortList(6).describe(
    "Why this option better fits the student's specific constraints (budget, time, skills, tools, materials).",
  ),
  newComponents: shortList(10, 90).describe("New component names introduced by this option. Use an empty array when none."),
  newSkills: shortList(8, 120).describe("New skills the student would need for this option. Use an empty array when none."),
  evolutionPath: z
    .string()
    .trim()
    .min(15)
    .max(420)
    .describe("How the student could later evolve this option toward the original ambitious idea."),
  blueprint: alternativeBlueprintDraftSchema.describe(
    "A complete, compact preliminary blueprint for THIS alternative, following all blueprint rules. Keep it lean: 2 to 5 subsystems, 3 to 8 components, and 3 to 6 stages. Use generic component names; mark costs and specifications as rough or unverified; never invent verified data. Its safetyStatus must match the project's safety context.",
  ),
});

export const alternativesDraftSchema = z.object({
  alternatives: z
    .array(alternativeDraftSchema)
    .min(1)
    .max(4)
    .describe(
      "Two or three genuinely distinct alternatives that preserve the original engineering objective as much as possible. Do not replace the idea with an unrelated project.",
    ),
});

export type AlternativesDraftSchemaOutput = z.infer<typeof alternativesDraftSchema>;
const _typeCheck: AlternativesDraft = {} as AlternativesDraftSchemaOutput;
void _typeCheck;
