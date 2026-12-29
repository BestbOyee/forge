import type { ProposedChange } from "@/types/blueprint";
import type { EngineeringProject } from "@/types/project";
import type { EngineeringExperiment } from "@/types/simulation";
import { getCatalogComponent } from "@/lib/catalog/data";
import { loadSimulationParametersFromProject } from "./project-context";

const SIMULATION_IDS = [
  "dc-motor",
  "dc-circuit",
  "rover-movement",
  "battery-life",
  "projectile",
] as const;

const NON_LOAD_CATEGORIES = new Set([
  "battery",
  "power-supply",
  "voltage-regulator",
  "charging-module",
  "battery-management",
  "power-distribution",
  "connector",
  "resistor",
  "capacitor",
  "transistor",
  "fastener",
  "structural-material",
  "frame",
  "shaft",
  "bearing",
  "gear",
  "wheel",
  "chassis",
  "mechanical-linkage",
]);

function categoriesForComponent(
  project: EngineeringProject,
  componentId: string,
): string[] {
  const component = project.blueprint?.components.find((item) => item.id === componentId);
  if (!component) return [];
  const categories: string[] = [];
  if (component.category) categories.push(component.category);
  if (component.catalogComponentId) {
    const catalog = getCatalogComponent(component.catalogComponentId);
    if (catalog) categories.push(catalog.category);
  }
  const normalized = categories.map((category) => category.toLowerCase());
  for (const category of [...normalized]) {
    if (/motor|servo|actuator/.test(category)) normalized.push("__motor");
    if (/battery|power|supply|regulator|charging/.test(category)) normalized.push("__power");
    if (/wheel|chassis|frame|gear|shaft|mechanical/.test(category)) normalized.push("__mechanical");
    if (/sensor|ultrasonic|distance|proximity/.test(category)) normalized.push("__sensor");
    if (!NON_LOAD_CATEGORIES.has(category)) normalized.push("__load");
  }
  return normalized;
}

function categoriesForCatalogId(catalogComponentId: string): string[] {
  const catalog = getCatalogComponent(catalogComponentId);
  if (!catalog) return [];
  const categories = [catalog.category.toLowerCase()];
  if (/motor|servo|actuator/.test(catalog.category)) categories.push("__motor");
  if (/battery|power|supply|regulator|charging/.test(catalog.category)) categories.push("__power");
  if (/wheel|chassis|frame|gear|shaft|mechanical/.test(catalog.category)) categories.push("__mechanical");
  if (/sensor|ultrasonic|distance|proximity/.test(catalog.category)) categories.push("__sensor");
  if (!NON_LOAD_CATEGORIES.has(catalog.category)) categories.push("__load");
  return categories;
}

function simulationIdsForCategories(categories: Set<string>): string[] {
  const affected = new Set<string>();
  if (categories.has("__motor")) {
    affected.add("dc-motor");
    affected.add("rover-movement");
    affected.add("battery-life");
  }
  if (categories.has("__power")) {
    affected.add("dc-circuit");
    affected.add("battery-life");
  }
  if (categories.has("__mechanical") || categories.has("__sensor")) {
    affected.add("rover-movement");
  }
  if (categories.has("__load")) {
    affected.add("battery-life");
  }
  return Array.from(affected);
}

function parametersSnapshot(model: string, project: EngineeringProject): string {
  const loaded = loadSimulationParametersFromProject(model, project, null);
  return JSON.stringify(
    Object.keys(loaded.parameters)
      .sort()
      .map((key) => [key, loaded.parameters[key]]),
  );
}

function modelInputsChanged(
  previous: EngineeringProject,
  next: EngineeringProject,
  model: string,
): boolean {
  return parametersSnapshot(model, previous) !== parametersSnapshot(model, next);
}

/**
 * Deterministic impact analysis: which simulation models depend on a proposed
 * component or design change, and which saved experiments are now outdated.
 */
export function affectedSimulationIds(
  previous: EngineeringProject,
  next: EngineeringProject,
  change: ProposedChange,
): string[] {
  const affected = new Set<string>();

  if (change.kind === "replace-component") {
    for (const category of categoriesForComponent(previous, change.componentId)) {
      affected.add(category);
    }
    for (const category of categoriesForCatalogId(change.catalogComponentId)) {
      affected.add(category);
    }
  } else if (change.kind === "add-component") {
    for (const category of categoriesForCatalogId(change.catalogComponentId)) {
      affected.add(category);
    }
  } else if (change.kind === "remove-component") {
    for (const category of categoriesForComponent(previous, change.componentId)) {
      affected.add(category);
    }
  } else if (
    change.kind === "alternative" ||
    change.kind === "restore-original" ||
    change.kind === "apply-compatibility-alternative" ||
    change.kind === "restore-component-history"
  ) {
    // Detect the concrete category differences between the old and new design.
    const before = new Set<string>();
    const after = new Set<string>();
    for (const component of previous.blueprint?.components ?? []) {
      for (const category of categoriesForComponent(previous, component.id)) before.add(category);
    }
    for (const component of next.blueprint?.components ?? []) {
      for (const category of [
        ...categoriesForComponent(next, component.id),
        ...(component.catalogComponentId ? categoriesForCatalogId(component.catalogComponentId) : []),
      ]) {
        after.add(category);
      }
    }
    for (const category of before) if (!after.has(category)) affected.add(category);
    for (const category of after) if (!before.has(category)) affected.add(category);
    for (const category of [...before, ...after]) {
      if (!NON_LOAD_CATEGORIES.has(category) && !category.startsWith("__")) affected.add(category);
    }
  }

  const changedModels = new Set<string>(simulationIdsForCategories(affected));
  for (const model of SIMULATION_IDS) {
    if (modelInputsChanged(previous, next, model)) changedModels.add(model);
  }
  return Array.from(changedModels);
}

const OUTDATED_REASON =
  "The project design changed after this experiment was saved. Run a new experiment with the current project values; this record is kept as historical evidence.";

/**
 * Mark saved experiments whose inputs or relevant subsystem changed as
 * outdated. The saved result, parameters, and assumptions are never modified.
 */
export function markOutdatedExperiments(
  previous: EngineeringProject,
  next: EngineeringProject,
  changeId: string,
  change: ProposedChange,
  timestamp: string,
): EngineeringProject {
  const experiments = previous.experiments ?? [];
  if (experiments.length === 0) return next;
  const affectedModels = new Set(affectedSimulationIds(previous, next, change));
  const nextSubsystemIds = new Set((next.blueprint?.subsystems ?? []).map((item) => item.id));

  const marked: EngineeringExperiment[] = experiments.map((experiment) => {
    if (experiment.invalidatedByChangeId) return experiment;
    const subsystemRemoved =
      experiment.subsystemId != null && !nextSubsystemIds.has(experiment.subsystemId);
    if (!affectedModels.has(experiment.simulationId) && !subsystemRemoved) return experiment;
    return {
      ...experiment,
      invalidatedByChangeId: changeId,
      invalidatedAt: timestamp,
      invalidationReason: OUTDATED_REASON,
    };
  });

  return { ...next, experiments: marked };
}

export function isExperimentOutdated(experiment: EngineeringExperiment): boolean {
  return Boolean(experiment.invalidatedByChangeId);
}
