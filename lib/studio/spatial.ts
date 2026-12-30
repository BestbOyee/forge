/**
 * Studio Phase 2 spatial validation engine.
 *
 * Operates only on serializable Studio design data and catalog/placeholder
 * geometry. Bounding boxes are rotation-aware and are approximate because
 * every Studio model is a simplified primitive.
 */

import type { CatalogComponent } from "@/types/catalog";
import type {
  StudioComponentInstance,
  StudioEvidenceItem,
  StudioProposedAdjustment,
  StudioValidationIssue,
  StudioVector3,
} from "@/types/studio";
import { getStudioCatalogComponent } from "./library";
import { describeStudioGeometry, type StudioGeometryDescriptor } from "./geometry";
import type { StudioDocument } from "./design";
import {
  aabbCenter,
  aabbDimensions,
  aabbFromBox,
  aabbGap,
  aabbOverlap,
  aabbVolume,
  combineAabbs,
  roundNumber,
  vectorDistance,
  type StudioAabb,
} from "./math";

const MOVING_CATEGORIES = new Set([
  "wheel",
  "gear",
  "dc-motor",
  "stepper-motor",
  "servo-motor",
  "shaft",
  "mechanical-linkage",
]);

const PHYSICAL_CONNECTION_TYPES = new Set([
  "mechanical-mount",
  "shaft-coupling",
  "structural-join",
  "general-attachment",
]);

/** True for components with moving parts that may need clearance checks. */
export function isMovingComponent(instance: StudioComponentInstance): boolean {
  const catalog = getStudioCatalogComponent(instance.catalogComponentId);
  return catalog != null && MOVING_CATEGORIES.has(catalog.category);
}

export interface StudioInstanceBounds {
  instance: StudioComponentInstance;
  catalog: CatalogComponent | null;
  name: string;
  geometry: StudioGeometryDescriptor;
  aabb: StudioAabb;
  center: StudioVector3;
  dimensionsCm: { x: number; y: number; z: number };
  volumeCm3: number;
  dimensionsSource: StudioGeometryDescriptor["dimensionsSource"];
}

export function getInstanceBounds(instance: StudioComponentInstance): StudioInstanceBounds {
  const catalog = getStudioCatalogComponent(instance.catalogComponentId);
  const geometry = describeStudioGeometry(catalog);
  const box = {
    x: geometry.boxCm.x * instance.scale,
    y: geometry.boxCm.y * instance.scale,
    z: geometry.boxCm.z * instance.scale,
  };
  const aabb = aabbFromBox(instance.position, instance.rotation, box);
  return {
    instance,
    catalog,
    name: catalog?.name ?? `Unknown component (${instance.catalogComponentId})`,
    geometry,
    aabb,
    center: aabbCenter(aabb),
    dimensionsCm: aabbDimensions(aabb),
    volumeCm3: aabbVolume(aabb),
    dimensionsSource: geometry.dimensionsSource,
  };
}

export function getBoundsForInstances(instances: ReadonlyArray<StudioComponentInstance>): {
  bounds: StudioAabb | null;
  dimensionsCm: { x: number; y: number; z: number } | null;
  entries: StudioInstanceBounds[];
} {
  const entries = instances.map((instance) => getInstanceBounds(instance));
  const bounds = combineAabbs(entries.map((entry) => entry.aabb));
  const dimensions = bounds ? aabbDimensions(bounds) : null;
  return {
    bounds,
    dimensionsCm: dimensions
      ? {
          x: roundNumber(dimensions.x, 2),
          y: roundNumber(dimensions.y, 2),
          z: roundNumber(dimensions.z, 2),
        }
      : null,
    entries,
  };
}

/** Overall assembly X/Y/Z dimensions in centimeters from rotated AABBs. */
export function computeAssemblyDimensions(
  components: ReadonlyArray<StudioComponentInstance>,
): { x: number; y: number; z: number } | null {
  return getBoundsForInstances(components).dimensionsCm;
}

function formatCm(value: number): string {
  return `${roundNumber(value, 1).toFixed(1)} cm`;
}

function dimensionsSourceLabel(entry: StudioInstanceBounds): string {
  if (entry.dimensionsSource === "catalog") return "Listed catalog dimensions";
  if (entry.dimensionsSource === "partial") return "Partial catalog dimensions + placeholder scale";
  return "Placeholder scale (dimensions not listed)";
}

function connectionBetween(
  document: StudioDocument,
  aId: string,
  bId: string,
): StudioDocument["connections"] {
  return document.connections.filter(
    (connection) =>
      (connection.sourceInstanceId === aId && connection.targetInstanceId === bId) ||
      (connection.sourceInstanceId === bId && connection.targetInstanceId === aId),
  );
}

function isPhysicallyConnected(
  document: StudioDocument,
  aId: string,
  bId: string,
): boolean {
  return connectionBetween(document, aId, bId).some((connection) =>
    PHYSICAL_CONNECTION_TYPES.has(connection.connectionType),
  );
}

function axisSign(value: number): 1 | -1 {
  return value >= 0 ? 1 : -1;
}

function proposeOverlapAdjustment(
  a: StudioInstanceBounds,
  b: StudioInstanceBounds,
  overlap: StudioVector3,
): StudioProposedAdjustment | null {
  const axes: Array<keyof StudioVector3> = ["x", "y", "z"];
  let axis: keyof StudioVector3 = "x";
  let smallest = Infinity;
  for (const candidate of axes) {
    if (overlap[candidate] < smallest) {
      smallest = overlap[candidate];
      axis = candidate;
    }
  }
  const centerDelta = b.center[axis] - a.center[axis];
  const sign = axisSign(Math.abs(centerDelta) > 0.01 ? centerDelta : 1);
  const shift = roundNumber(overlap[axis] + 0.5, 2);
  const position: StudioVector3 = {
    ...b.instance.position,
    [axis]: roundNumber(b.instance.position[axis] + sign * shift, 3),
  };
  return {
    instanceId: b.instance.id,
    label: `Move ${b.name} apart`,
    description: `Move ${b.name} ${formatCm(shift)} along ${sign > 0 ? "+" : "−"}${axis.toUpperCase()} to clear ${a.name}.`,
    position,
  };
}

function proposeClearanceAdjustment(
  moving: StudioInstanceBounds,
  other: StudioInstanceBounds,
  requiredCm: number,
  gapCm: number,
): StudioProposedAdjustment | null {
  if (gapCm <= 0.01) return null;
  const delta = {
    x: moving.center.x - other.center.x,
    y: moving.center.y - other.center.y,
    z: moving.center.z - other.center.z,
  };
  const axes: Array<keyof StudioVector3> = ["x", "y", "z"];
  let axis: keyof StudioVector3 = "x";
  let largest = -1;
  for (const candidate of axes) {
    if (Math.abs(delta[candidate]) > largest) {
      largest = Math.abs(delta[candidate]);
      axis = candidate;
    }
  }
  const sign: 1 | -1 = Math.abs(delta[axis]) > 0.01 ? axisSign(delta[axis]) : 1;
  const shift = roundNumber(requiredCm - gapCm + 0.2, 2);
  const position: StudioVector3 = {
    ...moving.instance.position,
    [axis]: roundNumber(moving.instance.position[axis] + sign * shift, 3),
  };
  return {
    instanceId: moving.instance.id,
    label: `Move ${moving.name} clear`,
    description: `Move ${moving.name} ${formatCm(shift)} along ${sign > 0 ? "+" : "−"}${axis.toUpperCase()} to keep at least ${formatCm(requiredCm)} from ${other.name}.`,
    position,
  };
}

function numericRequirement(instance: StudioComponentInstance): number | null {
  const raw = instance.configuration?.requiredClearanceCm;
  if (typeof raw === "number" && Number.isFinite(raw) && raw >= 0) return raw;
  if (typeof raw === "string" && raw.trim() !== "") {
    const parsed = Number(raw);
    if (Number.isFinite(parsed) && parsed >= 0) return parsed;
  }
  return null;
}

export interface StudioSpatialValidation {
  issues: StudioValidationIssue[];
  assemblyDimensionsCm: { x: number; y: number; z: number } | null;
  bounds: StudioAabb | null;
  entries: StudioInstanceBounds[];
}

/**
 * Run deterministic collision, clearance, and assembly-bounds checks.
 * Never modifies the design.
 */
export function validateStudioSpatial(
  document: StudioDocument,
  options: { now?: string } = {},
): StudioSpatialValidation {
  const evaluatedAt = options.now ?? new Date().toISOString();
  const { bounds, dimensionsCm, entries } = getBoundsForInstances(document.components);
  const issues: StudioValidationIssue[] = [];

  for (let i = 0; i < entries.length; i += 1) {
    for (let j = i + 1; j < entries.length; j += 1) {
      const a = entries[i];
      const b = entries[j];
      const overlap = aabbOverlap(a.aabb, b.aabb);
      if (!overlap.overlaps) continue;
      const smallerVolume = Math.max(0.000001, Math.min(a.volumeCm3, b.volumeCm3));
      const ratio = overlap.volume / smallerVolume;
      const minDepth = Math.min(overlap.overlap.x, overlap.overlap.y, overlap.overlap.z);
      const significant = ratio >= 0.15 || (ratio >= 0.05 && minDepth >= 0.3);
      if (!significant) continue;

      const pairIds = [a.instance.id, b.instance.id].sort();
      const pairKey = pairIds.join("--");
      const connected = isPhysicallyConnected(document, a.instance.id, b.instance.id);
      const overlapText = `${formatCm(overlap.overlap.x)} × ${formatCm(overlap.overlap.y)} × ${formatCm(overlap.overlap.z)}`;
      const ratioPercent = Math.round(ratio * 100);
      const evidence: StudioEvidenceItem[] = [
        { label: "Overlap (X × Y × Z)", value: overlapText },
        { label: "Overlap of smaller part", value: `${ratioPercent}%` },
        { label: "Dimensions source", value: dimensionsSourceLabel(a), component: a.name },
        { label: "Dimensions source", value: dimensionsSourceLabel(b), component: b.name },
      ];
      const location = overlap.center ? { ...overlap.center } : null;

      if (connected) {
        if (ratio > 0.4 || minDepth > 0.8) {
          issues.push({
            id: `spatial-connected-overlap-${pairKey}`,
            checkId: `spatial.connected-overlap.${pairKey}`,
            status: "warning",
            category: "spatial",
            ruleId: "spatial.connected-overlap",
            title: `${a.name} and ${b.name} overlap more than expected`,
            explanation: `FORGE compared the rotated bounding boxes of these connected components. Small contact at the connection point is expected, but they overlap by ${overlapText} (${ratioPercent}% of the smaller part). Because Studio uses simplified primitive shapes, this needs inspection rather than being treated as a confirmed failure.`,
            suggestedAction: `Check the connection alignment and move ${a.name} or ${b.name} so the bodies only touch or sit as intended.`,
            affectedInstanceIds: [a.instance.id, b.instance.id],
            connectionId:
              connectionBetween(document, a.instance.id, b.instance.id)[0]?.id ?? null,
            evidence,
            approximateLocationCm: location,
            evaluatedAt,
            proposedAdjustment: null,
          });
        }
        continue;
      }

      const bothCatalog =
        a.dimensionsSource === "catalog" && b.dimensionsSource === "catalog";
      const status = bothCatalog && ratio >= 0.25 ? "fail" : "warning";
      const explanation =
        status === "fail"
          ? `FORGE compared the rotated bounding boxes of ${a.name} and ${b.name}. Their models occupy the same space and overlap by ${overlapText} (${ratioPercent}% of the smaller part). Both components use listed catalog overall dimensions. The primitive shapes are simplified, but this much overlap indicates that the parts collide.`
          : `FORGE compared the rotated bounding boxes of ${a.name} and ${b.name}. They overlap by ${overlapText} (${ratioPercent}% of the smaller part). At least one component uses placeholder or partial dimensions, so FORGE cannot confirm the exact collision. This needs inspection.`;
      const proposedAdjustment =
        bothCatalog && status === "fail"
          ? proposeOverlapAdjustment(a, b, overlap.overlap)
          : null;
      issues.push({
        id: `spatial-overlap-${pairKey}`,
        checkId: `spatial.collision.${pairKey}`,
        status,
        category: "spatial",
        ruleId: bothCatalog ? "spatial.collision" : "spatial.overlap-inspection",
        title: `${a.name} overlaps ${b.name}`,
        explanation,
        suggestedAction: `Move ${a.name} or ${b.name} so their shapes do not occupy the same space${
          proposedAdjustment ? ", or apply the suggested adjustment." : "."
        }`,
        affectedInstanceIds: [a.instance.id, b.instance.id],
        connectionId: null,
        evidence,
        approximateLocationCm: location,
        evaluatedAt,
        proposedAdjustment,
      });
    }
  }

  /* ------------------------------ Clearance ------------------------------- */
  const movingEntries = entries.filter(
    (entry) =>
      entry.catalog != null && MOVING_CATEGORIES.has(entry.catalog.category),
  );
  const clearancePairs = new Map<
    string,
    { moving: StudioInstanceBounds; other: StudioInstanceBounds; requiredCm: number }
  >();

  for (const moving of movingEntries) {
    const requiredCm = numericRequirement(moving.instance);
    if (requiredCm == null) {
      if (entries.length >= 2) {
        issues.push({
          id: `spatial-clearance-unknown-${moving.instance.id}`,
          checkId: `spatial.clearance-data.${moving.instance.id}`,
          status: "unknown",
          category: "spatial",
          ruleId: "spatial.clearance-data",
          title: `Clearance for ${moving.name} cannot be fully evaluated`,
          explanation: `FORGE checked clearance around moving parts. The catalog does not list a required clearance for ${moving.name}, so FORGE cannot confirm that it has enough space to move without rubbing against nearby parts.`,
          suggestedAction: `Keep ${moving.name} clear of the frame and nearby parts, and check clearance by hand while moving the assembly. If a clearance is known, enter it in the component properties.`,
          affectedInstanceIds: [moving.instance.id],
          connectionId: null,
          evidence: [
            { label: "Component", value: moving.name },
            { label: "Required clearance", value: "Not specified in catalog" },
          ],
          approximateLocationCm: { ...moving.center },
          evaluatedAt,
          proposedAdjustment: null,
        });
      }
      continue;
    }

    for (const other of entries) {
      if (other.instance.id === moving.instance.id) continue;
      if (isPhysicallyConnected(document, moving.instance.id, other.instance.id)) continue;
      const pairIds = [moving.instance.id, other.instance.id].sort();
      const pairKey = pairIds.join("--");
      const existing = clearancePairs.get(pairKey);
      if (!existing || requiredCm > existing.requiredCm) {
        clearancePairs.set(pairKey, { moving, other, requiredCm });
      }
    }
  }

  for (const [pairKey, pair] of clearancePairs) {
    const { moving, other, requiredCm } = pair;
    const gap = aabbGap(moving.aabb, other.aabb);
    if (gap + 0.01 >= requiredCm) continue;
    const bothCatalog =
      moving.dimensionsSource === "catalog" && other.dimensionsSource === "catalog";
    const status = bothCatalog ? "fail" : "warning";
    const gapText = gap <= 0.001 ? "less than 0.1 cm (touching or overlapping)" : formatCm(gap);
    const proposedAdjustment = bothCatalog
      ? proposeClearanceAdjustment(moving, other, requiredCm, gap)
      : null;
    issues.push({
      id: `spatial-clearance-${pairKey}`,
      checkId: `spatial.clearance.${pairKey}`,
      status,
      category: "spatial",
      ruleId: "spatial.clearance",
      title: `${moving.name} is too close to ${other.name}`,
      explanation: `FORGE compared the configured ${formatCm(requiredCm)} clearance for ${moving.name} with its distance to ${other.name}. The approximate gap is ${gapText}, below the configured requirement.${
        bothCatalog
          ? " Both parts use listed overall dimensions."
          : " At least one part uses placeholder or partial dimensions, so this needs inspection."
      }`,
      suggestedAction: `Move ${moving.name} farther from ${other.name} until the clearance is at least ${formatCm(requiredCm)}.`,
      affectedInstanceIds: [moving.instance.id, other.instance.id],
      connectionId: null,
      evidence: [
        { label: "Required clearance", value: formatCm(requiredCm), component: moving.name },
        { label: "Approximate gap", value: gapText },
        {
          label: "Dimensions source",
          value: dimensionsSourceLabel(moving),
          component: moving.name,
        },
        {
          label: "Dimensions source",
          value: dimensionsSourceLabel(other),
          component: other.name,
        },
      ],
      approximateLocationCm: {
        x: roundNumber((moving.center.x + other.center.x) / 2, 2),
        y: roundNumber((moving.center.y + other.center.y) / 2, 2),
        z: roundNumber((moving.center.z + other.center.z) / 2, 2),
      },
      evaluatedAt,
      proposedAdjustment,
    });
  }

  return {
    issues,
    assemblyDimensionsCm: dimensionsCm,
    bounds,
    entries,
  };
}

/** Lightweight spatial check used while a component is still being dragged. */
export function quickSpatialFeedback(
  document: StudioDocument,
  now: string = new Date().toISOString(),
): {
  overlaps: number;
  failures: number;
  warnings: number;
  unknown: number;
  issues: StudioValidationIssue[];
} {
  const result = validateStudioSpatial(document, { now });
  const issues = result.issues;
  return {
    overlaps: issues.filter(
      (issue) =>
        issue.category === "spatial" &&
        (issue.ruleId === "spatial.collision" ||
          issue.ruleId === "spatial.overlap-inspection" ||
          issue.ruleId === "spatial.connected-overlap"),
    ).length,
    failures: issues.filter((issue) => issue.status === "fail").length,
    warnings: issues.filter((issue) => issue.status === "warning").length,
    unknown: issues.filter((issue) => issue.status === "unknown").length,
    issues,
  };
}

/** Center and radius used to focus the camera on a group of components. */
export function focusBoundsForInstanceIds(
  components: ReadonlyArray<StudioComponentInstance>,
  instanceIds: ReadonlyArray<string>,
): { center: StudioVector3; radiusCm: number } | null {
  const selected = components.filter((component) => instanceIds.includes(component.id));
  if (selected.length === 0) return null;
  const { bounds } = getBoundsForInstances(selected);
  if (!bounds) return null;
  const center = aabbCenter(bounds);
  const dimensions = aabbDimensions(bounds);
  const radius = Math.max(2, Math.max(dimensions.x, dimensions.y, dimensions.z) / 2);
  return { center, radiusCm: roundNumber(radius, 2) };
}

/** Distance between two connection points in world coordinates (used by analysis). */
export function pointSeparation(
  a: StudioVector3,
  b: StudioVector3,
): number {
  return roundNumber(vectorDistance(a, b), 2);
}

export function missingComponentIds(
  components: ReadonlyArray<StudioComponentInstance>,
  ids: ReadonlyArray<string>,
): string[] {
  const existing = new Set(components.map((component) => component.id));
  return ids.filter((id) => !existing.has(id));
}
