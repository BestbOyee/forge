"use client";

import Link from "next/link";
import { ArrowRight, Clock, FileText, History } from "lucide-react";
import type { EngineeringProject } from "@/types/project";
import type { ProjectRoadmap, WorkflowActivityItem } from "@/types/workflow";
import { formatDateTime } from "@/components/build/shared-ui";
import { buttonClasses } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

const KIND_GROUPS: Record<string, string> = {
  "task-completed": "Build",
  "task-reopened": "Build",
  "task-blocked": "Build",
  "task-needs-revision": "Build",
  "task-progress": "Build",
  "task-unblocked": "Build",
  "component-installed": "Design",
  "component-replaced": "Design",
  "resource-updated": "Design",
  "design-modification": "Revision",
  "measurement-recorded": "Measurement",
  "experiment-conducted": "Experiment",
  "problem-identified": "Issue",
  "issue-resolved": "Issue",
  "blueprint-updated": "Revision",
  "test-created": "Test",
  "test-completed": "Test",
  "simulation-compared": "Comparison",
  "proposal-created": "Proposal",
  "proposal-approved": "Proposal",
  "build-log": "Build log",
  "project-updated": "Project",
};

export function ActivityPanel({
  project,
  roadmap,
  onOpenItem,
}: {
  project: EngineeringProject;
  roadmap: ProjectRoadmap;
  onOpenItem: (item: WorkflowActivityItem) => void;
}) {
  const workspace = project.buildWorkspace;
  const recordTiles = [
    { label: "Measurements", value: workspace?.measurements.length ?? 0 },
    { label: "Experiments", value: project.experiments?.length ?? 0 },
    { label: "Physical tests", value: workspace?.tests.length ?? 0 },
    { label: "Open issues", value: workspace?.issues.filter((issue) => issue.status === "open" || issue.status === "investigating").length ?? 0 },
    { label: "Design revisions", value: workspace?.revisions.length ?? 0 },
    { label: "Build log entries", value: workspace?.buildLog.length ?? 0 },
  ];

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <div>
            <div className="flex items-center gap-2">
              <History className="h-4 w-4 text-accent" aria-hidden />
              <CardTitle>Project activity</CardTitle>
            </div>
            <p className="mt-1 text-sm leading-relaxed text-ink-muted">
              How this project evolved: tasks, components, simulations, measurements, tests, issues, and
              design revisions. Select an entry to open the stage where it happened.
            </p>
          </div>
          <Link
            href={`/projects/${project.id}/report`}
            className={buttonClasses({ variant: "secondary", size: "sm" })}
          >
            <FileText className="h-3.5 w-3.5" aria-hidden />
            Project report
          </Link>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
            {recordTiles.map((tile) => (
              <div key={tile.label} className="rounded-md border border-line bg-surface-subtle px-3 py-2">
                <p className="font-mono text-lg font-semibold text-ink">{tile.value}</p>
                <p className="text-[11px] leading-tight text-ink-muted">{tile.label}</p>
              </div>
            ))}
          </div>

          {roadmap.activity.length === 0 ? (
            <p className="rounded-md border border-dashed border-line px-3 py-4 text-sm text-ink-muted">
              No project activity has been recorded yet. Complete a task, save an experiment, or record a
              measurement to start the timeline.
            </p>
          ) : (
            <ol className="space-y-2.5">
              {roadmap.activity.map((item) => (
                <li
                  key={item.id}
                  className="flex flex-col gap-2 rounded-md border border-line bg-surface-subtle px-3.5 py-3 sm:flex-row sm:items-start sm:justify-between"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge tone="neutral">{KIND_GROUPS[item.kind] ?? "Project"}</Badge>
                      <span className="flex items-center gap-1 font-mono text-[10px] text-ink-faint">
                        <Clock className="h-3 w-3" aria-hidden />
                        {formatDateTime(item.at)}
                      </span>
                    </div>
                    <p className="mt-1.5 text-sm font-medium leading-relaxed text-ink">{item.title}</p>
                    {item.detail ? (
                      <p className="mt-0.5 text-xs leading-relaxed text-ink-muted">{item.detail}</p>
                    ) : null}
                  </div>
                  <button
                    type="button"
                    onClick={() => onOpenItem(item)}
                    className="inline-flex shrink-0 items-center gap-1 self-start text-xs font-medium text-accent hover:text-accent-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
                  >
                    Open in stage
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden />
                  </button>
                </li>
              ))}
            </ol>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
