"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import type { Session, User } from "@supabase/supabase-js";
import { signOut as signOutAction } from "@/lib/auth/actions";
import { getSupabaseBrowserClient, isSupabaseConfigured } from "@/lib/supabase/browser";
import {
  endDemoSession,
  getDemoSessionActive,
  startDemoSession,
  validateDemoCredentials,
} from "@/lib/demo/config";
import { ensureDemoData, resetDemoData } from "@/lib/demo/storage";
import { AuthContext, type AccountUser, type AuthContextValue } from "./auth-context";

function toAccountUser(user: User | null | undefined): AccountUser | null {
  if (!user || typeof user.id !== "string") return null;
  return {
    id: user.id,
    email: typeof user.email === "string" ? user.email : "",
    emailVerified: Boolean(user.email_confirmed_at),
  };
}

/**
 * Holds the client-visible account state. The server still validates every
 * protected operation with Supabase Auth; this state controls the interface.
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const configured = isSupabaseConfigured();
  // A demo session is browser-local and does not depend on Supabase.
  const [demoActive, setDemoActive] = useState(() => getDemoSessionActive());
  const demoActiveRef = useRef(demoActive);
  // Start unresolved on both server and client so hydration output matches.
  const [ready, setReady] = useState(() => getDemoSessionActive());
  const [user, setUser] = useState<AccountUser | null>(null);
  const [revision, setRevision] = useState(0);
  const [notice, setNotice] = useState<string | null>(null);
  const mountedRef = useRef(true);
  const userRef = useRef<AccountUser | null>(null);

  const bumpRevision = useCallback(() => {
    setRevision((value) => value + 1);
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    demoActiveRef.current = demoActive;
    if (demoActive) {
      userRef.current = null;
      return () => {
        mountedRef.current = false;
      };
    }
    const supabase = getSupabaseBrowserClient();
    if (!supabase) {
      userRef.current = null;
      const timer = setTimeout(() => {
        if (mountedRef.current) setReady(true);
      }, 0);
      return () => {
        mountedRef.current = false;
        clearTimeout(timer);
      };
    }

    let active = true;

    const updateUser = (nextUser: AccountUser | null, options: { bump?: boolean } = {}) => {
      if (!active || !mountedRef.current || demoActiveRef.current) return;
      const previous = userRef.current;
      const changed = previous?.id !== nextUser?.id || previous?.email !== nextUser?.email;
      userRef.current = nextUser;
      setUser(nextUser);
      if (changed && options.bump) bumpRevision();
    };

    const applySessionUser = (session: Session | null, event?: string) => {
      const nextUser = toAccountUser(session?.user);
      const shouldBump = event !== "INITIAL_SESSION" && event !== "TOKEN_REFRESHED";
      updateUser(nextUser, { bump: shouldBump });
    };

    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      // Avoid calling other Supabase auth methods inside the auth callback lock.
      setTimeout(() => {
        if (!active) return;
        if (event === "SIGNED_OUT") {
          updateUser(null, { bump: true });
          return;
        }
        if (event === "SIGNED_IN" || event === "TOKEN_REFRESHED" || event === "USER_UPDATED") {
          applySessionUser(session, event);
          if (event === "SIGNED_IN") setNotice(null);
          return;
        }
        if (event === "INITIAL_SESSION") {
          applySessionUser(session, event);
        }
      }, 0);
    });

    void (async () => {
      try {
        const { data: sessionData } = await supabase.auth.getSession();
        if (!active) return;
        if (!sessionData.session) {
          updateUser(null);
          return;
        }
        // Verify the saved session with Supabase Auth when available.
        const { data: userData, error } = await supabase.auth.getUser();
        if (!active) return;
        if (userData.user) {
          updateUser(toAccountUser(userData.user));
        } else if (error && isTransientAuthError(error)) {
          updateUser(toAccountUser(sessionData.session.user));
          setNotice("FORGE cannot reach the account service right now. Guest mode is still available.");
        } else {
          updateUser(null);
        }
      } catch {
        if (active) {
          setNotice("FORGE cannot reach the account service right now. Guest mode is still available.");
        }
      } finally {
        if (active) setReady(true);
      }
    })();

    const handleSessionExpired = () => {
      setNotice("Your session has expired. Sign in again to save changes to your account.");
    };
    window.addEventListener("forge:session-expired", handleSessionExpired);

    return () => {
      active = false;
      mountedRef.current = false;
      window.removeEventListener("forge:session-expired", handleSessionExpired);
      data.subscription.unsubscribe();
    };
  }, [bumpRevision, demoActive]);

  const exitDemo = useCallback(async (): Promise<{ error: string | null }> => {
    endDemoSession();
    demoActiveRef.current = false;
    setDemoActive(false);
    userRef.current = null;
    setUser(null);
    setNotice(null);
    setReady(true);
    bumpRevision();
    return { error: null };
  }, [bumpRevision]);

  const enterDemo = useCallback(
    async (username: string, password: string): Promise<{ error: string | null }> => {
      const validation = validateDemoCredentials(username, password);
      if (!validation.ok) return { error: validation.error };
      try {
        startDemoSession();
      } catch {
        return {
          error: "FORGE could not start the demo workspace. Turn on browser storage and try again.",
        };
      }
      const wasDemo = demoActiveRef.current;
      demoActiveRef.current = true;
      try {
        await ensureDemoData();
      } catch {
        endDemoSession();
        demoActiveRef.current = wasDemo;
        return {
          error: "FORGE could not prepare the demo workspace. Check browser storage and try again.",
        };
      }
      setDemoActive(true);
      userRef.current = null;
      setUser(null);
      setNotice(null);
      setReady(true);
      bumpRevision();
      return { error: null };
    },
    [bumpRevision],
  );

  const resetDemo = useCallback(async (): Promise<{ error: string | null }> => {
    if (!demoActiveRef.current) return { error: "The demo session is not active." };
    try {
      await resetDemoData();
      bumpRevision();
      return { error: null };
    } catch (caught) {
      return {
        error:
          caught instanceof Error && caught.message
            ? caught.message
            : "FORGE could not reset the demo workspace. Try again.",
      };
    }
  }, [bumpRevision]);

  const signOut = useCallback(async (): Promise<{ error: string | null }> => {
    if (demoActiveRef.current) return exitDemo();
    const result = await signOutAction();
    if (!result.ok) return { error: result.error };
    userRef.current = null;
    setUser(null);
    setNotice(null);
    bumpRevision();
    return { error: null };
  }, [bumpRevision, exitDemo]);

  const value = useMemo<AuthContextValue>(
    () => ({
      ready,
      configured,
      user: demoActive ? null : user,
      mode: demoActive ? "demo" : user ? "registered" : "guest",
      revision,
      notice,
      signOut,
      enterDemo,
      exitDemo,
      resetDemo,
      refreshProjects: bumpRevision,
      dismissNotice: () => setNotice(null),
    }),
    [ready, configured, user, demoActive, revision, notice, signOut, enterDemo, exitDemo, resetDemo, bumpRevision],
  );

  return <AuthContext value={value}>{children}</AuthContext>;
}

function isTransientAuthError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const record = error as { name?: unknown; status?: unknown; message?: unknown };
  if (record.name === "AuthRetryableFetchError") return true;
  if (record.status === 0 || record.status === 502 || record.status === 503 || record.status === 504) {
    return true;
  }
  const message = typeof record.message === "string" ? record.message.toLowerCase() : "";
  return (
    message.includes("fetch failed") ||
    message.includes("failed to fetch") ||
    message.includes("network") ||
    message.includes("timeout") ||
    message.includes("aborted")
  );
}
