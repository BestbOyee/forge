import type { EngineeringProject } from "@/types/project";
import {
  ProjectConflictError,
  ProjectSessionExpiredError,
  ProjectStorageError,
  isStoredProject,
  type ProjectRepository,
  type SaveProjectOptions,
} from "./contract";

interface ErrorEnvelope {
  error?: { code?: string; message?: string };
}

const NETWORK_MESSAGE =
  "FORGE could not reach cloud storage. Your change was not saved. Check your connection and try again.";

async function requestJson(
  url: string,
  init: RequestInit,
): Promise<{ status: number; data: unknown }> {
  let response: Response;
  try {
    response = await fetch(url, {
      ...init,
      credentials: "same-origin",
      headers: {
        ...(init.body ? { "Content-Type": "application/json" } : {}),
        ...(init.headers ?? {}),
      },
    });
  } catch {
    throw new ProjectStorageError(NETWORK_MESSAGE);
  }

  let data: unknown = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }

  if (!response.ok) {
    const error = (data as ErrorEnvelope | null)?.error;
    if (response.status === 401) {
      if (typeof window !== "undefined") {
        try {
          window.dispatchEvent(new Event("forge:session-expired"));
        } catch {
          // The error below still tells the user what happened.
        }
      }
      throw new ProjectSessionExpiredError();
    }
    if (response.status === 409 && error?.code === "PROJECT_CONFLICT") {
      throw new ProjectConflictError();
    }
    throw new ProjectStorageError(
      error?.message ?? "FORGE could not complete the cloud storage request. Please try again.",
    );
  }

  return { status: response.status, data };
}

/**
 * Registered-account repository.
 *
 * All reads and writes go through FORGE's own API routes, which validate the
 * Supabase session on the server and scope rows by the authenticated user id.
 * The browser never sends or chooses an owner id.
 */
export class SupabaseProjectRepository implements ProjectRepository {
  async list(): Promise<EngineeringProject[]> {
    const { data } = await requestJson("/api/projects", { method: "GET" });
    const projects = (data as { projects?: unknown } | null)?.projects;
    if (!Array.isArray(projects)) {
      throw new ProjectStorageError(
        "FORGE received an unreadable project list from cloud storage. Please try again.",
      );
    }
    return projects.filter(isStoredProject);
  }

  async get(id: string): Promise<EngineeringProject | null> {
    const { data } = await requestJson(`/api/projects/${encodeURIComponent(id)}`, {
      method: "GET",
    });
    const project = (data as { project?: unknown } | null)?.project;
    if (project == null) return null;
    if (!isStoredProject(project)) {
      throw new ProjectStorageError(
        "FORGE received unreadable project data from cloud storage. Please try again.",
      );
    }
    return project;
  }

  async save(
    project: EngineeringProject,
    options?: SaveProjectOptions,
  ): Promise<EngineeringProject> {
    const { data } = await requestJson(`/api/projects/${encodeURIComponent(project.id)}`, {
      method: "PUT",
      body: JSON.stringify({
        project,
        expectedUpdatedAt: options?.expectedUpdatedAt ?? null,
      }),
    });
    const saved = (data as { project?: unknown } | null)?.project;
    if (!isStoredProject(saved)) {
      throw new ProjectStorageError(
        "FORGE could not verify that the project was saved to cloud storage. Reload and try again.",
      );
    }
    return saved;
  }

  async delete(id: string): Promise<void> {
    await requestJson(`/api/projects/${encodeURIComponent(id)}`, { method: "DELETE" });
  }
}
