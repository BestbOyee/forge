import type { ProjectStage } from "@/types/engineering";

export function roundHours(value: number): number {
  return Math.round(value * 10) / 10;
}

/** Total available hours = hours per week x weeks. `null` if either value is missing. */
export function computeTotalHours(
  hoursPerWeek: number | null,
  weeks: number | null,
): number | null {
  if (hoursPerWeek == null || weeks == null) return null;
  if (!Number.isFinite(hoursPerWeek) || !Number.isFinite(weeks)) return null;
  if (hoursPerWeek <= 0 || weeks <= 0) return null;
  return roundHours(hoursPerWeek * weeks);
}

export interface StageTimeSummary {
  estimatedDurationHours: number | null;
  stagesWithoutEstimate: number;
}

/** Sum known stage estimates. Stages without a positive numeric estimate are counted. */
export function summarizeStageHours(
  stages: ReadonlyArray<Pick<ProjectStage, "estimatedDurationHours">>,
): StageTimeSummary {
  let totalTenths = 0;
  let hasKnown = false;
  let stagesWithoutEstimate = 0;

  for (const stage of stages) {
    const hours = stage.estimatedDurationHours;
    if (typeof hours === "number" && Number.isFinite(hours) && hours > 0) {
      totalTenths += Math.round(hours * 10);
      hasKnown = true;
    } else {
      stagesWithoutEstimate += 1;
    }
  }

  return {
    estimatedDurationHours: hasKnown ? totalTenths / 10 : null,
    stagesWithoutEstimate,
  };
}
