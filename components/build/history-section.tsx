"use client";

import Link from "next/link";
import { FileText, History } from "lucide-react";
import type { EngineeringProject } from "@/types/project";
import { getBuildHistory, getBuildProgressSummary } from "@/lib/build/report";
import { ensureBuildWorkspace } from "@/lib/build/workspace";
import { badgeForHistoryKind } from "./history-badge";
import { buttonClasses } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { InlineNotice, SectionIntro, formatDateTime } from "./shared-ui";

export interface HistorySectionProps {
  project: EngineeringProject;
  notice?: string | null;
}

export function HistorySection({ project, notice }: HistorySectionProps) {
  const workspace = ensureBuildWorkspace(project);
  const history = getBuildHistory(project, workspace);
  const summary = getBuildProgressSummary(project, workspace);
  const revisions = [...workspace.revisions].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  const changes = [...(project.projectChanges ?? [])].sort(
    (a, b) => Date.parse(b.approval.approvedAt) - Date.parse(a.approval.approvedAt),
  );

  return (
    <div className="space-y-4">
      <SectionIntro title="Build history and project report">
        A chronological record of meaningful project events: tasks, components, design changes, measurements, experiments,
        problems, blueprint revisions, and tests. Export the organized report from here.
      </SectionIntro>
      <InlineNotice message={notice} />
      <Card>
        <CardHeader>
          <div>
            <CardTitle>Engineering project report</CardTitle>
            <CardDescription>
              Export an organized report that separates original predictions, actual measurements, verified results,
              estimates, and unresolved issues. Use Print / Save as PDF in the report view.
            </CardDescription>
          </div>
          <Link href={`/projects/${project.id}/report`} className={buttonClasses({ size: "sm" })}>
            <FileText className="h-3.5 w-3.5" aria-hidden />
            Export project report
          </Link>
        </CardHeader>
        <CardContent>
          <div className="grid gap-2 text-xs text-ink-muted sm:grid-cols-3">
            <p>Blueprint completion: {summary.blueprintCompletionPercent == null ? "No plan" : `${summary.blueprintCompletionPercent}%`}</p>
            <p>Construction progress: {summary.constructionProgressPercent == null ? "No plan" : `${summary.constructionProgressPercent}%`}</p>
            <p>Measurements recorded: {summary.measurementsRecorded}</p>
            <p>Experiments saved: {summary.experimentsCompleted}</p>
            <p>Tests passed: {summary.physicalTestsPassed}/{summary.physicalTestsTotal}</p>
            <p>Open issues: {summary.openIssues}</p>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div>
            <CardTitle>Recorded design revisions ({revisions.length})</CardTitle>
            <CardDescription>Phase 6 approved improvements and changes, linked to blueprint versions.</CardDescription>
          </div>
        </CardHeader>
        <CardContent>
          {revisions.length === 0 ? (
            <p className="text-sm text-ink-muted">No Phase 6 improvement revisions yet. Approving an improvement proposal adds a revision here.</p>
          ) : (
            <ul className="space-y-2">
              {revisions.map((revision) => (
                <li key={revision.id} className="rounded-md border border-line bg-surface-subtle px-3 py-2.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-sm font-medium text-ink">{revision.title}</span>
                    <Badge tone="accent">{revision.kind.replace(/-/g, " ")}</Badge>
                    {revision.blueprintRevision != null ? <Badge tone="outline">Blueprint rev {revision.blueprintRevision}</Badge> : null}
                  </div>
                  <p className="mt-1 text-xs text-ink-faint">{formatDateTime(revision.createdAt)} · {revision.summary}</p>
                  <p className="mt-1 text-xs text-ink-muted">
                    Affected tasks: {revision.affectedTaskIds.length}; subsystems: {revision.affectedSubsystemIds.length}; components: {revision.affectedComponentIds.length}. {revision.snapshotNote}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <History className="h-4 w-4 text-accent" aria-hidden />
            <div>
              <CardTitle>Chronological build history ({history.length})</CardTitle>
              <CardDescription>Derived from task history, component changes, approved changes, blueprint versions, saved experiments, and workspace records.</CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {history.length === 0 ? (
            <p className="text-sm text-ink-muted">No meaningful history events yet. Start a task, record a measurement, or log build work.</p>
          ) : (
            <ol className="relative ml-2 space-y-3 border-l border-line pl-4">
              {history.map((event) => (
                <li key={event.id} className="relative">
                  <span className="absolute -left-[21px] top-1.5 h-2.5 w-2.5 rounded-full border border-canvas bg-accent" aria-hidden />
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-mono text-[10px] text-ink-faint">{formatDateTime(event.at)}</span>
                    {badgeForHistoryKind(event.kind)}
                    {event.source === "derived" ? <Badge tone="outline">derived</Badge> : null}
                  </div>
                  <p className="mt-1 text-sm font-medium text-ink">{event.title}</p>
                  {event.detail ? <p className="mt-0.5 text-xs leading-relaxed text-ink-muted">{event.detail}</p> : null}
                </li>
              ))}
            </ol>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div>
            <CardTitle>All approved project changes ({changes.length})</CardTitle>
            <CardDescription>Adaptive Engineering changes from Phase 4 and Phase 6.</CardDescription>
          </div>
        </CardHeader>
        <CardContent>
          {changes.length === 0 ? (
            <p className="text-sm text-ink-muted">No approved project changes yet.</p>
          ) : (
            <ul className="space-y-2">
              {changes.map((change) => (
                <li key={change.id} className="rounded-md border border-line bg-surface-subtle px-3 py-2.5 text-xs">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-sm font-medium text-ink">{change.title}</span>
                    <Badge tone="outline">{change.kind.replace(/-/g, " ")}</Badge>
                    <span className="text-ink-faint">{formatDateTime(change.approval.approvedAt)}</span>
                  </div>
                  <p className="mt-1 leading-relaxed text-ink-muted">{change.summary}</p>
                  {change.compatibilitySummary ? <p className="mt-1 text-ink-faint">Compatibility: {change.compatibilitySummary}</p> : null}
                  {change.feasibilitySummary ? <p className="mt-0.5 text-ink-faint">Feasibility: {change.feasibilitySummary}</p> : null}
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
