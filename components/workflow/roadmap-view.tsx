"use client";

import {
  ArrowRight,
  BarChart3,
  Check,
  CircleAlert,
  CircleCheck,
  CircleDashed,
  FlaskConical,
  Hammer,
  Network,
  Ruler,
  ShieldExclamationPoint,
  Target,
  Wrench,
  type LucideIcon,
} from "lucide-react";
import type { EngineeringProject } from "@/types/project";
import type {
  ProjectRoadmap,
  WorkflowStage,
  WorkflowStageStatus,
  WorkflowStageVisual,
} from "@/types/workflow";
import { cn } from "@/lib/utils/format";
import { Progress } from "@/components/ui/progress";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";

const VISUAL_ICONS: Record<WorkflowStageVisual, LucideIcon> = {
  goal: Target,
  architecture: Network,
  checks: ShieldExclamationPoint,
  simulation: FlaskConical,
  construction: Hammer,
  measurement: Ruler,
  improvement: Wrench,
};

const STATUS_LABELS: Record<WorkflowStageStatus, string> = {
  completed: "Completed",
  current: "Current stage",
  upcoming: "Upcoming",
  blocked: "Blocked",
};

const STATUS_STYLES: Record<WorkflowStageStatus, string> = {
  completed: "border-ok/35 bg-ok-soft/45",
  current: "border-accent/50 bg-accent/[0.07]",
  upcoming: "border-line bg-surface",
  blocked: "border-danger/40 bg-danger-soft/50",
};

function StatusIcon({ status }: { status: WorkflowStageStatus }) {
  if (status === "completed") return <CircleCheck className="h-4 w-4 text-ok" aria-hidden />;
  if (status === "blocked") return <CircleAlert className="h-4 w-4 text-danger" aria-hidden />;
  if (status === "current") return <CircleDashed className="h-4 w-4 text-accent" aria-hidden />;
  return <CircleDashed className="h-4 w-4 text-ink-faint" aria-hidden />;
}

function StageCard({
  stage,
  selected,
  onSelectStage,
}: {
  stage: WorkflowStage;
  selected: boolean;
  onSelectStage: (stageId: WorkflowStage["id"]) => void;
}) {
  const VisualIcon = VISUAL_ICONS[stage.visual];
  const remainingLabel =
    stage.remainingActions === 0
      ? "All actions complete"
      : `${stage.remainingActions} ${stage.remainingActions === 1 ? "action" : "actions"} left`;

  return (
    <button
      type="button"
      aria-label={`Open ${stage.title} stage, ${STATUS_LABELS[stage.status]}`}
      aria-current={selected ? "step" : undefined}
      onClick={() => onSelectStage(stage.id)}
      className={cn(
        "group flex h-full min-h-[164px] w-full flex-col rounded-lg border p-3.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50",
        STATUS_STYLES[stage.status],
        selected && "ring-2 ring-accent/60 ring-offset-2 ring-offset-canvas",
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <span className="flex items-center gap-1.5 font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-ink-faint">
          <span>Stage {String(stage.number).padStart(2, "0")}</span>
          <VisualIcon className="h-3.5 w-3.5 text-ink-faint" aria-hidden />
        </span>
        <StatusIcon status={stage.status} />
      </div>

      <div className="mt-1.5 flex items-center gap-2">
        <h3 className="text-sm font-semibold tracking-tight text-ink">{stage.title}</h3>
        {stage.status === "completed" ? (
          <Check className="h-3.5 w-3.5 text-ok" aria-hidden />
        ) : null}
      </div>
      <p className="mt-1 line-clamp-2 flex-1 text-xs leading-relaxed text-ink-muted">{stage.objective}</p>

      <div className="mt-3 space-y-1.5">
        <div className="flex items-center justify-between gap-2 text-[11px] text-ink-faint">
          <span>{STATUS_LABELS[stage.status]}</span>
          <span>{remainingLabel}</span>
        </div>
        <Progress
          value={stage.progressPercent}
          label={`${stage.title} stage progress`}
          className="h-1"
        />
      </div>
      <span className="mt-2 inline-flex items-center gap-1 text-[11px] font-medium text-accent group-hover:text-accent-strong">
        Open stage
        <ArrowRight className="h-3 w-3" aria-hidden />
      </span>
    </button>
  );
}

export function RoadmapView({
  project,
  roadmap,
  selectedStageId,
  onSelectStage,
  onOpenCurrentStage,
}: {
  project: EngineeringProject;
  roadmap: ProjectRoadmap;
  selectedStageId: WorkflowStage["id"] | null;
  onSelectStage: (stageId: WorkflowStage["id"]) => void;
  onOpenCurrentStage: () => void;
}) {
  const focusStage = roadmap.currentStage ?? roadmap.stages[roadmap.stages.length - 1] ?? null;
  const focusAction = roadmap.topAction;

  return (
    <div className="space-y-4">
      <Card>
        <div className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
          <div className="min-w-0">
            <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-accent">Engineering roadmap</p>
            <h2 className="mt-1 text-lg font-semibold tracking-tight text-ink">
              {roadmap.statusLabel}
            </h2>
            <p className="mt-1 max-w-2xl text-sm leading-relaxed text-ink-muted">
              {project.title} moves through seven connected stages. Select a stage to see its objective,
              next actions, tools, and completion checks.
            </p>
          </div>
          <div className="w-full max-w-xs shrink-0 space-y-1.5">
            <div className="flex items-center justify-between text-xs text-ink-muted">
              <span>
                {roadmap.completedStages} of {roadmap.totalStages} stages complete
              </span>
              <span className="font-mono text-ink-faint">{roadmap.overallProgressPercent}%</span>
            </div>
            <Progress value={roadmap.overallProgressPercent} label="Overall project progress" />
            <div className="flex flex-wrap gap-2 pt-1">
              <Button size="sm" onClick={onOpenCurrentStage}>
                <Target className="h-3.5 w-3.5" aria-hidden />
                Current stage
              </Button>
              {focusStage && focusAction ? (
                <Badge tone="outline" className="normal-case tracking-normal">
                  Next: {focusAction.actionLabel}
                </Badge>
              ) : null}
            </div>
          </div>
        </div>
      </Card>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {roadmap.stages.map((stage) => (
          <StageCard
            key={stage.id}
            stage={stage}
            selected={selectedStageId === stage.id}
            onSelectStage={onSelectStage}
          />
        ))}
        <Card className="flex min-h-[164px] flex-col justify-between border-dashed bg-surface-subtle p-3.5">
          <div>
            <div className="flex items-center gap-2">
              <BarChart3 className="h-4 w-4 text-accent" aria-hidden />
              <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-accent">Roadmap note</p>
            </div>
            <p className="mt-2 text-xs leading-relaxed text-ink-muted">
              Stages use your real project records. FORGE will not mark a stage complete while its
              required checks, tasks, or tests are incomplete.
            </p>
          </div>
          <div className="mt-3 flex flex-wrap gap-1.5">
            <Badge tone="neutral">{project.blueprint?.subsystems.length ?? 0} subsystems</Badge>
            <Badge tone="neutral">{project.blueprint?.components.length ?? 0} components</Badge>
            <Badge tone="neutral">{project.experiments?.length ?? 0} experiments</Badge>
          </div>
        </Card>
      </div>
    </div>
  );
}
