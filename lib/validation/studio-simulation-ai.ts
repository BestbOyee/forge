import { z } from "zod";
import { STUDIO_SIMULATION_TYPES } from "@/types/studio-simulation";

const text = (max: number) => z.string().trim().max(max);
const valueSchema = z.union([z.number().finite(), text(120), z.null()]);

export const studioSimulationAiRequestSchema = z.object({
  context: z.object({
    projectTitle: text(200),
    simulationType: z.enum(STUDIO_SIMULATION_TYPES),
    designRevision: z.number().int().finite().min(0).max(100000),
    scenarioName: text(200).nullable(),
    status: z.enum(["completed", "limited"]),
    approximate: z.boolean(),
    inputs: z
      .array(
        z.object({
          label: text(200),
          value: valueSchema,
          unit: text(24),
          source: text(40),
        }),
      )
      .max(120),
    outputs: z
      .array(
        z.object({
          label: text(200),
          value: valueSchema,
          unit: text(24),
          source: text(40),
          detail: text(700).nullable().optional(),
        }),
      )
      .max(80),
    assumptions: z.array(text(1000)).max(40),
    warnings: z.array(text(1000)).max(40),
    limitations: z.array(text(1000)).max(30),
    improvements: z
      .array(
        z.object({
          title: text(200),
          detail: text(1200),
          tradeoff: text(700).nullable().optional(),
        }),
      )
      .max(10),
  }),
});

export type StudioSimulationAiRequest = z.infer<typeof studioSimulationAiRequestSchema>;
