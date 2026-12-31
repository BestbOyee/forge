/**
 * Pure Studio design operations. These helpers keep the persisted data
 * serializable and give the UI deterministic placement, snapping, totals, and
 * safe-loading behavior.
 */

import {
  STUDIO_ANALYSIS_STATUSES,
  STUDIO_CHECK_CATEGORIES,
  STUDIO_CHECK_STATUSES,
  STUDIO_CONNECTION_TYPES,
  type StudioAnalysisOverview,
  type StudioAnalysisSnapshot,
  type StudioAnalysisStatus,
  type StudioCheckCategory,
  type StudioCheckStatus,
  type StudioComponentInstance,
  type StudioComponentGroup,
  type StudioConnection,
  type StudioConnectionType,
  type StudioDesign,
  type StudioEvidenceItem,
  type StudioProposedAdjustment,
  type StudioValidationIssue,
  type StudioVector3,
} from "@/types/studio";
import { getStudioCatalogComponent, componentCostUsd, componentMassG } from "./library";
import { describeStudioGeometry } from "./geometry";
import { createId, nowIso } from "@/lib/utils/id";

export const STUDIO_UNITS_LABEL = "cm";
export const STUDIO_COORDINATE_NOTE =
  "Units: cm · +X right · +Y up · +Z toward viewer · rotations in degrees (XYZ)";

export const STUDIO_SNAP_INCREMENTS = [0.5, 1, 2, 5, 10] as const;

export interface StudioDocument {
  name: string;
  description?: string;
  components: StudioComponentInstance[];
  connections: StudioConnection[];
  groups?: StudioComponentGroup[];
}

export interface StudioDesignSummary {
  componentCount: number;
  knownMassG: number;
  unknownMassCount: number;
  knownCostUsd: number;
  unknownCostCount: number;
  boundingBoxCm: { x: number; y: number; z: number } | null;
  hasPlaceholderGeometry: boolean;
}

function finiteNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function round(value: number, digits = 3): number {
  const factor = 10 ** digits;
  const result = Math.round(value * factor) / factor;
  return Object.is(result, -0) ? 0 : result;
}

function normalizeVector3(value: unknown, fallback: StudioVector3): StudioVector3 {
  if (!value || typeof value !== "object") return { ...fallback };
  const record = value as Record<string, unknown>;
  return {
    x: finiteNumber(record.x) ?? fallback.x,
    y: finiteNumber(record.y) ?? fallback.y,
    z: finiteNumber(record.z) ?? fallback.z,
  };
}

function sanitizeConfiguration(
  value: unknown,
): Record<string, string | number | boolean> | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
  const result: Record<string, string | number | boolean> = {};
  for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
    if (key.length > 80) continue;
    if (typeof entry === "string" || typeof entry === "boolean") {
      result[key] = typeof entry === "string" ? entry.slice(0, 500) : entry;
    } else if (typeof entry === "number" && Number.isFinite(entry)) {
      result[key] = entry;
    }
  }
  return Object.keys(result).length > 0 ? result : undefined;
}

function sanitizeInstance(value: unknown): StudioComponentInstance | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Record<string, unknown>;
  const id = typeof raw.id === "string" && raw.id.trim().length > 0 ? raw.id : null;
  const catalogComponentId =
    typeof raw.catalogComponentId === "string" && raw.catalogComponentId.trim().length > 0
      ? raw.catalogComponentId
      : null;
  if (!id || !catalogComponentId) return null;
  const scaleValue = finiteNumber(raw.scale);
  const scale = scaleValue != null && scaleValue > 0 ? Math.min(scaleValue, 1000) : 1;
  const configuration = sanitizeConfiguration(raw.configuration);
  const modelReference =
    typeof raw.modelReference === "string" && raw.modelReference.trim().length > 0
      ? raw.modelReference
      : null;
  return {
    id: id.slice(0, 160),
    catalogComponentId: catalogComponentId.slice(0, 200),
    position: normalizeVector3(raw.position, { x: 0, y: 0, z: 0 }),
    rotation: normalizeVector3(raw.rotation, { x: 0, y: 0, z: 0 }),
    scale,
    ...(configuration ? { configuration } : {}),
    modelReference,
  };
}

function isIsoDate(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && !Number.isNaN(Date.parse(value));
}

function isConnectionType(value: unknown): value is StudioConnectionType {
  return typeof value === "string" && (STUDIO_CONNECTION_TYPES as readonly string[]).includes(value);
}

function sanitizeConnection(value: unknown): StudioConnection | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const raw = value as Record<string, unknown>;
  const id = typeof raw.id === "string" && raw.id.trim().length > 0 ? raw.id.slice(0, 160) : null;
  const sourceInstanceId =
    typeof raw.sourceInstanceId === "string" && raw.sourceInstanceId.trim().length > 0
      ? raw.sourceInstanceId.slice(0, 160)
      : null;
  const sourcePointId =
    typeof raw.sourcePointId === "string" && raw.sourcePointId.trim().length > 0
      ? raw.sourcePointId.slice(0, 240)
      : null;
  const targetInstanceId =
    typeof raw.targetInstanceId === "string" && raw.targetInstanceId.trim().length > 0
      ? raw.targetInstanceId.slice(0, 160)
      : null;
  const targetPointId =
    typeof raw.targetPointId === "string" && raw.targetPointId.trim().length > 0
      ? raw.targetPointId.slice(0, 240)
      : null;
  if (!id || !sourceInstanceId || !sourcePointId || !targetInstanceId || !targetPointId) {
    return null;
  }
  if (!isConnectionType(raw.connectionType)) return null;
  return {
    id,
    sourceInstanceId,
    sourcePointId,
    targetInstanceId,
    targetPointId,
    connectionType: raw.connectionType,
    ...(isIsoDate(raw.createdAt) ? { createdAt: raw.createdAt } : {}),
  };
}

function sanitizeEvidence(value: unknown): StudioEvidenceItem[] {
  if (!Array.isArray(value)) return [];
  const items: StudioEvidenceItem[] = [];
  for (const entry of value.slice(0, 40)) {
    if (!entry || typeof entry !== "object") continue;
    const raw = entry as Record<string, unknown>;
    if (typeof raw.label !== "string" || typeof raw.value !== "string") continue;
    items.push({
      label: raw.label.slice(0, 200),
      value: raw.value.slice(0, 400),
      ...(typeof raw.component === "string" ? { component: raw.component.slice(0, 200) } : {}),
    });
  }
  return items;
}

function sanitizeVector(value: unknown): StudioVector3 | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Record<string, unknown>;
  const x = finiteNumber(raw.x);
  const y = finiteNumber(raw.y);
  const z = finiteNumber(raw.z);
  if (x == null || y == null || z == null) return null;
  return { x, y, z };
}

function sanitizeAdjustment(value: unknown): StudioProposedAdjustment | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Record<string, unknown>;
  if (typeof raw.instanceId !== "string" || typeof raw.label !== "string") return null;
  const position = raw.position != null ? sanitizeVector(raw.position) : undefined;
  const rotation = raw.rotation != null ? sanitizeVector(raw.rotation) : undefined;
  if (!position && !rotation) return null;
  return {
    instanceId: raw.instanceId.slice(0, 160),
    label: raw.label.slice(0, 160),
    description: typeof raw.description === "string" ? raw.description.slice(0, 500) : "",
    ...(position ? { position } : {}),
    ...(rotation ? { rotation } : {}),
  };
}

function sanitizeIssue(value: unknown, evaluatedAt: string): StudioValidationIssue | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Record<string, unknown>;
  if (typeof raw.id !== "string" || typeof raw.title !== "string") return null;
  if (
    typeof raw.status !== "string" ||
    !(STUDIO_CHECK_STATUSES as readonly string[]).includes(raw.status)
  ) {
    return null;
  }
  if (
    typeof raw.category !== "string" ||
    !(STUDIO_CHECK_CATEGORIES as readonly string[]).includes(raw.category)
  ) {
    return null;
  }
  const affected = Array.isArray(raw.affectedInstanceIds)
    ? raw.affectedInstanceIds
        .filter((item): item is string => typeof item === "string")
        .map((item) => item.slice(0, 160))
    : [];
  return {
    id: raw.id.slice(0, 240),
    checkId: typeof raw.checkId === "string" ? raw.checkId.slice(0, 240) : raw.id.slice(0, 240),
    status: raw.status as StudioCheckStatus,
    category: raw.category as StudioCheckCategory,
    title: raw.title.slice(0, 240),
    explanation: typeof raw.explanation === "string" ? raw.explanation.slice(0, 1200) : "",
    suggestedAction:
      typeof raw.suggestedAction === "string" ? raw.suggestedAction.slice(0, 600) : "",
    affectedInstanceIds: affected,
    connectionId: typeof raw.connectionId === "string" ? raw.connectionId.slice(0, 160) : null,
    evidence: sanitizeEvidence(raw.evidence),
    approximateLocationCm: sanitizeVector(raw.approximateLocationCm),
    evaluatedAt: isIsoDate(raw.evaluatedAt) ? raw.evaluatedAt : evaluatedAt,
    ...(typeof raw.ruleId === "string" ? { ruleId: raw.ruleId.slice(0, 200) } : {}),
    ...(sanitizeAdjustment(raw.proposedAdjustment)
      ? { proposedAdjustment: sanitizeAdjustment(raw.proposedAdjustment) }
      : {}),
  };
}

function sanitizeGroups(value: unknown): StudioComponentGroup[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const result: StudioComponentGroup[] = [];
  for (const entry of value.slice(0, 60)) {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) continue;
    const raw = entry as Record<string, unknown>;
    const id = typeof raw.id === "string" && raw.id.trim().length > 0 ? raw.id.trim().slice(0, 120) : null;
    if (!id || seen.has(id)) continue;
    const name =
      typeof raw.name === "string" && raw.name.trim().length > 0
        ? raw.name.trim().slice(0, 120)
        : "Group";
    const instanceIds = Array.isArray(raw.instanceIds)
      ? Array.from(
          new Set(
            raw.instanceIds
              .filter((item): item is string => typeof item === "string" && item.trim().length > 0)
              .map((item) => item.slice(0, 160)),
          ),
        ).slice(0, 200)
      : [];
    if (instanceIds.length === 0) continue;
    seen.add(id);
    result.push({ id, name, instanceIds });
  }
  return result;
}

function sanitizeAnalysisSnapshot(value: unknown): StudioAnalysisSnapshot | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const raw = value as Record<string, unknown>;
  if (typeof raw.status !== "string" || !(STUDIO_ANALYSIS_STATUSES as readonly string[]).includes(raw.status)) {
    return null;
  }
  if (!isIsoDate(raw.evaluatedAt) || !raw.overview || typeof raw.overview !== "object") {
    return null;
  }
  const rawOverview = raw.overview as Record<string, unknown>;
  const rawChecks = (rawOverview.checkCounts ?? {}) as Record<string, unknown>;
  const rawConnections = (rawOverview.connections ?? {}) as Record<string, unknown>;
  const num = (entry: unknown) => (typeof entry === "number" && Number.isFinite(entry) ? entry : 0);
  const overview: StudioAnalysisOverview = {
    componentCount: num(rawOverview.componentCount),
    knownMassG: num(rawOverview.knownMassG),
    unknownMassCount: num(rawOverview.unknownMassCount),
    knownCostUsd: num(rawOverview.knownCostUsd),
    unknownCostCount: num(rawOverview.unknownCostCount),
    assemblyDimensionsCm: sanitizeVector(rawOverview.assemblyDimensionsCm),
    checkCounts: {
      pass: num(rawChecks.pass),
      warning: num(rawChecks.warning),
      fail: num(rawChecks.fail),
      unknown: num(rawChecks.unknown),
      total: num(rawChecks.total),
    },
    connections: {
      total: num(rawConnections.total),
      compatible: num(rawConnections.compatible),
      incompatible: num(rawConnections.incompatible),
      unknown: num(rawConnections.unknown),
      invalid: num(rawConnections.invalid),
      unconnectedComponents: Array.isArray(rawConnections.unconnectedComponents)
        ? rawConnections.unconnectedComponents
            .filter((item): item is string => typeof item === "string")
            .slice(0, 500)
        : [],
    },
  };
  const issues = Array.isArray(raw.issues)
    ? raw.issues
        .slice(0, 500)
        .map((item) => sanitizeIssue(item, raw.evaluatedAt as string))
        .filter((item): item is StudioValidationIssue => item != null)
    : [];
  return {
    evaluatedAt: raw.evaluatedAt,
    status: raw.status as StudioAnalysisStatus,
    overview,
    issues,
  };
}

/**
 * Safely load a saved design. Invalid shapes are ignored instead of crashing
 * the Studio; designs that belong to another project are never loaded.
 */
export function normalizeStudioDesign(
  value: unknown,
  projectId: string,
): StudioDesign | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Record<string, unknown>;
  if (typeof raw.id !== "string" || raw.id.trim().length === 0) return null;
  if (raw.projectId !== projectId) return null;
  const createdAt = isIsoDate(raw.createdAt) ? raw.createdAt : nowIso();
  const updatedAt = isIsoDate(raw.updatedAt) ? raw.updatedAt : createdAt;
  const versionValue = finiteNumber(raw.version);
  const version = versionValue != null && versionValue >= 1 ? Math.floor(versionValue) : 1;
  const revisionValue = finiteNumber(raw.revision);
  const revision =
    revisionValue != null && revisionValue >= 1 ? Math.floor(revisionValue) : null;
  const name =
    typeof raw.name === "string" && raw.name.trim().length > 0
      ? raw.name.trim().slice(0, 120)
      : "Untitled assembly";
  const components = Array.isArray(raw.components)
    ? raw.components
        .map((item) => sanitizeInstance(item))
        .filter((item): item is StudioComponentInstance => item != null)
    : [];
  // Deduplicate instance ids so selection and deletion stay unambiguous.
  const seen = new Set<string>();
  const uniqueComponents: StudioComponentInstance[] = [];
  for (const component of components) {
    if (seen.has(component.id)) continue;
    seen.add(component.id);
    uniqueComponents.push(component);
  }
  const rawConnections = Array.isArray(raw.connections)
    ? raw.connections
        .map((item) => sanitizeConnection(item))
        .filter((item): item is StudioConnection => item != null)
    : null;
  const seenConnections = new Set<string>();
  const uniqueConnections: StudioConnection[] = [];
  for (const connection of rawConnections ?? []) {
    if (seenConnections.has(connection.id)) continue;
    seenConnections.add(connection.id);
    uniqueConnections.push(connection);
  }
  const lastAnalysis = sanitizeAnalysisSnapshot(raw.lastAnalysis);
  const groups = sanitizeGroups(raw.groups);
  const description =
    typeof raw.description === "string" && raw.description.trim().length > 0
      ? raw.description.trim().slice(0, 1200)
      : undefined;
  return {
    id: raw.id.slice(0, 160),
    projectId,
    name,
    ...(description ? { description } : {}),
    version,
    ...(revision != null ? { revision } : {}),
    createdAt,
    updatedAt,
    components: uniqueComponents,
    ...(rawConnections ? { connections: uniqueConnections } : {}),
    ...(groups.length > 0 ? { groups } : {}),
    ...(lastAnalysis ? { lastAnalysis } : {}),
  };
}

export function createEmptyStudioDesign(
  projectId: string,
  projectTitle: string,
  now: string = nowIso(),
  explicitId?: string,
): StudioDesign {
  return {
    id: explicitId ?? createId("studio"),
    projectId,
    name: `${projectTitle.trim() || "Project"} — 3D assembly`.slice(0, 120),
    version: 1,
    revision: 1,
    createdAt: now,
    updatedAt: now,
    components: [],
    connections: [],
  };
}

export function studioDocumentOf(design: StudioDesign): StudioDocument {
  return {
    name: design.name,
    ...(design.description ? { description: design.description } : {}),
    components: design.components,
    connections: design.connections ?? [],
    ...(design.groups && design.groups.length > 0 ? { groups: design.groups } : {}),
  };
}

export function serializeStudioDocument(document: StudioDocument): string {
  return JSON.stringify({
    name: document.name,
    ...(document.description ? { description: document.description } : {}),
    components: document.components,
    ...(document.connections.length > 0 ? { connections: document.connections } : {}),
    ...(document.groups && document.groups.length > 0 ? { groups: document.groups } : {}),
  });
}

function nextInstanceId(existing: ReadonlyArray<StudioComponentInstance>, explicitId?: string): string {
  if (explicitId) return explicitId;
  const ids = new Set(existing.map((item) => item.id));
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const candidate = createId("part");
    if (!ids.has(candidate)) return candidate;
  }
  return `part_${Date.now().toString(36)}`;
}

function placementPosition(
  index: number,
  box: { x: number; y: number; z: number },
): StudioVector3 {
  const offsets: [number, number][] = [
    [0, 0],
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
    [1, 1],
    [-1, 1],
    [1, -1],
    [-1, -1],
  ];
  const ring = Math.floor(index / offsets.length);
  const [ox, oz] = offsets[index % offsets.length];
  const spacing = 8 + ring * 8;
  return {
    x: round(ox * spacing),
    y: round(Math.max(box.y / 2, 0.05)),
    z: round(oz * spacing),
  };
}

/** Add one catalog component near the center with a non-overlapping offset. */
export function addComponentToDocument(
  document: StudioDocument,
  catalogComponentId: string,
  options: { now?: string; explicitId?: string } = {},
): { document: StudioDocument; instanceId: string } | null {
  const catalog = getStudioCatalogComponent(catalogComponentId);
  if (!catalog) return null;
  const geometry = describeStudioGeometry(catalog);
  const instanceId = nextInstanceId(document.components, options.explicitId);
  const instance: StudioComponentInstance = {
    id: instanceId,
    catalogComponentId,
    position: placementPosition(document.components.length, geometry.boxCm),
    rotation: { x: 0, y: 0, z: 0 },
    scale: 1,
    modelReference: geometry.modelReference,
  };
  return {
    instanceId,
    document: {
      ...document,
      components: [...document.components, instance],
      connections: document.connections,
    },
  };
}

/** Duplicate an instance with a new id and a small offset so it stays visible. */
export function duplicateComponentInDocument(
  document: StudioDocument,
  instanceId: string,
  options: { explicitId?: string } = {},
): { document: StudioDocument; instanceId: string } | null {
  const source = document.components.find((item) => item.id === instanceId);
  if (!source) return null;
  const newId = nextInstanceId(document.components, options.explicitId);
  const copy: StudioComponentInstance = {
    ...source,
    id: newId,
    position: {
      x: round(source.position.x + 2),
      y: source.position.y,
      z: round(source.position.z + 2),
    },
    rotation: { ...source.rotation },
    ...(source.configuration ? { configuration: { ...source.configuration } } : {}),
  };
  return {
    instanceId: newId,
    document: {
      ...document,
      components: [...document.components, copy],
      connections: document.connections,
    },
  };
}

export function deleteComponentFromDocument(
  document: StudioDocument,
  instanceId: string,
): StudioDocument | null {
  if (!document.components.some((item) => item.id === instanceId)) return null;
  return {
    ...document,
    components: document.components.filter((item) => item.id !== instanceId),
    connections: document.connections.filter(
      (connection) =>
        connection.sourceInstanceId !== instanceId && connection.targetInstanceId !== instanceId,
    ),
  };
}

/** Replace the catalog item used by one placed instance, keeping its placement. */
export function replaceCatalogInDocument(
  document: StudioDocument,
  instanceId: string,
  catalogComponentId: string,
): StudioDocument | null {
  const index = document.components.findIndex((item) => item.id === instanceId);
  if (index < 0) return null;
  const catalog = getStudioCatalogComponent(catalogComponentId);
  if (!catalog) return null;
  const current = document.components[index];
  if (current.catalogComponentId === catalogComponentId) return null;
  const geometry = describeStudioGeometry(catalog);
  const components = [...document.components];
  components[index] = {
    ...current,
    catalogComponentId,
    modelReference: geometry.modelReference,
  };
  return { ...document, components, connections: document.connections };
}

export function updateInstanceInDocument(
  document: StudioDocument,
  instanceId: string,
  patch: { position?: StudioVector3; rotation?: StudioVector3; scale?: number },
): StudioDocument | null {
  const index = document.components.findIndex((item) => item.id === instanceId);
  if (index < 0) return null;
  const current = document.components[index];
  const position = patch.position
    ? {
        x: patch.position.x,
        y: patch.position.y,
        z: patch.position.z,
      }
    : current.position;
  const rotation = patch.rotation
    ? {
        x: patch.rotation.x,
        y: patch.rotation.y,
        z: patch.rotation.z,
      }
    : current.rotation;
  const scale = patch.scale !== undefined ? patch.scale : current.scale;
  if (
    !Number.isFinite(position.x) ||
    !Number.isFinite(position.y) ||
    !Number.isFinite(position.z) ||
    !Number.isFinite(rotation.x) ||
    !Number.isFinite(rotation.y) ||
    !Number.isFinite(rotation.z) ||
    !Number.isFinite(scale) ||
    scale <= 0
  ) {
    return null;
  }
  const components = [...document.components];
  components[index] = { ...current, position, rotation, scale };
  return { ...document, components, connections: document.connections };
}

/** Update one instance-level configuration value; pass null to remove the key. */
export function updateInstanceConfigurationInDocument(
  document: StudioDocument,
  instanceId: string,
  key: string,
  value: string | number | boolean | null,
): StudioDocument | null {
  const index = document.components.findIndex((item) => item.id === instanceId);
  if (index < 0 || !key.trim() || key.length > 80) return null;
  if (typeof value === "number" && !Number.isFinite(value)) return null;
  const current = document.components[index];
  const nextConfig: Record<string, string | number | boolean> = {
    ...(current.configuration ?? {}),
  };
  const cleanKey = key.trim();
  if (value === null) {
    delete nextConfig[cleanKey];
  } else {
    nextConfig[cleanKey] = typeof value === "string" ? value.slice(0, 500) : value;
  }
  const hasConfig = Object.keys(nextConfig).length > 0;
  const components = [...document.components];
  components[index] = {
    ...current,
    ...(hasConfig ? { configuration: nextConfig } : { configuration: undefined }),
  };
  if (!hasConfig) {
    const withoutConfiguration = { ...components[index] };
    delete withoutConfiguration.configuration;
    components[index] = withoutConfiguration;
  }
  return { ...document, components, connections: document.connections };
}

export function renameDocument(document: StudioDocument, name: string): StudioDocument {
  return { ...document, name: name.slice(0, 120), connections: document.connections };
}

/** Snap one value to the nearest increment. */
export function snapValue(value: number, increment: number): number {
  if (!Number.isFinite(value) || !Number.isFinite(increment) || increment <= 0) return value;
  return round(Math.round(value / increment) * increment, 3);
}

/** Snap all position axes with the same increment. */
export function snapPosition(position: StudioVector3, increment: number): StudioVector3 {
  return {
    x: snapValue(position.x, increment),
    y: snapValue(position.y, increment),
    z: snapValue(position.z, increment),
  };
}

const RAD_TO_DEG = 180 / Math.PI;

/** Convert a Three.js Euler rotation (radians) to persisted degrees. */
export function radiansToDegrees(rotation: { x: number; y: number; z: number }): StudioVector3 {
  return {
    x: round(rotation.x * RAD_TO_DEG, 2),
    y: round(rotation.y * RAD_TO_DEG, 2),
    z: round(rotation.z * RAD_TO_DEG, 2),
  };
}

function rotatedCornersAabb(
  position: StudioVector3,
  rotation: StudioVector3,
  box: { x: number; y: number; z: number },
): { min: StudioVector3; max: StudioVector3 } {
  const [rx, ry, rz] = [
    (rotation.x * Math.PI) / 180,
    (rotation.y * Math.PI) / 180,
    (rotation.z * Math.PI) / 180,
  ];
  const c1 = Math.cos(rx);
  const c2 = Math.cos(ry);
  const c3 = Math.cos(rz);
  const s1 = Math.sin(rx);
  const s2 = Math.sin(ry);
  const s3 = Math.sin(rz);
  // Three.js Euler XYZ rotation matrix.
  const m11 = c2 * c3;
  const m12 = -c2 * s3;
  const m13 = s2;
  const m21 = c1 * s3 + s1 * s2 * c3;
  const m22 = c1 * c3 - s1 * s2 * s3;
  const m23 = -s1 * c2;
  const m31 = s1 * s3 - c1 * s2 * c3;
  const m32 = s1 * c3 + c1 * s2 * s3;
  const m33 = c1 * c2;
  const hx = box.x / 2;
  const hy = box.y / 2;
  const hz = box.z / 2;
  const min = { x: Infinity, y: Infinity, z: Infinity };
  const max = { x: -Infinity, y: -Infinity, z: -Infinity };
  for (const x of [-hx, hx]) {
    for (const y of [-hy, hy]) {
      for (const z of [-hz, hz]) {
        const wx = position.x + m11 * x + m12 * y + m13 * z;
        const wy = position.y + m21 * x + m22 * y + m23 * z;
        const wz = position.z + m31 * x + m32 * y + m33 * z;
        min.x = Math.min(min.x, wx);
        min.y = Math.min(min.y, wy);
        min.z = Math.min(min.z, wz);
        max.x = Math.max(max.x, wx);
        max.y = Math.max(max.y, wy);
        max.z = Math.max(max.z, wz);
      }
    }
  }
  return { min, max };
}

/** Totals use only known catalog values; unknown values are counted, never treated as zero. */
export function summarizeStudioDesign(document: StudioDocument): StudioDesignSummary {
  let knownMassG = 0;
  let unknownMassCount = 0;
  let knownCostUsd = 0;
  let unknownCostCount = 0;
  let hasPlaceholderGeometry = false;
  const bounds = {
    min: { x: Infinity, y: Infinity, z: Infinity },
    max: { x: -Infinity, y: -Infinity, z: -Infinity },
  };

  for (const instance of document.components) {
    const catalog = getStudioCatalogComponent(instance.catalogComponentId);
    const mass = componentMassG(catalog);
    if (mass != null) knownMassG += mass;
    else unknownMassCount += 1;
    const cost = componentCostUsd(catalog);
    if (cost != null) knownCostUsd += cost;
    else unknownCostCount += 1;

    const geometry = describeStudioGeometry(catalog);
    hasPlaceholderGeometry = true;
    const scaledBox = {
      x: geometry.boxCm.x * instance.scale,
      y: geometry.boxCm.y * instance.scale,
      z: geometry.boxCm.z * instance.scale,
    };
    const local = rotatedCornersAabb(instance.position, instance.rotation, scaledBox);
    bounds.min.x = Math.min(bounds.min.x, local.min.x);
    bounds.min.y = Math.min(bounds.min.y, local.min.y);
    bounds.min.z = Math.min(bounds.min.z, local.min.z);
    bounds.max.x = Math.max(bounds.max.x, local.max.x);
    bounds.max.y = Math.max(bounds.max.y, local.max.y);
    bounds.max.z = Math.max(bounds.max.z, local.max.z);
  }

  const boundingBoxCm =
    document.components.length > 0 && Number.isFinite(bounds.min.x)
      ? {
          x: round(bounds.max.x - bounds.min.x, 2),
          y: round(bounds.max.y - bounds.min.y, 2),
          z: round(bounds.max.z - bounds.min.z, 2),
        }
      : null;

  return {
    componentCount: document.components.length,
    knownMassG: round(knownMassG, 2),
    unknownMassCount,
    knownCostUsd: round(knownCostUsd, 2),
    unknownCostCount,
    boundingBoxCm,
    hasPlaceholderGeometry,
  };
}
