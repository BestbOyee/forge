import type {
  CatalogComponent,
  CatalogDiscipline,
  CatalogVerificationStatus,
  CommunicationProtocol,
} from "@/types/catalog";
import { COMMUNICATION_PROTOCOLS } from "@/types/catalog";
import { CATALOG_COMPONENTS } from "./data";
import { getCategoryLabel, getComponentRole } from "./categories";
import { normalizeResourceName } from "@/lib/engineering/components/matching";

export interface CatalogFilter {
  query?: string;
  discipline?: CatalogDiscipline | "all";
  category?: string | "all";
  verification?: CatalogVerificationStatus | "all";
  protocol?: CommunicationProtocol | "all";
  role?: string | "all";
}

export type CatalogSort = "name" | "category" | "verification";

const VERIFICATION_RANK: Record<CatalogVerificationStatus, number> = {
  verified: 0,
  "partially-verified": 1,
  estimated: 2,
  unverified: 3,
};

export function listCatalogProtocols(): CommunicationProtocol[] {
  return [...COMMUNICATION_PROTOCOLS];
}

export function matchesCatalogQuery(component: CatalogComponent, query: string): boolean {
  const needle = normalizeResourceName(query);
  if (!needle) return true;
  const haystack = normalizeResourceName(
    [
      component.name,
      component.manufacturer ?? "",
      component.model ?? "",
      component.description,
      component.primaryFunction,
      getCategoryLabel(component.category),
      ...component.aliases,
      ...component.tags,
    ].join(" "),
  );
  return needle.split(" ").every((token) => haystack.includes(token));
}

export function filterCatalog(
  components: ReadonlyArray<CatalogComponent>,
  filter: CatalogFilter,
): CatalogComponent[] {
  const query = filter.query?.trim() ?? "";
  return components.filter((component) => {
    if (filter.discipline && filter.discipline !== "all" && !component.disciplines.includes(filter.discipline)) {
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
    if (filter.role && filter.role !== "all" && getComponentRole(component.category) !== filter.role) {
      return false;
    }
    if (query && !matchesCatalogQuery(component, query)) return false;
    return true;
  });
}

export function sortCatalog(
  components: ReadonlyArray<CatalogComponent>,
  sort: CatalogSort,
): CatalogComponent[] {
  const copy = [...components];
  if (sort === "category") {
    copy.sort(
      (a, b) =>
        getCategoryLabel(a.category).localeCompare(getCategoryLabel(b.category)) ||
        a.name.localeCompare(b.name),
    );
  } else if (sort === "verification") {
    copy.sort(
      (a, b) =>
        VERIFICATION_RANK[a.verificationStatus] - VERIFICATION_RANK[b.verificationStatus] ||
        a.name.localeCompare(b.name),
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
  return { total: components.length, byVerification, withSources, withPrices };
}

export function componentsWithRole(role: string, catalog: CatalogComponent[] = CATALOG_COMPONENTS): CatalogComponent[] {
  return catalog.filter((component) => getComponentRole(component.category) === role);
}
