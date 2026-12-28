import { describe, expect, it } from "vitest";
import type { EngineeringProject } from "@/types/project";
import {
  selectCatalogComponentForProject,
  rerunProjectCompatibility,
} from "@/lib/projects/workflow";
import {
  completeBuildTask,
  generateProjectBuildBlueprint,
  reopenBuildTask,
  startBuildTask,
} from "@/lib/blueprint/workflow";
import { getBlueprintNextSteps } from "@/lib/blueprint/dependencies";
import { ensureBuildWorkspace } from "@/lib/build/workspace";
import {
  blockBuildTask,
  markBuildTaskNeedsRevision,
  recordBuildTaskProgress,
  unblockBuildTask,
} from "@/lib/build/tasks";
import { deriveConstructionStages, constructionInstructionView } from "@/lib/build/stages";
import {
  createDefaultInventory,
  updateComponentInventory,
  updateMaterialInventory,
  updateToolInventory,
  componentResourceStatus,
  allMissingResources,
  affectedByResource,
} from "@/lib/build/resources";
import {
  addMeasurement,
  deleteMeasurement,
  updateMeasurement,
} from "@/lib/build/measurements";
import {
  convertUnitValue,
  buildMeasurementTrends,
  validateMeasurementInput,
  formatMeasurementValue,
} from "@/lib/build/units";
import { createSimulationComparison, deleteSimulationComparison, attachComparisonAiAnalysis } from "@/lib/build/comparisons";
import {
  createPhysicalTest,
  recordTestResult,
  repeatPhysicalTest,
  schedulePhysicalTest,
} from "@/lib/build/tests";
import {
  addIssueAttempt,
  createEngineeringIssue,
  resolveEngineeringIssue,
  updateIssueStatus,
} from "@/lib/build/issues";
import {
  approveDesignImprovement,
  buildMaterialSubstitutionOption,
  buildToolSubstitutionOption,
  createDesignImprovementProposal,
  possibleCausesForTest,
  previewImprovementImpact,
  rejectDesignImprovement,
  suggestComponentSubstitutions,
} from "@/lib/build/proposals";
import { getBuildHistory, getBuildOverview, getBuildProgressSummary, buildProjectReport } from "@/lib/build/report";
import { createExperiment, saveExperimentToProject } from "@/lib/simulation/experiments";
import { defaultParameterValues, requireSimulationDefinition } from "@/lib/simulation/engine";
import { makeProject } from "./fixtures";

const TIME = "2026-12-28T12:00:00.000Z";
const LATER = "2026-12-28T12:30:00.000Z";

function baseProject(): EngineeringProject {
  return generateProjectBuildBlueprint(makeProject(), TIME);
}

function linkedProject(): EngineeringProject {
  let project = makeProject();
  project = selectCatalogComponentForProject(project, "comp-mcu", "raspberry-pi-pico", TIME);
  project = rerunProjectCompatibility(project, TIME);
  return generateProjectBuildBlueprint(project, TIME);
}

function readyTask(project: EngineeringProject) {
  const task = project.buildBlueprint!.tasks.find((item) => item.status === "ready");
  if (!task) throw new Error("Fixture project has no ready task");
  return task;
}

function addMotorExperiment(project: EngineeringProject, name = "6 V baseline", overrides: Record<string, number | string> = {}) {
  const definition = requireSimulationDefinition("dc-motor");
  const parameters = { ...defaultParameterValues(definition), ...overrides };
  const experiment = createExperiment({
    simulationId: "dc-motor",
    name,
    parameters,
    projectId: project.id,
    projectTitle: project.title,
    now: TIME,
  });
  return { project: saveExperimentToProject(project, experiment), experiment };
}

describe("Phase 6 construction stages and task states", () => {
  it("derives project-specific stages and instructions from the real blueprint and components", () => {
    const project = baseProject();
    const workspace = ensureBuildWorkspace(project);
    const stages = deriveConstructionStages(project, workspace.inventory);
    expect(stages.length).toBeGreaterThan(0);
    expect(stages.length).toBe(project.buildBlueprint!.stages.length);
    expect(stages[0].objective.length).toBeGreaterThan(5);
    expect(stages.some((stage) => stage.requiredComponents.length > 0)).toBe(true);
    expect(stages.every((stage) => stage.taskIds.length > 0)).toBe(true);
    const componentTask =
      project.buildBlueprint!.tasks.find(
        (task) => task.requiredComponents.length > 0 || task.primaryComponentId != null,
      ) ?? readyTask(project);
    const instruction = constructionInstructionView(project, componentTask.id);
    expect(instruction).not.toBeNull();
    expect(instruction!.taskId).toBe(componentTask.id);
    expect(instruction!.whatBuilding.length).toBeGreaterThan(10);
    expect(instruction!.whyThisMatters.length).toBeGreaterThan(5);
    expect(instruction!.procedure.length).toBeGreaterThan(0);
    expect(instruction!.verification.procedure.length).toBeGreaterThan(0);
    expect(instruction!.components.length).toBeGreaterThan(0);
    expect(instruction!.components[0].compatibilitySummary.length).toBeGreaterThan(0);
    expect(constructionInstructionView(project, "missing-task")).toBeNull();
  });

  it("enforces prerequisites before a task can start or complete", () => {
    const project = baseProject();
    const tasks = project.buildBlueprint!.tasks;
    const dependent = tasks.find(
      (task) =>
        task.prerequisiteTaskIds.length > 0 &&
        task.status !== "completed" &&
        task.prerequisiteTaskIds.some((id) => tasks.find((item) => item.id === id)?.status !== "completed"),
    );
    expect(dependent).toBeDefined();
    expect(() => startBuildTask(project, dependent!.id, TIME)).toThrow(/blocked|prerequisite/i);
    expect(() => completeBuildTask(project, dependent!.id, { confirm: true }, TIME)).toThrow(/prerequisite/i);
    expect(() => completeBuildTask(project, readyTask(project).id, { confirm: false }, TIME)).toThrow(/confirmation/i);
  });

  it("supports progress, blockers, needs-revision, completion, reopening, and preserves task history", () => {
    let project = baseProject();
    const task = readyTask(project);
    project = recordBuildTaskProgress(project, task.id, { percent: 40, note: "Mounted the sensor bracket" }, TIME);
    let current = project.buildBlueprint!.tasks.find((item) => item.id === task.id)!;
    expect(current.status).toBe("in-progress");
    expect(current.progressPercent).toBe(40);
    expect(current.progressNote).toBe("Mounted the sensor bracket");
    expect(() => recordBuildTaskProgress(project, task.id, { percent: 100 }, TIME)).toThrow(/1 to 99/i);
    expect(() => recordBuildTaskProgress(project, task.id, { percent: 0 }, TIME)).toThrow(/1 to 99/i);

    project = blockBuildTask(project, task.id, "Waiting for the missing jumper wires", LATER);
    current = project.buildBlueprint!.tasks.find((item) => item.id === task.id)!;
    expect(current.status).toBe("blocked");
    expect(current.blockedReason).toBe("Waiting for the missing jumper wires");
    expect(() => recordBuildTaskProgress(project, task.id, { percent: 50 }, LATER)).toThrow(/blocked/i);
    project = unblockBuildTask(project, task.id, LATER);
    current = project.buildBlueprint!.tasks.find((item) => item.id === task.id)!;
    expect(current.status).not.toBe("blocked");
    expect(current.blockedReason).toBeNull();

    project = markBuildTaskNeedsRevision(project, task.id, "Sensor reading was unstable", LATER);
    current = project.buildBlueprint!.tasks.find((item) => item.id === task.id)!;
    expect(current.status).toBe("needs-revision");
    expect(current.revisionReason).toBe("Sensor reading was unstable");
    project = startBuildTask(project, task.id, LATER);
    current = project.buildBlueprint!.tasks.find((item) => item.id === task.id)!;
    expect(current.status).toBe("in-progress");

    project = completeBuildTask(project, task.id, { confirm: true, note: "Reading checked with ruler" }, LATER);
    current = project.buildBlueprint!.tasks.find((item) => item.id === task.id)!;
    expect(current.status).toBe("completed");
    expect(current.completedValidity).toBe("still-valid");

    project = reopenBuildTask(project, task.id, "New evidence: loose mount", LATER);
    current = project.buildBlueprint!.tasks.find((item) => item.id === task.id)!;
    expect(current.status).not.toBe("completed");
    const history = project.taskHistory ?? [];
    expect(history.some((event) => event.taskId === task.id && event.type === "progress")).toBe(true);
    expect(history.some((event) => event.taskId === task.id && event.type === "blocked")).toBe(true);
    expect(history.some((event) => event.taskId === task.id && event.type === "needs-revision")).toBe(true);
    expect(history.some((event) => event.taskId === task.id && event.type === "completed")).toBe(true);
    expect(history.some((event) => event.taskId === task.id && event.type === "reopened")).toBe(true);
  });

  it("derives overview progress from real task states and recommends an actionable next step", () => {
    const project = generateProjectBuildBlueprint(makeProject(), TIME);
    const overview = getBuildOverview(project);
    expect(overview.projectTitle).toBe(project.title);
    expect(overview.progress.totalTasks).toBe(project.buildBlueprint!.tasks.length);
    expect(overview.progress.constructionProgressPercent).not.toBeNull();
    expect(overview.nextAction.title.length).toBeGreaterThan(3);
    expect(overview.nextAction.taskId).toBe(getBlueprintNextSteps(project.buildBlueprint!.tasks, project.buildBlueprint!.stages).recommended?.taskId);
    expect(overview.nextAction.section).toBe("instructions");
    expect(overview.components.required).toBeGreaterThan(0);
  });
});

describe("Phase 6 resource inventory and substitutions", () => {
  it("tracks component, material, and tool quantities with validation and preserves them on reconcile", () => {
    let project = baseProject();
    const workspace = ensureBuildWorkspace(project);
    const component = workspace.inventory.components[0];
    expect(component.quantityRequired).toBeGreaterThan(0);
    expect(componentResourceStatus(component)).toBe("missing");

    let inventory = updateComponentInventory(
      workspace.inventory,
      component.componentId,
      { quantityAcquired: component.quantityRequired, quantityInstalled: component.quantityRequired },
      TIME,
    );
    expect(inventory.components[0].acquisitionStatus).toBe("installed");
    expect(() => updateComponentInventory(inventory, component.componentId, { quantityAcquired: component.quantityRequired + 1 }, TIME)).toThrow(/between 0 and/i);
    expect(() => updateComponentInventory(inventory, component.componentId, { quantityInstalled: component.quantityRequired + 1 }, TIME)).toThrow(/cannot exceed/i);

    const material = workspace.inventory.materials[0];
    inventory = updateMaterialInventory(inventory, material.id, { quantityRequired: 3, quantityAvailable: 1 }, TIME);
    expect(inventory.materials[0].quantityAvailable).toBe(1);
    const tool = workspace.inventory.tools.find((item) => !item.available) ?? workspace.inventory.tools[0];
    inventory = updateToolInventory(inventory, tool.id, { available: true }, TIME);
    expect(inventory.tools.find((item) => item.id === tool.id)!.available).toBe(true);

    project = { ...project, buildWorkspace: { ...workspace, inventory } };
    const reconciled = ensureBuildWorkspace(project);
    const stored = reconciled.inventory.components.find((item) => item.componentId === component.componentId)!;
    expect(stored.quantityInstalled).toBe(component.quantityRequired);
    const missing = allMissingResources(project, reconciled.inventory);
    expect(Array.isArray(missing.components)).toBe(true);
    expect(createDefaultInventory(project, TIME).components.length).toBe(reconciled.inventory.components.length);
  });

  it("suggests catalog alternatives, previews them, and only changes the design after student approval", () => {
    let project = linkedProject();
    const mcu = project.blueprint!.components.find((component) => component.catalogComponentId === "raspberry-pi-pico")!;
    const completed = readyTask(project);
    project = completeBuildTask(project, completed.id, { confirm: true, note: "Finished" }, TIME);
    const report = suggestComponentSubstitutions(project, mcu.id);
    expect(report.resourceKind).toBe("component");
    expect(report.options.length).toBeGreaterThan(0);
    const option = report.options[0];
    expect(option.proposedChange.kind).toBe("replace-component");
    expect(option.affectedTaskTitles.length).toBeGreaterThanOrEqual(0);
    expect(option.tradeoffs.length).toBeGreaterThan(0);
    expect(report.affectedTaskIds.length).toBeGreaterThan(0);
    const tasksUsed = affectedByResource(project, { kind: "component", componentId: mcu.id });
    expect(tasksUsed.taskIds.length).toBeGreaterThan(0);

    const beforeRevision = project.buildBlueprint!.revision;
    const beforeVersions = project.blueprintVersions?.length ?? 0;
    const created = createDesignImprovementProposal(
      project,
      {
        title: option.title,
        problemSummary: "The selected controller is unavailable.",
        proposedChange: option.proposedChange,
        proposedChangeDescription: option.summary,
        expectedBenefit: "Keep the build moving with a compatible controller.",
        tradeOffs: option.tradeoffs.join("\n"),
      },
      TIME,
    );
    expect(created.proposal.status).toBe("proposed");
    expect(JSON.stringify(created.project.blueprint!.components)).toBe(JSON.stringify(project.blueprint!.components));
    const preview = previewImprovementImpact(created.project, created.proposal.id, LATER);
    expect(preview.report.affected.tasks.length).toBeGreaterThanOrEqual(0);
    const approved = approveDesignImprovement(created.project, created.proposal.id, {}, LATER);
    expect(approved.proposal.status).toBe("approved");
    expect(approved.applied).not.toBeNull();
    expect(approved.project.buildBlueprint!.revision).toBe(beforeRevision + 1);
    expect(approved.project.blueprintVersions!.length).toBe(beforeVersions + 1);
    const replaced = approved.project.blueprint!.components.find((component) => component.id === mcu.id)!;
    expect(replaced.catalogComponentId).toBe(option.catalogComponentId);
    const workspace = ensureBuildWorkspace(approved.project);
    expect(workspace.revisions).toHaveLength(1);
    expect(workspace.revisions[0].proposalId).toBe(created.proposal.id);
    expect(workspace.revisions[0].changeId).toBe(approved.applied!.change.id);
    expect(workspace.history.some((event) => event.kind === "proposal-approved")).toBe(true);
    expect(approved.project.taskHistory?.some((event) => event.taskId === completed.id && event.type === "completed")).toBe(true);
    const history = getBuildHistory(approved.project, workspace);
    expect(history.some((event) => event.kind === "design-modification")).toBe(true);
    expect(history.some((event) => event.kind === "blueprint-updated")).toBe(true);
  });

  it("creates material and tool substitution proposals with affected tasks and applies them on approval", () => {
    let project = baseProject();
    const workspace = ensureBuildWorkspace(project);
    const material = workspace.inventory.materials[0];
    const option = buildMaterialSubstitutionOption(project, material.id, "Fabric tape");
    expect(option.kind).toBe("material");
    expect(option.proposedChange.kind).toBe("materials");
    const created = createDesignImprovementProposal(
      project,
      {
        title: option.title,
        problemSummary: `${material.name} is unavailable.`,
        proposedChange: option.proposedChange,
        proposedChangeDescription: option.summary,
        expectedBenefit: "Restore material availability.",
      },
      TIME,
    );
    expect(JSON.stringify(created.project.availableMaterials)).not.toContain("Fabric tape");
    const approved = approveDesignImprovement(created.project, created.proposal.id, {}, LATER);
    expect(approved.project.availableMaterials).toContain("Fabric tape");
    expect(approved.project.buildBlueprint!.revision).toBe(project.buildBlueprint!.revision + 1);

    project = approved.project;
    const toolWorkspace = ensureBuildWorkspace(project);
    const missingTool = toolWorkspace.inventory.tools.find((item) => !item.available) ?? toolWorkspace.inventory.tools[0];
    const toolOption = buildToolSubstitutionOption(project, missingTool.id, "Borrowed digital multimeter");
    expect(toolOption.proposedChange.kind).toBe("tools");
    expect(toolOption.affectedTaskTitles.length).toBeGreaterThan(0);
    const toolCreated = createDesignImprovementProposal(
      project,
      {
        title: toolOption.title,
        problemSummary: `${missingTool.name} is unavailable.`,
        proposedChange: toolOption.proposedChange,
        proposedChangeDescription: toolOption.summary,
        expectedBenefit: "Restore tool availability.",
      },
      LATER,
    );
    expect(toolCreated.proposal.status).toBe("proposed");
    const rejected = rejectDesignImprovement(toolCreated.project, toolCreated.proposal.id, "Will borrow later", LATER);
    expect(ensureBuildWorkspace(rejected).proposals.find((item) => item.id === toolCreated.proposal.id)!.status).toBe("rejected");
  });
});

describe("Phase 6 measurements and unit validation", () => {
  it("validates dimensions and rejects incompatible units or impossible values", () => {
    const project = baseProject();
    expect(validateMeasurementInput({ name: "Supply", kind: "voltage", value: 5, unit: "V" })).toEqual([]);
    expect(validateMeasurementInput({ name: "Supply", kind: "voltage", value: 5, unit: "A" }).some((issue) => issue.field === "unit")).toBe(true);
    expect(() => addMeasurement(project, { name: "Mass", kind: "mass", value: 1, unit: "N" }, TIME)).toThrow(/not compatible/i);
    expect(() => addMeasurement(project, { name: "Mass", kind: "mass", value: -2, unit: "kg" }, TIME)).toThrow(/cannot be negative/i);
    expect(() => addMeasurement(project, { name: "Cold", kind: "temperature", value: -300, unit: "°C" }, TIME)).toThrow(/absolute zero/i);
    expect(() => addMeasurement(project, { name: "Bad", kind: "voltage", value: "abc", unit: "V" }, TIME)).toThrow(/valid numeric/i);
    expect(convertUnitValue(1, "mV", "V")).toBeCloseTo(0.001);
    expect(convertUnitValue(1, "kg", "N")).toBeNull();
    expect(convertUnitValue(1, "V", "A")).toBeNull();
    expect(formatMeasurementValue(5, "V")).toBe("5 V");
  });

  it("records, updates, deletes, and groups repeated measurements into canonical trends", () => {
    let project = baseProject();
    const first = addMeasurement(
      project,
      { name: "Pack voltage", kind: "voltage", value: 5, unit: "V", subsystemId: "sub-sensing", method: "Probe across pack", instrument: "Multimeter", conditions: "No load", valueKind: "measured", mode: "steady-state" },
      TIME,
    );
    project = first.project;
    expect(first.measurement.canonicalValue).toBe(5);
    expect(first.measurement.subsystemName).toBe("Sensing");
    const second = addMeasurement(
      project,
      { name: "Pack voltage", kind: "voltage", value: 4900, unit: "mV", notes: "Second reading under load", valueKind: "measured", mode: "steady-state" },
      LATER,
    );
    project = second.project;
    const trends = buildMeasurementTrends(ensureBuildWorkspace(project).measurements);
    expect(trends).toHaveLength(1);
    expect(trends[0].points).toHaveLength(2);
    expect(trends[0].canonicalUnit).toBe("V");
    expect(trends[0].points[1].value).toBeCloseTo(4.9);
    const updated = updateMeasurement(project, first.measurement.id, { name: "Pack voltage", notes: "Checked again", conditions: "No load", method: "Probe across pack", instrument: "Multimeter", valueKind: "measured", mode: "steady-state" }, LATER);
    project = updated.project;
    expect(ensureBuildWorkspace(project).measurements.find((item) => item.id === first.measurement.id)!.notes).toBe("Checked again");
    project = deleteMeasurement(project, second.measurement.id, LATER);
    expect(ensureBuildWorkspace(project).measurements).toHaveLength(1);
    expect(ensureBuildWorkspace(project).history.some((event) => event.kind === "measurement-recorded")).toBe(true);
  });
});

describe("Phase 6 physical tests and iteration", () => {
  it("creates, schedules, records, repeats tests, and preserves earlier results", () => {
    let project = baseProject();
    const measurement = addMeasurement(project, { name: "Speed reading", kind: "motor-speed", value: 118, unit: "rpm", valueKind: "measured", mode: "steady-state" }, TIME);
    project = measurement.project;
    const created = createPhysicalTest(
      project,
      {
        name: "Motor speed at 6 V",
        objective: "Measure steady-state shaft speed at 6 V.",
        hypothesis: "Speed will match the simulation prediction closely.",
        subsystemId: "sub-feedback",
        componentIds: [project.blueprint!.components[0].id],
        procedure: "Connect the 6 V supply\nRun the motor at full throttle\nMeasure shaft speed with the tachometer",
        conditions: "6 V supply, no load, flat bench",
        independentVariables: "Supply voltage",
        dependentVariables: "Shaft speed",
        controlledVariables: "Load, surface, motor",
        expectedResults: "About 126 rpm steady state",
        scheduledFor: LATER,
      },
      TIME,
    );
    expect(created.test.status).toBe("scheduled");
    expect(created.test.iteration).toBe(1);
    expect(created.test.procedure).toHaveLength(3);
    project = schedulePhysicalTest(created.project, created.test.id, null, TIME).project;
    expect(ensureBuildWorkspace(project).tests[0].status).toBe("draft");
    const recorded = recordTestResult(
      project,
      created.test.id,
      { status: "failed", actualResults: "Measured 118 rpm instead of about 126 rpm.", measurementIds: [measurement.measurement.id], conclusions: "Motor is slower than predicted.", nextSteps: "Check supply voltage and friction." },
      LATER,
    );
    project = recorded.project;
    expect(recorded.test.status).toBe("failed");
    expect(recorded.test.result?.status).toBe("failed");
    expect(recorded.test.result?.measurementIds).toEqual([measurement.measurement.id]);
    expect(() => recordTestResult(project, created.test.id, { status: "passed", actualResults: "Retry" }, LATER)).toThrow(/Repeat test/i);

    const repeated = repeatPhysicalTest(project, created.test.id, LATER);
    project = repeated.project;
    expect(repeated.test.iteration).toBe(2);
    expect(repeated.test.parentTestId).toBe(created.test.id);
    expect(repeated.test.result).toBeNull();
    const original = ensureBuildWorkspace(project).tests.find((test) => test.id === created.test.id)!;
    expect(original.result?.status).toBe("failed");
    expect(original.result?.actualResults).toContain("118 rpm");
    const passed = recordTestResult(project, repeated.test.id, { status: "passed", actualResults: "Measured 124 rpm after tightening the wheel." }, LATER);
    project = passed.project;
    expect(ensureBuildWorkspace(project).tests).toHaveLength(2);

    const causes = possibleCausesForTest(project, created.test.id);
    expect(causes.length).toBeGreaterThan(0);
    const proposal = createDesignImprovementProposal(
      project,
      {
        sourceTestId: created.test.id,
        title: "Reduce motor load and retest speed",
        problemSummary: "Measured speed was lower than predicted.",
        proposedChange: null,
        proposedChangeDescription: "Check wheel alignment and repeat the speed test.",
        expectedBenefit: "Bring the measured speed closer to prediction.",
      },
      LATER,
    );
    expect(proposal.proposal.evidence.some((item) => item.label.includes("Speed reading"))).toBe(true);
    expect(proposal.proposal.evidence.some((item) => item.label.includes("Test result"))).toBe(true);
    expect(proposal.proposal.possibleCauses.length).toBeGreaterThan(0);
    expect(proposal.proposal.sourceTestId).toBe(created.test.id);
  });
});

describe("Phase 6 simulation vs reality comparisons", () => {
  it("compares compatible steady-state measurements, preserves configurations, and handles incompatibility", () => {
    let project = baseProject();
    const saved = addMotorExperiment(project);
    project = saved.project;
    const experiment = saved.experiment;
    const predicted = experiment.result.outputs.find((output) => output.id === "steadyStateSpeedRpm" || output.unit === "rpm")!;
    expect(predicted.value).not.toBeNull();
    const speed = addMeasurement(
      project,
      { name: "Shaft speed", kind: "motor-speed", value: (predicted.value as number) - 10, unit: "rpm", mode: "steady-state", valueKind: "measured", conditions: "6 V supply" },
      TIME,
    );
    project = speed.project;
    const voltage = addMeasurement(project, { name: "Supply voltage", kind: "voltage", value: 6, unit: "V", mode: "steady-state" }, TIME);
    project = voltage.project;
    const configBefore = JSON.stringify(project.experiments![0].configuration);
    const resultsBefore = JSON.stringify(project.experiments![0].result);

    const created = createSimulationComparison(
      project,
      { experimentIds: [experiment.id], measurementIds: [speed.measurement.id], conditionsEquivalent: "yes", conditionNotes: "Same 6 V supply and no-load bench." },
      LATER,
    );
    project = created.project;
    const comparison = created.comparison;
    expect(comparison.status).toBe("ready");
    expect(comparison.experiments).toHaveLength(1);
    expect(comparison.experiments[0].configuration).toEqual(JSON.parse(configBefore));
    expect(JSON.stringify(project.experiments![0].configuration)).toBe(configBefore);
    expect(JSON.stringify(project.experiments![0].result)).toBe(resultsBefore);
    const entry = comparison.comparisons[0].entries[0];
    expect(entry.comparable).toBe(true);
    expect(entry.status).toBe("comparable");
    expect(entry.predictedValue).toBe(predicted.value);
    expect(entry.difference).toBeCloseTo(-10);
    expect(entry.percentDifference).toBeGreaterThan(0);
    expect(comparison.assumptions.length).toBeGreaterThan(0);
    expect(comparison.limitations.length).toBeGreaterThan(0);
    expect(comparison.possibleDiscrepancySources.length).toBeGreaterThan(0);

    // Incompatible quantity kind is not treated as comparable.
    const incompatible = createSimulationComparison(
      project,
      { experimentIds: [experiment.id], measurementIds: [voltage.measurement.id], conditionsEquivalent: "yes" },
      LATER,
    );
    const incompatibleEntry = incompatible.comparison.comparisons[0].entries[0];
    expect(incompatibleEntry.comparable).toBe(false);
    expect(incompatibleEntry.percentDifference).toBeNull();
    expect(["missing-prediction", "incompatible-units"]).toContain(incompatibleEntry.status);

    // Transient measurement vs steady-state prediction: no percentage.
    const transient = addMeasurement(project, { name: "Shaft speed transient", kind: "motor-speed", value: 80, unit: "rpm", mode: "transient" }, LATER);
    const transientComparison = createSimulationComparison(
      transient.project,
      { experimentIds: [experiment.id], measurementIds: [transient.measurement.id], conditionsEquivalent: "yes" },
      LATER,
    );
    const transientEntry = transientComparison.comparison.comparisons[0].entries[0];
    expect(transientEntry.status).toBe("transient-vs-steady-state");
    expect(transientEntry.comparable).toBe(false);
    expect(transientEntry.percentDifference).toBeNull();

    // Conditions not equivalent: raw difference kept for reference, percentage withheld.
    const notEquivalent = createSimulationComparison(
      project,
      { experimentIds: [experiment.id], measurementIds: [speed.measurement.id], conditionsEquivalent: "no", conditionNotes: "Tested on carpet." },
      LATER,
    );
    const notEquivalentEntry = notEquivalent.comparison.comparisons[0].entries[0];
    expect(notEquivalentEntry.status).toBe("not-equivalent");
    expect(notEquivalentEntry.comparable).toBe(false);
    expect(notEquivalentEntry.percentDifference).toBeNull();
    expect(notEquivalent.comparison.cautionNotes.some((note) => /not equivalent/i.test(note))).toBe(true);
  });

  it("supports multiple experiments, validates missing data, attaches AI analysis, and deletes comparisons without altering experiments", () => {
    let project = baseProject();
    const first = addMotorExperiment(project, "6 V baseline");
    project = first.project;
    const second = addMotorExperiment(project, "9 V", { supplyVoltage: 9 });
    project = second.project;
    const measurement = addMeasurement(project, { name: "Shaft speed", kind: "motor-speed", value: 200, unit: "rpm", mode: "steady-state" }, TIME);
    project = measurement.project;
    expect(() =>
      createSimulationComparison(project, { experimentIds: ["missing-exp"], measurementIds: [measurement.measurement.id] }, LATER),
    ).toThrow(/not found/i);
    expect(() =>
      createSimulationComparison(project, { experimentIds: [first.experiment.id], measurementIds: [] }, LATER),
    ).toThrow(/at least one measurement/i);
    expect(() =>
      createSimulationComparison(project, { experimentIds: [], measurementIds: [measurement.measurement.id] }, LATER),
    ).toThrow(/at least one saved simulation experiment/i);

    const multi = createSimulationComparison(
      project,
      { experimentIds: [first.experiment.id, second.experiment.id], measurementIds: [measurement.measurement.id], conditionsEquivalent: "partial" },
      LATER,
    );
    expect(multi.comparison.experiments).toHaveLength(2);
    expect(multi.comparison.comparisons).toHaveLength(2);
    expect(multi.comparison.comparisons[0].entries[0].percentDifference).toBeNull();
    expect(multi.comparison.experiments[0].experimentId).not.toBe(multi.comparison.experiments[1].experimentId);
    expect(multi.project.experiments).toHaveLength(2);

    const attached = attachComparisonAiAnalysis(multi.project, multi.comparison.id, {
      source: "ai-build-assistant",
      kind: "discrepancy",
      summary: "Possible discrepancy.",
      knownFacts: ["A measurement exists."],
      missingInformation: [],
      possibleCauses: [{ title: "Friction", explanation: "Wheel friction may reduce speed.", certainty: "possible" }],
      diagnosticSteps: [{ title: "Check wheel drag", whyItMatters: "Friction lowers speed.", whatItTests: "Drag torque.", safetyNote: null }],
      recommendations: ["Repeat the measurement."],
      safetyNotes: [],
      evidence: [{ label: "Measurement", value: "200 rpm" }],
      generatedAt: LATER,
    }, LATER);
    expect(ensureBuildWorkspace(attached).comparisons.find((item) => item.id === multi.comparison.id)!.aiAnalysis?.summary).toBe("Possible discrepancy.");

    const afterDelete = deleteSimulationComparison(attached, multi.comparison.id, LATER);
    expect(ensureBuildWorkspace(afterDelete).comparisons).toHaveLength(0);
    expect(afterDelete.experiments).toHaveLength(2);
  });
});

describe("Phase 6 issues and contextual troubleshooting input", () => {
  it("tracks issues, attempts, status transitions, and resolutions", () => {
    let project = baseProject();
    const created = createEngineeringIssue(
      project,
      {
        title: "Left wheel slips",
        description: "When the motor starts, the left wheel spins on the axle.",
        severity: "high",
        componentId: project.blueprint!.components[0].id,
        subsystemId: "sub-sensing",
        taskId: readyTask(project).id,
        evidence: "Observed during manual test.",
        possibleCauses: "Set screw is loose\nWheel hub is cracked",
      },
      TIME,
    );
    project = created.project;
    expect(created.issue.status).toBe("open");
    expect(created.issue.possibleCauses).toHaveLength(2);
    expect(ensureBuildWorkspace(project).history.some((event) => event.kind === "problem-identified")).toBe(true);
    const attempt = addIssueAttempt(project, created.issue.id, { text: "Tightened the set screw", outcome: "Wheel still slips under load" }, LATER);
    project = attempt.project;
    expect(attempt.issue.status).toBe("investigating");
    expect(attempt.issue.attempts).toHaveLength(1);
    expect(() => updateIssueStatus(project, created.issue.id, "resolved", LATER)).toThrow(/resolution/i);
    const resolved = resolveEngineeringIssue(project, created.issue.id, "Replaced the cracked hub with a new wheel hub.", LATER);
    project = resolved.project;
    expect(resolved.issue.status).toBe("resolved");
    expect(resolved.issue.resolution).toContain("cracked hub");
    expect(ensureBuildWorkspace(project).history.some((event) => event.kind === "issue-resolved")).toBe(true);
    expect(() => addIssueAttempt(project, created.issue.id, { text: "Extra try" }, LATER)).toThrow(/resolved/i);
    const reopened = updateIssueStatus(project, created.issue.id, "investigating", LATER);
    expect(reopened.issue.status).toBe("investigating");
  });
});

describe("Phase 6 project report and history", () => {
  it("distinguishes predictions, actual measurements, estimates, tests, and unresolved issues without overclaiming", () => {
    let project = baseProject();
    const saved = addMotorExperiment(project);
    project = saved.project;
    const measured = addMeasurement(project, { name: "Supply voltage", kind: "voltage", value: 6, unit: "V", valueKind: "measured", mode: "steady-state" }, TIME);
    project = measured.project;
    const estimated = addMeasurement(project, { name: "Expected current", kind: "current", value: 0.3, unit: "A", valueKind: "estimated", mode: "steady-state" }, TIME);
    project = estimated.project;
    const createdTest = createPhysicalTest(
      project,
      { name: "Voltage check", objective: "Measure supply voltage under load.", hypothesis: "Voltage stays near 6 V.", procedure: "Connect meter\nMeasure supply voltage", expectedResults: "About 6 V", conditions: "Motor running" },
      TIME,
    );
    project = createdTest.project;
    project = recordTestResult(project, createdTest.test.id, { status: "failed", actualResults: "Measured 5.2 V under load.", measurementIds: [measured.measurement.id], conclusions: "Supply sags under load." }, LATER).project;
    const issueCreated = createEngineeringIssue(project, { title: "Voltage sag", description: "Supply falls under load.", severity: "medium", evidence: "5.2 V measured." }, LATER);
    project = issueCreated.project;

    const report = buildProjectReport(project, LATER);
    expect(report.mode).toBe("student-record");
    expect(report.summary.finalOutcomeStatus).toBe("tests-failed-or-needs-investigation");
    expect(report.summary.finalOutcomeStatement).toMatch(/not|incomplete/i);
    expect(report.predictions).toHaveLength(1);
    expect(report.predictions[0].outputs.length).toBeGreaterThan(0);
    expect(report.measurements.filter((item) => item.isActualMeasurement)).toHaveLength(1);
    expect(report.measurements.find((item) => item.name === "Expected current")!.isActualMeasurement).toBe(false);
    expect(report.estimates.some((item) => item.label.includes("Expected current"))).toBe(true);
    expect(report.physicalTests[0].actualResults).toContain("5.2 V");
    expect(report.unresolvedIssues.some((item) => item.includes("Voltage sag"))).toBe(true);
    expect(report.unresolvedIssues.some((item) => item.includes("failed"))).toBe(true);
    expect(report.history.length).toBeGreaterThan(0);
    expect(buildProjectReport(baseProject(), LATER).summary.finalOutcomeStatus).toBe("not-yet-verified");

    // Completing all tasks and passing a physical test is reported only as student-verified.
    let complete = baseProject();
    for (let guard = 0; guard < 100; guard += 1) {
      const next = complete.buildBlueprint!.tasks.find((task) => task.status === "ready");
      if (!next) break;
      complete = completeBuildTask(complete, next.id, { confirm: true }, LATER);
    }
    expect(complete.buildBlueprint!.tasks.every((task) => task.status === "completed")).toBe(true);
    const passingTest = createPhysicalTest(
      complete,
      { name: "Full check", objective: "Verify all subsystems.", hypothesis: "All subsystems operate after assembly.", procedure: "Run the check\nObserve the output", expectedResults: "All outputs work" },
      LATER,
    );
    complete = recordTestResult(passingTest.project, passingTest.test.id, { status: "passed", actualResults: "All outputs worked." }, LATER).project;
    const verified = buildProjectReport(complete, LATER);
    expect(verified.summary.finalOutcomeStatus).toBe("verified-by-student-tests");
    expect(verified.summary.finalOutcomeStatement).toMatch(/student-recorded|not an independent/i);

    const progress = getBuildProgressSummary(complete);
    expect(progress.validCompletedTasks).toBe(progress.totalTasks);
    expect(progress.physicalTestsPassed).toBe(1);
    const overview = getBuildOverview(complete, LATER);
    expect(overview.nextAction.kind).not.toBe("task");
  });
});
