import type { Metadata } from "next";
import { Suspense } from "react";
import { PageHeader } from "@/components/layout/page-header";
import { NewProjectWizard } from "@/components/forms/new-project-wizard";

export const metadata: Metadata = {
  title: "Idea Studio",
  description:
    "Turn a rough engineering idea into a reviewed problem definition, subsystem architecture, preliminary components, and a deterministic feasibility report.",
};

function WizardFallback() {
  return (
    <div className="mx-auto max-w-4xl animate-pulse space-y-4" aria-hidden>
      <div className="h-9 w-full max-w-md rounded bg-surface-raised" />
      <div className="h-96 rounded-md border border-line bg-surface" />
    </div>
  );
}

export default function NewProjectPage() {
  return (
    <div>
      <PageHeader
        eyebrow="Idea Studio"
        title="Start a new engineering project"
        description="Describe your idea in plain language and add what you know about your constraints. FORGE asks a few targeted questions, defines the engineering problem and challenges, builds a subsystem architecture and component list, then checks feasibility with its deterministic engine."
      />
      <Suspense fallback={<WizardFallback />}>
        <NewProjectWizard />
      </Suspense>
    </div>
  );
}
