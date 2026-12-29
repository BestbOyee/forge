/** Fetch wrapper with a bounded wait so an unavailable account service never hangs the page. */
export const SUPABASE_FETCH_TIMEOUT_MS = 10_000;

export function supabaseFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const timeout = AbortSignal.timeout(SUPABASE_FETCH_TIMEOUT_MS);
  const signal = init?.signal ? AbortSignal.any([init.signal, timeout]) : timeout;
  return fetch(input, { ...init, signal });
}
