"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, Box, Check, LoaderCircle } from "lucide-react";
import type { EngineeringProject } from "@/types/project";
import {
  addComponentToDocument,
  createEmptyStudioDesign,
  studioDocumentOf,
} from "@/lib/studio/design";
import { synchronizeStudioDesign } from "@/lib/studio/sync";
import { getProjectRepository } from "@/lib/storage/project-repository";
import { nowIso } from "@/lib/utils/id";
import { Button } from "@/components/ui/button";

type Status = "loading" | "idle" | "saving" | "added" | "error";

/**
 * Adds a catalog component to the student's most recently active project
 * without leaving the component page. Students can choose a different project
 * before adding. Nothing is silently replaced or created without confirmation.
 */
export function AddToStudioButton({
  componentId,
  componentName,
  catalogComponentExists = true,
}: {
  componentId: string;
  componentName: string;
  catalogComponentExists?: boolean;
}) {
  const [status, setStatus] = useState<Status>("loading");
  const [projects, setProjects] = useState<EngineeringProject[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [addedProject, setAddedProject] = useState<EngineeringProject | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const list = await getProjectRepository().list();
        if (cancelled) return;
        const sorted = [...list].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
        const requested =
          typeof window !== "undefined"
            ? new URLSearchParams(window.location.search).get("project")
            : null;
        const initial = sorted.find((project) => project.id === requested) ?? sorted[0] ?? null;
        setProjects(sorted);
        setSelectedId(initial?.id ?? "");
        setStatus("idle");
      } catch {
        if (cancelled) return;
        setStatus("error");
        setError("FORGE could not read your saved projects in this browser.");
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  async function handleAdd() {
    if (!selectedId || !catalogComponentExists) return;
    setStatus("saving");
    setError(null);
    try {
      const project = await getProjectRepository().get(selectedId);
      if (!project) {
        setStatus("error");
        setError("That project could not be found. Choose another project and try again.");
        return;
      }
      const base = project.studioDesign ?? createEmptyStudioDesign(project.id, project.title);
      const document = studioDocumentOf(base);
      const result = addComponentToDocument(document, componentId);
      if (!result) {
        setStatus("error");
        setError("FORGE could not add this component to the design.");
        return;
      }
      const nextDesign = {
        ...base,
        name: result.document.name.trim() || base.name,
        components: result.document.components,
        connections: result.document.connections,
        updatedAt: nowIso(),
      };
      const synced = synchronizeStudioDesign(project, nextDesign);
      await getProjectRepository().save(synced.project, {
        expectedUpdatedAt: project.updatedAt,
      });
      const saved = await getProjectRepository().get(project.id);
      setAddedProject(saved ?? synced.project);
      setProjects((current) =>
        current.map((item) => (item.id === synced.project.id ? synced.project : item)),
      );
      setStatus("added");
    } catch (caught) {
      setStatus("error");
      setError(
        caught instanceof Error && caught.message
          ? caught.message
          : "FORGE could not save the new component. Open the project and check its storage.",
      );
    }
  }

  if (status === "loading") {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs text-ink-faint">
        <LoaderCircle className="h-3.5 w-3.5 animate-spin" aria-hidden />
        Checking your projects…
      </span>
    );
  }

  if (projects.length === 0) {
    return (
      <div className="w-full max-w-md rounded-md border border-line bg-surface-raised p-3 text-xs leading-relaxed text-ink-muted">
        <p className="font-medium text-ink">No active project yet</p>
        <p className="mt-1">
          Open an existing project or create a new one, then add this part to its 3D Studio design.
        </p>
        <div className="mt-2 flex flex-wrap gap-2">
          <Link href="/projects" className="text-info underline underline-offset-2 hover:text-ink">
            Open a project
          </Link>
          <Link
            href="/projects/new"
            className="text-info underline underline-offset-2 hover:text-ink"
          >
            Create a project
          </Link>
        </div>
      </div>
    );
  }

  if (status === "added" && addedProject) {
    const studioHref = `/projects/${addedProject.id}?tab=studio`;
    return (
      <div
        role="status"
        className="flex flex-wrap items-center gap-2 rounded-md border border-ok/35 bg-ok/10 px-3 py-2 text-xs text-ink"
      >
        <Check className="h-4 w-4 text-ok" aria-hidden />
        <span>
          Added <span className="font-medium">{componentName}</span> to{" "}
          <span className="font-medium">{addedProject.title}</span>.
        </span>
        <Link href={studioHref} className="font-medium text-info underline underline-offset-2">
          Open 3D Studio
          <ArrowRight className="ml-1 inline h-3 w-3" aria-hidden />
        </Link>
        <button
          type="button"
          onClick={() => setStatus("idle")}
          className="font-medium text-info underline underline-offset-2"
        >
          Add again
        </button>
      </div>
    );
  }

  const selectedProject = projects.find((project) => project.id === selectedId);

  return (
    <div className="flex flex-wrap items-start gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <label className="sr-only" htmlFor={`add-to-studio-project-${componentId}`}>
          Project for Add to 3D Studio
        </label>
        <select
          id={`add-to-studio-project-${componentId}`}
          value={selectedId}
          onChange={(event) => {
            setSelectedId(event.target.value);
            setError(null);
          }}
          disabled={status === "saving"}
          className="h-9 max-w-[190px] rounded-md border border-line bg-surface px-2 text-xs text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45"
        >
          {projects.map((project) => (
            <option key={project.id} value={project.id}>
              {project.title}
            </option>
          ))}
        </select>
        <Button
          type="button"
          size="sm"
          onClick={() => void handleAdd()}
          disabled={status === "saving" || !selectedId || !catalogComponentExists}
        >
          {status === "saving" ? (
            <>
              <LoaderCircle className="h-3.5 w-3.5 animate-spin" aria-hidden />
              Adding…
            </>
          ) : (
            <>
              <Box className="h-3.5 w-3.5" aria-hidden />
              Add to 3D Studio
            </>
          )}
        </Button>
      </div>
      {selectedProject ? (
        <p className="basis-full text-[11px] text-ink-faint">
          Adds to {selectedProject.title}
          {selectedProject.studioDesign ? " (saved design)" : " (new Studio design)"}. Existing
          parts are kept.
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="basis-full text-xs text-fail">
          {error}
        </p>
      ) : null}
    </div>
  );
}
