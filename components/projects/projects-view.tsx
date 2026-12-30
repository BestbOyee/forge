"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Compass, FolderKanban, Plus, Trash } from "lucide-react";
import type { EngineeringProject } from "@/types/project";
import { PageHeader } from "@/components/layout/page-header";
import { Alert } from "@/components/ui/alert";
import { Button, buttonClasses } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { ProjectRow } from "@/components/projects/project-card";
import { AccountModeNotice } from "@/components/auth/account-mode-notice";
import { useAuth, useAuthRevision } from "@/components/auth/auth-context";
import {
  getProjectRepository,
  ProjectStorageError,
} from "@/lib/storage/project-repository";

function ProjectsSkeleton() {
  return (
    <div className="grid animate-pulse gap-4 md:grid-cols-2 lg:grid-cols-3" aria-hidden>
      {[0, 1, 2].map((index) => (
        <div key={index} className="h-64 rounded-md border border-line bg-surface" />
      ))}
    </div>
  );
}

export function ProjectsView() {
  const authRevision = useAuthRevision();
  return <ProjectsViewContent key={authRevision} />;
}

function ProjectsViewContent() {
  const { mode } = useAuth();
  const [projects, setProjects] = useState<EngineeringProject[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const list = await getProjectRepository().list();
        if (!cancelled) setProjects(list);
      } catch {
        if (!cancelled) {
          setLoadError("FORGE could not load your saved projects. Reload the page and try again.");
          setProjects([]);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  async function handleDelete(id: string) {
    setDeletingId(id);
    setError(null);
    try {
      await getProjectRepository().delete(id);
      setProjects((previous) => (previous ?? []).filter((project) => project.id !== id));
      setConfirmingId(null);
    } catch (caught) {
      setError(
        caught instanceof ProjectStorageError
          ? caught.message
          : "FORGE could not delete the project. Try again.",
      );
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <div>
      <PageHeader
        eyebrow="Library"
        title="My Projects"
        description={
          mode === "registered"
            ? "Every project in your account. Open a workspace to review its blueprint, stages, feasibility report, and assistant."
            : "Every project you started, saved in this browser. Open a workspace to review its blueprint, stages, feasibility report, and assistant."
        }
        actions={
          <Link href="/projects/new" className={buttonClasses({ variant: "primary" })}>
            <Plus className="h-4 w-4" aria-hidden />
            New project
          </Link>
        }
      />

      <AccountModeNotice className="mb-5" showRegistered />

      {error ? (
        <Alert tone="danger" className="mb-5" role="alert">
          {error}
        </Alert>
      ) : null}
      {loadError ? (
        <Alert tone="danger" className="mb-5" role="alert">
          {loadError}
        </Alert>
      ) : null}

      {projects === null ? <ProjectsSkeleton /> : null}

      {projects !== null && projects.length === 0 ? (
        <EmptyState
          icon={FolderKanban}
          title="No projects yet"
          description="Describe an engineering idea and FORGE will interpret it, generate a preliminary blueprint, and run the first feasibility check."
          action={
            <div className="flex flex-wrap items-center justify-center gap-2">
              <Link href="/projects/new" className={buttonClasses({ variant: "primary" })}>
                <Plus className="h-4 w-4" aria-hidden />
                Create your first project
              </Link>
              <Link href="/explore" className={buttonClasses({ variant: "secondary" })}>
                <Compass className="h-4 w-4" aria-hidden />
                Explore starter ideas
              </Link>
            </div>
          }
        />
      ) : null}

      {projects !== null && projects.length > 0 ? (
        <div className="overflow-hidden rounded-md border border-line bg-surface">
          <div className="hidden grid-cols-[minmax(0,1fr)_180px_110px_auto] gap-5 border-b border-line bg-shell/50 px-5 py-2.5 font-mono text-[10px] font-medium uppercase tracking-[0.12em] text-ink-faint lg:grid">
            <span>Project</span>
            <span>Progress</span>
            <span className="text-right">Updated</span>
            <span className="sr-only">Actions</span>
          </div>
          <ul className="divide-y divide-line">
          {projects.map((project) => (
            <ProjectRow
              key={project.id}
              project={project}
              actions={
                confirmingId === project.id ? (
                  <div className="flex items-center gap-1.5">
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={deletingId === project.id}
                      onClick={() => setConfirmingId(null)}
                    >
                      Cancel
                    </Button>
                    <Button
                      size="sm"
                      variant="danger"
                      loading={deletingId === project.id}
                      onClick={() => void handleDelete(project.id)}
                    >
                      Delete project
                    </Button>
                  </div>
                ) : (
                  <Button
                    size="sm"
                    variant="ghost"
                    aria-label={`Delete ${project.title}`}
                    onClick={() => setConfirmingId(project.id)}
                  >
                    <Trash className="h-3.5 w-3.5" aria-hidden />
                    Delete
                  </Button>
                )
              }
            />
          ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
