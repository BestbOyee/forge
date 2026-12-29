/**
 * Phase 6 progress overview, build history, and organized project report.
 * Every value in this module is derived deterministically from project records.
 */

import type { EngineeringProject } from "@/types/project";
import type {
  BuildHistoryEvent,
  BuildOverview,
  BuildProgressSummary,
  BuildWorkspace,
  ConstructionStage,
  NextBuildAction,
  ProjectReport,
  ReportActualMeasurement,
  ReportComponentEvidence,
  ReportComponentRow,
  ReportEstimateNote,
  ReportEvidenceItem,
  ReportExperimentPrediction,
  ReportTestSummary,
} from "@/types/build";
import type { EvidenceConfidence } from "@/types/engineering";
import { getCatalogComponent } from "@/lib/catalog/data";
import { buildSpecRows, formatSourceLine } from "@/lib/catalog/format";
import {
  componentEvidenceConfidence,
  componentPriceConfidence,
  simulationParameterConfidence,
} from "@/lib/engineering/labels";
import type { BuildTaskStatus, ProjectChange } from "@/types/blueprint";
import { getBlueprintNextSteps } from "@/lib/blueprint/dependencies";
import { getBlueprintProgress } from "@/lib/blueprint/progress";
import { ensureBuildWorkspace } from "./workspace";
import { deriveConstructionStages } from "./stages";
import { formatMeasurementValue } from "./units";
import { allMissingResources, componentResourceStatus } from "./resources";
import { physicalTestStatusLabel } from "./tests";

const TASK_STATUS_LABELS: Record<BuildTaskStatus, string> = {
  "not-started": "Not started",
  ready: "Ready",
  "in-progress": "In progress",
  blocked: "Blocked",
  completed: "Completed",
  "needs-revision": "Needs revision",
};

function taskSectionForStatus(status: BuildTaskStatus): NextBuildAction["section"] {
  return status === "blocked" ? "resources" : "instructions";
}

function experimentConfigSummary(experiment: {
  configuration: { parameters: Record<string, string | number | boolean | number[] | string[] | null> };
}): string {
  return Object.entries(experiment.configuration.parameters)
    .map(([key, value]) => `${key}: ${Array.isArray(value) ? `${value.length} values` : String(value)}`)
    .join(", ");
}

export function getBuildHistory(project: EngineeringProject, workspaceInput?: BuildWorkspace): BuildHistoryEvent[] {
  const workspace = workspaceInput ?? ensureBuildWorkspace(project);
  const entries: BuildHistoryEvent[] = [];
  const existingReferenceKeys = new Set(
    workspace.history.map((event) => `${event.kind}:${event.referenceId ?? ""}:${event.at}`),
  );
  for (const event of workspace.history) entries.push({ ...event, source: "workspace" });

  for (const event of project.taskHistory ?? []) {
    if (event.type === "created" || event.type === "note") continue;
    const kind: BuildHistoryEvent["kind"] =
      event.type === "completed"
        ? "task-completed"
        : event.type === "reopened" || event.type === "invalidated"
          ? "task-reopened"
          : event.type === "blocked"
            ? "task-blocked"
            : event.type === "unblocked"
              ? "task-unblocked"
              : event.type === "needs-revision"
                ? "task-needs-revision"
                : "task-progress";
    entries.push({
      id: `th-${event.id}`,
      at: event.at,
      kind,
      title: `${event.taskTitle}: ${event.note ? event.note.slice(0, 120) : event.type.replace("-", " ")}`,
      detail: event.note ?? "",
      taskId: event.taskId,
      subsystemId: null,
      componentId: null,
      referenceId: event.id,
      source: "derived",
    });
  }

  for (const record of project.componentHistory ?? []) {
    const key = `component-replaced:${record.id}:${record.timestamp}`;
    if (existingReferenceKeys.has(key)) continue;
    entries.push({
      id: `ch-${record.id}`,
      at: record.timestamp,
      kind: "component-replaced",
      title: record.summary || `Component selection changed (${record.kind})`,
      detail: `Component history record (${record.kind}). Previous and next component lists are preserved.`,
      taskId: null,
      subsystemId: null,
      componentId: null,
      referenceId: record.id,
      source: "derived",
    });
  }

  for (const change of project.projectChanges ?? []) {
    const key = `design-modification:${change.id}:${change.approval.approvedAt}`;
    if (existingReferenceKeys.has(key)) continue;
    entries.push({
      id: `pc-${change.id}`,
      at: change.approval.approvedAt,
      kind: "design-modification",
      title: change.title || `Design modified (${change.kind})`,
      detail: change.summary,
      taskId: null,
      subsystemId: null,
      componentId: null,
      referenceId: change.id,
      source: "derived",
    });
  }

  for (const version of project.blueprintVersions ?? []) {
    const key = `blueprint-updated:${version.versionId}:${version.createdAt}`;
    if (existingReferenceKeys.has(key)) continue;
    entries.push({
      id: `bv-${version.versionId}`,
      at: version.createdAt,
      kind: "blueprint-updated",
      title: `Blueprint revision ${version.revision}: ${version.summary}`,
      detail: version.reason,
      taskId: null,
      subsystemId: null,
      componentId: null,
      referenceId: version.versionId,
      source: "derived",
    });
  }

  for (const experiment of project.experiments ?? []) {
    const at = experiment.updatedAt ?? experiment.createdAt;
    const key = `experiment-conducted:${experiment.id}:${at}`;
    if (existingReferenceKeys.has(key)) continue;
    entries.push({
      id: `ex-${experiment.id}`,
      at,
      kind: "experiment-conducted",
      title: `Experiment conducted: ${experiment.name}`,
      detail: `${experiment.simulationName} — ${experimentConfigSummary(experiment)}`,
      taskId: null,
      subsystemId: null,
      componentId: null,
      referenceId: experiment.id,
      source: "derived",
    });
  }

  return entries.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}

export function getBuildProgressSummary(project: EngineeringProject, workspaceInput?: BuildWorkspace): BuildProgressSummary {
  const workspace = workspaceInput ?? ensureBuildWorkspace(project);
  const blueprint = project.buildBlueprint;
  const tasks = blueprint?.tasks ?? [];
  const stages = blueprint?.stages ?? [];
  const progress = getBlueprintProgress(tasks, stages);
  const inventory = workspace.inventory;
  const requiredComponentQty = inventory.components.reduce((sum, item) => sum + item.quantityRequired, 0);
  const acquiredComponentQty = inventory.components.reduce(
    (sum, item) => sum + Math.min(item.quantityAcquired, item.quantityRequired),
    0,
  );
  const installedComponentQty = inventory.components.reduce(
    (sum, item) => sum + Math.min(item.quantityInstalled, item.quantityRequired),
    0,
  );
  const testsPassed = workspace.tests.filter((test) => test.result?.status === "passed").length;
  const testsFailed = workspace.tests.filter(
    (test) => test.result && test.result.status !== "passed",
  ).length;
  const openIssues = workspace.issues.filter((issue) => issue.status === "open" || issue.status === "investigating").length;
  const recentRevisions =
    workspace.revisions.length +
    (project.projectChanges ?? []).filter(
      (change) => !workspace.revisions.some((revision) => revision.changeId === change.id),
    ).length;
  const validCompletedTasks = Math.max(0, progress.completedTasks - progress.invalidatedCompletedTasks);
  return {
    blueprintCompletionPercent: blueprint ? progress.percent : null,
    constructionProgressPercent: tasks.length > 0 ? progress.percent : null,
    totalTasks: tasks.length,
    completedTasks: progress.completedTasks,
    validCompletedTasks,
    remainingTasks: Math.max(0, tasks.length - validCompletedTasks),
    componentsRequired: requiredComponentQty,
    componentsAcquired: acquiredComponentQty,
    componentsInstalled: installedComponentQty,
    experimentsCompleted: (project.experiments ?? []).length,
    physicalTestsTotal: workspace.tests.length,
    physicalTestsPassed: testsPassed,
    physicalTestsFailedOrUnresolved: testsFailed,
    openIssues,
    recentRevisions,
    measurementsRecorded: workspace.measurements.length,
    buildLogEntries: workspace.buildLog.length,
    comparisonsRecorded: workspace.comparisons.length,
    proposalsOpen: workspace.proposals.filter((proposal) => proposal.status === "proposed").length,
  };
}

export function getBuildOverview(project: EngineeringProject, now?: string): BuildOverview {
  const workspace = ensureBuildWorkspace(project, now);
  const stages: ConstructionStage[] = deriveConstructionStages(project, workspace.inventory);
  const summary = getBuildProgressSummary(project, workspace);
  const blueprint = project.buildBlueprint;
  const tasks = blueprint?.tasks ?? [];
  const progress = getBlueprintProgress(tasks, blueprint?.stages ?? []);
  const currentStage =
    stages.find((stage) => stage.status !== "completed") ??
    (stages.length > 0 ? stages[stages.length - 1] : null);
  const nextSteps = blueprint ? getBlueprintNextSteps(tasks, blueprint.stages) : null;
  const missing = allMissingResources(project, workspace.inventory);

  const blockers: string[] = [];
  for (const task of tasks) {
    if (task.status === "blocked") {
      blockers.push(`${task.title}: ${task.blockedReason || "prerequisites are not satisfied or a resource is missing"}.`);
    }
  }
  for (const issue of workspace.issues) {
    if ((issue.status === "open" || issue.status === "investigating") && (issue.severity === "high" || issue.severity === "critical")) {
      blockers.push(`Open ${issue.severity} issue: ${issue.title}.`);
    }
  }
  for (const test of workspace.tests) {
    if (test.result && test.result.status !== "passed") {
      blockers.push(`Test ${test.result.status === "failed" ? "failed" : "needs investigation"}: ${test.name}.`);
    }
  }
  for (const item of missing.components.slice(0, 4)) blockers.push(`Missing component: ${item.name} (${item.quantityAcquired}/${item.quantityRequired}).`);
  for (const item of missing.materials.slice(0, 3)) blockers.push(`Missing material: ${item.name}.`);
  for (const item of missing.tools.slice(0, 3)) blockers.push(`Missing tool: ${item.name}.`);

  const latestMeasurement = [...workspace.measurements].sort(
    (a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp),
  )[0] ?? null;
  const recentTests = [...workspace.tests]
    .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))
    .slice(0, 3);

  const revisionTask = tasks.find((task) => task.status === "needs-revision");
  const inProgressTask = tasks.find((task) => task.status === "in-progress");
  const recommendedTaskId = nextSteps?.recommended?.taskId ?? tasks.find((task) => task.status === "ready")?.id ?? null;
  const targetTask =
    revisionTask ??
    inProgressTask ??
    (recommendedTaskId ? tasks.find((task) => task.id === recommendedTaskId) ?? null : null) ??
    tasks.find((task) => task.status === "ready") ??
    null;

  let nextAction: NextBuildAction;
  if (!blueprint) {
    nextAction = {
      kind: "blueprint",
      section: "stages",
      taskId: null,
      title: "Generate the construction plan",
      detail: "Your project does not have a build blueprint yet. Generate it from the blueprint tab, then return here to start construction.",
      priority: "setup",
    };
  } else if (targetTask) {
    const status = targetTask.status;
    nextAction = {
      kind: status === "needs-revision" ? "revise" : status === "in-progress" ? "continue" : status === "ready" ? "start" : "task",
      section: taskSectionForStatus(status),
      taskId: targetTask.id,
      title:
        status === "needs-revision"
          ? `Revise task: ${targetTask.title}`
          : status === "in-progress"
            ? `Continue task: ${targetTask.title}`
            : `Start task: ${targetTask.title}`,
      detail:
        targetTask.blockedReason ||
        targetTask.revisionReason ||
        targetTask.progressNote ||
        (stages.find((stage) => stage.taskIds.includes(targetTask.id))?.objective ?? "Follow the project-specific instructions."),
      priority: status === "needs-revision" ? "high" : status === "in-progress" ? "normal" : "normal",
    };
  } else if (missing.components.length > 0 || missing.materials.length > 0 || missing.tools.length > 0) {
    const first = missing.components[0] ?? missing.materials[0] ?? missing.tools[0];
    nextAction = {
      kind: "resource",
      section: "resources",
      taskId: null,
      title: `Resolve missing resources (${missing.components.length + missing.materials.length + missing.tools.length})`,
      detail: first ? `Start with ${first.name}. Mark what you own, or review approved alternatives.` : "Update materials and tools.",
      priority: "high",
    };
  } else if (tasks.length > 0 && summary.validCompletedTasks === tasks.length) {
    const openIssue = workspace.issues.find((issue) => issue.status !== "resolved" && issue.status !== "deferred");
    const testNeedingAttention = workspace.tests.find((test) => test.result && test.result.status !== "passed");
    const draftTest = workspace.tests.find((test) => test.status === "draft" || test.status === "scheduled");
    if (openIssue) {
      nextAction = {
        kind: "issue",
        section: "issues",
        taskId: null,
        title: `Investigate issue: ${openIssue.title}`,
        detail: "Use the troubleshooting assistant with your current build context.",
        priority: "high",
      };
    } else if (testNeedingAttention) {
      nextAction = {
        kind: "test",
        section: "tests",
        taskId: null,
        title:
          testNeedingAttention.result?.status === "needs-investigation"
            ? `Continue investigating test: ${testNeedingAttention.name}`
            : `Review failed test: ${testNeedingAttention.name}`,
        detail: "Repeat the test, record a measurement, or create a design-improvement proposal.",
        priority: "high",
      };
    } else if (draftTest) {
      nextAction = {
        kind: "test",
        section: "tests",
        taskId: null,
        title: `Run physical test: ${draftTest.name}`,
        detail: "Record the test result, measurements, and conclusions.",
        priority: "normal",
      };
    } else if (workspace.measurements.length === 0) {
      nextAction = {
        kind: "measure",
        section: "measurements",
        taskId: null,
        title: "Record your first physical measurement",
        detail: "Measure the built system, then compare it with your simulation predictions.",
        priority: "normal",
      };
    } else if (workspace.tests.length === 0) {
      nextAction = {
        kind: "test",
        section: "tests",
        taskId: null,
        title: "Create a physical test",
        detail: "Define what you will test, then record the result against your hypothesis.",
        priority: "normal",
      };
    } else {
      nextAction = {
        kind: "review",
        section: "comparisons",
        taskId: null,
        title: "Compare measurements with simulation predictions",
        detail: "Review discrepancies or propose an improvement from test evidence.",
        priority: "normal",
      };
    }
  } else {
    nextAction = {
      kind: "task",
      section: "stages",
      taskId: null,
      title: "Check construction stages and prerequisites",
      detail: "No task is currently actionable. Review blockers, missing resources, and stage prerequisites.",
      priority: "high",
    };
  }

  return {
    projectId: project.id,
    projectTitle: project.title,
    discipline: project.discipline,
    currentStage: currentStage
      ? { stageId: currentStage.id, title: currentStage.title, order: currentStage.order, status: currentStage.status }
      : null,
    progress: {
      blueprintCompletionPercent: summary.blueprintCompletionPercent,
      constructionProgressPercent: summary.constructionProgressPercent,
      completedTasks: summary.completedTasks,
      totalTasks: summary.totalTasks,
      remainingTasks: summary.remainingTasks,
      blockedTasks: progress.blockedTasks,
      needsRevisionTasks: tasks.filter((task) => task.status === "needs-revision").length,
      readyTasks: progress.readyTasks,
      inProgressTasks: progress.inProgressTasks,
    },
    components: {
      required: summary.componentsRequired,
      acquired: summary.componentsAcquired,
      installed: summary.componentsInstalled,
      missingNames: missing.components.map((item) => item.name),
    },
    missingMaterials: missing.materials.map((item) => item.name),
    missingTools: missing.tools.map((item) => item.name),
    blockers: Array.from(new Set(blockers)).slice(0, 8),
    latestMeasurement,
    recentTests,
    nextAction,
    openIssues: workspace.issues.filter((issue) => issue.status === "open" || issue.status === "investigating"),
    progressSummary: summary,
  };
}

export function buildProjectReport(project: EngineeringProject, now?: string): ProjectReport {
  const timestamp = now ?? new Date().toISOString();
  const workspace = ensureBuildWorkspace(project, timestamp);
  const overview = getBuildOverview(project, timestamp);
  const summary = overview.progressSummary;
  const stages = deriveConstructionStages(project, workspace.inventory);
  const history = getBuildHistory(project, workspace);
  const subsystemName = new Map((project.blueprint?.subsystems ?? []).map((item) => [item.id, item.name]));
  const componentName = new Map((project.blueprint?.components ?? []).map((item) => [item.id, item.name]));

  const testSummaries: ReportTestSummary[] = workspace.tests.map((test) => ({
    id: test.id,
    name: test.name,
    iteration: test.iteration,
    status: test.status,
    statusLabel: physicalTestStatusLabel(test.status),
    objective: test.objective,
    hypothesis: test.hypothesis,
    expectedResults: test.expectedResults,
    actualResults: test.result?.actualResults ?? null,
    resultStatus: test.result?.status ?? null,
    conclusions: test.result?.conclusions ?? null,
    nextSteps: test.result?.nextSteps ?? null,
    recordedAt: test.result?.recordedAt ?? null,
    measurementIds: test.measurementIds,
  }));

  const measurementsReport: ReportActualMeasurement[] = workspace.measurements.map((measurement) => ({
    id: measurement.id,
    name: measurement.name,
    value: measurement.value,
    unit: measurement.unit,
    valueKind: measurement.valueKind,
    mode: measurement.mode,
    recordedAt: measurement.timestamp,
    subsystemName: measurement.subsystemId ? subsystemName.get(measurement.subsystemId) ?? null : null,
    componentName: measurement.componentId ? componentName.get(measurement.componentId) ?? null : null,
    method: measurement.method,
    instrument: measurement.instrument,
    conditions: measurement.conditions,
    uncertainty: measurement.uncertainty,
    notes: measurement.notes,
    isActualMeasurement: measurement.valueKind === "measured",
  }));

  const predictions: ReportExperimentPrediction[] = (project.experiments ?? []).map((experiment) => ({
    experimentId: experiment.id,
    experimentName: experiment.name,
    simulationId: experiment.simulationId,
    simulationName: experiment.simulationName,
    modelVersion: experiment.modelVersion,
    createdAt: experiment.createdAt,
    updatedAt: experiment.updatedAt,
    configSummary: experimentConfigSummary(experiment),
    outputs: (experiment.result?.outputs ?? []).map((output) => ({
      id: output.id,
      label: output.label,
      value: output.value,
      unit: output.unit,
    })),
    inputSources: Object.entries(experiment.configuration.parameters).map(([id, value]) => {
      const source = experiment.result?.parameterSources?.[id];
      return {
        id,
        label: id,
        value: Array.isArray(value) ? `${value.length} values` : String(value),
        sourceLabel: source ? `${source.label} (${source.source.replace(/-/g, " ")})` : null,
        sourceNote: source?.note ?? null,
        confidence: simulationParameterConfidence(source),
      };
    }),
    warnings: experiment.result?.warnings ?? [],
    assumptions: experiment.assumptions ?? experiment.result?.assumptions ?? [],
    limitations: experiment.limitations ?? experiment.result?.limitations ?? [],
    outdated: Boolean(experiment.invalidatedByChangeId),
    invalidationReason: experiment.invalidationReason ?? null,
  }));

  const componentRows: ReportComponentRow[] = workspace.inventory.components.map((item) => ({
    id: item.componentId,
    name: item.name,
    model: item.model,
    catalogComponentId: item.catalogComponentId,
    subsystemName: item.subsystemId ? subsystemName.get(item.subsystemId) ?? null : null,
    quantityRequired: item.quantityRequired,
    quantityAcquired: item.quantityAcquired,
    quantityInstalled: item.quantityInstalled,
    status: componentResourceStatus(item),
    compatibilityStatus: item.compatibilityStatus,
  }));

  const componentEvidence: ReportComponentEvidence[] = (project.blueprint?.components ?? []).map(
    (component) => {
      const catalog = getCatalogComponent(component.catalogComponentId);
      const confidence = componentEvidenceConfidence(component, catalog);
      const priceConfidence = componentPriceConfidence(component, catalog);
      const specRows = catalog ? buildSpecRows(catalog) : [];
      return {
        componentId: component.id,
        name: component.name,
        model: catalog?.model ?? null,
        quantity: component.quantity,
        catalogComponentId: component.catalogComponentId ?? null,
        catalogHref: catalog ? `/components/${catalog.id}` : null,
        confidence,
        catalogVerificationStatus: catalog?.verificationStatus ?? null,
        priceUsd: component.estimatedCost ?? catalog?.estimatedCostUsd ?? null,
        priceConfidence,
        priceBasis: catalog?.costNote ?? component.costBasis ?? null,
        specifications: specRows.map((row) => ({
          id: row.id,
          label: row.label,
          value: row.value,
          confidence: row.evidence,
          sourceLabel: row.sourceLabel,
          sourceUrl: row.sourceUrl,
        })),
        sources: (catalog?.sources ?? []).map((source) => ({
          id: source.id,
          title: source.title,
          publisher: source.publisher,
          url: source.url,
          type: source.type,
          accessedAt: source.accessedAt ?? null,
        })),
        note: catalog
          ? catalog.verificationNotes[0] ??
            (catalog.sources.length > 0 && catalog.sources[0]
              ? `Source: ${formatSourceLine(catalog.sources[0])}`
              : "No source is recorded for this catalog part. Treat its specifications as unknown.")
          : "No linked catalog or recorded source. Specifications and purpose come from AI-generated blueprint data and remain unverified until checked.",
      };
    },
  );

  const componentCounts: Record<EvidenceConfidence, number> = {
    verified: 0,
    estimated: 0,
    assumed: 0,
    unknown: 0,
  };
  for (const item of componentEvidence) componentCounts[item.confidence] += 1;
  const linkedComponentCount = componentEvidence.filter((item) => item.catalogComponentId).length;
  const sourcedPriceCount = componentEvidence.filter((item) => item.priceConfidence === "verified").length;
  const unpricedComponentCount = componentEvidence.filter((item) => item.priceUsd == null).length;
  const unlinkedComponentCount = componentEvidence.length - linkedComponentCount;
  const compatibilityResults = project.compatibility?.results ?? [];
  const compatibilitySupported = compatibilityResults.filter(
    (result) => result.evidenceStatus === "verified" || result.evidenceStatus === "partially-verified",
  ).length;
  const compatibilityConfidence: EvidenceConfidence =
    compatibilityResults.length === 0
      ? "unknown"
      : compatibilitySupported === compatibilityResults.length
        ? "verified"
        : compatibilitySupported > 0
          ? "estimated"
          : "unknown";
  const simulationInputCounts: Record<EvidenceConfidence, number> = {
    verified: 0,
    estimated: 0,
    assumed: 0,
    unknown: 0,
  };
  for (const experiment of project.experiments ?? []) {
    const sources = experiment.result?.parameterSources ?? {};
    const parameterIds = Object.keys(sources);
    for (const parameterId of parameterIds) {
      simulationInputCounts[simulationParameterConfidence(sources[parameterId])] += 1;
    }
  }
  const simulationInputTotal = Object.values(simulationInputCounts).reduce((sum, count) => sum + count, 0);
  const measuredCount = workspace.measurements.filter((item) => item.valueKind === "measured").length;

  const unresolvedIssues: string[] = [];
  for (const issue of workspace.issues) {
    if (issue.status === "open" || issue.status === "investigating") {
      unresolvedIssues.push(`Issue (${issue.severity}, ${issue.status}): ${issue.title}`);
    }
  }
  for (const test of workspace.tests) {
    if (test.result && test.result.status !== "passed") {
      unresolvedIssues.push(`Test ${test.result.status === "failed" ? "failed" : "needs investigation"}: ${test.name} (iteration ${test.iteration})`);
    }
  }
  for (const proposal of workspace.proposals) {
    if (proposal.status === "proposed") unresolvedIssues.push(`Design improvement awaiting decision: ${proposal.title}`);
  }
  for (const task of project.buildBlueprint?.tasks ?? []) {
    if (task.status === "needs-revision") unresolvedIssues.push(`Task needs revision: ${task.title}`);
    if (task.status === "blocked") unresolvedIssues.push(`Task blocked: ${task.title}`);
  }
  for (const item of allMissingResources(project, workspace.inventory).components) {
    unresolvedIssues.push(`Missing component: ${item.name} (${item.quantityAcquired}/${item.quantityRequired})`);
  }

  const estimates: ReportEstimateNote[] = [];
  for (const measurement of workspace.measurements) {
    if (measurement.valueKind !== "measured") {
      estimates.push({
        label: `${measurement.name} (${measurement.valueKind}${measurement.mode !== "unspecified" ? `, ${measurement.mode}` : ""})`,
        value: `${formatMeasurementValue(measurement.value, measurement.unit)} — not a direct physical measurement.`,
      });
    }
  }
  for (const component of project.blueprint?.components ?? []) {
    if (component.verificationStatus !== "verified") {
      estimates.push({
        label: `Component specification: ${component.name}`,
        value: `Verification status is "${component.verificationStatus}". Confirm specifications from manufacturer documentation.`,
      });
    }
  }
  if (project.feasibility) {
    estimates.push({
      label: "Feasibility analysis",
      value: `${project.feasibility.overallAssessment.summary} — planning estimate, not physical validation.`,
    });
  }

  const hasAnyEvidence = workspace.tests.length > 0 || workspace.measurements.length > 0;
  const failedOrUnresolvedTests = workspace.tests.filter((test) => test.result && test.result.status !== "passed");
  const passedTests = workspace.tests.filter((test) => test.result?.status === "passed");
  let finalOutcomeStatus: ProjectReport["summary"]["finalOutcomeStatus"];
  let finalOutcomeStatement: string;
  if (!hasAnyEvidence) {
    finalOutcomeStatus = "not-yet-verified";
    finalOutcomeStatement =
      "No physical test results or measurements have been recorded yet. This report contains plans and predictions only; project success is not verified.";
  } else if (failedOrUnresolvedTests.length > 0) {
    finalOutcomeStatus = "tests-failed-or-needs-investigation";
    finalOutcomeStatement = `Verification is incomplete: ${failedOrUnresolvedTests.length} test${failedOrUnresolvedTests.length === 1 ? "" : "s"} failed or need investigation. Do not describe the project as fully successful until those results are resolved.`;
  } else if (
    passedTests.length > 0 &&
    overview.progress.blockedTasks === 0 &&
    summary.openIssues === 0 &&
    (project.buildBlueprint?.tasks.length ?? 0) > 0 &&
    overview.progress.completedTasks >= overview.progress.totalTasks
  ) {
    finalOutcomeStatus = "verified-by-student-tests";
    finalOutcomeStatement = `All ${passedTests.length} recorded physical test${passedTests.length === 1 ? "" : "s"} passed and all construction tasks are complete, as recorded by the student. This is a student-recorded result, not an independent engineering certification.`;
  } else {
    finalOutcomeStatus = "in-progress";
    finalOutcomeStatement = `${passedTests.length} recorded test${passedTests.length === 1 ? "" : "s"} passed, but construction or unresolved issues remain. The project outcome is still in progress.`;
  }

  const feasibility = project.feasibility
    ? {
        status: project.feasibility.overallAssessment.status,
        summary: project.feasibility.overallAssessment.summary,
        totalEstimatedCost: project.feasibility.budgetAssessment.knownEstimatedCost,
        budget: project.budget,
        budgetStatus: project.feasibility.budgetAssessment.status,
      }
    : null;

  const experiments = project.experiments ?? [];
  const evidenceItems: ReportEvidenceItem[] = [
    {
      id: "cost",
      area: "Cost and budget",
      claim: `${componentEvidence.length} component(s): ${sourcedPriceCount} use sourced catalog reference prices, ${Math.max(0, componentEvidence.length - sourcedPriceCount - unpricedComponentCount)} rely on AI estimates, ${unpricedComponentCount} have no price.`,
      confidence: "estimated",
      basis:
        "Known total = unit price x quantity. Sourced catalog prices are reference prices, not live supplier quotes; unpriced components stay Unknown and are excluded.",
    },
    {
      id: "specifications",
      area: "Component specifications",
      claim: `${linkedComponentCount} of ${componentEvidence.length} component(s) link to structured catalog data with recorded sources; ${unlinkedComponentCount} are unlinked AI blueprint entries.`,
      confidence:
        componentEvidence.length === 0
          ? "unknown"
          : componentCounts.verified === componentEvidence.length
            ? "verified"
            : componentCounts.verified > 0
              ? "estimated"
              : "unknown",
      basis:
        "Sourced catalog fields are Verified where a source is recorded. Unlinked or unsourced fields are Unknown and are never presented as verified facts.",
    },
    {
      id: "compatibility",
      area: "Compatibility checks",
      claim: project.compatibility
        ? `${project.compatibility.summary.total} deterministic check(s): ${project.compatibility.summary.compatible} compatible, ${project.compatibility.summary.conditional} conditional, ${project.compatibility.summary.incompatible} incompatible, ${project.compatibility.summary.unknown} unknown.`
        : "No compatibility report is saved.",
      confidence: compatibilityConfidence,
      basis:
        "Deterministic rules applied to linked catalog specifications. Missing or unverified specifications are never treated as compatible.",
    },
    {
      id: "feasibility",
      area: "Feasibility analysis",
      claim: project.feasibility
        ? `Overall: ${project.feasibility.overallAssessment.status}. ${project.feasibility.overallAssessment.summary}`
        : "No feasibility report is saved.",
      confidence: project.feasibility ? "estimated" : "unknown",
      basis:
        "Planning calculation from saved project data and student-provided constraints. Not a physical validation, supplier quote, or professional safety review.",
    },
    {
      id: "simulations",
      area: "Simulation predictions",
      claim: experiments.length > 0
        ? `${experiments.length} saved simulation experiment(s). Predictions are model outputs, not physical measurements.`
        : "No saved simulation predictions.",
      confidence: experiments.length > 0 ? "estimated" : "unknown",
      basis:
        "Deterministic model calculations using recorded inputs and listed assumptions. A prediction is not experimentally validated unless recorded physical tests support it.",
    },
    {
      id: "simulation-inputs",
      area: "Simulation inputs",
      claim: simulationInputTotal > 0
        ? `${simulationInputTotal} saved input parameter value(s): ${simulationInputCounts.verified} Verified, ${simulationInputCounts.estimated} Estimated, ${simulationInputCounts.assumed} Assumed, ${simulationInputCounts.unknown} Unknown.`
        : "No saved simulation input sources are recorded.",
      confidence:
        simulationInputTotal === 0
          ? "unknown"
          : simulationInputCounts.assumed === simulationInputTotal
            ? "assumed"
            : simulationInputCounts.unknown === simulationInputTotal
              ? "unknown"
              : simulationInputCounts.estimated + simulationInputCounts.assumed + simulationInputCounts.unknown > 0
                ? "estimated"
                : "verified",
      basis:
        "Source labels preserved from each saved experiment: catalog-derived values, project data, student-entered values, saved predictions, and model/illustrative defaults.",
    },
    {
      id: "measurements",
      area: "Physical measurements",
      claim: `${measuredCount} direct physical measurement(s) recorded (type 'measured') out of ${workspace.measurements.length} measurement record(s).`,
      confidence: measuredCount > 0 ? "verified" : "unknown",
      basis:
        "Only records with valueKind 'measured' are direct readings. Calculated or estimated records are flagged and are not treated as physical evidence.",
    },
    {
      id: "tests",
      area: "Physical tests",
      claim: workspace.tests.length > 0
        ? `${passedTests.length} passed, ${failedOrUnresolvedTests.length} failed or needing investigation, of ${workspace.tests.length} recorded test(s).`
        : "No physical tests are recorded.",
      confidence: workspace.tests.length > 0 ? (passedTests.length > 0 ? "verified" : "unknown") : "unknown",
      basis:
        "Student-recorded physical test results. They describe what was observed, not independent engineering certification.",
    },
  ];

  const limitations: string[] = [];
  if (!hasAnyEvidence) {
    limitations.push(
      "No physical measurements or tests are recorded. Designs and simulation predictions remain unverified experimentally.",
    );
  }
  if (experiments.length > 0 && !hasAnyEvidence) {
    limitations.push(
      "No recorded physical test supports any saved simulation prediction; no simulation is claimed as experimentally validated.",
    );
  }
  if (unlinkedComponentCount > 0) {
    limitations.push(
      `${unlinkedComponentCount} component(s) are not linked to sourced catalog data; their specifications and costs are AI estimates or unknown until verified.`,
    );
  }
  if (unpricedComponentCount > 0) {
    limitations.push(
      `${unpricedComponentCount} component(s) have no recorded price. Budget totals exclude them and the true cost is unknown.`,
    );
  }
  if (project.compatibility && project.compatibility.summary.unknown > 0) {
    limitations.push(
      `${project.compatibility.summary.unknown} compatibility check(s) remain unknown because specifications are missing, unverified, or unmatched.`,
    );
  }
  if (workspace.measurements.some((item) => item.valueKind !== "measured")) {
    limitations.push(
      "Some measurement records are calculated or estimated, not direct physical readings; they are excluded from claims of experimental validation.",
    );
  }
  if (experiments.length > 0) {
    limitations.push(
      "Simulation results depend on simplified model assumptions and input estimates listed in Section 4; real hardware can differ.",
    );
  }
  limitations.push(
    "Feasibility analysis is an educational planning estimate, not a professional engineering or safety review.",
  );

  return {
    generatedAt: timestamp,
    mode: "student-record",
    disclaimer:
      "This report is generated from the student's own FORGE records. Simulations and AI guidance are educational models. FORGE does not certify safety, legality, or real-world engineering validation.",
    project: {
      title: project.title,
      discipline: project.discipline,
      objective: project.objective,
      originalIdea: project.originalIdea,
      desiredOutcome: project.desiredOutcome,
      experienceLevel: project.experienceLevel,
      status: project.status,
      createdAt: project.createdAt,
      updatedAt: project.updatedAt,
    },
    summary: {
      finalOutcomeStatus,
      finalOutcomeStatement,
      testsTotal: workspace.tests.length,
      testsPassed: passedTests.length,
      testsFailedOrUnresolved: failedOrUnresolvedTests.length,
      openIssues: summary.openIssues,
      unresolvedItems: unresolvedIssues,
      progress: summary,
    },
    requirements: project.engineeringAnalysis
      ? {
          problemStatement: project.engineeringAnalysis.requirements.problemStatement,
          objective: project.engineeringAnalysis.requirements.objective,
          expectedCapabilities: [...project.engineeringAnalysis.requirements.expectedCapabilities],
          performanceRequirements: [...project.engineeringAnalysis.requirements.performanceRequirements],
          knownConstraints: [...project.engineeringAnalysis.requirements.knownConstraints],
          technicalUncertainties: [...project.engineeringAnalysis.requirements.technicalUncertainties],
          items: [...project.engineeringAnalysis.requirements.items],
          assumptions: [...project.engineeringAnalysis.assumptions],
          missingInformation: [...project.engineeringAnalysis.missingInformation],
        }
      : null,
    architecture: {
      systemOverview: project.blueprint?.systemOverview ?? null,
      subsystems: (project.blueprint?.subsystems ?? []).map((subsystem) => ({
        id: subsystem.id,
        name: subsystem.name,
        function: subsystem.function,
        componentIds: [...(subsystem.componentIds ?? [])],
        completionCriteria: [...(subsystem.completionCriteria ?? [])],
      })),
      components: (project.blueprint?.components ?? []).map((component) => ({
        id: component.id,
        name: component.name,
        category: component.category,
        quantity: component.quantity,
        purpose: component.purpose,
        subsystemName: component.subsystemId ? subsystemName.get(component.subsystemId) ?? null : null,
        estimatedCost: component.estimatedCost,
        verificationStatus: component.verificationStatus,
      })),
    },
    componentEvidence,
    evidenceSummary: { items: evidenceItems, componentCounts },
    feasibility,
    inventory: componentRows,
    constructionStages: stages,
    buildLogs: [...workspace.buildLog].sort((a, b) => Date.parse(b.occurredAt) - Date.parse(a.occurredAt)),
    measurements: measurementsReport,
    physicalTests: testSummaries,
    predictions,
    comparisons: [...workspace.comparisons],
    issues: [...workspace.issues],
    troubleshootingAttempts: workspace.issues.flatMap((issue) =>
      issue.attempts.map((attempt) => ({ issueTitle: issue.title, ...attempt })),
    ),
    revisions: [...workspace.revisions],
    projectChanges: [...(project.projectChanges ?? [])],
    proposals: [...workspace.proposals],
    unresolvedIssues: Array.from(new Set(unresolvedIssues)),
    estimates,
    limitations,
    history,
  };
}

export function projectChangeDisplayList(project: EngineeringProject): ProjectChange[] {
  return [...(project.projectChanges ?? [])].sort(
    (a, b) => Date.parse(b.approval.approvedAt) - Date.parse(a.approval.approvedAt),
  );
}

export function taskStatusDisplay(status: BuildTaskStatus): string {
  return TASK_STATUS_LABELS[status];
}
