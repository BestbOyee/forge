import { getSupabaseBrowserClient } from "@/lib/supabase/browser";
import { mapAuthError } from "./validation";

export type AuthActionResult =
  | { ok: true; needsVerification?: boolean; message?: string }
  | { ok: false; error: string; needsVerification?: boolean; email?: string };

const NOT_CONFIGURED_MESSAGE =
  "Accounts are not available right now. You can continue as a guest and your projects stay in this browser.";

function callbackUrl(next: string): string | undefined {
  if (typeof window === "undefined") return undefined;
  const safeNext = next.startsWith("/") && !next.startsWith("//") ? next : "/projects";
  return `${window.location.origin}/auth/callback?next=${encodeURIComponent(safeNext)}`;
}

function isEmailNotConfirmed(error: { code?: string; message?: string }): boolean {
  const code = error.code?.toLowerCase() ?? "";
  const message = error.message?.toLowerCase() ?? "";
  return code === "email_not_confirmed" || message.includes("email not confirmed");
}

export async function signInWithEmail(email: string, password: string): Promise<AuthActionResult> {
  const supabase = getSupabaseBrowserClient();
  if (!supabase) return { ok: false, error: NOT_CONFIGURED_MESSAGE };
  try {
    const { data, error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    if (error) {
      const needsVerification = isEmailNotConfirmed(error);
      return {
        ok: false,
        error: mapAuthError(error, "signIn"),
        needsVerification,
        email: needsVerification ? email.trim() : undefined,
      };
    }
    if (!data.session || !data.user) {
      return { ok: false, error: "Sign in did not finish. Please try again." };
    }
    return { ok: true };
  } catch (caught) {
    return { ok: false, error: mapAuthError(caught, "signIn") };
  }
}

export async function signUpWithEmail(email: string, password: string): Promise<AuthActionResult> {
  const supabase = getSupabaseBrowserClient();
  if (!supabase) return { ok: false, error: NOT_CONFIGURED_MESSAGE };
  try {
    const redirectTo = callbackUrl("/projects");
    const { data, error } = await supabase.auth.signUp({
      email: email.trim(),
      password,
      options: redirectTo ? { emailRedirectTo: redirectTo } : undefined,
    });
    if (error) {
      return { ok: false, error: mapAuthError(error, "signUp") };
    }
    if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
      return {
        ok: false,
        error: "An account with this email already exists. Sign in instead.",
      };
    }
    if (data.session && data.user) {
      return { ok: true, needsVerification: false };
    }
    return {
      ok: true,
      needsVerification: true,
      message:
        "Check your email for a verification link. Verify your address, then sign in to your account.",
    };
  } catch (caught) {
    return { ok: false, error: mapAuthError(caught, "signUp") };
  }
}

export async function resendVerificationEmail(email: string): Promise<AuthActionResult> {
  const supabase = getSupabaseBrowserClient();
  if (!supabase) return { ok: false, error: NOT_CONFIGURED_MESSAGE };
  try {
    const redirectTo = callbackUrl("/projects");
    const { error } = await supabase.auth.resend({
      type: "signup",
      email: email.trim(),
      options: redirectTo ? { emailRedirectTo: redirectTo } : undefined,
    });
    if (error) return { ok: false, error: mapAuthError(error, "resend") };
    return { ok: true, message: "Verification email sent. Check your inbox." };
  } catch (caught) {
    return { ok: false, error: mapAuthError(caught, "resend") };
  }
}

export async function requestPasswordReset(email: string): Promise<AuthActionResult> {
  const supabase = getSupabaseBrowserClient();
  if (!supabase) return { ok: false, error: NOT_CONFIGURED_MESSAGE };
  try {
    const redirectTo = callbackUrl("/account?mode=new-password");
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
      ...(redirectTo ? { redirectTo } : {}),
    });
    if (error) return { ok: false, error: mapAuthError(error, "reset") };
    return {
      ok: true,
      message: "If an account exists for that email, a password reset link is on its way.",
    };
  } catch (caught) {
    return { ok: false, error: mapAuthError(caught, "reset") };
  }
}

export async function updatePassword(password: string): Promise<AuthActionResult> {
  const supabase = getSupabaseBrowserClient();
  if (!supabase) return { ok: false, error: NOT_CONFIGURED_MESSAGE };
  try {
    const { error } = await supabase.auth.updateUser({ password });
    if (error) return { ok: false, error: mapAuthError(error, "updatePassword") };
    return { ok: true, message: "Your password has been updated." };
  } catch (caught) {
    return { ok: false, error: mapAuthError(caught, "updatePassword") };
  }
}

export async function signOut(): Promise<AuthActionResult> {
  const supabase = getSupabaseBrowserClient();
  if (!supabase) return { ok: true };
  try {
    const { error } = await supabase.auth.signOut();
    if (error) {
      // Clear the local session even when the account service is unreachable.
      const fallback = await supabase.auth.signOut({ scope: "local" });
      if (fallback.error) {
        const message = fallback.error.message?.toLowerCase() ?? "";
        if (!message.includes("session missing")) {
          return { ok: false, error: mapAuthError(fallback.error, "signOut") };
        }
      }
    }
    return { ok: true };
  } catch (caught) {
    try {
      const fallback = await supabase.auth.signOut({ scope: "local" });
      if (!fallback.error) return { ok: true };
    } catch {
      // Report the original failure below.
    }
    return { ok: false, error: mapAuthError(caught, "signOut") };
  }
}
