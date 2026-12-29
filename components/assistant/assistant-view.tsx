"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowRight, Bot, Plus } from "lucide-react";
import type { AssistantMessage } from "@/types/ai";
import type { EngineeringProject } from "@/types/project";
import { PageHeader } from "@/components/layout/page-header";
import { Alert } from "@/components/ui/alert";
import { buttonClasses } from "@/components/ui/button";
import { Card, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Select } from "@/components/ui/form";
import {
  AiProvenanceBadge,
  ComplexityBadge,
  DisciplineBadge,
  ProjectStatusBadge,
} from "@/components/engineering/badges";
import { AssistantPanel } from "@/components/assistant/assistant-panel";
import { getProjectRepository, ProjectStorageError } from "@/lib/storage/project-repository";
import { useAuthRevision } from "@/components/auth/auth-context";
import { nowIso } from "@/lib/utils/id";
import { cn, formatDate } from "@/lib/utils/format";

function PanelSkeleton() {
  return (
    <div className="animate-pulse space-y-4" aria-hidden>
      <div className="h-20 rounded-lg border border-line bg-surface" />
      <div className="h-[440px] rounded-lg border border-line bg-surface" />
    </div>
  );
}

function buildSuggestions(project: EngineeringProject): string[] {
  const suggestions: string[] = ["What should I do first?"];
  const firstComponent = project.blueprint?.components[0];
  if (firstComponent) {
    suggestions.push(`Why does this project need a ${firstComponent.name.toLowerCase()}?`);
  }
  if (project.feasibility) {
    suggestions.push("What is limiting this project?");
  }
  const firstSkill = project.feasibility?.skillAssessment?.skillsToLearn[0];
  if (firstSkill) {
    suggestions.push(`What should I learn before ${firstSkill.toLowerCase()}?`);
  } else if (project.budget != null) {
    suggestions.push("How could I make the project cheaper?");
  }
  return suggestions.slice(0, 4);
}

export function AssistantView() {
  const authRevision = useAuthRevision();
  return <AssistantViewContent key={authRevision} />;
}

function AssistantViewContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const requestedProjectId = searchParams.get("project");

  const [projects, setProjects] = useState<EngineeringProject[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const list = await getProjectRepository().list();
        if (cancelled) return;
        setProjects(list);
        const validRequested =
          requestedProjectId && list.some((project) => project.id === requestedProjectId);
        setSelectedId(validRequested ? requestedProjectId : (list[0]?.id ?? null));
      } catch {
        if (!cancelled) setLoadError("FORGE could not read your saved projects from this browser.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [requestedProjectId]);

  const selected = useMemo(
    () => projects.find((project) => project.id === selectedId) ?? null,
    [projects, selectedId],
  );

  const suggestions = useMemo(() => (selected ? buildSuggestions(selected) : []), [selected]);

  function selectProject(id: string) {
    setSelectedId(id);
    setSaveError(null);
    router.replace(`/assistant?project=${encodeURIComponent(id)}`, { scroll: false });
  }

  async function handleMessagesChange(messages: AssistantMessage[]) {
    if (!selected) return;
    const updated: EngineeringProject = {
      ...selected,
      assistantHistory: messages,
      updatedAt: nowIso(),
    };
    try {
      await getProjectRepository().save(updated, {
        expectedUpdatedAt: selected.updatedAt,
      });
      setProjects((previous) =>
        previous.map((project) => (project.id === updated.id ? updated : project)),
      );
      setSaveError(null);
    } catch (caught) {
      setSaveError(
        caught instanceof ProjectStorageError
          ? caught.message
          : "FORGE could not save the conversation in this browser.",
      );
    }
  }

  return (
    <div>
      <PageHeader
        eyebrow="Contextual help"
        title="Engineering Assistant"
        description="Ask questions about one of your projects. The assistant receives that project's idea, engineering analysis, subsystems, components, constraints, selected alternatives, stages, and deterministic feasibility report."
      />

      {loading ? <PanelSkeleton /> : null}

      {!loading && loadError ? (
        <Alert tone="danger" title="Projects could not be loaded">
          {loadError}
        </Alert>
      ) : null}

      {!loading && !loadError && projects.length === 0 ? (
        <EmptyState
          icon={Bot}
          title="No project context yet"
          description="The assistant is not a general chatbot. It works from a project's objective, components, stages, and feasibility report. Create a project first, then ask questions here or inside the project workspace."
          action={
            <Link href="/projects/new" className={buttonClasses({ variant: "primary" })}>
              <Plus className="h-4 w-4" aria-hidden />
              Create a project
            </Link>
          }
        />
      ) : null}

      {!loading && !loadError && selected ? (
        <div className="space-y-4">
          {saveError ? (
            <Alert tone="warn" title="Conversation not saved">
              {saveError} Your existing saved project conversation is unchanged.
            </Alert>
          ) : null}

          <Card>
            <div className="grid gap-4 p-4 sm:p-5 lg:grid-cols-12 lg:items-end">
              <div className="lg:col-span-4">
                <label
                  htmlFor="assistant-project-select"
                  className="mb-1.5 block font-mono text-[10px] uppercase tracking-[0.14em] text-ink-faint"
                >
                  Project context
                </label>
                <Select
                  id="assistant-project-select"
                  value={selected.id}
                  onChange={(event) => selectProject(event.target.value)}
                >
                  {projects.map((project) => (
                    <option key={project.id} value={project.id}>
                      {project.title}
                    </option>
                  ))}
                </Select>
              </div>
              <div className="lg:col-span-8">
                <div className="flex flex-wrap items-center gap-1.5">
                  <ProjectStatusBadge status={selected.status} />
                  <DisciplineBadge discipline={selected.discipline} />
                  <ComplexityBadge complexity={selected.complexity} />
                  <span className="font-mono text-[10px] uppercase tracking-[0.1em] text-ink-faint">
                    Updated {formatDate(selected.updatedAt)}
                  </span>
                </div>
                <p className="mt-2 text-sm leading-relaxed text-ink-muted">{selected.objective}</p>
                <Link
                  href={`/projects/${selected.id}`}
                  className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-accent hover:text-accent-strong"
                >
                  Open project workspace
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden />
                </Link>
              </div>
            </div>
          </Card>

          <Card>
            <CardHeader className="pb-3 sm:pb-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <CardTitle>Project assistant</CardTitle>
                  <AiProvenanceBadge />
                </div>
                <CardDescription>
                  What-if questions about budget, tools, materials, or time use FORGE&apos;s
                  deterministic feasibility engine. Answers are checked against this project only.
                </CardDescription>
              </div>
            </CardHeader>
            <div className={cn("px-4 pb-4 sm:px-5 sm:pb-5")}>
              <AssistantPanel
                key={selected.id}
                project={selected}
                messages={selected.assistantHistory}
                onMessagesChange={handleMessagesChange}
                suggestions={suggestions}
                className="h-[560px]"
              />
            </div>
          </Card>
        </div>
      ) : null}
    </div>
  );
}
