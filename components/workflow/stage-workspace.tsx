"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CircleAlert,
  CircleCheck,
  CircleDashed,
  Clock,
  Box,
  Play,
  RotateCcw,
  ShieldExclamationPoint,
  Wrench,
} from "lucide-react";
import type { BuildSectionId } from "@/types/build";
import type { BuildTask } from "@/types/blueprint";
import type {
  ProjectRoadmap,
  WorkflowStage,
  WorkflowStageStep,
  WorkflowToolId,
} from "@/types/workflow";
import { taskOffersStudio } from "@/lib/studio/access";
import {
  TASK_STATE_LABELS,
  deriveTaskState,
  findBuildStepForTask,
  findNextActionableTask,
  type TaskBlocker,
  type TaskWorkspaceState,
} from "@/lib/workflow/task-state";
import { cn } from "@/lib/utils/format";
import { Alert } from "@/components/ui/alert";
import { Badge, type BadgeTone } from "@/components/ui/badge";
import { Button, buttonClasses } from "@/components/ui/button";
import { SectionLabel } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";

const TOOL_INFO: Record<
  WorkflowToolId,
  { label: string; description: string }
> = {
  requirements: { label: "Requirements", description: "Project objective, requirements, and challenges." },
  architecture: { label: "Architecture", description: "Subsystem map and component relationships." },
  subsystems: { label: "Subsystems", description: "Subsystem map, dependencies, and assigned components." },
  components: { label: "Components", description: "Add, link, and assign components from the catalog." },
  compatibility: { label: "Compatibility", description: "Check electrical, power, mechanical, and resource compatibility." },
  feasibility: { label: "Feasibility", description: "Check budget, tools, materials, software, skills, and time." },
  alternatives: { label: "Alternatives", description: "Compare alternatives and restore the original design." },
  simulation: { label: "Simulation Lab", description: "Run a model and save an experiment." },
  "build-plan": { label: "Build plan", description: "Generate and review the adaptive task plan." },
  "build-workspace": { label: "Build workspace", description: "Instructions, resources, measurements, tests, and issues." },
  troubleshooting: { label: "Troubleshooting", description: "Record a problem, causes, and diagnostic steps." },
  learning: { label: "Learning", description: "Concepts tied to your build tasks." },
  "development-roadmap": { label: "Blueprint stages", description: "Original blueprint stages and criteria." },
  proposals: { label: "Proposals", description: "Approve or reject design changes with an impact analysis." },
  report: { label: "Report", description: "Open the printable engineering report." },
  studio: { label: "3D Studio", description: "Arrange physical components in three dimensions and save the assembly." },
};

const STATE_TONES: Record<TaskWorkspaceState, BadgeTone> = {
  "not-started": "neutral",
  "in-progress": "accent",
  ready: "info",
  completed: "ok",
  blocked: "danger",
};

function StateIcon({ state }: { state: TaskWorkspaceState }) {
  if (state === "completed") return <CircleCheck className="h-3.5 w-3.5" aria-hidden />;
  if (state === "blocked") return <CircleAlert className="h-3.5 w-3.5" aria-hidden />;
  if (state === "ready") return <Check className="h-3.5 w-3.5" aria-hidden />;
  if (state === "in-progress") return <Clock className="h-3.5 w-3.5" aria-hidden />;
  return <CircleDashed className="h-3.5 w-3.5" aria-hidden />;
}

/** Shared text-and-icon task state badge used in the roadmap and task workspace. */
export function TaskStateBadge({ state }: { state: TaskWorkspaceState }) {
  return (
    <Badge tone={STATE_TONES[state]}>
      <StateIcon state={state} />
      {TASK_STATE_LABELS[state]}
    </Badge>
  );
}

export interface StageToolRenderOptions {
  buildSection: BuildSectionId | null;
  taskId: string | null;
}

export interface TaskWorkspaceViewProps {
  projectId: string;
  roadmap: ProjectRoadmap;
  stage: WorkflowStage;
  stageIndex: number;
  step: WorkflowStageStep;
  taskIndex: number;
  buildTasks: ReadonlyArray<BuildTask>;
  componentNames?: Readonly<Record<string, string>>;
  focusTool?: WorkflowToolId | null;
  focusBuildSection?: BuildSectionId | null;
  focusTaskId?: string | null;
  focusNonce?: number;
  onBackToPhase: () => void;
  onOpenStage: (stageId: WorkflowStage["id"]) => void;
  onOpenTask: (stageId: WorkflowStage["id"], step: WorkflowStageStep) => void;
  onStartBuildTask: (taskId: string) => Promise<boolean>;
  onCompleteBuildTask: (taskId: string, note?: string) => Promise<boolean>;
  onReopenBuildTask: (taskId: string) => Promise<boolean>;
  onUnblockBuildTask: (taskId: string) => Promise<boolean>;
  onCompleteStep: (stageId: WorkflowStage["id"], stepId: string) => Promise<boolean>;
  onReopenStep: (stageId: WorkflowStage["id"], stepId: string) => Promise<boolean>;
  onToggleSubtask: (
    stageId: WorkflowStage["id"],
    stepId: string,
    subtaskId: string,
    completed: boolean,
  ) => Promise<boolean>;
  onOpenSettings: () => void;
  onOpenStudio?: (
    stageId: WorkflowStage["id"],
    stepId: string,
    componentInstanceIds?: string[],
  ) => void;
  renderTool: (tool: WorkflowToolId, options: StageToolRenderOptions) => ReactNode;
}

export function TaskWorkspaceView({
  projectId,
  roadmap,
  stage,
  stageIndex,
  step,
  taskIndex,
  buildTasks,
  componentNames,
  focusTool = null,
  focusBuildSection = null,
  focusTaskId = null,
  focusNonce = 0,
  onBackToPhase,
  onOpenStage,
  onOpenTask,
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
}: TaskWorkspaceViewProps) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [justCompleted, setJustCompleted] = useState(false);
  const [note, setNote] = useState("");

  const derived = deriveTaskState({
    step,
    stage,
    stageIndex,
    stages: roadmap.stages,
    buildTasks,
  });
  const buildTask = derived.buildTask;
  const effectiveTool = focusTool ?? step.tool;
  const toolInfo = TOOL_INFO[effectiveTool];
  const toolLabel = toolInfo.label;
  const buildSection = focusBuildSection ?? step.buildSection;
  const embeddedTaskId = focusTaskId ?? step.taskId;
  const taskComponentIds = buildTask?.componentInstanceIds ?? [];
  const taskComponents = taskComponentIds.map((id) => ({
    id,
    name: componentNames?.[id] ?? "Component not in current design",
    inCurrentDesign: componentNames ? componentNames[id] != null : true,
  }));
  const locatableTaskComponentIds = taskComponents
    .filter((component) => component.inCurrentDesign)
    .map((component) => component.id);
  const offersStudio =
    taskOffersStudio(step, buildTask) || taskComponents.length > 0;
  const nextTarget = findNextActionableTask(roadmap, buildTasks);
  const allComplete = roadmap.currentStageId === null;
  const phaseComplete = stage.requiredTasksComplete;
  const reasonId = `task-${stage.id}-${step.id}-completion-reason`;

  function blockerTarget(blocker: TaskBlocker): { label: string; run: () => void } | null {
    if (blocker.kind === "dependency" && blocker.stageId) {
      const targetStage = roadmap.stages.find((item) => item.id === blocker.stageId);
      const targetStep =
        targetStage && blocker.stepId
          ? targetStage.steps.find((item) => item.id === blocker.stepId) ?? null
          : null;
      return {
        label: blocker.actionLabel ?? `Open ${targetStage?.title ?? "previous phase"}`,
        run: () => {
          if (targetStage && targetStep) onOpenTask(targetStage.id, targetStep);
          else onOpenStage(blocker.stageId!);
        },
      };
    }
    if (blocker.kind === "prerequisite" && blocker.taskId) {
      const target = findBuildStepForTask(roadmap, blocker.taskId);
      const prerequisiteTitle =
        buildTasks.find((item) => item.id === blocker.taskId)?.title ?? "prerequisite";
      if (!target) return null;
      return {
        label: `Open ${prerequisiteTitle}`,
        run: () => onOpenTask(target.stage.id, target.step),
      };
    }
    if (blocker.kind === "blocked" && buildTask?.blockedReason) {
      return {
        label: "Clear reported blocker",
        run: () => {
          void runAction("unblock", () => onUnblockBuildTask(buildTask.id));
        },
      };
    }
    if (blocker.kind === "revision" && buildTask) {
      return {
        label: "Reopen task",
        run: () => {
          void handleReopen();
        },
      };
    }
    if (blocker.kind === "resource") {
      return {
        label: blocker.actionLabel ?? "Open Project Settings",
        run: onOpenSettings,
      };
    }
    return null;
  }

  async function runAction(
    busyKey: string,
    action: () => Promise<boolean>,
    onSuccess?: () => void,
  ) {
    setError(null);
    setBusy(busyKey);
    try {
      const saved = await action();
      if (!saved) {
        setError("FORGE could not save this task change. Your previous saved version is unchanged.");
        return false;
      }
      onSuccess?.();
      return true;
    } catch (caught) {
      setError(
        caught instanceof Error && caught.message
          ? caught.message
          : "FORGE could not update this task.",
      );
      return false;
    } finally {
      setBusy(null);
    }
  }

  async function handleStart() {
    if (!buildTask) return;
    await runAction("start", () => onStartBuildTask(buildTask.id));
  }

  async function handleComplete() {
    if (derived.completed || busy) return;
    // Validate the same requirements again immediately before saving.
    const fresh = deriveTaskState({
      step,
      stage,
      stageIndex,
      stages: roadmap.stages,
      buildTasks,
    });
    if (!fresh.canComplete) {
      setError("Complete all required steps and resolve blockers before completing this task.");
      return;
    }
    if (buildTask) {
      await runAction(
        "complete",
        () => onCompleteBuildTask(buildTask.id, note.trim() || undefined),
        () => {
          setJustCompleted(true);
          setNote("");
        },
      );
      return;
    }
    await runAction(
      "complete",
      () => onCompleteStep(stage.id, step.id),
      () => setJustCompleted(true),
    );
  }

  async function handleReopen() {
    if (buildTask) {
      await runAction(
        "reopen",
        () => onReopenBuildTask(buildTask.id),
        () => setJustCompleted(false),
      );
      return;
    }
    await runAction(
      "reopen",
      () => onReopenStep(stage.id, step.id),
      () => setJustCompleted(false),
    );
  }

  async function handleSubtask(subtaskId: string, completed: boolean) {
    if (derived.completed) return;
    await runAction(`subtask-${subtaskId}`, () =>
      onToggleSubtask(stage.id, step.id, subtaskId, completed),
    );
  }

  const hasManualSubtasks = derived.manualSubtasks.length > 0;
  const hasValidatedSubtasks = derived.validatedSubtasks.length > 0;
  const completionDisabled = derived.completed || busy != null;
  const completeDisabled = !derived.canComplete || busy != null;

  return (
    <div className="min-w-0 space-y-3" data-task-workspace={step.id}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={onBackToPhase}
          className="inline-flex min-h-9 items-center gap-1.5 rounded-md px-1 text-xs font-medium text-ink-muted transition-colors hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden />
          Back to {stage.title} phase
        </button>
      </div>

      <article
        id={`task-workspace-${stage.id}-${step.id}`}
        className="rounded-md border border-line bg-surface"
      >
        <header className="rounded-t-md border-b border-line bg-forge-panel p-4 sm:p-5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-[11px] font-medium text-accent">
              Phase {String(stage.number).padStart(2, "0")} / Task{" "}
              {String(taskIndex + 1).padStart(2, "0")}
            </span>
            <TaskStateBadge state={derived.state} />
            <span className="font-mono text-[11px] text-ink-faint">{toolLabel}</span>
          </div>
          <h2 className="mt-2 text-lg font-semibold leading-tight tracking-[-0.02em] text-ink sm:text-xl">
            {step.label}
          </h2>
          <p className="mt-1.5 max-w-2xl text-[13px] leading-relaxed text-ink-muted">
            <span className="font-medium text-ink">Objective:</span> {step.description}
          </p>
        </header>

        <div className="space-y-5 p-4 pb-8 sm:p-5 sm:pb-10">
          {buildTask?.designReviewRequired ? (
            <Alert tone="warn" title="Design review required">
              {buildTask.designReviewReason ||
                buildTask.validityReason ||
                "The assembly changed after this work was completed. Review the task and the affected components."}
            </Alert>
          ) : null}

          {buildTask && buildTask.safetyConsiderations.length > 0 ? (
            <Alert tone="warn" title="Safety before you start">
              <ul className="space-y-1">
                {buildTask.safetyConsiderations.slice(0, 4).map((item, index) => (
                  <li key={`${index}-${item.slice(0, 24)}`} className="flex gap-2">
                    <ShieldExclamationPoint className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </Alert>
          ) : null}

          {taskComponents.length > 0 ? (
            <section aria-labelledby={`task-${step.id}-components`}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <SectionLabel id={`task-${step.id}-components`}>
                  Components in this task
                </SectionLabel>
                {onOpenStudio && locatableTaskComponentIds.length > 0 ? (
                  <Button
                    size="sm"
                    variant="secondary"
                    className="min-h-9"
                    onClick={() =>
                      onOpenStudio(stage.id, step.id, locatableTaskComponentIds)
                    }
                  >
                    <Box className="h-3.5 w-3.5" aria-hidden />
                    Open assembly in Studio
                  </Button>
                ) : null}
              </div>
              <ul className="mt-2 flex flex-wrap gap-1.5">
                {taskComponents.map((component) => (
                  <li
                    key={component.id}
                    className={cn(
                      "inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-[11px]",
                      component.inCurrentDesign
                        ? "border-line bg-surface-subtle text-ink"
                        : "border-warn/30 bg-warn-soft/25 text-warn",
                    )}
                  >
                    {component.name}
                    {!component.inCurrentDesign ? (
                      <span className="font-mono text-[10px]">review</span>
                    ) : null}
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          <section aria-labelledby={`task-${step.id}-what-to-do`}>
            <SectionLabel id={`task-${step.id}-what-to-do`}>What to do</SectionLabel>
            <ol className="mt-2 space-y-1.5">
              {step.instructions.map((instruction, index) => (
                <li
                  key={`${step.id}-instruction-${index}`}
                  className="flex gap-2.5 text-sm leading-relaxed text-ink-muted"
                >
                  <span className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-accent/35 bg-accent/10 font-mono text-[10px] text-accent">
                    {index + 1}
                  </span>
                  <span>{instruction}</span>
                </li>
              ))}
            </ol>
          </section>

          <section
            aria-label="Work area"
            className="rounded-md border border-line bg-surface-subtle/60 p-3.5 sm:p-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <Wrench className="h-3.5 w-3.5 text-accent" aria-hidden />
                <SectionLabel className="text-accent">Work area</SectionLabel>
                <span className="font-mono text-[11px] text-ink-faint">· {toolLabel}</span>
              </div>
              {step.id === "define-objective" ? (
                <Button size="sm" variant="secondary" onClick={onOpenSettings}>
                  Open Project Settings
                </Button>
              ) : null}
              {offersStudio && onOpenStudio ? (
                <Button
                  size="sm"
                  variant={step.tool === "studio" ? "primary" : "secondary"}
                  className="min-h-10 sm:min-h-8"
                  onClick={() =>
                    onOpenStudio(
                      stage.id,
                      step.id,
                      locatableTaskComponentIds.length > 0
                        ? locatableTaskComponentIds
                        : undefined,
                    )
                  }
                >
                  <Box className="h-3.5 w-3.5" aria-hidden />
                  Open 3D Studio
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden />
                </Button>
              ) : null}
            </div>
            <p className="mt-1 text-xs leading-relaxed text-ink-muted">{toolInfo.description}</p>
            {step.id === "define-objective" ? (
              <div
                role="note"
                className="mt-3 rounded-md border border-accent/30 bg-accent/[0.06] px-3.5 py-3 text-xs leading-relaxed text-ink-muted"
              >
                <p className="font-medium text-ink">How to finish this task</p>
                <ol className="mt-1.5 list-decimal space-y-1 pl-4">
                  <li>Select Open Project Settings above.</li>
                  <li>Write what the project should accomplish in Project objective.</li>
                  <li>
                    Write a result you can check in Desired outcome, for example: “The robot
                    follows the curved track without leaving it and records a short sensor log.”
                  </li>
                  <li>Select Save changes, then select Back to task.</li>
                  <li>Select Complete task. Both checks will show as met.</li>
                </ol>
              </div>
            ) : null}
            <div
              key={`${stage.id}:${step.id}:${focusNonce}:${effectiveTool}`}
              className="mt-3 min-w-0"
              data-stage-tool={effectiveTool}
            >
              {renderTool(effectiveTool, {
                buildSection,
                taskId: embeddedTaskId,
              })}
            </div>
          </section>

          {hasManualSubtasks ? (
            <section aria-labelledby={`task-${step.id}-subtasks`}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <SectionLabel id={`task-${step.id}-subtasks`}>Required subtasks</SectionLabel>
                <span className="font-mono text-[11px] text-ink-faint">
                  {derived.requirementsMet}/{derived.requirementsTotal} checked · manual
                </span>
              </div>
              <p className="mt-1 text-xs text-ink-muted">
                Check each step when you finish it. Engineering validation is still required to
                complete the task.
              </p>
              <ul className="mt-2 space-y-1.5">
                {derived.manualSubtasks.map((subtask) => (
                  <li key={subtask.id}>
                    <button
                      type="button"
                      role="checkbox"
                      aria-checked={subtask.done}
                      aria-label={
                        subtask.done
                          ? `Reopen subtask: ${subtask.label}`
                          : `Mark subtask complete: ${subtask.label}`
                      }
                      disabled={completionDisabled}
                      onClick={() => void handleSubtask(subtask.id, !subtask.done)}
                      className="flex min-h-10 w-full items-start gap-2.5 rounded-md border border-line bg-surface px-3 py-2 text-left transition-colors hover:border-line-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45 disabled:cursor-not-allowed disabled:opacity-70"
                    >
                      <span
                        aria-hidden
                        className={cn(
                          "mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-[4px] border",
                          subtask.done
                            ? "border-ok/40 bg-ok-soft text-ok"
                            : "border-accent/40 bg-accent/5 text-accent",
                        )}
                      >
                        {subtask.done ? (
                          <Check className="h-3.5 w-3.5" />
                        ) : (
                          <CircleDashed className="h-3.5 w-3.5" />
                        )}
                      </span>
                      <span
                        className={cn(
                          "text-[13px] leading-snug",
                          subtask.done ? "text-ink-muted" : "text-ink",
                        )}
                      >
                        {subtask.label}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          {hasValidatedSubtasks ? (
            <section aria-labelledby={`task-${step.id}-validation`}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <SectionLabel id={`task-${step.id}-validation`}>Validation criteria</SectionLabel>
                <span className="font-mono text-[11px] text-ink-faint">
                  {derived.validatedSubtasks.filter((item) => item.done).length}/
                  {derived.validatedSubtasks.length} met · checked from project data
                </span>
              </div>
              <ul className="mt-2 space-y-1.5">
                {derived.validatedSubtasks.map((subtask) => (
                  <li
                    key={subtask.id}
                    className="flex items-start gap-2.5 rounded-md border border-line bg-surface-subtle/60 px-3 py-2 text-[13px] leading-snug"
                  >
                    {subtask.done ? (
                      <CircleCheck className="mt-0.5 h-4 w-4 shrink-0 text-ok" aria-hidden />
                    ) : (
                      <CircleDashed className="mt-0.5 h-4 w-4 shrink-0 text-ink-faint" aria-hidden />
                    )}
                    <span className={subtask.done ? "text-ink-muted" : "text-ink"}>
                      {subtask.label}
                      <span className="sr-only">
                        {subtask.done ? " (met)" : " (not met)"}
                      </span>
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          {buildTask && step.criteria.length > 0 ? (
            <section aria-labelledby={`task-${step.id}-criteria`}>
              <SectionLabel id={`task-${step.id}-criteria`}>Completion criteria</SectionLabel>
              <p className="mt-1 text-xs text-ink-muted">
                Confirm these before you complete the task.
              </p>
              <ul className="mt-2 space-y-1">
                {step.criteria.map((criterion, index) => (
                  <li
                    key={`${step.id}-criterion-${index}`}
                    className="flex items-start gap-2 text-xs leading-relaxed"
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
            </section>
          ) : null}

          <section
            aria-label="Task completion"
            className="rounded-md border border-line bg-surface p-3.5 shadow-popover sm:p-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <SectionLabel className="text-accent">Task completion</SectionLabel>
              <TaskStateBadge state={derived.state} />
            </div>

            {!derived.completed && derived.requirementsTotal > 0 ? (
              <div className="mt-2.5 space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-xs text-ink-muted">
                  <span>
                    Required steps: {derived.requirementsMet} of {derived.requirementsTotal}{" "}
                    completed
                  </span>
                  <span className="font-mono text-[11px] text-ink-faint">
                    {Math.round((derived.requirementsMet / derived.requirementsTotal) * 100)}%
                  </span>
                </div>
                <Progress
                  value={Math.round(
                    (derived.requirementsMet / derived.requirementsTotal) * 100,
                  )}
                  label="Task requirement progress"
                  className="h-1.5"
                />
              </div>
            ) : null}

            {derived.blockers.length > 0 ? (
              <div className="mt-3 rounded-md border border-danger/25 bg-danger-soft/35 px-3 py-2.5">
                <p className="flex items-center gap-1.5 text-xs font-medium text-danger">
                  <CircleAlert className="h-3.5 w-3.5" aria-hidden />
                  Blocked
                </p>
                <ul className="mt-1.5 space-y-1.5">
                  {derived.blockers.map((blocker) => {
                    const target = blockerTarget(blocker);
                    return (
                      <li
                        key={blocker.id}
                        className="flex flex-wrap items-center justify-between gap-2 text-xs leading-relaxed text-ink-muted"
                      >
                        <span className="min-w-0">{blocker.message}</span>
                        {target ? (
                          <Button size="sm" variant="secondary" onClick={target.run}>
                            {target.label}
                          </Button>
                        ) : null}
                      </li>
                    );
                  })}
                </ul>
              </div>
            ) : null}

            {!derived.completed && derived.outstanding.length > 0 ? (
              <div className="mt-3">
                <p className="text-xs font-medium text-ink">Outstanding</p>
                <ul className="mt-1 space-y-1">
                  {derived.outstanding.slice(0, 6).map((item, index) => (
                    <li
                      key={`${index}-${item.slice(0, 24)}`}
                      className="flex items-start gap-2 text-xs leading-relaxed text-ink-muted"
                    >
                      <CircleDashed className="mt-0.5 h-3.5 w-3.5 shrink-0 text-ink-faint" aria-hidden />
                      <span>{item}</span>
                    </li>
                  ))}
                  {derived.outstanding.length > 6 ? (
                    <li className="pl-5 text-xs text-ink-faint">
                      +{derived.outstanding.length - 6} more
                    </li>
                  ) : null}
                </ul>
              </div>
            ) : null}

            {!derived.completed &&
            derived.outstanding.length === 0 &&
            derived.blockers.length === 0 ? (
              <p className="mt-3 text-xs leading-relaxed text-ink-muted">
                {derived.state === "ready"
                  ? buildTask
                    ? "Checklist complete. Complete the task to save your work."
                    : "All requirements are met. Complete the task to save your work."
                  : derived.canStart
                    ? buildTask?.status === "needs-revision"
                      ? "Start the revision to continue."
                      : "Start the task to record work, then complete it when finished."
                    : "Complete the required work to finish this task."}
              </p>
            ) : null}

            {!derived.completed && derived.state !== "ready" && !derived.canStart ? (
              <p id={reasonId} className="mt-2 text-xs leading-relaxed text-ink-muted">
                {derived.blockers.length > 0
                  ? "Resolve the blocker above to continue."
                  : derived.outstanding.length > 0
                    ? `Still required: ${derived.outstanding.slice(0, 2).join("; ")}${derived.outstanding.length > 2 ? "; …" : ""}`
                    : "Complete the required work in the work area first."}
              </p>
            ) : null}

            {buildTask && !derived.completed && !derived.canStart ? (
              <div className="mt-3">
                <label
                  htmlFor={`task-${step.id}-complete-note`}
                  className="text-xs font-medium text-ink"
                >
                  Completion note (optional)
                </label>
                <textarea
                  id={`task-${step.id}-complete-note`}
                  value={note}
                  onChange={(event) => setNote(event.target.value)}
                  rows={2}
                  maxLength={500}
                  placeholder="What did you verify or observe?"
                  className="mt-1 w-full rounded-md border border-line bg-surface px-3 py-2 text-sm text-ink placeholder:text-ink-faint focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
                />
              </div>
            ) : null}

            {error ? (
              <p role="alert" className="mt-3 text-xs text-danger">
                {error}
              </p>
            ) : null}

            <div
              className={cn(
                "mt-3 flex flex-wrap items-center gap-2",
                !derived.completed &&
                  "sticky bottom-0 z-20 -mx-3.5 border-t border-line bg-surface/95 px-3.5 pb-1 pt-3 backdrop-blur sm:-mx-4 sm:px-4",
              )}
            >
              {derived.completed ? (
                <>
                  {justCompleted ? (
                    <p role="status" className="mr-1 flex items-center gap-1.5 text-xs font-medium text-ok">
                      <CircleCheck className="h-4 w-4" aria-hidden />
                      Task completed.
                    </p>
                  ) : null}
                  {phaseComplete && nextTarget && nextTarget.stage.id !== stage.id ? (
                    <Button
                      className="min-h-11"
                      onClick={() => onOpenTask(nextTarget.stage.id, nextTarget.step)}
                    >
                      Continue to next phase: {nextTarget.stage.title}
                      <ArrowRight className="h-4 w-4" aria-hidden />
                    </Button>
                  ) : nextTarget ? (
                    <Button
                      className="min-h-11"
                      onClick={() => onOpenTask(nextTarget.stage.id, nextTarget.step)}
                    >
                      Continue to next task
                      <ArrowRight className="h-4 w-4" aria-hidden />
                    </Button>
                  ) : allComplete ? (
                    <Link
                      href={`/projects/${projectId}/report`}
                      className={buttonClasses({ className: "min-h-11" })}
                    >
                      Open report
                      <ArrowRight className="h-4 w-4" aria-hidden />
                    </Link>
                  ) : null}
                  <Button
                    variant="secondary"
                    className="min-h-11"
                    onClick={onBackToPhase}
                  >
                    Return to roadmap
                  </Button>
                  <Button
                    variant="ghost"
                    className="min-h-11"
                    loading={busy === "reopen"}
                    disabled={busy != null}
                    onClick={() => void handleReopen()}
                  >
                    <RotateCcw className="h-4 w-4" aria-hidden />
                    Reopen task
                  </Button>
                  {nextTarget ? (
                    <p className="w-full text-xs leading-relaxed text-ink-muted">
                      Next: <span className="text-ink">{nextTarget.step.label}</span>
                      {phaseComplete && nextTarget.stage.id !== stage.id
                        ? " (next phase)"
                        : ""}
                    </p>
                  ) : allComplete ? (
                    <p className="w-full text-xs leading-relaxed text-ink-muted">
                      Project complete. Every phase is complete and valid. Review your report and note
                      any unresolved limitations.
                    </p>
                  ) : phaseComplete ? (
                    <p className="w-full text-xs leading-relaxed text-ink-muted">
                      Phase complete. No next task is ready yet. Review the next phase blockers on the
                      roadmap.
                    </p>
                  ) : null}
                </>
              ) : derived.canStart ? (
                <>
                  <Button
                    className="min-h-11"
                    loading={busy === "start"}
                    disabled={busy != null}
                    onClick={() => void handleStart()}
                  >
                    <Play className="h-4 w-4" aria-hidden />
                    {derived.needsRevision ? "Start revision" : "Start task"}
                  </Button>
                  <Button variant="secondary" className="min-h-11" onClick={onBackToPhase}>
                    Return to roadmap
                  </Button>
                </>
              ) : (
                <>
                  <Button
                    className="min-h-11"
                    loading={busy === "complete"}
                    disabled={completeDisabled}
                    aria-describedby={
                      completeDisabled && !derived.completed ? reasonId : undefined
                    }
                    onClick={() => void handleComplete()}
                  >
                    <Check className="h-4 w-4" aria-hidden />
                    Complete task
                  </Button>
                  <Button variant="secondary" className="min-h-11" onClick={onBackToPhase}>
                    Return to roadmap
                  </Button>
                  {buildTask ? (
                    <span className="text-[11px] text-ink-faint">
                      Completion is validated against prerequisites and task status.
                    </span>
                  ) : null}
                </>
              )}
            </div>
          </section>
        </div>
      </article>
    </div>
  );
}
