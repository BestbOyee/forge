/**
 * Public Supabase configuration.
 *
 * FORGE uses only the public project URL and the anon (publishable) key. Row
 * Level Security protects project rows. No service-role key is used or exposed.
 */

export interface SupabaseConfig {
  url: string;
  anonKey: string;
}

export function getSupabaseConfig(): SupabaseConfig | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();
  if (!url || !anonKey) return null;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return null;
    return { url: parsed.origin, anonKey };
  } catch {
    return null;
  }
}

/** Same default storage key that supabase-js creates from the project URL. */
export function getSupabaseAuthStorageKey(config: SupabaseConfig | null = getSupabaseConfig()): string | null {
  if (!config) return null;
  try {
    const ref = new URL(config.url).hostname.split(".")[0];
    if (!ref) return null;
    return `sb-${ref}-auth-token`;
  } catch {
    return null;
  }
}

export function isAuthCookieName(cookieName: string, storageKey: string): boolean {
  if (cookieName === storageKey) return true;
  return new RegExp(`^${escapeRegExp(storageKey)}\\.(0|[1-9][0-9]*)$`).test(cookieName);
}

export function hasAuthCookie(
  cookieNames: Iterable<string>,
  storageKey: string | null = getSupabaseAuthStorageKey(),
): boolean {
  if (!storageKey) return false;
  for (const name of cookieNames) {
    if (isAuthCookieName(name, storageKey)) return true;
  }
  return false;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
