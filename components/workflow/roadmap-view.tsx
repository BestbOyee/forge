"use client";

import type { ReactNode } from "react";
import {
  ArrowRight,
  Check,
  ChevronDown,
  ChevronRight,
  CircleAlert,
  CircleCheck,
  CircleDashed,
  Play,
} from "lucide-react";
import type { BuildSectionId } from "@/types/build";
import type { BuildTask } from "@/types/blueprint";
import type {
  ProjectRoadmap,
  WorkflowAction,
  WorkflowStage,
  WorkflowStageId,
  WorkflowStageStatus,
  WorkflowStageStep,
  WorkflowToolId,
} from "@/types/workflow";
import {
  deriveTaskState,
  findNextActionableTask,
  findStepForAction,
} from "@/lib/workflow/task-state";
import { cn } from "@/lib/utils/format";
import { Badge, type BadgeTone } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { SectionLabel } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import {
  TaskStateBadge,
  TaskWorkspaceView,
  type StageToolRenderOptions,
} from "./stage-workspace";

const STATUS_LABELS: Record<WorkflowStageStatus, string> = {
  completed: "Completed",
  current: "Current",
  upcoming: "Upcoming",
  blocked: "Blocked",
};

const STATUS_ARIA_LABELS: Record<WorkflowStageStatus, string> = {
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

function PhaseStatusIcon({ status }: { status: WorkflowStageStatus }) {
  if (status === "completed") return <Check className="h-3.5 w-3.5" aria-hidden />;
  if (status === "blocked") return <CircleAlert className="h-3.5 w-3.5" aria-hidden />;
  if (status === "upcoming") return <CircleDashed className="h-3.5 w-3.5" aria-hidden />;
  return <Play className="h-3 w-3" aria-hidden />;
}

function PhaseNavItem({
  stage,
  expanded,
  nextStep,
  onToggle,
  onOpenTask,
}: {
  stage: WorkflowStage;
  expanded: boolean;
  nextStep: WorkflowStageStep | null;
  onToggle: () => void;
  onOpenTask: (stageId: WorkflowStageId, step: WorkflowStageStep) => void;
}) {
  const detailId = `roadmap-stage-${stage.id}`;
  const requiredSteps = stage.steps.filter((step) => step.required);
  const doneRequired = requiredSteps.filter((step) => step.done).length;

  return (
    <li
      className={cn(
        "relative min-w-0 rounded-lg border transition-colors",
        expanded
          ? "border-line bg-surface-raised/70 shadow-[0_1px_0_0_rgb(255_255_255/0.03)_inset]"
          : "border-transparent hover:border-line/80 hover:bg-surface-raised/35",
        stage.status === "current" && !expanded && "border-accent/25 bg-accent/[0.045]",
      )}
    >
      <button
        type="button"
        aria-expanded={expanded}
        aria-controls={detailId}
        aria-label={`${expanded ? "Collapse" : "Expand"} ${stage.title} stage, ${STATUS_ARIA_LABELS[stage.status]}`}
        onClick={onToggle}
        className="group w-full rounded-lg px-2.5 py-2.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45"
      >
        <div className="flex items-center gap-2">
          <span
            aria-hidden
            className={cn(
              "flex h-6 w-6 shrink-0 items-center justify-center rounded-md border font-mono text-[10px] font-medium transition-colors",
              STATUS_NODE_STYLES[stage.status],
            )}
          >
            {stage.status === "current" ? (
              String(stage.number).padStart(2, "0")
            ) : (
              <PhaseStatusIcon status={stage.status} />
            )}
          </span>
          <span className="min-w-0 flex-1 truncate text-[13px] font-medium text-ink">
            {stage.title}
          </span>
          <Badge tone={STATUS_TONES[stage.status]}>{STATUS_LABELS[stage.status]}</Badge>
          <ChevronRight
            className={cn(
              "h-3.5 w-3.5 shrink-0 text-ink-faint transition-transform duration-150",
              expanded && "rotate-90 text-accent",
            )}
            aria-hidden
          />
        </div>
        <div className="ml-8 mt-2 flex items-center gap-2">
          <Progress
            value={requiredSteps.length === 0 ? 0 : (doneRequired / requiredSteps.length) * 100}
            label={`${stage.title} task progress`}
            tone={stage.status === "completed" ? "ok" : "accent"}
            className="h-1 flex-1"
          />
          <span className="shrink-0 font-mono text-[10px] text-ink-faint">
            {doneRequired}/{requiredSteps.length} tasks
          </span>
        </div>
      </button>
      {nextStep ? (
        <div className="mx-2.5 mb-2.5 flex items-center justify-between gap-2 border-t border-line/70 pl-7 pt-2">
          <span className="min-w-0 truncate text-[11px] text-ink-muted">
            Next: {nextStep.label}
          </span>
          <button
            type="button"
            onClick={() => onOpenTask(stage.id, nextStep)}
            aria-label={`Continue ${stage.title}: ${nextStep.label}`}
            className="inline-flex min-h-8 shrink-0 items-center gap-1 rounded-md border border-accent/35 bg-accent/10 px-2 py-1 text-[11px] font-medium text-accent transition-colors hover:border-accent/55 hover:bg-accent/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45"
          >
            Continue
            <ArrowRight className="h-3 w-3" aria-hidden />
          </button>
        </div>
      ) : null}
    </li>
  );
}

function PhaseWorkspacePanel({
  roadmap,
  stage,
  stageIndex,
  buildTasks,
  onOpenTask,
  onSelectStage,
  onOpenAction,
}: {
  roadmap: ProjectRoadmap;
  stage: WorkflowStage;
  stageIndex: number;
  buildTasks: ReadonlyArray<BuildTask>;
  onOpenTask: (stageId: WorkflowStageId, step: WorkflowStageStep) => void;
  onSelectStage: (stageId: WorkflowStageId) => void;
  onOpenAction: (action: WorkflowAction) => void;
}) {
  const detailId = `roadmap-stage-${stage.id}`;
  const requiredSteps = stage.steps.filter((step) => step.required);
  const doneRequired = requiredSteps.filter((step) => step.done).length;
  const pendingRequired = requiredSteps.filter((step) => !step.done);
  const nextStage = roadmap.stages[stageIndex + 1] ?? null;
  const previousStage = stageIndex > 0 ? roadmap.stages[stageIndex - 1] ?? null : null;
  const nextTarget = findNextActionableTask(roadmap, buildTasks);
  const nextStep =
    stage.status !== "upcoming" && nextTarget?.stage.id === stage.id ? nextTarget.step : null;
  const resolveActions = stage.nextActions
    .filter((action) => action.id !== "final-report")
    .slice(0, 2);

  return (
    <article
      id={detailId}
      className="animate-pop-in min-w-0 overflow-hidden rounded-xl border border-line bg-surface shadow-[var(--shadow-panel)]"
    >
      <header className="relative border-b border-line bg-forge-panel p-4 sm:p-5">
        <span
          aria-hidden
          className={cn(
            "absolute inset-y-0 left-0 w-[2px]",
            stage.status === "completed"
              ? "bg-ok/70"
              : stage.status === "blocked"
                ? "bg-danger/70"
                : "bg-accent",
          )}
        />
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono text-[10.5px] font-medium uppercase tracking-[0.12em] text-accent">
            Phase {String(stage.number).padStart(2, "0")}
          </span>
          <Badge tone={STATUS_TONES[stage.status]}>
            <PhaseStatusIcon status={stage.status} />
            {STATUS_LABELS[stage.status]}
          </Badge>
        </div>
        <h2 className="mt-2.5 text-lg font-semibold leading-tight tracking-[-0.03em] text-ink sm:text-[22px]">
          {stage.title}
        </h2>
        <p className="mt-1.5 max-w-2xl text-[13px] leading-relaxed text-ink-muted">
          <span className="font-medium text-ink">Objective:</span> {stage.objective}
        </p>
        <div className="mt-4 rounded-lg border border-line/80 bg-shell/45 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-mono text-[11px] text-ink-muted">
              Progress: {doneRequired} of {requiredSteps.length} tasks completed
            </p>
            {nextStep ? (
              <Button
                size="sm"
                variant="primary"
                className="min-w-0 max-w-full"
                onClick={() => onOpenTask(stage.id, nextStep)}
              >
                <span className="min-w-0 truncate">Continue: {nextStep.label}</span>
                <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden />
              </Button>
            ) : null}
          </div>
          <Progress
            value={requiredSteps.length === 0 ? 0 : (doneRequired / requiredSteps.length) * 100}
            label={`${stage.title} progress`}
            tone={stage.status === "completed" ? "ok" : "accent"}
            className="mt-2.5 h-1.5"
          />
        </div>
      </header>

      <div className="space-y-5 p-4 sm:p-5">
        {stage.blockerTitles.length > 0 ? (
          <div className="rounded-md border border-danger/25 bg-danger-soft/35 px-3 py-2.5">
            <div className="flex items-start gap-2 text-xs leading-relaxed text-ink-muted">
              <CircleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-danger" aria-hidden />
              <div className="min-w-0">
                <span className="font-medium text-ink">Blocked: </span>
                {stage.blockerTitles.slice(0, 3).join(" · ")}
              </div>
            </div>
            {resolveActions.length > 0 ? (
              <div className="mt-2 flex flex-wrap gap-1.5 pl-5">
                {resolveActions.map((action) => (
                  <Button
                    key={action.id}
                    size="sm"
                    variant="secondary"
                    onClick={() => onOpenAction(action)}
                  >
                    {action.actionLabel}
                  </Button>
                ))}
              </div>
            ) : null}
          </div>
        ) : null}

        {stage.status === "upcoming" ? (
          <p className="rounded-md border border-line bg-surface-subtle/60 px-3 py-2 text-xs leading-relaxed text-ink-muted">
            {previousStage
              ? `Complete ${previousStage.title} before completing these tasks. You can open any task to preview its requirements.`
              : "Complete the previous phase before completing these tasks."}
          </p>
        ) : null}

        <section aria-label={`${stage.title} tasks`}>
          <div className="flex items-center justify-between gap-2 pb-2">
            <SectionLabel>Tasks</SectionLabel>
            <span className="font-mono text-[11px] text-ink-faint">
              {doneRequired}/{requiredSteps.length} completed
            </span>
          </div>
          <ol
            className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface-subtle/30"
            aria-label={`${stage.title} task list`}
          >
            {stage.steps.map((step, index) => {
              const derived = deriveTaskState({
                step,
                stage,
                stageIndex,
                stages: roadmap.stages,
                buildTasks,
              });
              const isNext = stage.status !== "upcoming" && nextStep?.id === step.id;
              return (
                <li key={step.id} data-task-id={step.id}>
                  <button
                    type="button"
                    data-open-task={step.id}
                    aria-current={isNext ? "step" : undefined}
                    onClick={() => onOpenTask(stage.id, step)}
                    className={cn(
                      "relative flex min-h-14 w-full items-start gap-3 px-3 py-3.5 text-left transition-colors hover:bg-surface-raised/55 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent/45 sm:px-4",
                      isNext ? "bg-accent/[0.055]" : "",
                      derived.completed ? "text-ink-muted" : "text-ink",
                    )}
                  >
                    {isNext ? (
                      <span aria-hidden className="absolute inset-y-0 left-0 w-[2px] bg-accent" />
                    ) : null}
                    <span
                      aria-hidden
                      className={cn(
                        "mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md border font-mono text-[10px] font-medium",
                        derived.completed
                          ? "border-ok/35 bg-ok-soft text-ok"
                          : derived.state === "blocked"
                            ? "border-danger/35 bg-danger-soft/50 text-danger"
                            : isNext
                              ? "border-accent/45 bg-accent/10 text-accent"
                              : "border-line bg-surface-subtle text-ink-faint",
                      )}
                    >
                      {derived.completed ? (
                        <Check className="h-3.5 w-3.5" aria-hidden />
                      ) : (
                        String(index + 1).padStart(2, "0")
                      )}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <span
                          className={cn(
                            "text-[13px] font-medium leading-snug",
                            derived.completed ? "text-ink-muted" : "text-ink",
                          )}
                        >
                          {step.label}
                        </span>
                        {isNext ? <Badge tone="accent">Next task</Badge> : null}
                        {derived.buildTask?.designReviewRequired ? (
                          <Badge tone="warn">Review needed</Badge>
                        ) : null}
                      </span>
                      <span className="mt-0.5 block text-xs leading-relaxed text-ink-muted">
                        {step.description}
                      </span>
                    </span>
                    <span className="flex shrink-0 items-center gap-2">
                      <TaskStateBadge state={derived.state} />
                      <ChevronRight className="h-3.5 w-3.5 text-ink-faint" aria-hidden />
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>
        </section>

        {stage.requiredTasksComplete ? (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-ok/25 bg-ok-soft/40 px-3.5 py-3">
            <p className="flex items-center gap-2 text-xs text-ink-muted">
              <CircleCheck className="h-4 w-4 shrink-0 text-ok" aria-hidden />
              Phase complete.
            </p>
            {nextStage ? (
              <Button size="sm" variant="secondary" onClick={() => onSelectStage(nextStage.id)}>
                Next: {nextStage.title}
                <ArrowRight className="h-3.5 w-3.5" aria-hidden />
              </Button>
            ) : null}
          </div>
        ) : pendingRequired.length > 0 && stage.status !== "upcoming" ? (
          <p className="text-xs leading-relaxed text-ink-muted">
            Finish {pendingRequired.length} required {pendingRequired.length === 1 ? "task" : "tasks"}{" "}
            to complete this phase.
          </p>
        ) : null}
      </div>
    </article>
  );
}

export function RoadmapView({
  projectId,
  projectTitle,
  roadmap,
  expandedStageId,
  activeTask,
  buildTasks,
  componentNames,
  focusTool = null,
  focusBuildSection = null,
  focusTaskId = null,
  focusNonce = 0,
  onToggleStage,
  onSelectStage,
  onOpenTask,
  onOpenAction,
  onStartBuildTask,
  onCompleteBuildTask,
  onReopenBuildTask,
  onUnblockBuildTask,
  onCompleteStep,
  onReopenStep,
  onToggleSubtask,
  onOpenSettings,
  onOpenStudio,
  renderTool,
}: {
  projectId: string;
  projectTitle: string;
  roadmap: ProjectRoadmap;
  expandedStageId: WorkflowStageId | null;
  activeTask: { stageId: WorkflowStageId; stepId: string } | null;
  buildTasks: ReadonlyArray<BuildTask>;
  componentNames?: Readonly<Record<string, string>>;
  focusTool?: WorkflowToolId | null;
  focusBuildSection?: BuildSectionId | null;
  focusTaskId?: string | null;
  focusNonce?: number;
  onToggleStage: (stageId: WorkflowStageId) => void;
  onSelectStage: (stageId: WorkflowStageId) => void;
  onOpenTask: (stageId: WorkflowStageId, step: WorkflowStageStep) => void;
  onOpenAction: (action: WorkflowAction) => void;
  onStartBuildTask: (taskId: string) => Promise<boolean>;
  onCompleteBuildTask: (taskId: string, note?: string) => Promise<boolean>;
  onReopenBuildTask: (taskId: string) => Promise<boolean>;
  onUnblockBuildTask: (taskId: string) => Promise<boolean>;
  onCompleteStep: (stageId: WorkflowStageId, stepId: string) => Promise<boolean>;
  onReopenStep: (stageId: WorkflowStageId, stepId: string) => Promise<boolean>;
  onToggleSubtask: (
    stageId: WorkflowStageId,
    stepId: string,
    subtaskId: string,
    completed: boolean,
  ) => Promise<boolean>;
  onOpenSettings: () => void;
  onOpenStudio?: (stageId: WorkflowStageId, stepId: string, componentInstanceIds?: string[]) => void;
  renderTool: (tool: WorkflowToolId, options: StageToolRenderOptions) => ReactNode;
}) {
  const expandedIndex = roadmap.stages.findIndex((stage) => stage.id === expandedStageId);
  const expandedStage = expandedIndex >= 0 ? roadmap.stages[expandedIndex] : null;
  const activeStage = activeTask
    ? roadmap.stages.find((stage) => stage.id === activeTask.stageId) ?? null
    : null;
  const activeStep =
    activeStage && activeTask
      ? activeStage.steps.find((step) => step.id === activeTask.stepId) ?? null
      : null;
  const topAction = roadmap.topAction;
  const nextTarget = findNextActionableTask(roadmap, buildTasks);
  const nextStep = nextTarget?.step ?? null;
  const topActionStep = topAction ? findStepForAction(roadmap, topAction) : null;

  if (activeStage && activeStep) {
    const taskIndex = activeStage.steps.findIndex((step) => step.id === activeStep.id);
    return (
      <div className="min-w-0">
        <TaskWorkspaceView
          key={`${activeStage.id}:${activeStep.id}`}
          projectId={projectId}
          roadmap={roadmap}
          stage={activeStage}
          stageIndex={roadmap.stages.findIndex((stage) => stage.id === activeStage.id)}
          step={activeStep}
          taskIndex={taskIndex}
          buildTasks={buildTasks}
          componentNames={componentNames}
          focusTool={focusTool}
          focusBuildSection={focusBuildSection}
          focusTaskId={focusTaskId}
          focusNonce={focusNonce}
          onBackToPhase={() => onSelectStage(activeStage.id)}
          onOpenStage={onSelectStage}
          onOpenTask={onOpenTask}
          onStartBuildTask={onStartBuildTask}
          onCompleteBuildTask={onCompleteBuildTask}
          onReopenBuildTask={onReopenBuildTask}
          onUnblockBuildTask={onUnblockBuildTask}
          onCompleteStep={onCompleteStep}
          onReopenStep={onReopenStep}
          onToggleSubtask={onToggleSubtask}
          onOpenSettings={onOpenSettings}
          onOpenStudio={onOpenStudio}
          renderTool={renderTool}
        />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <section
        aria-label="Roadmap summary"
        className="relative overflow-hidden rounded-xl border border-line bg-surface bg-forge-panel p-4 shadow-[var(--shadow-panel)] sm:p-5"
      >
        <div className="relative flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="min-w-0">
            <p className="truncate font-mono text-[10.5px] uppercase tracking-[0.1em] text-ink-faint">{projectTitle}</p>
            <h2 className="mt-1.5 text-xl font-semibold tracking-[-0.03em] text-ink sm:text-2xl">
              Engineering roadmap
            </h2>
            <p className="mt-1.5 text-xs text-ink-muted">
              {roadmap.currentStage
                ? `Current phase: ${String(roadmap.currentStage.number).padStart(2, "0")} ${roadmap.currentStage.title}`
                : "Roadmap complete"}{" "}
              · {roadmap.completedStages} of {roadmap.totalStages} phases complete
            </p>
          </div>
          <div className="w-full shrink-0 rounded-lg border border-line/80 bg-shell/45 p-3 lg:w-64">
            <div className="flex items-center justify-between gap-2 font-mono text-[11px]">
              <span className="text-ink-faint">Overall progress</span>
              <span className="font-medium text-ink">{roadmap.overallProgressPercent}%</span>
            </div>
            <Progress
              value={roadmap.overallProgressPercent}
              label="Roadmap overall progress"
              className="mt-2 h-1.5"
            />
          </div>
        </div>
        <div className="relative mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3.5">
          <p className="min-w-0 text-xs leading-relaxed text-ink-muted">
            <span className="font-medium text-ink">Next: </span>
            {topAction
              ? topAction.title
              : roadmap.currentStageId === null
                ? "Review and export your engineering report."
                : "No next action is ready. Resolve the blockers in the current phase."}
          </p>
          {topAction && topAction.tool !== "report" && topActionStep ? (
            <Button size="sm" variant="primary" onClick={() => onOpenAction(topAction)}>
              {topAction.actionLabel}
              <ArrowRight className="h-3.5 w-3.5" aria-hidden />
            </Button>
          ) : null}
        </div>
      </section>

      <div className="grid min-w-0 grid-cols-1 items-start gap-4 lg:grid-cols-[248px_minmax(0,1fr)] xl:grid-cols-[264px_minmax(0,1fr)]">
        <aside className="min-w-0 rounded-xl border border-line bg-surface p-2 shadow-[var(--shadow-panel)] lg:sticky lg:top-[72px]">
          <div className="flex items-center justify-between gap-2 px-2.5 pb-2 pt-2">
            <SectionLabel>Phases</SectionLabel>
            <span className="font-mono text-[10px] text-ink-faint">
              {String(roadmap.totalStages).padStart(2, "0")} total
            </span>
          </div>
          <ol className="min-w-0 space-y-0.5" aria-label="Project stages">
            {roadmap.stages.map((stage) => (
              <PhaseNavItem
                key={stage.id}
                stage={stage}
                expanded={expandedStageId === stage.id}
                nextStep={
                  stage.status !== "upcoming" && nextTarget?.stage.id === stage.id
                    ? nextTarget.step
                    : null
                }
                onToggle={() => onToggleStage(stage.id)}
                onOpenTask={onOpenTask}
              />
            ))}
          </ol>
        </aside>

        <div className="min-w-0">
          {expandedStage ? (
            <PhaseWorkspacePanel
              key={expandedStage.id}
              roadmap={roadmap}
              stage={expandedStage}
              stageIndex={expandedIndex}
              buildTasks={buildTasks}
              onOpenTask={onOpenTask}
              onSelectStage={onSelectStage}
              onOpenAction={onOpenAction}
            />
          ) : (
            <div className="flex min-h-56 flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-line bg-surface-subtle/40 px-6 py-12 text-center">
              <span className="flex h-9 w-9 items-center justify-center rounded-lg border border-line bg-surface-raised text-ink-faint">
                <ChevronDown className="h-4 w-4" aria-hidden />
              </span>
              <p className="text-sm font-medium text-ink">Select a phase</p>
              <p className="max-w-sm text-[13px] leading-relaxed text-ink-muted">
                Choose a phase to see its objective and tasks.
              </p>
            </div>
          )}
          {expandedStage && nextStep && nextTarget?.stage.id === expandedStage.id ? (
            <p className="sr-only">
              Next task in {expandedStage.title}: {nextStep.label}.
            </p>
          ) : null}
        </div>
      </div>
    </div>
  );
}
