import type { EngineeringProject } from "@/types/project";
import { getCatalogComponent } from "@/lib/catalog/data";

/**
 * Choose the most relevant simulation model for a project from deterministic
 * project facts. Uses no AI and never changes project data.
 */
export function recommendSimulationId(project: EngineeringProject | null | undefined): string {
  if (!project) return "dc-motor";
  const components = project.blueprint?.components ?? [];
  const categories = new Set<string>();
  const textParts: string[] = [
    project.title,
    project.originalIdea ?? "",
    project.objective ?? "",
    project.desiredOutcome ?? "",
    ...(project.blueprint?.subsystems ?? []).map((item) => item.name),
  ];
  for (const component of components) {
    categories.add(component.category.toLowerCase());
    if (component.catalogComponentId) {
      const catalog = getCatalogComponent(component.catalogComponentId);
      if (catalog) categories.add(catalog.category.toLowerCase());
    }
    textParts.push(component.name);
  }
  const text = textParts.join(" ").toLowerCase();
  const has = (pattern: RegExp) => pattern.test(text);
  const hasCategory = (pattern: RegExp) =>
    Array.from(categories).some((category) => pattern.test(category));

  if (
    project.discipline === "aerospace" ||
    has(/\b(projectile|rocket|trajectory|launch|ballistic|catapult|glider|aircraft|plane|wing|flight|drone|uav|aerodynamic)\b/)
  ) {
    return "projectile";
  }
  if (has(/\b(rover|robot|vehicle|car|obstacle|navigate|line[- ]follow)\b/) || hasCategory(/wheel/)) {
    return "rover-movement";
  }
  if (hasCategory(/battery|li-?po|li-?ion/) || has(/\b(battery|runtime|endurance)\b/)) {
    return "battery-life";
  }
  if (hasCategory(/dc-motor|servo|actuator|motor/) || has(/\b(motor|servo|actuator|fan|pump)\b/)) {
    return "dc-motor";
  }
  if (
    project.discipline === "robotics-electronics" ||
    has(/\b(circuit|sensor|electronics|microcontroller|arduino)\b/)
  ) {
    return "dc-circuit";
  }
  return "dc-motor";
}
