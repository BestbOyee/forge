"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, Check, CircleAlert, Compass, Plus } from "lucide-react";
import type { EngineeringProject } from "@/types/project";
import type { ProjectRoadmap, WorkflowAction } from "@/types/workflow";
import { PageHeader } from "@/components/layout/page-header";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { buttonClasses } from "@/components/ui/button";
import { SectionLabel } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { DisciplineBadge, ProjectStatusBadge } from "@/components/engineering/badges";
import { useAuthRevision } from "@/components/auth/auth-context";
import { getProjectRepository } from "@/lib/storage/project-repository";
import { SUGGESTED_IDEAS, buildIdeaPrefillHref } from "@/lib/projects/suggested-ideas";
import { DISCIPLINE_INFO } from "@/lib/engineering/disciplines";
import { buildProjectRoadmap } from "@/lib/workflow/roadmap";
import { findStepForAction } from "@/lib/workflow/task-state";
import { cn, formatDate, formatUsd } from "@/lib/utils/format";
import { AnimatedNumber } from "@/components/motion/animated-number";
import { Reveal } from "@/components/motion/reveal";
import { SpotlightCard } from "@/components/motion/spotlight";
import { HeroBackdrop } from "@/components/effects/hero-backdrop";

function DashboardSkeleton() {
  return (
    <div className="space-y-4" aria-hidden>
      <Skeleton className="h-44" />
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_280px]">
        <Skeleton className="h-56" />
        <Skeleton className="h-56" />
      </div>
    </div>
  );
}

function actionHref(projectId: string, action: WorkflowAction, roadmap: ProjectRoadmap): string {
  const params = new URLSearchParams();
  const target = findStepForAction(roadmap, action);
  params.set("stage", target?.stage.id ?? (action.targetStageId || action.stageId));
  params.set("tool", action.tool);
  if (action.buildSection) params.set("section", action.buildSection);
  if (target?.step.id) params.set("task", target.step.id);
  else if (action.taskId) params.set("task", action.taskId);
  return `/projects/${projectId}?${params.toString()}`;
}

function PhaseProgression({
  project,
  roadmap,
}: {
  project: EngineeringProject;
  roadmap: ProjectRoadmap;
}) {
  return (
    <nav
      aria-label="Phase progression"
      className="flex flex-wrap items-center justify-between gap-3 border-t border-line bg-shell/40 px-4 py-3 sm:px-5"
    >
      <ol className="flex flex-wrap items-center gap-1.5">
        {roadmap.stages.map((stage) => {
          const current = stage.status === "current" || stage.status === "blocked";
          const done = stage.status === "completed";
          return (
            <li key={stage.id}>
              <Link
                href={`/projects/${project.id}?stage=${stage.id}`}
                aria-label={`Open ${stage.title} phase${current ? " (current phase)" : ""}`}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-md border px-2 py-1.5 text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45",
                  current
                    ? "border-accent/50 bg-accent/10 font-medium text-ink"
                    : done
                      ? "border-ok/25 bg-ok-soft/40 text-ink-muted hover:border-ok/40"
                      : "border-transparent text-ink-faint hover:border-line hover:bg-surface-raised/50 hover:text-ink-muted",
                )}
              >
                {done ? (
                  <Check className="h-3 w-3 shrink-0 text-ok" aria-hidden />
                ) : stage.status === "blocked" ? (
                  <CircleAlert className="h-3 w-3 shrink-0 text-danger" aria-hidden />
                ) : (
                  <span
                    aria-hidden
                    className={cn(
                      "h-1.5 w-1.5 shrink-0 rounded-full",
                      current ? "animate-pulse-dot bg-accent" : "bg-line-strong",
                    )}
                  />
                )}
                {stage.title}
              </Link>
            </li>
          );
        })}
      </ol>
      <Link
        href={`/projects/${project.id}`}
        className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:text-accent-strong"
      >
        Open roadmap
        <ArrowRight className="h-3.5 w-3.5" aria-hidden />
      </Link>
    </nav>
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
  const otherProjects = (projects ?? []).slice(0, 5);

  return (
    <div>
      <PageHeader
        eyebrow="Engineering workspace"
        title="Dashboard"
        description="Your current project and next step."
        actions={
          <Link href="/projects/new" className={buttonClasses({ variant: "primary" })}>
            <Plus className="h-4 w-4" aria-hidden />
            New project
          </Link>
        }
      />

      {error ? (
        <Alert tone="danger" title="Projects could not be loaded" className="mb-6">
          {error}
        </Alert>
      ) : null}

      {projects === null && !error ? <DashboardSkeleton /> : null}

      {projects !== null ? (
        projects.length === 0 || !primary || !roadmap ? (
          <div className="space-y-10">
            <Reveal>
              <section className="relative overflow-hidden rounded-xl border border-line bg-surface shadow-[var(--shadow-panel)]">
                <HeroBackdrop />
                <div className="relative p-6 sm:p-10">
                  <SectionLabel className="text-accent">Welcome to FORGE</SectionLabel>
                  <h2 className="mt-3 max-w-xl text-2xl font-semibold leading-[1.08] tracking-[-0.035em] text-ink sm:text-[34px]">
                    Start with an idea. Build a real engineering project.
                  </h2>
                  <p className="mt-3 max-w-xl text-sm leading-relaxed text-ink-muted">
                    Describe what you want to build. FORGE turns it into an engineering plan you can
                    simulate, build, and test.
                  </p>
                  <div className="mt-6 flex flex-wrap items-center gap-2.5">
                    <Link href="/projects/new" className={buttonClasses({ variant: "primary", size: "lg" })}>
                      <Plus className="h-4 w-4" aria-hidden />
                      Start your first project
                    </Link>
                    <Link href="/explore" className={buttonClasses({ variant: "secondary", size: "lg" })}>
                      <Compass className="h-4 w-4" aria-hidden />
                      Explore starter ideas
                    </Link>
                  </div>
                </div>
              </section>
            </Reveal>

            <section aria-labelledby="starter-ideas-heading">
              <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
                <div>
                  <SectionLabel>Starter ideas</SectionLabel>
                  <h2 id="starter-ideas-heading" className="mt-1 text-lg font-semibold tracking-[-0.02em] text-ink">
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
                {SUGGESTED_IDEAS.slice(0, 3).map((idea, index) => (
                  <Reveal key={idea.id} delay={index * 0.05}>
                    <SpotlightCard className="h-full transition-colors hover:border-line-strong">
                      <Link href={buildIdeaPrefillHref(idea)} className="block p-4">
                        <div className="flex items-center justify-between gap-2">
                          <Badge tone="outline">{DISCIPLINE_INFO[idea.discipline].label}</Badge>
                          <span className="font-mono text-[11px] text-ink-faint">
                            ~{formatUsd(idea.suggestedBudget)}
                          </span>
                        </div>
                        <h3 className="mt-3 text-sm font-semibold text-ink transition-colors group-hover/spotlight:text-accent-strong">
                          {idea.title}
                        </h3>
                        <p className="mt-1.5 line-clamp-2 text-[13px] leading-relaxed text-ink-muted">
                          {idea.summary}
                        </p>
                        <span className="mt-4 inline-flex items-center gap-1 text-xs font-medium text-accent">
                          Start from this idea
                          <ArrowRight className="h-3.5 w-3.5" aria-hidden />
                        </span>
                      </Link>
                    </SpotlightCard>
                  </Reveal>
                ))}
              </div>
            </section>
          </div>
        ) : (
          <div className="space-y-5">
            {/* Current project command center card */}
            <Reveal>
              <SpotlightCard
                as="section"
                aria-label="Current project summary"
                className="bg-forge-panel"
              >
                <div className="flex flex-col gap-5 p-5 sm:flex-row sm:items-start sm:justify-between sm:p-6">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <DisciplineBadge discipline={primary.discipline} />
                      <ProjectStatusBadge status={primary.status} />
                    </div>
                    <h2 className="mt-3 text-xl font-semibold leading-tight tracking-[-0.03em] text-ink sm:text-2xl">
                      <Link
                        href={`/projects/${primary.id}`}
                        className="transition-colors hover:text-accent-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45"
                      >
                        {primary.title}
                      </Link>
                    </h2>
                    <p className="mt-2 line-clamp-2 max-w-2xl text-sm leading-relaxed text-ink-muted">
                      {primary.objective || primary.description || primary.originalIdea}
                    </p>
                    <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-1.5 font-mono text-[11px] text-ink-faint">
                      <span>
                        Updated <span className="text-ink-muted">{formatDate(primary.updatedAt)}</span>
                      </span>
                      <span>
                        Stages{" "}
                        <span className="text-ink-muted">
                          {String(roadmap.completedStages).padStart(2, "0")} /{" "}
                          {String(roadmap.totalStages).padStart(2, "0")}
                        </span>
                      </span>
                    </div>
                  </div>
                  <div className="w-full shrink-0 rounded-lg border border-line/80 bg-shell/50 p-3.5 sm:w-60">
                    <div className="flex items-end justify-between gap-2">
                      <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-ink-faint">
                        Overall progress
                      </span>
                      <AnimatedNumber
                        value={roadmap.overallProgressPercent}
                        format={(value) => `${Math.round(value)}%`}
                        className="text-lg font-semibold leading-none text-ink"
                        ariaLabel={`Overall project progress: ${roadmap.overallProgressPercent}%`}
                      />
                    </div>
                    <Progress
                      value={roadmap.overallProgressPercent}
                      label="Overall project progress"
                      className="mt-2.5 h-1.5"
                    />
                    <p className="mt-2.5 text-xs text-ink-muted">
                      Current phase:{" "}
                      <span className="font-medium text-ink">
                        {currentStage
                          ? `${String(currentStage.number).padStart(2, "0")} ${currentStage.title}`
                          : "Roadmap complete"}
                      </span>
                    </p>
                  </div>
                </div>
                <PhaseProgression project={primary} roadmap={roadmap} />
              </SpotlightCard>
            </Reveal>

            {/* One dominant next action */}
            <Reveal delay={0.06}>
              <section
                aria-label="Next recommended engineering action"
                className="relative overflow-hidden rounded-xl border border-accent/25 bg-surface shadow-[var(--shadow-panel)]"
              >
                <span aria-hidden className="absolute inset-y-0 left-0 w-[2px] bg-accent" />
                <div
                  aria-hidden
                  className="pointer-events-none absolute -right-20 -top-28 h-64 w-64 rounded-full opacity-50 blur-3xl"
                  style={{
                    background:
                      "radial-gradient(closest-side, rgb(232 121 50 / 0.13), transparent 70%)",
                  }}
                />
                <div className="relative flex flex-col gap-5 p-5 sm:flex-row sm:items-end sm:justify-between sm:p-6">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="flex items-center gap-2 font-mono text-[10.5px] font-medium uppercase tracking-[0.12em] text-accent">
                        <span aria-hidden className="animate-pulse-dot h-1.5 w-1.5 rounded-full bg-accent" />
                        Next action
                      </p>
                      {currentStage ? (
                        <Badge tone={currentStage.status === "blocked" ? "danger" : "accent"}>
                          Phase {String(currentStage.number).padStart(2, "0")} · {currentStage.title}
                        </Badge>
                      ) : null}
                    </div>

                    {topAction ? (
                      <>
                        <h2 className="mt-3 max-w-2xl text-xl font-semibold leading-tight tracking-[-0.03em] text-ink sm:text-2xl">
                          {topAction.title}
                        </h2>
                        <p className="mt-2 line-clamp-2 max-w-2xl text-sm leading-relaxed text-ink-muted">
                          {topAction.description}
                        </p>
                        {currentStage?.status === "blocked" && currentStage.blockerTitles[0] ? (
                          <p className="mt-3 flex items-start gap-2 text-xs leading-relaxed text-danger">
                            <CircleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
                            {currentStage.blockerTitles[0]}
                          </p>
                        ) : null}
                      </>
                    ) : (
                      <>
                        <h2 className="mt-3 text-xl font-semibold leading-tight tracking-[-0.03em] text-ink sm:text-2xl">
                          All stages are complete.
                        </h2>
                        <p className="mt-2 text-sm leading-relaxed text-ink-muted">
                          Review the report and record any remaining limitations.
                        </p>
                      </>
                    )}
                  </div>
                  <div className="shrink-0">
                    {topAction ? (
                      <Link
                        href={actionHref(primary.id, topAction, roadmap)}
                        className={buttonClasses({ variant: "primary", size: "lg" })}
                      >
                        {topAction.actionLabel}
                        <ArrowRight className="h-4 w-4" aria-hidden />
                      </Link>
                    ) : (
                      <Link
                        href={`/projects/${primary.id}/report`}
                        className={buttonClasses({ variant: "primary", size: "lg" })}
                      >
                        Open report
                        <ArrowRight className="h-4 w-4" aria-hidden />
                      </Link>
                    )}
                  </div>
                </div>
              </section>
            </Reveal>

            {/* Compact project list only when more than one project exists */}
            {projects.length > 1 ? (
              <Reveal delay={0.1}>
                <section aria-label="Projects" className="overflow-hidden rounded-xl border border-line bg-surface shadow-[var(--shadow-panel)]">
                  <div className="flex items-center justify-between gap-2 border-b border-line px-4 py-3 sm:px-5">
                    <h2 className="text-sm font-semibold text-ink">Projects</h2>
                    <Link
                      href="/projects"
                      className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:text-accent-strong"
                    >
                      View all
                      <ArrowRight className="h-3 w-3" aria-hidden />
                    </Link>
                  </div>
                  <ul className="divide-y divide-line">
                    {otherProjects.map((project) => {
                      const projectRoadmap = project.blueprint ? buildProjectRoadmap(project) : null;
                      const percent = projectRoadmap?.overallProgressPercent ?? 0;
                      const active = project.id === primary.id;
                      return (
                        <li key={project.id}>
                          <Link
                            href={`/projects/${project.id}`}
                            className="grid gap-x-4 gap-y-1.5 px-4 py-3 transition-colors hover:bg-surface-raised/40 sm:grid-cols-[minmax(0,1fr)_150px_140px_120px] sm:items-center sm:px-5"
                          >
                            <span
                              className={cn(
                                "flex min-w-0 items-center gap-2 truncate text-sm",
                                active ? "font-medium text-ink" : "text-ink-muted",
                              )}
                            >
                              {active ? (
                                <span aria-hidden className="h-1.5 w-1.5 shrink-0 rounded-full bg-accent" />
                              ) : null}
                              <span className="truncate">{project.title}</span>
                            </span>
                            <span className="truncate text-xs text-ink-muted">
                              {DISCIPLINE_INFO[project.discipline].label}
                            </span>
                            <span className="flex items-center gap-2">
                              <Progress
                                value={percent}
                                label={`${project.title} progress`}
                                className="h-1 flex-1"
                              />
                              <span className="w-9 shrink-0 text-right font-mono text-[11px] text-ink-muted">
                                {projectRoadmap ? `${percent}%` : "—"}
                              </span>
                            </span>
                            <span className="flex items-center gap-1.5 text-xs text-ink-muted sm:justify-end">
                              <ProjectStatusBadge status={project.status} />
                            </span>
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                </section>
              </Reveal>
            ) : null}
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
