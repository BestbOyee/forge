"use client";

import { useState, type ReactNode } from "react";
import {
  ArrowRight,
  BookOpen,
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
  subsystems: { label: "Components", icon: Network, description: "Add, link, and assign components from the catalog." },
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

function StepIcon({ step }: { step: WorkflowStageStep }) {
  if (step.done) {
    return (
      <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-sm border border-ok/40 bg-ok-soft text-ok">
        <Check className="h-3.5 w-3.5" aria-hidden />
      </span>
    );
  }
  return (
    <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-sm border border-line bg-surface-raised text-ink-faint">
      <CircleDashed className="h-3.5 w-3.5" aria-hidden />
    </span>
  );
}

export function StageActionPlan({ stage }: { stage: WorkflowStage }) {
  return (
    <div className="grid gap-4 lg:grid-cols-12">
      <section className="min-w-0 lg:col-span-7">
        <SectionLabel>What to do</SectionLabel>
        <ol className="mt-2 space-y-2">
          {stage.steps.map((step, index) => (
            <li key={step.id} className="flex items-start gap-2.5 text-xs leading-relaxed">
              <StepIcon step={step} />
              <div className="min-w-0">
                <p className={cn("font-medium", step.done ? "text-ink-muted" : "text-ink")}>
                  <span className="mr-1.5 font-mono text-[10px] text-ink-faint">{index + 1}.</span>
                  {step.label}
                </p>
                {step.detail ? (
                  <p className="mt-0.5 text-[11px] leading-relaxed text-ink-faint">{step.detail}</p>
                ) : null}
              </div>
            </li>
          ))}
        </ol>
      </section>
      <section className="min-w-0 lg:col-span-5">
        <div className="flex items-center justify-between gap-2">
          <SectionLabel>Finished when</SectionLabel>
          <span className="font-mono text-[10px] text-ink-faint">{stage.progressPercent}%</span>
        </div>
        <Progress value={stage.progressPercent} label={`${stage.title} stage progress`} className="mt-2 h-1" />
        <ul className="mt-2.5 space-y-1.5">
          {stage.criteria.map((criterion) => (
            <li key={criterion.label} className="flex items-start gap-2 text-xs leading-relaxed text-ink-muted">
              {criterion.met ? (
                <CircleCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-ok" aria-hidden />
              ) : (
                <CircleDashed className="mt-0.5 h-3.5 w-3.5 shrink-0 text-ink-faint" aria-hidden />
              )}
              <span>{criterion.label}</span>
            </li>
          ))}
        </ul>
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
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Stage work tools">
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
                  "inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50",
                  isActive
                    ? "border-accent/50 bg-accent/10 text-ink"
                    : "border-line bg-surface-subtle text-ink-muted hover:border-accent/35 hover:text-ink",
                )}
              >
                <Icon className={cn("h-3.5 w-3.5", isActive ? "text-accent" : "text-ink-faint")} aria-hidden />
                {info.label}
              </button>
            );
          })}
        </div>
      ) : null}

      <div className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.12em] text-ink-faint">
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
      <p className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.12em] text-ink-faint">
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
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <SectionLabel className="text-accent">
            Stage {stage.number} of {roadmap.totalStages}
          </SectionLabel>
          <div className="mt-1.5 flex flex-wrap items-center gap-2">
            <h2 className="text-xl font-semibold tracking-tight text-ink sm:text-2xl">{stage.title}</h2>
            <Badge tone={STATUS_BADGE_TONE[stage.status]}>
              <StatusGlyph status={stage.status} />
              {STATUS_LABEL[stage.status]}
            </Badge>
          </div>
          <p className="mt-1 max-w-2xl text-sm leading-relaxed text-ink-muted">
            <span className="font-medium text-ink">Goal:</span> {stage.objective}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {stage.status === "completed" && nextStage ? (
            <Button size="sm" variant="secondary" onClick={() => onOpenStage(nextStage.id)}>
              Next stage: {nextStage.title}
              <ArrowRight className="h-3.5 w-3.5" aria-hidden />
            </Button>
          ) : null}
        </div>
      </div>

      {stage.blockerTitles.length > 0 ? (
        <div className="flex items-start gap-2 rounded-lg border border-danger/25 bg-danger-soft/30 px-3 py-2.5 text-xs leading-relaxed text-ink-muted">
          <CircleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-danger" aria-hidden />
          <div>
            <span className="font-medium text-ink">Blocked: </span>
            {stage.blockerTitles.slice(0, 3).join(" · ")}
          </div>
        </div>
      ) : null}

      <Card>
        <CardContent className="pt-4 sm:pt-4">
          <StageActionPlan stage={stage} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-3 sm:pb-3">
          <div>
            <CardTitle>Do it here</CardTitle>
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
        <CardContent>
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
        <details className="rounded-lg border border-line bg-surface-subtle/60 px-3.5 py-2.5">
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

      <div className="rounded-lg border border-line bg-surface-subtle/60">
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
