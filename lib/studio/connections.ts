/**
 * Studio Phase 2 pure connection engine.
 *
 * Connection points are derived from the catalog record and placeholder
 * geometry of each placed component. Connections store only stable point
 * references, so points stay reproducible without duplicating catalog data.
 */

import type { CatalogComponent, SpecNumber } from "@/types/catalog";
import type {
  StudioConnection,
  StudioConnectionDimensions,
  StudioConnectionDirection,
  StudioConnectionPoint,
  StudioConnectionStatus,
  StudioConnectionType,
  StudioConnectionValidation,
  StudioComponentInstance,
  StudioEvidenceItem,
  StudioVector3,
} from "@/types/studio";
import {
  STUDIO_CONNECTION_TYPE_LABELS,
} from "@/types/studio";
import {
  formatCurrentMa,
  formatVoltageRange,
  fitVoltage,
  toMilliamps,
  WIRED_PROTOCOLS,
} from "@/lib/engineering/compatibility/context";
import { formatSpecNumber, specBounds } from "@/lib/catalog/format";
import { getComponentRole } from "@/lib/catalog/categories";
import { getStudioCatalogComponent } from "./library";
import { describeStudioGeometry, type StudioGeometryDescriptor } from "./geometry";
import type { StudioDocument } from "./design";
import {
  eulerDegreesToQuaternion,
  multiplyQuaternions,
  normalizeQuaternion,
  normalizeVector,
  quaternionFromUnitVectors,
  quaternionToEulerDegrees,
  rotateVectorByQuaternion,
  roundNumber,
  transformInstanceDirection,
  transformInstancePoint,
  vectorDistance,
  vectorScale,
  vectorSubtract,
} from "./math";
import { createId, nowIso } from "@/lib/utils/id";

const BOARD_CATEGORIES = new Set([
  "development-board",
  "microcontroller",
  "single-board-computer",
  "flight-controller",
  "data-acquisition",
  "environmental-controller",
  "communication-module",
  "display",
  "adc-dac",
  "level-shifter",
  "breadboard",
  "educational-propulsion",
]);

const MOTOR_DRIVER_CATEGORIES = new Set(["motor-driver", "motor-controller"]);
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
const STRUCTURAL_CATEGORIES = new Set(["structural-material", "frame", "chassis", "panel", "airframe", "linear-motion"]);
const PASSIVE_CATEGORIES = new Set(["resistor", "capacitor", "transistor", "diode", "led"]);

function specNominal(spec: SpecNumber | undefined | null): number | null {
  const value = specBounds(spec).nominal;
  return value != null && Number.isFinite(value) ? value : null;
}

function specMax(spec: SpecNumber | undefined | null): number | null {
  const bounds = specBounds(spec);
  const value = bounds.max ?? bounds.nominal;
  return value != null && Number.isFinite(value) ? value : null;
}

function currentAmps(spec: SpecNumber | undefined | null): number | null {
  const milli = toMilliamps(spec);
  return milli != null && Number.isFinite(milli) ? milli / 1000 : null;
}

function powerOutputDimensions(catalog: CatalogComponent): StudioConnectionDimensions {
  const electrical = catalog.specs.electrical;
  const power = catalog.specs.power;
  const dimensions: StudioConnectionDimensions = {};

  if (catalog.category === "battery" || power?.nominalVoltage || power?.voltageRange) {
    const nominal = specNominal(power?.nominalVoltage);
    const range = specBounds(power?.voltageRange);
    const chargeMax = specMax(power?.chargeVoltageMax);
    const min = range.min ?? nominal;
    let max = range.max;
    if (max == null && nominal != null) max = chargeMax != null ? Math.max(nominal, chargeMax) : nominal;
    if (min != null) dimensions.voltageMinV = min;
    if (max != null) dimensions.voltageMaxV = max;
    if (nominal != null) dimensions.voltageNominalV = nominal;
    const continuous = currentAmps(power?.continuousDischargeCurrent);
    const peak = currentAmps(power?.peakDischargeCurrent);
    if (continuous != null) dimensions.currentContinuousA = continuous;
    if (peak != null) dimensions.currentPeakA = peak;
    return dimensions;
  }

  const output = electrical?.outputVoltage;
  if (output) {
    const bounds = specBounds(output);
    if (bounds.min != null) dimensions.voltageMinV = bounds.min;
    if (bounds.max != null) dimensions.voltageMaxV = bounds.max;
    if (bounds.nominal != null) dimensions.voltageNominalV = bounds.nominal;
  }
  const continuous = currentAmps(electrical?.outputCurrentMax);
  const peak = currentAmps(electrical?.outputCurrentPeak ?? power?.chargeCurrentMax);
  if (continuous != null) dimensions.currentContinuousA = continuous;
  if (peak != null) dimensions.currentPeakA = peak;
  return dimensions;
}

function powerInputDimensions(
  catalog: CatalogComponent,
  requirement: NonNullable<StudioConnectionDimensions["powerRequirement"]>,
): StudioConnectionDimensions {
  const electrical = catalog.specs.electrical;
  const draw =
    currentAmps(electrical?.currentDrawMax) ??
    currentAmps(electrical?.peakCurrent) ??
    currentAmps(electrical?.currentDrawTypical);
  return {
    powerRequirement: requirement,
    ...(draw != null ? { currentDrawA: draw } : {}),
  };
}

function directionRotation(direction: StudioVector3): StudioVector3 {
  const d = normalizeVector(direction);
  if (Math.abs(d.y - 1) < 0.01) return { x: 0, y: 0, z: 0 };
  if (Math.abs(d.y + 1) < 0.01) return { x: 180, y: 0, z: 0 };
  if (Math.abs(d.x - 1) < 0.01) return { x: 0, y: 0, z: -90 };
  if (Math.abs(d.x + 1) < 0.01) return { x: 0, y: 0, z: 90 };
  if (Math.abs(d.z - 1) < 0.01) return { x: 90, y: 0, z: 0 };
  if (Math.abs(d.z + 1) < 0.01) return { x: -90, y: 0, z: 0 };
  return { x: 0, y: 0, z: 0 };
}

function makePoint(
  instance: StudioComponentInstance,
  geometry: StudioGeometryDescriptor,
  key: string,
  input: {
    name: string;
    type: StudioConnectionType;
    accepts: StudioConnectionType[];
    localPosition: StudioVector3;
    localDirection: StudioVector3;
    direction: StudioConnectionDirection;
    dimensions?: StudioConnectionDimensions;
  },
): StudioConnectionPoint {
  const localDirection = normalizeVector(input.localDirection);
  return {
    id: `${instance.id}:${key}`,
    parentInstanceId: instance.id,
    name: input.name,
    type: input.type,
    accepts: input.accepts,
    localPosition: input.localPosition,
    localRotation: directionRotation(localDirection),
    localDirection,
    direction: input.direction,
    ...(input.dimensions
      ? {
          dimensions: {
            dimensionsKnown: geometry.dimensionsSource === "catalog",
            ...input.dimensions,
          },
        }
      : { dimensions: { dimensionsKnown: geometry.dimensionsSource === "catalog" } }),
  };
}

/**
 * Derive the connection points a placed component exposes. Only point types
 * that make sense for the catalog category are included.
 */
export function getConnectionPointsForInstance(
  instance: StudioComponentInstance,
): StudioConnectionPoint[] {
  const catalog = getStudioCatalogComponent(instance.catalogComponentId);
  const geometry = describeStudioGeometry(catalog);
  const box = geometry.boxCm;
  const category = catalog?.category ?? "";
  const mechanical = catalog?.specs.mechanical;
  const points: StudioConnectionPoint[] = [];
  const dimensionsKnown = geometry.dimensionsSource === "catalog";
  const add = (
    key: string,
    input: Parameters<typeof makePoint>[3],
  ) => {
    points.push(makePoint(instance, geometry, key, input));
  };
  const mountPoint = (key: string, x: number, z: number, name = "Mount") =>
    add(key, {
      name,
      type: "mechanical-mount",
      accepts: ["mechanical-mount"],
      localPosition: { x, y: -box.y / 2, z },
      localDirection: { x: 0, y: -1, z: 0 },
      direction: "bidirectional",
    });

  if (!catalog) {
    add("attachment", {
      name: "Attachment point",
      type: "general-attachment",
      accepts: ["general-attachment"],
      localPosition: { x: 0, y: box.y / 2, z: 0 },
      localDirection: { x: 0, y: 1, z: 0 },
      direction: "bidirectional",
    });
    return points;
  }

  if (STRUCTURAL_CATEGORIES.has(category)) {
    add("left-joint", {
      name: "Left structural end",
      type: "structural-join",
      accepts: ["structural-join"],
      localPosition: { x: -box.x / 2, y: 0, z: 0 },
      localDirection: { x: -1, y: 0, z: 0 },
      direction: "bidirectional",
      dimensions: { dimensionsKnown },
    });
    add("right-joint", {
      name: "Right structural end",
      type: "structural-join",
      accepts: ["structural-join"],
      localPosition: { x: box.x / 2, y: 0, z: 0 },
      localDirection: { x: 1, y: 0, z: 0 },
      direction: "bidirectional",
      dimensions: { dimensionsKnown },
    });
    add("top-mount", {
      name: "Top mounting face",
      type: "mechanical-mount",
      accepts: ["mechanical-mount"],
      localPosition: { x: 0, y: box.y / 2, z: 0 },
      localDirection: { x: 0, y: 1, z: 0 },
      direction: "bidirectional",
    });
    return points;
  }

  if (category === "fastener") {
    add("fasten", {
      name: "Fastener point",
      type: "mechanical-mount",
      accepts: ["mechanical-mount"],
      localPosition: { x: 0, y: box.y / 2, z: 0 },
      localDirection: { x: 0, y: 1, z: 0 },
      direction: "bidirectional",
    });
    return points;
  }

  if (category === "dc-motor" || category === "stepper-motor") {
    add("shaft", {
      name: "Output shaft",
      type: "shaft-coupling",
      accepts: ["shaft-coupling"],
      localPosition: { x: box.x / 2, y: 0, z: 0 },
      localDirection: { x: 1, y: 0, z: 0 },
      direction: "out",
      dimensions: {
        dimensionsKnown,
        ...(specNominal(mechanical?.shaftDiameterMm) != null
          ? { shaftDiameterMm: specNominal(mechanical?.shaftDiameterMm)! }
          : {}),
        ...(mechanical?.shaftType ? { shaftType: mechanical.shaftType } : {}),
      },
    });
    add("mount", {
      name: "Motor mount",
      type: "mechanical-mount",
      accepts: ["mechanical-mount"],
      localPosition: { x: -box.x * 0.08, y: -box.y / 2, z: 0 },
      localDirection: { x: 0, y: -1, z: 0 },
      direction: "bidirectional",
    });
    return points;
  }

  if (category === "servo-motor") {
    add("mount", {
      name: "Servo mount",
      type: "mechanical-mount",
      accepts: ["mechanical-mount"],
      localPosition: { x: 0, y: -box.y / 2, z: 0 },
      localDirection: { x: 0, y: -1, z: 0 },
      direction: "bidirectional",
    });
    add("power", {
      name: "Servo power input",
      type: "electrical-power",
      accepts: ["electrical-power"],
      localPosition: { x: -box.x * 0.22, y: -box.y / 2, z: 0 },
      localDirection: { x: 0, y: -1, z: 0 },
      direction: "in",
      dimensions: powerInputDimensions(catalog, "supply"),
    });
    add("signal", {
      name: "PWM signal input",
      type: "electrical-signal",
      accepts: ["electrical-signal"],
      localPosition: { x: box.x / 2, y: 0, z: 0 },
      localDirection: { x: 1, y: 0, z: 0 },
      direction: "in",
    });
    return points;
  }

  if (category === "wheel") {
    const supportedBoreMm =
      mechanical?.supportedBoreMm ??
      (specNominal(mechanical?.boreDiameterMm) != null
        ? [specNominal(mechanical?.boreDiameterMm)!]
        : undefined);
    add("hub", {
      name: "Wheel hub",
      type: "shaft-coupling",
      accepts: ["shaft-coupling"],
      localPosition: { x: -box.x / 2, y: 0, z: 0 },
      localDirection: { x: -1, y: 0, z: 0 },
      direction: "in",
      dimensions: {
        dimensionsKnown,
        ...(supportedBoreMm?.length ? { supportedBoreMm } : {}),
        ...(mechanical?.supportedShaftTypes?.length
          ? { supportedShaftTypes: mechanical.supportedShaftTypes }
          : {}),
      },
    });
    return points;
  }

  if (category === "shaft") {
    const shaftDiameterMm = specNominal(mechanical?.shaftDiameterMm);
    const shaftType = mechanical?.shaftType;
    for (const side of ["left", "right"] as const) {
      add(`${side}-shaft`, {
        name: side === "left" ? "Left shaft end" : "Right shaft end",
        type: "shaft-coupling",
        accepts: ["shaft-coupling"],
        localPosition: { x: side === "left" ? -box.x / 2 : box.x / 2, y: 0, z: 0 },
        localDirection: { x: side === "left" ? -1 : 1, y: 0, z: 0 },
        direction: "out",
        dimensions: {
          dimensionsKnown,
          ...(shaftDiameterMm != null ? { shaftDiameterMm } : {}),
          ...(shaftType ? { shaftType } : {}),
        },
      });
    }
    return points;
  }

  if (category === "bearing") {
    const bore = specNominal(mechanical?.boreDiameterMm);
    add("left-bore", {
      name: "Left bearing bore",
      type: "shaft-coupling",
      accepts: ["shaft-coupling"],
      localPosition: { x: -box.x / 2, y: 0, z: 0 },
      localDirection: { x: -1, y: 0, z: 0 },
      direction: "in",
      dimensions: {
        dimensionsKnown,
        ...(bore != null ? { supportedBoreMm: [bore] } : {}),
      },
    });
    add("right-bore", {
      name: "Bearing bore",
      type: "shaft-coupling",
      accepts: ["shaft-coupling"],
      localPosition: { x: box.x / 2, y: 0, z: 0 },
      localDirection: { x: 1, y: 0, z: 0 },
      direction: "in",
      dimensions: {
        dimensionsKnown,
        ...(bore != null ? { supportedBoreMm: [bore] } : {}),
      },
    });
    return points;
  }

  if (category === "coupling") {
    const bores = mechanical?.supportedBoreMm ??
      (specNominal(mechanical?.boreDiameterMm) != null ? [specNominal(mechanical?.boreDiameterMm)!] : undefined);
    for (const side of ["left", "right"] as const) {
      add(`${side}-shaft`, {
        name: side === "left" ? "Left coupling bore" : "Right coupling bore",
        type: "shaft-coupling",
        accepts: ["shaft-coupling"],
        localPosition: { x: side === "left" ? -box.x / 2 : box.x / 2, y: 0, z: 0 },
        localDirection: { x: side === "left" ? -1 : 1, y: 0, z: 0 },
        direction: "in",
        dimensions: {
          dimensionsKnown,
          ...(bores?.length ? { supportedBoreMm: bores } : {}),
        },
      });
    }
    return points;
  }

  if (category === "battery") {
    add("power", {
      name: "Battery power output",
      type: "electrical-power",
      accepts: ["electrical-power"],
      localPosition: { x: -box.x * 0.22, y: box.y / 2, z: 0 },
      localDirection: { x: 0, y: 1, z: 0 },
      direction: "out",
      dimensions: powerOutputDimensions(catalog),
    });
    mountPoint("mount", 0, 0);
    return points;
  }

  if (category === "power-supply" || category === "solar-panel") {
    add("power", {
      name: category === "solar-panel" ? "Solar panel output" : "Power supply output",
      type: "electrical-power",
      accepts: ["electrical-power"],
      localPosition: { x: 0, y: box.y / 2, z: 0 },
      localDirection: { x: 0, y: 1, z: 0 },
      direction: "out",
      dimensions: powerOutputDimensions(catalog),
    });
    mountPoint("mount", 0, 0);
    return points;
  }

  if (category === "voltage-regulator") {
    add("input", {
      name: "Regulator input",
      type: "electrical-power",
      accepts: ["electrical-power"],
      localPosition: { x: -box.x / 2, y: 0, z: 0 },
      localDirection: { x: -1, y: 0, z: 0 },
      direction: "in",
      dimensions: powerInputDimensions(catalog, "regulator-input"),
    });
    add("output", {
      name: "Regulator output",
      type: "electrical-power",
      accepts: ["electrical-power"],
      localPosition: { x: box.x / 2, y: 0, z: 0 },
      localDirection: { x: 1, y: 0, z: 0 },
      direction: "out",
      dimensions: powerOutputDimensions(catalog),
    });
    mountPoint("mount", 0, 0);
    return points;
  }

  if (category === "charging-module") {
    add("input", {
      name: "Charger input",
      type: "electrical-power",
      accepts: ["electrical-power"],
      localPosition: { x: -box.x / 2, y: 0, z: 0 },
      localDirection: { x: -1, y: 0, z: 0 },
      direction: "in",
      dimensions: powerInputDimensions(catalog, "charger-input"),
    });
    add("output", {
      name: "Charge output",
      type: "electrical-power",
      accepts: ["electrical-power"],
      localPosition: { x: box.x / 2, y: 0, z: 0 },
      localDirection: { x: 1, y: 0, z: 0 },
      direction: "out",
      dimensions: powerOutputDimensions(catalog),
    });
    mountPoint("mount", 0, 0);
    return points;
  }

  if (category === "battery-management" || category === "power-distribution") {
    add("power-port", {
      name: "Power port",
      type: "electrical-power",
      accepts: ["electrical-power"],
      localPosition: { x: 0, y: box.y / 2, z: 0 },
      localDirection: { x: 0, y: 1, z: 0 },
      direction: "bidirectional",
    });
    mountPoint("mount", 0, 0);
    return points;
  }

  if (category === "connector" || PASSIVE_CATEGORIES.has(category)) {
    add("attachment", {
      name: "Connection lead",
      type: "general-attachment",
      accepts: ["general-attachment"],
      localPosition: { x: 0, y: box.y / 2, z: 0 },
      localDirection: { x: 0, y: 1, z: 0 },
      direction: "bidirectional",
    });
    return points;
  }

  if (BOARD_CATEGORIES.has(category) || MOTOR_DRIVER_CATEGORIES.has(category)) {
    const isDriver = MOTOR_DRIVER_CATEGORIES.has(category);
    const signalSide = isDriver ? -1 : 1;
    add("power", {
      name: "Power input",
      type: "electrical-power",
      accepts: ["electrical-power"],
      localPosition: { x: -box.x * 0.22, y: -box.y / 2, z: -box.z * 0.18 },
      localDirection: { x: 0, y: -1, z: 0 },
      direction: "in",
      dimensions: powerInputDimensions(catalog, "supply"),
    });
    if (isDriver) {
      add("motor-power", {
        name: "Motor power input",
        type: "electrical-power",
        accepts: ["electrical-power"],
        localPosition: { x: box.x * 0.18, y: -box.y / 2, z: -box.z * 0.18 },
        localDirection: { x: 0, y: -1, z: 0 },
        direction: "in",
        dimensions: powerInputDimensions(catalog, "motor-supply"),
      });
    }
    const hasSignalSpecs =
      Boolean(catalog.specs.communication?.protocols?.length) ||
      category === "communication-module" ||
      category === "microcontroller";
    if (hasSignalSpecs) {
      add("signal-a", {
        name: "Signal port A",
        type: "electrical-signal",
        accepts: ["electrical-signal"],
        localPosition: { x: (signalSide * box.x) / 2, y: 0, z: -box.z * 0.2 },
        localDirection: { x: signalSide, y: 0, z: 0 },
        direction: isDriver ? "in" : "bidirectional",
      });
      add("signal-b", {
        name: "Signal port B",
        type: "electrical-signal",
        accepts: ["electrical-signal"],
        localPosition: { x: (signalSide * box.x) / 2, y: 0, z: box.z * 0.2 },
        localDirection: { x: signalSide, y: 0, z: 0 },
        direction: isDriver ? "in" : "bidirectional",
      });
    }
    mountPoint("mount", box.x * 0.22, box.z * 0.18);
    return points;
  }

  if (SENSOR_CATEGORIES.has(category)) {
    add("signal", {
      name: "Signal output",
      type: "electrical-signal",
      accepts: ["electrical-signal"],
      localPosition: { x: -box.x / 2, y: 0, z: 0 },
      localDirection: { x: -1, y: 0, z: 0 },
      direction: "out",
    });
    add("power", {
      name: "Sensor power input",
      type: "electrical-power",
      accepts: ["electrical-power"],
      localPosition: { x: box.x * 0.2, y: -box.y / 2, z: 0 },
      localDirection: { x: 0, y: -1, z: 0 },
      direction: "in",
      dimensions: powerInputDimensions(catalog, "supply"),
    });
    mountPoint("mount", -box.x * 0.2, 0);
    return points;
  }

  if (geometry.kind === "mechanical") {
    mountPoint("mount", 0, 0);
    return points;
  }

  add("attachment", {
    name: "Attachment point",
    type: "general-attachment",
    accepts: ["general-attachment"],
    localPosition: { x: 0, y: box.y / 2, z: 0 },
    localDirection: { x: 0, y: 1, z: 0 },
    direction: "bidirectional",
  });
  return points;
}

export function findConnectionPoint(
  instance: StudioComponentInstance,
  pointId: string,
): StudioConnectionPoint | null {
  return getConnectionPointsForInstance(instance).find((point) => point.id === pointId) ?? null;
}

export interface StudioPointWorldPose {
  position: StudioVector3;
  direction: StudioVector3;
}

export function getConnectionPointWorldPose(
  instance: StudioComponentInstance,
  point: StudioConnectionPoint,
): StudioPointWorldPose {
  return {
    position: transformInstancePoint(instance, point.localPosition),
    direction: transformInstanceDirection(instance, point.localDirection),
  };
}

function statusLabel(status: StudioConnectionStatus): string {
  if (status === "compatible") return "Compatible";
  if (status === "incompatible") return "Incompatible";
  return "Unknown — missing information";
}

interface ValidationBase {
  sourceInstance: StudioComponentInstance;
  targetInstance: StudioComponentInstance;
  sourcePoint: StudioConnectionPoint;
  targetPoint: StudioConnectionPoint;
  existingConnections?: ReadonlyArray<StudioConnection>;
  excludeConnectionId?: string | null;
}

function connectionTitle(
  type: StudioConnectionType,
  sourcePoint: StudioConnectionPoint,
  targetPoint: StudioConnectionPoint,
): string {
  return `${STUDIO_CONNECTION_TYPE_LABELS[type]} (${sourcePoint.name} ↔ ${targetPoint.name})`;
}

function buildResult(
  input: ValidationBase,
  status: StudioConnectionStatus,
  options: {
    title?: string;
    explanation: string;
    suggestedAction: string;
    missingInformation?: string[];
    evidence?: StudioEvidenceItem[];
    typeCompatible?: boolean;
  },
): StudioConnectionValidation {
  return {
    status,
    title: options.title ?? connectionTitle(input.sourcePoint.type, input.sourcePoint, input.targetPoint),
    explanation: options.explanation,
    suggestedAction: options.suggestedAction,
    missingInformation: options.missingInformation ?? [],
    evidence: options.evidence ?? [],
    typeCompatible: options.typeCompatible ?? true,
  };
}

function directionCompatible(a: StudioConnectionDirection, b: StudioConnectionDirection): boolean {
  if (a === "bidirectional" || b === "bidirectional") return true;
  return a !== b;
}

function specRef(
  componentName: string,
  label: string,
  spec: SpecNumber | undefined | null,
): StudioEvidenceItem {
  return {
    label,
    value: spec ? formatSpecNumber(spec) : "Not specified",
    component: componentName,
  };
}

function validateShaftCoupling(
  input: ValidationBase,
  sourceName: string,
  targetName: string,
): StudioConnectionValidation {
  const { sourcePoint, targetPoint } = input;
  let outputIsSource: boolean;
  if (sourcePoint.direction === "out") outputIsSource = true;
  else if (targetPoint.direction === "out") outputIsSource = false;
  else if (sourcePoint.direction === "in") outputIsSource = false;
  else if (targetPoint.direction === "in") outputIsSource = true;
  else outputIsSource = sourcePoint.dimensions?.shaftDiameterMm != null;
  const outputPoint = outputIsSource ? sourcePoint : targetPoint;
  const inputPoint = outputIsSource ? targetPoint : sourcePoint;
  const outputName = outputIsSource ? sourceName : targetName;
  const inputName = outputIsSource ? targetName : sourceName;
  const shaftDia = outputPoint.dimensions?.shaftDiameterMm;
  const shaftType = outputPoint.dimensions?.shaftType;
  const bores = inputPoint.dimensions?.supportedBoreMm ?? [];
  const acceptedTypes = inputPoint.dimensions?.supportedShaftTypes ?? [];
  const evidence: StudioEvidenceItem[] = [
    {
      label: "Shaft diameter",
      value: shaftDia != null ? `${shaftDia} mm` : "Not specified",
      component: outputName,
    },
    {
      label: "Shaft type",
      value: shaftType ?? "Not specified",
      component: outputName,
    },
    {
      label: "Supported bore",
      value: bores.length > 0 ? bores.map((value) => `${value} mm`).join(", ") : "Not specified",
      component: inputName,
    },
    {
      label: "Supported shaft types",
      value: acceptedTypes.length > 0 ? acceptedTypes.join(", ") : "Not specified",
      component: inputName,
    },
  ];
  const missing: string[] = [];
  if (shaftDia == null) missing.push(`Shaft diameter for ${outputName}`);
  if (bores.length === 0) missing.push(`Supported bore for ${inputName}`);
  if (acceptedTypes.length > 0 && !shaftType) missing.push(`Shaft type for ${outputName}`);
  const title = `Shaft coupling: ${outputName} ↔ ${inputName}`;

  if (shaftDia == null || bores.length === 0) {
    return buildResult(input, "unknown", {
      title,
      explanation:
        "FORGE checked the shaft and hub dimensions. The connection type matches, but the catalog does not list enough shaft/hub data to confirm the fit. Missing dimensions are treated as unknown, not compatible.",
      suggestedAction: `Find the shaft diameter/type for ${outputName} and the bore/collet size for ${inputName} in their datasheets or measure the parts.`,
      missingInformation: missing,
      evidence,
    });
  }

  const boreFits = bores.some((bore) => Math.abs(bore - shaftDia) <= 0.01);
  if (!boreFits) {
    return buildResult(input, "incompatible", {
      title,
      explanation: `${outputName} has a ${shaftDia} mm shaft, but ${inputName} accepts ${bores.map((value) => `${value} mm`).join(" or ")}. A hub cannot grip a shaft of the wrong diameter securely.`,
      suggestedAction: `Choose a hub or wheel that supports a ${shaftDia} mm shaft, or use an adapter shaft with the matching diameter.`,
      evidence,
    });
  }

  if (!shaftType) {
    return buildResult(input, "unknown", {
      title,
      explanation: `The ${shaftDia} mm shaft diameter matches, but the shaft type (D-shaft or round) is not specified, so the hub grip cannot be confirmed.`,
      suggestedAction: `Check whether ${outputName} has a D-shaft or round shaft and match the hub insert or coupler.`,
      missingInformation: [`Shaft type for ${outputName}`],
      evidence,
    });
  }
  if (acceptedTypes.length > 0 && !acceptedTypes.includes(shaftType)) {
    return buildResult(input, "incompatible", {
      title,
      explanation: `${outputName} has a ${shaftType} shaft, but ${inputName} accepts ${acceptedTypes.join(", ")}. The hub insert may slip or damage the shaft.`,
      suggestedAction: `Choose a hub or coupler that supports a ${shaftType} shaft, or use an adapter.`,
      evidence,
    });
  }

  return buildResult(input, "compatible", {
    title,
    explanation: `FORGE checked the shaft and hub dimensions. ${outputName}'s ${shaftDia} mm${shaftType ? ` ${shaftType}` : ""} shaft matches ${inputName}'s ${bores.map((value) => `${value} mm`).join("/")} bore. Tighten the set screw or collet before running the assembly.`,
    suggestedAction: "Install the matching collet or coupler, tighten it, and check that the wheel or hub is secure before use.",
    evidence,
  });
}

function powerRequirementSpec(
  catalog: CatalogComponent | null,
  requirement: StudioConnectionDimensions["powerRequirement"],
): { spec: SpecNumber | undefined; label: string } {
  const electrical = catalog?.specs.electrical;
  if (requirement === "motor-supply") {
    return { spec: electrical?.motorSupplyVoltage, label: "Motor supply voltage (VM)" };
  }
  if (requirement === "regulator-input") {
    return {
      spec: electrical?.inputVoltage ?? electrical?.supplyVoltage,
      label: "Input voltage range",
    };
  }
  if (requirement === "charger-input") {
    return {
      spec: electrical?.supplyVoltage ?? electrical?.externalInputVoltage,
      label: "Charger input voltage",
    };
  }
  return {
    spec: electrical?.supplyVoltage ?? electrical?.externalInputVoltage,
    label: "Supply voltage",
  };
}

function validateElectricalPower(
  input: ValidationBase,
  sourceName: string,
  targetName: string,
  sourceCatalog: CatalogComponent | null,
  targetCatalog: CatalogComponent | null,
): StudioConnectionValidation {
  const { sourcePoint, targetPoint } = input;
  let providerIsSource: boolean;
  if (sourcePoint.direction === "out" && targetPoint.direction !== "out") providerIsSource = true;
  else if (targetPoint.direction === "out" && sourcePoint.direction !== "out") providerIsSource = false;
  else if (sourcePoint.direction === "in" && targetPoint.direction === "bidirectional") providerIsSource = false;
  else if (targetPoint.direction === "in" && sourcePoint.direction === "bidirectional") providerIsSource = true;
  else {
    return buildResult(input, "unknown", {
      title: `Electrical power: ${sourceName} ↔ ${targetName}`,
      explanation:
        "Both points are bidirectional power ports, or neither point identifies an output and an input. FORGE cannot determine which side supplies power, so voltage and current compatibility cannot be checked.",
      suggestedAction: "Use a dedicated power output point and a power input point where the catalog provides them.",
      missingInformation: ["Power direction (output vs input)"],
    });
  }
  const providerPoint = providerIsSource ? sourcePoint : targetPoint;
  const consumerPoint = providerIsSource ? targetPoint : sourcePoint;
  const providerName = providerIsSource ? sourceName : targetName;
  const consumerName = providerIsSource ? targetName : sourceName;
  const consumerCatalog = providerIsSource ? targetCatalog : sourceCatalog;
  const providerDims = providerPoint.dimensions;
  const consumerDims = consumerPoint.dimensions;
  const providerMin =
    providerDims?.voltageMinV ?? providerDims?.voltageNominalV ?? null;
  const providerMax =
    providerDims?.voltageMaxV ?? providerDims?.voltageNominalV ?? null;
  const providerNominal =
    providerDims?.voltageNominalV ?? providerDims?.voltageMinV ?? providerDims?.voltageMaxV ?? null;
  const requirement = powerRequirementSpec(
    consumerCatalog,
    consumerDims?.powerRequirement,
  );
  const evidence: StudioEvidenceItem[] = [
    {
      label: "Output voltage",
      value:
        providerMin != null && providerMax != null
          ? formatVoltageRange(providerMin, providerMax)
          : "Not specified",
      component: providerName,
    },
    {
      label: requirement.label,
      value: formatSpecNumber(requirement.spec),
      component: consumerName,
    },
    specRef(
      providerName,
      "Continuous output current",
      providerDims?.currentContinuousA != null
        ? { value: providerDims.currentContinuousA, unit: "A" }
        : undefined,
    ),
    specRef(
      providerName,
      "Peak output current",
      providerDims?.currentPeakA != null
        ? { value: providerDims.currentPeakA, unit: "A" }
        : undefined,
    ),
    specRef(
      consumerName,
      "Current draw",
      consumerDims?.currentDrawA != null
        ? { value: consumerDims.currentDrawA, unit: "A" }
        : undefined,
    ),
  ];
  const missing: string[] = [];
  if (providerMin == null || providerMax == null) missing.push(`Output voltage for ${providerName}`);
  if (!requirement.spec) missing.push(`${requirement.label} for ${consumerName}`);
  const title = `Electrical power: ${providerName} → ${consumerName}`;
  if (providerMin == null || providerMax == null || !requirement.spec) {
    return buildResult(input, "unknown", {
      title,
      explanation:
        "FORGE checked voltage compatibility for this power connection. The connection type matches, but the catalog does not list a required voltage value, so the supply cannot be evaluated. Missing data is unknown, not compatible.",
      suggestedAction: `Find the output voltage for ${providerName} and the input voltage requirement for ${consumerName} in their datasheets.`,
      missingInformation: missing,
      evidence,
    });
  }

  const fit = fitVoltage(providerMin, providerMax, providerNominal, requirement.spec);
  if (fit.fit === "incompatible") {
    return buildResult(input, "incompatible", {
      title,
      explanation: `${providerName} supplies ${formatVoltageRange(providerMin, providerMax)}, which does not meet ${consumerName}'s ${requirement.label.toLowerCase()} of ${formatSpecNumber(requirement.spec)}. ${fit.reason}. Applying the wrong voltage can prevent operation or damage the part.`,
      suggestedAction: `Use a power source whose output stays within ${formatSpecNumber(requirement.spec)}, or add a matching voltage regulator.`,
      evidence,
    });
  }
  if (fit.fit === "conditional") {
    return buildResult(input, "unknown", {
      title,
      explanation: `${providerName} supplies ${formatVoltageRange(providerMin, providerMax)}. ${cap(fit.reason)}. FORGE cannot confirm the voltage stays inside ${consumerName}'s range during all operating conditions.`,
      suggestedAction: "Verify the actual supply voltage under load, or use a regulated supply that stays inside the required range.",
      missingInformation: [`Operating voltage range under load for ${providerName}`],
      evidence,
    });
  }
  if (fit.fit === "unknown") {
    return buildResult(input, "unknown", {
      title,
      explanation: `${providerName}'s voltage range could not be compared with ${consumerName}'s requirement. ${cap(fit.reason)}.`,
      suggestedAction: "Verify both voltage ratings from the datasheets.",
      missingInformation: missing.length > 0 ? missing : ["Voltage range for both components"],
      evidence,
    });
  }

  const providerContinuous = providerPoint.dimensions?.currentContinuousA ?? null;
  const providerPeak = providerPoint.dimensions?.currentPeakA ?? null;
  const draw = consumerPoint.dimensions?.currentDrawA ?? null;
  if (draw == null) {
    missing.push(`Current draw for ${consumerName}`);
  }
  if (providerContinuous == null && providerPeak == null) {
    missing.push(`Output current capacity for ${providerName}`);
  }
  if (missing.length > 0) {
    return buildResult(input, "unknown", {
      title,
      explanation: `The voltage fits (${formatVoltageRange(providerMin, providerMax)} within ${formatSpecNumber(requirement.spec)}), but FORGE cannot verify current capacity. ${missing.join(" and ")} ${missing.length === 1 ? "is" : "are"} not listed in the catalog.`,
      suggestedAction: `Review the current draw of ${consumerName} and the current rating of ${providerName} before powering the assembly.`,
      missingInformation: missing,
      evidence,
    });
  }
  const effectivePeak = providerPeak;
  if (draw != null && providerContinuous != null) {
    if (draw > providerContinuous + 1e-6) {
      if (draw <= (effectivePeak ?? providerContinuous) + 1e-6 && effectivePeak != null && effectivePeak > providerContinuous) {
        return buildResult(input, "unknown", {
          title,
          explanation: `${consumerName} can draw ${formatCurrentMa(draw * 1000)}, above ${providerName}'s ${formatCurrentMa(providerContinuous * 1000)} continuous rating but within its ${formatCurrentMa(effectivePeak * 1000)} peak rating. Duty cycle and thermal limits are not evaluated.`,
          suggestedAction: "Check the expected load current and duty cycle, or select a supply with higher continuous current.",
          missingInformation: ["Load duty cycle and expected peak duration"],
          evidence,
        });
      }
      return buildResult(input, "incompatible", {
        title,
        explanation: `${consumerName} can draw ${formatCurrentMa(draw * 1000)}, above ${providerName}'s ${formatCurrentMa(providerContinuous * 1000)} continuous rating${effectivePeak != null ? ` (${formatCurrentMa(effectivePeak * 1000)} peak)` : ""}. The supply may overheat, sag, or shut down.`,
        suggestedAction: "Use a power source with enough continuous current for the load, or reduce the load.",
        evidence,
      });
    }
  }

  return buildResult(input, "compatible", {
    title,
    explanation: `FORGE checked voltage and current. ${providerName} supplies ${formatVoltageRange(providerMin, providerMax)}, within ${consumerName}'s ${requirement.label.toLowerCase()} of ${formatSpecNumber(requirement.spec)}, and its continuous output current covers the listed ${formatCurrentMa((draw ?? 0) * 1000)} draw.`,
    suggestedAction: "Check polarity and connector pinout before applying power, and share a common ground with the controller.",
    evidence,
  });
}

function cap(text: string): string {
  return text.length > 0 ? text.charAt(0).toUpperCase() + text.slice(1) : text;
}

function wiredProtocols(catalog: CatalogComponent | null): string[] {
  return (catalog?.specs.communication?.protocols ?? []).filter((protocol) =>
    (WIRED_PROTOCOLS as readonly string[]).includes(protocol),
  );
}

function logicBounds(catalog: CatalogComponent | null): {
  min: number | null;
  max: number | null;
  nominal: number | null;
} {
  const spec = catalog?.specs.electrical?.logicVoltage;
  const bounds = specBounds(spec);
  const min = bounds.min;
  const max = bounds.max ?? bounds.nominal;
  const nominal = bounds.nominal;
  return { min, max, nominal };
}

function validateElectricalSignal(
  input: ValidationBase,
  sourceName: string,
  targetName: string,
  sourceCatalog: CatalogComponent | null,
  targetCatalog: CatalogComponent | null,
): StudioConnectionValidation {
  const { sourcePoint, targetPoint } = input;
  const sourceRole = sourceCatalog ? getComponentRole(sourceCatalog.category) : "other";
  const targetRole = targetCatalog ? getComponentRole(targetCatalog.category) : "other";
  let controllerIsSource: boolean;
  if (sourceRole === "controller" && targetRole !== "controller") controllerIsSource = true;
  else if (targetRole === "controller" && sourceRole !== "controller") controllerIsSource = false;
  else controllerIsSource = sourcePoint.direction !== "out" || targetPoint.direction === "out";
  const controllerName = controllerIsSource ? sourceName : targetName;
  const peripheralName = controllerIsSource ? targetName : sourceName;
  const controllerCatalog = controllerIsSource ? sourceCatalog : targetCatalog;
  const peripheralCatalog = controllerIsSource ? targetCatalog : sourceCatalog;
  const controllerProtocols = wiredProtocols(controllerCatalog);
  const peripheralProtocols = wiredProtocols(peripheralCatalog);
  const evidence: StudioEvidenceItem[] = [
    {
      label: "Supported protocols",
      value: controllerProtocols.length > 0 ? controllerProtocols.join(", ") : "Not specified",
      component: controllerName,
    },
    {
      label: "Supported protocols",
      value: peripheralProtocols.length > 0 ? peripheralProtocols.join(", ") : "Not specified",
      component: peripheralName,
    },
    specRef(controllerName, "Logic voltage", controllerCatalog?.specs.electrical?.logicVoltage),
    specRef(peripheralName, "Logic voltage", peripheralCatalog?.specs.electrical?.logicVoltage),
  ];
  const missing: string[] = [];
  if (controllerProtocols.length === 0) missing.push(`Supported protocols for ${controllerName}`);
  if (peripheralProtocols.length === 0) missing.push(`Supported protocols for ${peripheralName}`);
  if (!controllerCatalog?.specs.electrical?.logicVoltage) missing.push(`Logic voltage for ${controllerName}`);
  if (!peripheralCatalog?.specs.electrical?.logicVoltage) missing.push(`Logic voltage for ${peripheralName}`);
  const title = `Electrical signal: ${controllerName} ↔ ${peripheralName}`;

  if (missing.length > 0) {
    const shared =
      controllerProtocols.length > 0 &&
      peripheralProtocols.length > 0 &&
      controllerProtocols.some((protocol) => peripheralProtocols.includes(protocol));
    return buildResult(input, "unknown", {
      title,
      explanation: `FORGE checked the signal interface. ${
        shared
          ? "The parts share a wired protocol, but missing specifications prevent a complete logic-level check."
          : "The catalog does not provide enough interface data to verify this signal connection."
      } Missing specifications are treated as unknown, not compatible.`,
      suggestedAction: `Verify the supported protocols and logic voltage for ${controllerName} and ${peripheralName} in their datasheets.`,
      missingInformation: missing,
      evidence,
    });
  }

  const sharedProtocols = controllerProtocols.filter((protocol) =>
    peripheralProtocols.includes(protocol),
  );
  if (sharedProtocols.length === 0) {
    return buildResult(input, "incompatible", {
      title,
      explanation: `${controllerName} supports ${controllerProtocols.join(", ")}, while ${peripheralName} supports ${peripheralProtocols.join(", ")}. They share no wired protocol, so the signal cannot be transferred directly.`,
      suggestedAction: "Choose a controller or interface module that supports the peripheral's protocol, or add a suitable interface adapter.",
      evidence,
    });
  }

  const controllerLogic = logicBounds(controllerCatalog);
  const peripheralLogic = logicBounds(peripheralCatalog);
  if (
    controllerLogic.max == null ||
    peripheralLogic.max == null ||
    peripheralLogic.min == null
  ) {
    return buildResult(input, "unknown", {
      title,
      explanation: "The parts share a protocol, but one logic voltage range is incomplete, so signal levels cannot be compared.",
      suggestedAction: "Find the logic voltage range in both datasheets.",
      missingInformation: [`Complete logic voltage range for ${controllerName} and ${peripheralName}`],
      evidence,
    });
  }
  if (controllerLogic.max > peripheralLogic.max + 0.05) {
    return buildResult(input, "incompatible", {
      title,
      explanation: `${controllerName} outputs up to ${controllerLogic.max} V logic, above ${peripheralName}'s maximum I/O level of ${peripheralLogic.max} V. The parts share ${sharedProtocols.join("/")}, but the signal level can damage the peripheral.`,
      suggestedAction: "Add a logic level shifter between the controller and the peripheral, or choose a logic-compatible peripheral.",
      evidence,
    });
  }
  if (peripheralLogic.max > controllerLogic.max + 0.05) {
    return buildResult(input, "incompatible", {
      title,
      explanation: `${peripheralName}'s logic output can reach ${peripheralLogic.max} V, above ${controllerName}'s maximum input of ${controllerLogic.max} V. The parts share ${sharedProtocols.join("/")}, but the signal level can damage the controller input.`,
      suggestedAction: "Add a voltage divider or logic level shifter on the peripheral output, or choose a logic-compatible controller.",
      evidence,
    });
  }

  return buildResult(input, "compatible", {
    title,
    explanation: `FORGE checked protocols and logic levels. Both parts support ${sharedProtocols.join("/")} and their logic ranges (${controllerName} up to ${controllerLogic.max} V, ${peripheralName} up to ${peripheralLogic.max} V) overlap safely. Check pin count and available bus instances before wiring.`,
    suggestedAction: `Connect a shared ground and the ${sharedProtocols[0]} signal pins, then verify pin availability and bus addresses.`,
    evidence,
  });
}

/**
 * Deterministically validate a proposed or existing connection.
 * Three states only: compatible, incompatible, or unknown.
 */
export function validateStudioConnection(input: ValidationBase): StudioConnectionValidation {
  const {
    sourceInstance,
    targetInstance,
    sourcePoint,
    targetPoint,
    existingConnections = [],
    excludeConnectionId = null,
  } = input;
  const sourceCatalog = getStudioCatalogComponent(sourceInstance.catalogComponentId);
  const targetCatalog = getStudioCatalogComponent(targetInstance.catalogComponentId);
  const sourceName = sourceCatalog?.name ?? sourceInstance.id;
  const targetName = targetCatalog?.name ?? targetInstance.id;

  if (sourceInstance.id === targetInstance.id) {
    return buildResult(input, "incompatible", {
      title: "Connection cannot join a component to itself",
      explanation: "A component cannot physically connect to itself in this assembly.",
      suggestedAction: "Choose a connection point on a different component.",
      typeCompatible: false,
    });
  }

  const relevant = existingConnections.filter(
    (connection) => connection.id !== excludeConnectionId,
  );
  const duplicate = relevant.find(
    (connection) =>
      (connection.sourcePointId === sourcePoint.id &&
        connection.targetPointId === targetPoint.id) ||
      (connection.sourcePointId === targetPoint.id &&
        connection.targetPointId === sourcePoint.id),
  );
  if (duplicate) {
    return buildResult(input, "incompatible", {
      title: "Connection already exists",
      explanation: `${sourceName} (${sourcePoint.name}) is already connected to ${targetName} (${targetPoint.name}). This connection already exists.`,
      suggestedAction: "Inspect or remove the existing connection instead of creating a duplicate.",
      typeCompatible: false,
    });
  }

  const occupiedPoint = relevant.find(
    (connection) =>
      connection.sourcePointId === sourcePoint.id ||
      connection.targetPointId === sourcePoint.id ||
      connection.sourcePointId === targetPoint.id ||
      connection.targetPointId === targetPoint.id,
  );
  if (occupiedPoint) {
    const sourceOccupied =
      occupiedPoint.sourcePointId === sourcePoint.id || occupiedPoint.targetPointId === sourcePoint.id;
    const occupiedName = sourceOccupied ? sourcePoint.name : targetPoint.name;
    const occupiedComponent = sourceOccupied ? sourceName : targetName;
    return buildResult(input, "incompatible", {
      title: "Connection point is already occupied",
      explanation: `The ${occupiedName} point on ${occupiedComponent} is already used by another connection. Each connection point accepts one connection.`,
      suggestedAction: "Remove the existing connection that uses this point, or choose a different connection point.",
      typeCompatible: false,
    });
  }

  const sourceAccepts = sourcePoint.accepts.includes(targetPoint.type);
  const targetAccepts = targetPoint.accepts.includes(sourcePoint.type);
  if (!sourceAccepts || !targetAccepts) {
    return buildResult(input, "incompatible", {
      title: "Connection types are not compatible",
      explanation: `${sourcePoint.name} on ${sourceName} is a ${STUDIO_CONNECTION_TYPE_LABELS[sourcePoint.type].toLowerCase()} point. ${targetPoint.name} on ${targetName} is a ${STUDIO_CONNECTION_TYPE_LABELS[targetPoint.type].toLowerCase()} point. These connection types cannot mate directly.`,
      suggestedAction: "Choose two connection points that support the same connection type.",
      typeCompatible: false,
    });
  }

  const isDirectionalType =
    sourcePoint.type === "electrical-power" ||
    sourcePoint.type === "electrical-signal" ||
    sourcePoint.type === "shaft-coupling";
  if (isDirectionalType && !directionCompatible(sourcePoint.direction, targetPoint.direction)) {
    return buildResult(input, "incompatible", {
      title: "Connection direction does not make sense",
      explanation: `${sourcePoint.name} is an ${sourcePoint.direction} point and ${targetPoint.name} is also an ${targetPoint.direction} point. This ${STUDIO_CONNECTION_TYPE_LABELS[sourcePoint.type].toLowerCase()} connection needs one output and one input (or a bidirectional port).`,
      suggestedAction: "Choose an input point to pair with the output, or an output point to pair with the input.",
      evidence: [
        { label: "Direction", value: sourcePoint.direction, component: sourceName },
        { label: "Direction", value: targetPoint.direction, component: targetName },
      ],
    });
  }

  switch (sourcePoint.type) {
    case "shaft-coupling":
      return validateShaftCoupling(input, sourceName, targetName);
    case "electrical-power":
      return validateElectricalPower(input, sourceName, targetName, sourceCatalog, targetCatalog);
    case "electrical-signal":
      return validateElectricalSignal(input, sourceName, targetName, sourceCatalog, targetCatalog);
    case "mechanical-mount": {
      const evidence: StudioEvidenceItem[] = [
        {
          label: "Mounting note",
          value: sourceCatalog?.specs.mechanical?.mountingNote ?? "Not specified",
          component: sourceName,
        },
        {
          label: "Mounting note",
          value: targetCatalog?.specs.mechanical?.mountingNote ?? "Not specified",
          component: targetName,
        },
      ];
      return buildResult(input, "unknown", {
        title: `Mechanical mounting: ${sourceName} ↔ ${targetName}`,
        explanation:
          "FORGE checked the connection types. Both components expose mechanical mounting points, but the catalog does not list the mounting hole spacing or fastener sizes for these parts. The connection type is supported; exact hole alignment cannot be confirmed from catalog data.",
        suggestedAction: `Align the mounting holes on ${sourceName} and ${targetName} by hand, and verify the screw or standoff size before assembly.`,
        missingInformation: [
          `Mounting hole spacing for ${sourceName}`,
          `Mounting hole spacing for ${targetName}`,
          "Fastener size and length",
        ],
        evidence,
      });
    }
    case "structural-join": {
      const sourceKnown = sourcePoint.dimensions?.dimensionsKnown === true;
      const targetKnown = targetPoint.dimensions?.dimensionsKnown === true;
      const evidence: StudioEvidenceItem[] = [
        {
          label: "Dimensions known",
          value: sourceKnown ? "Yes" : "No — placeholder dimensions",
          component: sourceName,
        },
        {
          label: "Dimensions known",
          value: targetKnown ? "Yes" : "No — placeholder dimensions",
          component: targetName,
        },
      ];
      const title = `Structural joining: ${sourceName} ↔ ${targetName}`;
      if (!sourceKnown || !targetKnown) {
        const missing: string[] = [];
        if (!sourceKnown) missing.push(`Overall dimensions for ${sourceName}`);
        if (!targetKnown) missing.push(`Overall dimensions for ${targetName}`);
        return buildResult(input, "unknown", {
          title,
          explanation:
            "FORGE checked the connection types. Both components support structural joining, but one or both parts do not have listed dimensions. The contact faces cannot be verified from placeholder geometry alone.",
          suggestedAction: `Measure ${!sourceKnown ? sourceName : targetName} and verify the joint faces and fastener positions before building.`,
          missingInformation: missing,
          evidence,
        });
      }
      return buildResult(input, "compatible", {
        title,
        explanation:
          "FORGE checked the connection types and listed body dimensions. Both components support structural joining. Joint strength, fastener selection, and load capacity are not evaluated.",
        suggestedAction: "Choose suitable fasteners or a bracket and check the joint by hand after assembly.",
        evidence,
      });
    }
    case "general-attachment":
    default:
      return buildResult(input, "unknown", {
        title: `General attachment: ${sourceName} ↔ ${targetName}`,
        explanation:
          "FORGE checked the connection types. Both points allow a general attachment, but the catalog does not specify attachment dimensions, fastener types, or load limits for this joint.",
        suggestedAction: "Verify how the parts will be fixed together and check the joint mechanically before use.",
        missingInformation: ["Attachment dimensions", "Fastener or adhesive specification", "Load rating"],
      });
  }
}

/** Validate a stored connection against current design data and other connections. */
export function validateStoredConnection(
  document: StudioDocument,
  connection: StudioConnection,
): {
  status: StudioConnectionStatus | "invalid";
  validation: StudioConnectionValidation | null;
  missingMessage?: string;
} {
  const sourceInstance = document.components.find(
    (instance) => instance.id === connection.sourceInstanceId,
  );
  const targetInstance = document.components.find(
    (instance) => instance.id === connection.targetInstanceId,
  );
  if (!sourceInstance || !targetInstance) {
    return {
      status: "invalid",
      validation: null,
      missingMessage:
        "The connection refers to a component that is no longer in the design. Remove the connection or restore the component.",
    };
  }
  const sourcePoint = findConnectionPoint(sourceInstance, connection.sourcePointId);
  const targetPoint = findConnectionPoint(targetInstance, connection.targetPointId);
  if (!sourcePoint || !targetPoint) {
    return {
      status: "invalid",
      validation: null,
      missingMessage:
        "The connection refers to a connection point that no longer exists on this component. Remove the connection.",
    };
  }
  const validation = validateStudioConnection({
    sourceInstance,
    targetInstance,
    sourcePoint,
    targetPoint,
    existingConnections: document.connections,
    excludeConnectionId: connection.id,
  });
  return { status: validation.status, validation };
}

export function addConnectionToDocument(
  document: StudioDocument,
  input: {
    sourceInstanceId: string;
    sourcePointId: string;
    targetInstanceId: string;
    targetPointId: string;
    now?: string;
    explicitId?: string;
  },
): {
  ok: boolean;
  document: StudioDocument;
  connection?: StudioConnection;
  validation: StudioConnectionValidation | null;
  error?: string;
} {
  const sourceInstance = document.components.find((item) => item.id === input.sourceInstanceId);
  const targetInstance = document.components.find((item) => item.id === input.targetInstanceId);
  if (!sourceInstance || !targetInstance) {
    return {
      ok: false,
      document,
      validation: null,
      error: "The component for this connection is no longer in the design.",
    };
  }
  const sourcePoint = findConnectionPoint(sourceInstance, input.sourcePointId);
  const targetPoint = findConnectionPoint(targetInstance, input.targetPointId);
  if (!sourcePoint || !targetPoint) {
    return {
      ok: false,
      document,
      validation: null,
      error: "The selected connection point is no longer available.",
    };
  }
  const validation = validateStudioConnection({
    sourceInstance,
    targetInstance,
    sourcePoint,
    targetPoint,
    existingConnections: document.connections,
  });
  if (validation.status === "incompatible") {
    return {
      ok: false,
      document,
      validation,
      error: validation.explanation,
    };
  }
  const ids = new Set(document.connections.map((connection) => connection.id));
  let id = input.explicitId;
  if (id && ids.has(id)) id = undefined;
  if (!id) {
    for (let attempt = 0; attempt < 10; attempt += 1) {
      const candidate = createId("conn");
      if (!ids.has(candidate)) {
        id = candidate;
        break;
      }
    }
  }
  const connection: StudioConnection = {
    id: id ?? `conn_${Date.now().toString(36)}`,
    sourceInstanceId: sourceInstance.id,
    sourcePointId: sourcePoint.id,
    targetInstanceId: targetInstance.id,
    targetPointId: targetPoint.id,
    connectionType: sourcePoint.type,
    createdAt: input.now ?? nowIso(),
  };
  return {
    ok: true,
    document: { ...document, connections: [...document.connections, connection] },
    connection,
    validation,
  };
}

export function removeConnectionFromDocument(
  document: StudioDocument,
  connectionId: string,
): StudioDocument | null {
  if (!document.connections.some((connection) => connection.id === connectionId)) return null;
  return {
    ...document,
    connections: document.connections.filter((connection) => connection.id !== connectionId),
  };
}

export interface StudioSnapPose {
  position: StudioVector3;
  rotation: StudioVector3;
}

/**
 * Pose that aligns a moving connection point with a fixed connection point,
 * with the two outward directions facing each other.
 */
export function snapPoseForConnectionPoints(
  movingInstance: StudioComponentInstance,
  movingPoint: StudioConnectionPoint,
  fixedInstance: StudioComponentInstance,
  fixedPoint: StudioConnectionPoint,
  currentPose?: { position?: StudioVector3; rotation?: StudioVector3 },
): StudioSnapPose {
  const currentRotation = currentPose?.rotation ?? movingInstance.rotation;
  const currentQuaternion = eulerDegreesToQuaternion(currentRotation);
  const movingDirection = normalizeVector(movingPoint.localDirection);
  const currentWorldDirection = rotateVectorByQuaternion(movingDirection, currentQuaternion);
  const fixedWorldDirection = transformInstanceDirection(fixedInstance, fixedPoint.localDirection);
  const desiredWorldDirection = vectorScale(fixedWorldDirection, -1);
  const delta = quaternionFromUnitVectors(currentWorldDirection, desiredWorldDirection);
  const nextQuaternion = normalizeQuaternion(multiplyQuaternions(delta, currentQuaternion));
  const rotation = quaternionToEulerDegrees(nextQuaternion);
  const fixedWorldPosition = transformInstancePoint(fixedInstance, fixedPoint.localPosition);
  const scaledLocalPoint = vectorScale(movingPoint.localPosition, movingInstance.scale);
  const rotatedLocalPoint = rotateVectorByQuaternion(scaledLocalPoint, nextQuaternion);
  const position = vectorSubtract(fixedWorldPosition, rotatedLocalPoint);
  return {
    position: {
      x: roundNumber(position.x, 3),
      y: roundNumber(position.y, 3),
      z: roundNumber(position.z, 3),
    },
    rotation,
  };
}

export interface StudioConnectionSnapCandidate {
  movingInstanceId: string;
  movingPointId: string;
  movingPointName: string;
  fixedInstanceId: string;
  fixedPointId: string;
  fixedPointName: string;
  connectionType: StudioConnectionType;
  validation: StudioConnectionValidation;
  distanceCm: number;
  snappedPose: StudioSnapPose;
  /** World position of the selected point before snapping. */
  currentPointWorld: StudioVector3;
  /** World position of the compatible point on the fixed component. */
  targetPointWorld: StudioVector3;
}

/**
 * Find the nearest compatible or uncertain (not incompatible) connection point
 * for a component being dragged. Incompatible and occupied points are skipped.
 */
export function findConnectionSnapCandidate(
  document: StudioDocument,
  movingInstanceId: string,
  pose: { position?: StudioVector3; rotation?: StudioVector3 } | undefined,
  options: { thresholdCm?: number; allowUnknown?: boolean } = {},
): StudioConnectionSnapCandidate | null {
  const baseMoving = document.components.find((item) => item.id === movingInstanceId);
  if (!baseMoving) return null;
  const movingInstance: StudioComponentInstance = {
    ...baseMoving,
    ...(pose?.position ? { position: pose.position } : {}),
    ...(pose?.rotation ? { rotation: pose.rotation } : {}),
  };
  const threshold = options.thresholdCm ?? 10;
  const allowUnknown = options.allowUnknown ?? true;
  const movingPoints = getConnectionPointsForInstance(movingInstance);
  const candidates: StudioConnectionSnapCandidate[] = [];

  for (const fixedInstance of document.components) {
    if (fixedInstance.id === movingInstanceId) continue;
    const fixedPoints = getConnectionPointsForInstance(fixedInstance);
    for (const movingPoint of movingPoints) {
      const movingPose = getConnectionPointWorldPose(movingInstance, movingPoint);
      for (const fixedPoint of fixedPoints) {
        const fixedPose = getConnectionPointWorldPose(fixedInstance, fixedPoint);
        const distance = vectorDistance(movingPose.position, fixedPose.position);
        if (distance > threshold) continue;
        const validation = validateStudioConnection({
          sourceInstance: movingInstance,
          targetInstance: fixedInstance,
          sourcePoint: movingPoint,
          targetPoint: fixedPoint,
          existingConnections: document.connections,
        });
        if (validation.status === "incompatible") continue;
        if (validation.status === "unknown" && !allowUnknown) continue;
        const snappedPose = snapPoseForConnectionPoints(
          movingInstance,
          movingPoint,
          fixedInstance,
          fixedPoint,
          pose,
        );
        candidates.push({
          movingInstanceId,
          movingPointId: movingPoint.id,
          movingPointName: movingPoint.name,
          fixedInstanceId: fixedInstance.id,
          fixedPointId: fixedPoint.id,
          fixedPointName: fixedPoint.name,
          connectionType: movingPoint.type,
          validation,
          distanceCm: roundNumber(distance, 2),
          snappedPose,
          currentPointWorld: movingPose.position,
          targetPointWorld: fixedPose.position,
        });
      }
    }
  }
  if (candidates.length === 0) return null;
  const rank = (candidate: StudioConnectionSnapCandidate) =>
    (candidate.validation.status === "compatible" ? 0 : 10) + candidate.distanceCm;
  candidates.sort((a, b) => rank(a) - rank(b));
  return candidates[0] ?? null;
}

export function connectionStatusLabel(status: StudioConnectionStatus | "invalid"): string {
  if (status === "invalid") return "Invalid connection";
  return statusLabel(status);
}

export const STUDIO_CONNECTION_COLORS: Record<StudioConnectionType, string> = {
  "mechanical-mount": "#f2b84b",
  "shaft-coupling": "#57c7a4",
  "structural-join": "#b98cff",
  "electrical-power": "#ff6b6b",
  "electrical-signal": "#5ab0f2",
  "general-attachment": "#a8b0bb",
};

export function connectionTypeLabel(type: StudioConnectionType): string {
  return STUDIO_CONNECTION_TYPE_LABELS[type] ?? type;
}
