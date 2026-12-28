"use client";

import { useState } from "react";
import {
  ArrowRight,
  BookOpen,
  Check,
  CircleAlert,
  FlaskConical,
  History,
  Layers,
  ListChecks,
  ShieldExclamationPoint,
  Target,
} from "lucide-react";
import type {
  BlueprintStage,
  BuildBlueprint,
  BuildTask,
  TaskNoteKind,
} from "@/types/blueprint";
import type { EngineeringProject } from "@/types/project";
import { getBlueprintNextSteps } from "@/lib/blueprint/dependencies";
import {
  getBlueprintProgress,
  getBlueprintStageProgress,
} from "@/lib/blueprint/progress";
import { cn, formatDate } from "@/lib/utils/format";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  SectionLabel,
} from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Progress } from "@/components/ui/progress";
import { EngineProvenanceBadge } from "@/components/engineering/badges";
import {
  CompletedValidityBadge,
  TaskStatusBadge,
} from "@/components/blueprint/build-badges";
import { TaskWorkspace } from "@/components/blueprint/task-workspace";

export interface BuildPlanPanelProps {
  project: EngineeringProject;
  blueprint: BuildBlueprint;
  selectedTaskId: string | null;
  onSelectTask: (taskId: string | null) => void;
  onStartTask: (taskId: string) => void;
  onCompleteTask: (taskId: string, note?: string) => void;
  onReopenTask: (taskId: string) => void;
  onAddNote: (taskId: string, kind: TaskNoteKind, text: string) => void;
  onRequestGuidance: (taskId: string) => void;
  onOpenLearning: () => void;
  onOpenTroubleshooting: (taskId: string | null) => void;
  guidanceBusyTaskId: string | null;
  guidanceError: string | null;
}

function shortList(items: string[], max = 4): string[] {
  if (items.length <= max) return items;
  return [...items.slice(0, max), `+${items.length - max} more`];
}

function TestBlock({
  title,
  tests,
}: {
  title: string;
  tests: BuildBlueprint["testing"]["subsystemTests"];
}) {
  if (tests.length === 0) return null;
  return (
    <div>
      <SectionLabel>{title}</SectionLabel>
      <div className="mt-2 space-y-2">
        {tests.map((test) => (
          <details
            key={test.id}
            className="rounded-md border border-line bg-surface-subtle px-3 py-2.5"
          >
            <summary className="cursor-pointer text-sm font-medium text-ink hover:text-accent">
              {test.title}
              {test.subsystemName ? (
                <span className="ml-2 font-mono text-[10px] font-normal uppercase tracking-[0.08em] text-ink-faint">
                  {test.subsystemName}
                </span>
              ) : null}
            </summary>
            <div className="mt-2 space-y-2.5 text-xs leading-relaxed text-ink-muted">
              <div>
                <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-ink-faint">
                  Procedure
                </p>
                <ol className="mt-1 list-decimal space-y-1 pl-4">
                  {test.procedure.map((step, index) => (
                    <li key={index}>{step}</li>
                  ))}
                </ol>
              </div>
              <div>
                <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-ink-faint">
                  Expected observations
                </p>
                <ul className="mt-1 space-y-1">
                  {test.expectedObservations.map((item, index) => (
                    <li key={index}>• {item}</li>
                  ))}
                </ul>
              </div>
              <div>
                <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-ink-faint">
                  Failure conditions
                </p>
                <ul className="mt-1 space-y-1">
                  {test.failureConditions.map((item, index) => (
                    <li key={index}>• {item}</li>
                  ))}
                </ul>
              </div>
              {test.troubleshooting.length > 0 ? (
                <div>
                  <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-ink-faint">
                    Troubleshooting guidance
                  </p>
                  <ul className="mt-1 space-y-1">
                    {test.troubleshooting.map((item, index) => (
                      <li key={index}>• {item}</li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </div>
          </details>
        ))}
      </div>
    </div>
  );
}

export function BuildPlanPanel({
  project,
  blueprint,
  selectedTaskId,
  onSelectTask,
  onStartTask,
  onCompleteTask,
  onReopenTask,
  onAddNote,
  onRequestGuidance,
  onOpenLearning,
  onOpenTroubleshooting,
  guidanceBusyTaskId,
  guidanceError,
}: BuildPlanPanelProps) {
  const progress = getBlueprintProgress(blueprint.tasks, blueprint.stages);
  const nextSteps = getBlueprintNextSteps(blueprint.tasks, blueprint.stages);
  const stageProgress = getBlueprintStageProgress(blueprint.stages, blueprint.tasks);
  const stageProgressById = new Map(stageProgress.map((stage) => [stage.stageId, stage]));
  const taskById = new Map(blueprint.tasks.map((task) => [task.id, task]));
  const selectedTask = selectedTaskId ? taskById.get(selectedTaskId) ?? null : null;
  const selectedStageId = selectedTask
    ? blueprint.stages.find((stage) => stage.taskIds.includes(selectedTask.id))?.id ?? null
    : null;

  // Stage expansion is derived: the current stage and the stage containing the
  // selected task are open by default; a student's click overrides that stage.
  const [stageOverrides, setStageOverrides] = useState<Record<string, boolean>>({});
  function stageIsExpanded(stageId: string): boolean {
    const override = stageOverrides[stageId];
    if (override !== undefined) return override;
    if (progress.currentStage?.stageId === stageId) return true;
    if (selectedStageId === stageId) return true;
    return (
      progress.currentStage == null &&
      blueprint.stages.length > 0 &&
      blueprint.stages[0].id === stageId
    );
  }
  function toggleStage(stage: BlueprintStage, currentlyExpanded: boolean) {
    setStageOverrides((previous) => ({ ...previous, [stage.id]: !currentlyExpanded }));
  }

  const completedValid = blueprint.tasks.filter(
    (task) =>
      task.status === "completed" &&
      (task.completedValidity == null || task.completedValidity === "still-valid" || task.completedValidity === "requires-verification"),
  ).length;

  const versions = project.blueprintVersions ?? [];
  const changes = project.projectChanges ?? [];

  function taskStageTitle(task: BuildTask): string {
    return (
      blueprint.stages.find((stage) => stage.taskIds.includes(task.id))?.title ??
      blueprint.stages.find((stage) => stage.id === task.stageId)?.title ??
      "Unassigned stage"
    );
  }

  return (
    <div className="space-y-5">
      {/* Summary */}
      <Card>
        <CardHeader>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <ListChecks className="h-4 w-4 text-accent" aria-hidden />
              <CardTitle>Adaptive build plan</CardTitle>
              <Badge tone="accent">Revision {blueprint.revision}</Badge>
              <EngineProvenanceBadge />
            </div>
            <CardDescription>
              Built from {project.title}&apos;s actual architecture, selected components, compatibility
              results, resources, budget, experience level, and timeframe. Task readiness and
              progress are calculated from real prerequisites and student-confirmed statuses.
            </CardDescription>
          </div>
          <div className="w-full max-w-[220px] space-y-1.5">
            <div className="flex items-center justify-between text-xs text-ink-muted">
              <span>
                {progress.completedTasks} of {progress.totalTasks} tasks completed
              </span>
              <span className="font-mono text-ink-faint">{progress.percent}%</span>
            </div>
            <Progress value={progress.percent} label="Build plan progress" />
            <p className="text-[11px] text-ink-faint">
              {completedValid} valid completion{completedValid === 1 ? "" : "s"}
              {progress.completedNeedingVerification > 0
                ? ` · ${progress.completedNeedingVerification} to verify`
                : ""}
              {progress.invalidatedCompletedTasks > 0
                ? ` · ${progress.invalidatedCompletedTasks} invalidated`
                : ""}
            </p>
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {[
              { label: "Ready now", value: progress.readyTasks, tone: "text-info" },
              { label: "In progress", value: progress.inProgressTasks, tone: "text-accent" },
              { label: "Blocked", value: progress.blockedTasks, tone: "text-warn" },
              { label: "Completed", value: progress.completedTasks, tone: "text-ok" },
            ].map((stat) => (
              <div
                key={stat.label}
                className="rounded-md border border-line bg-surface-subtle px-3 py-2"
              >
                <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-ink-faint">
                  {stat.label}
                </p>
                <p className={cn("mt-0.5 text-lg font-semibold", stat.tone)}>{stat.value}</p>
              </div>
            ))}
          </div>
          {progress.currentStage ? (
            <p className="text-xs text-ink-muted">
              <span className="font-medium text-ink">Current stage:</span>{" "}
              {progress.currentStage.order}. {progress.currentStage.title}
            </p>
          ) : nextSteps.allComplete || (progress.totalTasks > 0 && progress.percent === 100) ? (
            <p className="text-xs font-medium text-ok">All build stages are complete and valid.</p>
          ) : null}
          {progress.outstandingRequirements.length > 0 ? (
            <div className="rounded-md border border-line bg-surface-subtle px-3 py-2.5">
              <SectionLabel>Outstanding requirements</SectionLabel>
              <ul className="mt-1.5 space-y-1">
                {progress.outstandingRequirements.map((item, index) => (
                  <li key={index} className="flex gap-2 text-xs leading-relaxed text-ink-muted">
                    <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-ink-faint" aria-hidden />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          {project.troubleshootingHistory && project.troubleshootingHistory.some((record) => record.status === "open") ? (
            <Alert tone="info" title="Open troubleshooting record">
              You have an open troubleshooting record for this project.{" "}
              <button
                type="button"
                className="font-medium text-accent underline-offset-2 hover:underline"
                onClick={() => onOpenTroubleshooting(null)}
              >
                Open troubleshooting
              </button>{" "}
              for diagnostic steps, or keep working.
            </Alert>
          ) : null}
        </CardContent>
      </Card>

      {/* Next steps */}
      <Card className="border-accent/35">
        <CardHeader className="pb-3 sm:pb-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <Target className="h-4 w-4 text-accent" aria-hidden />
              <CardTitle>Next steps</CardTitle>
            </div>
            <CardDescription>
              Start with the next actionable tasks. The full plan is below when you need it.
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          {nextSteps.allComplete ? (
            <Alert tone="ok" title="All tasks are complete">
              Every build task is completed and still valid. Review the final integration and
              testing sections below, record your results, and revisit anything marked for
              verification.
            </Alert>
          ) : nextSteps.recommended ? (
            <div className="rounded-md border border-accent/35 bg-accent/[0.06] p-3.5">
              <SectionLabel className="text-accent">Recommended next action</SectionLabel>
              <p className="mt-1 text-sm font-semibold text-ink">
                {nextSteps.recommended.title}
              </p>
              <p className="mt-1 text-xs leading-relaxed text-ink-muted">
                {nextSteps.recommended.why}
              </p>
              <div className="mt-2.5 flex flex-wrap items-center gap-2">
                <Button
                  size="sm"
                  onClick={() => onSelectTask(nextSteps.recommended!.taskId)}
                  aria-label={`Open recommended task: ${nextSteps.recommended.title}`}
                >
                  Open task
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden />
                </Button>
                <Badge tone="outline">
                  Stage:{" "}
                  {taskStageTitle(
                    taskById.get(nextSteps.recommended.taskId) ?? blueprint.tasks[0],
                  )}
                </Badge>
              </div>
            </div>
          ) : (
            <Alert tone="warn" title="No task is ready right now">
              Every remaining task is blocked by an incomplete or invalidated prerequisite. Review
              the blockers below.
            </Alert>
          )}

          {nextSteps.readyTasks.length > 0 ? (
            <div>
              <SectionLabel>Ready to begin ({nextSteps.readyTasks.length})</SectionLabel>
              <ul className="mt-2 space-y-2">
                {nextSteps.readyTasks.slice(0, 4).map((task) => (
                  <li
                    key={task.taskId}
                    className="flex flex-wrap items-start justify-between gap-2 rounded-md border border-line bg-surface-subtle px-3 py-2.5"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-ink">{task.title}</p>
                      <p className="mt-0.5 text-xs leading-relaxed text-ink-muted">{task.why}</p>
                      <p className="mt-0.5 font-mono text-[10px] uppercase tracking-[0.08em] text-ink-faint">
                        {task.stageTitle}
                        {task.subsystemName ? ` · ${task.subsystemName}` : ""}
                      </p>
                    </div>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => onSelectTask(task.taskId)}
                      aria-label={`Open ready task: ${task.title}`}
                    >
                      Open
                    </Button>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {nextSteps.blockedTasks.length > 0 ? (
            <details className="rounded-md border border-line bg-surface-subtle px-3.5 py-2.5">
              <summary className="cursor-pointer text-xs font-medium text-ink-muted hover:text-ink">
                Blocked tasks ({nextSteps.blockedTasks.length}) and missing prerequisites
              </summary>
              <div className="mt-2 space-y-2">
                <ul className="space-y-2">
                  {nextSteps.blockedTasks.slice(0, 8).map((blocked) => (
                    <li key={blocked.taskId} className="text-xs leading-relaxed">
                      <p className="font-medium text-ink">{blocked.title}</p>
                      <p className="text-ink-muted">
                        {blocked.stageTitle} — waiting for:{" "}
                        {blocked.missingPrerequisites
                          .map((blocker) => blocker.title)
                          .join(", ")}
                      </p>
                    </li>
                  ))}
                </ul>
                {nextSteps.missingPrerequisites.length > 0 ? (
                  <div className="border-t border-line pt-2">
                    <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-ink-faint">
                      Missing prerequisites
                    </p>
                    <ul className="mt-1 space-y-1">
                      {shortList(nextSteps.missingPrerequisites, 6).map((item, index) => (
                        <li key={index} className="text-xs leading-relaxed text-ink-muted">
                          • {item}
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
              </div>
            </details>
          ) : null}
        </CardContent>
      </Card>

      {/* Focused task workspace */}
      {selectedTask ? (
        <TaskWorkspace
          key={selectedTask.id}
          project={project}
          blueprint={blueprint}
          task={selectedTask}
          onClose={() => onSelectTask(null)}
          onSelectTask={(taskId) => onSelectTask(taskId)}
          onStartTask={onStartTask}
          onCompleteTask={onCompleteTask}
          onReopenTask={onReopenTask}
          onAddNote={onAddNote}
          onRequestGuidance={onRequestGuidance}
          onOpenLearning={onOpenLearning}
          onOpenTroubleshooting={onOpenTroubleshooting}
          guidanceBusy={guidanceBusyTaskId === selectedTask.id}
          guidanceError={guidanceError}
        />
      ) : null}

      {/* Build timeline */}
      <Card>
        <CardHeader>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <Layers className="h-4 w-4 text-accent" aria-hidden />
              <CardTitle>Build timeline</CardTitle>
            </div>
            <CardDescription>
              Stages appear in construction order with their prerequisites, progress, and rough
              duration estimates. Estimates are planning aids, not an exact schedule or calendar.
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent>
          <ol className="space-y-3">
            {[...blueprint.stages]
              .sort((a, b) => a.order - b.order)
              .map((stage) => {
                const stageInfo = stageProgressById.get(stage.id);
                const stageStatus = stageInfo?.status ?? "not-started";
                const expanded = stageIsExpanded(stage.id);
                const stageTasks = stage.taskIds
                  .map((id) => taskById.get(id))
                  .filter((task): task is BuildTask => task != null);
                const isCurrent = progress.currentStage?.stageId === stage.id;
                return (
                  <li
                    key={stage.id}
                    className={cn(
                      "rounded-md border bg-surface-subtle",
                      isCurrent ? "border-accent/45" : "border-line",
                    )}
                  >
                    <button
                      type="button"
                      aria-expanded={expanded}
                      aria-label={`${expanded ? "Collapse" : "Expand"} stage ${stage.order}: ${stage.title}`}
                      onClick={() => toggleStage(stage, expanded)}
                      className="flex w-full flex-wrap items-start justify-between gap-2 px-3.5 py-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
                    >
                      <div className="flex min-w-0 items-start gap-3">
                        <span
                          className={cn(
                            "mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md border font-mono text-xs font-semibold",
                            stageStatus === "completed"
                              ? "border-ok/40 bg-ok-soft text-ok"
                              : isCurrent
                                ? "border-accent/50 bg-accent/10 text-accent"
                                : "border-line bg-surface text-ink-muted",
                          )}
                        >
                          {stageStatus === "completed" ? (
                            <Check className="h-3.5 w-3.5" aria-hidden />
                          ) : (
                            stage.order
                          )}
                        </span>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-sm font-semibold text-ink">{stage.title}</span>
                            <TaskStatusBadge status={stageStatus} />
                            {isCurrent ? <Badge tone="accent">Current stage</Badge> : null}
                          </div>
                          <p className="mt-1 text-xs leading-relaxed text-ink-muted">
                            {stage.description}
                          </p>
                          <p className="mt-1 font-mono text-[10px] uppercase tracking-[0.08em] text-ink-faint">
                            {stageInfo?.completedTasks ?? 0}/{stageInfo?.totalTasks ?? 0} tasks ·{" "}
                            {stageInfo?.estimatedDurationHours != null
                              ? `rough estimate ${stageInfo.estimatedDurationHours} h`
                              : "duration not estimated"}
                          </p>
                          {stage.prerequisiteStageIds.length > 0 ? (
                            <p className="mt-1 text-[11px] text-ink-faint">
                              Depends on:{" "}
                              {stage.prerequisiteStageIds
                                .map(
                                  (id) =>
                                    blueprint.stages.find((item) => item.id === id)?.title ?? id,
                                )
                                .join(", ")}
                            </p>
                          ) : null}
                        </div>
                      </div>
                      <span className="text-[11px] text-ink-faint">
                        {expanded ? "Show fewer" : `${stageTasks.length} task${stageTasks.length === 1 ? "" : "s"}`}
                      </span>
                    </button>
                    {expanded ? (
                      <div className="border-t border-line px-3.5 py-3">
                        {stageTasks.length === 0 ? (
                          <p className="text-xs text-ink-faint">No tasks in this stage.</p>
                        ) : (
                          <ul className="space-y-1.5">
                            {stageTasks.map((task) => {
                              const isSelected = task.id === selectedTaskId;
                              return (
                                <li key={task.id}>
                                  <button
                                    type="button"
                                    onClick={() => onSelectTask(task.id)}
                                    aria-label={`Open task ${task.title}`}
                                    aria-current={isSelected ? "true" : undefined}
                                    className={cn(
                                      "flex w-full flex-wrap items-center justify-between gap-2 rounded-md border px-3 py-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50",
                                      isSelected
                                        ? "border-accent/50 bg-accent/10"
                                        : "border-line bg-surface hover:border-line-strong",
                                    )}
                                  >
                                    <span className="min-w-0">
                                      <span className="block text-xs font-medium text-ink">
                                        {task.title}
                                      </span>
                                      <span className="mt-0.5 block font-mono text-[10px] uppercase tracking-[0.08em] text-ink-faint">
                                        {task.subsystemName ?? "Project-wide"} ·{" "}
                                        {task.estimatedDuration}
                                      </span>
                                    </span>
                                    <span className="flex flex-wrap items-center gap-1.5">
                                      {task.status === "completed" && task.completedValidity ? (
                                        <CompletedValidityBadge validity={task.completedValidity} />
                                      ) : null}
                                      <TaskStatusBadge status={task.status} />
                                    </span>
                                  </button>
                                </li>
                              );
                            })}
                          </ul>
                        )}
                      </div>
                    ) : null}
                  </li>
                );
              })}
          </ol>
          <p className="mt-3 text-[11px] leading-relaxed text-ink-faint">
            Finish a stage&apos;s tasks to unlock the next stage. A stage stays blocked while a
            prerequisite is incomplete or invalidated.
          </p>
        </CardContent>
      </Card>

      {/* Blueprint reference: testing, integration, resources, assumptions */}
      <Card>
        <CardHeader>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <FlaskConical className="h-4 w-4 text-info" aria-hidden />
              <CardTitle>Blueprint reference</CardTitle>
            </div>
            <CardDescription>
              Required resources, testing requirements, final integration, assumptions, and
              missing information for this build plan.
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          <details className="rounded-md border border-line bg-surface-subtle px-3.5 py-2.5">
            <summary className="cursor-pointer text-sm font-medium text-ink hover:text-accent">
              Project overview, capabilities, and constraints
            </summary>
            <div className="mt-2.5 space-y-2.5 text-xs leading-relaxed text-ink-muted">
              <div>
                <SectionLabel>Objective</SectionLabel>
                <p className="mt-1 text-sm text-ink">{blueprint.overview.objective}</p>
              </div>
              <div>
                <SectionLabel>Intended capabilities</SectionLabel>
                <ul className="mt-1 space-y-1">
                  {blueprint.overview.intendedCapabilities.map((item, index) => (
                    <li key={index}>• {item}</li>
                  ))}
                </ul>
              </div>
              <div>
                <SectionLabel>Major engineering systems</SectionLabel>
                <ul className="mt-1 space-y-1">
                  {blueprint.overview.majorSystems.map((item, index) => (
                    <li key={index}>• {item}</li>
                  ))}
                </ul>
              </div>
              <div>
                <SectionLabel>Expected final outcome</SectionLabel>
                <p className="mt-1">{blueprint.overview.expectedFinalOutcome}</p>
              </div>
              <div>
                <SectionLabel>Key constraints</SectionLabel>
                <ul className="mt-1 space-y-1">
                  {blueprint.overview.keyConstraints.map((item, index) => (
                    <li key={index}>• {item}</li>
                  ))}
                </ul>
              </div>
            </div>
          </details>

          <details className="rounded-md border border-line bg-surface-subtle px-3.5 py-2.5">
            <summary className="cursor-pointer text-sm font-medium text-ink hover:text-accent">
              Required resources (components, tools, materials, software, knowledge)
            </summary>
            <div className="mt-2.5 space-y-3 text-xs leading-relaxed text-ink-muted">
              {blueprint.resources.missingResources.length > 0 ? (
                <Alert tone="warn" title="Missing resources (name matching only)">
                  {blueprint.resources.missingResources.join(", ")}. Name matching does not check
                  condition or quantity — inspect items yourself.
                </Alert>
              ) : null}
              <div>
                <SectionLabel>Components</SectionLabel>
                <ul className="mt-1 space-y-1">
                  {blueprint.resources.components.map((line) => (
                    <li key={line.componentId} className="flex flex-wrap justify-between gap-2">
                      <span>
                        {line.name}
                        {line.quantity > 1 ? ` ×${line.quantity}` : ""}
                      </span>
                      <span className="font-mono text-[10px] text-ink-faint">
                        {line.estimatedCost != null
                          ? `est. $${(line.estimatedCost * line.quantity).toFixed(2)}`
                          : "cost unknown"}
                      </span>
                    </li>
                  ))}
                  {blueprint.resources.components.length === 0 ? (
                    <li>No components selected.</li>
                  ) : null}
                </ul>
              </div>
              {[
                { label: "Tools", items: blueprint.resources.tools },
                { label: "Materials", items: blueprint.resources.materials },
                { label: "Software", items: blueprint.resources.software },
                { label: "Technical knowledge", items: blueprint.resources.technicalKnowledge },
              ].map((group) => (
                <div key={group.label}>
                  <SectionLabel>{group.label}</SectionLabel>
                  <p className="mt-1">
                    {group.items.length > 0 ? group.items.join(", ") : "None listed."}
                  </p>
                </div>
              ))}
              {blueprint.resources.notes.map((note, index) => (
                <p key={index} className="text-ink-faint">
                  {note}
                </p>
              ))}
            </div>
          </details>

          <details className="rounded-md border border-line bg-surface-subtle px-3.5 py-2.5">
            <summary className="cursor-pointer text-sm font-medium text-ink hover:text-accent">
              Testing requirements (subsystems, integration, final verification)
            </summary>
            <div className="mt-2.5 space-y-4">
              <TestBlock title="Subsystem tests" tests={blueprint.testing.subsystemTests} />
              <TestBlock title="Integration tests" tests={blueprint.testing.integrationTests} />
              <TestBlock title="Final verification" tests={blueprint.testing.finalTests} />
            </div>
          </details>

          <details className="rounded-md border border-line bg-surface-subtle px-3.5 py-2.5">
            <summary className="cursor-pointer text-sm font-medium text-ink hover:text-accent">
              Final integration (connections, system operation, verification)
            </summary>
            <div className="mt-2.5 space-y-3 text-xs leading-relaxed text-ink-muted">
              {blueprint.finalIntegration.connections.length > 0 ? (
                <div>
                  <SectionLabel>Subsystem and component connections</SectionLabel>
                  <ul className="mt-2 space-y-2">
                    {blueprint.finalIntegration.connections.map((connection, index) => (
                      <li
                        key={index}
                        className="rounded border border-line bg-surface px-3 py-2"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-sm font-medium text-ink">
                            {connection.fromName} → {connection.toName}
                          </span>
                          {connection.status ? (
                            <Badge tone="outline">{connection.status.replace(/-/g, " ")}</Badge>
                          ) : null}
                        </div>
                        <p className="mt-1 font-mono text-[10px] uppercase tracking-[0.08em] text-ink-faint">
                          {connection.label}
                        </p>
                        <p className="mt-1">{connection.howToConnect}</p>
                        <p className="mt-1 text-ink-faint">Verify: {connection.verify}</p>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : (
                <p>
                  No component-level connections are inferred. Link components to catalog records and
                  run compatibility checks to list real connections.
                </p>
              )}
              <div>
                <SectionLabel>How the completed system operates</SectionLabel>
                <ul className="mt-1 space-y-1">
                  {blueprint.finalIntegration.systemOperation.map((item, index) => (
                    <li key={index}>• {item}</li>
                  ))}
                </ul>
              </div>
              <div>
                <SectionLabel>Final verification requirements</SectionLabel>
                <ul className="mt-1 space-y-1">
                  {blueprint.finalIntegration.verificationRequirements.map((item, index) => (
                    <li key={index}>• {item}</li>
                  ))}
                </ul>
              </div>
            </div>
          </details>

          <details className="rounded-md border border-line bg-surface-subtle px-3.5 py-2.5">
            <summary className="cursor-pointer text-sm font-medium text-ink hover:text-accent">
              Assumptions, missing information, and sources
            </summary>
            <div className="mt-2.5 space-y-3 text-xs leading-relaxed text-ink-muted">
              <div>
                <SectionLabel>Assumptions</SectionLabel>
                <ul className="mt-1 space-y-1">
                  {blueprint.assumptions.map((item, index) => (
                    <li key={index}>• {item}</li>
                  ))}
                </ul>
              </div>
              <div>
                <SectionLabel>Missing or unverified information</SectionLabel>
                {blueprint.missingInformation.length > 0 ? (
                  <ul className="mt-1 space-y-1">
                    {blueprint.missingInformation.map((item, index) => (
                      <li key={index} className="flex gap-2">
                        <CircleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warn" aria-hidden />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-1">No missing information is listed for the selected components.</p>
                )}
              </div>
              <p className="flex items-start gap-2 text-ink-faint">
                <BookOpen className="mt-0.5 h-3 shrink-0" aria-hidden />
                Instructions cite the selected catalog records and their verification statuses.
                FORGE does not store pin assignments, wiring diagrams, or manufacturer procedures —
                always confirm those in the component documentation.
              </p>
            </div>
          </details>
        </CardContent>
      </Card>

      {/* Blueprint version history */}
      <Card>
        <CardHeader>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <History className="h-4 w-4 text-info" aria-hidden />
              <CardTitle>Blueprint history</CardTitle>
              <Badge tone="outline">Stored in this browser</Badge>
            </div>
            <CardDescription>
              Approved project changes and the blueprint revisions they produced. Earlier versions
              and all completed-task history are preserved locally — FORGE does not sync them to a
              cloud account.
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div>
            <SectionLabel>Saved versions ({versions.length})</SectionLabel>
            <ul className="mt-2 space-y-2">
              {[...versions].reverse().map((version) => (
                <li
                  key={version.id}
                  className="rounded-md border border-line bg-surface-subtle px-3 py-2.5"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone={version.revision === blueprint.revision ? "accent" : "neutral"}>
                      Revision {version.revision}
                    </Badge>
                    {version.approvedBy === "student" ? (
                      <Badge tone="ok">Approved by student</Badge>
                    ) : (
                      <Badge tone="neutral">Initial generation</Badge>
                    )}
                    <span className="font-mono text-[10px] text-ink-faint">
                      {formatDate(version.createdAt)}
                    </span>
                  </div>
                  <p className="mt-1.5 text-xs font-medium text-ink">{version.reason}</p>
                  <p className="mt-0.5 text-xs leading-relaxed text-ink-muted">{version.summary}</p>
                  <p className="mt-1 font-mono text-[10px] uppercase tracking-[0.08em] text-ink-faint">
                    {version.completedTaskCount}/{version.taskCount} tasks completed in this snapshot
                  </p>
                </li>
              ))}
              {versions.length === 0 ? (
                <li className="text-xs text-ink-faint">No saved blueprint versions yet.</li>
              ) : null}
            </ul>
          </div>
          <div>
            <SectionLabel>Approved project changes ({changes.length})</SectionLabel>
            {changes.length === 0 ? (
              <p className="mt-1.5 text-xs text-ink-faint">
                No project changes have been approved since this build plan was generated.
              </p>
            ) : (
              <ul className="mt-2 space-y-2">
                {[...changes].reverse().slice(0, 8).map((change) => (
                  <li
                    key={change.id}
                    className="rounded-md border border-line bg-surface-subtle px-3 py-2.5"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone="info">Approved</Badge>
                      <span className="text-xs font-medium text-ink">{change.title}</span>
                      <span className="font-mono text-[10px] text-ink-faint">
                        {formatDate(change.timestamp)}
                      </span>
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-ink-muted">{change.summary}</p>
                    <p className="mt-1 font-mono text-[10px] uppercase tracking-[0.08em] text-ink-faint">
                      Revision {change.previousRevision ?? "—"} → {change.nextRevision ?? "—"} ·{" "}
                      {change.affectedTaskIds.length} affected ·{" "}
                      {change.unaffectedTaskIds.length} unaffected
                    </p>
                    {change.completedTaskImpact.filter((impact) => impact.validity !== "still-valid")
                      .length > 0 ? (
                      <ul className="mt-1.5 space-y-1">
                        {change.completedTaskImpact
                          .filter((impact) => impact.validity !== "still-valid")
                          .slice(0, 4)
                          .map((impact) => (
                            <li
                              key={impact.taskId}
                              className="flex flex-wrap items-center gap-1.5 text-xs text-ink-muted"
                            >
                              <CompletedValidityBadge validity={impact.validity} />
                              <span>{impact.title}</span>
                            </li>
                          ))}
                      </ul>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

/** Card shown when a project does not have a build blueprint yet. */
export function BuildPlanEmptyState({
  generating,
  error,
  onGenerate,
}: {
  generating: boolean;
  error: string | null;
  onGenerate: () => void;
}) {
  return (
    <Card>
      <CardContent className="pt-4 sm:pt-5">
        {error ? (
          <Alert tone="danger" className="mb-4" title="Build plan generation failed">
            {error}
          </Alert>
        ) : null}
        <EmptyState
          icon={ListChecks}
          title="No adaptive build plan yet"
          description="Generate a deterministic engineering blueprint from this project's actual subsystems, selected components, compatibility results, resources, budget, experience level, and timeframe. You can then work through dependency-aware tasks, learn project-specific concepts, and approve changes with an impact report."
          action={
            <Button onClick={onGenerate} loading={generating}>
              {generating ? "Building your plan…" : "Generate build plan"}
            </Button>
          }
        />
        <div className="mt-4 flex flex-wrap items-center justify-center gap-2 text-[11px] text-ink-faint">
          <ShieldExclamationPoint className="h-3.5 w-3.5" aria-hidden />
          Tasks are never completed automatically. You confirm every completion.
        </div>
      </CardContent>
    </Card>
  );
}

/** Small shared component used by Overview and Build Plan for task links. */
export function BlueprintTaskLink({
  title,
  onOpen,
  disabled,
}: {
  title: string;
  onOpen: () => void;
  disabled?: boolean;
}) {
  return (
    <Button size="sm" variant="secondary" onClick={onOpen} disabled={disabled}>
      {title}
      <ArrowRight className="h-3.5 w-3.5" aria-hidden />
    </Button>
  );
}


