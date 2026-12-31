import type {
  CatalogComponent,
  CatalogDiscipline,
  CatalogGroup,
  CatalogVerificationStatus,
  CommunicationProtocol,
  SpecNumber,
} from "@/types/catalog";
import { CATALOG_GROUPS, CATALOG_GROUP_LABELS, COMMUNICATION_PROTOCOLS } from "@/types/catalog";
import { CATALOG_COMPONENTS } from "./data";
import {
  getCategoryLabel,
  getComponentGroup,
  getComponentRole,
  getComponentSubcategory,
} from "./categories";
import { specBounds } from "./format";
import { normalizeResourceName } from "@/lib/engineering/components/matching";

export interface CatalogFilter {
  query?: string;
  discipline?: CatalogDiscipline | "all";
  group?: CatalogGroup | "all";
  category?: string | "all";
  verification?: CatalogVerificationStatus | "all";
  protocol?: CommunicationProtocol | "all";
  role?: string | "all";
  manufacturer?: string | "all";
  /** Component type (catalog subcategory). */
  componentType?: string | "all";
  material?: string | "all";
  /** Operating voltage in volts: matches components whose documented range includes it. */
  voltageV?: number | null;
  minPriceUsd?: number | null;
  maxPriceUsd?: number | null;
  minWeightG?: number | null;
  maxWeightG?: number | null;
  /** Category-specific engineering filters. */
  minRpm?: number | null;
  minTorqueKgCm?: number | null;
  maxDensityKgM3?: number | null;
  minTensileStrengthMpa?: number | null;
}

export type CatalogSort =
  | "relevance"
  | "name"
  | "manufacturer"
  | "price"
  | "weight"
  | "recently-added"
  | "category"
  | "verification";

const VERIFICATION_RANK: Record<CatalogVerificationStatus, number> = {
  verified: 0,
  "partially-verified": 1,
  estimated: 2,
  unverified: 3,
};

export function listCatalogProtocols(): CommunicationProtocol[] {
  return [...COMMUNICATION_PROTOCOLS];
}

export function listCatalogManufacturers(components: ReadonlyArray<CatalogComponent> = CATALOG_COMPONENTS): string[] {
  const names = new Set<string>();
  for (const component of components) {
    if (component.manufacturer) names.add(component.manufacturer);
  }
  return Array.from(names).sort((a, b) => a.localeCompare(b));
}

export function listCatalogMaterials(components: ReadonlyArray<CatalogComponent> = CATALOG_COMPONENTS): string[] {
  const materials = new Set<string>();
  for (const component of components) {
    const material = component.specs.mechanical?.material;
    if (material) materials.add(material);
  }
  return Array.from(materials).sort((a, b) => a.localeCompare(b));
}

export function listCatalogComponentTypes(
  components: ReadonlyArray<CatalogComponent> = CATALOG_COMPONENTS,
): string[] {
  const types = new Set<string>();
  for (const component of components) types.add(getComponentSubcategory(component));
  return Array.from(types).sort((a, b) => a.localeCompare(b));
}

/** All documented voltage spec numbers that indicate a supported operating voltage. */
export function voltageSpecs(component: CatalogComponent): SpecNumber[] {
  const e = component.specs.electrical;
  const p = component.specs.power;
  return [
    e?.supplyVoltage,
    e?.externalInputVoltage,
    e?.inputVoltage,
    e?.outputVoltage,
    e?.motorSupplyVoltage,
    e?.logicVoltage,
    p?.nominalVoltage,
    p?.voltageRange,
    p?.chargeVoltageMax,
  ].filter((spec): spec is SpecNumber => spec != null && spec.unit === "V");
}

export function supportsVoltage(component: CatalogComponent, voltage: number): boolean {
  for (const spec of voltageSpecs(component)) {
    const bounds = specBounds(spec);
    if (spec.min != null || spec.max != null) {
      const min = spec.min ?? spec.max ?? bounds.nominal;
      const max = spec.max ?? spec.min ?? bounds.nominal;
      if (min != null && max != null && voltage >= min - 0.05 && voltage <= max + 0.05) return true;
    } else if (spec.value != null) {
      if (Math.abs(spec.value - voltage) <= 0.3) return true;
    } else if (bounds.nominal != null && Math.abs(bounds.nominal - voltage) <= 0.3) {
      return true;
    }
  }
  return false;
}

/** Normalized search index cache. Built lazily once per component id. */
const SEARCH_INDEX_CACHE = new Map<string, string>();

function pushNumberVariants(parts: string[], number: number, unit: string): void {
  const rounded = Math.round(number * 1000) / 1000;
  const text = String(rounded);
  parts.push(text, `${text} ${unit}`, `${text}${unit}`);
}

function specSearchTokens(component: CatalogComponent): string[] {
  const parts: string[] = [];
  const visit = (value: unknown): void => {
    if (value == null) return;
    if (Array.isArray(value)) {
      for (const item of value) visit(item);
      return;
    }
    if (typeof value === "string") {
      parts.push(value);
      return;
    }
    if (typeof value === "number") {
      parts.push(String(value));
      return;
    }
    if (typeof value !== "object") return;
    const record = value as Record<string, unknown>;
    if (typeof record.unit === "string" && (typeof record.value === "number" || typeof record.min === "number" || typeof record.max === "number")) {
      const unit = record.unit.toLowerCase();
      parts.push(record.unit);
      if (typeof record.value === "number") pushNumberVariants(parts, record.value, unit);
      if (typeof record.min === "number") pushNumberVariants(parts, record.min, unit);
      if (typeof record.max === "number") pushNumberVariants(parts, record.max, unit);
      if (typeof record.min === "number" && typeof record.max === "number") {
        parts.push(`${record.min}-${record.max} ${unit}`, `${record.min}-${record.max}${unit}`);
      }
      if (typeof record.note === "string") parts.push(record.note);
      return;
    }
    for (const [key, nested] of Object.entries(record)) {
      if (key === "note" || key === "notes" || key === "mountingNote") {
        if (typeof nested === "string") parts.push(nested);
        continue;
      }
      visit(nested);
    }
  };
  visit(component.specs);
  return parts;
}

function searchIndexFor(component: CatalogComponent): string {
  const cached = SEARCH_INDEX_CACHE.get(component.id);
  if (cached) return cached;
  const text = normalizeResourceName(
    [
      component.id.replace(/-/g, " "),
      component.name,
      component.manufacturer ?? "",
      component.model ?? "",
      component.description,
      component.primaryFunction,
      getCategoryLabel(component.category),
      getComponentSubcategory(component),
      CATALOG_GROUP_LABELS[getComponentGroup(component)],
      ...component.aliases,
      ...component.tags,
      ...component.operatingRequirements,
      ...component.compatibilityConstraints,
      ...specSearchTokens(component),
    ].join(" "),
  );
  SEARCH_INDEX_CACHE.set(component.id, text);
  return text;
}

export function matchesCatalogQuery(component: CatalogComponent, query: string): boolean {
  // Extract compact voltage tokens such as "5V", "3.3V", "12V" before
  // normalization so decimals survive and they are checked as ranges.
  const voltageTokens: number[] = [];
  const withoutVoltageTokens = query.replace(
    /(\d+(?:\.\d+)?)\s*v(?![a-z0-9])/gi,
    (_match, value: string) => {
      voltageTokens.push(Number(value));
      return " ";
    },
  );
  const needle = normalizeResourceName(withoutVoltageTokens);
  const textTokens = needle.split(" ").filter(Boolean);
  // Handle any remaining compact voltage tokens introduced by punctuation
  // (for example "5V," already matched above); guard against duplicates.
  if (voltageTokens.length > 0 && !voltageTokens.every((voltage) => supportsVoltage(component, voltage))) {
    return false;
  }
  if (textTokens.length === 0) return true;
  const haystack = searchIndexFor(component);
  return textTokens.every((token) => haystack.includes(token));
}

function knownMassG(component: CatalogComponent): number | null {
  return specBounds(component.specs.mechanical?.massG).nominal ?? null;
}

function knownRpm(component: CatalogComponent): number | null {
  const m = component.specs.mechanical;
  return specBounds(m?.noLoadSpeedRpm).nominal ?? specBounds(m?.speedRpm).nominal ?? null;
}

function knownTorqueKgCm(component: CatalogComponent): number | null {
  const m = component.specs.mechanical;
  return specBounds(m?.ratedTorqueKgCm).nominal ?? specBounds(m?.stallTorqueKgCm).nominal ?? null;
}

function densityKgM3(component: CatalogComponent): number | null {
  return specBounds(component.specs.mechanical?.densityKgM3).nominal ?? null;
}

function tensileStrengthMpa(component: CatalogComponent): number | null {
  return specBounds(component.specs.mechanical?.tensileStrengthMpa).nominal ?? null;
}

export function filterCatalog(
  components: ReadonlyArray<CatalogComponent>,
  filter: CatalogFilter,
): CatalogComponent[] {
  const query = filter.query?.trim() ?? "";
  const manufacturer = filter.manufacturer && filter.manufacturer !== "all" ? filter.manufacturer.toLowerCase() : null;
  const componentType = filter.componentType && filter.componentType !== "all" ? filter.componentType.toLowerCase() : null;
  const material = filter.material && filter.material !== "all" ? filter.material.toLowerCase() : null;
  return components.filter((component) => {
    if (filter.discipline && filter.discipline !== "all" && !component.disciplines.includes(filter.discipline)) {
      return false;
    }
    if (filter.group && filter.group !== "all" && getComponentGroup(component) !== filter.group) {
      return false;
    }
    if (filter.category && filter.category !== "all" && component.category !== filter.category) {
      return false;
    }
    if (filter.verification && filter.verification !== "all" && component.verificationStatus !== filter.verification) {
      return false;
    }
    if (filter.protocol && filter.protocol !== "all") {
      if (!(component.specs.communication?.protocols ?? []).includes(filter.protocol)) return false;
    }
    if (filter.role && filter.role !== "all" && getComponentRole(component.category) !== filter.role) return false;
    if (manufacturer && (component.manufacturer ?? "").toLowerCase() !== manufacturer) return false;
    if (componentType && getComponentSubcategory(component).toLowerCase() !== componentType) return false;
    if (material && !(component.specs.mechanical?.material ?? "").toLowerCase().includes(material)) return false;
    if (filter.voltageV != null && Number.isFinite(filter.voltageV)) {
      if (!supportsVoltage(component, filter.voltageV)) return false;
    }
    if (filter.minPriceUsd != null || filter.maxPriceUsd != null) {
      const price = component.estimatedCostUsd;
      if (price == null) return false;
      if (filter.minPriceUsd != null && price < filter.minPriceUsd) return false;
      if (filter.maxPriceUsd != null && price > filter.maxPriceUsd) return false;
    }
    if (filter.minWeightG != null || filter.maxWeightG != null) {
      const mass = knownMassG(component);
      if (mass == null) return false;
      if (filter.minWeightG != null && mass < filter.minWeightG) return false;
      if (filter.maxWeightG != null && mass > filter.maxWeightG) return false;
    }
    if (filter.minRpm != null) {
      const rpm = knownRpm(component);
      if (rpm == null || rpm < filter.minRpm) return false;
    }
    if (filter.minTorqueKgCm != null) {
      const torque = knownTorqueKgCm(component);
      if (torque == null || torque < filter.minTorqueKgCm) return false;
    }
    if (filter.maxDensityKgM3 != null) {
      const density = densityKgM3(component);
      if (density == null || density > filter.maxDensityKgM3) return false;
    }
    if (filter.minTensileStrengthMpa != null) {
      const strength = tensileStrengthMpa(component);
      if (strength == null || strength < filter.minTensileStrengthMpa) return false;
    }
    if (query && !matchesCatalogQuery(component, query)) return false;
    return true;
  });
}

function relevanceScore(component: CatalogComponent, query: string): number {
  const normalized = normalizeResourceName(query);
  if (!normalized) return 0;
  const tokens = normalized.split(" ").filter(Boolean);
  const name = normalizeResourceName(component.name);
  const model = normalizeResourceName(component.model ?? "");
  const manufacturer = normalizeResourceName(component.manufacturer ?? "");
  const category = normalizeResourceName(`${getCategoryLabel(component.category)} ${getComponentSubcategory(component)}`);
  let score = 0;
  for (const token of tokens) {
    if (name === token) score += 100;
    else if (name.startsWith(token)) score += 60;
    else if (name.includes(token)) score += 40;
    if (model === token) score += 80;
    else if (model.includes(token)) score += 35;
    if (manufacturer.includes(token)) score += 30;
    if (category.includes(token)) score += 15;
    if (component.tags.some((tag) => normalizeResourceName(tag).includes(token))) score += 8;
  }
  return score;
}

export function sortCatalog(
  components: ReadonlyArray<CatalogComponent>,
  sort: CatalogSort | undefined,
  options: { query?: string } = {},
): CatalogComponent[] {
  const copy = [...components];
  const mode = sort ?? "name";
  if (mode === "category") {
    copy.sort(
      (a, b) =>
        getCategoryLabel(a.category).localeCompare(getCategoryLabel(b.category)) ||
        a.name.localeCompare(b.name),
    );
  } else if (mode === "verification") {
    copy.sort(
      (a, b) =>
        VERIFICATION_RANK[a.verificationStatus] - VERIFICATION_RANK[b.verificationStatus] ||
        a.name.localeCompare(b.name),
    );
  } else if (mode === "manufacturer") {
    copy.sort((a, b) => {
      const am = a.manufacturer?.trim() ?? "";
      const bm = b.manufacturer?.trim() ?? "";
      if (!am && bm) return 1;
      if (am && !bm) return -1;
      return am.localeCompare(bm, undefined, { sensitivity: "base" }) || a.name.localeCompare(b.name);
    });
  } else if (mode === "price") {
    copy.sort((a, b) => {
      const ap = a.estimatedCostUsd;
      const bp = b.estimatedCostUsd;
      if (ap == null && bp == null) return a.name.localeCompare(b.name);
      if (ap == null) return 1;
      if (bp == null) return -1;
      return ap - bp || a.name.localeCompare(b.name);
    });
  } else if (mode === "weight") {
    copy.sort((a, b) => {
      const am = knownMassG(a);
      const bm = knownMassG(b);
      if (am == null && bm == null) return a.name.localeCompare(b.name);
      if (am == null) return 1;
      if (bm == null) return -1;
      return am - bm || a.name.localeCompare(b.name);
    });
  } else if (mode === "recently-added") {
    copy.sort((a, b) => {
      const ad = a.addedAt ?? "";
      const bd = b.addedAt ?? "";
      if (ad !== bd) return bd.localeCompare(ad);
      return a.name.localeCompare(b.name);
    });
  } else if (mode === "relevance") {
    const query = options.query ?? "";
    copy.sort(
      (a, b) => relevanceScore(b, query) - relevanceScore(a, query) || a.name.localeCompare(b.name),
    );
  } else {
    copy.sort((a, b) => a.name.localeCompare(b.name));
  }
  return copy;
}

export interface CatalogMatch {
  component: CatalogComponent;
  score: number;
  reason: string;
}

function matchKeys(component: CatalogComponent): string[] {
  return [component.id, component.name, component.model ?? "", ...component.aliases]
    .map((value) => normalizeResourceName(value))
    .filter((value) => value.length >= 3);
}

/**
 * Conservative catalog match suggestion for an AI or student component name.
 * Matches only exact names, models, or aliases, or whole-word containment.
 * Never used to silently change a project.
 */
export function findCatalogMatches(
  name: string,
  options: { catalog?: CatalogComponent[]; limit?: number } = {},
): CatalogMatch[] {
  const normalized = normalizeResourceName(name);
  if (!normalized) return [];
  const catalog = options.catalog ?? CATALOG_COMPONENTS;
  const matches: CatalogMatch[] = [];
  for (const component of catalog) {
    let best: { score: number; reason: string } | null = null;
    for (const key of matchKeys(component)) {
      if (key === normalized) {
        best = { score: 1, reason: "Exact name, model, or alias match" };
        break;
      }
      const shorter = normalized.length <= key.length ? normalized : key;
      const longer = normalized.length <= key.length ? key : normalized;
      if (shorter.length >= 5 && ` ${longer} `.includes(` ${shorter} `)) {
        const score = 0.85;
        if (!best || score > best.score) {
          best = { score, reason: normalized.length <= key.length ? "Name contains a catalog name or alias" : "Catalog alias contains this name" };
        }
      }
    }
    if (best) matches.push({ component, score: best.score, reason: best.reason });
  }
  return matches
    .sort((a, b) => b.score - a.score || a.component.name.localeCompare(b.component.name))
    .slice(0, options.limit ?? 3);
}

export function catalogStats(components: ReadonlyArray<CatalogComponent> = CATALOG_COMPONENTS) {
  const byVerification: Record<CatalogVerificationStatus, number> = {
    verified: 0,
    "partially-verified": 0,
    estimated: 0,
    unverified: 0,
  };
  for (const component of components) {
    byVerification[component.verificationStatus] += 1;
  }
  const withSources = components.filter((component) => component.sources.length > 0).length;
  const withPrices = components.filter((component) => component.estimatedCostUsd != null).length;
  const byGroup = Object.fromEntries(
    CATALOG_GROUPS.map((group) => [
      group,
      components.filter((component) => getComponentGroup(component) === group && component.verificationStatus !== "unverified").length,
    ]),
  ) as Record<CatalogGroup, number>;
  return { total: components.length, byVerification, withSources, withPrices, byGroup };
}

export function componentsWithRole(role: string, catalog: CatalogComponent[] = CATALOG_COMPONENTS): CatalogComponent[] {
  return catalog.filter((component) => getComponentRole(component.category) === role);
}
