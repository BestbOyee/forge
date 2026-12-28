/**
 * Construction stages and detailed task instructions derived from the actual
 * Phase 4 build blueprint, project components, and catalog records.
 */

import type { EngineeringProject } from "@/types/project";
import type { BuildTask } from "@/types/blueprint";
import type {
  ComponentInventoryItem,
  ConstructionInstructionView,
  ConstructionStage,
  ResourceInventory,
} from "@/types/build";
import { getCatalogComponent } from "@/lib/catalog/data";
import { getBlueprintStageProgress } from "@/lib/blueprint/progress";
import { ensureBuildWorkspace } from "./workspace";
import { componentResourceStatus, componentCompatibilitySummary } from "./resources";
import { uniqueStrings } from "./shared";

export const SUPERVISION_HAZARD_PATTERN =
  /\b(mains|wall\s+(outlet|socket)|high[- ]voltage|soldering|laser|propeller|rotor|blade|rocket|pressure|chemical|lithium|lipo|li-ion|battery pack|smoke|burn|overheat|shock)\b/i;
const EXPLICIT_SUPERVISION_PATTERN = /\b(supervis\w*|qualified adult|adult supervision|teacher|mentor)\b/i;

export function textRequiresSupervision(text: string): boolean {
  return SUPERVISION_HAZARD_PATTERN.test(text) || EXPLICIT_SUPERVISION_PATTERN.test(text);
}

export function taskRequiresSupervision(task: Pick<BuildTask, "safetyConsiderations" | "requiredTools" | "instructions" | "title">, project: EngineeringProject): boolean {
  if (project.blueprint?.safetyStatus === "supervision-advised") return true;
  if (project.blueprint?.safetyStatus === "restricted") return true;
  const text = [task.title, ...task.safetyConsiderations, ...task.requiredTools, ...task.instructions].join(" ");
  return textRequiresSupervision(text);
}

function visibilityScore(task: BuildTask): number {
  if (task.status === "completed") return 5;
  if (task.status === "needs-revision") return 0;
  if (task.status === "in-progress") return 1;
  if (task.status === "ready") return 2;
  if (task.status === "blocked") return 4;
  return 3;
}

export function deriveConstructionStages(
  project: EngineeringProject,
  inventoryInput?: ResourceInventory,
): ConstructionStage[] {
  const blueprint = project.buildBlueprint;
  if (!blueprint) return [];
  const workspace = ensureBuildWorkspace(project);
  const inventory = inventoryInput ?? workspace.inventory;
  const componentItems = new Map(inventory.components.map((item) => [item.componentId, item]));
  const projectComponents = new Map((project.blueprint?.components ?? []).map((item) => [item.id, item]));
  const stageProgress = new Map(
    getBlueprintStageProgress(blueprint.stages, blueprint.tasks).map((item) => [item.stageId, item]),
  );
  const stageTitles = new Map(blueprint.stages.map((stage) => [stage.id, stage.title]));
  const subsystemNames = new Map((project.blueprint?.subsystems ?? []).map((subsystem) => [subsystem.id, subsystem.name]));

  return [...blueprint.stages]
    .sort((a, b) => a.order - b.order)
    .map((stage) => {
      const tasks = stage.taskIds
        .map((taskId) => blueprint.tasks.find((task) => task.id === taskId))
        .filter((task): task is BuildTask => task != null);
      const progress = stageProgress.get(stage.id);
      const subsystemIds = uniqueStrings(
        tasks.map((task) => task.subsystemId).filter((id): id is string => Boolean(id)),
      );
      const requiredComponentIds = uniqueStrings(
        tasks.flatMap((task) => [...task.requiredComponents, ...(task.primaryComponentId ? [task.primaryComponentId] : [])]),
      );
      const requiredComponents = requiredComponentIds.map((id) => {
        const component = projectComponents.get(id);
        const item: ComponentInventoryItem | undefined = componentItems.get(id);
        return {
          id,
          name: component?.name ?? item?.name ?? `Component ${id}`,
          quantity: component?.quantity ?? item?.quantityRequired ?? 1,
          status: item ? componentResourceStatus(item) : ("missing" as const),
        };
      });
      const stageSafety = uniqueStrings([
        ...tasks.flatMap((task) => task.safetyConsiderations),
        ...(project.blueprint?.safetyNotes ?? []),
      ]);
      const supervisionRequired =
        project.blueprint?.safetyStatus === "supervision-advised" ||
        project.blueprint?.safetyStatus === "restricted" ||
        tasks.some((task) => taskRequiresSupervision(task, project));
      const completionCriteria = uniqueStrings(
        tasks.flatMap((task) => task.completionCriteria).slice(0, 12),
      );
      const totalTasks = progress?.totalTasks ?? tasks.length;
      const completedTasks = tasks.filter((task) => task.status === "completed").length;
      return {
        id: `cstage-${stage.id}`,
        stageId: stage.id,
        title: stage.title,
        objective: stage.description || tasks[0]?.purpose || `Complete ${stage.title}.`,
        description: stage.description,
        order: stage.order,
        subsystemIds,
        subsystemNames: subsystemIds.map((id) => subsystemNames.get(id) ?? id),
        requiredComponents,
        requiredTools: uniqueStrings(tasks.flatMap((task) => task.requiredTools)),
        requiredMaterials: uniqueStrings(tasks.flatMap((task) => task.requiredMaterials)),
        prerequisiteStageIds: [...stage.prerequisiteStageIds],
        prerequisiteStageTitles: stage.prerequisiteStageIds.map((id) => stageTitles.get(id) ?? id),
        taskIds: [...stage.taskIds],
        expectedOutcome:
          tasks[0]?.expectedResult ||
          (project.blueprint?.stages.find((item) => item.id === stage.sourceStageId)?.expectedResult ?? stage.description),
        completionCriteria:
          completionCriteria.length > 0
            ? completionCriteria
            : [project.blueprint?.stages.find((item) => item.id === stage.sourceStageId)?.completionCriteria?.join("; ") ?? `Complete all tasks in ${stage.title}.`],
        safetyConsiderations: stageSafety.length > 0 ? stageSafety : ["Follow the component documentation and your school safety rules."],
        supervisionRequired,
        status: progress?.status ?? (tasks.length === 0 ? "not-started" : tasks[0].status),
        totalTasks,
        completedTasks,
        progressPercent: totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0,
        estimatedDurationHours:
          progress?.estimatedDurationHours ??
          (tasks.some((task) => task.estimatedDurationHours != null)
            ? Math.round(tasks.reduce((total, task) => total + (task.estimatedDurationHours ?? 0), 0) * 10) / 10
            : stage.estimatedDurationHours),
      };
    });
}

/** Ordered tasks for the Build Workspace, showing most actionable first inside each stage. */
export function orderedStageTasks(project: EngineeringProject, stageId: string): BuildTask[] {
  const blueprint = project.buildBlueprint;
  if (!blueprint) return [];
  const stage = blueprint.stages.find((item) => item.id === stageId);
  if (!stage) return [];
  return stage.taskIds
    .map((taskId) => blueprint.tasks.find((task) => task.id === taskId))
    .filter((task): task is BuildTask => task != null)
    .sort((a, b) => visibilityScore(a) - visibilityScore(b));
}

export function constructionInstructionView(
  project: EngineeringProject,
  taskId: string,
): ConstructionInstructionView | null {
  const blueprint = project.buildBlueprint;
  if (!blueprint) return null;
  const task = blueprint.tasks.find((item) => item.id === taskId);
  if (!task) return null;
  const stage = blueprint.stages.find((item) => item.taskIds.includes(task.id)) ?? null;
  const missingByComponent = new Map<string, string[]>();
  for (const item of project.compatibility?.missingSpecifications ?? []) {
    missingByComponent.set(
      item.componentId,
      uniqueStrings([...(missingByComponent.get(item.componentId) ?? []), ...item.missing]),
    );
  }
  const catalogMissing = (catalogComponentId: string | null | undefined): string[] => {
    const catalog = getCatalogComponent(catalogComponentId);
    if (!catalog) return ["No catalog documentation is linked."];
    return [];
  };
  const projectComponents = project.blueprint?.components ?? [];
  const components = uniqueStrings([
    ...task.requiredComponents,
    ...(task.primaryComponentId ? [task.primaryComponentId] : []),
  ])
    .map((componentId) => {
      const component = projectComponents.find((item) => item.id === componentId);
      if (!component) return null;
      const catalog = getCatalogComponent(component.catalogComponentId ?? null);
      const missingInformation = uniqueStrings([
        ...(missingByComponent.get(component.id) ?? []),
        ...catalogMissing(component.catalogComponentId),
        ...(component.verificationStatus === "verified" ? [] : ["Specification verification status is not verified."]),
      ]);
      return {
        id: component.id,
        name: component.name,
        quantity: component.quantity,
        catalogComponentId: component.catalogComponentId ?? null,
        verificationStatus: component.verificationStatus,
        specificationNotes: [
          ...(catalog
            ? [
                `Catalog record: ${catalog.name}${catalog.model ? ` (${catalog.model})` : ""} — verification: ${catalog.verificationStatus}.`,
                ...catalog.verificationNotes.slice(0, 2),
              ]
            : []),
          ...component.specifications,
        ].slice(0, 10),
        missingInformation,
        compatibilitySummary: componentCompatibilitySummary(project, component.id),
      };
    })
    .filter((item): item is NonNullable<typeof item> => item != null);
  const prerequisites = task.prerequisiteTaskIds.map((id) => {
    const prerequisite = blueprint.tasks.find((item) => item.id === id);
    return {
      id,
      title: prerequisite?.title ?? `Missing prerequisite (${id})`,
      status: prerequisite?.status ?? ("not-started" as const),
    };
  });
  const safetyPrecautions = uniqueStrings([
    ...task.safetyConsiderations,
    ...(project.blueprint?.safetyNotes ?? []),
    ...(taskRequiresSupervision(task, project)
      ? ["Ask a teacher, mentor, or qualified adult to supervise this step."]
      : []),
  ]);
  const missingInformation = uniqueStrings([
    ...task.missingInformation,
    ...components.flatMap((item) => item.missingInformation.map((text) => `${item.name}: ${text}`)),
  ]);
  return {
    taskId: task.id,
    title: task.title,
    whatBuilding: task.description || task.title,
    whyThisMatters: task.purpose,
    stageTitle: stage?.title ?? null,
    subsystemName: task.subsystemName,
    status: task.status,
    components,
    materials: [...task.requiredMaterials],
    tools: [...task.requiredTools],
    prerequisites,
    procedure: [...task.instructions],
    expectedResult: task.expectedResult,
    verification: {
      procedure: [...task.verification.procedure],
      expectedObservation: task.verification.expectedObservation,
      failureConditions: [...task.verification.failureConditions],
      troubleshooting: [...task.verification.troubleshooting],
    },
    commonMistakes: [...task.commonProblems],
    troubleshooting: [...task.verification.troubleshooting],
    safetyPrecautions,
    supervisionRequired: taskRequiresSupervision(task, project),
    documentationBasis: task.documentationBasis,
    documentationNotes: [...task.documentationNotes],
    missingInformation,
    notes: task.notes.map((note) => ({ ...note })),
    progressPercent: task.progressPercent ?? null,
    blockedReason: task.blockedReason ?? null,
    revisionReason: task.revisionReason ?? null,
  };
}
