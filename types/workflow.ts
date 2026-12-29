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

export interface WorkflowStageStep {
  id: string;
  label: string;
  done: boolean;
  detail: string | null;
}

export interface WorkflowStage {
  id: WorkflowStageId;
  number: number;
  title: string;
  /** One-sentence stage objective. */
  objective: string;
  /** Ordered, project-specific actions to complete this stage. */
  steps: WorkflowStageStep[];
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
