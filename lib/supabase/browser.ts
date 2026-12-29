import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getSupabaseConfig } from "./config";
import { supabaseFetch } from "./fetch";

let cachedClient: SupabaseClient | null | undefined;

/**
 * Browser Supabase client using @supabase/ssr cookie sessions.
 * Returns null when accounts are not configured, so guest mode keeps working.
 */
export function getSupabaseBrowserClient(): SupabaseClient | null {
  if (typeof window === "undefined") return null;
  if (cachedClient !== undefined) return cachedClient;
  const config = getSupabaseConfig();
  if (!config) {
    cachedClient = null;
    return null;
  }
  cachedClient = createBrowserClient(config.url, config.anonKey, {
    global: { fetch: supabaseFetch },
  });
  return cachedClient;
}

export function isSupabaseConfigured(): boolean {
  return getSupabaseConfig() !== null;
}

/** Test helper: forget the cached browser client. */
export function resetSupabaseBrowserClient(): void {
  cachedClient = undefined;
}
