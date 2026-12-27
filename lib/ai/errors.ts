import "server-only";

import type { AiErrorCode } from "@/types/ai";

const HTTP_STATUS_BY_CODE: Record<AiErrorCode, number> = {
  AI_NOT_CONFIGURED: 503,
  AI_AUTH_FAILED: 500,
  AI_RATE_LIMITED: 429,
  AI_TIMEOUT: 504,
  AI_NETWORK: 502,
  AI_INVALID_RESPONSE: 502,
  AI_UNAVAILABLE: 502,
  AI_REQUEST_REJECTED: 502,
  AI_SAFETY_BLOCKED: 422,
  VALIDATION_ERROR: 400,
  NOT_FOUND: 404,
  INTERNAL_ERROR: 500,
};

const RETRYABLE_BY_CODE: Partial<Record<AiErrorCode, boolean>> = {
  AI_RATE_LIMITED: true,
  AI_TIMEOUT: true,
  AI_NETWORK: true,
  AI_UNAVAILABLE: true,
  AI_INVALID_RESPONSE: true,
};

export interface AiErrorOptions {
  httpStatus?: number;
  cause?: unknown;
}

/**
 * A classified, user-safe AI error. `userMessage` is safe to send to the
 * browser and never includes credentials or provider internals.
 */
export class AiError extends Error {
  readonly code: AiErrorCode;
  readonly httpStatus: number;
  readonly userMessage: string;
  readonly retryable: boolean;

  constructor(code: AiErrorCode, userMessage: string, options: AiErrorOptions = {}) {
    super(`${code}: ${userMessage}`, options.cause !== undefined ? { cause: options.cause } : undefined);
    this.name = "AiError";
    this.code = code;
    this.httpStatus = options.httpStatus ?? HTTP_STATUS_BY_CODE[code];
    this.userMessage = userMessage;
    this.retryable = RETRYABLE_BY_CODE[code] ?? false;
  }
}

/** Log an AI error without provider messages that could contain sensitive details. */
export function logAiError(error: AiError, context: string): void {
  const cause = error.cause as { name?: unknown; status?: unknown } | undefined;
  const causeInfo =
    cause && typeof cause === "object"
      ? {
          causeName: typeof cause.name === "string" ? cause.name : "unknown",
          causeStatus: typeof cause.status === "number" ? cause.status : undefined,
        }
      : {};
  console.error(`[forge-ai] ${context}: ${error.code}`, {
    httpStatus: error.httpStatus,
    retryable: error.retryable,
    ...causeInfo,
  });
}
