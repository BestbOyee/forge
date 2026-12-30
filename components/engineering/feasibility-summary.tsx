import type { ReactNode } from "react";
import {
  BookOpen,
  CircleCheck,
  CircleExclamationPoint,
  Clock,
  Info,
  Layers,
  ListChecks,
  ShieldExclamationPoint,
  Wallet,
  Wrench,
} from "lucide-react";
import type { FeasibilityReport, OverallStatus, ProjectComponent } from "@/types/engineering";
import { getCatalogComponent } from "@/lib/catalog/data";
import { componentPriceConfidence } from "@/lib/engineering/labels";
import { Alert, type AlertTone } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import {
  BudgetStatusBadge,
  EngineProvenanceBadge,
  EvidenceLabelBadge,
  EvidenceLegend,
  OverallStatusBadge,
  ResourceStatusBadge,
  SkillStatusBadge,
  TechnicalStatusBadge,
  TimeStatusBadge,
  UnresolvedSeverityBadge,
} from "@/components/engineering/badges";
import { FeasibilityChart } from "@/components/engineering/feasibility-chart";
import {
  BUILD_PHASE_LABELS,
  OVERALL_STATUS_LABELS,
  UNRESOLVED_CATEGORY_LABELS,
} from "@/lib/engineering/labels";
import { formatDate, formatHours, formatUsd } from "@/lib/utils/format";

const OVERALL_TONE: Record<OverallStatus, AlertTone> = {
  feasible: "ok",
  "feasible-with-caveats": "warn",
  "not-feasible": "danger",
  unknown: "info",
};

function AssessTile({
  icon: Icon,
  title,
  badge,
  summary,
  children,
}: {
  icon: typeof Wallet;
  title: string;
  badge: ReactNode;
  summary: string;
  children?: ReactNode;
}) {
  return (
    <div className="min-w-0 bg-surface p-4 sm:p-4.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="flex h-6 w-6 items-center justify-center rounded-[4px] border border-line bg-surface-raised">
            <Icon className="h-3.5 w-3.5 text-ink-muted" aria-hidden />
          </span>
          <h3 className="text-[13px] font-semibold text-ink">{title}</h3>
        </div>
        {badge}
      </div>
      <p className="mt-2 text-xs leading-relaxed text-ink-muted">{summary}</p>
      {children ? <div className="mt-3 border-t border-line pt-3">{children}</div> : null}
    </div>
  );
}

function DataRow({
  label,
  value,
  tone,
}: {
  label: string;
  value: ReactNode;
  tone?: "ok" | "warn" | "danger";
}) {
  return (
    <div className="flex items-baseline justify-between gap-3 border-b border-line/50 py-1 text-xs last:border-b-0">
      <span className="text-ink-faint">{label}</span>
      <span
        className={
          tone === "danger"
            ? "font-mono text-danger"
            : tone === "warn"
              ? "font-mono text-warn"
              : tone === "ok"
                ? "font-mono text-ok"
                : "font-mono text-ink"
        }
      >
        {value}
      </span>
    </div>
  );
}

function MissingList({ label, items }: { label: string; items: string[] }) {
  if (items.length === 0) return null;
  return (
    <div className="mt-1.5">
      <p className="font-mono text-[11px] tracking-[0.01em] text-warn">{label}</p>
      <ul className="mt-1 space-y-1">
        {items.map((item) => (
          <li key={item} className="text-sm leading-relaxed text-ink">
            {item}
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * Renders a deterministic feasibility report:
 * budget, resources, skills, time, technical status, risks, recommendations, and
 * unresolved requirements. Clearly separated from AI-generated blueprint data.
 */
export function FeasibilitySummary({
  report,
  components,
}: {
  report: FeasibilityReport;
  components: ProjectComponent[];
}) {
  const budget = report.budgetAssessment;
  const time = report.timeAssessment;
  const resources = report.resourceAssessment;
  const technical = report.technicalAssessment;
  const budgetAnalysis = report.budgetAnalysis;
  const resourceAnalysis = report.resourceAnalysis;
  const skillAssessment = report.skillAssessment;
  const timeAnalysis = report.timeAnalysis;
  const classifiedMissing = resourceAnalysis?.classifiedMissing ?? [];
  const blockingMissing = classifiedMissing.filter((item) => item.priority === "blocking");
  const substitutableMissing = classifiedMissing.filter((item) => item.priority === "substitutable");
  const pricedComponents = components.filter((component) => component.estimatedCost != null);
  const sourcedPriceTotal = components.reduce((sum, component) => {
    if (component.estimatedCost == null) return sum;
    const catalog = getCatalogComponent(component.catalogComponentId);
    return componentPriceConfidence(component, catalog) === "verified"
      ? sum + component.estimatedCost * Math.max(1, component.quantity)
      : sum;
  }, 0);
  const unsourcedPriceTotal = Math.max(0, budget.knownEstimatedCost - sourcedPriceTotal);
  const technicalEvidence =
    technical.status === "verified"
      ? "verified"
      : technical.status === "partially-verified"
        ? "estimated"
        : "unknown";

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <EngineProvenanceBadge />
          <OverallStatusBadge status={report.overallAssessment.status} />
          <EvidenceLabelBadge
            label="estimated"
            detail="Planning calculation from saved project data; not a physical validation or supplier quote."
          />
        </div>
        <p className="font-mono text-[11px] tracking-[0.01em] text-ink-faint">
          Checked {formatDate(report.generatedAt)}
        </p>
      </div>

      <Alert
        tone={OVERALL_TONE[report.overallAssessment.status]}
        title={OVERALL_STATUS_LABELS[report.overallAssessment.status]}
      >
        {report.overallAssessment.summary}
      </Alert>

      <div className="grid gap-px overflow-hidden rounded-md border border-line bg-line md:grid-cols-2">
        <AssessTile
          icon={Wallet}
          title="Budget"
          badge={
            <span className="flex flex-wrap items-center gap-1.5">
              <BudgetStatusBadge status={budget.status} />
              <EvidenceLabelBadge label={budget.knownEstimatedCost > 0 ? "estimated" : "unknown"} />
            </span>
          }
          summary={budget.summary}
        >
          <DataRow
            label="Available budget"
            value={budget.availableBudget != null ? formatUsd(budget.availableBudget) : "Not provided"}
          />
          <DataRow label="Known estimated cost (Estimated)" value={formatUsd(budget.knownEstimatedCost)} />
          {pricedComponents.length > 0 ? (
            <>
              <DataRow
                label="Sourced catalog prices (Verified)"
                value={formatUsd(sourcedPriceTotal)}
                tone={sourcedPriceTotal > 0 ? "ok" : undefined}
              />
              <DataRow
                label="AI / unsourced estimates (Estimated)"
                value={formatUsd(unsourcedPriceTotal)}
              />
            </>
          ) : null}
          {budgetAnalysis ? (
            <DataRow
              label="Potentially unnecessary items"
              value={budgetAnalysis.potentiallyUnnecessary.length}
              tone={budgetAnalysis.potentiallyUnnecessary.length > 0 ? "warn" : undefined}
            />
          ) : null}
          {budget.remainingBudget != null ? (
            <DataRow
              label={budget.status === "over-budget" ? "Budget balance" : "Remaining budget"}
              value={formatUsd(budget.remainingBudget)}
              tone={budget.status === "over-budget" ? "danger" : "ok"}
            />
          ) : null}
          {budget.overrunAmount > 0 ? (
            <DataRow label="Overrun" value={formatUsd(budget.overrunAmount)} tone="danger" />
          ) : null}
          {budget.unknownCostComponents.length > 0 ? (
            <DataRow
              label="Components without price"
              value={budget.unknownCostComponents.join(", ")}
              tone="warn"
            />
          ) : null}
          {budget.knownEstimatedCost > 0 ? (
            <p className="mt-2 flex items-start gap-1.5 text-[11px] leading-relaxed text-ink-faint">
              <Info className="mt-0.5 h-3 w-3 shrink-0" aria-hidden />
              {sourcedPriceTotal > 0
                ? "Sourced catalog prices are reference prices with recorded sources, not live quotes. AI cost estimates are not verified. "
                : "All known prices are AI estimates without a supplier source. "}
              Totals exclude unpriced parts and are never treated as confirmed purchase costs.
            </p>
          ) : null}
          {budgetAnalysis && budgetAnalysis.potentiallyUnnecessary.length > 0 ? (
            <div className="mt-2 border-t border-line pt-2">
              <p className="font-mono text-[11px] tracking-[0.01em] text-ink-faint">
                Possibly unnecessary spending
              </p>
              <ul className="mt-1 space-y-1">
                {budgetAnalysis.potentiallyUnnecessary.map((item) => (
                  <li key={item.name} className="text-xs leading-relaxed text-ink-muted">
                    <span className="font-medium text-ink">{item.name}</span>
                    {item.lineTotal != null ? ` (${formatUsd(item.lineTotal)})` : ""} — {item.reason}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </AssessTile>

        <AssessTile
          icon={Wrench}
          title="Tools, materials, and software"
          badge={<ResourceStatusBadge status={resources.status} />}
          summary={resources.summary}
        >
          {resources.missingTools.length +
            resources.missingMaterials.length +
            (resourceAnalysis?.missingSoftware.length ?? 0) ===
            0 &&
          resources.requiredTools.length +
            resources.requiredMaterials.length +
            (resourceAnalysis?.requiredSoftware.length ?? 0) >
            0 ? (
            <p className="text-xs text-ok">All listed requirements matched your available items.</p>
          ) : null}
          <MissingList label="Missing tools" items={resources.missingTools} />
          <MissingList label="Missing materials" items={resources.missingMaterials} />
          <MissingList
            label="Missing software"
            items={resourceAnalysis?.missingSoftware ?? []}
          />
          {resources.requiredTools.length +
            resources.requiredMaterials.length +
            (resourceAnalysis?.requiredSoftware.length ?? 0) ===
          0 ? (
            <p className="text-xs text-ink-faint">
              No required tools, materials, or software are listed in the blueprint.
            </p>
          ) : null}
        </AssessTile>

        <AssessTile
          icon={Clock}
          title="Time"
          badge={
            <span className="flex flex-wrap items-center gap-1.5">
              <TimeStatusBadge status={time.status} />
              <EvidenceLabelBadge label={time.estimatedHours != null ? "estimated" : "unknown"} />
            </span>
          }
          summary={time.summary}
        >
          <DataRow
            label="Available time"
            value={time.availableHours != null ? formatHours(time.availableHours) : "Not provided"}
          />
          <DataRow
            label="Estimated build time"
            value={time.estimatedHours != null ? formatHours(time.estimatedHours) : "Not estimated"}
          />
          {time.marginHours != null ? (
            <DataRow
              label="Time margin"
              value={formatHours(time.marginHours)}
              tone={time.marginHours < 0 ? "danger" : time.marginHours >= 2 ? "ok" : "warn"}
            />
          ) : null}
          {time.stagesWithoutEstimates > 0 ? (
            <DataRow label="Stages without estimate" value={time.stagesWithoutEstimates} tone="warn" />
          ) : null}
        </AssessTile>

        <AssessTile
          icon={Layers}
          title="Technical design"
          badge={
            <span className="flex flex-wrap items-center gap-1.5">
              <TechnicalStatusBadge status={technical.status} />
              <EvidenceLabelBadge
                label={technicalEvidence}
                detail="Based on linked catalog specifications; unlinked or unsourced details remain unknown."
              />
            </span>
          }
          summary={technical.summary}
        >
          <DataRow
            label="Components with verified source status"
            value={`${technical.verifiedComponents} of ${technical.totalComponents}`}
          />
          <DataRow
            label="Compatibility checks needed"
            value={technical.componentsWithCompatibilityChecks}
            tone={technical.componentsWithCompatibilityChecks > 0 ? "warn" : undefined}
          />
          {technical.notes.length > 0 ? (
            <ul className="mt-2 space-y-1">
              {technical.notes.map((note) => (
                <li key={note} className="text-xs leading-relaxed text-ink-muted">
                  {note}
                </li>
              ))}
            </ul>
          ) : null}
        </AssessTile>
      </div>

      {classifiedMissing.length > 0 ? (
        <section aria-label="Missing resource guidance" className="rounded-md border border-line bg-surface-subtle p-4">
          <div className="flex items-center gap-2">
            <Wrench className="h-4 w-4 text-ink-faint" aria-hidden />
            <h3 className="text-sm font-semibold text-ink">Missing resources: what blocks progress</h3>
          </div>
          <div className="mt-3 grid gap-3 md:grid-cols-2">
            <div className="rounded border border-danger/25 bg-danger-soft/30 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-semibold text-ink">Blocking</p>
                <Badge tone={blockingMissing.length > 0 ? "danger" : "neutral"}>
                  {blockingMissing.length}
                </Badge>
              </div>
              <p className="mt-1 text-[11px] leading-relaxed text-ink-faint">
                You need access to these before the related build step.
              </p>
              {blockingMissing.length > 0 ? (
                <ul className="mt-2 space-y-2">
                  {blockingMissing.map((item) => (
                    <li key={`${item.kind}-${item.name}`} className="text-xs leading-relaxed">
                      <span className="font-medium text-ink">{item.name}</span>
                      <span className="text-ink-faint"> · {item.kind}</span>
                      <span className="mt-0.5 block text-ink-muted">{item.note}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-2 text-xs text-ink-faint">No blocking items in the current list.</p>
              )}
            </div>
            <div className="rounded border border-info/25 bg-info-soft/30 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-semibold text-ink">Substitutable or borrowable</p>
                <Badge tone={substitutableMissing.length > 0 ? "info" : "neutral"}>
                  {substitutableMissing.length}
                </Badge>
              </div>
              <p className="mt-1 text-[11px] leading-relaxed text-ink-faint">
                You may be able to borrow these or use an alternative approach.
              </p>
              {substitutableMissing.length > 0 ? (
                <ul className="mt-2 space-y-2">
                  {substitutableMissing.map((item) => (
                    <li key={`${item.kind}-${item.name}`} className="text-xs leading-relaxed">
                      <span className="font-medium text-ink">{item.name}</span>
                      <span className="text-ink-faint"> · {item.kind}</span>
                      <span className="mt-0.5 block text-ink-muted">{item.note}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-2 text-xs text-ink-faint">No substitutable items in the current list.</p>
              )}
            </div>
          </div>
        </section>
      ) : null}

      {skillAssessment ? (
        <section
          aria-labelledby="skills-heading"
          className="rounded-md border border-line bg-surface-subtle p-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <BookOpen className="h-4 w-4 text-ink-faint" aria-hidden />
              <h3 id="skills-heading" className="text-sm font-semibold text-ink">
                Skills and learning path
              </h3>
            </div>
            <SkillStatusBadge status={skillAssessment.status} />
          </div>
          <p className="mt-2 text-xs leading-relaxed text-ink-muted">{skillAssessment.summary}</p>
          <p className="mt-1.5 text-xs leading-relaxed text-ink">{skillAssessment.guidance}</p>

          <div className="mt-3 grid gap-3 border-t border-line pt-3 md:grid-cols-2">
            <div>
              <p className="font-mono text-[11px] tracking-[0.01em] text-ok">
                Skills you already have
              </p>
              {skillAssessment.possessedSkills.length > 0 ? (
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {skillAssessment.possessedSkills.map((skill) => (
                    <Badge key={skill} tone="neutral">
                      {skill}
                    </Badge>
                  ))}
                </div>
              ) : (
                <p className="mt-1 text-xs text-ink-faint">No prior experience was provided.</p>
              )}
              {skillAssessment.prerequisites.length > 0 ? (
                <>
                  <p className="mt-3 font-mono text-[11px] tracking-[0.01em] text-ink-faint">
                    Prerequisite knowledge
                  </p>
                  <ul className="mt-1 space-y-1">
                    {skillAssessment.prerequisites.map((item) => (
                      <li key={item} className="text-xs leading-relaxed text-ink-muted">
                        {item}
                      </li>
                    ))}
                  </ul>
                </>
              ) : null}
            </div>

            <div>
              <p className="font-mono text-[11px] tracking-[0.01em] text-info">
                Skills to learn
              </p>
              {skillAssessment.skillsToLearn.length > 0 ? (
                <ul className="mt-1.5 space-y-1">
                  {skillAssessment.skillsToLearn.map((skill) => (
                    <li key={skill} className="flex gap-2 text-xs leading-relaxed text-ink">
                      <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-info" aria-hidden />
                      <span>{skill}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-1 text-xs text-ink-faint">No new skills are required.</p>
              )}
              {skillAssessment.difficultConcepts.length > 0 ? (
                <>
                  <p className="mt-3 font-mono text-[11px] tracking-[0.01em] text-warn">
                    Concepts that may need extra practice
                  </p>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {skillAssessment.difficultConcepts.map((concept) => (
                      <Badge key={concept} tone="warn">
                        {concept}
                      </Badge>
                    ))}
                  </div>
                </>
              ) : null}
            </div>
          </div>

          {skillAssessment.learningSequence.length > 0 ? (
            <div className="mt-3 border-t border-line pt-3">
              <p className="mb-2 flex items-center gap-1.5 font-mono text-[11px] tracking-[0.01em] text-ink-faint">
                <ListChecks className="h-3.5 w-3.5" aria-hidden />
                Suggested learning sequence
              </p>
              <ol className="space-y-1.5">
                {skillAssessment.learningSequence.map((step) => (
                  <li
                    key={step.id}
                    className="flex items-start gap-2.5 rounded border border-line bg-surface px-2.5 py-2 text-xs"
                  >
                    <span className="mt-0.5 font-mono text-accent">{String(step.order).padStart(2, "0")}</span>
                    <span className="min-w-0">
                      <span className="font-medium text-ink">{step.skill}</span>
                      <span className="block leading-relaxed text-ink-faint">{step.whyNeeded}</span>
                    </span>
                  </li>
                ))}
              </ol>
            </div>
          ) : null}
        </section>
      ) : null}

      {timeAnalysis && timeAnalysis.phases.length > 0 ? (
        <section
          aria-labelledby="time-phases-heading"
          className="rounded-md border border-line bg-surface-subtle p-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Clock className="h-4 w-4 text-ink-faint" aria-hidden />
              <h3 id="time-phases-heading" className="text-sm font-semibold text-ink">
                Where the time goes
              </h3>
            </div>
            <span className="flex flex-wrap items-center gap-1.5">
              <Badge tone="neutral">All values are estimates</Badge>
              <EvidenceLabelBadge label="assumed" detail="Build duration inputs come from the AI blueprint." />
            </span>
          </div>
          <ul className="mt-3 space-y-2">
            {timeAnalysis.phases.map((phase) => (
              <li key={phase.phase}>
                <div className="flex items-baseline justify-between gap-3 text-xs">
                  <span className="font-medium text-ink">{BUILD_PHASE_LABELS[phase.phase]}</span>
                  <span className="font-mono text-ink-muted">
                    {phase.estimatedHours != null ? formatHours(phase.estimatedHours) : "Not estimated"}
                  </span>
                </div>
                <p className="mt-0.5 text-[11px] leading-relaxed text-ink-faint">
                  {phase.stages.join(", ")}
                </p>
              </li>
            ))}
          </ul>
          {timeAnalysis.stagesWithoutEstimates.length > 0 ? (
            <p className="mt-3 rounded border border-warn/25 bg-warn-soft/40 px-2.5 py-2 text-[11px] leading-relaxed text-warn">
              No time estimate for: {timeAnalysis.stagesWithoutEstimates.join(", ")}.
            </p>
          ) : null}
          <p className="mt-2 text-[11px] leading-relaxed text-ink-faint">{timeAnalysis.note}</p>
        </section>
      ) : null}

      <FeasibilityChart components={components} />

      <div className="grid gap-4 lg:grid-cols-2">
        <div>
          <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold text-ink">
            <ShieldExclamationPoint className="h-4 w-4 text-warn" aria-hidden />
            Unresolved requirements
            <span className="font-mono text-[11px] font-normal text-ink-faint">
              {report.unresolvedRequirements.length}
            </span>
          </h3>
          {report.unresolvedRequirements.length === 0 ? (
            <p className="rounded-md border border-line bg-surface-subtle p-3 text-xs text-ink-muted">
              Nothing is left unresolved in the data you provided.
            </p>
          ) : (
            <ul className="space-y-1.5">
              {report.unresolvedRequirements.map((item) => (
                <li
                  key={item.id}
                  className="flex flex-wrap items-start gap-2 rounded-md border border-line bg-surface-subtle px-3 py-2"
                >
                  <UnresolvedSeverityBadge severity={item.severity} />
                  <span className="font-mono text-[11px] tracking-[0.01em] text-ink-faint">
                    {UNRESOLVED_CATEGORY_LABELS[item.category] ?? item.category}
                  </span>
                  <p className="w-full text-xs leading-relaxed text-ink-muted sm:w-auto sm:flex-1">
                    {item.description}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="space-y-4">
          <div>
            <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold text-ink">
              <CircleExclamationPoint className="h-4 w-4 text-danger" aria-hidden />
              Risks to watch
              <span className="font-mono text-[11px] font-normal text-ink-faint">
                {report.identifiedRisks.length}
              </span>
            </h3>
            {report.identifiedRisks.length === 0 ? (
              <p className="rounded-md border border-line bg-surface-subtle p-3 text-xs text-ink-muted">
                No risks were flagged from the provided data.
              </p>
            ) : (
              <ul className="space-y-1.5">
                {report.identifiedRisks.map((risk) => (
                  <li key={risk} className="flex gap-2 text-xs leading-relaxed text-ink-muted">
                    <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-danger" aria-hidden />
                    <span>{risk}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div>
            <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold text-ink">
              <CircleCheck className="h-4 w-4 text-ok" aria-hidden />
              Recommendations
            </h3>
            <ul className="space-y-1.5">
              {report.recommendations.map((item) => (
                <li
                  key={item}
                  className="flex gap-2 rounded-md border border-line bg-surface-subtle px-3 py-2 text-xs leading-relaxed text-ink-muted"
                >
                  <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-ok" aria-hidden />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>

      {report.unresolvedQuestions.length > 0 ? (
        <div>
          <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold text-ink">
            <Info className="h-4 w-4 text-info" aria-hidden />
            Questions to answer
          </h3>
          <ul className="grid gap-1.5 sm:grid-cols-2">
            {report.unresolvedQuestions.map((question) => (
              <li key={question} className="flex gap-2 text-xs leading-relaxed text-ink-muted">
                <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-info" aria-hidden />
                <span>{question}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <details className="rounded-md border border-line bg-surface-subtle px-3.5 py-3">
        <summary className="cursor-pointer text-xs font-medium text-ink-muted hover:text-ink">
          Assumptions behind these calculations (Assumed)
        </summary>
        <ul className="mt-2 space-y-1.5">
          {report.overallAssessment.assumptions.map((assumption) => (
            <li key={assumption} className="flex gap-2 text-xs leading-relaxed text-ink-muted">
              <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-ink-faint" aria-hidden />
              <span>{assumption}</span>
            </li>
          ))}
        </ul>
      </details>

      <EvidenceLegend className="rounded-md border border-line bg-surface-subtle px-3.5 py-2.5" />

      <p className="flex items-start gap-2 rounded-md border border-line bg-surface-subtle px-3.5 py-2.5 text-xs leading-relaxed text-ink-faint">
        <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
        <span>
          Computed by FORGE&apos;s deterministic engine from your project data. No AI was used for
          these numbers, but inputs may come from AI estimates or student-provided lists. Missing or
          wrong data gives an unknown or wrong result. This is not a professional engineering or
          safety review.
        </span>
      </p>
    </div>
  );
}
