import type {
  BuildBlueprint,
  BuildTask,
  TaskHistoryEntry,
} from "@/types/blueprint";
import type { EngineeringProject } from "@/types/project";
import type { ProjectComponent } from "@/types/engineering";
import type {
  StudioDesign,
  StudioDesignChangeRecord,
  StudioDesignRevision,
} from "@/types/studio";
import { createProjectComponentFromCatalog } from "@/lib/catalog/project-link";
import { rerunProjectCompatibility } from "@/lib/projects/workflow";
import { generateBuildBlueprint } from "@/lib/blueprint/generate";
import {
  carryStudentWork,
  deterministicTaskSignature,
} from "@/lib/blueprint/impact";
import {
  computeTaskStatuses,
  sanitizePrerequisites,
  tasksToDependencies,
} from "@/lib/blueprint/dependencies";
import { ensureBuildWorkspace } from "@/lib/build/workspace";
import { SIMULATION_REVIEW_STAGE_ID } from "@/lib/studio/simulation/roadmap";
import { normalizeStudioDesign } from "@/lib/studio/design";
import { getStudioCatalogComponent } from "@/lib/studio/library";
import {
  buildChangeRecord,
  compareDesignRevisions,
  createDesignRevision,
  describeDesignDiff,
  diffStudioDesigns,
  normalizeDesignChangeHistory,
  normalizeDesignRevisions,
  type StudioDesignDiff,
} from "@/lib/studio/revisions";

export interface SynchronizeStudioDesignOptions {
  now?: string;
  explicitRevision?: boolean;
  revisionLabel?: string;
}

export interface SynchronizeStudioDesignResult {
  project: EngineeringProject;
  design: StudioDesign;
  change: StudioDesignChangeRecord | null;
  revision: StudioDesignRevision | null;
  revisions: StudioDesignRevision[];
  newBuildTaskIds: string[];
  reviewTaskIds: string[];
  reviewReasons: string[];
}

function uniqueStrings(items: ReadonlyArray<string>): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of items) {
    if (!item || seen.has(item)) continue;
    seen.add(item);
    result.push(item);
  }
  return result;
}

function uniqueRevisionId(base: string, used: Set<string>): string {
  let id = base.slice(0, 180);
  let suffix = 2;
  while (used.has(id)) {
    id = `${base.slice(0, 170)}-${suffix}`;
    suffix += 1;
  }
  used.add(id);
  return id;
}

function displayNameForInstance(catalogComponentId: string): string {
  return getStudioCatalogComponent(catalogComponentId)?.name ?? catalogComponentId;
}

function taskComponentIds(task: BuildTask): string[] {
  return task.componentInstanceIds ?? task.requiredComponents ?? [];
}

function annotateFreshTask(task: BuildTask, instanceIds: ReadonlySet<string>): BuildTask {
  const ids = uniqueStrings([
    ...(task.primaryComponentId && instanceIds.has(task.primaryComponentId)
      ? [task.primaryComponentId]
      : []),
    ...(task.requiredComponents ?? []).filter((id) => instanceIds.has(id)),
  ]);
  return { ...task, componentInstanceIds: ids };
}

function annotateExistingTasks(
  tasks: BuildTask[],
  instanceIds: ReadonlySet<string>,
): BuildTask[] {
  let changed = false;
  const annotated = tasks.map((task) => {
    if (task.componentInstanceIds != null) return task;
    const ids = uniqueStrings([
      ...(task.primaryComponentId && instanceIds.has(task.primaryComponentId)
        ? [task.primaryComponentId]
        : []),
      ...(task.requiredComponents ?? []).filter((id) => instanceIds.has(id)),
    ]);
    changed = true;
    return { ...task, componentInstanceIds: ids };
  });
  return changed ? annotated : tasks;
}

function mapInstancesToProjectComponents(
  design: StudioDesign,
  existingComponents: ReadonlyArray<ProjectComponent>,
): ProjectComponent[] {
  const existingById = new Map(existingComponents.map((component) => [component.id, component]));
  return design.components.map((instance) => {
    const existing = existingById.get(instance.id);
    const catalog = getStudioCatalogComponent(instance.catalogComponentId);
    if (catalog) {
      const created = createProjectComponentFromCatalog({
        id: instance.id,
        catalog,
        subsystemId: existing?.subsystemId ?? null,
        purpose: existing?.purpose,
        quantity: 1,
      });
      return {
        ...created,
        // Keep student-owned metadata that is not derived from the catalog.
        ...(existing?.whyNeeded ? { whyNeeded: existing.whyNeeded } : {}),
      };
    }
    if (existing) {
      return {
        ...existing,
        id: instance.id,
        catalogComponentId: instance.catalogComponentId,
        quantity: 1,
      };
    }
    return {
      id: instance.id,
      name: instance.catalogComponentId || "Unlinked component",
      category: "other",
      quantity: 1,
      purpose: "Part placed in the 3D assembly. Verify its catalog record and specifications.",
      subsystemId: null,
      estimatedCost: null,
      costBasis: null,
      specifications: [],
      compatibilityRequirements: [],
      supportingComponents: [],
      verificationStatus: "unverified",
      catalogComponentId: instance.catalogComponentId,
    };
  });
}

interface ReconcileResult {
  tasks: BuildTask[];
  history: TaskHistoryEntry[];
  newTaskIds: string[];
  reviewTaskIds: string[];
  reviewReasons: string[];
}

function reconcileBuildTasks(args: {
  oldTasks: BuildTask[];
  freshTasks: BuildTask[];
  diff: StudioDesignDiff;
  design: StudioDesign;
  now: string;
  revision: number;
  extraChangedReasons: ReadonlyMap<string, string>;
}): ReconcileResult {
  const { oldTasks, freshTasks, diff, design, now, revision, extraChangedReasons } = args;
  const oldById = new Map(oldTasks.map((task) => [task.id, task]));
  const freshById = new Map(freshTasks.map((task) => [task.id, task]));
  const instanceNameById = new Map(
    design.components.map((instance) => [
      instance.id,
      displayNameForInstance(instance.catalogComponentId),
    ]),
  );

  const changedReasons = new Map<string, string>(extraChangedReasons);
  for (const item of diff.replaced) {
    changedReasons.set(
      item.instanceId,
      `Replaced "${item.beforeName}" with "${item.afterName}". Review work that uses this component.`,
    );
  }
  for (const item of diff.removed) {
    const name = displayNameForInstance(item.catalogComponentId);
    changedReasons.set(
      item.id,
      `Removed "${name}" from the assembly. Review work that uses this component.`,
    );
  }
  for (const id of diff.configurationChangedInstanceIds) {
    if (changedReasons.has(id)) continue;
    changedReasons.set(
      id,
      `Configuration changed for "${instanceNameById.get(id) ?? id}". Review work that uses this component.`,
    );
  }
  const addedNames = diff.added.map((item) =>
    displayNameForInstance(item.catalogComponentId),
  );
  const removedNames = diff.removed.map((item) =>
    displayNameForInstance(item.catalogComponentId),
  );

  const newTaskIds: string[] = [];
  const reviewTaskIds: string[] = [];
  const reviewReasons: string[] = [];
  const reviewReasonSet = new Set<string>();
  const history: TaskHistoryEntry[] = [];
  let historyIndex = 0;

  const pushHistory = (entry: Omit<TaskHistoryEntry, "id">) => {
    history.push({
      id: `th-studio-${entry.taskId}-${now}-${historyIndex}`.slice(0, 200),
      ...entry,
    });
    historyIndex += 1;
  };
  const pushReview = (taskId: string, reason: string) => {
    reviewTaskIds.push(taskId);
    if (!reviewReasonSet.has(reason)) {
      reviewReasonSet.add(reason);
      reviewReasons.push(reason);
    }
  };

  const affectedReasonFor = (oldTask: BuildTask, freshTask: BuildTask): string | null => {
    const oldIds = new Set(taskComponentIds(oldTask));
    const newIds = new Set(taskComponentIds(freshTask));
    for (const [instanceId, reason] of changedReasons) {
      if (oldIds.has(instanceId) || newIds.has(instanceId)) return reason;
    }
    if (oldTask.completedValidity === "no-longer-relevant") {
      return "This task is relevant again in the current assembly. Review the previous work.";
    }
    if (diff.inventoryChanged) {
      const oldSorted = [...oldIds].sort().join("|");
      const newSorted = [...newIds].sort().join("|");
      if ((oldIds.size > 0 || newIds.size > 0) && oldSorted !== newSorted) {
        const addedText = addedNames.length > 0 ? ` Added: ${addedNames.slice(0, 3).join(", ")}.` : "";
        const removedText =
          removedNames.length > 0 ? ` Removed: ${removedNames.slice(0, 3).join(", ")}.` : "";
        return `The components required by this task changed after the assembly update.${addedText}${removedText} Review this work.`;
      }
    }
    const connectionImpact =
      diff.connectionsChanged ||
      (diff.movedInstanceIds.length > 0 && diff.impact.connection);
    if (
      connectionImpact &&
      (oldTask.scope === "verify" ||
        oldTask.scope === "integration" ||
        oldTask.scope === "final-test" ||
        (oldTask.scope !== "component" &&
          /connect|wiring|power-on|integrat|verify/i.test(oldTask.title)))
    ) {
      return "Connections changed in the 3D assembly. Review work that verifies or connects the system.";
    }
    return null;
  };

  const tasks: BuildTask[] = freshTasks.map((freshTask) => {
    const oldTask = oldById.get(freshTask.id);
    if (!oldTask) {
      newTaskIds.push(freshTask.id);
      pushHistory({
        taskId: freshTask.id,
        taskTitle: freshTask.title,
        at: now,
        type: "created",
        previousStatus: null,
        nextStatus: freshTask.status,
        validity: null,
        note: `Added after Studio design revision ${revision}.`,
        revision,
      });
      return freshTask;
    }

    const contentChanged =
      deterministicTaskSignature(oldTask) !== deterministicTaskSignature(freshTask);
    const carried = carryStudentWork(oldTask, freshTask, { contentChanged, now });
    let task: BuildTask = {
      ...carried,
      componentInstanceIds: freshTask.componentInstanceIds ?? oldTask.componentInstanceIds ?? [],
      designReviewRequired: oldTask.designReviewRequired ?? false,
      designReviewReason: oldTask.designReviewReason ?? null,
    };
    const reason = affectedReasonFor(oldTask, freshTask);
    if (reason) {
      if (oldTask.status === "completed") {
        task = {
          ...task,
          status: "completed",
          completedValidity: "requires-verification",
          validityReason: reason,
          designReviewRequired: true,
          designReviewReason: reason,
          updatedAt: now,
        };
        pushReview(task.id, reason);
        pushHistory({
          taskId: task.id,
          taskTitle: task.title,
          at: now,
          type: "invalidated",
          previousStatus: oldTask.status,
          nextStatus: task.status,
          validity: task.completedValidity ?? null,
          note: reason,
          revision,
        });
      } else if (oldTask.status === "in-progress" || oldTask.status === "needs-revision") {
        task = {
          ...task,
          status: "needs-revision",
          revisionReason: reason,
          designReviewRequired: true,
          designReviewReason: reason,
          updatedAt: now,
        };
        pushReview(task.id, reason);
        pushHistory({
          taskId: task.id,
          taskTitle: task.title,
          at: now,
          type: "needs-revision",
          previousStatus: oldTask.status,
          nextStatus: task.status,
          validity: null,
          note: reason,
          revision,
        });
      }
    }
    return task;
  });

  const preserved: BuildTask[] = [];
  for (const oldTask of oldTasks) {
    if (freshById.has(oldTask.id)) continue;

    if (oldTask.simulationReviewType) {
      const depIds = taskComponentIds(oldTask);
      const specificReason = depIds
        .map((id) => changedReasons.get(id))
        .find((value): value is string => Boolean(value));
      const type = oldTask.simulationReviewType;
      let affectedReason: string | null = specificReason ?? null;
      if (
        !affectedReason &&
        (diff.inventoryChanged || diff.configurationChanged)
      ) {
        affectedReason =
          "Design components changed after this simulation review was created. Re-run the simulation and review this task.";
      }
      if (!affectedReason && diff.connectionsChanged && type === "electrical") {
        affectedReason =
          "Electrical connections changed after this simulation review was created. Re-run the electrical simulation and review this task.";
      }
      if (
        !affectedReason &&
        diff.movedInstanceIds.length > 0 &&
        type === "structural"
      ) {
        affectedReason =
          "Component positions changed after this structural simulation review was created. Re-run the structural simulation and review this task.";
      }
      let task: BuildTask = {
        ...oldTask,
        notes: oldTask.notes.map((note) => ({ ...note })),
      };
      if (affectedReason) {
        if (oldTask.status === "completed") {
          const reason = `Design changed since this simulation review. ${affectedReason}`;
          task = {
            ...task,
            status: "completed",
            completedValidity: "requires-verification",
            validityReason: reason,
            designReviewRequired: true,
            designReviewReason: reason,
            updatedAt: now,
          };
          pushReview(task.id, reason);
          pushHistory({
            taskId: task.id,
            taskTitle: task.title,
            at: now,
            type: "invalidated",
            previousStatus: oldTask.status,
            nextStatus: oldTask.status,
            validity: "requires-verification",
            note: reason,
            revision,
          });
        } else if (
          oldTask.status === "in-progress" ||
          oldTask.status === "needs-revision"
        ) {
          const reason = `Design changed since this simulation review. ${affectedReason}`;
          task = {
            ...task,
            status: "needs-revision",
            revisionReason: reason,
            designReviewRequired: true,
            designReviewReason: reason,
            updatedAt: now,
          };
          pushReview(task.id, reason);
          pushHistory({
            taskId: task.id,
            taskTitle: task.title,
            at: now,
            type: "needs-revision",
            previousStatus: oldTask.status,
            nextStatus: task.status,
            validity: null,
            note: reason,
            revision,
          });
        } else {
          const reason = `Design changed since this simulation review was created. ${affectedReason}`;
          task = {
            ...task,
            designReviewRequired: true,
            designReviewReason: reason,
            updatedAt: now,
          };
          pushReview(task.id, reason);
        }
      }
      preserved.push(task);
      continue;
    }

    const hasNotes = (oldTask.notes?.length ?? 0) > 0;
    const hasProgress =
      (oldTask.progressPercent ?? 0) > 0 ||
      Boolean(oldTask.progressNote?.trim()) ||
      Boolean(oldTask.blockedReason?.trim());
    const shouldPreserve =
      oldTask.status === "completed" ||
      oldTask.status === "in-progress" ||
      oldTask.status === "needs-revision" ||
      hasNotes ||
      hasProgress;
    if (!shouldPreserve) continue;

    const depIds = taskComponentIds(oldTask);
    const reason =
      depIds.map((id) => changedReasons.get(id)).find((value): value is string => Boolean(value)) ??
      "This task is no longer part of the current assembly. Review the previous work and keep any relevant history.";
    let task: BuildTask = {
      ...oldTask,
      notes: oldTask.notes.map((note) => ({ ...note })),
    };
    if (oldTask.status === "completed") {
      task = {
        ...task,
        completedValidity: "no-longer-relevant",
        validityReason: reason,
        designReviewRequired: true,
        designReviewReason: reason,
        updatedAt: now,
      };
      pushReview(task.id, reason);
      pushHistory({
        taskId: task.id,
        taskTitle: task.title,
        at: now,
        type: "invalidated",
        previousStatus: oldTask.status,
        nextStatus: oldTask.status,
        validity: "no-longer-relevant",
        note: reason,
        revision,
      });
    } else if (oldTask.status === "in-progress" || oldTask.status === "needs-revision") {
      task = {
        ...task,
        status: "needs-revision",
        revisionReason: reason,
        designReviewRequired: true,
        designReviewReason: reason,
        updatedAt: now,
      };
      pushReview(task.id, reason);
      pushHistory({
        taskId: task.id,
        taskTitle: task.title,
        at: now,
        type: "needs-revision",
        previousStatus: oldTask.status,
        nextStatus: task.status,
        validity: null,
        note: reason,
        revision,
      });
    }
    preserved.push(task);
  }

  const mergedIds = new Set(tasks.map((task) => task.id));
  const merged = sanitizePrerequisites([
    ...tasks,
    ...preserved.filter((task) => !mergedIds.has(task.id)),
  ]);
  // Preserved tasks may list prerequisites that no longer exist; keep only real ids.
  const existingIds = new Set(merged.map((task) => task.id));
  const cleaned = merged.map((task) => ({
    ...task,
    prerequisiteTaskIds: task.prerequisiteTaskIds.filter(
      (id) => existingIds.has(id) && id !== task.id,
    ),
  }));
  const computed = computeTaskStatuses(cleaned);
  return {
    tasks: computed.tasks,
    history,
    newTaskIds,
    reviewTaskIds,
    reviewReasons,
  };
}

/**
 * Synchronize one saved Studio design into the project's shared blueprint,
 * compatibility, feasibility, build tasks, inventory, revisions, and change history.
 */
export function synchronizeStudioDesign(
  project: EngineeringProject,
  inputDesign: StudioDesign,
  options: SynchronizeStudioDesignOptions = {},
): SynchronizeStudioDesignResult {
  const now = options.now ?? new Date().toISOString();
  const previousDesign = normalizeStudioDesign(project.studioDesign, project.id);
  const normalizedInput = normalizeStudioDesign(inputDesign, project.id);
  if (!normalizedInput) {
    throw new Error("FORGE could not read that Studio design.");
  }
  const design: StudioDesign = {
    ...normalizedInput,
    id: previousDesign?.id ?? normalizedInput.id,
    projectId: project.id,
    version: previousDesign
      ? Math.max(previousDesign.version, normalizedInput.version) + 1
      : Math.max(1, normalizedInput.version),
    revision: previousDesign?.revision ?? 1,
    createdAt: previousDesign?.createdAt ?? normalizedInput.createdAt,
    updatedAt: now,
  };

  const diff = diffStudioDesigns(previousDesign, design);
  const described = describeDesignDiff(diff);
  const explicitRevision = options.explicitRevision === true;
  const materialChange =
    diff.inventoryChanged ||
    diff.configurationChanged ||
    diff.connectionsChanged ||
    (!previousDesign && design.components.length > 0);
  const revisionNeeded = explicitRevision || materialChange;

  const existingRevisions = normalizeDesignRevisions(project.designRevisions, project.id);
  const existingRevisionIds = new Set(existingRevisions.map((revision) => revision.id));
  const revisions = [...existingRevisions];
  let revisionCreated = false;
  let createdRevision: StudioDesignRevision | null = null;

  if (revisionNeeded) {
    if (previousDesign) {
      const previousRevisionNumber = previousDesign.revision ?? 1;
      const hasPreviousSnapshot = revisions.some(
        (revision) => revision.revision === previousRevisionNumber,
      );
      if (!hasPreviousSnapshot) {
        const baseline = createDesignRevision(previousDesign, {
          id: uniqueRevisionId(`rev-${project.id}-r${previousRevisionNumber}`, existingRevisionIds),
          revision: previousRevisionNumber,
          createdAt: previousDesign.updatedAt,
          label: previousDesign.components.length === 0 ? "Initial design" : "Previous design",
          description:
            previousDesign.components.length === 0
              ? "Empty assembly before the first design change."
              : "Assembly saved before this design change.",
          explicit: false,
        });
        revisions.push(baseline);
      }
      const lastRevision = revisions.reduce(
        (max, revision) => Math.max(max, revision.revision),
        previousRevisionNumber,
      );
      design.revision = lastRevision + 1;
    } else {
      const lastRevision = revisions.reduce((max, revision) => Math.max(max, revision.revision), 0);
      design.revision = Math.max(1, lastRevision + 1);
    }

    const customLabel = options.revisionLabel?.trim();
    const label =
      customLabel ||
      (explicitRevision && !materialChange
        ? `Revision ${design.revision}`
        : !previousDesign
          ? "Initial assembly"
          : described.label);
    const description =
      described.summary ||
      (explicitRevision ? "Saved a named design revision." : "Design updated.");
    createdRevision = createDesignRevision(design, {
      id: uniqueRevisionId(`rev-${project.id}-r${design.revision}`, existingRevisionIds),
      revision: design.revision,
      createdAt: now,
      label,
      description,
      explicit: explicitRevision,
    });
    revisions.push(createdRevision);
    revisionCreated = true;
  }

  const designWithRevision: StudioDesign = { ...design, revision: design.revision ?? 1 };

  const previousHistory = normalizeDesignChangeHistory(project.designChangeHistory);
  let nextProject: EngineeringProject = {
    ...project,
    studioDesign: designWithRevision,
    updatedAt: now,
    ...(revisions.length > 0 ? { designRevisions: revisions } : {}),
  };

  const connectionPlanImpact =
    diff.connectionsChanged ||
    (diff.movedInstanceIds.length > 0 && diff.impact.connection);
  const establishAuthoritative = previousDesign === null || diff.inventoryChanged;
  let newBuildTaskIds: string[] = [];
  let reviewTaskIds: string[] = [];
  let reviewReasons: string[] = [];
  let taskHistoryDrafts: TaskHistoryEntry[] = [];

  if (nextProject.blueprint && (establishAuthoritative || connectionPlanImpact)) {
    const oldBlueprint = nextProject.blueprint;
    const oldComponents = oldBlueprint.components ?? [];
    const mappedComponents = mapInstancesToProjectComponents(
      designWithRevision,
      oldComponents,
    );
    const extraChangedReasons = new Map<string, string>();
    for (const previousComponent of oldComponents) {
      if (previousDesign) break;
      const nextInstance = designWithRevision.components.find(
        (instance) => instance.id === previousComponent.id,
      );
      if (!nextInstance) {
        extraChangedReasons.set(
          previousComponent.id,
          `Component "${previousComponent.name}" is no longer in the 3D assembly. Review work that depends on it.`,
        );
      } else if (
        previousComponent.catalogComponentId !== nextInstance.catalogComponentId
      ) {
        extraChangedReasons.set(
          previousComponent.id,
          `Replaced "${previousComponent.name}" with "${displayNameForInstance(nextInstance.catalogComponentId)}". Review work that uses this component.`,
        );
      }
    }
    nextProject = {
      ...nextProject,
      blueprint: {
        ...oldBlueprint,
        components: mappedComponents,
      },
    };
    nextProject = rerunProjectCompatibility(nextProject, now);

    const instanceIds = new Set(designWithRevision.components.map((instance) => instance.id));
    const shouldGeneratePlan =
      diff.impact.buildPlan ||
      connectionPlanImpact ||
      (!nextProject.buildBlueprint && designWithRevision.components.length > 0);
    if (shouldGeneratePlan) {
      const previousBlueprint = nextProject.buildBlueprint ?? null;
      const generated = generateBuildBlueprint(nextProject, {
        now,
        revision: (previousBlueprint?.revision ?? 0) + 1,
        changeSummary: described.summary || null,
      });
      if (generated) {
        const freshTasks = generated.tasks.map((task) => annotateFreshTask(task, instanceIds));
        const reconciled = reconcileBuildTasks({
          oldTasks: previousBlueprint?.tasks ?? [],
          freshTasks,
          diff,
          design: designWithRevision,
          now,
          revision: designWithRevision.revision ?? 1,
          extraChangedReasons,
        });
        const validTaskIds = new Set(reconciled.tasks.map((task) => task.id));
        const freshStageStages = generated.stages.map((stage) => ({
          ...stage,
          taskIds: stage.taskIds.filter((id) => validTaskIds.has(id)),
        }));
        const preservedAllTaskIds = reconciled.tasks
          .filter((task) => !freshTasks.some((fresh) => fresh.id === task.id))
          .map((task) => task.id);
        const simulationTaskIds = reconciled.tasks
          .filter(
            (task) =>
              !freshTasks.some((fresh) => fresh.id === task.id) &&
              task.simulationReviewType != null,
          )
          .map((task) => task.id);
        const preservedTaskIds = preservedAllTaskIds.filter(
          (id) => !simulationTaskIds.includes(id),
        );
        let preservedStageId: string | null = null;
        if (preservedTaskIds.length > 0) {
          preservedStageId = uniqueStrings([
            `bb-stage-preserved-${nextProject.id}`.slice(0, 90),
            ...freshStageStages.map((stage) => stage.id),
          ]).find((id) => !freshStageStages.some((stage) => stage.id === id)) ?? null;
          if (!preservedStageId) {
            let counter = 2;
            do {
              preservedStageId = `bb-stage-preserved-${nextProject.id}-${counter}`.slice(0, 90);
              counter += 1;
            } while (freshStageStages.some((stage) => stage.id === preservedStageId));
          }
        }
        const finalTasks = reconciled.tasks.map((task) =>
          simulationTaskIds.includes(task.id)
            ? { ...task, stageId: SIMULATION_REVIEW_STAGE_ID }
            : preservedStageId && preservedTaskIds.includes(task.id)
              ? { ...task, stageId: preservedStageId }
              : task,
        );
        const finalStages = [...freshStageStages];
        if (preservedStageId) {
          finalStages.push({
            id: preservedStageId,
            title: "Preserved work for review",
            description:
              "Earlier completed or in-progress work kept after the assembly changed. Review each task before relying on it.",
            order: finalStages.length + 1,
            sourceStageId: null,
            taskIds: preservedTaskIds,
            prerequisiteStageIds: [],
            estimatedDurationHours: null,
          });
        }
        if (simulationTaskIds.length > 0) {
          const existingSimulationStage = finalStages.find(
            (stage) => stage.id === SIMULATION_REVIEW_STAGE_ID,
          );
          if (existingSimulationStage) {
            finalStages[finalStages.indexOf(existingSimulationStage)] = {
              ...existingSimulationStage,
              taskIds: simulationTaskIds,
            };
          } else {
            finalStages.push({
              id: SIMULATION_REVIEW_STAGE_ID,
              title: "Simulation review",
              description:
                "Engineering review tasks generated from saved deterministic simulation findings. Completing a task does not clear a simulation warning; re-run the simulation to check.",
              order: finalStages.length + 1,
              sourceStageId: null,
              taskIds: simulationTaskIds,
              prerequisiteStageIds: [],
              estimatedDurationHours: null,
            });
          }
        }
        const dependencies = tasksToDependencies(finalTasks, generated.taskDependencies);
        const buildBlueprint: BuildBlueprint = {
          ...generated,
          stages: finalStages,
          tasks: finalTasks,
          taskDependencies: dependencies,
        };
        nextProject = {
          ...nextProject,
          buildBlueprint,
        };
        newBuildTaskIds = reconciled.newTaskIds;
        reviewTaskIds = reconciled.reviewTaskIds;
        reviewReasons = reconciled.reviewReasons;
        taskHistoryDrafts = reconciled.history;
      }
    } else if (nextProject.buildBlueprint) {
      const existingTasks = nextProject.buildBlueprint.tasks ?? [];
      const annotated = annotateExistingTasks(existingTasks, instanceIds);
      if (annotated !== existingTasks) {
        nextProject = {
          ...nextProject,
          buildBlueprint: {
            ...nextProject.buildBlueprint,
            tasks: annotated,
          },
        };
      }
    }

    if (nextProject.buildWorkspace) {
      nextProject = {
        ...nextProject,
        buildWorkspace: ensureBuildWorkspace(nextProject, now),
      };
    }
  } else if (nextProject.buildBlueprint) {
    const instanceIds = new Set(designWithRevision.components.map((instance) => instance.id));
    const existingTasks = nextProject.buildBlueprint.tasks ?? [];
    const annotated = annotateExistingTasks(existingTasks, instanceIds);
    if (annotated !== existingTasks) {
      nextProject = {
        ...nextProject,
        buildBlueprint: {
          ...nextProject.buildBlueprint,
          tasks: annotated,
        },
      };
    }
  }

  if (taskHistoryDrafts.length > 0) {
    nextProject = {
      ...nextProject,
      taskHistory: [...(nextProject.taskHistory ?? []), ...taskHistoryDrafts].slice(-800),
    };
  }

  const changeMeaningful =
    diff.inventoryChanged ||
    diff.configurationChanged ||
    diff.connectionsChanged ||
    explicitRevision ||
    (!previousDesign && designWithRevision.components.length > 0);
  let change: StudioDesignChangeRecord | null = null;
  if (changeMeaningful) {
    change = buildChangeRecord({
      id: `dc-${project.id}-${now}-${designWithRevision.revision}`,
      projectId: project.id,
      at: now,
      designId: designWithRevision.id,
      revision: designWithRevision.revision ?? 1,
      diff,
      previous: previousDesign,
      newBuildTaskIds,
      reviewTaskIds,
      reviewReasons,
      revisionCreated,
      explicitRevision,
    });
  }
  const nextHistory = change ? [...previousHistory, change].slice(-200) : previousHistory;
  if (nextHistory.length > 0) {
    nextProject = { ...nextProject, designChangeHistory: nextHistory };
  }

  return {
    project: nextProject,
    design: designWithRevision,
    change,
    revision: createdRevision,
    revisions,
    newBuildTaskIds,
    reviewTaskIds,
    reviewReasons,
  };
}

export { compareDesignRevisions };
