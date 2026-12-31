import type {
  StudioComponentInstance,
  StudioDesign,
  StudioDesignChangeImpact,
  StudioDesignChangeRecord,
  StudioDesignImpactCategory,
  StudioDesignRevision,
  StudioDesignRevisionSummary,
  StudioConnection,
} from "@/types/studio";
import { normalizeStudioDesign } from "@/lib/studio/design";
import {
  buildDesignSnapshotBom,
  type DesignBom,
} from "@/lib/studio/bom";
import { getStudioCatalogComponent } from "@/lib/studio/library";

export interface ReplacedInstance {
  instanceId: string;
  before: StudioComponentInstance;
  after: StudioComponentInstance;
  beforeName: string;
  afterName: string;
}

export interface StudioDesignDiff {
  added: StudioComponentInstance[];
  removed: StudioComponentInstance[];
  replaced: ReplacedInstance[];
  movedInstanceIds: string[];
  configurationChangedInstanceIds: string[];
  addedInstanceIds: string[];
  removedInstanceIds: string[];
  replacedInstanceIds: string[];
  changedInstanceIds: string[];
  movedCount: number;
  connectionsAdded: StudioConnection[];
  connectionsRemoved: StudioConnection[];
  connectionsChanged: boolean;
  beforeBom: DesignBom;
  afterBom: DesignBom;
  massDeltaG: number;
  costDeltaUsd: number;
  dimensionsChanged: boolean;
  inventoryChanged: boolean;
  configurationChanged: boolean;
  impact: StudioDesignChangeImpact;
  kind: StudioDesignChangeRecord["kind"];
}

export interface DesignRevisionComparisonLine {
  catalogComponentId: string | null;
  name: string;
  quantity: number;
}

export interface DesignRevisionQuantityChange {
  catalogComponentId: string | null;
  name: string;
  before: number;
  after: number;
  delta: number;
}

export interface DesignRevisionComparison {
  fromRevision: number;
  toRevision: number;
  added: DesignRevisionComparisonLine[];
  removed: DesignRevisionComparisonLine[];
  replaced: ReplacedInstance[];
  quantityChanges: DesignRevisionQuantityChange[];
  knownMassBeforeG: number;
  knownMassAfterG: number;
  massDeltaG: number;
  costDeltaUsd: number;
  knownCostBeforeUsd: number;
  knownCostAfterUsd: number;
  massIncompleteBefore: boolean;
  massIncompleteAfter: boolean;
  costIncompleteBefore: boolean;
  costIncompleteAfter: boolean;
  dimensionsBefore: { x: number; y: number; z: number } | null;
  dimensionsAfter: { x: number; y: number; z: number } | null;
}

function cloneJson<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function catalogName(catalogComponentId: string, fallback: string): string {
  return getStudioCatalogComponent(catalogComponentId)?.name ?? fallback;
}

function instanceDisplayName(instance: StudioComponentInstance): string {
  return catalogName(instance.catalogComponentId, instance.catalogComponentId);
}

function sameVector(a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }): boolean {
  return Math.abs(a.x - b.x) < 1e-6 && Math.abs(a.y - b.y) < 1e-6 && Math.abs(a.z - b.z) < 1e-6;
}

function sameConfiguration(a: StudioComponentInstance, b: StudioComponentInstance): boolean {
  return JSON.stringify(a.configuration ?? null) === JSON.stringify(b.configuration ?? null);
}

function connectionKey(connection: StudioConnection): string {
  return [
    connection.sourceInstanceId,
    connection.sourcePointId,
    connection.targetInstanceId,
    connection.targetPointId,
    connection.connectionType,
  ].join("|");
}

function emptyBom(): DesignBom {
  return buildDesignSnapshotBom({ components: [] });
}

function bomForDesign(design: StudioDesign | null): DesignBom {
  return design ? buildDesignSnapshotBom(design) : emptyBom();
}

function sameDimensions(
  a: { x: number; y: number; z: number } | null,
  b: { x: number; y: number; z: number } | null,
): boolean {
  if (a == null || b == null) return a === b;
  return sameVector(a, b);
}

export function diffStudioDesigns(
  previous: StudioDesign | null,
  next: StudioDesign,
): StudioDesignDiff {
  const beforeComponents = previous?.components ?? [];
  const afterComponents = next.components;
  const beforeById = new Map(beforeComponents.map((item) => [item.id, item]));
  const afterById = new Map(afterComponents.map((item) => [item.id, item]));

  const added = afterComponents.filter((item) => !beforeById.has(item.id));
  const removed = beforeComponents.filter((item) => !afterById.has(item.id));
  const replaced: ReplacedInstance[] = [];
  const movedInstanceIds: string[] = [];
  const configurationChangedInstanceIds: string[] = [];

  for (const before of beforeComponents) {
    const after = afterById.get(before.id);
    if (!after) continue;
    if (before.catalogComponentId !== after.catalogComponentId) {
      replaced.push({
        instanceId: before.id,
        before,
        after,
        beforeName: instanceDisplayName(before),
        afterName: instanceDisplayName(after),
      });
      continue;
    }
    if (
      !sameVector(before.position, after.position) ||
      !sameVector(before.rotation, after.rotation) ||
      Math.abs(before.scale - after.scale) > 1e-6
    ) {
      movedInstanceIds.push(before.id);
    }
    if (!sameConfiguration(before, after)) {
      configurationChangedInstanceIds.push(before.id);
    }
  }

  const beforeConnections = previous?.connections ?? [];
  const afterConnections = next.connections ?? [];
  const beforeConnectionMap = new Map(beforeConnections.map((item) => [connectionKey(item), item]));
  const afterConnectionMap = new Map(afterConnections.map((item) => [connectionKey(item), item]));
  const connectionsAdded = afterConnections.filter((item) => !beforeConnectionMap.has(connectionKey(item)));
  const connectionsRemoved = beforeConnections.filter((item) => !afterConnectionMap.has(connectionKey(item)));
  const connectionsChanged = connectionsAdded.length > 0 || connectionsRemoved.length > 0;

  const beforeBom = bomForDesign(previous);
  const afterBom = bomForDesign({ ...next, components: afterComponents });
  const massDeltaG = Math.round((afterBom.knownMassG - beforeBom.knownMassG) * 100) / 100;
  const costDeltaUsd = Math.round((afterBom.knownCostUsd - beforeBom.knownCostUsd) * 100) / 100;

  const addedIds = added.map((item) => item.id);
  const removedIds = removed.map((item) => item.id);
  const replacedIds = replaced.map((item) => item.instanceId);
  const changedInstanceIds = Array.from(
    new Set([...addedIds, ...removedIds, ...replacedIds, ...configurationChangedInstanceIds]),
  );
  const inventoryChanged =
    added.length > 0 ||
    removed.length > 0 ||
    replaced.length > 0 ||
    configurationChangedInstanceIds.length > 0;
  const configurationChanged = configurationChangedInstanceIds.length > 0;
  const dimensionsChanged = !sameDimensions(beforeBom.dimensionsCm, afterBom.dimensionsCm);

  const movedSet = new Set([
    ...movedInstanceIds,
    ...addedIds,
    ...removedIds,
    ...replacedIds,
    ...configurationChangedInstanceIds,
  ]);
  const connectionEndpointTouched = [...beforeConnections, ...afterConnections].some(
    (connection) => movedSet.has(connection.sourceInstanceId) || movedSet.has(connection.targetInstanceId),
  );

  const costChanged =
    costDeltaUsd !== 0 ||
    beforeBom.unknownCostCount !== afterBom.unknownCostCount ||
    beforeBom.totalCostStatus !== afterBom.totalCostStatus;
  const massChanged =
    massDeltaG !== 0 ||
    beforeBom.unknownMassCount !== afterBom.unknownMassCount ||
    beforeBom.totalMassStatus !== afterBom.totalMassStatus;
  const spatialChanged = movedInstanceIds.length > 0 || inventoryChanged || dimensionsChanged;
  const connectionChanged = connectionsChanged || (movedInstanceIds.length > 0 && connectionEndpointTouched);
  const compatibilityChanged = inventoryChanged || connectionsChanged;
  const buildPlanChanged =
    added.length > 0 ||
    removed.length > 0 ||
    replaced.length > 0 ||
    configurationChangedInstanceIds.length > 0;

  const categories: StudioDesignImpactCategory[] = [];
  if (inventoryChanged) categories.push("inventory");
  if (costChanged) categories.push("cost");
  if (massChanged) categories.push("mass");
  if (spatialChanged) categories.push("spatial");
  if (connectionChanged) categories.push("connection");
  if (compatibilityChanged) categories.push("compatibility");
  if (buildPlanChanged) categories.push("build-plan");

  const hasInventoryAddOrRemove = added.length > 0 || removed.length > 0;
  let kind: StudioDesignChangeRecord["kind"];
  if (inventoryChanged && (movedInstanceIds.length > 0 || connectionsChanged || configurationChanged)) {
    kind = "mixed";
  } else if (replaced.length > 0 && !hasInventoryAddOrRemove) {
    kind = "replace";
  } else if (added.length > 0 && removed.length === 0 && replaced.length === 0) {
    kind = "add";
  } else if (removed.length > 0 && added.length === 0 && replaced.length === 0) {
    kind = "remove";
  } else if (added.length > 0 || removed.length > 0 || replaced.length > 0 || configurationChanged) {
    kind = "mixed";
  } else if (connectionsChanged) {
    kind = "connection";
  } else if (movedInstanceIds.length > 0) {
    kind = "move";
  } else {
    kind = "revision";
  }

  return {
    added,
    removed,
    replaced,
    movedInstanceIds,
    configurationChangedInstanceIds,
    addedInstanceIds: addedIds,
    removedInstanceIds: removedIds,
    replacedInstanceIds: replacedIds,
    changedInstanceIds,
    movedCount: movedInstanceIds.length,
    connectionsAdded,
    connectionsRemoved,
    connectionsChanged,
    beforeBom,
    afterBom,
    massDeltaG,
    costDeltaUsd,
    dimensionsChanged,
    inventoryChanged,
    configurationChanged,
    impact: {
      inventory: inventoryChanged,
      cost: costChanged,
      mass: massChanged,
      spatial: spatialChanged,
      connection: connectionChanged,
      compatibility: compatibilityChanged,
      buildPlan: buildPlanChanged,
      categories,
    },
    kind,
  };
}

/* -------------------------------------------------------------------------- */
/* Revision snapshots                                                         */
/* -------------------------------------------------------------------------- */

export function buildRevisionSummary(design: Pick<StudioDesign, "components">): StudioDesignRevisionSummary {
  const bom = buildDesignSnapshotBom(design);
  return {
    componentCount: bom.componentCount,
    knownMassG: bom.knownMassG,
    unknownMassCount: bom.unknownMassCount,
    knownCostUsd: bom.knownCostUsd,
    unknownCostCount: bom.unknownCostCount,
    costStatus: bom.totalCostStatus,
    massStatus: bom.totalMassStatus,
    dimensionsCm: bom.dimensionsCm,
  };
}

export function snapshotDesign(design: StudioDesign): StudioDesign["components"] {
  return cloneJson(design.components);
}

export function createDesignRevision(
  design: StudioDesign,
  options: {
    id: string;
    revision: number;
    createdAt: string;
    label: string;
    description: string;
    explicit: boolean;
  },
): StudioDesignRevision {
  const snapshot = {
    name: design.name,
    components: cloneJson(design.components),
    connections: cloneJson(design.connections ?? []),
  };
  return {
    id: options.id,
    revision: options.revision,
    designId: design.id,
    createdAt: options.createdAt,
    label: options.label.slice(0, 120),
    description: options.description.slice(0, 600),
    explicit: options.explicit,
    snapshot,
    summary: buildRevisionSummary(snapshot),
  };
}

/** Safely load saved revision snapshots; invalid records are ignored, not trusted. */
export function normalizeDesignRevisions(
  value: unknown,
  projectId: string,
): StudioDesignRevision[] {
  if (!Array.isArray(value)) return [];
  const seenIds = new Set<string>();
  const seenRevisions = new Set<number>();
  const result: StudioDesignRevision[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object") continue;
    const raw = item as Record<string, unknown>;
    if (typeof raw.id !== "string" || raw.id.trim().length === 0) continue;
    if (typeof raw.revision !== "number" || !Number.isFinite(raw.revision) || raw.revision < 1) continue;
    const revision = Math.floor(raw.revision);
    if (seenIds.has(raw.id) || seenRevisions.has(revision)) continue;
    if (raw.designId !== undefined && typeof raw.designId === "string" && raw.designId.trim().length === 0) {
      continue;
    }
    const snapshotRaw = raw.snapshot as Record<string, unknown> | undefined;
    if (!snapshotRaw || typeof snapshotRaw !== "object") continue;
    const name = typeof snapshotRaw.name === "string" && snapshotRaw.name.trim() ? snapshotRaw.name.trim() : "Assembly";
    const normalized = normalizeStudioDesign(
      {
        id: raw.designId ?? `revision-${raw.id}`,
        projectId,
        name,
        version: 1,
        revision,
        createdAt: raw.createdAt,
        updatedAt: raw.createdAt,
        components: snapshotRaw.components,
        connections: snapshotRaw.connections,
      },
      projectId,
    );
    if (!normalized) continue;
    const createdAt = typeof raw.createdAt === "string" ? raw.createdAt : new Date(0).toISOString();
    const label =
      typeof raw.label === "string" && raw.label.trim().length > 0
        ? raw.label.trim().slice(0, 120)
        : `Revision ${revision}`;
    const description =
      typeof raw.description === "string" ? raw.description.slice(0, 600) : "";
    const explicit = raw.explicit === true;
    seenIds.add(raw.id);
    seenRevisions.add(revision);
    result.push({
      id: raw.id,
      revision,
      designId: normalized.id,
      createdAt,
      label,
      description,
      explicit,
      snapshot: {
        name: normalized.name,
        components: normalized.components,
        connections: normalized.connections ?? [],
      },
      summary: buildRevisionSummary(normalized),
    });
  }
  result.sort((a, b) => a.revision - b.revision);
  return result;
}

/** Compare two saved revisions (or the current design) without mutating either. */
export function compareDesignRevisions(
  before: Pick<StudioDesignRevision, "revision" | "snapshot">,
  after: Pick<StudioDesignRevision, "revision" | "snapshot">,
): DesignRevisionComparison {
  const beforeDesign: StudioDesign = {
    id: "compare-before",
    projectId: "compare",
    name: before.snapshot.name,
    version: 1,
    revision: before.revision,
    createdAt: new Date(0).toISOString(),
    updatedAt: new Date(0).toISOString(),
    components: before.snapshot.components,
    connections: before.snapshot.connections,
  };
  const afterDesign: StudioDesign = {
    id: "compare-after",
    projectId: "compare",
    name: after.snapshot.name,
    version: 1,
    revision: after.revision,
    createdAt: new Date(0).toISOString(),
    updatedAt: new Date(0).toISOString(),
    components: after.snapshot.components,
    connections: after.snapshot.connections,
  };
  const diff = diffStudioDesigns(beforeDesign, afterDesign);

  const beforeBom = buildDesignSnapshotBom(beforeDesign);
  const afterBom = buildDesignSnapshotBom(afterDesign);

  const addedLines = groupInstances(diff.added);
  const removedLines = groupInstances(diff.removed);

  const beforeCounts = new Map<string, { catalogComponentId: string | null; name: string; quantity: number }>();
  const afterCounts = new Map<string, { catalogComponentId: string | null; name: string; quantity: number }>();
  for (const instance of beforeDesign.components) {
    const key = instance.catalogComponentId;
    const line = beforeCounts.get(key);
    if (line) line.quantity += 1;
    else beforeCounts.set(key, {
      catalogComponentId: key,
      name: instanceDisplayName(instance),
      quantity: 1,
    });
  }
  for (const instance of afterDesign.components) {
    const key = instance.catalogComponentId;
    const line = afterCounts.get(key);
    if (line) line.quantity += 1;
    else afterCounts.set(key, {
      catalogComponentId: key,
      name: instanceDisplayName(instance),
      quantity: 1,
    });
  }

  const quantityChanges: DesignRevisionQuantityChange[] = [];
  const allKeys = new Set([...beforeCounts.keys(), ...afterCounts.keys()]);
  for (const key of allKeys) {
    const beforeCount = beforeCounts.get(key)?.quantity ?? 0;
    const afterCount = afterCounts.get(key)?.quantity ?? 0;
    if (beforeCount === afterCount) continue;
    quantityChanges.push({
      catalogComponentId: key,
      name: afterCounts.get(key)?.name ?? beforeCounts.get(key)?.name ?? key,
      before: beforeCount,
      after: afterCount,
      delta: afterCount - beforeCount,
    });
  }

  return {
    fromRevision: before.revision,
    toRevision: after.revision,
    added: addedLines,
    removed: removedLines,
    replaced: diff.replaced,
    quantityChanges,
    knownMassBeforeG: beforeBom.knownMassG,
    knownMassAfterG: afterBom.knownMassG,
    massDeltaG: Math.round((afterBom.knownMassG - beforeBom.knownMassG) * 100) / 100,
    costDeltaUsd: Math.round((afterBom.knownCostUsd - beforeBom.knownCostUsd) * 100) / 100,
    knownCostBeforeUsd: beforeBom.knownCostUsd,
    knownCostAfterUsd: afterBom.knownCostUsd,
    massIncompleteBefore: beforeBom.unknownMassCount > 0,
    massIncompleteAfter: afterBom.unknownMassCount > 0,
    costIncompleteBefore: beforeBom.unknownCostCount > 0,
    costIncompleteAfter: afterBom.unknownCostCount > 0,
    dimensionsBefore: beforeBom.dimensionsCm,
    dimensionsAfter: afterBom.dimensionsCm,
  };
}

/* -------------------------------------------------------------------------- */
/* Concise change summaries                                                   */
/* -------------------------------------------------------------------------- */

function formatCountList(items: DesignRevisionComparisonLine[]): string {
  return items.map((item) => `${item.quantity} × ${item.name}`).join(", ");
}

function formatMassDelta(delta: number): string {
  if (delta === 0) return "Known assembly mass is unchanged.";
  const amount = Math.abs(delta);
  const rounded = Math.round(amount * 10) / 10;
  return `Known assembly mass ${delta > 0 ? "increased" : "decreased"} by ${rounded} g.`;
}

function formatCostDelta(delta: number): string {
  if (delta === 0) return "Estimated component cost is unchanged.";
  return `Estimated component cost ${delta > 0 ? "increased" : "decreased"} by $${Math.abs(delta).toFixed(2)}.`;
}

export function describeDesignDiff(diff: StudioDesignDiff): {
  label: string;
  summary: string;
  sentences: string[];
} {
  const sentences: string[] = [];
  if (diff.added.length > 0) {
    sentences.push(`Added: ${formatCountList(groupInstances(diff.added))}.`);
  }
  if (diff.removed.length > 0) {
    sentences.push(`Removed: ${formatCountList(groupInstances(diff.removed))}.`);
  }
  if (diff.replaced.length > 0) {
    const grouped = new Map<string, { from: string; to: string; count: number }>();
    for (const item of diff.replaced) {
      const key = `${item.beforeName}->${item.afterName}`;
      const current = grouped.get(key);
      if (current) current.count += 1;
      else grouped.set(key, { from: item.beforeName, to: item.afterName, count: 1 });
    }
    for (const item of grouped.values()) {
      sentences.push(`Replaced ${item.count} × ${item.from} with ${item.to}.`);
    }
  }
  if (diff.configurationChangedInstanceIds.length > 0) {
    sentences.push(
      `Updated configuration for ${diff.configurationChangedInstanceIds.length} component${diff.configurationChangedInstanceIds.length === 1 ? "" : "s"}.`,
    );
  }
  if (diff.connectionsChanged) {
    const parts: string[] = [];
    if (diff.connectionsAdded.length > 0) parts.push(`${diff.connectionsAdded.length} added`);
    if (diff.connectionsRemoved.length > 0) parts.push(`${diff.connectionsRemoved.length} removed`);
    sentences.push(`Connections updated: ${parts.join(", ")}.`);
  }
  if (diff.impact.mass) {
    sentences.push(formatMassDelta(diff.massDeltaG));
    if (diff.afterBom.unknownMassCount > 0) {
      sentences.push(
        `Mass is incomplete: ${diff.afterBom.unknownMassCount} item${diff.afterBom.unknownMassCount === 1 ? "" : "s"} lack catalog mass.`,
      );
    }
  }
  if (diff.impact.cost) {
    sentences.push(formatCostDelta(diff.costDeltaUsd));
    if (diff.afterBom.unknownCostCount > 0) {
      sentences.push(
        `Cost is incomplete: ${diff.afterBom.unknownCostCount} item${diff.afterBom.unknownCostCount === 1 ? "" : "s"} lack catalog pricing.`,
      );
    }
  }
  if (diff.impact.compatibility) {
    sentences.push("Compatibility checks re-run.");
  }

  let label: string;
  if (diff.replaced.length > 0 && diff.added.length === 0 && diff.removed.length === 0) {
    const first = diff.replaced[0];
    label =
      diff.replaced.length === 1
        ? `Replaced ${first.beforeName} with ${first.afterName}`
        : `Replaced ${diff.replaced.length} components`;
  } else if (diff.added.length > 0 && diff.removed.length === 0 && diff.replaced.length === 0) {
    const grouped = groupInstances(diff.added);
    label = `Added ${grouped[0]?.quantity ?? 1} × ${grouped[0]?.name ?? "component"}`.slice(0, 120);
  } else if (diff.removed.length > 0 && diff.added.length === 0 && diff.replaced.length === 0) {
    const grouped = groupInstances(diff.removed);
    label = `Removed ${grouped[0]?.quantity ?? 1} × ${grouped[0]?.name ?? "component"}`.slice(0, 120);
  } else if (diff.connectionsChanged && !diff.inventoryChanged) {
    label = "Updated connections";
  } else if (diff.configurationChanged && !diff.inventoryChanged && !diff.connectionsChanged) {
    label = "Updated component configuration";
  } else if (diff.inventoryChanged) {
    label = "Design update";
  } else {
    label = "Design revision";
  }
  return { label, summary: sentences.join(" "), sentences };
}

function groupInstances(instances: StudioComponentInstance[]): DesignRevisionComparisonLine[] {
  const map = new Map<string, DesignRevisionComparisonLine>();
  for (const instance of instances) {
    const name = instanceDisplayName(instance);
    const key = instance.catalogComponentId;
    const line = map.get(key);
    if (line) line.quantity += 1;
    else {
      map.set(key, {
        catalogComponentId: instance.catalogComponentId,
        name,
        quantity: 1,
      });
    }
  }
  return Array.from(map.values());
}

export function buildChangeRecord(args: {
  id: string;
  projectId: string;
  at: string;
  designId: string;
  revision: number;
  diff: StudioDesignDiff;
  previous: StudioDesign | null;
  newBuildTaskIds: string[];
  reviewTaskIds: string[];
  reviewReasons: string[];
  revisionCreated: boolean;
  explicitRevision: boolean;
}): StudioDesignChangeRecord {
  const { diff } = args;
  const described = describeDesignDiff(diff);
  const sentences: string[] = [];
  const firstAdd = !args.previous && diff.added.length > 0 && diff.beforeBom.componentCount === 0;
  if (firstAdd) {
    sentences.push(`Added: ${formatCountList(groupInstances(diff.added))}.`);
  } else {
    sentences.push(described.summary);
  }
  if (args.newBuildTaskIds.length > 0) {
    sentences.push(
      `${args.newBuildTaskIds.length} build task${args.newBuildTaskIds.length === 1 ? "" : "s"} added.`,
    );
  }
  if (args.reviewTaskIds.length > 0) {
    sentences.push(
      `${args.reviewTaskIds.length} completed task${args.reviewTaskIds.length === 1 ? "" : "s"} need review.`,
    );
  }
  const summary =
    sentences.filter(Boolean).join(" ").trim() ||
    (args.explicitRevision ? "Saved a named design revision." : "Design updated.");
  const title =
    args.explicitRevision && !diff.inventoryChanged && !diff.connectionsChanged && !diff.configurationChanged
      ? "Revision saved"
      : "Design updated";
  const kind = diff.kind === "revision" && args.explicitRevision ? "revision" : diff.kind;
  return {
    id: args.id,
    projectId: args.projectId,
    at: args.at,
    designId: args.designId,
    revision: args.revision,
    kind,
    title,
    summary: summary.slice(0, 800),
    addedInstanceIds: diff.addedInstanceIds,
    removedInstanceIds: diff.removedInstanceIds,
    replacedInstanceIds: diff.replacedInstanceIds,
    movedInstanceIds: diff.movedInstanceIds,
    connectionChanges: {
      added: diff.connectionsAdded.length,
      removed: diff.connectionsRemoved.length,
    },
    massDeltaG: diff.impact.mass ? diff.massDeltaG : null,
    costDeltaUsd: diff.impact.cost ? diff.costDeltaUsd : null,
    addedCatalogComponentIds: Array.from(
      new Set(diff.added.map((item) => item.catalogComponentId)),
    ),
    removedCatalogComponentIds: Array.from(
      new Set(diff.removed.map((item) => item.catalogComponentId)),
    ),
    affectedSystems: diff.impact.categories,
    newBuildTaskIds: args.newBuildTaskIds,
    reviewTaskIds: args.reviewTaskIds,
    reviewReasons: args.reviewReasons,
    revisionCreated: args.revisionCreated,
  };
}

/** Safely load change summaries; invalid items are ignored. */
export function normalizeDesignChangeHistory(value: unknown): StudioDesignChangeRecord[] {
  if (!Array.isArray(value)) return [];
  const result: StudioDesignChangeRecord[] = [];
  const seen = new Set<string>();
  for (const item of value) {
    if (!item || typeof item !== "object") continue;
    const raw = item as Record<string, unknown>;
    if (typeof raw.id !== "string" || raw.id.trim().length === 0 || seen.has(raw.id)) continue;
    if (typeof raw.summary !== "string" || typeof raw.at !== "string") continue;
    const affected = Array.isArray(raw.affectedSystems)
      ? raw.affectedSystems.filter((category): category is StudioDesignImpactCategory =>
          [
            "inventory",
            "cost",
            "mass",
            "spatial",
            "connection",
            "compatibility",
            "build-plan",
          ].includes(category as string),
        )
      : [];
    const stringArray = (value: unknown): string[] =>
      Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === "string") : [];
    const kind = typeof raw.kind === "string" ? raw.kind : "mixed";
    if (
      ![
        "add",
        "remove",
        "replace",
        "move",
        "connection",
        "revision",
        "mixed",
      ].includes(kind)
    ) {
      continue;
    }
    seen.add(raw.id);
    result.push({
      id: raw.id,
      projectId: typeof raw.projectId === "string" ? raw.projectId : "",
      at: raw.at,
      designId: typeof raw.designId === "string" ? raw.designId : "",
      revision:
        typeof raw.revision === "number" && Number.isFinite(raw.revision)
          ? Math.max(1, Math.floor(raw.revision))
          : 1,
      kind: kind as StudioDesignChangeRecord["kind"],
      title: typeof raw.title === "string" ? raw.title.slice(0, 160) : "Design updated",
      summary: raw.summary.slice(0, 800),
      addedInstanceIds: stringArray(raw.addedInstanceIds),
      removedInstanceIds: stringArray(raw.removedInstanceIds),
      replacedInstanceIds: stringArray(raw.replacedInstanceIds),
      movedInstanceIds: stringArray(raw.movedInstanceIds),
      connectionChanges: {
        added:
          typeof (raw.connectionChanges as Record<string, unknown> | undefined)?.added === "number"
            ? ((raw.connectionChanges as Record<string, number>).added ?? 0)
            : 0,
        removed:
          typeof (raw.connectionChanges as Record<string, unknown> | undefined)?.removed === "number"
            ? ((raw.connectionChanges as Record<string, number>).removed ?? 0)
            : 0,
      },
      massDeltaG: typeof raw.massDeltaG === "number" && Number.isFinite(raw.massDeltaG) ? raw.massDeltaG : null,
      costDeltaUsd:
        typeof raw.costDeltaUsd === "number" && Number.isFinite(raw.costDeltaUsd) ? raw.costDeltaUsd : null,
      addedCatalogComponentIds: stringArray(raw.addedCatalogComponentIds),
      removedCatalogComponentIds: stringArray(raw.removedCatalogComponentIds),
      affectedSystems: affected,
      newBuildTaskIds: stringArray(raw.newBuildTaskIds),
      reviewTaskIds: stringArray(raw.reviewTaskIds),
      reviewReasons: stringArray(raw.reviewReasons),
      revisionCreated: raw.revisionCreated === true,
    });
  }
  return result;
}
