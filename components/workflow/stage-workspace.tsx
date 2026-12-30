"use client";

import { useState, type ReactNode } from "react";
import {
  ArrowRight,
  BookOpen,
  RotateCcw,
  Bot,
  Check,
  ChevronDown,
  CircleAlert,
  CircleCheck,
  CircleDashed,
  ClipboardList,
  Cpu,
  FlaskConical,
  Gauge,
  GitBranch,
  Hammer,
  LifeBuoy,
  ListChecks,
  Network,
  ShieldExclamationPoint,
  Target,
  Wrench,
  type LucideIcon,
} from "lucide-react";
import type { AssistantMessage } from "@/types/ai";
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
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, SectionLabel } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { AssistantPanel } from "@/components/assistant/assistant-panel";
import { AiProvenanceBadge } from "@/components/engineering/badges";

const TOOL_INFO: Record<
  WorkflowToolId,
  { label: string; icon: LucideIcon; description: string }
> = {
  requirements: { label: "Requirements", icon: ListChecks, description: "Project objective, requirements, and challenges." },
  architecture: { label: "Architecture", icon: Network, description: "Subsystem map and component relationships." },
  subsystems: { label: "Subsystems", icon: Network, description: "Subsystem map, dependencies, and assigned components." },
  components: { label: "Components", icon: Cpu, description: "Add, link, and assign components from the catalog." },
  compatibility: { label: "Compatibility", icon: ShieldExclamationPoint, description: "Check electrical, power, mechanical, and resource compatibility." },
  feasibility: { label: "Feasibility", icon: Gauge, description: "Check budget, tools, materials, software, skills, and time." },
  alternatives: { label: "Alternatives", icon: GitBranch, description: "Compare alternatives and restore the original design." },
  simulation: { label: "Simulation", icon: FlaskConical, description: "Run a model and save an experiment." },
  "build-plan": { label: "Build plan", icon: ClipboardList, description: "Generate and review the adaptive task plan." },
  "build-workspace": { label: "Build workspace", icon: Hammer, description: "Instructions, resources, measurements, tests, and issues." },
  troubleshooting: { label: "Troubleshooting", icon: LifeBuoy, description: "Record a problem, causes, and diagnostic steps." },
  learning: { label: "Learning", icon: BookOpen, description: "Concepts tied to your build tasks." },
  "development-roadmap": { label: "Blueprint stages", icon: Target, description: "Original blueprint stages and criteria." },
  proposals: { label: "Proposals", icon: Wrench, description: "Approve or reject design changes with an impact analysis." },
  report: { label: "Report", icon: ClipboardList, description: "Open the printable engineering report." },
};

const STATUS_LABEL: Record<WorkflowStageStatus, string> = {
  completed: "Complete",
  current: "Current stage",
  upcoming: "Upcoming",
  blocked: "Blocked",
};

const STATUS_BADGE_TONE: Record<WorkflowStageStatus, "ok" | "accent" | "neutral" | "danger"> = {
  completed: "ok",
  current: "accent",
  upcoming: "neutral",
  blocked: "danger",
};

function StatusGlyph({ status }: { status: WorkflowStageStatus }) {
  if (status === "completed") return <CircleCheck className="h-4 w-4 text-ok" aria-hidden />;
  if (status === "blocked") return <CircleAlert className="h-4 w-4 text-danger" aria-hidden />;
  if (status === "current") return <CircleDashed className="h-4 w-4 text-accent" aria-hidden />;
  return <CircleDashed className="h-4 w-4 text-ink-faint" aria-hidden />;
}

function TaskCompletionToggle({
  step,
  onToggle,
  describedBy,
}: {
  step: WorkflowStageStep;
  onToggle?: (completed: boolean) => void;
  describedBy?: string;
}) {
  const disabled = !step.done && !step.criteriaMet;
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={step.done}
      aria-label={
        step.done
          ? `Reopen task (undo completion): ${step.label}`
          : `Mark task complete: ${step.label}`
      }
      aria-disabled={disabled || undefined}
      aria-describedby={disabled ? describedBy : undefined}
      disabled={disabled}
      onClick={() => onToggle?.(!step.done)}
      className="-m-1.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-md transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50 [@media(pointer:coarse)]:-m-2.5 [@media(pointer:coarse)]:h-10 [@media(pointer:coarse)]:w-10"
    >
      <span
        aria-hidden
        className={cn(
          "flex h-5 w-5 items-center justify-center rounded-[4px] border transition-colors duration-150",
          step.done
            ? "border-ok/40 bg-ok-soft text-ok"
            : disabled
              ? "cursor-not-allowed border-line bg-surface-raised/50 text-ink-faint"
              : "border-accent/40 bg-accent/5 text-accent hover:border-accent/70 hover:bg-accent/15",
        )}
      >
        {step.done ? <Check className="h-3.5 w-3.5" aria-hidden /> : <CircleDashed className="h-3.5 w-3.5" aria-hidden />}
      </span>
    </button>
  );
}

export function StageActionPlan({
  stage,
  showProgress = false,
  onOpenTask,
  onSetTaskCompletion,
}: {
  stage: WorkflowStage;
  /** Show progress here only when the parent has no stage progress indicator. */
  showProgress?: boolean;
  onOpenTask?: (step: WorkflowStageStep) => void;
  onSetTaskCompletion?: (step: WorkflowStageStep, completed: boolean) => void;
}) {
  const [expandedTaskId, setExpandedTaskId] = useState<string | null>(null);
  const requiredSteps = stage.steps.filter((step) => step.required);
  const doneRequired = requiredSteps.filter((step) => step.done).length;
  const pendingRequired = requiredSteps.filter((step) => !step.done);

  function handleSetCompletion(step: WorkflowStageStep, completed: boolean) {
    onSetTaskCompletion?.(step, completed);
  }

  return (
    <div className="grid gap-4 lg:grid-cols-12">
      <section className="min-w-0 lg:col-span-7" aria-label={`${stage.title} tasks`}>
        <div className="flex items-center justify-between gap-2 pb-2">
          <SectionLabel>What to do</SectionLabel>
          <span className="font-mono text-[11px] text-ink-faint">
            {doneRequired}/{requiredSteps.length} required tasks
          </span>
        </div>
        <ol
          className="divide-y divide-line overflow-hidden rounded-md border border-line bg-surface"
          aria-label={`${stage.title} subtasks`}
        >
          {stage.steps.map((step, index) => {
            const isNext =
              stage.status !== "upcoming" && stage.nextStepId === step.id && !step.done;
            const isExpanded = expandedTaskId === step.id;
            const detailId = `task-${stage.id}-${step.id}`;
            const statusLabel = step.done
              ? "Completed"
              : isNext
                ? "Next task"
                : step.criteriaMet
                  ? "Ready to complete"
                  : "Upcoming";
            const toolLabel = TOOL_INFO[step.tool]?.label ?? "Tool";
            return (
              <li
                key={step.id}
                data-task-id={step.id}
                aria-current={isNext ? "step" : undefined}
                className={cn(
                  "relative transition-colors duration-150",
                  isNext ? "bg-accent/[0.045]" : isExpanded ? "bg-surface-raised/25" : "",
                )}
              >
                {isNext ? (
                  <span aria-hidden className="absolute inset-y-0 left-0 w-[2px] bg-accent" />
                ) : null}
                <div className="flex items-start gap-2.5 px-3 py-3 sm:px-3.5">
                  <TaskCompletionToggle
                    step={step}
                    describedBy={`${detailId}-criteria`}
                    onToggle={
                      onSetTaskCompletion
                        ? (completed) => handleSetCompletion(step, completed)
                        : undefined
                    }
                  />
                  <div className="min-w-0 flex-1">
                    <button
                      type="button"
                      aria-expanded={isExpanded}
                      aria-controls={detailId}
                      onClick={() => setExpandedTaskId(isExpanded ? null : step.id)}
                      className="flex w-full items-start justify-between gap-3 rounded-[3px] text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45"
                    >
                      <span className="min-w-0">
                        <span
                          className={cn(
                            "block text-[13px] font-medium leading-snug",
                            step.done ? "text-ink-muted" : "text-ink",
                          )}
                        >
                          <span className="mr-1.5 font-mono text-[11px] text-ink-faint">
                            {String(index + 1).padStart(2, "0")}
                          </span>
                          {step.label}
                        </span>
                        <span className="mt-0.5 block text-xs leading-relaxed text-ink-muted">
                          {step.description}
                        </span>
                        {step.detail && step.detail !== step.description ? (
                          <span className="mt-0.5 block text-xs leading-relaxed text-ink-faint">
                            {step.detail}
                          </span>
                        ) : null}
                      </span>
                      <ChevronDown
                        className={cn(
                          "mt-0.5 h-3.5 w-3.5 shrink-0 text-ink-faint transition-transform duration-150",
                          isExpanded && "rotate-180 text-accent",
                        )}
                        aria-hidden
                      />
                    </button>
                    <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 font-mono text-[10px]">
                      <span
                        className={cn(
                          "rounded-[3px] px-1.5 py-px",
                          step.done
                            ? "bg-ok-soft text-ok"
                            : isNext
                              ? "bg-accent/10 text-accent"
                              : "bg-surface-raised text-ink-faint",
                        )}
                      >
                        {statusLabel}
                      </span>
                      {step.done && step.completionStatus === "none" ? (
                        <span className="text-ink-faint">Verified by project data</span>
                      ) : null}
                      {step.done && step.completionStatus === "completed" ? (
                        <span className="text-ok">Completion saved</span>
                      ) : null}
                      {step.completionStatus === "reopened" ? (
                        <span className="text-warn">Reopened</span>
                      ) : null}
                      {isNext ? <span className="text-ink-faint">Current</span> : null}
                      <span className="text-ink-faint">· {toolLabel}</span>
                    </div>
                  </div>
                </div>

                {!step.done && !step.criteriaMet ? (
                  <span id={`${detailId}-criteria`} className="sr-only">
                    Complete the task criteria in {toolLabel} before marking this task complete.
                  </span>
                ) : null}

                {isExpanded ? (
                  <div
                    id={detailId}
                    className="animate-pop-in space-y-4 border-t border-line bg-shell/35 px-3.5 py-3.5 sm:pl-11"
                  >
                    <div className="grid gap-4 sm:grid-cols-2">
                      <div>
                        <p className="font-mono text-[10px] font-medium uppercase tracking-[0.1em] text-ink-faint">
                          Steps
                        </p>
                        <ol className="mt-1.5 list-decimal space-y-1 pl-4 text-xs leading-relaxed text-ink-muted">
                          {step.instructions.map((instruction, instructionIndex) => (
                            <li key={`${step.id}-instruction-${instructionIndex}`}>
                              {instruction}
                            </li>
                          ))}
                        </ol>
                      </div>
                      <div>
                        <p className="font-mono text-[10px] font-medium uppercase tracking-[0.1em] text-ink-faint">
                          Done when
                        </p>
                        <ul className="mt-1.5 space-y-1">
                          {step.criteria.map((criterion, criterionIndex) => (
                            <li
                              key={`${step.id}-criterion-${criterionIndex}`}
                              className="flex items-start gap-1.5 text-xs leading-relaxed"
                            >
                              {criterion.met ? (
                                <CircleCheck
                                  className="mt-0.5 h-3.5 w-3.5 shrink-0 text-ok"
                                  aria-hidden
                                />
                              ) : (
                                <CircleDashed
                                  className="mt-0.5 h-3.5 w-3.5 shrink-0 text-ink-faint"
                                  aria-hidden
                                />
                              )}
                              <span className={criterion.met ? "text-ink-muted" : "text-ink"}>
                                {criterion.label}
                              </span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    </div>
                    {!step.criteriaMet && !step.done ? (
                      <p
                        id={`${detailId}-criteria-warning`}
                        className="text-xs leading-relaxed text-warn"
                      >
                        Complete the criteria in {toolLabel} before marking this task complete.
                      </p>
                    ) : null}
                    <div className="flex flex-wrap items-center gap-2">
                      <Button size="sm" variant="secondary" onClick={() => onOpenTask?.(step)}>
                        {step.actionLabel}
                        <ArrowRight className="h-3.5 w-3.5" aria-hidden />
                      </Button>
                      {step.done ? (
                        <Button
                          size="sm"
                          variant="secondary"
                          aria-label={`Reopen task (undo completion): ${step.label}`}
                          onClick={() => handleSetCompletion(step, false)}
                        >
                          <RotateCcw className="h-3.5 w-3.5" aria-hidden />
                          Reopen task
                        </Button>
                      ) : (
                        <Button
                          size="sm"
                          variant="secondary"
                          disabled={!step.criteriaMet}
                          aria-describedby={
                            !step.criteriaMet ? `${detailId}-criteria-warning` : undefined
                          }
                          onClick={() => handleSetCompletion(step, true)}
                        >
                          <Check className="h-3.5 w-3.5" aria-hidden />
                          Mark task complete
                        </Button>
                      )}
                      <button
                        type="button"
                        onClick={() => setExpandedTaskId(null)}
                        className="py-1 text-xs text-ink-faint underline decoration-line underline-offset-2 hover:text-ink"
                      >
                        Back to stage overview
                      </button>
                    </div>
                  </div>
                ) : null}
              </li>
            );
          })}
        </ol>
      </section>
      <section className="min-w-0 lg:col-span-5">
        <div className="rounded-md border border-line bg-surface p-4">
          <div className="flex items-center justify-between gap-2">
            <SectionLabel>Finished when</SectionLabel>
            {showProgress ? (
              <span className="font-mono text-[11px] text-ink-faint">
                {stage.progressPercent}%
              </span>
            ) : null}
          </div>
          {showProgress ? (
            <Progress
              value={stage.progressPercent}
              label={`${stage.title} stage progress`}
              className="mt-2.5 h-1"
            />
          ) : null}
          <ul className="mt-3 space-y-2">
            {stage.criteria.map((criterion, criterionIndex) => (
              <li
                key={`${stage.id}-criterion-${criterionIndex}`}
                className="flex items-start gap-2 text-xs leading-relaxed text-ink-muted"
              >
                {criterion.met ? (
                  <CircleCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-ok" aria-hidden />
                ) : (
                  <CircleDashed className="mt-0.5 h-3.5 w-3.5 shrink-0 text-ink-faint" aria-hidden />
                )}
                <span className={criterion.met ? "text-ink-muted" : "text-ink"}>
                  {criterion.label}
                </span>
              </li>
            ))}
          </ul>
          {stage.requiredTasksComplete ? (
            <p className="mt-3 flex items-start gap-1.5 border-t border-line pt-3 text-xs leading-relaxed text-ok">
              <CircleCheck className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
              All required tasks in this stage are complete.
            </p>
          ) : (
            <p className="mt-3 border-t border-line pt-3 text-xs leading-relaxed text-ink-faint">
              {pendingRequired.length} required {pendingRequired.length === 1 ? "task" : "tasks"} left
              {pendingRequired.length > 0
                ? `: ${pendingRequired.slice(0, 2).map((s) => s.label).join("; ")}${
                    pendingRequired.length > 2 ? ` +${pendingRequired.length - 2} more` : ""
                  }`
                : "."}
            </p>
          )}
        </div>
      </section>
    </div>
  );
}

export interface StageToolRenderOptions {
  buildSection: BuildSectionId | null;
  taskId: string | null;
}

export function StageToolWorkbench({
  stage,
  initialTool = null,
  initialBuildSection = null,
  initialTaskId = null,
  renderTool,
}: {
  stage: WorkflowStage;
  initialTool?: WorkflowToolId | null;
  initialBuildSection?: BuildSectionId | null;
  initialTaskId?: string | null;
  renderTool: (tool: WorkflowToolId, options: StageToolRenderOptions) => ReactNode;
}) {
  const toolOptions = Array.from(
    new Set<WorkflowToolId>([
      ...(initialTool ? [initialTool] : []),
      stage.primaryTool,
      ...stage.relatedTools,
    ]),
  );
  const [selectedTool, setSelectedTool] = useState<WorkflowToolId>(
    initialTool && toolOptions.includes(initialTool) ? initialTool : stage.primaryTool,
  );
  const activeTool = toolOptions.includes(selectedTool) ? selectedTool : stage.primaryTool;
  const toolInfo = TOOL_INFO[activeTool];
  const ToolIcon = toolInfo.icon;

  return (
    <div className="space-y-3">
      {toolOptions.length > 1 ? (
        <div
          className="inline-flex max-w-full flex-wrap gap-0.5 rounded-md border border-line bg-surface-subtle p-1"
          role="group"
          aria-label="Stage work tools"
        >
          {toolOptions.map((tool) => {
            const info = TOOL_INFO[tool];
            const Icon = info.icon;
            const isActive = tool === activeTool;
            return (
              <button
                key={tool}
                type="button"
                aria-pressed={isActive}
                onClick={() => setSelectedTool(tool)}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-[4px] border px-2.5 py-1.5 text-xs font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45",
                  isActive
                    ? "border-line bg-surface-raised text-ink"
                    : "border-transparent text-ink-muted hover:bg-surface-raised/50 hover:text-ink",
                )}
              >
                <Icon className={cn("h-3.5 w-3.5", isActive ? "text-accent" : "text-ink-faint")} aria-hidden />
                {info.label}
              </button>
            );
          })}
        </div>
      ) : null}

      <div className="flex items-center gap-1.5 font-mono text-[11px] text-ink-faint">
        <ToolIcon className="h-3.5 w-3.5 text-accent" aria-hidden />
        {toolInfo.label}
      </div>

      <div className="min-w-0" data-stage-tool={activeTool}>
        {renderTool(activeTool, {
          buildSection: activeTool === initialTool ? initialBuildSection : null,
          taskId: activeTool === initialTool ? initialTaskId : null,
        })}
      </div>
    </div>
  );
}

function NeedChips({
  title,
  items,
  icon: Icon,
  empty,
}: {
  title: string;
  items: string[];
  icon: LucideIcon;
  empty: string;
}) {
  return (
    <div>
      <p className="flex items-center gap-1.5 font-mono text-[11px] tracking-[0.01em] text-ink-faint">
        <Icon className="h-3.5 w-3.5" aria-hidden />
        {title}
      </p>
      {items.length === 0 ? (
        <p className="mt-1 text-xs text-ink-faint">{empty}</p>
      ) : (
        <div className="mt-1.5 flex flex-wrap gap-1.5">
          {items.slice(0, 12).map((item) => (
            <Badge key={item} tone="neutral" className="normal-case tracking-normal">
              {item}
            </Badge>
          ))}
          {items.length > 12 ? (
            <Badge tone="outline" className="normal-case tracking-normal">
              +{items.length - 12} more
            </Badge>
          ) : null}
        </div>
      )}
    </div>
  );
}

export function StageWorkspace({
  project,
  roadmap,
  stage,
  initialTool = null,
  initialBuildSection = null,
  initialTaskId = null,
  onAction,
  onOpenStage,
  onOpenTask,
  onSetTaskCompletion,
  onMessagesChange,
  renderTool,
}: {
  project: EngineeringProject;
  roadmap: ProjectRoadmap;
  stage: WorkflowStage;
  initialTool?: WorkflowToolId | null;
  initialBuildSection?: BuildSectionId | null;
  initialTaskId?: string | null;
  onAction: (action: WorkflowAction) => void;
  onOpenStage: (stageId: WorkflowStage["id"]) => void;
  onOpenTask?: (stageId: WorkflowStage["id"], step: WorkflowStageStep) => void;
  onSetTaskCompletion?: (
    stageId: WorkflowStage["id"],
    stepId: string,
    completed: boolean,
  ) => void;
  onOpenCurrentStage?: () => void;
  onMessagesChange: (messages: AssistantMessage[]) => void | Promise<void>;
  renderTool: (tool: WorkflowToolId, options: StageToolRenderOptions) => ReactNode;
}) {
  const [showHelp, setShowHelp] = useState(false);
  const stageIndex = roadmap.stages.findIndex((item) => item.id === stage.id);
  const nextStage = roadmap.stages[stageIndex + 1] ?? null;
  const stageTopAction = stage.nextActions[0] ?? null;
  const suggestions = [
    stageTopAction
      ? `What should I do next in the ${stage.title} stage?`
      : `Is the ${stage.title} stage complete?`,
    roadmap.attention[0]
      ? "What is blocking my project right now?"
      : "What should I learn before my next step?",
  ];

  return (
    <div className="space-y-4">
      <div className="rounded-md border border-line bg-surface bg-forge-panel p-4 sm:p-5">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <SectionLabel className="text-accent">
              Stage {String(stage.number).padStart(2, "0")} of {roadmap.totalStages}
            </SectionLabel>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <h2 className="text-xl font-semibold tracking-[-0.025em] text-ink sm:text-2xl">
                {stage.title}
              </h2>
              <Badge tone={STATUS_BADGE_TONE[stage.status]}>
                <StatusGlyph status={stage.status} />
                {STATUS_LABEL[stage.status]}
              </Badge>
            </div>
            <p className="mt-1.5 max-w-2xl text-[13px] leading-relaxed text-ink-muted">
              <span className="font-medium text-ink">Goal:</span> {stage.objective}
            </p>
            {stage.whyItMatters ? (
              <p className="mt-1.5 max-w-2xl text-xs leading-relaxed text-ink-faint">
                {stage.whyItMatters}
              </p>
            ) : null}
          </div>
          <div className="flex w-full shrink-0 flex-col gap-3 sm:w-56">
            <div>
              <div className="flex items-center justify-between font-mono text-[10px] text-ink-faint">
                <span>Stage progress</span>
                <span className="text-ink-muted">{stage.progressPercent}%</span>
              </div>
              <Progress
                value={stage.progressPercent}
                label={`${stage.title} stage progress`}
                className="mt-2 h-1.5"
              />
              <p className="mt-2 font-mono text-[10px] text-ink-faint">
                {stage.steps.filter((step) => step.required && step.done).length}/
                {stage.steps.filter((step) => step.required).length} required tasks
              </p>
            </div>
            {stage.status === "completed" && nextStage ? (
              <Button size="sm" variant="secondary" onClick={() => onOpenStage(nextStage.id)}>
                Next stage: {nextStage.title}
                <ArrowRight className="h-3.5 w-3.5" aria-hidden />
              </Button>
            ) : null}
          </div>
        </div>
      </div>

      {stage.blockerTitles.length > 0 ? (
        <div className="flex items-start gap-2 rounded-md border border-danger/25 bg-danger-soft/30 px-3 py-2.5 text-xs leading-relaxed text-ink-muted">
          <CircleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-danger" aria-hidden />
          <div>
            <span className="font-medium text-ink">Blocked: </span>
            {stage.blockerTitles.slice(0, 3).join(" · ")}
          </div>
        </div>
      ) : null}

      <Card>
        <CardContent className="p-4 sm:p-5">
          <StageActionPlan
            stage={stage}
            showProgress
            onOpenTask={onOpenTask ? (step) => onOpenTask(stage.id, step) : undefined}
            onSetTaskCompletion={
              onSetTaskCompletion
                ? (step, completed) => onSetTaskCompletion(stage.id, step.id, completed)
                : undefined
            }
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="border-b border-line pb-3 sm:pb-3.5">
          <div>
            <SectionLabel>Workbench</SectionLabel>
            <CardTitle className="mt-1">Do it here</CardTitle>
            <p className="mt-0.5 text-xs text-ink-muted">
              Everything you need for this stage. Changes save to this project.
            </p>
          </div>
          {stageTopAction ? (
            <Button size="sm" onClick={() => onAction(stageTopAction)}>
              {stageTopAction.actionLabel}
              <ArrowRight className="h-3.5 w-3.5" aria-hidden />
            </Button>
          ) : null}
        </CardHeader>
        <CardContent className="p-4 sm:p-5">
          <StageToolWorkbench
            stage={stage}
            initialTool={initialTool}
            initialBuildSection={initialBuildSection}
            initialTaskId={initialTaskId}
            renderTool={renderTool}
          />
        </CardContent>
      </Card>

      {stage.subsystems.length > 0 ||
      stage.components.length > 0 ||
      stage.tools.length > 0 ||
      stage.materials.length > 0 ? (
        <details className="rounded-md border border-line bg-surface-subtle/60 px-3.5 py-2.5">
          <summary className="cursor-pointer text-xs font-medium text-ink-muted hover:text-ink">
            What you need
          </summary>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            {stage.subsystems.length > 0 ? (
              <NeedChips title="Subsystems" items={stage.subsystems} icon={Network} empty="None tied to this stage." />
            ) : null}
            {stage.components.length > 0 ? (
              <NeedChips title="Components" items={stage.components} icon={Cpu} empty="None tied to this stage." />
            ) : null}
            {stage.tools.length > 0 ? (
              <NeedChips title="Tools" items={stage.tools} icon={Wrench} empty="No special tools required." />
            ) : null}
            {stage.materials.length > 0 ? (
              <NeedChips title="Materials" items={stage.materials} icon={CircleDashed} empty="No materials required." />
            ) : null}
          </div>
        </details>
      ) : null}

      <div className="rounded-md border border-line bg-surface-subtle/60">
        <button
          type="button"
          aria-expanded={showHelp}
          onClick={() => setShowHelp((value) => !value)}
          className="flex w-full items-center justify-between gap-2 px-3.5 py-2.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
        >
          <span className="flex flex-wrap items-center gap-2 text-xs font-medium text-ink">
            Need help?
            <AiProvenanceBadge />
          </span>
          <ChevronDown
            className={cn("h-4 w-4 text-ink-faint transition-transform", showHelp && "rotate-180")}
            aria-hidden
          />
        </button>
        {showHelp ? (
          <div className="border-t border-line p-3.5">
            <AssistantPanel
              project={project}
              messages={project.assistantHistory}
              onMessagesChange={onMessagesChange}
              suggestions={suggestions}
              workflowFocus={{
                stageId: stage.id,
                stageTitle: stage.title,
                stageObjective: stage.objective,
                nextActionTitle: stageTopAction?.title ?? null,
                nextActionDescription: stageTopAction?.description ?? null,
                blockers: stage.blockerTitles.slice(0, 4),
              }}
              className="h-[420px]"
            />
            <p className="mt-2 flex items-start gap-1.5 text-[11px] leading-relaxed text-ink-faint">
              <Bot className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
              AI explains; engineering checks decide.
            </p>
          </div>
        ) : null}
      </div>
    </div>
  );
}
