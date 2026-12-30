import type { Metadata } from "next";
import { Suspense } from "react";
import { ProjectsView } from "@/components/projects/projects-view";

export const metadata: Metadata = {
  title: "My Projects",
  description: "Guest projects saved in this browser and registered cloud projects.",
};

export default function ProjectsPage() {
  return (
    <Suspense
      fallback={
        <div className="animate-pulse space-y-4" aria-hidden>
          <div className="h-20 rounded-md border border-line bg-surface" />
          <div className="h-64 rounded-md border border-line bg-surface" />
        </div>
      }
    >
      <ProjectsView />
    </Suspense>
  );
}
