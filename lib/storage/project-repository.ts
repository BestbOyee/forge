import type { EngineeringProject } from "@/types/project";
import {
  PROJECTS_STORAGE_KEY,
  ProjectConflictError,
  ProjectSessionExpiredError,
  ProjectStorageError,
  isStoredProject,
  type ProjectRepository,
  type SaveProjectOptions,
} from "./contract";
import { SupabaseProjectRepository } from "./supabase-project-repository";
import { getProjectStorageScope } from "@/lib/auth/session-scope";
import { DEMO_PROJECTS_STORAGE_KEY } from "@/lib/demo/config";
import { ensureDemoData } from "@/lib/demo/storage";

export {
  PROJECTS_STORAGE_KEY,
  ProjectConflictError,
  ProjectSessionExpiredError,
  ProjectStorageError,
  isStoredProject,
};
export type { ProjectRepository, SaveProjectOptions };

function sortByUpdatedAt(projects: EngineeringProject[]): EngineeringProject[] {
  return [...projects].sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : a.updatedAt > b.updatedAt ? -1 : 0));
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

/**
 * Public demo repository: an isolated localStorage key seeded with the prepared
 * example project. It never reads or writes guest projects, never calls the
 * Supabase cloud API, and can be restored with Reset demo.
 */
export class DemoProjectRepository implements ProjectRepository {
  private readonly local = new LocalStorageProjectRepository(DEMO_PROJECTS_STORAGE_KEY);

  async list(): Promise<EngineeringProject[]> {
    await ensureDemoData();
    return this.local.list();
  }

  async get(id: string): Promise<EngineeringProject | null> {
    await ensureDemoData();
    return this.local.get(id);
  }

  async save(
    project: EngineeringProject,
    options?: SaveProjectOptions,
  ): Promise<EngineeringProject> {
    await ensureDemoData();
    return this.local.save(project, options);
  }

  async delete(id: string): Promise<void> {
    await ensureDemoData();
    return this.local.delete(id);
  }
}

/**
 * Routes each operation to demo storage, guest storage (localStorage), or
 * registered cloud storage (Supabase through authenticated API routes). The
 * choice is made per call from the session state, so sign-in, demo entry, and
 * sign-out take effect at once.
 */
export class ScopedProjectRepository implements ProjectRepository {
  private readonly local = new LocalStorageProjectRepository();
  private readonly cloud = new SupabaseProjectRepository();
  private readonly demo = new DemoProjectRepository();

  private active(): ProjectRepository {
    const scope = getProjectStorageScope();
    if (scope === "demo") return this.demo;
    return scope === "cloud" ? this.cloud : this.local;
  }

  list(): Promise<EngineeringProject[]> {
    return this.active().list();
  }

  get(id: string): Promise<EngineeringProject | null> {
    return this.active().get(id);
  }

  save(project: EngineeringProject, options?: SaveProjectOptions): Promise<EngineeringProject> {
    return this.active().save(project, options);
  }

  delete(id: string): Promise<void> {
    return this.active().delete(id);
  }
}

let defaultRepository: ProjectRepository | null = null;

/**
 * Browser repository singleton.
 * Guest mode -> localStorage (existing behavior).
 * Registered account -> Supabase-backed repository with server validation.
 */
export function getProjectRepository(): ProjectRepository {
  if (!defaultRepository) defaultRepository = new ScopedProjectRepository();
  return defaultRepository;
}
