import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { getSupabaseConfig, getSupabaseAuthStorageKey, hasAuthCookie } from "@/lib/supabase/config";
import { supabaseFetch } from "@/lib/supabase/fetch";

/**
 * Refresh Supabase Auth cookies on page navigations (Next.js proxy).
 * Guest requests skip all Supabase work, so guest mode stays available when
 * accounts are not configured or the account service is unreachable.
 */
export async function proxy(request: NextRequest) {
  const config = getSupabaseConfig();
  if (!config) return NextResponse.next();

  const cookieNames = request.cookies.getAll().map((cookie) => cookie.name);
  if (!hasAuthCookie(cookieNames, getSupabaseAuthStorageKey(config))) {
    return NextResponse.next();
  }

  let response = NextResponse.next({ request });

  const supabase = createServerClient(config.url, config.anonKey, {
    global: { fetch: supabaseFetch },
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, headers) {
        for (const { name, value } of cookiesToSet) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of cookiesToSet) {
          response.cookies.set(name, value, options);
        }
        for (const [key, value] of Object.entries(headers)) {
          response.headers.set(key, value);
        }
      },
    },
  });

  try {
    // Validate/refresh the token. Failures are handled by API routes and the UI.
    await supabase.auth.getUser();
  } catch {
    // Keep rendering; the page falls back to guest mode if the session is invalid.
  }

  return response;
}

export const config = {
  matcher: [
    "/((?!api|_next/static|_next/image|favicon.ico|icon.svg|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
