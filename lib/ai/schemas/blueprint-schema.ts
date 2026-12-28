import { z } from "zod";
import type { BlueprintDraft } from "@/types/ai";
import {
  buildPhaseSchema,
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

const shortList = (maxItems: number, maxLength = 220) =>
  z.array(z.string().trim().min(1).max(maxLength)).max(maxItems);

export const blueprintStageSchema = z.object({
  id: optionalId,
  title: z.string().trim().min(3).max(90).describe("Short stage title that starts with a verb."),
  description: z.string().trim().min(15).max(500).describe("What the student does in this stage."),
  prerequisites: shortList(8, 160).describe("Knowledge, tools, or earlier stages needed before this stage."),
  requiredComponents: shortList(15, 90).describe(
    "IDs of components from the component list that this stage uses. Use an empty array if none.",
  ),
  completionCriteria: shortList(6, 200).describe(
    "Observable checks that show this stage is complete.",
  ),
  expectedResult: z.string().trim().min(10).max(300).describe("What should work or exist when this stage ends."),
  estimatedDuration: z
    .string()
    .trim()
    .min(2)
    .max(60)
    .describe("Human-readable rough duration, for example '2-3 hours'. This is an estimate."),
  estimatedDurationHours: z
    .number()
    .min(0.5)
    .max(200)
    .nullable()
    .describe("Rough hands-on time for this stage in hours. Use null only when it cannot be estimated."),
  phase: buildPhaseSchema.describe(
    "Build phase: design, acquisition, construction, programming, integration, testing, or iteration.",
  ),
});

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
        name: z.string().trim().min(2).max(80).describe("Subsystem name."),
        purpose: z
          .string()
          .trim()
          .min(8)
          .max(240)
          .describe("Why this subsystem exists in the system."),
        description: z
          .string()
          .trim()
          .min(10)
          .max(300)
          .describe("What the subsystem contains and how it is built at a high level."),
        function: z.string().trim().min(5).max(240).describe("What the subsystem does for the whole system."),
        requiredFunctions: shortList(6).describe("Specific functions this subsystem must perform."),
        associatedComponents: shortList(12, 90).describe(
          "IDs or names of components from the component list that belong to this subsystem.",
        ),
        dependencies: z
          .array(z.string().trim().min(1).max(80))
          .max(8)
          .describe("IDs or names of other subsystems this subsystem depends on. Use an empty array if none."),
        majorChallenges: shortList(5, 240).describe(
          "The main technical challenges this subsystem is responsible for.",
        ),
        completionCriteria: shortList(5).describe(
          "Observable checks that show this subsystem works correctly.",
        ),
      }),
    )
    .min(1)
    .max(8)
    .describe("Main subsystems of the system."),
  components: z
    .array(
      z.object({
        id: optionalId,
        name: z
          .string()
          .trim()
          .min(1)
          .max(90)
          .describe("Generic component name, for example 'Ultrasonic distance sensor'."),
        category: componentCategorySchema,
        quantity: z
          .number()
          .int()
          .min(1)
          .max(200)
          .describe("Whole number of units needed. Count spares only if clearly needed."),
        purpose: z.string().trim().min(1).max(280).describe("What this component does in the system."),
        whyNeeded: z
          .string()
          .trim()
          .min(5)
          .max(280)
          .describe("Why the project needs this part, in plain language."),
        subsystem: z
          .string()
          .trim()
          .max(80)
          .describe(
            "Name or ID of the subsystem this component belongs to. Use an empty string only when it is shared by several subsystems.",
          ),
        estimatedCost: z
          .number()
          .min(0)
          .max(100000)
          .nullable()
          .describe(
            "Rough estimated price for ONE unit in US dollars, or null when you are not confident. Never present a precise retail price or current availability as fact.",
          ),
        costBasis: z
          .string()
          .trim()
          .max(200)
          .nullable()
          .describe(
            "Short basis for the rough cost estimate (for example 'typical educational module price range'). Use null when estimatedCost is null.",
          ),
        specifications: shortList(6, 180).describe(
          "Important requirement-level specifications to investigate, for example '3.3 V to 5 V logic compatible'. Use an empty array when unknown. Do not invent exact model numbers, measured data, or manufacturer claims.",
        ),
        compatibilityRequirements: shortList(6, 180).describe(
          "Things that must be checked so this component works with the rest of the system.",
        ),
        supportingComponents: shortList(6, 120).describe(
          "Other parts needed to use this component, for example 'Jumper wires' or 'Battery holder'. Use an empty array when none.",
        ),
        verificationStatus: z
          .enum(["ai-estimated", "unverified"])
          .describe("'ai-estimated' when a rough cost estimate is given; 'unverified' when data is missing or unknown."),
      }),
    )
    .min(1)
    .max(18)
    .describe("Preliminary component list. Use generic component types and never claim verified data."),
  dependencyDetails: z
    .array(
      z.object({
        subsystem: z.string().trim().min(1).max(80).describe("Subsystem that depends on another. Use an ID or name."),
        dependsOn: z.string().trim().min(1).max(80).describe("Subsystem it depends on. Use an ID or name."),
        description: z
          .string()
          .trim()
          .min(5)
          .max(240)
          .describe("What the dependency provides, for example power, sensor data, or control."),
        ifUnavailable: z
          .string()
          .trim()
          .min(10)
          .max(280)
          .describe("What stops working if the dependency is missing or incompatible."),
      }),
    )
    .max(16)
    .describe("Explain every subsystem dependency listed in subsystems[].dependencies."),
  requiredTools: shortList(20, 80).describe("Tools needed to build and test the project."),
  requiredMaterials: shortList(20, 80).describe(
    "Consumable or raw materials needed to build the project. Do not repeat components in this list.",
  ),
  requiredSoftware: shortList(10, 80).describe(
    "Software or development environments needed, for example 'Arduino IDE' or 'Python 3'. Use an empty array when none.",
  ),
  requiredSkills: shortList(12, 120).describe("Skills the student needs or will learn."),
  stages: z
    .array(blueprintStageSchema)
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
  testingObjectives: shortList(8, 220).describe(
    "What the student should test and measure to prove the design works.",
  ),
  safetyNotes: z
    .array(z.string().trim().min(5).max(240))
    .max(8)
    .describe("Safety notes for building and testing. Add supervision advice for safety-critical systems."),
  safetyStatus: safetyStatusSchema.describe(
    "'standard' for low-risk educational builds, 'supervision-advised' for safety-critical or regulated systems, 'restricted' if the request asks for weapons, harmful devices, or dangerous construction instructions.",
  ),
  assumptions: z
    .array(z.string().trim().min(5).max(240))
    .max(12)
    .describe("Key assumptions behind the blueprint."),
  unverifiedItems: z
    .array(z.string().trim().min(5).max(240))
    .max(12)
    .describe("Items that are estimated or unverified and must be checked before buying or building."),
});

/**
 * Slightly wider stage-count bounds for compact alternative blueprints. Models
 * sometimes return one extra/fewer stage for an option; the deterministic
 * normalizer still validates every stage's references and content.
 */
export const alternativeBlueprintDraftSchema = blueprintDraftSchema.extend({
  stages: z
    .array(blueprintStageSchema)
    .min(1)
    .max(14)
    .describe("Ordered development stages. Start with the simplest useful test and build up."),
});

export type BlueprintDraftSchemaOutput = z.infer<typeof blueprintDraftSchema>;
/**
 * The schema requires Phase 2 fields, while the TypeScript draft interface keeps
 * them optional so older fixtures and stored data stay valid.
 */
const _typeCheck: BlueprintDraft = {} as BlueprintDraftSchemaOutput;
void _typeCheck;
