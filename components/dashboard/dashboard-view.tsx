"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  Bot,
  CircleAlert,
  CircleCheck,
  Clock,
  Compass,
  Cpu,
  FlaskConical,
  Gauge,
  Plus,
  Route,
  Wrench,
} from "lucide-react";
import type { EngineeringProject } from "@/types/project";
import type { ProjectRoadmap, WorkflowStageStatus } from "@/types/workflow";
import { PageHeader } from "@/components/layout/page-header";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { buttonClasses } from "@/components/ui/button";
import { SectionLabel } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import {
  ComplexityBadge,
  DisciplineBadge,
  ProjectStatusBadge,
} from "@/components/engineering/badges";
import { AccountModeNotice } from "@/components/auth/account-mode-notice";
import { useAuthRevision } from "@/components/auth/auth-context";
import { getProjectRepository } from "@/lib/storage/project-repository";
import { SUGGESTED_IDEAS, buildIdeaPrefillHref } from "@/lib/projects/suggested-ideas";
import { DISCIPLINE_INFO, EXPERIENCE_LEVEL_INFO } from "@/lib/engineering/disciplines";
import { buildProjectRoadmap } from "@/lib/workflow/roadmap";
import { cn, formatDate, formatUsd } from "@/lib/utils/format";

function DashboardSkeleton() {
  return (
    <div className="animate-pulse space-y-5" aria-hidden>
      <div className="h-56 rounded-md border border-line bg-surface" />
      <div className="grid gap-5 lg:grid-cols-12">
        <div className="h-72 rounded-md border border-line bg-surface lg:col-span-8" />
        <div className="h-72 rounded-md border border-line bg-surface lg:col-span-4" />
      </div>
    </div>
  );
}

const STAGE_LABELS: Record<WorkflowStageStatus, string> = {
  completed: "Complete",
  current: "Current",
  upcoming: "Upcoming",
  blocked: "Blocked",
};

const STAGE_DOT: Record<WorkflowStageStatus, string> = {
  completed: "bg-ok",
  current: "bg-accent",
  upcoming: "bg-line-strong",
  blocked: "bg-danger",
};

function MetricCell({
  label,
  value,
  hint,
}: {
  label: string;
  value: string;
  hint?: string;
}) {
  return (
    <div className="px-4 py-3.5 sm:px-5">
      <p className="font-mono text-[10px] font-medium uppercase tracking-[0.12em] text-ink-faint">
        {label}
      </p>
      <p className="mt-1 font-mono text-xl font-medium leading-none tracking-[-0.02em] text-ink sm:text-[22px]">
        {value}
      </p>
      {hint ? <p className="mt-1.5 truncate text-[11px] text-ink-faint">{hint}</p> : null}
    </div>
  );
}

function PhaseStrip({ roadmap }: { roadmap: ProjectRoadmap }) {
  return (
    <div className="border-t border-line bg-shell/50 px-5 py-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <SectionLabel>Engineering phases</SectionLabel>
        <span className="font-mono text-[11px] text-ink-faint">
          {roadmap.completedStages}/{roadmap.totalStages} stages · {roadmap.completedTasks}/
          {roadmap.totalTasks} tasks
        </span>
      </div>
      <ol className="mt-3 grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-4 lg:grid-cols-7">
        {roadmap.stages.map((stage) => (
          <li key={stage.id} className="min-w-0">
            <div className="flex items-center justify-between gap-2">
              <span
                className={cn(
                  "font-mono text-[10px] font-medium",
                  stage.status === "current" ? "text-accent" : "text-ink-faint",
                )}
              >
                {String(stage.number).padStart(2, "0")}
              </span>
              <span className="flex items-center gap-1 font-mono text-[10px] text-ink-faint">
                <span aria-hidden className={cn("h-1 w-1 rounded-full", STAGE_DOT[stage.status])} />
                {STAGE_LABELS[stage.status]}
              </span>
            </div>
            <p
              className={cn(
                "mt-1 truncate text-xs font-medium",
                stage.status === "current"
                  ? "text-ink"
                  : stage.status === "upcoming"
                    ? "text-ink-muted"
                    : "text-ink-muted",
              )}
            >
              {stage.title}
            </p>
            <Progress
              value={stage.progressPercent}
              label={`${stage.title} stage progress`}
              className="mt-2"
            />
          </li>
        ))}
      </ol>
    </div>
  );
}

function DashboardViewContent() {
  const [projects, setProjects] = useState<EngineeringProject[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const list = await getProjectRepository().list();
        if (!cancelled) setProjects(list);
      } catch {
        if (!cancelled) setError("FORGE could not load your saved projects. Reload the page and try again.");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const primary = projects?.[0] ?? null;
  const roadmap = primary ? buildProjectRoadmap(primary) : null;
  const currentStage = roadmap?.currentStage ?? null;
  const topAction = roadmap?.topAction ?? null;
  const attention = roadmap?.attention.slice(0, 4) ?? [];
  const activity = roadmap?.activity.slice(0, 5) ?? [];
  const blockedCount = (projects ?? []).filter((project) =>
    project.blueprint ? buildProjectRoadmap(project).statusLabel.toLowerCase().includes("blocked") : false,
  ).length;

  return (
    <div>
      <PageHeader
        eyebrow="Engineering workspace"
        title="Command center"
        description="See what you are building, where it stands, and the next engineering action to take."
        actions={
          <Link href="/projects/new" className={buttonClasses({ variant: "primary" })}>
            <Plus className="h-4 w-4" aria-hidden />
            New project
          </Link>
        }
      />

      <AccountModeNotice className="mb-6" />

      {error ? (
        <Alert tone="danger" title="Projects could not be loaded" className="mb-6">
          {error}
        </Alert>
      ) : null}

      {projects === null && !error ? <DashboardSkeleton /> : null}

      {projects !== null ? (
        projects.length === 0 || !primary || !roadmap ? (
          <div className="space-y-8">
            <section className="relative overflow-hidden rounded-md border border-line bg-surface">
              <div className="bg-grid-fade pointer-events-none absolute inset-0" aria-hidden />
              <div className="relative p-6 sm:p-10">
                <SectionLabel className="text-accent">Welcome to FORGE</SectionLabel>
                <h2 className="mt-3 max-w-xl text-2xl font-semibold leading-tight tracking-[-0.025em] text-ink sm:text-[32px]">
                  Start with an idea. Build a real engineering project.
                </h2>
                <p className="mt-3 max-w-2xl text-sm leading-relaxed text-ink-muted">
                  Describe what you want to build. FORGE defines the engineering problem, checks
                  what is realistic against your constraints, and turns it into ordered build
                  stages you can test and improve.
                </p>
                <div className="mt-6 flex flex-wrap items-center gap-2">
                  <Link href="/projects/new" className={buttonClasses({ variant: "primary", size: "lg" })}>
                    <Plus className="h-4 w-4" aria-hidden />
                    Start your first project
                  </Link>
                  <Link href="/explore" className={buttonClasses({ variant: "secondary", size: "lg" })}>
                    <Compass className="h-4 w-4" aria-hidden />
                    Explore starter ideas
                  </Link>
                </div>
                <div className="mt-8 grid gap-0 border-t border-line pt-5 sm:grid-cols-3 sm:divide-x sm:divide-line">
                  {[
                    ["01", "Define", "AI interprets your idea and names the engineering problem."],
                    ["02", "Validate", "A deterministic engine checks budget, tools, and compatibility."],
                    ["03", "Build", "Follow the roadmap, simulate, measure, and test real work."],
                  ].map(([number, title, body]) => (
                    <div key={number} className="py-3 sm:px-5 sm:py-0 sm:first:pl-0">
                      <span className="font-mono text-[11px] text-accent">{number}</span>
                      <p className="mt-1 text-sm font-medium text-ink">{title}</p>
                      <p className="mt-1 text-[13px] leading-relaxed text-ink-muted">{body}</p>
                    </div>
                  ))}
                </div>
              </div>
            </section>

            <section aria-labelledby="starter-ideas-heading">
              <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
                <div>
                  <SectionLabel>Starter ideas</SectionLabel>
                  <h2 id="starter-ideas-heading" className="mt-1 text-lg font-semibold tracking-[-0.015em] text-ink">
                    Suggested engineering projects
                  </h2>
                </div>
                <Link
                  href="/explore"
                  className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:text-accent-strong"
                >
                  Explore all ideas
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden />
                </Link>
              </div>
              <div className="grid gap-4 md:grid-cols-3">
                {SUGGESTED_IDEAS.slice(0, 3).map((idea) => (
                  <Link
                    key={idea.id}
                    href={buildIdeaPrefillHref(idea)}
                    className="group rounded-md border border-line bg-surface p-4 transition-colors hover:border-line-strong"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <Badge tone="outline">{DISCIPLINE_INFO[idea.discipline].label}</Badge>
                      <span className="font-mono text-[11px] text-ink-faint">
                        ~{formatUsd(idea.suggestedBudget)}
                      </span>
                    </div>
                    <h3 className="mt-3 text-sm font-semibold text-ink group-hover:text-accent-strong">
                      {idea.title}
                    </h3>
                    <p className="mt-1.5 line-clamp-2 text-[13px] leading-relaxed text-ink-muted">
                      {idea.summary}
                    </p>
                  </Link>
                ))}
              </div>
            </section>
          </div>
        ) : (
          <div className="space-y-5">
            {/* Primary project command panel */}
            <section
              aria-label="Current project summary"
              className="overflow-hidden rounded-md border border-line bg-surface bg-forge-panel"
            >
              <div className="grid lg:grid-cols-[minmax(0,1fr)_340px]">
                <div className="p-5 sm:p-6">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <ProjectStatusBadge status={primary.status} />
                    <DisciplineBadge discipline={primary.discipline} />
                    <ComplexityBadge complexity={primary.complexity} />
                  </div>
                  <div className="mt-3 flex flex-wrap items-baseline justify-between gap-2">
                    <SectionLabel>Current project</SectionLabel>
                    <span className="font-mono text-[11px] text-ink-faint">
                      Updated {formatDate(primary.updatedAt)}
                    </span>
                  </div>
                  <h2 className="mt-1.5 text-xl font-semibold leading-tight tracking-[-0.025em] text-ink sm:text-2xl">
                    <Link
                      href={`/projects/${primary.id}`}
                      className="transition-colors hover:text-accent-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45"
                    >
                      {primary.title}
                    </Link>
                  </h2>
                  <p className="mt-2 max-w-2xl text-[13px] leading-relaxed text-ink-muted sm:text-sm">
                    {primary.objective || primary.description || primary.originalIdea}
                  </p>
                  <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-ink-faint">
                    <span>{EXPERIENCE_LEVEL_INFO[primary.experienceLevel].label}</span>
                    <span aria-hidden className="text-line-strong">·</span>
                    <span>{primary.projectMode === "team" ? "Team project" : "Individual project"}</span>
                    {currentStage ? (
                      <>
                        <span aria-hidden className="text-line-strong">·</span>
                        <span>
                          Phase {currentStage.number.toString().padStart(2, "0")} — {currentStage.title}
                        </span>
                      </>
                    ) : null}
                  </div>
                  <div className="mt-5 flex flex-wrap items-center gap-2">
                    <Link
                      href={`/projects/${primary.id}`}
                      className={buttonClasses({ variant: "primary", size: "sm" })}
                    >
                      Open workspace
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden />
                    </Link>
                    <Link
                      href={`/projects/${primary.id}/report`}
                      className={buttonClasses({ variant: "secondary", size: "sm" })}
                    >
                      Open report
                    </Link>
                  </div>
                </div>

                <dl className="grid grid-cols-2 divide-x divide-y divide-line border-t border-line bg-shell/40 lg:grid-cols-2 lg:border-l lg:border-t-0 lg:border-l-line">
                  <MetricCell
                    label="Progress"
                    value={`${roadmap.overallProgressPercent}%`}
                    hint={roadmap.statusLabel}
                  />
                  <MetricCell
                    label="Stages"
                    value={`${roadmap.completedStages}/${roadmap.totalStages}`}
                    hint={currentStage ? `Now: ${currentStage.title}` : "Roadmap complete"}
                  />
                  <MetricCell
                    label="Tasks"
                    value={`${roadmap.completedTasks}/${roadmap.totalTasks}`}
                    hint="Required tasks done"
                  />
                  <MetricCell
                    label="Attention"
                    value={String(roadmap.attention.length)}
                    hint={roadmap.attention.length === 0 ? "No open blockers" : "Items need review"}
                  />
                </dl>
              </div>
              <PhaseStrip roadmap={roadmap} />
            </section>

            <div className="grid gap-5 lg:grid-cols-12">
              <div className="min-w-0 space-y-5 lg:col-span-8">
                {/* Dominant next action */}
                <section
                  aria-label="Next recommended engineering action"
                  className="relative overflow-hidden rounded-md border border-accent/25 bg-surface"
                >
                  <span aria-hidden className="absolute inset-y-0 left-0 w-[2px] bg-accent" />
                  <div className="bg-grid pointer-events-none absolute inset-0 opacity-40" aria-hidden />
                  <div className="relative p-5 pl-6 sm:p-7 sm:pl-8">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="flex items-center gap-2 font-mono text-[11px] font-medium uppercase tracking-[0.12em] text-accent">
                        <Route className="h-3.5 w-3.5" aria-hidden />
                        {topAction ? "Next recommended action" : "Project status"}
                      </p>
                      {currentStage ? (
                        <Badge tone={currentStage.status === "blocked" ? "danger" : "accent"}>
                          Phase {currentStage.number.toString().padStart(2, "0")} · {currentStage.title}
                        </Badge>
                      ) : null}
                    </div>

                    {topAction ? (
                      <>
                        <h2 className="mt-4 max-w-2xl text-[22px] font-semibold leading-tight tracking-[-0.025em] text-ink sm:text-[26px]">
                          {topAction.title}
                        </h2>
                        <p className="mt-2.5 max-w-2xl text-sm leading-relaxed text-ink-muted">
                          {topAction.description}
                        </p>
                        {topAction.whyItMatters ? (
                          <p className="mt-2 max-w-2xl border-l border-line pl-3 text-[13px] leading-relaxed text-ink-faint">
                            {topAction.whyItMatters}
                          </p>
                        ) : null}
                        {currentStage?.blockerTitles[0] ? (
                          <p className="mt-3 flex items-start gap-2 text-xs leading-relaxed text-danger">
                            <CircleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
                            Blocked: {currentStage.blockerTitles[0]}
                          </p>
                        ) : null}
                        <div className="mt-5 flex flex-wrap items-center gap-2">
                          <Link
                            href={`/projects/${primary.id}`}
                            className={buttonClasses({ variant: "primary" })}
                          >
                            {topAction.actionLabel}
                            <ArrowRight className="h-4 w-4" aria-hidden />
                          </Link>
                          <span className="text-xs text-ink-faint">
                            Opens in the project workspace with this phase and tool ready.
                          </span>
                        </div>
                      </>
                    ) : (
                      <>
                        <h2 className="mt-4 text-[22px] font-semibold leading-tight tracking-[-0.025em] text-ink sm:text-[26px]">
                          All roadmap stages are complete.
                        </h2>
                        <p className="mt-2.5 max-w-2xl text-sm leading-relaxed text-ink-muted">
                          Review the engineering report, record remaining limitations, and verify
                          your final measurements and test results.
                        </p>
                        <div className="mt-5 flex flex-wrap gap-2">
                          <Link
                            href={`/projects/${primary.id}/report`}
                            className={buttonClasses({ variant: "primary" })}
                          >
                            Open report
                            <ArrowRight className="h-4 w-4" aria-hidden />
                          </Link>
                        </div>
                      </>
                    )}
                  </div>
                </section>

                <div className="grid gap-5 md:grid-cols-2">
                  <section className="rounded-md border border-line bg-surface">
                    <div className="flex items-center justify-between gap-2 border-b border-line px-4 py-3">
                      <h3 className="text-[13px] font-medium text-ink">Requires attention</h3>
                      <span className="font-mono text-[11px] text-ink-faint">
                        {roadmap.attention.length}
                      </span>
                    </div>
                    {attention.length === 0 ? (
                      <p className="flex items-center gap-2 px-4 py-5 text-[13px] text-ink-muted">
                        <CircleCheck className="h-4 w-4 text-ok" aria-hidden />
                        No blockers or open warnings.
                      </p>
                    ) : (
                      <ul className="divide-y divide-line">
                        {attention.map((item) => (
                          <li key={item.id} className="px-4 py-3">
                            <p className="flex items-start gap-2 text-[13px] font-medium text-ink">
                              <span
                                aria-hidden
                                className={cn(
                                  "mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full",
                                  item.severity === "critical"
                                    ? "bg-danger"
                                    : item.severity === "warning"
                                      ? "bg-warn"
                                      : "bg-info",
                                )}
                              />
                              {item.title}
                            </p>
                            <p className="mt-0.5 pl-3.5 text-xs leading-relaxed text-ink-muted">
                              {item.detail}
                            </p>
                          </li>
                        ))}
                      </ul>
                    )}
                  </section>

                  <section className="rounded-md border border-line bg-surface">
                    <div className="flex items-center justify-between gap-2 border-b border-line px-4 py-3">
                      <h3 className="text-[13px] font-medium text-ink">Recent engineering activity</h3>
                      <Clock className="h-3.5 w-3.5 text-ink-faint" aria-hidden />
                    </div>
                    {activity.length === 0 ? (
                      <p className="px-4 py-5 text-[13px] text-ink-muted">
                        Activity appears as you work through the roadmap and record project evidence.
                      </p>
                    ) : (
                      <ul className="divide-y divide-line">
                        {activity.map((item) => (
                          <li key={item.id} className="px-4 py-2.5">
                            <p className="text-[13px] leading-snug text-ink">{item.title}</p>
                            <p className="mt-0.5 line-clamp-1 text-xs text-ink-faint">{item.detail}</p>
                          </li>
                        ))}
                      </ul>
                    )}
                  </section>
                </div>
              </div>

              <aside className="min-w-0 space-y-5 lg:col-span-4">
                <section className="rounded-md border border-line bg-surface">
                  <div className="flex items-center justify-between gap-2 border-b border-line px-4 py-3">
                    <h3 className="text-[13px] font-medium text-ink">Projects</h3>
                    <Link
                      href="/projects"
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-accent hover:text-accent-strong"
                    >
                      View all
                      <ArrowRight className="h-3 w-3" aria-hidden />
                    </Link>
                  </div>
                  <ul className="divide-y divide-line">
                    {projects.slice(0, 5).map((project) => {
                      const projectRoadmap = buildProjectRoadmap(project);
                      const active = project.id === primary.id;
                      return (
                        <li key={project.id}>
                          <Link
                            href={`/projects/${project.id}`}
                            className="flex items-center justify-between gap-3 px-4 py-2.5 transition-colors hover:bg-surface-raised/50"
                          >
                            <span className="min-w-0">
                              <span
                                className={cn(
                                  "block truncate text-[13px]",
                                  active ? "font-medium text-ink" : "text-ink-muted",
                                )}
                              >
                                {project.title}
                              </span>
                              <span className="mt-0.5 block truncate font-mono text-[10px] text-ink-faint">
                                {project.blueprint
                                  ? `${projectRoadmap.completedStages}/${projectRoadmap.totalStages} stages · ${projectRoadmap.overallProgressPercent}%`
                                  : "Blueprint pending"}
                              </span>
                            </span>
                            <span className="shrink-0 font-mono text-[11px] text-ink-faint">
                              {active ? "Current" : <ArrowRight className="h-3.5 w-3.5" aria-hidden />}
                            </span>
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                </section>

                <section className="rounded-md border border-line bg-surface">
                  <div className="flex items-center justify-between gap-2 border-b border-line px-4 py-3">
                    <h3 className="text-[13px] font-medium text-ink">Suggested ideas</h3>
                    <Link
                      href="/explore"
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-accent hover:text-accent-strong"
                    >
                      Explore
                      <ArrowRight className="h-3 w-3" aria-hidden />
                    </Link>
                  </div>
                  <ul className="divide-y divide-line">
                    {SUGGESTED_IDEAS.slice(0, 3).map((idea) => (
                      <li key={idea.id}>
                        <Link
                          href={buildIdeaPrefillHref(idea)}
                          className="block px-4 py-2.5 transition-colors hover:bg-surface-raised/50"
                        >
                          <span className="flex items-baseline justify-between gap-2">
                            <span className="truncate text-[13px] text-ink">{idea.title}</span>
                            <span className="shrink-0 font-mono text-[10px] text-ink-faint">
                              ~{formatUsd(idea.suggestedBudget)}
                            </span>
                          </span>
                          <span className="mt-0.5 block truncate text-[11px] text-ink-faint">
                            {DISCIPLINE_INFO[idea.discipline].label} · {idea.suggestedTime}
                          </span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                </section>

                <section className="rounded-md border border-line bg-surface p-2">
                  <div className="grid grid-cols-2 gap-1">
                    {[
                      { href: "/simulations", label: "Simulation Lab", icon: FlaskConical },
                      { href: "/assistant", label: "Assistant", icon: Bot },
                      { href: "/components", label: "Component catalog", icon: Cpu },
                      { href: "/explore", label: "Starter ideas", icon: Compass },
                    ].map(({ href, label, icon: Icon }) => (
                      <Link
                        key={href}
                        href={href}
                        className="flex items-center gap-2 rounded-[4px] px-2.5 py-2 text-xs text-ink-muted transition-colors hover:bg-surface-raised hover:text-ink"
                      >
                        <Icon className="h-3.5 w-3.5 text-ink-faint" aria-hidden />
                        <span className="truncate">{label}</span>
                      </Link>
                    ))}
                  </div>
                </section>

                {blockedCount > 0 ? (
                  <p className="flex items-start gap-2 px-1 text-[11px] leading-relaxed text-ink-faint">
                    <Gauge className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
                    {blockedCount} project{blockedCount === 1 ? "" : "s"} blocked on a required
                    engineering action.
                  </p>
                ) : (
                  <p className="flex items-start gap-2 px-1 text-[11px] leading-relaxed text-ink-faint">
                    <Wrench className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
                    Engineering checks stay deterministic. AI explains results and never replaces
                    calculations.
                  </p>
                )}
              </aside>
            </div>
          </div>
        )
      ) : null}
    </div>
  );
}

export function DashboardView() {
  const authRevision = useAuthRevision();
  return <DashboardViewContent key={authRevision} />;
}
