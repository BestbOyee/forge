import type { CatalogComponent } from "@/types/catalog";
import {
  CATALOG_BY_ID,
  CATALOG_COMPONENTS,
  buildSpecRows,
  formatSpecNumber,
  getCategoryLabel,
  getComponentRole,
  matchesCatalogQuery,
  specBounds,
} from "@/lib/catalog";
import type { SpecNumber } from "@/types/catalog";

export interface StudioLibraryCategory {
  id: string;
  label: string;
  /** Existing FORGE catalog category ids included in this selector group. */
  categoryIds: string[];
}

/**
 * Broad library filters mapped onto existing FORGE catalog categories.
 * The catalog stays the single source of component identity and specs.
 */
export const STUDIO_LIBRARY_CATEGORIES: StudioLibraryCategory[] = [
  {
    id: "structural",
    label: "Structural components",
    categoryIds: ["structural-material", "frame", "chassis"],
  },
  {
    id: "electronics",
    label: "Electronics",
    categoryIds: [
      "microcontroller",
      "development-board",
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
    ],
  },
  {
    id: "motors",
    label: "Motors & actuators",
    categoryIds: [
      "dc-motor",
      "servo-motor",
      "stepper-motor",
      "actuator",
      "gripper",
      "educational-propulsion",
    ],
  },
  {
    id: "sensors",
    label: "Sensors",
    categoryIds: [
      "sensor",
      "encoder",
      "inertial-sensor",
      "pressure-sensor",
      "temperature-sensor",
      "humidity-sensor",
      "air-quality-sensor",
      "water-quality-sensor",
      "flow-sensor",
    ],
  },
  {
    id: "power",
    label: "Power systems",
    categoryIds: [
      "battery",
      "battery-management",
      "power-supply",
      "charging-module",
      "power-distribution",
    ],
  },
  {
    id: "mechanical",
    label: "Mechanical parts",
    categoryIds: ["wheel", "bearing", "gear", "shaft", "mechanical-linkage"],
  },
  {
    id: "connectors",
    label: "Fasteners & connectors",
    categoryIds: ["fastener", "connector"],
  },
];

export function filterStudioComponents(options: {
  query?: string;
  categoryId?: string;
  components?: ReadonlyArray<CatalogComponent>;
}): CatalogComponent[] {
  const catalog = options.components ?? CATALOG_COMPONENTS;
  const query = options.query?.trim() ?? "";
  const group =
    options.categoryId && options.categoryId !== "all"
      ? STUDIO_LIBRARY_CATEGORIES.find((item) => item.id === options.categoryId) ?? null
      : null;
  const allowedCategories = group ? new Set(group.categoryIds) : null;
  return catalog
    .filter((component) => {
      if (allowedCategories && !allowedCategories.has(component.category)) return false;
      if (query && !matchesCatalogQuery(component, query)) return false;
      return true;
    })
    .sort(
      (a, b) =>
        getCategoryLabel(a.category).localeCompare(getCategoryLabel(b.category)) ||
        a.name.localeCompare(b.name),
    );
}

export function catalogCategoryLabel(category: string): string {
  return getCategoryLabel(category);
}

export function componentRoleLabel(component: CatalogComponent): string {
  return getComponentRole(component.category).replace(/-/g, " ");
}

/** Known mass in grams, or null when the catalog does not list it. */
export function componentMassG(component: CatalogComponent | null | undefined): number | null {
  const value = specBounds(component?.specs.mechanical?.massG).nominal;
  return value != null && Number.isFinite(value) && value > 0 ? value : null;
}

/** Known estimated price in USD, or null when no source-backed price exists. */
export function componentCostUsd(component: CatalogComponent | null | undefined): number | null {
  const value = component?.estimatedCostUsd;
  return value != null && Number.isFinite(value) && value >= 0 ? value : null;
}

export function formatStudioMass(grams: number): string {
  if (grams >= 1000) {
    const kg = grams / 1000;
    return `${Number.isInteger(kg) ? kg.toFixed(0) : kg.toFixed(2)} kg`;
  }
  const rounded = grams >= 100 ? Math.round(grams) : Math.round(grams * 10) / 10;
  return `${rounded} g`;
}

export function formatStudioCost(usd: number): string {
  return `$${usd.toFixed(2)}`;
}

/** Relevant readable specs for the component preview and properties panel. */
export function componentSpecLines(component: CatalogComponent, limit = 5): { label: string; value: string }[] {
  const rows = buildSpecRows(component);
  const preferredIds = [
    "supplyVoltage",
    "nominalVoltage",
    "logicVoltage",
    "protocols",
    "noLoadSpeedRpm",
    "stallTorqueKgCm",
    "capacityMah",
    "outputVoltage",
    "currentDrawMax",
    "mountingNote",
  ];
  const ranked = [
    ...preferredIds.flatMap((id) => rows.filter((row) => row.id === id)),
    ...rows.filter((row) => !preferredIds.includes(row.id)),
  ];
  const seen = new Set<string>();
  const result: { label: string; value: string }[] = [];
  for (const row of ranked) {
    if (seen.has(row.id)) continue;
    seen.add(row.id);
    result.push({ label: row.label, value: row.value });
    if (result.length >= limit) break;
  }
  return result;
}

export function componentMassLabel(component: CatalogComponent): string {
  const mass = componentMassG(component);
  if (mass != null) return formatStudioMass(mass);
  const spec = component.specs.mechanical?.massG;
  return spec ? formatSpecNumber(spec) : "Unknown";
}

export function componentPriceLabel(component: CatalogComponent): string {
  const cost = componentCostUsd(component);
  return cost != null ? formatStudioCost(cost) : "Unavailable";
}

export function getStudioCatalogComponent(id: string): CatalogComponent | null {
  return CATALOG_BY_ID.get(id) ?? null;
}

export function isKnownSpec(spec: SpecNumber | undefined): boolean {
  return specBounds(spec).nominal != null;
}
