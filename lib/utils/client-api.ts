/** Browser-side JSON POST helper with consistent, user-safe error messages. */

export class ClientApiError extends Error {
  readonly code: string;
  readonly status: number;
  readonly details?: Record<string, string[]>;

  constructor(
    code: string,
    message: string,
    status: number,
    details?: Record<string, string[]>,
  ) {
    super(message);
    this.name = "ClientApiError";
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

interface ErrorEnvelope {
  error?: {
    code?: string;
    message?: string;
    details?: Record<string, string[]>;
  };
}

/** Default browser wait before a request is aborted instead of loading forever. */
export const DEFAULT_CLIENT_TIMEOUT_MS = 75_000;

export interface PostJsonOptions {
  /** Abort the request after this many milliseconds. */
  timeoutMs?: number;
}

export async function postJson<T>(
  url: string,
  body: unknown,
  options: PostJsonOptions = {},
): Promise<T> {
  const timeoutMs = options.timeoutMs ?? DEFAULT_CLIENT_TIMEOUT_MS;
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);
  let response: Response;
  try {
    response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
  } catch {
    clearTimeout(timer);
    if (timedOut) {
      throw new ClientApiError(
        "CLIENT_TIMEOUT",
        "The request took too long to finish, so FORGE stopped waiting. Please try again.",
        0,
      );
    }
    throw new ClientApiError(
      "NETWORK_ERROR",
      "FORGE could not reach the server. Check your internet connection and try again.",
      0,
    );
  }
  clearTimeout(timer);

  let data: unknown = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }

  if (!response.ok) {
    const error = (data as ErrorEnvelope | null)?.error;
    throw new ClientApiError(
      error?.code ?? "REQUEST_FAILED",
      error?.message ?? "The request failed. Please try again.",
      response.status,
      error?.details,
    );
  }

  if (!data || typeof data !== "object") {
    throw new ClientApiError(
      "INVALID_RESPONSE",
      "The server returned an unreadable response. Please try again.",
      response.status,
    );
  }

  return data as T;
}
