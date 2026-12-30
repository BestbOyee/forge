"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import {
  ArrowRight,
  Check,
  ChevronDown,
  ChevronRight,
  CircleAlert,
  CircleCheck,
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
import { SectionLabel } from "@/components/ui/card";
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

const STATUS_NODE_STYLES: Record<WorkflowStageStatus, string> = {
  completed: "border-ok/35 bg-ok-soft text-ok",
  current: "border-accent/50 bg-accent/10 text-accent",
  upcoming: "border-line-strong bg-surface-subtle text-ink-faint",
  blocked: "border-danger/40 bg-danger-soft text-danger",
};

function PhaseNavItem({
  stage,
  expanded,
  onToggle,
}: {
  stage: WorkflowStage;
  expanded: boolean;
  onToggle: () => void;
}) {
  const detailId = `roadmap-stage-${stage.id}`;
  const requiredSteps = stage.steps.filter((step) => step.required);
  const doneRequired = requiredSteps.filter((step) => step.done).length;

  return (
    <li>
      <h3 aria-label={stage.title} className="m-0 text-inherit">
      <button
        type="button"
        aria-expanded={expanded}
        aria-controls={detailId}
        aria-label={`${expanded ? "Collapse" : "Expand"} ${stage.title} stage, ${STATUS_LABELS[stage.status]}`}
        onClick={onToggle}
        className={cn(
          "group relative w-full rounded-md border p-3 text-left transition-[background-color,border-color] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45",
          expanded
            ? "border-line bg-surface"
            : "border-transparent hover:border-line hover:bg-surface/70",
        )}
      >
        {expanded ? (
          <span aria-hidden className="absolute inset-y-2 left-0 w-[2px] rounded-full bg-accent" />
        ) : null}
        <div className="flex items-start gap-3">
          <span
            aria-hidden
            className={cn(
              "flex h-7 w-7 shrink-0 items-center justify-center rounded-[4px] border font-mono text-[11px] font-medium",
              STATUS_NODE_STYLES[stage.status],
            )}
          >
            {stage.status === "completed" ? (
              <Check className="h-3.5 w-3.5" />
            ) : stage.status === "blocked" ? (
              <CircleAlert className="h-3.5 w-3.5" />
            ) : (
              String(stage.number).padStart(2, "0")
            )}
          </span>
          <span className="min-w-0 flex-1">
            <span className="flex items-center justify-between gap-2">
              <span
                className={cn(
                  "truncate text-[13px] font-medium",
                  stage.status === "upcoming" ? "text-ink-muted" : "text-ink",
                )}
              >
                {stage.title}
              </span>
              <span className="shrink-0 font-mono text-[10px] text-ink-faint">
                {stage.progressPercent}%
              </span>
            </span>
            <span className="mt-0.5 flex items-center justify-between gap-2">
              <span className="font-mono text-[10px] text-ink-faint">
                {STATUS_LABELS[stage.status]} · {doneRequired}/{requiredSteps.length} tasks
              </span>
              <ChevronRight
                className={cn(
                  "h-3.5 w-3.5 shrink-0 text-ink-faint transition-transform duration-150",
                  expanded && "rotate-90 text-accent",
                )}
                aria-hidden
              />
            </span>
            <Progress
              value={stage.progressPercent}
              label={`${stage.title} stage progress`}
              className="mt-2 block"
            />
          </span>
        </div>
      </button>
      </h3>
    </li>
  );
}

function PhaseWorkspacePanel({
  stage,
  nextStage,
  focusTool,
  focusBuildSection,
  focusTaskId,
  focusNonce,
  onOpenStage,
  onOpenTask,
  onSetTaskCompletion,
  renderTool,
}: {
  stage: WorkflowStage;
  nextStage: WorkflowStage | null;
  focusTool: WorkflowToolId | null;
  focusBuildSection: BuildSectionId | null;
  focusTaskId: string | null;
  focusNonce: number;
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
  const nextStep = stage.steps.find((step) => step.id === stage.nextStepId);

  return (
    <article
      id={detailId}
      className="animate-pop-in min-w-0 overflow-hidden rounded-md border border-line bg-surface"
    >
      <header className="border-b border-line bg-forge-panel p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-[11px] font-medium text-accent">
                Phase {String(stage.number).padStart(2, "0")}
              </span>
              <Badge tone={STATUS_TONES[stage.status]}>
                {STATUS_LABELS[stage.status]}
              </Badge>
              {stage.requiredTasksComplete ? (
                <span className="text-xs text-ok">All required tasks complete</span>
              ) : (
                <span className="font-mono text-[11px] text-ink-faint">
                  {pendingRequired.length} required {pendingRequired.length === 1 ? "task" : "tasks"} left
                </span>
              )}
            </div>
            <h2 className="mt-2 text-lg font-semibold leading-tight tracking-[-0.02em] text-ink sm:text-xl">
              {stage.title}
            </h2>
            <p className="mt-1.5 max-w-2xl text-[13px] leading-relaxed text-ink-muted">
              <span className="font-medium text-ink">Goal:</span> {stage.objective}
            </p>
            {nextStep && !stage.requiredTasksComplete ? (
              <p className="mt-2 flex items-start gap-1.5 text-xs text-ink-faint">
                <ArrowRight className="mt-0.5 h-3.5 w-3.5 shrink-0 text-accent" aria-hidden />
                <span>
                  <span className="text-ink-muted">Next task:</span> {nextStep.label}
                </span>
              </p>
            ) : null}
          </div>
          <div className="w-full sm:w-44">
            <div className="flex items-center justify-between gap-2 font-mono text-[10px] text-ink-faint">
              <span>Stage progress</span>
              <span className="text-ink-muted">{stage.progressPercent}%</span>
            </div>
            <Progress
              value={stage.progressPercent}
              label={`${stage.title} stage progress`}
              className="mt-2 h-1.5"
            />
          </div>
        </div>
      </header>

      <div className="space-y-5 p-4 sm:p-5">
        {stage.blockerTitles.length > 0 ? (
          <div className="flex items-start gap-2 rounded-md border border-danger/25 bg-danger-soft/40 px-3 py-2.5 text-xs leading-relaxed text-ink-muted">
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

        <div className="rounded-md border border-line bg-surface-subtle/60 p-3.5 sm:p-4">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div>
              <SectionLabel className="text-accent">Do it here</SectionLabel>
              <p className="mt-1 text-xs text-ink-faint">
                Complete the work for this stage. Every change saves to this project.
              </p>
            </div>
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
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-ok/25 bg-ok-soft/40 px-3.5 py-3">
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
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-line bg-surface-subtle/60 px-3.5 py-3">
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
    </article>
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
  const expandedIndex = roadmap.stages.findIndex((stage) => stage.id === expandedStageId);
  const expandedStage = expandedIndex >= 0 ? roadmap.stages[expandedIndex] : null;
  const nextStage =
    expandedIndex >= 0 ? (roadmap.stages[expandedIndex + 1] ?? null) : null;

  return (
    <div className="space-y-5">
      <section className="overflow-hidden rounded-md border border-line bg-surface bg-forge-panel">
        <div className="flex flex-col gap-5 p-5 sm:p-6 lg:flex-row lg:items-end lg:justify-between">
          <div className="min-w-0">
            <SectionLabel className="text-accent">Project roadmap</SectionLabel>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <h2 className="text-xl font-semibold tracking-[-0.025em] text-ink sm:text-2xl">
                Engineering roadmap
              </h2>
              <Badge
                tone={
                  currentStage
                    ? currentStage.status === "blocked"
                      ? "danger"
                      : "accent"
                    : "ok"
                }
              >
                {roadmap.statusLabel}
              </Badge>
            </div>
            <p className="mt-2 max-w-2xl text-[13px] leading-relaxed text-ink-muted">
              {roadmap.statusDetail}
            </p>
          </div>
          <div className="w-full shrink-0 lg:w-64">
            <div className="flex items-center justify-between font-mono text-[11px]">
              <span className="text-ink-faint">Overall progress</span>
              <span className="font-medium text-ink">{roadmap.overallProgressPercent}%</span>
            </div>
            <Progress
              value={roadmap.overallProgressPercent}
              label="Roadmap progress"
              className="mt-2 h-1.5"
            />
            <p className="mt-2 font-mono text-[10px] text-ink-faint">
              {roadmap.completedTasks}/{roadmap.totalTasks} tasks · {roadmap.completedStages}/
              {roadmap.totalStages} stages
            </p>
          </div>
        </div>

        {topAction ? (
          <div className="flex flex-col gap-3 border-t border-line bg-shell/50 px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
            <div className="min-w-0">
              <p className="font-mono text-[11px] font-medium text-accent">Continue your project</p>
              <p className="mt-1 text-sm font-medium text-ink">{topAction.title}</p>
              {currentStage?.status === "blocked" && currentStage.blockerTitles[0] ? (
                <p className="mt-0.5 text-xs text-danger">{currentStage.blockerTitles[0]}</p>
              ) : (
                <p className="mt-0.5 line-clamp-1 text-xs text-ink-muted">{topAction.description}</p>
              )}
            </div>
            <Button size="sm" className="shrink-0" onClick={() => onAction(topAction)}>
              {topAction.actionLabel}
              <ArrowRight className="h-3.5 w-3.5" aria-hidden />
            </Button>
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line bg-ok-soft/30 px-5 py-3.5 sm:px-6">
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
      </section>

      <div className="grid items-start gap-4 lg:grid-cols-[280px_minmax(0,1fr)] xl:grid-cols-[300px_minmax(0,1fr)]">
        <aside className="rounded-md border border-line bg-surface p-2 lg:sticky lg:top-[72px]">
          <div className="flex items-center justify-between gap-2 px-2.5 pb-2 pt-1.5">
            <SectionLabel>Phases</SectionLabel>
            <span className="font-mono text-[10px] text-ink-faint">
              {String(roadmap.totalStages).padStart(2, "0")} total
            </span>
          </div>
          <ol className="space-y-0.5" aria-label="Project stages">
            {roadmap.stages.map((stage) => (
              <PhaseNavItem
                key={stage.id}
                stage={stage}
                expanded={expandedStageId === stage.id}
                onToggle={() => onToggleStage(stage.id)}
              />
            ))}
          </ol>
        </aside>

        <div className="min-w-0">
          {expandedStage ? (
            <PhaseWorkspacePanel
              key={expandedStage.id}
              stage={expandedStage}
              nextStage={nextStage}
              focusTool={focusTool}
              focusBuildSection={focusBuildSection}
              focusTaskId={focusTaskId}
              focusNonce={focusNonce}
              onOpenStage={onToggleStage}
              onOpenTask={onOpenTask}
              onSetTaskCompletion={onSetTaskCompletion}
              renderTool={renderTool}
            />
          ) : (
            <div className="flex min-h-48 flex-col items-center justify-center gap-2 rounded-md border border-dashed border-line bg-surface-subtle/40 px-6 py-10 text-center">
              <ChevronDown className="h-4 w-4 text-ink-faint" aria-hidden />
              <p className="text-sm font-medium text-ink">Select a phase</p>
              <p className="max-w-sm text-[13px] leading-relaxed text-ink-muted">
                Choose a phase from the list to open its objective, ordered tasks, workbench,
                and completion criteria.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
