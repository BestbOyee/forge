import type { NextRequest } from "next/server";
import { handleAuthCallback } from "@/lib/auth/route-callback";

/** Optional token_hash endpoint for custom Supabase email templates. */
export async function GET(request: NextRequest) {
  return handleAuthCallback(request);
}
