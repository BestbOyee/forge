import { getSupabaseConfig, getSupabaseAuthStorageKey, hasAuthCookie } from "@/lib/supabase/config";
import { getDemoSessionActive } from "@/lib/demo/config";

/** Read the browser cookie names without exposing token values. */
export function getDocumentCookieNames(): string[] {
  if (typeof document === "undefined" || !document.cookie) return [];
  return document.cookie
    .split(";")
    .map((part) => part.split("=")[0]?.trim() ?? "")
    .filter(Boolean);
}

/**
 * The public demo session always uses its own isolated browser storage, even
 * when a registered Supabase cookie is also present. It never calls the cloud
 * project API and never reads guest projects.
 *
 * Registered projects are selected only when accounts are configured and a
 * Supabase session cookie is present and no demo session is active. Otherwise
 * FORGE stays in guest mode and uses the existing localStorage repository. The
 * server still validates the session on every cloud request.
 */
export function getProjectStorageScope(): "demo" | "cloud" | "guest" {
  if (getDemoSessionActive()) return "demo";
  if (!getSupabaseConfig()) return "guest";
  return hasAuthCookie(getDocumentCookieNames(), getSupabaseAuthStorageKey()) ? "cloud" : "guest";
}

export function hasActiveAccountSession(): boolean {
  return getProjectStorageScope() === "cloud";
}
