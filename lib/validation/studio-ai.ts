import { z } from "zod";
import { ENGINEERING_DISCIPLINES } from "@/types/engineering";
import { STUDIO_CONNECTION_TYPES } from "@/types/studio";
import { STUDIO_AI_TOOL_NAMES } from "@/types/studio-ai";

const text = (max: number) => z.string().trim().max(max);
const finiteNumber = z.number().finite();
const vectorSchema = z.object({
  x: finiteNumber.min(-1_000_000).max(1_000_000),
  y: finiteNumber.min(-1_000_000).max(1_000_000),
  z: finiteNumber.min(-1_000_000).max(1_000_000),
});
const positiveScale = finiteNumber.min(0.01).max(1000);
const connectionTypeSchema = z.enum(STUDIO_CONNECTION_TYPES);
const configurationSchema = z.record(
  z.string().trim().min(1).max(80),
  z.union([z.string().max(500), finiteNumber, z.boolean()]),
);

const specRowSchema = z.object({
  label: text(200),
  value: text(400),
});

const connectionSchema = z.object({
  id: text(160),
  sourceInstanceId: text(160),
  sourcePointId: text(240),
  targetInstanceId: text(160),
  targetPointId: text(240),
  connectionType: connectionTypeSchema,
  createdAt: text(60).optional(),
});

const groupSchema = z.object({
  id: text(120),
  name: text(120),
  instanceIds: z.array(text(160)).max(200),
});

const componentContextSchema = z.object({
  instanceId: text(160),
  catalogComponentId: text(200),
  name: text(200),
  manufacturer: text(200).nullable(),
  model: text(200).nullable(),
  category: text(120),
  categoryLabel: text(200),
  subcategory: text(120).nullable(),
  group: text(120).nullable(),
  dimensions: z.object({
    label: text(300),
    source: text(40),
    boxCm: z.object({ x: finiteNumber, y: finiteNumber, z: finiteNumber }),
    geometryConfidence: text(40),
  }),
  massG: finiteNumber.nullable(),
  priceUsd: finiteNumber.nullable(),
  verificationStatus: text(40),
  specifications: z.array(specRowSchema).max(20),
  electricalSpecifications: z.array(specRowSchema).max(20),
  mechanicalSpecifications: z.array(specRowSchema).max(20),
  connectionTypes: z.array(connectionTypeSchema).max(20),
  position: vectorSchema,
  rotation: vectorSchema,
  scale: positiveScale,
  configuration: configurationSchema.optional(),
  connectedComponents: z
    .array(
      z.object({
        instanceId: text(160),
        name: text(200),
        connectionId: text(160),
        connectionType: connectionTypeSchema,
      }),
    )
    .max(40),
  connectionPoints: z
    .array(
      z.object({
        connectionId: text(160),
        sourcePointId: text(240),
        targetPointId: text(240),
        connectionType: connectionTypeSchema,
      }),
    )
    .max(40),
});

export const studioAiDesignContextSchema = z.object({
  design: z.object({
    designId: text(160),
    projectId: text(160),
    name: text(200),
    description: text(2000),
    discipline: z.enum(ENGINEERING_DISCIPLINES),
    revision: finiteNumber.int().min(0).max(100_000),
    updatedAt: text(60),
    objectives: z.array(text(800)).max(20),
    constraints: z.object({
      budgetUsd: finiteNumber.min(0).max(100_000_000).nullable(),
      availableTools: z.array(text(160)).max(60),
      availableMaterials: z.array(text(160)).max(60),
      desiredOutcome: text(1000),
    }),
  }),
  components: z.array(componentContextSchema).max(120),
  connections: z.array(connectionSchema).max(200),
  groups: z.array(groupSchema).max(60),
  assembly: z.object({
    componentCount: finiteNumber.int().min(0).max(100_000),
    truncated: z.boolean(),
    knownMassG: finiteNumber.min(0).max(1_000_000_000),
    unknownMassCount: finiteNumber.int().min(0).max(100_000),
    knownCostUsd: finiteNumber.min(0).max(1_000_000_000),
    unknownCostCount: finiteNumber.int().min(0).max(100_000),
    dimensionsCm: z.object({ x: finiteNumber, y: finiteNumber, z: finiteNumber }).nullable(),
    relationships: z
      .array(
        z.object({
          connectionId: text(160),
          sourceInstanceId: text(160),
          targetInstanceId: text(160),
          connectionType: connectionTypeSchema,
        }),
      )
      .max(200),
    connectionGraph: z
      .array(
        z.object({
          instanceId: text(160),
          connections: z
            .array(
              z.object({
                connectionId: text(160),
                withInstanceId: text(160),
                connectionType: text(60),
              }),
            )
            .max(40),
        }),
      )
      .max(120),
    unconnectedInstanceIds: z.array(text(160)).max(120),
    compatibilityWarnings: z
      .array(
        z.object({
          status: text(30),
          title: text(300),
          explanation: text(1200),
          suggestedAction: text(800),
          affectedInstanceIds: z.array(text(160)).max(40),
        }),
      )
      .max(40),
    unresolvedRequirements: z.array(text(500)).max(40),
  }),
  engineering: z.object({
    analysisStatus: text(30),
    checkCounts: z.object({
      pass: finiteNumber.int().min(0).max(100_000),
      warning: finiteNumber.int().min(0).max(100_000),
      fail: finiteNumber.int().min(0).max(100_000),
      unknown: finiteNumber.int().min(0).max(100_000),
      total: finiteNumber.int().min(0).max(100_000),
    }),
    activeWarnings: z
      .array(
        z.object({
          status: text(30),
          category: text(40),
          title: text(300),
          explanation: text(1200),
          suggestedAction: text(800),
          affectedInstanceIds: z.array(text(160)).max(40),
        }),
      )
      .max(40),
    missingSpecifications: z
      .array(
        z.object({
          componentName: text(200),
          missing: z.array(text(160)).max(30),
        }),
      )
      .max(40),
    simulationRuns: z
      .array(
        z.object({
          id: text(160),
          simulationType: text(40),
          designRevision: finiteNumber.int().min(0).max(100_000),
          outdated: z.boolean(),
          status: text(40),
          scenarioName: text(200).nullable(),
          createdAt: text(60),
          keyOutputs: z
            .array(
              z.object({
                label: text(200),
                value: z.union([finiteNumber, text(200), z.null()]),
                unit: text(40),
                source: text(40),
              }),
            )
            .max(20),
          warnings: z.array(text(600)).max(20),
          missingInputs: z.array(text(600)).max(20),
        }),
      )
      .max(40),
  }),
});

export const studioAiProjectContextSchema = z.object({
  projectId: text(160),
  title: text(200),
  description: text(4000),
  originalIdea: text(4000),
  objective: text(1000),
  discipline: z.enum(ENGINEERING_DISCIPLINES),
  experienceLevel: text(40),
  budgetUsd: finiteNumber.min(0).max(100_000_000).nullable(),
  desiredOutcome: text(1000),
  availableTools: z.array(text(160)).max(60),
  availableMaterials: z.array(text(160)).max(60),
  availableTimeHours: finiteNumber.min(0).max(100_000).nullable(),
});

export const studioAiActiveProposalSchema = z
  .object({
    proposalId: text(160),
    title: text(200),
    description: text(1400),
    mode: z.enum(["replace", "modify"]),
    baseRevision: finiteNumber.int().min(0).max(100_000),
    components: z
      .array(
        z.object({
          instanceId: text(160),
          catalogComponentId: text(200),
          name: text(200),
          position: vectorSchema,
        }),
      )
      .max(80),
    operations: z
      .array(
        z.object({
          id: text(40),
          type: text(60),
          summary: text(240),
        }),
      )
      .max(60),
  })
  .nullable();

export const studioAiRequestSchema = z.object({
  message: z
    .string()
    .trim()
    .min(2, "Type a message with at least 2 characters.")
    .max(4000, "Keep your message under 4000 characters."),
  history: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        content: text(6000),
      }),
    )
    .max(20)
    .optional()
    .default([]),
  designContext: studioAiDesignContextSchema,
  projectContext: studioAiProjectContextSchema,
  activeProposal: studioAiActiveProposalSchema.optional().default(null),
  availableTools: z.array(z.enum(STUDIO_AI_TOOL_NAMES)).max(12).optional(),
});

export type StudioAiRequestBody = z.infer<typeof studioAiRequestSchema>;
export type StudioAiDesignContextBody = z.infer<typeof studioAiDesignContextSchema>;
