"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Cog, FileText, Save } from "lucide-react";
import type { EngineeringProject } from "@/types/project";
import { DISCIPLINE_INFO, EXPERIENCE_LEVEL_INFO } from "@/lib/engineering/disciplines";
import { useAuth } from "@/components/auth/auth-context";
import { useHydrated } from "@/components/auth/use-hydrated";
import { Alert } from "@/components/ui/alert";
import { Button, buttonClasses } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, Input, Textarea } from "@/components/ui/form";
import { formatDateTime } from "@/components/build/shared-ui";

export interface ProjectSettingsPatch {
  title: string;
  objective: string;
  desiredOutcome: string;
  budget: number | null;
  availableTools: string[];
  availableMaterials: string[];
}

function splitList(value: string): string[] {
  return Array.from(
    new Set(
      value
        .split(/[,\n]/)
        .map((item) => item.trim())
        .filter((item) => item.length > 0),
    ),
  );
}

export type ProjectSettingsSaveResult = "saved" | "pending-approval" | "error";
export interface ProjectSettingsSaveOutcome {
  status: ProjectSettingsSaveResult;
  error?: string;
}

export function ProjectSettings({
  project,
  onSave,
  onDirtyChange,
}: {
  project: EngineeringProject;
  onSave: (
    patch: ProjectSettingsPatch,
  ) => Promise<ProjectSettingsSaveResult | ProjectSettingsSaveOutcome>;
  onDirtyChange?: (dirty: boolean) => void;
}) {
  const { ready, mode } = useAuth();
  const hydrated = useHydrated();
  const resolvedMode = hydrated && ready ? mode : "guest";
  const savedBudget = project.budget != null ? String(project.budget) : "";
  const savedTools = project.availableTools.join("\n");
  const savedMaterials = project.availableMaterials.join("\n");
  const [title, setTitle] = useState(project.title);
  const [objective, setObjective] = useState(project.objective);
  const [desiredOutcome, setDesiredOutcome] = useState(project.desiredOutcome);
  const [budget, setBudget] = useState(savedBudget);
  const [tools, setTools] = useState(savedTools);
  const [materials, setMaterials] = useState(savedMaterials);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const dirty =
    title !== project.title ||
    objective !== project.objective ||
    desiredOutcome !== project.desiredOutcome ||
    budget !== savedBudget ||
    tools !== savedTools ||
    materials !== savedMaterials;
  useEffect(() => {
    onDirtyChange?.(dirty);
  }, [dirty, onDirtyChange]);

  useEffect(() => {
    return () => onDirtyChange?.(false);
  }, [onDirtyChange]);

  const saveErrorFallback =
    resolvedMode === "registered"
      ? "FORGE could not save the project settings to your account. Check your connection and try again."
      : "FORGE could not save the project settings. Check browser storage and try again.";

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setNotice(null);
    const cleanTitle = title.trim();
    const cleanObjective = objective.trim();
    if (cleanTitle.length < 3) {
      setError("Give the project a title of at least 3 characters.");
      return;
    }
    if (cleanObjective.length < 10) {
      setError("Describe the objective in at least 10 characters.");
      return;
    }
    let parsedBudget: number | null = null;
    if (budget.trim().length > 0) {
      parsedBudget = Number(budget);
      if (!Number.isFinite(parsedBudget) || parsedBudget < 0) {
        setError("Budget must be a positive number, or leave it blank.");
        return;
      }
    }
    setSaving(true);
    let outcome: ProjectSettingsSaveOutcome;
    try {
      const result = await onSave({
        title: cleanTitle,
        objective: cleanObjective,
        desiredOutcome: desiredOutcome.trim(),
        budget: parsedBudget,
        availableTools: splitList(tools),
        availableMaterials: splitList(materials),
      });
      outcome =
        typeof result === "string" ? { status: result } : result;
    } catch (caught) {
      outcome = {
        status: "error",
        error:
          caught instanceof Error && caught.message ? caught.message : saveErrorFallback,
      };
    } finally {
      setSaving(false);
    }
    if (outcome.status === "saved") {
      setTitle(cleanTitle);
      setObjective(cleanObjective);
      setDesiredOutcome(desiredOutcome.trim());
      setBudget(parsedBudget != null ? String(parsedBudget) : "");
      setTools(splitList(tools).join("\n"));
      setMaterials(splitList(materials).join("\n"));
      setNotice("Project settings saved.");
    } else if (outcome.status === "pending-approval") {
      setNotice(
        "Review the change-impact report above. Approve it to update the project, build plan, and feasibility, or cancel to keep the current settings.",
      );
    } else {
      setError(outcome.error ?? saveErrorFallback);
    }
  }

  return (
    <div className="grid gap-4 lg:grid-cols-12">
      <Card className="lg:col-span-8">
        <CardHeader>
          <div>
            <div className="flex items-center gap-2">
              <Cog className="h-4 w-4 text-accent" aria-hidden />
              <CardTitle>Project settings</CardTitle>
            </div>
            <p className="mt-1 text-sm leading-relaxed text-ink-muted">
              Update the project title, objective, and constraints. Changes use the same saved project record
              as every other workspace, so the roadmap, feasibility inputs, and assistant context update too.
            </p>
          </div>
        </CardHeader>
        <CardContent>
          <form onSubmit={(event) => void handleSubmit(event)} className="space-y-4">
            {error ? (
              <Alert tone="danger" role="alert" title="Settings not saved">
                {error}
              </Alert>
            ) : null}
            {notice ? (
              <Alert tone="ok" role="status" title="Saved">
                {notice}
              </Alert>
            ) : null}

            <Field label="Project title" htmlFor="settings-title">
              <Input
                id="settings-title"
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                maxLength={90}
              />
            </Field>
            <Field label="Project objective" htmlFor="settings-objective" hint="One or two clear sentences about what the project should accomplish.">
              <Textarea
                id="settings-objective"
                value={objective}
                onChange={(event) => setObjective(event.target.value)}
                className="min-h-20"
              />
            </Field>
            <Field
              label="Desired outcome"
              htmlFor="settings-outcome"
              hint={'Write a result you can check. For example: "The robot follows the curved track without leaving it and records a short sensor log." Required to finish Phase 1, Task 01.'}
            >
              <Textarea
                id="settings-outcome"
                value={desiredOutcome}
                onChange={(event) => setDesiredOutcome(event.target.value)}
                placeholder="What will exist or work when the project is finished?"
                className="min-h-16"
              />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Budget (USD)" htmlFor="settings-budget" optional hint="Leave blank when no budget limit is set.">
                <Input
                  id="settings-budget"
                  type="number"
                  min={0}
                  step="0.01"
                  value={budget}
                  onChange={(event) => setBudget(event.target.value)}
                />
              </Field>
              <div className="rounded-md border border-line bg-surface-subtle px-3 py-2.5 text-xs leading-relaxed text-ink-muted">
                <p>
                  <span className="font-medium text-ink">Discipline:</span>{" "}
                  {DISCIPLINE_INFO[project.discipline].label}
                </p>
                <p className="mt-1">
                  <span className="font-medium text-ink">Experience level:</span>{" "}
                  {EXPERIENCE_LEVEL_INFO[project.experienceLevel].label}
                </p>
                <p className="mt-1">
                  <span className="font-medium text-ink">Project ID:</span> {project.id}
                </p>
              </div>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Available tools" htmlFor="settings-tools" optional hint="One tool per line, or separate with commas.">
                <Textarea
                  id="settings-tools"
                  value={tools}
                  onChange={(event) => setTools(event.target.value)}
                  className="min-h-24"
                />
              </Field>
              <Field label="Available materials" htmlFor="settings-materials" optional hint="One material per line, or separate with commas.">
                <Textarea
                  id="settings-materials"
                  value={materials}
                  onChange={(event) => setMaterials(event.target.value)}
                  className="min-h-24"
                />
              </Field>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button type="submit" loading={saving}>
                {saving ? null : <Save className="h-4 w-4" aria-hidden />}
                Save changes
              </Button>
              <Button
                type="button"
                variant="secondary"
                onClick={() => {
                  setTitle(project.title);
                  setObjective(project.objective);
                  setDesiredOutcome(project.desiredOutcome);
                  setBudget(project.budget != null ? String(project.budget) : "");
                  setTools(project.availableTools.join("\n"));
                  setMaterials(project.availableMaterials.join("\n"));
                  setError(null);
                  setNotice(null);
                }}
              >
                Reset
              </Button>
              {dirty ? (
                <span role="status" className="text-xs font-medium text-warn">
                  Unsaved changes
                </span>
              ) : null}
              <span className="font-mono text-[11px] text-ink-faint">
                Updated {formatDateTime(project.updatedAt)}
              </span>
            </div>
          </form>
        </CardContent>
      </Card>

      <div className="space-y-4 lg:col-span-4">
        <Card>
          <CardHeader className="pb-3 sm:pb-3">
            <div>
              <CardTitle>Project documentation</CardTitle>
              <p className="mt-1 text-xs leading-relaxed text-ink-muted">
                The report is generated from your saved project records. It separates predictions, measurements,
                tests, estimates, and unresolved issues.
              </p>
            </div>
          </CardHeader>
          <CardContent>
            <Link
              href={`/projects/${project.id}/report`}
              className={buttonClasses({ variant: "secondary", size: "sm" })}
            >
              <FileText className="h-3.5 w-3.5" aria-hidden />
              Open report
            </Link>
          </CardContent>
        </Card>
        {resolvedMode === "registered" ? (
          <Alert tone="ok" title="Cloud account">
            This project is saved to your account. Editing settings updates the saved record for
            this account.
          </Alert>
        ) : resolvedMode === "demo" ? (
          <Alert tone="warn" title="DEMO session">
            This project is saved in the isolated demo workspace in this browser. Reset demo
            restores the example project.
          </Alert>
        ) : (
          <Alert tone="info" title="Local browser storage">
            This project is saved in this browser only. Editing settings updates the same local
            record. Clearing browser data removes it.
          </Alert>
        )}
      </div>
    </div>
  );
}
