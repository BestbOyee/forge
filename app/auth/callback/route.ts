import type { NextRequest } from "next/server";
import { handleAuthCallback } from "@/lib/auth/route-callback";

/** Supabase Auth redirect target for email verification and password recovery. */
export async function GET(request: NextRequest) {
  return handleAuthCallback(request);
}
