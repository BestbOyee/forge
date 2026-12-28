/**
 * Phase 6 resource inventory: components, materials, and tools.
 *
 * Inventory records merge stored student updates with the current project
 * blueprint so changes approved in earlier phases appear automatically.
 */

import type { EngineeringProject } from "@/types/project";
import type {
  ComponentAcquisitionStatus,
  ComponentInventoryItem,
  MaterialInventoryItem,
  ResourceInventory,
  ResourceStatus,
  ToolInventoryItem,
} from "@/types/build";
import type { CompatibilityStatus } from "@/types/compatibility";
import { getCatalogComponent } from "@/lib/catalog/data";
import { sameName, slugify, uniqueStrings } from "./shared";

function worstCompatibility(statuses: CompatibilityStatus[]): CompatibilityStatus | null {
  if (statuses.includes("incompatible")) return "incompatible";
  if (statuses.includes("unknown")) return "unknown";
  if (statuses.includes("compatible-with-conditions")) return "compatible-with-conditions";
  if (statuses.includes("compatible")) return "compatible";
  return null;
}

export function componentCompatibilitySummary(project: EngineeringProject, componentId: string): string {
  const results = (project.compatibility?.results ?? []).filter((result) =>
    result.components.some((component) => component.id === componentId),
  );
  const worst = worstCompatibility(results.map((result) => result.status));
  if (!worst) {
    const component = project.blueprint?.components.find((item) => item.id === componentId);
    if (!component?.catalogComponentId) return "Unknown (not linked to catalog)";
    return "No compatibility result";
  }
  const label =
    worst === "compatible"
      ? "Compatible"
      : worst === "compatible-with-conditions"
        ? "Compatible with conditions"
        : worst === "incompatible"
          ? "Incompatible"
          : "Unknown";
  return `${label} (${results.length} check${results.length === 1 ? "" : "s"})`;
}

export function componentAcquisitionStatus(
  required: number,
  acquired: number,
  installed: number,
): ComponentAcquisitionStatus {
  if (required <= 0) return "available";
  if (installed >= required) return "installed";
  if (acquired >= required) return "available";
  if (acquired > 0) return "partially-available";
  return "missing";
}

export function componentResourceStatus(item: Pick<ComponentInventoryItem, "quantityRequired" | "quantityAcquired" | "quantityInstalled">): ResourceStatus {
  if (item.quantityRequired <= 0) return "available";
  if (item.quantityInstalled >= item.quantityRequired) return "installed";
  return componentAcquisitionStatus(item.quantityRequired, item.quantityAcquired, item.quantityInstalled);
}

export function materialResourceStatus(item: Pick<MaterialInventoryItem, "quantityRequired" | "quantityAvailable" | "consumed" | "alternativeAcceptable">): ResourceStatus {
  if (item.consumed) return "consumed";
  if (item.quantityRequired <= 0) return "available";
  if (item.quantityAvailable >= item.quantityRequired) return "available";
  if (item.quantityAvailable > 0) return "partially-available";
  return item.alternativeAcceptable ? "alternative-required" : "missing";
}

export function toolResourceStatus(item: Pick<ToolInventoryItem, "available" | "alternativeToolSuitable">): ResourceStatus {
  if (item.available) return "available";
  return item.alternativeToolSuitable ? "alternative-required" : "missing";
}

function defaultComponents(project: EngineeringProject, now: string): ComponentInventoryItem[] {
  const subsystems = new Map(
    (project.blueprint?.subsystems ?? []).map((subsystem) => [subsystem.id, subsystem.name]),
  );
  return (project.blueprint?.components ?? []).map((component) => {
    const required = Math.max(1, component.quantity);
    return {
      componentId: component.id,
      catalogComponentId: component.catalogComponentId ?? null,
      name: component.name,
      model: component.catalogComponentId ? getCatalogComponent(component.catalogComponentId)?.model ?? null : null,
      category: component.category,
      subsystemId: component.subsystemId ?? null,
      subsystemName: component.subsystemId ? subsystems.get(component.subsystemId) ?? null : null,
      quantityRequired: required,
      quantityAcquired: 0,
      quantityInstalled: 0,
      acquisitionStatus: "missing",
      compatibilityStatus: componentCompatibilitySummary(project, component.id),
      notes: "",
      updatedAt: now,
    };
  });
}

function defaultMaterials(project: EngineeringProject, now: string): MaterialInventoryItem[] {
  const taskMaterials = (project.buildBlueprint?.tasks ?? []).flatMap((task) => task.requiredMaterials);
  const blueprintMaterials = project.blueprint?.requiredMaterials ?? [];
  const names = uniqueStrings([...project.availableMaterials, ...blueprintMaterials, ...taskMaterials]);
  return names.map((name) => {
    const available = project.availableMaterials.some((item) => sameName(item, name));
    return {
      id: `mat-${slugify(name)}`,
      name,
      quantityRequired: 1,
      quantityAvailable: available ? 1 : 0,
      unit: "unit",
      alternativeAcceptable: false,
      alternativeName: null,
      consumed: false,
      notes: "",
      updatedAt: now,
    };
  });
}

function defaultTools(project: EngineeringProject, now: string): ToolInventoryItem[] {
  const tasks = project.buildBlueprint?.tasks ?? [];
  const blueprintTools = project.blueprint?.requiredTools ?? [];
  const taskTools = tasks.flatMap((task) => task.requiredTools);
  const names = uniqueStrings([...project.availableTools, ...blueprintTools, ...taskTools]);
  return names.map((name) => {
    const requiredTasks = tasks
      .filter((task) => task.requiredTools.some((tool) => sameName(tool, name)))
      .map((task) => ({ id: task.id, title: task.title }));
    return {
      id: `tool-${slugify(name)}`,
      name,
      requiredForTaskIds: requiredTasks.map((task) => task.id),
      requiredForTaskTitles: requiredTasks.map((task) => task.title),
      available: project.availableTools.some((tool) => sameName(tool, name)),
      alternativeToolSuitable: false,
      alternativeName: null,
      notes: "",
      updatedAt: now,
    };
  });
}

export function createDefaultInventory(project: EngineeringProject, now: string): ResourceInventory {
  return {
    components: defaultComponents(project, now),
    materials: defaultMaterials(project, now),
    tools: defaultTools(project, now),
    updatedAt: now,
  };
}

/** Merge current project components/tools/materials into the stored inventory without losing student quantities. */
export function reconcileInventory(
  inventory: ResourceInventory | null | undefined,
  project: EngineeringProject,
  now: string,
): ResourceInventory {
  const base = inventory ?? createDefaultInventory(project, now);
  const defaults = createDefaultInventory(project, now);
  const storedComponents = new Map(base.components.map((item) => [item.componentId, item]));
  const components = defaults.components.map((fallback) => {
    const existing = storedComponents.get(fallback.componentId);
    const required = fallback.quantityRequired;
    if (!existing) return fallback;
    const acquired = Math.max(0, Math.min(required, Math.floor(existing.quantityAcquired)));
    const installed = Math.max(0, Math.min(acquired, Math.floor(existing.quantityInstalled)));
    return {
      ...fallback,
      quantityRequired: required,
      quantityAcquired: acquired,
      quantityInstalled: installed,
      acquisitionStatus: componentAcquisitionStatus(required, acquired, installed),
      notes: existing.notes,
      updatedAt: existing.updatedAt,
    };
  });
  const storedMaterials = new Map(base.materials.map((item) => [item.id, item]));
  const materials = defaults.materials.map((fallback) => {
    const existing = storedMaterials.get(fallback.id);
    return existing ? { ...fallback, ...existing, name: fallback.name } : fallback;
  });
  const storedTools = new Map(base.tools.map((item) => [item.id, item]));
  const tools = defaults.tools.map((fallback) => {
    const existing = storedTools.get(fallback.id);
    if (!existing) return fallback;
    return {
      ...fallback,
      available: existing.available,
      alternativeToolSuitable: existing.alternativeToolSuitable,
      alternativeName: existing.alternativeName,
      notes: existing.notes,
      updatedAt: existing.updatedAt,
    };
  });
  return { components, materials, tools, updatedAt: base.updatedAt ?? now };
}

export function updateComponentInventory(
  inventory: ResourceInventory,
  componentId: string,
  update: { quantityAcquired?: number; quantityInstalled?: number; notes?: string },
  now: string,
): ResourceInventory {
  const target = inventory.components.find((item) => item.componentId === componentId);
  if (!target) throw new Error("That component is not in the build inventory.");
  const acquired =
    update.quantityAcquired === undefined ? target.quantityAcquired : Math.floor(Number(update.quantityAcquired));
  const installed =
    update.quantityInstalled === undefined ? target.quantityInstalled : Math.floor(Number(update.quantityInstalled));
  if (!Number.isFinite(acquired) || !Number.isFinite(installed)) {
    throw new Error("Component quantities must be whole numbers.");
  }
  if (acquired < 0 || acquired > target.quantityRequired) {
    throw new Error(`Acquired quantity must be between 0 and the required quantity (${target.quantityRequired}).`);
  }
  if (installed < 0 || installed > acquired) {
    throw new Error("Installed quantity cannot exceed the acquired quantity.");
  }
  const acquisitionStatus = componentAcquisitionStatus(target.quantityRequired, acquired, installed);
  return {
    ...inventory,
    components: inventory.components.map((item) =>
      item.componentId === componentId
        ? {
            ...item,
            quantityAcquired: acquired,
            quantityInstalled: installed,
            acquisitionStatus,
            notes: update.notes !== undefined ? update.notes.trim().slice(0, 300) : item.notes,
            updatedAt: now,
          }
        : item,
    ),
    updatedAt: now,
  };
}

export function updateMaterialInventory(
  inventory: ResourceInventory,
  materialId: string,
  update: {
    quantityRequired?: number;
    quantityAvailable?: number;
    unit?: string;
    alternativeAcceptable?: boolean;
    alternativeName?: string | null;
    consumed?: boolean;
    notes?: string;
  },
  now: string,
): ResourceInventory {
  const target = inventory.materials.find((item) => item.id === materialId);
  if (!target) throw new Error("That material is not in the build inventory.");
  const quantityRequired =
    update.quantityRequired === undefined ? target.quantityRequired : Number(update.quantityRequired);
  const quantityAvailable =
    update.quantityAvailable === undefined ? target.quantityAvailable : Number(update.quantityAvailable);
  if (
    !Number.isFinite(quantityRequired) ||
    !Number.isFinite(quantityAvailable) ||
    quantityRequired < 0 ||
    quantityRequired > 100000 ||
    quantityAvailable < 0 ||
    quantityAvailable > 100000
  ) {
    throw new Error("Material quantities must be non-negative numbers.");
  }
  return {
    ...inventory,
    materials: inventory.materials.map((item) =>
      item.id === materialId
        ? {
            ...item,
            quantityRequired,
            quantityAvailable,
            unit: update.unit !== undefined ? (update.unit.trim().slice(0, 24) || "unit") : item.unit,
            alternativeAcceptable:
              update.alternativeAcceptable === undefined
                ? item.alternativeAcceptable
                : update.alternativeAcceptable,
            alternativeName:
              update.alternativeName === undefined
                ? item.alternativeName
                : update.alternativeName?.trim().slice(0, 120) || null,
            consumed: update.consumed === undefined ? item.consumed : update.consumed,
            notes: update.notes !== undefined ? update.notes.trim().slice(0, 300) : item.notes,
            updatedAt: now,
          }
        : item,
    ),
    updatedAt: now,
  };
}

export function updateToolInventory(
  inventory: ResourceInventory,
  toolId: string,
  update: {
    available?: boolean;
    alternativeToolSuitable?: boolean;
    alternativeName?: string | null;
    notes?: string;
  },
  now: string,
): ResourceInventory {
  const target = inventory.tools.find((item) => item.id === toolId);
  if (!target) throw new Error("That tool is not in the build inventory.");
  return {
    ...inventory,
    tools: inventory.tools.map((item) =>
      item.id === toolId
        ? {
            ...item,
            available: update.available === undefined ? item.available : update.available,
            alternativeToolSuitable:
              update.alternativeToolSuitable === undefined
                ? item.alternativeToolSuitable
                : update.alternativeToolSuitable,
            alternativeName:
              update.alternativeName === undefined
                ? item.alternativeName
                : update.alternativeName?.trim().slice(0, 120) || null,
            notes: update.notes !== undefined ? update.notes.trim().slice(0, 300) : item.notes,
            updatedAt: now,
          }
        : item,
    ),
    updatedAt: now,
  };
}

export function missingMaterials(inventory: ResourceInventory): MaterialInventoryItem[] {
  return inventory.materials.filter((item) => {
    const status = materialResourceStatus(item);
    return status === "missing" || status === "partially-available" || status === "alternative-required";
  });
}

export function missingTools(inventory: ResourceInventory): ToolInventoryItem[] {
  return inventory.tools.filter((item) => !item.available);
}

export function missingComponents(inventory: ResourceInventory): ComponentInventoryItem[] {
  return inventory.components.filter((item) => item.quantityInstalled < item.quantityRequired);
}

export function allMissingResources(
  _project: EngineeringProject,
  inventory: ResourceInventory,
): {
  components: ComponentInventoryItem[];
  materials: MaterialInventoryItem[];
  tools: ToolInventoryItem[];
} {
  return {
    components: missingComponents(inventory),
    materials: missingMaterials(inventory),
    tools: missingTools(inventory),
  };
}

/** Affected tasks and subsystems for a component or named resource. */
export function affectedByResource(
  project: EngineeringProject,
  resource: { kind: "component"; componentId: string } | { kind: "material" | "tool"; name: string },
): { taskIds: string[]; taskTitles: string[]; subsystemIds: string[]; subsystemNames: string[] } {
  const tasks = project.buildBlueprint?.tasks ?? [];
  const affected = tasks.filter((task) => {
    if (resource.kind === "component") {
      return task.requiredComponents.includes(resource.componentId) || task.primaryComponentId === resource.componentId;
    }
    if (resource.kind === "material") {
      return task.requiredMaterials.some((item) => sameName(item, resource.name));
    }
    return task.requiredTools.some((item) => sameName(item, resource.name));
  });
  const subsystemIds = new Set<string>();
  for (const task of affected) if (task.subsystemId) subsystemIds.add(task.subsystemId);
  if (resource.kind === "component") {
    const component = project.blueprint?.components.find((item) => item.id === resource.componentId);
    if (component?.subsystemId) subsystemIds.add(component.subsystemId);
  }
  const names = new Map((project.blueprint?.subsystems ?? []).map((subsystem) => [subsystem.id, subsystem.name]));
  // Materials and tools can be used by tasks across subsystems; list the tasks' subsystems.
  const taskSubsystemIds = Array.from(subsystemIds);
  return {
    taskIds: affected.map((task) => task.id),
    taskTitles: affected.map((task) => task.title),
    subsystemIds: taskSubsystemIds,
    subsystemNames: taskSubsystemIds.map((id) => names.get(id) ?? id),
  };
}
