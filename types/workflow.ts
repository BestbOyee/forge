/**
 * FORGE Phase 7: unified project workflow orchestration.
 *
 * The roadmap and next-action model are derived deterministically from existing
 * project, blueprint, compatibility, feasibility, simulation, and Build
 * Workspace records. Nothing in this model is stored as a second source of
 * truth.
 */

import type { BuildHistoryEventKind, BuildSectionId } from "./build";

export const WORKFLOW_STAGE_IDS = [
  "define",
  "design",
  "validate",
  "simulate",
  "build",
  "test",
  "improve",
] as const;
export type WorkflowStageId = (typeof WORKFLOW_STAGE_IDS)[number];

export type WorkflowStageStatus = "completed" | "current" | "upcoming" | "blocked";

export const WORKFLOW_TOOL_IDS = [
  "requirements",
  "architecture",
  "subsystems",
  "components",
  "compatibility",
  "feasibility",
  "alternatives",
  "simulation",
  "build-plan",
  "build-workspace",
  "troubleshooting",
  "learning",
  "development-roadmap",
  "proposals",
  "report",
  "studio",
] as const;
export type WorkflowToolId = (typeof WORKFLOW_TOOL_IDS)[number];

export type WorkflowStageVisual =
  | "goal"
  | "architecture"
  | "checks"
  | "simulation"
  | "construction"
  | "measurement"
  | "improvement";

export type WorkflowActionPriority = "critical" | "high" | "normal" | "low";

export type WorkflowActionKind =
  | "define"
  | "compatibility"
  | "component"
  | "feasibility"
  | "simulation"
  | "plan"
  | "task"
  | "resource"
  | "measurement"
  | "test"
  | "comparison"
  | "issue"
  | "proposal"
  | "diagnosis"
  | "review"
  | "report";

export interface WorkflowAction {
  id: string;
  title: string;
  description: string;
  whyItMatters: string;
  /** The stage this action belongs to in the roadmap. */
  stageId: WorkflowStageId;
  /** The stage workspace that should open when the student acts on it. */
  targetStageId: WorkflowStageId;
  tool: WorkflowToolId;
  /** Build Workspace section to open inside the stage workspace when relevant. */
  buildSection: BuildSectionId | null;
  taskId: string | null;
  priority: WorkflowActionPriority;
  kind: WorkflowActionKind;
  actionLabel: string;
}

export type WorkflowTaskCompletionStatus = "completed" | "reopened";

/** Persisted completion/reopen record for one roadmap subtask. */
export interface WorkflowTaskCompletionRecord {
  stageId: WorkflowStageId;
  stepId: string;
  status: WorkflowTaskCompletionStatus;
  updatedAt: string;
  completedAt: string | null;
  reopenedAt: string | null;
}

/** Persisted checklist state for one manual task subtask. */
export interface WorkflowSubtaskCompletionRecord {
  stageId: WorkflowStageId;
  stepId: string;
  subtaskId: string;
  completed: boolean;
  updatedAt: string;
}

/**
 * Phase 15 project data: student completion state for roadmap subtasks.
 * Missing/invalid records are ignored so older projects keep working.
 */
export interface ProjectRoadmapTasks {
  version: 1;
  /** Keyed by `${stageId}:${stepId}`. */
  records: Record<string, WorkflowTaskCompletionRecord>;
  /** Keyed by `${stageId}:${stepId}:${subtaskId}`. Manual checklists only. */
  subtasks?: Record<string, WorkflowSubtaskCompletionRecord>;
}

export interface WorkflowTaskCriterion {
  label: string;
  met: boolean;
}

export type WorkflowTaskSubtaskStatus = "manual" | "validated";

/** One required task step: a manual checklist item or an engineering validation. */
export interface WorkflowTaskSubtask {
  id: string;
  label: string;
  kind: WorkflowTaskSubtaskStatus;
  required: boolean;
  done: boolean;
}

export interface WorkflowStageStep {
  id: string;
  label: string;
  /** Effective completion: project evidence is satisfied and the task is not reopened. */
  done: boolean;
  /** Short current state/evidence summary. */
  detail: string | null;
  /** One-line actionable description for the compact task card. */
  description: string;
  /** Detailed actions shown when the task is expanded. */
  instructions: string[];
  /** Explicit criteria that prove this subtask is complete. */
  criteria: WorkflowTaskCriterion[];
  /** Unified checklist: manual actions plus validated engineering requirements. */
  subtasks: WorkflowTaskSubtask[];
  /** True when current project data satisfies all task criteria. */
  criteriaMet: boolean;
  /** Required subtasks must be complete before the phase is complete. */
  required: boolean;
  /** Existing FORGE tool that performs the work for this task. */
  tool: WorkflowToolId;
  buildSection: BuildSectionId | null;
  taskId: string | null;
  /** Matching roadmap action, when one exists, so the tool can run immediately. */
  actionId: string | null;
  actionLabel: string;
  /** Saved student completion state for this task, if any. */
  completionStatus: "none" | WorkflowTaskCompletionStatus;
  completedAt: string | null;
}

export interface WorkflowNextTask {
  stageId: WorkflowStageId;
  stepId: string;
  label: string;
}

export interface WorkflowStage {
  id: WorkflowStageId;
  number: number;
  title: string;
  /** One-sentence stage objective. */
  objective: string;
  /** Ordered, project-specific actions to complete this stage. */
  steps: WorkflowStageStep[];
  /** First incomplete required task, or null when every task is complete. */
  nextStepId: string | null;
  /** True only when every required task in this phase is complete. */
  requiredTasksComplete: boolean;
  /** Short engineering reason for this stage. */
  whyItMatters: string;
  status: WorkflowStageStatus;
  progressPercent: number;
  completedActions: number;
  totalActions: number;
  remainingActions: number;
  prerequisiteStageIds: WorkflowStageId[];
  subsystems: string[];
  components: string[];
  tools: string[];
  materials: string[];
  completionCriteria: string[];
  criteria: { label: string; met: boolean }[];
  nextActions: WorkflowAction[];
  primaryTool: WorkflowToolId;
  relatedTools: WorkflowToolId[];
  blockerTitles: string[];
  visual: WorkflowStageVisual;
}

export interface WorkflowAttentionItem {
  id: string;
  title: string;
  detail: string;
  severity: "critical" | "warning" | "info";
  stageId: WorkflowStageId;
  targetStageId: WorkflowStageId;
  tool: WorkflowToolId;
  buildSection: BuildSectionId | null;
  taskId: string | null;
  actionLabel: string;
}

export interface WorkflowActivityItem {
  id: string;
  at: string;
  title: string;
  detail: string;
  kind: BuildHistoryEventKind | "project-updated";
  stageId: WorkflowStageId;
  targetStageId: WorkflowStageId;
  tool: WorkflowToolId;
  buildSection: BuildSectionId | null;
}

export interface ProjectRoadmap {
  projectId: string;
  stages: WorkflowStage[];
  currentStageId: WorkflowStageId | null;
  currentStage: WorkflowStage | null;
  /** All next actions ordered by actual project state, highest priority first. */
  nextActions: WorkflowAction[];
  topAction: WorkflowAction | null;
  attention: WorkflowAttentionItem[];
  activity: WorkflowActivityItem[];
  completedStages: number;
  totalStages: number;
  /** Progress is calculated from completed required subtasks, not criteria estimates. */
  completedTasks: number;
  totalTasks: number;
  nextTask: WorkflowNextTask | null;
  overallProgressPercent: number;
  statusLabel: string;
  statusDetail: string;
}

export const WORKFLOW_STAGE_TITLES: Record<WorkflowStageId, string> = {
  define: "Define",
  design: "Design",
  validate: "Validate",
  simulate: "Simulate",
  build: "Build",
  test: "Test",
  improve: "Improve",
};
