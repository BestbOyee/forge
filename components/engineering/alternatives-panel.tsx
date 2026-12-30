"use client";

import { useState } from "react";
import type { FormEvent } from "react";
import {
  ArrowRight,
  Check,
  CircleCheck,
  Info,
  RotateCcw,
  Sparkles,
  TriangleAlert,
} from "lucide-react";
import type {
  AlternativeSelection,
  OverallStatus,
  ProjectAlternative,
} from "@/types/engineering";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  BUDGET_STATUS_LABELS,
  OVERALL_STATUS_LABELS,
  SKILL_STATUS_LABELS,
  TIME_STATUS_LABELS,
} from "@/lib/engineering/labels";
import { cn, formatHours, formatUsd } from "@/lib/utils/format";

const OVERALL_BADGE_TONE: Record<OverallStatus, "ok" | "warn" | "danger" | "neutral"> = {
  feasible: "ok",
  "feasible-with-caveats": "warn",
  "not-feasible": "danger",
  unknown: "neutral",
};

function ListBlock({
  heading,
  items,
  tone = "neutral",
  emptyText,
}: {
  heading: string;
  items: string[];
  tone?: "neutral" | "ok" | "warn";
  emptyText?: string;
}) {
  const dot =
    tone === "ok" ? "bg-ok" : tone === "warn" ? "bg-warn" : "bg-ink-faint";
  return (
    <div>
      <p
        className={cn(
          "font-mono text-[11px] uppercase tracking-[0.1em]",
          tone === "ok" ? "text-ok" : tone === "warn" ? "text-warn" : "text-ink-faint",
        )}
      >
        {heading}
      </p>
      {items.length > 0 ? (
        <ul className="mt-1.5 space-y-1">
          {items.map((item) => (
            <li key={item} className="flex gap-2 text-xs leading-relaxed text-ink-muted">
              <span className={cn("mt-1.5 h-1 w-1 shrink-0 rounded-full", dot)} aria-hidden />
              <span>{item}</span>
            </li>
          ))}
        </ul>
      ) : emptyText ? (
        <p className="mt-1 text-xs text-ink-faint">{emptyText}</p>
      ) : null}
    </div>
  );
}

export interface AlternativesPanelProps {
  alternatives: ProjectAlternative[];
  selectedAlternative: AlternativeSelection | null;
  originalBlueprintAvailable: boolean;
  shouldSuggest: boolean;
  generating: boolean;
  applying: boolean;
  error: string | null;
  onGenerate: () => void;
  onSelect: (alternativeId: string, reason: string) => void;
  onRestore: () => void;
}

/**
 * Adaptive project alternatives: generate constraint-fit options, compare what
 * each one keeps or gives up, select one to update the workspace, or restore
 * the original design. The original idea and blueprint are never overwritten.
 */
export function AlternativesPanel({
  alternatives,
  selectedAlternative,
  originalBlueprintAvailable,
  shouldSuggest,
  generating,
  applying,
  error,
  onGenerate,
  onSelect,
  onRestore,
}: AlternativesPanelProps) {
  const [choosingId, setChoosingId] = useState<string | null>(null);
  const [reason, setReason] = useState("");

  const busy = generating || applying;

  function startChoosing(alternative: ProjectAlternative) {
    setChoosingId(alternative.id);
    setReason(alternative.fitsConstraintsBecause[0] ?? "");
  }

  function cancelChoosing() {
    setChoosingId(null);
    setReason("");
  }

  function confirmSelection(event: FormEvent<HTMLFormElement>, alternative: ProjectAlternative) {
    event.preventDefault();
    const trimmed = reason.trim();
    const finalReason =
      trimmed ||
      alternative.fitsConstraintsBecause[0] ||
      "Selected because it better fits the current constraints.";
    onSelect(alternative.id, finalReason);
    setChoosingId(null);
    setReason("");
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="max-w-2xl">
          <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-accent">
            Adaptive project alternatives
          </p>
          <h3 className="mt-1 text-base font-semibold tracking-tight text-ink">
            Reach the same engineering goal within your constraints
          </h3>
          <p className="mt-1.5 text-sm leading-relaxed text-ink-muted">
            Alternatives keep as much of your original objective as possible while reducing scope,
            cost, or difficulty. Selecting one updates the architecture, components, and feasibility
            in this workspace. Your original idea and blueprint stay saved so you can switch back.
          </p>
        </div>
        <Button
          variant={shouldSuggest && alternatives.length === 0 ? "primary" : "secondary"}
          onClick={onGenerate}
          loading={generating}
          disabled={busy}
          className="shrink-0"
        >
          {!generating ? <Sparkles className="h-4 w-4" aria-hidden /> : null}
          {generating
            ? "Generating alternatives…"
            : alternatives.length > 0
              ? "Regenerate alternatives"
              : "Generate alternatives"}
        </Button>
      </div>

      {shouldSuggest && alternatives.length === 0 && !generating ? (
        <Alert
          tone="warn"
          title="Your current plan conflicts with your constraints"
          role="status"
        >
          FORGE can propose realistic alternatives that preserve your engineering objective while
          fitting your budget, resources, skills, or time. Use{" "}
          <span className="font-medium text-ink">Generate alternatives</span> above to compare them.
        </Alert>
      ) : null}

      {error ? <Alert tone="danger" title="Could not complete that action">{error}</Alert> : null}

      {selectedAlternative ? (
        <div className="rounded-md border border-accent/40 bg-accent/[0.06] p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <Badge tone="accent" dot>
                  Active design
                </Badge>
                <span className="text-xs text-ink-faint">Original design is preserved</span>
              </div>
              <p className="mt-1.5 text-sm font-semibold text-ink">
                {selectedAlternative.alternativeName}
              </p>
              <p className="mt-1 text-xs leading-relaxed text-ink-muted">
                <span className="font-medium text-ink">Reason recorded:</span>{" "}
                {selectedAlternative.reason}
              </p>
            </div>
            <Button
              variant="secondary"
              size="sm"
              onClick={onRestore}
              loading={applying}
              disabled={busy || !originalBlueprintAvailable}
              className="shrink-0"
            >
              {!applying ? <RotateCcw className="h-3.5 w-3.5" aria-hidden /> : null}
              Restore original design
            </Button>
          </div>
        </div>
      ) : null}

      {generating && alternatives.length === 0 ? (
        <div className="rounded-md border border-line bg-surface-subtle p-5" role="status" aria-live="polite">
          <p className="flex items-center gap-2 text-sm font-medium text-ink">
            <Sparkles className="h-4 w-4 text-accent" aria-hidden />
            Comparing scope, budget, skills, and time…
          </p>
          <p className="mt-1.5 text-xs leading-relaxed text-ink-muted">
            FORGE is designing 2 to 3 options that keep your objective. Each option gets its own
            architecture and a deterministic feasibility check before it is shown.
          </p>
        </div>
      ) : null}

      {alternatives.length === 0 && !generating ? (
        <div className="rounded-md border border-dashed border-line bg-surface-subtle p-5">
          <p className="flex items-center gap-2 text-sm font-medium text-ink">
            <Info className="h-4 w-4 text-info" aria-hidden />
            {shouldSuggest
              ? "No alternatives generated yet"
              : "No alternatives yet for this design"}
          </p>
          <p className="mt-1.5 text-sm leading-relaxed text-ink-muted">
            {shouldSuggest
              ? "Your current plan has constraint conflicts. Generate alternatives to see realistic ways to keep your engineering objective within your budget, tools, skills, and time."
              : "Your current plan fits the constraints FORGE could check. You can still ask for alternatives to compare a simpler or lower-cost direction."}
          </p>
        </div>
      ) : null}

      {alternatives.length > 0 ? (
        <div className="space-y-4">
          {alternatives.map((alternative, index) => {
            const isSelected = selectedAlternative?.alternativeId === alternative.id;
            const isChoosing = choosingId === alternative.id;
            const feasibility = alternative.feasibility;
            const overall = feasibility.overallAssessment.status;
            const budget = feasibility.budgetAssessment;
            const time = feasibility.timeAssessment;
            const skills = feasibility.skillAssessment;
            const componentCount = alternative.blueprint.components.length;
            const subsystemCount = alternative.blueprint.subsystems.length;

            return (
              <article
                key={alternative.id}
                aria-label={`Alternative ${String.fromCharCode(65 + index)}: ${alternative.name}`}
                className={cn(
                  "rounded-md border bg-surface-subtle p-4 transition-colors",
                  isSelected ? "border-accent/50" : "border-line",
                )}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-[11px] uppercase tracking-[0.12em] text-accent">
                        Option {String.fromCharCode(65 + index)}
                      </span>
                      {isSelected ? (
                        <Badge tone="accent">
                          <Check className="h-3 w-3" aria-hidden />
                          Current design
                        </Badge>
                      ) : null}
                    </div>
                    <h4 className="mt-1 text-base font-semibold text-ink">{alternative.name}</h4>
                    <p className="mt-1 text-sm leading-relaxed text-ink-muted">{alternative.summary}</p>
                  </div>
                  <Badge tone={OVERALL_BADGE_TONE[overall]}>
                    {OVERALL_STATUS_LABELS[overall]}
                  </Badge>
                </div>

                <dl className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
                  <div className="rounded border border-line bg-surface px-2.5 py-2">
                    <dt className="font-mono text-[11px] uppercase tracking-[0.1em] text-ink-faint">
                      Budget
                    </dt>
                    <dd className="mt-0.5 text-xs font-medium text-ink">
                      {BUDGET_STATUS_LABELS[budget.status]}
                    </dd>
                    <dd className="mt-0.5 text-[11px] text-ink-faint">
                      Est. {formatUsd(budget.knownEstimatedCost)}
                      {budget.availableBudget != null
                        ? ` / ${formatUsd(budget.availableBudget)}`
                        : ""}
                    </dd>
                  </div>
                  <div className="rounded border border-line bg-surface px-2.5 py-2">
                    <dt className="font-mono text-[11px] uppercase tracking-[0.1em] text-ink-faint">
                      Time
                    </dt>
                    <dd className="mt-0.5 text-xs font-medium text-ink">
                      {TIME_STATUS_LABELS[time.status]}
                    </dd>
                    <dd className="mt-0.5 text-[11px] text-ink-faint">
                      {time.estimatedHours != null ? `Est. ${formatHours(time.estimatedHours)}` : "No estimate"}
                    </dd>
                  </div>
                  <div className="rounded border border-line bg-surface px-2.5 py-2">
                    <dt className="font-mono text-[11px] uppercase tracking-[0.1em] text-ink-faint">
                      Skills
                    </dt>
                    <dd className="mt-0.5 text-xs font-medium text-ink">
                      {skills ? SKILL_STATUS_LABELS[skills.status] : "Not assessed"}
                    </dd>
                    {skills ? (
                      <dd className="mt-0.5 text-[11px] text-ink-faint">
                        {skills.skillsToLearn.length} to learn
                      </dd>
                    ) : null}
                  </div>
                  <div className="rounded border border-line bg-surface px-2.5 py-2">
                    <dt className="font-mono text-[11px] uppercase tracking-[0.1em] text-ink-faint">
                      Scope
                    </dt>
                    <dd className="mt-0.5 text-xs font-medium text-ink">
                      {subsystemCount} {subsystemCount === 1 ? "subsystem" : "subsystems"}
                    </dd>
                    <dd className="mt-0.5 text-[11px] text-ink-faint">{componentCount} components</dd>
                  </div>
                </dl>

                <p className="mt-3 text-xs leading-relaxed text-ink-muted">
                  {feasibility.overallAssessment.summary}
                </p>

                <div className="mt-3 grid gap-4 border-t border-line pt-3 md:grid-cols-2">
                  <div className="space-y-3">
                    <ListBlock
                      heading="What changes"
                      items={alternative.changes}
                      emptyText="No summary of changes was returned."
                    />
                    <ListBlock
                      heading="What stays the same"
                      items={alternative.remainsSame}
                      emptyText="Nothing is explicitly kept."
                    />
                    <ListBlock
                      heading="Why this fits your constraints"
                      items={alternative.fitsConstraintsBecause}
                      emptyText="No constraint fit was listed."
                    />
                  </div>
                  <div className="space-y-3">
                    <ListBlock
                      heading="Capabilities preserved"
                      tone="ok"
                      items={alternative.capabilitiesPreserved}
                      emptyText="No original capabilities are kept."
                    />
                    <ListBlock
                      heading="Capabilities reduced or lost"
                      tone="warn"
                      items={alternative.capabilitiesLost}
                      emptyText="No original capabilities are lost."
                    />
                    <ListBlock
                      heading="New components and skills"
                      items={[
                        ...alternative.newComponents.map((name) => `Component: ${name}`),
                        ...alternative.newSkills.map((skill) => `Skill: ${skill}`),
                      ]}
                      emptyText="No new components or skills are needed."
                    />
                  </div>
                </div>

                <div className="mt-3 rounded border border-line bg-surface px-3 py-2.5">
                  <p className="flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-[0.1em] text-ink-faint">
                    <ArrowRight className="h-3 w-3" aria-hidden />
                    Path toward the original idea
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-ink-muted">
                    {alternative.evolutionPath}
                  </p>
                </div>

                {isChoosing && !isSelected ? (
                  <form
                    onSubmit={(event) => confirmSelection(event, alternative)}
                    className="mt-3 rounded border border-accent/40 bg-accent/[0.05] p-3"
                  >
                    <label
                      htmlFor={`alternative-reason-${alternative.id}`}
                      className="text-xs font-medium text-ink"
                    >
                      Why are you choosing this option? (optional)
                    </label>
                    <p className="mt-0.5 text-[11px] leading-relaxed text-ink-faint">
                      FORGE records this reason with the project. Leave it blank to use the first
                      constraint-fit reason.
                    </p>
                    <textarea
                      id={`alternative-reason-${alternative.id}`}
                      value={reason}
                      onChange={(event) => setReason(event.target.value)}
                      rows={2}
                      maxLength={500}
                      className="mt-2 w-full rounded-md border border-line bg-surface px-3 py-2 text-sm text-ink placeholder:text-ink-faint focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
                    />
                    <div className="mt-2 flex flex-wrap items-center justify-end gap-2">
                      <Button variant="ghost" size="sm" onClick={cancelChoosing} disabled={applying}>
                        Cancel
                      </Button>
                      <Button type="submit" variant="primary" size="sm" loading={applying}>
                        {applying ? "Updating project…" : "Use this alternative"}
                      </Button>
                    </div>
                  </form>
                ) : (
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                    <p className="text-[11px] leading-relaxed text-ink-faint">
                      {isSelected
                        ? "This option is active in your workspace. Restore the original design above at any time."
                        : "Selecting updates subsystems, components, and feasibility. The original idea is kept."}
                    </p>
                    <Button
                      variant={isSelected ? "secondary" : "outline"}
                      size="sm"
                      disabled={isSelected || busy}
                      onClick={() => startChoosing(alternative)}
                    >
                      {isSelected ? (
                        <>
                          <CircleCheck className="h-3.5 w-3.5" aria-hidden />
                          Active in workspace
                        </>
                      ) : (
                        "Select this alternative"
                      )}
                    </Button>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      ) : null}

      <p className="flex items-start gap-2 rounded-md border border-line bg-surface-subtle px-3.5 py-2.5 text-xs leading-relaxed text-ink-faint">
        <TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
        <span>
          Alternatives are AI proposals. Their feasibility is recalculated by FORGE&apos;s
          deterministic engine with your stored constraints. Component costs remain unverified
          estimates. You stay in control of the final engineering decision.
        </span>
      </p>
    </div>
  );
}
