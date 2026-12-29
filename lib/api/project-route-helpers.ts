import type { NextResponse } from "next/server";
import type { ServerAuth } from "@/lib/supabase/server";
import { jsonError } from "@/lib/utils/api";

export function authFailureResponse(
  auth: Exclude<ServerAuth, { status: "authenticated" }>,
): NextResponse {
  if (auth.status === "not-configured") {
    return jsonError(
      503,
      "AUTH_NOT_CONFIGURED",
      "Accounts are not configured on this server. Continue as a guest and your projects stay in this browser.",
    );
  }
  if (auth.status === "unavailable") {
    return jsonError(
      503,
      "AUTH_UNAVAILABLE",
      "FORGE cannot reach the account service right now. Nothing was changed. Try again in a moment.",
    );
  }
  return jsonError(
    401,
    "UNAUTHENTICATED",
    "Your session has expired or you are not signed in. Sign in again to continue.",
  );
}

export function storageFailureResponse(context: string): NextResponse {
  console.error(`[forge-projects] ${context}: cloud storage request failed`);
  return jsonError(
    503,
    "STORAGE_UNAVAILABLE",
    "FORGE could not reach cloud storage right now. Nothing was changed. Try again in a moment.",
  );
}

export interface ProjectRouteContext {
  params: Promise<{ projectId: string }>;
}
