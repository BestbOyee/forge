"use client";

import { createContext, useContext } from "react";

export interface AccountUser {
  id: string;
  email: string;
  emailVerified: boolean;
}

export type AccountMode = "guest" | "registered" | "demo";

export interface AuthContextValue {
  ready: boolean;
  configured: boolean;
  user: AccountUser | null;
  mode: AccountMode;
  /** Increments when stored data should be reloaded (sign-in, sign-out, demo reset, import). */
  revision: number;
  /** A non-blocking status, for example an expired session or unavailable service. */
  notice: string | null;
  signOut: () => Promise<{ error: string | null }>;
  /** Enter the public, isolated DEMO workspace with DEMO / DEMO. */
  enterDemo: (username: string, password: string) => Promise<{ error: string | null }>;
  /** Leave the public demo session. Guest and registered data are unchanged. */
  exitDemo: () => Promise<{ error: string | null }>;
  /** Restore the demo workspace to its prepared starting project. */
  resetDemo: () => Promise<{ error: string | null }>;
  /** Re-run project loading after sign-in, sign-out, guest import, or demo reset. */
  refreshProjects: () => void;
  dismissNotice: () => void;
}

const DEFAULT_AUTH: AuthContextValue = {
  ready: true,
  configured: false,
  user: null,
  mode: "guest",
  revision: 0,
  notice: null,
  signOut: async () => ({ error: null }),
  enterDemo: async () => ({ error: "Demo mode is not available." }),
  exitDemo: async () => ({ error: null }),
  resetDemo: async () => ({ error: "The demo session is not active." }),
  refreshProjects: () => {},
  dismissNotice: () => {},
};

export const AuthContext = createContext<AuthContextValue>(DEFAULT_AUTH);

export function useAuth(): AuthContextValue {
  return useContext(AuthContext);
}

/** Safe outside AuthProvider (tests and isolated components default to guest). */
export function useAuthRevision(): number {
  return useContext(AuthContext).revision;
}
