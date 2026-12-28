import { z } from "zod";
import { experienceLevelSchema } from "@/lib/validation/primitives";

const text = (max: number) => z.string().trim().max(max);
const finiteNumber = z.number().finite();

const parameterDefinitionSchema = z.object({
  id: text(80),
  label: text(160),
  unit: text(24),
  min: finiteNumber.nullable(),
  max: finiteNumber.nullable(),
  description: text(700),
  options: z.array(text(60)).max(20).nullable().optional(),
});

const outputDefinitionSchema = z.object({
  id: text(80),
  label: text(160),
  unit: text(24),
  description: text(700),
});

const pointSchema = z.object({ x: finiteNumber, y: finiteNumber });

export const simulationAnalysisContextSchema = z.object({
  question: text(500).nullable(),
  projectTitle: text(160).nullable(),
  experienceLevel: experienceLevelSchema,
  availability: z.enum(["illustrative-values", "project-values"]),
  simulation: z.object({
    id: text(80),
    name: text(160),
    modelVersion: text(80),
    modelKind: text(60),
    modelLabel: text(200),
    summary: text(1200),
    purpose: text(1200),
    equations: z
      .array(
        z.object({
          title: text(200),
          expression: text(800),
        }),
      )
      .max(20),
    assumptions: z.array(text(1000)).max(30),
    limitations: z.array(text(1000)).max(30),
    parameters: z.array(parameterDefinitionSchema).max(40),
    outputs: z.array(outputDefinitionSchema).max(60),
  }),
  inputs: z
    .array(
      z.object({
        id: text(80),
        label: text(160),
        value: z.union([finiteNumber, text(80)]),
        unit: text(24),
        source: text(40),
        sourceNote: text(1000).nullable(),
      }),
    )
    .max(40),
  outputs: z
    .array(
      z.object({
        id: text(80),
        label: text(160),
        value: finiteNumber.nullable(),
        unit: text(24),
        note: text(600).nullable(),
      }),
    )
    .max(60),
  warnings: z.array(text(800)).max(30),
  events: z
    .array(
      z.object({
        time: finiteNumber,
        label: text(200),
        detail: text(800),
      }),
    )
    .max(30),
  seriesSummaries: z
    .array(
      z.object({
        label: text(200),
        xLabel: text(80),
        xUnit: text(24),
        yLabel: text(80),
        yUnit: text(24),
        pointCount: z.number().int().min(0).max(10_000),
        first: pointSchema.nullable(),
        last: pointSchema.nullable(),
        minY: finiteNumber.nullable(),
        maxY: finiteNumber.nullable(),
      }),
    )
    .max(12),
  comparison: z
    .object({
      experimentNames: z.array(text(160)).max(6),
      changedParameters: z
        .array(
          z.object({
            label: text(160),
            values: z.array(text(80)).max(6),
          }),
        )
        .max(40),
      changedOutputs: z
        .array(
          z.object({
            label: text(160),
            values: z.array(text(80)).max(6),
          }),
        )
        .max(60),
      multipleVariablesChanged: z.boolean(),
    })
    .nullable()
    .default(null),
});

export const simulationAnalysisRequestSchema = z.object({
  context: simulationAnalysisContextSchema,
});
