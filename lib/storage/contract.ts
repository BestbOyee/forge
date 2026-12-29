import type { EngineeringProject } from "@/types/project";

/**
 * Persistence boundary for FORGE projects.
 *
 * Guest mode uses LocalStorageProjectRepository. Registered accounts use
 * SupabaseProjectRepository, which talks to FORGE's authenticated API routes.
 * Pages and workflow code use the same async interface for both.
 */
export interface SaveProjectOptions {
  /** Reject the write when the stored project changed since this timestamp. */
  expectedUpdatedAt?: string;
}

export interface ProjectRepository {
  list(): Promise<EngineeringProject[]>;
  get(id: string): Promise<EngineeringProject | null>;
  save(project: EngineeringProject, options?: SaveProjectOptions): Promise<EngineeringProject>;
  delete(id: string): Promise<void>;
}

export const PROJECTS_STORAGE_KEY = "forge.projects.v1";

/** A user-facing persistence failure (for example, browser storage is full). */
export class ProjectStorageError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = "ProjectStorageError";
  }
}

/** A newer version of the project is already stored; nothing was overwritten. */
export class ProjectConflictError extends ProjectStorageError {
  constructor() {
    super(
      "This project was changed in another tab or window. Your latest change was not overwritten. Reload the project to get the newer version, then try again.",
    );
    this.name = "ProjectConflictError";
  }
}

/** The account session is expired or missing; the cloud write was rejected. */
export class ProjectSessionExpiredError extends ProjectStorageError {
  constructor() {
    super(
      "Your session has expired. Sign in again to save changes to your account. Guest projects in this browser are unchanged.",
    );
    this.name = "ProjectSessionExpiredError";
  }
}

export function isStoredProject(value: unknown): value is EngineeringProject {
  if (!value || typeof value !== "object") return false;
  const record = value as Record<string, unknown>;
  return (
    typeof record.id === "string" &&
    record.id.length > 0 &&
    typeof record.title === "string" &&
    typeof record.discipline === "string" &&
    typeof record.status === "string" &&
    typeof record.createdAt === "string" &&
    typeof record.updatedAt === "string" &&
    typeof record.originalIdea === "string"
  );
}
