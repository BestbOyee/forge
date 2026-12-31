"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowRight, ExternalLink, GitCompareArrows, History, Plus, RefreshCw, Search, Trash2 } from "lucide-react";
import type { ProjectComponent, ProjectSubsystem } from "@/types/engineering";
import type { ComponentChangeRecord, ProjectCompatibilityReport } from "@/types/compatibility";
import type { ComponentDependents } from "@/lib/projects/workflow";
import type { CatalogComponent } from "@/types/catalog";
import { CATALOG_COMPONENTS } from "@/lib/catalog/data";
import { getCategoryLabel, getComponentRole } from "@/lib/catalog/categories";
import { buildSpecRows, CATALOG_VERIFICATION_LABELS, formatSourceLine } from "@/lib/catalog/format";
import {
  EVIDENCE_CONFIDENCE_LABELS,
  componentEvidenceConfidence,
  componentPriceConfidence,
} from "@/lib/engineering/labels";
import { componentsWithRole, filterCatalog, findCatalogMatches, sortCatalog } from "@/lib/catalog/search";
import { summarizeComponentCosts } from "@/lib/engineering/calculations/money";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button, buttonClasses } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/form";
import { SectionLabel } from "@/components/ui/card";
import { CatalogVerificationBadge } from "@/components/catalog/catalog-badges";
import { EvidenceLabelBadge } from "@/components/engineering/badges";
import { cn, formatDate, formatUsd } from "@/lib/utils/format";

const CHANGE_KIND_LABELS: Record<ComponentChangeRecord["kind"], string> = {
  "select-catalog-component": "Catalog link",
  "add-component": "Added",
  "remove-component": "Removed",
  "assign-subsystem": "Subsystem",
  "apply-alternative": "Recommendation applied",
  "restore-history": "Restored",
};

function catalogById(id: string | null | undefined): CatalogComponent | null {
  if (!id) return null;
  return CATALOG_COMPONENTS.find((component) => component.id === id) ?? null;
}

function ComponentCatalogLinker({
  component,
  busy,
  onLinkCatalog,
}: {
  component: ProjectComponent;
  busy: boolean;
  onLinkCatalog: (componentId: string, catalogId: string) => void;
}) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const suggestions = useMemo(
    () =>
      findCatalogMatches(component.name, { limit: 3 }).filter(
        (match) => match.component.id !== component.catalogComponentId,
      ),
    [component.catalogComponentId, component.name],
  );
  const results = useMemo(() => {
    if (!open) return [];
    const filtered = filterCatalog(CATALOG_COMPONENTS, { query });
    return sortCatalog(filtered, "verification")
      .filter((item) => item.id !== component.catalogComponentId)
      .slice(0, 6);
  }, [component.catalogComponentId, open, query]);

  const replacing = Boolean(component.catalogComponentId);
  const verb = replacing ? "Replace with" : "Link to";

  return (
    <div className="space-y-2">
      {!open && suggestions.length > 0 ? (
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <span className="text-ink-faint">Suggested catalog matches:</span>
          {suggestions.map((match) => (
            <button
              key={match.component.id}
              type="button"
              disabled={busy}
              onClick={() => onLinkCatalog(component.id, match.component.id)}
              className="rounded-md border border-accent/40 bg-accent/10 px-2 py-1 text-xs text-accent hover:border-accent/70 hover:bg-accent/15 disabled:opacity-50"
              aria-label={`${verb} ${match.component.name} for ${component.name}`}
            >
              {verb} {match.component.name}
            </button>
          ))}
        </div>
      ) : null}

      {!open ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="text-xs font-medium text-accent hover:text-accent-strong"
        >
          {replacing ? "Change linked catalog part…" : "Search catalog to link a part…"}
        </button>
      ) : (
        <div className="space-y-2 rounded-md border border-line bg-surface-subtle p-2.5">
          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <label htmlFor={`linker-${component.id}`} className="sr-only">
                Search catalog parts to {replacing ? "replace" : "link"} {component.name}
              </label>
              <Search
                className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-faint"
                aria-hidden
              />
              <Input
                id={`linker-${component.id}`}
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search name, manufacturer, or model…"
                className="py-1.5 pl-8 text-xs"
              />
            </div>
            <Button size="sm" variant="ghost" onClick={() => setOpen(false)}>
              Close
            </Button>
          </div>
          {results.length === 0 ? (
            <p className="text-xs text-ink-muted">
              No catalog part matches &ldquo;{query.trim()}&rdquo;. Add a different search or keep the
              part unlinked; unknown parts are never treated as compatible.
            </p>
          ) : (
            <ul className="space-y-1.5">
              {results.map((part) => (
                <li
                  key={part.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded border border-line bg-surface px-2.5 py-1.5 text-xs"
                >
                  <span className="min-w-0">
                    <span className="font-medium text-ink">{part.name}</span>
                    <span className="ml-1.5 text-ink-faint">
                      {getCategoryLabel(part.category)} · {CATALOG_VERIFICATION_LABELS[part.verificationStatus]}
                    </span>
                  </span>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busy}
                    onClick={() => onLinkCatalog(component.id, part.id)}
                    aria-label={`${verb} ${part.name} for ${component.name}`}
                  >
                    {verb} this part
                  </Button>
                </li>
              ))}
            </ul>
          )}
          <p className="text-[11px] leading-relaxed text-ink-faint">
            Linking only changes your project copy. The global catalog record is never modified.
          </p>
        </div>
      )}
    </div>
  );
}

function AddComponentPanel({
  subsystems,
  busy,
  onAddCatalog,
}: {
  subsystems: ProjectSubsystem[];
  busy: boolean;
  onAddCatalog: (catalogId: string, subsystemId: string | null) => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [subsystemId, setSubsystemId] = useState<string>("");
  const results = useMemo(() => {
    const filtered = filterCatalog(CATALOG_COMPONENTS, { query });
    return sortCatalog(filtered, "verification")
      .sort((a, b) => Number(b.verificationStatus !== "unverified") - Number(a.verificationStatus !== "unverified"))
      .slice(0, 6);
  }, [query]);

  return (
    <div className="rounded-md border border-line bg-surface-subtle p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-sm font-semibold text-ink">Add a catalog component</p>
          <p className="mt-0.5 text-xs leading-relaxed text-ink-muted">
            Add verified or clearly marked parts to your project. Unverified generic records can be
            added, but they do not enable compatibility checks.
          </p>
        </div>
        <Button size="sm" variant={open ? "ghost" : "secondary"} onClick={() => setOpen((value) => !value)}>
          {open ? (
            "Close"
          ) : (
            <>
              <Plus className="h-3.5 w-3.5" aria-hidden />
              Add component
            </>
          )}
        </Button>
      </div>

      {open ? (
        <div className="mt-3 space-y-3">
          <div className="grid gap-2 sm:grid-cols-12">
            <div className="relative sm:col-span-7">
              <label htmlFor="add-component-search" className="sr-only">
                Search catalog components to add
              </label>
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-faint"
                aria-hidden
              />
              <Input
                id="add-component-search"
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search catalog by name, manufacturer, or model…"
                className="pl-9"
              />
            </div>
            <div className="sm:col-span-5">
              <label htmlFor="add-component-subsystem" className="sr-only">
                Subsystem for the new component
              </label>
              <Select
                id="add-component-subsystem"
                value={subsystemId}
                onChange={(event) => setSubsystemId(event.target.value)}
              >
                <option value="">Assign to a subsystem (optional)…</option>
                {subsystems.map((subsystem) => (
                  <option key={subsystem.id} value={subsystem.id}>
                    {subsystem.name}
                  </option>
                ))}
              </Select>
            </div>
          </div>
          {results.length === 0 ? (
            <p className="text-xs text-ink-muted">
              No catalog part matches that search. The catalog is intentionally small and verified;
              FORGE does not invent a part record.
            </p>
          ) : (
            <ul className="space-y-1.5">
              {results.map((part) => (
                <li
                  key={part.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded border border-line bg-surface px-2.5 py-2 text-xs"
                >
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-1.5">
                      <span className="font-medium text-ink">{part.name}</span>
                      <CatalogVerificationBadge status={part.verificationStatus} />
                    </span>
                    <span className="mt-0.5 block text-ink-faint">
                      {getCategoryLabel(part.category)} · {part.primaryFunction}
                    </span>
                  </span>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busy}
                    onClick={() => onAddCatalog(part.id, subsystemId || null)}
                    aria-label={`Add ${part.name} to project`}
                  >
                    Add to project
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : null}
    </div>
  );
}

export interface ComponentManagerProps {
  projectId: string;
  components: ProjectComponent[];
  subsystems: ProjectSubsystem[];
  compatibility: ProjectCompatibilityReport | null;
  history: ComponentChangeRecord[];
  busyKey: string | null;
  getDependents: (componentId: string) => ComponentDependents;
  onAddCatalog: (catalogId: string, subsystemId: string | null) => void;
  onRemove: (componentId: string, force: boolean) => void;
  onAssign: (componentId: string, subsystemId: string | null) => void;
  onLinkCatalog: (componentId: string, catalogId: string) => void;
  onRestoreHistory: (historyId: string) => void;
  onRerun: () => void;
  rerunning: boolean;
  /** When a Studio design exists, Studio is the only place to add/remove/replace parts. */
  readOnlyInventory?: boolean;
  onOpenStudio?: () => void;
}

export function ComponentManager({
  projectId,
  components,
  subsystems,
  compatibility,
  history,
  busyKey,
  getDependents,
  onAddCatalog,
  onRemove,
  onAssign,
  onLinkCatalog,
  onRestoreHistory,
  onRerun,
  rerunning,
  readOnlyInventory = false,
  onOpenStudio,
}: ComponentManagerProps) {
  const [removeWarning, setRemoveWarning] = useState<{
    componentId: string;
    componentName: string;
    reasons: string[];
  } | null>(null);
  const summary = summarizeComponentCosts(components);
  const subsystemNames = useMemo(
    () => new Map(subsystems.map((subsystem) => [subsystem.id, subsystem.name])),
    [subsystems],
  );
  const subsystemMembership = useMemo(() => {
    const map = new Map<string, string>();
    for (const subsystem of subsystems) {
      for (const id of subsystem.componentIds ?? []) {
        if (!map.has(id)) map.set(id, subsystem.id);
      }
    }
    return map;
  }, [subsystems]);
  const busy = busyKey != null;

  function requestRemove(component: ProjectComponent) {
    const dependents = getDependents(component.id);
    if (dependents.reasons.length > 0) {
      setRemoveWarning({
        componentId: component.id,
        componentName: component.name,
        reasons: dependents.reasons,
      });
      return;
    }
    setRemoveWarning(null);
    onRemove(component.id, false);
  }

  const historyNewestFirst = [...history].reverse();

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs leading-relaxed text-ink-muted">
          {readOnlyInventory
            ? "This component inventory is derived from the 3D Studio assembly. Add, remove, or replace physical parts in Studio; blueprint, budget, and build tasks update from the saved design."
            : "Select catalog parts, link AI-proposed parts to structured data, assign subsystems, and re-run the deterministic compatibility engine. Every change saves with the project and keeps prior configurations in history."}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          {readOnlyInventory && onOpenStudio ? (
            <Button size="sm" variant="primary" onClick={onOpenStudio}>
              Open 3D Studio
            </Button>
          ) : null}
          <Button size="sm" variant="secondary" loading={rerunning} onClick={onRerun}>
            {rerunning ? null : <RefreshCw className="h-3.5 w-3.5" aria-hidden />}
            {rerunning ? "Re-running checks…" : "Re-run compatibility checks"}
          </Button>
        </div>
      </div>

      {readOnlyInventory ? (
        <Alert tone="info" title="Assembly components come from 3D Studio">
          Part quantities and identities are calculated from placed instances. Replace or remove a
          part in 3D Studio, and the component list, Bill of Materials, budget, and construction
          tasks stay synchronized.
        </Alert>
      ) : null}

      {removeWarning ? (
        <Alert tone="warn" role="alert" title={`Remove "${removeWarning.componentName}"? Other parts depend on it`}>
          <ul className="space-y-1">
            {removeWarning.reasons.map((reason) => (
              <li key={reason}>• {reason}</li>
            ))}
          </ul>
          <p className="mt-2">
            Removing it can break those parts or stages. Your current configuration is saved in
            history if you continue.
          </p>
          <div className="mt-2.5 flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="danger"
              disabled={busy}
              onClick={() => {
                const target = removeWarning;
                setRemoveWarning(null);
                onRemove(target.componentId, true);
              }}
            >
              Remove anyway
            </Button>
            <Button size="sm" variant="secondary" onClick={() => setRemoveWarning(null)}>
              Keep component
            </Button>
          </div>
        </Alert>
      ) : null}

      <div className="rounded-md border border-line bg-surface-subtle p-3.5">
        <SectionLabel>Subsystem assignments</SectionLabel>
        <div className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {subsystems.map((subsystem) => {
            const members = components.filter(
              (component) =>
                (component.subsystemId ?? subsystemMembership.get(component.id)) === subsystem.id,
            );
            return (
              <div key={subsystem.id}>
                <p className="text-xs font-medium text-ink">{subsystem.name}</p>
                <p className="mt-0.5 text-[11px] leading-relaxed text-ink-faint">
                  {members.length > 0
                    ? members.map((component) => component.name).join(", ")
                    : "No components assigned yet."}
                </p>
              </div>
            );
          })}
        </div>
      </div>

      {!readOnlyInventory ? (
        <AddComponentPanel subsystems={subsystems} busy={busy} onAddCatalog={onAddCatalog} />
      ) : null}

      {components.length === 0 ? (
        <p className="rounded-md border border-dashed border-line px-4 py-6 text-sm text-ink-muted">
          {readOnlyInventory
            ? "No components are placed in the 3D Studio assembly yet. Add parts in Studio to build the component list and BOM."
            : "No components are selected yet. Add a catalog part above or update the blueprint."}
        </p>
      ) : (
        <ul className="divide-y divide-line overflow-hidden rounded-md border border-line bg-surface">
          {components.map((component) => {
            const catalog = catalogById(component.catalogComponentId);
            const evidence = componentEvidenceConfidence(component, catalog);
            const priceEvidence = componentPriceConfidence(component, catalog);
            const primarySource = catalog?.sources[0] ?? null;
            const assignedSubsystemId =
              component.subsystemId ?? subsystemMembership.get(component.id) ?? "";
            const subsystemName = component.subsystemId
              ? subsystemNames.get(component.subsystemId)
              : subsystemMembership.get(component.id)
                ? subsystemNames.get(subsystemMembership.get(component.id) ?? "")
                : null;
            const dependents = getDependents(component.id);
            const specRows = catalog ? buildSpecRows(catalog) : [];
            const isBusy = busyKey === `component-${component.id}` || (busy && busyKey === "add");
            const comparePeer =
              catalog != null
                ? componentsWithRole(getComponentRole(catalog.category)).find(
                    (item) => item.id !== catalog.id,
                  )
                : undefined;
            const compareHref = catalog
              ? comparePeer
                ? `/components/compare?ids=${encodeURIComponent(`${catalog.id},${comparePeer.id}`)}&project=${encodeURIComponent(projectId)}`
                : `/components/compare?project=${encodeURIComponent(projectId)}&role=${getComponentRole(catalog.category)}`
              : `/components/compare?project=${encodeURIComponent(projectId)}`;
            const suggestionMatches = catalog
              ? []
              : findCatalogMatches(component.name, { limit: 2 });

            return (
              <li key={component.id} className="bg-surface">
                <div className="space-y-3 p-4 sm:px-4.5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <h3 className="text-sm font-semibold text-ink">{component.name}</h3>
                        {catalog ? (
                          <CatalogVerificationBadge status={catalog.verificationStatus} />
                        ) : (
                          <Badge tone="neutral">Not linked to catalog</Badge>
                        )}
                        <EvidenceLabelBadge
                          label={evidence}
                          detail={
                            catalog
                              ? catalog.verificationNotes[0] ?? `${catalog.sources.length} recorded source(s).`
                              : "No linked catalog or recorded source for this part."
                          }
                        />
                        {catalog ? (
                          <Badge tone="outline" className="normal-case tracking-normal">
                            {getCategoryLabel(catalog.category)}
                          </Badge>
                        ) : (
                          <Badge tone="outline">{component.category}</Badge>
                        )}
                        {subsystemName ? (
                          <Badge tone="info" className="normal-case tracking-normal">
                            {subsystemName}
                          </Badge>
                        ) : (
                          <Badge tone="neutral">Unassigned</Badge>
                        )}
                      </div>
                      <p className="mt-1 text-xs leading-relaxed text-ink-muted">
                        {component.purpose}
                      </p>
                      <p className="mt-1 flex flex-wrap items-center gap-1.5 font-mono text-[11px] text-ink-faint">
                        <span>
                          Qty {component.quantity} · Unit{" "}
                          {component.estimatedCost != null ? formatUsd(component.estimatedCost) : "unknown"}
                          {" "}· Catalog component id: {component.catalogComponentId ?? "none"}
                        </span>
                        <EvidenceLabelBadge
                          label={priceEvidence}
                          detail={
                            catalog?.costNote ??
                            (catalog
                              ? "Catalog price status."
                              : "AI-generated cost estimate without a supplier source.")
                          }
                        />
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <div>
                        <label
                          htmlFor={`assign-subsystem-${component.id}`}
                          className="sr-only"
                        >
                          Subsystem for {component.name}
                        </label>
                        <Select
                          id={`assign-subsystem-${component.id}`}
                          value={assignedSubsystemId}
                          disabled={busy}
                          onChange={(event) =>
                            onAssign(component.id, event.target.value ? event.target.value : null)
                          }
                          className="h-8 w-44 py-1 text-xs"
                        >
                          <option value="">Unassigned</option>
                          {subsystems.map((subsystem) => (
                            <option key={subsystem.id} value={subsystem.id}>
                              {subsystem.name}
                            </option>
                          ))}
                        </Select>
                      </div>
                      {!readOnlyInventory ? (
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={busy}
                          onClick={() => requestRemove(component)}
                          aria-label={`Remove ${component.name}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden />
                          Remove
                        </Button>
                      ) : null}
                    </div>
                  </div>

                  {!catalog ? (
                    <div className="rounded-md border border-warn/30 bg-warn-soft/40 px-3 py-2.5 text-xs">
                      <p className="flex flex-wrap items-center gap-1.5 font-medium text-ink">
                        This part is not linked to structured catalog data.
                        <EvidenceLabelBadge label={evidence} />
                        <EvidenceLabelBadge label={priceEvidence} />
                      </p>
                      <p className="mt-1 leading-relaxed text-ink-muted">
                        No verifiable source recorded. Its specifications and purpose are AI-generated blueprint
                        assumptions, and any cost is an AI estimate, not a supplier quote.
                        Compatibility checks for it stay unknown until you link a catalog part. This
                        is a suggestion only; nothing changes until you choose one.
                      </p>
                      {component.costBasis ? (
                        <p className="mt-1 text-[11px] leading-relaxed text-ink-faint">
                          Cost basis: {component.costBasis}
                        </p>
                      ) : null}
                      {suggestionMatches.length > 0 ? (
                        <div className="mt-2 flex flex-wrap items-center gap-1.5">
                          <span className="text-ink-faint">Possible match:</span>
                          {suggestionMatches.map((match) => (
                            <Button
                              key={match.component.id}
                              size="sm"
                              variant="outline"
                              disabled={busy}
                              onClick={() => onLinkCatalog(component.id, match.component.id)}
                              aria-label={`Link ${component.name} to ${match.component.name}`}
                            >
                              Link to {match.component.name}
                            </Button>
                          ))}
                        </div>
                      ) : null}
                    </div>
                  ) : specRows.length > 0 ? (
                    <>
                    <p className="text-[11px] leading-relaxed text-ink-muted">
                      <span className="font-medium text-ink">Price source:</span>{" "}
                      {catalog.estimatedCostUsd != null
                        ? `${formatUsd(catalog.estimatedCostUsd)} catalog reference${catalog.costNote ? ` — ${catalog.costNote}` : ""}`
                        : "No verified catalog price recorded; no price is invented."}
                      {primarySource ? (
                        <>
                          {" · "}
                          {primarySource.url ? (
                            <a
                              href={primarySource.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 break-all text-info underline decoration-info/40 underline-offset-2 hover:text-ink"
                            >
                              {formatSourceLine(primarySource)}
                              <ExternalLink className="h-3 w-3 shrink-0" aria-hidden />
                            </a>
                          ) : (
                            formatSourceLine(primarySource)
                          )}
                        </>
                      ) : (
                        <span className="text-warn"> · No source recorded for this catalog part.</span>
                      )}
                    </p>
                    <details className="rounded-md border border-line bg-surface-subtle px-3 py-2.5">
                      <summary className="cursor-pointer text-xs font-medium text-ink-muted hover:text-ink">
                        Inspect specifications and sources ({specRows.length} fields){" "}
                        <Link
                          href={`/components/${catalog.id}`}
                          onClick={(event) => event.stopPropagation()}
                          className="ml-1 text-accent hover:text-accent-strong"
                        >
                          Full catalog page →
                        </Link>
                      </summary>
                      <dl className="mt-2.5 grid gap-x-4 gap-y-2 sm:grid-cols-2">
                        {specRows.map((row) => (
                          <div key={`${row.section}-${row.id}`} className="text-xs">
                            <dt className="flex flex-wrap items-center gap-1.5 font-medium text-ink">
                              {row.label}
                              <CatalogVerificationBadge status={row.verification} />
                              {CATALOG_VERIFICATION_LABELS[row.verification] !==
                              EVIDENCE_CONFIDENCE_LABELS[row.evidence] ? (
                                <EvidenceLabelBadge label={row.evidence} />
                              ) : null}
                            </dt>
                            <dd className="mt-0.5 font-mono text-ink-muted">{row.value}</dd>
                            {row.sourceLabel ? (
                              <dd className="mt-0.5 text-[11px] text-ink-faint">
                                {" "}
                                {row.sourceUrl ? (
                                  <a
                                    href={row.sourceUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="text-info underline decoration-info/40 underline-offset-2 hover:text-ink"
                                  >
                                    {row.sourceLabel}
                                  </a>
                                ) : (
                                  row.sourceLabel
                                )}
                              </dd>
                            ) : (
                              <dd className="mt-0.5 text-[11px] text-warn">
                                No source recorded for this value.
                              </dd>
                            )}
                          </div>
                        ))}
                      </dl>
                    </details>
                    </>
                  ) : (
                    <p className="rounded-md border border-dashed border-line bg-surface-subtle px-3 py-2 text-xs leading-relaxed text-ink-muted">
                      The linked catalog record has no structured specifications. It is treated as
                      unknown and never as compatible.
                    </p>
                  )}

                  {(component.supportingComponents ?? []).length > 0 ? (
                    <p className="text-xs leading-relaxed text-ink-muted">
                      <span className="font-medium text-ink">Supporting components:</span>{" "}
                      {(component.supportingComponents ?? []).join(", ")}
                    </p>
                  ) : null}
                  {component.compatibilityRequirements.length > 0 ? (
                    <p className="text-xs leading-relaxed text-warn/90">
                      <span className="font-medium">Compatibility constraints:</span>{" "}
                      {component.compatibilityRequirements.join("; ")}
                    </p>
                  ) : null}

                  {dependents.reasons.length > 0 ? (
                    <div className="rounded-md border border-warn/25 bg-warn-soft/30 px-3 py-2 text-xs">
                      <p className="font-medium text-ink">
                        Other parts rely on this component ({dependents.componentIds.length} direct)
                      </p>
                      <ul className="mt-1 space-y-1 leading-relaxed text-ink-muted">
                        {dependents.reasons.map((reason) => (
                          <li key={reason}>• {reason}</li>
                        ))}
                      </ul>
                    </div>
                  ) : null}

                  <div className="space-y-2 border-t border-line pt-2.5">
                    {!readOnlyInventory ? (
                      <ComponentCatalogLinker
                        component={component}
                        busy={busy}
                        onLinkCatalog={onLinkCatalog}
                      />
                    ) : null}
                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        href={compareHref}
                        className={buttonClasses({ variant: "ghost", size: "sm" })}
                      >
                        <GitCompareArrows className="h-3.5 w-3.5" aria-hidden />
                        Compare options
                      </Link>
                      {catalog ? (
                        <Link
                          href={`/components/${catalog.id}`}
                          className={buttonClasses({ variant: "ghost", size: "sm" })}
                        >
                          Catalog page
                          <ArrowRight className="h-3.5 w-3.5" aria-hidden />
                        </Link>
                      ) : (
                        <Link href="/components" className={buttonClasses({ variant: "ghost", size: "sm" })}>
                          Browse catalog
                          <ArrowRight className="h-3.5 w-3.5" aria-hidden />
                        </Link>
                      )}
                      {isBusy ? <span className="text-[11px] text-ink-faint">Updating…</span> : null}
                    </div>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
        <p className="max-w-xl text-xs leading-relaxed text-ink-faint">
          Known total combines sourced catalog reference prices (Verified) and AI cost estimates for
          unlinked components (Estimated). Unknown prices stay Unknown and are never guessed. These
          are not live supplier quotes. Applying a compatibility change saves the prior configuration below.
        </p>
        <div className="text-right">
          <p className="font-mono text-[11px] tracking-[0.01em] text-ink-faint">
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

      {compatibility && compatibility.alternatives.some((alternative) => alternative.actionable) ? (
        <p className="text-xs leading-relaxed text-ink-faint">
          Compatibility conflicts with supported replacements or power-system changes are listed in
          the Compatibility tab. Apply one there; it appears in your history here.
        </p>
      ) : null}

      <div className="rounded-md border border-line bg-surface-subtle p-3.5">
        <div className="flex items-center gap-2">
          <History className="h-4 w-4 text-ink-faint" aria-hidden />
          <SectionLabel>Component change history ({history.length})</SectionLabel>
        </div>
        {historyNewestFirst.length === 0 ? (
          <p className="mt-1.5 text-xs leading-relaxed text-ink-muted">
            No component changes recorded yet. Adding, removing, replacing, assigning, or applying a
            compatibility recommendation stores the previous configuration here.
          </p>
        ) : (
          <ul className="mt-2 space-y-2">
            {historyNewestFirst.map((record) => (
              <li
                key={record.id}
                className="flex flex-wrap items-start justify-between gap-2 rounded border border-line bg-surface px-3 py-2 text-xs"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge tone="outline">{CHANGE_KIND_LABELS[record.kind]}</Badge>
                    <span className="font-medium text-ink">{record.summary}</span>
                  </div>
                  <p className="mt-0.5 text-[11px] text-ink-faint">
                    {formatDate(record.timestamp)}
                    {record.resolvedIssueIds && record.resolvedIssueIds.length > 0
                      ? ` · addressed ${record.resolvedIssueIds.length} compatibility issue(s)`
                      : ""}
                  </p>
                </div>
                {!readOnlyInventory ? (
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={busy}
                    loading={busyKey === `restore-${record.id}`}
                    onClick={() => onRestoreHistory(record.id)}
                  >
                    Restore this configuration
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
        )}
        <p className={cn("mt-2 text-[11px] leading-relaxed text-ink-faint")}>
          History is stored with the project. Restoring keeps the current
          configuration as a new history record, so you can go back again.
        </p>
      </div>
    </div>
  );
}
