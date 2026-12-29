import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getSupabaseConfig } from "@/lib/supabase/config";

const OTP_TYPES: EmailOtpType[] = [
  "signup",
  "invite",
  "magiclink",
  "recovery",
  "email_change",
  "email",
];

function safeNext(value: string | null): string {
  if (!value || !value.startsWith("/") || value.startsWith("//") || value.startsWith("/\\")) {
    return "/projects";
  }
  return value;
}

function errorRedirect(request: NextRequest, mode: "signin" | "reset"): NextResponse {
  const url = new URL(`/account?mode=${mode}&linkError=1`, request.url);
  return NextResponse.redirect(url);
}

/**
 * Completes Supabase Auth email links (PKCE `code` or `token_hash`) on the
 * server, stores the session cookies, then redirects inside FORGE.
 */
export async function handleAuthCallback(request: NextRequest): Promise<NextResponse> {
  const url = new URL(request.url);
  const next = safeNext(url.searchParams.get("next"));
  const code = url.searchParams.get("code");
  const tokenHash = url.searchParams.get("token_hash");
  const typeParam = url.searchParams.get("type");
  const errorDescription = url.searchParams.get("error_description");
  const isRecovery = typeParam === "recovery" || next.includes("mode=new-password");

  if (errorDescription) {
    return errorRedirect(request, isRecovery ? "reset" : "signin");
  }
  if (!getSupabaseConfig()) return errorRedirect(request, "signin");

  try {
    const supabase = await createSupabaseServerClient();
    if (!supabase) return errorRedirect(request, "signin");

    if (code) {
      const { error } = await supabase.auth.exchangeCodeForSession(code);
      if (error) return errorRedirect(request, isRecovery ? "reset" : "signin");
      return NextResponse.redirect(new URL(next, request.url));
    }

    if (tokenHash && typeParam && (OTP_TYPES as string[]).includes(typeParam)) {
      const { error } = await supabase.auth.verifyOtp({
        token_hash: tokenHash,
        type: typeParam as EmailOtpType,
      });
      if (error) return errorRedirect(request, isRecovery ? "reset" : "signin");
      return NextResponse.redirect(new URL(next, request.url));
    }

    return errorRedirect(request, "signin");
  } catch {
    return errorRedirect(request, "signin");
  }
}
