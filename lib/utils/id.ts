/** Create a unique ID for client-side records. Call only from event handlers or effects. */
export function createId(prefix: string): string {
  const cryptoApi = typeof globalThis !== "undefined" ? globalThis.crypto : undefined;
  if (cryptoApi && typeof cryptoApi.randomUUID === "function") {
    return `${prefix}_${cryptoApi.randomUUID()}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

/** Current time as ISO text. Call only from event handlers or effects. */
export function nowIso(): string {
  return new Date().toISOString();
}
