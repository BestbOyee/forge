"use client";

import { useState } from "react";
import { BookOpen, Bot, Play, RotateCcw, ShieldExclamationPoint } from "lucide-react";
import type { EngineeringProject } from "@/types/project";
import { constructionInstructionView, deriveConstructionStages } from "@/lib/build/stages";
import { ensureBuildWorkspace } from "@/lib/build/workspace";
import {
  blockBuildTask,
  markBuildTaskNeedsRevision,
  recordBuildTaskProgress,
  unblockBuildTask,
} from "@/lib/build/tasks";
import {
  addBuildTaskNote,
  completeBuildTask,
  reopenBuildTask,
  startBuildTask,
} from "@/lib/blueprint/workflow";
import { nowIso } from "@/lib/utils/id";
import { commitProjectChange, type ProjectChangeHandler } from "@/lib/utils/project-change";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle, SectionLabel } from "@/components/ui/card";
import { Field, Input, Select, Textarea } from "@/components/ui/form";
import { TaskStatusBadge } from "@/components/blueprint/build-badges";
import { BuildAiPanel, InlineError, InlineNotice } from "./shared-ui";

export interface InstructionsSectionProps {
  project: EngineeringProject;
  selectedTaskId: string | null;
  onSelectTask: (taskId: string) => void;
  onProjectChange: ProjectChangeHandler;
  onNotice?: (message: string) => void;
  /** Hide duplicate start, complete, and reopen controls when embedded in a roadmap task. */
  externalCompletion?: boolean;
}

export function InstructionsSection({
  project,
  selectedTaskId,
  onSelectTask,
  onProjectChange,
  onNotice,
  externalCompletion = false,
}: InstructionsSectionProps) {
  const blueprint = project.buildBlueprint;
  const tasks = blueprint?.tasks ?? [];
  const stages = deriveConstructionStages(project, ensureBuildWorkspace(project).inventory);
  const fallbackTask =
    tasks.find((task) => task.status === "needs-revision") ??
    tasks.find((task) => task.status === "in-progress") ??
    tasks.find((task) => task.status === "ready") ??
    tasks.find((task) => task.status === "blocked") ??
    tasks[0] ??
    null;
  const activeTaskId = selectedTaskId && tasks.some((task) => task.id === selectedTaskId) ? selectedTaskId : fallbackTask?.id ?? "";
  const instruction = activeTaskId ? constructionInstructionView(project, activeTaskId) : null;
  const task = instruction ? tasks.find((item) => item.id === instruction.taskId) ?? null : null;

  const [progressPercent, setProgressPercent] = useState("");
  const [progressNote, setProgressNote] = useState("");
  const [completeConfirm, setCompleteConfirm] = useState(false);
  const [completeNote, setCompleteNote] = useState("");
  const [blockReason, setBlockReason] = useState("");
  const [revisionReason, setRevisionReason] = useState("");
  const [reopenNote, setReopenNote] = useState("");
  const [noteText, setNoteText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const stageOptions = stages.map((stage) => ({
    stageId: stage.stageId,
    title: stage.title,
    tasks: stage.taskIds
      .map((id) => tasks.find((item) => item.id === id))
      .filter((item): item is NonNullable<typeof item> => item != null),
  }));

  async function run(action: () => EngineeringProject, message: string) {
    setError(null);
    setNotice(null);
    try {
      const next = action();
      const saved = await commitProjectChange(onProjectChange, next);
      if (!saved) {
        setError("FORGE could not save this task update. Your previous saved version is unchanged.");
        return false;
      }
      setNotice(message);
      onNotice?.(message);
      return true;
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "FORGE could not update the task.");
      return false;
    }
  }

  if (!blueprint || tasks.length === 0) {
    return (
      <Card>
        <CardHeader>
          <div>
            <CardTitle>Build instructions</CardTitle>
            <CardDescription>Project-specific construction guidance comes from your actual blueprint, components, and catalog data.</CardDescription>
          </div>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-ink-muted">
            No build blueprint exists yet. Open the Build Plan tab to generate the adaptive build plan first.
          </p>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      <InlineError message={error} />
      <InlineNotice message={notice} />
      <Card>
        <CardHeader>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <BookOpen className="h-4 w-4 text-accent" aria-hidden />
              <CardTitle>Project-specific build instructions</CardTitle>
            </div>
            <CardDescription>
              {externalCompletion
                ? "See what you are building, why it matters, how to verify it, and its safety precautions."
                : "Choose a construction task to see what you are building, why it matters, how to verify it, and its safety precautions."}
            </CardDescription>
          </div>
        </CardHeader>
        {externalCompletion ? null : (
          <CardContent>
            <Field label="Construction task" htmlFor="instruction-task-select">
              <Select id="instruction-task-select" value={activeTaskId} onChange={(event) => onSelectTask(event.target.value)}>
                {stageOptions.map((stage) => (
                  <optgroup key={stage.stageId} label={stage.title}>
                    {stage.tasks.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.title} — {item.status.replace("-", " ")}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </Select>
            </Field>
          </CardContent>
        )}
      </Card>

      {instruction && task ? (
        <>
          <Card>
            <CardHeader>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <TaskStatusBadge status={task.status} />
                  {instruction.stageTitle ? <Badge tone="outline">{instruction.stageTitle}</Badge> : null}
                  {instruction.subsystemName ? <Badge tone="outline">{instruction.subsystemName}</Badge> : null}
                  {instruction.supervisionRequired ? (
                    <Badge tone="warn">
                      <ShieldExclamationPoint className="h-3 w-3" aria-hidden /> Adult / qualified supervision advised
                    </Badge>
                  ) : null}
                </div>
                {externalCompletion ? null : (
                  <CardTitle className="mt-2 text-lg">{instruction.title}</CardTitle>
                )}
              </div>
              <div className="w-full max-w-[200px] space-y-1">
                <p className="text-xs text-ink-muted">Progress: {task.progressPercent != null ? `${task.progressPercent}%` : task.status === "completed" ? "100%" : "not recorded"}</p>
                {task.progressNote ? <p className="text-xs text-ink-faint">{task.progressNote}</p> : null}
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              {instruction.supervisionRequired ? (
                <Alert tone="warn" title="Supervision and safety">
                  This task may involve powered, thermal, mechanical, or other hazardous activity. Work with a qualified
                  adult or teacher, follow the manufacturer documentation, and follow local safety rules. FORGE does not
                  certify safety.
                </Alert>
              ) : null}
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="rounded-md border border-line bg-surface-subtle p-3">
                  <SectionLabel>1. What you are building</SectionLabel>
                  <p className="mt-1.5 text-sm leading-relaxed text-ink-muted">{instruction.whatBuilding}</p>
                </div>
                <div className="rounded-md border border-line bg-surface-subtle p-3">
                  <SectionLabel>2. Why this step matters</SectionLabel>
                  <p className="mt-1.5 text-sm leading-relaxed text-ink-muted">{instruction.whyThisMatters}</p>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="rounded-md border border-line bg-surface-subtle p-3">
                  <SectionLabel>3. Components and materials</SectionLabel>
                  {instruction.components.length === 0 ? (
                    <p className="mt-1.5 text-xs text-ink-muted">No specific components required.</p>
                  ) : (
                    <ul className="mt-2 space-y-2">
                      {instruction.components.map((component) => (
                        <li key={component.id} className="rounded-sm border border-line bg-surface px-2.5 py-2 text-xs">
                          <p className="font-medium text-ink">
                            {component.name} × {component.quantity}
                          </p>
                          <p className="mt-0.5 text-ink-faint">Verification: {component.verificationStatus} · {component.compatibilitySummary}</p>
                          {component.specificationNotes.slice(0, 3).map((note) => (
                            <p key={note} className="mt-0.5 leading-relaxed text-ink-muted">{note}</p>
                          ))}
                          {component.missingInformation.slice(0, 2).map((item) => (
                            <p key={item} className="mt-0.5 text-warn">Missing information: {item}</p>
                          ))}
                        </li>
                      ))}
                    </ul>
                  )}
                  {instruction.materials.length > 0 ? (
                    <p className="mt-2 text-xs text-ink-muted">Materials: {instruction.materials.join(", ")}</p>
                  ) : null}
                </div>
                <div className="rounded-md border border-line bg-surface-subtle p-3">
                  <SectionLabel>4. Tools and prerequisites</SectionLabel>
                  <p className="mt-1.5 text-xs text-ink-muted">
                    {instruction.tools.length > 0 ? `Tools: ${instruction.tools.join(", ")}` : "No special tools listed."}
                  </p>
                  {instruction.prerequisites.length === 0 ? (
                    <p className="mt-2 text-xs text-ink-muted">No prerequisite tasks.</p>
                  ) : (
                    <ul className="mt-2 space-y-1.5">
                      {instruction.prerequisites.map((item) => (
                        <li key={item.id} className="flex flex-wrap items-center gap-1.5 text-xs text-ink-muted">
                          <span>{item.title}</span>
                          <TaskStatusBadge status={item.status} />
                        </li>
                      ))}
                    </ul>
                  )}
                  {instruction.progressPercent != null ? <p className="mt-2 text-xs text-ink-muted">Recorded progress: {instruction.progressPercent}%</p> : null}
                </div>
              </div>

              <div className="rounded-md border border-line bg-surface-subtle p-3">
                <SectionLabel>5. Step-by-step procedure</SectionLabel>
                <ol className="mt-2 space-y-2">
                  {instruction.procedure.map((step, index) => (
                    <li key={`${index}-${step}`} className="flex gap-2.5 text-sm leading-relaxed text-ink-muted">
                      <span className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-accent/40 bg-accent/10 font-mono text-[11px] text-accent">
                        {index + 1}
                      </span>
                      <span>{step}</span>
                    </li>
                  ))}
                </ol>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="rounded-md border border-line bg-surface-subtle p-3">
                  <SectionLabel>6. Expected result</SectionLabel>
                  <p className="mt-1.5 text-sm leading-relaxed text-ink-muted">{instruction.expectedResult}</p>
                </div>
                <div className="rounded-md border border-line bg-surface-subtle p-3">
                  <SectionLabel>7. How to verify completion</SectionLabel>
                  <p className="mt-1.5 text-sm leading-relaxed text-ink-muted">{instruction.verification.expectedObservation}</p>
                  {instruction.verification.procedure.length > 0 ? (
                    <ul className="mt-1.5 list-disc space-y-1 pl-4 text-xs text-ink-muted">
                      {instruction.verification.procedure.map((item) => (
                        <li key={item}>{item}</li>
                      ))}
                    </ul>
                  ) : null}
                  {instruction.verification.failureConditions.length > 0 ? (
                    <p className="mt-2 text-xs text-warn">If you see: {instruction.verification.failureConditions.join("; ")}</p>
                  ) : null}
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="rounded-md border border-line bg-surface-subtle p-3">
                  <SectionLabel>8. Common mistakes and troubleshooting</SectionLabel>
                  {instruction.commonMistakes.length + instruction.troubleshooting.length === 0 ? (
                    <p className="mt-1.5 text-xs text-ink-muted">No specific common mistakes listed.</p>
                  ) : (
                    <ul className="mt-1.5 list-disc space-y-1 pl-4 text-xs leading-relaxed text-ink-muted">
                      {[...instruction.commonMistakes, ...instruction.troubleshooting].slice(0, 10).map((item) => (
                        <li key={item}>{item}</li>
                      ))}
                    </ul>
                  )}
                </div>
                <div className="rounded-md border border-warn/30 bg-warn-soft/40 p-3">
                  <SectionLabel className="text-warn">9. Safety precautions</SectionLabel>
                  {instruction.safetyPrecautions.length === 0 ? (
                    <p className="mt-1.5 text-xs text-ink-muted">Use normal care with tools and components; follow manufacturer documentation.</p>
                  ) : (
                    <ul className="mt-1.5 list-disc space-y-1 pl-4 text-xs leading-relaxed text-warn">
                      {instruction.safetyPrecautions.map((item) => (
                        <li key={item}>{item}</li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>

              <details className="rounded-md border border-line bg-surface-subtle px-3 py-2">
                <summary className="cursor-pointer text-xs font-medium text-ink-muted">Documentation basis and missing information</summary>
                <p className="mt-2 text-xs leading-relaxed text-ink-muted">Documentation basis: {instruction.documentationBasis}</p>
                {instruction.missingInformation.length > 0 ? (
                  <ul className="mt-1.5 list-disc space-y-1 pl-4 text-xs text-warn">
                    {instruction.missingInformation.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-1 text-xs text-ink-faint">No missing critical information identified in the blueprint.</p>
                )}
                {instruction.notes.length > 0 ? (
                  <ul className="mt-2 space-y-1 text-xs text-ink-muted">
                    {instruction.notes.map((note) => (
                      <li key={note.id}>
                        [{note.kind}] {note.text}
                      </li>
                    ))}
                  </ul>
                ) : null}
              </details>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <div>
                <CardTitle>Task actions and progress</CardTitle>
                <CardDescription>
                  Task state changes are derived from prerequisites and your reports. Every change is kept in task history.
                </CardDescription>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              {task.status === "blocked" && task.blockedReason ? (
                <Alert tone="warn" title="Task is blocked">
                  {task.blockedReason}
                  <div className="mt-2">
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() =>
                        void run(
                          () => unblockBuildTask(project, task.id, nowIso()),
                          "Blocker cleared. Prerequisites decide whether the task is ready again.",
                        )
                      }
                    >
                      Clear reported blocker
                    </Button>
                  </div>
                </Alert>
              ) : null}
              {task.status === "blocked" && !task.blockedReason ? (
                <Alert tone="warn" title="Prerequisites not satisfied">
                  Complete the prerequisite tasks listed above before starting this task.
                </Alert>
              ) : null}
              {task.status === "not-started" && task.prerequisiteTaskIds.length > 0 ? (
                <Alert tone="info" title="Not available yet">
                  This task is not available until its prerequisite tasks are completed.
                </Alert>
              ) : null}

              {!externalCompletion ? (
              <div className="flex flex-wrap items-center gap-2">
                {task.status === "ready" || task.status === "needs-revision" || task.status === "not-started" ? (
                  <Button
                    size="sm"
                    disabled={task.status === "not-started"}
                    onClick={() =>
                      void run(
                        () => startBuildTask(project, task.id, nowIso()),
                        task.status === "needs-revision" ? "Revision started." : "Task started.",
                      )
                    }
                  >
                    <Play className="h-3.5 w-3.5" aria-hidden />
                    {task.status === "needs-revision" ? "Start revision" : "Start task"}
                  </Button>
                ) : null}
                {task.status === "completed" ? (
                  <div className="flex flex-1 flex-wrap items-end gap-2">
                    <Field label="Reopen reason" htmlFor="task-reopen-note" optional className="min-w-[220px] flex-1">
                      <Input id="task-reopen-note" value={reopenNote} onChange={(event) => setReopenNote(event.target.value)} placeholder="New evidence shows a problem" />
                    </Field>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={async () => {
                        if (
                          await run(
                            () => reopenBuildTask(project, task.id, reopenNote.trim() || "Reopened by student", nowIso()),
                            "Task reopened. Previous completion stays in task history.",
                          )
                        ) {
                          setReopenNote("");
                        }
                      }}
                    >
                      <RotateCcw className="h-3.5 w-3.5" aria-hidden />
                      Reopen task
                    </Button>
                  </div>
                ) : null}
              </div>
              ) : null}

              {task.status !== "completed" ? (
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="rounded-md border border-line bg-surface-subtle p-3">
                    <SectionLabel>Record partial progress</SectionLabel>
                    <div className="mt-2 grid gap-2 sm:grid-cols-[90px_1fr]">
                      <Field label="Percent" htmlFor="task-progress-percent">
                        <Input id="task-progress-percent" type="number" min={1} max={99} value={progressPercent} onChange={(event) => setProgressPercent(event.target.value)} placeholder="1-99" />
                      </Field>
                      <Field label="Progress note" htmlFor="task-progress-note" optional>
                        <Input id="task-progress-note" value={progressNote} onChange={(event) => setProgressNote(event.target.value)} placeholder="What did you finish?" />
                      </Field>
                    </div>
                    <Button
                      size="sm"
                      variant="secondary"
                      className="mt-2"
                      onClick={async () => {
                        if (
                          await run(
                            () => recordBuildTaskProgress(project, task.id, { percent: Number(progressPercent), note: progressNote }, nowIso()),
                            "Progress recorded.",
                          )
                        ) {
                          setProgressPercent("");
                          setProgressNote("");
                        }
                      }}
                    >
                      Save progress
                    </Button>
                  </div>

                  {externalCompletion ? null : (
                  <div className="rounded-md border border-line bg-surface-subtle p-3">
                    <SectionLabel>Mark complete</SectionLabel>
                    <Field label="Completion note" htmlFor="task-complete-note" optional className="mt-2">
                      <Input id="task-complete-note" value={completeNote} onChange={(event) => setCompleteNote(event.target.value)} placeholder="What did you verify?" />
                    </Field>
                    <label className="mt-2 flex items-start gap-2 text-xs leading-relaxed text-ink-muted">
                      <input
                        type="checkbox"
                        checked={completeConfirm}
                        onChange={(event) => setCompleteConfirm(event.target.checked)}
                        className="mt-0.5 accent-accent"
                      />
                      <span>I completed this task and checked the verification criteria myself.</span>
                    </label>
                    <Button
                      size="sm"
                      className="mt-2"
                      disabled={!completeConfirm || task.status === "blocked" || task.status === "not-started"}
                      onClick={async () => {
                        if (!completeConfirm) return;
                        if (
                          await run(
                            () => completeBuildTask(project, task.id, { confirm: true, note: completeNote.trim() || undefined }, nowIso()),
                            "Task marked complete.",
                          )
                        ) {
                          setCompleteConfirm(false);
                          setCompleteNote("");
                        }
                      }}
                    >
                      Mark complete
                    </Button>
                  </div>
                  )}
                </div>
              ) : null}

              <details className="rounded-md border border-line bg-surface-subtle px-3 py-2">
                <summary className="cursor-pointer text-xs font-medium text-ink-muted">Report a blocker, request revision, or add a note</summary>
                <div className="mt-3 grid gap-3 sm:grid-cols-3">
                  <div>
                    <Field label="Blocker reason" htmlFor="task-block-reason">
                      <Textarea id="task-block-reason" value={blockReason} onChange={(event) => setBlockReason(event.target.value)} className="min-h-16" placeholder="Missing part, safety concern, cannot finish a step..." />
                    </Field>
                    <Button
                      size="sm"
                      variant="secondary"
                      className="mt-2"
                      onClick={async () => {
                        if (
                          await run(
                            () => blockBuildTask(project, task.id, blockReason, nowIso()),
                            "Task marked blocked.",
                          )
                        ) {
                          setBlockReason("");
                        }
                      }}
                    >
                      Mark blocked
                    </Button>
                  </div>
                  <div>
                    <Field label="Why does it need revision?" htmlFor="task-revision-reason">
                      <Textarea id="task-revision-reason" value={revisionReason} onChange={(event) => setRevisionReason(event.target.value)} className="min-h-16" placeholder="Test evidence or observation..." />
                    </Field>
                    <Button
                      size="sm"
                      variant="secondary"
                      className="mt-2"
                      onClick={async () => {
                        if (
                          await run(
                            () => markBuildTaskNeedsRevision(project, task.id, revisionReason, nowIso()),
                            "Task marked as needing revision.",
                          )
                        ) {
                          setRevisionReason("");
                        }
                      }}
                    >
                      Needs revision
                    </Button>
                  </div>
                  <div>
                    <Field label="Build note / observation" htmlFor="task-note-text">
                      <Textarea id="task-note-text" value={noteText} onChange={(event) => setNoteText(event.target.value)} className="min-h-16" placeholder="Add a note to this task's history." />
                    </Field>
                    <Button
                      size="sm"
                      variant="secondary"
                      className="mt-2"
                      onClick={async () => {
                        if (
                          await run(
                            () => addBuildTaskNote(project, task.id, { kind: "note", text: noteText }, nowIso()),
                            "Note added to task history.",
                          )
                        ) {
                          setNoteText("");
                        }
                      }}
                    >
                      Add note
                    </Button>
                  </div>
                </div>
              </details>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <div className="flex items-center gap-2">
                <Bot className="h-4 w-4 text-accent" aria-hidden />
                <div>
                  <CardTitle>Contextual task guidance</CardTitle>
                  <CardDescription>Gemini explains this task using your actual components, verification steps, and safety context.</CardDescription>
                </div>
              </div>
            </CardHeader>
            <CardContent>
              <BuildAiPanel
                key={task.id}
                project={project}
                kind="task-guidance"
                taskId={task.id}
                buttonLabel="Explain this task"
              />
            </CardContent>
          </Card>
        </>
      ) : null}
    </div>
  );
}
