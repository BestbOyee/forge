/**
 * Shared deterministic helpers for Studio simulations: catalog extraction,
 * source labels, design fingerprints, and runtime validation helpers.
 */

import type { CatalogComponent, SpecNumber } from "@/types/catalog";
import type {
  StudioSimulationConfig,
  StudioSimulationDataSource,
  StudioSimulationEvaluationInput,
  StudioSimulationInput,
  StudioSimulationOutput,
  StudioSimulationRun,
  StudioSimulationType,
} from "@/types/studio-simulation";
import { STUDIO_SIMULATION_MODEL_VERSIONS } from "@/types/studio-simulation";
import { getStudioCatalogComponent, componentCostUsd, componentMassG } from "@/lib/studio/library";
import { gToKg, roundValue } from "./units";

export type CatalogLookup = (catalogComponentId: string) => CatalogComponent | null;
export type StudioDesignInput = StudioSimulationEvaluationInput["design"];
export type StudioDesignComponent = StudioDesignInput["components"][number];

export function defaultCatalogLookup(catalogComponentId: string): CatalogComponent | null {
  return getStudioCatalogComponent(catalogComponentId);
}

export interface ResolvedComponent {
  instance: StudioDesignComponent;
  catalog: CatalogComponent | null;
  name: string;
  category: string;
}

export function resolveComponent(
  instance: StudioDesignComponent,
  lookup: CatalogLookup = defaultCatalogLookup,
): ResolvedComponent {
  const catalog = lookup(instance.catalogComponentId);
  return {
    instance,
    catalog,
    name: catalog?.name ?? `Unknown component (${instance.catalogComponentId})`,
    category: catalog?.category ?? "unknown",
  };
}

export function resolveDesignComponents(
  design: StudioDesignInput,
  lookup: CatalogLookup = defaultCatalogLookup,
): ResolvedComponent[] {
  return design.components.map((instance) => resolveComponent(instance, lookup));
}

/* -------------------------------------------------------------------------- */
/* Catalog specification helpers                                              */
/* -------------------------------------------------------------------------- */

export function specSingleValue(spec: SpecNumber | undefined | null): number | null {
  if (!spec) return null;
  if (typeof spec.value === "number" && Number.isFinite(spec.value)) return spec.value;
  if (
    typeof spec.min === "number" &&
    Number.isFinite(spec.min) &&
    typeof spec.max === "number" &&
    Number.isFinite(spec.max) &&
    spec.min === spec.max
  ) {
    return spec.min;
  }
  return null;
}

export function specBounds(
  spec: SpecNumber | undefined | null,
): { min: number; max: number } | null {
  if (!spec) return null;
  if (typeof spec.min === "number" && typeof spec.max === "number") {
    if (!Number.isFinite(spec.min) || !Number.isFinite(spec.max)) return null;
    return { min: Math.min(spec.min, spec.max), max: Math.max(spec.min, spec.max) };
  }
  const single = specSingleValue(spec);
  return single != null ? { min: single, max: single } : null;
}

export function specToAmps(spec: SpecNumber | undefined | null): number | null {
  const value = specSingleValue(spec);
  if (value == null) return null;
  switch (spec?.unit) {
    case "A":
      return value;
    case "mA":
      return value / 1000;
    case "µA":
      return value / 1_000_000;
    default:
      return null;
  }
}

export function specToVolts(spec: SpecNumber | undefined | null): number | null {
  const value = specSingleValue(spec);
  if (value == null || spec?.unit !== "V") return null;
  return value;
}

export function specVoltageBounds(
  spec: SpecNumber | undefined | null,
): { min: number; max: number } | null {
  if (!spec || spec.unit !== "V") return null;
  return specBounds(spec);
}

export function formatSpecValue(spec: SpecNumber | undefined | null): string {
  if (!spec) return "Unknown";
  if (typeof spec.value === "number" && Number.isFinite(spec.value)) {
    return `${spec.value} ${spec.unit}`;
  }
  if (typeof spec.min === "number" && typeof spec.max === "number") {
    return `${spec.min}–${spec.max} ${spec.unit}`;
  }
  if (typeof spec.max === "number") return `≤ ${spec.max} ${spec.unit}`;
  if (typeof spec.min === "number") return `≥ ${spec.min} ${spec.unit}`;
  return "Unknown";
}

export function catalogMassKg(component: CatalogComponent | null | undefined): number | null {
  const grams = componentMassG(component);
  return grams != null ? gToKg(grams) : null;
}

export function catalogCostUsd(component: CatalogComponent | null | undefined): number | null {
  return componentCostUsd(component);
}

export function catalogSourceDetail(component: CatalogComponent | null): string {
  if (!component) return "Catalog record unavailable";
  const status = component.verificationStatus
    ? ` Catalog verification: ${component.verificationStatus}.`
    : "";
  return `Catalog record “${component.name}”.${status}`;
}

export function catalogSource(component: CatalogComponent | null): StudioSimulationDataSource {
  return component ? "catalog" : "unknown";
}

/* -------------------------------------------------------------------------- */
/* Design fingerprinting and mass resolution                                  */
/* -------------------------------------------------------------------------- */

function stableSortValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stableSortValue);
  if (value && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, item]) => item !== undefined)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, item]) => [key, stableSortValue(item)]);
    return Object.fromEntries(entries);
  }
  if (typeof value === "number" && !Number.isFinite(value)) return null;
  return value;
}

/** Deterministic fingerprint of authoritative assembly geometry and wiring. */
export function studioDesignFingerprint(design: StudioDesignInput): string {
  const components = [...design.components]
    .sort((a, b) => a.id.localeCompare(b.id))
    .map((component) => ({
      id: component.id,
      catalogComponentId: component.catalogComponentId,
      position: component.position,
      rotation: component.rotation,
      scale: component.scale,
      configuration: component.configuration ?? null,
    }));
  const connections = [...design.connections]
    .sort((a, b) => a.id.localeCompare(b.id))
    .map((connection) => ({
      id: connection.id,
      sourceInstanceId: connection.sourceInstanceId,
      targetInstanceId: connection.targetInstanceId,
      connectionType: connection.connectionType,
    }));
  return JSON.stringify(stableSortValue({ components, connections }));
}

export interface ResolvedMass {
  instanceId: string;
  name: string;
  category: string;
  catalog: CatalogComponent | null;
  massKg: number | null;
  source: StudioSimulationDataSource;
  detail: string;
}

export function resolveComponentMasses(params: {
  design: StudioDesignInput;
  lookup?: CatalogLookup;
  overridesKg?: Record<string, number>;
}): ResolvedMass[] {
  const lookup = params.lookup ?? defaultCatalogLookup;
  const overrides = params.overridesKg ?? {};
  return params.design.components.map((instance) => {
    const resolved = resolveComponent(instance, lookup);
    const override = overrides[instance.id];
    const hasOverride =
      typeof override === "number" && Number.isFinite(override) && override > 0;
    if (hasOverride) {
      return {
        instanceId: instance.id,
        name: resolved.name,
        category: resolved.category,
        catalog: resolved.catalog,
        massKg: override,
        source: "user" as const,
        detail: "User-provided component mass.",
      };
    }
    const known = catalogMassKg(resolved.catalog);
    if (known != null) {
      return {
        instanceId: instance.id,
        name: resolved.name,
        category: resolved.category,
        catalog: resolved.catalog,
        massKg: known,
        source: "catalog" as const,
        detail: catalogSourceDetail(resolved.catalog),
      };
    }
    return {
      instanceId: instance.id,
      name: resolved.name,
      category: resolved.category,
      catalog: resolved.catalog,
      massKg: null,
      source: "unknown" as const,
      detail: resolved.catalog
        ? "Catalog record does not list component mass."
        : "Component catalog record is unavailable.",
    };
  });
}

/* -------------------------------------------------------------------------- */
/* Input/output/result helpers                                                */
/* -------------------------------------------------------------------------- */

export function pushInput(
  list: StudioSimulationInput[],
  input: StudioSimulationInput,
): void {
  list.push(input);
}

export function pushOutput(
  list: StudioSimulationOutput[],
  output: Omit<StudioSimulationOutput, "source"> & {
    source?: StudioSimulationDataSource;
  },
): void {
  const value =
    typeof output.value === "number" && Number.isFinite(output.value)
      ? roundValue(output.value, 6)
      : output.value;
  list.push({
    source: output.source ?? "estimated",
    ...output,
    value,
  });
}

export function getRunTimestamp(input: StudioSimulationEvaluationInput): string {
  return input.now ?? new Date().toISOString();
}

export function createRunId(
  type: StudioSimulationType,
  input: StudioSimulationEvaluationInput,
): string {
  if (input.runId) return input.runId;
  const random = Math.random().toString(36).slice(2, 8);
  return `sim-${type}-${Date.now().toString(36)}-${random}`;
}

export function buildRunRecord(params: {
  type: StudioSimulationType;
  input: StudioSimulationEvaluationInput;
  configuration: StudioSimulationConfig;
  inputs: StudioSimulationInput[];
  outputs: StudioSimulationOutput[];
  contributions: StudioSimulationRun["contributions"];
  assumptions: string[];
  warnings: string[];
  limitations: string[];
  missingInputs?: string[];
  approximate?: boolean;
  status?: "completed" | "limited";
  reviewNeeded: boolean;
  reviewSummary: string | null;
  componentIds: string[];
}): StudioSimulationRun {
  const design = params.input.design;
  return {
    id: createRunId(params.type, params.input),
    projectId: params.input.projectId,
    designId: design.id,
    designRevision:
      typeof design.revision === "number" && Number.isFinite(design.revision)
        ? design.revision
        : 1,
    designUpdatedAt: design.updatedAt ?? "",
    designFingerprint: studioDesignFingerprint(design),
    simulationType: params.type,
    modelVersion: STUDIO_SIMULATION_MODEL_VERSIONS[params.type],
    scenarioName: params.input.scenarioName ?? null,
    configuration: params.configuration,
    inputs: params.inputs,
    outputs: params.outputs,
    contributions: params.contributions,
    assumptions: params.assumptions,
    warnings: params.warnings,
    limitations: params.limitations,
    missingInputs: params.missingInputs ?? [],
    approximate: params.approximate ?? true,
    status: params.status ?? "completed",
    reviewNeeded: params.reviewNeeded,
    reviewSummary: params.reviewSummary,
    componentIds: params.componentIds,
    createdAt: getRunTimestamp(params.input),
  };
}

export function dedupeStrings(items: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of items) {
    const trimmed = item.trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(trimmed);
  }
  return result;
}

export function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

export function isValidPositiveFinite(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}

export function isValidStudioVector(vector: unknown): vector is {
  x: number;
  y: number;
  z: number;
} {
  if (!vector || typeof vector !== "object") return false;
  const candidate = vector as Record<string, unknown>;
  return (
    isFiniteNumber(candidate.x) &&
    isFiniteNumber(candidate.y) &&
    isFiniteNumber(candidate.z)
  );
}

export function validateDesignStructure(design: StudioDesignInput): string | null {
  if (!design || typeof design !== "object") return "Project design is unavailable.";
  if (!Array.isArray(design.components) || !Array.isArray(design.connections)) {
    return "Project design data is malformed.";
  }
  for (const component of design.components) {
    if (
      !component ||
      typeof component.id !== "string" ||
      typeof component.catalogComponentId !== "string" ||
      !isValidStudioVector(component.position) ||
      !isValidStudioVector(component.rotation) ||
      !isFiniteNumber(component.scale) ||
      component.scale <= 0
    ) {
      return "One or more placed components have missing or invalid geometry.";
    }
  }
  return null;
}

export function outputValue(
  outputs: ReadonlyArray<StudioSimulationOutput>,
  id: string,
): number | null {
  const output = outputs.find((item) => item.id === id);
  return output && typeof output.value === "number" && Number.isFinite(output.value)
    ? output.value
    : null;
}
