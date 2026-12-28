import type { CatalogComponent } from "@/types/catalog";
import { CATALOG_VERSION } from "./data-helpers";
import { CONTROLLER_RECORDS } from "./records/controllers";
import { POWER_RECORDS } from "./records/power";
import { MOTION_RECORDS } from "./records/motion";
import { ENVIRONMENTAL_SENSOR_RECORDS } from "./records/sensors-environmental";
import { OTHER_SENSOR_RECORDS } from "./records/sensors-other";
import { GENERIC_RECORDS } from "./records/generic";

export { CATALOG_VERSION };

/**
 * Initial FORGE component catalog.
 *
 * Stored as typed data, separate from the compatibility rules and from
 * project-specific selections. Every record lists its verification status
 * and sources. Generic records are explicitly unverified.
 */
export const CATALOG_COMPONENTS: CatalogComponent[] = [
  ...CONTROLLER_RECORDS,
  ...POWER_RECORDS,
  ...MOTION_RECORDS,
  ...ENVIRONMENTAL_SENSOR_RECORDS,
  ...OTHER_SENSOR_RECORDS,
  ...GENERIC_RECORDS,
];

export const CATALOG_BY_ID: ReadonlyMap<string, CatalogComponent> = new Map(
  CATALOG_COMPONENTS.map((component) => [component.id, component]),
);

export function getCatalogComponent(id: string | null | undefined): CatalogComponent | null {
  if (!id) return null;
  return CATALOG_BY_ID.get(id) ?? null;
}
