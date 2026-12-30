/**
 * Studio Phase 2 deterministic engineering analysis.
 *
 * Combines connection validation, spatial checks, and the existing FORGE
 * compatibility engine into one reproducible result. Nothing here mutates the
 * design or presents unknown data as a pass.
 */

import type { ProjectCompatibilityReport } from "@/types/compatibility";
import type {
  StudioAnalysisOverview,
  StudioAnalysisSnapshot,
  StudioAnalysisStatus,
  StudioCheckCategory,
  StudioCheckStatus,
  StudioConnectionStatus,
  StudioConnectionType,
  StudioConnectionValidation,
  StudioDesign,
  StudioValidationIssue,
} from "@/types/studio";
import type { StudioDocument } from "./design";
import { serializeStudioDocument, summarizeStudioDesign, studioDocumentOf } from "./design";
import {
  findConnectionPoint,
  getConnectionPointWorldPose,
  snapPoseForConnectionPoints,
  validateStoredConnection,
} from "./connections";
import {
  evaluateStudioCompatibility,
} from "./compatibility";
import {
  focusBoundsForInstanceIds,
  getBoundsForInstances,
  pointSeparation,
  validateStudioSpatial,
} from "./spatial";

export interface StudioConnectionAnalysis {
  connectionId: string;
  connectionType: StudioConnectionType;
  sourceInstanceId: string;
  sourcePointId: string;
  sourcePointName: string | null;
  sourceComponentName: string;
  targetInstanceId: string;
  targetPointId: string;
  targetPointName: string | null;
  targetComponentName: string;
  status: StudioConnectionStatus | "invalid";
  validation: StudioConnectionValidation | null;
  separationCm: number | null;
  aligned: boolean;
  message: string | null;
}

export interface StudioAnalysis {
  evaluatedAt: string;
  status: StudioAnalysisStatus;
  overview: StudioAnalysisOverview;
  issues: StudioValidationIssue[];
  connections: StudioConnectionAnalysis[];
  spatialIssues: StudioValidationIssue[];
  compatibilityIssues: StudioValidationIssue[];
  compatibilityReport: ProjectCompatibilityReport;
  assemblyDimensionsCm: { x: number; y: number; z: number } | null;
  snapshot: StudioAnalysisSnapshot;
}

const CATEGORY_ORDER: Record<StudioCheckCategory, number> = {
  connection: 0,
  spatial: 1,
  electrical: 2,
  mechanical: 3,
  role: 4,
  information: 5,
};

const STATUS_ORDER: Record<StudioCheckStatus, number> = {
  fail: 0,
  warning: 1,
  unknown: 2,
  pass: 3,
};

export function sortStudioIssues(issues: ReadonlyArray<StudioValidationIssue>): StudioValidationIssue[] {
  return [...issues].sort(
    (a, b) =>
      STATUS_ORDER[a.status] - STATUS_ORDER[b.status] ||
      CATEGORY_ORDER[a.category] - CATEGORY_ORDER[b.category] ||
      a.id.localeCompare(b.id),
  );
}

function issueIdPart(value: string): string {
  return value.replace(/[^a-zA-Z0-9_-]+/g, "-").slice(0, 120);
}

function analyzeConnections(
  document: StudioDocument,
  evaluatedAt: string,
): {
  connections: StudioConnectionAnalysis[];
  issues: StudioValidationIssue[];
  summary: StudioAnalysisOverview["connections"];
} {
  const connections: StudioConnectionAnalysis[] = [];
  const issues: StudioValidationIssue[] = [];
  const referencedInstanceIds = new Set<string>();
  const connectionStatusCounts = {
    compatible: 0,
    incompatible: 0,
    unknown: 0,
    invalid: 0,
  };

  for (const connection of document.connections) {
    referencedInstanceIds.add(connection.sourceInstanceId);
    referencedInstanceIds.add(connection.targetInstanceId);
    const sourceInstance =
      document.components.find((item) => item.id === connection.sourceInstanceId) ?? null;
    const targetInstance =
      document.components.find((item) => item.id === connection.targetInstanceId) ?? null;
    const sourcePoint = sourceInstance
      ? findConnectionPoint(sourceInstance, connection.sourcePointId)
      : null;
    const targetPoint = targetInstance
      ? findConnectionPoint(targetInstance, connection.targetPointId)
      : null;
    const stored = validateStoredConnection(document, connection);
    const sourceName = sourceInstance ? sourceInstance.id : "Missing component";
    const targetName = targetInstance ? targetInstance.id : "Missing component";
    const pairAffected = [connection.sourceInstanceId, connection.targetInstanceId].filter((id) =>
      document.components.some((component) => component.id === id),
    );

    let separationCm: number | null = null;
    let aligned = false;
    if (sourceInstance && targetInstance && sourcePoint && targetPoint) {
      const sourcePose = getConnectionPointWorldPose(sourceInstance, sourcePoint);
      const targetPose = getConnectionPointWorldPose(targetInstance, targetPoint);
      separationCm = pointSeparation(sourcePose.position, targetPose.position);
      aligned = separationCm <= 0.5;
    }

    connections.push({
      connectionId: connection.id,
      connectionType: connection.connectionType,
      sourceInstanceId: connection.sourceInstanceId,
      sourcePointId: connection.sourcePointId,
      sourcePointName: sourcePoint?.name ?? null,
      sourceComponentName: sourceName,
      targetInstanceId: connection.targetInstanceId,
      targetPointId: connection.targetPointId,
      targetPointName: targetPoint?.name ?? null,
      targetComponentName: targetName,
      status: stored.status,
      validation: stored.validation,
      separationCm,
      aligned,
      message: stored.missingMessage ?? null,
    });

    const connectionKey = issueIdPart(connection.id);
    if (stored.status === "invalid") {
      connectionStatusCounts.invalid += 1;
      issues.push({
        id: `connection-${connectionKey}-invalid`,
        checkId: `connection.invalid.${connectionKey}`,
        status: "fail",
        category: "connection",
        ruleId: "connection.invalid",
        title: "Connection is invalid",
        explanation: stored.missingMessage ?? "The connection is no longer valid for this design.",
        suggestedAction: "Remove the invalid connection or restore the component and point it references.",
        affectedInstanceIds: pairAffected,
        connectionId: connection.id,
        evidence: [
          { label: "Connection ID", value: connection.id },
          { label: "Connection type", value: connection.connectionType },
        ],
        approximateLocationCm: null,
        evaluatedAt,
        proposedAdjustment: null,
      });
      continue;
    }

    const validation = stored.validation;
    if (!validation) continue;
    connectionStatusCounts[stored.status as StudioConnectionStatus] += 1;

    const checkStatus: StudioCheckStatus =
      validation.status === "compatible"
        ? "pass"
        : validation.status === "incompatible"
          ? "fail"
          : "unknown";
    const missingNote =
      validation.missingInformation.length > 0
        ? ` Missing information: ${validation.missingInformation.join("; ")}.`
        : "";
    const alignmentNote =
      separationCm != null && !aligned
        ? ` The two connection points are currently ${separationCm.toFixed(2)} cm apart.`
        : "";
    issues.push({
      id: `connection-${connectionKey}-validation`,
      checkId: `connection.validation.${connectionKey}`,
      status: checkStatus,
      category: "connection",
      ruleId: "connection.validation",
      title: validation.title,
      explanation: `${validation.explanation}${missingNote}${alignmentNote}`,
      suggestedAction: validation.suggestedAction,
      affectedInstanceIds: pairAffected,
      connectionId: connection.id,
      evidence: validation.evidence,
      approximateLocationCm: null,
      evaluatedAt,
      proposedAdjustment: null,
    });

    if (
      sourceInstance &&
      targetInstance &&
      sourcePoint &&
      targetPoint &&
      separationCm != null &&
      !aligned
    ) {
      const snapped = snapPoseForConnectionPoints(
        targetInstance,
        targetPoint,
        sourceInstance,
        sourcePoint,
      );
      const sourceCatalogName = sourcePoint.name;
      const targetCatalogName = targetPoint.name;
      issues.push({
        id: `spatial-alignment-${connectionKey}`,
        checkId: `spatial.connection-alignment.${connectionKey}`,
        status: "warning",
        category: "spatial",
        ruleId: "spatial.connection-alignment",
        title: `Connection points are not aligned: ${sourceCatalogName} ↔ ${targetCatalogName}`,
        explanation: `FORGE measured the distance between the two connected points. They are ${separationCm.toFixed(2)} cm apart, so the connection is stored but the component bodies are not physically snapped together.`,
        suggestedAction: `Move ${targetInstance.id} so its ${targetCatalogName} point meets the ${sourceCatalogName} point on ${sourceInstance.id}, or apply the suggested re-alignment.`,
        affectedInstanceIds: [sourceInstance.id, targetInstance.id],
        connectionId: connection.id,
        evidence: [
          { label: "Connection type", value: connection.connectionType },
          { label: "Point separation", value: `${separationCm.toFixed(2)} cm` },
        ],
        approximateLocationCm: {
          x: Math.round(
            ((sourceInstance.position.x + targetInstance.position.x) / 2) * 100,
          ) / 100,
          y: Math.round(
            ((sourceInstance.position.y + targetInstance.position.y) / 2) * 100,
          ) / 100,
          z: Math.round(
            ((sourceInstance.position.z + targetInstance.position.z) / 2) * 100,
          ) / 100,
        },
        evaluatedAt,
        proposedAdjustment: {
          instanceId: targetInstance.id,
          label: `Re-align ${targetInstance.id}`,
          description: `Move and rotate ${targetInstance.id} so ${targetCatalogName} meets ${sourceCatalogName} on ${sourceInstance.id}.`,
          position: snapped.position,
          rotation: snapped.rotation,
        },
      });
    }
  }

  const unconnectedComponents = document.components
    .filter((component) => !referencedInstanceIds.has(component.id))
    .map((component) => component.id);

  return {
    connections,
    issues,
    summary: {
      total: document.connections.length,
      compatible: connectionStatusCounts.compatible,
      incompatible: connectionStatusCounts.incompatible,
      unknown: connectionStatusCounts.unknown,
      invalid: connectionStatusCounts.invalid,
      unconnectedComponents,
    },
  };
}

function withApproximateLocations(
  components: StudioDocument["components"],
  issues: StudioValidationIssue[],
): StudioValidationIssue[] {
  return issues.map((issue) => {
    if (issue.approximateLocationCm != null) return issue;
    const focus = focusBoundsForInstanceIds(components, issue.affectedInstanceIds);
    if (!focus) return issue;
    return {
      ...issue,
      approximateLocationCm: {
        x: Math.round(focus.center.x * 100) / 100,
        y: Math.round(focus.center.y * 100) / 100,
        z: Math.round(focus.center.z * 100) / 100,
      },
    };
  });
}

/**
 * Full deterministic analysis. Works on a plain StudioDocument and never
 * modifies it. The timestamp is supplied by the caller or defaults to now.
 */
export function analyzeStudioDesign(
  document: StudioDocument,
  options: { now?: string } = {},
): StudioAnalysis {
  const evaluatedAt = options.now ?? new Date().toISOString();
  const summary = summarizeStudioDesign(document);
  const spatial = validateStudioSpatial(document, { now: evaluatedAt });
  const connectionResult = analyzeConnections(document, evaluatedAt);
  const compatibility = evaluateStudioCompatibility(document, { now: evaluatedAt });

  const rawIssues = [
    ...connectionResult.issues,
    ...spatial.issues,
    ...compatibility.issues,
  ];
  const deduped = new Map<string, StudioValidationIssue>();
  for (const issue of rawIssues) {
    if (!deduped.has(issue.id)) deduped.set(issue.id, issue);
  }
  const located = withApproximateLocations(
    document.components,
    Array.from(deduped.values()),
  );
  const issues = sortStudioIssues(located);

  const checkCounts = {
    pass: issues.filter((issue) => issue.status === "pass").length,
    warning: issues.filter((issue) => issue.status === "warning").length,
    fail: issues.filter((issue) => issue.status === "fail").length,
    unknown: issues.filter((issue) => issue.status === "unknown").length,
    total: issues.length,
  };

  const status: StudioAnalysisStatus =
    checkCounts.fail > 0
      ? "fail"
      : checkCounts.warning > 0
        ? "warning"
        : checkCounts.unknown > 0
          ? "unknown"
          : checkCounts.pass > 0
            ? "pass"
            : "unknown";

  const overview: StudioAnalysisOverview = {
    componentCount: summary.componentCount,
    knownMassG: summary.knownMassG,
    unknownMassCount: summary.unknownMassCount,
    knownCostUsd: summary.knownCostUsd,
    unknownCostCount: summary.unknownCostCount,
    assemblyDimensionsCm: spatial.assemblyDimensionsCm,
    checkCounts,
    connections: connectionResult.summary,
  };

  const spatialIssues = issues.filter((issue) => issue.category === "spatial");
  const compatibilityIssues = issues.filter(
    (issue) =>
      issue.category === "electrical" ||
      issue.category === "mechanical" ||
      issue.category === "role" ||
      issue.category === "information",
  );

  return {
    evaluatedAt,
    status,
    overview,
    issues,
    connections: connectionResult.connections,
    spatialIssues,
    compatibilityIssues,
    compatibilityReport: compatibility.report,
    assemblyDimensionsCm: spatial.assemblyDimensionsCm,
    snapshot: {
      evaluatedAt,
      status,
      overview,
      issues,
    },
  };
}

/** Convenience helper for tests and UI badges. */
export function analyzeStudioDocumentForDesign(
  design: StudioDesign,
  options: { now?: string } = {},
): StudioAnalysis {
  return analyzeStudioDesign(studioDocumentOf(design), options);
}

export function serializeAnalysisKey(document: StudioDocument): string {
  return serializeStudioDocument(document);
}

export function analysisBoundsForInstances(document: StudioDocument) {
  return getBoundsForInstances(document.components);
}
