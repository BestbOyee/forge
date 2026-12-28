import type { Metadata } from "next";
import { Suspense } from "react";
import { PageHeader } from "@/components/layout/page-header";
import { ComponentComparison } from "@/components/catalog/component-comparison";

export const metadata: Metadata = {
  title: "Compare components",
  description:
    "Compare engineering components side by side with verification status, sources, and project-dependent fit.",
};

export default function ComponentComparePage() {
  return (
    <div>
      <PageHeader
        eyebrow="Component intelligence"
        title="Component comparison"
        description="Compare parts with the same general purpose. See verified specifications, unavailable fields, and how each option fits your current project."
      />
      <Suspense
        fallback={
          <div className="animate-pulse space-y-4" aria-hidden>
            <div className="h-32 rounded-lg border border-line bg-surface" />
            <div className="h-64 rounded-lg border border-line bg-surface" />
          </div>
        }
      >
        <ComponentComparison />
      </Suspense>
    </div>
  );
}
