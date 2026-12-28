import type { BatteryFeasibilityAssessment, ProjectComponent } from "@/types/engineering";
import type { CatalogComponent, SpecNumber } from "@/types/catalog";
import { getCatalogComponent } from "@/lib/catalog/data";
import { computeBatteryEstimate } from "@/lib/simulation/models/battery";

const USABLE_FRACTION = 0.8;
const REGULATOR_EFFICIENCY = 0.85;

const NON_LOAD_CATEGORIES = new Set([
  "battery",
  "power-supply",
  "voltage-regulator",
  "charging-module",
  "battery-management",
  "power-distribution",
  "connector",
  "resistor",
  "capacitor",
  "transistor",
  "fastener",
  "structural-material",
  "frame",
  "shaft",
  "bearing",
  "gear",
  "wheel",
  "chassis",
  "mechanical-linkage",
]);

function specValue(spec: SpecNumber | undefined): number | null {
  if (!spec) return null;
  if (typeof spec.value === "number" && Number.isFinite(spec.value)) return spec.value;
  return null;
}

/** Current draw in mA from a catalog record, converting µA values. */
function currentDrawMa(catalog: CatalogComponent): { value: number; basis: string } | null {
  const electrical = catalog.specs.electrical;
  if (!electrical) return null;
  const max = electrical.currentDrawMax;
  const typical = electrical.currentDrawTypical;
  const chosen = max ?? typical;
  const value = specValue(chosen);
  if (value == null) return null;
  const ma = chosen?.unit === "µA" ? value / 1000 : value;
  return {
    value: ma,
    basis: chosen === max ? "maximum current" : "typical current",
  };
}

function isBatteryName(name: string): boolean {
  return /\b(battery|li-?po|li-?ion|nimh|ni-mh|alkaline|9v)\b/i.test(name);
}

/**
 * Rough deterministic battery-runtime estimate for a project from linked
 * catalog records. It is informational only and never changes the overall
 * feasibility status. Unknown or unlinked specifications are reported, not
 * guessed.
 */
export function assessProjectBattery(
  components: ReadonlyArray<ProjectComponent>,
): BatteryFeasibilityAssessment {
  const assumptions: string[] = [
    "Usable battery capacity is assumed to be 80% of nominal capacity. Nominal capacity is not perfectly usable before the cutoff voltage.",
    "Component load currents come from linked catalog records: maximum current when listed, otherwise typical current. µA values are converted to mA.",
    "Loads are averaged as a continuous current at the battery's nominal voltage. Motor start-up, stall peaks, and intermittent duty cycles are not included.",
    "Board current consumption is only counted when a catalog record lists it; many microcontroller boards do not list their own draw.",
    "This is a rough estimate to guide testing, not a measurement and not a battery safety analysis.",
  ];
  const unknowns: string[] = [];

  const batteryComponents = components.filter((component) => {
    const catalog = getCatalogComponent(component.catalogComponentId);
    return catalog?.category === "battery" || isBatteryName(component.name);
  });

  if (batteryComponents.length === 0) {
    return {
      status: "unknown",
      batteryName: null,
      capacityMah: null,
      nominalVoltage: null,
      averageCurrentMa: null,
      estimatedRuntimeHours: null,
      usableCapacityFraction: USABLE_FRACTION,
      regulatorEfficiency: 1,
      knownLoadComponents: [],
      unknownCurrentComponents: [],
      summary: "No battery component was identified in the project, so a battery runtime estimate cannot be made.",
      assumptions,
      unknowns: ["Add a battery component and link it to a catalog record to estimate runtime."],
    };
  }

  if (batteryComponents.length > 1) {
    unknowns.push(
      `Multiple battery components were found (${batteryComponents.map((component) => component.name).join(", ")}). Only the first battery is used in this estimate.`,
    );
  }

  const battery = batteryComponents[0];
  const batteryCatalog = getCatalogComponent(battery.catalogComponentId);
  const capacityMah = specValue(batteryCatalog?.specs.power?.capacityMah);
  const nominalVoltage = specValue(batteryCatalog?.specs.power?.nominalVoltage);
  const continuousDischargeMa = specValue(
    batteryCatalog?.specs.power?.continuousDischargeCurrent,
  );

  if (!batteryCatalog) {
    unknowns.push(
      `The battery "${battery.name}" is not linked to a catalog record, so its capacity and voltage are unknown.`,
    );
  } else {
    if (capacityMah == null) unknowns.push(`The catalog record for ${batteryCatalog.name} does not list capacity (mAh).`);
    if (nominalVoltage == null) unknowns.push(`The catalog record for ${batteryCatalog.name} does not list nominal voltage.`);
  }

  const regulators = components.filter((component) => {
    const catalog = getCatalogComponent(component.catalogComponentId);
    return catalog?.category === "voltage-regulator";
  });
  const efficiency = regulators.length > 0 ? REGULATOR_EFFICIENCY : 1;
  if (regulators.length > 0) {
    assumptions.push(
      `A voltage regulator is present (${regulators.map((component) => component.name).join(", ")}); a constant 85% conversion efficiency is assumed.`,
    );
  } else {
    assumptions.push("No voltage regulator component is in the project list, so no conversion loss is applied.");
  }

  const knownLoadComponents: string[] = [];
  const unknownCurrentComponents: string[] = [];
  let knownTotalMa = 0;

  for (const component of components) {
    if (component.id === battery.id) continue;
    const catalog = getCatalogComponent(component.catalogComponentId);
    if (catalog && NON_LOAD_CATEGORIES.has(catalog.category)) continue;
    if (!catalog) {
      unknownCurrentComponents.push(component.name);
      continue;
    }
    const current = currentDrawMa(catalog);
    if (current == null || current.value <= 0) {
      unknownCurrentComponents.push(component.name);
      continue;
    }
    knownTotalMa += current.value * Math.max(1, component.quantity);
    knownLoadComponents.push(`${component.name} (${current.value.toFixed(1)} mA ${current.basis})`);
  }

  if (unknownCurrentComponents.length > 0) {
    unknowns.push(
      `Current draw is unknown for: ${unknownCurrentComponents.join(", ")}. The runtime estimate excludes these loads.`,
    );
  }

  if (capacityMah == null || nominalVoltage == null) {
    return {
      status: "unknown",
      batteryName: battery.name,
      capacityMah,
      nominalVoltage,
      averageCurrentMa: knownTotalMa > 0 ? knownTotalMa : null,
      estimatedRuntimeHours: null,
      usableCapacityFraction: USABLE_FRACTION,
      regulatorEfficiency: efficiency,
      knownLoadComponents,
      unknownCurrentComponents,
      summary: `A battery was found ("${battery.name}"), but capacity or nominal voltage is missing from verified catalog data. Runtime is not estimated.`,
      assumptions,
      unknowns,
    };
  }

  if (knownTotalMa <= 0) {
    return {
      status: "unknown",
      batteryName: battery.name,
      capacityMah,
      nominalVoltage,
      averageCurrentMa: 0,
      estimatedRuntimeHours: null,
      usableCapacityFraction: USABLE_FRACTION,
      regulatorEfficiency: efficiency,
      knownLoadComponents,
      unknownCurrentComponents,
      summary: `Battery data is available for ${battery.name}, but no connected load has a known catalog current draw. Runtime cannot be estimated.`,
      assumptions,
      unknowns: Array.from(new Set(unknowns)),
    };
  }

  const estimate = computeBatteryEstimate({
    batteryCapacityMah: capacityMah,
    nominalVoltage,
    usableCapacityPercent: USABLE_FRACTION * 100,
    regulatorUsed: regulators.length > 0 ? "yes" : "no",
    regulatorEfficiencyPercent: efficiency * 100,
    continuousLoadCurrentMa: knownTotalMa,
    intermittentLoadCurrentMa: 0,
    intermittentDutyPercent: 0,
    maxContinuousDischargeMa: continuousDischargeMa ?? Number.POSITIVE_INFINITY,
  });

  const runtime = estimate.estimatedRuntimeHours;
  if (runtime == null) {
    return {
      status: "unknown",
      batteryName: battery.name,
      capacityMah,
      nominalVoltage,
      averageCurrentMa: knownTotalMa,
      estimatedRuntimeHours: null,
      usableCapacityFraction: USABLE_FRACTION,
      regulatorEfficiency: efficiency,
      knownLoadComponents,
      unknownCurrentComponents,
      summary: `No runtime could be estimated for ${battery.name} with the available load data.`,
      assumptions,
      unknowns: Array.from(new Set(unknowns)),
    };
  }

  if (continuousDischargeMa != null && estimate.averageBatteryCurrentMa > continuousDischargeMa) {
    unknowns.push(
      `Estimated battery current (${estimate.averageBatteryCurrentMa.toFixed(0)} mA) exceeds the catalog continuous discharge rating (${continuousDischargeMa.toFixed(0)} mA).`,
    );
  }

  const short = runtime < 1;
  const status = short ? "short-runtime" : "within-estimate";
  const summary = short
    ? `Estimated runtime is about ${runtime.toFixed(2)} h for ${battery.name} with the known catalog loads (${knownTotalMa.toFixed(1)} mA average load). This is under 1 hour and is a theoretical estimate, not a measurement.`
    : `Estimated runtime is about ${runtime.toFixed(2)} h for ${battery.name} with the known catalog loads (${knownTotalMa.toFixed(1)} mA average load). This is a theoretical estimate, not a measurement.`;

  return {
    status,
    batteryName: battery.name,
    capacityMah,
    nominalVoltage,
    averageCurrentMa: knownTotalMa,
    estimatedRuntimeHours: runtime,
    usableCapacityFraction: USABLE_FRACTION,
    regulatorEfficiency: efficiency,
    knownLoadComponents,
    unknownCurrentComponents,
    summary,
    assumptions,
    unknowns: Array.from(new Set(unknowns)),
  };
}
