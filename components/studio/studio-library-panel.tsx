"use client";

import { useMemo, useState, type DragEvent } from "react";
import { Box, ChevronDown, GripVertical, Plus, Search, X } from "lucide-react";
import type { CatalogComponent } from "@/types/catalog";
import {
  CATALOG_CATEGORIES,
  CATALOG_COMPONENTS,
  CATALOG_VERIFICATION_LABELS,
  categoriesForGroup,
  getCategoryGroup,
  getComponentSubcategory,
  listCatalogManufacturers,
  listCatalogMaterials,
} from "@/lib/catalog";
import { getCatalogAlternatives } from "@/lib/catalog/alternatives";
import {
  STUDIO_LIBRARY_GROUPS,
  catalogCategoryLabel,
  componentMassG,
  componentMassLabel,
  componentPriceLabel,
  componentSpecLines,
  type StudioLibraryFilterState,
  type StudioLibrarySort,
} from "@/lib/studio/library";
import { describeStudioGeometry, geometryStatusNote } from "@/lib/studio/geometry";
import { StudioCategoryIcon } from "./studio-panels";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils/format";

export const STUDIO_LIBRARY_PAGE_SIZE = 24;

export interface StudioLibraryPanelProps {
  query: string;
  onQueryChange: (value: string) => void;
  groupId: string;
  onGroupChange: (value: string) => void;
  categoryId: string;
  onCategoryChange: (value: string) => void;
  filters: StudioLibraryFilterState;
  onFiltersChange: (value: StudioLibraryFilterState) => void;
  sort: StudioLibrarySort;
  onSortChange: (value: StudioLibrarySort) => void;
  results: ReadonlyArray<CatalogComponent>;
  previewComponent: CatalogComponent | null;
  onPreview: (componentId: string) => void;
  onClosePreview: () => void;
  onAdd: (componentId: string) => void;
  onDragStart: (event: DragEvent<HTMLElement>, componentId: string) => void;
  onClosePanel?: () => void;
}

const SORT_OPTIONS: { id: StudioLibrarySort; label: string }[] = [
  { id: "relevance", label: "Relevance" },
  { id: "name", label: "Name" },
  { id: "manufacturer", label: "Manufacturer" },
  { id: "price", label: "Price (unknown last)" },
  { id: "weight", label: "Weight (unknown last)" },
  { id: "recently-added", label: "Recently added" },
];

function numberOrNull(value: string): number | null {
  if (value.trim() === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function FilterNumber({
  id,
  label,
  value,
  placeholder,
  onChange,
}: {
  id: string;
  label: string;
  value: number | null | undefined;
  placeholder?: string;
  onChange: (value: number | null) => void;
}) {
  return (
    <label htmlFor={id} className="block min-w-0">
      <span className="block font-mono text-[10px] text-ink-faint">{label}</span>
      <input
        id={id}
        type="number"
        inputMode="decimal"
        value={value ?? ""}
        placeholder={placeholder}
        onChange={(event) => onChange(numberOrNull(event.target.value))}
        className="mt-1 min-h-9 w-full rounded border border-line bg-surface-subtle px-2 py-1.5 text-xs text-ink placeholder:text-ink-faint focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
      />
    </label>
  );
}

export function StudioLibraryPanel({
  query,
  onQueryChange,
  groupId,
  onGroupChange,
  categoryId,
  onCategoryChange,
  filters,
  onFiltersChange,
  sort,
  onSortChange,
  results,
  previewComponent,
  onPreview,
  onClosePreview,
  onAdd,
  onDragStart,
  onClosePanel,
}: StudioLibraryPanelProps) {
  const [filtersOpen, setFiltersOpen] = useState(false);
  // Reset pagination implicitly when the query, scope, filters, or sort change.
  const filterKey = [query, groupId, categoryId, sort, JSON.stringify(filters)].join("\u0000");
  const [pageState, setPageState] = useState<{ key: string; page: number }>({ key: filterKey, page: 0 });
  const page = pageState.key === filterKey ? pageState.page : 0;
  const setPage = (updater: number | ((current: number) => number)) => {
    const next = typeof updater === "function" ? updater(page) : updater;
    setPageState({ key: filterKey, page: Math.max(0, next) });
  };

  const group =
    groupId !== "all"
      ? STUDIO_LIBRARY_GROUPS.find((entry) => entry.id === groupId)?.catalogGroup ?? null
      : null;
  const categories = useMemo(() => {
    if (!group) return CATALOG_CATEGORIES.filter((item) => CATALOG_COMPONENTS.some((component) => component.category === item.id));
    return categoriesForGroup(group).filter((item) => CATALOG_COMPONENTS.some((component) => component.category === item.id));
  }, [group]);

  const scope = useMemo(
    () =>
      CATALOG_COMPONENTS.filter((component) => {
        if (group && getCategoryGroup(component.category) !== group) return false;
        if (categoryId !== "all" && component.category !== categoryId) return false;
        return true;
      }),
    [group, categoryId],
  );
  const manufacturers = useMemo(() => listCatalogManufacturers(scope), [scope]);
  const componentTypes = useMemo(
    () => Array.from(new Set(scope.map((component) => getComponentSubcategory(component)))).sort((a, b) => a.localeCompare(b)),
    [scope],
  );
  const materials = useMemo(() => listCatalogMaterials(scope), [scope]);

  const pageCount = Math.max(1, Math.ceil(results.length / STUDIO_LIBRARY_PAGE_SIZE));
  const safePage = Math.min(page, pageCount - 1);
  const visible = results.slice(safePage * STUDIO_LIBRARY_PAGE_SIZE, (safePage + 1) * STUDIO_LIBRARY_PAGE_SIZE);
  const start = results.length === 0 ? 0 : safePage * STUDIO_LIBRARY_PAGE_SIZE + 1;
  const end = Math.min(results.length, (safePage + 1) * STUDIO_LIBRARY_PAGE_SIZE);

  const previewGeometry = previewComponent ? describeStudioGeometry(previewComponent) : null;
  const previewSpecs = previewComponent ? componentSpecLines(previewComponent, 5) : [];
  const alternatives = useMemo(
    () => (previewComponent ? getCatalogAlternatives(previewComponent, { limit: 3 }) : []),
    [previewComponent],
  );

  const hasActiveFilters =
    query.trim() !== "" ||
    groupId !== "all" ||
    categoryId !== "all" ||
    Object.values(filters).some((value) => value != null && value !== "" && value !== "all");

  const updateFilter = (patch: Partial<StudioLibraryFilterState>) => {
    onFiltersChange({ ...filters, ...patch });
  };

  const clearFilters = () => {
    onQueryChange("");
    onGroupChange("all");
    onCategoryChange("all");
    onFiltersChange({});
  };

  const showVoltage =
    group === null ||
    ["electronics", "motors-actuators", "sensors-instrumentation", "power-systems", "robotics-motion", "aerospace", "environmental"].includes(group);
  const showMotionFilters = group === "motors-actuators" || group === "robotics-motion" || modelGroupIncludesMotors(categoryId);
  const showMaterial = group === "mechanical" || group === "structural-materials" || group === "robotics-motion";
  const showStructureFilters = group === "structural-materials";

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center justify-between gap-2 border-b border-line bg-shell/35 px-3 py-3">
        <div className="flex items-center gap-2">
          <span className="flex h-6 w-6 items-center justify-center rounded-md border border-accent/25 bg-accent/10">
            <Box className="h-3.5 w-3.5 text-accent" aria-hidden />
          </span>
          <h2 className="font-mono text-[10.5px] font-medium tracking-[0.09em] text-ink">COMPONENT LIBRARY</h2>
        </div>
        {onClosePanel ? (
          <button
            type="button"
            onClick={onClosePanel}
            aria-label="Close component library"
            className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-line text-ink-muted hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45 lg:hidden"
          >
            <X className="h-4 w-4" aria-hidden />
          </button>
        ) : null}
      </div>

      <div className="space-y-2.5 border-b border-line p-3">
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-faint" aria-hidden />
          <input
            id="studio-component-search"
            type="search"
            value={query}
            onChange={(event) => onQueryChange(event.target.value)}
            aria-label="Search components"
            placeholder="Search name, maker, model, spec…"
            className="min-h-10 w-full rounded-lg border border-line bg-surface-subtle py-2 pl-8 pr-2.5 text-xs text-ink shadow-[0_1px_0_0_rgb(255_255_255/0.02)_inset] placeholder:text-ink-faint transition-[border-color,box-shadow] hover:border-line-strong focus:border-accent/60 focus:outline-none focus:ring-2 focus:ring-accent/15"
          />
        </div>
        <div className="grid grid-cols-2 gap-2">
          <div>
            <label htmlFor="studio-component-group" className="sr-only">
              Component group
            </label>
            <select
              id="studio-component-group"
              value={groupId}
              onChange={(event) => onGroupChange(event.target.value)}
              aria-label="Component group"
              className="min-h-10 w-full rounded-lg border border-line bg-surface-subtle px-2 text-xs text-ink transition-colors hover:border-line-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45"
            >
              <option value="all">All groups</option>
              {STUDIO_LIBRARY_GROUPS.map((entry) => (
                <option key={entry.id} value={entry.id}>
                  {entry.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="studio-component-category" className="sr-only">
              Component category
            </label>
            <select
              id="studio-component-category"
              value={categoryId}
              onChange={(event) => onCategoryChange(event.target.value)}
              aria-label="Component category"
              className="min-h-10 w-full rounded-lg border border-line bg-surface-subtle px-2 text-xs text-ink transition-colors hover:border-line-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45"
            >
              <option value="all">All categories</option>
              {categories.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.label}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <div>
            <label htmlFor="studio-component-sort" className="sr-only">
              Sort components
            </label>
            <select
              id="studio-component-sort"
              value={sort}
              onChange={(event) => onSortChange(event.target.value as StudioLibrarySort)}
              aria-label="Sort components"
              className="min-h-9 w-full rounded-lg border border-line bg-surface-subtle px-2 text-[11px] text-ink transition-colors hover:border-line-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45"
            >
              {SORT_OPTIONS.map((option) => (
                <option key={option.id} value={option.id}>
                  Sort: {option.label}
                </option>
              ))}
            </select>
          </div>
          <button
            type="button"
            onClick={() => setFiltersOpen((open) => !open)}
            aria-expanded={filtersOpen}
            className="inline-flex min-h-9 items-center justify-between gap-1 rounded-md border border-line bg-surface-subtle px-2.5 text-[11px] text-ink-muted transition-colors hover:border-line-strong hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45"
          >
            Filters
            {hasActiveFilters ? (
              <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-accent" />
            ) : null}
            <ChevronDown className={cn("h-3.5 w-3.5 transition-transform", filtersOpen && "rotate-180")} aria-hidden />
          </button>
        </div>

        {filtersOpen ? (
          <div className="space-y-2.5 rounded-lg border border-line bg-surface-subtle/60 p-2.5" aria-label="Component filters">
            <div className="grid grid-cols-2 gap-2">
              <label className="block min-w-0">
                <span className="block font-mono text-[10px] text-ink-faint">Manufacturer</span>
                <select
                  aria-label="Manufacturer"
                  value={filters.manufacturer ?? "all"}
                  onChange={(event) => updateFilter({ manufacturer: event.target.value })}
                  className="mt-1 min-h-9 w-full rounded border border-line bg-surface-subtle px-1.5 text-[11px] text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
                >
                  <option value="all">All manufacturers</option>
                  {manufacturers.map((manufacturer) => (
                    <option key={manufacturer} value={manufacturer}>
                      {manufacturer}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block min-w-0">
                <span className="block font-mono text-[10px] text-ink-faint">Component type</span>
                <select
                  aria-label="Component type"
                  value={filters.componentType ?? "all"}
                  onChange={(event) => updateFilter({ componentType: event.target.value })}
                  className="mt-1 min-h-9 w-full rounded border border-line bg-surface-subtle px-1.5 text-[11px] text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
                >
                  <option value="all">All types</option>
                  {componentTypes.map((type) => (
                    <option key={type} value={type}>
                      {type}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            {showVoltage ? (
              <FilterNumber
                id="studio-filter-voltage"
                label="Operating voltage (V)"
                value={filters.voltageV}
                placeholder="e.g. 5"
                onChange={(value) => updateFilter({ voltageV: value })}
              />
            ) : null}
            <div className="grid grid-cols-2 gap-2">
              <FilterNumber
                id="studio-filter-min-weight"
                label="Min weight (g)"
                value={filters.minWeightG}
                onChange={(value) => updateFilter({ minWeightG: value })}
              />
              <FilterNumber
                id="studio-filter-max-weight"
                label="Max weight (g)"
                value={filters.maxWeightG}
                onChange={(value) => updateFilter({ maxWeightG: value })}
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <FilterNumber
                id="studio-filter-min-price"
                label="Min price (USD)"
                value={filters.minPriceUsd}
                onChange={(value) => updateFilter({ minPriceUsd: value })}
              />
              <FilterNumber
                id="studio-filter-max-price"
                label="Max price (USD)"
                value={filters.maxPriceUsd}
                onChange={(value) => updateFilter({ maxPriceUsd: value })}
              />
            </div>
            {showMotionFilters ? (
              <div className="grid grid-cols-2 gap-2">
                <FilterNumber
                  id="studio-filter-min-rpm"
                  label="Min speed (rpm)"
                  value={filters.minRpm}
                  onChange={(value) => updateFilter({ minRpm: value })}
                />
                <FilterNumber
                  id="studio-filter-min-torque"
                  label="Min torque (kg·cm)"
                  value={filters.minTorqueKgCm}
                  onChange={(value) => updateFilter({ minTorqueKgCm: value })}
                />
              </div>
            ) : null}
            {showMaterial ? (
              <label className="block min-w-0">
                <span className="block font-mono text-[10px] text-ink-faint">Material</span>
                <select
                  aria-label="Material"
                  value={filters.material ?? "all"}
                  onChange={(event) => updateFilter({ material: event.target.value })}
                  className="mt-1 min-h-9 w-full rounded border border-line bg-surface-subtle px-1.5 text-[11px] text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
                >
                  <option value="all">All materials</option>
                  {materials.map((material) => (
                    <option key={material} value={material}>
                      {material}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}
            {showStructureFilters ? (
              <div className="grid grid-cols-2 gap-2">
                <FilterNumber
                  id="studio-filter-max-density"
                  label="Max density (kg/m³)"
                  value={filters.maxDensityKgM3}
                  onChange={(value) => updateFilter({ maxDensityKgM3: value })}
                />
                <FilterNumber
                  id="studio-filter-min-tensile"
                  label="Min tensile (MPa)"
                  value={filters.minTensileStrengthMpa}
                  onChange={(value) => updateFilter({ minTensileStrengthMpa: value })}
                />
              </div>
            ) : null}
            {hasActiveFilters ? (
              <Button size="sm" variant="secondary" className="min-h-9 w-full" onClick={clearFilters}>
                Clear filters
              </Button>
            ) : null}
          </div>
        ) : null}

        <p className="font-mono text-[10px] text-ink-faint" role="status" aria-live="polite">
          {results.length === 0
            ? "0 components"
            : `${results.length} ${results.length === 1 ? "component" : "components"} · showing ${start}–${end}`}
        </p>
      </div>

      {previewComponent && previewGeometry ? (
        <section
          aria-label={`Component preview: ${previewComponent.name}`}
          className="animate-pop-in max-h-[52%] shrink-0 overflow-y-auto border-b border-accent/30 bg-[linear-gradient(180deg,rgb(232_121_50/0.055),transparent_120px)] bg-surface-raised/60 p-3 scrollbar-subtle"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="text-[13px] font-semibold leading-snug text-ink">{previewComponent.name}</p>
              <p className="mt-0.5 text-[11px] text-ink-faint">
                {[previewComponent.manufacturer, previewComponent.model].filter(Boolean).join(" · ") || "Manufacturer not specified"}
              </p>
              <p className="mt-0.5 text-[10px] text-ink-faint">
                {catalogCategoryLabel(previewComponent.category)} · {getComponentSubcategory(previewComponent)}
              </p>
            </div>
            <button
              type="button"
              onClick={onClosePreview}
              aria-label="Close component preview"
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-line text-ink-muted hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45"
            >
              <X className="h-3.5 w-3.5" aria-hidden />
            </button>
          </div>
          <p className="mt-2 text-[11px] leading-relaxed text-ink-muted">{previewComponent.description}</p>
          <div className="mt-2 flex flex-wrap items-center gap-1.5 font-mono text-[10px] text-ink-faint">
            <span className="rounded border border-line bg-surface-subtle px-1.5 py-0.5">
              {CATALOG_VERIFICATION_LABELS[previewComponent.verificationStatus]}
            </span>
            <span className="rounded border border-line bg-surface-subtle px-1.5 py-0.5">
              Placeholder preview
            </span>
            <span className="rounded border border-line bg-surface-subtle px-1.5 py-0.5">
              Geometry: {previewGeometry.family} ({previewGeometry.geometryConfidence})
            </span>
          </div>
          <dl className="mt-2.5 grid grid-cols-2 gap-x-3 gap-y-2 text-[11px]">
            <div className="col-span-2">
              <dt className="font-mono text-[10px] uppercase tracking-[0.08em] text-ink-faint">Dimensions</dt>
              <dd className="mt-0.5 leading-relaxed text-ink-muted">{previewGeometry.dimensionsLabel}</dd>
            </div>
            <div>
              <dt className="font-mono text-[10px] uppercase tracking-[0.08em] text-ink-faint">Weight</dt>
              <dd className="mt-0.5 text-ink-muted">{componentMassLabel(previewComponent)}</dd>
            </div>
            <div>
              <dt className="font-mono text-[10px] uppercase tracking-[0.08em] text-ink-faint">Price</dt>
              <dd className="mt-0.5 text-ink-muted">{componentPriceLabel(previewComponent)}</dd>
            </div>
            {previewSpecs.map((spec, index) => (
              <div key={`${spec.label}-${index}`} className="col-span-2">
                <dt className="font-mono text-[10px] uppercase tracking-[0.08em] text-ink-faint">{spec.label}</dt>
                <dd className="mt-0.5 leading-relaxed text-ink-muted">{spec.value}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-2 text-[10px] leading-relaxed text-ink-faint">{geometryStatusNote(previewGeometry)}</p>

          {previewComponent.sources.length > 0 ? (
            <div className="mt-2.5">
              <p className="font-mono text-[10px] uppercase tracking-[0.08em] text-ink-faint">Sources</p>
              <ul className="mt-1 space-y-0.5">
                {previewComponent.sources.slice(0, 3).map((source) => (
                  <li key={source.id} className="truncate text-[10px] text-ink-muted">
                    {source.url ? (
                      <a
                        href={source.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-info underline decoration-info/40 underline-offset-2 hover:text-ink"
                      >
                        {source.publisher} — {source.title}
                      </a>
                    ) : (
                      `${source.publisher} — ${source.title}`
                    )}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {previewComponent.operatingRequirements.length > 0 || previewComponent.compatibilityConstraints.length > 0 ? (
            <div className="mt-2.5">
              <p className="font-mono text-[10px] uppercase tracking-[0.08em] text-ink-faint">Requirements & constraints</p>
              <ul className="mt-1 space-y-0.5">
                {[...previewComponent.operatingRequirements.slice(0, 2), ...previewComponent.compatibilityConstraints.slice(0, 2)].map((line) => (
                  <li key={line} className="text-[10px] leading-relaxed text-ink-muted">
                    {line}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {alternatives.length > 0 ? (
            <div className="mt-2.5">
              <p className="font-mono text-[10px] uppercase tracking-[0.08em] text-ink-faint">Alternatives to compare</p>
              <ul className="mt-1 space-y-1.5">
                {alternatives.map((alternative) => (
                  <li key={alternative.component.id} className="rounded border border-line bg-surface-subtle p-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-[11px] font-medium text-ink">{alternative.component.name}</p>
                        <p className="truncate text-[10px] text-ink-faint">
                          {[alternative.component.manufacturer, alternative.component.model].filter(Boolean).join(" · ") || "Manufacturer not specified"}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => onPreview(alternative.component.id)}
                        className="shrink-0 rounded border border-line px-1.5 py-0.5 text-[10px] text-accent hover:border-accent/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45"
                      >
                        Inspect
                      </button>
                    </div>
                    {alternative.tradeoffs.length > 0 ? (
                      <ul className="mt-1 space-y-0.5">
                        {alternative.tradeoffs.slice(0, 3).map((tradeoff) => (
                          <li key={tradeoff} className="text-[10px] leading-relaxed text-ink-muted">
                            {tradeoff}
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="mt-1 text-[10px] text-ink-faint">No comparable specs recorded for a tradeoff summary.</p>
                    )}
                  </li>
                ))}
              </ul>
              <p className="mt-1 text-[10px] leading-relaxed text-ink-faint">
                Alternatives are suggestions only. FORGE does not replace parts automatically; confirm requirements before substituting.
              </p>
            </div>
          ) : null}

          <Button
            size="sm"
            className="mt-3 min-h-10 w-full"
            onClick={() => onAdd(previewComponent.id)}
          >
            <Plus className="h-3.5 w-3.5" aria-hidden />
            Add to workspace
          </Button>
        </section>
      ) : null}

      <div className="min-h-0 flex-1 overflow-y-auto p-2 scrollbar-subtle">
        {results.length === 0 ? (
          <div className="rounded-md border border-dashed border-line px-3 py-5 text-center">
            <p className="text-xs font-medium text-ink">No matching components</p>
            <p className="mt-1 text-[11px] leading-relaxed text-ink-faint">
              Try a different search, group, or filter.
            </p>
            {hasActiveFilters ? (
              <Button size="sm" variant="secondary" className="mt-2.5" onClick={clearFilters}>
                Clear filters
              </Button>
            ) : null}
          </div>
        ) : (
          <ul className="space-y-1" aria-label="Catalog components">
            {visible.map((component) => {
              const selected = previewComponent?.id === component.id;
              const specs = componentSpecLines(component, 2);
              return (
                <li
                  key={component.id}
                  draggable
                  data-component-id={component.id}
                  onDragStart={(event) => onDragStart(event, component.id)}
                  className={cn(
                    "group flex cursor-grab items-stretch rounded-lg border transition-colors active:cursor-grabbing",
                    selected
                      ? "border-accent/50 bg-accent/[0.08] shadow-[0_1px_0_0_rgb(255_255_255/0.03)_inset]"
                      : "border-transparent hover:border-line hover:bg-surface-raised/60",
                  )}
                >
                  <button
                    type="button"
                    onClick={() => onPreview(component.id)}
                    aria-pressed={selected}
                    aria-label={`Inspect ${component.name}`}
                    className="flex min-h-14 min-w-0 flex-1 items-center gap-2.5 rounded-md px-2 py-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45"
                  >
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-line bg-surface-subtle text-ink-muted transition-colors group-hover:border-accent/30 group-hover:text-accent">
                      <StudioCategoryIcon category={component.category} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-xs font-medium text-ink">{component.name}</span>
                      <span className="mt-0.5 block truncate text-[10px] text-ink-faint">
                        {[component.manufacturer, component.model].filter(Boolean).join(" · ") || getComponentSubcategory(component)}
                      </span>
                      <span className="mt-0.5 block truncate text-[10px] text-ink-faint">
                        {catalogCategoryLabel(component.category)}
                        {specs.length > 0
                          ? ` · ${specs.map((spec) => `${spec.label}: ${spec.value}`).join(" · ")}`
                          : ""}
                      </span>
                      <span className="mt-0.5 flex flex-wrap gap-x-2 font-mono text-[10px] text-ink-faint">
                        <span>{componentMassG(component) != null ? componentMassLabel(component) : "Weight unknown"}</span>
                        <span>{componentPriceLabel(component)}</span>
                      </span>
                    </span>
                  </button>
                  <span
                    className="flex w-6 shrink-0 items-center justify-center text-ink-faint"
                    aria-hidden
                    title="Drag into the viewport"
                  >
                    <GripVertical className="h-3.5 w-3.5" />
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {results.length > STUDIO_LIBRARY_PAGE_SIZE ? (
        <div className="flex shrink-0 items-center justify-between gap-2 border-t border-line px-3 py-2">
          <Button
            size="sm"
            variant="secondary"
            className="min-h-9"
            disabled={safePage === 0}
            onClick={() => setPage((current) => Math.max(0, current - 1))}
            aria-label="Previous page"
          >
            Previous
          </Button>
          <span className="font-mono text-[10px] text-ink-faint">
            Page {safePage + 1} of {pageCount}
          </span>
          <Button
            size="sm"
            variant="secondary"
            className="min-h-9"
            disabled={safePage >= pageCount - 1}
            onClick={() => setPage((current) => Math.min(pageCount - 1, current + 1))}
            aria-label="Next page"
          >
            Next
          </Button>
        </div>
      ) : null}
    </div>
  );
}

function modelGroupIncludesMotors(categoryId: string): boolean {
  return ["dc-motor", "servo-motor", "stepper-motor", "actuator", "motor-driver", "motor-controller"].includes(categoryId);
}
