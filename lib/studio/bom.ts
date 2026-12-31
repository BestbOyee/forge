import type { CatalogComponent } from "@/types/catalog";
import type { EngineeringProject } from "@/types/project";
import type { StudioDesign, StudioComponentInstance } from "@/types/studio";
import { getCategoryLabel } from "@/lib/catalog/categories";
import { buildSpecRows, CATALOG_VERIFICATION_LABELS } from "@/lib/catalog/format";
import {
  componentCostUsd,
  componentMassG,
  getStudioCatalogComponent,
} from "@/lib/studio/library";
import {
  normalizeStudioDesign,
  studioDocumentOf,
  summarizeStudioDesign,
} from "@/lib/studio/design";

export type BomValueStatus = "known" | "estimated" | "unknown";
export type BomTotalStatus = "complete" | "estimated" | "incomplete" | "unknown";

export interface BomComponentInstance {
  id: string;
  name: string;
  positionCm: { x: number; y: number; z: number };
}

export interface BomComponentLine {
  catalogComponentId: string | null;
  name: string;
  category: string;
  categoryLabel: string;
  quantity: number;
  instanceIds: string[];
  instances: BomComponentInstance[];
  roleInAssembly: string;
  unitCostUsd: number | null;
  totalCostUsd: number | null;
  unitMassG: number | null;
  totalMassG: number | null;
  costStatus: BomValueStatus;
  massStatus: BomValueStatus;
  costNote: string | null;
  sourceLabel: string | null;
  verificationLabel: string;
  procurementStatus: string;
  procurementLabel: string;
}

export interface DesignBudgetSummary {
  limitUsd: number | null;
  knownAssemblyCostUsd: number;
  remainingUsd: number | null;
  overBudgetUsd: number | null;
  status: "no-budget" | "within-budget" | "within-budget-incomplete" | "over-budget";
  overBudget: boolean;
  costIncomplete: boolean;
  message: string;
  unknownCostItemNames: string[];
}

export interface DesignBom {
  source: "studio" | "blueprint" | "empty";
  componentCount: number;
  lines: BomComponentLine[];
  knownMassG: number;
  totalMassG: number | null;
  totalMassStatus: BomTotalStatus;
  unknownMassCount: number;
  unknownMassItemNames: string[];
  knownCostUsd: number;
  totalCostUsd: number | null;
  totalCostStatus: BomTotalStatus;
  unknownCostCount: number;
  unknownCostItemNames: string[];
  dimensionsCm: { x: number; y: number; z: number } | null;
  budget: DesignBudgetSummary;
}

export interface DesignSpecRow {
  label: string;
  value: string;
  known: boolean;
}

export interface DesignSpecGroup {
  id: "mechanical" | "electrical" | "power" | "structural" | "control";
  title: string;
  rows: DesignSpecRow[];
}

const POWER_CATEGORIES = new Set([
  "battery",
  "battery-management",
  "power-supply",
  "charging-module",
  "power-distribution",
  "voltage-regulator",
  "solar-panel",
]);
const STRUCTURAL_CATEGORIES = new Set([
  "frame",
  "chassis",
  "structural-material",
  "mechanical-linkage",
  "panel",
  "airframe",
  "linear-motion",
  "bracket",
]);
const FASTENER_CATEGORIES = new Set(["fastener", "connector", "support-hardware"]);
const CONTROL_CATEGORIES = new Set([
  "microcontroller",
  "development-board",
  "single-board-computer",
  "flight-controller",
  "data-acquisition",
  "environmental-controller",
  "motor-controller",
]);

function round(value: number, digits = 2): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

function catalogSourceLabel(catalog: CatalogComponent | null): string | null {
  if (!catalog) return null;
  const source = catalog.sources[0];
  if (!source) return catalog.dataSource || null;
  const publisher = source.publisher ? `${source.publisher}: ` : "";
  return `${publisher}${source.title}`;
}

function catalogVerificationLabel(catalog: CatalogComponent | null): string {
  if (!catalog) return "Not linked to catalog";
  return CATALOG_VERIFICATION_LABELS[catalog.verificationStatus] ?? "Unknown";
}

function priceStatus(catalog: CatalogComponent | null): BomValueStatus {
  if (!catalog || componentCostUsd(catalog) == null) return "unknown";
  return catalog.verificationStatus === "verified" ? "known" : "estimated";
}

function massStatus(catalog: CatalogComponent | null): BomValueStatus {
  if (!catalog || componentMassG(catalog) == null) return "unknown";
  return catalog.verificationStatus === "verified" ? "known" : "estimated";
}

function roleInAssembly(catalog: CatalogComponent | null): string {
  if (!catalog) return "Part placed in the assembly; catalog details unavailable.";
  return catalog.primaryFunction || catalog.description || "Part placed in the assembly.";
}

export interface BomInputInstance {
  id: string;
  catalogComponentId: string | null;
  name?: string | null;
  positionCm?: { x: number; y: number; z: number };
  fallback?: {
    quantity?: number;
    estimatedCost?: number | null;
    massG?: number | null;
  };
}

function inventoryStatusFor(
  project: EngineeringProject | null | undefined,
  instanceIds: string[],
): { status: string; label: string } {
  const items = project?.buildWorkspace?.inventory?.components ?? [];
  if (items.length === 0) return { status: "not-tracked", label: "Not tracked" };
  const matched = items.filter((item) => instanceIds.includes(item.componentId));
  if (matched.length === 0) return { status: "not-listed", label: "Not in inventory" };
  const required = matched.reduce((sum, item) => sum + item.quantityRequired, 0);
  const acquired = matched.reduce((sum, item) => sum + item.quantityAcquired, 0);
  const installed = matched.reduce((sum, item) => sum + item.quantityInstalled, 0);
  if (installed >= required && required > 0) return { status: "installed", label: "Installed" };
  if (acquired >= required && required > 0) return { status: "available", label: "Acquired" };
  if (acquired > 0) return { status: "partially-available", label: "Partially acquired" };
  return { status: "missing", label: "Not acquired" };
}

function aggregateLines(
  instances: BomInputInstance[],
  options: { includeFallbackCost?: boolean } = {},
): {
  lines: BomComponentLine[];
  unknownCostItemNames: string[];
  unknownMassItemNames: string[];
  knownCostUsd: number;
  knownMassG: number;
  unknownCostCount: number;
  unknownMassCount: number;
  hasEstimatedCost: boolean;
} {
  const groups = new Map<string, BomComponentLine & { _fallbackCost: number | null; _fallbackCostUnknown: boolean; _fallbackMass: number | null; _fallbackMassUnknown: boolean }>();

  for (const instance of instances) {
    const catalog = instance.catalogComponentId
      ? getStudioCatalogComponent(instance.catalogComponentId)
      : null;
    const key = catalog?.id ?? `custom:${instance.catalogComponentId ?? instance.name ?? instance.id}`;
    const displayName =
      catalog?.name ?? instance.name?.trim() ?? "Unlinked component";
    const fallbackCost =
      options.includeFallbackCost && instance.fallback?.estimatedCost != null
        ? instance.fallback.estimatedCost
        : null;
    const fallbackMass = instance.fallback?.massG ?? null;
    const existing = groups.get(key);
    if (existing) {
      existing.quantity += 1;
      existing.instanceIds.push(instance.id);
      existing.instances.push({
        id: instance.id,
        name: displayName,
        positionCm: instance.positionCm ?? { x: 0, y: 0, z: 0 },
      });
      if (existing._fallbackCost == null && fallbackCost != null) existing._fallbackCost = fallbackCost;
      if (existing._fallbackMass == null && fallbackMass != null) existing._fallbackMass = fallbackMass;
      if (componentCostUsd(catalog) == null && fallbackCost == null) existing._fallbackCostUnknown = true;
      if (componentMassG(catalog) == null && fallbackMass == null) existing._fallbackMassUnknown = true;
      continue;
    }
    const unitCost = componentCostUsd(catalog);
    const unitMass = componentMassG(catalog);
    const costStat = priceStatus(catalog);
    const massStat = massStatus(catalog);
    groups.set(key, {
      catalogComponentId: catalog?.id ?? instance.catalogComponentId ?? null,
      name: displayName,
      category: catalog?.category ?? "other",
      categoryLabel: catalog ? getCategoryLabel(catalog.category) : "Other",
      quantity: 1,
      instanceIds: [instance.id],
      instances: [
        {
          id: instance.id,
          name: displayName,
          positionCm: instance.positionCm ?? { x: 0, y: 0, z: 0 },
        },
      ],
      roleInAssembly: roleInAssembly(catalog),
      unitCostUsd: unitCost ?? fallbackCost,
      totalCostUsd:
        unitCost != null
          ? round(unitCost)
          : fallbackCost != null
            ? round(fallbackCost)
            : null,
      unitMassG: unitMass ?? fallbackMass,
      totalMassG:
        unitMass != null
          ? round(unitMass)
          : fallbackMass != null
            ? round(fallbackMass)
            : null,
      costStatus: unitCost != null ? costStat : fallbackCost != null ? "estimated" : "unknown",
      massStatus: unitMass != null ? massStat : fallbackMass != null ? "estimated" : "unknown",
      costNote: catalog?.costNote ?? null,
      sourceLabel: catalogSourceLabel(catalog),
      verificationLabel: catalogVerificationLabel(catalog),
      procurementStatus: "not-tracked",
      procurementLabel: "Not tracked",
      _fallbackCost: null,
      _fallbackCostUnknown: unitCost == null && fallbackCost == null,
      _fallbackMass: null,
      _fallbackMassUnknown: unitMass == null && fallbackMass == null,
    });
  }

  let knownCostUsd = 0;
  let knownMassG = 0;
  let unknownCostCount = 0;
  let unknownMassCount = 0;
  let hasEstimatedCost = false;
  const unknownCostItemNames: string[] = [];
  const unknownMassItemNames: string[] = [];

  const lines = Array.from(groups.values()).map((group) => {
    const unitCost = group.unitCostUsd;
    const totalCost = unitCost == null ? null : round(unitCost * group.quantity);
    const unitMass = group.unitMassG;
    const totalMass = unitMass == null ? null : round(unitMass * group.quantity);
    if (totalCost != null) {
      knownCostUsd += totalCost;
      if (group.costStatus === "estimated") hasEstimatedCost = true;
    } else {
      unknownCostCount += group.quantity;
      unknownCostItemNames.push(group.name);
    }
    if (totalMass != null) {
      knownMassG += totalMass;
    } else {
      unknownMassCount += group.quantity;
      unknownMassItemNames.push(group.name);
    }
    return {
      catalogComponentId: group.catalogComponentId,
      name: group.name,
      category: group.category,
      categoryLabel: group.categoryLabel,
      quantity: group.quantity,
      instanceIds: group.instanceIds,
      instances: group.instances,
      roleInAssembly: group.roleInAssembly,
      unitCostUsd: unitCost,
      totalCostUsd: totalCost,
      unitMassG: unitMass,
      totalMassG: totalMass,
      costStatus: totalCost == null ? "unknown" : group.costStatus,
      massStatus: totalMass == null ? "unknown" : group.massStatus,
      costNote: group.costNote,
      sourceLabel: group.sourceLabel,
      verificationLabel: group.verificationLabel,
      procurementStatus: group.procurementStatus,
      procurementLabel: group.procurementLabel,
    } satisfies BomComponentLine;
  });

  return {
    lines,
    unknownCostItemNames,
    unknownMassItemNames,
    knownCostUsd: round(knownCostUsd),
    knownMassG: round(knownMassG),
    unknownCostCount,
    unknownMassCount,
    hasEstimatedCost,
  };
}

export function summarizeBudget(
  budgetLimit: number | null | undefined,
  knownCostUsd: number,
  unknownCostCount: number,
  unknownCostItemNames: string[],
): DesignBudgetSummary {
  const limit = typeof budgetLimit === "number" && Number.isFinite(budgetLimit) ? budgetLimit : null;
  const costIncomplete = unknownCostCount > 0;
  if (limit == null) {
    return {
      limitUsd: null,
      knownAssemblyCostUsd: knownCostUsd,
      remainingUsd: null,
      overBudgetUsd: null,
      status: "no-budget",
      overBudget: false,
      costIncomplete,
      unknownCostItemNames,
      message: costIncomplete
        ? `Known component cost is $${knownCostUsd.toFixed(2)}. Cost is incomplete because ${unknownCostCount} item${unknownCostCount === 1 ? "" : "s"} lack catalog pricing.`
        : `Known component cost is $${knownCostUsd.toFixed(2)}. Add a project budget to compare it against a limit.`,
    };
  }
  const remaining = round(limit - knownCostUsd);
  if (remaining < 0) {
    const over = round(Math.abs(remaining));
    const incompleteNote = costIncomplete
      ? ` Cost is also incomplete: ${unknownCostCount} item${unknownCostCount === 1 ? "" : "s"} lack catalog pricing.`
      : "";
    return {
      limitUsd: limit,
      knownAssemblyCostUsd: knownCostUsd,
      remainingUsd: remaining,
      overBudgetUsd: over,
      status: "over-budget",
      overBudget: true,
      costIncomplete,
      unknownCostItemNames,
      message: `Your current assembly exceeds the project budget by $${over.toFixed(2)}. Consider a lower-cost alternative for the selected component.${incompleteNote}`,
    };
  }
  if (costIncomplete) {
    return {
      limitUsd: limit,
      knownAssemblyCostUsd: knownCostUsd,
      remainingUsd: remaining,
      overBudgetUsd: null,
      status: "within-budget-incomplete",
      overBudget: false,
      costIncomplete,
      unknownCostItemNames,
      message: `Known component cost is $${knownCostUsd.toFixed(2)} with $${remaining.toFixed(2)} of the budget remaining. Cost is incomplete because ${unknownCostCount} item${unknownCostCount === 1 ? "" : "s"} lack catalog pricing.`,
    };
  }
  return {
    limitUsd: limit,
    knownAssemblyCostUsd: knownCostUsd,
    remainingUsd: remaining,
    overBudgetUsd: null,
    status: "within-budget",
    overBudget: false,
    costIncomplete,
    unknownCostItemNames,
    message: `Known component cost is $${knownCostUsd.toFixed(2)} with $${remaining.toFixed(2)} of the project budget remaining.`,
  };
}

function finalizeBom(args: {
  source: DesignBom["source"];
  instances: BomInputInstance[];
  componentCount: number;
  dimensionsCm: { x: number; y: number; z: number } | null;
  project: EngineeringProject | null | undefined;
  includeFallbackCost?: boolean;
}): DesignBom {
  const aggregate = aggregateLines(args.instances, {
    includeFallbackCost: args.includeFallbackCost,
  });
  for (const line of aggregate.lines) {
    const procurement = inventoryStatusFor(args.project, line.instanceIds);
    line.procurementStatus = procurement.status;
    line.procurementLabel = procurement.label;
  }
  const isEmpty = args.componentCount === 0;
  const totalCostStatus: BomTotalStatus = isEmpty
    ? "unknown"
    : aggregate.unknownCostCount > 0
      ? "incomplete"
      : aggregate.hasEstimatedCost
        ? "estimated"
        : "complete";
  const totalMassStatus: BomTotalStatus = isEmpty
    ? "unknown"
    : aggregate.unknownMassCount > 0
      ? "incomplete"
      : "complete";
  return {
    source: args.source,
    componentCount: args.componentCount,
    lines: aggregate.lines,
    knownMassG: aggregate.knownMassG,
    totalMassG: aggregate.unknownMassCount > 0 ? null : aggregate.knownMassG,
    totalMassStatus,
    unknownMassCount: aggregate.unknownMassCount,
    unknownMassItemNames: aggregate.unknownMassItemNames,
    knownCostUsd: aggregate.knownCostUsd,
    totalCostUsd: aggregate.unknownCostCount > 0 ? null : aggregate.knownCostUsd,
    totalCostStatus,
    unknownCostCount: aggregate.unknownCostCount,
    unknownCostItemNames: aggregate.unknownCostItemNames,
    dimensionsCm: args.dimensionsCm,
    budget: summarizeBudget(
      args.project?.budget,
      aggregate.knownCostUsd,
      aggregate.unknownCostCount,
      aggregate.unknownCostItemNames,
    ),
  };
}

/** Build the derived BOM from the authoritative Studio design (or a legacy blueprint). */
export function buildProjectBom(project: EngineeringProject): DesignBom {
  const design = normalizeStudioDesign(project.studioDesign, project.id);
  if (design) {
    const summary = summarizeStudioDesign(studioDocumentOf(design));
    return finalizeBom({
      source: "studio",
      instances: design.components.map((instance) => ({
        id: instance.id,
        catalogComponentId: instance.catalogComponentId,
        positionCm: {
          x: instance.position.x,
          y: instance.position.y,
          z: instance.position.z,
        },
      })),
      componentCount: design.components.length,
      dimensionsCm: summary.boundingBoxCm,
      project,
    });
  }
  const components = project.blueprint?.components ?? [];
  return finalizeBom({
    source: components.length > 0 ? "blueprint" : "empty",
    instances: components.map((component) => ({
      id: component.id,
      catalogComponentId: component.catalogComponentId ?? null,
      name: component.name,
      fallback: {
        estimatedCost: component.estimatedCost ?? null,
      },
    })),
    componentCount: components.length,
    dimensionsCm: null,
    project,
    includeFallbackCost: true,
  });
}

/** Build a BOM from an arbitrary Studio design snapshot (used for revisions). */
export function buildDesignSnapshotBom(design: Pick<StudioDesign, "components">): DesignBom {
  const document = {
    name: "Revision",
    components: design.components,
    connections: [],
  };
  const summary = summarizeStudioDesign(document);
  return finalizeBom({
    source: design.components.length > 0 ? "studio" : "empty",
    instances: design.components.map((instance) => ({
      id: instance.id,
      catalogComponentId: instance.catalogComponentId,
      positionCm: {
        x: instance.position.x,
        y: instance.position.y,
        z: instance.position.z,
      },
    })),
    componentCount: design.components.length,
    dimensionsCm: summary.boundingBoxCm,
    project: null,
  });
}

function formatSpecValue(value: number, unit: string): string {
  const rounded = Math.round(value * 100) / 100;
  return `${rounded} ${unit}`;
}

function uniqueCatalogNames(instances: StudioComponentInstance[]): CatalogComponent[] {
  const seen = new Set<string>();
  const list: CatalogComponent[] = [];
  for (const instance of instances) {
    const catalog = getStudioCatalogComponent(instance.catalogComponentId);
    if (!catalog || seen.has(catalog.id)) continue;
    seen.add(catalog.id);
    list.push(catalog);
  }
  return list;
}

function compactList(names: string[]): string {
  if (names.length === 0) return "Unknown";
  if (names.length <= 2) return names.join(", ");
  return `${names.slice(0, 2).join(", ")} +${names.length - 2} more`;
}

/** Derive concise engineering specifications from the authoritative design. */
export function deriveDesignSpecs(project: EngineeringProject): DesignSpecGroup[] {
  const design = normalizeStudioDesign(project.studioDesign, project.id);
  const components = design?.components ?? [];
  const catalogs = uniqueCatalogNames(components);
  const summary = design
    ? summarizeStudioDesign(studioDocumentOf(design))
    : { knownMassG: 0, unknownMassCount: 0, boundingBoxCm: null as { x: number; y: number; z: number } | null };
  const bom = buildProjectBom(project);
  const groups: DesignSpecGroup[] = [];
  const isElectronics = project.discipline === "robotics-electronics";
  const hasElectrical = catalogs.some(
    (catalog) =>
      catalog.specs.electrical != null ||
      catalog.specs.power != null ||
      catalog.specs.communication != null,
  );
  const hasPower =
    isElectronics ||
    catalogs.some((catalog) => POWER_CATEGORIES.has(catalog.category));

  const massValue =
    bom.componentCount === 0
      ? "Unknown (assembly is empty)"
      : bom.unknownMassCount > 0
        ? `${bom.knownMassG} g known, incomplete (${bom.unknownMassCount} item${bom.unknownMassCount === 1 ? "" : "s"} lack mass)`
        : formatSpecValue(bom.knownMassG, "g");
  const dimensionValue = summary.boundingBoxCm
    ? `${summary.boundingBoxCm.x} × ${summary.boundingBoxCm.y} × ${summary.boundingBoxCm.z} cm`
    : "Unknown";

  groups.push({
    id: "mechanical",
    title: "Mechanical",
    rows: [
      { label: "Known assembly mass", value: massValue, known: bom.componentCount > 0 && bom.unknownMassCount === 0 },
      { label: "Overall dimensions", value: dimensionValue, known: summary.boundingBoxCm != null },
      {
        label: "Structural components",
        value: compactList(
          catalogs
            .filter((catalog) => STRUCTURAL_CATEGORIES.has(catalog.category))
            .map((catalog) => catalog.name),
        ),
        known: catalogs.some((catalog) => STRUCTURAL_CATEGORIES.has(catalog.category)),
      },
      {
        label: "Fasteners & connectors",
        value: compactList(
          catalogs
            .filter((catalog) => FASTENER_CATEGORIES.has(catalog.category))
            .map((catalog) => catalog.name),
        ),
        known: catalogs.some((catalog) => FASTENER_CATEGORIES.has(catalog.category)),
      },
    ],
  });

  if (hasPower) {
    const powerCatalogs = catalogs.filter((catalog) => POWER_CATEGORIES.has(catalog.category));
    const powerCount = components.filter((instance) => {
      const catalog = getStudioCatalogComponent(instance.catalogComponentId);
      return catalog != null && POWER_CATEGORIES.has(catalog.category);
    }).length;
    const capacities = catalogs
      .map((catalog) => catalog.specs.power?.capacityMah)
      .filter((spec) => spec != null && spec.value != null)
      .map((spec) => spec!.value as number);
    const maxCurrents = catalogs
      .map((catalog) => catalog.specs.electrical?.outputCurrentMax)
      .filter((spec) => spec != null && spec.value != null)
      .map((spec) => spec!.value as number);
    const nominalVoltages = Array.from(
      new Set(
        catalogs.flatMap((catalog) => {
          const values: string[] = [];
          const powerVoltage = catalog.specs.power?.nominalVoltage;
          if (powerVoltage?.value != null) values.push(`${powerVoltage.value} ${powerVoltage.unit}`);
          const outputVoltage = catalog.specs.electrical?.outputVoltage;
          if (outputVoltage?.value != null) values.push(`${outputVoltage.value} ${outputVoltage.unit}`);
          return values;
        }),
      ),
    );
    groups.push({
      id: "power",
      title: "Power system",
      rows: [
        {
          label: "Power components",
          value:
            powerCount > 0
              ? `${compactList(powerCatalogs.map((catalog) => catalog.name))} (${powerCount} placed)`
              : "Unknown (no power component placed)",
          known: powerCount > 0,
        },
        {
          label: "Nominal / output voltage",
          value: nominalVoltages.length > 0 ? nominalVoltages.join(", ") : "Unknown",
          known: nominalVoltages.length > 0,
        },
        {
          label: "Battery capacity",
          value: capacities.length > 0 ? `${capacities.reduce((a, b) => a + b, 0)} mAh` : "Unknown",
          known: capacities.length > 0,
        },
        {
          label: "Maximum supply current",
          value: maxCurrents.length > 0 ? `${Math.max(...maxCurrents)} mA` : "Unknown",
          known: maxCurrents.length > 0,
        },
      ],
    });
  }

  if (isElectronics || hasElectrical) {
    const supplyRows: string[] = [];
    const logicRows: string[] = [];
    const controllers = catalogs.filter((catalog) => CONTROL_CATEGORIES.has(catalog.category));
    const protocols = new Set<string>();
    let knownMaxDraw = 0;
    let unknownDrawComponents = 0;
    for (const catalog of catalogs) {
      const rowList = buildSpecRows(catalog);
      const supply = rowList.find((row) => row.id === "supplyVoltage" || row.id === "nominalVoltage");
      if (supply) supplyRows.push(`${supply.value} (${catalog.name})`);
      const logic = rowList.find((row) => row.id === "logicVoltage");
      if (logic) logicRows.push(`${logic.value} (${catalog.name})`);
      for (const protocol of catalog.specs.communication?.protocols ?? []) protocols.add(protocol);
      const draw =
        catalog.specs.electrical?.currentDrawMax?.value ??
        catalog.specs.electrical?.currentDrawTypical?.value;
      if (draw != null) knownMaxDraw += draw;
      else if (catalog.specs.electrical != null && catalog.category !== "power-supply") unknownDrawComponents += 1;
    }
    groups.push({
      id: "electrical",
      title: "Electrical & control",
      rows: [
        {
          label: "Controller",
          value:
            controllers.length > 0
              ? compactList(controllers.map((catalog) => catalog.name))
              : "Unknown (no controller placed)",
          known: controllers.length > 0,
        },
        {
          label: "Supply voltage",
          value: supplyRows.length > 0 ? compactList(supplyRows) : "Unknown",
          known: supplyRows.length > 0,
        },
        {
          label: "Logic voltage",
          value: logicRows.length > 0 ? compactList(logicRows) : "Unknown",
          known: logicRows.length > 0,
        },
        {
          label: "Known maximum current draw",
          value:
            knownMaxDraw > 0
              ? `${formatSpecValue(knownMaxDraw, "mA")}${unknownDrawComponents > 0 ? ` (incomplete: ${unknownDrawComponents} unrated)` : ""}`
              : "Unknown",
          known: knownMaxDraw > 0 && unknownDrawComponents === 0,
        },
      ],
    });
    if (protocols.size > 0) {
      groups.push({
        id: "control",
        title: "Communication",
        rows: [
          {
            label: "Protocols in use",
            value: Array.from(protocols).join(", "),
            known: true,
          },
          {
            label: "Connections defined in Studio",
            value: String(design?.connections?.length ?? 0),
            known: (design?.connections?.length ?? 0) > 0,
          },
        ],
      });
    }
  }

  return groups;
}
