import type { CatalogComponent, SpecNumber } from "@/types/catalog";
import { CATALOG_COMPONENTS } from "./data";
import { getComponentRole, getComponentSubcategory } from "./categories";
import { specBounds } from "./format";

export interface CatalogAlternative {
  component: CatalogComponent;
  /** Higher means more similar on relevant, known engineering characteristics. */
  score: number;
  /** Factual differences from the selected component. Unknown values are never invented. */
  tradeoffs: string[];
  sameCategory: boolean;
  notes: string[];
}

function numeric(spec: SpecNumber | undefined): number | null {
  const value = specBounds(spec).nominal;
  return value != null && Number.isFinite(value) ? value : null;
}

function voltageRange(component: CatalogComponent): { min: number; max: number } | null {
  const e = component.specs.electrical;
  const p = component.specs.power;
  const candidates = [
    e?.supplyVoltage,
    e?.inputVoltage,
    e?.motorSupplyVoltage,
    p?.nominalVoltage,
    p?.voltageRange,
  ].filter((spec): spec is SpecNumber => spec != null && spec.unit === "V");
  for (const spec of candidates) {
    if (spec.min != null || spec.max != null) {
      const min = spec.min ?? spec.max ?? 0;
      const max = spec.max ?? spec.min ?? 0;
      if (max > 0) return { min, max };
    } else if (spec.value != null && spec.value > 0) {
      return { min: spec.value, max: spec.value };
    }
  }
  return null;
}

function compareMetric(
  label: string,
  unit: string,
  a: number | null,
  b: number | null,
  higherLabel: string,
  lowerLabel: string,
): string | null {
  if (a == null || b == null) return null;
  if (Math.abs(a - b) < 1e-9) return null;
  const direction = b > a ? higherLabel : lowerLabel;
  return `${direction}: ${label} ${b} ${unit} vs ${a} ${unit}`;
}

function formatUsd(value: number): string {
  return `$${value.toFixed(2)}`;
}

function metricDefs(component: CatalogComponent): { key: string; label: string; unit: string; value: number | null; higher: string; lower: string; weight: number }[] {
  const m = component.specs.mechanical;
  const e = component.specs.electrical;
  const p = component.specs.power;
  return [
    { key: "torque", label: "torque", unit: "kg·cm", value: numeric(m?.ratedTorqueKgCm) ?? numeric(m?.stallTorqueKgCm), higher: "Greater torque", lower: "Lower torque", weight: 1.2 },
    { key: "rpm", label: "speed", unit: "rpm", value: numeric(m?.noLoadSpeedRpm) ?? numeric(m?.speedRpm), higher: "Higher speed", lower: "Lower speed", weight: 1.0 },
    { key: "capacity", label: "capacity", unit: "mAh", value: numeric(p?.capacityMah), higher: "Higher capacity", lower: "Lower capacity", weight: 1.2 },
    { key: "current", label: "current rating", unit: "A", value: numeric(e?.outputCurrentMax) ?? numeric(e?.currentDrawMax), higher: "Higher current rating", lower: "Lower current rating", weight: 0.8 },
    { key: "weight", label: "weight", unit: "g", value: numeric(m?.massG), higher: "Heavier", lower: "Lower weight", weight: 0.6 },
    { key: "stroke", label: "stroke", unit: "mm", value: numeric(m?.strokeLengthMm), higher: "Longer stroke", lower: "Shorter stroke", weight: 1.0 },
    { key: "density", label: "density", unit: "kg/m³", value: numeric(m?.densityKgM3), higher: "Higher density", lower: "Lower density", weight: 0.4 },
  ];
}

function sizeKey(component: CatalogComponent): { label: string; value: number[] } | null {
  const m = component.specs.mechanical;
  const dims = [numeric(m?.lengthMm), numeric(m?.widthMm), numeric(m?.heightMm)].filter((value): value is number => value != null);
  if (dims.length >= 2) return { label: `${dims.map((value) => Math.round(value)).join(" × ")} mm`, value: dims };
  const dia = numeric(m?.diameterMm) ?? numeric(m?.outerDiameterMm);
  if (dia != null) return { label: `Ø ${dia} mm`, value: [dia] };
  return null;
}

function buildTradeoffs(base: CatalogComponent, candidate: CatalogComponent): { tradeoffs: string[]; similarity: number; comparable: number } {
  const tradeoffs: string[] = [];
  let similarity = 0;
  let comparable = 0;

  const basePrice = base.estimatedCostUsd;
  const candidatePrice = candidate.estimatedCostUsd;
  if (basePrice != null && candidatePrice != null && Math.abs(basePrice - candidatePrice) >= 0.01) {
    if (candidatePrice < basePrice) tradeoffs.push(`Lower cost: ${formatUsd(candidatePrice)} vs ${formatUsd(basePrice)}`);
    else tradeoffs.push(`Higher cost: ${formatUsd(candidatePrice)} vs ${formatUsd(basePrice)}`);
  } else if (basePrice == null && candidatePrice == null) {
    tradeoffs.push("Price unavailable for both options");
  } else if (candidatePrice == null) {
    tradeoffs.push("Price unavailable for this alternative");
  } else {
    tradeoffs.push(`Price ${formatUsd(candidatePrice)} vs unavailable on the selected part`);
  }

  const baseVoltage = voltageRange(base);
  const candidateVoltage = voltageRange(candidate);
  if (baseVoltage && candidateVoltage) {
    comparable += 1;
    const overlaps = candidateVoltage.max >= baseVoltage.min && candidateVoltage.min <= baseVoltage.max;
    similarity += overlaps ? 1 : 0.2;
    const baseText = baseVoltage.min === baseVoltage.max ? `${baseVoltage.min} V` : `${baseVoltage.min}–${baseVoltage.max} V`;
    const candidateText = candidateVoltage.min === candidateVoltage.max ? `${candidateVoltage.min} V` : `${candidateVoltage.min}–${candidateVoltage.max} V`;
    if (baseVoltage.min !== candidateVoltage.min || baseVoltage.max !== candidateVoltage.max) {
      tradeoffs.push(`Voltage range differs: ${candidateText} vs ${baseText}${overlaps ? " (overlapping ranges)" : " (no overlap)"}`);
    }
  }

  const baseMetrics = metricDefs(base);
  const candidateMetrics = metricDefs(candidate);
  for (const baseMetric of baseMetrics) {
    const candidateMetric = candidateMetrics.find((item) => item.key === baseMetric.key);
    if (!candidateMetric || baseMetric.value == null || candidateMetric.value == null || baseMetric.value <= 0) continue;
    comparable += 1;
    const ratio = candidateMetric.value / baseMetric.value;
    similarity += Math.max(0, 1 - Math.abs(Math.log(ratio)) / 2.5) * baseMetric.weight;
    const text = compareMetric(
      baseMetric.label,
      baseMetric.unit,
      baseMetric.value,
      candidateMetric.value,
      candidateMetric.higher,
      candidateMetric.lower,
    );
    if (text) tradeoffs.push(text);
  }

  const baseSize = sizeKey(base);
  const candidateSize = sizeKey(candidate);
  if (baseSize && candidateSize) {
    comparable += 1;
    const maxLen = Math.max(baseSize.value.length, candidateSize.value.length);
    let totalDiff = 0;
    for (let i = 0; i < maxLen; i += 1) {
      const a = baseSize.value[i];
      const b = candidateSize.value[i];
      if (a != null && b != null && a > 0) totalDiff += Math.abs(b - a) / a;
    }
    similarity += Math.max(0, 1 - totalDiff) * 0.6;
    if (baseSize.label !== candidateSize.label) {
      tradeoffs.push(`Different dimensions: ${candidateSize.label} vs ${baseSize.label}`);
    }
  }

  const baseConnector = base.specs.electrical?.connector ?? base.specs.power?.connector;
  const candidateConnector = candidate.specs.electrical?.connector ?? candidate.specs.power?.connector;
  if (baseConnector && candidateConnector && baseConnector !== candidateConnector) {
    tradeoffs.push(`Different connector: ${candidateConnector} vs ${baseConnector}`);
  }

  const baseChem = base.specs.power?.chemistry;
  const candidateChem = candidate.specs.power?.chemistry;
  if (baseChem && candidateChem && baseChem !== candidateChem) {
    tradeoffs.push(`Different battery chemistry: ${candidateChem} vs ${baseChem}`);
  }

  return { tradeoffs: Array.from(new Set(tradeoffs)).slice(0, 6), similarity, comparable };
}

/**
 * Find catalog components that may serve a similar role. This is a comparison
 * aid, not a compatibility verdict: FORGE never replaces a part automatically.
 */
export function getCatalogAlternatives(
  component: CatalogComponent,
  options: { catalog?: CatalogComponent[]; limit?: number } = {},
): CatalogAlternative[] {
  const catalog = options.catalog ?? CATALOG_COMPONENTS;
  const role = getComponentRole(component.category);
  const subcategory = getComponentSubcategory(component);
  const candidates = catalog.filter((candidate) => {
    if (candidate.id === component.id) return false;
    if (candidate.verificationStatus === "unverified") return false;
    return getComponentRole(candidate.category) === role;
  });

  const scored = candidates.map((candidate) => {
    const sameCategory = candidate.category === component.category;
    const sameSubcategory = getComponentSubcategory(candidate) === subcategory;
    const { tradeoffs, similarity, comparable } = buildTradeoffs(component, candidate);
    const score =
      (sameCategory ? 6 : 0) +
      (sameSubcategory ? 2 : 0) +
      (comparable > 0 ? similarity / comparable : 0) * 2;
    return {
      component: candidate,
      score: Math.round(score * 1000) / 1000,
      tradeoffs,
      sameCategory,
      notes: [
        "Verify electrical, mechanical, and mounting requirements before replacing a component.",
      ],
    } satisfies CatalogAlternative;
  });

  return scored
    .sort((a, b) => b.score - a.score || a.component.name.localeCompare(b.component.name))
    .slice(0, options.limit ?? 4);
}
