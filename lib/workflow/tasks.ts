import type { EngineeringProject } from "@/types/project";
import type {
  ProjectRoadmapTasks,
  WorkflowStageId,
  WorkflowTaskCompletionRecord,
  WorkflowTaskCompletionStatus,
} from "@/types/workflow";
import { WORKFLOW_STAGE_IDS } from "@/types/workflow";

/** Stable key for a roadmap subtask inside one project record. */
export function roadmapTaskKey(stageId: WorkflowStageId, stepId: string): string {
  return `${stageId}:${stepId}`;
}

function isStageId(value: unknown): value is WorkflowStageId {
  return typeof value === "string" && (WORKFLOW_STAGE_IDS as readonly string[]).includes(value);
}

function normalizeRecord(value: unknown): WorkflowTaskCompletionRecord | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Record<string, unknown>;
  if (!isStageId(raw.stageId)) return null;
  if (typeof raw.stepId !== "string" || raw.stepId.length === 0) return null;
  if (raw.status !== "completed" && raw.status !== "reopened") return null;
  if (typeof raw.updatedAt !== "string" || raw.updatedAt.length === 0) return null;
  return {
    stageId: raw.stageId,
    stepId: raw.stepId,
    status: raw.status,
    updatedAt: raw.updatedAt,
    completedAt: typeof raw.completedAt === "string" ? raw.completedAt : null,
    reopenedAt: typeof raw.reopenedAt === "string" ? raw.reopenedAt : null,
  };
}

/**
 * Read only valid task records. Projects saved before Phase 15 (or records
 * written by a newer/invalid shape) safely fall back to no overrides.
 */
export function getRoadmapTaskRecords(
  project: Pick<EngineeringProject, "roadmapTasks">,
): Record<string, WorkflowTaskCompletionRecord> {
  const raw = project.roadmapTasks;
  if (!raw || typeof raw !== "object") return {};
  const records = (raw as Partial<ProjectRoadmapTasks>).records;
  if (!records || typeof records !== "object") return {};
  const valid: Record<string, WorkflowTaskCompletionRecord> = {};
  for (const value of Object.values(records)) {
    const record = normalizeRecord(value);
    if (!record) continue;
    valid[roadmapTaskKey(record.stageId, record.stepId)] = record;
  }
  return valid;
}

export function getRoadmapTaskRecord(
  project: Pick<EngineeringProject, "roadmapTasks">,
  stageId: WorkflowStageId,
  stepId: string,
): WorkflowTaskCompletionRecord | null {
  return getRoadmapTaskRecords(project)[roadmapTaskKey(stageId, stepId)] ?? null;
}

export function getRoadmapTaskCompletionStatus(
  project: Pick<EngineeringProject, "roadmapTasks">,
  stageId: WorkflowStageId,
  stepId: string,
): "none" | WorkflowTaskCompletionStatus {
  return getRoadmapTaskRecord(project, stageId, stepId)?.status ?? "none";
}

function writeTaskRecord(
  project: EngineeringProject,
  stageId: WorkflowStageId,
  stepId: string,
  status: WorkflowTaskCompletionStatus,
  now: string,
): EngineeringProject {
  // Keep every other stored record, including records for tasks that are not
  // currently visible in the plan (the build plan can be regenerated).
  const existing = getRoadmapTaskRecords(project);
  const key = roadmapTaskKey(stageId, stepId);
  const record: WorkflowTaskCompletionRecord = {
    stageId,
    stepId,
    status,
    updatedAt: now,
    completedAt: status === "completed" ? now : null,
    reopenedAt: status === "reopened" ? now : null,
  };
  const next: ProjectRoadmapTasks = {
    version: 1,
    records: { ...existing, [key]: record },
  };
  return { ...project, roadmapTasks: next, updatedAt: now };
}

/**
 * Save explicit completion for a subtask. Callers should confirm that the
 * task's criteria are met from project data before calling this helper.
 */
export function completeRoadmapTask(
  project: EngineeringProject,
  stageId: WorkflowStageId,
  stepId: string,
  now: string,
): EngineeringProject {
  return writeTaskRecord(project, stageId, stepId, "completed", now);
}

/**
 * Undo/reopen a completed subtask. The record stays in project data so the
 * reopened state persists across refreshes even when the underlying evidence
 * (for example an existing measurement) is still present.
 */
export function reopenRoadmapTask(
  project: EngineeringProject,
  stageId: WorkflowStageId,
  stepId: string,
  now: string,
): EngineeringProject {
  return writeTaskRecord(project, stageId, stepId, "reopened", now);
}

export function setRoadmapTaskCompletion(
  project: EngineeringProject,
  stageId: WorkflowStageId,
  stepId: string,
  completed: boolean,
  now: string,
): EngineeringProject {
  return completed
    ? completeRoadmapTask(project, stageId, stepId, now)
    : reopenRoadmapTask(project, stageId, stepId, now);
}
