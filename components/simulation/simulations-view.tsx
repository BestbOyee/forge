"use client";

import { useEffect, useState } from "react";
import type { EngineeringProject } from "@/types/project";
import { Alert } from "@/components/ui/alert";
import { PageHeader } from "@/components/layout/page-header";
import { SimulationLab } from "@/components/simulation/simulation-lab";
import { useAuthRevision } from "@/components/auth/auth-context";
import {
  getProjectRepository,
  ProjectStorageError,
} from "@/lib/storage/project-repository";

function SimulationsSkeleton() {
  return (
    <div className="animate-pulse space-y-4" aria-hidden>
      <div className="h-28 rounded-lg border border-line bg-surface" />
      <div className="h-64 rounded-lg border border-line bg-surface" />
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
          setLoadError("FORGE could not read your saved projects from this browser.");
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
          : "FORGE could not save the experiment or design change in this browser.",
      );
      return false;
    }
  }

  return (
    <div>
      <PageHeader
        eyebrow="Simulation Lab"
        title="Interactive Engineering Simulation Lab"
        description="Experiment with DC motors, DC circuits, a differential-drive rover, battery runtime, and projectile motion. Models are deterministic and documented; AI only explains the calculated results."
      />
      <Alert tone="info" className="mb-5">
        Simulations run in your browser with validated input ranges and bounded numerical methods.
        Project values load only from linked catalog records or project data; missing values stay
        clearly labeled as illustrative. Saved experiments and approved design changes are stored
        with your project in this browser.
      </Alert>
      {loadError ? (
        <Alert tone="danger" role="alert" className="mb-5">
          {loadError}
        </Alert>
      ) : null}
      {saveError ? (
        <Alert tone="danger" role="alert" title="Changes not saved" className="mb-5">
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
