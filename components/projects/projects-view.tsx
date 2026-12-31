"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Compass, FolderKanban, Plus, Trash } from "lucide-react";
import type { EngineeringProject } from "@/types/project";
import { PageHeader } from "@/components/layout/page-header";
import { Alert } from "@/components/ui/alert";
import { Button, buttonClasses } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { ProjectRow } from "@/components/projects/project-card";
import { AccountModeNotice } from "@/components/auth/account-mode-notice";
import { useAuth, useAuthRevision } from "@/components/auth/auth-context";
import {
  getProjectRepository,
  ProjectStorageError,
} from "@/lib/storage/project-repository";

function ProjectsSkeleton() {
  return (
    <div className="space-y-2 rounded-xl border border-line bg-surface p-4" aria-hidden>
      {[0, 1, 2, 3].map((index) => (
        <Skeleton key={index} className="h-16 w-full" />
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
            ? "Projects saved to your account."
            : "Projects saved in this browser."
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
          description="Start with an engineering idea to generate a blueprint and feasibility check."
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
        <div className="overflow-hidden rounded-xl border border-line bg-surface shadow-[var(--shadow-panel)]">
          <div className="hidden grid-cols-[minmax(0,1fr)_160px_120px_auto] gap-5 border-b border-line bg-shell/50 px-5 py-2.5 font-mono text-[10px] font-medium uppercase tracking-[0.12em] text-ink-faint lg:grid">
            <span>Project</span>
            <span>Progress</span>
            <span className="text-right">Status</span>
            <span className="sr-only">Actions</span>
          </div>
          <ul className="divide-y divide-line">
          {projects.map((project) => (
            <ProjectRow
              key={project.id}
              project={project}
              actions={
                <AlertDialog
                  open={confirmingId === project.id}
                  onOpenChange={(open) => {
                    if (!open && deletingId !== project.id) setConfirmingId(null);
                  }}
                >
                  <AlertDialogTrigger asChild>
                    <Button
                      size="sm"
                      variant="ghost"
                      aria-label={`Delete ${project.title}`}
                      onClick={() => setConfirmingId(project.id)}
                    >
                      <Trash className="h-3.5 w-3.5" aria-hidden />
                      Delete
                    </Button>
                  </AlertDialogTrigger>
                  <AlertDialogContent>
                    <AlertDialogHeader>
                      <AlertDialogTitle>Delete this project?</AlertDialogTitle>
                      <AlertDialogDescription>
                        <span className="font-medium text-ink">{project.title}</span> will be
                        removed from this workspace. This action cannot be undone.
                      </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                      <AlertDialogCancel disabled={deletingId === project.id}>
                        Cancel
                      </AlertDialogCancel>
                      <Button
                        variant="danger"
                        loading={deletingId === project.id}
                        onClick={() => void handleDelete(project.id)}
                      >
                        Delete project
                      </Button>
                    </AlertDialogFooter>
                  </AlertDialogContent>
                </AlertDialog>
              }
            />
          ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
