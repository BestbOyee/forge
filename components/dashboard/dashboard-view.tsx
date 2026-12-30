"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, Bot, Compass, Gauge, Plus, Wrench } from "lucide-react";
import type { EngineeringProject } from "@/types/project";
import { PageHeader } from "@/components/layout/page-header";
import { Alert } from "@/components/ui/alert";
import { buttonClasses } from "@/components/ui/button";
import { SectionLabel } from "@/components/ui/card";
import { ProjectCard } from "@/components/projects/project-card";
import { SuggestedIdeaCard } from "@/components/dashboard/suggested-idea-card";
import { AccountModeNotice } from "@/components/auth/account-mode-notice";
import { useAuth, useAuthRevision } from "@/components/auth/auth-context";
import { getProjectRepository } from "@/lib/storage/project-repository";
import { SUGGESTED_IDEAS } from "@/lib/projects/suggested-ideas";
import { buildProjectRoadmap } from "@/lib/workflow/roadmap";

function DashboardSkeleton() {
  return (
    <div className="animate-pulse space-y-6" aria-hidden>
      <div className="grid gap-3 sm:grid-cols-3">
        {[0, 1, 2].map((index) => (
          <div key={index} className="h-24 rounded-md border border-line bg-surface" />
        ))}
      </div>
      <div className="grid gap-4 md:grid-cols-3">
        {[0, 1, 2].map((index) => (
          <div key={index} className="h-56 rounded-md border border-line bg-surface" />
        ))}
      </div>
    </div>
  );
}

function StatTile({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <div className="p-4 sm:p-5">
      <p className="font-mono text-[11px] text-ink-faint">{label}</p>
      <p className="mt-1.5 font-mono text-2xl font-medium tracking-[-0.02em] text-ink">{value}</p>
      <p className="mt-1 text-xs leading-relaxed text-ink-muted">{hint}</p>
    </div>
  );
}

const HOW_FORGE_WORKS = [
  {
    icon: Bot,
    step: "01 · Idea Studio",
    title: "AI turns your idea into an engineering problem",
    body: "Describe what you want to build. FORGE asks targeted questions, defines the problem, disciplines, and challenges, then proposes a subsystem architecture and components.",
  },
  {
    icon: Gauge,
    step: "02 · Check",
    title: "The engineering engine checks constraints",
    body: "Budget totals, missing tools, materials and software, skills to learn, time fit, and unresolved requirements are calculated deterministically. No AI arithmetic.",
  },
  {
    icon: Wrench,
    step: "03 · Compare and Build",
    title: "Compare alternatives, then follow the roadmap",
    body: "When your plan conflicts with constraints, compare realistic alternatives. Select one to update the workspace, then work through ordered build stages and mark progress.",
  },
];

export function DashboardView() {
  const authRevision = useAuthRevision();
  return <DashboardViewContent key={authRevision} />;
}

function DashboardViewContent() {
  const [projects, setProjects] = useState<EngineeringProject[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { mode } = useAuth();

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

  const recent = (projects ?? []).slice(0, 3);
  const activeCount = (projects ?? []).filter(
    (project) => project.status === "in-progress" || project.status === "blueprint-ready",
  ).length;
  const progressTotals = (projects ?? []).reduce(
    (totals, project) => {
      if (!project.blueprint) return totals;
      const roadmap = buildProjectRoadmap(project);
      return {
        completed: totals.completed + roadmap.completedStages,
        total: totals.total + roadmap.totalStages,
      };
    },
    { completed: 0, total: 0 },
  );

  return (
    <div>
      <PageHeader
        eyebrow="Engineering workspace"
        title="Dashboard"
        description="Your projects, your progress, and a clear place to start. FORGE helps you plan real engineering work you can build and test."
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
        <div className="space-y-10">
          {projects.length === 0 ? (
            <div className="relative overflow-hidden rounded-md border border-line bg-surface">
              <div className="bg-grid-fade pointer-events-none absolute inset-0" aria-hidden />
              <div className="relative p-6 sm:p-8">
                <SectionLabel className="text-accent">Welcome to FORGE</SectionLabel>
                <h2 className="mt-2 max-w-xl text-2xl font-semibold tracking-[-0.02em] text-ink">
                  From imagination to engineering.
                </h2>
                <p className="mt-3 max-w-2xl text-sm leading-relaxed text-ink-muted">
                  Start with an idea in your head. FORGE helps you shape it into an objective,
                  check whether it fits your budget, tools, and time, and turn it into ordered
                  build stages you can actually test.
                </p>
                <div className="mt-5 flex flex-wrap items-center gap-2">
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
            </div>
          ) : (
            <section aria-label="Project summary">
              <div className="grid divide-y divide-line overflow-hidden rounded-md border border-line bg-surface sm:grid-cols-3 sm:divide-x sm:divide-y-0">
                <StatTile
                  label="Projects"
                  value={String(projects.length)}
                  hint={
                    mode === "registered"
                      ? "Saved to your account."
                      : mode === "demo"
                        ? "Demo workspace — reset anytime."
                        : "Saved in this browser only."
                  }
                />
                <StatTile
                  label="Active"
                  value={String(activeCount)}
                  hint="Blueprints ready or currently in progress."
                />
                <StatTile
                  label="Stages"
                  value={`${progressTotals.completed} / ${progressTotals.total}`}
                  hint="Stages you marked complete across all projects."
                />
              </div>
            </section>
          )}

          {recent.length > 0 ? (
            <section aria-labelledby="recent-projects-heading">
              <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
                <div>
                  <SectionLabel>Continue building</SectionLabel>
                  <h2 id="recent-projects-heading" className="mt-1 text-lg font-semibold tracking-[-0.01em] text-ink">
                    Recent projects
                  </h2>
                </div>
                <Link
                  href="/projects"
                  className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:text-accent-strong"
                >
                  View all projects
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden />
                </Link>
              </div>
              <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                {recent.map((project) => (
                  <ProjectCard key={project.id} project={project} />
                ))}
              </div>
            </section>
          ) : null}

          <section aria-labelledby="starter-ideas-heading">
            <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
              <div>
                <SectionLabel>Starter ideas</SectionLabel>
                <h2 id="starter-ideas-heading" className="mt-1 text-lg font-semibold tracking-[-0.01em] text-ink">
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
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              {SUGGESTED_IDEAS.slice(0, 3).map((idea) => (
                <SuggestedIdeaCard key={idea.id} idea={idea} />
              ))}
            </div>
          </section>

          <section aria-labelledby="how-forge-works-heading">
            <SectionLabel>How FORGE works</SectionLabel>
            <h2 id="how-forge-works-heading" className="mt-1 text-lg font-semibold tracking-[-0.01em] text-ink">
              One workflow, two systems that do different jobs
            </h2>
            <p className="mt-2 max-w-3xl text-sm leading-relaxed text-ink-muted">
              FORGE is not a chatbot. The AI interprets your idea and explains it. A separate
              deterministic engine calculates costs and checks your constraints. You stay in control
              of what gets built and tested.
            </p>
            <div className="mt-4 grid divide-y divide-line overflow-hidden rounded-md border border-line bg-surface md:grid-cols-3 md:divide-x md:divide-y-0">
              {HOW_FORGE_WORKS.map(({ icon: Icon, step, title, body }) => (
                <article key={step} className="p-4 sm:p-5">
                  <div className="flex items-center gap-2">
                    <span className="flex h-8 w-8 items-center justify-center rounded-md border border-line bg-surface-raised text-ink-muted">
                      <Icon className="h-4 w-4" aria-hidden />
                    </span>
                    <span className="font-mono text-[11px] tracking-[0.01em] text-ink-faint">
                      {step}
                    </span>
                  </div>
                  <h3 className="mt-3 text-sm font-semibold text-ink">{title}</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-ink-muted">{body}</p>
                </article>
              ))}
            </div>
          </section>
        </div>
      ) : null}
    </div>
  );
}
