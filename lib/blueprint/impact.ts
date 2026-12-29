import type {
  AffectedTaskEntry,
  BlueprintArchitectureSection,
  BlueprintResourceSection,
  BlueprintStage,
  BuildBlueprint,
  BuildTask,
  ChangeImpactReport,
  CompletedTaskImpact,
  CompletedTaskValidity,
  LearningChangeEntry,
  LearningRequirement,
  ProposedChange,
} from "@/types/blueprint";
import type { ProjectCompatibilityReport, CompatibilitySummary } from "@/types/compatibility";
import type { EngineeringProject } from "@/types/project";
import type { ProjectComponent } from "@/types/engineering";
import { getCatalogComponent } from "@/lib/catalog/data";
import { evaluateProjectCompatibility } from "@/lib/engineering/compatibility";
import { createId } from "@/lib/utils/id";
import { computeTaskStatuses, tasksToDependencies } from "./dependencies";

/* -------------------------------------------------------------------------- */
/* Deterministic task signatures                                              */
/* -------------------------------------------------------------------------- */

/**
 * Signature of the deterministic content of a task. Status, notes, AI
 * guidance, completion fields, and timestamps are intentionally excluded so
 * that student work never looks like a task-content change.
 */
export function deterministicTaskSignature(task: BuildTask): string {
  return JSON.stringify({
    title: task.title,
    description: task.description,
    purpose: task.purpose,
    stageId: task.stageId,
    subsystemId: task.subsystemId,
    subsystemName: task.subsystemName,
    scope: task.scope,
    primaryComponentId: task.primaryComponentId,
    requiredComponents: task.requiredComponents,
    requiredTools: task.requiredTools,
    requiredMaterials: task.requiredMaterials,
    requiredSkills: task.requiredSkills,
    requiredSoftware: task.requiredSoftware,
    resources: task.resources.map((resource) => ({
      kind: resource.kind,
      name: resource.name,
      componentId: resource.componentId ?? null,
      quantity: resource.quantity ?? null,
      available: resource.available,
      note: resource.note ?? null,
    })),
    estimatedDurationHours: task.estimatedDurationHours,
    prerequisiteTaskIds: [...task.prerequisiteTaskIds].sort(),
    instructions: task.instructions,
    expectedResult: task.expectedResult,
    completionCriteria: task.completionCriteria,
    verification: task.verification,
    commonProblems: task.commonProblems,
    safetyConsiderations: task.safetyConsiderations,
    learningRequirementIds: [...task.learningRequirementIds].sort(),
    documentationBasis: task.documentationBasis,
    documentationNotes: task.documentationNotes,
    missingInformation: task.missingInformation,
  });
}

/** Copy student-owned fields from an old task onto a new task revision. */
export function carryStudentWork(
  oldTask: BuildTask,
  newTask: BuildTask,
  options: { contentChanged: boolean; now: string },
): BuildTask {
  const { contentChanged, now } = options;
  return {
    ...newTask,
    // Student-owned state is never reset by regeneration.
    status:
      oldTask.status === "completed" ||
      oldTask.status === "in-progress" ||
      oldTask.status === "needs-revision"
        ? oldTask.status
        : oldTask.status === "blocked" && oldTask.blockedReason
          ? "blocked"
          : newTask.status,
    notes: oldTask.notes.map((note) => ({ ...note })),
    completedAt: oldTask.completedAt ?? null,
    completedValidity: oldTask.completedValidity ?? null,
    validityReason: oldTask.validityReason ?? null,
    aiGuidance: contentChanged ? null : (oldTask.aiGuidance ?? null),
    progressPercent: oldTask.progressPercent ?? null,
    progressNote: oldTask.progressNote ?? null,
    blockedReason: oldTask.blockedReason ?? null,
    revisionReason: oldTask.revisionReason ?? null,
    updatedAt: contentChanged ? now : oldTask.updatedAt ?? null,
  };
}

/* -------------------------------------------------------------------------- */
/* Small helpers                                                              */
/* -------------------------------------------------------------------------- */

function uniqueStrings(items: ReadonlyArray<string>): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of items) {
    const trimmed = item.trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(trimmed);
  }
  return out;
}

function compatibilityOf(project: EngineeringProject, timestamp: string): ProjectCompatibilityReport | null {
  if (!project.blueprint) return null;
  if (project.compatibility) return project.compatibility;
  return evaluateProjectCompatibility({
    projectId: project.id,
    title: project.title,
    components: project.blueprint.components ?? [],
    subsystems: project.blueprint.subsystems ?? [],
    availableSoftware: project.availableSoftware ?? [],
    availableTools: project.availableTools,
    availableMaterials: project.availableMaterials,
    budget: project.budget,
    generatedAt: timestamp,
  });
}

function summaryLine(summary: CompatibilitySummary): string {
  return `${summary.compatible} compatible, ${summary.conditional} with conditions, ${summary.incompatible} incompatible, ${summary.unknown} unknown`;
}

function statusText(status: string): string {
  if (status === "compatible-with-conditions") return "compatible with conditions";
  return status.replace(/-/g, " ");
}

/* -------------------------------------------------------------------------- */
/* Change descriptions                                                        */
/* -------------------------------------------------------------------------- */

export interface DescribedChange {
  title: string;
  summary: string;
}

export function describeProposedChange(
  project: EngineeringProject,
  change: ProposedChange,
): DescribedChange {
  const components = project.blueprint?.components ?? [];
  const componentById = new Map(components.map((component) => [component.id, component]));
  const subsystemName = (id: string | null | undefined) =>
    id ? project.blueprint?.subsystems.find((subsystem) => subsystem.id === id)?.name ?? id : null;

  switch (change.kind) {
    case "replace-component": {
      const current = componentById.get(change.componentId);
      const previousCatalog = getCatalogComponent(current?.catalogComponentId);
      const nextCatalog = getCatalogComponent(change.catalogComponentId);
      const fromName = current?.name ?? change.componentId;
      const toName = nextCatalog?.name ?? change.catalogComponentId;
      return {
        title: `Replace ${fromName} with ${toName}`,
        summary: current?.catalogComponentId
          ? `Change the catalog selection for project component "${fromName}" from ${previousCatalog?.name ?? current.catalogComponentId} to ${toName}.`
          : `Link project component "${fromName}" to catalog part ${toName}.`,
      };
    }
    case "add-component": {
      const catalog = getCatalogComponent(change.catalogComponentId);
      const name = catalog?.name ?? change.catalogComponentId;
      const subsystem = subsystemName(change.subsystemId);
      return {
        title: `Add ${name}`,
        summary: `Add catalog component ${name}${subsystem ? ` to the "${subsystem}" subsystem` : " without a subsystem assignment"}.`,
      };
    }
    case "remove-component": {
      const current = componentById.get(change.componentId);
      return {
        title: `Remove ${current?.name ?? change.componentId}`,
        summary: `Remove "${current?.name ?? change.componentId}" from the selected project components.`,
      };
    }
    case "assign-subsystem": {
      const current = componentById.get(change.componentId);
      const subsystem = subsystemName(change.subsystemId);
      return {
        title: subsystem
          ? `Move ${current?.name ?? change.componentId} to ${subsystem}`
          : `Unassign ${current?.name ?? change.componentId} from its subsystem`,
        summary: subsystem
          ? `Assign "${current?.name ?? change.componentId}" to subsystem "${subsystem}".`
          : `Remove the subsystem assignment from "${current?.name ?? change.componentId}".`,
      };
    }
    case "apply-compatibility-alternative": {
      const alternative = project.compatibility?.alternatives.find(
        (item) => item.id === change.alternativeId,
      );
      return {
        title: alternative ? `Apply recommendation: ${alternative.title}` : "Apply compatibility recommendation",
        summary:
          alternative?.summary ??
          "Apply the selected deterministic compatibility recommendation to the project components.",
      };
    }
    case "restore-component-history": {
      const record = (project.componentHistory ?? []).find((item) => item.id === change.historyId);
      return {
        title: "Restore an earlier component setup",
        summary: record
          ? `Restore components from history: ${record.summary}`
          : "Restore the component configuration saved in an earlier history record.",
      };
    }
    case "budget":
      return {
        title: change.budget == null ? "Remove the budget limit" : `Change budget to $${change.budget}`,
        summary:
          change.budget == null
            ? "Clear the project budget limit. Budget feasibility becomes unknown until a budget is set."
            : `Set the project budget to $${change.budget} and recalculate budget feasibility.`,
      };
    case "tools": {
      const before = new Set(project.availableTools.map((item) => item.toLowerCase()));
      const after = new Set(change.availableTools.map((item) => item.toLowerCase()));
      const added = change.availableTools.filter((item) => !before.has(item.toLowerCase()));
      const removed = project.availableTools.filter((item) => !after.has(item.toLowerCase()));
      return {
        title: "Update available tools",
        summary: `Tools changed: ${[
          ...(added.length > 0 ? [`added ${added.join(", ")}`] : []),
          ...(removed.length > 0 ? [`removed ${removed.join(", ")}`] : []),
        ].join("; ") || "no net change"}. Feasibility will be recalculated.`,
      };
    }
    case "materials": {
      const before = new Set(project.availableMaterials.map((item) => item.toLowerCase()));
      const after = new Set(change.availableMaterials.map((item) => item.toLowerCase()));
      const added = change.availableMaterials.filter((item) => !before.has(item.toLowerCase()));
      const removed = project.availableMaterials.filter((item) => !after.has(item.toLowerCase()));
      return {
        title: "Update available materials",
        summary: `Materials changed: ${[
          ...(added.length > 0 ? [`added ${added.join(", ")}`] : []),
          ...(removed.length > 0 ? [`removed ${removed.join(", ")}`] : []),
        ].join("; ") || "no net change"}. Feasibility will be recalculated.`,
      };
    }
    case "requirements": {
      const parts: string[] = [];
      if (change.objective !== undefined && change.objective !== project.objective) {
        parts.push(`objective changed to "${change.objective}"`);
      }
      if (change.desiredOutcome !== undefined && change.desiredOutcome !== project.desiredOutcome) {
        parts.push(`desired outcome changed to "${change.desiredOutcome || "(cleared)"}"`);
      }
      return {
        title: "Update project requirements",
        summary: `Update the project requirements${parts.length > 0 ? `: ${parts.join("; ")}` : ""}. Feasibility and affected tasks will be updated.`,
      };
    }
    case "settings": {
      const parts: string[] = [];
      if (change.title !== undefined && change.title !== project.title) parts.push(`title "${change.title}"`);
      if (change.objective !== undefined && change.objective !== project.objective) parts.push("objective");
      if (change.desiredOutcome !== undefined && change.desiredOutcome !== project.desiredOutcome) parts.push("desired outcome");
      if (change.budget !== undefined && change.budget !== project.budget) {
        parts.push(change.budget == null ? "budget limit removed" : `budget $${change.budget}`);
      }
      if (change.availableTools !== undefined) parts.push("available tools");
      if (change.availableMaterials !== undefined) parts.push("available materials");
      return {
        title: "Update project settings",
        summary: `Update ${parts.length > 0 ? parts.join(", ") : "project settings"}. Deterministic feasibility, compatibility, affected tasks, and recorded evidence will be recalculated.`,
      };
    }
    case "alternative": {
      const alternative = (project.alternatives ?? []).find((item) => item.id === change.alternativeId);
      return {
        title: `Switch to engineering alternative: ${alternative?.name ?? change.alternativeId}`,
        summary:
          alternative?.summary ??
          "Activate the selected engineering alternative and recalculate compatibility, feasibility, and the build plan.",
      };
    }
    case "restore-original":
      return {
        title: "Restore the original design",
        summary: "Return to the preserved original blueprint and recalculate compatibility, feasibility, and the build plan.",
      };
  }
}

/* -------------------------------------------------------------------------- */
/* Resource and component diffs                                               */
/* -------------------------------------------------------------------------- */

function componentTotal(resources: BlueprintResourceSection): number | null {
  if (resources.components.length === 0) return 0;
  let total = 0;
  let known = 0;
  for (const line of resources.components) {
    if (line.estimatedCost == null) continue;
    total += line.estimatedCost * line.quantity;
    known += 1;
  }
  return known > 0 ? Math.round(total * 100) / 100 : null;
}

function resourceChanges(
  oldBlueprint: BuildBlueprint | null,
  nextBlueprint: BuildBlueprint,
): string[] {
  if (!oldBlueprint) return ["The initial build resource list is created with this blueprint."];
  const changes: string[] = [];
  const before = oldBlueprint.resources;
  const after = nextBlueprint.resources;
  const beforeComponents = new Map(before.components.map((line) => [line.componentId, line]));
  const afterComponents = new Map(after.components.map((line) => [line.componentId, line]));

  for (const line of after.components) {
    const prev = beforeComponents.get(line.componentId);
    if (!prev) {
      changes.push(`Added component: ${line.name}${line.quantity > 1 ? ` ×${line.quantity}` : ""}.`);
    } else if (prev.name !== line.name) {
      changes.push(`Component changed: ${prev.name} → ${line.name}.`);
    } else if (prev.quantity !== line.quantity) {
      changes.push(`Component quantity changed: ${line.name} (${prev.quantity} → ${line.quantity}).`);
    }
    if (prev && prev.estimatedCost !== line.estimatedCost) {
      changes.push(
        `Estimated cost changed for ${line.name}: ${prev.estimatedCost != null ? `$${prev.estimatedCost}` : "unknown"} → ${line.estimatedCost != null ? `$${line.estimatedCost}` : "unknown"}.`,
      );
    }
  }
  for (const line of before.components) {
    if (!afterComponents.has(line.componentId)) {
      changes.push(`Removed component: ${line.name}.`);
    }
  }
  const diffList = (beforeList: string[], afterList: string[], label: string) => {
    const beforeSet = new Set(beforeList.map((item) => item.toLowerCase()));
    const afterSet = new Set(afterList.map((item) => item.toLowerCase()));
    for (const item of afterList) {
      if (!beforeSet.has(item.toLowerCase())) changes.push(`Added ${label}: ${item}.`);
    }
    for (const item of beforeList) {
      if (!afterSet.has(item.toLowerCase())) changes.push(`Removed ${label}: ${item}.`);
    }
  };
  diffList(before.tools, after.tools, "tool");
  diffList(before.materials, after.materials, "material");
  diffList(before.software, after.software, "software");
  diffList(before.missingResources, after.missingResources, "missing resource");
  diffList(before.technicalKnowledge, after.technicalKnowledge, "technical knowledge area");

  const costBefore = componentTotal(before);
  const costAfter = componentTotal(after);
  if (costBefore !== costAfter) {
    changes.push(
      `Known component estimate total changed from ${costBefore != null ? `$${costBefore.toFixed(2)}` : "unknown"} to ${costAfter != null ? `$${costAfter.toFixed(2)}` : "unknown"} (rough estimates, not supplier quotes).`,
    );
  }
  return uniqueStrings(changes).slice(0, 16);
}

function changedComponentIds(
  project: EngineeringProject,
  nextProject: EngineeringProject,
): { added: Set<string>; removed: Set<string>; modified: Set<string>; all: Set<string> } {
  const before = new Map(
    (project.blueprint?.components ?? []).map((component) => [component.id, component]),
  );
  const after = new Map(
    (nextProject.blueprint?.components ?? []).map((component) => [component.id, component]),
  );
  const added = new Set<string>();
  const removed = new Set<string>();
  const modified = new Set<string>();
  for (const [id, component] of after) {
    const prev = before.get(id);
    if (!prev) added.add(id);
    else if (JSON.stringify(prev) !== JSON.stringify(component)) modified.add(id);
  }
  for (const id of before.keys()) {
    if (!after.has(id)) removed.add(id);
  }
  const all = new Set([...added, ...removed, ...modified]);
  return { added, removed, modified, all };
}

/* -------------------------------------------------------------------------- */
/* Task diff and completed-task classification                                */
/* -------------------------------------------------------------------------- */

type ChangeContext = {
  project: EngineeringProject;
  nextProject: EngineeringProject;
  change: ProposedChange;
  oldBlueprint: BuildBlueprint | null;
  nextBlueprint: BuildBlueprint;
  oldNameById: Map<string, string>;
  newNameById: Map<string, string>;
  componentDiff: { added: Set<string>; removed: Set<string>; modified: Set<string>; all: Set<string> };
  compatibilityBefore: ProjectCompatibilityReport | null;
  compatibilityAfter: ProjectCompatibilityReport | null;
};

function namesFor(ids: string[], map: Map<string, string>): string {
  return ids.map((id) => `"${map.get(id) ?? id}"`).join(", ");
}

function changedTaskReason(
  oldTask: BuildTask,
  newTask: BuildTask,
  ctx: ChangeContext,
): string {
  const changed = ctx.componentDiff.all;
  const primaryChanged = oldTask.primaryComponentId ?? null;
  if (primaryChanged && changed.has(primaryChanged)) {
    const oldName = ctx.oldNameById.get(primaryChanged) ?? primaryChanged;
    const newName = ctx.newNameById.get(primaryChanged) ?? oldName;
    if (!ctx.newNameById.has(primaryChanged)) {
      return `Previously covered the removed component "${oldName}".`;
    }
    if (ctx.componentDiff.added.has(primaryChanged)) {
      return `Now covers the added component "${newName}".`;
    }
    if (newName !== oldName) {
      return `Uses changed component "${oldName}" (now "${newName}").`;
    }
    return `Details for component "${oldName}" changed (specifications, documentation, or compatibility data).`;
  }
  if ((oldTask.primaryComponentId ?? null) !== (newTask.primaryComponentId ?? null)) {
    const oldPrimary = oldTask.primaryComponentId
      ? `"${ctx.oldNameById.get(oldTask.primaryComponentId) ?? oldTask.primaryComponentId}"`
      : "no primary component";
    const newPrimary = newTask.primaryComponentId
      ? `"${ctx.newNameById.get(newTask.primaryComponentId) ?? newTask.primaryComponentId}"`
      : "no primary component";
    return `Primary component changed from ${oldPrimary} to ${newPrimary}.`;
  }
  const addedRequired = newTask.requiredComponents.filter(
    (id) => !oldTask.requiredComponents.includes(id),
  );
  const removedRequired = oldTask.requiredComponents.filter(
    (id) => !newTask.requiredComponents.includes(id),
  );
  if (addedRequired.length > 0 || removedRequired.length > 0) {
    const parts: string[] = [];
    if (addedRequired.length > 0) {
      parts.push(`now covers ${namesFor(addedRequired, ctx.newNameById)}`);
    }
    if (removedRequired.length > 0) {
      parts.push(`no longer covers ${namesFor(removedRequired, ctx.oldNameById)}`);
    }
    return `Required components changed: ${parts.join("; ")}.`;
  }
  if (oldTask.subsystemId !== newTask.subsystemId) {
    const fromLabel = oldTask.subsystemId
      ? `"${oldTask.subsystemName ?? oldTask.subsystemId}"`
      : "no subsystem";
    const toLabel = newTask.subsystemId
      ? `"${newTask.subsystemName ?? newTask.subsystemId}"`
      : "no subsystem";
    return `Subsystem assignment changed from ${fromLabel} to ${toLabel}.`;
  }
  if (
    JSON.stringify([...oldTask.prerequisiteTaskIds].sort()) !==
    JSON.stringify([...newTask.prerequisiteTaskIds].sort())
  ) {
    return "Prerequisite dependencies changed.";
  }
  const contentFieldsChanged =
    oldTask.title !== newTask.title ||
    oldTask.description !== newTask.description ||
    oldTask.purpose !== newTask.purpose ||
    JSON.stringify(oldTask.instructions) !== JSON.stringify(newTask.instructions) ||
    oldTask.expectedResult !== newTask.expectedResult ||
    JSON.stringify(oldTask.completionCriteria) !== JSON.stringify(newTask.completionCriteria) ||
    JSON.stringify(oldTask.verification) !== JSON.stringify(newTask.verification) ||
    JSON.stringify(oldTask.commonProblems) !== JSON.stringify(newTask.commonProblems) ||
    JSON.stringify(oldTask.safetyConsiderations) !== JSON.stringify(newTask.safetyConsiderations) ||
    JSON.stringify(oldTask.documentationNotes) !== JSON.stringify(newTask.documentationNotes) ||
    JSON.stringify(oldTask.missingInformation) !== JSON.stringify(newTask.missingInformation);
  if (contentFieldsChanged) {
    if (oldTask.scope === "prepare" && /requirement/i.test(oldTask.title)) {
      return "Project requirements or constraints changed.";
    }
    if (oldTask.scope === "prepare" && /inspect/i.test(oldTask.title)) {
      return "Component, budget, tool, or material details changed.";
    }
    if (oldTask.scope === "integration") {
      return "Integration connections or compatibility details changed.";
    }
    if (oldTask.scope === "final-test") {
      return "Final verification requirements changed.";
    }
    if (oldTask.scope === "verify") {
      return "Stage verification details changed.";
    }
    if (
      oldTask.scope === "stage" &&
      /^\s*design|layout|plan|sketch/i.test(oldTask.title)
    ) {
      return "Design task guidance changed with the updated project.";
    }
    return "Technical instructions or component details changed.";
  }
  if (
    JSON.stringify([...oldTask.learningRequirementIds].sort()) !==
    JSON.stringify([...newTask.learningRequirementIds].sort())
  ) {
    return "Related learning concepts changed.";
  }
  if (JSON.stringify(oldTask.resources) !== JSON.stringify(newTask.resources)) {
    return "Required resources or their availability changed.";
  }
  if (oldTask.estimatedDurationHours !== newTask.estimatedDurationHours) {
    return "Estimated duration changed.";
  }
  return "Task details changed after regeneration.";
}

function classifyCompletedTask(
  oldTask: BuildTask,
  newTask: BuildTask | null,
  ctx: ChangeContext,
  signatureSame: boolean,
): CompletedTaskImpact {
  const changeKind = ctx.change.kind;
  if (!newTask) {
    return {
      taskId: oldTask.id,
      title: oldTask.title,
      validity: "no-longer-relevant",
      reason:
        "This task is no longer generated by the updated plan. Its completion history and notes are retained, and it is marked as no longer relevant.",
    };
  }
  if (signatureSame) {
    if (
      oldTask.completedValidity === "must-be-repeated" ||
      oldTask.completedValidity === "no-longer-relevant" ||
      oldTask.completedValidity === "requires-verification"
    ) {
      return {
        taskId: oldTask.id,
        title: oldTask.title,
        validity: oldTask.completedValidity,
        reason:
          oldTask.validityReason ??
          `This task was already marked "${oldTask.completedValidity.replace(/-/g, " ")}" before this change.`,
      };
    }
    return {
      taskId: oldTask.id,
      title: oldTask.title,
      validity: "still-valid",
      reason: "Unchanged by this proposed change; completed work, notes, and history stay valid.",
    };
  }

  const primary = oldTask.primaryComponentId ?? null;
  const nextPrimary = newTask.primaryComponentId ?? null;
  if (primary && ctx.componentDiff.all.has(primary)) {
    const oldName = ctx.oldNameById.get(primary) ?? primary;
    const newName = ctx.newNameById.get(primary) ?? oldName;
    return {
      taskId: oldTask.id,
      title: oldTask.title,
      validity: "must-be-repeated",
      reason:
        newName !== oldName
          ? `The completed work used the replaced component "${oldName}" (now "${newName}"). Repeat or redo this work for the new component.`
          : `The component "${oldName}" used by this completed task changed in specification, documentation, or configuration. Repeat or redo the work to match it.`,
    };
  }
  if (primary !== nextPrimary) {
    if (primary && ctx.componentDiff.removed.has(primary)) {
      return {
        taskId: oldTask.id,
        title: oldTask.title,
        validity: "no-longer-relevant",
        reason: `The component "${ctx.oldNameById.get(primary) ?? primary}" this task covered was removed. The completed work is kept as history.`,
      };
    }
    return {
      taskId: oldTask.id,
      title: oldTask.title,
      validity: "must-be-repeated",
      reason: "This task now targets a different primary component; the completed work no longer matches it.",
    };
  }

  if (changeKind === "requirements" || changeKind === "settings") {
    if (oldTask.scope === "prepare" && /requirement/i.test(oldTask.title)) {
      return {
        taskId: oldTask.id,
        title: oldTask.title,
        validity: "must-be-repeated",
        reason: "Project requirements changed after this task was completed. Review the new requirements and repeat this work.",
      };
    }
    return {
      taskId: oldTask.id,
      title: oldTask.title,
      validity: "requires-verification",
      reason: "Project requirements changed. Verify that the completed work still satisfies the updated plan.",
    };
  }
  if (changeKind === "budget" || changeKind === "tools" || changeKind === "materials") {
    return {
      taskId: oldTask.id,
      title: oldTask.title,
      validity: "requires-verification",
      reason: "Project constraints or available resources changed. Check that the completed work and its assumptions still apply.",
    };
  }
  if (oldTask.subsystemId !== newTask.subsystemId) {
    return {
      taskId: oldTask.id,
      title: oldTask.title,
      validity: "requires-verification",
      reason: "The subsystem assignment changed. Confirm the completed work still fits the updated subsystem.",
    };
  }
  const removedRequired = oldTask.requiredComponents.filter(
    (id) => !newTask.requiredComponents.includes(id),
  );
  if (removedRequired.length > 0) {
    return {
      taskId: oldTask.id,
      title: oldTask.title,
      validity: "requires-verification",
      reason: `The task no longer covers ${namesFor(removedRequired, ctx.oldNameById)}. Verify the remaining completed work still meets the updated task.`,
    };
  }
  return {
    taskId: oldTask.id,
    title: oldTask.title,
    validity: "requires-verification",
    reason: "The task's instructions, components, dependencies, or verification changed. Re-check the completed work against the updated task.",
  };
}

/* -------------------------------------------------------------------------- */
/* Compatibility, feasibility, and learning diffs                             */
/* -------------------------------------------------------------------------- */

function resultSignature(result: ProjectCompatibilityReport["results"][number]): string {
  return JSON.stringify({
    id: result.id,
    dimension: result.dimension,
    status: result.status,
    ruleId: result.ruleId,
    title: result.title,
    summary: result.summary,
    explanation: result.explanation,
    nextSteps: result.nextSteps,
    components: result.components.map((component) => ({
      id: component.id,
      name: component.name,
      catalogComponentId: component.catalogComponentId,
    })),
    subsystemIds: result.subsystemIds,
    relevantSpecs: result.relevantSpecs,
    evidenceStatus: result.evidenceStatus,
    severity: result.severity,
  });
}

function affectedCompatibilityResultIds(
  before: ProjectCompatibilityReport | null,
  after: ProjectCompatibilityReport | null,
): string[] {
  if (!before || !after) return [];
  const beforeById = new Map(before.results.map((result) => [result.id, result]));
  const afterById = new Map(after.results.map((result) => [result.id, result]));
  const ids = new Set<string>();
  for (const result of after.results) {
    const prev = beforeById.get(result.id);
    if (!prev || resultSignature(prev) !== resultSignature(result)) ids.add(result.id);
  }
  for (const result of before.results) {
    if (!afterById.has(result.id)) ids.add(result.id);
  }
  return [...ids].sort();
}

function learningChanges(
  before: LearningRequirement[],
  after: LearningRequirement[],
): LearningChangeEntry[] {
  const beforeById = new Map(before.map((item) => [item.id, item]));
  const afterById = new Map(after.map((item) => [item.id, item]));
  const changes: LearningChangeEntry[] = [];
  for (const requirement of after) {
    const prev = beforeById.get(requirement.id);
    if (!prev) {
      changes.push({
        id: requirement.id,
        concept: requirement.concept,
        reason: "Added because the updated project now needs this concept.",
        action: "add",
      });
    } else {
      const sig = (item: LearningRequirement) =>
        JSON.stringify({
          concept: item.concept,
          explanation: item.explanation,
          whyItMatters: item.whyItMatters,
          prerequisiteConcepts: item.prerequisiteConcepts,
          suggestedActivity: item.suggestedActivity,
          relatedTaskIds: [...item.relatedTaskIds].sort(),
          difficulty: item.difficulty,
        });
      if (sig(prev) !== sig(requirement)) {
        changes.push({
          id: requirement.id,
          concept: requirement.concept,
          reason: "Explanation, difficulty, or related tasks updated for the revised project.",
          action: "update",
        });
      }
    }
  }
  for (const requirement of before) {
    if (!afterById.has(requirement.id)) {
      changes.push({
        id: requirement.id,
        concept: requirement.concept,
        reason: "No longer required by the updated project plan.",
        action: "remove",
      });
    }
  }
  return changes;
}

function unaffectedSummary(
  unaffectedTaskIds: string[],
  nextBlueprint: BuildBlueprint,
): string[] {
  if (unaffectedTaskIds.length === 0) {
    return ["Every existing task is affected by this change."];
  }
  const byStage = new Map<string, number>();
  for (const taskId of unaffectedTaskIds) {
    const task = nextBlueprint.tasks.find((item) => item.id === taskId);
    if (!task) continue;
    const title = nextBlueprint.stages.find((stage) => stage.id === task.stageId)?.title ?? "Other tasks";
    byStage.set(title, (byStage.get(title) ?? 0) + 1);
  }
  return [
    `Preserved without regeneration: ${unaffectedTaskIds.length} unaffected task${unaffectedTaskIds.length === 1 ? "" : "s"}.`,
    ...[...byStage.entries()]
      .slice(0, 6)
      .map(([title, count]) => `${title}: ${count} unchanged task${count === 1 ? "" : "s"}.`),
    "Unchanged tasks keep their current status, notes, and AI guidance.",
  ];
}

/* -------------------------------------------------------------------------- */
/* Main impact report builder                                                 */
/* -------------------------------------------------------------------------- */

export interface ImpactAnalysisInput {
  project: EngineeringProject;
  nextProject: EngineeringProject;
  change: ProposedChange;
  oldBlueprint: BuildBlueprint | null;
  nextBlueprint: BuildBlueprint;
  timestamp?: string;
}

export function buildChangeImpactReport(input: ImpactAnalysisInput): ChangeImpactReport {
  const timestamp = input.timestamp ?? new Date().toISOString();
  const { project, nextProject, change, oldBlueprint, nextBlueprint } = input;
  const described = describeProposedChange(project, change);

  const oldTasks = oldBlueprint?.tasks ?? [];
  const nextTasks = nextBlueprint.tasks;
  const oldTaskById = new Map(oldTasks.map((task) => [task.id, task]));
  const nextTaskById = new Map(nextTasks.map((task) => [task.id, task]));
  const oldNameById = new Map(
    (project.blueprint?.components ?? []).map((component) => [component.id, component.name]),
  );
  const newNameById = new Map(
    (nextProject.blueprint?.components ?? []).map((component) => [component.id, component.name]),
  );
  const componentDiff = changedComponentIds(project, nextProject);
  const compatibilityBefore = compatibilityOf(project, timestamp);
  const compatibilityAfter = compatibilityOf(nextProject, timestamp);

  const ctx: ChangeContext = {
    project,
    nextProject,
    change,
    oldBlueprint,
    nextBlueprint,
    oldNameById,
    newNameById,
    componentDiff,
    compatibilityBefore,
    compatibilityAfter,
  };

  const affectedTasks: AffectedTaskEntry[] = [];
  const unaffectedTaskIds: string[] = [];
  const completedTaskImpact: CompletedTaskImpact[] = [];

  // Removed tasks first (old order).
  for (const oldTask of oldTasks) {
    if (nextTaskById.has(oldTask.id)) continue;
    affectedTasks.push({
      taskId: oldTask.id,
      title: oldTask.title,
      reason:
        oldTask.status === "completed"
          ? "Task is no longer generated. Its completed work and notes are retained as no longer relevant."
          : "Task is no longer required by the updated project.",
      action: "remove",
    });
  }

  // New and changed tasks, in new plan order.
  for (const newTask of nextTasks) {
    const oldTask = oldTaskById.get(newTask.id);
    if (!oldTask) {
      let reason: string;
      if (newTask.primaryComponentId && componentDiff.added.has(newTask.primaryComponentId)) {
        reason = `New task generated for added component "${newNameById.get(newTask.primaryComponentId) ?? newTask.primaryComponentId}".`;
      } else if (
        newTask.requiredComponents.some((id) => componentDiff.added.has(id))
      ) {
        const additions = newTask.requiredComponents.filter((id) => componentDiff.added.has(id));
        reason = `New task covering added component${additions.length === 1 ? "" : "s"} ${namesFor(additions, newNameById)}.`;
      } else if (newTask.scope === "prepare") {
        reason = "New preparation step required by the updated project.";
      } else if (newTask.scope === "verify") {
        reason = "New stage verification step required by the updated plan.";
      } else {
        reason = "New task required by the updated project configuration.";
      }
      affectedTasks.push({
        taskId: newTask.id,
        title: newTask.title,
        reason,
        action: "add",
      });
      continue;
    }
    const signatureSame =
      deterministicTaskSignature(oldTask) === deterministicTaskSignature(newTask);
    if (signatureSame) {
      unaffectedTaskIds.push(oldTask.id);
    } else {
      affectedTasks.push({
        taskId: newTask.id,
        title: newTask.title,
        reason: changedTaskReason(oldTask, newTask, ctx),
        action: "update",
      });
    }
    if (oldTask.status === "completed") {
      completedTaskImpact.push(
        classifyCompletedTask(oldTask, newTask, ctx, signatureSame),
      );
    }
  }

  // Completed tasks that are no longer generated.
  for (const oldTask of oldTasks) {
    if (oldTask.status !== "completed" || nextTaskById.has(oldTask.id)) continue;
    completedTaskImpact.push(classifyCompletedTask(oldTask, null, ctx, false));
  }

  // Learning pathway changes.
  const learningBefore = oldBlueprint?.learningPathway ?? [];
  const learning: LearningChangeEntry[] = learningChanges(
    learningBefore,
    nextBlueprint.learningPathway,
  );

  // Affected component/subsystem ids from the project data diff.
  const componentIds = [...componentDiff.all];
  const subsystemIds = new Set<string>();
  for (const componentId of componentIds) {
    const before = (project.blueprint?.components ?? []).find((item) => item.id === componentId);
    const after = (nextProject.blueprint?.components ?? []).find((item) => item.id === componentId);
    if (before?.subsystemId) subsystemIds.add(before.subsystemId);
    if (after?.subsystemId) subsystemIds.add(after.subsystemId);
  }

  const affectedResultIds = affectedCompatibilityResultIds(compatibilityBefore, compatibilityAfter);
  let compatibilityChange: ChangeImpactReport["compatibilityChange"] = null;
  if (compatibilityBefore && compatibilityAfter) {
    const changedSummary = JSON.stringify(compatibilityBefore.summary) !== JSON.stringify(compatibilityAfter.summary);
    const summary =
      affectedResultIds.length === 0 && !changedSummary
        ? "Compatibility results are unchanged by this proposal."
        : `Compatibility results: ${affectedResultIds.length} affected. Before: ${summaryLine(compatibilityBefore.summary)}. After: ${summaryLine(compatibilityAfter.summary)}.`;
    compatibilityChange = {
      affectedResultIds,
      before: compatibilityBefore.summary,
      after: compatibilityAfter.summary,
      summary,
    };
  }

  let feasibilityChange: ChangeImpactReport["feasibilityChange"] = null;
  const feasibilityBefore = project.feasibility ?? null;
  const feasibilityAfter = nextProject.feasibility ?? null;
  if (feasibilityBefore && feasibilityAfter) {
    const beforeStatus = feasibilityBefore.overallAssessment.status;
    const afterStatus = feasibilityAfter.overallAssessment.status;
    feasibilityChange = {
      beforeStatus,
      afterStatus,
      summary:
        beforeStatus === afterStatus
          ? `Feasibility remains ${statusText(afterStatus)}: ${feasibilityAfter.overallAssessment.summary}`
          : `Feasibility changes from ${statusText(beforeStatus)} to ${statusText(afterStatus)}: ${feasibilityAfter.overallAssessment.summary}`,
    };
  }

  const resources = resourceChanges(oldBlueprint, nextBlueprint);

  const report: ChangeImpactReport = {
    id: createId("impact"),
    generatedAt: timestamp,
    change,
    changeTitle: described.title,
    summary: `${described.summary} ${affectedTasks.length} task${affectedTasks.length === 1 ? "" : "s"} affected, ${unaffectedTaskIds.length} unchanged.`,
    affected: {
      tasks: affectedTasks,
      learning,
      compatibilityResultIds: affectedResultIds,
      componentIds,
      subsystemIds: [...subsystemIds],
    },
    unaffectedTaskIds,
    unaffectedSummary: unaffectedSummary(unaffectedTaskIds, nextBlueprint),
    completedTaskImpact,
    compatibilityChange,
    feasibilityChange,
    resourceChanges: resources,
    requiresApproval: true,
    approvalPrompt:
      "Review the affected tasks, completed work, resources, compatibility, and feasibility changes. Nothing is saved until you approve this change.",
  };
  return report;
}

/* -------------------------------------------------------------------------- */
/* Merge helpers used after approval                                          */
/* -------------------------------------------------------------------------- */

export interface MergedBlueprintResult {
  blueprint: BuildBlueprint;
  retainedCompletedTaskIds: string[];
  droppedTaskIds: string[];
  historyDrafts: {
    taskId: string;
    taskTitle: string;
    type: "created" | "updated" | "removed" | "invalidated";
    previousStatus: BuildTask["status"] | null;
    nextStatus: BuildTask["status"] | null;
    validity: CompletedTaskValidity | null;
    note: string | null;
  }[];
}

/**
 * Merge a generated next blueprint with student work from the old blueprint.
 * Unaffected tasks stay as they were. Changed tasks keep their status, notes,
 * and AI guidance where appropriate. Completed tasks that disappear are kept
 * as no-longer-relevant records instead of being erased.
 */
export function mergeBlueprintWithHistory(
  oldBlueprint: BuildBlueprint | null,
  nextBlueprint: BuildBlueprint,
  report: ChangeImpactReport,
  options: { now: string; revision: number },
): MergedBlueprintResult {
  const { now, revision } = options;
  const oldTasks = oldBlueprint?.tasks ?? [];
  const oldById = new Map(oldTasks.map((task) => [task.id, task]));
  const nextById = new Map(nextBlueprint.tasks.map((task) => [task.id, task]));
  const validityById = new Map(
    report.completedTaskImpact.map((impact) => [impact.taskId, impact]),
  );
  const affectedById = new Map(report.affected.tasks.map((task) => [task.taskId, task]));
  const historyDrafts: MergedBlueprintResult["historyDrafts"] = [];

  const mergedTasks: BuildTask[] = nextBlueprint.tasks.map((newTask) => {
    const oldTask = oldById.get(newTask.id);
    if (!oldTask) {
      historyDrafts.push({
        taskId: newTask.id,
        taskTitle: newTask.title,
        type: "created",
        previousStatus: null,
        nextStatus: newTask.status,
        validity: null,
        note: affectedById.get(newTask.id)?.reason ?? `Added in blueprint revision ${revision}.`,
      });
      return newTask;
    }
    const contentChanged =
      deterministicTaskSignature(oldTask) !== deterministicTaskSignature(newTask);
    if (!contentChanged) {
      // Keep the original object untouched (status, notes, guidance, history).
      return { ...oldTask };
    }
    const carried = carryStudentWork(oldTask, newTask, { contentChanged, now });
    if (carried.status === "completed") {
      const impact = validityById.get(newTask.id);
      if (impact) {
        carried.completedValidity = impact.validity;
        carried.validityReason =
          impact.validity === "still-valid" ? null : impact.reason;
        if (impact.validity !== "still-valid" && impact.validity !== oldTask.completedValidity) {
          historyDrafts.push({
            taskId: newTask.id,
            taskTitle: newTask.title,
            type: "invalidated",
            previousStatus: oldTask.status,
            nextStatus: carried.status,
            validity: impact.validity,
            note: impact.reason,
          });
        } else if (impact.validity !== "still-valid" && oldTask.validityReason !== impact.reason) {
          historyDrafts.push({
            taskId: newTask.id,
            taskTitle: newTask.title,
            type: "invalidated",
            previousStatus: oldTask.status,
            nextStatus: carried.status,
            validity: impact.validity,
            note: impact.reason,
          });
        }
      } else {
        carried.completedValidity = "requires-verification";
        carried.validityReason = "Task content changed; re-check completed work.";
      }
    } else {
      historyDrafts.push({
        taskId: newTask.id,
        taskTitle: newTask.title,
        type: "updated",
        previousStatus: oldTask.status,
        nextStatus: carried.status,
        validity: null,
        note: affectedById.get(newTask.id)?.reason ?? "Task details updated after an approved project change.",
      });
    }
    return carried;
  });

  const droppedTaskIds: string[] = [];
  const retainedCompletedTaskIds: string[] = [];

  // Old tasks that disappeared: drop incomplete ones; retain completed ones.
  for (const oldTask of oldTasks) {
    if (nextById.has(oldTask.id)) continue;
    if (oldTask.status === "completed") {
      const impact = validityById.get(oldTask.id);
      const retainedReason =
        impact?.reason ??
        "This completed task is no longer part of the updated plan. Its history is retained.";
      const retained: BuildTask = {
        ...oldTask,
        notes: oldTask.notes.map((note) => ({ ...note })),
        prerequisiteTaskIds: [],
        completedValidity: "no-longer-relevant",
        validityReason: retainedReason,
        updatedAt: now,
      };
      mergedTasks.push(retained);
      retainedCompletedTaskIds.push(oldTask.id);
      historyDrafts.push({
        taskId: oldTask.id,
        taskTitle: oldTask.title,
        type: "invalidated",
        previousStatus: oldTask.status,
        nextStatus: "completed",
        validity: "no-longer-relevant",
        note: retainedReason,
      });
    } else {
      droppedTaskIds.push(oldTask.id);
      historyDrafts.push({
        taskId: oldTask.id,
        taskTitle: oldTask.title,
        type: "removed",
        previousStatus: oldTask.status,
        nextStatus: null,
        validity: null,
        note: affectedById.get(oldTask.id)?.reason ?? "Task removed by an approved project change.",
      });
    }
  }

  const retainedSet = new Set(retainedCompletedTaskIds);
  const droppedSet = new Set(droppedTaskIds);
  const mergedTaskIds = new Set(mergedTasks.map((task) => task.id));

  // Keep stage task lists consistent; retained completed tasks go back to their
  // original stage when it still exists, otherwise into a history stage.
  const nextStages: BlueprintStage[] = nextBlueprint.stages.map((stage) => ({
    ...stage,
    taskIds: stage.taskIds.filter((id) => mergedTaskIds.has(id) && !retainedSet.has(id)),
  }));
  const stageById = new Map(nextStages.map((stage) => [stage.id, stage]));
  const orphanRetained: BuildTask[] = [];
  for (const taskId of retainedCompletedTaskIds) {
    const task = mergedTasks.find((item) => item.id === taskId);
    if (!task) continue;
    const stage = stageById.get(task.stageId);
    if (stage) {
      stage.taskIds.push(taskId);
    } else {
      orphanRetained.push(task);
    }
  }
  if (orphanRetained.length > 0) {
    const usedStageIds = new Set(nextStages.map((stage) => stage.id));
    let historyStageId = "bb-stage-preserved-work";
    let suffix = 2;
    while (usedStageIds.has(historyStageId)) {
      historyStageId = `bb-stage-preserved-work-${suffix}`;
      suffix += 1;
    }
    const historyStage: BlueprintStage = {
      id: historyStageId,
      title: "Preserved completed work",
      description:
        "Completed tasks retained from earlier blueprint revisions that are no longer part of the active build plan.",
      order: nextStages.reduce((max, stage) => Math.max(max, stage.order), 0) + 1,
      sourceStageId: null,
      taskIds: orphanRetained.map((task) => task.id),
      prerequisiteStageIds: [],
      estimatedDurationHours: null,
    };
    nextStages.push(historyStage);
    for (const task of orphanRetained) {
      // Keep the task's historical stageId; the history stage groups it in the UI.
      void task;
    }
  }
  // Ensure stage task lists contain no IDs that were dropped.
  for (const stage of nextStages) {
    stage.taskIds = stage.taskIds.filter((id) => !droppedSet.has(id) && mergedTaskIds.has(id));
    // Recompute stage duration when tasks changed (retained historical tasks do not add active hours).
    const activeStageTasks = stage.taskIds
      .map((id) => mergedTasks.find((task) => task.id === id))
      .filter((task): task is BuildTask => task != null && !retainedSet.has(task.id));
    if (activeStageTasks.length > 0 && activeStageTasks.some((task) => task.estimatedDurationHours != null)) {
      stage.estimatedDurationHours =
        Math.round(
          activeStageTasks.reduce((sum, task) => sum + (task.estimatedDurationHours ?? 0), 0) * 10,
        ) / 10;
    }
  }
  // Remove empty stages that lost all their non-retained tasks only if they were newly generated? Keep stages as structural.

  const blueprint: BuildBlueprint = {
    ...nextBlueprint,
    revision,
    generatedAt: now,
    changeSummary: report.summary,
    stages: nextStages,
    tasks: mergedTasks,
    taskDependencies: [],
  };

  // Rebuild dependencies and statuses from merged tasks.
  blueprint.taskDependencies = tasksToDependencies(mergedTasks, nextBlueprint.taskDependencies);
  const { tasks: withStatus } = computeTaskStatuses(mergedTasks);
  blueprint.tasks = withStatus;

  return {
    blueprint,
    retainedCompletedTaskIds,
    droppedTaskIds,
    historyDrafts,
  };
}

/** Architecture helper kept for callers that build architecture views. */
export function architectureIsEmpty(section: BlueprintArchitectureSection): boolean {
  return section.components.length === 0 && section.subsystems.length === 0;
}

/** Component helper for deterministic component diffs in tests. */
export function findChangedComponentIds(
  before: ReadonlyArray<ProjectComponent>,
  after: ReadonlyArray<ProjectComponent>,
): string[] {
  const beforeById = new Map(before.map((component) => [component.id, component]));
  const afterById = new Map(after.map((component) => [component.id, component]));
  const changed: string[] = [];
  for (const [id, component] of afterById) {
    const prev = beforeById.get(id);
    if (!prev || JSON.stringify(prev) !== JSON.stringify(component)) changed.push(id);
  }
  for (const id of beforeById.keys()) {
    if (!afterById.has(id)) changed.push(id);
  }
  return changed;
}
