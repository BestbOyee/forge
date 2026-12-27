import type { Metadata } from "next";
import { Suspense } from "react";
import { PageHeader } from "@/components/layout/page-header";
import { NewProjectWizard } from "@/components/forms/new-project-wizard";

export const metadata: Metadata = {
  title: "New project",
  description: "Turn an engineering idea into a reviewed objective and preliminary blueprint.",
};

function WizardFallback() {
  return (
    <div className="mx-auto max-w-4xl animate-pulse space-y-4" aria-hidden>
      <div className="h-9 w-full max-w-md rounded bg-surface-raised" />
      <div className="h-96 rounded-lg border border-line bg-surface" />
    </div>
  );
}

export default function NewProjectPage() {
  return (
    <div>
      <PageHeader
        eyebrow="Project builder"
        title="Start a new engineering project"
        description="Describe your idea and constraints. FORGE interprets the idea with AI, lets you review the objective, then generates a preliminary blueprint with a deterministic feasibility check."
      />
      <Suspense fallback={<WizardFallback />}>
        <NewProjectWizard />
      </Suspense>
    </div>
  );
}
