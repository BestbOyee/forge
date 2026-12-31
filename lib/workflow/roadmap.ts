/**
 * Deterministic project roadmap and next-action engine (Phase 7).
 *
 * Every stage status, blocker, progress value, and recommendation is derived
 * from existing project records: the engineering blueprint, compatibility and
 * feasibility results, saved simulation experiments, the adaptive build
 * blueprint, and Build Workspace records. AI is never consulted here.
 */

import type { EngineeringProject } from "@/types/project";
import type {
  BuildHistoryEvent,
  BuildSectionId,
  BuildWorkspace,
  EngineeringIssue,
  PhysicalTest,
} from "@/types/build";
import type { BuildTask } from "@/types/blueprint";
import type {
  ProjectRoadmap,
  WorkflowAction,
  WorkflowActionKind,
  WorkflowActionPriority,
  WorkflowActivityItem,
  WorkflowAttentionItem,
  WorkflowStage,
  WorkflowStageId,
  WorkflowStageStatus,
  WorkflowStageStep,
  WorkflowStageVisual,
  WorkflowTaskCriterion,
  WorkflowTaskSubtask,
  WorkflowToolId,
} from "@/types/workflow";
import { WORKFLOW_STAGE_TITLES } from "@/types/workflow";
import {
  getRoadmapSubtaskRecords,
  getRoadmapTaskRecords,
  roadmapSubtaskKey,
  roadmapTaskKey,
} from "@/lib/workflow/tasks";
import { computeProjectCompatibility, computeProjectFeasibility } from "@/lib/projects/workflow";
import { ensureBuildWorkspace } from "@/lib/build/workspace";
import { allMissingResources } from "@/lib/build/resources";
import { isTaskCompletionValid } from "@/lib/blueprint/dependencies";
import { getBlueprintProgress } from "@/lib/blueprint/progress";
import { getBuildHistory } from "@/lib/build/report";
import { normalizeStudioDesign } from "@/lib/studio/design";

const STAGE_ORDER: WorkflowStageId[] = [
  "define",
  "design",
  "validate",
  "simulate",
  "build",
  "test",
  "improve",
];

const PRIORITY_WEIGHT: Record<WorkflowActionPriority, number> = {
  critical: 0,
  high: 1,
  normal: 2,
  low: 3,
};

function unique(items: ReadonlyArray<string>): string[] {
  return Array.from(new Set(items.map((item) => item.trim()).filter((item) => item.length > 0)));
}

function percentMet(criteria: ReadonlyArray<boolean>): number {
  if (criteria.length === 0) return 0;
  return Math.round((criteria.filter(Boolean).length / criteria.length) * 100);
}

function plural(count: number, singular: string, pluralForm = `${singular}s`): string {
  return count === 1 ? singular : pluralForm;
}

export function latestTestsByIdentity(allTests: ReadonlyArray<PhysicalTest>): PhysicalTest[] {
  const byId = new Map(allTests.map((test) => [test.id, test]));
  const latestByRoot = new Map<string, PhysicalTest>();
  for (const test of allTests) {
    let root = test;
    const seen = new Set<string>();
    while (root.parentTestId && byId.has(root.parentTestId) && !seen.has(root.parentTestId)) {
      seen.add(root.id);
      root = byId.get(root.parentTestId)!;
    }
    const current = latestByRoot.get(root.id);
    if (!current) {
      latestByRoot.set(root.id, test);
      continue;
    }
    if (
      test.iteration > current.iteration ||
      (test.iteration === current.iteration && Date.parse(test.updatedAt) > Date.parse(current.updatedAt))
    ) {
      latestByRoot.set(root.id, test);
    }
  }
  return Array.from(latestByRoot.values());
}

type RoadmapStepSeed = Pick<WorkflowStageStep, "id" | "label" | "done" | "detail"> & {
  required?: boolean;
};

interface StageDraft {
  id: WorkflowStageId;
  objective: string;
  whyItMatters: string;
  visual: WorkflowStageVisual;
  complete: boolean;
  progressPercent: number;
  completedActions: number;
  totalActions: number;
  remainingActions: number;
  subsystems: string[];
  components: string[];
  tools: string[];
  materials: string[];
  completionCriteria: string[];
  met: boolean[];
  steps: RoadmapStepSeed[];
  primaryTool: WorkflowToolId;
  relatedTools: WorkflowToolId[];
  blockerTitles: string[];
}

type ResolvedStageDraft = Omit<StageDraft, "steps"> & { steps: WorkflowStageStep[] };

/** Short one-line text for task cards; detailed steps stay in the task workspace. */
function shortText(value: string, max = 150): string {
  const text = value.replace(/\s+/g, " ").trim();
  if (text.length <= max) return text;
  return `${text.slice(0, max - 1).trimEnd()}…`;
}

function action(input: Omit<WorkflowAction, "targetStageId" | "buildSection" | "taskId"> & {
  targetStageId?: WorkflowStageId;
  buildSection?: BuildSectionId | null;
  taskId?: string | null;
}): WorkflowAction {
  return {
    ...input,
    targetStageId: input.targetStageId ?? input.stageId,
    buildSection: input.buildSection ?? null,
    taskId: input.taskId ?? null,
  };
}

function taskAction(
  task: BuildTask,
  kind: "start" | "continue" | "revise" | "blocked",
): WorkflowAction {
  const id = `build-task-${kind}-${task.id}`;
  if (kind === "continue") {
    return action({
      id,
      title: `Continue: ${task.title}`,
      description: task.progressNote || task.purpose || task.description,
      whyItMatters: task.purpose || "Finishing an in-progress task keeps the construction plan accurate.",
      stageId: "build",
      tool: "build-workspace",
      buildSection: "instructions",
      taskId: task.id,
      priority: "high",
      kind: "task",
      actionLabel: "Continue task",
    });
  }
  if (kind === "revise") {
    return action({
      id,
      title: task.designReviewRequired ? `Review: ${task.title}` : `Revise: ${task.title}`,
      description:
        task.designReviewReason ||
        task.revisionReason ||
        task.purpose ||
        "New evidence shows this completed task needs revision.",
      whyItMatters:
        task.purpose ||
        "Affected completed work must be reviewed after a design change before relying on it.",
      stageId: "build",
      tool: "build-workspace",
      buildSection: "instructions",
      taskId: task.id,
      priority: "high",
      kind: "task",
      actionLabel: "Revise task",
    });
  }
  if (kind === "blocked") {
    return action({
      id,
      title: `Unblock: ${task.title}`,
      description: task.blockedReason || "A prerequisite or required resource is missing.",
      whyItMatters: task.purpose || "Blocked tasks stop later dependent work.",
      stageId: "build",
      tool: "build-workspace",
      buildSection: "instructions",
      taskId: task.id,
      priority: "high",
      kind: "task",
      actionLabel: "Review blocker",
    });
  }
  return action({
    id,
    title: `Start: ${task.title}`,
    description: task.purpose || task.description,
    whyItMatters: task.purpose || "This is the next ready step in the project-specific build plan.",
    stageId: "build",
    tool: "build-workspace",
    buildSection: "instructions",
    taskId: task.id,
    priority: "normal",
    kind: "task",
    actionLabel: "Start task",
  });
}

function activityTarget(
  event: BuildHistoryEvent,
): Pick<WorkflowActivityItem, "stageId" | "targetStageId" | "tool" | "buildSection"> {
  const kind = event.kind;
  if (kind.startsWith("task-")) {
    return { stageId: "build", targetStageId: "build", tool: "build-workspace", buildSection: "instructions" };
  }
  if (
    kind === "component-installed" ||
    kind === "component-replaced" ||
    kind === "resource-updated"
  ) {
    return { stageId: "build", targetStageId: "build", tool: "build-workspace", buildSection: "resources" };
  }
  if (kind === "design-modification" || kind === "blueprint-updated") {
    return { stageId: "design", targetStageId: "design", tool: "architecture", buildSection: null };
  }
  if (kind === "measurement-recorded") {
    return { stageId: "test", targetStageId: "test", tool: "build-workspace", buildSection: "measurements" };
  }
  if (kind === "experiment-conducted") {
    return { stageId: "simulate", targetStageId: "simulate", tool: "simulation", buildSection: null };
  }
  if (kind === "simulation-compared") {
    return { stageId: "test", targetStageId: "test", tool: "build-workspace", buildSection: "comparisons" };
  }
  if (kind === "problem-identified" || kind === "issue-resolved") {
    return { stageId: "improve", targetStageId: "improve", tool: "build-workspace", buildSection: "issues" };
  }
  if (kind === "test-created" || kind === "test-completed") {
    return { stageId: "test", targetStageId: "test", tool: "build-workspace", buildSection: "tests" };
  }
  if (kind === "proposal-created" || kind === "proposal-approved") {
    return { stageId: "improve", targetStageId: "improve", tool: "proposals", buildSection: null };
  }
  if (kind === "build-log") {
    return { stageId: "build", targetStageId: "build", tool: "build-workspace", buildSection: "log" };
  }
  return { stageId: "define", targetStageId: "define", tool: "requirements", buildSection: null };
}

function failureTitle(test: PhysicalTest): string {
  if (test.result?.status === "failed") return `Test failed: ${test.name}`;
  return `Test needs investigation: ${test.name}`;
}

/**
 * Build the complete deterministic project roadmap, next-action list,
 * attention list, and activity timeline.
 */
export function buildProjectRoadmap(project: EngineeringProject): ProjectRoadmap {
  const blueprint = project.blueprint;
  const buildBlueprint = project.buildBlueprint ?? null;
  const tasks = buildBlueprint?.tasks ?? [];
  const workspace: BuildWorkspace = ensureBuildWorkspace(project);
  const workspaceTests = workspace.tests;
  const workspaceMeasurements = workspace.measurements;
  const workspaceComparisons = workspace.comparisons;
  const workspaceIssues = workspace.issues;
  const workspaceProposals = workspace.proposals;
  const experiments = project.experiments ?? [];
  const currentExperiments = experiments.filter((experiment) => !experiment.invalidatedByChangeId);
  const outdatedExperiments = experiments.filter((experiment) => experiment.invalidatedByChangeId);
  const latestExperiment = [...currentExperiments].sort(
    (a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt),
  )[0];

  const subsystemsAll = (blueprint?.subsystems ?? []).map((item) => item.name);
  const componentsAll = blueprint?.components ?? [];
  const componentNames = componentsAll.map((item) => item.name);
  const componentNameById = new Map(componentsAll.map((item) => [item.id, item.name]));
  const subsystemNameById = new Map((blueprint?.subsystems ?? []).map((item) => [item.id, item.name]));

  const storedCompatibility = project.compatibility ?? null;
  const effectiveCompatibility =
    storedCompatibility ?? (blueprint ? computeProjectCompatibility(project, project.updatedAt) : null);
  const checksTotal = effectiveCompatibility?.results.length ?? 0;
  const incompatibleResults = (effectiveCompatibility?.results ?? []).filter(
    (result) => result.status === "incompatible",
  );
  const conditionalResults = (effectiveCompatibility?.results ?? []).filter(
    (result) => result.status === "compatible-with-conditions",
  );
  const unknownResults = (effectiveCompatibility?.results ?? []).filter(
    (result) => result.status === "unknown",
  );
  const incompatibleCount = incompatibleResults.length;
  const conditionalCount = conditionalResults.length;
  const unknownCount = unknownResults.length;
  const compatibilityHasRun = storedCompatibility != null;

  const storedFeasibility = project.feasibility ?? null;
  const effectiveFeasibility =
    storedFeasibility ?? (blueprint ? computeProjectFeasibility(project, project.updatedAt) : null);
  const feasibilityStatus = effectiveFeasibility?.overallAssessment.status ?? null;
  const feasibilityOk = feasibilityStatus === "feasible" || feasibilityStatus === "feasible-with-caveats";
  const hasFeasibility = storedFeasibility != null;

  const buildProgress = getBlueprintProgress(tasks, buildBlueprint?.stages ?? []);
  const validCompletedTasks = tasks.filter((task) => isTaskCompletionValid(task)).length;
  const blockedTasks = tasks.filter((task) => task.status === "blocked");
  const revisionTasks = tasks.filter(
    (task) =>
      task.status === "needs-revision" ||
      (task.status === "completed" && task.designReviewRequired === true),
  );
  const inProgressTasks = tasks.filter((task) => task.status === "in-progress");
  const readyTasks = tasks.filter((task) => task.status === "ready");
  const buildPlanExists = Boolean(buildBlueprint && tasks.length > 0);
  const missingResources = allMissingResources(project, workspace.inventory);
  const missingResourceNames = [
    ...missingResources.components.map((item) => item.name),
    ...missingResources.materials.map((item) => item.name),
    ...missingResources.tools.map((item) => item.name),
  ];
  const missingResourceCount = missingResourceNames.length;

  const latestTests = latestTestsByIdentity(workspaceTests);
  const latestMeasurement = [...workspaceMeasurements].sort(
    (a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp),
  )[0];
  const latestTestsWithResults = latestTests.filter((test) => test.result != null);
  const latestFailedTests = latestTestsWithResults.filter((test) => test.result?.status !== "passed");
  const latestPendingTests = latestTests.filter((test) => test.result == null);
  const readyComparisons = workspaceComparisons.filter((comparison) => comparison.status === "ready");
  const openIssues = workspaceIssues.filter(
    (issue) => issue.status === "open" || issue.status === "investigating",
  );
  const openTroubleshooting = (project.troubleshootingHistory ?? []).filter(
    (record) => record.status === "open",
  );
  const proposedProposals = workspaceProposals.filter((proposal) => proposal.status === "proposed");
  const analysis = project.engineeringAnalysis ?? null;
  const studioDesign = normalizeStudioDesign(project.studioDesign, project.id);
  const studioComponentCount = studioDesign?.components.length ?? 0;
  const designStudioDone = studioComponentCount > 0;

  /* ---------------------------------------------------------------------- */
  /* Stage drafts and stage-specific actions                                */
  /* ---------------------------------------------------------------------- */

  const actions: WorkflowAction[] = [];

  /* Define ---------------------------------------------------------------- */
  const defineCriteria = [
    "The project objective and desired outcome are written down.",
    "Requirements, disciplines, and technical challenges are defined.",
    "A system architecture with subsystems is recorded.",
  ];
  const defineMet = [
    project.objective.trim().length > 0 && project.desiredOutcome.trim().length > 0,
    analysis != null,
    blueprint != null && subsystemsAll.length > 0,
  ];
  if (!defineMet[0]) {
    actions.push(
      action({
        id: "define-objective",
        title: "Write your project objective",
        description: "State what the project should accomplish and what outcome you want.",
        whyItMatters: "A clear objective keeps design, simulation, and tests aligned.",
        stageId: "define",
        tool: "requirements",
        priority: "high",
        kind: "define",
        actionLabel: "Open requirements",
      }),
    );
  }
  if (!defineMet[1]) {
    actions.push(
      action({
        id: "define-requirements",
        title: "Define the engineering requirements",
        description: "Generate the problem definition, disciplines involved, and technical challenges from your idea.",
        whyItMatters: "Design choices and completion criteria are checked against explicit requirements.",
        stageId: "define",
        tool: "requirements",
        priority: "high",
        kind: "define",
        actionLabel: "Open requirements",
      }),
    );
  }
  if (!defineMet[2]) {
    actions.push(
      action({
        id: "define-architecture",
        title: "Create the system architecture",
        description: "Turn the requirements into subsystems and component roles.",
        whyItMatters: "The architecture defines what each subsystem must provide.",
        stageId: "define",
        tool: "architecture",
        priority: "high",
        kind: "define",
        actionLabel: "Open architecture",
      }),
    );
  }
  const defineDraft: StageDraft = {
    id: "define",
    objective:
      project.objective.trim().length > 0
        ? `Define the problem and requirements for: ${project.objective}`
        : "Define the engineering problem, requirements, and system architecture.",
    whyItMatters: "A clear problem statement and requirements keep later design decisions focused.",
    visual: "goal",
    complete: defineMet.every(Boolean),
    progressPercent: percentMet(defineMet),
    completedActions: defineMet.filter(Boolean).length,
    totalActions: defineCriteria.length,
    remainingActions: defineCriteria.length - defineMet.filter(Boolean).length,
    subsystems: subsystemsAll.slice(0, 8),
    components: [],
    tools: [],
    materials: [],
    completionCriteria: defineCriteria,
    met: defineMet,
    steps: [
      {
        id: "define-objective",
        label: "Write the project objective and desired outcome",
        done: defineMet[0],
        detail: defineMet[0]
          ? "Objective and desired outcome recorded."
          : "State what the project should do and what success looks like.",
      },
      {
        id: "define-requirements",
        label: "Define the engineering requirements",
        done: defineMet[1],
        detail: analysis
          ? `${analysis.requirements.performanceRequirements.length} performance requirements recorded for ${project.title}.`
          : "Analyze the idea to record disciplines and technical challenges.",
      },
      {
        id: "define-architecture",
        label: "Record the system architecture",
        done: defineMet[2],
        detail:
          subsystemsAll.length > 0
            ? `${subsystemsAll.length} subsystems: ${subsystemsAll.slice(0, 3).join(", ")}${subsystemsAll.length > 3 ? ", +" + (subsystemsAll.length - 3) + " more" : ""}.`
            : "Add subsystems to turn the requirements into building blocks.",
      },
    ],
    primaryTool: "requirements",
    relatedTools: ["requirements", "architecture"],
    blockerTitles: [],
  };

  /* Design ---------------------------------------------------------------- */
  const designCriteria = [
    "The architecture and selected components are recorded.",
    "Compatibility checks have been run on the selected components.",
    "No incompatible component checks remain.",
  ];
  const designMet = [
    subsystemsAll.length > 0 && componentsAll.length > 0,
    compatibilityHasRun && checksTotal > 0,
    checksTotal > 0 && incompatibleCount === 0,
  ];
  const designBlockers: string[] = [];
  if (componentsAll.length === 0) {
    designBlockers.push("No project components are selected yet.");
    actions.push(
      action({
        id: "design-components",
        title: "Choose components for the architecture",
        description: "Add or link parts from the catalog so each subsystem has what it needs.",
        whyItMatters: "Compatibility, cost, and build tasks depend on real component choices.",
        stageId: "design",
        tool: "components",
        priority: "high",
        kind: "component",
        actionLabel: "Choose components",
      }),
    );
  }
  if (!compatibilityHasRun || checksTotal === 0) {
    designBlockers.push("Compatibility checks have not been run yet.");
    actions.push(
      action({
        id: "design-run-compatibility",
        title: "Run compatibility checks",
        description: "Check electrical, power, mechanical, communication, and resource compatibility for the selected parts.",
        whyItMatters: "The build plan must not treat an unverified or conflicting design as valid.",
        stageId: "design",
        tool: "compatibility",
        priority: "high",
        kind: "compatibility",
        actionLabel: "Run checks",
      }),
    );
  }
  if (incompatibleCount > 0) {
    const titles = incompatibleResults.slice(0, 2).map((result) => result.title);
    designBlockers.push(
      `${incompatibleCount} incompatible ${plural(incompatibleCount, "check")}: ${titles.join("; ")}`,
    );
    actions.push(
      action({
        id: "design-fix-incompatibility",
        title: `Resolve ${incompatibleCount} incompatible component ${plural(incompatibleCount, "check")}`,
        description: `Conflicting ${plural(incompatibleCount, "result")}: ${titles.join("; ")}. Review the suggested replacement or change the component selection.`,
        whyItMatters: "FORGE does not let a design progress while known incompatibilities remain.",
        stageId: "design",
        tool: "compatibility",
        priority: "critical",
        kind: "compatibility",
        actionLabel: "Review compatibility",
      }),
    );
  }
  if (compatibilityHasRun && conditionalCount > 0) {
    actions.push(
      action({
        id: "design-review-conditional",
        title: `Review ${conditionalCount} conditional compatibility ${plural(conditionalCount, "check")}`,
        description: conditionalResults
          .slice(0, 2)
          .map((result) => result.title)
          .join("; "),
        whyItMatters: "Conditional checks are allowed only when the listed conditions are met.",
        stageId: "design",
        tool: "compatibility",
        priority: "normal",
        kind: "compatibility",
        actionLabel: "Review conditions",
      }),
    );
  }
  if (compatibilityHasRun && unknownCount > 0) {
    actions.push(
      action({
        id: "design-review-unknown",
        title: `Review ${unknownCount} unknown compatibility ${plural(unknownCount, "check")}`,
        description: "Some checks could not decide because component data is missing. Link catalog parts or verify specs.",
        whyItMatters: "Unknown compatibility is not the same as compatible.",
        stageId: "design",
        tool: "compatibility",
        priority: "low",
        kind: "compatibility",
        actionLabel: "Review checks",
      }),
    );
  }
  const designDraft: StageDraft = {
    id: "design",
    objective: "Choose components that meet the requirements and check that they work together.",
    whyItMatters: "Good component choices prevent electrical, mechanical, and resource conflicts during construction.",
    visual: "architecture",
    complete: designMet.every(Boolean),
    progressPercent: percentMet(designMet),
    completedActions: designMet.filter(Boolean).length,
    totalActions: designCriteria.length,
    remainingActions: designCriteria.length - designMet.filter(Boolean).length,
    subsystems: subsystemsAll.slice(0, 8),
    components: unique(componentNames).slice(0, 12),
    tools: [],
    materials: [],
    completionCriteria: designCriteria,
    met: designMet,
    steps: [
      {
        id: "design-parts",
        label: "Confirm the architecture and selected components",
        done: designMet[0],
        detail:
          componentsAll.length > 0
            ? `${componentsAll.length} components across ${subsystemsAll.length} subsystems.`
            : "Choose components for each subsystem.",
      },
      {
        id: "design-studio",
        label: "Design your physical assembly",
        done: designStudioDone,
        required: false,
        detail: designStudioDone
          ? `${studioComponentCount} placed ${plural(studioComponentCount, "component")} saved in 3D Studio.`
          : "Arrange the project's physical components in 3D Studio and save the assembly.",
      },
      {
        id: "design-compatibility",
        label: "Run compatibility checks",
        done: designMet[1],
        detail: compatibilityHasRun
          ? `${checksTotal} deterministic checks saved.`
          : `Check the ${componentsAll.length} selected ${plural(componentsAll.length, "component")} before building.`,
      },
      {
        id: "design-resolve-conflicts",
        label: "Resolve incompatible component checks",
        done: designMet[2],
        detail:
          incompatibleCount > 0
            ? `${incompatibleCount} incompatible: ${incompatibleResults.slice(0, 2).map((result) => result.title).join("; ")}`
            : conditionalCount > 0
              ? `No incompatible checks; ${conditionalCount} conditional ${plural(conditionalCount, "check")} to review.`
              : compatibilityHasRun
                ? "No incompatible checks remain."
                : "Run checks to confirm the selected parts work together.",
      },
    ],
    primaryTool:
      incompatibleCount > 0 || !compatibilityHasRun || checksTotal === 0
        ? "compatibility"
        : componentsAll.length > 0
          ? "components"
          : "architecture",
    relatedTools: ["architecture", "components", "compatibility", "feasibility", "alternatives"],
    blockerTitles: designBlockers,
  };

  /* Validate -------------------------------------------------------------- */
  const validateCriteria = [
    "A deterministic feasibility report exists for this design.",
    "Budget, tools, materials, software, and time are workable.",
    "No incompatible component checks remain.",
  ];
  const validateMet = [
    hasFeasibility,
    hasFeasibility && feasibilityOk,
    checksTotal > 0 && incompatibleCount === 0,
  ];
  const validateBlockers: string[] = [];
  if (!hasFeasibility) {
    validateBlockers.push("Feasibility has not been checked yet.");
    actions.push(
      action({
        id: "validate-run-feasibility",
        title: "Run the feasibility check",
        description: "Check the design against your budget, tools, materials, software, skills, and time.",
        whyItMatters: "Feasibility shows whether the plan can work with the resources you actually have.",
        stageId: "validate",
        tool: "feasibility",
        priority: "high",
        kind: "feasibility",
        actionLabel: "Run feasibility check",
      }),
    );
  } else if (feasibilityStatus === "not-feasible") {
    validateBlockers.push("The feasibility report found blocking constraints.");
    actions.push(
      action({
        id: "validate-resolve-feasibility",
        title: "Resolve constraints or compare alternatives",
        description:
          effectiveFeasibility?.overallAssessment.summary ??
          "Review the blocking constraints and compare design alternatives.",
        whyItMatters: "A plan with blocking constraints should be adjusted before spending time and money on it.",
        stageId: "validate",
        tool: "alternatives",
        priority: "high",
        kind: "feasibility",
        actionLabel: "Compare alternatives",
      }),
      action({
        id: "validate-review-feasibility",
        title: "Review feasibility findings",
        description: "Inspect the budget, resource, time, and technical findings behind the report.",
        whyItMatters: "Understanding the limiting constraint helps you choose a useful change.",
        stageId: "validate",
        tool: "feasibility",
        priority: "normal",
        kind: "feasibility",
        actionLabel: "Review feasibility",
      }),
    );
  } else if (feasibilityStatus === "unknown") {
    validateBlockers.push("Feasibility needs more information.");
    actions.push(
      action({
        id: "validate-add-information",
        title: "Add information for the feasibility check",
        description: "Fill in missing budget, tools, materials, or time details so the check can decide.",
        whyItMatters: "Insufficient information is not treated as a feasible plan.",
        stageId: "validate",
        tool: "feasibility",
        priority: "high",
        kind: "feasibility",
        actionLabel: "Review missing information",
      }),
    );
  }
  if (checksTotal === 0 || incompatibleCount > 0) {
    validateBlockers.push("Component compatibility must be resolved before validation can finish.");
  }
  const validateDraft: StageDraft = {
    id: "validate",
    objective: "Check that the design fits your budget, resources, time, and component constraints.",
    whyItMatters: "Validation separates an interesting idea from a plan you can actually build.",
    visual: "checks",
    complete: validateMet.every(Boolean),
    progressPercent: percentMet(validateMet),
    completedActions: validateMet.filter(Boolean).length,
    totalActions: validateCriteria.length,
    remainingActions: validateCriteria.length - validateMet.filter(Boolean).length,
    subsystems: subsystemsAll.slice(0, 6),
    components: [],
    tools: unique(blueprint?.requiredTools ?? []).slice(0, 10),
    materials: unique(blueprint?.requiredMaterials ?? []).slice(0, 10),
    completionCriteria: validateCriteria,
    met: validateMet,
    steps: [
      {
        id: "validate-feasibility",
        label: "Run the feasibility check",
        done: validateMet[0],
        detail: hasFeasibility
          ? `Feasibility report saved: ${feasibilityStatus?.replace(/-/g, " ")}.`
          : "Check the design against budget, tools, materials, time, and skills.",
      },
      {
        id: "validate-constraints",
        label: "Confirm budget, tools, materials, and time fit",
        done: validateMet[1],
        detail: hasFeasibility
          ? effectiveFeasibility?.overallAssessment.summary ?? "Review the feasibility findings."
          : "Run the check first so FORGE can assess your constraints.",
      },
      {
        id: "validate-compatibility",
        label: "Confirm compatibility has no conflicts",
        done: validateMet[2],
        detail:
          checksTotal > 0 && incompatibleCount === 0
            ? "No incompatible component checks."
            : "Resolve compatibility before validation can finish.",
      },
    ],
    primaryTool: "feasibility",
    relatedTools: ["feasibility", "alternatives", "compatibility"],
    blockerTitles: validateBlockers,
  };

  /* Simulate -------------------------------------------------------------- */
  const simulateCriteria = ["At least one up-to-date simulation experiment is saved for this project."];
  const simulateMet = [currentExperiments.length > 0];
  if (currentExperiments.length === 0) {
    actions.push(
      action({
        id: "simulate-run-experiment",
        title: "Run a simulation and save an experiment",
        description:
          experiments.length > 0
            ? "Earlier experiments are outdated because the design changed. Run a new simulation with the current project values."
            : "Use a model to predict behavior under your project conditions, then save the run with a hypothesis.",
        whyItMatters: "Saved predictions give you a baseline for comparing real measurements later.",
        stageId: "simulate",
        tool: "simulation",
        priority: "normal",
        kind: "simulation",
        actionLabel: "Open Simulation Lab",
      }),
    );
  }
  const simulateDraft: StageDraft = {
    id: "simulate",
    objective: "Test the design with deterministic models before spending time and money on hardware.",
    whyItMatters: "A saved simulation gives a clear prediction that physical tests can check.",
    visual: "simulation",
    complete: simulateMet.every(Boolean),
    progressPercent: percentMet(simulateMet),
    completedActions: simulateMet.filter(Boolean).length,
    totalActions: simulateCriteria.length,
    remainingActions: simulateCriteria.length - simulateMet.filter(Boolean).length,
    subsystems: subsystemsAll.slice(0, 6),
    components: unique(componentNames).slice(0, 8),
    tools: ["Simulation Lab"],
    materials: [],
    completionCriteria: simulateCriteria,
    met: simulateMet,
    steps: [
      {
        id: "simulate-run",
        label: `Run and save a simulation for ${project.title}`,
        done: simulateMet[0],
        detail: latestExperiment
          ? `${latestExperiment.simulationName}: ${latestExperiment.name}`
          : outdatedExperiments.length > 0
            ? "Earlier experiments are outdated after a design change."
            : "Choose a model, check the inputs, and save the experiment.",
      },
    ],
    primaryTool: "simulation",
    relatedTools: ["simulation"],
    blockerTitles: [],
  };

  /* Build ----------------------------------------------------------------- */
  const buildCriteria = [
    "A build plan is generated from the architecture.",
    "All construction tasks are completed as valid work.",
    "Required components, tools, and materials are available.",
    "No build task is blocked or needs revision.",
  ];
  const buildBlockers: string[] = [];
  if (!buildPlanExists) {
    buildBlockers.push(
      buildBlueprint ? "The build plan has no tasks." : "The build plan has not been generated yet.",
    );
    actions.push(
      action({
        id: "build-generate-plan",
        title: "Generate your build plan",
        description: "Turn the architecture into ordered construction tasks with prerequisites, tools, and verification.",
        whyItMatters: "A build plan turns the design into safe, specific steps you can complete in order.",
        stageId: "build",
        tool: "build-plan",
        priority: "normal",
        kind: "plan",
        actionLabel: "Generate build plan",
      }),
    );
  } else {
    if (revisionTasks.length > 0) {
      buildBlockers.push(
        ...revisionTasks.slice(0, 2).map((task) =>
          task.designReviewRequired
            ? `Task needs design review: ${task.title}`
            : `Task needs revision: ${task.title}`,
        ),
      );
      actions.push(...revisionTasks.slice(0, 2).map((task) => taskAction(task, "revise")));
    }
    if (inProgressTasks.length > 0) {
      actions.push(...inProgressTasks.slice(0, 2).map((task) => taskAction(task, "continue")));
    }
    if (readyTasks.length > 0) {
      actions.push(...readyTasks.slice(0, 2).map((task) => taskAction(task, "start")));
    }
    if (blockedTasks.length > 0) {
      buildBlockers.push(...blockedTasks.slice(0, 2).map((task) => `Task blocked: ${task.title}`));
      actions.push(...blockedTasks.slice(0, 2).map((task) => taskAction(task, "blocked")));
    }
  }
  if (buildPlanExists && missingResourceCount > 0) {
    buildBlockers.push(
      `${missingResourceCount} required ${plural(missingResourceCount, "resource")} still missing or not installed.`,
    );
    actions.push(
      action({
        id: "build-resolve-resources",
        title: `Resolve missing resources (${missingResourceCount})`,
        description: `Start with: ${missingResourceNames.slice(0, 3).join(", ")}. Mark what you own, install parts, or review catalog alternatives.`,
        whyItMatters: "Tasks cannot be completed safely when their required parts, tools, or materials are unavailable.",
        stageId: "build",
        tool: "build-workspace",
        buildSection: "resources",
        priority: "normal",
        kind: "resource",
        actionLabel: "Track resources",
      }),
    );
  }
  const buildMet = [
    buildPlanExists,
    buildPlanExists && validCompletedTasks === tasks.length,
    buildPlanExists && missingResourceCount === 0,
    buildPlanExists && blockedTasks.length === 0 && revisionTasks.length === 0,
  ];
  const buildSteps: RoadmapStepSeed[] = buildPlanExists
    ? [
        {
          id: "build-resources",
          label: "Gather the required components, tools, and materials",
          done: missingResourceCount === 0,
          detail:
            missingResourceCount > 0
              ? `Missing: ${missingResourceNames.slice(0, 4).join(", ")}${missingResourceCount > 4 ? `, +${missingResourceCount - 4} more` : ""}`
              : "All listed resources are available.",
        },
        ...tasks.map((task) => ({
          id: `build-task-${task.id}`,
          label: task.title,
          done: task.status === "completed" && isTaskCompletionValid(task),
          detail:
            task.status === "completed"
              ? task.designReviewRequired
                ? `Design review needed: ${task.designReviewReason || "the assembly changed after this task was completed."}`
                : isTaskCompletionValid(task)
                  ? "Completed."
                  : "Completed work needs verification after a change."
              : task.status === "blocked"
                ? task.blockedReason || "Blocked by a prerequisite."
                : task.status === "needs-revision"
                  ? task.revisionReason || "Needs revision after new evidence."
                  : task.status === "in-progress"
                    ? task.progressNote || "In progress."
                    : `${task.estimatedDuration}${task.subsystemName ? ` · ${task.subsystemName}` : ""}.`,
        })),
        {
          id: "build-final-check",
          label: "Check the required connections before power-on",
          done: tasks.length > 0 && validCompletedTasks === tasks.length && missingResourceCount === 0,
          detail:
            blueprint?.safetyNotes[0] ??
            buildBlueprint?.finalIntegration.verificationRequirements[0] ??
            "Confirm each connection against your component documentation.",
        },
      ]
    : [
        {
          id: "build-generate-plan",
          label: "Generate the build plan from the current design",
          done: false,
          detail: `${componentsAll.length} components and ${subsystemsAll.length} subsystems are ready to turn into ordered tasks.`,
        },
      ];
  const buildDraft: StageDraft = {
    id: "build",
    objective: "Assemble the project safely, following project-specific instructions and recording what you do.",
    whyItMatters: "The build log and task records make your construction work repeatable and reviewable.",
    visual: "construction",
    complete: buildMet.every(Boolean),
    progressPercent: buildPlanExists ? buildProgress.percent : 0,
    completedActions: validCompletedTasks,
    totalActions: buildPlanExists ? tasks.length : 1,
    remainingActions: buildPlanExists ? tasks.length - validCompletedTasks : 1,
    subsystems: subsystemsAll.slice(0, 8),
    components: unique(componentNames).slice(0, 12),
    tools: unique(blueprint?.requiredTools ?? []).slice(0, 10),
    materials: unique(blueprint?.requiredMaterials ?? []).slice(0, 10),
    completionCriteria: buildCriteria,
    met: buildMet,
    steps: buildSteps,
    primaryTool: buildPlanExists ? "build-workspace" : "build-plan",
    relatedTools: ["build-workspace", "build-plan", "architecture", "learning"],
    blockerTitles: buildBlockers,
  };

  /* Test ------------------------------------------------------------------ */
  const testCriteria = [
    "At least one physical measurement is recorded.",
    "At least one physical test has a recorded result.",
    "Every latest test result passes.",
    "At least one measurement is compared with a simulation prediction.",
  ];
  const testMet = [
    workspaceMeasurements.length > 0,
    latestTestsWithResults.length > 0,
    latestTests.length > 0 && latestTests.every((test) => test.result?.status === "passed"),
    readyComparisons.length > 0,
  ];
  const testBlockers: string[] = [...latestFailedTests.map(failureTitle)];
  if (workspaceMeasurements.length === 0) {
    actions.push(
      action({
        id: "test-first-measurement",
        title: "Record your first physical measurement",
        description: "Enter what you measured, the unit, the instrument, and the conditions.",
        whyItMatters: "Measurements turn the built prototype into evidence you can compare with predictions.",
        stageId: "test",
        tool: "build-workspace",
        buildSection: "measurements",
        priority: "high",
        kind: "measurement",
        actionLabel: "Record measurement",
      }),
    );
  }
  if (latestPendingTests.length > 0) {
    for (const test of latestPendingTests.slice(0, 2)) {
      actions.push(
        action({
          id: `test-record-result-${test.id}`,
          title: `Run and record test: ${test.name}`,
          description: test.objective || "Follow the test procedure, then record what actually happened.",
          whyItMatters: "A test without a recorded result cannot show whether the design meets its requirements.",
          stageId: "test",
          tool: "build-workspace",
          buildSection: "tests",
          priority: "high",
          kind: "test",
          actionLabel: "Open test",
        }),
      );
    }
  } else if (workspaceTests.length === 0) {
    actions.push(
      action({
        id: "test-create-test",
        title: "Create a physical test",
        description: "Define the objective, hypothesis, procedure, and expected result, then run it on the built prototype.",
        whyItMatters: "Structured tests show whether the prototype meets its requirements and where it falls short.",
        stageId: "test",
        tool: "build-workspace",
        buildSection: "tests",
        priority: "high",
        kind: "test",
        actionLabel: "Create test",
      }),
    );
  }
  for (const test of latestFailedTests.slice(0, 2)) {
    actions.push(
      action({
        id: `test-review-failed-${test.id}`,
        title: `Review failed test: ${test.name}`,
        description:
          test.result?.actualResults ||
          test.result?.conclusions ||
          "Compare the actual result with the expected result and decide what to investigate.",
        whyItMatters: "A failed or inconclusive test points to a design, assembly, or measurement problem that needs evidence.",
        stageId: "test",
        tool: "build-workspace",
        buildSection: "tests",
        priority: "critical",
        kind: "test",
        actionLabel: "Review test",
      }),
      action({
        id: `test-improve-${test.id}`,
        title: `Troubleshoot or improve after "${test.name}"`,
        description: "Use the build evidence to investigate a possible cause or create a design-improvement proposal.",
        whyItMatters: "Connecting failed tests to troubleshooting closes the build-measure-improve loop.",
        stageId: "test",
        targetStageId: "improve",
        tool: "build-workspace",
        buildSection: "issues",
        priority: "high",
        kind: "diagnosis",
        actionLabel: "Open Improve stage",
      }),
    );
  }
  if (latestTestsWithResults.length > 0 && readyComparisons.length === 0) {
    actions.push(
      action({
        id: "test-compare-prediction",
        title: "Compare a measurement with your simulation prediction",
        description: "Link the measured value to the saved experiment and check whether conditions are equivalent.",
        whyItMatters: "The difference between predicted and actual behavior is the main clue for improving the design.",
        stageId: "test",
        tool: "build-workspace",
        buildSection: "comparisons",
        priority: "normal",
        kind: "comparison",
        actionLabel: "Open comparisons",
      }),
    );
  }
  const relevantTestComponentIds = unique([
    ...latestTests.flatMap((test) => test.componentIds),
    ...workspaceMeasurements
      .map((measurement) => measurement.componentId)
      .filter((id): id is string => Boolean(id)),
  ]);
  const relevantTestComponents = relevantTestComponentIds
    .map((id) => componentNameById.get(id))
    .filter((name): name is string => Boolean(name));
  const recordedInstruments = unique(workspaceMeasurements.map((measurement) => measurement.instrument));
  const testDraft: StageDraft = {
    id: "test",
    objective: "Measure the real prototype, run physical tests, and compare results with predictions.",
    whyItMatters: "Real measurements show whether the model was right and what must improve.",
    visual: "measurement",
    complete: testMet.every(Boolean),
    progressPercent: percentMet(testMet),
    completedActions: testMet.filter(Boolean).length,
    totalActions: testCriteria.length,
    remainingActions: testCriteria.length - testMet.filter(Boolean).length,
    subsystems: unique(
      latestTests
        .map((test) => test.subsystemName)
        .filter((name): name is string => Boolean(name)),
    ).slice(0, 8),
    components: (relevantTestComponents.length > 0 ? relevantTestComponents : unique(componentNames)).slice(0, 10),
    tools: (recordedInstruments.length > 0
      ? recordedInstruments
      : unique(blueprint?.requiredTools ?? [])
    ).slice(0, 10),
    materials: [],
    completionCriteria: testCriteria,
    met: testMet,
    steps: [
      {
        id: "test-measurement",
        label: "Record a physical measurement",
        done: testMet[0],
        detail: latestMeasurement
          ? `${latestMeasurement.name}: ${latestMeasurement.value} ${latestMeasurement.unit}.`
          : "Use a real instrument and record the conditions.",
      },
      {
        id: "test-result",
        label: "Run a physical test and record its result",
        done: testMet[1],
        detail:
          latestPendingTests.length > 0
            ? `Pending: ${latestPendingTests.slice(0, 2).map((test) => test.name).join(", ")}`
            : latestTestsWithResults.length > 0
              ? `${latestTestsWithResults.length} ${plural(latestTestsWithResults.length, "result")} recorded.`
              : "No test results recorded yet.",
      },
      {
        id: "test-comparison",
        label: "Compare a measurement with a simulation prediction",
        done: testMet[3],
        detail:
          readyComparisons.length > 0
            ? `${readyComparisons.length} comparisons ready.`
            : currentExperiments.length > 0
              ? "Link a measured value to a saved experiment."
              : "Save a simulation experiment first.",
      },
      {
        id: "test-resolve-failures",
        label: "Resolve failed or inconclusive tests",
        done: testMet[2],
        detail:
          latestFailedTests.length > 0
            ? latestFailedTests.slice(0, 2).map((test) => test.name).join("; ")
            : latestTests.length === 0
              ? "No physical tests yet."
              : "Every latest test passes.",
      },
    ],
    primaryTool: "build-workspace",
    relatedTools: ["build-workspace", "simulation"],
    blockerTitles: testBlockers,
  };

  /* Improve --------------------------------------------------------------- */
  const improveCriteria = [
    "No open engineering issues or troubleshooting records remain.",
    "Every design improvement proposal has a decision.",
    "No failed or inconclusive test remains unresolved.",
  ];
  const improveMet = [
    openIssues.length === 0 && openTroubleshooting.length === 0,
    proposedProposals.length === 0,
    latestFailedTests.length === 0,
  ];
  const improveBlockers: string[] = [];
  if (openIssues.length > 0) {
    improveBlockers.push(...openIssues.slice(0, 2).map((issue) => `Open issue: ${issue.title}`));
    for (const issue of openIssues.slice(0, 2)) {
      actions.push(
        action({
          id: `improve-issue-${issue.id}`,
          title: `Investigate issue: ${issue.title}`,
          description: issue.description,
          whyItMatters: "Open issues are evidence that the design or build is not finished yet.",
          stageId: "improve",
          tool: "build-workspace",
          buildSection: "issues",
          priority: issue.severity === "critical" || issue.severity === "high" ? "critical" : "high",
          kind: "issue",
          actionLabel: "Open issue",
        }),
      );
    }
  }
  if (openTroubleshooting.length > 0) {
    improveBlockers.push(
      ...openTroubleshooting.slice(0, 2).map((record) => `Open troubleshooting: ${record.problem}`),
    );
    for (const record of openTroubleshooting.slice(0, 2)) {
      actions.push(
        action({
          id: `improve-troubleshooting-${record.id}`,
          title: `Continue troubleshooting: ${record.problem}`,
          description: "Review the possible causes, test one at a time, and record the outcome.",
          whyItMatters: "Troubleshooting turns a symptom into a confirmed or rejected cause.",
          stageId: "improve",
          tool: "troubleshooting",
          priority: "normal",
          kind: "diagnosis",
          actionLabel: "Open troubleshooting",
        }),
      );
    }
  }
  if (proposedProposals.length > 0) {
    improveBlockers.push(
      ...proposedProposals.slice(0, 2).map((proposal) => `Proposal awaiting decision: ${proposal.title}`),
    );
    for (const proposal of proposedProposals.slice(0, 2)) {
      actions.push(
        action({
          id: `improve-proposal-${proposal.id}`,
          title: `Approve or reject improvement: ${proposal.title}`,
          description: proposal.problemSummary || proposal.proposedChangeDescription,
          whyItMatters: "An approved change updates tasks, compatibility, feasibility, and blueprint history without erasing completed work.",
          stageId: "improve",
          tool: "proposals",
          priority: "high",
          kind: "proposal",
          actionLabel: "Review proposal",
        }),
      );
    }
  }
  if (latestFailedTests.length > 0) {
    improveBlockers.push(...latestFailedTests.slice(0, 2).map(failureTitle));
    if (proposedProposals.length === 0 && openIssues.length === 0) {
      actions.push(
        action({
          id: `improve-retest-${latestFailedTests[0].id}`,
          title: `Resolve failed test: ${latestFailedTests[0].name}`,
          description: "Investigate the result, fix the cause, and repeat the test so a passing iteration becomes latest.",
          whyItMatters: "A failed test stays open until a new result shows the problem is fixed.",
          stageId: "improve",
          targetStageId: "test",
          tool: "build-workspace",
          buildSection: "tests",
          priority: "high",
          kind: "review",
          actionLabel: "Open test",
        }),
      );
    }
  }
  const improveDraft: StageDraft = {
    id: "improve",
    objective: "Resolve problems, approve useful design changes, and update the plan with what you learned.",
    whyItMatters: "Improvement turns test evidence into a better design and a clearer record of why it changed.",
    visual: "improvement",
    complete: improveMet.every(Boolean),
    progressPercent: percentMet(improveMet),
    completedActions: improveMet.filter(Boolean).length,
    totalActions: improveCriteria.length,
    remainingActions: improveCriteria.length - improveMet.filter(Boolean).length,
    subsystems: unique(
      openIssues
        .map((issue) => (issue.subsystemId ? subsystemNameById.get(issue.subsystemId) ?? null : null))
        .filter((name): name is string => Boolean(name)),
    ).slice(0, 8),
    components: unique(
      openIssues
        .map((issue) => (issue.componentId ? componentNameById.get(issue.componentId) ?? null : null))
        .filter((name): name is string => Boolean(name)),
    ).slice(0, 8),
    tools: ["Build Workspace", "Troubleshooting"],
    materials: [],
    completionCriteria: improveCriteria,
    met: improveMet,
    steps: [
      {
        id: "improve-problems",
        label: "Resolve open issues and troubleshooting records",
        done: improveMet[0],
        detail:
          openIssues.length > 0 || openTroubleshooting.length > 0
            ? [...openIssues.map((issue) => issue.title), ...openTroubleshooting.map((record) => record.problem)]
                .slice(0, 3)
                .join("; ")
            : "No open issues or troubleshooting records.",
      },
      {
        id: "improve-proposals",
        label: "Decide pending design improvement proposals",
        done: improveMet[1],
        detail:
          proposedProposals.length > 0
            ? proposedProposals.slice(0, 3).map((proposal) => proposal.title).join("; ")
            : "No proposals waiting for a decision.",
      },
      {
        id: "improve-retest",
        label: "Resolve failed or inconclusive tests",
        done: improveMet[2],
        detail:
          latestFailedTests.length > 0
            ? latestFailedTests.slice(0, 2).map((test) => test.name).join("; ")
            : "No failed tests remain.",
      },
    ],
    primaryTool: proposedProposals.length > 0 ? "proposals" : "build-workspace",
    relatedTools: ["proposals", "troubleshooting", "build-workspace", "report"],
    blockerTitles: improveBlockers,
  };

  const drafts: StageDraft[] = [
    defineDraft,
    designDraft,
    validateDraft,
    simulateDraft,
    buildDraft,
    testDraft,
    improveDraft,
  ];

  /* Phase 15: turn each ordered step into a concrete, tool-linked subtask.  */
  const taskRecords = getRoadmapTaskRecords(project);
  const subtaskRecords = getRoadmapSubtaskRecords(project);

  const resolveStep = (draft: StageDraft, seed: RoadmapStepSeed): WorkflowStageStep => {
    let description = seed.detail ?? "Complete this task.";
    let instructions: string[] = [seed.detail ?? seed.label];
    let criteria: WorkflowTaskCriterion[] = [{ label: seed.label, met: seed.done }];
    let manualSubtasks: WorkflowTaskSubtask[] = [];
    let tool: WorkflowToolId = draft.primaryTool;
    let buildSection: BuildSectionId | null = null;
    let taskId: string | null = null;
    let actionId: string | null = null;
    let actionLabel = "Open tool";
    const required = seed.required ?? true;

    switch (seed.id) {
      case "define-objective":
        description = "State what the project should accomplish and what success looks like in Project Settings.";
        instructions = [
          "Select Open Project Settings.",
          "In Project objective, write one clear sentence about what the project should accomplish.",
          'In Desired outcome, write a result you can check. For example: "The robot follows the curved track without leaving it and records a short sensor log."',
          "Select Save changes, then select Back to task and Complete task.",
        ];
        criteria = [
          { label: "Project objective is written in Project Settings.", met: project.objective.trim().length > 0 },
          { label: "Desired outcome is written in Project Settings.", met: project.desiredOutcome.trim().length > 0 },
        ];
        tool = "requirements";
        actionId = "define-objective";
        actionLabel = "Open requirements";
        break;
      case "define-requirements":
        description = "Run the analysis to record requirements, disciplines, and technical challenges.";
        instructions = [
          "Open Requirements.",
          "Run Analyze idea if no engineering analysis is stored yet.",
          "Review the problem definition, disciplines, and challenges.",
        ];
        criteria = [
          { label: "Engineering analysis is stored for the project.", met: analysis != null },
        ];
        tool = "requirements";
        actionId = "define-requirements";
        actionLabel = "Open analysis";
        break;
      case "define-architecture":
        description = "Record the subsystems and component roles that make up the system.";
        instructions = [
          "Open Architecture.",
          "Check that each subsystem has a purpose and function.",
          "Confirm which components belong to each subsystem.",
        ];
        criteria = [
          { label: "System blueprint is recorded.", met: blueprint != null },
          { label: "At least one subsystem is recorded.", met: subsystemsAll.length > 0 },
        ];
        tool = "architecture";
        actionId = "define-architecture";
        actionLabel = "Open architecture";
        break;
      case "design-parts":
        description = "Assign at least one selected component to each subsystem.";
        instructions = [
          "Open Components.",
          "Add or link parts from the catalog for each subsystem.",
          "Assign each component to its subsystem.",
        ];
        criteria = [
          { label: "At least one subsystem is recorded.", met: subsystemsAll.length > 0 },
          { label: "At least one component is selected.", met: componentsAll.length > 0 },
        ];
        tool = "components";
        actionId = "design-components";
        actionLabel = "Open components";
        break;
      case "design-studio":
        description =
          "Arrange the project's physical components in 3D Studio to plan their positions and orientation.";
        instructions = [
          "Open 3D Studio to work inside this project.",
          "Add physical components from the library, then move and rotate them to plan the assembly.",
          "Save the design, then return to this task.",
        ];
        criteria = [
          {
            label: "A saved 3D assembly contains at least one placed component.",
            met: designStudioDone,
          },
        ];
        tool = "studio";
        actionLabel = "Open 3D Studio";
        break;
      case "design-compatibility":
        description = "Run deterministic checks on the selected parts.";
        instructions = [
          "Open Compatibility.",
          "Run checks for the current component selection.",
          "Review incompatible, conditional, and unknown results.",
        ];
        criteria = [
          { label: "Compatibility checks have been run.", met: compatibilityHasRun },
          { label: "At least one compatibility check was evaluated.", met: checksTotal > 0 },
        ];
        tool = "compatibility";
        actionId = "design-run-compatibility";
        actionLabel = "Run checks";
        break;
      case "design-resolve-conflicts":
        description = "Resolve incompatible checks or review conditional findings.";
        instructions = [
          "Open Compatibility and inspect each incompatible result.",
          "Use a suggested replacement or change the component selection.",
          "Run checks again until no incompatible results remain.",
        ];
        criteria = [
          { label: "At least one compatibility check is recorded.", met: checksTotal > 0 },
          { label: "No incompatible component checks remain.", met: checksTotal > 0 && incompatibleCount === 0 },
        ];
        tool = "compatibility";
        actionId =
          incompatibleCount > 0
            ? "design-fix-incompatibility"
            : conditionalCount > 0
              ? "design-review-conditional"
              : compatibilityHasRun && unknownCount > 0
                ? "design-review-unknown"
                : null;
        actionLabel = "Review checks";
        break;
      case "validate-feasibility":
        description = "Check the design against your budget, tools, materials, software, skills, and time.";
        instructions = [
          "Open Feasibility.",
          "Run the feasibility check for the current design.",
          "Read the overall assessment and limiting constraints.",
        ];
        criteria = [{ label: "A feasibility report is saved.", met: hasFeasibility }];
        tool = "feasibility";
        actionId = "validate-run-feasibility";
        actionLabel = "Open feasibility";
        break;
      case "validate-constraints":
        description = "Confirm budget, resources, and time are workable for this design.";
        instructions = [
          "Review the feasibility summary and budget result.",
          "If a constraint blocks the plan, compare alternatives or reduce scope.",
          "Run the feasibility check again after changes.",
        ];
        criteria = [
          { label: "A feasibility report is saved.", met: hasFeasibility },
          {
            label: "Assessment is feasible or feasible with caveats.",
            met: hasFeasibility && feasibilityOk,
          },
        ];
        tool = "feasibility";
        actionId =
          feasibilityStatus === "not-feasible"
            ? "validate-resolve-feasibility"
            : feasibilityStatus === "unknown"
              ? "validate-add-information"
              : null;
        actionLabel = "Review constraints";
        break;
      case "validate-compatibility":
        description = "Confirm no incompatible component checks remain before validation.";
        instructions = [
          "Open Compatibility.",
          "Run checks if no report is stored.",
          "Resolve every incompatible result.",
        ];
        criteria = [
          { label: "Compatibility checks have been run.", met: checksTotal > 0 },
          { label: "No incompatible component checks remain.", met: checksTotal > 0 && incompatibleCount === 0 },
        ];
        tool = "compatibility";
        actionLabel = "Open compatibility";
        break;
      case "simulate-run":
        description = "Choose a model, check its inputs, and save a simulation experiment.";
        instructions = [
          "Open Simulation Lab.",
          "Choose a model and check the project inputs.",
          "Run the simulation with a hypothesis and save the experiment.",
        ];
        criteria = [
          { label: "A current simulation experiment is saved.", met: currentExperiments.length > 0 },
        ];
        tool = "simulation";
        actionId = "simulate-run-experiment";
        actionLabel = "Run simulation";
        break;
      case "build-generate-plan":
        description = "Turn the current architecture into ordered construction tasks.";
        instructions = [
          "Open Build Plan.",
          "Generate the plan from the current design.",
          "Review task order, prerequisites, and safety notes.",
        ];
        criteria = [{ label: "A build plan with tasks exists.", met: buildPlanExists }];
        tool = "build-plan";
        actionId = "build-generate-plan";
        actionLabel = "Open build plan";
        break;
      case "build-resources":
        description = "Gather or mark available every component, tool, and material in the plan.";
        instructions = [
          "Open Resources.",
          "Mark what you own and acquire or install missing items.",
          "Review catalog alternatives for unavailable components.",
        ];
        criteria = [
          {
            label: "All required components, tools, and materials are available.",
            met: missingResourceCount === 0,
          },
        ];
        tool = "build-workspace";
        buildSection = "resources";
        actionId = missingResourceCount > 0 ? "build-resolve-resources" : null;
        actionLabel = "Open resources";
        break;
      case "build-more-tasks":
        description = "Complete the remaining construction tasks in Build Workspace.";
        instructions = [
          "Open Build Workspace and review the remaining tasks.",
          "Complete each ready task in order.",
          "Record blockers or revision needs when found.",
        ];
        criteria = [
          {
            label: "Every remaining build task is completed and valid.",
            met: tasks.slice(6).every((task) => task.status === "completed" && isTaskCompletionValid(task)),
          },
        ];
        tool = "build-workspace";
        buildSection = "instructions";
        actionLabel = "Open task list";
        break;
      case "build-final-check":
        description = "Verify every connection and integration check before power-on.";
        instructions = [
          "Open Build Workspace and review the final integration checks.",
          "Verify each required connection against the component documentation.",
          "Record any fixes in the build log and confirm the safety notes.",
        ];
        criteria = [
          {
            label: "All build tasks are complete and valid.",
            met: tasks.length > 0 && validCompletedTasks === tasks.length,
          },
          {
            label: "All required resources are available.",
            met: missingResourceCount === 0,
          },
          {
            label: "No build task is blocked or needs revision.",
            met: blockedTasks.length === 0 && revisionTasks.length === 0,
          },
        ];
        tool = "build-workspace";
        buildSection = "instructions";
        actionLabel = "Open integration check";
        break;
      case "test-measurement":
        description = "Measure the real prototype and record the value, unit, instrument, and conditions.";
        instructions = [
          "Open Measurements.",
          "Use a real instrument and record the test conditions.",
          "Enter the measured value and unit.",
        ];
        criteria = [
          { label: "At least one physical measurement is recorded.", met: workspaceMeasurements.length > 0 },
        ];
        tool = "build-workspace";
        buildSection = "measurements";
        actionId = "test-first-measurement";
        actionLabel = "Open measurements";
        break;
      case "test-result":
        description = "Run a physical test and record what actually happened.";
        instructions = [
          "Open Tests.",
          "Create or open the latest test and follow its procedure.",
          "Record the actual result and conclusion.",
        ];
        criteria = [
          { label: "At least one physical test has a recorded result.", met: latestTestsWithResults.length > 0 },
        ];
        tool = "build-workspace";
        buildSection = "tests";
        actionId = latestPendingTests[0]
          ? `test-record-result-${latestPendingTests[0].id}`
          : "test-create-test";
        actionLabel = "Open tests";
        break;
      case "test-comparison":
        description = "Link a measured value to a simulation prediction and compare them.";
        instructions = [
          "Open Simulation vs Reality.",
          "Link the measured value to the saved experiment.",
          "Confirm the test and simulation conditions are equivalent.",
        ];
        criteria = [
          {
            label: "At least one measurement is compared with a simulation prediction.",
            met: readyComparisons.length > 0,
          },
        ];
        tool = "build-workspace";
        buildSection = "comparisons";
        actionId = "test-compare-prediction";
        actionLabel = "Open comparisons";
        break;
      case "test-resolve-failures":
        description = "Resolve failed or inconclusive tests with new evidence.";
        instructions = [
          "Open Tests and review failed or inconclusive results.",
          "Investigate the cause and make a correction.",
          "Repeat the test so the latest result passes.",
        ];
        criteria = [
          { label: "At least one physical test exists.", met: latestTests.length > 0 },
          {
            label: "Every latest test result passes.",
            met: latestTests.length > 0 && latestTests.every((test) => test.result?.status === "passed"),
          },
        ];
        tool = "build-workspace";
        buildSection = "tests";
        actionId = latestFailedTests[0] ? `test-review-failed-${latestFailedTests[0].id}` : null;
        actionLabel = "Open tests";
        break;
      case "improve-problems":
        description = "Close open issues and troubleshooting records with documented fixes.";
        instructions = [
          "Open Issues or Troubleshooting.",
          "Investigate each open problem using recorded evidence.",
          "Record the resolution or defer it with a reason.",
        ];
        criteria = [
          { label: "No open engineering issues remain.", met: openIssues.length === 0 },
          { label: "No open troubleshooting records remain.", met: openTroubleshooting.length === 0 },
        ];
        tool = openTroubleshooting.length > 0 && openIssues.length === 0 ? "troubleshooting" : "build-workspace";
        buildSection =
          openTroubleshooting.length > 0 && openIssues.length === 0 ? null : "issues";
        actionId = openIssues[0]
          ? `improve-issue-${openIssues[0].id}`
          : openTroubleshooting[0]
            ? `improve-troubleshooting-${openTroubleshooting[0].id}`
            : null;
        actionLabel = openTroubleshooting.length > 0 && openIssues.length === 0 ? "Open troubleshooting" : "Open issues";
        break;
      case "improve-proposals":
        description = "Approve or reject each design improvement proposal.";
        instructions = [
          "Open Proposals.",
          "Review the evidence, expected benefit, and trade-offs.",
          "Approve or reject the proposal with a clear decision.",
        ];
        criteria = [
          { label: "Every improvement proposal has a decision.", met: proposedProposals.length === 0 },
        ];
        tool = "proposals";
        actionId = proposedProposals[0] ? `improve-proposal-${proposedProposals[0].id}` : null;
        actionLabel = "Open proposals";
        break;
      case "improve-retest":
        description = "Repeat failed tests after fixing the cause.";
        instructions = [
          "Open Tests and review the failed result.",
          "Fix the cause and repeat the test.",
          "Confirm the latest iteration passes.",
        ];
        criteria = [
          { label: "No failed or inconclusive latest test remains.", met: improveMet[2] },
        ];
        tool = "build-workspace";
        buildSection = "tests";
        actionId = latestFailedTests[0] ? `improve-retest-${latestFailedTests[0].id}` : null;
        actionLabel = "Open tests";
        break;
      default: {
        if (seed.id.startsWith("build-task-")) {
          const matchedId = seed.id.slice("build-task-".length);
          const matchedTask = tasks.find((task) => task.id === matchedId) ?? null;
          const taskDone = matchedTask
            ? matchedTask.status === "completed" && isTaskCompletionValid(matchedTask)
            : seed.done;
          if (matchedTask) {
            description = shortText(
              matchedTask.purpose ||
                matchedTask.description ||
                `Complete this construction task for ${matchedTask.subsystemName ?? "the prototype"}.`,
            );
            instructions =
              matchedTask.instructions.length > 0
                ? matchedTask.instructions.slice(0, 8)
                : [matchedTask.description || matchedTask.purpose || "Follow the task in Build Workspace."];
            manualSubtasks = instructions.map((instruction, index) => ({
              id: `instruction-${index}`,
              label: shortText(instruction, 180),
              kind: "manual" as const,
              required: true,
              done: false,
            }));
            criteria =
              matchedTask.completionCriteria.length > 0
                ? matchedTask.completionCriteria.slice(0, 5).map((label) => ({ label, met: taskDone }))
                : [
                    {
                      label: "The build task is marked complete and the completion is valid.",
                      met: taskDone,
                    },
                  ];
          }
          taskId = matchedTask?.id ?? matchedId;
          tool = "build-workspace";
          buildSection = "instructions";
          actionId = matchedTask
            ? matchedTask.status === "ready"
              ? `build-task-start-${matchedTask.id}`
              : matchedTask.status === "in-progress"
                ? `build-task-continue-${matchedTask.id}`
                : matchedTask.status === "needs-revision"
                  ? `build-task-revise-${matchedTask.id}`
                  : matchedTask.status === "blocked"
                    ? `build-task-blocked-${matchedTask.id}`
                    : null
            : null;
          actionLabel = "Open task";
        }
        break;
      }
    }

    const key = roadmapTaskKey(draft.id, seed.id);
    const record = taskRecords[key] ?? null;
    const completionStatus = record?.status ?? "none";
    const criteriaMet = criteria.length > 0 ? criteria.every((item) => item.met) : seed.done;
    const taskDone = criteriaMet && completionStatus !== "reopened";
    const subtasks: WorkflowTaskSubtask[] =
      manualSubtasks.length > 0
        ? manualSubtasks.map((subtask) => ({
            ...subtask,
            done:
              taskDone ||
              (subtaskRecords[roadmapSubtaskKey(draft.id, seed.id, subtask.id)]?.completed ??
                false),
          }))
        : criteria.map((criterion, index) => ({
            id: `criterion-${index}`,
            label: criterion.label,
            kind: "validated" as const,
            required: true,
            done: criterion.met,
          }));
    return {
      id: seed.id,
      label: seed.label,
      done: taskDone,
      detail: seed.detail,
      description: shortText(description),
      instructions,
      criteria,
      subtasks,
      criteriaMet,
      required,
      tool,
      buildSection,
      taskId,
      actionId,
      actionLabel,
      completionStatus,
      completedAt: record?.completedAt ?? null,
    };
  };

  const resolvedDrafts: ResolvedStageDraft[] = drafts.map((draft) => {
    const steps = draft.steps.map((seed) => resolveStep(draft, seed));
    const requiredSteps = steps.filter((step) => step.required);
    const doneSteps = requiredSteps.filter((step) => step.done);
    const complete = requiredSteps.length > 0 && doneSteps.length === requiredSteps.length;
    return {
      ...draft,
      complete,
      progressPercent: percentMet(requiredSteps.map((step) => step.done)),
      completedActions: doneSteps.length,
      totalActions: requiredSteps.length,
      remainingActions: requiredSteps.length - doneSteps.length,
      steps,
    };
  });

  /* If a reopened task (or a task without a matching next action) is guiding a
     phase, add a direct task action so the recommended next action stays exact. */
  for (const draft of resolvedDrafts) {
    if (draft.complete) continue;
    const nextStep = draft.steps.find((step) => step.required && !step.done);
    if (!nextStep) continue;
    const hasMatchingAction = actions.some(
      (item) =>
        item.stageId === draft.id &&
        (item.id === nextStep.actionId ||
          (nextStep.taskId != null
            ? item.taskId === nextStep.taskId
            : item.tool === nextStep.tool &&
              (item.buildSection ?? null) === (nextStep.buildSection ?? null))),
    );
    if (!hasMatchingAction) {
      actions.push(
        action({
          id: `task-${draft.id}-${nextStep.id}`,
          title: nextStep.label,
          description: nextStep.description,
          whyItMatters: draft.whyItMatters,
          stageId: draft.id,
          tool: nextStep.tool,
          buildSection: nextStep.buildSection,
          taskId: nextStep.taskId,
          priority: "high",
          kind: "task",
          actionLabel: nextStep.actionLabel,
        }),
      );
    }
  }

  /* Final action when every stage is complete ----------------------------- */
  const allStagesComplete = resolvedDrafts.every((draft) => draft.complete);
  if (allStagesComplete) {
    actions.push(
      action({
        id: "final-report",
        title: "Review and export your engineering report",
        description: "Check the predictions, actual measurements, tests, revisions, and unresolved notes before sharing.",
        whyItMatters: "The report records what was designed, built, measured, and verified by your own tests.",
        stageId: "improve",
        tool: "report",
        priority: "normal",
        kind: "report",
        actionLabel: "Open report",
      }),
    );
  }

  /* Guide the current stage first. Within a stage, blockers and higher-priority
     actions come first; completed-stage follow-ups come after active stages. */
  const firstIncompleteId = resolvedDrafts.find((draft) => !draft.complete)?.id ?? null;
  const stageRank = (actionItem: WorkflowAction): number => {
    const index = STAGE_ORDER.indexOf(actionItem.stageId);
    if (actionItem.stageId === firstIncompleteId) return 0;
    if (index < 0) return 200 + index;
    if (resolvedDrafts[index]?.complete) return 100 + index;
    return 10 + index;
  };
  const nextActions = [...actions].sort(
    (a, b) =>
      stageRank(a) - stageRank(b) || PRIORITY_WEIGHT[a.priority] - PRIORITY_WEIGHT[b.priority],
  );

  /* Sequential stage statuses: first incomplete stage is current or blocked. */
  let currentStageId: WorkflowStageId | null = null;
  const stages: WorkflowStage[] = resolvedDrafts.map((draft, index) => {
    let status: WorkflowStageStatus;
    if (currentStageId == null) {
      if (draft.complete) {
        status = "completed";
      } else {
        currentStageId = draft.id;
        status = draft.blockerTitles.length > 0 ? "blocked" : "current";
      }
    } else {
      status = "upcoming";
    }
    const requiredSteps = draft.steps.filter((step) => step.required);
    const nextStep = requiredSteps.find((step) => !step.done) ?? null;
    const stageActions = nextActions.filter((item) => item.stageId === draft.id).slice(0, 5);
    return {
      id: draft.id,
      number: index + 1,
      title: WORKFLOW_STAGE_TITLES[draft.id],
      objective: draft.objective,
      whyItMatters: draft.whyItMatters,
      status,
      progressPercent: draft.progressPercent,
      completedActions: draft.completedActions,
      totalActions: draft.totalActions,
      remainingActions: draft.remainingActions,
      prerequisiteStageIds: STAGE_ORDER.slice(0, index),
      subsystems: draft.subsystems,
      components: draft.components,
      tools: draft.tools,
      materials: draft.materials,
      completionCriteria: draft.completionCriteria,
      steps: draft.steps,
      nextStepId: nextStep?.id ?? null,
      requiredTasksComplete: draft.complete,
      criteria: draft.completionCriteria.map((label, criterionIndex) => ({
        label,
        met: Boolean(draft.met[criterionIndex]),
      })),
      nextActions: stageActions,
      primaryTool: draft.primaryTool,
      relatedTools: draft.relatedTools,
      blockerTitles: draft.blockerTitles,
      visual: draft.visual,
    };
  });

  const currentStage = currentStageId
    ? stages.find((stage) => stage.id === currentStageId) ?? null
    : null;
  const completedStages = stages.filter((stage) => stage.status === "completed").length;
  const completedTasks = stages.reduce(
    (sum, stage) => sum + stage.steps.filter((step) => step.required && step.done).length,
    0,
  );
  const totalTasks = stages.reduce(
    (sum, stage) => sum + stage.steps.filter((step) => step.required).length,
    0,
  );
  const overallProgressPercent = totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0;
  const nextTaskStep = currentStage
    ? currentStage.steps.find((step) => step.required && !step.done) ?? null
    : null;
  const nextTask = currentStage && nextTaskStep
    ? { stageId: currentStage.id, stepId: nextTaskStep.id, label: nextTaskStep.label }
    : null;
  const topAction = allStagesComplete
    ? nextActions.find((item) => item.id === "final-report") ?? nextActions[0] ?? null
    : nextActions[0] ?? null;

  /* Attention items ------------------------------------------------------- */
  const attention: WorkflowAttentionItem[] = [];
  const addAttention = (item: WorkflowAttentionItem) => {
    if (!attention.some((existing) => existing.id === item.id)) attention.push(item);
  };
  const matchingValidateAction = nextActions.find((item) => item.stageId === "validate");

  if (incompatibleCount > 0) {
    addAttention({
      id: "attention-incompatible",
      title: `${incompatibleCount} incompatible component ${plural(incompatibleCount, "check")}`,
      detail: incompatibleResults
        .slice(0, 2)
        .map((result) => result.title)
        .join("; "),
      severity: "critical",
      stageId: "design",
      targetStageId: "design",
      tool: "compatibility",
      buildSection: null,
      taskId: null,
      actionLabel: "Review compatibility",
    });
  }
  if (blueprint && componentsAll.length > 0 && !compatibilityHasRun) {
    addAttention({
      id: "attention-compatibility-not-run",
      title: "Compatibility checks have not been run",
      detail: "Run the deterministic checks before treating the design as valid.",
      severity: "warning",
      stageId: "design",
      targetStageId: "design",
      tool: "compatibility",
      buildSection: null,
      taskId: null,
      actionLabel: "Run checks",
    });
  }
  if (compatibilityHasRun && conditionalCount > 0) {
    addAttention({
      id: "attention-compatibility-conditions",
      title: `${conditionalCount} compatibility ${plural(conditionalCount, "check")} ${conditionalCount === 1 ? "needs" : "need"} conditions`,
      detail: conditionalResults
        .slice(0, 2)
        .map((result) => result.title)
        .join("; "),
      severity: "warning",
      stageId: "design",
      targetStageId: "design",
      tool: "compatibility",
      buildSection: null,
      taskId: null,
      actionLabel: "Review conditions",
    });
  }
  if (compatibilityHasRun && unknownCount > 0) {
    addAttention({
      id: "attention-compatibility-unknown",
      title: `${unknownCount} compatibility ${plural(unknownCount, "check")} ${unknownCount === 1 ? "is" : "are"} unknown`,
      detail: "Link parts to catalog records or verify specifications before building.",
      severity: "info",
      stageId: "design",
      targetStageId: "design",
      tool: "compatibility",
      buildSection: null,
      taskId: null,
      actionLabel: "Review checks",
    });
  }
  if (!hasFeasibility) {
    addAttention({
      id: "attention-feasibility-not-run",
      title: "Feasibility has not been checked",
      detail: "Check the design against budget, resources, time, and skills.",
      severity: "warning",
      stageId: "validate",
      targetStageId: "validate",
      tool: "feasibility",
      buildSection: null,
      taskId: null,
      actionLabel: "Run check",
    });
  } else if (feasibilityStatus === "not-feasible") {
    addAttention({
      id: "attention-feasibility-blocked",
      title: "Feasibility report found blocking constraints",
      detail: effectiveFeasibility?.overallAssessment.summary ?? "Review the constraints or compare alternatives.",
      severity: "critical",
      stageId: "validate",
      targetStageId: "validate",
      tool: matchingValidateAction?.tool ?? "alternatives",
      buildSection: null,
      taskId: null,
      actionLabel: "Review constraints",
    });
  } else if (feasibilityStatus === "unknown") {
    addAttention({
      id: "attention-feasibility-unknown",
      title: "Feasibility needs more information",
      detail: "Missing inputs prevent a reliable feasibility decision.",
      severity: "warning",
      stageId: "validate",
      targetStageId: "validate",
      tool: "feasibility",
      buildSection: null,
      taskId: null,
      actionLabel: "Add information",
    });
  }
  if (blueprint && !buildPlanExists) {
    addAttention({
      id: "attention-build-plan-missing",
      title: "Build plan has not been generated",
      detail: "Generate the adaptive build plan from the current architecture.",
      severity: "warning",
      stageId: "build",
      targetStageId: "build",
      tool: "build-plan",
      buildSection: null,
      taskId: null,
      actionLabel: "Generate build plan",
    });
  }
  if (buildPlanExists && blockedTasks.length > 0) {
    addAttention({
      id: "attention-blocked-tasks",
      title: `${blockedTasks.length} build ${plural(blockedTasks.length, "task")} blocked`,
      detail: blockedTasks
        .slice(0, 2)
        .map((task) => `${task.title}: ${task.blockedReason || "prerequisite missing"}`)
        .join("; "),
      severity: "warning",
      stageId: "build",
      targetStageId: "build",
      tool: "build-workspace",
      buildSection: "instructions",
      taskId: blockedTasks[0].id,
      actionLabel: "Review blocker",
    });
  }
  if (buildPlanExists && revisionTasks.length > 0) {
    addAttention({
      id: "attention-revision-tasks",
      title: `${revisionTasks.length} build ${plural(revisionTasks.length, "task")} ${revisionTasks.length === 1 ? "needs" : "need"} revision`,
      detail: revisionTasks
        .slice(0, 2)
        .map((task) => task.title)
        .join("; "),
      severity: "warning",
      stageId: "build",
      targetStageId: "build",
      tool: "build-workspace",
      buildSection: "instructions",
      taskId: revisionTasks[0].id,
      actionLabel: "Revise task",
    });
  }
  if (buildPlanExists && missingResourceCount > 0) {
    addAttention({
      id: "attention-missing-resources",
      title: `${missingResourceCount} required ${plural(missingResourceCount, "resource")} missing`,
      detail: missingResourceNames.slice(0, 4).join(", "),
      severity: "warning",
      stageId: "build",
      targetStageId: "build",
      tool: "build-workspace",
      buildSection: "resources",
      taskId: null,
      actionLabel: "Track resources",
    });
  }
  if (latestFailedTests.length > 0) {
    addAttention({
      id: "attention-failed-tests",
      title: `${latestFailedTests.length} latest ${plural(latestFailedTests.length, "test")} failed or need investigation`,
      detail: latestFailedTests
        .slice(0, 2)
        .map((test) => test.name)
        .join("; "),
      severity: "critical",
      stageId: "test",
      targetStageId: "test",
      tool: "build-workspace",
      buildSection: "tests",
      taskId: null,
      actionLabel: "Review test",
    });
  }
  if (openIssues.length > 0) {
    addAttention({
      id: "attention-open-issues",
      title: `${openIssues.length} open ${plural(openIssues.length, "issue")}`,
      detail: openIssues
        .slice(0, 2)
        .map((issue) => issue.title)
        .join("; "),
      severity: openIssues.some((issue) => issue.severity === "critical" || issue.severity === "high")
        ? "critical"
        : "warning",
      stageId: "improve",
      targetStageId: "improve",
      tool: "build-workspace",
      buildSection: "issues",
      taskId: null,
      actionLabel: "Open issue",
    });
  }
  if (proposedProposals.length > 0) {
    addAttention({
      id: "attention-proposals",
      title: `${proposedProposals.length} design ${plural(proposedProposals.length, "change")} awaiting approval`,
      detail: proposedProposals
        .slice(0, 2)
        .map((proposal) => proposal.title)
        .join("; "),
      severity: "warning",
      stageId: "improve",
      targetStageId: "improve",
      tool: "proposals",
      buildSection: null,
      taskId: null,
      actionLabel: "Review proposal",
    });
  }
  if (openTroubleshooting.length > 0) {
    addAttention({
      id: "attention-troubleshooting",
      title: `${openTroubleshooting.length} open troubleshooting ${plural(openTroubleshooting.length, "record")}`,
      detail: openTroubleshooting
        .slice(0, 2)
        .map((record) => record.problem)
        .join("; "),
      severity: "warning",
      stageId: "improve",
      targetStageId: "improve",
      tool: "troubleshooting",
      buildSection: null,
      taskId: null,
      actionLabel: "Continue troubleshooting",
    });
  }
  const attentionRank: Record<WorkflowAttentionItem["severity"], number> = {
    critical: 0,
    warning: 1,
    info: 2,
  };
  attention.sort((a, b) => attentionRank[a.severity] - attentionRank[b.severity]);
  const limitedAttention = attention.slice(0, 8);

  /* Activity timeline ----------------------------------------------------- */
  let history: BuildHistoryEvent[] = [];
  try {
    history = getBuildHistory(project, workspace);
  } catch {
    history = [];
  }
  const activity: WorkflowActivityItem[] = history.slice(0, 25).map((event) => ({
    id: event.id,
    at: event.at,
    title: event.title,
    detail: event.detail,
    kind: event.kind,
    ...activityTarget(event),
  }));
  if (activity.length === 0) {
    activity.push({
      id: "activity-project-created",
      at: project.updatedAt || project.createdAt,
      title: "Project record ready",
      detail: project.objective || project.description,
      kind: "project-updated",
      stageId: "define",
      targetStageId: "define",
      tool: "requirements",
      buildSection: null,
    });
  }

  /* Status summary -------------------------------------------------------- */
  let statusLabel: string;
  let statusDetail: string;
  if (!currentStage) {
    statusLabel = "Roadmap complete";
    statusDetail = "Every roadmap stage is complete. Review the report and note any unresolved limitations.";
  } else if (currentStage.status === "blocked") {
    statusLabel = `Blocked in ${currentStage.title}`;
    statusDetail =
      currentStage.blockerTitles[0] ??
      topAction?.description ??
      "Resolve the current blocker to continue.";
  } else {
    statusLabel = `Current stage: ${currentStage.title}`;
    statusDetail = topAction?.description ?? currentStage.objective;
  }

  return {
    projectId: project.id,
    stages,
    currentStageId,
    currentStage,
    nextActions,
    topAction,
    attention: limitedAttention,
    activity,
    completedStages,
    totalStages: stages.length,
    completedTasks,
    totalTasks,
    nextTask,
    overallProgressPercent,
    statusLabel,
    statusDetail,
  };
}

/** Return a stage by id from a built roadmap. */
export function getWorkflowStage(
  roadmap: ProjectRoadmap,
  stageId: WorkflowStageId,
): WorkflowStage {
  return roadmap.stages.find((stage) => stage.id === stageId) ?? roadmap.stages[0];
}

/** Find the next-action recommendation that matches a stage, if any. */
export function getStageTopAction(
  roadmap: ProjectRoadmap,
  stageId: WorkflowStageId,
): WorkflowAction | null {
  return roadmap.nextActions.find((item) => item.stageId === stageId) ?? null;
}

/** Short label used by UI lists for an issue's state without hiding non-route states. */
export function issueWorkflowLabel(issue: EngineeringIssue): string {
  if (issue.status === "open") return "Open issue";
  if (issue.status === "investigating") return "Investigating";
  if (issue.status === "deferred") return "Deferred";
  return "Resolved";
}

/** Helper for deterministic stage-id type checks. */
export function isWorkflowStageId(value: string): value is WorkflowStageId {
  return (STAGE_ORDER as string[]).includes(value);
}

/** Re-exported action kind type for UI helpers that only need to classify actions. */
export type { WorkflowActionKind };
