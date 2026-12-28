"use client";

import { useState } from "react";
import { SlidersHorizontal, Wrench } from "lucide-react";
import type { ProposedChange } from "@/types/blueprint";
import type { EngineeringProject } from "@/types/project";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  SectionLabel,
} from "@/components/ui/card";

export interface AdaptiveControlsProps {
  project: EngineeringProject;
  disabled?: boolean;
  error: string | null;
  onPropose: (proposed: ProposedChange) => void;
}

function splitList(value: string): string[] {
  return value
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

export function AdaptiveControls({
  project,
  disabled = false,
  error,
  onPropose,
}: AdaptiveControlsProps) {
  const [budget, setBudget] = useState(project.budget != null ? String(project.budget) : "");
  const [tools, setTools] = useState(project.availableTools.join(", "));
  const [materials, setMaterials] = useState(project.availableMaterials.join(", "));
  const [objective, setObjective] = useState(project.objective);
  const [desiredOutcome, setDesiredOutcome] = useState(project.desiredOutcome);
  const [localError, setLocalError] = useState<string | null>(null);

  function submitBudget() {
    setLocalError(null);
    const trimmed = budget.trim();
    if (trimmed === "") {
      onPropose({ kind: "budget", budget: null });
      return;
    }
    const value = Number(trimmed);
    if (!Number.isFinite(value) || value < 0) {
      setLocalError("Enter a non-negative budget number, or leave it empty for no limit.");
      return;
    }
    onPropose({ kind: "budget", budget: value });
  }

  function submitRequirements() {
    setLocalError(null);
    if (!objective.trim()) {
      setLocalError("The project objective cannot be empty.");
      return;
    }
    onPropose({
      kind: "requirements",
      objective: objective.trim(),
      desiredOutcome: desiredOutcome.trim(),
    });
  }

  const alternatives = project.alternatives ?? [];
  const selectedAlternativeId = project.selectedAlternative?.alternativeId ?? null;

  return (
    <Card>
      <CardHeader>
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <SlidersHorizontal className="h-4 w-4 text-accent" aria-hidden />
            <CardTitle>Adaptive project changes</CardTitle>
          </div>
          <CardDescription>
            Change a constraint, requirement, or engineering approach. FORGE shows a deterministic
            change-impact report before anything is applied, then revises only affected tasks and
            preserves unaffected and completed work.
          </CardDescription>
        </div>
      </CardHeader>
      <CardContent className="space-y-5">
        {disabled ? (
          <Alert tone="info" title="Finish the pending change review first">
            Approve or cancel the change-impact report shown above before proposing another change.
          </Alert>
        ) : null}
        {error ? (
          <Alert tone="danger" title="Could not prepare change preview">
            {error}
          </Alert>
        ) : null}
        {localError ? (
          <Alert tone="warn" title="Check this change">
            {localError}
          </Alert>
        ) : null}

        <div className="grid gap-4 md:grid-cols-2">
          <section className="rounded-md border border-line bg-surface-subtle p-3.5">
            <SectionLabel>Budget</SectionLabel>
            <p className="mt-1 text-xs leading-relaxed text-ink-muted">
              Current budget:{" "}
              {project.budget != null ? `$${project.budget.toFixed(2)}` : "not set"}.
            </p>
            <label htmlFor="adaptive-budget" className="sr-only">
              Project budget (USD)
            </label>
            <div className="mt-2 flex flex-wrap gap-2">
              <input
                id="adaptive-budget"
                type="number"
                min={0}
                step="1"
                inputMode="decimal"
                value={budget}
                disabled={disabled}
                onChange={(event) => setBudget(event.target.value)}
                placeholder="No limit"
                className="h-9 min-w-0 flex-1 rounded-md border border-line bg-surface px-3 text-sm text-ink placeholder:text-ink-faint focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
              />
              <Button size="sm" variant="secondary" disabled={disabled} onClick={submitBudget}>
                Propose budget change
              </Button>
            </div>
          </section>

          <section className="rounded-md border border-line bg-surface-subtle p-3.5">
            <SectionLabel>Project objective</SectionLabel>
            <label htmlFor="adaptive-objective" className="sr-only">
              Project objective
            </label>
            <input
              id="adaptive-objective"
              value={objective}
              disabled={disabled}
              onChange={(event) => setObjective(event.target.value)}
              maxLength={500}
              className="mt-2 h-9 w-full rounded-md border border-line bg-surface px-3 text-sm text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
            />
            <label
              htmlFor="adaptive-outcome"
              className="mt-2 block font-mono text-[10px] uppercase tracking-[0.12em] text-ink-faint"
            >
              Desired outcome
            </label>
            <input
              id="adaptive-outcome"
              value={desiredOutcome}
              disabled={disabled}
              onChange={(event) => setDesiredOutcome(event.target.value)}
              maxLength={800}
              className="mt-1 h-9 w-full rounded-md border border-line bg-surface px-3 text-sm text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
            />
            <div className="mt-2">
              <Button
                size="sm"
                variant="secondary"
                disabled={disabled}
                onClick={submitRequirements}
              >
                Propose requirement change
              </Button>
            </div>
          </section>

          <section className="rounded-md border border-line bg-surface-subtle p-3.5">
            <SectionLabel>Available tools</SectionLabel>
            <label htmlFor="adaptive-tools" className="sr-only">
              Available tools (comma separated)
            </label>
            <textarea
              id="adaptive-tools"
              rows={2}
              value={tools}
              disabled={disabled}
              onChange={(event) => setTools(event.target.value)}
              className="mt-2 w-full rounded-md border border-line bg-surface px-3 py-2 text-sm text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
            />
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <Button
                size="sm"
                variant="secondary"
                disabled={disabled}
                onClick={() => {
                  setLocalError(null);
                  onPropose({ kind: "tools", availableTools: splitList(tools) });
                }}
              >
                <Wrench className="h-3.5 w-3.5" aria-hidden />
                Propose tools change
              </Button>
              <span className="text-[11px] text-ink-faint">Comma-separated; all tools you can use.</span>
            </div>
          </section>

          <section className="rounded-md border border-line bg-surface-subtle p-3.5">
            <SectionLabel>Available materials</SectionLabel>
            <label htmlFor="adaptive-materials" className="sr-only">
              Available materials (comma separated)
            </label>
            <textarea
              id="adaptive-materials"
              rows={2}
              value={materials}
              disabled={disabled}
              onChange={(event) => setMaterials(event.target.value)}
              className="mt-2 w-full rounded-md border border-line bg-surface px-3 py-2 text-sm text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
            />
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <Button
                size="sm"
                variant="secondary"
                disabled={disabled}
                onClick={() => {
                  setLocalError(null);
                  onPropose({ kind: "materials", availableMaterials: splitList(materials) });
                }}
              >
                Propose materials change
              </Button>
              <span className="text-[11px] text-ink-faint">Comma-separated; all materials you can use.</span>
            </div>
          </section>
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          <section className="rounded-md border border-line bg-surface-subtle p-3.5">
            <SectionLabel>Selected engineering approach</SectionLabel>
            {alternatives.length === 0 ? (
              <p className="mt-1.5 text-xs leading-relaxed text-ink-muted">
                No engineering alternatives are stored for this project. Run the feasibility analysis
                to generate alternatives, or use the Components and Alternatives tabs.
              </p>
            ) : (
              <ul className="mt-2 space-y-2">
                {alternatives.map((alternative) => {
                  const selected = alternative.id === selectedAlternativeId;
                  return (
                    <li
                      key={alternative.id}
                      className="flex flex-wrap items-start justify-between gap-2 rounded border border-line bg-surface px-3 py-2"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-xs font-medium text-ink">{alternative.name}</span>
                          {selected ? <Badge tone="accent">Selected</Badge> : null}
                        </div>
                        <p className="mt-0.5 text-xs leading-relaxed text-ink-muted">
                          {alternative.summary}
                        </p>
                      </div>
                      {!selected ? (
                        <Button
                          size="sm"
                          variant="secondary"
                          disabled={disabled}
                          aria-label={`Propose alternative: ${alternative.name}`}
                          onClick={() => {
                            setLocalError(null);
                            onPropose({ kind: "alternative", alternativeId: alternative.id });
                          }}
                        >
                          Propose
                        </Button>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            )}
            {project.originalBlueprint ? (
              <div className="mt-2.5 border-t border-line pt-2.5">
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={disabled}
                  onClick={() => {
                    setLocalError(null);
                    onPropose({ kind: "restore-original" });
                  }}
                >
                  Propose restoring original design
                </Button>
              </div>
            ) : null}
          </section>

          <section className="rounded-md border border-line bg-surface-subtle p-3.5">
            <SectionLabel>Component and subsystem changes</SectionLabel>
            <p className="mt-1.5 text-xs leading-relaxed text-ink-muted">
              To replace, add, remove, or reassign a component, use the Components tab. To apply a
              compatibility fix, use the Compatibility tab. Every component, subsystem, or
              compatibility change now shows a change-impact report for approval before it is
              applied, and then updates only the affected parts of this build plan.
            </p>
          </section>
        </div>
      </CardContent>
    </Card>
  );
}
