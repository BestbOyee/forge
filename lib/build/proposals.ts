/**
 * Phase 6 resource substitutions and design-improvement proposals.
 *
 * Alternatives are deterministic catalog lookups with preview impact. Nothing
 * changes in the project until the student approves; approved changes reuse the
 * Phase 4 Adaptive Engineering change-impact and blueprint workflow.
 */

import type { EngineeringProject } from "@/types/project";
import type {
  DesignImprovementProposal,
  ImprovementEvidence,
  ProjectRevision,
  ResourceSubstitutionOption,
  ResourceSubstitutionReport,
} from "@/types/build";
import type { ProposedChange } from "@/types/blueprint";
import type { TestResultStatus } from "@/types/build";
import type { ApplyProjectChangeResult, ProjectChangePreview } from "@/lib/blueprint/workflow";
import {
  applyApprovedProjectChange,
  previewProjectChange,
} from "@/lib/blueprint/workflow";
import { CATALOG_COMPONENTS, getCatalogComponent } from "@/lib/catalog/data";
import { createId } from "@/lib/utils/id";
import { appendBuildHistory, ensureBuildWorkspace, saveBuildWorkspace } from "./workspace";
import { affectedByResource } from "./resources";
import { formatMeasurementValue } from "./units";
import { cleanText, makeBuildHistoryEvent, splitList, splitLines, uniqueStrings } from "./shared";

function proposedChangeSimulationIds(project: EngineeringProject, change: ProposedChange | null): string[] {
  if (!change) return [];
  const categories = new Set<string>();
  if (change.kind === "replace-component") {
    const oldComponent = project.blueprint?.components.find((component) => component.id === change.componentId);
    if (oldComponent) categories.add(oldComponent.category);
    const next = getCatalogComponent(change.catalogComponentId);
    if (next) categories.add(next.category);
  } else if (change.kind === "add-component") {
    const next = getCatalogComponent(change.catalogComponentId);
    if (next) categories.add(next.category);
  } else if (change.kind === "remove-component") {
    const oldComponent = project.blueprint?.components.find((component) => component.id === change.componentId);
    if (oldComponent) categories.add(oldComponent.category);
  } else {
    return [];
  }
  const ids = new Set<string>();
  const motion = new Set(["dc-motor", "servo-motor", "motor-driver"]);
  const power = new Set(["battery", "power-supply", "charging-module", "voltage-regulator"]);
  const mechanical = new Set(["wheel", "shaft", "bearing", "frame"]);
  const electronics = new Set(["development-board", "connector", "resistor", "capacitor", "transistor"]);
  for (const category of categories) {
    if (motion.has(category)) {
      ids.add("dc-motor");
      ids.add("battery-life");
      ids.add("rover-movement");
    }
    if (power.has(category)) {
      ids.add("battery-life");
      ids.add("dc-motor");
      ids.add("dc-circuit");
    }
    if (mechanical.has(category) || category.endsWith("-sensor") || category === "sensor") {
      ids.add("rover-movement");
    }
    if (electronics.has(category)) {
      ids.add("dc-circuit");
    }
  }
  return Array.from(ids);
}

/** Map a project's broad component category to granular catalog categories. */
function catalogCategoriesForProjectCategory(category: string): string[] {
  switch (category) {
    case "electronics":
      return ["development-board", "connector", "resistor", "capacitor", "transistor", "voltage-regulator", "motor-driver", "charging-module", "power-supply"];
    case "sensors":
      return ["sensor", "air-quality-sensor", "temperature-sensor", "humidity-sensor", "pressure-sensor", "flow-sensor", "water-quality-sensor"];
    case "actuators":
      return ["dc-motor", "servo-motor", "motor-driver"];
    case "power":
      return ["battery", "power-supply", "charging-module", "voltage-regulator"];
    case "mechanical":
      return ["wheel", "shaft", "bearing", "frame"];
    case "structural":
      return ["frame", "structural-material", "fastener"];
    case "materials":
      return ["structural-material"];
    default:
      return [];
  }
}

export function suggestComponentSubstitutions(
  project: EngineeringProject,
  componentId: string,
): ResourceSubstitutionReport {
  const component = project.blueprint?.components.find((item) => item.id === componentId);
  if (!component) throw new Error("That project component was not found.");
  const affected = affectedByResource(project, { kind: "component", componentId });
  const currentCatalog = getCatalogComponent(component.catalogComponentId);
  const targetCategories = currentCatalog
    ? [currentCatalog.category]
    : catalogCategoriesForProjectCategory(component.category);
  const candidates = CATALOG_COMPONENTS.filter(
    (catalog) =>
      targetCategories.includes(catalog.category) &&
      catalog.id !== component.catalogComponentId,
  ).slice(0, 12);
  const options: ResourceSubstitutionOption[] = [];
  for (const candidate of candidates) {
    const proposedChange: ProposedChange = {
      kind: "replace-component",
      componentId,
      catalogComponentId: candidate.id,
    };
    let preview: ProjectChangePreview;
    try {
      preview = previewProjectChange(project, proposedChange, new Date().toISOString());
    } catch {
      continue;
    }
    const currentCost = currentCatalog?.estimatedCostUsd ?? component.estimatedCost ?? null;
    const nextCost = candidate.estimatedCostUsd ?? null;
    const estimatedCostDeltaUsd =
      currentCost != null && nextCost != null ? Math.round((nextCost - currentCost) * 100) / 100 : null;
    const tradeoffs: string[] = [];
    if (preview.report.compatibilityChange) {
      tradeoffs.push(`Compatibility: ${preview.report.compatibilityChange.summary}`);
    }
    if (preview.report.feasibilityChange) {
      tradeoffs.push(`Feasibility: ${preview.report.feasibilityChange.summary}`);
    }
    if (preview.report.resourceChanges.length > 0) {
      tradeoffs.push(...preview.report.resourceChanges.slice(0, 3));
    }
    if (candidate.verificationStatus !== "verified") {
      tradeoffs.push(`Catalog verification status: ${candidate.verificationStatus}. Verify specifications before buying.`);
    }
    if (tradeoffs.length === 0) {
      tradeoffs.push("Review the change-impact report before approval.");
    }
    options.push({
      kind: "component",
      title: `Replace ${component.name} with ${candidate.name}`,
      summary: candidate.description || candidate.primaryFunction,
      proposedChange,
      catalogComponentId: candidate.id,
      compatibilitySummary: preview.report.compatibilityChange?.summary ?? null,
      feasibilitySummary: preview.report.feasibilityChange?.summary ?? null,
      estimatedCostDeltaUsd,
      affectedTaskTitles: preview.report.affected.tasks.map((task) => task.title),
      tradeoffs,
    });
  }
  options.sort((a, b) => {
    const aUnknown = a.proposedChange.kind === "replace-component" && !a.catalogComponentId ? 1 : 0;
    const bUnknown = b.proposedChange.kind === "replace-component" && !b.catalogComponentId ? 1 : 0;
    if (aUnknown !== bUnknown) return aUnknown - bUnknown;
    return (a.estimatedCostDeltaUsd ?? 0) - (b.estimatedCostDeltaUsd ?? 0);
  });
  return {
    resourceKind: "component",
    resourceName: component.name,
    affectedTaskIds: affected.taskIds,
    affectedTaskTitles: affected.taskTitles,
    affectedSubsystemIds: affected.subsystemIds,
    affectedSubsystemNames: affected.subsystemNames,
    options,
    note:
      options.length > 0
        ? "Alternatives come from the local component catalog with the same category. Each option was recalculated with the deterministic compatibility and feasibility engines. No substitution is automatic."
        : "No other catalog component with the same category is available. Search the catalog for a different design approach before approving a change.",
  };
}

export function buildMaterialSubstitutionOption(
  project: EngineeringProject,
  materialId: string,
  substituteName: string,
): ResourceSubstitutionOption {
  const workspace = ensureBuildWorkspace(project);
  const material = workspace.inventory.materials.find((item) => item.id === materialId);
  if (!material) throw new Error("That material is not in the build inventory.");
  const replacement = cleanText(substituteName, 120);
  if (replacement.length < 2) throw new Error("Enter the name of the substitute material.");
  const proposedChange: ProposedChange = {
    kind: "materials",
    availableMaterials: uniqueStrings([
      ...project.availableMaterials.filter((item) => item.toLowerCase() !== material.name.toLowerCase()),
      replacement,
    ]),
  };
  const preview = previewProjectChange(project, proposedChange, new Date().toISOString());
  const affected = affectedByResource(project, { kind: "material", name: material.name });
  return {
    kind: "material",
    title: `Use ${replacement} instead of ${material.name}`,
    summary: `Adds ${replacement} to the project's available materials and updates feasibility.`,
    proposedChange,
    catalogComponentId: null,
    compatibilitySummary: preview.report.compatibilityChange?.summary ?? null,
    feasibilitySummary: preview.report.feasibilityChange?.summary ?? null,
    estimatedCostDeltaUsd: null,
    affectedTaskTitles: affected.taskTitles,
    tradeoffs: [
      "Task instructions that name the original material may still need editing after approval.",
      preview.report.feasibilityChange?.summary ?? "Feasibility will be recalculated after approval.",
    ],
  };
}

export function buildToolSubstitutionOption(
  project: EngineeringProject,
  toolId: string,
  substituteName: string,
): ResourceSubstitutionOption {
  const workspace = ensureBuildWorkspace(project);
  const tool = workspace.inventory.tools.find((item) => item.id === toolId);
  if (!tool) throw new Error("That tool is not in the build inventory.");
  const replacement = cleanText(substituteName, 120);
  if (replacement.length < 2) throw new Error("Enter the name of the substitute tool.");
  const proposedChange: ProposedChange = {
    kind: "tools",
    availableTools: uniqueStrings([
      ...project.availableTools.filter((item) => item.toLowerCase() !== tool.name.toLowerCase()),
      replacement,
    ]),
  };
  const preview = previewProjectChange(project, proposedChange, new Date().toISOString());
  const affected = affectedByResource(project, { kind: "tool", name: tool.name });
  return {
    kind: "tool",
    title: `Use ${replacement} instead of ${tool.name}`,
    summary: `Adds ${replacement} to the project's available tools and updates compatibility and feasibility.`,
    proposedChange,
    catalogComponentId: null,
    compatibilitySummary: preview.report.compatibilityChange?.summary ?? null,
    feasibilitySummary: preview.report.feasibilityChange?.summary ?? null,
    estimatedCostDeltaUsd: null,
    affectedTaskTitles: affected.taskTitles,
    tradeoffs: [
      "Confirm the substitute tool can perform the same safe operation before using it.",
      preview.report.feasibilityChange?.summary ?? "Feasibility will be recalculated after approval.",
    ],
  };
}

function evidenceForRecord(
  project: EngineeringProject,
  input: {
    sourceTestId?: string | null;
    sourceIssueId?: string | null;
    sourceComparisonId?: string | null;
  },
): { evidence: ImprovementEvidence[]; causes: string[] } {
  const workspace = ensureBuildWorkspace(project);
  const evidence: ImprovementEvidence[] = [];
  const causes: string[] = [];
  const measurements = workspace.measurements;
  const addMeasurementEvidence = (measurementIds: string[]) => {
    for (const id of measurementIds) {
      const measurement = measurements.find((item) => item.id === id);
      if (!measurement) continue;
      evidence.push({
        label: `${measurement.name} (${measurement.valueKind}${measurement.mode !== "unspecified" ? `, ${measurement.mode}` : ""})`,
        value: formatMeasurementValue(measurement.value, measurement.unit),
      });
    }
  };
  if (input.sourceTestId) {
    const test = workspace.tests.find((item) => item.id === input.sourceTestId);
    if (test) {
      if (test.result) {
        evidence.push({
          label: `Test result: ${test.name} (iteration ${test.iteration})`,
          value: `${test.result.status.replace("-", " ")} — ${test.result.actualResults}`,
        });
        if (test.result.conclusions) causes.push(test.result.conclusions);
        if (test.result.nextSteps) evidence.push({ label: "Test next steps", value: test.result.nextSteps });
        addMeasurementEvidence(test.result.measurementIds);
      } else {
        evidence.push({ label: `Test: ${test.name}`, value: `${test.status} (no result recorded yet)` });
      }
    }
  }
  if (input.sourceIssueId) {
    const issue = workspace.issues.find((item) => item.id === input.sourceIssueId);
    if (issue) {
      evidence.push({ label: `Issue: ${issue.title}`, value: `${issue.severity} severity, ${issue.status}` });
      if (issue.evidence) evidence.push({ label: "Issue evidence", value: issue.evidence });
      causes.push(...issue.possibleCauses);
      addMeasurementEvidence(issue.measurementIds);
    }
  }
  if (input.sourceComparisonId) {
    const comparison = workspace.comparisons.find((item) => item.id === input.sourceComparisonId);
    if (comparison) {
      evidence.push({
        label: `Simulation comparison (${comparison.conditionsEquivalent} conditions)`,
        value: comparison.experiments.map((experiment) => `${experiment.simulationName} — ${experiment.experimentName}`).join("; "),
      });
      causes.push(...comparison.possibleDiscrepancySources.slice(0, 4));
      for (const experiment of comparison.comparisons) {
        for (const entry of experiment.entries) {
          if (entry.predictedValue == null || entry.predictedConvertedToMeasurementUnit == null) continue;
          evidence.push({
            label: `${entry.measurementName} vs ${experiment.experimentName}`,
            value: `measured ${formatMeasurementValue(entry.measuredValue, entry.measuredUnit)} vs predicted ${formatMeasurementValue(entry.predictedConvertedToMeasurementUnit, entry.measuredUnit)}${
              entry.percentDifference != null ? ` (${entry.percentDifference.toFixed(1)}% difference)` : entry.comparable ? "" : " (not directly comparable)"
            }`,
          });
        }
      }
    }
  }
  return { evidence, causes: uniqueStrings(causes).slice(0, 8) };
}

export interface CreateImprovementProposalInput {
  sourceTestId?: string | null;
  sourceIssueId?: string | null;
  sourceComparisonId?: string | null;
  title: string;
  problemSummary: string;
  possibleCauses?: string;
  proposedChange: ProposedChange | null;
  proposedChangeDescription: string;
  expectedBenefit: string;
  tradeOffs?: string;
  decisionEvidenceText?: string;
}

export function createDesignImprovementProposal(
  project: EngineeringProject,
  input: CreateImprovementProposalInput,
  now?: string,
): { project: EngineeringProject; proposal: DesignImprovementProposal } {
  const timestamp = now ?? new Date().toISOString();
  const title = cleanText(input.title, 180);
  const problemSummary = cleanText(input.problemSummary, 1200);
  const changeDescription = cleanText(input.proposedChangeDescription, 1000);
  const expectedBenefit = cleanText(input.expectedBenefit, 800);
  if (title.length < 3) throw new Error("Enter a proposal title with at least 3 characters.");
  if (problemSummary.length < 5) throw new Error("Describe what failed or underperformed.");
  if (changeDescription.length < 5) throw new Error("Describe the proposed change.");
  if (expectedBenefit.length < 5) throw new Error("Describe the expected benefit.");
  const workspace = ensureBuildWorkspace(project, timestamp);
  if (input.sourceTestId && !workspace.tests.some((test) => test.id === input.sourceTestId)) {
    throw new Error("The source test was not found.");
  }
  if (input.sourceIssueId && !workspace.issues.some((issue) => issue.id === input.sourceIssueId)) {
    throw new Error("The source issue was not found.");
  }
  if (input.sourceComparisonId && !workspace.comparisons.some((item) => item.id === input.sourceComparisonId)) {
    throw new Error("The source simulation comparison was not found.");
  }
  const derived = evidenceForRecord(project, {
    sourceTestId: input.sourceTestId,
    sourceIssueId: input.sourceIssueId,
    sourceComparisonId: input.sourceComparisonId,
  });
  if (input.decisionEvidenceText?.trim()) {
    derived.evidence.unshift({ label: "Student observation", value: cleanText(input.decisionEvidenceText, 500) });
  }
  const causesInput = splitList(input.possibleCauses, 12, 240);
  const possibleCauses = causesInput.length > 0 ? causesInput : derived.causes;
  if (possibleCauses.length === 0) {
    possibleCauses.push("Not yet confirmed; investigate the root cause before changing the design.");
  }
  const tradeOffs = splitLines(input.tradeOffs, 12, 300);
  if (tradeOffs.length === 0) tradeOffs.push("Review the change-impact report for affected tasks, cost, and risk.");
  let affectedTaskIds: string[] = [];
  let affectedSubsystemIds: string[] = [];
  let affectedComponentIds: string[] = [];
  const change = input.proposedChange;
  if (change?.kind === "replace-component" || change?.kind === "remove-component") {
    const component = project.blueprint?.components.find((item) => item.id === change.componentId);
    if (component) {
      affectedComponentIds = [component.id];
      if (component.subsystemId) affectedSubsystemIds = [component.subsystemId];
      affectedTaskIds = (project.buildBlueprint?.tasks ?? [])
        .filter(
          (task) =>
            task.requiredComponents.includes(component.id) || task.primaryComponentId === component.id,
        )
        .map((task) => task.id);
    }
  } else if (change?.kind === "add-component") {
    if (change.subsystemId) affectedSubsystemIds = [change.subsystemId];
  } else if (change?.kind === "apply-compatibility-alternative" || change?.kind === "alternative") {
    if (change.kind === "alternative" || change.kind === "apply-compatibility-alternative") {
      affectedSubsystemIds = (project.blueprint?.subsystems ?? []).map((subsystem) => subsystem.id).slice(0, 12);
    }
  } else if (change?.kind === "materials" || change?.kind === "tools") {
    const toolNames = change.kind === "tools" ? change.availableTools : [];
    const materialNames = change.kind === "materials" ? change.availableMaterials : [];
    affectedTaskIds = (project.buildBlueprint?.tasks ?? [])
      .filter((task) => {
        if (change.kind === "tools") {
          return task.requiredTools.some((tool) =>
            toolNames.some((name) => name.toLowerCase() === tool.toLowerCase()),
          );
        }
        return task.requiredMaterials.some((material) =>
          materialNames.some((name) => name.toLowerCase() === material.toLowerCase()),
        );
      })
      .map((task) => task.id);
  }
  if (input.sourceTestId) {
    const test = workspace.tests.find((item) => item.id === input.sourceTestId);
    if (test?.relatedTaskId) affectedTaskIds = uniqueStrings([...affectedTaskIds, test.relatedTaskId]);
    if (test?.subsystemId) affectedSubsystemIds = uniqueStrings([...affectedSubsystemIds, test.subsystemId]);
    if (test) affectedComponentIds = uniqueStrings([...affectedComponentIds, ...test.componentIds]);
  }
  if (input.sourceIssueId) {
    const issue = workspace.issues.find((item) => item.id === input.sourceIssueId);
    if (issue?.taskId) affectedTaskIds = uniqueStrings([...affectedTaskIds, issue.taskId]);
    if (issue?.subsystemId) affectedSubsystemIds = uniqueStrings([...affectedSubsystemIds, issue.subsystemId]);
    if (issue?.componentId) affectedComponentIds = uniqueStrings([...affectedComponentIds, issue.componentId]);
  }
  const proposal: DesignImprovementProposal = {
    id: createId("prop"),
    projectId: project.id,
    createdAt: timestamp,
    updatedAt: timestamp,
    sourceTestId: input.sourceTestId ?? null,
    sourceIssueId: input.sourceIssueId ?? null,
    sourceComparisonId: input.sourceComparisonId ?? null,
    title,
    problemSummary,
    evidence: derived.evidence.slice(0, 12),
    possibleCauses,
    proposedChange: change,
    proposedChangeDescription: changeDescription,
    expectedBenefit,
    tradeOffs: tradeOffs.slice(0, 10),
    affectedComponentIds,
    affectedTaskIds,
    affectedSubsystemIds,
    simulationsToRerun: proposedChangeSimulationIds(project, change),
    status: "proposed",
    approval: null,
    decisionNote: null,
    impactReportId: null,
    projectChangeId: null,
    blueprintRevision: project.buildBlueprint?.revision ?? null,
    aiAnalysis: null,
  };
  const nextWorkspace = appendBuildHistory(
    { ...workspace, proposals: [...workspace.proposals, proposal].slice(-100), updatedAt: timestamp },
    [
      makeBuildHistoryEvent({
        at: timestamp,
        kind: "proposal-created",
        title: `Design improvement proposed: ${proposal.title}`,
        detail: proposal.problemSummary.slice(0, 240),
        subsystemId: proposal.affectedSubsystemIds[0] ?? null,
        componentId: proposal.affectedComponentIds[0] ?? null,
        referenceId: proposal.id,
      }),
    ],
  );
  return { project: saveBuildWorkspace(project, nextWorkspace, timestamp), proposal };
}

export function previewImprovementImpact(
  project: EngineeringProject,
  proposalId: string,
  now?: string,
): ProjectChangePreview {
  const workspace = ensureBuildWorkspace(project);
  const proposal = workspace.proposals.find((item) => item.id === proposalId);
  if (!proposal) throw new Error("That design improvement proposal was not found.");
  if (!proposal.proposedChange) {
    throw new Error("This proposal is advisory and does not contain a project change to preview.");
  }
  return previewProjectChange(project, proposal.proposedChange, now ?? new Date().toISOString());
}

export interface ApproveImprovementResult {
  project: EngineeringProject;
  proposal: DesignImprovementProposal;
  applied: ApplyProjectChangeResult | null;
}

export function approveDesignImprovement(
  project: EngineeringProject,
  proposalId: string,
  options: { decisionNote?: string } = {},
  now?: string,
): ApproveImprovementResult {
  const timestamp = now ?? new Date().toISOString();
  const workspace = ensureBuildWorkspace(project, timestamp);
  const existing = workspace.proposals.find((item) => item.id === proposalId);
  if (!existing) throw new Error("That design improvement proposal was not found.");
  if (existing.status !== "proposed") {
    throw new Error("Only proposed improvements can be approved.");
  }
  let updatedProject = project;
  let applied: ApplyProjectChangeResult | null = null;
  if (existing.proposedChange) {
    applied = applyApprovedProjectChange(project, existing.proposedChange, timestamp);
    updatedProject = applied.project;
  }
  const currentWorkspace = ensureBuildWorkspace(updatedProject, timestamp);
  const latestVersion = [...(updatedProject.blueprintVersions ?? [])].slice(-1)[0] ?? null;
  const revision: ProjectRevision = {
    id: createId("rev"),
    projectId: updatedProject.id,
    createdAt: timestamp,
    kind: existing.proposedChange ? "improvement" : "design-change",
    title: existing.title,
    summary: existing.proposedChangeDescription,
    changeId: applied?.change.id ?? null,
    blueprintRevision: updatedProject.buildBlueprint?.revision ?? null,
    blueprintVersionId: applied ? latestVersion?.versionId ?? null : null,
    affectedTaskIds: applied
      ? applied.report.affected.tasks.map((task) => task.taskId)
      : existing.affectedTaskIds,
    affectedSubsystemIds: applied
      ? applied.report.affected.subsystemIds
      : existing.affectedSubsystemIds,
    affectedComponentIds: applied
      ? applied.report.affected.componentIds
      : existing.affectedComponentIds,
    proposalId: existing.id,
    snapshotNote: applied
      ? "Full previous and new build blueprint snapshots are stored in blueprintVersions."
      : "Advisory improvement approval; no component or blueprint change was applied.",
  };
  const approved: DesignImprovementProposal = {
    ...existing,
    status: "approved",
    approval: { approvedBy: "student", approvedAt: timestamp },
    decisionNote: options.decisionNote?.trim() ? cleanText(options.decisionNote, 600) : null,
    impactReportId: applied?.report.id ?? null,
    projectChangeId: applied?.change.id ?? null,
    blueprintRevision: updatedProject.buildBlueprint?.revision ?? null,
    updatedAt: timestamp,
  };
  const nextWorkspace = appendBuildHistory(
    {
      ...currentWorkspace,
      proposals: currentWorkspace.proposals.map((item) => (item.id === proposalId ? approved : item)),
      revisions: [...currentWorkspace.revisions, revision].slice(-100),
      updatedAt: timestamp,
    },
    [
      makeBuildHistoryEvent({
        at: timestamp,
        kind: "proposal-approved",
        title: `Improvement approved: ${approved.title}`,
        detail: approved.proposedChangeDescription.slice(0, 260),
        subsystemId: revision.affectedSubsystemIds[0] ?? null,
        componentId: revision.affectedComponentIds[0] ?? null,
        referenceId: approved.id,
      }),
    ],
  );
  return {
    project: saveBuildWorkspace(updatedProject, nextWorkspace, timestamp),
    proposal: approved,
    applied,
  };
}

export function rejectDesignImprovement(
  project: EngineeringProject,
  proposalId: string,
  decisionNote?: string,
  now?: string,
): EngineeringProject {
  const timestamp = now ?? new Date().toISOString();
  const workspace = ensureBuildWorkspace(project, timestamp);
  const existing = workspace.proposals.find((item) => item.id === proposalId);
  if (!existing) throw new Error("That design improvement proposal was not found.");
  if (existing.status !== "proposed") throw new Error("Only proposed improvements can be rejected.");
  return saveBuildWorkspace(
    project,
    {
      ...workspace,
      proposals: workspace.proposals.map((item) =>
        item.id === proposalId
          ? {
              ...item,
              status: "rejected" as const,
              approval: null,
              decisionNote: decisionNote?.trim() ? cleanText(decisionNote, 600) : null,
              updatedAt: timestamp,
            }
          : item,
      ),
      updatedAt: timestamp,
    },
    timestamp,
  );
}

/** Deterministic causes shown next to a test before the student writes a proposal. */
export function possibleCausesForTest(project: EngineeringProject, testId: string): string[] {
  const workspace = ensureBuildWorkspace(project);
  const test = workspace.tests.find((item) => item.id === testId);
  if (!test) return [];
  const causes: string[] = [];
  if (test.result?.conclusions) causes.push(test.result.conclusions);
  if (test.result?.status === "failed" || test.result?.status === "needs-investigation") {
    if (test.componentIds.length > 0) {
      causes.push("The affected component may be faulty, out of tolerance, or not installed as specified.");
    }
    causes.push("Wiring, connection, or assembly differences from the planned design.");
    causes.push("Test conditions or measurement method may differ from the expected setup.");
    causes.push("A simplified simulation or model assumption may not match the physical build.");
  }
  return uniqueStrings(causes).slice(0, 6);
}

export function testResultStatusLabel(status: TestResultStatus): string {
  return status === "passed" ? "Passed" : status === "failed" ? "Failed" : "Needs investigation";
}
