"use client";

import { useState, type ReactNode } from "react";
import {
  ArrowRight,
  BookOpen,
  Bot,
  CircleAlert,
  CircleCheck,
  ChevronDown,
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
  WorkflowToolId,
} from "@/types/workflow";
import { ensureBuildWorkspace } from "@/lib/build/workspace";
import { latestTestsByIdentity } from "@/lib/workflow/roadmap";
import { cn } from "@/lib/utils/format";
import { formatDateTime } from "@/components/build/shared-ui";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, SectionLabel } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { AssistantPanel } from "@/components/assistant/assistant-panel";
import {
  OverallStatusBadge,
} from "@/components/engineering/badges";
import { AiProvenanceBadge, EngineProvenanceBadge } from "@/components/engineering/badges";

const TOOL_INFO: Record<
  WorkflowToolId,
  { label: string; icon: LucideIcon; description: string }
> = {
  requirements: {
    label: "Requirements",
    icon: ListChecks,
    description: "Problem definition, disciplines, and technical challenges.",
  },
  architecture: {
    label: "Architecture",
    icon: Network,
    description: "Subsystems, dependencies, and the component relationship map.",
  },
  subsystems: {
    label: "Subsystems",
    icon: Network,
    description: "Subsystem functions, components, and completion criteria.",
  },
  components: {
    label: "Components",
    icon: Cpu,
    description: "Add, link, replace, and assign real components from the catalog.",
  },
  compatibility: {
    label: "Compatibility",
    icon: ShieldExclamationPoint,
    description: "Deterministic electrical, power, mechanical, communication, and resource checks.",
  },
  feasibility: {
    label: "Feasibility",
    icon: Gauge,
    description: "Budget, tools, materials, software, skills, time, and technical status.",
  },
  alternatives: {
    label: "Alternatives",
    icon: GitBranch,
    description: "Compare constraint-fit design options and restore the original design.",
  },
  simulation: {
    label: "Simulation Lab",
    icon: FlaskConical,
    description: "Deterministic models, parameters, charts, experiments, and AI explanations.",
  },
  "build-plan": {
    label: "Build Plan",
    icon: ClipboardList,
    description: "Adaptive task plan, dependencies, changes, and learning pathway.",
  },
  "build-workspace": {
    label: "Build Workspace",
    icon: Hammer,
    description: "Instructions, resources, logs, measurements, tests, comparisons, and issues.",
  },
  troubleshooting: {
    label: "Troubleshooting",
    icon: LifeBuoy,
    description: "Project-aware problem records, possible causes, and diagnostic steps.",
  },
  learning: {
    label: "Learning pathway",
    icon: BookOpen,
    description: "Skills and concepts needed for this project.",
  },
  "development-roadmap": {
    label: "Blueprint stages",
    icon: Target,
    description: "The original engineering blueprint stages and completion criteria.",
  },
  proposals: {
    label: "Improvement proposals",
    icon: Wrench,
    description: "Approve or reject design changes with a saved impact analysis.",
  },
  report: {
    label: "Project report",
    icon: ClipboardList,
    description: "Printable engineering report with predictions, measurements, tests, and limitations.",
  },
};

const STATUS_LABEL: Record<WorkflowStageStatus, string> = {
  completed: "Stage complete",
  current: "Current stage",
  upcoming: "Upcoming stage",
  blocked: "Action needed",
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
        <p className="mt-1.5 text-xs leading-relaxed text-ink-faint">{empty}</p>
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

function StageVisual({
  project,
  stage,
}: {
  project: EngineeringProject;
  stage: WorkflowStage;
}) {
  const workspace = ensureBuildWorkspace(project);
  const compatibility = project.compatibility ?? null;
  const feasibility = project.feasibility ?? null;
  const tasks = project.buildBlueprint?.tasks ?? [];
  const allExperiments = project.experiments ?? [];
  const outdatedExperiments = allExperiments.filter((experiment) => experiment.invalidatedByChangeId);
  const currentExperiments = allExperiments.filter((experiment) => !experiment.invalidatedByChangeId);
  const latestExperiment = [...currentExperiments].sort(
    (a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt),
  )[0];
  const latestMeasurement = [...workspace.measurements].sort(
    (a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp),
  )[0];
  const tests = latestTestsByIdentity(workspace.tests);
  const passedTests = tests.filter((test) => test.result?.status === "passed").length;
  const failedTests = tests.filter((test) => test.result && test.result.status !== "passed").length;
  const openIssues = workspace.issues.filter(
    (issue) => issue.status === "open" || issue.status === "investigating",
  );
  const proposed = workspace.proposals.filter((proposal) => proposal.status === "proposed");
  const openTroubleshooting = (project.troubleshootingHistory ?? []).filter(
    (record) => record.status === "open",
  );

  const tile = (label: string, value: string, hint?: string) => (
    <div key={label} className="rounded-md border border-line bg-surface-subtle px-3 py-2.5">
      <p className="font-mono text-lg font-semibold leading-tight text-ink">{value}</p>
      <p className="mt-0.5 text-xs font-medium text-ink-muted">{label}</p>
      {hint ? <p className="mt-0.5 text-[11px] leading-relaxed text-ink-faint">{hint}</p> : null}
    </div>
  );

  if (stage.visual === "goal") {
    return (
      <div className="space-y-3">
        <div className="rounded-md border border-accent/30 bg-accent/5 p-3.5">
          <p className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.12em] text-accent">
            <Target className="h-3.5 w-3.5" aria-hidden />
            Stage goal
          </p>
          <p className="mt-1.5 text-sm leading-relaxed text-ink">{stage.objective}</p>
        </div>
        <div className="grid gap-2 sm:grid-cols-3">
          {tile("Objective", project.objective.trim() ? "Recorded" : "Missing", "The outcome you want to achieve.")}
          {tile(
            "Requirements",
            project.engineeringAnalysis ? "Defined" : "Not yet",
            "Problem statement, disciplines, and challenges.",
          )}
          {tile("Subsystems", String(project.blueprint?.subsystems.length ?? 0), "Architecture building blocks.")}
        </div>
      </div>
    );
  }

  if (stage.visual === "architecture") {
    return (
      <div className="space-y-3">
        <div className="grid gap-2 sm:grid-cols-4">
          {tile("Subsystems", String(project.blueprint?.subsystems.length ?? 0))}
          {tile("Components", String(project.blueprint?.components.length ?? 0))}
          {tile(
            "Checks run",
            compatibility ? String(compatibility.summary.total) : "0",
            compatibility ? "Latest deterministic run" : "Run checks to validate the design.",
          )}
          {tile(
            "Incompatible",
            String(compatibility?.summary.incompatible ?? 0),
            compatibility ? `${compatibility.summary.conditional} conditional · ${compatibility.summary.unknown} unknown` : undefined,
          )}
        </div>
        <div className="flex flex-wrap items-center gap-1.5 rounded-md border border-line bg-surface-subtle px-3 py-2.5">
          <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-ink-faint">Architecture path:</span>
          {(project.blueprint?.subsystems ?? []).map((subsystem, index) => (
            <span key={subsystem.id} className="flex items-center gap-1.5">
              {index > 0 ? <ArrowRight className="h-3 w-3 text-ink-faint" aria-hidden /> : null}
              <Badge tone="outline" className="normal-case tracking-normal">
                {subsystem.name}
              </Badge>
            </span>
          ))}
          {(project.blueprint?.subsystems.length ?? 0) === 0 ? (
            <span className="text-xs text-ink-faint">No subsystems recorded yet.</span>
          ) : null}
        </div>
      </div>
    );
  }

  if (stage.visual === "checks") {
    return (
      <div className="space-y-3">
        <div className="grid gap-2 sm:grid-cols-3">
          <div className="rounded-md border border-line bg-surface-subtle px-3 py-2.5">
            <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-ink-faint">Feasibility</p>
            <div className="mt-1.5">
              {feasibility ? (
                <OverallStatusBadge status={feasibility.overallAssessment.status} />
              ) : (
                <Badge tone="warn">Not checked</Badge>
              )}
            </div>
            <p className="mt-1.5 text-[11px] leading-relaxed text-ink-faint">
              {feasibility?.overallAssessment.summary ?? "Run the deterministic feasibility check."}
            </p>
          </div>
          {tile(
            "Compatibility",
            compatibility ? `${compatibility.summary.incompatible} incompatible` : "Not run",
            compatibility
              ? `${compatibility.summary.compatible} compatible · ${compatibility.summary.conditional} conditional · ${compatibility.summary.unknown} unknown`
              : "Component checks have not been saved yet.",
          )}
          {tile(
            "Budget",
            project.budget != null ? `$${project.budget}` : "Not set",
            feasibility?.budgetAssessment.summary ?? "Feasibility uses your saved constraints.",
          )}
        </div>
        <div className="flex items-center gap-2 rounded-md border border-line bg-surface-subtle px-3 py-2">
          <EngineProvenanceBadge />
          <p className="text-[11px] leading-relaxed text-ink-faint">
            Checks and feasibility are deterministic. AI may explain them, but never changes a result.
          </p>
        </div>
      </div>
    );
  }

  if (stage.visual === "simulation") {
    return (
      <div className="space-y-3">
        <div className="grid gap-2 sm:grid-cols-3">
          {tile(
            "Current experiments",
            String(currentExperiments.length),
            outdatedExperiments.length > 0
              ? `${outdatedExperiments.length} outdated kept as history.`
              : "Used as prediction baselines.",
          )}
          {tile(
            "Latest model",
            latestExperiment?.simulationName ?? "None current",
            latestExperiment
              ? latestExperiment.modelVersion
              : outdatedExperiments.length > 0
                ? "Run a new experiment with current values."
                : "Open the lab to choose a model.",
          )}
          {tile(
            "Latest saved",
            latestExperiment ? formatDateTime(latestExperiment.updatedAt) : "—",
            latestExperiment?.name,
          )}
        </div>
        {outdatedExperiments.length > 0 ? (
          <p className="text-xs leading-relaxed text-warn">
            {outdatedExperiments.length} outdated saved {outdatedExperiments.length === 1 ? "experiment is" : "experiments are"} not counted as current predictions because the design changed.
          </p>
        ) : null}
        {latestExperiment ? (
          <div className="rounded-md border border-line bg-surface-subtle px-3 py-2.5">
            <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-ink-faint">
              Latest predicted outputs · {latestExperiment.name}
            </p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {latestExperiment.result.outputs.slice(0, 6).map((output) => (
                <Badge key={output.id} tone="outline" className="normal-case tracking-normal">
                  {output.label}: {output.value == null ? "Not defined" : `${output.value} ${output.unit}`.trim()}
                </Badge>
              ))}
            </div>
          </div>
        ) : (
          <p className="text-xs leading-relaxed text-ink-faint">
            No saved experiment yet. Configure a model, check the calculated outputs, and save the run with a
            hypothesis so it can be compared with physical measurements later.
          </p>
        )}
      </div>
    );
  }

  if (stage.visual === "construction") {
    const totalTasks = tasks.length;
    const completedTasks = tasks.filter((task) => task.status === "completed").length;
    const blockedTasks = tasks.filter((task) => task.status === "blocked").length;
    const latestLog = [...workspace.buildLog].sort(
      (a, b) => Date.parse(b.occurredAt) - Date.parse(a.occurredAt),
    )[0];
    return (
      <div className="space-y-3">
        <div className="grid gap-2 sm:grid-cols-3">
          {tile(
            "Build tasks",
            totalTasks > 0 ? `${completedTasks}/${totalTasks}` : "No plan yet",
            totalTasks > 0 ? `${Math.max(totalTasks - completedTasks, 0)} remaining` : "Generate the build plan first.",
          )}
          {tile("Blocked tasks", String(blockedTasks), blockedTasks > 0 ? "Review the task blockers." : "No blocked tasks.")}
          {tile("Build log entries", String(workspace.buildLog.length), latestLog ? `Latest: ${formatDateTime(latestLog.occurredAt)}` : "Record what you build and observe.")}
        </div>
        {totalTasks > 0 ? (
          <Progress
            value={totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0}
            label="Construction task progress"
          />
        ) : null}
        {latestLog ? (
          <p className="rounded-md border border-line bg-surface-subtle px-3 py-2.5 text-xs leading-relaxed text-ink-muted">
            <span className="font-medium text-ink">Latest build log:</span> {latestLog.workPerformed}
          </p>
        ) : null}
      </div>
    );
  }

  if (stage.visual === "measurement") {
    return (
      <div className="space-y-3">
        <div className="grid gap-2 sm:grid-cols-4">
          {tile("Measurements", String(workspace.measurements.length), latestMeasurement ? `Latest: ${latestMeasurement.name}` : "No measurements yet.")}
          {tile("Tests passed", String(passedTests), `${tests.length} total physical tests`)}
          {tile("Tests needing work", String(failedTests), failedTests > 0 ? "Review failed results." : "No failed latest results.")}
          {tile("Comparisons", String(workspace.comparisons.length), "Simulation vs reality records.")}
        </div>
        {latestMeasurement ? (
          <div className="rounded-md border border-line bg-surface-subtle px-3 py-2.5">
            <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-ink-faint">
              Latest measurement · {formatDateTime(latestMeasurement.timestamp)}
            </p>
            <p className="mt-1 text-sm font-medium text-ink">
              {latestMeasurement.name}: {latestMeasurement.value} {latestMeasurement.unit}
              <span className="ml-2 text-xs font-normal text-ink-muted">
                ({latestMeasurement.valueKind}, {latestMeasurement.mode})
              </span>
            </p>
            {latestMeasurement.conditions ? (
              <p className="mt-1 text-xs leading-relaxed text-ink-muted">Conditions: {latestMeasurement.conditions}</p>
            ) : null}
          </div>
        ) : (
          <p className="text-xs leading-relaxed text-ink-faint">
            Record what you actually measure with your instrument. FORGE checks the unit against the quantity
            before saving.
          </p>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="grid gap-2 sm:grid-cols-4">
        {tile("Open issues", String(openIssues.length), openIssues[0]?.title ?? "No open issues.")}
        {tile("Pending proposals", String(proposed.length), proposed[0]?.title ?? "No decisions waiting.")}
        {tile("Open troubleshooting", String(openTroubleshooting.length), openTroubleshooting[0]?.problem ?? "No open records.")}
        {tile("Tests needing work", String(failedTests), failedTests > 0 ? "Investigate or repeat failed tests." : "Latest test results pass.")}
      </div>
      {openIssues.length > 0 ? (
        <ul className="space-y-1.5">
          {openIssues.slice(0, 3).map((issue) => (
            <li key={issue.id} className="flex items-center gap-2 rounded-md border border-warn/30 bg-warn-soft/35 px-3 py-2 text-xs text-ink-muted">
              <CircleAlert className="h-3.5 w-3.5 shrink-0 text-warn" aria-hidden />
              <span className="font-medium text-ink">{issue.title}</span>
              <span>· {issue.severity}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

export interface StageToolRenderOptions {
  buildSection: BuildSectionId | null;
  taskId: string | null;
}

export function StageWorkspace({
  project,
  roadmap,
  stage,
  initialTool,
  initialBuildSection = null,
  initialTaskId = null,
  onAction,
  onOpenStage,
  onOpenCurrentStage,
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
  onOpenCurrentStage: () => void;
  onMessagesChange: (messages: AssistantMessage[]) => void | Promise<void>;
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
  // Level 3 engineering details start collapsed unless a next action opened a tool.
  const [showTools, setShowTools] = useState(Boolean(initialTool));
  const activeTool = toolOptions.includes(selectedTool) ? selectedTool : stage.primaryTool;
  const stageIndex = roadmap.stages.findIndex((item) => item.id === stage.id);
  const nextStage =
    roadmap.stages.slice(stageIndex + 1).find((item) => item.status !== "completed") ??
    roadmap.stages[stageIndex + 1] ??
    null;
  const stageTopAction = stage.nextActions[0] ?? null;
  const suggestions = [
    stageTopAction
      ? `What should I do next in the ${stage.title} stage?`
      : `Is the ${stage.title} stage complete?`,
    stage.nextActions[1]
      ? `Why does "${stage.nextActions[1].title}" matter for my project?`
      : `Explain my ${stage.title.toLowerCase()} results using my project data.`,
    roadmap.attention[0]
      ? `What is blocking my project right now?`
      : `What should I learn before my next step?`,
  ];
  const toolInfo = TOOL_INFO[activeTool];
  const ToolIcon = toolInfo.icon;

  return (
    <div className="space-y-4">
      <Card className={cn(stage.status === "blocked" && "border-danger/35")}>
        <div className="p-4 sm:p-5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-accent">
              Stage {stage.number} of {roadmap.totalStages}
            </span>
            <Badge tone={STATUS_BADGE_TONE[stage.status]}>
              <StatusGlyph status={stage.status} />
              {STATUS_LABEL[stage.status]}
            </Badge>
            {stage.remainingActions > 0 ? (
              <Badge tone="outline">
                {stage.remainingActions} {stage.remainingActions === 1 ? "action" : "actions"} left
              </Badge>
            ) : (
              <Badge tone="ok">All actions complete</Badge>
            )}
          </div>
          <h2 className="mt-2 text-xl font-semibold tracking-tight text-ink sm:text-2xl">{stage.title}</h2>
          <p className="mt-1.5 max-w-3xl text-sm leading-relaxed text-ink-muted">{stage.objective}</p>
          <p className="mt-1.5 max-w-3xl text-xs leading-relaxed text-ink-faint">
            <span className="font-medium text-ink-muted">Why this matters:</span> {stage.whyItMatters}
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {roadmap.currentStageId !== stage.id ? (
              <Button size="sm" variant="secondary" onClick={onOpenCurrentStage}>
                Go to current stage
              </Button>
            ) : null}
            {stage.status === "completed" && nextStage ? (
              <Button size="sm" variant="secondary" onClick={() => onOpenStage(nextStage.id)}>
                Next stage: {nextStage.title}
                <ArrowRight className="h-3.5 w-3.5" aria-hidden />
              </Button>
            ) : null}
          </div>
        </div>
      </Card>

      <div className="grid gap-4 lg:grid-cols-12">
        <div className="min-w-0 space-y-4 lg:col-span-8">
          {/* YOUR NEXT ACTIONS */}
          <Card className={cn(stage.nextActions.length > 0 && "border-accent/35")}>
            <CardHeader className="pb-3 sm:pb-3">
              <div>
                <CardTitle>Your next actions</CardTitle>
                <p className="mt-1 text-xs leading-relaxed text-ink-muted">
                  Specific steps from your actual project state, ordered by what blocks progress first.
                </p>
              </div>
            </CardHeader>
            <CardContent>
              {stage.nextActions.length === 0 ? (
                <div className="rounded-md border border-dashed border-line bg-surface-subtle px-3.5 py-3.5">
                  {stage.status === "completed" ? (
                    <p className="flex items-start gap-2 text-sm leading-relaxed text-ink-muted">
                      <CircleCheck className="mt-0.5 h-4 w-4 shrink-0 text-ok" aria-hidden />
                      This stage is complete. {nextStage ? `Continue to ${nextStage.title} when you are ready.` : "Review your project report."}
                    </p>
                  ) : (
                    <p className="text-sm leading-relaxed text-ink-muted">
                      No action can start yet. Finish the earlier stage or resolve the blocker in the current stage first.
                    </p>
                  )}
                </div>
              ) : (
                <ol className="space-y-2.5">
                  {stage.nextActions.map((item, index) => (
                    <li
                      key={item.id}
                      className={cn(
                        "flex flex-col gap-2.5 rounded-md border p-3.5 sm:flex-row sm:items-start sm:justify-between",
                        index === 0 ? "border-accent/40 bg-accent/[0.05]" : "border-line bg-surface-subtle",
                      )}
                    >
                      <div className="flex min-w-0 items-start gap-3">
                        <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-line bg-surface font-mono text-[10px] font-semibold text-ink-muted">
                          {index + 1}
                        </span>
                        <div className="min-w-0">
                          <p className="text-sm font-semibold leading-snug text-ink">{item.title}</p>
                          <p className="mt-1 text-xs leading-relaxed text-ink-muted">{item.description}</p>
                          <p className="mt-1.5 text-[11px] leading-relaxed text-ink-faint">{item.whyItMatters}</p>
                        </div>
                      </div>
                      <Button size="sm" className="shrink-0" onClick={() => onAction(item)}>
                        {item.actionLabel}
                        <ArrowRight className="h-3.5 w-3.5" aria-hidden />
                      </Button>
                    </li>
                  ))}
                </ol>
              )}
            </CardContent>
          </Card>

          {/* VISUAL EXPLANATION */}
          <Card>
            <CardHeader className="pb-3 sm:pb-3">
              <div>
                <CardTitle>Visual explanation</CardTitle>
                <p className="mt-1 text-xs leading-relaxed text-ink-muted">
                  A compact view of the real project data behind this stage.
                </p>
              </div>
            </CardHeader>
            <CardContent>
              <StageVisual project={project} stage={stage} />
            </CardContent>
          </Card>

          {/* INTEGRATED STAGE TOOLS (Level 3, progressive disclosure) */}
          <Card>
            <button
              type="button"
              aria-expanded={showTools}
              aria-controls="stage-engineering-tools"
              onClick={() => setShowTools((value) => !value)}
              className="flex w-full items-start justify-between gap-3 p-4 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50 sm:p-5"
            >
              <div className="min-w-0">
                <SectionLabel>Advanced engineering details &amp; tools</SectionLabel>
                <p className="mt-1.5 text-sm font-medium text-ink">
                  Open {toolInfo.label} and related stage tools
                </p>
                <p className="mt-1 text-xs leading-relaxed text-ink-muted">
                  Specifications, calculations, simulation parameters, construction instructions, and
                  test records. Every change saves to the same project record.
                </p>
              </div>
              <ChevronDown
                className={cn(
                  "mt-0.5 h-4 w-4 shrink-0 text-ink-faint transition-transform",
                  showTools && "rotate-180",
                )}
                aria-hidden
              />
            </button>
            {showTools ? (
              <div
                id="stage-engineering-tools"
                className="space-y-3 border-t border-line p-4 sm:p-5"
              >
                {toolOptions.length > 1 ? (
                  <div className="flex flex-wrap gap-1.5" role="group" aria-label="Stage tools">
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
                <div className="flex items-start gap-2 rounded-md border border-line bg-surface-subtle px-3 py-2">
                  <ToolIcon className="mt-0.5 h-4 w-4 shrink-0 text-accent" aria-hidden />
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-ink">{toolInfo.label}</p>
                    <p className="text-[11px] leading-relaxed text-ink-muted">{toolInfo.description}</p>
                  </div>
                </div>
                <div className="min-w-0">
                  {renderTool(activeTool, {
                    buildSection: activeTool === initialTool ? initialBuildSection : null,
                    taskId: activeTool === initialTool ? initialTaskId : null,
                  })}
                </div>
              </div>
            ) : null}
          </Card>
        </div>

        <aside className="min-w-0 space-y-4 lg:col-span-4">
          {/* WHAT YOU NEED */}
          <Card>
            <CardHeader className="pb-3 sm:pb-3">
              <div>
                <CardTitle>What you need</CardTitle>
                <p className="mt-1 text-xs leading-relaxed text-ink-muted">
                  Only the parts, tools, materials, and context relevant to this stage.
                </p>
              </div>
            </CardHeader>
            <CardContent className="space-y-3.5">
              {stage.subsystems.length > 0 ? (
                <NeedChips
                  title="Subsystems"
                  items={stage.subsystems}
                  icon={Network}
                  empty="No subsystems are tied to this stage."
                />
              ) : null}
              <NeedChips
                title="Components"
                items={stage.components}
                icon={Cpu}
                empty="No components are tied to this stage."
              />
              <NeedChips
                title="Tools"
                items={stage.tools}
                icon={Wrench}
                empty="No special tools are required."
              />
              <NeedChips
                title="Materials"
                items={stage.materials}
                icon={CircleDashed}
                empty="No materials are required."
              />
            </CardContent>
          </Card>

          {/* COMPLETION CRITERIA */}
          <Card>
            <CardHeader className="pb-3 sm:pb-3">
              <div>
                <CardTitle>Completion criteria</CardTitle>
                <p className="mt-1 text-xs leading-relaxed text-ink-muted">
                  This stage stays open until these statements are true.
                </p>
              </div>
              <Badge tone={STATUS_BADGE_TONE[stage.status]}>{stage.progressPercent}%</Badge>
            </CardHeader>
            <CardContent className="space-y-3">
              <Progress value={stage.progressPercent} label={`${stage.title} stage progress`} />
              <ul className="space-y-2">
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
              {stage.blockerTitles.length > 0 ? (
                <Alert tone="warn" title="Current blockers">
                  <ul className="space-y-1">
                    {stage.blockerTitles.slice(0, 4).map((blocker) => (
                      <li key={blocker}>{blocker}</li>
                    ))}
                  </ul>
                </Alert>
              ) : null}
              <p className="text-[11px] leading-relaxed text-ink-faint">
                Criteria are checked from actual project records. AI never marks a stage or task complete.
              </p>
            </CardContent>
          </Card>

          {/* NEED HELP? */}
          <Card>
            <CardHeader className="pb-3 sm:pb-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <CardTitle>Need help?</CardTitle>
                  <AiProvenanceBadge />
                </div>
                <p className="mt-1 text-xs leading-relaxed text-ink-muted">
                  Ask about this project and stage. The assistant uses your saved architecture, components,
                  checks, simulations, tasks, measurements, and issues.
                </p>
              </div>
            </CardHeader>
            <CardContent>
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
            </CardContent>
          </Card>

          <Card>
            <div className="flex items-start gap-2.5 p-4">
              <Bot className="mt-0.5 h-4 w-4 shrink-0 text-ink-faint" aria-hidden />
              <p className="text-[11px] leading-relaxed text-ink-faint">
                <span className="font-medium text-ink-muted">AI explains; engineering checks decide.</span>{" "}
                FORGE&apos;s deterministic layer calculates compatibility, feasibility, progress, tests, and
                next actions. The assistant can explain them but never changes them.
              </p>
            </div>
          </Card>
        </aside>
      </div>
    </div>
  );
}
