"use client";

import { useState, type ReactNode } from "react";
import {
  ArrowRight,
  BookOpen,
  RotateCcw,
  Check,
  ChevronDown,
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
import type { BuildSectionId } from "@/types/build";
import type {
  WorkflowStage,
  WorkflowStageStep,
  WorkflowToolId,
} from "@/types/workflow";
import { cn } from "@/lib/utils/format";
import { Button } from "@/components/ui/button";
import { SectionLabel } from "@/components/ui/card";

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

function TaskCompletionToggle({
  step,
  onToggle,
  describedBy,
  locked = false,
}: {
  step: WorkflowStageStep;
  onToggle?: (completed: boolean) => void;
  describedBy?: string;
  locked?: boolean;
}) {
  const disabled = locked || (!step.done && !step.criteriaMet);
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
  locked = false,
  lockedReason,
  onOpenTask,
  onSetTaskCompletion,
}: {
  stage: WorkflowStage;
  /** Upcoming phases can be read and explored but not completed out of order. */
  locked?: boolean;
  lockedReason?: string;
  onOpenTask?: (step: WorkflowStageStep) => void;
  onSetTaskCompletion?: (step: WorkflowStageStep, completed: boolean) => void;
}) {
  const [expandedTaskId, setExpandedTaskId] = useState<string | null>(null);
  const requiredSteps = stage.steps.filter((step) => step.required);
  const doneRequired = requiredSteps.filter((step) => step.done).length;

  function handleSetCompletion(step: WorkflowStageStep, completed: boolean) {
    onSetTaskCompletion?.(step, completed);
  }

  return (
    <div>
      <section className="min-w-0" aria-label={`${stage.title} tasks`}>
        <div className="flex items-center justify-between gap-2 pb-2">
          <SectionLabel>What to do</SectionLabel>
          <span className="font-mono text-[11px] text-ink-faint">
            {locked ? "Locked" : `${doneRequired}/${requiredSteps.length} required tasks`}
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
              ? locked
                ? "Criteria met · locked"
                : "Completed"
              : isNext
                ? "Next task"
                : step.criteriaMet && !locked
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
                    locked={locked}
                    describedBy={locked ? `${detailId}-locked` : `${detailId}-criteria`}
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
                      <span className="text-ink-faint">· {toolLabel}</span>
                    </div>
                  </div>
                </div>

                {locked ? (
                  <span id={`${detailId}-locked`} className="sr-only">
                    {lockedReason ?? "Complete the previous phase before completing this task."}
                  </span>
                ) : !step.done && !step.criteriaMet ? (
                  <span id={`${detailId}-criteria`} className="sr-only">
                    Complete the task criteria in {toolLabel} before marking this task complete.
                  </span>
                ) : null}

                {isExpanded ? (
                  <div
                    id={detailId}
                    className="animate-pop-in space-y-4 border-t border-line bg-shell/35 px-3.5 py-3.5 sm:pl-11"
                  >
                    {step.detail && step.detail !== step.description ? (
                      <p className="text-xs leading-relaxed text-ink-faint">{step.detail}</p>
                    ) : null}
                    <div className="grid gap-4 sm:grid-cols-2">
                      <div>
                        <p className="text-[11px] font-medium text-ink-muted">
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
                        <p className="text-[11px] font-medium text-ink-muted">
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
                    {locked ? (
                      <p
                        id={`${detailId}-criteria-warning`}
                        className="text-xs leading-relaxed text-ink-muted"
                      >
                        {lockedReason ?? "Complete the previous phase before completing this task."}
                      </p>
                    ) : !step.criteriaMet && !step.done ? (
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
                          disabled={locked}
                          aria-label={`Reopen task (undo completion): ${step.label}`}
                          aria-describedby={locked ? `${detailId}-criteria-warning` : undefined}
                          onClick={() => handleSetCompletion(step, false)}
                        >
                          <RotateCcw className="h-3.5 w-3.5" aria-hidden />
                          Reopen task
                        </Button>
                      ) : (
                        <Button
                          size="sm"
                          variant="secondary"
                          disabled={locked || !step.criteriaMet}
                          aria-describedby={
                            locked || !step.criteriaMet ? `${detailId}-criteria-warning` : undefined
                          }
                          onClick={() => handleSetCompletion(step, true)}
                        >
                          <Check className="h-3.5 w-3.5" aria-hidden />
                          Mark task complete
                        </Button>
                      )}
                    </div>
                  </div>
                ) : null}
              </li>
            );
          })}
        </ol>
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
