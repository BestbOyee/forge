import { DEMO_PROJECTS_STORAGE_KEY } from "./config";

function requireStorage(): Storage {
  if (typeof window === "undefined") {
    throw new Error("Browser storage is unavailable.");
  }
  let storage: Storage;
  try {
    storage = window.localStorage;
  } catch {
    throw new Error("Browser storage is unavailable.");
  }
  return storage;
}

/**
 * Seed the isolated demo store only when it has never been created.
 * An intentionally emptied demo store (`[]`) is not reseeded until Reset demo.
 */
export async function ensureDemoData(): Promise<void> {
  let storage: Storage;
  try {
    storage = requireStorage();
  } catch {
    return;
  }
  let existing: string | null;
  try {
    existing = storage.getItem(DEMO_PROJECTS_STORAGE_KEY);
  } catch {
    return;
  }
  if (existing !== null) return;
  const { createDemoProject } = await import("./seed");
  try {
    storage.setItem(DEMO_PROJECTS_STORAGE_KEY, JSON.stringify([createDemoProject()]));
  } catch {
    // The repository will report the storage error on save.
  }
}

/** Replace demo projects with a fresh copy of the prepared example project. */
export async function resetDemoData(): Promise<void> {
  const storage = requireStorage();
  const { createDemoProject } = await import("./seed");
  try {
    storage.setItem(DEMO_PROJECTS_STORAGE_KEY, JSON.stringify([createDemoProject()]));
  } catch {
    throw new Error(
      "FORGE could not reset the demo workspace. Browser storage may be full or turned off.",
    );
  }
}
