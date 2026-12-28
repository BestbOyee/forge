/**
 * Phase 6 engineering build log. Image attachments are optional, validated
 * locally (type, size, count), and stored with the log entry in browser storage.
 * No private storage credentials or remote upload are used.
 */

import type { EngineeringProject } from "@/types/project";
import type { BuildLogAttachment, BuildLogEntry } from "@/types/build";
import { createId } from "@/lib/utils/id";
import { appendBuildHistory, ensureBuildWorkspace, saveBuildWorkspace } from "./workspace";
import { cleanText, makeBuildHistoryEvent, normalizeIso } from "./shared";

export const MAX_BUILD_LOG_IMAGE_BYTES = 1_500_000;
export const MAX_BUILD_LOG_IMAGES = 4;
export const ALLOWED_BUILD_LOG_IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif"] as const;

export interface BuildLogImageInput {
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  dataUrl: string;
}

export function validateBuildLogAttachment(input: {
  fileName?: string;
  mimeType?: string;
  sizeBytes?: number;
  dataUrl?: string;
}): string | null {
  const fileName = input.fileName?.trim() ?? "";
  if (!fileName) return "Choose an image file with a valid name.";
  if (fileName.length > 160) return "Image file name is too long.";
  if (!ALLOWED_BUILD_LOG_IMAGE_TYPES.includes(input.mimeType as (typeof ALLOWED_BUILD_LOG_IMAGE_TYPES)[number])) {
    return "Only PNG, JPEG, WebP, or GIF images can be attached.";
  }
  if (typeof input.sizeBytes !== "number" || !Number.isFinite(input.sizeBytes) || input.sizeBytes <= 0) {
    return "The image file is empty or unreadable.";
  }
  if (input.sizeBytes > MAX_BUILD_LOG_IMAGE_BYTES) {
    return `Each image must be ${(MAX_BUILD_LOG_IMAGE_BYTES / 1_000_000).toFixed(1)} MB or smaller.`;
  }
  if (typeof input.dataUrl !== "string" || !/^data:image\/(png|jpeg|webp|gif);base64,/.test(input.dataUrl)) {
    return "The image data is not a supported image file.";
  }
  const base64 = input.dataUrl.slice(input.dataUrl.indexOf(",") + 1);
  const estimatedBytes = Math.floor((base64.length * 3) / 4);
  if (estimatedBytes > MAX_BUILD_LOG_IMAGE_BYTES + 1024) {
    return "The attached image data is larger than the allowed size.";
  }
  return null;
}

export interface CreateBuildLogEntryInput {
  occurredAt?: string;
  stageId?: string | null;
  taskId?: string | null;
  subsystemId?: string | null;
  workPerformed: string;
  componentsUsed?: string[];
  changesMade?: string;
  observations?: string;
  unexpectedProblems?: string;
  measurementIds?: string[];
  currentStatus?: string;
  nextPlannedAction?: string;
  attachments?: BuildLogImageInput[];
}

export function createBuildLogEntry(
  project: EngineeringProject,
  input: CreateBuildLogEntryInput,
  now?: string,
): { project: EngineeringProject; entry: BuildLogEntry } {
  const timestamp = now ?? new Date().toISOString();
  const workPerformed = cleanText(input.workPerformed, 2000);
  if (workPerformed.length < 2) {
    throw new Error("Describe the work performed before saving the build log entry.");
  }
  const workspace = ensureBuildWorkspace(project, timestamp);
  const attachmentsInput = input.attachments ?? [];
  if (attachmentsInput.length > MAX_BUILD_LOG_IMAGES) {
    throw new Error(`Attach at most ${MAX_BUILD_LOG_IMAGES} images to one build log entry.`);
  }
  const attachments: BuildLogAttachment[] = [];
  for (const attachment of attachmentsInput) {
    const error = validateBuildLogAttachment(attachment);
    if (error) throw new Error(error);
    attachments.push({
      id: createId("img"),
      fileName: attachment.fileName.trim().slice(0, 160),
      mimeType: attachment.mimeType,
      sizeBytes: Math.round(attachment.sizeBytes),
      dataUrl: attachment.dataUrl,
      addedAt: timestamp,
    });
  }
  const blueprint = project.buildBlueprint;
  const task = input.taskId ? blueprint?.tasks.find((item) => item.id === input.taskId) ?? null : null;
  if (input.taskId && !task) throw new Error("That build task was not found in the current blueprint.");
  const stage = input.stageId ? blueprint?.stages.find((item) => item.id === input.stageId) ?? null : null;
  if (input.stageId && !stage) throw new Error("That construction stage was not found in the current blueprint.");
  const subsystemId = input.subsystemId ?? task?.subsystemId ?? null;
  const subsystem = project.blueprint?.subsystems.find((item) => item.id === subsystemId) ?? null;
  const componentIds = project.blueprint?.components.map((component) => component.id) ?? [];
  const componentsUsed = Array.from(new Set(input.componentsUsed ?? [])).filter((id) => componentIds.includes(id));
  const measurementIds = Array.from(new Set(input.measurementIds ?? [])).filter((id) =>
    workspace.measurements.some((measurement) => measurement.id === id),
  );
  const entry: BuildLogEntry = {
    id: createId("blog"),
    projectId: project.id,
    occurredAt: normalizeIso(input.occurredAt, timestamp),
    stageId: stage?.id ?? null,
    stageTitle: stage?.title ?? null,
    taskId: task?.id ?? null,
    taskTitle: task?.title ?? null,
    subsystemId,
    subsystemName: subsystem?.name ?? null,
    workPerformed,
    componentsUsed,
    changesMade: cleanText(input.changesMade, 1200),
    observations: cleanText(input.observations, 1200),
    unexpectedProblems: cleanText(input.unexpectedProblems, 1200),
    measurementIds,
    currentStatus: cleanText(input.currentStatus, 300),
    nextPlannedAction: cleanText(input.nextPlannedAction, 600),
    attachments,
    createdAt: timestamp,
    updatedAt: timestamp,
  };
  const nextWorkspace = appendBuildHistory(
    {
      ...workspace,
      buildLog: [...workspace.buildLog, entry].slice(-300),
      updatedAt: timestamp,
    },
    [
      makeBuildHistoryEvent({
        at: timestamp,
        kind: "build-log",
        title: `Build log: ${workPerformed.slice(0, 80)}`,
        detail: task ? `Task: ${task.title}` : stage ? `Stage: ${stage.title}` : "Construction work recorded.",
        taskId: task?.id ?? null,
        subsystemId,
        referenceId: entry.id,
      }),
    ],
  );
  return { project: saveBuildWorkspace(project, nextWorkspace, timestamp), entry };
}

export function deleteBuildLogEntry(
  project: EngineeringProject,
  entryId: string,
  now?: string,
): EngineeringProject {
  const timestamp = now ?? new Date().toISOString();
  const workspace = ensureBuildWorkspace(project, timestamp);
  if (!workspace.buildLog.some((entry) => entry.id === entryId)) {
    throw new Error("That build log entry was not found.");
  }
  return saveBuildWorkspace(
    project,
    {
      ...workspace,
      buildLog: workspace.buildLog.filter((entry) => entry.id !== entryId),
      updatedAt: timestamp,
    },
    timestamp,
  );
}
