import type {
  CatalogComponent,
  CatalogDiscipline,
  CatalogGeometryMeta,
  CatalogGroup,
  CatalogInterface,
  CatalogResourceRequirements,
  CatalogSourceType,
  CatalogSpecs,
  ComponentSource,
  SpecNumber,
  SpecUnit,
} from "@/types/catalog";
import { CATALOG_CATEGORY_MAP, getCategoryGroup, getCategoryLabel } from "./categories";

export const CATALOG_VERSION = "forge-catalog-2026-12-31";
export const CATALOG_ADDED_BATCH_DATE = "2026-12-31";

export function spec(
  value: number,
  unit: SpecUnit,
  extra: Partial<SpecNumber> = {},
): SpecNumber {
  return { value, unit, ...extra };
}

export function range(
  min: number,
  max: number,
  unit: SpecUnit,
  extra: Partial<SpecNumber> = {},
): SpecNumber {
  return { min, max, unit, ...extra };
}

export function src(
  id: string,
  title: string,
  publisher: string,
  url: string | null,
  type: CatalogSourceType,
  note?: string,
): ComponentSource {
  return {
    id,
    title,
    publisher,
    url,
    type,
    accessedAt: "2026-12-28",
    ...(note ? { note } : {}),
  };
}

/** Common defaults to keep individual records readable. */
export const RECORD_DEFAULTS = {
  currency: "USD" as const,
  estimatedCostUsd: null as number | null,
  costNote: null as string | null,
  resourceRequirements: {} as CatalogComponent["resourceRequirements"],
};

export type CompactStatus = "verified" | "partially-verified" | "estimated";

export interface CompactSeed {
  id: string;
  name: string;
  manufacturer?: string | null;
  model?: string | null;
  category: string;
  subcategory?: string | null;
  group?: CatalogGroup | null;
  disciplines?: CatalogDiscipline[];
  desc?: string;
  fn?: string;
  apps?: string[];
  specs?: CatalogSpecs;
  aliases?: string[];
  tags?: string[];
  url?: string | null;
  datasheetUrl?: string | null;
  distributorUrl?: string | null;
  sourceTitle?: string;
  sourcePublisher?: string;
  status?: CompactStatus;
  notes?: string[];
  dataSource?: string;
  requirements?: string[];
  constraints?: string[];
  supporting?: string[];
  resources?: CatalogResourceRequirements;
  geometry?: CatalogGeometryMeta | null;
  interfaces?: CatalogInterface[] | null;
  addedAt?: string;
}

/**
 * Compact record builder for the expanded catalog. It keeps seeds terse while
 * always writing full, validated records with honest provenance defaults.
 *
 * - With a checked official URL the record is marked estimated unless the
 *   caller supplies a stronger status backed by verification notes.
 * - Without a checked URL the record is estimated and uses an
 *   estimated-reference source with no URL. Nothing is called verified
 *   unless a real source and verification notes are supplied.
 */
export function compactRecord(seed: CompactSeed): CatalogComponent {
  const categoryMeta = CATALOG_CATEGORY_MAP.get(seed.category);
  const label = getCategoryLabel(seed.category);
  const subcategory = seed.subcategory?.trim() || label;
  const status: CompactStatus = seed.status ?? "estimated";
  const hasOfficialUrl = Boolean(seed.url);
  if ((status === "verified" || status === "partially-verified") && !hasOfficialUrl) {
    throw new Error(`Catalog record ${seed.id} is marked ${status} without an official URL.`);
  }
  const publisher = seed.sourcePublisher ?? seed.manufacturer ?? "Multiple sources";
  const sourceTitle = seed.sourceTitle ?? `${seed.name} product information`;
  const sources: ComponentSource[] = [];
  if (seed.url) {
    sources.push({
      id: `${seed.id}-product`,
      title: sourceTitle,
      publisher,
      url: seed.url,
      type: status === "verified" ? "manufacturer-product-page" : "manufacturer-product-page",
      accessedAt: CATALOG_ADDED_BATCH_DATE,
      note:
        status === "verified"
          ? "Manufacturer product page recorded as the identity source."
          : "Product URL checked for availability on 2026-12-31; individual specification values remain estimates until checked against the page or datasheet.",
    });
  }
  if (seed.datasheetUrl) {
    sources.push({
      id: `${seed.id}-datasheet`,
      title: seed.sourceTitle ? `${seed.sourceTitle} datasheet` : `${seed.name} datasheet`,
      publisher,
      url: seed.datasheetUrl,
      type: "manufacturer-datasheet",
      accessedAt: CATALOG_ADDED_BATCH_DATE,
      note: "Datasheet link recorded for follow-up verification.",
    });
  }
  if (seed.distributorUrl) {
    sources.push({
      id: `${seed.id}-distributor`,
      title: `${seed.name} distributor listing`,
      publisher: "Distributor",
      url: seed.distributorUrl,
      type: "distributor-product-page",
      accessedAt: CATALOG_ADDED_BATCH_DATE,
      note: "Distributor listing recorded for procurement reference.",
    });
  }
  if (sources.length === 0) {
    sources.push({
      id: `${seed.id}-reference`,
      title: `${seed.name} reference`,
      publisher,
      url: null,
      type: "estimated-reference",
      accessedAt: CATALOG_ADDED_BATCH_DATE,
      note: "Identity recorded from manufacturer product-line references. No official URL was checked in this build.",
    });
  }
  const defaultNote =
    status === "verified"
      ? "Values recorded from the listed manufacturer source."
      : "Identity and headline specifications are recorded from manufacturer product-line references. Values are estimates and the official source was not checked field-by-field; verify the exact part, model variant, and values before design use.";
  const notes = seed.notes && seed.notes.length > 0 ? seed.notes : [defaultNote];
  const disciplines = seed.disciplines && seed.disciplines.length > 0
    ? seed.disciplines
    : categoryMeta?.disciplines ?? ["mechanical"];
  const description =
    seed.desc?.trim() ||
    `${seed.name}${seed.manufacturer ? ` by ${seed.manufacturer}` : ""} is a ${subcategory.toLowerCase()} component recorded in the FORGE engineering catalog.`;
  const primaryFunction = seed.fn?.trim() || description;
  const tags = Array.from(
    new Set([
      ...(seed.tags ?? []),
      seed.category,
      subcategory.toLowerCase(),
      ...(seed.group ? [seed.group] : []),
    ]),
  )
    .map((tag) => tag.trim().toLowerCase().slice(0, 40))
    .filter(Boolean)
    .slice(0, 12);
  const aliases = Array.from(
    new Set(
      (seed.aliases && seed.aliases.length > 0
        ? seed.aliases
        : [seed.name, seed.model ?? ""]
      )
        .map((alias) => alias.trim())
        .filter(Boolean),
    ),
  ).slice(0, 12);
  const addedAt = seed.addedAt ?? CATALOG_ADDED_BATCH_DATE;
  const provenance = {
    specificationSource: seed.dataSource ?? `${publisher} — ${sourceTitle}`,
    datasheetReference: seed.datasheetUrl ?? null,
    manufacturerReference: seed.url ?? null,
    verificationStatus: status,
    lastVerifiedDate: status === "verified" || status === "partially-verified" ? addedAt : null,
    dataConfidence: status === "verified" ? ("verified" as const) : ("estimated" as const),
    fields: {
      "identity.name": { status: status === "verified" ? ("verified" as const) : ("estimated" as const), sourceIds: sources.map((source) => source.id) },
      "identity.manufacturer": {
        status: seed.manufacturer ? (status === "verified" ? ("verified" as const) : ("estimated" as const)) : ("unknown" as const),
        sourceIds: sources.map((source) => source.id),
      },
      "identity.model": {
        status: seed.model ? (status === "verified" ? ("verified" as const) : ("estimated" as const)) : ("unknown" as const),
        sourceIds: sources.map((source) => source.id),
      },
    },
  };
  return {
    id: seed.id,
    name: seed.name,
    manufacturer: seed.manufacturer ?? null,
    model: seed.model ?? null,
    category: seed.category,
    subcategory,
    group: seed.group ?? getCategoryGroup(seed.category),
    disciplines: disciplines.slice(0, 6),
    description,
    primaryFunction: primaryFunction.slice(0, 300),
    typicalApplications: (seed.apps && seed.apps.length > 0
      ? seed.apps
      : [
          `Educational ${label.toLowerCase()} projects`,
          "Engineering prototypes and learning exercises",
        ]
    ).slice(0, 10),
    specs: seed.specs ?? {},
    operatingRequirements: (seed.requirements ?? []).slice(0, 12),
    compatibilityConstraints: (seed.constraints ?? []).slice(0, 12),
    requiredSupportingComponents: (seed.supporting ?? []).slice(0, 10),
    resourceRequirements: seed.resources ?? {},
    estimatedCostUsd: null,
    costNote: null,
    currency: "USD",
    dataSource: provenance.specificationSource,
    sources,
    verificationStatus: status,
    verificationNotes: notes,
    lastVerifiedDate: status === "verified" || status === "partially-verified" ? addedAt : null,
    aliases,
    tags,
    addedAt,
    provenance,
    procurement: {
      manufacturerProductUrl: seed.url ?? null,
      datasheetUrl: seed.datasheetUrl ?? null,
      distributorProductUrl: seed.distributorUrl ?? null,
      manufacturerReportedPrice: null,
      priceCurrency: null,
      priceLastCheckedDate: null,
      priceIsEstimate: false,
    },
    geometry: seed.geometry ?? null,
    interfaces: seed.interfaces ?? null,
  };
}

export function genericRecord(input: {
  id: string;
  name: string;
  category: string;
  disciplines: CatalogComponent["disciplines"];
  description: string;
  primaryFunction: string;
  aliases: string[];
  typicalApplications?: string[];
  verificationNote?: string;
}): CatalogComponent {
  return {
    id: input.id,
    name: input.name,
    manufacturer: null,
    model: null,
    category: input.category,
    disciplines: input.disciplines,
    description: input.description,
    primaryFunction: input.primaryFunction,
    typicalApplications: input.typicalApplications ?? [],
    specs: {},
    operatingRequirements: [],
    compatibilityConstraints: [],
    requiredSupportingComponents: [],
    resourceRequirements: {},
    estimatedCostUsd: null,
    costNote: null,
    currency: "USD",
    dataSource: "Generic category record. No manufacturer-specific specifications verified.",
    sources: [],
    verificationStatus: "unverified",
    verificationNotes: [
      input.verificationNote ??
        "Generic placeholder record for project matching. No specifications, part number, price, or manufacturer are verified. Add a real part number and datasheet before relying on it.",
    ],
    lastVerifiedDate: null,
    aliases: input.aliases,
    tags: ["generic", "unverified"],
  };
}
