import type { EngineeringProject } from "@/types/project";
import { isStoredProject } from "@/lib/storage/contract";

export interface ProjectRowLike {
  id?: unknown;
  user_id?: unknown;
  title?: unknown;
  description?: unknown;
  discipline?: unknown;
  original_idea?: unknown;
  objective?: unknown;
  experience_level?: unknown;
  budget?: unknown;
  available_tools?: unknown;
  available_materials?: unknown;
  available_time?: unknown;
  desired_outcome?: unknown;
  complexity?: unknown;
  status?: unknown;
  interpretation?: unknown;
  blueprint?: unknown;
  feasibility?: unknown;
  assistant_history?: unknown;
  data?: unknown;
  created_at?: unknown;
  updated_at?: unknown;
}

/**
 * Store the full EngineeringProject JSON in `data` so every phase field and
 * future project field persists without a parallel schema. Core columns stay
 * filled for indexing and inspection.
 */
export function toProjectRow(userId: string, project: EngineeringProject): Record<string, unknown> {
  return {
    id: project.id,
    user_id: userId,
    title: project.title,
    description: project.description ?? "",
    discipline: project.discipline,
    original_idea: project.originalIdea,
    objective: project.objective ?? "",
    experience_level: project.experienceLevel,
    budget: project.budget,
    available_tools: project.availableTools ?? [],
    available_materials: project.availableMaterials ?? [],
    available_time: project.availableTime ?? { hoursPerWeek: null, weeks: null, totalHours: null },
    desired_outcome: project.desiredOutcome ?? "",
    complexity: project.complexity,
    status: project.status,
    interpretation: project.interpretation ?? null,
    blueprint: project.blueprint ?? null,
    feasibility: project.feasibility ?? null,
    assistant_history: project.assistantHistory ?? [],
    data: project,
    created_at: project.createdAt,
    updated_at: project.updatedAt,
  };
}

export function projectFromRow(row: unknown): EngineeringProject | null {
  if (!row || typeof row !== "object") return null;
  const record = row as ProjectRowLike & { data?: unknown };
  if (isStoredProject(record.data)) return record.data;
  return null;
}

/** Remove client-supplied ownership hints; the server always sets user_id. */
export function sanitizeProjectInput(project: EngineeringProject): EngineeringProject {
  const record = { ...(project as unknown as Record<string, unknown>) };
  delete record.user_id;
  delete record.userId;
  delete record.owner_id;
  delete record.ownerId;
  return record as unknown as EngineeringProject;
}

/** Server-side conflict message matches ProjectConflictError in the browser. */
export const PROJECT_CONFLICT_MESSAGE =
  "This project was changed in another tab or window. Your latest change was not overwritten. Reload the project to get the newer version, then try again.";
