import type { ProjectComponent, ProjectSubsystem } from "@/types/engineering";
import { calculateLineTotal, summarizeComponentCosts } from "@/lib/engineering/calculations/money";
import { getCatalogComponent } from "@/lib/catalog/data";
import { formatSourceLine } from "@/lib/catalog/format";
import {
  COMPONENT_CATEGORY_LABELS,
  componentEvidenceConfidence,
  componentPriceConfidence,
} from "@/lib/engineering/labels";
import { cn, formatUsd } from "@/lib/utils/format";
import { Badge } from "@/components/ui/badge";
import { EvidenceLabelBadge, VerificationBadge } from "@/components/engineering/badges";

export function ComponentList({
  components,
  subsystems = [],
}: {
  components: ProjectComponent[];
  subsystems?: ProjectSubsystem[];
}) {
  const summary = summarizeComponentCosts(components);
  const subsystemNames = new Map(subsystems.map((subsystem) => [subsystem.id, subsystem.name]));

  if (components.length === 0) {
    return (
      <p className="px-4 py-6 text-sm text-ink-muted sm:px-5">
        No components have been proposed yet. Generate a blueprint to see the component list.
      </p>
    );
  }

  return (
    <div>
      <div className="hidden grid-cols-12 gap-3 border-y border-line bg-surface-subtle px-5 py-2 font-mono text-[11px] uppercase tracking-[0.12em] text-ink-faint sm:grid">
        <span className="col-span-5">Component</span>
        <span className="col-span-1">Qty</span>
        <span className="col-span-2">Unit estimate</span>
        <span className="col-span-2">Line estimate</span>
        <span className="col-span-2">Data status</span>
      </div>
      <ul className="divide-y divide-line">
        {components.map((component) => {
          const lineTotal = calculateLineTotal(component);
          const subsystemName = component.subsystemId
            ? subsystemNames.get(component.subsystemId)
            : null;
          const whyNeeded =
            component.whyNeeded && component.whyNeeded.trim() !== component.purpose.trim()
              ? component.whyNeeded
              : null;
          const catalog = getCatalogComponent(component.catalogComponentId);
          const evidence = componentEvidenceConfidence(component, catalog);
          const priceEvidence = componentPriceConfidence(component, catalog);
          return (
            <li key={component.id} className="px-4 py-3.5 sm:px-5">
              <div className="grid grid-cols-2 gap-x-3 gap-y-2 sm:grid-cols-12 sm:items-start">
                <div className="col-span-2 sm:col-span-5">
                  <p className="text-sm font-medium text-ink">{component.name}</p>
                  <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                    <p className="font-mono text-[11px] uppercase tracking-[0.1em] text-ink-faint">
                      {COMPONENT_CATEGORY_LABELS[component.category]}
                    </p>
                    {subsystemName ? (
                      <Badge tone="outline" className="normal-case tracking-normal">
                        {subsystemName}
                      </Badge>
                    ) : null}
                  </div>
                </div>
                <div className="sm:col-span-1">
                  <span className="mr-1 font-mono text-[11px] uppercase text-ink-faint sm:hidden">
                    Qty
                  </span>
                  <span className="text-sm text-ink">{component.quantity}</span>
                </div>
                <div className="sm:col-span-2">
                  <span className="mr-1 font-mono text-[11px] uppercase text-ink-faint sm:hidden">
                    Unit
                  </span>
                  <span className="text-sm text-ink">
                    {component.estimatedCost != null ? formatUsd(component.estimatedCost) : "Unknown"}
                  </span>
                </div>
                <div className="sm:col-span-2">
                  <span className="mr-1 font-mono text-[11px] uppercase text-ink-faint sm:hidden">
                    Line
                  </span>
                  <span className={cn("text-sm", lineTotal != null ? "text-ink" : "text-ink-faint")}>
                    {lineTotal != null ? formatUsd(lineTotal) : "Unknown"}
                  </span>
                </div>
                <div className="col-span-2 flex flex-wrap items-center gap-1.5 sm:col-span-2">
                  <VerificationBadge status={component.verificationStatus} />
                  <EvidenceLabelBadge label={evidence} />
                </div>
              </div>

              <div className="mt-2 space-y-1 text-xs leading-relaxed text-ink-muted">
                <p>
                  <span className="font-medium text-ink">Purpose:</span> {component.purpose}
                </p>
                {whyNeeded ? (
                  <p>
                    <span className="font-medium text-ink">Why it is needed:</span> {whyNeeded}
                  </p>
                ) : null}
                {component.estimatedCost != null && component.costBasis ? (
                  <p className="flex flex-wrap items-center gap-1.5 text-ink-faint">
                    <span className="font-medium text-ink-muted">Cost basis:</span> {component.costBasis}
                    <EvidenceLabelBadge label={priceEvidence} />
                  </p>
                ) : component.estimatedCost != null && !catalog ? (
                  <p className="flex flex-wrap items-center gap-1.5 text-warn">
                    No supplier source for this AI cost estimate.
                    <EvidenceLabelBadge label="estimated" />
                  </p>
                ) : null}
                {catalog ? (
                  <p className="text-ink-faint">
                    <span className="font-medium text-ink-muted">Source:</span>{" "}
                    {catalog.sources.length > 0
                      ? catalog.sources.map((source) => formatSourceLine(source)).join("; ")
                      : "No source recorded for this catalog part."}
                    {catalog.costNote ? ` · Price note: ${catalog.costNote}` : ""}
                  </p>
                ) : (
                  <p className="text-warn">
                    No verifiable source recorded; specifications come from AI blueprint data.
                  </p>
                )}
                <p>
                  <span className="font-medium text-ink">Specifications to investigate:</span>{" "}
                  {component.specifications.length > 0
                    ? component.specifications.join("; ")
                    : "Not known yet. Research the datasheet before buying."}
                </p>
                {(component.supportingComponents ?? []).length > 0 ? (
                  <p>
                    <span className="font-medium text-ink">Supporting parts:</span>{" "}
                    {(component.supportingComponents ?? []).join(", ")}
                  </p>
                ) : null}
                {component.compatibilityRequirements.length > 0 ? (
                  <p className="text-warn/90">
                    <span className="font-medium">Check compatibility:</span>{" "}
                    {component.compatibilityRequirements.join("; ")}
                  </p>
                ) : null}
              </div>
            </li>
          );
        })}
      </ul>
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line bg-surface-subtle px-4 py-3 sm:px-5">
        <p className="max-w-md text-xs leading-relaxed text-ink-faint">
          Prices in USD are catalog reference prices where sourced (Verified) and rough AI estimates
          where unlinked (Estimated); they are not current retail quotes. Line estimate = unit
          estimate x quantity. Unknown prices stay Unknown. Confirm specifications and availability
          against real datasheets and suppliers.
        </p>
        <div className="text-right">
          <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-ink-faint">
            Known estimated total
          </p>
          <p className="text-base font-semibold text-ink">{formatUsd(summary.knownTotal)}</p>
          {summary.unknownCostComponents.length > 0 ? (
            <p className="text-[11px] text-warn">
              {summary.unknownCostComponents.length} item(s) have no cost estimate
            </p>
          ) : null}
        </div>
      </div>
    </div>
  );
}
