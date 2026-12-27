import type { EngineeringBlueprint } from "@/types/engineering";

export interface BlueprintIntegrityIssue {
  code:
    | "DUPLICATE_ID"
    | "BROKEN_REFERENCE"
    | "INVALID_QUANTITY"
    | "INVALID_COST"
    | "INVALID_DURATION"
    | "EMPTY_COLLECTION";
  path: string;
  message: string;
}

/**
 * Deterministic structural checks on a normalized blueprint.
 * Returns an empty array when the blueprint is internally consistent.
 */
export function validateBlueprintIntegrity(
  blueprint: EngineeringBlueprint,
): BlueprintIntegrityIssue[] {
  const issues: BlueprintIntegrityIssue[] = [];

  if (blueprint.subsystems.length === 0) {
    issues.push({
      code: "EMPTY_COLLECTION",
      path: "subsystems",
      message: "A blueprint needs at least one subsystem.",
    });
  }
  if (blueprint.components.length === 0) {
    issues.push({
      code: "EMPTY_COLLECTION",
      path: "components",
      message: "A blueprint needs at least one component.",
    });
  }
  if (blueprint.stages.length === 0) {
    issues.push({
      code: "EMPTY_COLLECTION",
      path: "stages",
      message: "A blueprint needs at least one build stage.",
    });
  }

  const subsystemIds = new Set<string>();
  blueprint.subsystems.forEach((subsystem, index) => {
    if (subsystemIds.has(subsystem.id)) {
      issues.push({
        code: "DUPLICATE_ID",
        path: `subsystems[${index}].id`,
        message: `Duplicate subsystem id "${subsystem.id}".`,
      });
    }
    subsystemIds.add(subsystem.id);
  });
  blueprint.subsystems.forEach((subsystem, index) => {
    for (const dependency of subsystem.dependencies) {
      if (!subsystemIds.has(dependency) || dependency === subsystem.id) {
        issues.push({
          code: "BROKEN_REFERENCE",
          path: `subsystems[${index}].dependencies`,
          message: `Subsystem "${subsystem.id}" references unknown dependency "${dependency}".`,
        });
      }
    }
  });

  const componentIds = new Set<string>();
  blueprint.components.forEach((component, index) => {
    if (componentIds.has(component.id)) {
      issues.push({
        code: "DUPLICATE_ID",
        path: `components[${index}].id`,
        message: `Duplicate component id "${component.id}".`,
      });
    }
    componentIds.add(component.id);

    if (!Number.isInteger(component.quantity) || component.quantity < 1) {
      issues.push({
        code: "INVALID_QUANTITY",
        path: `components[${index}].quantity`,
        message: `Component "${component.id}" has an invalid quantity.`,
      });
    }
    if (
      component.estimatedCost != null &&
      (!Number.isFinite(component.estimatedCost) || component.estimatedCost < 0)
    ) {
      issues.push({
        code: "INVALID_COST",
        path: `components[${index}].estimatedCost`,
        message: `Component "${component.id}" has an invalid cost estimate.`,
      });
    }
  });

  const stageIds = new Set<string>();
  blueprint.stages.forEach((stage, index) => {
    if (stageIds.has(stage.id)) {
      issues.push({
        code: "DUPLICATE_ID",
        path: `stages[${index}].id`,
        message: `Duplicate stage id "${stage.id}".`,
      });
    }
    stageIds.add(stage.id);

    if (
      stage.estimatedDurationHours != null &&
      (!Number.isFinite(stage.estimatedDurationHours) || stage.estimatedDurationHours <= 0)
    ) {
      issues.push({
        code: "INVALID_DURATION",
        path: `stages[${index}].estimatedDurationHours`,
        message: `Stage "${stage.id}" has an invalid duration estimate.`,
      });
    }
    for (const componentId of stage.requiredComponents) {
      if (!componentIds.has(componentId)) {
        issues.push({
          code: "BROKEN_REFERENCE",
          path: `stages[${index}].requiredComponents`,
          message: `Stage "${stage.id}" references unknown component "${componentId}".`,
        });
      }
    }
  });

  return issues;
}
