import { NextResponse } from "next/server";
import type { z } from "zod";
import { AiError, logAiError } from "@/lib/ai/errors";

const NO_STORE_HEADERS = { "Cache-Control": "no-store" } as const;

const MAX_JSON_BODY_BYTES = 200_000;
export const MAX_PROJECT_BODY_BYTES = 2_500_000;

export function jsonOk<T extends Record<string, unknown>>(body: T, status = 200): NextResponse {
  return NextResponse.json(body, { status, headers: NO_STORE_HEADERS });
}

export function jsonError(
  status: number,
  code: string,
  message: string,
  details?: Record<string, string[]>,
): NextResponse {
  return NextResponse.json(
    { error: { code, message, ...(details ? { details } : {}) } },
    { status, headers: NO_STORE_HEADERS },
  );
}

export async function readJsonBody(
  request: Request,
  options: { maxBytes?: number } = {},
): Promise<{ ok: true; body: unknown } | { ok: false; response: NextResponse }> {
  const maxBytes = options.maxBytes ?? MAX_JSON_BODY_BYTES;
  const contentLength = Number(request.headers.get("content-length") ?? "0");
  if (Number.isFinite(contentLength) && contentLength > maxBytes) {
    return {
      ok: false,
      response: jsonError(413, "VALIDATION_ERROR", "The request body is too large."),
    };
  }
  try {
    const body: unknown = await request.json();
    return { ok: true, body };
  } catch {
    return {
      ok: false,
      response: jsonError(400, "VALIDATION_ERROR", "The request body must be valid JSON."),
    };
  }
}

export function validationErrorResponse(error: z.ZodError): NextResponse {
  const details: Record<string, string[]> = {};
  for (const issue of error.issues) {
    const key = issue.path.length > 0 ? issue.path.join(".") : "_form";
    if (!details[key]) details[key] = [];
    details[key].push(issue.message);
  }
  const firstIssue = error.issues[0];
  const message = firstIssue?.message ?? "The request contains invalid data.";
  return jsonError(400, "VALIDATION_ERROR", message, details);
}

/** Map known AI/validation errors to safe JSON responses. Never leaks credentials. */
export function handleRouteError(error: unknown, context: string): NextResponse {
  if (error instanceof AiError) {
    logAiError(error, context);
    return jsonError(error.httpStatus, error.code, error.userMessage);
  }
  console.error(`[forge-api] ${context}: unexpected server error`);
  return jsonError(500, "INTERNAL_ERROR", "Something went wrong on the server. Please try again.");
}
