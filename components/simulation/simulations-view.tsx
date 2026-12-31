"use client";

import { useEffect, useState } from "react";
import type { EngineeringProject } from "@/types/project";
import { Alert } from "@/components/ui/alert";
import { Skeleton } from "@/components/ui/skeleton";
import { SimulationLab } from "@/components/simulation/simulation-lab";
import { useAuthRevision } from "@/components/auth/auth-context";
import {
  getProjectRepository,
  ProjectStorageError,
} from "@/lib/storage/project-repository";

function SimulationsSkeleton() {
  return (
    <div className="space-y-4" aria-hidden>
      <Skeleton className="h-20 rounded-xl" />
      <Skeleton className="h-64 rounded-xl" />
    </div>
  );
}

export function SimulationsView() {
  const authRevision = useAuthRevision();
  return <SimulationsViewContent key={authRevision} />;
}

function SimulationsViewContent() {
  const [projects, setProjects] = useState<EngineeringProject[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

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

  async function handleSaveProject(next: EngineeringProject): Promise<boolean> {
    const previous = (projects ?? []).find((project) => project.id === next.id) ?? null;
    try {
      await getProjectRepository().save(
        next,
        previous ? { expectedUpdatedAt: previous.updatedAt } : undefined,
      );
      setProjects((list) => {
        const current = list ?? [];
        const exists = current.some((project) => project.id === next.id);
        return exists
          ? current.map((project) => (project.id === next.id ? next : project))
          : [next, ...current];
      });
      setSaveError(null);
      return true;
    } catch (caught) {
      setSaveError(
        caught instanceof ProjectStorageError
          ? caught.message
          : "FORGE could not save the experiment or design change.",
      );
      return false;
    }
  }

  return (
    <div>
      <div className="mb-5 border-b border-line pb-5">
        <p className="flex items-center gap-2 font-mono text-[10.5px] font-medium uppercase tracking-[0.14em] text-accent">
          <span aria-hidden className="h-1 w-1 rounded-full bg-accent" />
          Simulation Lab
        </p>
        <div className="mt-2 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1.5">
          <h1 className="text-[25px] font-semibold leading-tight tracking-[-0.03em] text-ink sm:text-[30px]">
            Interactive Engineering Simulation Lab
          </h1>
          <p className="text-xs text-ink-muted">
            Five deterministic, documented models. AI only explains calculated results.
          </p>
        </div>
      </div>
      <Alert tone="info" className="mb-4 py-2 text-xs">
        Simulations run in your browser. Missing project values stay marked as illustrative;
        saved experiments stay with your project.
      </Alert>
      {loadError ? (
        <Alert tone="danger" role="alert" className="mb-4">
          {loadError}
        </Alert>
      ) : null}
      {saveError ? (
        <Alert tone="danger" role="alert" title="Changes not saved" className="mb-4">
          {saveError}
        </Alert>
      ) : null}
      {projects === null ? (
        <SimulationsSkeleton />
      ) : (
        <SimulationLab projects={projects} onSaveProject={handleSaveProject} />
      )}
    </div>
  );
}
