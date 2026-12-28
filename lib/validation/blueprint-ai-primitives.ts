import { z } from "zod";
import { COMPATIBILITY_STATUSES, COMPATIBILITY_DIMENSIONS } from "@/types/compatibility";
import {
  ENGINEERING_DISCIPLINES,
  EXPERIENCE_LEVELS,
  SAFETY_STATUSES,
} from "@/types/engineering";

export const disciplineSchema = z.enum(ENGINEERING_DISCIPLINES);
export const experienceLevelSchema = z.enum(EXPERIENCE_LEVELS);
export const safetyStatusSchema = z.enum(SAFETY_STATUSES);
export const compatibilityStatusSchema = z.enum(COMPATIBILITY_STATUSES);
export const compatibilityDimensionSchema = z.enum(COMPATIBILITY_DIMENSIONS);
