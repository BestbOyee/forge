import type {
  BlueprintNextSteps,
  BlueprintProgress,
  BlueprintStageProgress,
  BlueprintVersion,
  BuildBlueprint,
  BuildTask,
  ChangeImpactReport,
  CompletedTaskValidity,
  ProjectChange,
  ProposedChange,
  TaskAiGuidance,
  TaskHistoryEntry,
  TaskHistoryEventType,
  TaskNoteKind,
  TroubleshootingRecord,
} from "@/types/blueprint";
import type { CompatibilitySummary } from "@/types/compatibility";
import type { OverallStatus } from "@/types/engineering";
import type { EngineeringProject } from "@/types/project";
import { cleanResourceList } from "@/lib/engineering/components/matching";
import {
  addCatalogComponentToProject,
  applyComponentAlternative,
  assignComponentToSubsystem,
  removeProjectComponent,
  rerunProjectCompatibility,
  refreshProjectStatus,
  restoreComponentHistory,
  restoreOriginalProjectDesign,
  selectCatalogComponentForProject,
  selectProjectAlternative,
} from "@/lib/projects/workflow";
import { recommendSimulationId } from "@/lib/simulation/recommendation";
import { createId } from "@/lib/utils/id";
import { generateBuildBlueprint } from "./generate";
import {
  buildChangeImpactReport,
  describeProposedChange,
  mergeBlueprintWithHistory,
} from "./impact";
import {
  computeTaskStatuses,
  getBlueprintNextSteps,
  getTaskBlockers,
  tasksToDependencies,
  validateTaskDependencies,
} from "./dependencies";
import { getBlueprintProgress, getBlueprintStageProgress } from "./progress";
import { markOutdatedExperiments } from "@/lib/simulation/impact";

/* -------------------------------------------------------------------------- */
/* Helpers                                                                    */
/* -------------------------------------------------------------------------- */

function cloneProject(project: EngineeringProject): EngineeringProject {
  return JSON.parse(JSON.stringify(project)) as EngineeringProject;
}

function sliceFromEnd<T>(items: T[], max: number): T[] {
  return items.length > max ? items.slice(items.length - max) : items;
}

function completedCount(tasks: ReadonlyArray<BuildTask>): number {
  return tasks.filter((task) => task.status === "completed").length;
}

function makeVersionEntry(
  blueprint: BuildBlueprint,
  input: {
    reason: string;
    summary: string;
    changeId: string | null;
    approvedAt: string | null;
    approvedBy: "student" | null;
    createdAt?: string;
  },
): BlueprintVersion {
  return {
    id: `bpv-${blueprint.projectId}-r${blueprint.revision}-${blueprint.versionId}`.slice(0, 120),
    versionId: blueprint.versionId,
    revision: blueprint.revision,
    createdAt: input.createdAt ?? blueprint.generatedAt,
    reason: input.reason,
    changeId: input.changeId,
    approvedAt: input.approvedAt,
    approvedBy: input.approvedBy,
    summary: input.summary,
    taskCount: blueprint.tasks.length,
    completedTaskCount: completedCount(blueprint.tasks),
    buildBlueprint: JSON.parse(JSON.stringify(blueprint)) as BuildBlueprint,
  };
}

function makeHistoryEntry(input: {
  taskId: string;
  taskTitle: string;
  at: string;
  type: TaskHistoryEventType;
  previousStatus: BuildTask["status"] | null;
  nextStatus: BuildTask["status"] | null;
  validity: CompletedTaskValidity | null;
  note: string | null;
  revision: number | null;
}): TaskHistoryEntry {
  return {
    id: createId("th"),
    taskId: input.taskId,
    taskTitle: input.taskTitle,
    at: input.at,
    type: input.type,
    previousStatus: input.previousStatus,
    nextStatus: input.nextStatus,
    validity: input.validity,
    note: input.note,
    revision: input.revision,
  };
}

/* -------------------------------------------------------------------------- */
/* Initial blueprint generation                                               */
/* -------------------------------------------------------------------------- */

/**
 * Generate and attach the initial adaptive build blueprint (revision 1).
 * If the project already has a build blueprint, it is left untouched: use the
 * approved change workflow to revise it so student work is never overwritten.
 */
export function generateProjectBuildBlueprint(
  project: EngineeringProject,
  now?: string,
): EngineeringProject {
  if (!project.blueprint) return project;
  if (project.buildBlueprint) return project;
  const timestamp = now ?? new Date().toISOString();
  const buildBlueprint = generateBuildBlueprint(project, {
    now: timestamp,
    revision: 1,
    changeSummary: null,
  });
  if (!buildBlueprint) return project;

  const version = makeVersionEntry(buildBlueprint, {
    reason: "Generated from the current project architecture",
    summary:
      "Initial adaptive build blueprint generated deterministically from the project architecture, selected components, compatibility results, resources, budget, experience level, and timeframe.",
    changeId: null,
    approvedAt: null,
    approvedBy: null,
    createdAt: timestamp,
  });
  const createdHistory: TaskHistoryEntry[] = buildBlueprint.tasks.map((task) => ({
    id: createId("th"),
    taskId: task.id,
    taskTitle: task.title,
    at: timestamp,
    type: "created",
    previousStatus: null,
    nextStatus: task.status,
    validity: null,
    note: "Created in the initial build blueprint (revision 1).",
    revision: 1,
  }));

  return {
    ...project,
    buildBlueprint,
    blueprintVersions: [version],
    projectChanges: project.projectChanges ?? [],
    taskHistory: sliceFromEnd([...(project.taskHistory ?? []), ...createdHistory], 300),
    troubleshootingHistory: project.troubleshootingHistory ?? [],
    updatedAt: timestamp,
  };
}

/* -------------------------------------------------------------------------- */
/* Task state transitions                                                     */
/* -------------------------------------------------------------------------- */

function requireBlueprint(project: EngineeringProject): BuildBlueprint {
  if (!project.buildBlueprint) {
    throw new Error("Generate the build blueprint before working on build tasks.");
  }
  return project.buildBlueprint;
}

function writeTasks(
  project: EngineeringProject,
  tasks: BuildTask[],
  historyEntries: TaskHistoryEntry[],
  timestamp: string,
): EngineeringProject {
  const blueprint = requireBlueprint(project);
  const nextBlueprint: BuildBlueprint = {
    ...blueprint,
    tasks,
    taskDependencies: tasksToDependencies(tasks, blueprint.taskDependencies),
  };
  const nextProject: EngineeringProject = {
    ...project,
    buildBlueprint: nextBlueprint,
    taskHistory: sliceFromEnd([...(project.taskHistory ?? []), ...historyEntries], 300),
    updatedAt: timestamp,
  };
  return { ...nextProject, status: refreshProjectStatus(nextProject) };
}

/** Move a ready task into the in-progress state. Never touches completed tasks. */
export function startBuildTask(
  project: EngineeringProject,
  taskId: string,
  now?: string,
): EngineeringProject {
  const blueprint = requireBlueprint(project);
  const timestamp = now ?? new Date().toISOString();
  const computed = computeTaskStatuses(blueprint.tasks);
  const task = computed.tasks.find((item) => item.id === taskId);
  if (!task) throw new Error("That build task was not found in the current blueprint.");
  if (task.status === "completed") {
    throw new Error("This task is already completed. Reopen it before starting it again.");
  }
  if (task.status === "in-progress") return project;
  if (task.status === "blocked") {
    if (task.blockedReason) {
      throw new Error(`This task is marked blocked: ${task.blockedReason}. Unblock it before starting.`);
    }
    const blockers = getTaskBlockers(task, computed.tasks);
    throw new Error(
      `This task is blocked by incomplete prerequisites: ${blockers.map((blocker) => blocker.title).join(", ") || "unknown prerequisite"}.`,
    );
  }
  const updatedTask: BuildTask = {
    ...task,
    status: "in-progress",
    blockedReason: null,
    revisionReason: null,
    updatedAt: timestamp,
  };
  const nextTasks = computed.tasks.map((item) => (item.id === taskId ? updatedTask : item));
  const statuses = computeTaskStatuses(nextTasks);
  const history = makeHistoryEntry({
    taskId: task.id,
    taskTitle: task.title,
    at: timestamp,
    type: "started",
    previousStatus: task.status,
    nextStatus: "in-progress",
    validity: null,
    note: "Task started by student.",
    revision: blueprint.revision,
  });
  return writeTasks(project, statuses.tasks, [history], timestamp);
}

/**
 * Mark a task complete. Requires explicit student confirmation and blocks
 * completion when prerequisites are missing or invalid. Dependents are
 * recalculated deterministically.
 */
export function completeBuildTask(
  project: EngineeringProject,
  taskId: string,
  options: { confirm: boolean; note?: string },
  now?: string,
): EngineeringProject {
  if (!options || options.confirm !== true) {
    throw new Error("Explicit student confirmation is required before marking a task complete.");
  }
  const blueprint = requireBlueprint(project);
  const timestamp = now ?? new Date().toISOString();
  const computed = computeTaskStatuses(blueprint.tasks);
  const task = computed.tasks.find((item) => item.id === taskId);
  if (!task) throw new Error("That build task was not found in the current blueprint.");
  if (task.status === "completed") {
    throw new Error("This task is already completed. Reopen it if you need to redo the work.");
  }
  const blockers = getTaskBlockers(task, computed.tasks);
  if (blockers.length > 0 || task.status === "blocked") {
    throw new Error(
      `This task cannot be completed until its prerequisites are satisfied: ${blockers.map((blocker) => blocker.title).join(", ") || "complete the prerequisite tasks first"}.`,
    );
  }
  const noteText = options.note?.trim();
  const notes = noteText
    ? [
        ...task.notes,
        {
          id: createId("note"),
          kind: "note" as TaskNoteKind,
          text: noteText.slice(0, 1000),
          createdAt: timestamp,
        },
      ]
    : task.notes;
  const completedTask: BuildTask = {
    ...task,
    status: "completed",
    completedAt: timestamp,
    completedValidity: "still-valid",
    validityReason: null,
    progressPercent: 100,
    progressNote: null,
    blockedReason: null,
    revisionReason: null,
    designReviewRequired: false,
    designReviewReason: null,
    notes,
    updatedAt: timestamp,
  };
  const nextTasks = computed.tasks.map((item) => (item.id === taskId ? completedTask : item));
  const statuses = computeTaskStatuses(nextTasks);
  const history = makeHistoryEntry({
    taskId: task.id,
    taskTitle: task.title,
    at: timestamp,
    type: "completed",
    previousStatus: task.status,
    nextStatus: "completed",
    validity: "still-valid",
    note: noteText ? noteText.slice(0, 500) : "Marked complete after explicit student confirmation.",
    revision: blueprint.revision,
  });
  return writeTasks(project, statuses.tasks, [history], timestamp);
}

/**
 * Reopen a completed task for rework. The task becomes ready (or blocked if
 * its own prerequisites are not valid) and completion metadata is cleared.
 */
export function reopenBuildTask(
  project: EngineeringProject,
  taskId: string,
  note?: string,
  now?: string,
): EngineeringProject {
  const blueprint = requireBlueprint(project);
  const timestamp = now ?? new Date().toISOString();
  const tasks = blueprint.tasks;
  const task = tasks.find((item) => item.id === taskId);
  if (!task) throw new Error("That build task was not found in the current blueprint.");
  if (task.status !== "completed") {
    throw new Error("Only completed tasks can be reopened.");
  }
  const blockers = getTaskBlockers(task, tasks);
  const nextStatus: BuildTask["status"] = blockers.length === 0 ? "ready" : "blocked";
  const reopened: BuildTask = {
    ...task,
    status: nextStatus,
    completedAt: null,
    completedValidity: null,
    validityReason: null,
    progressPercent: null,
    progressNote: null,
    blockedReason: null,
    revisionReason: null,
    designReviewRequired: false,
    designReviewReason: null,
    updatedAt: timestamp,
  };
  const nextTasks = tasks.map((item) => (item.id === taskId ? reopened : item));
  const statuses = computeTaskStatuses(nextTasks);
  const noteText = note?.trim();
  const history = makeHistoryEntry({
    taskId: task.id,
    taskTitle: task.title,
    at: timestamp,
    type: "reopened",
    previousStatus: "completed",
    nextStatus,
    validity: null,
    note: noteText ? noteText.slice(0, 500) : "Task reopened by student.",
    revision: blueprint.revision,
  });
  return writeTasks(project, statuses.tasks, [history], timestamp);
}

/**
 * Clear a student-reported blocker on a task so the deterministic prerequisite
 * checks decide whether it is ready again. Only the blocked flag is removed.
 */
export function unblockBuildTask(
  project: EngineeringProject,
  taskId: string,
  now?: string,
): EngineeringProject {
  const blueprint = requireBlueprint(project);
  const timestamp = now ?? new Date().toISOString();
  const target = blueprint.tasks.find((item) => item.id === taskId);
  if (!target) throw new Error("That build task was not found in the current blueprint.");
  if (target.status !== "blocked" || !target.blockedReason) return project;
  const cleared: BuildTask = { ...target, blockedReason: null, updatedAt: timestamp };
  const statuses = computeTaskStatuses(
    blueprint.tasks.map((item) => (item.id === taskId ? cleared : item)),
  );
  const history = makeHistoryEntry({
    taskId: target.id,
    taskTitle: target.title,
    at: timestamp,
    type: "updated",
    previousStatus: target.status,
    nextStatus: statuses.tasks.find((item) => item.id === taskId)?.status ?? null,
    validity: null,
    note: `Reported blocker cleared by student: ${target.blockedReason}`.slice(0, 500),
    revision: blueprint.revision,
  });
  return writeTasks(project, statuses.tasks, [history], timestamp);
}

/**
 * Store validated AI guidance on a task. Additive only: status, prerequisites,
 * instructions, criteria, and completion metadata are left untouched.
 */
export function applyTaskAiGuidance(
  project: EngineeringProject,
  taskId: string,
  guidance: Omit<TaskAiGuidance, "generatedAt" | "source">,
  now?: string,
): EngineeringProject {
  const blueprint = requireBlueprint(project);
  const timestamp = now ?? new Date().toISOString();
  const task = blueprint.tasks.find((item) => item.id === taskId);
  if (!task) throw new Error("That build task was not found in the current blueprint.");
  const updatedTask: BuildTask = {
    ...task,
    aiGuidance: {
      summary: guidance.summary,
      whyItMatters: guidance.whyItMatters,
      procedure: [...guidance.procedure],
      verificationSteps: [...guidance.verificationSteps],
      commonProblems: [...guidance.commonProblems],
      safetyNotes: [...guidance.safetyNotes],
      generatedAt: timestamp,
      source: "ai-guidance",
    },
    updatedAt: timestamp,
  };
  const nextTasks = blueprint.tasks.map((item) => (item.id === taskId ? updatedTask : item));
  const history = makeHistoryEntry({
    taskId: task.id,
    taskTitle: task.title,
    at: timestamp,
    type: "updated",
    previousStatus: task.status,
    nextStatus: task.status,
    validity: task.status === "completed" ? (task.completedValidity ?? null) : null,
    note: "AI explanation guidance added (additive; status and deterministic requirements unchanged).",
    revision: blueprint.revision,
  });
  return writeTasks(project, nextTasks, [history], timestamp);
}

/** Add a student note or recorded issue to a task. Does not change its status. */
export function addBuildTaskNote(
  project: EngineeringProject,
  taskId: string,
  input: { kind?: TaskNoteKind; text: string },
  now?: string,
): EngineeringProject {
  const blueprint = requireBlueprint(project);
  const timestamp = now ?? new Date().toISOString();
  const text = input.text.trim();
  if (!text) throw new Error("Enter a note or issue description before saving.");
  const task = blueprint.tasks.find((item) => item.id === taskId);
  if (!task) throw new Error("That build task was not found in the current blueprint.");
  const kind: TaskNoteKind = input.kind === "issue" ? "issue" : "note";
  const updatedTask: BuildTask = {
    ...task,
    notes: [
      ...task.notes,
      { id: createId("note"), kind, text: text.slice(0, 1000), createdAt: timestamp },
    ],
    updatedAt: timestamp,
  };
  const nextTasks = blueprint.tasks.map((item) => (item.id === taskId ? updatedTask : item));
  const history = makeHistoryEntry({
    taskId: task.id,
    taskTitle: task.title,
    at: timestamp,
    type: "note",
    previousStatus: task.status,
    nextStatus: task.status,
    validity: task.status === "completed" ? (task.completedValidity ?? null) : null,
    note: `${kind === "issue" ? "Issue" : "Note"}: ${text}`.slice(0, 500),
    revision: blueprint.revision,
  });
  return writeTasks(project, nextTasks, [history], timestamp);
}

/* -------------------------------------------------------------------------- */
/* Change simulation                                                          */
/* -------------------------------------------------------------------------- */

function applyProposedChangeToClone(
  clone: EngineeringProject,
  change: ProposedChange,
  timestamp: string,
): EngineeringProject {
  if (!clone.blueprint) {
    throw new Error("Generate the project blueprint before changing components or constraints.");
  }
  switch (change.kind) {
    case "replace-component":
      return selectCatalogComponentForProject(
        clone,
        change.componentId,
        change.catalogComponentId,
        timestamp,
      );
    case "add-component":
      return addCatalogComponentToProject(clone, change.catalogComponentId, {
        subsystemId: change.subsystemId ?? null,
        now: timestamp,
      });
    case "remove-component": {
      const target = clone.blueprint.components.find(
        (component) => component.id === change.componentId,
      );
      if (!target) throw new Error("That project component was not found.");
      return removeProjectComponent(clone, change.componentId, { force: true, now: timestamp });
    }
    case "assign-subsystem":
      return assignComponentToSubsystem(
        clone,
        change.componentId,
        change.subsystemId,
        timestamp,
      );
    case "apply-compatibility-alternative":
      return applyComponentAlternative(clone, change.alternativeId, timestamp);
    case "restore-component-history": {
      const record = (clone.componentHistory ?? []).find(
        (item) => item.id === change.historyId,
      );
      if (!record) throw new Error("That component history record was not found.");
      return restoreComponentHistory(clone, change.historyId, timestamp);
    }
    case "budget": {
      if (
        change.budget != null &&
        (typeof change.budget !== "number" || !Number.isFinite(change.budget) || change.budget < 0)
      ) {
        throw new Error("Budget must be a non-negative number, or empty for no budget limit.");
      }
      clone.budget = change.budget;
      return rerunProjectCompatibility(clone, timestamp);
    }
    case "tools": {
      clone.availableTools = cleanResourceList(change.availableTools);
      return rerunProjectCompatibility(clone, timestamp);
    }
    case "materials": {
      clone.availableMaterials = cleanResourceList(change.availableMaterials);
      return rerunProjectCompatibility(clone, timestamp);
    }
    case "requirements": {
      if (change.objective !== undefined) {
        const objective = change.objective.trim();
        if (!objective) throw new Error("The project objective cannot be empty.");
        clone.objective = objective.slice(0, 500);
        clone.blueprint = { ...clone.blueprint, objective: clone.objective };
      }
      if (change.desiredOutcome !== undefined) {
        clone.desiredOutcome = change.desiredOutcome.trim().slice(0, 800);
      }
      return rerunProjectCompatibility(clone, timestamp);
    }
    case "settings": {
      if (change.title !== undefined) {
        const title = change.title.trim();
        if (title.length < 3) throw new Error("Give the project a title of at least 3 characters.");
        clone.title = title.slice(0, 90);
      }
      if (change.objective !== undefined) {
        const objective = change.objective.trim();
        if (objective.length < 10) {
          throw new Error("Describe the objective in at least 10 characters.");
        }
        clone.objective = objective.slice(0, 500);
        clone.blueprint = { ...clone.blueprint, objective: clone.objective };
      }
      if (change.desiredOutcome !== undefined) {
        clone.desiredOutcome = change.desiredOutcome.trim().slice(0, 800);
      }
      if (change.budget !== undefined) {
        if (
          change.budget != null &&
          (typeof change.budget !== "number" || !Number.isFinite(change.budget) || change.budget < 0)
        ) {
          throw new Error("Budget must be a non-negative number, or empty for no budget limit.");
        }
        clone.budget = change.budget;
      }
      if (change.availableTools !== undefined) {
        clone.availableTools = cleanResourceList(change.availableTools);
      }
      if (change.availableMaterials !== undefined) {
        clone.availableMaterials = cleanResourceList(change.availableMaterials);
      }
      return rerunProjectCompatibility(clone, timestamp);
    }
    case "alternative": {
      const exists = (clone.alternatives ?? []).some(
        (alternative) => alternative.id === change.alternativeId,
      );
      if (!exists) throw new Error("That engineering alternative was not found.");
      return selectProjectAlternative(clone, change.alternativeId, change.reason, timestamp);
    }
    case "restore-original": {
      if (!clone.originalBlueprint) {
        throw new Error("No original design is stored for this project.");
      }
      return restoreOriginalProjectDesign(clone, timestamp);
    }
  }
}

function incompatibilityKey(result: NonNullable<EngineeringProject["compatibility"]>["results"][number]): string {
  const components = result.components
    .map((item) => item.id)
    .sort()
    .join(",");
  return `${result.ruleId}|${components}`;
}

/**
 * Reject changes that introduce a new known incompatibility. Existing
 * unrelated incompatibilities (and unknown checks) are not treated as new
 * failures; unknown compatibility is never reported as confirmed.
 */
function assertNoNewIncompatibility(
  previous: EngineeringProject,
  next: EngineeringProject,
): void {
  if (!next.compatibility) return;
  const previousKeys = new Set(
    (previous.compatibility?.results ?? [])
      .filter((result) => result.status === "incompatible")
      .map(incompatibilityKey),
  );
  const introduced = next.compatibility.results.filter(
    (result) => result.status === "incompatible" && !previousKeys.has(incompatibilityKey(result)),
  );
  if (introduced.length === 0) return;
  const details = introduced
    .slice(0, 3)
    .map((result) => `${result.title}: ${result.explanation || result.summary}`)
    .join(" ");
  throw new Error(
    `This change is incompatible and was not applied. ${details} The original project is unchanged; choose a compatible alternative.`,
  );
}

export interface ProjectChangePreview {
  proposed: ProposedChange;
  title: string;
  summary: string;
  report: ChangeImpactReport;
  nextBuildBlueprint: BuildBlueprint | null;
  nextCompatibilitySummary: CompatibilitySummary | null;
  nextFeasibilityStatus: OverallStatus | null;
}

export interface ProjectChangeSimulation {
  nextProject: EngineeringProject;
  oldBlueprint: BuildBlueprint | null;
  nextBlueprint: BuildBlueprint | null;
  preview: ProjectChangePreview;
}

/**
 * Deterministically simulate a proposed project change on a clone. Nothing in
 * the real project is modified. Generates a fresh deterministic blueprint for
 * comparison, then produces the change-impact report.
 */
export function simulateProjectChange(
  project: EngineeringProject,
  proposed: ProposedChange,
  now?: string,
): ProjectChangeSimulation {
  if (!project.blueprint) {
    throw new Error("Generate the project blueprint before changing components or constraints.");
  }
  const timestamp = now ?? new Date().toISOString();
  const oldBlueprint = project.buildBlueprint ?? null;
  const clone = cloneProject(project);
  const nextProject = applyProposedChangeToClone(clone, proposed, timestamp);
  assertNoNewIncompatibility(project, nextProject);
  const revision = (oldBlueprint?.revision ?? 0) + 1;
  const nextBlueprint = generateBuildBlueprint(nextProject, {
    now: timestamp,
    revision,
    changeSummary: null,
  });
  if (!nextBlueprint) {
    throw new Error("Could not generate the updated build blueprint for this change.");
  }
  const described = describeProposedChange(project, proposed);
  const report = buildChangeImpactReport({
    project,
    nextProject,
    change: proposed,
    oldBlueprint,
    nextBlueprint,
    timestamp,
  });
  const preview: ProjectChangePreview = {
    proposed,
    title: described.title,
    summary: described.summary,
    report,
    nextBuildBlueprint: nextBlueprint,
    nextCompatibilitySummary: nextProject.compatibility?.summary ?? null,
    nextFeasibilityStatus: nextProject.feasibility?.overallAssessment.status ?? null,
  };
  return { nextProject, oldBlueprint, nextBlueprint, preview };
}

/** Show the change-impact report before approval. Never modifies the project. */
export function previewProjectChange(
  project: EngineeringProject,
  proposed: ProposedChange,
  now?: string,
): ProjectChangePreview {
  return simulateProjectChange(project, proposed, now).preview;
}

export interface ApplyProjectChangeResult {
  project: EngineeringProject;
  report: ChangeImpactReport;
  change: ProjectChange;
  preview: ProjectChangePreview;
}

/**
 * Apply a proposed change after explicit student approval:
 * - updates the relevant project data and recalculates compatibility/feasibility
 * - regenerates the blueprint and merges student work
 * - preserves unaffected tasks and all completed history
 * - records a new blueprint version and project change
 */
export function applyApprovedProjectChange(
  project: EngineeringProject,
  proposed: ProposedChange,
  now?: string,
): ApplyProjectChangeResult {
  const timestamp = now ?? new Date().toISOString();
  const simulation = simulateProjectChange(project, proposed, timestamp);
  const { nextProject, oldBlueprint, nextBlueprint, preview } = simulation;
  if (!nextBlueprint) throw new Error("Could not generate the updated build blueprint.");

  const merged = mergeBlueprintWithHistory(oldBlueprint, nextBlueprint, preview.report, {
    now: timestamp,
    revision: nextBlueprint.revision,
  });
  const validation = validateTaskDependencies(
    merged.blueprint.tasks,
    merged.blueprint.taskDependencies,
  );
  if (!validation.valid) {
    throw new Error(
      `The updated build plan would have invalid dependencies: ${validation.errors.map((error) => error.message).join(" ")}`,
    );
  }

  const changeId = createId("pchg");
  const nextRevision = merged.blueprint.revision;
  const existingVersions = [...(project.blueprintVersions ?? [])];
  if (
    oldBlueprint &&
    !existingVersions.some((version) => version.versionId === oldBlueprint.versionId)
  ) {
    existingVersions.push(
      makeVersionEntry(oldBlueprint, {
        reason: "Previous blueprint revision",
        summary:
          oldBlueprint.changeSummary ??
          "Blueprint revision before this approved project change.",
        changeId: null,
        approvedAt: null,
        approvedBy: null,
        createdAt: oldBlueprint.generatedAt,
      }),
    );
  }
  const newVersion = makeVersionEntry(merged.blueprint, {
    reason: `Approved change: ${preview.title}`,
    summary: preview.report.summary,
    changeId,
    approvedAt: timestamp,
    approvedBy: "student",
    createdAt: timestamp,
  });
  const blueprintVersions = sliceFromEnd(
    [
      ...existingVersions.filter((version) => version.versionId !== newVersion.versionId),
      newVersion,
    ],
    8,
  );

  const historyEntries: TaskHistoryEntry[] = merged.historyDrafts.map((draft) =>
    makeHistoryEntry({
      taskId: draft.taskId,
      taskTitle: draft.taskTitle,
      at: timestamp,
      type: draft.type,
      previousStatus: draft.previousStatus,
      nextStatus: draft.nextStatus,
      validity: draft.validity,
      note: draft.note,
      revision: nextRevision,
    }),
  );

  const projectChange: ProjectChange = {
    id: changeId,
    kind: proposed.kind,
    title: preview.title,
    summary: preview.report.summary,
    timestamp,
    status: "applied",
    approval: {
      approvedBy: "student",
      approvedAt: timestamp,
    },
    previousRevision: oldBlueprint?.revision ?? null,
    nextRevision,
    impactReportId: preview.report.id,
    affectedTaskIds: preview.report.affected.tasks.map((task) => task.taskId),
    unaffectedTaskIds: [...preview.report.unaffectedTaskIds],
    completedTaskImpact: preview.report.completedTaskImpact.map((impact) => ({ ...impact })),
    compatibilitySummary: preview.report.compatibilityChange?.summary ?? null,
    feasibilitySummary: preview.report.feasibilityChange?.summary ?? null,
  };

  const projectWithRevision: EngineeringProject = {
    ...nextProject,
    buildBlueprint: merged.blueprint,
    blueprintVersions,
    projectChanges: sliceFromEnd([...(project.projectChanges ?? []), projectChange], 30),
    taskHistory: sliceFromEnd([...(project.taskHistory ?? []), ...historyEntries], 300),
    troubleshootingHistory: project.troubleshootingHistory ?? [],
    recommendedSimulationId: recommendSimulationId(nextProject),
    updatedAt: timestamp,
  };
  projectWithRevision.status = refreshProjectStatus(projectWithRevision);
  const updatedProject = markOutdatedExperiments(
    project,
    projectWithRevision,
    changeId,
    proposed,
    timestamp,
  );

  return {
    project: updatedProject,
    report: preview.report,
    change: projectChange,
    preview,
  };
}

/* -------------------------------------------------------------------------- */
/* Troubleshooting persistence (small helpers used by the UI)                */
/* -------------------------------------------------------------------------- */

export function upsertTroubleshootingRecord(
  project: EngineeringProject,
  record: TroubleshootingRecord,
): EngineeringProject {
  const existing = project.troubleshootingHistory ?? [];
  const without = existing.filter((item) => item.id !== record.id);
  return {
    ...project,
    troubleshootingHistory: sliceFromEnd([...without, record], 20),
    updatedAt: record.updatedAt,
  };
}

export function resolveTroubleshootingRecord(
  project: EngineeringProject,
  recordId: string,
  resolutionNotes: string,
  now?: string,
): EngineeringProject {
  const timestamp = now ?? new Date().toISOString();
  const existing = project.troubleshootingHistory ?? [];
  if (!existing.some((item) => item.id === recordId)) return project;
  return {
    ...project,
    troubleshootingHistory: existing.map((item) =>
      item.id === recordId
        ? {
            ...item,
            status: "resolved" as const,
            resolutionNotes: resolutionNotes.trim().slice(0, 1000) || null,
            updatedAt: timestamp,
          }
        : item,
    ),
    updatedAt: timestamp,
  };
}

/* -------------------------------------------------------------------------- */
/* Convenience view selectors                                                 */
/* -------------------------------------------------------------------------- */

export interface BuildBlueprintView {
  progress: BlueprintProgress;
  nextSteps: BlueprintNextSteps;
  stageProgress: BlueprintStageProgress[];
}

export function getBuildBlueprintView(project: EngineeringProject): BuildBlueprintView | null {
  if (!project.buildBlueprint) return null;
  const { tasks, stages } = project.buildBlueprint;
  return {
    progress: getBlueprintProgress(tasks, stages),
    nextSteps: getBlueprintNextSteps(tasks, stages),
    stageProgress: getBlueprintStageProgress(stages, tasks),
  };
}

/** Re-exported so the UI and tests can import the engine from one place. */
export { getBlueprintNextSteps, getBlueprintProgress, getBlueprintStageProgress };
