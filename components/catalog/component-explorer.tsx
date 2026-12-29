"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowRight, Search, SlidersHorizontal, X } from "lucide-react";
import type {
  CatalogComponent,
  CatalogDiscipline,
  CatalogVerificationStatus,
  CommunicationProtocol,
} from "@/types/catalog";
import { CATALOG_DISCIPLINES, CATALOG_VERIFICATION_STATUSES, COMMUNICATION_PROTOCOLS } from "@/types/catalog";
import {
  CATALOG_CATEGORIES,
  CATALOG_DISCIPLINE_LABELS,
  getCategoryLabel,
} from "@/lib/catalog/categories";
import { CATALOG_COMPONENTS } from "@/lib/catalog/data";
import { formatSpecNumber, CATALOG_VERIFICATION_LABELS } from "@/lib/catalog/format";
import { EVIDENCE_CONFIDENCE_LABELS, catalogEvidenceConfidence } from "@/lib/engineering/labels";
import { EvidenceLabelBadge } from "@/components/engineering/badges";
import { catalogStats, filterCatalog, sortCatalog, type CatalogSort } from "@/lib/catalog/search";
import { buttonClasses } from "@/components/ui/button";
import { Select, Input } from "@/components/ui/form";
import { EmptyState } from "@/components/ui/empty-state";
import { CatalogVerificationBadge } from "@/components/catalog/catalog-badges";
import { cn, formatUsd } from "@/lib/utils/format";

const MAX_COMPARE = 4;

function primarySpecs(component: CatalogComponent): string[] {
  const out: string[] = [];
  const e = component.specs.electrical;
  const p = component.specs.power;
  const m = component.specs.mechanical;
  const c = component.specs.communication;
  if (e?.supplyVoltage) out.push(`Supply ${formatSpecNumber(e.supplyVoltage)}`);
  if (e?.outputVoltage) out.push(`Output ${formatSpecNumber(e.outputVoltage)}`);
  if (p?.nominalVoltage) out.push(`Nominal ${formatSpecNumber(p.nominalVoltage)}`);
  if (e?.logicVoltage) out.push(`Logic ${formatSpecNumber(e.logicVoltage)}`);
  if (c?.protocols?.length) out.push(c.protocols.slice(0, 3).join(" · "));
  if (m?.shaftDiameterMm) out.push(`Shaft ${formatSpecNumber(m.shaftDiameterMm)}`);
  if (m?.stallTorqueKgCm) out.push(`Torque ${formatSpecNumber(m.stallTorqueKgCm)}`);
  return out.filter((item) => !item.endsWith("Unavailable")).slice(0, 3);
}

function ComponentCard({
  component,
  compareChecked,
  compareDisabled,
  onToggleCompare,
}: {
  component: CatalogComponent;
  compareChecked: boolean;
  compareDisabled: boolean;
  onToggleCompare: () => void;
}) {
  const specs = primarySpecs(component);
  return (
    <article className="flex h-full flex-col rounded-lg border border-line bg-surface transition-colors hover:border-line-strong">
      <div className="flex-1 space-y-3 p-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-ink-faint">
              {getCategoryLabel(component.category)}
            </p>
            <h3 className="mt-1 text-sm font-semibold leading-snug text-ink">
              <Link
                href={`/components/${component.id}`}
                className="hover:text-accent-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
              >
                {component.name}
              </Link>
            </h3>
            <p className="mt-0.5 text-xs text-ink-faint">
              {[component.manufacturer, component.model].filter(Boolean).join(" · ") || "Manufacturer not specified"}
            </p>
          </div>
          <span className="flex flex-wrap items-center gap-1.5">
            <CatalogVerificationBadge status={component.verificationStatus} />
            {CATALOG_VERIFICATION_LABELS[component.verificationStatus] !==
            EVIDENCE_CONFIDENCE_LABELS[
              catalogEvidenceConfidence(component.verificationStatus, component.sources.length > 0)
            ] ? (
              <EvidenceLabelBadge
                label={catalogEvidenceConfidence(component.verificationStatus, component.sources.length > 0)}
              />
            ) : null}
          </span>
        </div>

        <p className="text-xs leading-relaxed text-ink-muted">{component.primaryFunction}</p>

        {specs.length > 0 ? (
          <div className="flex flex-wrap gap-1.5">
            {specs.map((spec) => (
              <span
                key={spec}
                className="rounded-sm border border-line bg-surface-subtle px-1.5 py-0.5 font-mono text-[10px] text-ink-muted"
              >
                {spec}
              </span>
            ))}
          </div>
        ) : (
          <p className="text-xs italic text-ink-faint">No structured specifications recorded.</p>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line px-4 py-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono text-[10px] text-ink-faint">
            {component.estimatedCostUsd != null
              ? `${formatUsd(component.estimatedCostUsd)} catalog reference`
              : "Price not verified"}
          </span>
          <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] text-ink-muted">
            <input
              type="checkbox"
              aria-label={`Compare ${component.name}`}
              checked={compareChecked}
              disabled={compareDisabled && !compareChecked}
              onChange={onToggleCompare}
              className="h-3.5 w-3.5 accent-[var(--color-accent)]"
            />
            Compare
          </label>
        </div>
        <Link
          href={`/components/${component.id}`}
          className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:text-accent-strong"
        >
          Inspect
          <ArrowRight className="h-3.5 w-3.5" aria-hidden />
        </Link>
      </div>
    </article>
  );
}

export function ComponentExplorer({ catalog = CATALOG_COMPONENTS }: { catalog?: CatalogComponent[] }) {
  const [query, setQuery] = useState("");
  const [discipline, setDiscipline] = useState<CatalogDiscipline | "all">("all");
  const [category, setCategory] = useState<string>("all");
  const [verification, setVerification] = useState<CatalogVerificationStatus | "all">("all");
  const [protocol, setProtocol] = useState<CommunicationProtocol | "all">("all");
  const [sort, setSort] = useState<CatalogSort>("name");
  const [compareIds, setCompareIds] = useState<string[]>([]);

  const stats = useMemo(() => catalogStats(catalog), [catalog]);
  const categoryOptions = useMemo(
    () =>
      CATALOG_CATEGORIES.filter(
        (item) =>
          (discipline === "all" || item.disciplines.includes(discipline)) &&
          catalog.some((component) => component.category === item.id),
      ),
    [catalog, discipline],
  );

  const results = useMemo(() => {
    const filtered = filterCatalog(catalog, {
      query,
      discipline,
      category,
      verification,
      protocol,
    });
    return sortCatalog(filtered, sort);
  }, [catalog, query, discipline, category, verification, protocol, sort]);

  const activeFilterCount =
    (query.trim() ? 1 : 0) +
    (discipline !== "all" ? 1 : 0) +
    (category !== "all" ? 1 : 0) +
    (verification !== "all" ? 1 : 0) +
    (protocol !== "all" ? 1 : 0);

  function resetFilters() {
    setQuery("");
    setDiscipline("all");
    setCategory("all");
    setVerification("all");
    setProtocol("all");
    setSort("name");
  }

  function changeDiscipline(next: CatalogDiscipline | "all") {
    setDiscipline(next);
    if (
      category !== "all" &&
      !CATALOG_CATEGORIES.some(
        (item) =>
          item.id === category &&
          catalog.some((component) => component.category === category) &&
          (next === "all" || item.disciplines.includes(next)),
      )
    ) {
      setCategory("all");
    }
  }

  function toggleCompare(id: string) {
    setCompareIds((previous) => {
      if (previous.includes(id)) return previous.filter((item) => item !== id);
      if (previous.length >= MAX_COMPARE) return previous;
      return [...previous, id];
    });
  }

  const compareHref = `/components/compare?ids=${encodeURIComponent(compareIds.join(","))}`;

  return (
    <div className="space-y-5">
      <div className="grid gap-3 rounded-lg border border-line bg-surface p-4 sm:grid-cols-2 lg:grid-cols-12">
        <div className="relative lg:col-span-4">
          <label htmlFor="catalog-search" className="sr-only">
            Search components by name, manufacturer, or model
          </label>
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-faint"
            aria-hidden
          />
          <Input
            id="catalog-search"
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search name, manufacturer, or model…"
            className="pl-9"
          />
        </div>
        <div className="lg:col-span-3">
          <label htmlFor="catalog-discipline" className="sr-only">
            Engineering discipline
          </label>
          <Select
            id="catalog-discipline"
            value={discipline}
            onChange={(event) => changeDiscipline(event.target.value as CatalogDiscipline | "all")}
          >
            <option value="all">All disciplines</option>
            {CATALOG_DISCIPLINES.map((item) => (
              <option key={item} value={item}>
                {CATALOG_DISCIPLINE_LABELS[item]}
              </option>
            ))}
          </Select>
        </div>
        <div className="lg:col-span-2">
          <label htmlFor="catalog-category" className="sr-only">
            Component category
          </label>
          <Select id="catalog-category" value={category} onChange={(event) => setCategory(event.target.value)}>
            <option value="all">All categories</option>
            {categoryOptions.map((item) => (
              <option key={item.id} value={item.id}>
                {item.label}
              </option>
            ))}
          </Select>
        </div>
        <div className="lg:col-span-2">
          <label htmlFor="catalog-protocol" className="sr-only">
            Supported interface or protocol
          </label>
          <Select
            id="catalog-protocol"
            value={protocol}
            onChange={(event) => setProtocol(event.target.value as CommunicationProtocol | "all")}
          >
            <option value="all">Any interface</option>
            {COMMUNICATION_PROTOCOLS.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </Select>
        </div>
        <div className="grid grid-cols-2 gap-2 lg:col-span-4">
          <div>
            <label htmlFor="catalog-verification" className="sr-only">
              Verification status
            </label>
            <Select
              id="catalog-verification"
              value={verification}
              onChange={(event) => setVerification(event.target.value as CatalogVerificationStatus | "all")}
            >
              <option value="all">Any verification</option>
              {CATALOG_VERIFICATION_STATUSES.map((item) => (
                <option key={item} value={item}>
                  {CATALOG_VERIFICATION_LABELS[item]}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <label htmlFor="catalog-sort" className="sr-only">
              Sort components
            </label>
            <Select id="catalog-sort" value={sort} onChange={(event) => setSort(event.target.value as CatalogSort)}>
              <option value="name">Sort: name</option>
              <option value="category">Sort: category</option>
              <option value="verification">Sort: verification</option>
            </Select>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <SlidersHorizontal className="h-3.5 w-3.5 text-ink-faint" aria-hidden />
          <p className="text-xs text-ink-muted" aria-live="polite">
            Showing <span className="font-medium text-ink">{results.length}</span> of {stats.total}{" "}
            components
          </p>
          <span className="hidden text-ink-faint sm:inline">·</span>
          <p className="w-full text-xs text-ink-faint sm:w-auto">
            {stats.byVerification.verified} verified · {stats.byVerification["partially-verified"]} partially
            verified · {stats.byVerification.unverified} unverified generic
          </p>
          {activeFilterCount > 0 ? (
            <button
              type="button"
              onClick={resetFilters}
              className="inline-flex items-center gap-1 rounded-md border border-line px-2 py-1 text-[11px] text-ink-muted hover:border-line-strong hover:text-ink"
            >
              <X className="h-3 w-3" aria-hidden />
              Clear {activeFilterCount} filter{activeFilterCount === 1 ? "" : "s"}
            </button>
          ) : null}
        </div>

        {compareIds.length > 0 ? (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-ink-muted">
              {compareIds.length} selected to compare (max {MAX_COMPARE})
            </span>
            {compareIds.length >= 2 ? (
              <Link href={compareHref} className={buttonClasses({ size: "sm" })}>
                Compare selected
              </Link>
            ) : (
              <span className="text-xs text-ink-faint">Select one more part with the same purpose.</span>
            )}
            <button
              type="button"
              onClick={() => setCompareIds([])}
              className="text-xs text-ink-faint underline decoration-line-strong underline-offset-2 hover:text-ink"
            >
              Clear selection
            </button>
          </div>
        ) : (
          <p className="text-xs text-ink-faint">Tick up to {MAX_COMPARE} parts with the same purpose to compare them.</p>
        )}
      </div>

      {results.length === 0 ? (
        <EmptyState
          icon={Search}
          title="No components match those filters"
          description="Try a different search, clear the filters, or remember that is not verified in the catalog yet. Unknown parts are not invented."
          action={
            <button type="button" onClick={resetFilters} className={buttonClasses({ variant: "secondary", size: "sm" })}>
              Clear filters
            </button>
          }
        />
      ) : (
        <div className={cn("grid gap-4 md:grid-cols-2 xl:grid-cols-3")}>
          {results.map((component) => (
            <ComponentCard
              key={component.id}
              component={component}
              compareChecked={compareIds.includes(component.id)}
              compareDisabled={compareIds.length >= MAX_COMPARE}
              onToggleCompare={() => toggleCompare(component.id)}
            />
          ))}
        </div>
      )}

      <div className="rounded-lg border border-line bg-surface-subtle p-4">
        <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-ink-faint">
          About this catalog
        </p>
        <p className="mt-1.5 text-xs leading-relaxed text-ink-muted">
          Specifications come from manufacturer datasheets, official documentation, or clearly marked
          estimates. Missing values stay unavailable. This is an engineering reference catalog for
          learning, not a shop: FORGE does not sell parts, show live stock, or guarantee prices.
        </p>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <CatalogVerificationBadge status="verified" />
          <span className="text-xs text-ink-faint">Datasheet or manufacturer source</span>
          <CatalogVerificationBadge status="partially-verified" />
          <span className="text-xs text-ink-faint">Some fields are still unknown</span>
          <CatalogVerificationBadge status="unverified" />
          <span className="text-xs text-ink-faint">Generic placeholder, no structured specs</span>
        </div>
      </div>
    </div>
  );
}
