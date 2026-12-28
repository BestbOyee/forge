import type {
  BlueprintGuidanceComponentContext,
  BlueprintGuidanceContext,
  BlueprintGuidanceTaskContext,
} from "@/types/ai";
import type { EngineeringProject } from "@/types/project";
import type { CompatibilitySummary } from "@/types/compatibility";
import { evaluateProjectCompatibility } from "@/lib/engineering/compatibility";
import { getCatalogComponent } from "@/lib/catalog/data";
import { catalogRoleForComponent } from "./learning";

function uniqueStrings(items: string[]): string[] {
  return Array.from(new Set(items.map((item) => item.trim()).filter(Boolean)));
}

/**
 * Build the request payload for POST /api/ai/blueprint-guidance from the real
 * project data and the deterministic build task(s). Only deterministic task
 * content is sent; nothing here asks AI to decide status or compatibility.
 */
export function buildBlueprintGuidanceContext(
  project: EngineeringProject,
  taskIds: string[],
): BlueprintGuidanceContext | null {
  if (!project.blueprint || !project.buildBlueprint) return null;
  const tasks = taskIds
    .map((id) => project.buildBlueprint!.tasks.find((task) => task.id === id))
    .filter((task): task is NonNullable<typeof task> => task != null)
    .slice(0, 4);
  if (tasks.length === 0) return null;

  const projectComponents = project.blueprint.components ?? [];
  const componentById = new Map(projectComponents.map((component) => [component.id, component]));
  const taskById = new Map(project.buildBlueprint.tasks.map((task) => [task.id, task]));
  const compatibility =
    project.compatibility ??
    evaluateProjectCompatibility({
      projectId: project.id,
      title: project.title,
      components: projectComponents,
      subsystems: project.blueprint.subsystems ?? [],
      availableSoftware: project.availableSoftware ?? [],
      availableTools: project.availableTools,
      availableMaterials: project.availableMaterials,
      budget: project.budget,
      generatedAt: new Date().toISOString(),
    });
  const missingByComponent = new Map<string, string[]>();
  for (const item of compatibility.missingSpecifications ?? []) {
    missingByComponent.set(
      item.componentId,
      uniqueStrings([...(missingByComponent.get(item.componentId) ?? []), ...item.missing]),
    );
  }

  const toComponentContext = (
    componentId: string,
  ): BlueprintGuidanceComponentContext | null => {
    const component = componentById.get(componentId);
    if (!component) return null;
    const catalog = getCatalogComponent(component.catalogComponentId);
    const documentationSources = catalog
      ? catalog.sources.map(
          (source) => `${source.title} — ${source.publisher} (${source.type})`,
        )
      : [];
    const missingInformation = uniqueStrings([
      ...(missingByComponent.get(component.id) ?? []),
      ...(catalog ? [] : ["No catalog documentation is linked for this component."]),
      ...(component.verificationStatus === "verified"
        ? []
        : [`Component specifications are marked ${component.verificationStatus}.`]),
    ]);
    return {
      name: component.name,
      catalogComponentId: component.catalogComponentId ?? null,
      verificationStatus: component.verificationStatus,
      role: catalogRoleForComponent(component, catalog),
      purpose: component.purpose || catalog?.primaryFunction || "Purpose not recorded.",
      specificationNotes:
        component.specifications.length > 0
          ? component.specifications.slice(0, 8)
          : catalog?.operatingRequirements.slice(0, 6) ?? [],
      documentationSources: documentationSources.slice(0, 5),
      missingInformation: missingInformation.slice(0, 6),
    };
  };

  const taskContexts: BlueprintGuidanceTaskContext[] = tasks.map((task) => {
    const componentIds = task.requiredComponents.filter((id) => componentById.has(id));
    const components = componentIds
      .map(toComponentContext)
      .filter((item): item is BlueprintGuidanceComponentContext => item != null);
    return {
      id: task.id,
      title: task.title,
      scope: task.scope,
      subsystemName: task.subsystemName,
      purpose: task.purpose,
      requiredComponentNames: components.map((component) => component.name),
      components: components.slice(0, 8),
      prerequisiteTitles: task.prerequisiteTaskIds
        .map((id) => taskById.get(id)?.title)
        .filter((title): title is string => Boolean(title)),
      instructions: task.instructions.slice(0, 12),
      expectedResult: task.expectedResult,
      completionCriteria: task.completionCriteria.slice(0, 8),
      verification: {
        procedure: task.verification.procedure.slice(0, 8),
        expectedObservation: task.verification.expectedObservation,
        failureConditions: task.verification.failureConditions.slice(0, 6),
        troubleshooting: task.verification.troubleshooting.slice(0, 6),
      },
      commonProblems: task.commonProblems.slice(0, 8),
      safetyConsiderations: task.safetyConsiderations.slice(0, 6),
      documentationBasis: task.documentationBasis,
      documentationNotes: task.documentationNotes.slice(0, 8),
      missingInformation: uniqueStrings([
        ...task.missingInformation,
        ...components.flatMap((component) => component.missingInformation),
      ]).slice(0, 10),
    };
  });

  const summary: CompatibilitySummary = compatibility.summary;
  const compatibilityContext: BlueprintGuidanceContext["compatibility"] = compatibility
    ? {
          status:
            summary.incompatible > 0
              ? "conflict"
              : summary.conditional > 0 || summary.unknown > 0
                ? "conditional"
                : "pass",
          summaryText: `${summary.compatible} compatible, ${summary.conditional} conditional, ${summary.incompatible} incompatible, ${summary.unknown} unknown`,
          summary,
          issueResults: compatibility.results
            .filter((result) => result.status !== "compatible")
            .slice(0, 15)
            .map((result) => ({
              title: result.title,
              status: result.status,
              dimension: result.dimension,
              summary: result.summary,
              nextSteps: result.nextSteps.slice(0, 3),
            })),
        }
      : null;

  return {
    projectTitle: project.title,
    experienceLevel: project.experienceLevel,
    discipline: project.discipline,
    objective: project.objective,
    safetyStatus: project.blueprint.safetyStatus ?? "standard",
    safetyNotes: [...(project.blueprint.safetyNotes ?? [])].slice(0, 8),
    compatibility: compatibilityContext,
    tasks: taskContexts,
  };
}
