"use client";

import { useMemo, useState } from "react";
import { CircleAlert, Search } from "lucide-react";
import type { DesignBom, BomComponentLine, BomTotalStatus } from "@/lib/studio/bom";
import type { StudioDesign } from "@/types/studio";
import { formatUsd } from "@/lib/utils/format";
import { cn } from "@/lib/utils/format";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { SectionLabel } from "@/components/ui/card";

function formatGrams(value: number | null | undefined): string {
  if (value == null) return "Unknown";
  if (value >= 1000) {
    const kg = value / 1000;
    return `${Number.isInteger(kg) ? kg.toFixed(0) : kg.toFixed(2)} kg`;
  }
  return `${Math.round(value * 10) / 10} g`;
}

function statusLabel(status: BomTotalStatus): string {
  if (status === "complete") return "Complete known total";
  if (status === "estimated") return "Estimated total";
  if (status === "incomplete") return "Incomplete total";
  return "Unknown total";
}

function statusTone(status: BomTotalStatus): "ok" | "warn" | "danger" | "neutral" {
  if (status === "complete") return "ok";
  if (status === "estimated") return "warn";
  if (status === "incomplete") return "danger";
  return "neutral";
}

export interface BlueprintBomPanelProps {
  bom: DesignBom;
  design: StudioDesign | null;
  selectedInstanceId: string | null;
  onSelectInstance?: (instanceId: string | null) => void;
  onLocateInStudio?: (instanceIds: string[], issueId?: string | null) => void;
}

export function BlueprintBomPanel({
  bom,
  design,
  selectedInstanceId,
  onSelectInstance,
  onLocateInStudio,
}: BlueprintBomPanelProps) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("all");
  const [expandedCatalogId, setExpandedCatalogId] = useState<string | null>(null);

  const categories = useMemo(
    () =>
      Array.from(new Map(bom.lines.map((line) => [line.category, line.categoryLabel])).entries()).sort(
        (a, b) => a[1].localeCompare(b[1]),
      ),
    [bom.lines],
  );

  const filtered = useMemo(() => {
    const text = query.trim().toLowerCase();
    return bom.lines.filter((line) => {
      if (category !== "all" && line.category !== category) return false;
      if (!text) return true;
      return (
        line.name.toLowerCase().includes(text) ||
        (line.catalogComponentId ?? "").toLowerCase().includes(text) ||
        line.categoryLabel.toLowerCase().includes(text) ||
        line.roleInAssembly.toLowerCase().includes(text)
      );
    });
  }, [bom.lines, category, query]);

  function inspectInstance(instanceId: string) {
    onSelectInstance?.(instanceId);
  }

  const budget = bom.budget;
  const hasDesignComponents = design != null && design.components.length > 0;

  return (
    <div className="space-y-4" data-testid="blueprint-bom-panel">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <SectionLabel>Bill of Materials</SectionLabel>
          <p className="mt-1 text-xs leading-relaxed text-ink-muted">
            {design
              ? "Quantities are calculated from placed 3D Studio instances. Edit or replace parts in Studio, not here."
              : "Quantities come from the project component list. Open 3D Studio to make the assembly authoritative."}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge tone={statusTone(bom.totalCostStatus)}>
            Cost: {statusLabel(bom.totalCostStatus)}
          </Badge>
          <Badge tone={statusTone(bom.totalMassStatus)}>
            Mass: {statusLabel(bom.totalMassStatus)}
          </Badge>
        </div>
      </div>

      {budget.overBudget ? (
        <Alert tone="warn" role="alert" title="Assembly exceeds the project budget">
          {budget.message}
        </Alert>
      ) : null}

      <div className="grid gap-2 sm:grid-cols-3">
        <div className="rounded-md border border-line bg-surface-subtle/70 px-3 py-2">
          <p className="font-mono text-[10px] text-ink-faint">Known component cost</p>
          <p className="mt-0.5 font-mono text-sm font-medium text-ink">
            {formatUsd(bom.knownCostUsd)}
          </p>
          <p className="mt-0.5 text-[10px] text-ink-faint">
            {bom.unknownCostCount > 0
              ? `${bom.unknownCostCount} item${bom.unknownCostCount === 1 ? "" : "s"} missing price — incomplete`
              : bom.totalCostStatus === "estimated"
                ? "Includes unverified/estimated catalog prices"
                : "Catalog reference prices"}
          </p>
        </div>
        <div className="rounded-md border border-line bg-surface-subtle/70 px-3 py-2">
          <p className="font-mono text-[10px] text-ink-faint">Known assembly mass</p>
          <p className="mt-0.5 font-mono text-sm font-medium text-ink">
            {formatGrams(bom.knownMassG)}
          </p>
          <p className="mt-0.5 text-[10px] text-ink-faint">
            {bom.unknownMassCount > 0
              ? `${bom.unknownMassCount} item${bom.unknownMassCount === 1 ? "" : "s"} missing mass — incomplete`
              : "From catalog mass specifications"}
          </p>
        </div>
        <div className="rounded-md border border-line bg-surface-subtle/70 px-3 py-2">
          <p className="font-mono text-[10px] text-ink-faint">Project budget</p>
          <p className="mt-0.5 font-mono text-sm font-medium text-ink">
            {budget.limitUsd != null ? formatUsd(budget.limitUsd) : "Not set"}
          </p>
          <p className="mt-0.5 text-[10px] text-ink-faint">
            {budget.limitUsd == null
              ? "Set a budget in project settings"
              : budget.overBudget
                ? `${formatUsd(budget.overBudgetUsd ?? 0)} over budget`
                : `${formatUsd(budget.remainingUsd ?? 0)} remaining`}
          </p>
        </div>
      </div>

      {bom.unknownCostItemNames.length > 0 ? (
        <p className="flex items-start gap-2 rounded-md border border-warn/25 bg-warn-soft/25 px-3 py-2 text-[11px] leading-relaxed text-ink-muted">
          <CircleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warn" aria-hidden />
          <span>
            Missing cost data: {bom.unknownCostItemNames.join(", ")}. Unknown prices are not treated
            as zero; the known total leaves them out.
          </span>
        </p>
      ) : null}
      {bom.unknownMassItemNames.length > 0 ? (
        <p className="flex items-start gap-2 rounded-md border border-warn/25 bg-warn-soft/25 px-3 py-2 text-[11px] leading-relaxed text-ink-muted">
          <CircleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warn" aria-hidden />
          <span>
            Missing mass data: {bom.unknownMassItemNames.join(", ")}. The known assembly mass leaves
            these items out.
          </span>
        </p>
      ) : null}

      {bom.lines.length === 0 ? (
        <p className="rounded-md border border-dashed border-line px-3 py-4 text-xs text-ink-faint">
          No components placed yet. Add parts in 3D Studio to generate the Bill of Materials.
        </p>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-[200px] flex-1">
              <Search
                className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-faint"
                aria-hidden
              />
              <input
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search bill of materials…"
                aria-label="Search bill of materials"
                className="min-h-9 w-full rounded-md border border-line bg-surface py-1.5 pl-8 pr-2 text-xs text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
              />
            </div>
            <label htmlFor="bom-category-filter" className="sr-only">
              Filter BOM by category
            </label>
            <select
              id="bom-category-filter"
              value={category}
              onChange={(event) => setCategory(event.target.value)}
              className="min-h-9 rounded-md border border-line bg-surface px-2 text-xs text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
            >
              <option value="all">All categories ({bom.lines.length} types)</option>
              {categories.map(([id, label]) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </select>
          </div>

          <div className="overflow-x-auto rounded-md border border-line">
            <table className="w-full min-w-[720px] border-collapse text-left text-xs">
              <thead className="bg-surface-subtle text-[10px] font-mono uppercase tracking-[0.04em] text-ink-faint">
                <tr>
                  <th className="px-3 py-2 font-medium">Component</th>
                  <th className="px-2 py-2 text-right font-medium">Qty</th>
                  <th className="px-2 py-2 text-right font-medium">Unit cost</th>
                  <th className="px-2 py-2 text-right font-medium">Total cost</th>
                  <th className="px-2 py-2 text-right font-medium">Unit mass</th>
                  <th className="px-2 py-2 text-right font-medium">Total mass</th>
                  <th className="px-3 py-2 font-medium">Procurement</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {filtered.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-3 py-4 text-xs text-ink-faint">
                      No BOM lines match that filter.
                    </td>
                  </tr>
                ) : (
                  filtered.map((line) => {
                    const key = line.catalogComponentId ?? `name:${line.name}`;
                    const expanded = expandedCatalogId === key;
                    return (
                      <BomRows
                        key={key}
                        line={line}
                        expanded={expanded}
                        selectedInstanceId={selectedInstanceId}
                        onToggle={() => setExpandedCatalogId(expanded ? null : key)}
                        onInspect={inspectInstance}
                        onLocateInStudio={
                          onLocateInStudio
                            ? (instanceIds) => onLocateInStudio(instanceIds, null)
                            : undefined
                        }
                        canInspect={hasDesignComponents}
                      />
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}

function BomRows({
  line,
  expanded,
  selectedInstanceId,
  onToggle,
  onInspect,
  onLocateInStudio,
  canInspect,
}: {
  line: BomComponentLine;
  expanded: boolean;
  selectedInstanceId: string | null;
  onToggle: () => void;
  onInspect: (instanceId: string) => void;
  onLocateInStudio?: (instanceIds: string[]) => void;
  canInspect: boolean;
}) {
  const hasMultiple = line.instances.length > 1;
  const allIds = line.instanceIds;
  return (
    <>
      <tr
        className={cn(
          "align-top transition-colors",
          hasMultiple ? "cursor-pointer hover:bg-surface-subtle/60" : "",
          selectedInstanceId && line.instanceIds.includes(selectedInstanceId) ? "bg-accent/[0.06]" : "",
        )}
        onClick={hasMultiple ? onToggle : canInspect ? () => onInspect(line.instanceIds[0]) : undefined}
      >
        <td className="px-3 py-2.5">
          <div className="flex items-start gap-1.5">
            {hasMultiple ? (
              <span className="mt-0.5 font-mono text-[10px] text-ink-faint" aria-hidden>
                {expanded ? "▾" : "▸"}
              </span>
            ) : null}
            <div className="min-w-0">
              <p className="font-medium leading-snug text-ink">{line.name}</p>
              <p className="mt-0.5 font-mono text-[10px] text-ink-faint">
                {line.catalogComponentId ?? "unlinked"} · {line.categoryLabel}
              </p>
              <p className="mt-0.5 line-clamp-2 text-[11px] leading-relaxed text-ink-muted">
                {line.roleInAssembly}
              </p>
              <div className="mt-1 flex flex-wrap items-center gap-1">
                <Badge tone="outline" className="normal-case tracking-normal">
                  {line.verificationLabel}
                </Badge>
                {line.sourceLabel ? (
                  <span className="text-[10px] text-ink-faint">Source: {line.sourceLabel}</span>
                ) : null}
              </div>
            </div>
          </div>
        </td>
        <td className="px-2 py-2.5 text-right font-mono text-ink">{line.quantity}</td>
        <td className="px-2 py-2.5 text-right font-mono text-ink-muted">
          {line.unitCostUsd != null ? formatUsd(line.unitCostUsd) : "Unknown"}
        </td>
        <td className="px-2 py-2.5 text-right font-mono text-ink">
          {line.totalCostUsd != null ? formatUsd(line.totalCostUsd) : "Unknown"}
        </td>
        <td className="px-2 py-2.5 text-right font-mono text-ink-muted">
          {line.unitMassG != null ? formatGrams(line.unitMassG) : "Unknown"}
        </td>
        <td className="px-2 py-2.5 text-right font-mono text-ink">
          {line.totalMassG != null ? formatGrams(line.totalMassG) : "Unknown"}
        </td>
        <td className="px-3 py-2.5">
          <div className="flex flex-col items-start gap-1">
            <Badge tone="neutral" className="normal-case tracking-normal">
              {line.procurementLabel}
            </Badge>
            {onLocateInStudio && canInspect ? (
              <Button
                size="sm"
                variant="ghost"
                className="min-h-8 px-1.5 text-[11px]"
                onClick={(event) => {
                  event.stopPropagation();
                  onLocateInStudio(allIds);
                }}
              >
                Locate in Studio
              </Button>
            ) : null}
          </div>
        </td>
      </tr>
      {expanded && hasMultiple ? (
        <tr className="bg-surface-subtle/40">
          <td colSpan={7} className="px-3 py-2">
            <p className="font-mono text-[10px] uppercase tracking-[0.05em] text-ink-faint">
              Individual instances ({line.instances.length})
            </p>
            <ul className="mt-1.5 grid gap-1.5 sm:grid-cols-2">
              {line.instances.map((instance, index) => (
                <li
                  key={instance.id}
                  className={cn(
                    "flex flex-wrap items-center justify-between gap-2 rounded border px-2 py-1.5 text-[11px]",
                    selectedInstanceId === instance.id
                      ? "border-accent/50 bg-accent/[0.06]"
                      : "border-line bg-surface",
                  )}
                >
                  <span className="min-w-0">
                    <span className="font-medium text-ink">
                      {line.name} #{index + 1}
                    </span>
                    <span className="ml-1.5 font-mono text-[10px] text-ink-faint">
                      {instance.id} · ({instance.positionCm.x}, {instance.positionCm.y},{" "}
                      {instance.positionCm.z}) cm
                    </span>
                  </span>
                  <div className="flex items-center gap-1">
                    {canInspect ? (
                      <Button
                        size="sm"
                        variant="ghost"
                        className="min-h-7 px-1.5 text-[10px]"
                        onClick={() => onInspect(instance.id)}
                      >
                        Inspect
                      </Button>
                    ) : null}
                    {onLocateInStudio && canInspect ? (
                      <Button
                        size="sm"
                        variant="ghost"
                        className="min-h-7 px-1.5 text-[10px]"
                        onClick={() => onLocateInStudio([instance.id])}
                      >
                        Locate
                      </Button>
                    ) : null}
                  </div>
                </li>
              ))}
            </ul>
          </td>
        </tr>
      ) : null}
    </>
  );
}
