import { z } from "zod";
import { ENGINEERING_DISCIPLINES } from "@/types/engineering";
import { PROJECT_STATUSES } from "@/types/project";

const PROJECT_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]*$/;
const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/;

const trimmedText = (max: number, label: string) =>
  z
    .string()
    .max(max, `Keep ${label} under ${max} characters.`)
    .refine((value) => value.trim().length > 0, `${label} cannot be empty.`);

const optionalText = (max: number, label: string) =>
  z.string().max(max, `Keep ${label} under ${max} characters.`).default("");

const isoDate = z
  .string()
  .max(64)
  .refine(
    (value) => ISO_DATE_PATTERN.test(value) && !Number.isNaN(Date.parse(value)),
    "Use a valid ISO date.",
  );

const stringList = z.array(z.string().max(300)).max(200);

/**
 * Validates the complete project record sent by the browser.
 * All existing EngineeringProject fields are allowed (loose object), so
 * engineering plans, roadmap progress, build tasks, measurements, experiments,
 * and history persist without a second project schema.
 */
export const projectRecordSchema = z.looseObject({
  id: z
    .string()
    .min(1, "Project id is required.")
    .max(120, "Project id is too long.")
    .regex(PROJECT_ID_PATTERN, "Project id contains unsupported characters."),
  title: trimmedText(200, "project title"),
  description: optionalText(20_000, "description"),
  discipline: z.enum(ENGINEERING_DISCIPLINES),
  originalIdea: optionalText(20_000, "original idea"),
  objective: optionalText(10_000, "objective"),
  experienceLevel: z.enum(["beginner", "intermediate", "advanced"]),
  budget: z.number().finite().min(0).max(10_000_000).nullable().default(null),
  availableTools: stringList.default([]),
  availableMaterials: stringList.default([]),
  availableTime: z
    .looseObject({
      hoursPerWeek: z.number().finite().min(0).max(168).nullable().optional(),
      weeks: z.number().finite().min(0).max(520).nullable().optional(),
      totalHours: z.number().finite().min(0).nullable().optional(),
    })
    .default({ hoursPerWeek: null, weeks: null, totalHours: null }),
  desiredOutcome: optionalText(2_000, "desired outcome"),
  complexity: z.enum(["low", "moderate", "high", "very-high"]),
  status: z.enum(PROJECT_STATUSES),
  createdAt: isoDate,
  updatedAt: isoDate,
  interpretation: z.unknown().nullable().optional(),
  blueprint: z.unknown().nullable().optional(),
  feasibility: z.unknown().nullable().optional(),
  assistantHistory: z.array(z.unknown()).max(5_000).default([]),
});

export const projectIdSchema = z
  .string()
  .min(1, "Project id is required.")
  .max(120, "Project id is too long.")
  .regex(PROJECT_ID_PATTERN, "Project id contains unsupported characters.");

export const saveProjectRequestSchema = z.object({
  project: projectRecordSchema,
  expectedUpdatedAt: isoDate.nullable().optional(),
});

export const importProjectsRequestSchema = z.object({
  projects: z
    .array(projectRecordSchema)
    .min(1, "Choose at least one guest project to import.")
    .max(100, "Import at most 100 projects at a time."),
});
