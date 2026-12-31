import type { CatalogComponent, CatalogGroup } from "@/types/catalog";
import {
  CATALOG_BY_ID,
  CATALOG_COMPONENTS,
  buildSpecRows,
  categoriesForGroup,
  filterCatalog,
  formatSpecNumber,
  getCategoryLabel,
  getComponentGroup,
  getComponentRole,
  sortCatalog,
  specBounds,
  type CatalogFilter,
  type CatalogSort,
} from "@/lib/catalog";
import type { SpecNumber } from "@/types/catalog";

export interface StudioLibraryCategory {
  id: string;
  label: string;
  /** Catalog category ids included in this selector group. */
  categoryIds: string[];
  /** Catalog group represented by this library filter. */
  catalogGroup: CatalogGroup;
}

const LIBRARY_GROUP_ORDER: CatalogGroup[] = [
  "electronics",
  "motors-actuators",
  "sensors-instrumentation",
  "power-systems",
  "mechanical",
  "structural-materials",
  "robotics-motion",
  "aerospace",
  "environmental",
  "tools-connectors",
];

const GROUP_LIBRARY_ID: Record<CatalogGroup, string> = {
  electronics: "electronics",
  "motors-actuators": "motors",
  "sensors-instrumentation": "sensors",
  "power-systems": "power",
  mechanical: "mechanical",
  "structural-materials": "structural",
  "robotics-motion": "robotics",
  aerospace: "aerospace",
  environmental: "environmental",
  "tools-connectors": "connectors",
};

const LIBRARY_LABEL: Record<string, string> = {
  structural: "Structural components",
  electronics: "Electronics",
  motors: "Motors & actuators",
  sensors: "Sensors",
  power: "Power systems",
  mechanical: "Mechanical parts",
  connectors: "Fasteners & connectors",
  robotics: "Robotics & motion",
  aerospace: "Aerospace",
  environmental: "Environmental",
};

/**
 * Broad library filters mapped onto CATALOG_GROUPS and their catalog categories.
 * The catalog stays the single source of component identity and specs.
 */
export const STUDIO_LIBRARY_CATEGORIES: StudioLibraryCategory[] = LIBRARY_GROUP_ORDER.map(
  (catalogGroup) => {
    const id = GROUP_LIBRARY_ID[catalogGroup];
    return {
      id,
      label: LIBRARY_LABEL[id] ?? catalogGroup,
      categoryIds: categoriesForGroup(catalogGroup).map((category) => category.id),
      catalogGroup,
    };
  },
);

export const STUDIO_LIBRARY_GROUPS = STUDIO_LIBRARY_CATEGORIES.map((entry) => ({
  id: entry.id,
  label: entry.label,
  catalogGroup: entry.catalogGroup,
}));

export type StudioLibrarySort = CatalogSort;

/** Catalog filters supported by the Studio library panel. */
export type StudioLibraryFilterState = Omit<CatalogFilter, "query" | "category" | "group">;

export function filterStudioComponents(options: {
  query?: string;
  categoryId?: string;
  groupId?: string;
  filters?: StudioLibraryFilterState;
  sort?: StudioLibrarySort;
  components?: ReadonlyArray<CatalogComponent>;
}): CatalogComponent[] {
  const catalog = options.components ?? CATALOG_COMPONENTS;
  const query = options.query?.trim() ?? "";
  const libraryGroup = options.categoryId && options.categoryId !== "all"
    ? STUDIO_LIBRARY_CATEGORIES.find((item) => item.id === options.categoryId) ?? null
    : null;
  const groupEntry =
    options.groupId && options.groupId !== "all"
      ? STUDIO_LIBRARY_CATEGORIES.find((item) => item.id === options.groupId) ?? null
      : null;
  const groupId = groupEntry
    ? groupEntry.catalogGroup
    : options.groupId && options.groupId !== "all" &&
        (["electronics", "motors-actuators", "sensors-instrumentation", "power-systems", "mechanical", "structural-materials", "robotics-motion", "aerospace", "environmental", "tools-connectors"] as readonly string[]).includes(options.groupId)
      ? (options.groupId as CatalogGroup)
      : null;
  const exactCategory =
    options.categoryId && options.categoryId !== "all" && !libraryGroup ? options.categoryId : undefined;

  const filtered = filterCatalog(catalog, {
    ...(options.filters ?? {}),
    query,
    group: groupId ?? (libraryGroup ? libraryGroup.catalogGroup : "all"),
    category: exactCategory ?? "all",
  });

  return sortCatalog(filtered, options.sort ?? (query ? "relevance" : "name"), { query });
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

export function studioComponentGroup(component: CatalogComponent): CatalogGroup {
  return getComponentGroup(component);
}
