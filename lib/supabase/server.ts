import "server-only";
import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";
import type { SupabaseClient, User } from "@supabase/supabase-js";
import { getSupabaseConfig } from "./config";
import { supabaseFetch } from "./fetch";

export type ServerAuth =
  | { status: "authenticated"; supabase: SupabaseClient; user: User }
  | { status: "anonymous"; supabase: SupabaseClient | null; user: null }
  | { status: "not-configured"; supabase: null; user: null }
  | { status: "unavailable"; supabase: SupabaseClient | null; user: null };

/** Create a per-request Supabase server client bound to the auth cookies. */
export async function createSupabaseServerClient(): Promise<SupabaseClient | null> {
  const config = getSupabaseConfig();
  if (!config) return null;
  const cookieStore = await cookies();
  return createServerClient(config.url, config.anonKey, {
    global: { fetch: supabaseFetch },
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          for (const { name, value, options } of cookiesToSet) {
            cookieStore.set(name, value, options);
          }
        } catch {
          // Server Components cannot set cookies; the proxy refreshes sessions there.
        }
      },
    },
  });
}

export function isNetworkAuthError(error: unknown): boolean {
  if (!error) return false;
  const record = error as { name?: unknown; message?: unknown; status?: unknown; code?: unknown };
  if (record.name === "AuthRetryableFetchError") return true;
  if (record.status === 0 || record.status === 502 || record.status === 503 || record.status === 504) {
    return true;
  }
  const message = typeof record.message === "string" ? record.message.toLowerCase() : "";
  return (
    message.includes("fetch failed") ||
    message.includes("failed to fetch") ||
    message.includes("networkerror") ||
    message.includes("network request failed") ||
    message.includes("timeout") ||
    message.includes("timed out") ||
    message.includes("aborted") ||
    message.includes("econnrefused")
  );
}

/**
 * Validate the session on the server before protected operations.
 * `getUser()` checks the access token with Supabase Auth, not just the cookie.
 */
export async function getServerAuth(): Promise<ServerAuth> {
  const config = getSupabaseConfig();
  if (!config) return { status: "not-configured", supabase: null, user: null };
  let supabase: SupabaseClient | null = null;
  try {
    supabase = await createSupabaseServerClient();
    if (!supabase) return { status: "not-configured", supabase: null, user: null };
    const { data, error } = await supabase.auth.getUser();
    if (data.user) return { status: "authenticated", supabase, user: data.user };
    if (error && isNetworkAuthError(error)) {
      return { status: "unavailable", supabase, user: null };
    }
    return { status: "anonymous", supabase, user: null };
  } catch (caught) {
    if (isNetworkAuthError(caught)) {
      return { status: "unavailable", supabase, user: null };
    }
    return { status: "anonymous", supabase, user: null };
  }
}
