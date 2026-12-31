/**
 * Structured serialization of the authoritative Studio design for the AI
 * engineering assistant. The renderer and the persisted design remain the
 * single source of truth; this module only derives a compact snapshot.
 */

import type { StudioComponentInstance, StudioConnection, StudioDesign } from "@/types/studio";
import type { StudioSimulationEvaluationInput, StudioSimulationRun } from "@/types/studio-simulation";
import type { EngineeringDiscipline } from "@/types/engineering";
import type {
  StudioAiActiveProposalContext,
  StudioAiComponentContext,
  StudioAiConnectedComponent,
  StudioAiDesignContext,
  StudioAiProjectContext,
  StudioAiSpecRow,
  StudioDesignProposal,
} from "@/types/studio-ai";
import type { CatalogComponent } from "@/types/catalog";
import { buildSpecRows } from "@/lib/catalog/format";
import {
  getCategoryLabel,
  getComponentGroup,
  getComponentSubcategory,
} from "@/lib/catalog/categories";
import { componentMassG, getStudioCatalogComponent } from "@/lib/studio/library";
import { describeStudioGeometry } from "@/lib/studio/geometry";
import { getConnectionPointsForInstance } from "@/lib/studio/connections";
import type { StudioAnalysis } from "@/lib/studio/analysis";
import type { StudioDocument } from "@/lib/studio/design";
import { summarizeStudioDesign } from "@/lib/studio/design";
import { isRunOutdated } from "@/lib/studio/simulation/history";

export const STUDIO_AI_CONTEXT_LIMITS = {
  components: 80,
  specifications: 12,
  electricalSpecifications: 8,
  mechanicalSpecifications: 8,
  warnings: 25,
  missingSpecifications: 30,
  unresolvedRequirements: 25,
  simulationRuns: 9,
  simulationOutputs: 8,
  connectionPointTypes: 12,
} as const;

export interface StudioAiProjectInput {
  id: string;
  title: string;
  description: string;
  originalIdea: string;
  objective: string;
  discipline: EngineeringDiscipline;
  experienceLevel: string;
  budget: number | null;
  desiredOutcome: string;
  availableTools: string[];
  availableMaterials: string[];
  availableTime?: { totalHours?: number | null } | null;
}

export interface BuildStudioAiDesignContextInput {
  design: Pick<StudioDesign, "id" | "projectId" | "name" | "description" | "revision" | "updatedAt">;
  document: StudioDocument;
  project: StudioAiProjectInput;
  analysis: StudioAnalysis;
  simulationRuns?: ReadonlyArray<StudioSimulationRun>;
}

function specRows(component: CatalogComponent, section: string, limit: number): StudioAiSpecRow[] {
  return buildSpecRows(component)
    .filter((row) => row.section === section && row.value && row.value !== "Unavailable")
    .slice(0, limit)
    .map((row) => ({ label: row.label, value: row.value }));
}

function componentSpecs(component: CatalogComponent): {
  specifications: StudioAiSpecRow[];
  electricalSpecifications: StudioAiSpecRow[];
  mechanicalSpecifications: StudioAiSpecRow[];
} {
  const rows = buildSpecRows(component)
    .filter((row) => row.value && row.value !== "Unavailable")
    .slice(0, STUDIO_AI_CONTEXT_LIMITS.specifications)
    .map((row) => ({ label: row.label, value: row.value }));
  const electricalSpecifications = specRows(
    component,
    "Power & electrical",
    STUDIO_AI_CONTEXT_LIMITS.electricalSpecifications,
  );
  const mechanicalSpecifications = specRows(
    component,
    "Mechanical",
    STUDIO_AI_CONTEXT_LIMITS.mechanicalSpecifications,
  );
  return { specifications: rows, electricalSpecifications, mechanicalSpecifications };
}

function safeConnectionTypes(instance: StudioComponentInstance): string[] {
  try {
    const points = getConnectionPointsForInstance(instance);
    return Array.from(new Set(points.map((point) => point.type))).slice(
      0,
      STUDIO_AI_CONTEXT_LIMITS.connectionPointTypes,
    );
  } catch {
    return [];
  }
}

function componentContext(
  instance: StudioComponentInstance,
  document: StudioDocument,
  names: ReadonlyMap<string, string>,
): StudioAiComponentContext {
  const catalog = getStudioCatalogComponent(instance.catalogComponentId);
  const geometry = describeStudioGeometry(catalog);
  const connectionTypes = safeConnectionTypes(instance);
  const connectedComponents: StudioAiConnectedComponent[] = [];
  const connectionPoints: StudioAiComponentContext["connectionPoints"] = [];
  for (const connection of document.connections) {
    if (
      connection.sourceInstanceId !== instance.id &&
      connection.targetInstanceId !== instance.id
    ) {
      continue;
    }
    const peerId =
      connection.sourceInstanceId === instance.id
        ? connection.targetInstanceId
        : connection.sourceInstanceId;
    if (!names.has(peerId)) continue;
    connectedComponents.push({
      instanceId: peerId,
      name: names.get(peerId) ?? peerId,
      connectionId: connection.id,
      connectionType: connection.connectionType,
    });
    connectionPoints.push({
      connectionId: connection.id,
      sourcePointId: connection.sourcePointId,
      targetPointId: connection.targetPointId,
      connectionType: connection.connectionType,
    });
  }

  return {
    instanceId: instance.id,
    catalogComponentId: instance.catalogComponentId,
    name: catalog?.name ?? instance.catalogComponentId,
    manufacturer: catalog?.manufacturer ?? null,
    model: catalog?.model ?? null,
    category: catalog?.category ?? "unknown",
    categoryLabel: catalog ? getCategoryLabel(catalog.category) : "Unknown category",
    subcategory: catalog ? getComponentSubcategory(catalog) : null,
    group: catalog ? getComponentGroup(catalog) : null,
    dimensions: {
      label: geometry.dimensionsLabel,
      source: geometry.dimensionsSource,
      boxCm: geometry.boxCm,
      geometryConfidence: geometry.geometryConfidence,
    },
    massG: catalog ? componentMassG(catalog) : null,
    priceUsd: catalog?.estimatedCostUsd ?? null,
    verificationStatus: catalog?.verificationStatus ?? "unverified",
    ...(catalog
      ? componentSpecs(catalog)
      : { specifications: [], electricalSpecifications: [], mechanicalSpecifications: [] }),
    connectionTypes: connectionTypes as StudioAiComponentContext["connectionTypes"],
    position: { ...instance.position },
    rotation: { ...instance.rotation },
    scale: instance.scale,
    ...(instance.configuration ? { configuration: { ...instance.configuration } } : {}),
    connectedComponents,
    connectionPoints,
  };
}

/** Compact, deterministic design context sent to the server route. */
export function buildStudioDesignContext(
  input: BuildStudioAiDesignContextInput,
): StudioAiDesignContext {
  const { design, document, project, analysis } = input;
  const summary = summarizeStudioDesign(document);
  const names = new Map<string, string>();
  for (const instance of document.components) {
    names.set(
      instance.id,
      getStudioCatalogComponent(instance.catalogComponentId)?.name ?? instance.catalogComponentId,
    );
  }

  const included = document.components.slice(0, STUDIO_AI_CONTEXT_LIMITS.components);
  const includedIds = new Set(included.map((instance) => instance.id));
  const components = included.map((instance) => componentContext(instance, document, names));
  const includedConnections = document.connections.filter(
    (connection) =>
      includedIds.has(connection.sourceInstanceId) &&
      includedIds.has(connection.targetInstanceId),
  );

  const designInput: StudioSimulationEvaluationInput["design"] = {
    id: design.id,
    revision: design.revision ?? 1,
    updatedAt: design.updatedAt,
    components: document.components,
    connections: document.connections,
  };

  const runs = [...(input.simulationRuns ?? [])]
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, STUDIO_AI_CONTEXT_LIMITS.simulationRuns)
    .map((run) => ({
      id: run.id,
      simulationType: run.simulationType,
      designRevision: run.designRevision,
      outdated: isRunOutdated(run, designInput, design.revision ?? 1),
      status: run.status,
      scenarioName: run.scenarioName,
      createdAt: run.createdAt,
      keyOutputs: run.outputs.slice(0, STUDIO_AI_CONTEXT_LIMITS.simulationOutputs).map((output) => ({
        label: output.label,
        value: output.value,
        unit: output.unit,
        source: output.source,
      })),
      warnings: run.warnings.slice(0, 6),
      missingInputs: run.missingInputs.slice(0, 6),
    }));

  const activeWarnings = analysis.issues
    .filter((issue) => issue.status !== "pass")
    .slice(0, STUDIO_AI_CONTEXT_LIMITS.warnings)
    .map((issue) => ({
      status: issue.status,
      category: issue.category,
      title: issue.title,
      explanation: issue.explanation,
      suggestedAction: issue.suggestedAction,
      affectedInstanceIds: issue.affectedInstanceIds,
    }));

  const compatibilityWarnings = analysis.compatibilityIssues
    .filter((issue) => issue.status !== "pass")
    .slice(0, STUDIO_AI_CONTEXT_LIMITS.warnings)
    .map((issue) => ({
      status: issue.status,
      title: issue.title,
      explanation: issue.explanation,
      suggestedAction: issue.suggestedAction,
      affectedInstanceIds: issue.affectedInstanceIds,
    }));

  const unresolvedRequirements = Array.from(
    new Set(
      [
        ...analysis.issues
          .filter((issue) => issue.status === "fail" || issue.status === "warning")
          .map((issue) => issue.title),
        ...analysis.compatibilityReport.missingSpecifications.map(
          (missing) => `${missing.componentName}: missing ${missing.missing.join(", ")}`,
        ),
        ...runs.flatMap((run) => run.missingInputs),
      ].filter((item) => item.trim().length > 0),
    ),
  ).slice(0, STUDIO_AI_CONTEXT_LIMITS.unresolvedRequirements);

  const connectedIds = new Set<string>();
  for (const connection of includedConnections) {
    connectedIds.add(connection.sourceInstanceId);
    connectedIds.add(connection.targetInstanceId);
  }

  const objectives = [project.objective, project.desiredOutcome]
    .map((item) => item.trim())
    .filter((item) => item.length > 0);

  return {
    design: {
      designId: design.id,
      projectId: design.projectId,
      name: design.name,
      description:
        design.description?.trim() ||
        project.description.trim() ||
        "No description has been written for this design.",
      discipline: project.discipline,
      revision: design.revision ?? 1,
      updatedAt: design.updatedAt,
      objectives,
      constraints: {
        budgetUsd: project.budget,
        availableTools: [...project.availableTools],
        availableMaterials: [...project.availableMaterials],
        desiredOutcome: project.desiredOutcome,
      },
    },
    components,
    connections: includedConnections,
    groups: document.groups ? document.groups.map((group) => ({ ...group, instanceIds: [...group.instanceIds] })) : [],
    assembly: {
      componentCount: document.components.length,
      truncated: document.components.length > included.length,
      knownMassG: summary.knownMassG,
      unknownMassCount: summary.unknownMassCount,
      knownCostUsd: summary.knownCostUsd,
      unknownCostCount: summary.unknownCostCount,
      dimensionsCm: summary.boundingBoxCm,
      relationships: includedConnections.map((connection) => ({
        connectionId: connection.id,
        sourceInstanceId: connection.sourceInstanceId,
        targetInstanceId: connection.targetInstanceId,
        connectionType: connection.connectionType,
      })),
      connectionGraph: components.map((component) => ({
        instanceId: component.instanceId,
        connections: component.connectedComponents.map((peer) => ({
          connectionId: peer.connectionId,
          withInstanceId: peer.instanceId,
          connectionType: peer.connectionType,
        })),
      })),
      unconnectedInstanceIds: included
        .filter((instance) => !connectedIds.has(instance.id))
        .map((instance) => instance.id)
        .slice(0, 40),
      compatibilityWarnings,
      unresolvedRequirements,
    },
    engineering: {
      analysisStatus: analysis.status,
      checkCounts: { ...analysis.overview.checkCounts },
      activeWarnings,
      missingSpecifications: analysis.compatibilityReport.missingSpecifications
        .slice(0, STUDIO_AI_CONTEXT_LIMITS.missingSpecifications)
        .map((missing) => ({
          componentName: missing.componentName,
          missing: [...missing.missing],
        })),
      simulationRuns: runs,
    },
  };
}

export function projectContextFromProject(project: StudioAiProjectInput): StudioAiProjectContext {
  return {
    projectId: project.id,
    title: project.title,
    description: project.description,
    originalIdea: project.originalIdea,
    objective: project.objective,
    discipline: project.discipline,
    experienceLevel: project.experienceLevel,
    budgetUsd: project.budget,
    desiredOutcome: project.desiredOutcome,
    availableTools: [...project.availableTools],
    availableMaterials: [...project.availableMaterials],
    availableTimeHours: project.availableTime?.totalHours ?? null,
  };
}

/** Rebuild the authoritative simulation/design input from a validated context. */
export function designInputFromContext(
  context: StudioAiDesignContext,
): StudioSimulationEvaluationInput["design"] {
  return {
    id: context.design.designId,
    revision: context.design.revision,
    updatedAt: context.design.updatedAt,
    components: context.components.map((component) => ({
      id: component.instanceId,
      catalogComponentId: component.catalogComponentId,
      position: { ...component.position },
      rotation: { ...component.rotation },
      scale: component.scale,
      ...(component.configuration ? { configuration: { ...component.configuration } } : {}),
    })),
    connections: context.connections.map((connection) => ({
      id: connection.id,
      sourceInstanceId: connection.sourceInstanceId,
      targetInstanceId: connection.targetInstanceId,
      connectionType: connection.connectionType,
    })),
  };
}

/** Rebuild a Studio document from a validated context for deterministic tools. */
export function documentFromStudioAiContext(context: StudioAiDesignContext): StudioDocument {
  const components: StudioComponentInstance[] = context.components.map((component) => ({
    id: component.instanceId,
    catalogComponentId: component.catalogComponentId,
    position: { ...component.position },
    rotation: { ...component.rotation },
    scale: component.scale,
    ...(component.configuration ? { configuration: { ...component.configuration } } : {}),
    modelReference: describeStudioGeometry(getStudioCatalogComponent(component.catalogComponentId))
      .modelReference,
  }));
  const connections: StudioConnection[] = context.connections.map((connection) => ({
    ...connection,
    sourceInstanceId: connection.sourceInstanceId,
    targetInstanceId: connection.targetInstanceId,
  }));
  return {
    name: context.design.name,
    ...(context.design.description ? { description: context.design.description } : {}),
    components,
    connections,
    ...(context.groups && context.groups.length > 0
      ? {
          groups: context.groups.map((group) => ({
            ...group,
            instanceIds: [...group.instanceIds],
          })),
        }
      : {}),
  };
}

/** Compact active-proposal context for follow-up requests ("make it smaller"). */
export function summarizeActiveProposalContext(
  proposal: StudioDesignProposal,
  previewComponents?: ReadonlyArray<StudioComponentInstance>,
): StudioAiActiveProposalContext {
  // For modify proposals the proposal components list is empty; describe the
  // previewed component instances so later turns can still reference them.
  const source =
    proposal.mode === "replace"
      ? proposal.components
      : (previewComponents ?? proposal.components);
  const components = source.map((component) => ({
    instanceId: component.id,
    catalogComponentId: component.catalogComponentId,
    name: getStudioCatalogComponent(component.catalogComponentId)?.name ?? component.catalogComponentId,
    position: { ...component.position },
  }));
  const proposalOperations = proposal.operations.map((operation) => ({
    id: operation.id,
    type: operation.type,
    summary: operation.summary,
  }));
  return {
    proposalId: proposal.id,
    title: proposal.title,
    description: proposal.description,
    mode: proposal.mode,
    baseRevision: proposal.baseRevision,
    components,
    operations: proposalOperations,
  };
}
