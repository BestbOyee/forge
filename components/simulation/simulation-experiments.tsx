"use client";

import { BookmarkPlus, GitCompareArrows, Trash2 } from "lucide-react";
import type { EngineeringProject } from "@/types/project";
import type {
  EngineeringExperiment,
  ExperimentComparison,
} from "@/types/simulation";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, SectionLabel } from "@/components/ui/card";
import { COMPARISON_COLORS, OverlayChart } from "./simulation-chart";
import { simulationParameterConfidence } from "@/lib/engineering/labels";
import { EvidenceLabelBadge } from "@/components/engineering/badges";
import { getSimulationPlaceholders } from "./simulation-placeholders";

function formatValue(value: number | string | null, unit: string): string {
  if (value == null) return "—";
  if (typeof value === "number") {
    if (!Number.isFinite(value)) return "—";
    const magnitude = Math.abs(value);
    const digits = magnitude >= 100 ? 1 : magnitude >= 1 ? 3 : 4;
    const rounded = Number(value.toFixed(digits));
    return unit === "%" ? `${rounded}%` : unit ? `${rounded} ${unit}` : String(rounded);
  }
  return value;
}

function formatDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export interface SimulationExperimentsPanelProps {
  project: EngineeringProject | null;
  simulationId: string;
  experiments: EngineeringExperiment[];
  tasks: { id: string; title: string }[];
  experimentName: string;
  hypothesis: string;
  notes: string;
  taskId: string;
  onNameChange: (value: string) => void;
  onHypothesisChange: (value: string) => void;
  onNotesChange: (value: string) => void;
  onTaskChange: (value: string) => void;
  onSave: () => void;
  canSave: boolean;
  saveError: string | null;
  saveMessage: string | null;
  compareIds: string[];
  onToggleCompare: (experiment: EngineeringExperiment, checked: boolean) => void;
  onClearCompare: () => void;
  comparison: ExperimentComparison | null;
  comparisonError: string | null;
  viewedExperimentId: string | null;
  experimentNotice: string | null;
  experimentError: string | null;
  onOpenExperiment: (experiment: EngineeringExperiment) => void;
  onDeleteExperiment: (experimentId: string) => void;
}

export function SimulationExperimentsPanel({
  project,
  simulationId,
  experiments,
  tasks,
  experimentName,
  hypothesis,
  notes,
  taskId,
  onNameChange,
  onHypothesisChange,
  onNotesChange,
  onTaskChange,
  onSave,
  canSave,
  saveError,
  saveMessage,
  compareIds,
  onToggleCompare,
  onClearCompare,
  comparison,
  comparisonError,
  viewedExperimentId,
  experimentNotice,
  experimentError,
  onOpenExperiment,
  onDeleteExperiment,
}: SimulationExperimentsPanelProps) {
  const sorted = [...experiments].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const selected = compareIds
    .map((id) => experiments.find((experiment) => experiment.id === id))
    .filter((experiment): experiment is EngineeringExperiment => experiment != null);
  const selectedSimulation = selected[0]?.simulationId ?? null;
  const placeholders = getSimulationPlaceholders(simulationId);

  return (
    <Card>
      <CardHeader className="border-b border-line pb-3 sm:pb-3">
        <div>
          <SectionLabel>Experiments</SectionLabel>
          <CardTitle as="h3" className="mt-1 text-base">
            Save, reload, and compare experiments
          </CardTitle>
          <p className="mt-1 text-xs leading-relaxed text-ink-muted">
            Saved experiments keep their input parameters, model version, assumptions, and calculated
            result. Loading an old experiment never recalculates or overwrites its saved evidence.
          </p>
        </div>
      </CardHeader>
      <CardContent className="space-y-5 pt-4 sm:pt-4">
        {/* Save form */}
        <section className="rounded-md border border-line bg-surface-subtle p-3.5">
          <h4 className="text-xs font-semibold text-ink">Save this run as an experiment</h4>
          {!project ? (
            <p className="mt-2 text-xs text-ink-muted">
              Select a project above to save experiments against that project.
            </p>
          ) : (
            <div className="mt-3 grid gap-3 md:grid-cols-2">
              <div className="space-y-1">
                <label htmlFor="experiment-name" className="text-xs font-medium text-ink">
                  Experiment name
                </label>
                <input
                  id="experiment-name"
                  type="text"
                  value={experimentName}
                  onChange={(event) => onNameChange(event.target.value)}
                  maxLength={120}
                  placeholder={placeholders.experimentName}
                  className="h-8 w-full rounded-md border border-line bg-surface-subtle px-2.5 text-sm text-ink outline-none focus-visible:border-accent/60 focus-visible:ring-2 focus-visible:ring-accent/15"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="experiment-task" className="text-xs font-medium text-ink">
                  Associate with build task (optional)
                </label>
                <select
                  id="experiment-task"
                  value={taskId}
                  onChange={(event) => onTaskChange(event.target.value)}
                  className="h-8 w-full rounded-md border border-line bg-surface-subtle px-2.5 text-sm text-ink outline-none focus-visible:border-accent/60 focus-visible:ring-2 focus-visible:ring-accent/15"
                >
                  <option value="">No task</option>
                  {tasks.map((task) => (
                    <option key={task.id} value={task.id}>
                      {task.title}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1 md:col-span-2">
                <label htmlFor="experiment-hypothesis" className="text-xs font-medium text-ink">
                  Hypothesis (optional)
                </label>
                <textarea
                  id="experiment-hypothesis"
                  value={hypothesis}
                  onChange={(event) => onHypothesisChange(event.target.value)}
                  maxLength={1000}
                  rows={2}
                  placeholder={placeholders.hypothesis}
                  className="w-full rounded-md border border-line bg-surface-subtle px-2.5 py-2 text-sm text-ink outline-none focus-visible:border-accent/60 focus-visible:ring-2 focus-visible:ring-accent/15"
                />
              </div>
              <div className="space-y-1 md:col-span-2">
                <label htmlFor="experiment-notes" className="text-xs font-medium text-ink">
                  Notes (optional)
                </label>
                <textarea
                  id="experiment-notes"
                  value={notes}
                  onChange={(event) => onNotesChange(event.target.value)}
                  maxLength={2000}
                  rows={2}
                  placeholder="What did you change, and what do you want to remember?"
                  className="w-full rounded-md border border-line bg-surface-subtle px-2.5 py-2 text-sm text-ink outline-none focus-visible:border-accent/60 focus-visible:ring-2 focus-visible:ring-accent/15"
                />
              </div>
              <div className="flex flex-wrap items-center gap-2 md:col-span-2">
                <Button onClick={onSave} disabled={!canSave}>
                  <BookmarkPlus className="h-4 w-4" aria-hidden />
                  Save experiment
                </Button>
                <span className="text-[11px] text-ink-muted">
                  Stored for {project.title} (up to 50 experiments). Saving requires a valid result
                  and an experiment name.
                </span>
              </div>
            </div>
          )}
          {saveError ? (
            <div className="mt-3">
              <Alert tone="danger" role="alert" title="Could not save the experiment">
                {saveError}
              </Alert>
            </div>
          ) : null}
          {saveMessage ? (
            <div className="mt-3">
              <Alert tone="ok" role="status" title="Experiment saved">
                {saveMessage}
              </Alert>
            </div>
          ) : null}
        </section>

        {experimentError ? (
          <Alert tone="danger" role="alert" title="Saved experiment could not be opened">
            {experimentError}
          </Alert>
        ) : null}
        {experimentNotice ? (
          <Alert tone="info" role="status" title="Loaded saved experiment">
            {experimentNotice}
          </Alert>
        ) : null}

        {/* History */}
        <section aria-label="Experiment history">
          <h4 className="text-xs font-semibold text-ink">
            Experiment history {project ? `(${experiments.length})` : ""}
          </h4>
          {!project ? (
            <p className="mt-2 text-xs text-ink-muted">Select a project to see its saved experiments.</p>
          ) : sorted.length === 0 ? (
            <p className="mt-2 text-xs text-ink-muted">
              No experiments saved for this project yet. Run a simulation, then save it above with a
              name and hypothesis.
            </p>
          ) : (
            <>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={onClearCompare}
                  disabled={compareIds.length === 0}
                >
                  <GitCompareArrows className="h-3.5 w-3.5" aria-hidden />
                  Clear comparison
                </Button>
                <span className="text-[11px] text-ink-muted">
                  Select 2–6 experiments from the same simulation to compare. Selected: {compareIds.length}.
                </span>
              </div>
              <ul className="mt-3 space-y-2.5">
                {sorted.map((experiment) => {
                  const checked = compareIds.includes(experiment.id);
                  const disabledBySimulation =
                    !checked && selectedSimulation != null && experiment.simulationId !== selectedSimulation;
                  const disabledByCount = !checked && compareIds.length >= 6;
                  return (
                    <li
                      key={experiment.id}
                      className={`rounded-md border px-3 py-2.5 ${
                        viewedExperimentId === experiment.id
                          ? "border-accent/50 bg-accent/5"
                          : "border-line bg-surface-subtle"
                      }`}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-ink">{experiment.name}</p>
                          <div className="mt-1 flex flex-wrap items-center gap-1.5">
                            <Badge tone="info">{experiment.simulationName}</Badge>
                            <Badge tone="neutral">{experiment.modelVersion}</Badge>
                            <EvidenceLabelBadge
                              label="estimated"
                              detail="Saved simulation prediction; not a physical measurement."
                            />
                            {experiment.invalidatedByChangeId ? (
                              <Badge tone="warn">Outdated — design changed</Badge>
                            ) : null}
                            {experiment.appliedChangeId || (experiment.supportingChangeIds ?? []).length > 0 ? (
                              <Badge tone="ok">Supporting design evidence</Badge>
                            ) : null}
                            {experiment.result.warnings.length > 0 ? (
                              <Badge tone="warn">{experiment.result.warnings.length} warning{experiment.result.warnings.length === 1 ? "" : "s"}</Badge>
                            ) : null}
                          </div>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <label className="flex items-center gap-1.5 text-xs text-ink-muted">
                            <input
                              type="checkbox"
                              checked={checked}
                              disabled={disabledBySimulation || disabledByCount}
                              aria-label={`Compare ${experiment.name}`}
                              onChange={(event) => onToggleCompare(experiment, event.target.checked)}
                              className="h-3.5 w-3.5 accent-[var(--color-accent)]"
                            />
                            Compare
                          </label>
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() => onOpenExperiment(experiment)}
                            aria-label={`Open experiment ${experiment.name}`}
                          >
                            Open saved result
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => onDeleteExperiment(experiment.id)}
                            aria-label={`Delete experiment ${experiment.name}`}
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden />
                            Delete
                          </Button>
                        </div>
                      </div>
                      <div className="mt-2 grid gap-1 text-xs leading-relaxed text-ink-muted">
                        {experiment.invalidatedByChangeId ? (
                          <p className="text-warn">
                            <span className="font-medium">Outdated:</span>{" "}
                            {experiment.invalidationReason ??
                              "The project design changed after this experiment was saved. Run a new experiment with current project values."}
                          </p>
                        ) : null}
                        {experiment.hypothesis ? (
                          <p>
                            <span className="font-medium text-ink">Hypothesis:</span> {experiment.hypothesis}
                          </p>
                        ) : null}
                        {experiment.notes ? (
                          <p>
                            <span className="font-medium text-ink">Notes:</span> {experiment.notes}
                          </p>
                        ) : null}
                        <p className="font-mono text-[11px] text-ink-faint">
                          {formatDate(experiment.createdAt)}
                          {experiment.taskTitle ? ` · Task: ${experiment.taskTitle}` : ""}
                          {experiment.subsystemName ? ` · Subsystem: ${experiment.subsystemName}` : ""}
                        </p>
                        {Object.keys(experiment.result.parameterSources ?? {}).length > 0 ? (
                          <p className="text-[11px] text-ink-faint">
                            Input evidence:{" "}
                            {(["verified", "estimated", "assumed", "unknown"] as const)
                              .map((label) => {
                                const count = Object.values(experiment.result.parameterSources).filter(
                                  (source) => simulationParameterConfidence(source) === label,
                                ).length;
                                return count > 0 ? `${count} ${label}` : null;
                              })
                              .filter(Boolean)
                              .join(" · ")}
                          </p>
                        ) : null}
                      </div>
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </section>

        {/* Comparison */}
        {comparisonError ? (
          <Alert tone="danger" role="alert" title="Comparison not available">
            {comparisonError}
          </Alert>
        ) : null}
        {comparison ? (
          <section aria-label="Experiment comparison" className="space-y-4 rounded-md border border-line bg-surface-subtle p-3.5">
            <div className="flex flex-wrap items-center gap-2">
              <GitCompareArrows className="h-4 w-4 text-accent" aria-hidden />
              <h4 className="text-sm font-semibold text-ink">
                Comparing {comparison.seriesByExperiment.length} experiments — {comparison.simulationName}
              </h4>
              {comparison.modelVersions.map((version) => (
                <Badge key={version} tone="neutral">{version}</Badge>
              ))}
            </div>
            {comparison.caution ? (
              <Alert tone="warn" title="Be careful about causation">
                {comparison.caution}
              </Alert>
            ) : null}
            {comparison.notes.map((note) => (
              <Alert key={note} tone="info">
                {note}
              </Alert>
            ))}

            <div className="grid gap-3 lg:grid-cols-2">
              <div className="overflow-x-auto rounded-md border border-line bg-canvas">
                <table className="w-full text-left text-xs">
                  <caption className="px-3 py-2 text-left text-xs font-semibold text-ink">
                    Parameter differences (changed values highlighted)
                  </caption>
                  <thead className="border-y border-line bg-surface-subtle text-[11px] font-medium text-ink-muted">
                    <tr>
                      <th className="px-3 py-1.5">Parameter</th>
                      {comparison.seriesByExperiment.map((entry) => (
                        <th key={entry.experimentId} className="px-3 py-1.5">{entry.experimentName}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {comparison.parameterDifferences.filter((difference) => difference.changed).length === 0 ? (
                      <tr>
                        <td colSpan={comparison.seriesByExperiment.length + 1} className="px-3 py-2 text-ink-muted">
                          No parameter values differ between the selected experiments.
                        </td>
                      </tr>
                    ) : (
                      comparison.parameterDifferences
                        .filter((difference) => difference.changed)
                        .map((difference) => (
                          <tr key={difference.key} className="border-t border-line">
                            <td className="px-3 py-1.5 font-medium text-ink">
                              {difference.label}
                              {difference.unit ? (
                                <span className="ml-1 font-mono text-[11px] text-ink-faint">({difference.unit})</span>
                              ) : null}
                            </td>
                            {difference.values.map((value, index) => (
                              <td key={index} className="px-3 py-1.5 font-mono text-warn">
                                {formatValue(value, difference.unit)}
                              </td>
                            ))}
                          </tr>
                        ))
                    )}
                  </tbody>
                </table>
              </div>

              <div className="overflow-x-auto rounded-md border border-line bg-canvas">
                <table className="w-full text-left text-xs">
                  <caption className="px-3 py-2 text-left text-xs font-semibold text-ink">
                    Output differences (calculated values)
                  </caption>
                  <thead className="border-y border-line bg-surface-subtle text-[11px] font-medium text-ink-muted">
                    <tr>
                      <th className="px-3 py-1.5">Output</th>
                      {comparison.seriesByExperiment.map((entry) => (
                        <th key={entry.experimentId} className="px-3 py-1.5">{entry.experimentName}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {comparison.outputDifferences.filter((difference) => difference.changed).length === 0 ? (
                      <tr>
                        <td colSpan={comparison.seriesByExperiment.length + 1} className="px-3 py-2 text-ink-muted">
                          All recorded outputs are identical for the selected experiments.
                        </td>
                      </tr>
                    ) : (
                      comparison.outputDifferences
                        .filter((difference) => difference.changed)
                        .map((difference) => (
                          <tr key={difference.key} className="border-t border-line">
                            <td className="px-3 py-1.5 font-medium text-ink">
                              {difference.label}
                              {difference.unit ? (
                                <span className="ml-1 font-mono text-[11px] text-ink-faint">({difference.unit})</span>
                              ) : null}
                            </td>
                            {difference.values.map((value, index) => (
                              <td key={index} className="px-3 py-1.5 font-mono text-ink">
                                {formatValue(value, difference.unit)}
                              </td>
                            ))}
                          </tr>
                        ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {comparison.seriesByExperiment.length > 0 ? (
              <div className="grid gap-3 lg:grid-cols-2">
                {comparison.seriesByExperiment[0].series
                  .filter((series) => series.id !== "trail")
                  .slice(0, 4)
                  .map((baseSeries) => {
                    const lines = comparison.seriesByExperiment
                      .map((entry, index) => {
                        const found = entry.series.find((series) => series.id === baseSeries.id);
                        if (!found) return null;
                        return {
                          id: entry.experimentId,
                          name: entry.experimentName,
                          color: COMPARISON_COLORS[index % COMPARISON_COLORS.length],
                          points: found.points,
                        };
                      })
                      .filter((line): line is NonNullable<typeof line> => line != null);
                    return (
                      <OverlayChart
                        key={baseSeries.id}
                        title={baseSeries.label}
                        xLabel={baseSeries.xLabel}
                        xUnit={baseSeries.xUnit}
                        yLabel={baseSeries.yLabel}
                        yUnit={baseSeries.yUnit}
                        lines={lines}
                      />
                    );
                  })}
              </div>
            ) : null}

            <details className="rounded-md border border-line bg-surface-subtle px-3 py-2.5">
              <summary className="cursor-pointer text-xs font-medium text-ink-muted hover:text-ink">
                Assumptions that apply to this comparison
              </summary>
              <ul className="mt-2 list-disc space-y-1 pl-4 text-[11px] leading-relaxed text-ink-muted">
                {comparison.assumptions.map((assumption) => (
                  <li key={assumption}>{assumption}</li>
                ))}
              </ul>
            </details>
          </section>
        ) : null}
      </CardContent>
    </Card>
  );
}
