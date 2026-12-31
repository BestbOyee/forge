/**
 * Validated AI design proposals for FORGE Studio.
 *
 * Gemini returns a proposal draft. This module checks it against the real
 * catalog, normalizes it, computes a preview document without touching the
 * authoritative design, and applies approved operations as plain Studio
 * document changes.
 */

import type { EngineeringDiscipline } from "@/types/engineering";
import { ENGINEERING_DISCIPLINES } from "@/types/engineering";
import {
  STUDIO_CONNECTION_TYPES,
  type StudioComponentGroup,
  type StudioComponentInstance,
  type StudioConnection,
  type StudioConnectionType,
  type StudioVector3,
} from "@/types/studio";
import type {
  StudioAiDesignContext,
  StudioAiOperationDraft,
  StudioAiOperationType,
  StudioAiProposalDraft,
  StudioAiProposalDraftComponent,
  StudioDesignProposal,
  StudioProposalOperation,
} from "@/types/studio-ai";
import { STUDIO_AI_OPERATION_TYPES } from "@/types/studio-ai";
import {
  deleteComponentFromDocument,
  replaceCatalogInDocument,
  updateInstanceConfigurationInDocument,
  updateInstanceInDocument,
} from "@/lib/studio/design";
import type { StudioDocument } from "@/lib/studio/design";
import {
  addConnectionToDocument,
  getConnectionPointsForInstance,
  removeConnectionFromDocument,
  validateStudioConnection,
} from "@/lib/studio/connections";
import { describeStudioGeometry } from "@/lib/studio/geometry";
import { getStudioCatalogComponent } from "@/lib/studio/library";
import { documentFromStudioAiContext } from "@/lib/studio/ai-context";
import { createId } from "@/lib/utils/id";

export const STUDIO_PROPOSAL_LIMITS = {
  components: 60,
  operations: 40,
  groups: 20,
  connections: 80,
  coordinateCm: 10_000,
  scaleMin: 0.1,
  scaleMax: 50,
  configurationKeys: 20,
  configurationStringLength: 500,
} as const;

export class StudioProposalError extends Error {
  readonly issues: string[];

  constructor(issues: string[]) {
    const list = issues.length > 0 ? issues : ["The AI proposal is not valid."];
    super(list.join(" "));
    this.name = "StudioProposalError";
    this.issues = list;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function finiteVector(value: unknown): StudioVector3 | null {
  if (!isRecord(value)) return null;
  const x = value.x;
  const y = value.y;
  const z = value.z;
  if (
    typeof x !== "number" ||
    typeof y !== "number" ||
    typeof z !== "number" ||
    !Number.isFinite(x) ||
    !Number.isFinite(y) ||
    !Number.isFinite(z)
  ) {
    return null;
  }
  return { x, y, z };
}

function positionIsValid(vector: StudioVector3 | null): vector is StudioVector3 {
  if (!vector) return false;
  const limit = STUDIO_PROPOSAL_LIMITS.coordinateCm;
  return (
    Math.abs(vector.x) <= limit && Math.abs(vector.y) <= limit && Math.abs(vector.z) <= limit
  );
}

function zeroVector(): StudioVector3 {
  return { x: 0, y: 0, z: 0 };
}

function coerceConfigValue(value: string): string | number | boolean {
  const trimmed = value.trim();
  if (/^-?\d+(?:\.\d+)?$/.test(trimmed)) {
    const numeric = Number(trimmed);
    if (Number.isFinite(numeric)) return numeric;
  }
  if (trimmed.toLowerCase() === "true") return true;
  if (trimmed.toLowerCase() === "false") return false;
  return value.slice(0, STUDIO_PROPOSAL_LIMITS.configurationStringLength);
}

function sanitizeConfiguration(
  value: unknown,
  issues: string[],
  label: string,
): Record<string, string | number | boolean> | null {
  if (value == null) return null;
  const result: Record<string, string | number | boolean> = {};
  let count = 0;
  if (Array.isArray(value)) {
    for (const entry of value) {
      if (count >= STUDIO_PROPOSAL_LIMITS.configurationKeys) break;
      if (!isRecord(entry)) continue;
      const key = typeof entry.key === "string" ? entry.key.trim().slice(0, 80) : "";
      if (!key) continue;
      if (typeof entry.value === "string") {
        result[key] = coerceConfigValue(entry.value);
        count += 1;
      } else if (typeof entry.value === "number" && Number.isFinite(entry.value)) {
        result[key] = entry.value;
        count += 1;
      } else if (typeof entry.value === "boolean") {
        result[key] = entry.value;
        count += 1;
      }
    }
    return count > 0 ? result : null;
  }
  if (!isRecord(value)) {
    issues.push(`${label}: configuration must be an object or a list of key/value entries.`);
    return null;
  }
  for (const [rawKey, entry] of Object.entries(value)) {
    if (count >= STUDIO_PROPOSAL_LIMITS.configurationKeys) break;
    const key = rawKey.trim().slice(0, 80);
    if (!key) continue;
    if (typeof entry === "string") {
      result[key] = entry.slice(0, STUDIO_PROPOSAL_LIMITS.configurationStringLength);
      count += 1;
    } else if (typeof entry === "boolean") {
      result[key] = entry;
      count += 1;
    } else if (typeof entry === "number" && Number.isFinite(entry)) {
      result[key] = entry;
      count += 1;
    }
  }
  return count > 0 ? result : null;
}

function sanitizeInstanceId(raw: unknown, fallback: string): string {
  const text = typeof raw === "string" ? raw.trim() : "";
  if (!text) return fallback;
  return text.replace(/[^A-Za-z0-9._-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80) || fallback;
}

function uniqueInstanceId(base: string, used: Set<string>): string {
  let candidate = base;
  let suffix = 2;
  while (used.has(candidate)) {
    candidate = `${base.slice(0, 72)}-${suffix}`;
    suffix += 1;
  }
  used.add(candidate);
  return candidate;
}

function sanitizeConnectionType(value: unknown): StudioConnectionType | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return (STUDIO_CONNECTION_TYPES as readonly string[]).includes(trimmed)
    ? (trimmed as StudioConnectionType)
    : null;
}

function slugId(value: string, prefix: string, index: number, used: Set<string>): string {
  const base =
    value
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 40) || `${prefix}-${index + 1}`;
  return uniqueInstanceId(base, used);
}

function cloneDocument(document: StudioDocument): StudioDocument {
  return {
    name: document.name,
    ...(document.description ? { description: document.description } : {}),
    components: document.components.map((component) => ({
      ...component,
      position: { ...component.position },
      rotation: { ...component.rotation },
      ...(component.configuration ? { configuration: { ...component.configuration } } : {}),
    })),
    connections: document.connections.map((connection) => ({ ...connection })),
    ...(document.groups
      ? { groups: document.groups.map((group) => ({ ...group, instanceIds: [...group.instanceIds] })) }
      : {}),
  };
}

interface ResolvedConnection {
  ok: boolean;
  connection?: StudioConnection;
  error?: string;
}

/**
 * Find and validate a real connection point pair between two instances.
 * Uses the existing Studio connection validation; incompatible pairs are
 * never proposed.
 */
export function resolveProposalConnection(
  document: StudioDocument,
  input: {
    sourceInstanceId: string;
    targetInstanceId: string;
    connectionType?: StudioConnectionType | null;
    sourcePointId?: string | null;
    targetPointId?: string | null;
    explicitId?: string;
  },
): ResolvedConnection {
  const sourceInstance = document.components.find((item) => item.id === input.sourceInstanceId);
  const targetInstance = document.components.find((item) => item.id === input.targetInstanceId);
  if (!sourceInstance || !targetInstance) {
    return { ok: false, error: "The connection refers to a component that is not in the assembly." };
  }
  if (sourceInstance.id === targetInstance.id) {
    return { ok: false, error: "A component cannot be connected to itself." };
  }
  const sourcePoints = getConnectionPointsForInstance(sourceInstance);
  const targetPoints = getConnectionPointsForInstance(targetInstance);
  if (sourcePoints.length === 0 || targetPoints.length === 0) {
    return { ok: false, error: "The selected components do not expose a supported connection point." };
  }

  interface Candidate {
    sourcePointId: string;
    targetPointId: string;
    score: number;
  }
  const candidates: Candidate[] = [];
  const requestedType = input.connectionType ?? null;

  if (input.sourcePointId && input.targetPointId) {
    const sourcePoint = sourcePoints.find((point) => point.id === input.sourcePointId);
    const targetPoint = targetPoints.find((point) => point.id === input.targetPointId);
    if (!sourcePoint || !targetPoint) {
      return { ok: false, error: "The requested connection point does not exist on these components." };
    }
    candidates.push({ sourcePointId: sourcePoint.id, targetPointId: targetPoint.id, score: 10 });
  } else {
    for (const sourcePoint of sourcePoints) {
      for (const targetPoint of targetPoints) {
        const validation = validateStudioConnection({
          sourceInstance,
          targetInstance,
          sourcePoint,
          targetPoint,
          existingConnections: document.connections,
        });
        if (validation.status === "incompatible") continue;
        let score = validation.status === "compatible" ? 6 : 3;
        if (requestedType && sourcePoint.type === requestedType) score += 8;
        else if (requestedType && targetPoint.type === requestedType) score -= 2;
        candidates.push({
          sourcePointId: sourcePoint.id,
          targetPointId: targetPoint.id,
          score,
        });
      }
    }
    // Try the requested direction first; fall back to the reverse only when
    // the requested connection type exists on the other component.
    candidates.sort((a, b) => b.score - a.score);
  }

  if (candidates.length === 0) {
    return {
      ok: false,
      error: `No compatible ${requestedType ?? "connection"} point pair exists between these components.`,
    };
  }

  let lastError = "The connection is not supported by these components.";
  for (const candidate of candidates.slice(0, 12)) {
    const sourcePoint = sourcePoints.find((point) => point.id === candidate.sourcePointId);
    const targetPoint = targetPoints.find((point) => point.id === candidate.targetPointId);
    if (requestedType && sourcePoint && targetPoint) {
      const matchesDirection = sourcePoint.type === requestedType;
      const matchesReverse = targetPoint.type === requestedType;
      if (!matchesDirection && !matchesReverse) continue;
    }
    const result = addConnectionToDocument(document, {
      sourceInstanceId: sourceInstance.id,
      sourcePointId: candidate.sourcePointId,
      targetInstanceId: targetInstance.id,
      targetPointId: candidate.targetPointId,
      ...(input.explicitId ? { explicitId: input.explicitId } : {}),
    });
    if (result.ok && result.connection) {
      return { ok: true, connection: result.connection };
    }
    lastError = result.error ?? lastError;
  }
  return { ok: false, error: lastError };
}

function buildComponentInstance(
  draft: StudioAiProposalDraftComponent,
  index: number,
  usedIds: Set<string>,
  issues: string[],
  label: string,
): StudioComponentInstance | null {
  const catalogComponentId =
    typeof draft.catalogComponentId === "string" ? draft.catalogComponentId.trim() : "";
  if (!catalogComponentId) {
    issues.push(`${label}: missing catalog component id.`);
    return null;
  }
  const catalog = getStudioCatalogComponent(catalogComponentId);
  if (!catalog) {
    issues.push(`Unknown catalog component id “${catalogComponentId}”. Every component must use an existing catalog entry.`);
    return null;
  }
  const position = finiteVector(draft.position);
  if (!positionIsValid(position)) {
    issues.push(`${label}: position must be finite and within ±${STUDIO_PROPOSAL_LIMITS.coordinateCm} cm on each axis.`);
    return null;
  }
  const rotation = draft.rotation == null ? zeroVector() : finiteVector(draft.rotation);
  if (!rotation || !Number.isFinite(rotation.x + rotation.y + rotation.z)) {
    issues.push(`${label}: rotation must be finite numbers in degrees.`);
    return null;
  }
  const rawScale = draft.scale == null ? 1 : draft.scale;
  if (
    typeof rawScale !== "number" ||
    !Number.isFinite(rawScale) ||
    rawScale < STUDIO_PROPOSAL_LIMITS.scaleMin ||
    rawScale > STUDIO_PROPOSAL_LIMITS.scaleMax
  ) {
    issues.push(
      `${label}: scale must be between ${STUDIO_PROPOSAL_LIMITS.scaleMin} and ${STUDIO_PROPOSAL_LIMITS.scaleMax}.`,
    );
    return null;
  }
  const configuration = sanitizeConfiguration(draft.configuration, issues, label);
  const baseId = sanitizeInstanceId(draft.instanceId, `ai-part-${index + 1}`);
  const instanceId = uniqueInstanceId(baseId, usedIds);
  return {
    id: instanceId,
    catalogComponentId,
    position,
    rotation,
    scale: rawScale,
    ...(configuration ? { configuration } : {}),
    modelReference: describeStudioGeometry(catalog).modelReference,
  };
}

/* -------------------------------------------------------------------------- */
/* Normalization of the Gemini draft                                          */
/* -------------------------------------------------------------------------- */

export interface NormalizeProposalOptions {
  context: StudioAiDesignContext;
  proposalId?: string;
  now?: string;
}

function emptyProposal(
  context: StudioAiDesignContext,
  options: NormalizeProposalOptions,
  mode: StudioDesignProposal["mode"],
): StudioDesignProposal {
  return {
    id: options.proposalId ?? createId("proposal"),
    projectId: context.design.projectId,
    baseDesignId: context.design.designId,
    baseRevision: context.design.revision,
    mode,
    title: "",
    description: "",
    rationale: "",
    discipline: context.design.discipline,
    assumptions: [],
    unresolvedRequirements: [],
    warnings: [],
    components: [],
    connections: [],
    groups: [],
    operations: [],
    createdAt: options.now ?? new Date().toISOString(),
  };
}

function stringList(value: unknown, maxItems: number, maxLength: number): string[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const entry of value) {
    if (typeof entry !== "string") continue;
    const text = entry.trim().replace(/\s+/g, " ");
    if (!text) continue;
    const key = text.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(text.slice(0, maxLength));
    if (result.length >= maxItems) break;
  }
  return result;
}

/** Validate and normalize a Gemini proposal draft against the real catalog. */
export function normalizeStudioProposal(
  draft: StudioAiProposalDraft,
  options: NormalizeProposalOptions,
): StudioDesignProposal {
  const issues: string[] = [];
  const { context } = options;
  const mode = draft.mode === "replace" || draft.mode === "modify" ? draft.mode : null;
  if (!mode) {
    throw new StudioProposalError(["Proposal mode must be either “replace” or “modify”."]);
  }
  const proposal = emptyProposal(context, options, mode);
  proposal.title = (draft.title ?? "").trim().slice(0, 120) || "AI design proposal";
  proposal.description = (draft.description ?? "").trim().slice(0, 1200);
  proposal.rationale = (draft.rationale ?? "").trim().slice(0, 2000);
  proposal.discipline = (ENGINEERING_DISCIPLINES as readonly string[]).includes(draft.discipline)
    ? (draft.discipline as EngineeringDiscipline)
    : context.design.discipline;
  proposal.assumptions = stringList(draft.assumptions, 12, 500);
  proposal.unresolvedRequirements = stringList(draft.unresolvedRequirements, 12, 500);
  proposal.warnings = stringList(draft.warnings, 12, 500);

  if (mode === "replace") {
    const rawComponents = Array.isArray(draft.components) ? draft.components : [];
    if (rawComponents.length === 0) {
      throw new StudioProposalError([
        "A replacement design proposal must include at least one catalog component.",
      ]);
    }
    if (rawComponents.length > STUDIO_PROPOSAL_LIMITS.components) {
      throw new StudioProposalError([
        `A proposal can include at most ${STUDIO_PROPOSAL_LIMITS.components} components.`,
      ]);
    }
    const usedIds = new Set<string>();
    const normalizedComponents: Array<{
      instanceId: string;
      catalogComponentId: string;
      position: StudioVector3;
      rotation: StudioVector3;
      scale: number;
      configuration: Record<string, string | number | boolean> | null;
    }> = [];
    for (let index = 0; index < rawComponents.length; index += 1) {
      const raw = rawComponents[index];
      if (!isRecord(raw)) {
        issues.push(`Component ${index + 1}: expected an object.`);
        continue;
      }
      const label = `Component ${index + 1}`;
      const normalizedId = sanitizeInstanceId(raw.instanceId, `ai-part-${index + 1}`);
      const instance = buildComponentInstance(
        {
          instanceId: normalizedId,
          catalogComponentId: raw.catalogComponentId,
          position: raw.position as StudioVector3,
          rotation: (raw.rotation as StudioVector3) ?? zeroVector(),
          scale: (raw.scale as number) ?? 1,
          configuration: raw.configuration ?? null,
        },
        index,
        usedIds,
        issues,
        label,
      );
      if (instance) {
        normalizedComponents.push({
          instanceId: instance.id,
          catalogComponentId: instance.catalogComponentId,
          position: instance.position,
          rotation: instance.rotation,
          scale: instance.scale,
          configuration: instance.configuration ?? null,
        });
      }
    }
    if (issues.length > 0) throw new StudioProposalError(issues);

    // Build the working document and resolve proposed connections.
    let working: StudioDocument = {
      name: proposal.title,
      components: normalizedComponents.map((component, index) => ({
        id: component.instanceId,
        catalogComponentId: component.catalogComponentId,
        position: { ...component.position },
        rotation: { ...component.rotation },
        scale: component.scale,
        ...(component.configuration ? { configuration: { ...component.configuration } } : {}),
        modelReference: `ai-${index + 1}`,
      })),
      connections: [],
      groups: [],
    };
    const rawConnections = Array.isArray(draft.connections) ? draft.connections : [];
    for (const raw of rawConnections.slice(0, STUDIO_PROPOSAL_LIMITS.connections)) {
      if (!isRecord(raw)) continue;
      const type = raw.connectionType == null ? null : sanitizeConnectionType(raw.connectionType);
      if (raw.connectionType != null && !type) {
        proposal.warnings.push(
          `Skipped connection with unsupported type “${String(raw.connectionType)}”.`,
        );
        continue;
      }
      if (typeof raw.sourceInstanceId !== "string" || typeof raw.targetInstanceId !== "string") {
        continue;
      }
      const resolved = resolveProposalConnection(working, {
        sourceInstanceId: raw.sourceInstanceId,
        targetInstanceId: raw.targetInstanceId,
        connectionType: type,
        sourcePointId: typeof raw.sourcePointId === "string" ? raw.sourcePointId : null,
        targetPointId: typeof raw.targetPointId === "string" ? raw.targetPointId : null,
      });
      if (resolved.ok && resolved.connection) {
        working = {
          ...working,
          connections: [...working.connections, resolved.connection],
        };
      } else {
        proposal.warnings.push(
          `Skipped connection ${raw.sourceInstanceId} → ${raw.targetInstanceId}: ${
            resolved.error ?? "not supported"
          }`,
        );
      }
    }
    // Re-read official model references and normalized components.
    const finalComponents: StudioDesignProposal["components"] = working.components.map(
      (instance) => ({
        ...instance,
        modelReference: describeStudioGeometry(
          getStudioCatalogComponent(instance.catalogComponentId),
        ).modelReference,
      }),
    );
    const groups: StudioComponentGroup[] = [];
    const groupIds = new Set<string>();
    for (const raw of (Array.isArray(draft.groups) ? draft.groups : []).slice(
      0,
      STUDIO_PROPOSAL_LIMITS.groups,
    )) {
      if (!isRecord(raw)) continue;
      const name =
        typeof raw.name === "string" && raw.name.trim()
          ? raw.name.trim().slice(0, 120)
          : `Assembly group ${groups.length + 1}`;
      const instanceIds = Array.isArray(raw.instanceIds)
        ? Array.from(
            new Set(
              raw.instanceIds.filter(
                (id): id is string =>
                  typeof id === "string" && working.components.some((item) => item.id === id),
              ),
            ),
          )
        : [];
      if (instanceIds.length === 0) continue;
      const groupId = slugId(
        typeof raw.groupId === "string" ? raw.groupId : name,
        "group",
        groups.length,
        groupIds,
      );
      groups.push({ id: groupId, name, instanceIds });
    }
    proposal.components = finalComponents;
    proposal.connections = working.connections;
    proposal.groups = groups;
    return proposal;
  }

  /* ------------------------------- modify mode ------------------------------ */
  let working = cloneDocument(documentFromStudioAiContext(context));
  const rawOperations = Array.isArray(draft.operations) ? draft.operations : [];
  if (rawOperations.length === 0) {
    throw new StudioProposalError([
      "A modification proposal must include at least one operation.",
    ]);
  }
  if (rawOperations.length > STUDIO_PROPOSAL_LIMITS.operations) {
    throw new StudioProposalError([
      `A proposal can include at most ${STUDIO_PROPOSAL_LIMITS.operations} operations.`,
    ]);
  }
  const operations: StudioProposalOperation[] = [];
  const usedGroupIds = new Set<string>(
    (working.groups ?? []).map((group) => group.id),
  );
  for (let index = 0; index < rawOperations.length; index += 1) {
    const raw = rawOperations[index];
    if (!isRecord(raw) || typeof raw.type !== "string") {
      issues.push(`Operation ${index + 1}: expected a type.`);
      continue;
    }
    if (!(STUDIO_AI_OPERATION_TYPES as readonly string[]).includes(raw.type)) {
      issues.push(`Operation ${index + 1}: unsupported operation type “${raw.type}”.`);
      continue;
    }
    const draftOp = raw as unknown as StudioAiOperationDraft;
    const opId = `op-${index + 1}`;
    const normalized = normalizeOperation(
      draftOp,
      { working, index, opId, usedGroupIds },
      issues,
    );
    if (normalized) {
      const applied = applySingleOperation(working, normalized, { strict: false });
      if (!applied.ok) {
        issues.push(`Operation ${index + 1} (${normalized.type}): ${applied.error ?? "not valid"}.`);
        continue;
      }
      working = applied.document;
      operations.push(normalized);
    }
  }
  if (issues.length > 0) throw new StudioProposalError(issues);
  proposal.operations = operations;
  return proposal;
}

function normalizeOperation(
  raw: StudioAiOperationDraft,
  args: {
    working: StudioDocument;
    index: number;
    opId: string;
    usedGroupIds: Set<string>;
  },
  issues: string[],
): StudioProposalOperation | null {
  const { working, index, opId, usedGroupIds } = args;
  const type = raw.type as StudioAiOperationType;
  const summary =
    typeof raw.summary === "string" && raw.summary.trim()
      ? raw.summary.trim().slice(0, 240)
      : type.replace(/-/g, " ");
  const instanceId = typeof raw.instanceId === "string" ? raw.instanceId.trim() : "";
  const instanceExists = (id: string) => working.components.some((item) => item.id === id);

  switch (type) {
    case "add-component": {
      const usedIds = new Set(working.components.map((item) => item.id));
      const instance = buildComponentInstance(
        {
          instanceId: sanitizeInstanceId(raw.instanceId, `ai-part-${index + 1}`),
          catalogComponentId: raw.catalogComponentId ?? "",
          position: (raw.position as StudioVector3) ?? zeroVector(),
          rotation: (raw.rotation as StudioVector3) ?? zeroVector(),
          scale: (raw.scale as number) ?? 1,
          configuration: raw.configuration ?? null,
        },
        index,
        usedIds,
        issues,
        `Operation ${index + 1}`,
      );
      if (!instance) return null;
      return {
        id: opId,
        type,
        summary,
        component: instance,
      };
    }
    case "remove-component": {
      if (!instanceId || !instanceExists(instanceId)) {
        issues.push(`Operation ${index + 1}: remove-component refers to unknown instance “${instanceId}”.`);
        return null;
      }
      return { id: opId, type, summary, instanceId };
    }
    case "replace-component": {
      if (!instanceId || !instanceExists(instanceId)) {
        issues.push(`Operation ${index + 1}: replace-component refers to unknown instance “${instanceId}”.`);
        return null;
      }
      const catalogId = typeof raw.catalogComponentId === "string" ? raw.catalogComponentId.trim() : "";
      if (!catalogId || !getStudioCatalogComponent(catalogId)) {
        issues.push(`Operation ${index + 1}: unknown catalog component id “${catalogId}”.`);
        return null;
      }
      return { id: opId, type, summary, instanceId, catalogComponentId: catalogId };
    }
    case "move-component": {
      if (!instanceId || !instanceExists(instanceId)) {
        issues.push(`Operation ${index + 1}: move-component refers to unknown instance “${instanceId}”.`);
        return null;
      }
      const position = finiteVector(raw.position);
      if (!positionIsValid(position)) {
        issues.push(`Operation ${index + 1}: move-component position is invalid.`);
        return null;
      }
      const rotation = raw.rotation == null ? null : finiteVector(raw.rotation);
      if (raw.rotation != null && !rotation) {
        issues.push(`Operation ${index + 1}: move-component rotation is invalid.`);
        return null;
      }
      return { id: opId, type, summary, instanceId, position, rotation };
    }
    case "rotate-component": {
      if (!instanceId || !instanceExists(instanceId)) {
        issues.push(`Operation ${index + 1}: rotate-component refers to unknown instance “${instanceId}”.`);
        return null;
      }
      const rotation = finiteVector(raw.rotation);
      if (!rotation) {
        issues.push(`Operation ${index + 1}: rotate-component rotation is invalid.`);
        return null;
      }
      return { id: opId, type, summary, instanceId, rotation };
    }
    case "modify-properties": {
      if (!instanceId || !instanceExists(instanceId)) {
        issues.push(`Operation ${index + 1}: modify-properties refers to unknown instance “${instanceId}”.`);
        return null;
      }
      const configuration = sanitizeConfiguration(raw.configuration, issues, `Operation ${index + 1}`);
      const scale = raw.scale == null ? null : raw.scale;
      if (scale != null) {
        if (
          typeof scale !== "number" ||
          !Number.isFinite(scale) ||
          scale < STUDIO_PROPOSAL_LIMITS.scaleMin ||
          scale > STUDIO_PROPOSAL_LIMITS.scaleMax
        ) {
          issues.push(`Operation ${index + 1}: scale is outside the supported range.`);
          return null;
        }
      }
      if (!configuration && scale == null) {
        issues.push(`Operation ${index + 1}: modify-properties has no values to change.`);
        return null;
      }
      return { id: opId, type, summary, instanceId, configuration, scale };
    }
    case "create-connection": {
      const sourceInstanceId =
        typeof raw.sourceInstanceId === "string" ? raw.sourceInstanceId.trim() : "";
      const targetInstanceId =
        typeof raw.targetInstanceId === "string" ? raw.targetInstanceId.trim() : "";
      if (!sourceInstanceId || !targetInstanceId) {
        issues.push(`Operation ${index + 1}: create-connection needs source and target instances.`);
        return null;
      }
      if (!instanceExists(sourceInstanceId) || !instanceExists(targetInstanceId)) {
        issues.push(
          `Operation ${index + 1}: create-connection refers to an unknown component instance.`,
        );
        return null;
      }
      const connectionType =
        raw.connectionType == null ? null : sanitizeConnectionType(raw.connectionType);
      if (raw.connectionType != null && !connectionType) {
        issues.push(`Operation ${index + 1}: unsupported connection type “${String(raw.connectionType)}”.`);
        return null;
      }
      if (!connectionType) {
        issues.push(`Operation ${index + 1}: create-connection needs a supported connection type.`);
        return null;
      }
      return {
        id: opId,
        type,
        summary,
        sourceInstanceId,
        targetInstanceId,
        connectionType,
        sourcePointId: typeof raw.sourcePointId === "string" ? raw.sourcePointId : null,
        targetPointId: typeof raw.targetPointId === "string" ? raw.targetPointId : null,
      };
    }
    case "remove-connection": {
      const connectionId = typeof raw.connectionId === "string" ? raw.connectionId.trim() : "";
      if (!connectionId || !working.connections.some((item) => item.id === connectionId)) {
        issues.push(`Operation ${index + 1}: remove-connection refers to unknown connection “${connectionId}”.`);
        return null;
      }
      return { id: opId, type, summary, connectionId };
    }
    case "group-components": {
      const instanceIds = Array.isArray(raw.instanceIds)
        ? Array.from(
            new Set(
              raw.instanceIds.filter(
                (id): id is string => typeof id === "string" && instanceExists(id),
              ),
            ),
          )
        : [];
      if (instanceIds.length === 0) {
        issues.push(`Operation ${index + 1}: group-components needs at least one existing instance.`);
        return null;
      }
      const name =
        typeof raw.groupName === "string" && raw.groupName.trim()
          ? raw.groupName.trim().slice(0, 120)
          : `Assembly group ${index + 1}`;
      const groupId = slugId(
        typeof raw.groupId === "string" && raw.groupId.trim() ? raw.groupId : name,
        "group",
        index,
        usedGroupIds,
      );
      return { id: opId, type, summary, groupId, groupName: name, instanceIds };
    }
    case "ungroup-components": {
      const rawId = typeof raw.groupId === "string" ? raw.groupId.trim() : "";
      const rawName = typeof raw.groupName === "string" ? raw.groupName.trim() : "";
      const groups = working.groups ?? [];
      const match =
        groups.find((group) => rawId && group.id === rawId) ??
        (rawName ? groups.find((group) => group.name.toLowerCase() === rawName.toLowerCase()) : undefined);
      if (!match) {
        issues.push(`Operation ${index + 1}: ungroup-components refers to an unknown group.`);
        return null;
      }
      return { id: opId, type, summary, groupId: match.id };
    }
    default:
      issues.push(`Operation ${index + 1}: unsupported operation type “${type}”.`);
      return null;
  }
}

/* -------------------------------------------------------------------------- */
/* Applying operations                                                        */
/* -------------------------------------------------------------------------- */

interface OperationApplyResult {
  ok: boolean;
  document: StudioDocument;
  error?: string;
}

function applySingleOperation(
  input: StudioDocument,
  operation: StudioProposalOperation,
  options: { strict: boolean; now?: string },
): OperationApplyResult {
  const document = input;
  switch (operation.type) {
    case "add-component": {
      if (document.components.some((item) => item.id === operation.component.id)) {
        return { ok: false, document, error: `Instance id “${operation.component.id}” already exists.` };
      }
      if (!getStudioCatalogComponent(operation.component.catalogComponentId)) {
        return {
          ok: false,
          document,
          error: `Catalog component “${operation.component.catalogComponentId}” does not exist.`,
        };
      }
      return {
        ok: true,
        document: {
          ...document,
          components: [
            ...document.components,
            {
              ...operation.component,
              position: { ...operation.component.position },
              rotation: { ...operation.component.rotation },
              ...(operation.component.configuration
                ? { configuration: { ...operation.component.configuration } }
                : {}),
            },
          ],
        },
      };
    }
    case "remove-component": {
      const next = deleteComponentFromDocument(document, operation.instanceId);
      if (!next) {
        return { ok: false, document, error: `Instance “${operation.instanceId}” was not found.` };
      }
      const remaining = new Set(next.components.map((item) => item.id));
      return {
        ok: true,
        document: {
          ...next,
          ...(next.groups
            ? {
                groups: next.groups
                  .map((group) => ({
                    ...group,
                    instanceIds: group.instanceIds.filter((id) => remaining.has(id)),
                  }))
                  .filter((group) => group.instanceIds.length > 0),
              }
            : {}),
        },
      };
    }
    case "replace-component": {
      const current = document.components.find((item) => item.id === operation.instanceId);
      if (!current) {
        return { ok: false, document, error: `Instance “${operation.instanceId}” was not found.` };
      }
      const next = replaceCatalogInDocument(
        document,
        operation.instanceId,
        operation.catalogComponentId,
      );
      if (!next) {
        if (current.catalogComponentId === operation.catalogComponentId) {
          return { ok: false, document, error: "The component already uses that catalog part." };
        }
        return { ok: false, document, error: "The replacement catalog part is not available." };
      }
      return { ok: true, document: next };
    }
    case "move-component": {
      const next = updateInstanceInDocument(document, operation.instanceId, {
        position: operation.position,
        ...(operation.rotation ? { rotation: operation.rotation } : {}),
      });
      if (!next) {
        return { ok: false, document, error: `Instance “${operation.instanceId}” could not be moved.` };
      }
      return { ok: true, document: next };
    }
    case "rotate-component": {
      const next = updateInstanceInDocument(document, operation.instanceId, {
        rotation: operation.rotation,
      });
      if (!next) {
        return { ok: false, document, error: `Instance “${operation.instanceId}” could not be rotated.` };
      }
      return { ok: true, document: next };
    }
    case "modify-properties": {
      let next: StudioDocument | null = document;
      if (operation.configuration) {
        for (const [key, value] of Object.entries(operation.configuration)) {
          const updated = updateInstanceConfigurationInDocument(
            next,
            operation.instanceId,
            key,
            value,
          );
          if (!updated) {
            return {
              ok: false,
              document,
              error: `Property “${key}” could not be set on “${operation.instanceId}”.`,
            };
          }
          next = updated;
        }
      }
      if (operation.scale != null) {
        next = updateInstanceInDocument(next, operation.instanceId, { scale: operation.scale });
      }
      if (!next) {
        return { ok: false, document, error: `Instance “${operation.instanceId}” was not found.` };
      }
      return { ok: true, document: next };
    }
    case "create-connection": {
      const resolved = resolveProposalConnection(document, {
        sourceInstanceId: operation.sourceInstanceId,
        targetInstanceId: operation.targetInstanceId,
        connectionType: operation.connectionType,
        sourcePointId: operation.sourcePointId,
        targetPointId: operation.targetPointId,
        ...(options.strict ? {} : { explicitId: `ai-preview-${operation.id}-${createId("c")}` }),
      });
      if (!resolved.ok || !resolved.connection) {
        return {
          ok: false,
          document,
          error: resolved.error ?? "The connection is not supported by these components.",
        };
      }
      return {
        ok: true,
        document: { ...document, connections: [...document.connections, resolved.connection] },
      };
    }
    case "remove-connection": {
      const next = removeConnectionFromDocument(document, operation.connectionId);
      if (!next) {
        return { ok: false, document, error: `Connection “${operation.connectionId}” was not found.` };
      }
      return { ok: true, document: next };
    }
    case "group-components": {
      const existing = document.groups ?? [];
      const filtered = operation.instanceIds.filter((id) =>
        document.components.some((component) => component.id === id),
      );
      if (filtered.length === 0) {
        return { ok: false, document, error: "No existing components match this group." };
      }
      const groups = existing.some((group) => group.id === operation.groupId)
        ? existing.map((group) =>
            group.id === operation.groupId
              ? { ...group, name: operation.groupName, instanceIds: filtered }
              : group,
          )
        : [...existing, { id: operation.groupId, name: operation.groupName, instanceIds: filtered }];
      return { ok: true, document: { ...document, groups } };
    }
    case "ungroup-components": {
      const existing = document.groups ?? [];
      if (!existing.some((group) => group.id === operation.groupId)) {
        return { ok: false, document, error: `Group “${operation.groupId}” was not found.` };
      }
      const groups = existing.filter((group) => group.id !== operation.groupId);
      const next: StudioDocument = { ...document };
      if (groups.length > 0) next.groups = groups;
      else delete next.groups;
      return { ok: true, document: next };
    }
    default:
      return { ok: false, document, error: "Unsupported operation." };
  }
}

export interface ApplyOperationsResult {
  document: StudioDocument;
  appliedOperationIds: string[];
  skippedOperationIds: string[];
  errors: string[];
}

/** Apply a list of operations in order. Strict mode aborts on the first failure. */
export function applyProposalOperations(
  baseDocument: StudioDocument,
  operations: ReadonlyArray<StudioProposalOperation>,
  options: { selectedOperationIds?: ReadonlyArray<string>; strict?: boolean; now?: string } = {},
): ApplyOperationsResult {
  const selected =
    options.selectedOperationIds != null ? new Set(options.selectedOperationIds) : null;
  const strict = options.strict !== false;
  let document = cloneDocument(baseDocument);
  const appliedOperationIds: string[] = [];
  const skippedOperationIds: string[] = [];
  const errors: string[] = [];

  for (const operation of operations) {
    if (selected && !selected.has(operation.id)) {
      skippedOperationIds.push(operation.id);
      continue;
    }
    const result = applySingleOperation(document, operation, { strict, now: options.now });
    if (!result.ok) {
      errors.push(`${operation.id}: ${result.error ?? "could not be applied"}`);
      skippedOperationIds.push(operation.id);
      if (strict) {
        return { document: cloneDocument(baseDocument), appliedOperationIds: [], skippedOperationIds: [], errors };
      }
      continue;
    }
    document = result.document;
    appliedOperationIds.push(operation.id);
  }
  return { document, appliedOperationIds, skippedOperationIds, errors };
}

/* -------------------------------------------------------------------------- */
/* Preview and application                                                    */
/* -------------------------------------------------------------------------- */

export interface ProposalPreviewOptions {
  now?: string;
}

/** Compute a read-only preview document. Never mutates the base document. */
export function buildProposalPreview(
  proposal: StudioDesignProposal,
  baseDocument: StudioDocument,
  options: ProposalPreviewOptions = {},
): import("@/types/studio-ai").StudioAiProposalPreview {
  if (proposal.mode === "replace") {
    const components = proposal.components.map((component) => ({
      ...component,
      position: { ...component.position },
      rotation: { ...component.rotation },
      ...(component.configuration ? { configuration: { ...component.configuration } } : {}),
    }));
    const ids = components.map((component) => component.id);
    const baseIds = new Set(baseDocument.components.map((component) => component.id));
    return {
      document: {
        name: proposal.title || baseDocument.name,
        description: proposal.description,
        components,
        connections: proposal.connections.map((connection) => ({ ...connection })),
        groups: proposal.groups.map((group) => ({ ...group, instanceIds: [...group.instanceIds] })),
      },
      changedInstanceIds: ids,
      addedInstanceIds: ids.filter((id) => !baseIds.has(id)),
      removedInstanceIds: baseDocument.components
        .filter((component) => !ids.includes(component.id))
        .map((component) => component.id),
      replacedInstanceIds: [],
      movedInstanceIds: [],
      appliedOperationIds: [],
      skippedOperationIds: [],
      warnings: [...proposal.warnings],
    };
  }

  const result = applyProposalOperations(baseDocument, proposal.operations, {
    strict: false,
    now: options.now,
  });
  const baseById = new Map(baseDocument.components.map((component) => [component.id, component]));
  const changed = new Set<string>();
  const added: string[] = [];
  const replaced: string[] = [];
  const moved: string[] = [];
  for (const component of result.document.components) {
    const before = baseById.get(component.id);
    if (!before) {
      added.push(component.id);
      changed.add(component.id);
      continue;
    }
    if (before.catalogComponentId !== component.catalogComponentId) {
      replaced.push(component.id);
      changed.add(component.id);
    }
    if (
      before.position.x !== component.position.x ||
      before.position.y !== component.position.y ||
      before.position.z !== component.position.z ||
      before.rotation.x !== component.rotation.x ||
      before.rotation.y !== component.rotation.y ||
      before.rotation.z !== component.rotation.z ||
      before.scale !== component.scale
    ) {
      moved.push(component.id);
      changed.add(component.id);
    }
    if (JSON.stringify(before.configuration ?? null) !== JSON.stringify(component.configuration ?? null)) {
      changed.add(component.id);
    }
  }
  const currentIds = new Set(result.document.components.map((component) => component.id));
  const removed = baseDocument.components
    .filter((component) => !currentIds.has(component.id))
    .map((component) => component.id);
  return {
    document: {
      name: baseDocument.name,
      ...(baseDocument.description ? { description: baseDocument.description } : {}),
      components: result.document.components.map((component) => ({
        ...component,
        position: { ...component.position },
        rotation: { ...component.rotation },
        ...(component.configuration ? { configuration: { ...component.configuration } } : {}),
      })),
      connections: result.document.connections.map((connection) => ({ ...connection })),
      ...(result.document.groups && result.document.groups.length > 0
        ? {
            groups: result.document.groups.map((group) => ({
              ...group,
              instanceIds: [...group.instanceIds],
            })),
          }
        : {}),
    },
    changedInstanceIds: Array.from(changed),
    addedInstanceIds: added,
    removedInstanceIds: removed,
    replacedInstanceIds: replaced,
    movedInstanceIds: moved,
    appliedOperationIds: result.appliedOperationIds,
    skippedOperationIds: result.skippedOperationIds,
    warnings: [
      ...proposal.warnings,
      ...result.errors.map((error) => `Operation skipped — ${error}`),
    ],
  };
}

/**
 * Re-validate a normalized proposal against a document before applying it.
 * Catalog ids and positions are checked again because the catalog or saved
 * design may have changed since the proposal was generated.
 */
export function validateProposalForApplication(
  proposal: StudioDesignProposal,
  baseDocument: StudioDocument,
): { ok: boolean; errors: string[] } {
  const errors: string[] = [];
  if (proposal.mode === "replace") {
    const ids = new Set<string>();
    for (const component of proposal.components) {
      if (!getStudioCatalogComponent(component.catalogComponentId)) {
        errors.push(`Unknown catalog component id “${component.catalogComponentId}”.`);
      }
      if (!positionIsValid(component.position)) {
        errors.push(`Invalid position for “${component.id}”.`);
      }
      if (!Number.isFinite(component.scale) || component.scale <= 0) {
        errors.push(`Invalid scale for “${component.id}”.`);
      }
      if (ids.has(component.id)) errors.push(`Duplicate instance id “${component.id}”.`);
      ids.add(component.id);
    }
    for (const connection of proposal.connections) {
      if (!ids.has(connection.sourceInstanceId) || !ids.has(connection.targetInstanceId)) {
        errors.push(`Connection “${connection.id}” refers to a missing component.`);
      }
    }
    return { ok: errors.length === 0, errors };
  }
  const result = applyProposalOperations(baseDocument, proposal.operations, { strict: true });
  return { ok: result.errors.length === 0, errors: result.errors };
}

export interface ApplyProposalResult {
  ok: boolean;
  document?: StudioDocument;
  appliedOperationIds: string[];
  skippedOperationIds: string[];
  errors: string[];
}

/**
 * Apply a proposal to the authoritative document. For replacement designs the
 * full proposed assembly replaces the document. For modifications, only the
 * selected operations are applied. Returns no document when validation fails,
 * so a failed apply never corrupts the design.
 */
export function applyProposalToDocument(
  baseDocument: StudioDocument,
  proposal: StudioDesignProposal,
  selectedOperationIds?: ReadonlyArray<string>,
): ApplyProposalResult {
  const validation = validateProposalForApplication(proposal, baseDocument);
  if (!validation.ok) {
    return {
      ok: false,
      appliedOperationIds: [],
      skippedOperationIds: [],
      errors: validation.errors,
    };
  }
  if (proposal.mode === "replace") {
    const document: StudioDocument = {
      name: proposal.title || baseDocument.name,
      ...(proposal.description ? { description: proposal.description } : {}),
      components: proposal.components.map((component) => ({
        id: component.id,
        catalogComponentId: component.catalogComponentId,
        position: { ...component.position },
        rotation: { ...component.rotation },
        scale: component.scale,
        ...(component.configuration ? { configuration: { ...component.configuration } } : {}),
        modelReference:
          component.modelReference ||
          describeStudioGeometry(getStudioCatalogComponent(component.catalogComponentId))
            .modelReference,
      })),
      connections: proposal.connections.map((connection) => ({ ...connection })),
      ...(proposal.groups.length > 0
        ? {
            groups: proposal.groups.map((group) => ({
              ...group,
              instanceIds: [...group.instanceIds],
            })),
          }
        : {}),
    };
    return {
      ok: true,
      document,
      appliedOperationIds: [],
      skippedOperationIds: [],
      errors: [],
    };
  }
  const result = applyProposalOperations(baseDocument, proposal.operations, {
    selectedOperationIds,
    strict: true,
  });
  if (result.errors.length > 0) {
    return {
      ok: false,
      appliedOperationIds: [],
      skippedOperationIds: [],
      errors: result.errors,
    };
  }
  return {
    ok: true,
    document: result.document,
    appliedOperationIds: result.appliedOperationIds,
    skippedOperationIds: result.skippedOperationIds,
    errors: [],
  };
}
