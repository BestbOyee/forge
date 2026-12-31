import type { CatalogComponent } from "@/types/catalog";
import { CATALOG_VERSION } from "./data-helpers";
import { CONTROLLER_RECORDS } from "./records/controllers";
import { POWER_RECORDS } from "./records/power";
import { MOTION_RECORDS } from "./records/motion";
import { ENVIRONMENTAL_SENSOR_RECORDS } from "./records/sensors-environmental";
import { OTHER_SENSOR_RECORDS } from "./records/sensors-other";
import { ELECTRONICS_RECORDS } from "./records/electronics";
import { SENSOR_EXPANDED_RECORDS } from "./records/sensors-expanded";
import { MOTORS_EXPANDED_RECORDS } from "./records/motors-expanded";
import { POWER_EXPANDED_RECORDS } from "./records/power-expanded";
import { MECHANICAL_EXPANDED_RECORDS } from "./records/mechanical-expanded";
import { STRUCTURAL_EXPANDED_RECORDS } from "./records/structural-expanded";
import { ROBOTICS_EXPANDED_RECORDS } from "./records/robotics-expanded";
import { AEROSPACE_EXPANDED_RECORDS } from "./records/aerospace-expanded";
import { ENVIRONMENTAL_EXPANDED_RECORDS } from "./records/environmental-expanded";
import { TOOLS_EXPANDED_RECORDS } from "./records/tools-expanded";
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
  ...ELECTRONICS_RECORDS,
  ...SENSOR_EXPANDED_RECORDS,
  ...MOTORS_EXPANDED_RECORDS,
  ...POWER_EXPANDED_RECORDS,
  ...MECHANICAL_EXPANDED_RECORDS,
  ...STRUCTURAL_EXPANDED_RECORDS,
  ...ROBOTICS_EXPANDED_RECORDS,
  ...AEROSPACE_EXPANDED_RECORDS,
  ...ENVIRONMENTAL_EXPANDED_RECORDS,
  ...TOOLS_EXPANDED_RECORDS,
  ...GENERIC_RECORDS,
];

export const CATALOG_BY_ID: ReadonlyMap<string, CatalogComponent> = new Map(
  CATALOG_COMPONENTS.map((component) => [component.id, component]),
);

export function getCatalogComponent(id: string | null | undefined): CatalogComponent | null {
  if (!id) return null;
  return CATALOG_BY_ID.get(id) ?? null;
}
