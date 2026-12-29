import type { EngineeringProject } from "@/types/project";
import { LocalStorageProjectRepository } from "@/lib/storage/project-repository";

export const MIGRATION_DECISION_PREFIX = "forge.guestMigration.v1.";

export type MigrationDecision = "completed" | "declined";

export type GuestImportStatus = "imported" | "duplicate" | "conflict" | "failed";

export interface GuestImportResult {
  id: string;
  status: GuestImportStatus;
  verified: boolean;
  message?: string;
}

export interface GuestImportOutcome {
  results: GuestImportResult[];
  imported: number;
  duplicates: number;
  conflicts: number;
  failed: number;
  clearedIds: string[];
  remainingLocal: number;
  message: string;
}

export class GuestImportError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "GuestImportError";
  }
}

function readStorage(): Storage | null {
  try {
    if (typeof window === "undefined") return null;
    return window.localStorage;
  } catch {
    return null;
  }
}

export function getMigrationDecision(userId: string): MigrationDecision | null {
  if (!userId) return null;
  const storage = readStorage();
  if (!storage) return null;
  try {
    const value = storage.getItem(`${MIGRATION_DECISION_PREFIX}${userId}`);
    return value === "completed" || value === "declined" ? value : null;
  } catch {
    return null;
  }
}

export function setMigrationDecision(userId: string, decision: MigrationDecision): void {
  if (!userId) return;
  const storage = readStorage();
  if (!storage) return;
  try {
    storage.setItem(`${MIGRATION_DECISION_PREFIX}${userId}`, decision);
  } catch {
    // A storage failure only means the prompt may appear again next time.
  }
}

export async function readGuestProjects(): Promise<EngineeringProject[]> {
  try {
    return await new LocalStorageProjectRepository().list();
  } catch {
    return [];
  }
}

function parseResults(data: unknown, allowedIds: Set<string>): GuestImportResult[] {
  if (!data || typeof data !== "object") {
    throw new GuestImportError(
      "FORGE received an unreadable import response. Your guest projects are still in this browser.",
    );
  }
  const rawResults = (data as { results?: unknown }).results;
  if (!Array.isArray(rawResults)) {
    throw new GuestImportError(
      "FORGE received an unreadable import response. Your guest projects are still in this browser.",
    );
  }
  const results: GuestImportResult[] = [];
  for (const raw of rawResults) {
    if (!raw || typeof raw !== "object") continue;
    const record = raw as { id?: unknown; status?: unknown; verified?: unknown; message?: unknown };
    if (
      typeof record.id !== "string" ||
      !allowedIds.has(record.id) ||
      (record.status !== "imported" &&
        record.status !== "duplicate" &&
        record.status !== "conflict" &&
        record.status !== "failed")
    ) {
      continue;
    }
    results.push({
      id: record.id,
      status: record.status,
      verified: record.verified === true,
      message: typeof record.message === "string" ? record.message : undefined,
    });
  }
  return results;
}

/**
 * Import guest projects into the signed-in account.
 *
 * The browser clears local copies only for ids the server inserted and verified
 * (or confirmed as identical duplicates). On any request failure, local guest
 * data is left untouched and an error is thrown for retry.
 */
export async function importGuestProjects(
  userId: string,
  projectsInput?: EngineeringProject[],
): Promise<GuestImportOutcome> {
  const local = new LocalStorageProjectRepository();
  const guestProjects = projectsInput ?? (await readGuestProjects());
  if (guestProjects.length === 0) {
    return {
      results: [],
      imported: 0,
      duplicates: 0,
      conflicts: 0,
      failed: 0,
      clearedIds: [],
      remainingLocal: 0,
      message: "No guest projects were found in this browser.",
    };
  }

  let response: Response;
  try {
    response = await fetch("/api/projects/import", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ projects: guestProjects }),
    });
  } catch {
    throw new GuestImportError(
      "FORGE could not reach your account service. Nothing was removed from this browser. Check your connection and try again.",
    );
  }

  let data: unknown = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }

  if (!response.ok) {
    if (response.status === 401) {
      if (typeof window !== "undefined") {
        try {
          window.dispatchEvent(new Event("forge:session-expired"));
        } catch {
          // The message below still explains what happened.
        }
      }
      throw new GuestImportError(
        "Your session has expired. Sign in again to import. Your guest projects are still in this browser.",
      );
    }
    const envelope = data as { error?: { message?: unknown } } | null;
    const serverMessage =
      typeof envelope?.error?.message === "string" && envelope.error.message.trim().length > 0
        ? envelope.error.message
        : "FORGE could not import your guest projects.";
    throw new GuestImportError(`${serverMessage} Your guest projects are still in this browser.`);
  }

  const guestIds = new Set(guestProjects.map((project) => project.id));
  const results = parseResults(data, guestIds);

  const verifiedIds = results
    .filter((result) => result.verified && (result.status === "imported" || result.status === "duplicate"))
    .map((result) => result.id);
  const uniqueVerifiedIds = Array.from(new Set(verifiedIds));

  const clearedIds: string[] = [];
  let clearFailed = false;
  for (const id of uniqueVerifiedIds) {
    try {
      await local.delete(id);
      clearedIds.push(id);
    } catch {
      clearFailed = true;
    }
  }

  const imported = results.filter((result) => result.status === "imported").length;
  const duplicates = results.filter((result) => result.status === "duplicate").length;
  const conflicts = results.filter((result) => result.status === "conflict").length;
  const failed = results.filter((result) => result.status === "failed").length;

  let remainingLocal = guestProjects.length - clearedIds.length;
  try {
    remainingLocal = (await local.list()).length;
  } catch {
    // Keep the computed estimate when storage cannot be read.
  }

  const parts: string[] = [];
  if (imported > 0) parts.push(`${imported} imported into your account`);
  if (duplicates > 0) parts.push(`${duplicates} already in your account`);
  if (conflicts > 0) parts.push(`${conflicts} kept in this browser because a different project uses the same id`);
  if (failed > 0) parts.push(`${failed} could not be verified and were kept in this browser`);
  if (clearFailed) parts.push("some imported local copies could not be cleared");
  const prefix =
    failed > 0 || clearFailed ? "Import incomplete." : "Import complete.";
  const message = parts.length > 0 ? `${prefix} ${capitalize(parts.join("; "))}.` : "No guest projects were imported.";

  if (failed === 0 && conflicts === 0 && !clearFailed && userId) {
    setMigrationDecision(userId, "completed");
  }

  return {
    results,
    imported,
    duplicates,
    conflicts,
    failed,
    clearedIds,
    remainingLocal,
    message,
  };
}

function capitalize(value: string): string {
  return value.length > 0 ? `${value[0].toUpperCase()}${value.slice(1)}` : value;
}
