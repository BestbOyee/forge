/**
 * Public demo session configuration.
 *
 * DEMO / DEMO is intentionally public. It only opens an isolated, resettable
 * browser demo workspace. It never authenticates against Supabase and never
 * exposes registered users' data.
 */

export const DEMO_USERNAME = "DEMO";
export const DEMO_PASSWORD = "DEMO";
export const DEMO_SESSION_STORAGE_KEY = "forge.demo.session.v1";
export const DEMO_PROJECTS_STORAGE_KEY = "forge.demo.projects.v1";
export const DEMO_PROJECT_ID = "demo-campus-rover";

export type DemoCredentialResult = { ok: true } | { ok: false; error: string };

export function validateDemoCredentials(
  username: string,
  password: string,
): DemoCredentialResult {
  const normalizedUsername = username.trim().toUpperCase();
  if (!normalizedUsername) {
    return { ok: false, error: "Enter the demo username." };
  }
  if (!password) {
    return { ok: false, error: "Enter the demo password." };
  }
  if (normalizedUsername !== DEMO_USERNAME || password !== DEMO_PASSWORD) {
    return { ok: false, error: "Demo username or password is incorrect. Use DEMO / DEMO." };
  }
  return { ok: true };
}

function demoStorage(): Storage | null {
  try {
    if (typeof window === "undefined") return null;
    return window.localStorage;
  } catch {
    return null;
  }
}

/** True only when this browser has an active public demo session. */
export function getDemoSessionActive(): boolean {
  const storage = demoStorage();
  if (!storage) return false;
  try {
    return storage.getItem(DEMO_SESSION_STORAGE_KEY) === "active";
  } catch {
    return false;
  }
}

export function startDemoSession(): void {
  const storage = demoStorage();
  if (!storage) {
    throw new Error("Browser storage is unavailable. Turn on site storage to use the demo.");
  }
  storage.setItem(DEMO_SESSION_STORAGE_KEY, "active");
}

export function endDemoSession(): void {
  const storage = demoStorage();
  if (!storage) return;
  try {
    storage.removeItem(DEMO_SESSION_STORAGE_KEY);
  } catch {
    // Exiting the demo must still clear in-memory state when storage is blocked.
  }
}
