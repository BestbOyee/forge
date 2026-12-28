"use client";

import Link from "next/link";
import { ArrowRight, FileText, Hammer, ShieldExclamationPoint } from "lucide-react";
import type { EngineeringProject } from "@/types/project";
import type { BuildOverview, BuildSectionId } from "@/types/build";
import { DISCIPLINE_INFO } from "@/lib/engineering/disciplines";
import { formatMeasurementValue } from "@/lib/build/units";
import { allMissingResources } from "@/lib/build/resources";
import { ensureBuildWorkspace } from "@/lib/build/workspace";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { TaskStatusBadge } from "@/components/blueprint/build-badges";
import { InlineError, InlineNotice, TestResultBadge, TestStatusBadge, formatDateTime } from "./shared-ui";

export interface OverviewSectionProps {
  project: EngineeringProject;
  overview: BuildOverview;
  onNavigate: (section: BuildSectionId, taskId?: string | null) => void;
  notice?: string | null;
  error?: string | null;
}

function StatCard({ label, value, detail }: { label: string; value: string; detail?: string }) {
  return (
    <div className="rounded-md border border-line bg-surface-subtle px-3 py-2.5">
      <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-ink-faint">{label}</p>
      <p className="mt-1 text-lg font-semibold tracking-tight text-ink">{value}</p>
      {detail ? <p className="mt-0.5 text-xs leading-relaxed text-ink-muted">{detail}</p> : null}
    </div>
  );
}

export function OverviewSection({ project, overview, onNavigate, notice, error }: OverviewSectionProps) {
  const workspace = ensureBuildWorkspace(project);
  const missing = allMissingResources(project, workspace.inventory);
  const summary = overview.progressSummary;
  const discipline = DISCIPLINE_INFO[project.discipline];

  return (
    <div className="space-y-4">
      <InlineError message={error} />
      <InlineNotice message={notice} />
      <Card>
        <CardHeader>
          <div>
            <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-ink-faint">Build overview</p>
            <CardTitle className="mt-1 text-lg">{project.title}</CardTitle>
            <CardDescription>
              {discipline.label} · {project.experienceLevel} student · {overview.currentStage ? `Current stage: ${overview.currentStage.title}` : overview.progress.totalTasks > 0 ? "All construction stages complete" : "No construction plan yet"}
            </CardDescription>
          </div>
          <Badge tone="outline">Design → Simulate → Build → Measure → Test → Improve</Badge>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="rounded-md border border-accent/35 bg-accent/10 px-4 py-3.5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-accent">Recommended next action</p>
                <p className="mt-1 text-base font-semibold text-ink">{overview.nextAction.title}</p>
                <p className="mt-1 max-w-2xl text-sm leading-relaxed text-ink-muted">{overview.nextAction.detail}</p>
              </div>
              <Button onClick={() => onNavigate(overview.nextAction.section, overview.nextAction.taskId)}>
                {overview.nextAction.taskId ? "Continue Building" : overview.nextAction.kind === "blueprint" ? "Open Build Plan" : "Go to next step"}
                <ArrowRight className="h-4 w-4" aria-hidden />
              </Button>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard
              label="Construction progress"
              value={overview.progress.constructionProgressPercent == null ? "No plan" : `${overview.progress.constructionProgressPercent}%`}
              detail={`${overview.progress.completedTasks} completed · ${overview.progress.remainingTasks} remaining`}
            />
            <StatCard
              label="Tasks"
              value={`${overview.progress.completedTasks}/${overview.progress.totalTasks}`}
              detail={`${overview.progress.inProgressTasks} in progress · ${overview.progress.readyTasks} ready · ${overview.progress.blockedTasks} blocked · ${overview.progress.needsRevisionTasks} need revision`}
            />
            <StatCard
              label="Components"
              value={`${overview.components.acquired}/${overview.components.required} acquired`}
              detail={`${overview.components.installed} installed · ${overview.components.missingNames.length} component${overview.components.missingNames.length === 1 ? "" : "s"} not yet acquired`}
            />
            <StatCard
              label="Tests & measurements"
              value={`${summary.physicalTestsPassed}/${summary.physicalTestsTotal} tests passed`}
              detail={`${summary.measurementsRecorded} measurement${summary.measurementsRecorded === 1 ? "" : "s"} · ${summary.comparisonsRecorded} comparison${summary.comparisonsRecorded === 1 ? "" : "s"}`}
            />
          </div>
          <Progress value={overview.progress.constructionProgressPercent ?? 0} label="Construction progress" />

          <div className="grid gap-4 lg:grid-cols-2">
            <section className="rounded-md border border-line bg-surface-subtle p-3.5">
              <h3 className="flex items-center gap-1.5 text-sm font-semibold text-ink">
                <Hammer className="h-4 w-4 text-accent" aria-hidden />
                Components acquired and missing
              </h3>
              <p className="mt-1 text-xs text-ink-muted">
                {overview.components.acquired} of {overview.components.required} required units acquired, {overview.components.installed} installed.
              </p>
              {overview.components.missingNames.length > 0 ? (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {overview.components.missingNames.slice(0, 12).map((name) => (
                    <Badge key={name} tone="warn">
                      Missing: {name}
                    </Badge>
                  ))}
                </div>
              ) : (
                <p className="mt-2 text-xs text-ok">All required components are acquired.</p>
              )}
              {overview.missingMaterials.length + overview.missingTools.length > 0 ? (
                <div className="mt-3 space-y-1 text-xs text-ink-muted">
                  {overview.missingMaterials.length > 0 ? <p>Materials still needed: {overview.missingMaterials.join(", ")}</p> : null}
                  {overview.missingTools.length > 0 ? <p>Tools still needed: {overview.missingTools.join(", ")}</p> : null}
                </div>
              ) : null}
              <div className="mt-3">
                <Button size="sm" variant="secondary" onClick={() => onNavigate("resources")}>
                  Track materials, tools, and alternatives
                </Button>
              </div>
            </section>

            <section className="rounded-md border border-line bg-surface-subtle p-3.5">
              <h3 className="flex items-center gap-1.5 text-sm font-semibold text-ink">
                <ShieldExclamationPoint className="h-4 w-4 text-warn" aria-hidden />
                Current blockers
              </h3>
              {overview.blockers.length === 0 ? (
                <p className="mt-2 text-xs text-ink-muted">No blockers detected from blocked tasks, high-severity issues, failed tests, or missing resources.</p>
              ) : (
                <ul className="mt-2 list-disc space-y-1 pl-4 text-xs leading-relaxed text-ink-muted">
                  {overview.blockers.map((blocker) => (
                    <li key={blocker}>{blocker}</li>
                  ))}
                </ul>
              )}
              {missing.components.length + missing.materials.length + missing.tools.length > 0 ? (
                <p className="mt-2 text-xs text-ink-faint">
                  Missing equipment details are listed with affected tasks in Materials and Tools.
                </p>
              ) : null}
            </section>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <section className="rounded-md border border-line bg-surface-subtle p-3.5">
              <h3 className="text-sm font-semibold text-ink">Latest recorded measurement</h3>
              {overview.latestMeasurement ? (
                <div className="mt-2">
                  <p className="text-xl font-semibold text-ink">{formatMeasurementValue(overview.latestMeasurement.value, overview.latestMeasurement.unit)}</p>
                  <p className="mt-1 text-sm text-ink-muted">
                    {overview.latestMeasurement.name} · {overview.latestMeasurement.valueKind} · {overview.latestMeasurement.mode}
                  </p>
                  <p className="mt-0.5 text-xs text-ink-faint">
                    {formatDateTime(overview.latestMeasurement.timestamp)}
                    {overview.latestMeasurement.conditions ? ` · ${overview.latestMeasurement.conditions}` : ""}
                  </p>
                  <Button size="sm" variant="secondary" className="mt-2" onClick={() => onNavigate("measurements")}>
                    View measurements and trends
                  </Button>
                </div>
              ) : (
                <p className="mt-2 text-xs text-ink-muted">No physical measurements recorded yet. Record real values to compare them with your simulation predictions.</p>
              )}
            </section>

            <section className="rounded-md border border-line bg-surface-subtle p-3.5">
              <h3 className="text-sm font-semibold text-ink">Most recent test results</h3>
              {overview.recentTests.length === 0 ? (
                <p className="mt-2 text-xs text-ink-muted">No physical tests created yet. Create a test to record a hypothesis, procedure, and result.</p>
              ) : (
                <ul className="mt-2 space-y-2">
                  {overview.recentTests.map((test) => (
                    <li key={test.id} className="rounded-sm border border-line bg-surface px-2.5 py-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-sm font-medium text-ink">{test.name}</span>
                        <TestStatusBadge status={test.status} />
                        {test.result ? <TestResultBadge status={test.result.status} /> : null}
                      </div>
                      {test.result ? (
                        <p className="mt-1 text-xs leading-relaxed text-ink-muted">{test.result.actualResults.slice(0, 180)}</p>
                      ) : (
                        <p className="mt-1 text-xs text-ink-faint">Iteration {test.iteration} · no result recorded yet</p>
                      )}
                    </li>
                  ))}
                </ul>
              )}
              <div className="mt-2 flex flex-wrap gap-2">
                <Button size="sm" variant="secondary" onClick={() => onNavigate("tests")}>
                  Open experiments and tests
                </Button>
                <Link href={`/projects/${project.id}/report`} className="inline-flex h-8 items-center gap-1.5 rounded-md border border-line bg-surface-raised px-3 text-xs font-medium text-ink hover:border-line-strong">
                  <FileText className="h-3.5 w-3.5" aria-hidden />
                  Export project report
                </Link>
              </div>
            </section>
          </div>

          {overview.openIssues.length > 0 ? (
            <Alert tone="warn" title={`${overview.openIssues.length} open issue${overview.openIssues.length === 1 ? "" : "s"}`}>
              <ul className="mt-1 space-y-1">
                {overview.openIssues.slice(0, 4).map((issue) => (
                  <li key={issue.id} className="flex flex-wrap items-center gap-1.5">
                    <TaskStatusBadge status={issue.severity === "critical" || issue.severity === "high" ? "blocked" : "needs-revision"} />
                    <span>{issue.title}</span>
                  </li>
                ))}
              </ul>
            </Alert>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}
