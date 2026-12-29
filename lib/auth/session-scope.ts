import { getSupabaseConfig, getSupabaseAuthStorageKey, hasAuthCookie } from "@/lib/supabase/config";

/** Read the browser cookie names without exposing token values. */
export function getDocumentCookieNames(): string[] {
  if (typeof document === "undefined" || !document.cookie) return [];
  return document.cookie
    .split(";")
    .map((part) => part.split("=")[0]?.trim() ?? "")
    .filter(Boolean);
}

/**
 * Registered projects are selected only when accounts are configured and a
 * Supabase session cookie is present. Otherwise FORGE stays in guest mode and
 * uses the existing localStorage repository. The server still validates the
 * session on every cloud request.
 */
export function getProjectStorageScope(): "cloud" | "guest" {
  if (!getSupabaseConfig()) return "guest";
  return hasAuthCookie(getDocumentCookieNames(), getSupabaseAuthStorageKey()) ? "cloud" : "guest";
}

export function hasActiveAccountSession(): boolean {
  return getProjectStorageScope() === "cloud";
}
