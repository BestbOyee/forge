"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Printer } from "lucide-react";
import type { EngineeringProject } from "@/types/project";
import type { ProjectReport } from "@/types/build";
import { buildProjectReport } from "@/lib/build/report";
import { formatMeasurementValue } from "@/lib/build/units";
import { getProjectRepository, ProjectStorageError } from "@/lib/storage/project-repository";
import { formatDate, formatUsd } from "@/lib/utils/format";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button, buttonClasses } from "@/components/ui/button";
import { formatDateTime } from "./shared-ui";

function ReportSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="report-section break-inside-avoid border-t border-line pt-4">
      <h2 className="text-base font-semibold tracking-tight text-ink">{title}</h2>
      <div className="mt-2 space-y-2 text-sm leading-relaxed text-ink-muted">{children}</div>
    </section>
  );
}

function EmptyLine({ children }: { children: React.ReactNode }) {
  return <p className="text-xs italic text-ink-faint">{children}</p>;
}

function BulletList({ items, empty = "None listed." }: { items: string[]; empty?: string }) {
  if (items.length === 0) return <EmptyLine>{empty}</EmptyLine>;
  return (
    <ul className="list-disc space-y-1 pl-5">
      {items.map((item, index) => (
        <li key={`${index}-${item}`}>{item}</li>
      ))}
    </ul>
  );
}

function ReportContent({ report, projectId }: { report: ProjectReport; projectId: string }) {
  const outcomeTone =
    report.summary.finalOutcomeStatus === "verified-by-student-tests"
      ? "border-ok/40 bg-ok-soft"
      : report.summary.finalOutcomeStatus === "tests-failed-or-needs-investigation"
        ? "border-danger/40 bg-danger-soft"
        : "border-warn/40 bg-warn-soft";
  const outcomeLabel: Record<ProjectReport["summary"]["finalOutcomeStatus"], string> = {
    "verified-by-student-tests": "Supported by student-recorded tests",
    "tests-failed-or-needs-investigation": "Verification incomplete — tests failed or need investigation",
    "not-yet-verified": "Not yet verified by physical evidence",
    "in-progress": "In progress",
  };

  return (
    <div className="report-print space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3 border-b border-line pb-4">
        <div>
          <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-accent">FORGE engineering project report</p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-ink">{report.project.title}</h1>
          <p className="mt-1 text-sm text-ink-muted">
            {report.project.discipline} · {report.project.experienceLevel} · Generated {formatDateTime(report.generatedAt)}
          </p>
        </div>
        <div className="flex flex-wrap gap-2 print:hidden">
          <Link href={`/projects/${projectId}`} className={buttonClasses({ variant: "secondary", size: "sm" })}>
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden />
            Back to project
          </Link>
          <Button size="sm" onClick={() => window.print()}>
            <Printer className="h-3.5 w-3.5" aria-hidden />
            Print / Save as PDF
          </Button>
        </div>
      </div>

      <p className="rounded-md border border-line bg-surface-subtle px-3 py-2 text-xs leading-relaxed text-ink-muted">{report.disclaimer}</p>

      <div className={`rounded-md border px-4 py-3.5 ${outcomeTone}`}>
        <div className="flex flex-wrap items-center gap-2">
          <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-ink-faint">Final outcome</p>
          <Badge tone={report.summary.finalOutcomeStatus === "verified-by-student-tests" ? "ok" : report.summary.finalOutcomeStatus === "tests-failed-or-needs-investigation" ? "danger" : "warn"}>
            {outcomeLabel[report.summary.finalOutcomeStatus]}
          </Badge>
        </div>
        <p className="mt-2 text-sm font-medium leading-relaxed text-ink">{report.summary.finalOutcomeStatement}</p>
        <p className="mt-1 text-xs text-ink-muted">
          Tests: {report.summary.testsPassed} passed of {report.summary.testsTotal} recorded · Open issues: {report.summary.openIssues} · Construction progress:{" "}
          {report.summary.progress.constructionProgressPercent == null ? "no plan" : `${report.summary.progress.constructionProgressPercent}%`} · Measurements recorded: {report.summary.progress.measurementsRecorded}
        </p>
      </div>

      <ReportSection title="1. Original project objective and requirements">
        <p><span className="font-medium text-ink">Idea:</span> {report.project.originalIdea}</p>
        <p><span className="font-medium text-ink">Objective:</span> {report.project.objective}</p>
        <p><span className="font-medium text-ink">Desired outcome:</span> {report.project.desiredOutcome}</p>
        {report.requirements ? (
          <>
            <p><span className="font-medium text-ink">Problem statement:</span> {report.requirements.problemStatement}</p>
            <div><p className="font-medium text-ink">Expected capabilities</p><BulletList items={report.requirements.expectedCapabilities} /></div>
            <div><p className="font-medium text-ink">Performance requirements</p><BulletList items={report.requirements.performanceRequirements} /></div>
            <div><p className="font-medium text-ink">Known constraints</p><BulletList items={report.requirements.knownConstraints} /></div>
            <div><p className="font-medium text-ink">Technical uncertainties</p><BulletList items={report.requirements.technicalUncertainties} /></div>
            <div>
              <p className="font-medium text-ink">Requirement items (source labels preserved)</p>
              {report.requirements.items.length === 0 ? <EmptyLine>No requirement items recorded.</EmptyLine> : (
                <ul className="list-disc space-y-1 pl-5">
                  {report.requirements.items.map((item) => (
                    <li key={item.id}>{item.text} <Badge tone="outline">{item.source}</Badge></li>
                  ))}
                </ul>
              )}
            </div>
            <div><p className="font-medium text-ink">Assumptions</p><BulletList items={report.requirements.assumptions} /></div>
            <div><p className="font-medium text-ink">Missing information</p><BulletList items={report.requirements.missingInformation} /></div>
          </>
        ) : (
          <EmptyLine>No engineering requirements analysis was saved for this project.</EmptyLine>
        )}
      </ReportSection>

      <ReportSection title="2. Engineering architecture and component selections">
        {report.architecture.subsystems.length === 0 ? <EmptyLine>No subsystems recorded.</EmptyLine> : (
          <div className="space-y-2">
            {report.architecture.subsystems.map((subsystem) => (
              <div key={subsystem.id} className="rounded-sm border border-line bg-surface-subtle px-3 py-2">
                <p className="font-medium text-ink">{subsystem.name}</p>
                <p className="text-xs text-ink-muted">{subsystem.function}</p>
                {subsystem.completionCriteria.length > 0 ? <p className="mt-1 text-xs text-ink-faint">Completion criteria: {subsystem.completionCriteria.join("; ")}</p> : null}
              </div>
            ))}
          </div>
        )}
        <div>
          <p className="font-medium text-ink">Selected components</p>
          {report.architecture.components.length === 0 ? <EmptyLine>No components listed.</EmptyLine> : (
            <ul className="list-disc space-y-1 pl-5">
              {report.architecture.components.map((component) => (
                <li key={component.id}>
                  {component.name} × {component.quantity} — {component.purpose}
                  {component.subsystemName ? ` (${component.subsystemName})` : ""} · cost {component.estimatedCost == null ? "unknown" : formatUsd(component.estimatedCost)} · verification: {component.verificationStatus}
                </li>
              ))}
            </ul>
          )}
        </div>
        <div>
          <p className="font-medium text-ink">Component inventory and installation status</p>
          {report.inventory.length === 0 ? <EmptyLine>No inventory records.</EmptyLine> : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[620px] border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-line text-[10px] uppercase tracking-[0.08em] text-ink-faint">
                    <th className="py-1.5 pr-2 font-medium">Component</th>
                    <th className="py-1.5 pr-2 font-medium">Required</th>
                    <th className="py-1.5 pr-2 font-medium">Acquired</th>
                    <th className="py-1.5 pr-2 font-medium">Installed</th>
                    <th className="py-1.5 pr-2 font-medium">Status</th>
                    <th className="py-1.5 pr-2 font-medium">Compatibility</th>
                  </tr>
                </thead>
                <tbody>
                  {report.inventory.map((item) => (
                    <tr key={item.id} className="border-b border-line/60">
                      <td className="py-1.5 pr-2 text-ink">{item.name}{item.model ? ` (${item.model})` : ""}</td>
                      <td className="py-1.5 pr-2">{item.quantityRequired}</td>
                      <td className="py-1.5 pr-2">{item.quantityAcquired}</td>
                      <td className="py-1.5 pr-2">{item.quantityInstalled}</td>
                      <td className="py-1.5 pr-2">{item.status}</td>
                      <td className="py-1.5 pr-2">{item.compatibilityStatus}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </ReportSection>

      <ReportSection title="3. Feasibility analysis (planning estimate)">
        {report.feasibility ? (
          <>
            <p><span className="font-medium text-ink">Overall assessment:</span> {report.feasibility.status} — {report.feasibility.summary}</p>
            <p>Known estimated cost {report.feasibility.totalEstimatedCost == null ? "unknown" : formatUsd(report.feasibility.totalEstimatedCost)} against budget {report.feasibility.budget == null ? "not provided" : formatUsd(report.feasibility.budget)} (budget status: {report.feasibility.budgetStatus ?? "unknown"}).</p>
            <p className="text-xs text-ink-faint">This is a deterministic planning estimate, not a physical validation or supplier quote.</p>
          </>
        ) : (
          <EmptyLine>No feasibility report saved.</EmptyLine>
        )}
      </ReportSection>

      <ReportSection title="4. Original predictions (simulation experiments)">
        {report.predictions.length === 0 ? <EmptyLine>No saved simulation predictions. Predictions are not claimed.</EmptyLine> : (
          <div className="space-y-3">
            {report.predictions.map((prediction) => (
              <div key={prediction.experimentId} className="rounded-sm border border-line bg-surface-subtle px-3 py-2.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  <p className="font-medium text-ink">{prediction.experimentName} — {prediction.simulationName} (model {prediction.modelVersion})</p>
                  {prediction.outdated ? <Badge tone="warn">Outdated — design changed</Badge> : null}
                </div>
                <p className="mt-0.5 text-xs text-ink-faint">Saved {formatDateTime(prediction.createdAt)} · Configuration: {prediction.configSummary || "not summarized"}</p>
                {prediction.outdated ? (
                  <p className="mt-1 text-xs text-warn">
                    Historical prediction: {prediction.invalidationReason ?? "The project design changed after this prediction was saved."}
                  </p>
                ) : null}
                <ul className="mt-1.5 list-disc space-y-0.5 pl-5 text-xs">
                  {prediction.outputs.map((output) => (
                    <li key={output.id}>{output.label}: {output.value == null ? "not available" : `${output.value} ${output.unit}`}</li>
                  ))}
                </ul>
                {prediction.assumptions.length > 0 ? <p className="mt-1 text-xs text-ink-faint">Assumptions: {prediction.assumptions.join("; ")}</p> : null}
                {prediction.limitations.length > 0 ? <p className="mt-0.5 text-xs text-ink-faint">Limitations: {prediction.limitations.join("; ")}</p> : null}
              </div>
            ))}
          </div>
        )}
      </ReportSection>

      <ReportSection title="5. Actual measurements and observations">
        {report.measurements.length === 0 ? <EmptyLine>No physical measurements recorded.</EmptyLine> : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-line text-[10px] uppercase tracking-[0.08em] text-ink-faint">
                  <th className="py-1.5 pr-2 font-medium">Measurement</th>
                  <th className="py-1.5 pr-2 font-medium">Value</th>
                  <th className="py-1.5 pr-2 font-medium">Type / mode</th>
                  <th className="py-1.5 pr-2 font-medium">Context</th>
                  <th className="py-1.5 pr-2 font-medium">Recorded</th>
                </tr>
              </thead>
              <tbody>
                {report.measurements.map((measurement) => (
                  <tr key={measurement.id} className="border-b border-line/60 align-top">
                    <td className="py-1.5 pr-2 text-ink">{measurement.name}</td>
                    <td className="py-1.5 pr-2 font-mono">{formatMeasurementValue(measurement.value, measurement.unit)}</td>
                    <td className="py-1.5 pr-2">{measurement.valueKind} · {measurement.mode}</td>
                    <td className="py-1.5 pr-2">
                      {[measurement.subsystemName, measurement.componentName, measurement.method, measurement.instrument, measurement.conditions, measurement.uncertainty, measurement.notes].filter(Boolean).join(" · ") || "—"}
                    </td>
                    <td className="py-1.5 pr-2">{formatDateTime(measurement.recordedAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="text-xs text-ink-faint">
          Actual measurements above are labelled by type: only values with type “measured” are physical readings; “calculated” and “estimated” values are not direct measurements.
        </p>
      </ReportSection>

      <ReportSection title="6. Simulation vs. reality comparisons">
        {report.comparisons.length === 0 ? <EmptyLine>No simulation comparisons recorded.</EmptyLine> : (
          <div className="space-y-3">
            {report.comparisons.map((comparison) => (
              <div key={comparison.id} className="rounded-sm border border-line bg-surface-subtle px-3 py-2.5">
                <p className="font-medium text-ink">
                  {comparison.experiments.map((experiment) => experiment.experimentName).join(" vs ")} · conditions equivalent: {comparison.conditionsEquivalent}
                </p>
                {comparison.conditionNotes ? <p className="mt-0.5 text-xs text-ink-muted">Condition notes: {comparison.conditionNotes}</p> : null}
                <div className="mt-1.5 overflow-x-auto">
                  <table className="w-full min-w-[640px] border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-line text-[10px] uppercase tracking-[0.08em] text-ink-faint">
                        <th className="py-1 pr-2 font-medium">Measurement</th>
                        <th className="py-1 pr-2 font-medium">Measured</th>
                        <th className="py-1 pr-2 font-medium">Predicted</th>
                        <th className="py-1 pr-2 font-medium">Difference</th>
                        <th className="py-1 pr-2 font-medium">% difference</th>
                        <th className="py-1 pr-2 font-medium">Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {comparison.comparisons.flatMap((experiment) =>
                        experiment.entries.map((entry) => (
                          <tr key={`${experiment.experimentId}-${entry.measurementId}`} className="border-b border-line/60 align-top">
                            <td className="py-1 pr-2">{entry.measurementName}</td>
                            <td className="py-1 pr-2 font-mono">{formatMeasurementValue(entry.measuredValue, entry.measuredUnit)}</td>
                            <td className="py-1 pr-2 font-mono">
                              {entry.predictedConvertedToMeasurementUnit != null
                                ? formatMeasurementValue(entry.predictedConvertedToMeasurementUnit, entry.measuredUnit)
                                : entry.predictedValue != null
                                  ? `${entry.predictedValue} ${entry.predictedUnit ?? ""}`
                                  : "No prediction"}
                            </td>
                            <td className="py-1 pr-2 font-mono">{entry.difference == null ? "—" : formatMeasurementValue(entry.difference, entry.differenceUnit ?? entry.measuredUnit)}</td>
                            <td className="py-1 pr-2 font-mono">{entry.percentDifference == null ? "Not meaningful" : `${entry.percentDifference.toFixed(1)}%`}</td>
                            <td className="py-1 pr-2">{entry.status}</td>
                          </tr>
                        )),
                      )}
                    </tbody>
                  </table>
                </div>
                {comparison.assumptions.length > 0 ? <p className="mt-1 text-xs text-ink-faint">Assumptions: {comparison.assumptions.join("; ")}</p> : null}
                {comparison.limitations.length > 0 ? <p className="mt-0.5 text-xs text-ink-faint">Limitations: {comparison.limitations.join("; ")}</p> : null}
                {comparison.cautionNotes.length > 0 ? <p className="mt-0.5 text-xs text-warn">Cautions: {comparison.cautionNotes.join("; ")}</p> : null}
              </div>
            ))}
          </div>
        )}
      </ReportSection>

      <ReportSection title="7. Physical tests and verified results">
        {report.physicalTests.length === 0 ? <EmptyLine>No physical tests recorded. Project outcomes are unverified.</EmptyLine> : (
          <div className="space-y-3">
            {report.physicalTests.map((test) => (
              <div key={test.id} className="rounded-sm border border-line bg-surface-subtle px-3 py-2.5">
                <p className="font-medium text-ink">{test.name}{test.iteration > 1 ? ` (iteration ${test.iteration})` : ""} — {test.statusLabel}</p>
                <p className="mt-0.5 text-xs"><span className="font-medium text-ink">Objective:</span> {test.objective}</p>
                {test.hypothesis ? <p className="mt-0.5 text-xs"><span className="font-medium text-ink">Hypothesis:</span> {test.hypothesis}</p> : null}
                {test.expectedResults ? <p className="mt-0.5 text-xs"><span className="font-medium text-ink">Expected:</span> {test.expectedResults}</p> : null}
                {test.actualResults ? <p className="mt-0.5 text-xs"><span className="font-medium text-ink">Actual:</span> {test.actualResults}</p> : null}
                {test.conclusions ? <p className="mt-0.5 text-xs"><span className="font-medium text-ink">Conclusions:</span> {test.conclusions}</p> : null}
                {test.nextSteps ? <p className="mt-0.5 text-xs"><span className="font-medium text-ink">Next steps:</span> {test.nextSteps}</p> : null}
                {test.resultStatus ? <p className="mt-0.5 text-xs">Recorded result: {test.resultStatus}{test.recordedAt ? ` (${formatDateTime(test.recordedAt)})` : ""}</p> : <p className="mt-0.5 text-xs italic text-ink-faint">No result recorded yet.</p>}
              </div>
            ))}
          </div>
        )}
        <p className="text-xs text-ink-faint">Passed tests are student-recorded results. They are not an independent certification or engineering validation.</p>
      </ReportSection>

      <ReportSection title="8. Failed tests and troubleshooting">
        {report.issues.length === 0 ? <EmptyLine>No engineering issues reported.</EmptyLine> : (
          <div className="space-y-3">
            {report.issues.map((issue) => (
              <div key={issue.id} className="rounded-sm border border-line bg-surface-subtle px-3 py-2.5">
                <p className="font-medium text-ink">{issue.title} — {issue.severity} severity, {issue.status}</p>
                <p className="mt-0.5 text-xs">{issue.description}</p>
                {issue.evidence ? <p className="mt-0.5 text-xs">Evidence: {issue.evidence}</p> : null}
                {issue.attempts.length > 0 ? (
                  <ol className="mt-1 list-decimal space-y-0.5 pl-5 text-xs">
                    {issue.attempts.map((attempt) => (
                      <li key={attempt.id}>{formatDateTime(attempt.at)}: {attempt.text}{attempt.outcome ? ` → ${attempt.outcome}` : ""}</li>
                    ))}
                  </ol>
                ) : <p className="mt-0.5 text-xs italic text-ink-faint">No troubleshooting attempts recorded.</p>}
                {issue.resolution ? <p className="mt-0.5 text-xs text-ok">Resolution: {issue.resolution}</p> : null}
              </div>
            ))}
          </div>
        )}
        <div>
          <p className="font-medium text-ink">Proposals and design revisions</p>
          {report.proposals.length === 0 && report.revisions.length === 0 && report.projectChanges.length === 0 ? <EmptyLine>No proposals or design revisions recorded.</EmptyLine> : (
            <ul className="list-disc space-y-1 pl-5 text-xs">
              {report.proposals.map((proposal) => (
                <li key={proposal.id}>Proposal ({proposal.status}): {proposal.title} — {proposal.proposedChangeDescription}. Expected benefit: {proposal.expectedBenefit}. Trade-offs: {proposal.tradeOffs.join("; ")}</li>
              ))}
              {report.revisions.map((revision) => (
                <li key={revision.id}>Revision {revision.blueprintRevision ?? "—"} ({revision.kind}): {revision.title} — {revision.summary} {revision.snapshotNote}</li>
              ))}
              {report.projectChanges.map((change) => (
                <li key={change.id}>Approved change ({change.kind}): {change.title} — {change.summary}</li>
              ))}
            </ul>
          )}
        </div>
      </ReportSection>

      <ReportSection title="9. Construction stages, build logs, and history">
        {report.constructionStages.length === 0 ? <EmptyLine>No construction stages generated yet.</EmptyLine> : (
          <div className="space-y-1.5">
            {report.constructionStages.map((stage) => (
              <p key={stage.id} className="text-xs">
                <span className="font-medium text-ink">Stage {stage.order + 1}: {stage.title}</span> — {stage.status.replace(/-/g, " ")}, {stage.completedTasks}/{stage.totalTasks} tasks. {stage.objective}
              </p>
            ))}
          </div>
        )}
        <div>
          <p className="font-medium text-ink">Build logs ({report.buildLogs.length})</p>
          {report.buildLogs.length === 0 ? <EmptyLine>No build log entries recorded.</EmptyLine> : (
            <ul className="list-disc space-y-1 pl-5 text-xs">
              {report.buildLogs.map((entry) => (
                <li key={entry.id}>
                  {formatDateTime(entry.occurredAt)}: {entry.workPerformed}
                  {entry.taskTitle ? ` [${entry.taskTitle}]` : ""}
                  {entry.observations ? ` — Observations: ${entry.observations}` : ""}
                  {entry.unexpectedProblems ? ` — Problems: ${entry.unexpectedProblems}` : ""}
                  {entry.attachments.length > 0 ? ` (${entry.attachments.length} image${entry.attachments.length === 1 ? "" : "s"} attached in FORGE)` : ""}
                </li>
              ))}
            </ul>
          )}
        </div>
        <div>
          <p className="font-medium text-ink">Recent project history ({report.history.length} events)</p>
          {report.history.length === 0 ? <EmptyLine>No history events.</EmptyLine> : (
            <ul className="list-disc space-y-1 pl-5 text-xs">
              {report.history.slice(0, 40).map((event) => (
                <li key={event.id}>{formatDateTime(event.at)} — {event.kind.replace(/-/g, " ")}: {event.title}</li>
              ))}
            </ul>
          )}
        </div>
      </ReportSection>

      <ReportSection title="10. Unresolved issues and limitations">
        <div>
          <p className="font-medium text-ink">Unresolved issues ({report.unresolvedIssues.length})</p>
          <BulletList items={report.unresolvedIssues} empty="No unresolved issues recorded from tasks, tests, issues, proposals, or missing components." />
        </div>
        <div>
          <p className="font-medium text-ink">Estimates, unverified items, and assumptions ({report.estimates.length})</p>
          {report.estimates.length === 0 ? <EmptyLine>No estimates or unverified items flagged.</EmptyLine> : (
            <ul className="list-disc space-y-1 pl-5 text-xs">
              {report.estimates.map((item, index) => (
                <li key={`${item.label}-${index}`}><span className="font-medium text-ink">{item.label}:</span> {item.value}</li>
              ))}
            </ul>
          )}
        </div>
        <div className="rounded-md border border-line bg-surface-subtle px-3 py-2 text-xs">
          <p className="font-medium text-ink">Report classification key</p>
          <p className="mt-1">Original predictions: Section 4 (saved simulation outputs; not physical measurements).</p>
          <p>Actual measurements: Section 5 (type “measured”; calculated and estimated values are flagged).</p>
          <p>Verified results: Section 7 (student-recorded physical tests; not independent certification).</p>
          <p>Estimates and unresolved issues: Section 10 and the final outcome statement.</p>
        </div>
      </ReportSection>

      <p className="border-t border-line pt-3 text-[11px] text-ink-faint">
        Report generated {formatDate(report.generatedAt)} from project records stored in this browser. Date of source data: project created {formatDate(report.project.createdAt)}, last updated {formatDate(report.project.updatedAt)}.
      </p>
    </div>
  );
}

export function ProjectReportView({ projectId }: { projectId: string }) {
  const [project, setProject] = useState<EngineeringProject | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const loaded = await getProjectRepository().get(projectId);
        if (!active) return;
        if (!loaded) {
          setError("Project not found. It may have been deleted from this browser.");
          return;
        }
        setProject(loaded);
      } catch (caught) {
        if (!active) return;
        setError(caught instanceof ProjectStorageError ? caught.message : "FORGE could not load this project from browser storage.");
      }
    })();
    return () => {
      active = false;
    };
  }, [projectId]);

  if (error) {
    return (
      <div className="space-y-3">
        <Alert tone="danger" role="alert">{error}</Alert>
        <Link href="/projects" className={buttonClasses({ variant: "secondary", size: "sm" })}>
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden />
          Back to projects
        </Link>
      </div>
    );
  }
  if (!project) {
    return <p className="text-sm text-ink-muted">Loading project report…</p>;
  }
  const report = buildProjectReport(project);
  return <ReportContent report={report} projectId={projectId} />;
}
