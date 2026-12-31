"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowRight, Search, SlidersHorizontal, X } from "lucide-react";
import type {
  CatalogComponent,
  CatalogDiscipline,
  CatalogGroup,
  CatalogVerificationStatus,
  CommunicationProtocol,
} from "@/types/catalog";
import {
  CATALOG_DISCIPLINES,
  CATALOG_GROUPS,
  CATALOG_GROUP_LABELS,
  CATALOG_VERIFICATION_STATUSES,
  COMMUNICATION_PROTOCOLS,
} from "@/types/catalog";
import {
  CATALOG_CATEGORIES,
  CATALOG_DISCIPLINE_LABELS,
  getCategoryGroup,
  getCategoryLabel,
} from "@/lib/catalog/categories";
import { CATALOG_COMPONENTS } from "@/lib/catalog/data";
import { formatSpecNumber, CATALOG_VERIFICATION_LABELS } from "@/lib/catalog/format";
import { EVIDENCE_CONFIDENCE_LABELS, catalogEvidenceConfidence } from "@/lib/engineering/labels";
import { EvidenceLabelBadge } from "@/components/engineering/badges";
import {
  catalogStats,
  filterCatalog,
  listCatalogManufacturers,
  sortCatalog,
  type CatalogSort,
} from "@/lib/catalog/search";
import { buttonClasses } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, Input } from "@/components/ui/form";
import { EmptyState } from "@/components/ui/empty-state";
import { CatalogVerificationBadge } from "@/components/catalog/catalog-badges";
import { formatUsd } from "@/lib/utils/format";

const MAX_COMPARE = 4;
const PAGE_SIZE = 24;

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
  const evidence = catalogEvidenceConfidence(
    component.verificationStatus,
    component.sources.length > 0,
  );
  return (
    <article className="grid gap-3 px-4 py-4 transition-colors duration-150 hover:bg-surface-raised/35 sm:px-5 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1.15fr)_150px_170px] lg:items-center lg:gap-5">
      <div className="min-w-0">
        <p className="font-mono text-[10px] uppercase tracking-[0.1em] text-accent">
          {getCategoryLabel(component.category)}
        </p>
        <h3 className="mt-1 text-sm font-semibold leading-snug text-ink">
          <Link
            href={`/components/${component.id}`}
            className="rounded-sm transition-colors hover:text-accent-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45"
          >
            {component.name}
          </Link>
        </h3>
        <p className="mt-0.5 truncate font-mono text-[11px] text-ink-faint">
          {[component.manufacturer, component.model].filter(Boolean).join(" · ") ||
            "Manufacturer not specified"}
        </p>
        <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-ink-muted">
          {component.primaryFunction}
        </p>
      </div>

      <div className="min-w-0">
        {specs.length > 0 ? (
          <dl className="space-y-1">
            {specs.map((spec, index) => {
              const splitAt = spec.indexOf(" ");
              const key = splitAt > 0 ? spec.slice(0, splitAt) : "Spec";
              const value = splitAt > 0 ? spec.slice(splitAt + 1) : spec;
              return (
                <div key={`${spec}-${index}`} className="flex items-baseline gap-2 font-mono text-[11px]">
                  <dt className="w-14 shrink-0 text-ink-faint">{key}</dt>
                  <dd className="truncate text-ink-muted">{value}</dd>
                </div>
              );
            })}
          </dl>
        ) : (
          <p className="font-mono text-[11px] text-ink-faint">No specifications recorded</p>
        )}
      </div>

      <div className="flex items-center justify-between gap-3 lg:block">
        <p className="font-mono text-[13px] font-medium text-ink">
          {component.estimatedCostUsd != null ? formatUsd(component.estimatedCostUsd) : "—"}
        </p>
        <p className="mt-0.5 font-mono text-[10px] text-ink-faint">
          {component.estimatedCostUsd != null ? "Catalog reference" : "Price not verified"}
        </p>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 lg:flex-col lg:items-start lg:gap-1.5">
        <span className="flex flex-wrap items-center gap-1">
          <CatalogVerificationBadge status={component.verificationStatus} />
          {CATALOG_VERIFICATION_LABELS[component.verificationStatus] !==
          EVIDENCE_CONFIDENCE_LABELS[evidence] ? (
            <EvidenceLabelBadge label={evidence} />
          ) : null}
        </span>
        <span className="flex flex-wrap items-center gap-3">
          <label className="inline-flex cursor-pointer items-center gap-1.5 font-mono text-[10px] text-ink-muted">
            <Checkbox
              aria-label={`Compare ${component.name}`}
              checked={compareChecked}
              disabled={compareDisabled && !compareChecked}
              onCheckedChange={() => onToggleCompare()}
              className="h-3.5 w-3.5"
            />
            Compare
          </label>
          <Link
            href={`/components/${component.id}`}
            className="inline-flex items-center gap-1 text-xs font-medium text-accent transition-colors hover:text-accent-strong"
          >
            Inspect
            <ArrowRight className="h-3.5 w-3.5" aria-hidden />
          </Link>
        </span>
      </div>
    </article>
  );
}

export function ComponentExplorer({ catalog = CATALOG_COMPONENTS }: { catalog?: CatalogComponent[] }) {
  const [query, setQuery] = useState("");
  const [discipline, setDiscipline] = useState<CatalogDiscipline | "all">("all");
  const [group, setGroup] = useState<CatalogGroup | "all">("all");
  const [manufacturer, setManufacturer] = useState<string>("all");
  const [voltageText, setVoltageText] = useState("");
  const [category, setCategory] = useState<string>("all");
  const [verification, setVerification] = useState<CatalogVerificationStatus | "all">("all");
  const [protocol, setProtocol] = useState<CommunicationProtocol | "all">("all");
  const [sort, setSort] = useState<CatalogSort>("name");
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const voltageV = voltageText.trim() !== "" && Number.isFinite(Number(voltageText)) ? Number(voltageText) : null;

  const stats = useMemo(() => catalogStats(catalog), [catalog]);
  const manufacturers = useMemo(() => listCatalogManufacturers(catalog), [catalog]);
  const categoryOptions = useMemo(
    () =>
      CATALOG_CATEGORIES.filter(
        (item) =>
          (discipline === "all" || item.disciplines.includes(discipline)) &&
          (group === "all" || getCategoryGroup(item.id) === group) &&
          catalog.some((component) => component.category === item.id),
      ),
    [catalog, discipline, group],
  );

  const results = useMemo(() => {
    const filtered = filterCatalog(catalog, {
      query,
      discipline,
      group,
      manufacturer,
      voltageV,
      category,
      verification,
      protocol,
    });
    return sortCatalog(filtered, sort, { query });
  }, [catalog, query, discipline, group, manufacturer, voltageV, category, verification, protocol, sort]);

  // Pagination resets whenever any filter changes, without an effect cascading a render.
  const filterKey = [query, discipline, group, manufacturer, voltageText, category, verification, protocol, sort].join("\u0000");
  const [pageState, setPageState] = useState<{ key: string; page: number }>({ key: filterKey, page: 0 });
  const page = pageState.key === filterKey ? pageState.page : 0;
  const setPage = (updater: number | ((current: number) => number)) => {
    const next = typeof updater === "function" ? updater(page) : updater;
    setPageState({ key: filterKey, page: Math.max(0, next) });
  };
  const pageCount = Math.max(1, Math.ceil(results.length / PAGE_SIZE));
  const safePage = Math.min(page, pageCount - 1);
  const visible = results.slice(safePage * PAGE_SIZE, (safePage + 1) * PAGE_SIZE);
  const start = results.length === 0 ? 0 : safePage * PAGE_SIZE + 1;
  const end = Math.min(results.length, (safePage + 1) * PAGE_SIZE);

  const activeFilterCount =
    (query.trim() ? 1 : 0) +
    (discipline !== "all" ? 1 : 0) +
    (group !== "all" ? 1 : 0) +
    (manufacturer !== "all" ? 1 : 0) +
    (voltageV != null ? 1 : 0) +
    (category !== "all" ? 1 : 0) +
    (verification !== "all" ? 1 : 0) +
    (protocol !== "all" ? 1 : 0);

  function resetFilters() {
    setQuery("");
    setDiscipline("all");
    setGroup("all");
    setManufacturer("all");
    setVoltageText("");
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
      <div className="overflow-hidden rounded-xl border border-line bg-surface shadow-[var(--shadow-panel)]">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-shell/50 px-3.5 py-2.5">
          <p className="flex items-center gap-2 font-mono text-[10px] font-medium uppercase tracking-[0.12em] text-ink-faint">
            <SlidersHorizontal className="h-3.5 w-3.5 text-ink-faint" aria-hidden />
            Catalog filters
          </p>
          <span className="font-mono text-[10px] text-ink-faint">
            {results.length}/{stats.total} records
          </span>
        </div>
        <div className="grid gap-2.5 p-3 sm:grid-cols-2 lg:grid-cols-12">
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
            placeholder="Search name, maker, model, or spec like 5V…"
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
        <div className="lg:col-span-3">
          <label htmlFor="catalog-group" className="sr-only">
            Component group
          </label>
          <Select
            id="catalog-group"
            value={group}
            onChange={(event) => {
              const next = event.target.value as CatalogGroup | "all";
              setGroup(next);
              if (next !== "all" && category !== "all" && getCategoryGroup(category) !== next) setCategory("all");
            }}
          >
            <option value="all">All groups</option>
            {CATALOG_GROUPS.map((item) => (
              <option key={item} value={item}>
                {CATALOG_GROUP_LABELS[item]}
              </option>
            ))}
          </Select>
        </div>
        <div className="lg:col-span-2">
          <label htmlFor="catalog-manufacturer" className="sr-only">
            Manufacturer
          </label>
          <Select
            id="catalog-manufacturer"
            value={manufacturer}
            onChange={(event) => setManufacturer(event.target.value)}
          >
            <option value="all">All manufacturers</option>
            {manufacturers.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </Select>
        </div>
        <div className="lg:col-span-2">
          <label htmlFor="catalog-voltage" className="sr-only">
            Operating voltage (V)
          </label>
          <Input
            id="catalog-voltage"
            type="number"
            inputMode="decimal"
            value={voltageText}
            onChange={(event) => setVoltageText(event.target.value)}
            placeholder="Voltage (V), e.g. 5"
          />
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
              <option value="relevance">Sort: relevance</option>
              <option value="name">Sort: name</option>
              <option value="manufacturer">Sort: manufacturer</option>
              <option value="price">Sort: price</option>
              <option value="weight">Sort: weight</option>
              <option value="recently-added">Sort: recently added</option>
              <option value="category">Sort: category</option>
              <option value="verification">Sort: verification</option>
            </Select>
          </div>
        </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <SlidersHorizontal className="h-3.5 w-3.5 text-ink-faint" aria-hidden />
          <p className="text-xs text-ink-muted" aria-live="polite">
            Showing <span className="font-medium text-ink">{start}–{end}</span> of {results.length}{" "}
            matching components ({stats.total} total)
          </p>
          <span className="hidden text-ink-faint sm:inline">·</span>
          <p className="w-full text-xs text-ink-faint sm:w-auto">
            {stats.byVerification.verified} verified · {stats.byVerification["partially-verified"]} partially
            verified · {stats.byVerification.estimated} estimated · {stats.byVerification.unverified} unverified generic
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
        <div className="overflow-hidden rounded-md border border-line bg-surface">
          <div className="hidden grid-cols-[minmax(0,1.5fr)_minmax(0,1.15fr)_150px_170px] gap-5 border-b border-line bg-shell/50 px-5 py-2.5 font-mono text-[10px] font-medium uppercase tracking-[0.12em] text-ink-faint lg:grid">
            <span>Part</span>
            <span>Key specifications</span>
            <span>Reference price</span>
            <span>Status &amp; review</span>
          </div>
          <div className="divide-y divide-line">
            {visible.map((component) => (
              <ComponentCard
                key={component.id}
                component={component}
                compareChecked={compareIds.includes(component.id)}
                compareDisabled={compareIds.length >= MAX_COMPARE}
                onToggleCompare={() => toggleCompare(component.id)}
              />
            ))}
          </div>
        </div>
      )}

      {results.length > PAGE_SIZE ? (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="font-mono text-[11px] text-ink-faint">
            Page {safePage + 1} of {pageCount}
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setPage((current) => Math.max(0, current - 1))}
              disabled={safePage === 0}
              aria-label="Previous page"
              className={buttonClasses({ variant: "secondary", size: "sm" })}
            >
              Previous page
            </button>
            <button
              type="button"
              onClick={() => setPage((current) => Math.min(pageCount - 1, current + 1))}
              disabled={safePage >= pageCount - 1}
              aria-label="Next page"
              className={buttonClasses({ variant: "secondary", size: "sm" })}
            >
              Next page
            </button>
          </div>
        </div>
      ) : null}

      <div className="rounded-md border border-line bg-surface-subtle p-4">
        <p className="font-mono text-[11px] tracking-[0.01em] text-ink-faint">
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
