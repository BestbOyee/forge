"use client";

import {
  ArrowRight,
  BookOpen,
  Check,
  ChevronDown,
  CircleAlert,
  CircleCheck,
  CircleDashed,
  Clock,
  Cpu,
  FlaskConical,
  Hammer,
  ListChecks,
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
  WorkflowAction,
  WorkflowStage,
  WorkflowStageStatus,
  WorkflowStageVisual,
} from "@/types/workflow";
import type { BuildTask } from "@/types/blueprint";
import { ensureBuildWorkspace } from "@/lib/build/workspace";
import { latestTestsByIdentity } from "@/lib/workflow/roadmap";
import { cn, formatHours, formatUsd } from "@/lib/utils/format";
import { formatDateTime } from "@/components/build/shared-ui";
import { Badge, type BadgeTone } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, SectionLabel } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";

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

const STATUS_TONES: Record<WorkflowStageStatus, BadgeTone> = {
  completed: "ok",
  current: "accent",
  upcoming: "neutral",
  blocked: "danger",
};

const STATUS_CARD_STYLES: Record<WorkflowStageStatus, string> = {
  completed: "border-ok/25 bg-ok-soft/20",
  current: "border-accent/45 bg-surface shadow-[0_0_0_1px_rgba(255,122,26,0.08),0_12px_32px_-24px_rgba(255,122,26,0.5)]",
  upcoming: "border-line bg-surface",
  blocked: "border-danger/35 bg-danger-soft/20",
};

const STATUS_NODE_STYLES: Record<WorkflowStageStatus, string> = {
  completed: "border-ok/50 bg-ok-soft text-ok",
  current: "border-accent/70 bg-accent/15 text-accent",
  upcoming: "border-line-strong bg-surface-raised text-ink-muted",
  blocked: "border-danger/50 bg-danger-soft text-danger",
};

function StatusGlyph({
  status,
  className = "h-3.5 w-3.5",
}: {
  status: WorkflowStageStatus;
  className?: string;
}) {
  if (status === "completed") return <CircleCheck className={cn(className, "text-ok")} aria-hidden />;
  if (status === "blocked") return <CircleAlert className={cn(className, "text-danger")} aria-hidden />;
  if (status === "current") return <CircleDashed className={cn(className, "text-accent")} aria-hidden />;
  return <CircleDashed className={cn(className, "text-ink-faint")} aria-hidden />;
}

function StatTile({
  label,
  value,
  hint,
  tone = "text-ink",
}: {
  label: string;
  value: string;
  hint?: string;
  tone?: string;
}) {
  return (
    <div className="min-w-0 rounded-lg border border-line bg-surface-subtle/80 px-3 py-2.5">
      <p className="font-mono text-[9px] uppercase tracking-[0.14em] text-ink-faint">{label}</p>
      <p className={cn("mt-1 truncate font-mono text-base font-semibold leading-tight", tone)}>
        {value}
      </p>
      {hint ? <p className="mt-0.5 line-clamp-2 text-[11px] leading-relaxed text-ink-faint">{hint}</p> : null}
    </div>
  );
}

function DetailPanel({
  title,
  icon: Icon,
  action,
  children,
  className,
}: {
  title: string;
  icon: LucideIcon;
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("rounded-lg border border-line bg-surface-subtle/70 p-3.5", className)}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-ink-muted">
          <Icon className="h-3.5 w-3.5 text-accent" aria-hidden />
          {title}
        </p>
        {action}
      </div>
      <div className="mt-2.5">{children}</div>
    </div>
  );
}

function ChipList({ items, empty }: { items: string[]; empty: string }) {
  if (items.length === 0) return <p className="text-xs leading-relaxed text-ink-faint">{empty}</p>;
  return (
    <div className="flex flex-wrap gap-1.5">
      {items.map((item) => (
        <Badge key={item} tone="neutral" className="normal-case tracking-normal">
          {item}
        </Badge>
      ))}
    </div>
  );
}

function TaskGlyph({ task }: { task: BuildTask }) {
  if (task.status === "completed") return <CircleCheck className="h-4 w-4 text-ok" aria-hidden />;
  if (task.status === "blocked" || task.status === "needs-revision") {
    return <CircleAlert className="h-4 w-4 text-warn" aria-hidden />;
  }
  if (task.status === "in-progress" || task.status === "ready") {
    return <CircleDashed className="h-4 w-4 text-accent" aria-hidden />;
  }
  return <CircleDashed className="h-4 w-4 text-ink-faint" aria-hidden />;
}

function StageDetail({ project, stage }: { project: EngineeringProject; stage: WorkflowStage }) {
  const blueprint = project.blueprint;
  const buildBlueprint = project.buildBlueprint ?? null;
  const workspace = ensureBuildWorkspace(project);
  const analysis = project.engineeringAnalysis ?? null;
  const compatibility = project.compatibility ?? null;
  const feasibility = project.feasibility ?? null;
  const tasks = buildBlueprint?.tasks ?? [];
  const experiments = project.experiments ?? [];
  const currentExperiments = experiments.filter((experiment) => !experiment.invalidatedByChangeId);
  const outdatedExperiments = experiments.filter((experiment) => experiment.invalidatedByChangeId);
  const latestExperiment = [...currentExperiments].sort(
    (a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt),
  )[0];
  const latestMeasurement = [...workspace.measurements].sort(
    (a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp),
  )[0];
  const latestTests = latestTestsByIdentity(workspace.tests);
  const passedTests = latestTests.filter((test) => test.result?.status === "passed").length;
  const failedTests = latestTests.filter((test) => test.result && test.result.status !== "passed").length;
  const openIssues = workspace.issues.filter(
    (issue) => issue.status === "open" || issue.status === "investigating",
  );
  const openTroubleshooting = (project.troubleshootingHistory ?? []).filter(
    (record) => record.status === "open",
  );
  const pendingProposals = workspace.proposals.filter((proposal) => proposal.status === "proposed");
  const pendingChanges = project.projectChanges ?? [];
  const blueprintTests = buildBlueprint
    ? [
        ...buildBlueprint.testing.subsystemTests,
        ...buildBlueprint.testing.integrationTests,
        ...buildBlueprint.testing.finalTests,
      ]
    : [];

  if (stage.visual === "goal") {
    const requirements = analysis?.requirements;
    return (
      <div className="grid gap-3 lg:grid-cols-2">
        <DetailPanel title="Objective & outcome" icon={Target}>
          <p className="text-sm leading-relaxed text-ink">{project.objective || stage.objective}</p>
          <p className="mt-2 text-xs leading-relaxed text-ink-muted">
            <span className="font-medium text-ink">Desired outcome: </span>
            {project.desiredOutcome || "Not written yet."}
          </p>
        </DetailPanel>
        <DetailPanel
          title="Requirements"
          icon={ListChecks}
          action={
            requirements ? (
              <Badge tone="outline">{requirements.performanceRequirements.length} checks</Badge>
            ) : undefined
          }
        >
          {requirements ? (
            <div className="space-y-2.5">
              <p className="line-clamp-3 text-xs leading-relaxed text-ink-muted">
                {requirements.problemStatement}
              </p>
              <ChipList
                items={requirements.performanceRequirements.slice(0, 5)}
                empty="No performance requirements are listed yet."
              />
            </div>
          ) : (
            <p className="text-xs leading-relaxed text-ink-faint">
              Requirements will appear here after FORGE analyzes the idea.
            </p>
          )}
        </DetailPanel>
        <DetailPanel title="Project brief" icon={BookOpen} className="lg:col-span-2">
          <div className="grid gap-2 sm:grid-cols-3">
            <StatTile
              label="Subsystems"
              value={String(blueprint?.subsystems.length ?? 0)}
              hint="Architecture building blocks"
            />
            <StatTile
              label="Available time"
              value={
                project.availableTime.totalHours != null
                  ? formatHours(project.availableTime.totalHours)
                  : "Not set"
              }
              hint={
                project.availableTime.hoursPerWeek != null && project.availableTime.weeks != null
                  ? `${project.availableTime.hoursPerWeek} h/week for ${project.availableTime.weeks} weeks`
                  : undefined
              }
            />
            <StatTile
              label="Safety review"
              value={blueprint?.safetyStatus === "supervision-advised" ? "Supervision" : "Standard"}
              hint={blueprint?.safetyNotes[0] ?? "No safety notes recorded yet."}
            />
          </div>
        </DetailPanel>
      </div>
    );
  }

  if (stage.visual === "architecture") {
    const subsystems = blueprint?.subsystems ?? [];
    const connections = compatibility?.connections ?? [];
    return (
      <div className="space-y-3">
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <StatTile label="Subsystems" value={String(subsystems.length)} />
          <StatTile label="Components" value={String(blueprint?.components.length ?? 0)} />
          <StatTile
            label="Checks"
            value={compatibility ? String(compatibility.summary.total) : "Not run"}
            tone={compatibility?.summary.incompatible ? "text-danger" : "text-ink"}
          />
          <StatTile
            label="Blockers"
            value={String(stage.blockerTitles.length)}
            tone={stage.blockerTitles.length > 0 ? "text-danger" : "text-ok"}
          />
        </div>
        <DetailPanel title="System architecture" icon={Network}>
          {subsystems.length === 0 ? (
            <p className="text-xs leading-relaxed text-ink-faint">No subsystems recorded yet.</p>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              {subsystems.map((subsystem, index) => (
                <span key={subsystem.id} className="flex items-center gap-2">
                  {index > 0 ? <ArrowRight className="h-3.5 w-3.5 text-ink-faint" aria-hidden /> : null}
                  <span className="rounded-md border border-line-strong bg-surface px-2.5 py-1.5 text-xs font-medium text-ink">
                    {subsystem.name}
                  </span>
                </span>
              ))}
            </div>
          )}
        </DetailPanel>
        <div className="grid gap-3 lg:grid-cols-2">
          <DetailPanel title="Components" icon={Cpu}>
            <ChipList
              items={(blueprint?.components ?? []).map((component) =>
                component.quantity > 1 ? `${component.name} ×${component.quantity}` : component.name,
              )}
              empty="No components selected yet."
            />
          </DetailPanel>
          <DetailPanel title="Component relationships" icon={ShieldExclamationPoint}>
            {connections.length > 0 ? (
              <ul className="space-y-1.5">
                {connections.slice(0, 4).map((connection) => (
                  <li key={connection.id} className="text-xs leading-relaxed text-ink-muted">
                    <span className="font-medium text-ink">
                      {blueprint?.components.find((item) => item.id === connection.fromComponentId)?.name ??
                        "Component"}
                    </span>{" "}
                    →{" "}
                    <span className="font-medium text-ink">
                      {blueprint?.components.find((item) => item.id === connection.toComponentId)?.name ??
                        "Component"}
                    </span>{" "}
                    <span className="text-ink-faint">· {connection.label}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-xs leading-relaxed text-ink-faint">
                Run compatibility checks to see how selected components connect.
              </p>
            )}
          </DetailPanel>
        </div>
      </div>
    );
  }

  if (stage.visual === "checks") {
    return (
      <div className="grid gap-3 lg:grid-cols-2">
        <DetailPanel title="Feasibility" icon={ShieldExclamationPoint}>
          {feasibility ? (
            <div className="space-y-2">
              <Badge
                tone={
                  feasibility.overallAssessment.status === "not-feasible"
                    ? "danger"
                    : feasibility.overallAssessment.status === "feasible"
                      ? "ok"
                      : "warn"
                }
              >
                {feasibility.overallAssessment.status.replace(/-/g, " ")}
              </Badge>
              <p className="text-xs leading-relaxed text-ink-muted">
                {feasibility.overallAssessment.summary}
              </p>
            </div>
          ) : (
            <p className="text-xs leading-relaxed text-ink-faint">Feasibility has not been checked yet.</p>
          )}
        </DetailPanel>
        <DetailPanel title="Budget & resources" icon={ListChecks}>
          <div className="grid grid-cols-2 gap-2">
            <StatTile
              label="Known cost"
              value={formatUsd(feasibility?.budgetAssessment.knownEstimatedCost ?? null)}
            />
            <StatTile
              label="Budget"
              value={project.budget != null ? formatUsd(project.budget) : "Not set"}
              tone={feasibility?.budgetAssessment.status === "over-budget" ? "text-danger" : "text-ink"}
            />
            <StatTile
              label="Missing tools"
              value={String(feasibility?.resourceAssessment.missingTools.length ?? 0)}
              tone={(feasibility?.resourceAssessment.missingTools.length ?? 0) > 0 ? "text-warn" : "text-ok"}
            />
            <StatTile
              label="Missing materials"
              value={String(feasibility?.resourceAssessment.missingMaterials.length ?? 0)}
              tone={(feasibility?.resourceAssessment.missingMaterials.length ?? 0) > 0 ? "text-warn" : "text-ok"}
            />
          </div>
        </DetailPanel>
        <DetailPanel title="Compatibility" icon={Cpu} className="lg:col-span-2">
          {compatibility ? (
            <div className="flex flex-wrap gap-2">
              <Badge tone="ok">{compatibility.summary.compatible} compatible</Badge>
              <Badge tone="warn">{compatibility.summary.conditional} conditional</Badge>
              <Badge tone={compatibility.summary.incompatible > 0 ? "danger" : "neutral"}>
                {compatibility.summary.incompatible} incompatible
              </Badge>
              <Badge tone="info">{compatibility.summary.unknown} unknown</Badge>
            </div>
          ) : (
            <p className="text-xs leading-relaxed text-ink-faint">
              Component compatibility checks have not been run yet.
            </p>
          )}
        </DetailPanel>
      </div>
    );
  }

  if (stage.visual === "simulation") {
    return (
      <div className="grid gap-3 lg:grid-cols-3">
        <StatTile
          label="Current predictions"
          value={String(currentExperiments.length)}
          hint={outdatedExperiments.length > 0 ? `${outdatedExperiments.length} outdated kept as history` : undefined}
        />
        <StatTile
          label="Latest model"
          value={latestExperiment?.simulationName ?? "None"}
          hint={latestExperiment?.modelVersion}
        />
        <StatTile
          label="Latest saved"
          value={latestExperiment ? formatDateTime(latestExperiment.updatedAt) : "—"}
          hint={latestExperiment?.name}
        />
        <DetailPanel title="Latest prediction" icon={FlaskConical} className="lg:col-span-3">
          {latestExperiment ? (
            <div className="space-y-2">
              <p className="text-sm font-medium text-ink">{latestExperiment.name}</p>
              <p className="text-xs leading-relaxed text-ink-muted">{latestExperiment.hypothesis}</p>
              <div className="flex flex-wrap gap-1.5">
                {latestExperiment.result.outputs.slice(0, 6).map((output) => (
                  <Badge key={output.id} tone="outline" className="normal-case tracking-normal">
                    {output.label}:{" "}
                    {output.value == null ? "Not defined" : `${output.value} ${output.unit}`.trim()}
                  </Badge>
                ))}
              </div>
              {outdatedExperiments.length > 0 ? (
                <p className="text-[11px] leading-relaxed text-warn">
                  {outdatedExperiments.length} older experiment{outdatedExperiments.length === 1 ? "" : "s"}{" "}
                  became outdated after a design change.
                </p>
              ) : null}
            </div>
          ) : (
            <p className="text-xs leading-relaxed text-ink-faint">
              No current simulation prediction yet. Save an experiment to compare it with physical measurements.
            </p>
          )}
        </DetailPanel>
      </div>
    );
  }

  if (stage.visual === "construction") {
    const focusTask =
      tasks.find((task) => task.status === "in-progress") ??
      tasks.find((task) => task.status === "ready") ??
      tasks[0];
    const completedTasks = tasks.filter((task) => task.status === "completed").length;
    return (
      <div className="space-y-3">
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <StatTile
            label="Build tasks"
            value={tasks.length > 0 ? `${completedTasks}/${tasks.length}` : "No plan"}
          />
          <StatTile
            label="Ready now"
            value={String(tasks.filter((task) => task.status === "ready").length)}
            tone="text-info"
          />
          <StatTile
            label="Blocked"
            value={String(tasks.filter((task) => task.status === "blocked").length)}
            tone={tasks.some((task) => task.status === "blocked") ? "text-warn" : "text-ok"}
          />
          <StatTile label="Build log" value={String(workspace.buildLog.length)} />
        </div>
        <DetailPanel title="What you need" icon={Cpu}>
          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <SectionLabel>Components</SectionLabel>
              <div className="mt-1.5">
                <ChipList items={stage.components} empty="No components tied to this stage." />
              </div>
            </div>
            <div>
              <SectionLabel>Tools</SectionLabel>
              <div className="mt-1.5">
                <ChipList items={stage.tools} empty="No special tools required." />
              </div>
            </div>
            <div>
              <SectionLabel>Materials</SectionLabel>
              <div className="mt-1.5">
                <ChipList items={stage.materials} empty="No materials required." />
              </div>
            </div>
          </div>
        </DetailPanel>
        <DetailPanel
          title="Task checklist & instructions"
          icon={Hammer}
          action={
            tasks.length > 0 ? <Badge tone="outline">{tasks.length} tasks</Badge> : undefined
          }
        >
          {tasks.length === 0 ? (
            <p className="text-xs leading-relaxed text-ink-faint">
              Generate the adaptive build plan to see construction task checklists and detailed instructions.
            </p>
          ) : (
            <div className="space-y-2">
              {tasks.map((task) => {
                const isFocus = task.id === focusTask?.id;
                return (
                  <details
                    key={task.id}
                    open={isFocus}
                    className="group rounded-md border border-line bg-surface px-3 py-2.5"
                  >
                    <summary className="flex cursor-pointer list-none items-start gap-2.5 [&::-webkit-details-marker]:hidden">
                      <span className="mt-0.5 shrink-0">
                        <TaskGlyph task={task} />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-xs font-medium leading-relaxed text-ink">
                          {task.title}
                        </span>
                        <span className="mt-0.5 block font-mono text-[9px] uppercase tracking-[0.1em] text-ink-faint">
                          {task.subsystemName ?? "Project-wide"} · {task.estimatedDuration}
                        </span>
                      </span>
                      <Badge tone={task.status === "completed" ? "ok" : task.status === "blocked" ? "warn" : "neutral"}>
                        {task.status.replace(/-/g, " ")}
                      </Badge>
                    </summary>
                    <div className="mt-2.5 space-y-2 border-t border-line pt-2.5 pl-6">
                      <p className="text-xs leading-relaxed text-ink-muted">{task.purpose || task.description}</p>
                      {task.instructions.length > 0 ? (
                        <ol className="list-decimal space-y-1 pl-4 text-xs leading-relaxed text-ink-muted">
                          {task.instructions.slice(0, 5).map((step, index) => (
                            <li key={index}>{step}</li>
                          ))}
                        </ol>
                      ) : null}
                      {task.requiredTools.length > 0 || task.requiredMaterials.length > 0 ? (
                        <p className="text-[11px] leading-relaxed text-ink-faint">
                          {task.requiredTools.length > 0 ? `Tools: ${task.requiredTools.join(", ")}. ` : ""}
                          {task.requiredMaterials.length > 0
                            ? `Materials: ${task.requiredMaterials.join(", ")}.`
                            : ""}
                        </p>
                      ) : null}
                      {task.expectedResult ? (
                        <p className="text-[11px] leading-relaxed text-ink-faint">
                          <span className="font-medium text-ink-muted">Expected result: </span>
                          {task.expectedResult}
                        </p>
                      ) : null}
                    </div>
                  </details>
                );
              })}
            </div>
          )}
        </DetailPanel>
      </div>
    );
  }

  if (stage.visual === "measurement") {
    return (
      <div className="space-y-3">
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <StatTile label="Measurements" value={String(workspace.measurements.length)} />
          <StatTile label="Tests passed" value={String(passedTests)} tone="text-ok" />
          <StatTile
            label="Tests needing work"
            value={String(failedTests)}
            tone={failedTests > 0 ? "text-warn" : "text-ink"}
          />
          <StatTile label="Experiments" value={String(experiments.length)} />
        </div>
        <div className="grid gap-3 lg:grid-cols-2">
          <DetailPanel title="Test procedures & expected results" icon={Ruler}>
            {blueprintTests.length === 0 && latestTests.length === 0 ? (
              <p className="text-xs leading-relaxed text-ink-faint">
                Test procedures appear here after the adaptive build plan is generated or you create a physical test.
              </p>
            ) : (
              <div className="space-y-2">
                {blueprintTests.slice(0, 3).map((test) => (
                  <details key={test.id} className="rounded-md border border-line bg-surface px-3 py-2">
                    <summary className="cursor-pointer text-xs font-medium text-ink hover:text-accent">
                      {test.title}
                    </summary>
                    <div className="mt-2 space-y-1.5 text-[11px] leading-relaxed text-ink-muted">
                      <ol className="list-decimal space-y-1 pl-4">
                        {test.procedure.slice(0, 4).map((step, index) => (
                          <li key={index}>{step}</li>
                        ))}
                      </ol>
                      {test.expectedObservations.length > 0 ? (
                        <p className="text-ink-faint">
                          Expected: {test.expectedObservations.join(" ")}
                        </p>
                      ) : null}
                    </div>
                  </details>
                ))}
                {latestTests.slice(0, 3).map((test) => (
                  <div key={test.id} className="rounded-md border border-line bg-surface px-3 py-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-xs font-medium text-ink">{test.name}</p>
                      <Badge tone={test.result?.status === "passed" ? "ok" : test.result ? "warn" : "neutral"}>
                        {test.result?.status?.replace(/-/g, " ") ?? test.status.replace(/-/g, " ")}
                      </Badge>
                    </div>
                    <p className="mt-1 text-[11px] leading-relaxed text-ink-faint">
                      Expected: {test.expectedResults}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </DetailPanel>
          <div className="space-y-3">
            <DetailPanel title="Latest measurement" icon={Check}>
              {latestMeasurement ? (
                <div>
                  <p className="text-sm font-medium text-ink">
                    {latestMeasurement.name}: {latestMeasurement.value} {latestMeasurement.unit}
                  </p>
                  <p className="mt-1 text-[11px] leading-relaxed text-ink-faint">
                    {formatDateTime(latestMeasurement.timestamp)}
                    {latestMeasurement.instrument ? ` · ${latestMeasurement.instrument}` : ""}
                  </p>
                  {latestMeasurement.conditions ? (
                    <p className="mt-1 text-xs leading-relaxed text-ink-muted">
                      Conditions: {latestMeasurement.conditions}
                    </p>
                  ) : null}
                </div>
              ) : (
                <p className="text-xs leading-relaxed text-ink-faint">No physical measurement recorded yet.</p>
              )}
            </DetailPanel>
            <DetailPanel title="Experiment records" icon={FlaskConical}>
              {experiments.length === 0 ? (
                <p className="text-xs leading-relaxed text-ink-faint">No saved experiments yet.</p>
              ) : (
                <ul className="space-y-1.5">
                  {experiments.slice(-3).map((experiment) => (
                    <li key={experiment.id} className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="text-ink-muted">{experiment.name}</span>
                      <Badge tone={experiment.invalidatedByChangeId ? "warn" : "outline"}>
                        {experiment.invalidatedByChangeId ? "outdated" : "current"}
                      </Badge>
                    </li>
                  ))}
                </ul>
              )}
            </DetailPanel>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="grid gap-3 lg:grid-cols-2">
        <DetailPanel title="Troubleshooting & open issues" icon={CircleAlert}>
          {openIssues.length === 0 && openTroubleshooting.length === 0 ? (
            <p className="flex items-center gap-2 text-xs leading-relaxed text-ink-muted">
              <CircleCheck className="h-4 w-4 shrink-0 text-ok" aria-hidden />
              No open issues or troubleshooting records.
            </p>
          ) : (
            <ul className="space-y-2">
              {openIssues.slice(0, 4).map((issue) => (
                <li key={issue.id} className="rounded-md border border-warn/30 bg-warn-soft/25 px-3 py-2 text-xs">
                  <span className="font-medium text-ink">{issue.title}</span>
                  <span className="ml-1.5 text-ink-faint">· {issue.severity}</span>
                </li>
              ))}
              {openTroubleshooting.slice(0, 3).map((record) => (
                <li key={record.id} className="rounded-md border border-line bg-surface px-3 py-2 text-xs text-ink-muted">
                  {record.problem}
                </li>
              ))}
            </ul>
          )}
        </DetailPanel>
        <DetailPanel title="Design changes & proposals" icon={Wrench}>
          {pendingProposals.length === 0 && pendingChanges.length === 0 ? (
            <p className="text-xs leading-relaxed text-ink-faint">
              No design changes or pending improvement proposals yet.
            </p>
          ) : (
            <div className="space-y-2">
              {pendingProposals.slice(0, 3).map((proposal) => (
                <div key={proposal.id} className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="text-ink-muted">{proposal.title}</span>
                  <Badge tone="warn">proposed</Badge>
                </div>
              ))}
              {pendingChanges.slice(-3).reverse().map((change) => (
                <div key={change.id} className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="text-ink-muted">{change.title}</span>
                  <Badge tone="outline">revision {change.nextRevision ?? "—"}</Badge>
                </div>
              ))}
            </div>
          )}
        </DetailPanel>
      </div>
      <DetailPanel title="Final validation" icon={Target}>
        <div className="space-y-2.5">
          <Progress value={stage.progressPercent} label={`${stage.title} stage progress`} />
          <ul className="grid gap-2 sm:grid-cols-2">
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
        </div>
      </DetailPanel>
    </div>
  );
}

function TimelineStage({
  project,
  stage,
  expanded,
  isLast,
  nextStatus,
  onToggle,
  onAction,
  onOpenStageTools,
}: {
  project: EngineeringProject;
  stage: WorkflowStage;
  expanded: boolean;
  isLast: boolean;
  nextStatus: WorkflowStageStatus | null;
  onToggle: () => void;
  onAction: (action: WorkflowAction) => void;
  onOpenStageTools: () => void;
}) {
  const VisualIcon = VISUAL_ICONS[stage.visual];
  const detailId = `roadmap-stage-${stage.id}`;
  const railTone =
    stage.status === "completed"
      ? "bg-gradient-to-b from-ok/70 via-ok/35 to-line"
      : stage.status === "current"
        ? "bg-gradient-to-b from-accent/70 via-accent/25 to-line"
        : stage.status === "blocked"
          ? "bg-gradient-to-b from-danger/60 via-danger/25 to-line"
          : nextStatus === "completed"
            ? "bg-line"
            : "bg-line";

  return (
    <li className="relative pl-10 sm:pl-12">
      {!isLast ? (
        <span
          aria-hidden
          className={cn("absolute left-[15px] top-10 -bottom-3 w-px sm:left-[19px]", railTone)}
        />
      ) : null}
      <span
        aria-hidden
        className={cn(
          "absolute left-0 top-2 flex h-8 w-8 items-center justify-center rounded-full border font-mono text-[11px] font-semibold shadow-[0_0_0_4px_var(--color-canvas)] sm:h-10 sm:w-10 sm:text-xs",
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

      <div
        className={cn(
          "overflow-hidden rounded-xl border transition-[border-color,background-color,box-shadow]",
          STATUS_CARD_STYLES[stage.status],
        )}
      >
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
              <span className="inline-flex items-center gap-1.5 font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-ink-faint">
                Stage {String(stage.number).padStart(2, "0")}
                <VisualIcon className="h-3.5 w-3.5" aria-hidden />
              </span>
              <Badge tone={STATUS_TONES[stage.status]}>
                <StatusGlyph status={stage.status} />
                {STATUS_LABELS[stage.status]}
              </Badge>
              {stage.remainingActions > 0 ? (
                <span className="text-[11px] text-ink-faint">
                  {stage.remainingActions} {stage.remainingActions === 1 ? "step" : "steps"} left
                </span>
              ) : (
                <span className="text-[11px] text-ok">All steps complete</span>
              )}
            </div>
            <h3 className="mt-1.5 text-base font-semibold tracking-tight text-ink sm:text-lg">
              {stage.title}
            </h3>
            <p className="mt-0.5 line-clamp-2 text-xs leading-relaxed text-ink-muted">{stage.objective}</p>
            <div className="mt-3 flex max-w-md items-center gap-3">
              <Progress
                value={stage.progressPercent}
                label={`${stage.title} stage progress`}
                className="h-1 flex-1"
              />
              <span className="w-9 text-right font-mono text-[10px] text-ink-faint">
                {stage.progressPercent}%
              </span>
            </div>
          </div>
          <span className="flex shrink-0 flex-col items-center gap-1 pt-0.5 text-ink-faint">
            <ChevronDown
              className={cn("h-4 w-4 transition-transform duration-200", expanded && "rotate-180 text-accent")}
              aria-hidden
            />
            <span className="hidden font-mono text-[9px] uppercase tracking-[0.1em] sm:inline">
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

            {stage.nextActions.length > 0 ? (
              <div className="space-y-2">
                <SectionLabel>Next actions in this stage</SectionLabel>
                <div className="grid gap-2 md:grid-cols-2">
                  {stage.nextActions.slice(0, 2).map((action) => (
                    <div
                      key={action.id}
                      className="flex flex-col gap-2.5 rounded-lg border border-accent/25 bg-accent/[0.045] p-3 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-semibold leading-relaxed text-ink">{action.title}</p>
                        <p className="mt-0.5 line-clamp-2 text-[11px] leading-relaxed text-ink-muted">
                          {action.description}
                        </p>
                      </div>
                      <Button size="sm" variant="secondary" className="shrink-0" onClick={() => onAction(action)}>
                        {action.actionLabel}
                        <ArrowRight className="h-3.5 w-3.5" aria-hidden />
                      </Button>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <div className="flex items-center gap-2 rounded-lg border border-ok/25 bg-ok-soft/25 px-3 py-2 text-xs text-ink-muted">
                <CircleCheck className="h-4 w-4 shrink-0 text-ok" aria-hidden />
                {stage.status === "completed"
                  ? "This stage is complete. Its records stay saved and update when the design changes."
                  : "No action can start yet. Finish the earlier stage or resolve the blocker first."}
              </div>
            )}

            <StageDetail project={project} stage={stage} />

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line/70 pt-3.5">
              <p className="flex items-center gap-1.5 text-[11px] leading-relaxed text-ink-faint">
                <Clock className="h-3.5 w-3.5" aria-hidden />
                {stage.whyItMatters}
              </p>
              <Button size="sm" variant="ghost" onClick={onOpenStageTools}>
                Open full stage tools
                <ArrowRight className="h-3.5 w-3.5" aria-hidden />
              </Button>
            </div>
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
  onToggleStage,
  onAction,
  onOpenStageTools,
}: {
  project: EngineeringProject;
  roadmap: ProjectRoadmap;
  expandedStageId: WorkflowStage["id"] | null;
  onToggleStage: (stageId: WorkflowStage["id"]) => void;
  onAction: (action: WorkflowAction) => void;
  onOpenStageTools: (stageId: WorkflowStage["id"]) => void;
}) {
  const topAction = roadmap.topAction;

  return (
    <div className="space-y-4">
      <Card className="overflow-hidden">
        <div className="bg-forge-panel border-b border-line bg-surface-subtle/50">
          <div className="flex flex-col gap-5 p-5 sm:p-6 lg:flex-row lg:items-end lg:justify-between">
            <div className="min-w-0 max-w-2xl">
              <SectionLabel className="text-accent">Project roadmap</SectionLabel>
              <div className="mt-2 flex flex-wrap items-center gap-2.5">
                <h2 className="text-2xl font-semibold tracking-tight text-ink sm:text-[28px]">
                  Engineering roadmap
                </h2>
                <Badge tone={roadmap.currentStage ? (roadmap.currentStage.status === "blocked" ? "danger" : "accent") : "ok"}>
                  {roadmap.statusLabel}
                </Badge>
              </div>
              <p className="mt-1.5 text-sm leading-relaxed text-ink-muted">{roadmap.statusDetail}</p>

              {topAction ? (
                <div className="mt-4 flex flex-col gap-3 rounded-lg border border-accent/30 bg-surface/80 p-3.5 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <p className="font-mono text-[9px] uppercase tracking-[0.14em] text-accent">
                      Continue your project
                    </p>
                    <p className="mt-0.5 text-sm font-semibold text-ink">{topAction.title}</p>
                    <p className="mt-0.5 line-clamp-2 text-xs leading-relaxed text-ink-muted">
                      {topAction.description}
                    </p>
                  </div>
                  <Button size="sm" className="shrink-0" onClick={() => onAction(topAction)}>
                    {topAction.actionLabel}
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden />
                  </Button>
                </div>
              ) : (
                <div className="mt-4 flex items-center gap-2 rounded-lg border border-ok/30 bg-ok-soft/30 px-3.5 py-3 text-sm text-ink-muted">
                  <CircleCheck className="h-4 w-4 shrink-0 text-ok" aria-hidden />
                  All roadmap stages are complete. Review the report and note any remaining limitations.
                </div>
              )}
            </div>

            <div className="w-full shrink-0 space-y-2.5 rounded-xl border border-line bg-surface/80 p-4 lg:max-w-xs">
              <div className="flex items-center justify-between text-xs text-ink-muted">
                <span>
                  {roadmap.completedStages} of {roadmap.totalStages} stages complete
                </span>
                <span className="font-mono text-ink-faint">{roadmap.overallProgressPercent}%</span>
              </div>
              <Progress value={roadmap.overallProgressPercent} label="Roadmap progress" />
              <div className="grid grid-cols-2 gap-2 pt-1">
                <StatTile
                  label="Components"
                  value={String(project.blueprint?.components.length ?? 0)}
                  hint={`${project.blueprint?.subsystems.length ?? 0} subsystems`}
                />
                <StatTile
                  label="Experiments"
                  value={String(project.experiments?.length ?? 0)}
                  hint={`${project.buildBlueprint?.tasks.filter((task) => task.status === "completed").length ?? 0}/${project.buildBlueprint?.tasks.length ?? 0} tasks done`}
                />
              </div>
              {roadmap.attention.length > 0 ? (
                <p className="flex items-center gap-1.5 pt-1 text-[11px] text-ink-faint">
                  <CircleAlert className="h-3.5 w-3.5 shrink-0 text-warn" aria-hidden />
                  {roadmap.attention.length} item{roadmap.attention.length === 1 ? "" : "s"} need attention
                </p>
              ) : null}
            </div>
          </div>
        </div>

        <div className="p-4 sm:p-6">
          <ol className="space-y-3" aria-label="Project stages">
            {roadmap.stages.map((stage, index) => (
              <TimelineStage
                key={stage.id}
                project={project}
                stage={stage}
                expanded={expandedStageId === stage.id}
                isLast={index === roadmap.stages.length - 1}
                nextStatus={roadmap.stages[index + 1]?.status ?? null}
                onToggle={() => onToggleStage(stage.id)}
                onAction={onAction}
                onOpenStageTools={() => onOpenStageTools(stage.id)}
              />
            ))}
          </ol>
        </div>
      </Card>
    </div>
  );
}
