"use client";

import { useState } from "react";
import { Bot, Plus, Trash2 } from "lucide-react";
import type { EngineeringProject } from "@/types/project";
import type {
  MeasurementComparisonEntry,
  SimulationComparison,
  SimulationSnapshot,
} from "@/types/build";

export interface ComparisonsSectionProps {
  project: EngineeringProject;
  onProjectChange: ProjectChangeHandler;
  onNotice?: (message: string) => void;
}
import { ensureBuildWorkspace } from "@/lib/build/workspace";
import {
  attachComparisonAiAnalysis,
  comparisonDeviationLabel,
  comparisonDeviationLevel,
  createSimulationComparison,
  deleteSimulationComparison,
} from "@/lib/build/comparisons";
import { formatMeasurementValue } from "@/lib/build/units";
import { nowIso } from "@/lib/utils/id";
import { commitProjectChange, type ProjectChangeHandler } from "@/lib/utils/project-change";
import { Alert } from "@/components/ui/alert";
import { Badge, type BadgeTone } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, Select, Textarea } from "@/components/ui/form";
import { BuildAiPanel, InlineError, InlineNotice, SectionIntro, formatDateTime } from "./shared-ui";
import { ProposalForm, ProposalList } from "./proposals-panel";

const ENTRY_STATUS_LABELS: Record<MeasurementComparisonEntry["status"], string> = {
  comparable: "Comparable",
  "transient-vs-steady-state": "Transient vs steady-state",
  "incompatible-units": "Incompatible units",
  "missing-prediction": "Missing prediction",
  "not-equivalent": "Conditions not equivalent",
  "invalid-measurement": "Invalid measurement",
};
const ENTRY_STATUS_TONES: Record<MeasurementComparisonEntry["status"], BadgeTone> = {
  comparable: "ok",
  "transient-vs-steady-state": "warn",
  "incompatible-units": "danger",
  "missing-prediction": "neutral",
  "not-equivalent": "warn",
  "invalid-measurement": "danger",
};
const DEVIATION_TONES: Record<ReturnType<typeof comparisonDeviationLevel>, BadgeTone> = {
  large: "danger",
  notable: "warn",
  low: "ok",
  "not-assessed": "neutral",
};

function EntryRow({
  entry,
  snapshot,
  possibleExplanations,
}: {
  entry: MeasurementComparisonEntry;
  snapshot?: SimulationSnapshot;
  possibleExplanations: string[];
}) {
  const predicted =
    entry.predictedConvertedToMeasurementUnit != null &&
    Number.isFinite(entry.predictedConvertedToMeasurementUnit)
      ? `${formatMeasurementValue(entry.predictedConvertedToMeasurementUnit, entry.measuredUnit)} (shown in measured unit)`
      : entry.predictedValue != null && Number.isFinite(entry.predictedValue)
        ? `${entry.predictedValue} ${entry.predictedUnit ?? ""}`
        : "No prediction";
  const difference =
    entry.difference != null && Number.isFinite(entry.difference)
      ? `${entry.difference > 0 ? "+" : ""}${formatMeasurementValue(entry.difference, entry.differenceUnit ?? entry.measuredUnit)}`
      : "—";
  const percent =
    entry.percentDifference != null && Number.isFinite(entry.percentDifference)
      ? `${entry.percentDifference.toFixed(1)}%`
      : entry.status === "comparable"
        ? "Not meaningful"
        : "Withheld";
  const deviation = comparisonDeviationLevel(entry);
  return (
    <tr className="border-t border-line align-top">
      <td className="px-2 py-2.5 text-xs text-ink">
        <p className="font-medium">{entry.measurementName}</p>
        <p className="mt-0.5 text-ink-faint">
          {entry.measurementMode}
          {entry.measurementValueKind && entry.measurementValueKind !== "measured"
            ? ` · ${entry.measurementValueKind} (not a direct reading)`
            : ""}
        </p>
        {entry.measurementRecordedAt ? (
          <p className="mt-0.5 text-[11px] text-ink-faint">
            Recorded {formatDateTime(entry.measurementRecordedAt)}
          </p>
        ) : null}
        {entry.measurementConditions ? (
          <p className="mt-0.5 text-[11px] text-ink-muted">Conditions: {entry.measurementConditions}</p>
        ) : null}
        {entry.measurementInstrument ? (
          <p className="mt-0.5 text-[11px] text-ink-faint">Instrument: {entry.measurementInstrument}</p>
        ) : null}
      </td>
      <td className="px-2 py-2.5 font-mono text-xs text-ink">{formatMeasurementValue(entry.measuredValue, entry.measuredUnit)}</td>
      <td className="px-2 py-2.5 text-xs text-ink-muted">
        <p>{predicted}</p>
        {entry.simulationOutputLabel ? <p className="mt-0.5 text-ink-faint">{entry.simulationOutputLabel}</p> : null}
        <p className="mt-0.5 text-[11px] text-ink-faint">
          Estimated model prediction
          {snapshot?.experimentCreatedAt
            ? ` · saved ${formatDateTime(snapshot.experimentCreatedAt)}`
            : snapshot
              ? ` · snapshot ${formatDateTime(snapshot.capturedAt)}`
              : ""}
        </p>
        {snapshot?.outdated ? (
          <p className="mt-0.5 text-[11px] text-warn">Outdated — design changed after this prediction was saved.</p>
        ) : null}
      </td>
      <td className="px-2 py-2.5 font-mono text-xs text-ink-muted">{difference}</td>
      <td className="px-2 py-2.5 font-mono text-xs text-ink-muted">{percent}</td>
      <td className="px-2 py-2.5">
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge tone={ENTRY_STATUS_TONES[entry.status]}>{ENTRY_STATUS_LABELS[entry.status]}</Badge>
          {entry.comparable ? (
            <Badge tone={DEVIATION_TONES[deviation]}>{comparisonDeviationLabel(deviation)}</Badge>
          ) : null}
        </div>
        {entry.deviationNote ? (
          <p className="mt-1.5 text-[11px] leading-relaxed text-warn">{entry.deviationNote}</p>
        ) : null}
        {(deviation === "large" || deviation === "notable") && possibleExplanations.length > 0 ? (
          <details className="mt-1.5 text-[11px] text-ink-muted">
            <summary className="cursor-pointer font-medium text-ink-muted hover:text-ink">
              Possible explanations (not confirmed causes)
            </summary>
            <ul className="mt-1 list-disc space-y-0.5 pl-4 leading-relaxed text-ink-faint">
              {possibleExplanations.slice(0, 5).map((source) => (
                <li key={source}>{source}</li>
              ))}
            </ul>
          </details>
        ) : null}
        {entry.notes.length > 0 ? (
          <ul className="mt-1.5 list-disc space-y-0.5 pl-4 text-[11px] leading-relaxed text-ink-faint">
            {entry.notes.slice(0, 3).map((note) => (
              <li key={note}>{note}</li>
            ))}
          </ul>
        ) : null}
      </td>
    </tr>
  );
}

function ComparisonBars({ entries }: { entries: MeasurementComparisonEntry[] }) {
  const comparable = entries.filter(
    (entry) => entry.comparable && entry.predictedConvertedToMeasurementUnit != null && entry.measuredValue > 0,
  );
  if (comparable.length === 0) return null;
  const max = Math.max(
    ...comparable.flatMap((entry) => [entry.measuredValue, entry.predictedConvertedToMeasurementUnit ?? 0]),
  ) || 1;
  return (
    <div className="space-y-3 rounded-md border border-line bg-surface-subtle p-3">
      <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-ink-faint">Measured vs predicted (same units)</p>
      {comparable.map((entry) => (
        <div key={entry.measurementId}>
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-medium text-ink">{entry.measurementName}</span>
            <span className="text-ink-faint">
              measured {formatMeasurementValue(entry.measuredValue, entry.measuredUnit)} · predicted {formatMeasurementValue(entry.predictedConvertedToMeasurementUnit ?? 0, entry.measuredUnit)}
            </span>
          </div>
          <div className="mt-1.5 space-y-1">
            <div className="h-2 rounded-full bg-surface-raised">
              <div className="h-2 rounded-full bg-accent" style={{ width: `${Math.max(2, (entry.measuredValue / max) * 100)}%` }} />
            </div>
            <div className="h-2 rounded-full bg-surface-raised">
              <div className="h-2 rounded-full bg-info" style={{ width: `${Math.max(2, ((entry.predictedConvertedToMeasurementUnit ?? 0) / max) * 100)}%` }} />
            </div>
          </div>
        </div>
      ))}
      <div className="flex flex-wrap gap-3 text-[11px] text-ink-faint">
        <span className="inline-flex items-center gap-1.5"><span className="h-2 w-3 rounded-full bg-accent" /> Measured</span>
        <span className="inline-flex items-center gap-1.5"><span className="h-2 w-3 rounded-full bg-info" /> Predicted</span>
      </div>
    </div>
  );
}

function ComparisonCard({
  project,
  comparison,
  onProjectChange,
  onNotice,
}: {
  project: EngineeringProject;
  comparison: SimulationComparison;
  onProjectChange: ProjectChangeHandler;
  onNotice?: (message: string) => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [showAi, setShowAi] = useState(false);
  const [showProposal, setShowProposal] = useState(false);
  const allEntries = comparison.comparisons.flatMap((experiment) => experiment.entries);
  const uniqueEntries = allEntries;
  const flaggedCount = allEntries.filter((entry) =>
    ["large", "notable"].includes(comparisonDeviationLevel(entry)),
  ).length;

  async function handleDelete() {
    setError(null);
    setNotice(null);
    try {
      const saved = await commitProjectChange(
        onProjectChange,
        deleteSimulationComparison(project, comparison.id, nowIso()),
      );
      if (!saved) {
        setError("FORGE could not save the deletion in your browser. The comparison is still saved.");
        return;
      }
      setNotice("Simulation comparison deleted. Original saved experiments remain untouched.");
      onNotice?.("Simulation comparison deleted. Original saved experiments remain untouched.");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "FORGE could not delete the comparison.");
    }
  }

  return (
    <article className="rounded-lg border border-line bg-surface p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h4 className="text-sm font-semibold text-ink">
            {comparison.experiments.map((experiment) => experiment.experimentName).join(" vs ")}
          </h4>
          <p className="mt-1 text-xs text-ink-faint">
            Created {formatDateTime(comparison.createdAt)} · Conditions equivalent: {comparison.conditionsEquivalent}
            {comparison.conditionNotes ? ` · ${comparison.conditionNotes}` : ""}
          </p>
          <p className="mt-0.5 text-[11px] text-ink-faint">
            Measured values come from recorded physical measurements; predicted values are Estimated
            model outputs from saved experiments.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge tone={comparison.conditionsEquivalent === "yes" ? "ok" : comparison.conditionsEquivalent === "no" ? "danger" : "warn"}>
            Conditions: {comparison.conditionsEquivalent}
          </Badge>
          <Badge tone={comparison.status === "ready" ? "ok" : "warn"}>{comparison.status.replace(/-/g, " ")}</Badge>
          {flaggedCount > 0 ? (
            <Badge tone="warn">
              {flaggedCount} flagged deviation{flaggedCount === 1 ? "" : "s"}
            </Badge>
          ) : null}
          <Button size="sm" variant="ghost" aria-label="Delete simulation comparison" onClick={() => void handleDelete()}>
            <Trash2 className="h-3.5 w-3.5" aria-hidden />
          </Button>
        </div>
      </div>

      {comparison.cautionNotes.length > 0 ? (
        <Alert tone="warn" className="mt-3" title="Interpretation cautions">
          <ul className="list-disc space-y-1 pl-4">
            {comparison.cautionNotes.map((note) => (
              <li key={note}>{note}</li>
            ))}
          </ul>
        </Alert>
      ) : null}

      <ComparisonBars entries={uniqueEntries} />

      {comparison.comparisons.map((experimentComparison) => {
        const snapshot = comparison.experiments.find(
          (item) => item.experimentId === experimentComparison.experimentId,
        );
        return (
        <div key={experimentComparison.experimentId} className="mt-3 overflow-x-auto rounded-md border border-line">
          <div className="border-b border-line bg-surface-subtle px-3 py-2 text-xs font-medium text-ink">
            {experimentComparison.experimentName}
            {snapshot ? (
              <span className="ml-1.5 font-normal text-ink-faint">
                · {snapshot.simulationName} · model {snapshot.modelVersion}
                {snapshot.experimentCreatedAt
                  ? ` · experiment saved ${formatDateTime(snapshot.experimentCreatedAt)}`
                  : ` · snapshot ${formatDateTime(snapshot.capturedAt)}`}
              </span>
            ) : null}
          </div>
          <table className="w-full min-w-[900px] border-collapse text-left">
            <thead>
              <tr className="bg-surface-subtle/60 text-[10px] uppercase tracking-[0.08em] text-ink-faint">
                <th className="px-2 py-2 font-medium">Measurement, conditions &amp; timestamp</th>
                <th className="px-2 py-2 font-medium">Measured</th>
                <th className="px-2 py-2 font-medium">Predicted (Estimated)</th>
                <th className="px-2 py-2 font-medium">Difference (measured − predicted)</th>
                <th className="px-2 py-2 font-medium">% difference of prediction</th>
                <th className="px-2 py-2 font-medium">Comparability &amp; deviation</th>
              </tr>
            </thead>
            <tbody>
              {experimentComparison.entries.map((entry) => (
                <EntryRow
                  key={`${experimentComparison.experimentId}-${entry.measurementId}`}
                  entry={entry}
                  snapshot={snapshot}
                  possibleExplanations={comparison.possibleDiscrepancySources}
                />
              ))}
            </tbody>
          </table>
        </div>
        );
      })}

      <details className="mt-3 rounded-md border border-line bg-surface-subtle px-3 py-2">
        <summary className="cursor-pointer text-xs font-medium text-ink-muted">Preserved simulation configuration, assumptions, and limitations</summary>
        <div className="mt-2 space-y-3">
          {comparison.experiments.map((snapshot) => (
            <div key={snapshot.experimentId} className="text-xs leading-relaxed text-ink-muted">
              <p className="font-medium text-ink">
                {snapshot.experimentName} — {snapshot.simulationName} ({snapshot.modelLabel}, model {snapshot.modelVersion})
              </p>
              <p className="mt-1 text-ink-faint">Captured configuration: {Object.entries(snapshot.configuration.parameters).map(([key, value]) => `${key}: ${Array.isArray(value) ? `${value.length} values` : String(value)}`).join(", ") || "No parameters"}</p>
              <p className="mt-1">Model assumptions: {snapshot.result.assumptions.join("; ") || "None listed"}</p>
              <p className="mt-1">Model limitations: {snapshot.result.limitations.join("; ") || "None listed"}</p>
            </div>
          ))}
          {comparison.assumptions.length > 0 ? <p className="text-xs text-ink-muted">Comparison assumptions: {comparison.assumptions.join("; ")}</p> : null}
          {comparison.limitations.length > 0 ? <p className="text-xs text-ink-muted">Comparison limitations: {comparison.limitations.join("; ")}</p> : null}
          {comparison.possibleDiscrepancySources.length > 0 ? (
            <div>
              <p className="text-xs font-medium text-ink">Possible sources of discrepancy (not confirmed causes)</p>
              <ul className="mt-1 list-disc space-y-0.5 pl-4 text-xs text-ink-muted">
                {comparison.possibleDiscrepancySources.map((source) => (
                  <li key={source}>{source}</li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      </details>

      <div className="mt-3 flex flex-wrap gap-2">
        <Button size="sm" variant="outline" onClick={() => setShowAi((value) => !value)}>
          <Bot className="h-3.5 w-3.5" aria-hidden />
          Explain possible discrepancies with AI
        </Button>
        <Button size="sm" variant="secondary" onClick={() => setShowProposal((value) => !value)}>
          Propose design improvement from comparison
        </Button>
      </div>
      <InlineError message={error} />
      <InlineNotice message={notice} />
      {showAi ? (
        <div className="mt-3">
          <BuildAiPanel
            key={`comparison-ai-${comparison.id}`}
            project={project}
            kind="discrepancy"
            comparisonId={comparison.id}
            analysis={comparison.aiAnalysis ?? null}
            buttonLabel="Explain differences"
            onAnalysis={(analysis) => {
              try {
                void commitProjectChange(
                  onProjectChange,
                  attachComparisonAiAnalysis(project, comparison.id, analysis, nowIso()),
                );
              } catch {
                // Display only; the analysis remains visible even if saving fails.
              }
            }}
          />
        </div>
      ) : null}
      {showProposal ? (
        <div className="mt-3">
          <ProposalForm
            project={project}
            source={{ comparisonId: comparison.id }}
            onProjectChange={onProjectChange}
            onNotice={(message) => {
              setNotice(message);
              onNotice?.(message);
            }}
            heading="Design improvement proposal from this comparison"
            defaultTitle={`Reduce discrepancy: ${comparison.experiments.map((item) => item.experimentName).join(", ")}`}
            defaultProblem={`Physical measurements differ from simulation predictions (${comparison.conditionsEquivalent} equivalent conditions). ${comparison.conditionNotes}`.trim()}
            defaultCauses={comparison.possibleDiscrepancySources.slice(0, 4).join("\n")}
          />
        </div>
      ) : null}
    </article>
  );
}

export function ComparisonsSection({ project, onProjectChange, onNotice }: ComparisonsSectionProps) {
  const workspace = ensureBuildWorkspace(project);
  const experiments = project.experiments ?? [];
  const measurements = [...workspace.measurements].sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp));
  const [selectedExperiments, setSelectedExperiments] = useState<string[]>([]);
  const [selectedMeasurements, setSelectedMeasurements] = useState<string[]>([]);
  const [conditionsEquivalent, setConditionsEquivalent] = useState<"yes" | "partial" | "no" | "unknown">("unknown");
  const [conditionNotes, setConditionNotes] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  function toggle(list: string[], id: string, setter: (next: string[]) => void) {
    setter(list.includes(id) ? list.filter((item) => item !== id) : [...list, id]);
  }

  async function handleCreate(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setNotice(null);
    try {
      const result = createSimulationComparison(
        project,
        { experimentIds: selectedExperiments, measurementIds: selectedMeasurements, conditionsEquivalent, conditionNotes },
        nowIso(),
      );
      const saved = await commitProjectChange(onProjectChange, result.project);
      if (!saved) {
        setError("FORGE could not save the comparison in your browser. Your previous saved version is unchanged.");
        return;
      }
      const message = `Simulation comparison created. ${result.comparison.cautionNotes[0] ?? "Review the comparability status of each entry."}`;
      setNotice(message);
      onNotice?.(message);
      setSelectedExperiments([]);
      setSelectedMeasurements([]);
      setConditionNotes("");
      setConditionsEquivalent("unknown");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "FORGE could not create the simulation comparison.");
    }
  }

  const comparisons = [...workspace.comparisons].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  const comparisonHistory = [...comparisons]
    .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt))
    .map((comparison, index) => {
      const entries = comparison.comparisons.flatMap((experiment) => experiment.entries);
      const comparablePercents = entries
        .map((entry) => entry.percentDifference)
        .filter((value): value is number => value != null && Number.isFinite(value));
      const averageAbsPercent =
        comparablePercents.length > 0
          ? comparablePercents.reduce((sum, value) => sum + Math.abs(value), 0) / comparablePercents.length
          : null;
      const flagged = entries.filter((entry) =>
        ["large", "notable"].includes(comparisonDeviationLevel(entry)),
      ).length;
      return {
        comparison,
        iteration: index + 1,
        averageAbsPercent,
        flagged,
        measurementCount: entries.length,
      };
    });
  const proposals = workspace.proposals.filter((proposal) => proposal.sourceComparisonId);

  return (
    <div className="space-y-4">
      <SectionIntro title="Simulation vs. reality comparison">
        Compare saved simulation predictions with actual physical measurements. Original experiments are preserved as
        snapshots. Only quantities with compatible definitions and units are treated as comparable, and percentages appear
        only when conditions are equivalent.
      </SectionIntro>
      <InlineError message={error} />
      <InlineNotice message={notice} />

      <Card>
        <CardHeader>
          <div>
            <CardTitle>Compare measurements with simulation predictions</CardTitle>
            <CardDescription>Predicted values come from saved Simulation Lab experiments. Measurements stay in their recorded units.</CardDescription>
          </div>
        </CardHeader>
        <CardContent>
          {experiments.length === 0 ? (
            <Alert tone="info" title="No saved simulation experiments">
              Run and save a deterministic experiment in the Simulation Lab tab first. Then return here to compare its predictions with physical measurements.
            </Alert>
          ) : measurements.length === 0 ? (
            <Alert tone="info" title="No physical measurements yet">
              Record a measurement in Measurements and Observations first, then compare it with a saved simulation experiment.
            </Alert>
          ) : (
            <form onSubmit={(event) => void handleCreate(event)} className="space-y-4">
              <fieldset>
                <legend className="text-sm font-medium text-ink">Saved simulation experiments (up to 4)</legend>
                <div className="mt-2 grid gap-2 sm:grid-cols-2">
                  {experiments.map((experiment) => (
                    <label key={experiment.id} className="flex items-start gap-2 rounded-md border border-line bg-surface-subtle px-3 py-2 text-xs text-ink-muted">
                      <input
                        type="checkbox"
                        checked={selectedExperiments.includes(experiment.id)}
                        onChange={() => toggle(selectedExperiments, experiment.id, setSelectedExperiments)}
                        className="mt-0.5 accent-accent"
                      />
                      <span>
                        <span className="block font-medium text-ink">{experiment.name}</span>
                        <span className="mt-0.5 block text-ink-faint">{experiment.simulationName} · model {experiment.modelVersion}</span>
                        <span className="mt-0.5 block text-[11px] text-ink-faint">
                          Saved {formatDateTime(experiment.createdAt)}
                          {experiment.invalidatedByChangeId ? " · outdated after design change" : ""}
                        </span>
                      </span>
                    </label>
                  ))}
                </div>
              </fieldset>
              <fieldset>
                <legend className="text-sm font-medium text-ink">Physical measurements (up to 12)</legend>
                <div className="mt-2 grid gap-2 sm:grid-cols-2">
                  {measurements.map((measurement) => (
                    <label key={measurement.id} className="flex items-start gap-2 rounded-md border border-line bg-surface-subtle px-3 py-2 text-xs text-ink-muted">
                      <input
                        type="checkbox"
                        checked={selectedMeasurements.includes(measurement.id)}
                        onChange={() => toggle(selectedMeasurements, measurement.id, setSelectedMeasurements)}
                        className="mt-0.5 accent-accent"
                      />
                      <span>
                        <span className="block font-medium text-ink">{measurement.name}</span>
                        <span className="mt-0.5 block text-ink-faint">
                          {Number.isFinite(measurement.value)
                            ? `${measurement.value} ${measurement.unit}`
                            : `Invalid value (${String(measurement.value)})`}
                          {" "}· {measurement.valueKind} · {measurement.mode}
                        </span>
                        <span className="mt-0.5 block text-[11px] text-ink-faint">
                          Recorded {formatDateTime(measurement.timestamp)}
                          {measurement.conditions ? ` · ${measurement.conditions}` : ""}
                          {measurement.uncertainty ? ` · ± ${measurement.uncertainty}` : ""}
                        </span>
                      </span>
                    </label>
                  ))}
                </div>
              </fieldset>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Are measurement and simulation conditions equivalent?" htmlFor="comparison-equivalent" hint="Percent difference is only shown when you select Yes.">
                  <Select id="comparison-equivalent" value={conditionsEquivalent} onChange={(event) => setConditionsEquivalent(event.target.value as typeof conditionsEquivalent)}>
                    <option value="unknown">Unknown</option>
                    <option value="yes">Yes — equivalent conditions</option>
                    <option value="partial">Partial — some differences</option>
                    <option value="no">No — different conditions</option>
                  </Select>
                </Field>
                <Field label="Condition notes and assumptions" htmlFor="comparison-notes" optional>
                  <Textarea id="comparison-notes" value={conditionNotes} onChange={(event) => setConditionNotes(event.target.value)} className="min-h-16" placeholder="e.g. Same 6 V supply; simulation ignores wheel friction and motor losses." />
                </Field>
              </div>
              <Button type="submit">
                <Plus className="h-4 w-4" aria-hidden />
                Create comparison
              </Button>
            </form>
          )}
        </CardContent>
      </Card>

      {comparisonHistory.length > 0 ? (
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Comparison history across iterations ({comparisonHistory.length})</CardTitle>
              <CardDescription>
                Oldest to newest. Earlier comparisons keep their own measurement and experiment
                snapshots, so changes in agreement can be reviewed without overwriting history.
              </CardDescription>
            </div>
          </CardHeader>
          <CardContent>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-line text-[10px] uppercase tracking-[0.08em] text-ink-faint">
                    <th className="py-1.5 pr-2 font-medium">Iteration</th>
                    <th className="py-1.5 pr-2 font-medium">Created</th>
                    <th className="py-1.5 pr-2 font-medium">Experiments</th>
                    <th className="py-1.5 pr-2 font-medium">Rows</th>
                    <th className="py-1.5 pr-2 font-medium">Conditions</th>
                    <th className="py-1.5 pr-2 font-medium">Mean |% difference|</th>
                    <th className="py-1.5 pr-2 font-medium">Flagged deviations</th>
                  </tr>
                </thead>
                <tbody>
                  {comparisonHistory.map((row) => (
                    <tr key={row.comparison.id} className="border-b border-line/60 align-top">
                      <td className="py-1.5 pr-2 font-mono text-ink">#{row.iteration}</td>
                      <td className="py-1.5 pr-2 text-ink-muted">{formatDateTime(row.comparison.createdAt)}</td>
                      <td className="py-1.5 pr-2 text-ink-muted">
                        {row.comparison.experiments.map((experiment) => experiment.experimentName).join(", ") || "—"}
                      </td>
                      <td className="py-1.5 pr-2 font-mono text-ink-muted">{row.measurementCount}</td>
                      <td className="py-1.5 pr-2 text-ink-muted">{row.comparison.conditionsEquivalent}</td>
                      <td className="py-1.5 pr-2 font-mono text-ink-muted">
                        {row.averageAbsPercent == null ? "—" : `${row.averageAbsPercent.toFixed(1)}%`}
                      </td>
                      <td className="py-1.5 pr-2">
                        <Badge tone={row.flagged > 0 ? "warn" : "ok"}>{row.flagged}</Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      ) : null}

      <div className="space-y-3">
        <h3 className="text-sm font-semibold text-ink">Recorded comparisons ({comparisons.length})</h3>
        {comparisons.length === 0 ? (
          <Alert tone="info">No comparisons yet. Create one above after saving an experiment and recording a measurement.</Alert>
        ) : (
          comparisons.map((comparison) => (
            <ComparisonCard key={comparison.id} project={project} comparison={comparison} onProjectChange={onProjectChange} onNotice={onNotice} />
          ))
        )}
      </div>

      <Card>
        <CardHeader>
          <div>
            <CardTitle>Design improvement proposals from comparisons</CardTitle>
            <CardDescription>Use discrepancy evidence to propose a change; nothing changes until you approve it.</CardDescription>
          </div>
        </CardHeader>
        <CardContent>
          <ProposalList
            project={project}
            proposals={proposals}
            onProjectChange={onProjectChange}
            onNotice={onNotice}
            emptyText="No comparison-based proposals yet."
          />
        </CardContent>
      </Card>
    </div>
  );
}
