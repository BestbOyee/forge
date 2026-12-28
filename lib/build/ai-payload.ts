/**
 * Build authoritative, bounded context for the Phase 6 Build Workspace AI
 * assistant. All numbers, comparisons, and statuses in this payload come from
 * deterministic records; the AI only explains and suggests.
 */

import type { EngineeringProject } from "@/types/project";
import type {
  BuildAssistantComponentContext,
  BuildAssistantContext,
  BuildAssistantKind,
  BuildAssistantMeasurementContext,
} from "@/types/ai";
import type {
  EngineeringIssue,
  MeasurementRecord,
  PhysicalTest,
  SimulationComparison,
} from "@/types/build";
import { ensureBuildWorkspace } from "./workspace";
import { constructionInstructionView, deriveConstructionStages } from "./stages";
import { getBuildOverview } from "./report";
import { formatMeasurementValue } from "./units";

export interface BuildAssistantPayloadOptions {
  kind: BuildAssistantKind;
  question?: string | null;
  taskId?: string | null;
  issueId?: string | null;
  comparisonId?: string | null;
  testId?: string | null;
}

function measurementContext(record: MeasurementRecord): BuildAssistantMeasurementContext {
  return {
    id: record.id,
    name: record.name,
    value: record.value,
    unit: record.unit,
    kind: record.kind,
    mode: record.mode,
    conditions: record.conditions,
    method: record.method,
    instrument: record.instrument,
    valueKind: record.valueKind,
    timestamp: record.timestamp,
  };
}

function componentRole(component: { category: string }): string {
  return component.category.replace(/-/g, " ");
}

export function buildBuildAssistantContext(
  project: EngineeringProject,
  options: BuildAssistantPayloadOptions,
): BuildAssistantContext {
  const workspace = ensureBuildWorkspace(project);
  const overview = getBuildOverview(project);
  const stages = deriveConstructionStages(project, workspace.inventory);
  const blueprint = project.buildBlueprint;
  const subsystems = project.blueprint?.subsystems ?? [];
  const components = project.blueprint?.components ?? [];
  const task = options.taskId ? blueprint?.tasks.find((item) => item.id === options.taskId) ?? null : null;
  const instruction = task ? constructionInstructionView(project, task.id) : null;
  const issue = options.issueId ? workspace.issues.find((item) => item.id === options.issueId) ?? null : null;
  const comparison = options.comparisonId
    ? workspace.comparisons.find((item) => item.id === options.comparisonId) ?? null
    : null;
  const test = options.testId ? workspace.tests.find((item) => item.id === options.testId) ?? null : null;

  const subsystemName = new Map(subsystems.map((item) => [item.id, item.name]));
  const componentName = new Map(components.map((item) => [item.id, item.name]));

  const componentContexts: BuildAssistantComponentContext[] = components.slice(0, 40).map((component) => {
    const inventory = workspace.inventory.components.find((item) => item.componentId === component.id);
    const instructionComponent = instruction?.components.find((item) => item.id === component.id);
    return {
      name: component.name,
      catalogComponentId: component.catalogComponentId ?? null,
      category: component.category,
      verificationStatus: component.verificationStatus,
      subsystemName: component.subsystemId ? subsystemName.get(component.subsystemId) ?? null : null,
      role: componentRole(component),
      purpose: component.purpose,
      specificationNotes: instructionComponent?.specificationNotes ?? component.specifications.slice(0, 6),
      compatibilitySummary: instructionComponent?.compatibilitySummary ?? inventory?.compatibilityStatus ?? null,
      missingInformation: instructionComponent?.missingInformation ?? [],
    };
  });

  const readyTasks = (blueprint?.tasks ?? []).filter((item) => item.status === "ready");
  const blockedTasks = (blueprint?.tasks ?? []).filter((item) => item.status === "blocked");
  const completedTasks = (blueprint?.tasks ?? []).filter((item) => item.status === "completed");

  const recentMeasurements = [...workspace.measurements]
    .sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp))
    .slice(0, 12);

  const comparisonContext = comparison ? buildComparisonContext(comparison, workspace.measurements) : null;
  const testContext = test ? buildTestContext(test, workspace.measurements) : null;
  const issueContext = issue ? buildIssueContext(issue, workspace.measurements, componentName, subsystemName) : null;

  const report = project.compatibility ?? null;
  const compatibilityContext = report
    ? {
        status:
          report.summary.incompatible > 0
            ? "incompatible"
            : report.summary.conditional > 0
              ? "compatible-with-conditions"
              : report.summary.unknown > 0
                ? "unknown"
                : "compatible",
        summaryText: `${report.summary.compatible} compatible, ${report.summary.conditional} compatible with conditions, ${report.summary.incompatible} incompatible, ${report.summary.unknown} unknown across ${report.summary.total} checks.`,
        issues: report.results
          .filter((item) => item.status !== "compatible")
          .slice(0, 12)
          .map((item) => ({
            title: item.title,
            status: item.status,
            summary: item.summary,
            nextSteps: item.nextSteps.slice(0, 10),
          })),
      }
    : null;

  const recentSimulations = (project.experiments ?? [])
    .slice()
    .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))
    .slice(0, 4)
    .map((experiment) => ({
      experimentName: experiment.name,
      simulationName: experiment.simulationName,
      modelVersion: experiment.modelVersion,
      outputs: experiment.result.outputs.map((output) => ({
        label: output.label,
        value: output.value == null ? "not available" : String(output.value),
        unit: output.unit,
      })),
      assumptions: [...experiment.assumptions.slice(0, 8)],
      limitations: [...experiment.limitations.slice(0, 8)],
    }));

  const safetyNotes = [
    ...(project.blueprint?.safetyNotes ?? []),
    ...stages.flatMap((stage) => stage.safetyConsiderations),
  ];
  const uniqueSafetyNotes = Array.from(new Set(safetyNotes)).slice(0, 10);

  return {
    kind: options.kind,
    question: options.question?.trim() ? options.question.trim().slice(0, 1000) : null,
    project: {
      title: project.title,
      discipline: project.discipline,
      experienceLevel: project.experienceLevel,
      objective: project.objective,
      safetyStatus: project.blueprint?.safetyStatus ?? "standard",
      safetyNotes: uniqueSafetyNotes,
      subsystems: subsystems.slice(0, 20).map((subsystem) => ({
        name: subsystem.name,
        function: subsystem.function,
        componentNames: (subsystem.componentIds ?? [])
          .map((id) => componentName.get(id))
          .filter((name): name is string => Boolean(name)),
        dependencies: subsystem.dependencies
          .map((id) => subsystemName.get(id))
          .filter((name): name is string => Boolean(name)),
      })),
      components: componentContexts,
      compatibility: compatibilityContext,
      feasibility: project.feasibility
        ? {
            overallStatus: project.feasibility.overallAssessment.status,
            summary: project.feasibility.overallAssessment.summary,
          }
        : null,
      currentStage: overview.currentStage
        ? {
            title: overview.currentStage.title,
            status: overview.currentStage.status,
            completedTasks: stages.find((stage) => stage.id === overview.currentStage?.stageId)?.completedTasks ?? 0,
            totalTasks: stages.find((stage) => stage.id === overview.currentStage?.stageId)?.totalTasks ?? 0,
          }
        : null,
      completedTaskTitles: completedTasks.slice(0, 60).map((item) => item.title),
      readyTaskTitles: readyTasks.slice(0, 30).map((item) => item.title),
      blockedTaskTitles: blockedTasks.slice(0, 30).map((item) => item.title),
      openIssues: workspace.issues
        .filter((item) => item.status === "open" || item.status === "investigating")
        .slice(0, 20)
        .map((item) => ({ title: item.title, severity: item.severity, status: item.status })),
      recentMeasurements: recentMeasurements.map(measurementContext),
      recentSimulationResults: recentSimulations,
      recentTests: workspace.tests
        .slice()
        .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))
        .slice(0, 4)
        .map((item) => ({
          name: item.name,
          status: item.status,
          resultStatus: item.result?.status ?? null,
          conclusions: item.result?.conclusions ?? "",
        })),
      recentBuildLogs: workspace.buildLog
        .slice()
        .sort((a, b) => Date.parse(b.occurredAt) - Date.parse(a.occurredAt))
        .slice(0, 4)
        .map((entry) => ({
          workPerformed: entry.workPerformed,
          observations: entry.observations,
          occurredAt: entry.occurredAt,
        })),
    },
    task:
      task && instruction
        ? {
            id: task.id,
            title: task.title,
            purpose: task.purpose,
            subsystemName: instruction.subsystemName,
            requiredComponentNames: instruction.components.map((item) => item.name),
            prerequisiteTitles: instruction.prerequisites.map((item) => item.title),
            instructions: instruction.procedure.slice(0, 30),
            expectedResult: instruction.expectedResult,
            completionCriteria: task.completionCriteria.slice(0, 20),
            verification: {
              procedure: instruction.verification.procedure.slice(0, 20),
              expectedObservation: instruction.verification.expectedObservation,
              failureConditions: instruction.verification.failureConditions.slice(0, 20),
              troubleshooting: instruction.verification.troubleshooting.slice(0, 20),
            },
            commonProblems: instruction.commonMistakes.slice(0, 20),
            safetyConsiderations: instruction.safetyPrecautions.slice(0, 20),
            documentationBasis: instruction.documentationBasis,
            missingInformation: instruction.missingInformation.slice(0, 20),
          }
        : null,
    issue: issueContext,
    comparison: comparisonContext,
    test: testContext,
  };
}

function buildIssueContext(
  issue: EngineeringIssue,
  measurements: MeasurementRecord[],
  componentName: Map<string, string>,
  subsystemName: Map<string, string>,
): NonNullable<BuildAssistantContext["issue"]> {
  const related = issue.measurementIds
    .map((id) => measurements.find((item) => item.id === id))
    .filter((item): item is MeasurementRecord => item != null);
  return {
    id: issue.id,
    title: issue.title,
    description: issue.description,
    severity: issue.severity,
    status: issue.status,
    taskTitle: null,
    componentName: issue.componentId ? componentName.get(issue.componentId) ?? null : null,
    subsystemName: issue.subsystemId ? subsystemName.get(issue.subsystemId) ?? null : null,
    evidence: issue.evidence,
    possibleCauses: [...issue.possibleCauses],
    attempts: issue.attempts.map((attempt) => ({ text: attempt.text, outcome: attempt.outcome })),
    relatedMeasurements: related.slice(0, 12).map(measurementContext),
  };
}

function buildComparisonContext(
  comparison: SimulationComparison,
  measurements: MeasurementRecord[],
): NonNullable<BuildAssistantContext["comparison"]> {
  const related = comparison.measurementIds
    .map((id) => measurements.find((item) => item.id === id))
    .filter((item): item is MeasurementRecord => item != null);
  const snapshot = comparison.experiments[0] ?? null;
  return {
    simulationName: snapshot?.simulationName ?? comparison.experiments.map((item) => item.simulationName).join(", "),
    conditionsEquivalent: comparison.conditionsEquivalent,
    conditionNotes: comparison.conditionNotes,
    measurements: related.slice(0, 20).map(measurementContext),
    entries: comparison.comparisons.flatMap((experiment) =>
      experiment.entries.map((entry) => ({
        experimentName: experiment.experimentName,
        measurementName: entry.measurementName,
        measuredValue: entry.measuredValue,
        measuredUnit: entry.measuredUnit,
        measurementMode: entry.measurementMode,
        predictedValue: entry.predictedValue,
        predictedUnit: entry.predictedUnit,
        predictedConvertedToMeasurementUnit: entry.predictedConvertedToMeasurementUnit,
        difference: entry.difference,
        differenceUnit: entry.differenceUnit,
        percentDifference: entry.percentDifference,
        comparable: entry.comparable,
        status: entry.status,
        notes: entry.notes.slice(0, 10),
      })),
    ).slice(0, 40),
    assumptions: comparison.assumptions.slice(0, 20),
    limitations: comparison.limitations.slice(0, 20),
    possibleDiscrepancySources: comparison.possibleDiscrepancySources.slice(0, 15),
    cautionNotes: comparison.cautionNotes.slice(0, 15),
  };
}

function buildTestContext(
  test: PhysicalTest,
  measurements: MeasurementRecord[],
): NonNullable<BuildAssistantContext["test"]> {
  const related = test.measurementIds
    .map((id) => measurements.find((item) => item.id === id))
    .filter((item): item is MeasurementRecord => item != null);
  return {
    id: test.id,
    name: test.name,
    objective: test.objective,
    hypothesis: test.hypothesis,
    subsystemName: test.subsystemName,
    procedure: test.procedure.slice(0, 25),
    conditions: test.conditions,
    independentVariables: test.independentVariables.slice(0, 20),
    dependentVariables: test.dependentVariables.slice(0, 20),
    controlledVariables: test.controlledVariables.slice(0, 20),
    expectedResults: test.expectedResults,
    actualResults: test.result?.actualResults ?? "",
    resultStatus: test.result?.status ?? null,
    conclusions: test.result?.conclusions ?? "",
    nextSteps: test.result?.nextSteps ?? "",
    measurements: related.slice(0, 20).map(measurementContext),
  };
}

/** Small helper used by the UI for latest measurement formatting. */
export function formatLatestMeasurement(record: MeasurementRecord | null): string {
  if (!record) return "None recorded yet";
  return `${formatMeasurementValue(record.value, record.unit)} — ${record.name}`;
}
