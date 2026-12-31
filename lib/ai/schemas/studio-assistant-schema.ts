import { z } from "zod";
import { ENGINEERING_DISCIPLINES } from "@/types/engineering";
import { STUDIO_AI_OPERATION_TYPES, STUDIO_AI_TRUST_LEVELS } from "@/types/studio-ai";

const vectorSchema = z.object({
  x: z.number().describe("Centimeters along Studio X (right)."),
  y: z.number().describe("Centimeters along Studio Y (up)."),
  z: z.number().describe("Centimeters along Studio Z (toward the viewer)."),
});

const rotationSchema = z.object({
  x: z.number().describe("Rotation around X in degrees."),
  y: z.number().describe("Rotation around Y in degrees."),
  z: z.number().describe("Rotation around Z in degrees."),
});

const configurationEntrySchema = z.object({
  key: z.string().trim().min(1).max(80).describe("Supported component property key."),
  value: z
    .string()
    .max(500)
    .describe("Property value as text. Numeric text and true/false are converted during validation."),
});

const draftComponentSchema = z.object({
  instanceId: z
    .string()
    .trim()
    .min(1)
    .max(80)
    .describe("Stable instance id unique inside this proposal, for example 'motor-left'."),
  catalogComponentId: z
    .string()
    .trim()
    .min(1)
    .max(200)
    .describe("Exact id of an existing FORGE catalog component. Never invent catalog ids."),
  position: vectorSchema.describe("Placement in centimeters within ±10000 cm."),
  rotation: rotationSchema.describe("Euler rotation in degrees."),
  scale: z.number().describe("Uniform scale between 0.1 and 50. Use 1 when unsure."),
  configuration: z
    .array(configurationEntrySchema)
    .describe("Optional component configuration entries. Use an empty array when none."),
});

const draftConnectionSchema = z.object({
  sourceInstanceId: z.string().trim().max(80).describe("Instance id of the connection source."),
  targetInstanceId: z.string().trim().max(80).describe("Instance id of the connection target."),
  connectionType: z
    .string()
    .trim()
    .max(60)
    .describe(
      "One of: mechanical-mount, shaft-coupling, structural-join, electrical-power, electrical-signal, general-attachment.",
    ),
  sourcePointId: z.string().trim().max(240).describe("Optional known source connection point id. Use an empty string to let FORGE resolve it."),
  targetPointId: z.string().trim().max(240).describe("Optional known target connection point id. Use an empty string to let FORGE resolve it."),
});

const draftGroupSchema = z.object({
  groupId: z.string().trim().max(80).describe("Optional group id. Use an empty string to generate one."),
  name: z.string().trim().min(1).max(120).describe("Short assembly group name."),
  instanceIds: z.array(z.string().trim().min(1).max(80)).describe("Member instance ids."),
});

const draftOperationSchema = z.object({
  type: z.enum(STUDIO_AI_OPERATION_TYPES).describe("Operation type."),
  summary: z.string().trim().max(240).describe("One short sentence explaining this change."),
  instanceId: z
    .string()
    .trim()
    .max(80)
    .describe("Target instance id for add/remove/replace/move/rotate/modify operations. Empty for other types."),
  catalogComponentId: z
    .string()
    .trim()
    .max(200)
    .describe("Existing catalog id for add-component or replace-component. Empty for other types."),
  position: vectorSchema.describe("New position in centimeters for add-component or move-component. Use zeros for other types."),
  rotation: rotationSchema.describe("Rotation in degrees for add-component, move-component or rotate-component. Use zeros for other types."),
  scale: z.number().describe("Uniform scale for add-component or modify-properties. Use 1 when unchanged."),
  configuration: z
    .array(configurationEntrySchema)
    .describe("Property entries for add-component or modify-properties. Use an empty array when none."),
  sourceInstanceId: z.string().trim().max(80).describe("Source instance id for create-connection. Empty for other types."),
  targetInstanceId: z.string().trim().max(80).describe("Target instance id for create-connection. Empty for other types."),
  sourcePointId: z.string().trim().max(240).describe("Optional source point id for create-connection. Empty to auto-resolve."),
  targetPointId: z.string().trim().max(240).describe("Optional target point id for create-connection. Empty to auto-resolve."),
  connectionType: z
    .string()
    .trim()
    .max(60)
    .describe("Connection type for create-connection: mechanical-mount, shaft-coupling, structural-join, electrical-power, electrical-signal, or general-attachment. Empty for other types."),
  connectionId: z.string().trim().max(160).describe("Existing connection id for remove-connection. Empty for other types."),
  groupId: z.string().trim().max(80).describe("Group id for group-components or ungroup-components. Empty when unused."),
  groupName: z.string().trim().max(120).describe("Group name for group-components or ungroup-components. Empty when unused."),
  instanceIds: z
    .array(z.string().trim().min(1).max(80))
    .describe("Member instance ids for group-components. Use an empty array for other types."),
});

const proposalSchema = z.object({
  mode: z
    .enum(["none", "replace", "modify"])
    .describe("Use 'replace' when generating a complete new assembly, 'modify' when changing the existing assembly with operations, and 'none' when the reply has no design proposal."),
  title: z.string().trim().max(120).describe("Short proposal title. Empty when mode is none."),
  description: z.string().trim().max(1200).describe("Concise description of the proposed design or modification. Empty when mode is none."),
  rationale: z.string().trim().max(2000).describe("Engineering rationale and tradeoffs grounded in catalog data and deterministic calculations."),
  discipline: z.enum(ENGINEERING_DISCIPLINES).describe("Primary engineering discipline."),
  assumptions: z.array(z.string().trim().max(500)).describe("Explicit engineering assumptions made by this proposal."),
  unresolvedRequirements: z.array(z.string().trim().max(500)).describe("Requirements that still need information or verification."),
  warnings: z.array(z.string().trim().max(500)).describe("Known compatibility or engineering warnings."),
  components: z
    .array(draftComponentSchema)
    .describe("Complete component list for mode 'replace'. Use an empty array for 'modify' or 'none'."),
  connections: z
    .array(draftConnectionSchema)
    .describe("Proposed connections for mode 'replace'. Use an empty array for 'modify' or 'none'."),
  groups: z
    .array(draftGroupSchema)
    .describe("Logical assembly groups for mode 'replace'. Use an empty array for 'modify' or 'none'."),
  operations: z
    .array(draftOperationSchema)
    .describe("Ordered operations for mode 'modify'. Use an empty array for 'replace' or 'none'."),
});

export const studioProposalDraftSchema = proposalSchema;

export const studioAssistantResponseSchema = z.object({
  reply: z
    .string()
    .trim()
    .min(10)
    .max(3200)
    .describe("Student-friendly answer grounded in the provided design context and tool results. Reference components by their exact instance ids."),
  claims: z
    .array(
      z.object({
        statement: z.string().trim().min(4).max(500).describe("One factual statement made in the reply."),
        level: z
          .enum(STUDIO_AI_TRUST_LEVELS)
          .describe("VERIFIED: supported by catalog data or validated data. CALCULATED: produced by FORGE deterministic tools. ESTIMATED: based on explicit assumptions. ASSUMED: unconfirmed input. UNKNOWN: information unavailable."),
        basis: z.string().trim().min(3).max(400).describe("Short basis for the trust level, such as a tool name or catalog field."),
      }),
    )
    .describe("Trust classification for the important statements in the reply."),
  referencedInstanceIds: z
    .array(z.string().trim().min(1).max(80))
    .describe("Exact instance ids of design or proposal components mentioned in the reply. Use an empty array when none."),
  clarifyingQuestions: z
    .array(z.string().trim().min(4).max(300))
    .describe("Questions needed to continue when key requirements are missing. Use an empty array when not needed."),
  proposal: proposalSchema.describe("Structured design proposal, or mode 'none' when no design change is proposed."),
});

export type StudioAssistantResponseDraft = z.infer<typeof studioAssistantResponseSchema>;
