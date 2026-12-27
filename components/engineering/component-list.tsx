import type { ProjectComponent } from "@/types/engineering";
import { calculateLineTotal, summarizeComponentCosts } from "@/lib/engineering/calculations/money";
import { COMPONENT_CATEGORY_LABELS } from "@/lib/engineering/labels";
import { cn, formatUsd } from "@/lib/utils/format";
import { VerificationBadge } from "@/components/engineering/badges";

export function ComponentList({ components }: { components: ProjectComponent[] }) {
  const summary = summarizeComponentCosts(components);

  if (components.length === 0) {
    return (
      <p className="px-4 py-6 text-sm text-ink-muted sm:px-5">
        No components have been proposed yet. Generate a blueprint to see the component list.
      </p>
    );
  }

  return (
    <div>
      <div className="hidden grid-cols-12 gap-3 border-y border-line bg-surface-subtle px-5 py-2 font-mono text-[10px] uppercase tracking-[0.12em] text-ink-faint sm:grid">
        <span className="col-span-5">Component</span>
        <span className="col-span-1">Qty</span>
        <span className="col-span-2">Unit estimate</span>
        <span className="col-span-2">Line estimate</span>
        <span className="col-span-2">Data status</span>
      </div>
      <ul className="divide-y divide-line">
        {components.map((component) => {
          const lineTotal = calculateLineTotal(component);
          return (
            <li key={component.id} className="px-4 py-3.5 sm:px-5">
              <div className="grid grid-cols-2 gap-x-3 gap-y-2 sm:grid-cols-12 sm:items-start">
                <div className="col-span-2 sm:col-span-5">
                  <p className="text-sm font-medium text-ink">{component.name}</p>
                  <p className="mt-0.5 font-mono text-[10px] uppercase tracking-[0.1em] text-ink-faint">
                    {COMPONENT_CATEGORY_LABELS[component.category]}
                  </p>
                </div>
                <div className="sm:col-span-1">
                  <span className="mr-1 font-mono text-[10px] uppercase text-ink-faint sm:hidden">
                    Qty
                  </span>
                  <span className="text-sm text-ink">{component.quantity}</span>
                </div>
                <div className="sm:col-span-2">
                  <span className="mr-1 font-mono text-[10px] uppercase text-ink-faint sm:hidden">
                    Unit
                  </span>
                  <span className="text-sm text-ink">
                    {component.estimatedCost != null ? formatUsd(component.estimatedCost) : "Unknown"}
                  </span>
                </div>
                <div className="sm:col-span-2">
                  <span className="mr-1 font-mono text-[10px] uppercase text-ink-faint sm:hidden">
                    Line
                  </span>
                  <span className={cn("text-sm", lineTotal != null ? "text-ink" : "text-ink-faint")}>
                    {lineTotal != null ? formatUsd(lineTotal) : "Unknown"}
                  </span>
                </div>
                <div className="col-span-2 sm:col-span-2">
                  <VerificationBadge status={component.verificationStatus} />
                </div>
              </div>

              <p className="mt-2 text-xs leading-relaxed text-ink-muted">
                <span className="font-medium text-ink">Purpose:</span> {component.purpose}
              </p>
              {component.specifications.length > 0 ? (
                <p className="mt-1 text-xs leading-relaxed text-ink-muted">
                  <span className="font-medium text-ink">Requirement-level specs:</span>{" "}
                  {component.specifications.join("; ")}
                </p>
              ) : null}
              {component.compatibilityRequirements.length > 0 ? (
                <p className="mt-1 text-xs leading-relaxed text-warn/90">
                  <span className="font-medium">Check compatibility:</span>{" "}
                  {component.compatibilityRequirements.join("; ")}
                </p>
              ) : null}
            </li>
          );
        })}
      </ul>
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line bg-surface-subtle px-4 py-3 sm:px-5">
        <p className="max-w-md text-xs leading-relaxed text-ink-faint">
          Unit and line prices are rough AI estimates in USD. They are not verified prices. Line
          estimate = unit estimate x quantity.
        </p>
        <div className="text-right">
          <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-ink-faint">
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
