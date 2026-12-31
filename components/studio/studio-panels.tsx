"use client";

import { useEffect, useRef, useState, type DragEvent, type ReactNode } from "react";
import {
  Battery,
  Box,
  Cable,
  CircleDollarSign,
  Cog,
  Copy,
  Cpu,
  GripVertical,
  Plus,
  Radio,
  RefreshCw,
  Scale,
  Search,
  Trash2,
  Wrench,
  X,
} from "lucide-react";
import type { CatalogComponent } from "@/types/catalog";
import type {
  StudioComponentInstance,
  StudioConnection,
  StudioSaveStatus,
  StudioValidationIssue,
  StudioVector3,
} from "@/types/studio";
import type { StudioDesignSummary, StudioDocument } from "@/lib/studio/design";
import type { StudioAnalysis, StudioConnectionAnalysis } from "@/lib/studio/analysis";
import {
  StudioComponentEngineeringSection,
  StudioConnectionProperties,
} from "./studio-engineering";
import {
  STUDIO_COORDINATE_NOTE,
  STUDIO_SNAP_INCREMENTS,
} from "@/lib/studio/design";
import {
  STUDIO_LIBRARY_CATEGORIES,
  catalogCategoryLabel,
  componentMassG,
  getStudioCatalogComponent,
  componentMassLabel,
  componentPriceLabel,
  componentSpecLines,
  filterStudioComponents,
  formatStudioCost,
  formatStudioMass,
} from "@/lib/studio/library";
import {
  describeStudioGeometry,
  geometryStatusNote,
  type StudioGeometryDescriptor,
} from "@/lib/studio/geometry";
import { CATALOG_VERIFICATION_LABELS } from "@/lib/catalog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { cn } from "@/lib/utils/format";

export const STUDIO_COMPONENT_MIME = "application/x-forge-component";

export function StudioCategoryIcon({
  category,
  className,
}: {
  category: string | null | undefined;
  className?: string;
}) {
  const base = className ?? "h-4 w-4";
  if (!category) return <Box className={base} aria-hidden />;
  if (["dc-motor", "servo-motor", "stepper-motor", "actuator"].includes(category)) {
    return <Cog className={base} aria-hidden />;
  }
  if (["battery", "power-supply", "charging-module", "battery-management"].includes(category)) {
    return <Battery className={base} aria-hidden />;
  }
  if (["connector"].includes(category)) return <Cable className={base} aria-hidden />;
  if (
    [
      "sensor",
      "encoder",
      "inertial-sensor",
      "pressure-sensor",
      "temperature-sensor",
      "humidity-sensor",
      "air-quality-sensor",
      "water-quality-sensor",
      "flow-sensor",
    ].includes(category)
  ) {
    return <Radio className={base} aria-hidden />;
  }
  if (
    [
      "development-board",
      "microcontroller",
      "flight-controller",
      "data-acquisition",
      "environmental-controller",
      "motor-controller",
      "motor-driver",
      "voltage-regulator",
      "resistor",
      "capacitor",
      "transistor",
      "communication-module",
    ].includes(category)
  ) {
    return <Cpu className={base} aria-hidden />;
  }
  if (["structural-material", "frame", "chassis", "fastener", "shaft", "wheel", "gear", "bearing"].includes(category)) {
    return <Wrench className={base} aria-hidden />;
  }
  return <Box className={base} aria-hidden />;
}

function formatKnownTotal(
  value: number,
  unknownCount: number,
  formatter: (value: number) => string,
): string {
  if (unknownCount === 0) return formatter(value);
  if (value > 0) return `${formatter(value)} + ${unknownCount} unknown`;
  return `Unknown (${unknownCount} ${unknownCount === 1 ? "component" : "components"})`;
}

export interface ComponentLibraryPanelProps {
  query: string;
  onQueryChange: (value: string) => void;
  categoryId: string;
  onCategoryChange: (value: string) => void;
  results: ReadonlyArray<CatalogComponent>;
  previewComponent: CatalogComponent | null;
  onPreview: (componentId: string) => void;
  onClosePreview: () => void;
  onAdd: (componentId: string) => void;
  onDragStart: (event: DragEvent<HTMLElement>, componentId: string) => void;
  onClosePanel?: () => void;
}

export function ComponentLibraryPanel({
  query,
  onQueryChange,
  categoryId,
  onCategoryChange,
  results,
  previewComponent,
  onPreview,
  onClosePreview,
  onAdd,
  onDragStart,
  onClosePanel,
}: ComponentLibraryPanelProps) {
  const previewGeometry = previewComponent ? describeStudioGeometry(previewComponent) : null;
  const previewSpecs = previewComponent ? componentSpecLines(previewComponent, 4) : [];

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center justify-between gap-2 border-b border-line px-3 py-3">
        <div className="flex items-center gap-2">
          <Box className="h-4 w-4 text-accent" aria-hidden />
          <h2 className="font-mono text-[11px] font-medium tracking-[0.08em] text-ink">COMPONENT LIBRARY</h2>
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
            placeholder="Search components"
            className="min-h-10 w-full rounded-md border border-line bg-surface-subtle py-2 pl-8 pr-2.5 text-xs text-ink placeholder:text-ink-faint focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
          />
        </div>
        <div>
          <label htmlFor="studio-component-category" className="sr-only">
            Component category
          </label>
          <select
            id="studio-component-category"
            value={categoryId}
            onChange={(event) => onCategoryChange(event.target.value)}
            className="min-h-10 w-full rounded-md border border-line bg-surface-subtle px-2.5 text-xs text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
          >
            <option value="all">All categories</option>
            {STUDIO_LIBRARY_CATEGORIES.map((category) => (
              <option key={category.id} value={category.id}>
                {category.label}
              </option>
            ))}
          </select>
        </div>
        <p className="font-mono text-[10px] text-ink-faint" role="status" aria-live="polite">
          {results.length} {results.length === 1 ? "component" : "components"}
        </p>
      </div>

      {previewComponent && previewGeometry ? (
        <section
          aria-label={`Component preview: ${previewComponent.name}`}
          className="max-h-[46%] shrink-0 overflow-y-auto border-b border-accent/30 bg-surface-raised/70 p-3 scrollbar-subtle"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="text-[13px] font-semibold leading-snug text-ink">{previewComponent.name}</p>
              <p className="mt-0.5 text-[11px] text-ink-faint">
                {catalogCategoryLabel(previewComponent.category)}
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
          <div className="mt-2 flex items-center gap-3 rounded-md border border-line bg-surface-subtle p-2.5">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-md border border-line bg-surface text-accent">
              <StudioCategoryIcon category={previewComponent.category} className="h-6 w-6" />
            </span>
            <div className="min-w-0">
              <p className="text-[11px] font-medium text-ink">Placeholder preview</p>
              <p className="mt-0.5 text-[10px] leading-relaxed text-ink-faint">
                No catalog image. A reusable primitive model is generated in the viewport.
              </p>
            </div>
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
            {previewSpecs.map((spec) => (
              <div key={spec.label} className="col-span-2">
                <dt className="font-mono text-[10px] uppercase tracking-[0.08em] text-ink-faint">{spec.label}</dt>
                <dd className="mt-0.5 leading-relaxed text-ink-muted">{spec.value}</dd>
              </div>
            ))}
          </dl>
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
              Try a different search or category.
            </p>
            {query || categoryId !== "all" ? (
              <Button
                size="sm"
                variant="secondary"
                className="mt-2.5"
                onClick={() => {
                  onQueryChange("");
                  onCategoryChange("all");
                }}
              >
                Clear filters
              </Button>
            ) : null}
          </div>
        ) : (
          <ul className="space-y-1" aria-label="Catalog components">
            {results.map((component) => {
              const selected = previewComponent?.id === component.id;
              return (
                <li
                  key={component.id}
                  draggable
                  data-component-id={component.id}
                  onDragStart={(event) => onDragStart(event, component.id)}
                  className={cn(
                    "group flex cursor-grab items-stretch rounded-md border transition-colors active:cursor-grabbing",
                    selected
                      ? "border-accent/50 bg-accent/[0.08]"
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
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[4px] border border-line bg-surface-subtle text-ink-muted group-hover:text-accent">
                      <StudioCategoryIcon category={component.category} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-xs font-medium text-ink">{component.name}</span>
                      <span className="mt-0.5 block truncate text-[10px] text-ink-faint">
                        {catalogCategoryLabel(component.category)}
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
    </div>
  );
}

function formatInputNumber(value: number, digits = 2): string {
  const rounded = Math.round(value * 10 ** digits) / 10 ** digits;
  return String(Object.is(rounded, -0) ? 0 : rounded);
}

function NumericField({
  id,
  label,
  ariaLabel,
  value,
  step,
  onFocus,
  onChange,
  onBlur,
}: {
  id: string;
  label: string;
  ariaLabel: string;
  value: number;
  step: number;
  onFocus: () => void;
  onChange: (value: number) => void;
  onBlur: () => void;
}) {
  const [text, setText] = useState(() => formatInputNumber(value));
  const focusedRef = useRef(false);

  useEffect(() => {
    if (!focusedRef.current) setText(formatInputNumber(value));
  }, [value]);

  return (
    <div className="min-w-0">
      <label htmlFor={id} className="block font-mono text-[10px] text-ink-faint">
        {label}
      </label>
      <input
        id={id}
        type="number"
        inputMode="decimal"
        step={step}
        value={text}
        aria-label={ariaLabel}
        onFocus={() => {
          focusedRef.current = true;
          onFocus();
        }}
        onChange={(event) => {
          const nextText = event.target.value;
          setText(nextText);
          if (nextText.trim() === "") return;
          const parsed = Number(nextText);
          if (Number.isFinite(parsed)) onChange(parsed);
        }}
        onBlur={() => {
          focusedRef.current = false;
          if (text.trim() === "" || !Number.isFinite(Number(text))) {
            setText(formatInputNumber(value));
          }
          onBlur();
        }}
        className="mt-1 min-h-10 w-full rounded border border-line bg-surface-subtle px-2 py-1.5 text-xs text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
      />
    </div>
  );
}

function PropertySection({
  title,
  children,
  defaultOpen = true,
}: {
  title: string;
  children: ReactNode;
  defaultOpen?: boolean;
}) {
  return (
    <Accordion
      type="single"
      collapsible
      defaultValue={defaultOpen ? "section" : undefined}
      className="border-b border-line px-3 last:border-b-0"
    >
      <AccordionItem value="section" className="border-b-0">
        <AccordionTrigger className="py-3 font-mono text-[10px] font-medium uppercase tracking-[0.09em] text-ink-faint hover:text-ink-muted hover:no-underline [&>svg]:h-3.5 [&>svg]:w-3.5">
          {title}
        </AccordionTrigger>
        <AccordionContent className="pb-3 pt-0">{children}</AccordionContent>
      </AccordionItem>
    </Accordion>
  );
}

function PropertyRow({
  label,
  value,
  mono = false,
}: {
  label: string;
  value: ReactNode;
  mono?: boolean;
}) {
  return (
    <div className="flex items-start justify-between gap-3 py-1.5">
      <dt className="shrink-0 text-[11px] text-ink-faint">{label}</dt>
      <dd className={cn("min-w-0 text-right text-[11px] leading-relaxed text-ink", mono && "font-mono")}>{value}</dd>
    </div>
  );
}

export interface StudioPropertiesEngineeringProps {
  selectedConnection: StudioConnection | null;
  selectedConnectionAnalysis: StudioConnectionAnalysis | null;
  connectionAnalyses: ReadonlyArray<StudioConnectionAnalysis>;
  componentIssues: ReadonlyArray<StudioValidationIssue>;
  componentNames: Readonly<Record<string, string>>;
  draftSourcePointId: string | null;
  analysis: StudioAnalysis | null;
  analysisUpdating: boolean;
  analysisError: string | null;
  onOpenAnalysis: () => void;
  onStartConnectionFromPoint: (instanceId: string, pointId: string) => void;
  onSelectConnection: (connectionId: string) => void;
  onFocusIssue: (issue: StudioValidationIssue) => void;
  onClearanceCommit: (instanceId: string, value: number | null) => void;
  onRemoveConnection: (connectionId: string) => void;
  onCloseConnectionSelection: () => void;
  onSelectInstance: (instanceId: string) => void;
}

export interface PropertiesPanelProps {
  document: StudioDocument;
  summary: StudioDesignSummary;
  selectedInstance: StudioComponentInstance | null;
  snapIncrement: number;
  engineering: StudioPropertiesEngineeringProps;
  onDesignNameChange: (name: string) => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onReplaceComponent?: (instanceId: string, catalogComponentId: string) => void;
  onTransformStart: () => void;
  onTransformChange: (
    instanceId: string,
    patch: { position?: StudioVector3; rotation?: StudioVector3 },
  ) => void;
  onTransformEnd: () => void;
  onClosePanel?: () => void;
}

function ReplaceComponentControl({
  instanceId,
  currentCatalogId,
  currentName,
  onReplaceComponent,
}: {
  instanceId: string;
  currentCatalogId: string;
  currentName: string;
  onReplaceComponent: (instanceId: string, catalogComponentId: string) => void;
}) {
  const [replaceOpen, setReplaceOpen] = useState(false);
  const [replaceQuery, setReplaceQuery] = useState("");
  const [pendingReplacement, setPendingReplacement] = useState<CatalogComponent | null>(null);
  const replaceResults = replaceOpen
    ? filterStudioComponents({ query: replaceQuery })
        .filter((component) => component.id !== currentCatalogId)
        .slice(0, 6)
    : [];

  return (
    <div className="mb-2">
      {!replaceOpen ? (
        <Button
          size="sm"
          variant="secondary"
          className="min-h-10 w-full"
          onClick={() => setReplaceOpen(true)}
        >
          <RefreshCw className="h-3.5 w-3.5" aria-hidden />
          Replace component…
        </Button>
      ) : (
        <div className="space-y-2 rounded-md border border-line bg-surface-subtle p-2.5">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[11px] font-medium text-ink">Replace with a catalog part</p>
            <button
              type="button"
              onClick={() => {
                setReplaceOpen(false);
                setPendingReplacement(null);
                setReplaceQuery("");
              }}
              className="text-[11px] text-ink-muted hover:text-ink"
            >
              Cancel
            </button>
          </div>
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-faint"
              aria-hidden
            />
            <input
              type="search"
              value={replaceQuery}
              onChange={(event) => {
                setReplaceQuery(event.target.value);
                setPendingReplacement(null);
              }}
              placeholder="Search catalog parts…"
              aria-label="Search replacement catalog parts"
              className="min-h-9 w-full rounded-md border border-line bg-surface py-1.5 pl-8 pr-2 text-xs text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
            />
          </div>
          {replaceResults.length === 0 ? (
            <p className="text-[11px] leading-relaxed text-ink-faint">
              No other catalog part matches that search.
            </p>
          ) : (
            <ul className="space-y-1">
              {replaceResults.map((part) => (
                <li key={part.id}>
                  <button
                    type="button"
                    onClick={() => setPendingReplacement(part)}
                    className={cn(
                      "flex w-full flex-col rounded border px-2 py-1.5 text-left text-[11px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50",
                      pendingReplacement?.id === part.id
                        ? "border-accent/60 bg-accent/10"
                        : "border-line bg-surface hover:border-line-strong",
                    )}
                  >
                    <span className="font-medium text-ink">{part.name}</span>
                    <span className="text-ink-faint">
                      {catalogCategoryLabel(part.category)} · {part.id}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {pendingReplacement ? (
            <div className="space-y-2 rounded border border-accent/35 bg-accent/[0.06] p-2">
              <p className="text-[11px] leading-relaxed text-ink">
                Replace <span className="font-medium">{currentName}</span> with{" "}
                <span className="font-medium">{pendingReplacement.name}</span>? Position and
                rotation stay the same. BOM, budget, checks, and build tasks will update.
              </p>
              <div className="flex flex-wrap gap-2">
                <Button
                  size="sm"
                  onClick={() => {
                    onReplaceComponent(instanceId, pendingReplacement.id);
                    setReplaceOpen(false);
                    setReplaceQuery("");
                    setPendingReplacement(null);
                  }}
                >
                  Confirm replacement
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => setPendingReplacement(null)}
                >
                  Keep current
                </Button>
              </div>
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}

export function PropertiesPanel({
  document,
  summary,
  selectedInstance,
  snapIncrement,
  engineering,
  onDesignNameChange,
  onDuplicate,
  onDelete,
  onReplaceComponent,
  onTransformStart,
  onTransformChange,
  onTransformEnd,
  onClosePanel,
}: PropertiesPanelProps) {
  const selectedCatalog = selectedInstance
    ? getStudioCatalogComponent(selectedInstance.catalogComponentId)
    : null;
  const selectedGeometry: StudioGeometryDescriptor | null = selectedInstance
    ? describeStudioGeometry(selectedCatalog)
    : null;
  const selectedConnection = engineering.selectedConnection;

  function changePosition(axis: keyof StudioVector3, value: number) {
    if (!selectedInstance) return;
    onTransformChange(selectedInstance.id, {
      position: { ...selectedInstance.position, [axis]: value },
    });
  }

  function changeRotation(axis: keyof StudioVector3, value: number) {
    if (!selectedInstance) return;
    onTransformChange(selectedInstance.id, {
      rotation: { ...selectedInstance.rotation, [axis]: value },
    });
  }

  const massText = formatKnownTotal(summary.knownMassG, summary.unknownMassCount, formatStudioMass);
  const costText = formatKnownTotal(summary.knownCostUsd, summary.unknownCostCount, formatStudioCost);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center justify-between gap-2 border-b border-line bg-shell/35 px-3 py-3">
        <div className="flex items-center gap-2">
          <span className="flex h-6 w-6 items-center justify-center rounded-md border border-accent/25 bg-accent/10">
            <Wrench className="h-3.5 w-3.5 text-accent" aria-hidden />
          </span>
          <h2 className="font-mono text-[10.5px] font-medium tracking-[0.09em] text-ink">
            {selectedConnection
              ? "SELECTED CONNECTION"
              : selectedInstance
                ? "SELECTED COMPONENT"
                : "DESIGN PROPERTIES"}
          </h2>
        </div>
        {onClosePanel ? (
          <button
            type="button"
            onClick={onClosePanel}
            aria-label="Close properties"
            className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-line text-ink-muted hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45 lg:hidden"
          >
            <X className="h-4 w-4" aria-hidden />
          </button>
        ) : null}
      </div>

      {selectedConnection ? (
        <StudioConnectionProperties
          connection={selectedConnection}
          analysis={engineering.selectedConnectionAnalysis}
          componentNames={engineering.componentNames}
          analysisUpdating={engineering.analysisUpdating}
          analysisError={engineering.analysisError}
          onRemoveConnection={engineering.onRemoveConnection}
          onSelectInstance={engineering.onSelectInstance}
          onClosePanel={engineering.onCloseConnectionSelection}
        />
      ) : !selectedInstance ? (
        <div className="min-h-0 flex-1 overflow-y-auto p-3 scrollbar-subtle">
          <label htmlFor="studio-design-name" className="block text-[11px] font-medium text-ink-muted">
            Design name
          </label>
          <input
            id="studio-design-name"
            value={document.name}
            maxLength={120}
            onChange={(event) => onDesignNameChange(event.target.value)}
            className="mt-1.5 min-h-10 w-full rounded-lg border border-line bg-surface-subtle px-2.5 py-2 text-xs text-ink transition-[border-color,box-shadow] hover:border-line-strong focus:border-accent/60 focus:outline-none focus:ring-2 focus:ring-accent/15"
          />
          <dl className="mt-4 divide-y divide-line/70">
            <PropertyRow label="Placed components" value={summary.componentCount} mono />
            <PropertyRow label="Known mass" value={massText} mono />
            <PropertyRow label="Known cost" value={costText} mono />
            <PropertyRow
              label="Bounding dimensions"
              value={
                summary.boundingBoxCm
                  ? `${summary.boundingBoxCm.x.toFixed(1)} × ${summary.boundingBoxCm.y.toFixed(1)} × ${summary.boundingBoxCm.z.toFixed(1)} cm (approx.)`
                  : "Unavailable — add components"
              }
              mono={Boolean(summary.boundingBoxCm)}
            />
          </dl>
          <p className="mt-3 rounded-md border border-line bg-surface-subtle px-3 py-2.5 text-[11px] leading-relaxed text-ink-muted">
            Select a component in the viewport or library to inspect and edit its position, rotation, and catalog specifications.
          </p>
          {summary.unknownMassCount > 0 || summary.unknownCostCount > 0 ? (
            <p className="mt-2 text-[11px] leading-relaxed text-ink-faint">
              Totals are incomplete:{" "}
              {[
                summary.unknownMassCount > 0
                  ? `${summary.unknownMassCount} ${summary.unknownMassCount === 1 ? "component has" : "components have"} unknown weight`
                  : null,
                summary.unknownCostCount > 0
                  ? `${summary.unknownCostCount} ${summary.unknownCostCount === 1 ? "component has" : "components have"} unknown price`
                  : null,
              ]
                .filter(Boolean)
                .join(" and ")}
              . Unknown values are not counted as zero.
            </p>
          ) : null}
          <p className="mt-2 text-[10px] leading-relaxed text-ink-faint">
            Bounding dimensions use placeholder model geometry and are approximate. They are not manufacturing tolerances.
          </p>

          <section
            aria-label="Design engineering summary"
            data-testid="studio-design-summary"
            className="mt-4 rounded-md border border-line bg-surface-subtle p-3"
          >
            <h3 className="font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-ink-faint">
              Engineering summary
            </h3>
            {engineering.analysis ? (
              <dl className="mt-2 space-y-1 text-[11px]">
                <PropertyRow
                  label="Checks"
                  value={`${engineering.analysis.overview.checkCounts.pass} passed · ${engineering.analysis.overview.checkCounts.warning} warning · ${engineering.analysis.overview.checkCounts.fail} failed · ${engineering.analysis.overview.checkCounts.unknown} unknown`}
                  mono
                />
                <PropertyRow
                  label="Connections"
                  value={`${engineering.analysis.overview.connections.total} (${engineering.analysis.overview.connections.compatible} compatible, ${engineering.analysis.overview.connections.incompatible} incompatible, ${engineering.analysis.overview.connections.unknown} unknown)`}
                  mono
                />
                <PropertyRow
                  label="Assembly dimensions"
                  value={
                    engineering.analysis.assemblyDimensionsCm
                      ? `${engineering.analysis.assemblyDimensionsCm.x.toFixed(1)} × ${engineering.analysis.assemblyDimensionsCm.y.toFixed(1)} × ${engineering.analysis.assemblyDimensionsCm.z.toFixed(1)} cm`
                      : "Unavailable"
                  }
                  mono={Boolean(engineering.analysis.assemblyDimensionsCm)}
                />
              </dl>
            ) : (
              <p className="mt-2 text-[11px] leading-relaxed text-ink-muted">
                {engineering.analysisUpdating
                  ? "Engineering analysis is updating…"
                  : "Engineering analysis has not run yet."}
              </p>
            )}
            <Button
              size="sm"
              variant="secondary"
              className="mt-2.5 min-h-9 w-full"
              onClick={engineering.onOpenAnalysis}
            >
              Open engineering analysis
            </Button>
          </section>
        </div>
      ) : (
        <div className="min-h-0 flex-1 overflow-y-auto scrollbar-subtle">
          <PropertySection title="Identity">
            <dl className="divide-y divide-line/70">
              <PropertyRow label="Component" value={selectedCatalog?.name ?? "Unknown catalog component"} />
              <PropertyRow
                label="Category"
                value={selectedCatalog ? catalogCategoryLabel(selectedCatalog.category) : "Unavailable"}
              />
              <PropertyRow label="Catalog ID" value={selectedInstance.catalogComponentId} mono />
              <PropertyRow label="Instance ID" value={selectedInstance.id} mono />
            </dl>
          </PropertySection>

          <PropertySection title="Transform">
            <div className="grid grid-cols-3 gap-2">
              <NumericField
                id="studio-position-x"
                label="X"
                ariaLabel="Position X (cm)"
                value={selectedInstance.position.x}
                step={Math.max(0.1, snapIncrement)}
                onFocus={onTransformStart}
                onChange={(value) => changePosition("x", value)}
                onBlur={onTransformEnd}
              />
              <NumericField
                id="studio-position-y"
                label="Y"
                ariaLabel="Position Y (cm)"
                value={selectedInstance.position.y}
                step={Math.max(0.1, snapIncrement)}
                onFocus={onTransformStart}
                onChange={(value) => changePosition("y", value)}
                onBlur={onTransformEnd}
              />
              <NumericField
                id="studio-position-z"
                label="Z"
                ariaLabel="Position Z (cm)"
                value={selectedInstance.position.z}
                step={Math.max(0.1, snapIncrement)}
                onFocus={onTransformStart}
                onChange={(value) => changePosition("z", value)}
                onBlur={onTransformEnd}
              />
            </div>
            <p className="mt-2 font-mono text-[10px] text-ink-faint">Position (cm) · center of component</p>
            <div className="mt-3 grid grid-cols-3 gap-2">
              <NumericField
                id="studio-rotation-x"
                label="X"
                ariaLabel="Rotation X (degrees)"
                value={selectedInstance.rotation.x}
                step={1}
                onFocus={onTransformStart}
                onChange={(value) => changeRotation("x", value)}
                onBlur={onTransformEnd}
              />
              <NumericField
                id="studio-rotation-y"
                label="Y"
                ariaLabel="Rotation Y (degrees)"
                value={selectedInstance.rotation.y}
                step={1}
                onFocus={onTransformStart}
                onChange={(value) => changeRotation("y", value)}
                onBlur={onTransformEnd}
              />
              <NumericField
                id="studio-rotation-z"
                label="Z"
                ariaLabel="Rotation Z (degrees)"
                value={selectedInstance.rotation.z}
                step={1}
                onFocus={onTransformStart}
                onChange={(value) => changeRotation("z", value)}
                onBlur={onTransformEnd}
              />
            </div>
            <p className="mt-2 font-mono text-[10px] text-ink-faint">Rotation (°, XYZ order)</p>
            <p className="mt-2 text-[11px] leading-relaxed text-ink-faint">
              Numeric edits update the 3D part immediately. Grid snapping affects drag moves
              {` (${snapIncrement} cm)`}.
            </p>
          </PropertySection>

          <StudioComponentEngineeringSection
            instance={selectedInstance}
            allConnections={document.connections}
            connectionAnalyses={engineering.connectionAnalyses}
            componentIssues={engineering.componentIssues}
            componentNames={engineering.componentNames}
            draftSourcePointId={engineering.draftSourcePointId}
            analysisUpdating={engineering.analysisUpdating}
            analysisError={engineering.analysisError}
            onStartConnectionFromPoint={engineering.onStartConnectionFromPoint}
            onSelectConnection={engineering.onSelectConnection}
            onFocusIssue={engineering.onFocusIssue}
            onClearanceCommit={engineering.onClearanceCommit}
          />

          <PropertySection title="Physical specifications">
            <div className="flex flex-wrap items-center gap-1.5">
              <Badge tone="warn">Placeholder model</Badge>
              {selectedCatalog ? (
                <Badge tone="neutral">
                  Catalog specs {CATALOG_VERIFICATION_LABELS[selectedCatalog.verificationStatus].toLowerCase()}
                </Badge>
              ) : null}
            </div>
            <dl className="mt-2.5 divide-y divide-line/70">
              <PropertyRow
                label="Dimensions"
                value={selectedGeometry ? selectedGeometry.dimensionsLabel : "Unknown"}
              />
              <PropertyRow label="Weight" value={selectedCatalog ? componentMassLabel(selectedCatalog) : "Unknown"} />
              <PropertyRow label="Material" value="Unavailable in catalog" />
              <PropertyRow
                label="Estimated price"
                value={selectedCatalog ? componentPriceLabel(selectedCatalog) : "Unavailable"}
              />
            </dl>
            {selectedGeometry ? (
              <p className="mt-2.5 text-[11px] leading-relaxed text-ink-faint">
                {geometryStatusNote(selectedGeometry)}
              </p>
            ) : null}
            <p className="mt-2 text-[11px] leading-relaxed text-ink-faint">
              Catalog physical specifications are read-only. Moving or rotating the instance does not change the catalog weight or price.
            </p>
          </PropertySection>

          <PropertySection title="Actions">
            {onReplaceComponent ? (
              <ReplaceComponentControl
                key={selectedInstance.id}
                instanceId={selectedInstance.id}
                currentCatalogId={selectedInstance.catalogComponentId}
                currentName={selectedCatalog?.name ?? selectedInstance.catalogComponentId}
                onReplaceComponent={onReplaceComponent}
              />
            ) : null}
            <div className="grid grid-cols-2 gap-2">
              <Button
                size="sm"
                variant="secondary"
                className="min-h-10"
                onClick={onDuplicate}
                aria-label="Duplicate component"
              >
                <Copy className="h-3.5 w-3.5" aria-hidden />
                Duplicate
              </Button>
              <Button
                size="sm"
                variant="danger"
                className="min-h-10"
                onClick={onDelete}
                aria-label="Delete component"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden />
                Delete
              </Button>
            </div>
            <p className="mt-2 text-[11px] leading-relaxed text-ink-faint">
              Undo restores deleted or duplicated parts from the design history.
            </p>
          </PropertySection>
        </div>
      )}
    </div>
  );
}

export function StudioStatusBar({
  summary,
  saveStatusLabel,
}: {
  summary: StudioDesignSummary;
  saveStatusLabel: string;
}) {
  const massText = `${formatKnownTotal(
    summary.knownMassG,
    summary.unknownMassCount,
    formatStudioMass,
  )}${summary.unknownMassCount > 0 ? " (incomplete)" : ""}`;
  const costText = `${formatKnownTotal(
    summary.knownCostUsd,
    summary.unknownCostCount,
    formatStudioCost,
  )}${summary.unknownCostCount > 0 ? " (incomplete)" : ""}`;
  const countLabel = `${summary.componentCount} ${summary.componentCount === 1 ? "COMPONENT" : "COMPONENTS"}`;

  return (
    <footer
      aria-label="Design status"
      className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-t border-line bg-shell/70 px-3 py-2 font-mono text-[10px] text-ink-muted lg:flex-nowrap"
    >
      <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
        <span className="font-medium text-ink">{countLabel}</span>
        <span aria-hidden>|</span>
        <span title="Total known mass">{massText}</span>
        <span aria-hidden>|</span>
        <span title="Total known cost">{costText}</span>
        <span aria-hidden>|</span>
        <span className="uppercase tracking-[0.06em]">{saveStatusLabel}</span>
      </div>
      <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 text-ink-faint">
        <span>{STUDIO_COORDINATE_NOTE}</span>
        <span aria-hidden>·</span>
        <span>Placeholder models, not CAD-verified</span>
      </div>
    </footer>
  );
}

export function StudioSnapControls({
  snapEnabled,
  snapIncrement,
  onToggle,
  onIncrementChange,
}: {
  snapEnabled: boolean;
  snapIncrement: number;
  onToggle: () => void;
  onIncrementChange: (value: number) => void;
}) {
  return (
    <div className="flex items-center gap-1">
      <button
        type="button"
        aria-pressed={snapEnabled}
        onClick={onToggle}
        className={cn(
          "inline-flex min-h-9 items-center gap-1 rounded-md border px-2 text-[11px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45",
          snapEnabled
            ? "border-accent/45 bg-accent/10 text-accent"
            : "border-line bg-surface-subtle text-ink-muted hover:text-ink",
        )}
        title="Toggle grid snapping for movement"
      >
        <span className="font-mono">SNAP</span>
        <span>{snapEnabled ? "On" : "Off"}</span>
      </button>
      <label htmlFor="studio-snap-increment" className="sr-only">
        Grid snap increment (cm)
      </label>
      <select
        id="studio-snap-increment"
        value={String(snapIncrement)}
        onChange={(event) => onIncrementChange(Number(event.target.value))}
        disabled={!snapEnabled}
        aria-label="Grid snap increment (cm)"
        className="min-h-9 rounded-md border border-line bg-surface-subtle px-1.5 font-mono text-[11px] text-ink disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45"
      >
        {STUDIO_SNAP_INCREMENTS.map((increment) => (
          <option key={increment} value={increment}>
            {increment} cm
          </option>
        ))}
      </select>
    </div>
  );
}

export function StudioSummaryMetrics({
  summary,
}: {
  summary: StudioDesignSummary;
}) {
  const massText = formatKnownTotal(summary.knownMassG, summary.unknownMassCount, formatStudioMass);
  const costText = formatKnownTotal(summary.knownCostUsd, summary.unknownCostCount, formatStudioCost);
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[10px] text-ink-faint">
      <span className="inline-flex items-center gap-1">
        <Scale className="h-3 w-3" aria-hidden />
        {massText}
      </span>
      <span className="inline-flex items-center gap-1">
        <CircleDollarSign className="h-3 w-3" aria-hidden />
        {costText}
      </span>
    </div>
  );
}

export function StudioSaveStatusLabel({ status }: { status: StudioSaveStatus }) {
  return (
    <span
      role="status"
      data-testid="studio-save-status"
      className={cn(
        "inline-block min-w-[100px] text-right font-mono text-[11px]",
        status === "error"
          ? "text-danger"
          : status === "saved"
            ? "text-ok"
            : status === "saving"
              ? "text-accent"
              : "text-ink-muted",
      )}
    >
      {status === "saved"
        ? "Saved."
        : status === "saving"
          ? "Saving..."
          : status === "error"
            ? "Save failed"
            : "Unsaved changes"}
    </span>
  );
}
