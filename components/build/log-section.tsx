"use client";

import { useState } from "react";
import Image from "next/image";
import { Camera, Trash2 } from "lucide-react";
import type { EngineeringProject } from "@/types/project";
import { ensureBuildWorkspace } from "@/lib/build/workspace";
import {
  ALLOWED_BUILD_LOG_IMAGE_TYPES,
  MAX_BUILD_LOG_IMAGES,
  MAX_BUILD_LOG_IMAGE_BYTES,
  createBuildLogEntry,
  deleteBuildLogEntry,
  validateBuildLogAttachment,
} from "@/lib/build/log";
import { nowIso } from "@/lib/utils/id";
import { commitProjectChange, type ProjectChangeHandler } from "@/lib/utils/project-change";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, Input, Select, Textarea } from "@/components/ui/form";
import { InlineError, InlineNotice, SectionIntro, formatDateTime } from "./shared-ui";

interface PendingAttachment {
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  dataUrl: string;
}

export interface LogSectionProps {
  project: EngineeringProject;
  onProjectChange: ProjectChangeHandler;
  onNotice?: (message: string) => void;
}

export function LogSection({ project, onProjectChange, onNotice }: LogSectionProps) {
  const workspace = ensureBuildWorkspace(project);
  const stages = project.buildBlueprint?.stages ?? [];
  const tasks = project.buildBlueprint?.tasks ?? [];
  const components = project.blueprint?.components ?? [];
  const subsystems = project.blueprint?.subsystems ?? [];

  const [occurredAt, setOccurredAt] = useState("");
  const [stageId, setStageId] = useState("");
  const [taskId, setTaskId] = useState("");
  const [subsystemId, setSubsystemId] = useState("");
  const [workPerformed, setWorkPerformed] = useState("");
  const [componentsUsed, setComponentsUsed] = useState<string[]>([]);
  const [changesMade, setChangesMade] = useState("");
  const [observations, setObservations] = useState("");
  const [unexpectedProblems, setUnexpectedProblems] = useState("");
  const [measurementIds, setMeasurementIds] = useState<string[]>([]);
  const [currentStatus, setCurrentStatus] = useState("");
  const [nextPlannedAction, setNextPlannedAction] = useState("");
  const [attachments, setAttachments] = useState<PendingAttachment[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  function toggle(list: string[], id: string, setter: (next: string[]) => void) {
    setter(list.includes(id) ? list.filter((item) => item !== id) : [...list, id]);
  }

  async function handleFiles(files: FileList | null) {
    if (!files || files.length === 0) return;
    setError(null);
    const next: PendingAttachment[] = [...attachments];
    for (const file of Array.from(files)) {
      if (next.length >= MAX_BUILD_LOG_IMAGES) {
        setError(`Attach at most ${MAX_BUILD_LOG_IMAGES} images to one build log entry.`);
        break;
      }
      if (!ALLOWED_BUILD_LOG_IMAGE_TYPES.includes(file.type as (typeof ALLOWED_BUILD_LOG_IMAGE_TYPES)[number])) {
        setError("Only PNG, JPEG, WebP, or GIF images can be attached.");
        continue;
      }
      if (file.size > MAX_BUILD_LOG_IMAGE_BYTES) {
        setError(`Each image must be ${(MAX_BUILD_LOG_IMAGE_BYTES / 1_000_000).toFixed(1)} MB or smaller.`);
        continue;
      }
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : "");
        reader.onerror = () => reject(new Error("Could not read the image file."));
        reader.readAsDataURL(file);
      }).catch((caught: unknown) => {
        setError(caught instanceof Error ? caught.message : "Could not read the image file.");
        return "";
      });
      if (!dataUrl) continue;
      const validation = validateBuildLogAttachment({ fileName: file.name, mimeType: file.type, sizeBytes: file.size, dataUrl });
      if (validation) {
        setError(validation);
        continue;
      }
      next.push({ fileName: file.name, mimeType: file.type, sizeBytes: file.size, dataUrl });
    }
    setAttachments(next);
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setNotice(null);
    try {
      const result = createBuildLogEntry(
        project,
        {
          occurredAt: occurredAt ? new Date(occurredAt).toISOString() : undefined,
          stageId: stageId || null,
          taskId: taskId || null,
          subsystemId: subsystemId || null,
          workPerformed,
          componentsUsed,
          changesMade,
          observations,
          unexpectedProblems,
          measurementIds,
          currentStatus,
          nextPlannedAction,
          attachments,
        },
        nowIso(),
      );
      const saved = await commitProjectChange(onProjectChange, result.project);
      if (!saved) {
        setError("FORGE could not save this build log entry in your browser. Your previous saved version is unchanged.");
        return;
      }
      const message = "Build log entry saved.";
      setNotice(message);
      onNotice?.(message);
      setWorkPerformed("");
      setChangesMade("");
      setObservations("");
      setUnexpectedProblems("");
      setCurrentStatus("");
      setNextPlannedAction("");
      setComponentsUsed([]);
      setMeasurementIds([]);
      setAttachments([]);
      setOccurredAt("");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "FORGE could not save the build log entry.");
    }
  }

  async function handleDelete(id: string) {
    setError(null);
    setNotice(null);
    try {
      const saved = await commitProjectChange(onProjectChange, deleteBuildLogEntry(project, id, nowIso()));
      if (!saved) {
        setError("FORGE could not save the deletion in your browser. The build log entry is still saved.");
        return;
      }
      setNotice("Build log entry deleted.");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "FORGE could not delete the build log entry.");
    }
  }

  const entries = [...workspace.buildLog].sort((a, b) => Date.parse(b.occurredAt) - Date.parse(a.occurredAt));

  return (
    <div className="space-y-4">
      <SectionIntro title="Engineering build log">
        Document what you actually built, changed, observed, and plan next. Photographs attach to specific log entries and
        are stored in this browser with the project. Maximum {MAX_BUILD_LOG_IMAGES} images per entry, each up to{" "}
        {(MAX_BUILD_LOG_IMAGE_BYTES / 1_000_000).toFixed(1)} MB ({ALLOWED_BUILD_LOG_IMAGE_TYPES.map((type) => type.replace("image/", "").toUpperCase()).join(", ")} only).
      </SectionIntro>
      <InlineError message={error} />
      <InlineNotice message={notice} />

      <Card>
        <CardHeader>
          <div>
            <CardTitle>New build log entry</CardTitle>
            <CardDescription>Record work while it is fresh so later measurements and tests have context.</CardDescription>
          </div>
        </CardHeader>
        <CardContent>
          <form onSubmit={(event) => void handleSubmit(event)} className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Date and time" htmlFor="log-occurred" optional>
                <Input id="log-occurred" type="datetime-local" value={occurredAt} onChange={(event) => setOccurredAt(event.target.value)} />
              </Field>
              <Field label="Current status" htmlFor="log-status" optional>
                <Input id="log-status" value={currentStatus} onChange={(event) => setCurrentStatus(event.target.value)} placeholder="e.g. Chassis assembled; waiting for motor driver" />
              </Field>
              <Field label="Construction stage" htmlFor="log-stage" optional>
                <Select id="log-stage" value={stageId} onChange={(event) => setStageId(event.target.value)}>
                  <option value="">None</option>
                  {stages.map((stage) => (
                    <option key={stage.id} value={stage.id}>
                      {stage.title}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Related task" htmlFor="log-task" optional>
                <Select id="log-task" value={taskId} onChange={(event) => setTaskId(event.target.value)}>
                  <option value="">None</option>
                  {tasks.map((task) => (
                    <option key={task.id} value={task.id}>
                      {task.title}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Related subsystem" htmlFor="log-subsystem" optional>
                <Select id="log-subsystem" value={subsystemId} onChange={(event) => setSubsystemId(event.target.value)}>
                  <option value="">None</option>
                  {subsystems.map((subsystem) => (
                    <option key={subsystem.id} value={subsystem.id}>
                      {subsystem.name}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Next planned action" htmlFor="log-next" optional>
                <Input id="log-next" value={nextPlannedAction} onChange={(event) => setNextPlannedAction(event.target.value)} placeholder="e.g. Solder motor leads and test direction" />
              </Field>
            </div>
            <Field label="Work performed" htmlFor="log-work">
              <Textarea id="log-work" value={workPerformed} onChange={(event) => setWorkPerformed(event.target.value)} placeholder="Describe what you assembled, wired, measured, or configured." />
            </Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Changes made" htmlFor="log-changes" optional>
                <Textarea id="log-changes" value={changesMade} onChange={(event) => setChangesMade(event.target.value)} className="min-h-16" />
              </Field>
              <Field label="Observations" htmlFor="log-observations" optional>
                <Textarea id="log-observations" value={observations} onChange={(event) => setObservations(event.target.value)} className="min-h-16" />
              </Field>
              <Field label="Unexpected problems" htmlFor="log-problems" optional>
                <Textarea id="log-problems" value={unexpectedProblems} onChange={(event) => setUnexpectedProblems(event.target.value)} className="min-h-16" />
              </Field>
              <div>
                <Field label="Link measurements" htmlFor="log-measurements" optional>
                  <select
                    id="log-measurements"
                    multiple
                    value={measurementIds}
                    onChange={(event) => setMeasurementIds(Array.from(event.target.selectedOptions).map((option) => option.value))}
                    className="min-h-24 w-full rounded-md border border-line bg-surface-subtle px-3 py-2 text-sm text-ink focus:border-accent/60 focus:outline-none"
                  >
                    {workspace.measurements.map((measurement) => (
                      <option key={measurement.id} value={measurement.id}>
                        {measurement.name}: {measurement.value} {measurement.unit}
                      </option>
                    ))}
                  </select>
                </Field>
                <p className="mt-1 text-xs text-ink-faint">Hold Ctrl/Cmd to select more than one.</p>
              </div>
            </div>
            {components.length > 0 ? (
              <fieldset>
                <legend className="text-sm font-medium text-ink">Components used</legend>
                <div className="mt-1.5 flex flex-wrap gap-2">
                  {components.map((component) => (
                    <label key={component.id} className="flex items-center gap-1.5 rounded-sm border border-line bg-surface-subtle px-2 py-1 text-xs text-ink-muted">
                      <input
                        type="checkbox"
                        checked={componentsUsed.includes(component.id)}
                        onChange={() => toggle(componentsUsed, component.id, setComponentsUsed)}
                        className="accent-accent"
                      />
                      {component.name}
                    </label>
                  ))}
                </div>
              </fieldset>
            ) : null}
            <div>
              <Field label="Photographs" htmlFor="log-images" optional hint={`Attach up to ${MAX_BUILD_LOG_IMAGES} images of assemblies, wiring, prototypes, or test setups.`}>
                <Input id="log-images" type="file" accept={ALLOWED_BUILD_LOG_IMAGE_TYPES.join(",")} multiple onChange={(event) => void handleFiles(event.target.files)} />
              </Field>
              {attachments.length > 0 ? (
                <div className="mt-2 flex flex-wrap gap-2">
                  {attachments.map((attachment, index) => (
                    <div key={`${attachment.fileName}-${index}`} className="flex items-center gap-2 rounded-md border border-line bg-surface-subtle px-2 py-1.5 text-xs">
                      <Image src={attachment.dataUrl} alt={attachment.fileName} width={48} height={36} unoptimized className="h-9 w-12 rounded object-cover" />
                      <span className="max-w-[140px] truncate text-ink-muted">{attachment.fileName}</span>
                      <Button size="sm" variant="ghost" aria-label={`Remove ${attachment.fileName}`} onClick={() => setAttachments(attachments.filter((_, itemIndex) => itemIndex !== index))}>
                        <Trash2 className="h-3.5 w-3.5" aria-hidden />
                      </Button>
                    </div>
                  ))}
                </div>
              ) : null}
            </div>
            <Button type="submit">
              <Camera className="h-4 w-4" aria-hidden />
              Save build log entry
            </Button>
          </form>
        </CardContent>
      </Card>

      <div className="space-y-3">
        <h3 className="text-sm font-semibold text-ink">Build log entries ({entries.length})</h3>
        {entries.length === 0 ? (
          <Alert tone="info">No build log entries yet. Record your first construction session above.</Alert>
        ) : (
          entries.map((entry) => (
            <article key={entry.id} className="rounded-lg border border-line bg-surface p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="text-sm font-semibold text-ink">{formatDateTime(entry.occurredAt)}</p>
                  <div className="mt-1 flex flex-wrap gap-1.5">
                    {entry.stageTitle ? <Badge tone="outline">{entry.stageTitle}</Badge> : null}
                    {entry.taskTitle ? <Badge tone="outline">{entry.taskTitle}</Badge> : null}
                    {entry.subsystemName ? <Badge tone="outline">{entry.subsystemName}</Badge> : null}
                  </div>
                </div>
                <Button size="sm" variant="ghost" aria-label="Delete build log entry" onClick={() => void handleDelete(entry.id)}>
                  <Trash2 className="h-3.5 w-3.5" aria-hidden />
                </Button>
              </div>
              <p className="mt-2 text-sm leading-relaxed text-ink">{entry.workPerformed}</p>
              <dl className="mt-2 space-y-1 text-xs leading-relaxed text-ink-muted">
                {entry.changesMade ? <div><dt className="inline font-medium text-ink">Changes: </dt><dd className="inline">{entry.changesMade}</dd></div> : null}
                {entry.observations ? <div><dt className="inline font-medium text-ink">Observations: </dt><dd className="inline">{entry.observations}</dd></div> : null}
                {entry.unexpectedProblems ? <div><dt className="inline font-medium text-warn">Unexpected problems: </dt><dd className="inline text-warn">{entry.unexpectedProblems}</dd></div> : null}
                {entry.currentStatus ? <div><dt className="inline font-medium text-ink">Status: </dt><dd className="inline">{entry.currentStatus}</dd></div> : null}
                {entry.nextPlannedAction ? <div><dt className="inline font-medium text-ink">Next planned action: </dt><dd className="inline">{entry.nextPlannedAction}</dd></div> : null}
              </dl>
              {entry.attachments.length > 0 ? (
                <div className="mt-3 flex flex-wrap gap-2">
                  {entry.attachments.map((attachment) => (
                    <figure key={attachment.id} className="overflow-hidden rounded-md border border-line bg-surface-subtle">
                      <Image src={attachment.dataUrl} alt={attachment.fileName} width={240} height={160} unoptimized className="h-32 w-48 object-cover" />
                      <figcaption className="truncate px-2 py-1 text-[10px] text-ink-faint">{attachment.fileName}</figcaption>
                    </figure>
                  ))}
                </div>
              ) : null}
            </article>
          ))
        )}
      </div>
    </div>
  );
}
