/**
 * Phase 6 engineering issue tracking. Issues keep evidence, measurements,
 * possible causes, troubleshooting attempts, and resolution status.
 */

import type { EngineeringProject } from "@/types/project";
import type { EngineeringIssue, IssueStatus, IssueSeverity } from "@/types/build";
import type { BuildAssistantResponse } from "@/types/ai";
import { createId } from "@/lib/utils/id";
import { appendBuildHistory, ensureBuildWorkspace, saveBuildWorkspace } from "./workspace";
import { cleanText, makeBuildHistoryEvent, splitList, uniqueStrings } from "./shared";

export interface CreateIssueInput {
  title: string;
  description: string;
  severity?: IssueSeverity;
  taskId?: string | null;
  componentId?: string | null;
  subsystemId?: string | null;
  measurementIds?: string[];
  relatedTestId?: string | null;
  relatedComparisonId?: string | null;
  evidence?: string;
  possibleCauses?: string;
}

export function createEngineeringIssue(
  project: EngineeringProject,
  input: CreateIssueInput,
  now?: string,
): { project: EngineeringProject; issue: EngineeringIssue } {
  const timestamp = now ?? new Date().toISOString();
  const title = cleanText(input.title, 160);
  const description = cleanText(input.description, 1600);
  if (title.length < 3) throw new Error("Enter an issue title with at least 3 characters.");
  if (description.length < 5) throw new Error("Describe the problem before saving the issue.");
  const severity: IssueSeverity = input.severity && ["low", "medium", "high", "critical"].includes(input.severity)
    ? input.severity
    : "medium";
  const workspace = ensureBuildWorkspace(project, timestamp);
  const component = project.blueprint?.components.find((item) => item.id === input.componentId) ?? null;
  const subsystem = project.blueprint?.subsystems.find((item) => item.id === input.subsystemId) ?? null;
  const task = project.buildBlueprint?.tasks.find((item) => item.id === input.taskId) ?? null;
  if (input.taskId && !task) throw new Error("The related build task was not found.");
  if (input.componentId && !component) throw new Error("The related component was not found.");
  if (input.subsystemId && !subsystem) throw new Error("The related subsystem was not found.");
  if (input.relatedTestId && !workspace.tests.some((test) => test.id === input.relatedTestId)) {
    throw new Error("The related test was not found.");
  }
  if (input.relatedComparisonId && !workspace.comparisons.some((comparison) => comparison.id === input.relatedComparisonId)) {
    throw new Error("The related simulation comparison was not found.");
  }
  const measurementIds = uniqueStrings(input.measurementIds ?? []).filter((id) =>
    workspace.measurements.some((measurement) => measurement.id === id),
  );
  const issue: EngineeringIssue = {
    id: createId("issue"),
    projectId: project.id,
    title,
    description,
    severity,
    status: "open",
    taskId: task?.id ?? null,
    componentId: component?.id ?? null,
    subsystemId: input.subsystemId ?? task?.subsystemId ?? subsystem?.id ?? null,
    measurementIds,
    relatedTestId: input.relatedTestId ?? null,
    relatedComparisonId: input.relatedComparisonId ?? null,
    evidence: cleanText(input.evidence, 1200),
    possibleCauses: splitList(input.possibleCauses, 12, 240),
    attempts: [],
    resolution: null,
    createdAt: timestamp,
    updatedAt: timestamp,
    aiAnalysis: null,
  };
  const nextWorkspace = appendBuildHistory(
    { ...workspace, issues: [...workspace.issues, issue].slice(-200), updatedAt: timestamp },
    [
      makeBuildHistoryEvent({
        at: timestamp,
        kind: "problem-identified",
        title: `Issue reported (${severity}): ${issue.title}`,
        detail: issue.description.slice(0, 240),
        taskId: issue.taskId,
        subsystemId: issue.subsystemId,
        componentId: issue.componentId,
        referenceId: issue.id,
      }),
    ],
  );
  return { project: saveBuildWorkspace(project, nextWorkspace, timestamp), issue };
}

export function addIssueAttempt(
  project: EngineeringProject,
  issueId: string,
  input: { text: string; outcome?: string },
  now?: string,
): { project: EngineeringProject; issue: EngineeringIssue } {
  const timestamp = now ?? new Date().toISOString();
  const workspace = ensureBuildWorkspace(project, timestamp);
  const existing = workspace.issues.find((issue) => issue.id === issueId);
  if (!existing) throw new Error("That issue was not found.");
  const text = cleanText(input.text, 800);
  if (text.length < 2) throw new Error("Describe the troubleshooting attempt.");
  if (existing.status === "resolved") throw new Error("This issue is resolved. Reopen it before adding attempts.");
  const updated: EngineeringIssue = {
    ...existing,
    status: "investigating",
    attempts: [
      ...existing.attempts,
      { id: createId("attempt"), at: timestamp, text, outcome: cleanText(input.outcome, 800) },
    ].slice(-30),
    updatedAt: timestamp,
  };
  return {
    project: saveBuildWorkspace(
      project,
      { ...workspace, issues: workspace.issues.map((issue) => (issue.id === issueId ? updated : issue)), updatedAt: timestamp },
      timestamp,
    ),
    issue: updated,
  };
}

export function updateIssueStatus(
  project: EngineeringProject,
  issueId: string,
  status: IssueStatus,
  now?: string,
): { project: EngineeringProject; issue: EngineeringIssue } {
  const timestamp = now ?? new Date().toISOString();
  const workspace = ensureBuildWorkspace(project, timestamp);
  const existing = workspace.issues.find((issue) => issue.id === issueId);
  if (!existing) throw new Error("That issue was not found.");
  if (!["open", "investigating", "resolved", "deferred"].includes(status)) {
    throw new Error("Choose a valid issue status.");
  }
  if (status === "resolved" && !existing.resolution) {
    throw new Error("Record the resolution before marking an issue resolved.");
  }
  const updated: EngineeringIssue = { ...existing, status, updatedAt: timestamp };
  return {
    project: saveBuildWorkspace(
      project,
      { ...workspace, issues: workspace.issues.map((issue) => (issue.id === issueId ? updated : issue)), updatedAt: timestamp },
      timestamp,
    ),
    issue: updated,
  };
}

export function resolveEngineeringIssue(
  project: EngineeringProject,
  issueId: string,
  resolution: string,
  now?: string,
): { project: EngineeringProject; issue: EngineeringIssue } {
  const timestamp = now ?? new Date().toISOString();
  const workspace = ensureBuildWorkspace(project, timestamp);
  const existing = workspace.issues.find((issue) => issue.id === issueId);
  if (!existing) throw new Error("That issue was not found.");
  const text = cleanText(resolution, 1200);
  if (text.length < 2) throw new Error("Describe how the issue was resolved.");
  const updated: EngineeringIssue = {
    ...existing,
    status: "resolved",
    resolution: text,
    updatedAt: timestamp,
  };
  const nextWorkspace = appendBuildHistory(
    { ...workspace, issues: workspace.issues.map((issue) => (issue.id === issueId ? updated : issue)), updatedAt: timestamp },
    [
      makeBuildHistoryEvent({
        at: timestamp,
        kind: "issue-resolved",
        title: `Issue resolved: ${updated.title}`,
        detail: text.slice(0, 240),
        taskId: updated.taskId,
        subsystemId: updated.subsystemId,
        componentId: updated.componentId,
        referenceId: updated.id,
      }),
    ],
  );
  return { project: saveBuildWorkspace(project, nextWorkspace, timestamp), issue: updated };
}

export function attachIssueAiAnalysis(
  project: EngineeringProject,
  issueId: string,
  analysis: BuildAssistantResponse,
  now?: string,
): EngineeringProject {
  const timestamp = now ?? new Date().toISOString();
  const workspace = ensureBuildWorkspace(project, timestamp);
  if (!workspace.issues.some((issue) => issue.id === issueId)) {
    throw new Error("That issue was not found.");
  }
  return saveBuildWorkspace(
    project,
    {
      ...workspace,
      issues: workspace.issues.map((issue) =>
        issue.id === issueId ? { ...issue, aiAnalysis: analysis, updatedAt: timestamp } : issue,
      ),
      updatedAt: timestamp,
    },
    timestamp,
  );
}
