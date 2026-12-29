"use client";

import Link from "next/link";
import { Alert } from "@/components/ui/alert";
import { useAuth } from "./auth-context";
import { useHydrated } from "./use-hydrated";

/**
 * Clear guest-mode or cloud-account notice.
 * Never implies that guest data syncs automatically across devices.
 */
export function AccountModeNotice({
  className,
  showRegistered = false,
}: {
  className?: string;
  showRegistered?: boolean;
}) {
  const { ready, mode, user, configured } = useAuth();
  const hydrated = useHydrated();
  if (!hydrated || !ready) return null;

  if (mode === "demo") {
    return (
      <Alert tone="warn" title="DEMO session" className={className}>
        This is a public demo workspace. Demo changes stay in this browser and are isolated from
        guest and registered projects. Use Reset demo in the DEMO bar to restore the example
        project.
      </Alert>
    );
  }

  if (user) {
    if (!showRegistered) return null;
    return (
      <Alert tone="ok" title="Cloud account" className={className}>
        Signed in as {user.email || "your account"}. Projects are saved to your account and
        available when you sign in on any device.
      </Alert>
    );
  }

  return (
    <Alert tone="info" title="Guest mode" className={className}>
      Guest projects are saved in this browser only. They do not sync to other devices.{" "}
      <Link
        href="/account?mode=signup"
        className="font-medium text-accent underline-offset-2 hover:underline"
      >
        Create an account
      </Link>{" "}
      to save projects to your account and import guest projects, or{" "}
      <Link
        href="/account?mode=signin"
        className="font-medium text-accent underline-offset-2 hover:underline"
      >
        sign in
      </Link>
      .{!configured ? " Accounts are not configured on this server yet." : ""}
    </Alert>
  );
}
