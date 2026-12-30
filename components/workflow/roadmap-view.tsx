"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import {
  ArrowRight,
  Check,
  ChevronDown,
  CircleAlert,
  CircleCheck,
  CircleDashed,
} from "lucide-react";
import type { BuildSectionId } from "@/types/build";
import type { EngineeringProject } from "@/types/project";
import type {
  ProjectRoadmap,
  WorkflowAction,
  WorkflowStage,
  WorkflowStageStatus,
  WorkflowStageStep,
  WorkflowToolId,
} from "@/types/workflow";
import { cn } from "@/lib/utils/format";
import { Button, buttonClasses } from "@/components/ui/button";
import { Badge, type BadgeTone } from "@/components/ui/badge";
import { Card, SectionLabel } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import {
  StageActionPlan,
  StageToolWorkbench,
  type StageToolRenderOptions,
} from "./stage-workspace";

const STATUS_LABELS: Record<WorkflowStageStatus, string> = {
  completed: "Completed",
  current: "Current stage",
  upcoming: "Upcoming",
  blocked: "Blocked",
};

const STATUS_TONES: Record<WorkflowStageStatus, BadgeTone> = {
  completed: "ok",
  current: "accent",
  upcoming: "neutral",
  blocked: "danger",
};

const STATUS_CARD_STYLES: Record<WorkflowStageStatus, string> = {
  completed: "border-ok/25 bg-ok-soft/10",
  current: "border-accent/45 bg-surface shadow-[0_0_0_1px_rgba(255,122,26,0.08)]",
  upcoming: "border-line bg-surface",
  blocked: "border-danger/35 bg-danger-soft/15",
};

const STATUS_NODE_STYLES: Record<WorkflowStageStatus, string> = {
  completed: "border-ok/50 bg-ok-soft text-ok",
  current: "border-accent/70 bg-accent/15 text-accent",
  upcoming: "border-line-strong bg-surface-raised text-ink-muted",
  blocked: "border-danger/50 bg-danger-soft text-danger",
};

function StatusGlyph({ status }: { status: WorkflowStageStatus }) {
  if (status === "completed") return <CircleCheck className="h-3.5 w-3.5" aria-hidden />;
  if (status === "blocked") return <CircleAlert className="h-3.5 w-3.5" aria-hidden />;
  if (status === "current") return <CircleDashed className="h-3.5 w-3.5" aria-hidden />;
  return <CircleDashed className="h-3.5 w-3.5" aria-hidden />;
}

function TimelineStage({
  stage,
  expanded,
  isLast,
  nextStage,
  focusTool,
  focusBuildSection,
  focusTaskId,
  focusNonce,
  onToggle,
  onOpenStage,
  onOpenTask,
  onSetTaskCompletion,
  renderTool,
}: {
  stage: WorkflowStage;
  expanded: boolean;
  isLast: boolean;
  nextStage: WorkflowStage | null;
  focusTool: WorkflowToolId | null;
  focusBuildSection: BuildSectionId | null;
  focusTaskId: string | null;
  focusNonce: number;
  onToggle: () => void;
  onOpenStage: (stageId: WorkflowStage["id"]) => void;
  onOpenTask: (stageId: WorkflowStage["id"], step: WorkflowStageStep) => void;
  onSetTaskCompletion: (
    stageId: WorkflowStage["id"],
    stepId: string,
    completed: boolean,
  ) => void;
  renderTool: (tool: WorkflowToolId, options: StageToolRenderOptions) => ReactNode;
}) {
  const detailId = `roadmap-stage-${stage.id}`;
  const requiredSteps = stage.steps.filter((step) => step.required);
  const pendingRequired = requiredSteps.filter((step) => !step.done);
  const pendingSteps = pendingRequired.length;
  const railTone =
    stage.status === "completed"
      ? "bg-gradient-to-b from-ok/70 via-ok/35 to-line"
      : stage.status === "current"
        ? "bg-gradient-to-b from-accent/70 via-accent/25 to-line"
        : stage.status === "blocked"
          ? "bg-gradient-to-b from-danger/60 via-danger/25 to-line"
          : "bg-line";

  return (
    <li className="relative pl-10 sm:pl-12">
      {!isLast ? (
        <span aria-hidden className={cn("absolute left-[15px] top-10 -bottom-3 w-px sm:left-[19px]", railTone)} />
      ) : null}
      <span
        aria-hidden
        className={cn(
          "absolute left-0 top-2 flex h-8 w-8 items-center justify-center rounded-full border font-mono text-[11px] font-semibold sm:h-10 sm:w-10 sm:text-xs",
          STATUS_NODE_STYLES[stage.status],
        )}
      >
        {stage.status === "completed" ? (
          <Check className="h-4 w-4" aria-hidden />
        ) : stage.status === "blocked" ? (
          <CircleAlert className="h-4 w-4" aria-hidden />
        ) : (
          String(stage.number).padStart(2, "0")
        )}
      </span>

      <div className={cn("overflow-hidden rounded-xl border transition-[border-color,background-color,box-shadow]", STATUS_CARD_STYLES[stage.status])}>
        <button
          type="button"
          aria-expanded={expanded}
          aria-controls={detailId}
          aria-label={`${expanded ? "Collapse" : "Expand"} ${stage.title} stage, ${STATUS_LABELS[stage.status]}`}
          onClick={onToggle}
          className="flex w-full items-start gap-3 p-4 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50 focus-visible:ring-inset sm:p-5"
        >
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-faint">
                Stage {String(stage.number).padStart(2, "0")}
              </span>
              <Badge tone={STATUS_TONES[stage.status]}>
                <StatusGlyph status={stage.status} />
                {STATUS_LABELS[stage.status]}
              </Badge>
              {stage.requiredTasksComplete ? (
                <span className="text-xs text-ok">All required tasks complete</span>
              ) : (
                <span className="text-xs text-ink-faint">
                  {pendingSteps} required {pendingSteps === 1 ? "task" : "tasks"} left
                </span>
              )}
            </div>
            <h3 className="mt-1 text-base font-semibold tracking-tight text-ink sm:text-lg">{stage.title}</h3>
            <p className="mt-0.5 text-xs leading-relaxed text-ink-muted">
              <span className="font-medium text-ink">Goal:</span> {stage.objective}
            </p>
            {stage.status === "blocked" && stage.blockerTitles.length > 0 ? (
              <p className="mt-1 line-clamp-1 text-xs text-danger">
                Blocked: {stage.blockerTitles[0]}
              </p>
            ) : null}
            <div className="mt-2.5 flex max-w-md items-center gap-3">
              <Progress value={stage.progressPercent} label={`${stage.title} stage progress`} className="h-1 flex-1" />
              <span className="w-9 text-right font-mono text-[11px] text-ink-faint">{stage.progressPercent}%</span>
            </div>
          </div>
          <span className="flex shrink-0 flex-col items-center gap-1 pt-0.5 text-ink-faint">
            <ChevronDown
              className={cn("h-4 w-4 transition-transform duration-200", expanded && "rotate-180 text-accent")}
              aria-hidden
            />
            <span className="hidden font-mono text-[11px] uppercase tracking-[0.1em] sm:inline">
              {expanded ? "Close" : "Open"}
            </span>
          </span>
        </button>

        {expanded ? (
          <div id={detailId} className="space-y-4 border-t border-line/80 px-4 pb-4 pt-4 sm:px-5 sm:pb-5">
            {stage.blockerTitles.length > 0 ? (
              <div className="flex items-start gap-2 rounded-lg border border-danger/25 bg-danger-soft/30 px-3 py-2.5 text-xs leading-relaxed text-ink-muted">
                <CircleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-danger" aria-hidden />
                <div>
                  <span className="font-medium text-ink">Blocked: </span>
                  {stage.blockerTitles.slice(0, 3).join(" · ")}
                </div>
              </div>
            ) : null}

            <StageActionPlan
              stage={stage}
              onOpenTask={(step) => onOpenTask(stage.id, step)}
              onSetTaskCompletion={(step, completed) =>
                onSetTaskCompletion(stage.id, step.id, completed)
              }
            />

            <div className="rounded-lg border border-line bg-surface-subtle/40 p-3.5 sm:p-4">
              <div>
                <SectionLabel>Do it here</SectionLabel>
                <p className="mt-0.5 text-xs text-ink-faint">
                  Complete the work for this stage. Every change saves to this project.
                </p>
              </div>
              <div className="mt-3">
                <StageToolWorkbench
                  key={`${stage.id}:${focusNonce}:${focusTool ?? "auto"}`}
                  stage={stage}
                  initialTool={focusTool}
                  initialBuildSection={focusBuildSection}
                  initialTaskId={focusTaskId}
                  renderTool={(tool, options) => renderTool(tool, options)}
                />
              </div>
            </div>

            {stage.requiredTasksComplete ? (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-ok/30 bg-ok-soft/20 px-3.5 py-3">
                <p className="flex items-center gap-2 text-xs text-ink-muted">
                  <CircleCheck className="h-4 w-4 shrink-0 text-ok" aria-hidden />
                  All required tasks complete. This stage is complete.
                </p>
                {nextStage ? (
                  <Button size="sm" variant="secondary" onClick={() => onOpenStage(nextStage.id)}>
                    Stage complete. View {nextStage.title}
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden />
                  </Button>
                ) : null}
              </div>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-line bg-surface-subtle/40 px-3.5 py-3">
                <div className="min-w-0">
                  <p className="text-xs font-medium text-ink">Stage not complete</p>
                  <p
                    id={`stage-${stage.id}-pending-reason`}
                    className="mt-0.5 text-xs leading-relaxed text-ink-faint"
                  >
                    Finish {pendingRequired.length} required {pendingRequired.length === 1 ? "task" : "tasks"} first
                    {pendingRequired.length > 0
                      ? `: ${pendingRequired.slice(0, 2).map((step) => step.label).join("; ")}${
                          pendingRequired.length > 2 ? ` +${pendingRequired.length - 2} more` : ""
                        }`
                      : "."}
                  </p>
                </div>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled
                  aria-describedby={`stage-${stage.id}-pending-reason`}
                >
                  <Check className="h-3.5 w-3.5" aria-hidden />
                  Complete stage
                </Button>
              </div>
            )}
          </div>
        ) : null}
      </div>
    </li>
  );
}

export function RoadmapView({
  project,
  roadmap,
  expandedStageId,
  focusTool = null,
  focusBuildSection = null,
  focusTaskId = null,
  focusNonce = 0,
  onToggleStage,
  onAction,
  onOpenTask,
  onSetTaskCompletion,
  renderTool,
}: {
  project: EngineeringProject;
  roadmap: ProjectRoadmap;
  expandedStageId: WorkflowStage["id"] | null;
  focusTool?: WorkflowToolId | null;
  focusBuildSection?: BuildSectionId | null;
  focusTaskId?: string | null;
  focusNonce?: number;
  onToggleStage: (stageId: WorkflowStage["id"]) => void;
  onAction: (action: WorkflowAction) => void;
  onOpenTask: (stageId: WorkflowStage["id"], step: WorkflowStageStep) => void;
  onSetTaskCompletion: (
    stageId: WorkflowStage["id"],
    stepId: string,
    completed: boolean,
  ) => void;
  renderTool: (tool: WorkflowToolId, options: StageToolRenderOptions) => ReactNode;
}) {
  const topAction = roadmap.topAction;
  const currentStage = roadmap.currentStage;

  return (
    <div className="space-y-4">
      <Card className="overflow-hidden">
        <div className="space-y-4 p-4 sm:p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <SectionLabel className="text-accent">Project roadmap</SectionLabel>
              <div className="mt-1.5 flex flex-wrap items-center gap-2">
                <h2 className="text-xl font-semibold tracking-tight text-ink sm:text-2xl">Engineering roadmap</h2>
                <Badge tone={currentStage ? (currentStage.status === "blocked" ? "danger" : "accent") : "ok"}>
                  {roadmap.statusLabel}
                </Badge>
              </div>
              <p className="mt-1 text-xs text-ink-muted">
                {roadmap.completedTasks} of {roadmap.totalTasks} tasks complete · {roadmap.completedStages} of {roadmap.totalStages} stages · {roadmap.overallProgressPercent}%
              </p>
            </div>
            <div className="flex w-full items-center gap-3 sm:w-48">
              <Progress value={roadmap.overallProgressPercent} label="Roadmap progress" className="h-1.5 flex-1" />
            </div>
          </div>

          {topAction ? (
            <div className="flex flex-col gap-3 rounded-lg border border-accent/35 bg-accent/[0.045] p-3.5 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-accent">Continue your project</p>
                <p className="mt-1 text-sm font-semibold text-ink">{topAction.title}</p>
                {currentStage?.status === "blocked" && currentStage.blockerTitles[0] ? (
                  <p className="mt-0.5 text-xs text-danger">{currentStage.blockerTitles[0]}</p>
                ) : (
                  <p className="mt-0.5 line-clamp-2 text-xs leading-relaxed text-ink-muted">{topAction.description}</p>
                )}
              </div>
              <Button size="sm" className="shrink-0" onClick={() => onAction(topAction)}>
                {topAction.actionLabel}
                <ArrowRight className="h-3.5 w-3.5" aria-hidden />
              </Button>
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-ok/30 bg-ok-soft/25 px-3.5 py-3">
              <p className="flex items-center gap-2 text-sm text-ink-muted">
                <CircleCheck className="h-4 w-4 shrink-0 text-ok" aria-hidden />
                All stages are complete. Review the report and note any remaining limitations.
              </p>
              <Link href={`/projects/${project.id}/report`} className={buttonClasses({ size: "sm" })}>
                Open report
                <ArrowRight className="h-3.5 w-3.5" aria-hidden />
              </Link>
            </div>
          )}
        </div>

        <div className="border-t border-line p-4 sm:px-5 sm:pb-5">
          <ol className="space-y-3" aria-label="Project stages">
            {roadmap.stages.map((stage, index) => {
              const nextStage = roadmap.stages[index + 1] ?? null;
              return (
                <TimelineStage
                  key={stage.id}
                  stage={stage}
                  expanded={expandedStageId === stage.id}
                  isLast={index === roadmap.stages.length - 1}
                  nextStage={nextStage}
                  focusTool={focusTool}
                  focusBuildSection={focusBuildSection}
                  focusTaskId={focusTaskId}
                  focusNonce={focusNonce}
                  onToggle={() => onToggleStage(stage.id)}
                  onOpenStage={onToggleStage}
                  onOpenTask={onOpenTask}
                  onSetTaskCompletion={onSetTaskCompletion}
                  renderTool={renderTool}
                />
              );
            })}
          </ol>
        </div>
      </Card>
    </div>
  );
}
