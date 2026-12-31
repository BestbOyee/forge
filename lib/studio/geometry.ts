import type { CatalogComponent, CatalogGeometryConfidence, CatalogGeometryFamily, SpecNumber } from "@/types/catalog";
import { specBounds } from "@/lib/catalog";
import { geometryFamilyForComponent } from "@/lib/catalog/geometry";

export type StudioGeometryKind =
  | "motor"
  | "battery"
  | "wheel"
  | "beam"
  | "sensor"
  | "board"
  | "fastener"
  | "shaft"
  | "mechanical"
  | "connector"
  | "electronic"
  | "generic";

export type StudioDimensionsSource = "catalog" | "partial" | "placeholder";

export interface StudioGeometryDescriptor {
  kind: StudioGeometryKind;
  /** Placeholder geometry bounds in centimeters: X width, Y height, Z depth. */
  boxCm: { x: number; y: number; z: number };
  /** Human-readable catalog dimensions; missing values are marked unknown. */
  dimensionsLabel: string;
  dimensionsSource: StudioDimensionsSource;
  /** All models in Phase 1 are simplified primitives, never verified CAD. */
  geometrySource: "placeholder";
  modelReference: string;
  /** Reusable geometry family from the catalog geometry framework. */
  family: CatalogGeometryFamily;
  geometryConfidence: CatalogGeometryConfidence;
  modelAsset: string | null;
  defaultOrientation: { x: number; y: number; z: number };
  defaultScale: number;
}

const BOARD_CATEGORIES = new Set([
  "development-board",
  "microcontroller",
  "single-board-computer",
  "flight-controller",
  "data-acquisition",
  "environmental-controller",
  "motor-controller",
  "motor-driver",
  "voltage-regulator",
  "communication-module",
  "display",
  "adc-dac",
  "level-shifter",
  "breadboard",
  "educational-propulsion",
]);

const SENSOR_CATEGORIES = new Set([
  "sensor",
  "encoder",
  "inertial-sensor",
  "pressure-sensor",
  "temperature-sensor",
  "humidity-sensor",
  "air-quality-sensor",
  "water-quality-sensor",
  "flow-sensor",
]);

function positiveNominal(spec: SpecNumber | undefined | null): number | null {
  const value = specBounds(spec).nominal;
  return value != null && Number.isFinite(value) && value > 0 ? value : null;
}

function formatMm(value: number | null | undefined): string {
  if (value == null) return "unknown";
  const rounded = Math.round(value * 100) / 100;
  return String(rounded);
}

function cmFromMm(value: number | null | undefined, fallbackCm: number): number {
  return value == null ? fallbackCm : value / 10;
}

export function geometryKindForCategory(category: string | null | undefined): StudioGeometryKind {
  if (!category) return "generic";
  if (["dc-motor", "servo-motor", "stepper-motor", "actuator"].includes(category)) return "motor";
  if (category === "wheel") return "wheel";
  if (["gear", "bearing", "mechanical-linkage", "gripper", "coupling", "spring", "pulley-belt", "pump", "filtration", "linear-motion"].includes(category)) return "mechanical";
  if (category === "battery" || category === "power-supply") return "battery";
  if (["battery-management", "charging-module", "power-distribution"].includes(category)) return "board";
  if (["structural-material", "frame", "chassis", "panel", "airframe", "recovery", "solar-panel"].includes(category)) return "beam";
  if (category === "fastener") return "fastener";
  if (category === "shaft") return "shaft";
  if (category === "connector") return "connector";
  if (["resistor", "capacitor", "transistor", "diode", "led"].includes(category)) return "electronic";
  if (BOARD_CATEGORIES.has(category)) return "board";
  if (SENSOR_CATEGORIES.has(category)) return "sensor";
  return "generic";
}

function placeholderBox(kind: StudioGeometryKind): { x: number; y: number; z: number } {
  switch (kind) {
    case "motor":
      return { x: 4.3, y: 2.4, z: 2.4 };
    case "battery":
      return { x: 6, y: 1, z: 3.5 };
    case "wheel":
      return { x: 1.5, y: 5, z: 5 };
    case "beam":
      return { x: 10, y: 2, z: 2 };
    case "sensor":
      return { x: 3, y: 1, z: 2 };
    case "board":
      return { x: 6, y: 0.25, z: 4 };
    case "fastener":
      return { x: 0.5, y: 1.6, z: 0.5 };
    case "shaft":
      return { x: 8, y: 0.8, z: 0.8 };
    case "mechanical":
      return { x: 0.8, y: 2.2, z: 2.2 };
    case "connector":
      return { x: 4, y: 0.8, z: 0.5 };
    case "electronic":
      return { x: 1, y: 0.6, z: 0.5 };
    default:
      return { x: 4, y: 4, z: 4 };
  }
}

function roundCm(value: number): number {
  return Math.max(0.05, Math.round(value * 100) / 100);
}

/**
 * Describe the reusable placeholder primitive for a catalog component.
 * Catalog dimensions are used when listed. Missing dimensions keep a clearly
 * labeled placeholder scale and are never shown as measured facts.
 */
export function describeStudioGeometry(
  component: CatalogComponent | null | undefined,
): StudioGeometryDescriptor {
  const category = component?.category ?? null;
  const kind = geometryKindForCategory(category);
  const fallback = placeholderBox(kind);
  const mechanical = component?.specs.mechanical;
  const length = positiveNominal(mechanical?.lengthMm);
  const width = positiveNominal(mechanical?.widthMm);
  const height = positiveNominal(mechanical?.heightMm);
  const thickness = positiveNominal(mechanical?.thicknessMm);
  const diameter = positiveNominal(mechanical?.diameterMm);
  const outerDiameter = positiveNominal(mechanical?.outerDiameterMm);
  const boreDiameter = positiveNominal(mechanical?.boreDiameterMm);
  const bearingWidth = positiveNominal(mechanical?.bearingWidthMm);

  let box = fallback;
  let dimensionsLabel = "";
  let knownCount = 0;
  let usedCount = 0;

  if (kind === "motor") {
    if (diameter != null) {
      const bodyDiameter = cmFromMm(diameter, fallback.y);
      const bodyLength = cmFromMm(length, bodyDiameter * 1.8);
      const shaftLength = Math.max(0.3, bodyDiameter * 0.45);
      box = {
        x: bodyLength + shaftLength,
        y: bodyDiameter,
        z: bodyDiameter,
      };
      usedCount = 2;
      knownCount = length != null ? 2 : 1;
      dimensionsLabel = `Ø ${formatMm(diameter)} mm × ${
        length != null ? `${formatMm(length)} mm long` : "length unknown"
      }`;
    } else if (length != null || width != null || height != null) {
      box = {
        x: cmFromMm(length, fallback.x),
        y: cmFromMm(height, fallback.y),
        z: cmFromMm(width, fallback.z),
      };
      usedCount = 3;
      knownCount = [length, width, height].filter((item) => item != null).length;
      dimensionsLabel = `${formatMm(length)} × ${formatMm(width)} × ${formatMm(height)} mm`;
    } else {
      dimensionsLabel = placeholderDimensionsLabel(box);
    }
  } else if (kind === "wheel") {
    if (diameter != null || width != null) {
      const wheelDiameter = cmFromMm(diameter, fallback.y);
      const wheelWidth = cmFromMm(width, wheelDiameter * 0.25);
      box = { x: wheelWidth, y: wheelDiameter, z: wheelDiameter };
      usedCount = 2;
      knownCount = [diameter, width].filter((item) => item != null).length;
      dimensionsLabel =
        diameter != null
          ? `Ø ${formatMm(diameter)} mm × ${
              width != null ? `${formatMm(width)} mm wide` : "width unknown"
            }`
          : `width ${formatMm(width)} mm × diameter unknown`;
    } else {
      dimensionsLabel = placeholderDimensionsLabel(box);
    }
  } else if (kind === "mechanical") {
    const outer = outerDiameter ?? diameter;
    const partWidth = bearingWidth ?? width ?? length;
    if (outer != null || partWidth != null || boreDiameter != null) {
      const bodyDiameter = cmFromMm(outer, fallback.y);
      box = {
        x: cmFromMm(partWidth, bodyDiameter * 0.35),
        y: bodyDiameter,
        z: bodyDiameter,
      };
      usedCount = 3;
      knownCount = [outer, partWidth, boreDiameter].filter((item) => item != null).length;
      const pieces = [
        outer != null ? `Ø ${formatMm(outer)} mm` : "outer diameter unknown",
        partWidth != null ? `${formatMm(partWidth)} mm wide` : "width unknown",
        boreDiameter != null ? `bore Ø ${formatMm(boreDiameter)} mm` : "bore unknown",
      ];
      dimensionsLabel = pieces.join(" × ");
    } else {
      dimensionsLabel = placeholderDimensionsLabel(box);
    }
  } else if (kind === "shaft") {
    const shaftDia = diameter ?? outerDiameter;
    if (shaftDia != null || length != null) {
      const shaftSize = cmFromMm(shaftDia, fallback.y);
      box = {
        x: cmFromMm(length, shaftSize * 4),
        y: shaftSize,
        z: shaftSize,
      };
      usedCount = 2;
      knownCount = [shaftDia, length].filter((item) => item != null).length;
      dimensionsLabel =
        shaftDia != null
          ? `Ø ${formatMm(shaftDia)} mm × ${
              length != null ? `${formatMm(length)} mm long` : "length unknown"
            }`
          : `length ${formatMm(length)} mm × diameter unknown`;
    } else {
      dimensionsLabel = placeholderDimensionsLabel(box);
    }
  } else if (kind === "fastener") {
    const fastenerDia = diameter ?? outerDiameter;
    const fastenerLength = length ?? height;
    if (fastenerDia != null || fastenerLength != null) {
      const head = cmFromMm(fastenerDia, fallback.x);
      box = {
        x: head,
        y: cmFromMm(fastenerLength, head * 2.5),
        z: head,
      };
      usedCount = 2;
      knownCount = [fastenerDia, fastenerLength].filter((item) => item != null).length;
      dimensionsLabel =
        fastenerDia != null
          ? `Ø ${formatMm(fastenerDia)} mm × ${
              fastenerLength != null ? `${formatMm(fastenerLength)} mm long` : "length unknown"
            }`
          : `length ${formatMm(fastenerLength)} mm × diameter unknown`;
    } else {
      dimensionsLabel = placeholderDimensionsLabel(box);
    }
  } else {
    // Rectangular families: boards, batteries, sensors, beams, connectors, passives, generic.
    const xMm = length;
    const yMm = height ?? (kind === "beam" ? thickness : undefined);
    const zMm = width ?? (kind === "beam" ? thickness : undefined);
    const useKnownBody = xMm != null || yMm != null || zMm != null;
    if (useKnownBody) {
      box = {
        x: cmFromMm(xMm, fallback.x),
        y: cmFromMm(yMm, fallback.y),
        z: cmFromMm(zMm, fallback.z),
      };
      usedCount = 3;
      knownCount = [xMm, yMm, zMm].filter((item) => item != null).length;
      dimensionsLabel = `${formatMm(xMm)} × ${formatMm(yMm)} × ${formatMm(zMm)} mm`;
    } else {
      dimensionsLabel = placeholderDimensionsLabel(box);
    }
  }

  const dimensionsSource: StudioDimensionsSource =
    knownCount === 0
      ? "placeholder"
      : usedCount > 0 && knownCount >= usedCount
        ? "catalog"
        : "partial";

  const meta = component?.geometry;
  const family = meta?.family ?? geometryFamilyForComponent(component);
  const geometryConfidence: CatalogGeometryConfidence =
    meta?.geometryConfidence ?? (dimensionsSource === "placeholder" ? "placeholder" : "estimated");
  return {
    kind,
    boxCm: {
      x: roundCm(box.x),
      y: roundCm(box.y),
      z: roundCm(box.z),
    },
    dimensionsLabel,
    dimensionsSource,
    geometrySource: "placeholder",
    modelReference: meta?.modelAsset ?? `primitive:${kind}`,
    family,
    geometryConfidence,
    modelAsset: meta?.modelAsset ?? null,
    defaultOrientation: meta?.defaultOrientation ?? { x: 0, y: 0, z: 0 },
    defaultScale: meta?.defaultScale ?? 1,
  };
}

function placeholderDimensionsLabel(box: { x: number; y: number; z: number }): string {
  return `Unknown — placeholder scale approx. ${box.x.toFixed(1)} × ${box.y.toFixed(1)} × ${box.z.toFixed(1)} cm`;
}

/** A stable label for geometry details in the properties panel. */
export function geometryStatusNote(descriptor: StudioGeometryDescriptor): string {
  if (descriptor.dimensionsSource === "placeholder") {
    return "Placeholder primitive model. Catalog dimensions are not listed, so this shape uses a placeholder scale. It is not manufacturer-accurate.";
  }
  if (descriptor.dimensionsSource === "partial") {
    return "Placeholder primitive model. Overall size uses the listed catalog dimensions where available; missing dimensions use a placeholder scale. It is not manufacturer-accurate.";
  }
  return "Placeholder primitive model sized from listed catalog dimensions. The simplified shape is not a manufacturer-accurate CAD model.";
}
