import type { CatalogComponent } from "@/types/catalog";
import type {
  CompatibilityAssessment,
  CompatibilitySummary,
  MissingSpecification,
  ProjectCompatibilityReport,
} from "@/types/compatibility";
import { CATALOG_COMPONENTS, CATALOG_VERSION } from "@/lib/catalog/data";
import { resolveComponents } from "./context";
import { createEngineState, type CompatibilityInput, type EngineState } from "./state";
import { buildProviders, evaluateSupplyRules } from "./rules-supply";
import { evaluateMotorDriveRules } from "./rules-drive";
import { evaluateCommunicationRules } from "./rules-communication";
import { evaluateMechanicalRules } from "./rules-mechanical";
import { evaluateResourceRules } from "./rules-resources";

export type { CompatibilityInput } from "./state";

export function summarizeResults(results: ReadonlyArray<{ status: string }>): CompatibilitySummary {
  const summary: CompatibilitySummary = {
    compatible: 0,
    conditional: 0,
    incompatible: 0,
    unknown: 0,
    total: results.length,
  };
  for (const result of results) {
    if (result.status === "compatible") summary.compatible += 1;
    else if (result.status === "compatible-with-conditions") summary.conditional += 1;
    else if (result.status === "incompatible") summary.incompatible += 1;
    else summary.unknown += 1;
  }
  return summary;
}

function missingFieldsForComponent(component: NonNullable<EngineState["resolved"][number]["catalog"]>): string[] {
  const missing: string[] = [];
  const e = component.specs.electrical;
  const p = component.specs.power;
  const m = component.specs.mechanical;
  const c = component.specs.communication;
  const hasCurrent = e?.currentDrawMax != null || e?.currentDrawTypical != null;

  switch (component.category) {
    case "microcontroller":
    case "development-board":
    case "flight-controller":
    case "data-acquisition": {
      if (!c?.protocols?.length) missing.push("Supported protocols");
      if (!e?.logicVoltage) missing.push("Logic voltage");
      if (e?.digitalPins == null) missing.push("Digital I/O pin count");
      if (e?.pwmPins == null) missing.push("PWM pin count");
      if (e?.analogPins == null) missing.push("Analog input pin count");
      if (!hasCurrent) missing.push("Board current draw");
      if (!(component.resourceRequirements.software ?? []).length) missing.push("Programming software");
      break;
    }
    case "motor-driver":
    case "motor-controller": {
      if (!e?.supplyVoltage) missing.push("Logic supply voltage (VCC)");
      if (!e?.motorSupplyVoltage) missing.push("Motor supply voltage (VM)");
      if (e?.channels == null) missing.push("Motor channel count");
      if (!e?.perChannelContinuousCurrent) missing.push("Continuous current per channel");
      if (!e?.perChannelPeakCurrent) missing.push("Peak current per channel");
      if (!c?.protocols?.length) missing.push("Control interface");
      break;
    }
    case "servo-motor": {
      if (!e?.supplyVoltage) missing.push("Supply voltage");
      if (!c?.protocols?.length) missing.push("Control interface");
      if (!hasCurrent) missing.push("Operating current");
      if (!e?.peakCurrent) missing.push("Peak/stall current");
      break;
    }
    case "dc-motor":
    case "stepper-motor": {
      if (!p?.nominalVoltage) missing.push("Rated voltage");
      if (!e?.peakCurrent) missing.push("Stall current");
      if (!hasCurrent) missing.push("Operating current under load");
      if (!m?.shaftDiameterMm) missing.push("Shaft diameter");
      if (!m?.shaftType) missing.push("Shaft type");
      break;
    }
    case "wheel": {
      if (!(m?.supportedBoreMm?.length) && !m?.boreDiameterMm) missing.push("Supported shaft diameter");
      if (!(m?.supportedShaftTypes?.length)) missing.push("Supported shaft types");
      break;
    }
    case "bearing": {
      if (!m?.boreDiameterMm) missing.push("Bore diameter");
      if (!m?.outerDiameterMm) missing.push("Outer diameter");
      if (!m?.bearingWidthMm) missing.push("Bearing width");
      break;
    }
    case "shaft": {
      if (!m?.shaftDiameterMm) missing.push("Shaft diameter");
      if (!m?.shaftType) missing.push("Shaft type");
      break;
    }
    case "battery": {
      if (!p?.nominalVoltage && !p?.voltageRange) missing.push("Battery voltage");
      if (!p?.continuousDischargeCurrent) missing.push("Continuous discharge current");
      if (!p?.peakDischargeCurrent) missing.push("Peak discharge current");
      if (!p?.capacityMah) missing.push("Capacity (mAh)");
      if (!p?.chargeVoltageMax) missing.push("Maximum charge voltage");
      break;
    }
    case "power-supply": {
      if (!e?.outputVoltage) missing.push("Output voltage");
      if (!e?.outputCurrentMax) missing.push("Continuous output current");
      if (!e?.outputCurrentPeak) missing.push("Peak output current");
      break;
    }
    case "voltage-regulator": {
      if (!e?.inputVoltage) missing.push("Input voltage range");
      if (!e?.outputVoltage) missing.push("Output voltage");
      if (!e?.outputCurrentMax) missing.push("Continuous output current");
      break;
    }
    case "charging-module": {
      if (!e?.inputVoltage && !e?.supplyVoltage) missing.push("Input voltage");
      if (!e?.outputVoltage && !p?.chargeVoltageMax) missing.push("Charge output voltage");
      if (!p?.chargeCurrentMax) missing.push("Maximum charge current");
      break;
    }
    default: {
      const roleSensorCategories = [
        "sensor",
        "inertial-sensor",
        "pressure-sensor",
        "temperature-sensor",
        "humidity-sensor",
        "air-quality-sensor",
        "water-quality-sensor",
        "flow-sensor",
        "encoder",
      ];
      if (roleSensorCategories.includes(component.category)) {
        if (!e?.supplyVoltage) missing.push("Supply voltage");
        if (!e?.logicVoltage) missing.push("Logic voltage");
        if (!c?.protocols?.length) missing.push("Supported protocols");
        if (!hasCurrent) missing.push("Current draw");
      } else if (component.category === "communication-module") {
        if (!e?.supplyVoltage) missing.push("Supply voltage");
        if (!e?.logicVoltage) missing.push("Logic voltage");
        if (!c?.protocols?.length) missing.push("Supported protocols");
      }
    }
  }

  const hasAnySpecs =
    Boolean(component.specs.electrical) ||
    Boolean(component.specs.power) ||
    Boolean(component.specs.mechanical) ||
    Boolean(component.specs.communication) ||
    Boolean(component.specs.environmental) ||
    Boolean(component.specs.compute);
  if (!hasAnySpecs) {
    return Array.from(new Set(["Component specifications", ...missing]));
  }
  return Array.from(new Set(missing));
}

function collectMissingSpecifications(state: EngineState): {
  missingSpecifications: MissingSpecification[];
  unmatchedComponents: MissingSpecification[];
} {
  const missingSpecifications: MissingSpecification[] = [];
  const unmatchedComponents: MissingSpecification[] = [];

  for (const component of state.resolved) {
    if (!component.catalog) {
      const entry: MissingSpecification = {
        componentId: component.project.id,
        componentName: component.project.name,
        catalogComponentId: null,
        missing: ["Structured catalog specifications"],
        reason: "Not linked to a catalog component. Select a matching catalog part to enable checks.",
      };
      missingSpecifications.push(entry);
      unmatchedComponents.push(entry);
      continue;
    }
    const fields = missingFieldsForComponent(component.catalog);
    if (fields.length > 0) {
      missingSpecifications.push({
        componentId: component.project.id,
        componentName: component.project.name,
        catalogComponentId: component.catalog.id,
        missing: fields,
        reason:
          component.catalog.verificationStatus === "unverified"
            ? "Generic unverified catalog record; no structured specifications are available."
            : `${component.catalog.name} catalog record does not include these fields. They are treated as unknown.`,
      });
    }
  }
  return { missingSpecifications, unmatchedComponents };
}

export function evaluateCompatibilityCore(input: CompatibilityInput): ProjectCompatibilityReport {
  const catalog: CatalogComponent[] = input.catalog ?? CATALOG_COMPONENTS;
  const catalogMap = new Map(catalog.map((component) => [component.id, component]));
  const subsystems = input.subsystems ?? [];
  const resolved = resolveComponents(input.components, catalogMap, subsystems);
  const state = createEngineState(resolved, subsystems, catalogMap, input);

  buildProviders(state);
  evaluateSupplyRules(state);
  evaluateMotorDriveRules(state);
  evaluateCommunicationRules(state);
  evaluateMechanicalRules(state);
  const { supportingComponents } = evaluateResourceRules(state);
  const { missingSpecifications, unmatchedComponents } = collectMissingSpecifications(state);

  const summary = summarizeResults(state.results);
  const rank = (status: string) =>
    status === "incompatible" ? 0 : status === "compatible-with-conditions" ? 1 : status === "unknown" ? 2 : 3;
  const majorIssues = [...state.results]
    .filter((result) => result.status !== "compatible")
    .sort((a, b) => rank(a.status) - rank(b.status) || a.id.localeCompare(b.id))
    .slice(0, 12)
    .map((result) => result.id);

  return {
    source: "forge-deterministic-engine",
    generatedAt: input.generatedAt ?? new Date().toISOString(),
    catalogVersion: CATALOG_VERSION,
    summary,
    results: state.results,
    connections: state.connections,
    missingRelationships: state.missingRelationships,
    missingSpecifications,
    supportingComponents,
    unmatchedComponents,
    alternatives: [],
    majorIssues,
    notes: [
      "Compatibility checks use only structured catalog specifications and deterministic rules. No AI decides these results.",
      "Unknown or missing specifications are never treated as compatible. A passing result with unverified values becomes compatible with conditions.",
      "Checks cover voltage, logic level, current capacity, motor-driver limits, shaft/hub fit, interfaces, pins, I2C addresses, software, and supporting parts. Thermal, reliability, and physical simulation are not performed.",
      "Connections are inferred from component roles, power assignments, and shared interfaces. Always confirm wiring against the actual datasheets.",
    ],
  };
}

/** Build the compact compatibility assessment used by feasibility and the assistant. */
export function assessCompatibility(
  report: ProjectCompatibilityReport | null | undefined,
): CompatibilityAssessment {
  if (!report || report.results.length === 0) {
    return {
      summary: { compatible: 0, conditional: 0, incompatible: 0, unknown: 0, total: 0 },
      status: "unknown",
      incompatibleIssues: [],
      conditionalIssues: [],
      unknownIssues: [],
      summaryText: "No component compatibility checks have been run yet.",
    };
  }
  const summary = report.summary;
  const incompatibleIssues = report.results
    .filter((result) => result.status === "incompatible")
    .map((result) => `${result.title}: ${result.summary}`);
  const conditionalIssues = report.results
    .filter((result) => result.status === "compatible-with-conditions")
    .map((result) => `${result.title}: ${result.summary}`);
  const unknownIssues = report.results
    .filter((result) => result.status === "unknown")
    .map((result) => `${result.title}: ${result.summary}`);

  let status: CompatibilityAssessment["status"];
  let summaryText: string;
  if (summary.incompatible > 0) {
    status = "conflict";
    summaryText = `${summary.incompatible} known incompatibility(ies) found across ${summary.total} compatibility checks. Resolve these before building.`;
  } else if (summary.total > 0 && summary.conditional === 0 && summary.unknown === 0) {
    status = "pass";
    summaryText = `All ${summary.compatible} compatibility checks pass with verified specifications.`;
  } else if (summary.compatible === 0 && summary.conditional === 0) {
    status = "unknown";
    summaryText = `No compatibility check passes yet; ${summary.unknown} result(s) need more specification data.`;
  } else {
    status = "conditional";
    summaryText = `No known incompatibility, but ${summary.conditional} check(s) need conditions and ${summary.unknown} are unknown. Review the conditions before building.`;
  }

  return {
    summary,
    status,
    incompatibleIssues,
    conditionalIssues,
    unknownIssues,
    summaryText,
  };
}
