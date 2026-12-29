"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  CircleAlert,
  CircleCheck,
  CircleHelp,
  CircleX,
  GitCompareArrows,
  RefreshCw,
  Wrench,
} from "lucide-react";
import type { ProjectComponent, ProjectSubsystem } from "@/types/engineering";
import type {
  CompatibilityStatus,
  ComponentAlternative,
  ProjectCompatibilityReport,
} from "@/types/compatibility";
import type { CatalogVerificationStatus } from "@/types/catalog";
import { assessCompatibility } from "@/lib/engineering/compatibility";
import { getCategoryLabel } from "@/lib/catalog/categories";
import { cn, formatDate } from "@/lib/utils/format";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button, buttonClasses } from "@/components/ui/button";
import { SectionLabel } from "@/components/ui/card";
import { Select } from "@/components/ui/form";
import {
  CatalogVerificationBadge,
  CompatibilityStatusBadge,
  COMPATIBILITY_DIMENSION_LABELS,
  COMPATIBILITY_STATUS_LABELS,
  CompatibilityStatusIcon,
} from "@/components/catalog/catalog-badges";
import { EngineProvenanceBadge, EvidenceLabelBadge } from "@/components/engineering/badges";
import { compatibilityEvidenceConfidence } from "@/lib/engineering/labels";
import { RelationshipMap } from "@/components/engineering/relationship-map";

const STATUS_ORDER: Record<CompatibilityStatus, number> = {
  incompatible: 0,
  "compatible-with-conditions": 1,
  unknown: 2,
  compatible: 3,
};

const ALTERNATIVE_KIND_LABELS: Record<ComponentAlternative["kind"], string> = {
  "replace-component": "Replace a component",
  "modify-power-system": "Modify the power system",
  "change-design": "Change the design",
  "information-needed": "Information needed",
};

function SpecEvidenceBadge({ verification }: { verification: CatalogVerificationStatus | "unknown" }) {
  const confidence = compatibilityEvidenceConfidence("compatible", verification);
  return (
    <span className="inline-flex flex-wrap items-center gap-1">
      {verification === "unknown" ? (
        <Badge tone="neutral">No catalog evidence</Badge>
      ) : (
        <CatalogVerificationBadge status={verification} />
      )}
      <EvidenceLabelBadge label={confidence} />
    </span>
  );
}

function StatusTile({
  status,
  count,
  active,
  onClick,
}: {
  status: CompatibilityStatus;
  count: number;
  active: boolean;
  onClick: () => void;
}) {
  const Icon =
    status === "compatible"
      ? CircleCheck
      : status === "compatible-with-conditions"
        ? CircleAlert
        : status === "incompatible"
          ? CircleX
          : CircleHelp;
  const tone =
    status === "compatible"
      ? "text-ok border-ok/30"
      : status === "compatible-with-conditions"
        ? "text-warn border-warn/30"
        : status === "incompatible"
          ? "text-danger border-danger/35"
          : "text-ink-muted border-line-strong";
  const helper =
    status === "compatible"
      ? "Verified specs and rules pass"
      : status === "compatible-with-conditions"
        ? "Works only with stated conditions"
        : status === "incompatible"
          ? "Known requirement conflict"
          : "Not enough data to decide";
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        "flex flex-col items-start gap-1 rounded-md border bg-surface-raised p-3 text-left transition-colors hover:border-line-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50",
        active ? "border-accent/60 ring-1 ring-accent/30" : tone.split(" ")[1],
      )}
    >
      <span className="flex w-full items-center justify-between gap-2">
        <span className={cn("inline-flex items-center gap-1.5 text-xs font-medium", tone.split(" ")[0])}>
          <Icon className="h-3.5 w-3.5" aria-hidden />
          {COMPATIBILITY_STATUS_LABELS[status]}
        </span>
        <span className="font-mono text-lg font-semibold text-ink">{count}</span>
      </span>
      <span className="text-[11px] leading-relaxed text-ink-faint">{helper}</span>
    </button>
  );
}

function AlternativeCard({
  alternative,
  issueTitle,
  applying,
  onApply,
}: {
  alternative: ComponentAlternative;
  issueTitle: string;
  applying: boolean;
  onApply: () => void;
}) {
  return (
    <article
      aria-label={`Suggested change: ${alternative.title}`}
      className={cn(
        "rounded-md border bg-surface-subtle p-3.5",
        alternative.actionable ? "border-line" : "border-dashed border-line",
      )}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge tone={alternative.actionable ? "accent" : "neutral"}>
              {ALTERNATIVE_KIND_LABELS[alternative.kind]}
            </Badge>
            <span className="font-mono text-[10px] text-ink-faint">For: {issueTitle}</span>
          </div>
          <h4 className="mt-1.5 text-sm font-semibold leading-snug text-ink">{alternative.title}</h4>
          <p className="mt-1 text-xs leading-relaxed text-ink-muted">{alternative.summary}</p>
        </div>
        {alternative.actionable ? (
          <Button size="sm" variant="outline" loading={applying} onClick={onApply} className="shrink-0">
            {applying ? null : <Wrench className="h-3.5 w-3.5" aria-hidden />}
            {applying ? "Applying…" : "Apply this change"}
          </Button>
        ) : (
          <Badge tone="outline" className="shrink-0">
            No automatic change
          </Badge>
        )}
      </div>

      {alternative.actionable && alternative.simulatedIssueStatus ? (
        <p className="mt-2 flex flex-wrap items-center gap-1.5 text-xs text-ink-muted">
          <span>Simulated result for this issue:</span>
          <CompatibilityStatusBadge status={alternative.simulatedIssueStatus} />
          {alternative.simulatedSummary ? (
            <span className="text-ink-faint">
              ({alternative.simulatedSummary.incompatible} incompatible,{" "}
              {alternative.simulatedSummary.conditional} with conditions,{" "}
              {alternative.simulatedSummary.unknown} unknown in the simulated project)
            </span>
          ) : null}
        </p>
      ) : null}

      <div className="mt-3 grid gap-3 text-xs md:grid-cols-2">
        {alternative.changes.length > 0 ? (
          <div>
            <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-ink-faint">What changes</p>
            <ul className="mt-1 space-y-1 leading-relaxed text-ink-muted">
              {alternative.changes.map((item) => (
                <li key={item}>• {item}</li>
              ))}
            </ul>
          </div>
        ) : null}
        {alternative.addedComponents.length > 0 ? (
          <div>
            <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-ink-faint">
              Additional components
            </p>
            <p className="mt-1 leading-relaxed text-ink-muted">
              {alternative.addedComponents.join(", ")}
            </p>
          </div>
        ) : null}
        <div>
          <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-ink-faint">
            What stays unchanged
          </p>
          <ul className="mt-1 space-y-1 leading-relaxed text-ink-muted">
            {alternative.remainsUnchanged.map((item) => (
              <li key={item}>• {item}</li>
            ))}
          </ul>
        </div>
        <div>
          <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-ink-faint">
            Cost implication
          </p>
          <p className="mt-1 leading-relaxed text-ink-muted">{alternative.costImplication}</p>
        </div>
        {alternative.informationNeeded.length > 0 ? (
          <div className="md:col-span-2">
            <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-warn">
              Information needed
            </p>
            <ul className="mt-1 space-y-1 leading-relaxed text-ink-muted">
              {alternative.informationNeeded.map((item) => (
                <li key={item}>• {item}</li>
              ))}
            </ul>
          </div>
        ) : null}
        {alternative.newConcerns.length > 0 ? (
          <div>
            <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-ink-faint">
              Remaining or new concerns
            </p>
            <ul className="mt-1 space-y-1 leading-relaxed text-ink-muted">
              {alternative.newConcerns.map((item) => (
                <li key={item}>• {item}</li>
              ))}
            </ul>
          </div>
        ) : null}
        {alternative.tradeoffs.length > 0 ? (
          <div>
            <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-ink-faint">
              Engineering trade-offs
            </p>
            <ul className="mt-1 space-y-1 leading-relaxed text-ink-muted">
              {alternative.tradeoffs.map((item) => (
                <li key={item}>• {item}</li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>

      {alternative.actionable ? (
        <p className="mt-3 border-t border-line pt-2 text-[11px] leading-relaxed text-ink-faint">
          Applying updates your component list, recalculates compatibility and feasibility, and saves
          the previous configuration in component history. Nothing changes until you click Apply.
        </p>
      ) : null}
    </article>
  );
}

export function CompatibilityPanel({
  report,
  components,
  subsystems,
  onApplyAlternative,
  applyingAlternativeId,
  onRerun,
  rerunning,
}: {
  report: ProjectCompatibilityReport | null;
  components: ProjectComponent[];
  subsystems: ProjectSubsystem[];
  onApplyAlternative: (alternativeId: string) => void;
  applyingAlternativeId: string | null;
  onRerun: () => void;
  rerunning: boolean;
}) {
  const [statusFilter, setStatusFilter] = useState<CompatibilityStatus | "all">("all");
  const [dimension, setDimension] = useState<string>("all");

  const assessment = useMemo(() => assessCompatibility(report), [report]);
  const results = useMemo(() => {
    if (!report) return [];
    return [...report.results].sort(
      (a, b) =>
        STATUS_ORDER[a.status] - STATUS_ORDER[b.status] ||
        a.dimension.localeCompare(b.dimension) ||
        a.title.localeCompare(b.title),
    );
  }, [report]);

  const filteredResults = useMemo(
    () =>
      results.filter((result) => {
        if (statusFilter !== "all" && result.status !== statusFilter) return false;
        if (dimension !== "all" && result.dimension !== dimension) return false;
        return true;
      }),
    [dimension, results, statusFilter],
  );

  const issueTitles = useMemo(
    () => new Map(results.map((result) => [result.id, result.title])),
    [results],
  );
  const subsystemsById = useMemo(
    () => new Map((subsystems ?? []).map((subsystem) => [subsystem.id, subsystem.name])),
    [subsystems],
  );
  const componentsById = useMemo(
    () => new Map(components.map((component) => [component.id, component])),
    [components],
  );
  const sortedAlternatives = useMemo(
    () =>
      [...(report?.alternatives ?? [])].sort(
        (a, b) =>
          Number(b.actionable) - Number(a.actionable) ||
          (issueTitles.get(a.issueResultId) ?? "").localeCompare(issueTitles.get(b.issueResultId) ?? ""),
      ),
    [issueTitles, report],
  );

  if (!report || report.results.length === 0) {
    return (
      <div className="space-y-4">
        <Alert tone="info" title="No compatibility checks have been run yet">
          Link your selected components to catalog records, then run the deterministic compatibility
          engine. It checks voltage, logic levels, power capacity, motor drivers, mechanical fit,
          interfaces, pins, I2C addresses, software, and supporting parts. Missing data is reported
          as unknown, never as compatible.
        </Alert>
        <Button onClick={onRerun} loading={rerunning}>
          {rerunning ? null : <RefreshCw className="h-4 w-4" aria-hidden />}
          {rerunning ? "Running checks…" : "Run compatibility checks"}
        </Button>
      </div>
    );
  }

  const statusCounts: Record<CompatibilityStatus, number> = {
    compatible: report.summary.compatible,
    "compatible-with-conditions": report.summary.conditional,
    incompatible: report.summary.incompatible,
    unknown: report.summary.unknown,
  };
  const hasActionable = sortedAlternatives.some((alternative) => alternative.actionable);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <CompatibilityStatusBadge
            status={
              report.summary.incompatible > 0
                ? "incompatible"
                : report.summary.conditional > 0
                  ? "compatible-with-conditions"
                  : report.summary.unknown > 0
                    ? "unknown"
                    : "compatible"
            }
          />
          <EngineProvenanceBadge />
          <span className="text-xs text-ink-faint">
            {report.summary.total} checks · generated {formatDate(report.generatedAt)} · catalog{" "}
            {report.catalogVersion}
          </span>
        </div>
        <Badge tone="outline">{results.length} result(s)</Badge>
      </div>

      <Alert
        tone={
          assessment.status === "conflict"
            ? "danger"
            : assessment.status === "pass"
              ? "ok"
              : assessment.status === "conditional"
                ? "warn"
                : "info"
        }
        title="Compatibility summary"
      >
        {assessment.summaryText} This assessment comes from structured catalog specifications and
        deterministic rules, not from AI.
      </Alert>

      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4" role="group" aria-label="Filter compatibility results by status">
        {(["incompatible", "compatible-with-conditions", "unknown", "compatible"] as const).map((status) => (
          <StatusTile
            key={status}
            status={status}
            count={statusCounts[status]}
            active={statusFilter === status}
            onClick={() => setStatusFilter((current) => (current === status ? "all" : status))}
          />
        ))}
      </div>

      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <label htmlFor="compat-dimension" className="text-xs font-medium text-ink-muted">
            Filter by dimension
          </label>
          <Select
            id="compat-dimension"
            className="mt-1 w-52"
            value={dimension}
            onChange={(event) => setDimension(event.target.value)}
          >
            <option value="all">All dimensions</option>
            {Object.entries(COMPATIBILITY_DIMENSION_LABELS).map(([id, label]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </Select>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {statusFilter !== "all" || dimension !== "all" ? (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                setStatusFilter("all");
                setDimension("all");
              }}
            >
              Clear filters
            </Button>
          ) : null}
        </div>
      </div>

      <div>
        <SectionLabel>
          Check results ({filteredResults.length} of {results.length})
        </SectionLabel>
        {filteredResults.length === 0 ? (
          <p className="mt-2 rounded-md border border-dashed border-line px-4 py-5 text-sm text-ink-muted">
            No compatibility results match this filter. Clear the filters to see every check.
          </p>
        ) : (
          <ul className="mt-2 space-y-2">
            {filteredResults.map((result) => {
              const relatedAlts = (report.alternatives ?? []).filter(
                (alternative) => alternative.issueResultId === result.id && alternative.actionable,
              );
              return (
                <li key={result.id}>
                  <details className="group rounded-md border border-line bg-surface">
                    <summary className="flex cursor-pointer list-none flex-wrap items-start gap-2.5 px-3.5 py-3">
                      <CompatibilityStatusIcon status={result.status} className="mt-0.5" />
                      <span className="min-w-0 flex-1">
                        <span className="flex flex-wrap items-center gap-1.5">
                          <span className="text-sm font-medium text-ink">{result.title}</span>
                          <CompatibilityStatusBadge status={result.status} />
                          <Badge tone="outline">{COMPATIBILITY_DIMENSION_LABELS[result.dimension]}</Badge>
                        </span>
                        <span className="mt-1 block text-xs leading-relaxed text-ink-muted">
                          {result.summary}
                        </span>
                        <span className="mt-1 block text-[11px] text-ink-faint">
                          {result.components.map((component) => component.name).join(" · ")}
                          {" · "}
                          <EvidenceLabelBadge
                            label={compatibilityEvidenceConfidence(result.status, result.evidenceStatus)}
                            detail={`Deterministic check from ${result.evidenceStatus.replace(/-/g, " ")} specification evidence.`}
                          />
                          {result.subsystemIds.length > 0
                            ? ` · Subsystems: ${result.subsystemIds
                                .map((id) => subsystemsById.get(id) ?? id)
                                .join(", ")}`
                            : ""}
                        </span>
                      </span>
                      {relatedAlts.length > 0 ? (
                        <span className="shrink-0 rounded-sm border border-accent/30 bg-accent/10 px-1.5 py-0.5 font-mono text-[10px] text-accent">
                          {relatedAlts.length} suggested change{relatedAlts.length === 1 ? "" : "s"}
                        </span>
                      ) : null}
                    </summary>
                    <div className="space-y-3 border-t border-line px-3.5 py-3 text-xs">
                      <div>
                        <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-ink-faint">
                          Why this result happened
                        </p>
                        <p className="mt-1 text-sm leading-relaxed text-ink-muted">{result.explanation}</p>
                      </div>

                      {result.relevantSpecs.length > 0 ? (
                        <div>
                          <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-ink-faint">
                            Relevant specifications
                          </p>
                          <ul className="mt-1.5 space-y-1.5">
                            {result.relevantSpecs.map((spec, index) => (
                              <li
                                key={`${spec.componentName}-${spec.label}-${index}`}
                                className="flex flex-wrap items-center gap-1.5 rounded border border-line bg-surface-subtle px-2.5 py-1.5"
                              >
                                <span className="font-medium text-ink">{spec.componentName}</span>
                                <span className="text-ink-faint">{spec.label}:</span>
                                <span className="font-mono text-ink">{spec.value}</span>
                                <SpecEvidenceBadge verification={spec.verification} />
                              </li>
                            ))}
                          </ul>
                        </div>
                      ) : null}

                      <div className="grid gap-3 sm:grid-cols-2">
                        <div>
                          <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-ink-faint">
                            Validation rule
                          </p>
                          <p className="mt-1 font-mono text-[11px] text-ink-muted">{result.ruleId}</p>
                          <p className="mt-1 flex flex-wrap items-center gap-1.5 leading-relaxed text-ink-faint">
                            Evidence quality: {result.evidenceStatus.replace(/-/g, " ")} · severity:{" "}
                            {result.severity}
                            <EvidenceLabelBadge
                              label={compatibilityEvidenceConfidence(result.status, result.evidenceStatus)}
                            />
                          </p>
                        </div>
                        <div>
                          <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-ink-faint">
                            Suggested next steps
                          </p>
                          <ul className="mt-1 space-y-1 leading-relaxed text-ink-muted">
                            {result.nextSteps.map((step) => (
                              <li key={step}>• {step}</li>
                            ))}
                          </ul>
                        </div>
                      </div>

                      {result.components.some((ref) => ref.catalogComponentId) ? (
                        <div className="flex flex-wrap gap-2 border-t border-line pt-2.5">
                          {result.components.map((ref) => {
                            const component = componentsById.get(ref.id);
                            return (
                              <span key={ref.id} className="inline-flex items-center gap-1.5 text-[11px] text-ink-faint">
                                {component ? `${component.name} (${getCategoryLabel(component.category)})` : ref.name}
                                {ref.catalogComponentId ? (
                                  <Link
                                    href={`/components/${ref.catalogComponentId}`}
                                    className="text-accent hover:text-accent-strong"
                                  >
                                    Inspect catalog part
                                  </Link>
                                ) : null}
                              </span>
                            );
                          })}
                        </div>
                      ) : null}
                    </div>
                  </details>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <div>
        <SectionLabel>Suggested changes</SectionLabel>
        {sortedAlternatives.length === 0 ? (
          <p className="mt-2 text-xs leading-relaxed text-ink-muted">
            No supported alternatives were generated. If results are unknown, collect the missing
            specifications first. FORGE does not invent parts or modifications without supporting
            data.
          </p>
        ) : (
          <div className="mt-2 space-y-3">
            {hasActionable ? (
              <p className="text-xs leading-relaxed text-ink-faint">
                These are simulated options from catalog data. Review each trade-off, then apply one
                explicitly if you want it. Information-only items explain what data is missing.
              </p>
            ) : null}
            {sortedAlternatives.map((alternative) => (
              <AlternativeCard
                key={alternative.id}
                alternative={alternative}
                issueTitle={issueTitles.get(alternative.issueResultId) ?? "Compatibility issue"}
                applying={applyingAlternativeId === alternative.id}
                onApply={() => onApplyAlternative(alternative.id)}
              />
            ))}
          </div>
        )}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-md border border-line bg-surface-subtle p-3.5">
          <SectionLabel>Missing specifications ({report.missingSpecifications.length})</SectionLabel>
          {report.missingSpecifications.length === 0 ? (
            <p className="mt-1.5 text-xs leading-relaxed text-ink-muted">
              Every selected part has the structured fields needed for its checks.
            </p>
          ) : (
            <ul className="mt-2 space-y-2">
              {report.missingSpecifications.map((item) => (
                <li key={item.componentId} className="text-xs leading-relaxed">
                  <span className="font-medium text-ink">{item.componentName}:</span>{" "}
                  <span className="text-ink-muted">{item.missing.join(", ")}</span>
                  <span className="mt-0.5 block text-[11px] text-ink-faint">{item.reason}</span>
                </li>
              ))}
            </ul>
          )}
          {report.missingRelationships.length > 0 ? (
            <div className="mt-3 border-t border-line pt-3">
              <SectionLabel>Missing relationships ({report.missingRelationships.length})</SectionLabel>
              <ul className="mt-2 space-y-2">
                {report.missingRelationships.map((item) => (
                  <li key={item.id} className="text-xs leading-relaxed text-ink-muted">
                    <span className="font-medium text-ink">
                      {item.componentName} needs a {item.expectedRole}:
                    </span>{" "}
                    {item.description}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>

        <div className="rounded-md border border-line bg-surface-subtle p-3.5">
          <SectionLabel>Supporting components</SectionLabel>
          {report.supportingComponents.length === 0 ? (
            <p className="mt-1.5 text-xs leading-relaxed text-ink-muted">
              No supporting parts are listed by the selected catalog records.
            </p>
          ) : (
            <ul className="mt-2 space-y-2">
              {report.supportingComponents.map((item) => (
                <li key={item.name} className="text-xs leading-relaxed">
                  <span className="inline-flex flex-wrap items-center gap-1.5">
                    <span className="font-medium text-ink">{item.name}</span>
                    <Badge tone={item.presentInProject ? "ok" : item.presentInAvailableMaterials ? "info" : "warn"}>
                      {item.presentInProject
                        ? "In project"
                        : item.presentInAvailableMaterials
                          ? "In available materials"
                          : "Not in project"}
                    </Badge>
                  </span>
                  <span className="mt-0.5 block text-ink-faint">
                    Needed by: {item.neededBy.join(", ")}
                  </span>
                  <span className="mt-0.5 block text-ink-faint">{item.note}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <div className="rounded-md border border-line bg-surface-subtle p-3.5">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <SectionLabel>Component relationship map</SectionLabel>
            <p className="mt-1 text-xs leading-relaxed text-ink-muted">
              Components are grouped by subsystem. Arrows show real deterministic power, control,
              drive, communication, charging, and mounting relationships; dashed nodes are not linked
              to catalog data.
            </p>
          </div>
        </div>
        <div className="mt-3">
          <RelationshipMap components={components} subsystems={subsystems} report={report} />
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-line bg-surface-subtle px-3.5 py-3">
        <p className="text-xs leading-relaxed text-ink-faint">
          Need to compare replacement options side by side? Open the comparison view and pick your
          project there.
        </p>
        <Link href="/components/compare" className={buttonClasses({ variant: "secondary", size: "sm" })}>
          <GitCompareArrows className="h-3.5 w-3.5" aria-hidden />
          Compare components
          <ArrowRight className="h-3.5 w-3.5" aria-hidden />
        </Link>
      </div>
    </div>
  );
}
