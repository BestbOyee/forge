"use client";

import { createContext, useContext } from "react";

export interface AccountUser {
  id: string;
  email: string;
  emailVerified: boolean;
}

export interface AuthContextValue {
  ready: boolean;
  configured: boolean;
  user: AccountUser | null;
  mode: "guest" | "registered";
  /** Increments when stored data should be reloaded (sign-in, sign-out, import). */
  revision: number;
  /** A non-blocking status, for example an expired session or unavailable service. */
  notice: string | null;
  signOut: () => Promise<{ error: string | null }>;
  /** Re-run project loading after sign-in, sign-out, or guest import. */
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
