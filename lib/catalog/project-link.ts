import type { CatalogComponent } from "@/types/catalog";
import type { ComponentCategory, ProjectComponent } from "@/types/engineering";
import { summarizeCatalogSpecs } from "./format";

export function legacyCategoryForCatalog(catalog: CatalogComponent): ComponentCategory {
  switch (catalog.category) {
    case "microcontroller":
    case "development-board":
    case "flight-controller":
    case "data-acquisition":
    case "communication-module":
    case "motor-driver":
    case "motor-controller":
    case "voltage-regulator":
    case "resistor":
    case "capacitor":
    case "transistor":
    case "connector":
    case "environmental-controller":
    case "single-board-computer":
    case "display":
    case "diode":
    case "led":
    case "level-shifter":
    case "adc-dac":
    case "breadboard":
      return "electronics";
    case "sensor":
    case "inertial-sensor":
    case "pressure-sensor":
    case "temperature-sensor":
    case "humidity-sensor":
    case "air-quality-sensor":
    case "water-quality-sensor":
    case "flow-sensor":
    case "encoder":
      return "sensors";
    case "dc-motor":
    case "servo-motor":
    case "stepper-motor":
    case "actuator":
    case "gripper":
    case "propeller":
    case "educational-propulsion":
      return "actuators";
    case "battery":
    case "battery-management":
    case "power-supply":
    case "charging-module":
    case "power-distribution":
      return "power";
    case "bearing":
    case "gear":
    case "shaft":
    case "fastener":
    case "frame":
    case "mechanical-linkage":
    case "chassis":
    case "wheel":
    case "coupling":
    case "pulley-belt":
    case "spring":
    case "linear-motion":
    case "bracket":
    case "pump":
    case "filtration":
    case "support-hardware":
      return "mechanical";
    case "structural-material":
    case "panel":
    case "airframe":
    case "recovery":
    case "solar-panel":
      return "structural";
    default:
      return "other";
  }
}

function verificationForCatalog(catalog: CatalogComponent): ProjectComponent["verificationStatus"] {
  return catalog.verificationStatus === "verified" ? "verified" : "unverified";
}

function sanitizeCostBasis(value: string | null): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

/** Apply a catalog part to an existing project component, keeping its id and subsystem. */
export function applyCatalogToComponent(
  component: ProjectComponent,
  catalog: CatalogComponent,
): ProjectComponent {
  return {
    ...component,
    name: catalog.name.slice(0, 120),
    category: legacyCategoryForCatalog(catalog),
    purpose: (component.purpose || catalog.primaryFunction).slice(0, 400),
    estimatedCost: catalog.estimatedCostUsd,
    costBasis: sanitizeCostBasis(catalog.costNote),
    specifications: summarizeCatalogSpecs(catalog),
    compatibilityRequirements: catalog.compatibilityConstraints.slice(0, 4),
    supportingComponents: catalog.requiredSupportingComponents.slice(0, 6),
    verificationStatus: verificationForCatalog(catalog),
    catalogComponentId: catalog.id,
  };
}

/** Add a new project component from a catalog part. */
export function createProjectComponentFromCatalog(input: {
  id: string;
  catalog: CatalogComponent;
  subsystemId: string | null;
  purpose?: string;
  quantity?: number;
}): ProjectComponent {
  const { catalog } = input;
  const quantity = Math.max(1, Math.round(input.quantity ?? 1));
  return {
    id: input.id,
    name: catalog.name.slice(0, 120),
    category: legacyCategoryForCatalog(catalog),
    quantity,
    purpose: (input.purpose?.trim() || catalog.primaryFunction).slice(0, 400),
    whyNeeded: catalog.primaryFunction.slice(0, 400),
    subsystemId: input.subsystemId,
    estimatedCost: catalog.estimatedCostUsd,
    costBasis: sanitizeCostBasis(catalog.costNote),
    specifications: summarizeCatalogSpecs(catalog),
    compatibilityRequirements: catalog.compatibilityConstraints.slice(0, 4),
    supportingComponents: catalog.requiredSupportingComponents.slice(0, 6),
    verificationStatus: verificationForCatalog(catalog),
    catalogComponentId: catalog.id,
  };
}
