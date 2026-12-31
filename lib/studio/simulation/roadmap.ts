/**
 * Connect saved Studio simulation findings to Roadmap build tasks.
 *
 * One review task per simulation type is kept up to date (no duplicates).
 * Completing a task never clears the stored simulation warning: only a new
 * deterministic simulation run can show that the finding is resolved.
 */

import type { EngineeringProject } from "@/types/project";
import type { BuildBlueprint, BuildTask, TaskHistoryEntry } from "@/types/blueprint";
import type { StudioSimulationRun, StudioSimulationType } from "@/types/studio-simulation";
import { STUDIO_SIMULATION_TYPE_LABELS } from "@/types/studio-simulation";
import { computeTaskStatuses } from "@/lib/blueprint/dependencies";

export const SIMULATION_REVIEW_STAGE_ID = "bb-stage-studio-simulation-review";

export function simulationReviewTaskId(type: StudioSimulationType): string {
  return `bt-studio-sim-${type}-review`;
}

function taskTitleFor(type: StudioSimulationType): string {
  if (type === "mechanical") {
    return "Review mechanical performance: torque, wheel load, and incline";
  }
  if (type === "electrical") {
    return "Review electrical power: battery runtime, voltage, and current limits";
  }
  return "Review structural stability and loading";
}

function taskInstructionsFor(
  type: StudioSimulationType,
  run: StudioSimulationRun,
): string[] {
  const label = STUDIO_SIMULATION_TYPE_LABELS[type].toLowerCase();
  const revision = run.designRevision;
  const instructions = [
    `Open FORGE Studio → Simulate and inspect the latest ${label} result for design revision ${revision}.`,
    "Review the calculation inputs, assumptions, limitations, and warnings. Confirm which values are catalog-provided, user-provided, estimated, or unknown.",
    run.reviewSummary
      ? `Investigate the flagged finding: ${run.reviewSummary}`
      : "Investigate the flagged engineering limitation.",
  ];
  if (type === "mechanical") {
    instructions.push(
      "Compare motor torque, wheel radius, total mass, incline, and surface assumptions. If you change the design, use an explicitly confirmed proposed change or edit the Studio design.",
    );
  } else if (type === "electrical") {
    instructions.push(
      "Compare battery capacity/voltage, estimated motor load, sensor/additional loads, and current limits. Verify regulator and connector compatibility separately.",
    );
  } else {
    instructions.push(
      "Compare component mass positions with the support span and applied load. Material stress and safety factor still require verified material data or testing.",
    );
  }
  instructions.push(
    "After any change, save the design and run the simulation again. Completing this task does not automatically clear the simulation warning; the fresh simulation result must show the concern is resolved.",
  );
  return instructions;
}

function buildSimulationTask(params: {
  project: EngineeringProject;
  run: StudioSimulationRun;
  existing: BuildTask | null;
  now: string;
}): BuildTask {
  const { project, run, existing, now } = params;
  const type = run.simulationType;
  const id = simulationReviewTaskId(type);
  const label = STUDIO_SIMULATION_TYPE_LABELS[type];
  const finding =
    run.reviewSummary ??
    `The ${label.toLowerCase()} simulation reported limitations on design revision ${run.designRevision}.`;
  const designChangedSinceTask =
    existing != null &&
    existing.simulationDesignFingerprint != null &&
    existing.simulationDesignFingerprint !== run.designFingerprint;
  const preserveStatus = existing?.status ?? "ready";
  const reviewStillNeededOnNewDesign =
    designChangedSinceTask &&
    existing != null &&
    existing.status === "completed";
  const task: BuildTask = {
    id,
    title: taskTitleFor(type),
    description: `${finding} Source: saved simulation ${run.id} (${label}) for design revision ${run.designRevision}. This task is specific to “${project.title}”.`,
    purpose: `Follow up on the ${label.toLowerCase()} finding for “${project.title}” and decide whether the design or operating assumptions need to change. The simulation is a simplified educational model, not a physical test.`,
    stageId: SIMULATION_REVIEW_STAGE_ID,
    subsystemId: null,
    subsystemName: null,
    scope: "verify",
    primaryComponentId: null,
    requiredComponents: [],
    requiredTools: [],
    requiredMaterials: [],
    requiredSkills: [],
    requiredSoftware: [],
    resources: [],
    estimatedDurationHours: 0.5,
    estimatedDuration: "About 30 minutes",
    prerequisiteTaskIds: [],
    instructions: taskInstructionsFor(type, run),
    expectedResult:
      "The engineering limitation is reviewed and either addressed with a new saved simulation result or explicitly accepted with documented reasoning.",
    completionCriteria: [
      `Review the ${label.toLowerCase()} simulation findings and assumptions for design revision ${run.designRevision}.`,
      "Record any design or scenario decision made in response to the finding.",
      "If the design or scenario changes, run and save a new simulation and confirm whether the finding is resolved.",
    ],
    verification: {
      procedure: [
        "Open Studio → Simulate and run the latest saved design with the relevant configuration.",
        "Compare the new saved result and warnings against this review task's finding.",
      ],
      expectedObservation:
        "The latest simulation no longer flags the same limitation, or the remaining limitation is documented and consciously accepted.",
      failureConditions: [
        "The same warning remains with no documented decision or design change.",
        "The design changed after the simulation without re-running it.",
      ],
      troubleshooting: [
        "Inspect missing component data and enter user-provided values where supported.",
        "Test a less severe scenario to isolate which variable controls the limitation.",
      ],
    },
    commonProblems: [
      "Component specifications are missing from the catalog.",
      "A design change was made without re-running the simulation.",
      "Scenario configuration differs from the intended operating conditions.",
    ],
    safetyConsiderations:
      type === "electrical"
        ? [
            "Do not short battery terminals or exceed cell discharge limits.",
            "Verify voltage regulation and polarity before connecting real hardware.",
          ]
        : type === "mechanical"
          ? [
              "Keep fingers and loose cables clear of rotating wheels and gears during physical testing.",
              "A stall condition can overheat motors and exceed driver/battery limits.",
            ]
          : [
              "Do not rely on this simplified model as a certified structural safety check.",
              "Test load-bearing structures gradually and with supervision.",
            ],
    learningRequirementIds: [],
    status: preserveStatus,
    documentationBasis: "project-plan",
    documentationNotes: [
      `Generated from deterministic ${label.toLowerCase()} simulation ${run.id} on design revision ${run.designRevision}.`,
    ],
    missingInformation: run.missingInputs ?? [],
    notes: existing?.notes ? existing.notes.map((note) => ({ ...note })) : [],
    completedAt: existing?.completedAt ?? null,
    completedValidity: existing?.completedValidity ?? null,
    validityReason: existing?.validityReason ?? null,
    aiGuidance: existing?.aiGuidance ?? null,
    progressPercent: existing?.progressPercent ?? null,
    progressNote: existing?.progressNote ?? null,
    blockedReason: existing?.blockedReason ?? null,
    revisionReason: existing?.revisionReason ?? null,
    componentInstanceIds: [...run.componentIds],
    designReviewRequired: existing?.designReviewRequired ?? false,
    designReviewReason: existing?.designReviewReason ?? null,
    updatedAt: now,
    simulationReviewType: type,
    simulationRunId: run.id,
    simulationReviewRevision: run.designRevision,
    simulationDesignFingerprint: run.designFingerprint,
    simulationFinding: finding,
  };
  if (reviewStillNeededOnNewDesign) {
    const reason = `Simulation still flags this concern after design revision ${run.designRevision} (${finding}). Re-run the review before relying on the earlier completion.`;
    return {
      ...task,
      status: "completed",
      completedValidity: "requires-verification",
      validityReason: reason,
      designReviewRequired: true,
      designReviewReason: reason,
      revisionReason: reason,
    };
  }
  if (
    designChangedSinceTask &&
    (existing?.status === "in-progress" || existing?.status === "needs-revision")
  ) {
    const reason = `Design changed after simulation review began. The latest simulation still flags: ${finding}`;
    return {
      ...task,
      designReviewRequired: true,
      designReviewReason: reason,
      revisionReason: reason,
    };
  }
  return task;
}

function addTaskToSimulationStage(
  blueprint: BuildBlueprint,
  task: BuildTask,
): { stages: BuildBlueprint["stages"]; tasks: BuildTask[] } {
  const existingStages = blueprint.stages ?? [];
  const existingStage = existingStages.find(
    (stage) => stage.id === SIMULATION_REVIEW_STAGE_ID,
  );
  const existingTask = blueprint.tasks.find((item) => item.id === task.id) ?? null;
  const staleStageIds = new Set<string>();
  if (existingTask && existingTask.stageId !== SIMULATION_REVIEW_STAGE_ID) {
    staleStageIds.add(existingTask.stageId);
  }
  let stages = existingStages.map((stage) => {
    if (stage.id === SIMULATION_REVIEW_STAGE_ID) return stage;
    if (staleStageIds.has(stage.id)) {
      return {
        ...stage,
        taskIds: stage.taskIds.filter((id) => id !== task.id),
      };
    }
    return stage;
  });
  if (existingStage) {
    stages = stages.map((stage) =>
      stage.id === SIMULATION_REVIEW_STAGE_ID
        ? {
            ...stage,
            taskIds: Array.from(new Set([...stage.taskIds, task.id])),
          }
        : stage,
    );
  } else {
    const maxOrder = stages.reduce((max, stage) => Math.max(max, stage.order), 0);
    stages = [
      ...stages,
      {
        id: SIMULATION_REVIEW_STAGE_ID,
        title: "Simulation review",
        description:
          "Engineering review tasks generated from saved deterministic simulation findings. Completing a task does not clear a simulation warning; re-run the simulation to check.",
        order: maxOrder + 1,
        sourceStageId: null,
        taskIds: [task.id],
        prerequisiteStageIds: [],
        estimatedDurationHours: null,
      },
    ];
  }
  const withoutTask = blueprint.tasks.filter((item) => item.id !== task.id);
  const tasks = computeTaskStatuses([...withoutTask, task]).tasks;
  return { stages, tasks };
}

function appendHistory(
  existing: EngineeringProject["taskHistory"],
  entry: Omit<TaskHistoryEntry, "id">,
): EngineeringProject["taskHistory"] {
  const list = existing ? [...existing] : [];
  const id = `th-sim-${entry.taskId}-${entry.at}-${list.filter((item) => item.taskId === entry.taskId).length + 1}`.slice(
    0,
    200,
  );
  list.push({ id, ...entry });
  return list;
}

export function findSimulationReviewTask(
  project: EngineeringProject,
  type: StudioSimulationType,
): BuildTask | null {
  const tasks = project.buildBlueprint?.tasks ?? [];
  const id = simulationReviewTaskId(type);
  return (
    tasks.find((task) => task.id === id) ??
    tasks.find((task) => task.simulationReviewType === type) ??
    null
  );
}

/**
 * Add or update the review task for a saved simulation run. Returns a new
 * project record. Unrelated tasks and completed work are left untouched.
 */
export function syncSimulationReviewTask(
  project: EngineeringProject,
  run: StudioSimulationRun,
  now: string,
): EngineeringProject {
  const blueprint = project.buildBlueprint;
  if (!blueprint) return project;
  const type = run.simulationType;
  const existing = findSimulationReviewTask(project, type);

  if (!run.reviewNeeded || !run.reviewSummary) {
    if (!existing) return project;
    // A newer simulation run for the same type no longer flags a concern.
    if (existing.status === "completed") {
      const reason = "The latest saved simulation run no longer flags this concern.";
      if (
        existing.completedValidity === "no-longer-relevant" &&
        existing.validityReason === reason
      ) {
        return project;
      }
      const updated: BuildTask = {
        ...existing,
        completedValidity: "no-longer-relevant",
        validityReason: reason,
        designReviewRequired: false,
        designReviewReason: null,
        updatedAt: now,
      };
      const tasks = blueprint.tasks.map((task) =>
        task.id === existing.id ? updated : task,
      );
      return {
        ...project,
        buildBlueprint: { ...blueprint, tasks },
        taskHistory: appendHistory(project.taskHistory, {
          taskId: updated.id,
          taskTitle: updated.title,
          at: now,
          type: "invalidated",
          previousStatus: existing.status,
          nextStatus: updated.status,
          validity: "no-longer-relevant",
          note: reason,
          revision: run.designRevision,
        }),
      };
    }
    // Remove an unfinished review task once a fresh simulation finds no concern.
    const stageTasks = blueprint.stages.map((stage) => ({
      ...stage,
      taskIds: stage.taskIds.filter((id) => id !== existing.id),
    }));
    const stages = stageTasks.filter(
      (stage) =>
        stage.id !== SIMULATION_REVIEW_STAGE_ID || stage.taskIds.length > 0,
    );
    const tasks = blueprint.tasks.filter((task) => task.id !== existing.id);
    return {
      ...project,
      buildBlueprint: { ...blueprint, stages, tasks },
      taskHistory: appendHistory(project.taskHistory, {
        taskId: existing.id,
        taskTitle: existing.title,
        at: now,
        type: "removed",
        previousStatus: existing.status,
        nextStatus: null,
        validity: null,
        note: "Latest saved simulation run no longer flags this concern.",
        revision: run.designRevision,
      }),
    };
  }

  const task = buildSimulationTask({ project, run, existing, now });
  const { stages, tasks } = addTaskToSimulationStage(blueprint, task);
  const changed =
    !existing ||
    existing.title !== task.title ||
    existing.description !== task.description ||
    existing.simulationRunId !== task.simulationRunId ||
    existing.simulationFinding !== task.simulationFinding ||
    existing.designReviewRequired !== task.designReviewRequired;
  if (!changed) return project;
  const historyType = existing ? "updated" : "created";
  return {
    ...project,
    buildBlueprint: { ...blueprint, stages, tasks },
    taskHistory: appendHistory(project.taskHistory, {
      taskId: task.id,
      taskTitle: task.title,
      at: now,
      type: historyType,
      previousStatus: existing?.status ?? null,
      nextStatus: task.status,
      validity: task.completedValidity ?? null,
      note: existing
        ? `Updated from simulation run ${run.id} on design revision ${run.designRevision}.`
        : `Created from simulation run ${run.id} on design revision ${run.designRevision}.`,
      revision: run.designRevision,
    }),
  };
}
