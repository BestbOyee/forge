import type { Metadata } from "next";
import { Suspense } from "react";
import { DashboardView } from "@/components/dashboard/dashboard-view";

export const metadata: Metadata = {
  title: "Dashboard",
  description: "Your FORGE projects, progress, and starting points.",
};

export default function DashboardPage() {
  return (
    <Suspense
      fallback={
        <div className="animate-pulse space-y-4" aria-hidden>
          <div className="h-20 rounded-md border border-line bg-surface" />
          <div className="h-56 rounded-md border border-line bg-surface" />
        </div>
      }
    >
      <DashboardView />
    </Suspense>
  );
}
