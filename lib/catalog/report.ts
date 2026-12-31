import type { CatalogComponent, CatalogGroup } from "@/types/catalog";
import { CATALOG_GROUPS, CATALOG_GROUP_LABELS } from "@/types/catalog";
import { CATALOG_COMPONENTS } from "./data";
import { getComponentGroup, getCategoryLabel } from "./categories";
import { geometryFamilyForComponent } from "./geometry";
import { specBounds } from "./format";
import { validateCatalog } from "@/lib/validation/catalog";

export interface CatalogReport {
  totalEntries: number;
  uniqueIds: number;
  uniqueProducts: number;
  realEntries: number;
  genericEntries: number;
  duplicateIds: string[];
  duplicateProducts: string[];
  invalidEntries: number;
  invalidIssues: string[];
  byGroup: Record<CatalogGroup, number>;
  byCategory: Record<string, number>;
  byManufacturer: Record<string, number>;
  byVerification: Record<string, number>;
  withVerifiedSpecs: number;
  withOfficialSource: number;
  withAnySource: number;
  withPrice: number;
  withKnownMass: number;
  withKnownDimensions: number;
  missingSpecs: string[];
  missingSources: string[];
  missingDimensions: string[];
  missingGeometryMapping: string[];
  incompleteEngineeringData: number;
}

const OFFICIAL_SOURCE_TYPES = new Set([
  "manufacturer-datasheet",
  "manufacturer-product-page",
  "official-documentation",
]);

function hasKnownDimensions(component: CatalogComponent): boolean {
  const m = component.specs.mechanical;
  return [
    m?.lengthMm,
    m?.widthMm,
    m?.heightMm,
    m?.diameterMm,
    m?.outerDiameterMm,
    m?.thicknessMm,
  ].some((spec) => specBounds(spec).nominal != null);
}

export function buildCatalogReport(records: ReadonlyArray<CatalogComponent> = CATALOG_COMPONENTS): CatalogReport {
  const validation = validateCatalog(records);
  const seenIds = new Map<string, number>();
  const seenProducts = new Map<string, number>();
  const duplicateIds: string[] = [];
  const duplicateProducts: string[] = [];
  records.forEach((component, index) => {
    if (seenIds.has(component.id)) duplicateIds.push(component.id);
    else seenIds.set(component.id, index);
    if (component.manufacturer && component.model) {
      const key = `${component.manufacturer.trim().toLowerCase()}|${component.model.trim().toLowerCase()}`;
      if (seenProducts.has(key)) duplicateProducts.push(`${component.manufacturer} ${component.model}`);
      else seenProducts.set(key, index);
    }
  });

  const real = records.filter((component) => component.verificationStatus !== "unverified");
  const byGroup = Object.fromEntries(CATALOG_GROUPS.map((group) => [group, 0])) as Record<CatalogGroup, number>;
  const byCategory: Record<string, number> = {};
  const byManufacturer: Record<string, number> = {};
  const byVerification: Record<string, number> = { verified: 0, "partially-verified": 0, estimated: 0, unverified: 0 };
  const missingSpecs: string[] = [];
  const missingSources: string[] = [];
  const missingDimensions: string[] = [];
  const missingGeometryMapping: string[] = [];
  let withVerifiedSpecs = 0;
  let withOfficialSource = 0;
  let withAnySource = 0;
  let withPrice = 0;
  let withKnownMass = 0;
  let withKnownDimensions = 0;
  let incompleteEngineeringData = 0;

  for (const component of records) {
    byVerification[component.verificationStatus] = (byVerification[component.verificationStatus] ?? 0) + 1;
    const isReal = component.verificationStatus !== "unverified";
    if (isReal) {
      const group = getComponentGroup(component);
      byGroup[group] = (byGroup[group] ?? 0) + 1;
      byCategory[getCategoryLabel(component.category)] = (byCategory[getCategoryLabel(component.category)] ?? 0) + 1;
      const manufacturer = component.manufacturer?.trim() || "Unspecified manufacturer";
      byManufacturer[manufacturer] = (byManufacturer[manufacturer] ?? 0) + 1;
    }
    if (component.verificationStatus === "verified") withVerifiedSpecs += 1;
    if (component.sources.length > 0) withAnySource += 1;
    if (component.sources.some((source) => OFFICIAL_SOURCE_TYPES.has(source.type) && source.url)) withOfficialSource += 1;
    if (component.estimatedCostUsd != null) withPrice += 1;
    const massKnown = specBounds(component.specs.mechanical?.massG).nominal != null;
    if (massKnown) withKnownMass += 1;
    const dimsKnown = hasKnownDimensions(component);
    if (dimsKnown) withKnownDimensions += 1;
    const hasAnySpecs = Object.values(component.specs).some((block) => block != null && Object.keys(block).length > 0);
    if (isReal) {
      if (!hasAnySpecs) missingSpecs.push(component.id);
      if (component.sources.length === 0) missingSources.push(component.id);
      if (!dimsKnown) missingDimensions.push(component.id);
      if (geometryFamilyForComponent(component) === "generic") missingGeometryMapping.push(component.id);
      if (!hasAnySpecs || !dimsKnown || !massKnown) incompleteEngineeringData += 1;
    }
  }

  return {
    totalEntries: records.length,
    uniqueIds: seenIds.size,
    uniqueProducts: seenProducts.size,
    realEntries: real.length,
    genericEntries: records.length - real.length,
    duplicateIds,
    duplicateProducts,
    invalidEntries: new Set(validation.issues.map((issue) => issue.componentId).filter(Boolean)).size,
    invalidIssues: validation.issues.map((issue) => `${issue.componentId ?? "(root)"} ${issue.path}: ${issue.message}`),
    byGroup,
    byCategory: Object.fromEntries(Object.entries(byCategory).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))),
    byManufacturer: Object.fromEntries(Object.entries(byManufacturer).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))),
    byVerification,
    withVerifiedSpecs,
    withOfficialSource,
    withAnySource,
    withPrice,
    withKnownMass,
    withKnownDimensions,
    missingSpecs,
    missingSources,
    missingDimensions,
    missingGeometryMapping,
    incompleteEngineeringData,
  };
}

export function formatCatalogReport(report: CatalogReport): string {
  const pct = (count: number, total: number) => (total === 0 ? "0.0%" : `${((count / total) * 100).toFixed(1)}%`);
  const lines: string[] = [];
  lines.push("FORGE COMPONENT CATALOG REPORT");
  lines.push("===============================");
  lines.push(`Total catalog entries: ${report.totalEntries}`);
  lines.push(`Unique component IDs: ${report.uniqueIds}`);
  lines.push(`Unique manufacturer/model products: ${report.uniqueProducts}`);
  lines.push(`Real (non-generic) entries: ${report.realEntries}`);
  lines.push(`Generic unverified placeholder entries: ${report.genericEntries}`);
  lines.push(`Validation issues: ${report.invalidIssues.length} (entries affected: ${report.invalidEntries})`);
  lines.push(`Duplicate IDs: ${report.duplicateIds.length ? report.duplicateIds.join(", ") : "none"}`);
  lines.push(`Duplicate products: ${report.duplicateProducts.length ? report.duplicateProducts.join(", ") : "none"}`);
  lines.push("");
  lines.push("Real entries by group:");
  for (const group of CATALOG_GROUPS) {
    lines.push(`  ${CATALOG_GROUP_LABELS[group]}: ${report.byGroup[group] ?? 0}`);
  }
  lines.push("");
  lines.push("Real entries by category:");
  for (const [category, count] of Object.entries(report.byCategory)) {
    lines.push(`  ${category}: ${count}`);
  }
  lines.push("");
  const namedManufacturers = Object.keys(report.byManufacturer).filter(
    (manufacturer) => manufacturer !== "Unspecified manufacturer",
  );
  lines.push(
    `Real entries by manufacturer (${namedManufacturers.length} named manufacturers, plus ${report.byManufacturer["Unspecified manufacturer"] ?? 0} commodity/standard entries without one manufacturer):`,
  );
  for (const [manufacturer, count] of Object.entries(report.byManufacturer)) {
    lines.push(`  ${manufacturer}: ${count}`);
  }
  lines.push("");
  lines.push("Verification and coverage:");
  lines.push(`  Verified: ${report.byVerification.verified ?? 0} (${pct(report.byVerification.verified ?? 0, report.realEntries)} of real entries)`);
  lines.push(`  Partially verified: ${report.byVerification["partially-verified"] ?? 0}`);
  lines.push(`  Estimated: ${report.byVerification.estimated ?? 0}`);
  lines.push(`  Unverified generic: ${report.byVerification.unverified ?? 0}`);
  lines.push(`  With at least one verified specification set: ${report.withVerifiedSpecs}`);
  lines.push(`  With at least one official source URL: ${report.withOfficialSource} (${pct(report.withOfficialSource, report.realEntries)})`);
  lines.push(`  With any source record: ${report.withAnySource} (${pct(report.withAnySource, report.realEntries)})`);
  lines.push(`  With known price: ${report.withPrice} (${pct(report.withPrice, report.realEntries)})`);
  lines.push(`  With known mass: ${report.withKnownMass} (${pct(report.withKnownMass, report.realEntries)})`);
  lines.push(`  With known dimensions: ${report.withKnownDimensions} (${pct(report.withKnownDimensions, report.realEntries)})`);
  lines.push(`  With geometry family mapping: ${report.realEntries - report.missingGeometryMapping.length} (${pct(report.realEntries - report.missingGeometryMapping.length, report.realEntries)})`);
  lines.push(`  Missing specs: ${report.missingSpecs.length}`);
  lines.push(`  Missing sources: ${report.missingSources.length}`);
  lines.push(`  Missing dimensions: ${report.missingDimensions.length}`);
  lines.push(`  Incomplete engineering data (missing specs, dimensions, or mass): ${report.incompleteEngineeringData}`);
  if (report.invalidIssues.length > 0) {
    lines.push("");
    lines.push("Validation issues:");
    for (const issue of report.invalidIssues.slice(0, 50)) lines.push(`  - ${issue}`);
  }
  return lines.join("\n");
}
