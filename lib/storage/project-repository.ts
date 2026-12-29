import type { EngineeringProject } from "@/types/project";

/**
 * Persistence boundary for FORGE projects.
 *
 * Phase 1 ships a browser localStorage adapter. A future Supabase adapter
 * (PostgreSQL) implements this same async interface, so pages and workflow
 * code do not need to change.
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

function sortByUpdatedAt(projects: EngineeringProject[]): EngineeringProject[] {
  return [...projects].sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : a.updatedAt > b.updatedAt ? -1 : 0));
}

function isStoredProject(value: unknown): value is EngineeringProject {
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

/**
 * Local-only persistence: projects live in this browser's localStorage.
 * This is NOT a multi-user database. Data is not synced between devices.
 */
export class LocalStorageProjectRepository implements ProjectRepository {
  private readonly key: string;

  constructor(key: string = PROJECTS_STORAGE_KEY) {
    this.key = key;
  }

  private getStorage(): Storage | null {
    try {
      if (typeof window === "undefined") return null;
      return window.localStorage;
    } catch {
      return null;
    }
  }

  private readAll(): EngineeringProject[] {
    const storage = this.getStorage();
    if (!storage) return [];
    let raw: string | null;
    try {
      raw = storage.getItem(this.key);
    } catch {
      return [];
    }
    if (!raw) return [];
    try {
      const parsed: unknown = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      return parsed.filter(isStoredProject);
    } catch {
      return [];
    }
  }

  /**
   * Read stored records for a write without silently discarding damaged data.
   * Listing may show an empty list for corrupt storage, but saving must never
   * overwrite records that FORGE could not understand.
   */
  private readAllForWrite(): EngineeringProject[] {
    const storage = this.getStorage();
    if (!storage) {
      throw new ProjectStorageError(
        "FORGE cannot access browser storage. Turn on site storage and try again.",
      );
    }
    let raw: string | null;
    try {
      raw = storage.getItem(this.key);
    } catch {
      throw new ProjectStorageError(
        "FORGE could not read the saved projects in this browser, so nothing was overwritten. Reload and try again.",
      );
    }
    if (!raw) return [];
    try {
      const parsed: unknown = JSON.parse(raw);
      if (!Array.isArray(parsed)) {
        throw new ProjectStorageError(
          "FORGE could not read the saved projects in this browser, so nothing was overwritten. Reload and try again.",
        );
      }
      const valid = parsed.filter(isStoredProject);
      if (valid.length !== parsed.length) {
        throw new ProjectStorageError(
          "Some saved project records could not be read, so FORGE did not overwrite them. Reload and try again.",
        );
      }
      return valid;
    } catch (caught) {
      if (caught instanceof ProjectStorageError) throw caught;
      throw new ProjectStorageError(
        "FORGE could not read the saved projects in this browser, so nothing was overwritten. Reload and try again.",
      );
    }
  }

  private writeAll(projects: EngineeringProject[]): void {
    const storage = this.getStorage();
    if (!storage) {
      throw new ProjectStorageError(
        "FORGE cannot access browser storage. Turn on site storage and try again.",
      );
    }
    try {
      storage.setItem(this.key, JSON.stringify(projects));
    } catch {
      throw new ProjectStorageError(
        "FORGE could not save the project in this browser. Browser storage may be full or turned off.",
      );
    }
  }

  async list(): Promise<EngineeringProject[]> {
    return sortByUpdatedAt(this.readAll());
  }

  async get(id: string): Promise<EngineeringProject | null> {
    return this.readAll().find((project) => project.id === id) ?? null;
  }

  async save(
    project: EngineeringProject,
    options?: SaveProjectOptions,
  ): Promise<EngineeringProject> {
    const projects = this.readAllForWrite();
    const index = projects.findIndex((item) => item.id === project.id);
    if (
      index >= 0 &&
      options?.expectedUpdatedAt != null &&
      projects[index].updatedAt !== options.expectedUpdatedAt
    ) {
      throw new ProjectConflictError();
    }
    if (index >= 0) {
      projects[index] = project;
    } else {
      projects.push(project);
    }
    this.writeAll(projects);
    return project;
  }

  async delete(id: string): Promise<void> {
    const projects = this.readAllForWrite().filter((project) => project.id !== id);
    this.writeAll(projects);
  }
}

/** In-memory adapter for tests and server-side use. Not persistent. */
export class MemoryProjectRepository implements ProjectRepository {
  private readonly projects = new Map<string, EngineeringProject>();

  constructor(initial: EngineeringProject[] = []) {
    for (const project of initial) {
      this.projects.set(project.id, project);
    }
  }

  async list(): Promise<EngineeringProject[]> {
    return sortByUpdatedAt(Array.from(this.projects.values()));
  }

  async get(id: string): Promise<EngineeringProject | null> {
    return this.projects.get(id) ?? null;
  }

  async save(
    project: EngineeringProject,
    options?: SaveProjectOptions,
  ): Promise<EngineeringProject> {
    const existing = this.projects.get(project.id);
    if (
      existing &&
      options?.expectedUpdatedAt != null &&
      existing.updatedAt !== options.expectedUpdatedAt
    ) {
      throw new ProjectConflictError();
    }
    this.projects.set(project.id, project);
    return project;
  }

  async delete(id: string): Promise<void> {
    this.projects.delete(id);
  }
}

/** Browser repository singleton. Safe to call during server rendering (returns null data). */
export function getProjectRepository(): ProjectRepository {
  return new LocalStorageProjectRepository();
}
