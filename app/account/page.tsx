import type { Metadata } from "next";
import { Suspense } from "react";
import { AccountView } from "@/components/auth/account-view";

export const metadata: Metadata = {
  title: "Account",
  description: "Continue as a guest, sign in, or create a FORGE account.",
};

export default function AccountPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-3xl animate-pulse space-y-4" aria-hidden>
          <div className="h-16 rounded bg-surface-raised" />
          <div className="h-72 rounded-md border border-line bg-surface" />
        </div>
      }
    >
      <AccountView />
    </Suspense>
  );
}
