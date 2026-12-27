import { z } from "zod";
import type { BlueprintDraft } from "@/types/ai";
import {
  complexitySchema,
  componentCategorySchema,
  riskSeveritySchema,
  safetyStatusSchema,
} from "@/lib/validation/primitives";

const optionalId = z
  .string()
  .trim()
  .min(1)
  .max(48)
  .describe("Short lowercase kebab-case identifier, for example 'comp-arduino-uno'.");

export const blueprintDraftSchema = z.object({
  objective: z
    .string()
    .trim()
    .min(10)
    .max(400)
    .describe("The engineering objective of the blueprint. Stay aligned with the reviewed objective."),
  systemOverview: z
    .string()
    .trim()
    .min(20)
    .max(1200)
    .describe("How the complete system works at a block level, including how subsystems interact."),
  subsystems: z
    .array(
      z.object({
        id: optionalId,
        name: z.string().trim().min(2).max(80),
        description: z.string().trim().min(10).max(300),
        function: z.string().trim().min(5).max(240),
        dependencies: z
          .array(z.string().trim().min(1).max(80))
          .max(8)
          .describe("IDs of other subsystems this subsystem depends on. Use an empty array if none."),
      }),
    )
    .min(1)
    .max(8)
    .describe("Main subsystems of the system."),
  components: z
    .array(
      z.object({
        id: optionalId,
        name: z.string().trim().min(1).max(90).describe("Generic component name, for example 'Ultrasonic distance sensor'."),
        category: componentCategorySchema,
        quantity: z
          .number()
          .int()
          .min(1)
          .max(200)
          .describe("Whole number of units needed. Count spares only if clearly needed."),
        purpose: z.string().trim().min(1).max(280).describe("Why the project needs this component."),
        estimatedCost: z
          .number()
          .min(0)
          .max(100000)
          .nullable()
          .describe(
            "Rough estimated price for ONE unit in US dollars. Use a round, approximate number. Use null when you are not confident. Never present a precise retail price as fact.",
          ),
        specifications: z
          .array(z.string().trim().min(1).max(180))
          .max(6)
          .describe(
            "Generic requirement-level specifications, for example '3.3 V to 5 V logic compatible'. Do not invent exact model numbers or measured data.",
          ),
        compatibilityRequirements: z
          .array(z.string().trim().min(1).max(180))
          .max(6)
          .describe("Things that must be checked so this component works with the rest of the system."),
        verificationStatus: z
          .enum(["ai-estimated", "unverified"])
          .describe("'ai-estimated' when a rough estimate is given; 'unverified' when data is missing or unknown."),
      }),
    )
    .min(1)
    .max(30)
    .describe("Preliminary component list. Use generic component types."),
  requiredTools: z
    .array(z.string().trim().min(1).max(80))
    .max(20)
    .describe("Tools needed to build and test the project, for example 'Multimeter'."),
  requiredMaterials: z
    .array(z.string().trim().min(1).max(80))
    .max(20)
    .describe(
      "Consumable or raw materials needed to build the project, for example 'Electrical tape' or 'Cardboard sheet'. Do not repeat components.",
    ),
  requiredSkills: z
    .array(z.string().trim().min(1).max(120))
    .max(15)
    .describe("Skills the student needs or will learn, for example 'Reading a wiring diagram'."),
  stages: z
    .array(
      z.object({
        id: optionalId,
        title: z.string().trim().min(3).max(90).describe("Short stage title that starts with a verb."),
        description: z.string().trim().min(15).max(500).describe("What the student does in this stage."),
        prerequisites: z
          .array(z.string().trim().min(1).max(160))
          .max(8)
          .describe("Knowledge, tools, or earlier stages needed before starting this stage."),
        requiredComponents: z
          .array(z.string().trim().min(1).max(90))
          .max(15)
          .describe("IDs of components from the component list that this stage uses. Use an empty array if none."),
        completionCriteria: z
          .array(z.string().trim().min(1).max(200))
          .max(6)
          .describe("Observable checks that show this stage is complete."),
        expectedResult: z
          .string()
          .trim()
          .min(10)
          .max(300)
          .describe("What should work or exist when this stage is finished."),
        estimatedDuration: z
          .string()
          .trim()
          .min(2)
          .max(60)
          .describe("Human-readable rough duration, for example '2-3 hours' or '1 week of short sessions'."),
        estimatedDurationHours: z
          .number()
          .min(0.5)
          .max(200)
          .nullable()
          .describe("Rough hands-on time for this stage in hours. Use null only when it cannot be estimated."),
      }),
    )
    .min(2)
    .max(10)
    .describe("Ordered development stages. Start with the simplest useful test and build up."),
  estimatedDifficulty: complexitySchema.describe("Estimated difficulty for the student's experience level."),
  technicalRisks: z
    .array(
      z.object({
        title: z.string().trim().min(2).max(100),
        description: z.string().trim().min(10).max(300),
        severity: riskSeveritySchema,
        mitigation: z.string().trim().min(5).max(300).describe("A practical way to reduce this risk."),
      }),
    )
    .max(8)
    .describe("Main technical risks."),
  testingObjectives: z
    .array(z.string().trim().min(5).max(220))
    .min(1)
    .max(8)
    .describe("What the student should test and measure to prove the design works."),
  safetyNotes: z
    .array(z.string().trim().min(5).max(240))
    .max(8)
    .describe("Safety notes for building and testing. Add supervision advice for safety-critical systems."),
  safetyStatus: safetyStatusSchema.describe(
    "'standard' for low-risk educational builds, 'supervision-advised' for safety-critical or regulated systems, 'restricted' if the request asks for weapons, harmful devices, or dangerous construction instructions.",
  ),
  assumptions: z
    .array(z.string().trim().min(5).max(240))
    .max(10)
    .describe("Key assumptions behind the blueprint."),
  unverifiedItems: z
    .array(z.string().trim().min(5).max(240))
    .max(10)
    .describe("Items that are estimated or unverified and must be checked before buying or building."),
});

export type BlueprintDraftSchemaOutput = z.infer<typeof blueprintDraftSchema>;
const _typeCheck: BlueprintDraft = {} as BlueprintDraftSchemaOutput;
void _typeCheck;
