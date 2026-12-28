"use client";

import { useState } from "react";
import {
  CircleAlert,
  CircleCheck,
  ClipboardList,
  History,
  LifeBuoy,
  ShieldExclamationPoint,
  Sparkles,
  Stethoscope,
  Wrench,
} from "lucide-react";
import type {
  TroubleshootingCause,
  TroubleshootingDiagnostic,
  TroubleshootingRecord,
} from "@/types/blueprint";
import type { EngineeringProject } from "@/types/project";
import { countCausesByCertainty } from "@/lib/blueprint/troubleshooting";
import { formatDate } from "@/lib/utils/format";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  SectionLabel,
} from "@/components/ui/card";
import {
  AiProvenanceBadge,
  EngineProvenanceBadge,
} from "@/components/engineering/badges";
import { CertaintyBadge } from "@/components/blueprint/build-badges";

export interface TroubleshootingPanelProps {
  project: EngineeringProject;
  records: TroubleshootingRecord[];
  activeRecordId: string | null;
  aiBusyRecordId: string | null;
  error: string | null;
  onCreateRecord: (problem: string) => void;
  onSelectRecord: (recordId: string | null) => void;
  onSuggestWithAi: (recordId: string) => void;
  onResolve: (recordId: string, notes: string) => void;
  onOpenTask: (taskId: string) => void;
}

function CauseCard({
  cause,
  project,
  onOpenTask,
}: {
  cause: TroubleshootingCause;
  project: EngineeringProject;
  onOpenTask: (taskId: string) => void;
}) {
  const isAi = cause.id.startsWith("cause-ai-hyp-");
  const relatedTasks = cause.relatedTaskIds
    .map((id) => project.buildBlueprint?.tasks.find((task) => task.id === id))
    .filter((task): task is NonNullable<typeof task> => task != null);

  return (
    <li className="rounded-md border border-line bg-surface-subtle px-3.5 py-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <p className="min-w-0 text-sm font-medium text-ink">{cause.title}</p>
        <div className="flex flex-wrap items-center gap-1.5">
          {isAi ? <AiProvenanceBadge /> : null}
          <CertaintyBadge certainty={cause.certainty} />
        </div>
      </div>
      <p className="mt-1.5 text-xs leading-relaxed text-ink-muted">{cause.explanation}</p>
      {cause.evidence.length > 0 ? (
        <details className="mt-2">
          <summary className="cursor-pointer text-[11px] font-medium text-ink-faint hover:text-ink-muted">
            Evidence ({cause.evidence.length})
          </summary>
          <ul className="mt-1.5 space-y-1">
            {cause.evidence.map((item, index) => (
              <li key={index} className="flex gap-2 text-xs leading-relaxed text-ink-muted">
                <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-ink-faint" aria-hidden />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </details>
      ) : null}
      {relatedTasks.length > 0 ? (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {relatedTasks.slice(0, 3).map((task) => (
            <Button
              key={task.id}
              size="sm"
              variant="ghost"
              onClick={() => onOpenTask(task.id)}
              aria-label={`Open related task: ${task.title}`}
            >
              {task.title}
            </Button>
          ))}
        </div>
      ) : null}
    </li>
  );
}

function DiagnosticList({
  title,
  items,
  icon,
}: {
  title: string;
  items: TroubleshootingDiagnostic[];
  icon: "question" | "step";
}) {
  if (items.length === 0) return null;
  const Icon = icon === "question" ? Stethoscope : Wrench;
  return (
    <div>
      <div className="flex items-center gap-2">
        <Icon className="h-4 w-4 text-info" aria-hidden />
        <h4 className="text-sm font-semibold text-ink">{title}</h4>
      </div>
      <ol className="mt-2 space-y-2">
        {items.map((item, index) => (
          <li
            key={item.id}
            className="rounded-md border border-line bg-surface-subtle px-3 py-2.5"
          >
            <div className="flex gap-2.5">
              <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-sm border border-line bg-surface font-mono text-[10px] text-ink-faint">
                {index + 1}
              </span>
              <div className="min-w-0">
                <p className="text-sm leading-relaxed text-ink">{item.prompt}</p>
                <p className="mt-1.5 text-xs leading-relaxed text-ink-muted">
                  <span className="font-medium text-ink">What it tests: </span>
                  {item.whatItTests}
                </p>
                <p className="mt-1 text-xs leading-relaxed text-ink-muted">
                  <span className="font-medium text-ink">Why it matters: </span>
                  {item.whyItMatters}
                </p>
                {item.safetyNote ? (
                  <p className="mt-1.5 rounded border border-warn/25 bg-warn-soft/40 px-2.5 py-1.5 text-xs leading-relaxed text-ink-muted">
                    <span className="font-medium text-ink">Safety: </span>
                    {item.safetyNote}
                  </p>
                ) : null}
              </div>
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}

export function TroubleshootingPanel({
  project,
  records,
  activeRecordId,
  aiBusyRecordId,
  error,
  onCreateRecord,
  onSelectRecord,
  onSuggestWithAi,
  onResolve,
  onOpenTask,
}: TroubleshootingPanelProps) {
  const [problem, setProblem] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [resolutionDraft, setResolutionDraft] = useState<{ recordId: string; notes: string }>({
    recordId: "",
    notes: "",
  });

  const sorted = [...records].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const activeRecord =
    (activeRecordId ? records.find((record) => record.id === activeRecordId) : null) ??
    sorted[0] ??
    null;
  const resolutionNotes =
    activeRecord && resolutionDraft.recordId === activeRecord.id ? resolutionDraft.notes : "";

  function submitProblem() {
    const trimmed = problem.trim();
    if (trimmed.length < 6) {
      setFormError(
        "Describe the problem in a few words, including which part or behavior is failing.",
      );
      return;
    }
    setFormError(null);
    onCreateRecord(trimmed);
    setProblem("");
  }

  const components = project.blueprint?.components ?? [];
  const componentNames = activeRecord
    ? activeRecord.componentIds
        .map((id) => components.find((component) => component.id === id)?.name)
        .filter((name): name is string => Boolean(name))
    : [];
  const relatedTasks = activeRecord
    ? activeRecord.relatedTaskIds
        .map((id) => project.buildBlueprint?.tasks.find((task) => task.id === id))
        .filter((task): task is NonNullable<typeof task> => task != null)
    : [];
  const counts = activeRecord ? countCausesByCertainty(activeRecord.causes) : null;
  const aiBusy = activeRecord != null && aiBusyRecordId === activeRecord.id;

  return (
    <div className="space-y-5">
      <Card>
        <CardHeader>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <LifeBuoy className="h-4 w-4 text-accent" aria-hidden />
              <CardTitle>Troubleshooting</CardTitle>
              <EngineProvenanceBadge />
            </div>
            <CardDescription>
              Describe what is failing. FORGE matches your description against this project&apos;s
              subsystems, selected components, compatibility results, and build tasks, then gives
              targeted questions and safe diagnostic steps.
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          {!project.blueprint ? (
            <Alert tone="warn" title="Engineering blueprint required">
              Generate the engineering blueprint first so troubleshooting can inspect your project
              architecture, selected components, and compatibility results.
            </Alert>
          ) : null}
          <div>
            <label
              htmlFor="troubleshooting-problem"
              className="font-mono text-[10px] uppercase tracking-[0.16em] text-ink-faint"
            >
              Describe the problem
            </label>
            <textarea
              id="troubleshooting-problem"
              value={problem}
              onChange={(event) => setProblem(event.target.value)}
              rows={3}
              maxLength={1200}
              placeholder='For example: "My rover&apos;s motors are not turning."'
              className="mt-1.5 w-full rounded-md border border-line bg-surface px-3 py-2 text-sm text-ink placeholder:text-ink-faint focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
            />
            {formError ? (
              <p className="mt-1.5 text-xs text-danger" role="alert">
                {formError}
              </p>
            ) : null}
            <div className="mt-2.5 flex flex-wrap items-center gap-2">
              <Button onClick={submitProblem} disabled={!project.blueprint}>
                <Stethoscope className="h-4 w-4" aria-hidden />
                Analyze problem
              </Button>
              <span className="text-xs text-ink-muted">
                Deterministic analysis runs first; AI suggestions are optional and always labelled.
              </span>
            </div>
          </div>
          <p className="rounded-md border border-line bg-surface-subtle px-3 py-2.5 text-xs leading-relaxed text-ink-muted">
            FORGE does not know the root cause without evidence. It distinguishes{" "}
            <span className="font-medium text-ink">confirmed problems</span> (deterministic checks),
            <span className="font-medium text-ink"> plausible causes</span>, and{" "}
            <span className="font-medium text-ink">unverified hypotheses</span>. For electrical,
            mechanical, or aerospace hazards, use qualified supervision and never bypass safety
            devices.
          </p>
          {error ? <Alert tone="warn" title="Troubleshooting error">{error}</Alert> : null}
        </CardContent>
      </Card>

      <div className="grid gap-5 lg:grid-cols-12">
        <Card className="lg:col-span-4">
          <CardHeader className="pb-3 sm:pb-3">
            <div className="flex flex-wrap items-center gap-2">
              <History className="h-4 w-4 text-info" aria-hidden />
              <CardTitle>Saved records ({records.length})</CardTitle>
            </div>
            <CardDescription className="text-xs">
              Stored in this browser with the project.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {sorted.length === 0 ? (
              <p className="text-xs text-ink-faint">
                No troubleshooting records yet. Describe a problem above to create one.
              </p>
            ) : (
              <ul className="space-y-1.5">
                {sorted.map((record) => {
                  const isActive = activeRecord?.id === record.id;
                  return (
                    <li key={record.id}>
                      <button
                        type="button"
                        onClick={() => onSelectRecord(record.id)}
                        aria-current={isActive ? "true" : undefined}
                        className={`w-full rounded-md border px-3 py-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50 ${
                          isActive
                            ? "border-accent/50 bg-accent/10"
                            : "border-line bg-surface-subtle hover:border-line-strong"
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <Badge tone={record.status === "resolved" ? "ok" : "warn"}>
                            {record.status === "resolved" ? "Resolved" : "Open"}
                          </Badge>
                          <span className="font-mono text-[10px] text-ink-faint">
                            {formatDate(record.createdAt)}
                          </span>
                        </div>
                        <p className="mt-1 line-clamp-2 text-xs font-medium text-ink">
                          {record.problem}
                        </p>
                        {record.source === "deterministic-and-ai" ? (
                          <span className="mt-1 inline-flex items-center gap-1 text-[10px] text-accent">
                            <Sparkles className="h-2.5 w-2.5" aria-hidden /> Includes AI suggestions
                          </span>
                        ) : null}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
            {activeRecordId ? (
              <Button
                size="sm"
                variant="ghost"
                className="mt-2"
                onClick={() => onSelectRecord(null)}
              >
                Show most recent record
              </Button>
            ) : null}
          </CardContent>
        </Card>

        <div className="space-y-5 lg:col-span-8">
          {!activeRecord ? (
            <Card>
              <CardContent className="pt-4 sm:pt-5">
                <div className="flex flex-col items-center gap-2 rounded-md border border-dashed border-line px-4 py-8 text-center">
                  <ClipboardList className="h-5 w-5 text-ink-faint" aria-hidden />
                  <p className="text-sm font-medium text-ink">No troubleshooting record selected</p>
                  <p className="max-w-md text-xs leading-relaxed text-ink-muted">
                    Describe a symptom above. FORGE will identify the affected subsystem, relevant
                    components, related compatibility results and build tasks, then list diagnostic
                    questions and safe steps.
                  </p>
                </div>
              </CardContent>
            </Card>
          ) : (
            <>
              <Card>
                <CardHeader className="border-b border-line pb-3 sm:pb-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge tone={activeRecord.status === "resolved" ? "ok" : "warn"}>
                        {activeRecord.status === "resolved" ? "Resolved" : "Open"}
                      </Badge>
                      {activeRecord.subsystemName ? (
                        <Badge tone="info">Subsystem: {activeRecord.subsystemName}</Badge>
                      ) : (
                        <Badge tone="neutral">Subsystem not identified</Badge>
                      )}
                      {activeRecord.source === "deterministic-and-ai" ? (
                        <Badge tone="accent">Deterministic + AI</Badge>
                      ) : (
                        <Badge tone="neutral">Deterministic analysis</Badge>
                      )}
                    </div>
                    <CardTitle as="h3" className="mt-2 text-base">
                      &ldquo;{activeRecord.problem}&rdquo;
                    </CardTitle>
                    <p className="mt-1 text-xs text-ink-muted">
                      Recorded {formatDate(activeRecord.createdAt)} · Updated{" "}
                      {formatDate(activeRecord.updatedAt)}
                    </p>
                  </div>
                </CardHeader>
                <CardContent className="space-y-4 pt-4 sm:pt-4">
                  {activeRecord.supervisionRecommended ? (
                    <Alert tone="warn" title="Qualified supervision recommended">
                      This problem or project involves safety-sensitive electrical, mechanical, or
                      aerospace conditions. Ask a teacher, mentor, or qualified adult to supervise
                      powered tests, and do not attempt steps you are not trained or equipped to do
                      safely.
                    </Alert>
                  ) : null}
                  {activeRecord.safetyNotes.length > 0 ? (
                    <div className="rounded-md border border-warn/30 bg-warn-soft/40 px-3.5 py-3">
                      <p className="flex items-center gap-2 text-xs font-semibold text-ink">
                        <ShieldExclamationPoint className="h-4 w-4 text-warn" aria-hidden />
                        Safety precautions
                      </p>
                      <ul className="mt-1.5 space-y-1">
                        {activeRecord.safetyNotes.map((note, index) => (
                          <li key={index} className="flex gap-2 text-xs leading-relaxed text-ink-muted">
                            <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-warn" aria-hidden />
                            <span>{note}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : null}

                  <div className="rounded-md border border-line bg-surface-subtle px-3.5 py-3">
                    <SectionLabel>Project context inspected</SectionLabel>
                    <div className="mt-2 space-y-2 text-xs leading-relaxed text-ink-muted">
                      <p>
                        <span className="font-medium text-ink">Affected subsystem: </span>
                        {activeRecord.subsystemName ?? "Not matched to a subsystem by keyword — answer the questions below to narrow it."}
                      </p>
                      <p>
                        <span className="font-medium text-ink">Relevant selected components: </span>
                        {componentNames.length > 0 ? componentNames.join(", ") : "None matched."}
                      </p>
                      {relatedTasks.length > 0 ? (
                        <div>
                          <p className="font-medium text-ink">Related build tasks:</p>
                          <div className="mt-1 flex flex-wrap gap-1.5">
                            {relatedTasks.slice(0, 6).map((task) => (
                              <Button
                                key={task.id}
                                size="sm"
                                variant="secondary"
                                onClick={() => onOpenTask(task.id)}
                                aria-label={`Open related task: ${task.title}`}
                              >
                                {task.title}
                              </Button>
                            ))}
                          </div>
                        </div>
                      ) : (
                        <p>No build tasks matched this symptom.</p>
                      )}
                    </div>
                  </div>

                  {activeRecord.conflictingEvidence.length > 0 ? (
                    <Alert tone="warn" title="Conflicting or incomplete evidence">
                      <ul className="mt-1 space-y-1.5">
                        {activeRecord.conflictingEvidence.map((item, index) => (
                          <li key={index} className="flex gap-2 text-xs leading-relaxed">
                            <CircleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warn" aria-hidden />
                            <span>{item}</span>
                          </li>
                        ))}
                      </ul>
                    </Alert>
                  ) : null}
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="pb-3 sm:pb-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <CircleAlert className="h-4 w-4 text-warn" aria-hidden />
                      <CardTitle>Possible causes</CardTitle>
                    </div>
                    <CardDescription>
                      Evidence is separated by certainty. Only a confirmed deterministic problem is
                      labelled confirmed; hypotheses stay unverified until you gather evidence.
                    </CardDescription>
                  </div>
                  {counts ? (
                    <div className="flex flex-wrap gap-1.5">
                      <Badge tone="danger">{counts.confirmed} confirmed</Badge>
                      <Badge tone="warn">{counts.plausible} plausible</Badge>
                      <Badge tone="outline">{counts.unverified} unverified</Badge>
                    </div>
                  ) : null}
                </CardHeader>
                <CardContent className="space-y-4">
                  {(
                    [
                      { certainty: "confirmed", label: "Confirmed problems" },
                      { certainty: "plausible", label: "Plausible causes" },
                      { certainty: "unverified", label: "Unverified hypotheses" },
                    ] as const
                  ).map((group) => {
                    const causes = activeRecord.causes.filter(
                      (cause) => cause.certainty === group.certainty,
                    );
                    if (causes.length === 0) return null;
                    return (
                      <div key={group.certainty}>
                        <SectionLabel>{group.label}</SectionLabel>
                        <ul className="mt-2 space-y-2">
                          {causes.map((cause) => (
                            <CauseCard
                              key={cause.id}
                              cause={cause}
                              project={project}
                              onOpenTask={onOpenTask}
                            />
                          ))}
                        </ul>
                      </div>
                    );
                  })}
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="pb-3 sm:pb-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Stethoscope className="h-4 w-4 text-info" aria-hidden />
                      <CardTitle>Diagnostic questions and safe steps</CardTitle>
                    </div>
                    <CardDescription>
                      Answer the questions first, then use the steps that are safe for your setup.
                      Each step says what it tests so you can narrow the causes.
                    </CardDescription>
                  </div>
                </CardHeader>
                <CardContent className="space-y-4">
                  <DiagnosticList
                    title="Targeted diagnostic questions"
                    items={activeRecord.questions}
                    icon="question"
                  />
                  <DiagnosticList
                    title="Safe diagnostic steps"
                    items={activeRecord.steps}
                    icon="step"
                  />
                </CardContent>
              </Card>

              <Card className="border-accent/30">
                <CardHeader className="pb-3 sm:pb-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Sparkles className="h-4 w-4 text-accent" aria-hidden />
                      <CardTitle>AI hypotheses</CardTitle>
                      <AiProvenanceBadge />
                    </div>
                    <CardDescription>
                      Optional: ask AI for additional hypotheses based only on this project&apos;s
                      data. AI suggestions are never marked confirmed, and unsafe steps are removed.
                    </CardDescription>
                  </div>
                  <Button
                    size="sm"
                    variant="secondary"
                    loading={aiBusy}
                    disabled={!project.blueprint}
                    onClick={() => onSuggestWithAi(activeRecord.id)}
                  >
                    {aiBusy
                      ? "Thinking…"
                      : activeRecord.ai
                        ? "Refresh AI hypotheses"
                        : "Suggest AI hypotheses"}
                  </Button>
                </CardHeader>
                <CardContent className="space-y-3">
                  {activeRecord.ai ? (
                    <>
                      <p className="text-sm leading-relaxed text-ink">{activeRecord.ai.summary}</p>
                      {activeRecord.ai.hypotheses.length > 0 ? (
                        <ul className="space-y-2">
                          {activeRecord.ai.hypotheses.map((hypothesis) => (
                            <li
                              key={hypothesis.id}
                              className="rounded-md border border-accent/20 bg-accent/[0.04] px-3 py-2.5"
                            >
                              <div className="flex flex-wrap items-start justify-between gap-2">
                                <p className="text-sm font-medium text-ink">
                                  AI hypothesis: {hypothesis.title}
                                </p>
                                <CertaintyBadge certainty={hypothesis.certainty} />
                              </div>
                              <p className="mt-1 text-xs leading-relaxed text-ink-muted">
                                {hypothesis.explanation}
                              </p>
                              <p className="mt-1 text-xs leading-relaxed text-ink-faint">
                                Why AI suggested it: {hypothesis.rationale}
                              </p>
                              {hypothesis.safetyNote ? (
                                <p className="mt-1.5 rounded border border-warn/25 bg-warn-soft/40 px-2.5 py-1.5 text-xs leading-relaxed text-ink-muted">
                                  <span className="font-medium text-ink">Safety: </span>
                                  {hypothesis.safetyNote}
                                </p>
                              ) : null}
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p className="text-xs text-ink-muted">
                          The AI returned no additional hypotheses. Use the deterministic causes and
                          diagnostics above.
                        </p>
                      )}
                      <p className="text-[11px] text-ink-faint">
                        AI-generated at {formatDate(activeRecord.ai.generatedAt)}. Verify any AI
                        suggestion against the component documentation before acting on it.
                      </p>
                    </>
                  ) : (
                    <p className="text-xs text-ink-muted">
                      No AI hypotheses requested for this record yet. Deterministic causes,
                      questions, and steps above are available now.
                    </p>
                  )}
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="pb-3 sm:pb-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <CircleCheck className="h-4 w-4 text-ok" aria-hidden />
                      <CardTitle>Resolution</CardTitle>
                    </div>
                    <CardDescription>
                      Record what fixed the problem or what you learned. Resolving a record keeps
                      its diagnostic history.
                    </CardDescription>
                  </div>
                </CardHeader>
                <CardContent className="space-y-3">
                  {activeRecord.status === "resolved" ? (
                    <>
                      <Alert tone="ok" title="Record resolved">
                        {activeRecord.resolutionNotes ??
                          "No resolution notes were recorded for this troubleshooting record."}
                      </Alert>
                      <p className="text-xs text-ink-faint">
                        Updated {formatDate(activeRecord.updatedAt)}. Create a new analysis above if
                        the problem returns.
                      </p>
                    </>
                  ) : (
                    <>
                      <textarea
                        aria-label="Resolution notes"
                        value={resolutionNotes}
                        onChange={(event) =>
                          setResolutionDraft({
                            recordId: activeRecord.id,
                            notes: event.target.value,
                          })
                        }
                        rows={2}
                        maxLength={1000}
                        placeholder="What fixed it, or what did you confirm?"
                        className="w-full rounded-md border border-line bg-surface px-3 py-2 text-sm text-ink placeholder:text-ink-faint focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
                      />
                      <Button onClick={() => onResolve(activeRecord.id, resolutionNotes)}>
                        <CircleCheck className="h-4 w-4" aria-hidden />
                        Mark troubleshooting resolved
                      </Button>
                    </>
                  )}
                </CardContent>
              </Card>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
