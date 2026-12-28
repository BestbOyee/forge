import type { Metadata } from "next";
import { Suspense } from "react";
import { ProjectReportView } from "@/components/build/project-report-view";
import { WorkspaceSkeleton } from "@/components/projects/workspace-skeleton";

export const metadata: Metadata = {
  title: "Project report",
  description: "Organized FORGE engineering project report with predictions, measurements, tests, and unresolved issues.",
};

async function ReportLoader({ params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await params;
  return <ProjectReportView projectId={projectId} />;
}

export default function ProjectReportPage({ params }: { params: Promise<{ projectId: string }> }) {
  return (
    <Suspense fallback={<WorkspaceSkeleton />}>
      <ReportLoader params={params} />
    </Suspense>
  );
}
