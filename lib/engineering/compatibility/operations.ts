import type { CatalogComponent } from "@/types/catalog";
import type { ComponentAlternativeOperation } from "@/types/compatibility";
import type { ProjectComponent } from "@/types/engineering";
import {
  applyCatalogToComponent,
  createProjectComponentFromCatalog,
} from "@/lib/catalog/project-link";

/**
 * Apply deterministic alternative operations to a component list.
 * Pure: returns a new list and never mutates the input.
 */
export function applyAlternativeOperations(
  components: ReadonlyArray<ProjectComponent>,
  operations: ReadonlyArray<ComponentAlternativeOperation>,
  catalogMap: ReadonlyMap<string, CatalogComponent>,
  makeId: (catalogId: string) => string,
): ProjectComponent[] {
  let next = components.map((component) => ({ ...component }));
  for (const operation of operations) {
    if (operation.type === "replace-component") {
      const catalog = catalogMap.get(operation.catalogComponentId);
      if (!catalog) continue;
      next = next.map((component) =>
        component.id === operation.componentId
          ? applyCatalogToComponent(component, catalog)
          : component,
      );
    } else if (operation.type === "add-component") {
      const catalog = catalogMap.get(operation.catalogComponentId);
      if (!catalog) continue;
      let id = makeId(catalog.id);
      const existingIds = new Set(next.map((component) => component.id));
      let suffix = 2;
      while (existingIds.has(id)) {
        id = `${makeId(catalog.id)}-${suffix}`;
        suffix += 1;
      }
      next.push(
        createProjectComponentFromCatalog({
          id,
          catalog,
          subsystemId: operation.subsystemId,
          purpose: operation.purpose,
        }),
      );
    } else if (operation.type === "change-quantity") {
      next = next.map((component) =>
        component.id === operation.componentId
          ? { ...component, quantity: Math.max(1, Math.round(operation.quantity)) }
          : component,
      );
    }
  }
  return next;
}

/** Create a deterministic simulation id for an added catalog component. */
export function simulationIdForCatalog(catalogId: string): string {
  return `alt-add-${catalogId}`.slice(0, 60);
}
