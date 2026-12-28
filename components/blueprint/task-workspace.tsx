"use client";

import { useState } from "react";
import {
  ArrowLeft,
  BookOpen,
  Check,
  CircleAlert,
  CircleCheck,
  ExternalLink,
  ListChecks,
  Play,
  RotateCcw,
  ShieldExclamationPoint,
  Sparkles,
  Wrench,
} from "lucide-react";
import type {
  BuildBlueprint,
  BuildTask,
  LearningRequirement,
  TaskNoteKind,
  TaskResourceKind,
} from "@/types/blueprint";
import type { EngineeringProject } from "@/types/project";
import { isTaskCompletionValid } from "@/lib/blueprint/dependencies";
import { formatDate } from "@/lib/utils/format";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, SectionLabel } from "@/components/ui/card";
import {
  AiProvenanceBadge,
  EngineProvenanceBadge,
} from "@/components/engineering/badges";
import {
  CompletedValidityBadge,
  DocumentationBasisBadge,
  TaskStatusBadge,
} from "@/components/blueprint/build-badges";

export interface TaskWorkspaceProps {
  project: EngineeringProject;
  blueprint: BuildBlueprint;
  task: BuildTask;
  onClose: () => void;
  onSelectTask: (taskId: string) => void;
  onStartTask: (taskId: string) => void;
  onCompleteTask: (taskId: string, note?: string) => void;
  onReopenTask: (taskId: string) => void;
  onAddNote: (taskId: string, kind: TaskNoteKind, text: string) => void;
  onRequestGuidance: (taskId: string) => void;
  onOpenLearning: () => void;
  onOpenTroubleshooting: (taskId: string) => void;
  guidanceBusy: boolean;
  guidanceError: string | null;
}

const RESOURCE_GROUP_LABELS: Record<TaskResourceKind, string> = {
  component: "Components",
  tool: "Tools",
  material: "Materials",
  software: "Software",
  skill: "Skills",
};

const RESOURCE_KIND_ORDER: TaskResourceKind[] = [
  "component",
  "tool",
  "material",
  "software",
  "skill",
];

function ResourceAvailability({ available }: { available: boolean | null }) {
  if (available === true) return <span className="text-ok">Available</span>;
  if (available === false) return <span className="text-warn">Not listed / to check</span>;
  return <span className="text-ink-faint">Check yourself</span>;
}

function BulletList({ items, tone = "muted" }: { items: string[]; tone?: "muted" | "warn" }) {
  if (items.length === 0) return <p className="text-xs text-ink-faint">None listed.</p>;
  return (
    <ul className="space-y-1.5">
      {items.map((item, index) => (
        <li
          key={`${index}-${item.slice(0, 24)}`}
          className="flex gap-2 text-sm leading-relaxed text-ink-muted"
        >
          <span
            className={`mt-2 h-1 w-1 shrink-0 rounded-full ${tone === "warn" ? "bg-warn" : "bg-ink-faint"}`}
            aria-hidden
          />
          <span>{item}</span>
        </li>
      ))}
    </ul>
  );
}

export function TaskWorkspace({
  project,
  blueprint,
  task,
  onClose,
  onSelectTask,
  onStartTask,
  onCompleteTask,
  onReopenTask,
  onAddNote,
  onRequestGuidance,
  onOpenLearning,
  onOpenTroubleshooting,
  guidanceBusy,
  guidanceError,
}: TaskWorkspaceProps) {
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [confirmChecked, setConfirmChecked] = useState(false);
  const [completionNote, setCompletionNote] = useState("");
  const [noteText, setNoteText] = useState("");
  const [noteError, setNoteError] = useState<string | null>(null);

  const stage = blueprint.stages.find((item) => item.taskIds.includes(task.id)) ?? null;
  const prerequisites = task.prerequisiteTaskIds
    .map((id) => blueprint.tasks.find((item) => item.id === id))
    .filter((item): item is BuildTask => item != null);
  const dependents = blueprint.tasks.filter((item) => item.prerequisiteTaskIds.includes(task.id));
  const learning = task.learningRequirementIds
    .map((id) => blueprint.learningPathway.find((item) => item.id === id))
    .filter((item): item is LearningRequirement => item != null);
  const completedValid = task.status === "completed" && isTaskCompletionValid(task);
  const validity = task.completedValidity ?? "still-valid";

  function submitNote(kind: TaskNoteKind) {
    const trimmed = noteText.trim();
    if (!trimmed) {
      setNoteError("Enter a note or issue description first.");
      return;
    }
    setNoteError(null);
    onAddNote(task.id, kind, trimmed);
    setNoteText("");
  }

  function submitCompletion() {
    if (!confirmChecked) return;
    onCompleteTask(task.id, completionNote.trim() || undefined);
    setConfirmOpen(false);
    setConfirmChecked(false);
    setCompletionNote("");
  }

  return (
    <Card className="border-accent/40">
      <CardHeader className="border-b border-line pb-3 sm:pb-3">
        <div className="min-w-0 flex-1">
          <button
            type="button"
            onClick={onClose}
            className="mb-2 inline-flex items-center gap-1.5 text-xs font-medium text-ink-muted hover:text-ink"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden />
            Back to build plan
          </button>
          <div className="flex flex-wrap items-center gap-1.5">
            <TaskStatusBadge status={task.status} />
            {task.status === "completed" ? <CompletedValidityBadge validity={validity} /> : null}
            {task.status === "completed" && !completedValid ? (
              <Badge tone="warn">Outstanding</Badge>
            ) : null}
            <Badge tone="outline">{task.scope.replace(/-/g, " ")}</Badge>
          </div>
          <CardTitle as="h3" className="mt-2 text-base">
            {task.title}
          </CardTitle>
          <p className="mt-1 text-xs text-ink-muted">
            {stage ? `Stage: ${stage.title}` : "Stage not found"}
            {task.subsystemName ? ` · Subsystem: ${task.subsystemName}` : ""} · Estimate:{" "}
            {task.estimatedDuration}
          </p>
        </div>
        <div className="flex flex-col items-end gap-1.5">
          <DocumentationBasisBadge basis={task.documentationBasis} />
          <Badge tone="neutral" className="normal-case tracking-normal">
            {project.experienceLevel}
          </Badge>
        </div>
      </CardHeader>
      <CardContent className="space-y-5 pt-4 sm:pt-4">
        {task.status === "blocked" ? (
          <Alert tone="warn" title="Blocked by prerequisites">
            Complete the prerequisite tasks listed below before starting this task. Missing or
            invalidated prerequisites are shown explicitly.
          </Alert>
        ) : null}
        {task.status === "completed" && task.completedValidity && task.completedValidity !== "still-valid" ? (
          <Alert
            tone={task.completedValidity === "requires-verification" ? "warn" : "danger"}
            title={`Completed work: ${validity.replace(/-/g, " ")}`}
          >
            {task.validityReason ??
              "A project change affects this completed task. Review it before relying on the work."}
          </Alert>
        ) : null}

        <section>
          <SectionLabel>Purpose</SectionLabel>
          <p className="mt-1.5 text-sm leading-relaxed text-ink-muted">{task.purpose}</p>
        </section>

        <section>
          <SectionLabel>Prerequisites</SectionLabel>
          {prerequisites.length === 0 ? (
            <p className="mt-1.5 text-sm text-ink-muted">
              No prerequisite tasks. This task can begin as soon as it is ready.
            </p>
          ) : (
            <ul className="mt-2 space-y-1.5">
              {prerequisites.map((prerequisite) => (
                <li key={prerequisite.id}>
                  <button
                    type="button"
                    onClick={() => onSelectTask(prerequisite.id)}
                    className="flex w-full flex-wrap items-center justify-between gap-2 rounded-md border border-line bg-surface-subtle px-3 py-2 text-left text-xs text-ink hover:border-line-strong"
                  >
                    <span className="font-medium">{prerequisite.title}</span>
                    <TaskStatusBadge status={prerequisite.status} />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section>
          <SectionLabel>Procedure</SectionLabel>
          <ol className="mt-2 space-y-2">
            {task.instructions.map((instruction, index) => (
              <li key={index} className="flex gap-2.5 text-sm leading-relaxed text-ink-muted">
                <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-sm border border-line bg-surface-raised font-mono text-[10px] text-ink-faint">
                  {index + 1}
                </span>
                <span>{instruction}</span>
              </li>
            ))}
          </ol>
        </section>

        <section className="rounded-md border border-line bg-surface-subtle p-3.5">
          <SectionLabel>Expected result</SectionLabel>
          <p className="mt-1.5 text-sm leading-relaxed text-ink">{task.expectedResult}</p>
          <div className="mt-3 border-t border-line pt-3">
            <SectionLabel>Completion criteria</SectionLabel>
            <ul className="mt-2 space-y-1.5">
              {task.completionCriteria.map((criterion, index) => (
                <li key={index} className="flex gap-2 text-sm leading-relaxed text-ink-muted">
                  <CircleCheck className="mt-0.5 h-4 w-4 shrink-0 text-ok/80" aria-hidden />
                  <span>{criterion}</span>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section>
          <div className="flex items-center gap-2">
            <Wrench className="h-4 w-4 text-info" aria-hidden />
            <h4 className="text-sm font-semibold text-ink">Required resources</h4>
          </div>
          <div className="mt-2 space-y-3">
            {RESOURCE_KIND_ORDER.map((kind) => {
              const resources = task.resources.filter((resource) => resource.kind === kind);
              if (resources.length === 0) return null;
              return (
                <div key={kind}>
                  <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-ink-faint">
                    {RESOURCE_GROUP_LABELS[kind]}
                  </p>
                  <ul className="mt-1 space-y-1">
                    {resources.map((resource, index) => (
                      <li
                        key={`${resource.name}-${index}`}
                        className="flex flex-wrap items-baseline justify-between gap-2 text-sm text-ink-muted"
                      >
                        <span>
                          {resource.name}
                          {resource.quantity && resource.quantity > 1 ? ` ×${resource.quantity}` : ""}
                          {resource.note ? (
                            <span className="block text-xs text-ink-faint">{resource.note}</span>
                          ) : null}
                        </span>
                        <span className="font-mono text-[10px] uppercase tracking-[0.08em]">
                          <ResourceAvailability available={resource.available} />
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })}
            {task.resources.length === 0 ? (
              <p className="text-xs text-ink-faint">No specific resources are required for this task.</p>
            ) : null}
          </div>
        </section>

        <section>
          <div className="flex items-center gap-2">
            <ListChecks className="h-4 w-4 text-info" aria-hidden />
            <h4 className="text-sm font-semibold text-ink">Verification</h4>
          </div>
          <div className="mt-2 space-y-2">
            <ol className="space-y-1.5">
              {task.verification.procedure.map((step, index) => (
                <li key={index} className="flex gap-2 text-sm leading-relaxed text-ink-muted">
                  <span className="font-mono text-xs text-ink-faint">{index + 1}.</span>
                  <span>{step}</span>
                </li>
              ))}
            </ol>
            <p className="rounded border border-ok/25 bg-ok-soft/40 px-3 py-2 text-xs leading-relaxed text-ink-muted">
              <span className="font-medium text-ink">Expected observation: </span>
              {task.verification.expectedObservation}
            </p>
            {task.verification.failureConditions.length > 0 ? (
              <div>
                <SectionLabel>Failure conditions</SectionLabel>
                <div className="mt-1.5">
                  <BulletList items={task.verification.failureConditions} tone="warn" />
                </div>
              </div>
            ) : null}
            {task.verification.troubleshooting.length > 0 ? (
              <div>
                <SectionLabel>If it fails</SectionLabel>
                <div className="mt-1.5">
                  <BulletList items={task.verification.troubleshooting} />
                </div>
              </div>
            ) : null}
          </div>
        </section>

        <div className="grid gap-4 md:grid-cols-2">
          <section>
            <div className="flex items-center gap-2">
              <CircleAlert className="h-4 w-4 text-warn" aria-hidden />
              <h4 className="text-sm font-semibold text-ink">Common problems</h4>
            </div>
            <div className="mt-2">
              <BulletList items={task.commonProblems} />
            </div>
          </section>
          <section>
            <div className="flex items-center gap-2">
              <ShieldExclamationPoint className="h-4 w-4 text-warn" aria-hidden />
              <h4 className="text-sm font-semibold text-ink">Safety considerations</h4>
            </div>
            <div className="mt-2">
              <BulletList items={task.safetyConsiderations} tone="warn" />
            </div>
          </section>
        </div>

        {task.missingInformation.length > 0 ? (
          <Alert tone="warn" title="Missing or unverified information">
            <ul className="mt-1 space-y-1.5">
              {task.missingInformation.map((item, index) => (
                <li key={index} className="flex gap-2 text-xs leading-relaxed">
                  <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-warn" aria-hidden />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </Alert>
        ) : null}

        <details className="rounded-md border border-line bg-surface-subtle px-3.5 py-3">
          <summary className="cursor-pointer text-xs font-medium text-ink-muted hover:text-ink">
            Documentation basis, sources, and verification notes
          </summary>
          <div className="mt-2 space-y-1.5">
            {task.documentationNotes.map((note, index) => (
              <p key={index} className="text-xs leading-relaxed text-ink-muted">
                {note}
              </p>
            ))}
          </div>
        </details>

        <section>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <BookOpen className="h-4 w-4 text-info" aria-hidden />
              <h4 className="text-sm font-semibold text-ink">Learning resources</h4>
            </div>
            <Button size="sm" variant="ghost" onClick={onOpenLearning}>
              Open learning pathway
              <ExternalLink className="h-3 w-3" aria-hidden />
            </Button>
          </div>
          {learning.length === 0 ? (
            <p className="mt-2 text-xs text-ink-faint">
              No learning concept is linked to this task yet.
            </p>
          ) : (
            <ul className="mt-2 space-y-2">
              {learning.map((requirement) => (
                <li
                  key={requirement.id}
                  className="rounded-md border border-line bg-surface-subtle px-3 py-2"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-medium text-ink">{requirement.concept}</span>
                    <Badge tone="outline">{requirement.difficulty}</Badge>
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-ink-muted">
                    {requirement.whyItMatters}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </section>

        {dependents.length > 0 ? (
          <section>
            <SectionLabel>Tasks unlocked by this task</SectionLabel>
            <ul className="mt-2 space-y-1.5">
              {dependents.map((dependent) => (
                <li key={dependent.id}>
                  <button
                    type="button"
                    onClick={() => onSelectTask(dependent.id)}
                    className="flex w-full flex-wrap items-center justify-between gap-2 rounded-md border border-line bg-surface-subtle px-3 py-2 text-left text-xs text-ink hover:border-line-strong"
                  >
                    <span className="font-medium">{dependent.title}</span>
                    <TaskStatusBadge status={dependent.status} />
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {/* Additive AI guidance */}
        <section className="rounded-md border border-accent/30 bg-accent/[0.04] p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-accent" aria-hidden />
              <h4 className="text-sm font-semibold text-ink">AI explanation</h4>
              <AiProvenanceBadge />
            </div>
            <Button
              size="sm"
              variant="secondary"
              loading={guidanceBusy}
              onClick={() => onRequestGuidance(task.id)}
            >
              {guidanceBusy
                ? "Generating guidance…"
                : task.aiGuidance
                  ? "Refresh AI guidance"
                  : "Explain this task with AI"}
            </Button>
          </div>
          <p className="mt-1.5 text-xs leading-relaxed text-ink-muted">
            Optional AI guidance adds explanations and safe tips using this project&apos;s data. The
            deterministic procedure, completion criteria, resources, and status above stay
            authoritative and are never changed by AI.
          </p>
          {guidanceError ? (
            <Alert tone="warn" className="mt-2.5" title="AI guidance failed">
              {guidanceError} The deterministic instructions above are unchanged.
            </Alert>
          ) : null}
          {task.aiGuidance ? (
            <div className="mt-3 space-y-2.5 border-t border-accent/20 pt-3">
              <p className="text-sm font-medium leading-relaxed text-ink">
                {task.aiGuidance.summary}
              </p>
              <p className="text-xs leading-relaxed text-ink-muted">
                <span className="font-medium text-ink">Why it matters: </span>
                {task.aiGuidance.whyItMatters}
              </p>
              {[
                { label: "AI procedure", items: task.aiGuidance.procedure },
                { label: "Verification checks", items: task.aiGuidance.verificationSteps },
                { label: "Common problems", items: task.aiGuidance.commonProblems },
                { label: "Safety notes", items: task.aiGuidance.safetyNotes },
              ].map((group) =>
                group.items.length > 0 ? (
                  <div key={group.label}>
                    <SectionLabel>{group.label}</SectionLabel>
                    <div className="mt-1">
                      <BulletList items={group.items} />
                    </div>
                  </div>
                ) : null,
              )}
              <p className="text-[11px] text-ink-faint">
                AI-generated guidance. Check any detail against the component documentation before
                acting on it.
              </p>
            </div>
          ) : null}
        </section>

        <section>
          <SectionLabel>Notes and recorded issues</SectionLabel>
          {task.notes.length === 0 ? (
            <p className="mt-1.5 text-xs text-ink-faint">No notes or issues recorded yet.</p>
          ) : (
            <ul className="mt-2 space-y-2">
              {task.notes.map((note) => (
                <li
                  key={note.id}
                  className="rounded-md border border-line bg-surface-subtle px-3 py-2 text-xs"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone={note.kind === "issue" ? "warn" : "neutral"}>
                      {note.kind === "issue" ? "Issue" : "Note"}
                    </Badge>
                    <span className="font-mono text-[10px] text-ink-faint">
                      {formatDate(note.createdAt)}
                    </span>
                  </div>
                  <p className="mt-1 whitespace-pre-wrap leading-relaxed text-ink-muted">
                    {note.text}
                  </p>
                </li>
              ))}
            </ul>
          )}
          <div className="mt-3 space-y-2">
            <textarea
              aria-label="Note or issue description"
              value={noteText}
              onChange={(event) => setNoteText(event.target.value)}
              rows={2}
              maxLength={1000}
              placeholder="Record an observation, measurement, or problem you hit…"
              className="w-full rounded-md border border-line bg-surface px-3 py-2 text-sm text-ink placeholder:text-ink-faint focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
            />
            {noteError ? (
              <p className="text-xs text-danger" role="alert">
                {noteError}
              </p>
            ) : null}
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="secondary" onClick={() => submitNote("note")}>
                Add note
              </Button>
              <Button size="sm" variant="secondary" onClick={() => submitNote("issue")}>
                Record issue
              </Button>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => onOpenTroubleshooting(task.id)}
              >
                Troubleshoot this task
              </Button>
            </div>
          </div>
        </section>

        {/* Student-controlled status actions */}
        <section className="border-t border-line pt-4">
          {task.status === "ready" ? (
            <div className="flex flex-wrap items-center gap-2">
              <Button onClick={() => onStartTask(task.id)}>
                <Play className="h-4 w-4" aria-hidden />
                Start task
              </Button>
              <span className="text-xs text-ink-muted">
                Starting the task makes it the active step. You can complete it after doing the work.
              </span>
            </div>
          ) : null}
          {task.status === "in-progress" ? (
            <div>
              {!confirmOpen ? (
                <div className="flex flex-wrap items-center gap-2">
                  <Button onClick={() => setConfirmOpen(true)}>
                    <Check className="h-4 w-4" aria-hidden />
                    Mark task complete
                  </Button>
                  <span className="text-xs text-ink-muted">
                    Tasks are never completed automatically. You will confirm completion.
                  </span>
                </div>
              ) : (
                <div className="space-y-3 rounded-md border border-ok/35 bg-ok-soft/30 p-3.5">
                  <p className="text-sm font-medium text-ink">
                    Confirm you completed this task and met its completion criteria.
                  </p>
                  <label className="flex cursor-pointer items-start gap-2.5 text-sm leading-relaxed text-ink">
                    <input
                      type="checkbox"
                      checked={confirmChecked}
                      onChange={(event) => setConfirmChecked(event.target.checked)}
                      className="mt-0.5 h-4 w-4 accent-[var(--color-accent)]"
                    />
                    <span>
                      I confirm I completed this task and met its completion criteria.
                    </span>
                  </label>
                  <textarea
                    aria-label="Completion note (optional)"
                    value={completionNote}
                    onChange={(event) => setCompletionNote(event.target.value)}
                    rows={2}
                    maxLength={500}
                    placeholder="Optional: what you observed or measured…"
                    className="w-full rounded-md border border-line bg-surface px-3 py-2 text-sm text-ink placeholder:text-ink-faint focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
                  />
                  <div className="flex flex-wrap gap-2">
                    <Button disabled={!confirmChecked} onClick={submitCompletion}>
                      <Check className="h-4 w-4" aria-hidden />
                      Confirm completion
                    </Button>
                    <Button
                      variant="secondary"
                      onClick={() => {
                        setConfirmOpen(false);
                        setConfirmChecked(false);
                      }}
                    >
                      Cancel
                    </Button>
                  </div>
                </div>
              )}
            </div>
          ) : null}
          {task.status === "completed" ? (
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="secondary" onClick={() => onReopenTask(task.id)}>
                <RotateCcw className="h-4 w-4" aria-hidden />
                Reopen task
              </Button>
              <span className="text-xs text-ink-muted">
                Reopening returns the task to the plan without erasing its notes or history.
              </span>
            </div>
          ) : null}
          {task.status === "blocked" ? (
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone="warn">Blocked</Badge>
              <span className="text-xs text-ink-muted">
                This task becomes ready automatically when every prerequisite is completed and still
                valid.
              </span>
            </div>
          ) : null}
          {task.status === "not-started" ? (
            <p className="text-xs text-ink-muted">
              This task has not been started. It becomes ready once its prerequisites are complete.
            </p>
          ) : null}
          <div className="mt-3 flex flex-wrap items-center gap-1.5">
            <EngineProvenanceBadge />
            <span className="text-[11px] text-ink-faint">
              Status transitions, prerequisites, and progress are handled deterministically.
            </span>
          </div>
        </section>
      </CardContent>
    </Card>
  );
}
