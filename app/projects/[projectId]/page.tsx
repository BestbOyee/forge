import type { Metadata } from "next";
import { Suspense } from "react";
import { ProjectWorkspace } from "@/components/projects/project-workspace";
import { WorkspaceSkeleton } from "@/components/projects/workspace-skeleton";

export const metadata: Metadata = {
  title: "Project workspace",
  description: "Review your blueprint, stages, feasibility report, and contextual assistant.",
};

async function WorkspaceLoader({ params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await params;
  return <ProjectWorkspace projectId={projectId} />;
}

export default function ProjectPage({ params }: { params: Promise<{ projectId: string }> }) {
  return (
    <Suspense fallback={<WorkspaceSkeleton />}>
      <WorkspaceLoader params={params} />
    </Suspense>
  );
}
