import type {
  CatalogComponent,
  CatalogSourceType,
  ComponentSource,
  SpecNumber,
  SpecUnit,
} from "@/types/catalog";

export const CATALOG_VERSION = "forge-catalog-2026-12-28";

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
