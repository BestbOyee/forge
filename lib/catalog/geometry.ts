import type {
  CatalogComponent,
  CatalogGeometryConfidence,
  CatalogGeometryFamily,
  CatalogGeometryMeta,
  SpecNumber,
} from "@/types/catalog";
import { specBounds } from "./format";

/**
 * Category-to-geometry-family mapping for the reusable primitive model system.
 * These families are reusable shape templates, not manufacturer CAD models.
 */
const FAMILY_BY_CATEGORY: Record<string, CatalogGeometryFamily> = {
  // Boards and electronics
  "development-board": "board",
  microcontroller: "board",
  "single-board-computer": "board",
  "flight-controller": "board",
  "data-acquisition": "board",
  "environmental-controller": "board",
  "motor-controller": "board",
  "motor-driver": "board",
  "voltage-regulator": "board",
  "charging-module": "board",
  "battery-management": "board",
  "power-distribution": "board",
  "communication-module": "board",
  display: "board",
  "adc-dac": "board",
  "level-shifter": "board",
  breadboard: "board",
  "educational-propulsion": "board",
  // Passives and small electronics
  resistor: "cylinder",
  capacitor: "cylinder",
  transistor: "rectangular-enclosure",
  diode: "cylinder",
  led: "cylinder",
  // Power
  battery: "battery",
  "power-supply": "rectangular-enclosure",
  "solar-panel": "panel",
  // Motion
  "dc-motor": "motor",
  "servo-motor": "motor",
  "stepper-motor": "motor",
  actuator: "motor",
  wheel: "wheel",
  shaft: "shaft",
  gear: "gear",
  bearing: "cylinder",
  "pulley-belt": "cylinder",
  spring: "cylinder",
  coupling: "cylinder",
  "linear-motion": "beam",
  "mechanical-linkage": "bracket",
  gripper: "bracket",
  chassis: "beam",
  frame: "beam",
  // Structure and hardware
  "structural-material": "beam",
  panel: "panel",
  bracket: "bracket",
  fastener: "fastener",
  connector: "connector",
  "support-hardware": "rectangular-enclosure",
  // Sensors
  sensor: "sensor",
  encoder: "sensor",
  "inertial-sensor": "sensor",
  "pressure-sensor": "sensor",
  "temperature-sensor": "sensor",
  "humidity-sensor": "sensor",
  "air-quality-sensor": "sensor",
  "water-quality-sensor": "sensor",
  "flow-sensor": "sensor",
  // Environmental and aerospace
  pump: "cylinder",
  filtration: "cylinder",
  propeller: "propeller",
  airframe: "panel",
  recovery: "panel",
};

const FAMILY_BY_SUBCATEGORY: Record<string, CatalogGeometryFamily> = {
  "lipo battery packs": "battery",
  "lipo pouch cells": "battery",
  "nimh packs": "battery",
  "enclosures": "rectangular-enclosure",
  "cooling fans": "rectangular-enclosure",
  "heaters": "rectangular-enclosure",
  "antennas": "cylinder",
  "hook-up wire": "cylinder",
  "jumper wires": "cylinder",
  "test equipment": "rectangular-enclosure",
};

export function geometryFamilyForComponent(
  component: Pick<CatalogComponent, "category" | "subcategory"> | null | undefined,
): CatalogGeometryFamily {
  if (!component) return "generic";
  const subcategory = component.subcategory?.trim().toLowerCase();
  if (subcategory && FAMILY_BY_SUBCATEGORY[subcategory]) return FAMILY_BY_SUBCATEGORY[subcategory];
  return FAMILY_BY_CATEGORY[component.category] ?? "generic";
}

function positiveNominal(spec: SpecNumber | undefined | null): number | null {
  const value = specBounds(spec).nominal;
  return value != null && Number.isFinite(value) && value > 0 ? value : null;
}

function hasCatalogDimensions(component: CatalogComponent): { known: number; used: number } {
  const mechanical = component.specs.mechanical;
  const fields = [
    mechanical?.lengthMm,
    mechanical?.widthMm,
    mechanical?.heightMm,
    mechanical?.diameterMm,
    mechanical?.outerDiameterMm,
    mechanical?.boreDiameterMm,
    mechanical?.bearingWidthMm,
    mechanical?.thicknessMm,
  ];
  return { known: fields.filter((field) => positiveNominal(field) != null).length, used: fields.length };
}

/**
 * Geometry metadata for a catalog record. Explicit metadata wins; otherwise a
 * family is derived from the category and the confidence reflects whether
 * catalog dimensions exist. No record claims a verified CAD asset here.
 */
export function geometryMetaForComponent(component: CatalogComponent): CatalogGeometryMeta {
  if (component.geometry) {
    return {
      ...component.geometry,
      modelAsset: component.geometry.modelAsset ?? null,
      defaultOrientation: component.geometry.defaultOrientation ?? { x: 0, y: 0, z: 0 },
      defaultScale: component.geometry.defaultScale ?? 1,
    };
  }
  const family = geometryFamilyForComponent(component);
  const dimensions = hasCatalogDimensions(component);
  const geometryConfidence: CatalogGeometryConfidence =
    dimensions.known === 0 ? "placeholder" : dimensions.known >= 3 ? "estimated" : "estimated";
  return {
    family,
    modelAsset: null,
    defaultOrientation: { x: 0, y: 0, z: 0 },
    defaultScale: 1,
    connectionPoints: (component.interfaces ?? []).map((entry) => entry.id),
    geometryConfidence,
  };
}
