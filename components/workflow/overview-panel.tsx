"use client";

import {
  ArrowRight,
  CircleAlert,
  CircleCheck,
  Clock,
  Info,
  ListChecks,
  Route,
  TriangleAlert,
} from "lucide-react";
import type { ProjectRoadmap, WorkflowAction, WorkflowAttentionItem } from "@/types/workflow";
import type { WorkflowStageId } from "@/types/workflow";
import { cn } from "@/lib/utils/format";
import { formatDateTime } from "@/components/build/shared-ui";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, SectionLabel } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";

const ATTENTION_STYLES: Record<WorkflowAttentionItem["severity"], string> = {
  critical: "border-danger/35 bg-danger-soft/45",
  warning: "border-warn/35 bg-warn-soft/45",
  info: "border-info/30 bg-info-soft/40",
};

const STRIP_STYLES: Record<string, string> = {
  completed: "border-ok/35 bg-ok-soft/45 text-ok",
  current: "border-accent/50 bg-accent/10 text-accent",
  blocked: "border-danger/40 bg-danger-soft/50 text-danger",
  upcoming: "border-line bg-surface text-ink-muted",
};

function AttentionIcon({ severity }: { severity: WorkflowAttentionItem["severity"] }) {
  if (severity === "critical") return <CircleAlert className="h-4 w-4 shrink-0 text-danger" aria-hidden />;
  if (severity === "warning") return <TriangleAlert className="h-4 w-4 shrink-0 text-warn" aria-hidden />;
  return <Info className="h-4 w-4 shrink-0 text-info" aria-hidden />;
}

export function OverviewPanel({
  roadmap,
  onAction,
  onAttention,
  onOpenStage,
  onOpenRoadmap,
  onOpenActivity,
  onOpenReport,
}: {
  roadmap: ProjectRoadmap;
  onAction: (action: WorkflowAction) => void;
  onAttention: (item: WorkflowAttentionItem) => void;
  onOpenStage: (stageId: WorkflowStageId) => void;
  onOpenRoadmap: () => void;
  onOpenActivity: () => void;
  onOpenReport: () => void;
}) {
  const currentStage = roadmap.currentStage;
  const topAction = roadmap.topAction;
  const upcomingStages = roadmap.stages.filter((stage) => stage.status === "upcoming");

  return (
    <div className="grid gap-4 lg:grid-cols-12">
      <div className="space-y-4 lg:col-span-8">
        {/* Continue your project */}
        <Card className="border-accent/35">
          <div className="p-4 sm:p-5">
            <div className="flex flex-wrap items-center gap-2">
              <ListChecks className="h-4 w-4 text-accent" aria-hidden />
              <SectionLabel className="text-accent">Continue your project</SectionLabel>
              {currentStage ? (
                <Badge tone={currentStage.status === "blocked" ? "danger" : "accent"}>
                  Stage {currentStage.number} · {currentStage.title}
                </Badge>
              ) : (
                <Badge tone="ok">Roadmap complete</Badge>
              )}
            </div>

            <h2 className="mt-2 text-lg font-semibold tracking-tight text-ink sm:text-xl">
              {topAction ? topAction.title : "All roadmap stages are complete"}
            </h2>
            <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-ink-muted">
              {topAction
                ? topAction.description
                : "Your project has no open actions. Review the report and note any remaining limitations."}
            </p>
            {topAction ? (
              <p className="mt-2 text-xs leading-relaxed text-ink-faint">
                <span className="font-medium text-ink-muted">Why this is next:</span> {topAction.whyItMatters}
              </p>
            ) : null}

            <div className="mt-4 flex flex-wrap gap-2">
              {topAction ? (
                <Button onClick={() => onAction(topAction)}>
                  {topAction.actionLabel}
                  <ArrowRight className="h-4 w-4" aria-hidden />
                </Button>
              ) : (
                <Button onClick={onOpenReport}>Open project report</Button>
              )}
              <Button variant="secondary" onClick={onOpenRoadmap}>
                <Route className="h-4 w-4" aria-hidden />
                View roadmap
              </Button>
              {currentStage ? (
                <Button variant="ghost" onClick={() => onOpenStage(currentStage.id)}>
                  Open current stage
                </Button>
              ) : null}
            </div>

            <div className="mt-4 space-y-1.5 border-t border-line pt-3">
              <div className="flex items-center justify-between text-xs text-ink-muted">
                <span>
                  {roadmap.completedStages} of {roadmap.totalStages} stages complete · {roadmap.statusLabel}
                </span>
                <span className="font-mono text-ink-faint">{roadmap.overallProgressPercent}%</span>
              </div>
              <Progress value={roadmap.overallProgressPercent} label="Overall project progress" />
              <p className="text-[11px] leading-relaxed text-ink-faint">
                Overall progress is the average of each stage&apos;s progress, calculated from recorded
                requirements, checks, experiments, tasks, tests, and issues.
              </p>
            </div>
          </div>
        </Card>

        {/* Compact engineering roadmap */}
        <Card>
          <CardHeader className="pb-3 sm:pb-3">
            <div>
              <CardTitle>Engineering roadmap</CardTitle>
            </div>
            <Button size="sm" variant="ghost" onClick={onOpenRoadmap}>
              Full roadmap
              <ArrowRight className="h-3.5 w-3.5" aria-hidden />
            </Button>
          </CardHeader>
          <CardContent>
            <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
              {roadmap.stages.map((stage) => (
                <button
                  key={stage.id}
                  type="button"
                  onClick={() => onOpenStage(stage.id)}
                  aria-label={`Open ${stage.title} stage`}
                  className={cn(
                    "min-w-[116px] flex-1 rounded-md border px-2.5 py-2 text-left transition-colors hover:border-accent/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50",
                    STRIP_STYLES[stage.status] ?? STRIP_STYLES.upcoming,
                  )}
                >
                  <span className="flex items-center justify-between gap-1 font-mono text-[10px] uppercase tracking-[0.1em]">
                    {String(stage.number).padStart(2, "0")}
                    {stage.status === "completed" ? <CircleCheck className="h-3 w-3" aria-hidden /> : null}
                  </span>
                  <span className="mt-1 block text-xs font-semibold leading-tight text-ink">{stage.title}</span>
                  <span className="mt-1 block text-[10px] leading-tight text-ink-muted">
                    {stage.status === "current"
                      ? "Current"
                      : stage.status === "blocked"
                        ? "Blocked"
                        : stage.status === "completed"
                          ? "Done"
                          : `${stage.remainingActions} left`}
                  </span>
                </button>
              ))}
            </div>
            {upcomingStages.length > 0 && currentStage ? (
              <p className="mt-2 text-[11px] leading-relaxed text-ink-faint">
                Next after {currentStage.title}: {upcomingStages[0].title}. Each stage uses the project&apos;s
                real records.
              </p>
            ) : null}
          </CardContent>
        </Card>

        {/* Attention required */}
        <Card>
          <CardHeader className="pb-3 sm:pb-3">
            <div>
              <CardTitle>Attention required</CardTitle>
              <p className="mt-1 text-xs text-ink-muted">
                Important blockers and decisions from compatibility, feasibility, build tasks, tests, and issues.
              </p>
            </div>
            <Badge tone={roadmap.attention.some((item) => item.severity === "critical") ? "danger" : "neutral"}>
              {roadmap.attention.length} {roadmap.attention.length === 1 ? "item" : "items"}
            </Badge>
          </CardHeader>
          <CardContent>
            {roadmap.attention.length === 0 ? (
              <p className="flex items-center gap-2 rounded-md border border-ok/30 bg-ok-soft/40 px-3 py-2.5 text-sm text-ink-muted">
                <CircleCheck className="h-4 w-4 shrink-0 text-ok" aria-hidden />
                No blockers were detected from the current project records.
              </p>
            ) : (
              <ul className="space-y-2">
                {roadmap.attention.slice(0, 5).map((item) => (
                  <li
                    key={item.id}
                    className={cn("flex flex-col gap-2 rounded-md border p-3 sm:flex-row sm:items-start sm:justify-between", ATTENTION_STYLES[item.severity])}
                  >
                    <div className="flex min-w-0 items-start gap-2.5">
                      <AttentionIcon severity={item.severity} />
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-ink">{item.title}</p>
                        <p className="mt-0.5 text-xs leading-relaxed text-ink-muted">{item.detail}</p>
                      </div>
                    </div>
                    <Button
                      size="sm"
                      variant="secondary"
                      className="shrink-0"
                      onClick={() => onAttention(item)}
                    >
                      {item.actionLabel}
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>

      <aside className="space-y-4 lg:col-span-4">
        <Card>
          <CardHeader className="pb-3 sm:pb-3">
            <div>
              <CardTitle>Recent activity</CardTitle>
              <p className="mt-1 text-xs text-ink-muted">The latest meaningful project events.</p>
            </div>
            <Button size="sm" variant="ghost" onClick={onOpenActivity}>
              All activity
            </Button>
          </CardHeader>
          <CardContent>
            {roadmap.activity.length === 0 ? (
              <p className="text-xs italic text-ink-faint">No activity recorded yet.</p>
            ) : (
              <ol className="space-y-3">
                {roadmap.activity.slice(0, 5).map((item) => (
                  <li key={item.id} className="border-b border-line pb-3 last:border-b-0 last:pb-0">
                    <p className="text-xs font-medium leading-relaxed text-ink">{item.title}</p>
                    {item.detail ? (
                      <p className="mt-0.5 line-clamp-2 text-[11px] leading-relaxed text-ink-muted">{item.detail}</p>
                    ) : null}
                    <p className="mt-1 flex items-center gap-1 font-mono text-[10px] text-ink-faint">
                      <Clock className="h-3 w-3" aria-hidden />
                      {formatDateTime(item.at)}
                    </p>
                  </li>
                ))}
              </ol>
            )}
          </CardContent>
        </Card>

        <Alert tone="info" title="How FORGE guides you">
          FORGE orders actions from real project records. Compatibility conflicts, feasibility limits,
          failed tests, and blockers come before routine next steps. AI may explain an action, but it
          never marks work complete or overrides an engineering check.
        </Alert>
      </aside>
    </div>
  );
}
