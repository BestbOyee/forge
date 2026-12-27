import type { ReactNode } from "react";
import {
  CircleCheck,
  CircleExclamationPoint,
  Clock,
  Info,
  Layers,
  ShieldExclamationPoint,
  Wallet,
  Wrench,
} from "lucide-react";
import type { FeasibilityReport, OverallStatus, ProjectComponent } from "@/types/engineering";
import { Alert, type AlertTone } from "@/components/ui/alert";
import {
  BudgetStatusBadge,
  EngineProvenanceBadge,
  OverallStatusBadge,
  ResourceStatusBadge,
  TechnicalStatusBadge,
  TimeStatusBadge,
  UnresolvedSeverityBadge,
} from "@/components/engineering/badges";
import { FeasibilityChart } from "@/components/engineering/feasibility-chart";
import {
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
    <div className="rounded-md border border-line bg-surface-subtle p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Icon className="h-4 w-4 text-ink-faint" aria-hidden />
          <h3 className="text-sm font-semibold text-ink">{title}</h3>
        </div>
        {badge}
      </div>
      <p className="mt-2 text-xs leading-relaxed text-ink-muted">{summary}</p>
      {children ? <div className="mt-3 border-t border-line pt-3">{children}</div> : null}
    </div>
  );
}

function DataRow({ label, value, tone }: { label: string; value: ReactNode; tone?: "ok" | "warn" | "danger" }) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-0.5 text-xs">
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
      <p className="font-mono text-[10px] uppercase tracking-[0.1em] text-warn">{label}</p>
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
 * budget, resources, time, technical status, risks, recommendations, and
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

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <EngineProvenanceBadge />
          <OverallStatusBadge status={report.overallAssessment.status} />
        </div>
        <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-ink-faint">
          Checked {formatDate(report.generatedAt)}
        </p>
      </div>

      <Alert tone={OVERALL_TONE[report.overallAssessment.status]} title={OVERALL_STATUS_LABELS[report.overallAssessment.status]}>
        {report.overallAssessment.summary}
      </Alert>

      <div className="grid gap-3 md:grid-cols-2">
        <AssessTile
          icon={Wallet}
          title="Budget"
          badge={<BudgetStatusBadge status={budget.status} />}
          summary={budget.summary}
        >
          <DataRow label="Available budget" value={budget.availableBudget != null ? formatUsd(budget.availableBudget) : "Not provided"} />
          <DataRow label="Known estimated cost" value={formatUsd(budget.knownEstimatedCost)} />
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
        </AssessTile>

        <AssessTile
          icon={Wrench}
          title="Tools and materials"
          badge={<ResourceStatusBadge status={resources.status} />}
          summary={resources.summary}
        >
          {resources.missingTools.length + resources.missingMaterials.length === 0 &&
          resources.requiredTools.length + resources.requiredMaterials.length > 0 ? (
            <p className="text-xs text-ok">All listed requirements matched your available items.</p>
          ) : null}
          <MissingList label="Missing tools" items={resources.missingTools} />
          <MissingList label="Missing materials" items={resources.missingMaterials} />
          {resources.requiredTools.length + resources.requiredMaterials.length === 0 ? (
            <p className="text-xs text-ink-faint">No required tools or materials are listed in the blueprint.</p>
          ) : null}
        </AssessTile>

        <AssessTile
          icon={Clock}
          title="Time"
          badge={<TimeStatusBadge status={time.status} />}
          summary={time.summary}
        >
          <DataRow label="Available time" value={time.availableHours != null ? formatHours(time.availableHours) : "Not provided"} />
          <DataRow label="Estimated build time" value={time.estimatedHours != null ? formatHours(time.estimatedHours) : "Not estimated"} />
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
          badge={<TechnicalStatusBadge status={technical.status} />}
          summary={technical.summary}
        >
          <DataRow label="Components verified" value={`${technical.verifiedComponents} of ${technical.totalComponents}`} />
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

      <FeasibilityChart components={components} />

      <div className="grid gap-4 lg:grid-cols-2">
        <div>
          <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold text-ink">
            <ShieldExclamationPoint className="h-4 w-4 text-warn" aria-hidden />
            Unresolved requirements
            <span className="font-mono text-[10px] font-normal text-ink-faint">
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
                  <span className="font-mono text-[10px] uppercase tracking-[0.08em] text-ink-faint">
                    {UNRESOLVED_CATEGORY_LABELS[item.category]}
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
              <span className="font-mono text-[10px] font-normal text-ink-faint">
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
                <li key={item} className="flex gap-2 rounded-md border border-line bg-surface-subtle px-3 py-2 text-xs leading-relaxed text-ink-muted">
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
          Assumptions behind these calculations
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

      <p className="flex items-start gap-2 rounded-md border border-line bg-surface-subtle px-3.5 py-2.5 text-xs leading-relaxed text-ink-faint">
        <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
        <span>
          Computed by FORGE&apos;s deterministic engine from your project data. No AI was used for
          these numbers. Missing or wrong data gives an unknown or wrong result. This is not a
          professional engineering or safety review.
        </span>
      </p>
    </div>
  );
}
