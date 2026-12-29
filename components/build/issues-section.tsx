"use client";

import { useState } from "react";
import { Bot, LifeBuoy, Plus } from "lucide-react";
import type { EngineeringProject } from "@/types/project";
import type { EngineeringIssue, IssueSeverity } from "@/types/build";
import { ensureBuildWorkspace } from "@/lib/build/workspace";
import {
  addIssueAttempt,
  attachIssueAiAnalysis,
  createEngineeringIssue,
  resolveEngineeringIssue,
  updateIssueStatus,
} from "@/lib/build/issues";
import { nowIso } from "@/lib/utils/id";
import { commitProjectChange, type ProjectChangeHandler } from "@/lib/utils/project-change";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, Input, Select, Textarea } from "@/components/ui/form";
import {
  BuildAiPanel,
  InlineError,
  InlineNotice,
  IssueSeverityBadge,
  IssueStatusBadge,
  SectionIntro,
  formatDateTime,
} from "./shared-ui";

export interface IssuesSectionProps {
  project: EngineeringProject;
  onProjectChange: ProjectChangeHandler;
  onNotice?: (message: string) => void;
}

function IssueCard({
  project,
  issue,
  onProjectChange,
  onNotice,
}: {
  project: EngineeringProject;
  issue: EngineeringIssue;
  onProjectChange: ProjectChangeHandler;
  onNotice?: (message: string) => void;
}) {
  const workspace = ensureBuildWorkspace(project);
  const task = issue.taskId ? project.buildBlueprint?.tasks.find((item) => item.id === issue.taskId) ?? null : null;
  const component = issue.componentId ? project.blueprint?.components.find((item) => item.id === issue.componentId) ?? null : null;
  const subsystem = issue.subsystemId ? project.blueprint?.subsystems.find((item) => item.id === issue.subsystemId) ?? null : null;
  const test = issue.relatedTestId ? workspace.tests.find((item) => item.id === issue.relatedTestId) ?? null : null;
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [attemptText, setAttemptText] = useState("");
  const [attemptOutcome, setAttemptOutcome] = useState("");
  const [resolution, setResolution] = useState("");
  const [showAi, setShowAi] = useState(false);

  async function run(action: () => EngineeringProject, message: string) {
    setError(null);
    setNotice(null);
    try {
      const saved = await commitProjectChange(onProjectChange, action());
      if (!saved) {
        setError("FORGE could not save this issue update in your browser. Your previous saved version is unchanged.");
        return false;
      }
      setNotice(message);
      onNotice?.(message);
      return true;
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "FORGE could not update the issue.");
      return false;
    }
  }

  return (
    <article className="rounded-lg border border-line bg-surface p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <h4 className="text-sm font-semibold text-ink">{issue.title}</h4>
            <IssueSeverityBadge severity={issue.severity} />
            <IssueStatusBadge status={issue.status} />
          </div>
          <p className="mt-1 text-xs text-ink-faint">
            Reported {formatDateTime(issue.createdAt)}
            {task ? ` · Task: ${task.title}` : ""}
            {component ? ` · Component: ${component.name}` : ""}
            {subsystem ? ` · Subsystem: ${subsystem.name}` : ""}
            {test ? ` · Test: ${test.name}` : ""}
          </p>
        </div>
        <Button
          size="sm"
          variant="ghost"
          aria-label={`Ask AI to diagnose issue ${issue.title}`}
          onClick={() => setShowAi((value) => !value)}
        >
          <Bot className="h-3.5 w-3.5" aria-hidden />
          Help diagnose
        </Button>
      </div>
      <p className="mt-2 text-sm leading-relaxed text-ink">{issue.description}</p>
      {issue.evidence ? <p className="mt-1.5 text-xs leading-relaxed text-ink-muted"><span className="font-medium text-ink">Evidence:</span> {issue.evidence}</p> : null}
      {issue.possibleCauses.length > 0 ? (
        <div className="mt-2">
          <p className="text-xs font-medium text-ink">Initial possible causes (unconfirmed)</p>
          <ul className="mt-1 list-disc space-y-0.5 pl-4 text-xs text-ink-muted">
            {issue.possibleCauses.map((cause) => (
              <li key={cause}>{cause}</li>
            ))}
          </ul>
        </div>
      ) : null}

      {issue.attempts.length > 0 ? (
        <div className="mt-3">
          <p className="text-xs font-medium text-ink">Troubleshooting attempts</p>
          <ol className="mt-1.5 space-y-2">
            {issue.attempts.map((attempt, index) => (
              <li key={attempt.id} className="rounded-md border border-line bg-surface-subtle px-3 py-2 text-xs">
                <p className="font-medium text-ink">
                  Attempt {index + 1} · {formatDateTime(attempt.at)}
                </p>
                <p className="mt-1 leading-relaxed text-ink-muted">{attempt.text}</p>
                {attempt.outcome ? <p className="mt-1 text-ink-faint">Outcome: {attempt.outcome}</p> : null}
              </li>
            ))}
          </ol>
        </div>
      ) : null}

      {issue.status === "resolved" ? (
        <Alert tone="ok" className="mt-3" title="Resolved">
          {issue.resolution}
          <div className="mt-2">
            <Button
              size="sm"
              variant="secondary"
              onClick={() => void run(() => updateIssueStatus(project, issue.id, "investigating", nowIso()).project, "Issue reopened for investigation.")}
            >
              Reopen issue
            </Button>
          </div>
        </Alert>
      ) : (
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <div className="rounded-md border border-line bg-surface-subtle p-3">
            <p className="text-xs font-semibold text-ink">Record a troubleshooting attempt</p>
            <Field label="What did you try?" htmlFor={`issue-attempt-${issue.id}`} className="mt-2">
              <Textarea id={`issue-attempt-${issue.id}`} value={attemptText} onChange={(event) => setAttemptText(event.target.value)} className="min-h-16" placeholder="e.g. Measured supply voltage at the driver input" />
            </Field>
            <Field label="Outcome observed" htmlFor={`issue-outcome-${issue.id}`} optional className="mt-2">
              <Input id={`issue-outcome-${issue.id}`} value={attemptOutcome} onChange={(event) => setAttemptOutcome(event.target.value)} placeholder="e.g. 5.8 V, within expected range" />
            </Field>
            <Button
              size="sm"
              variant="secondary"
              className="mt-2"
              onClick={async () => {
                if (await run(() => addIssueAttempt(project, issue.id, { text: attemptText, outcome: attemptOutcome }, nowIso()).project, "Troubleshooting attempt added.")) {
                  setAttemptText("");
                  setAttemptOutcome("");
                }
              }}
            >
              Add attempt
            </Button>
          </div>
          <div className="rounded-md border border-line bg-surface-subtle p-3">
            <p className="text-xs font-semibold text-ink">Resolve the issue</p>
            <Field label="Resolution" htmlFor={`issue-resolution-${issue.id}`} className="mt-2">
              <Textarea id={`issue-resolution-${issue.id}`} value={resolution} onChange={(event) => setResolution(event.target.value)} className="min-h-16" placeholder="What fixed the problem, and what evidence confirms it?" />
            </Field>
            <div className="mt-2 flex flex-wrap gap-2">
              <Button
                size="sm"
                onClick={async () => {
                  if (await run(() => resolveEngineeringIssue(project, issue.id, resolution, nowIso()).project, "Issue marked resolved.")) {
                    setResolution("");
                  }
                }}
              >
                Mark resolved
              </Button>
              <Button size="sm" variant="ghost" onClick={() => void run(() => updateIssueStatus(project, issue.id, "deferred", nowIso()).project, "Issue deferred.")}>
                Defer
              </Button>
            </div>
          </div>
        </div>
      )}

      <InlineError message={error} />
      <InlineNotice message={notice} />
      {showAi ? (
        <div className="mt-3">
          <BuildAiPanel
            key={`issue-ai-${issue.id}`}
            project={project}
            kind="issue-diagnosis"
            issueId={issue.id}
            analysis={issue.aiAnalysis ?? null}
            buttonLabel="Ask for diagnostic help"
            onAnalysis={(analysis) => {
              try {
                void commitProjectChange(
                  onProjectChange,
                  attachIssueAiAnalysis(project, issue.id, analysis, nowIso()),
                );
              } catch {
                // Keep the analysis visible even if saving fails.
              }
            }}
          />
        </div>
      ) : null}
    </article>
  );
}

export function IssuesSection({ project, onProjectChange, onNotice }: IssuesSectionProps) {
  const workspace = ensureBuildWorkspace(project);
  const tasks = project.buildBlueprint?.tasks ?? [];
  const components = project.blueprint?.components ?? [];
  const subsystems = project.blueprint?.subsystems ?? [];
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [severity, setSeverity] = useState<IssueSeverity>("medium");
  const [taskId, setTaskId] = useState("");
  const [componentId, setComponentId] = useState("");
  const [subsystemId, setSubsystemId] = useState("");
  const [relatedTestId, setRelatedTestId] = useState("");
  const [relatedComparisonId, setRelatedComparisonId] = useState("");
  const [measurementIds, setMeasurementIds] = useState<string[]>([]);
  const [evidence, setEvidence] = useState("");
  const [possibleCauses, setPossibleCauses] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function handleCreate(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setNotice(null);
    try {
      const result = createEngineeringIssue(
        project,
        {
          title,
          description,
          severity,
          taskId: taskId || null,
          componentId: componentId || null,
          subsystemId: subsystemId || null,
          relatedTestId: relatedTestId || null,
          relatedComparisonId: relatedComparisonId || null,
          measurementIds,
          evidence,
          possibleCauses,
        },
        nowIso(),
      );
      const saved = await commitProjectChange(onProjectChange, result.project);
      if (!saved) {
        setError("FORGE could not save the new issue in your browser. Your previous saved version is unchanged.");
        return;
      }
      const message = `Issue reported: ${result.issue.title}.`;
      setNotice(message);
      onNotice?.(message);
      setTitle("");
      setDescription("");
      setEvidence("");
      setPossibleCauses("");
      setMeasurementIds([]);
      setSeverity("medium");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "FORGE could not report the issue.");
    }
  }

  const issues = [...workspace.issues].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));

  return (
    <div className="space-y-4">
      <SectionIntro title="Issues and troubleshooting">
        Report what is not working, gather evidence, try a safe diagnostic sequence, and record what resolves it. The AI
        assistant uses the full project context and presents causes only as possible or unverified.
      </SectionIntro>
      <InlineError message={error} />
      <InlineNotice message={notice} />
      <Alert tone="warn" title="Safety first for troubleshooting">
        Do not open batteries, touch mains circuits, bypass safety devices, or short-circuit connections. Use qualified
        supervision and manufacturer documentation for powered tests.
      </Alert>

      <Card>
        <CardHeader>
          <div>
            <CardTitle>Report an engineering issue</CardTitle>
            <CardDescription>Link the issue to the task, component, subsystem, test, comparison, or measurements it concerns.</CardDescription>
          </div>
        </CardHeader>
        <CardContent>
          <form onSubmit={(event) => void handleCreate(event)} className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Issue title" htmlFor="issue-title">
                <Input id="issue-title" value={title} onChange={(event) => setTitle(event.target.value)} placeholder="e.g. Left motor does not turn" />
              </Field>
              <Field label="Severity" htmlFor="issue-severity">
                <Select id="issue-severity" value={severity} onChange={(event) => setSeverity(event.target.value as IssueSeverity)}>
                  <option value="low">Low</option>
                  <option value="medium">Medium</option>
                  <option value="high">High</option>
                  <option value="critical">Critical</option>
                </Select>
              </Field>
            </div>
            <Field label="Issue description" htmlFor="issue-description">
              <Textarea id="issue-description" value={description} onChange={(event) => setDescription(event.target.value)} placeholder="What happened, when, and what did you expect instead?" />
            </Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Related task" htmlFor="issue-task" optional>
                <Select id="issue-task" value={taskId} onChange={(event) => setTaskId(event.target.value)}>
                  <option value="">None</option>
                  {tasks.map((item) => (
                    <option key={item.id} value={item.id}>{item.title}</option>
                  ))}
                </Select>
              </Field>
              <Field label="Related subsystem" htmlFor="issue-subsystem" optional>
                <Select id="issue-subsystem" value={subsystemId} onChange={(event) => setSubsystemId(event.target.value)}>
                  <option value="">None</option>
                  {subsystems.map((item) => (
                    <option key={item.id} value={item.id}>{item.name}</option>
                  ))}
                </Select>
              </Field>
              <Field label="Related component" htmlFor="issue-component" optional>
                <Select id="issue-component" value={componentId} onChange={(event) => setComponentId(event.target.value)}>
                  <option value="">None</option>
                  {components.map((item) => (
                    <option key={item.id} value={item.id}>{item.name}</option>
                  ))}
                </Select>
              </Field>
              <Field label="Related physical test" htmlFor="issue-test" optional>
                <Select id="issue-test" value={relatedTestId} onChange={(event) => setRelatedTestId(event.target.value)}>
                  <option value="">None</option>
                  {workspace.tests.map((item) => (
                    <option key={item.id} value={item.id}>{item.name}</option>
                  ))}
                </Select>
              </Field>
              <Field label="Related simulation comparison" htmlFor="issue-comparison" optional>
                <Select id="issue-comparison" value={relatedComparisonId} onChange={(event) => setRelatedComparisonId(event.target.value)}>
                  <option value="">None</option>
                  {workspace.comparisons.map((item) => (
                    <option key={item.id} value={item.id}>{item.experiments.map((experiment) => experiment.experimentName).join(" vs ")}</option>
                  ))}
                </Select>
              </Field>
              <Field label="Linked measurements" htmlFor="issue-measurements" optional hint="Hold Ctrl/Cmd for multiple.">
                <select
                  id="issue-measurements"
                  multiple
                  value={measurementIds}
                  onChange={(event) => setMeasurementIds(Array.from(event.target.selectedOptions).map((option) => option.value))}
                  className="min-h-16 w-full rounded-md border border-line bg-surface-subtle px-3 py-2 text-sm text-ink focus:border-accent/60 focus:outline-none"
                >
                  {workspace.measurements.map((item) => (
                    <option key={item.id} value={item.id}>{item.name}: {item.value} {item.unit}</option>
                  ))}
                </select>
              </Field>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Evidence" htmlFor="issue-evidence" optional>
                <Textarea id="issue-evidence" value={evidence} onChange={(event) => setEvidence(event.target.value)} className="min-h-16" placeholder="What did you observe, hear, smell, measure, or see?" />
              </Field>
              <Field label="Possible causes to investigate" htmlFor="issue-causes" optional hint="One per line. These are unconfirmed.">
                <Textarea id="issue-causes" value={possibleCauses} onChange={(event) => setPossibleCauses(event.target.value)} className="min-h-16" />
              </Field>
            </div>
            <Button type="submit">
              <Plus className="h-4 w-4" aria-hidden />
              Report issue
            </Button>
          </form>
        </CardContent>
      </Card>

      <div className="space-y-3">
        <h3 className="flex items-center gap-1.5 text-sm font-semibold text-ink">
          <LifeBuoy className="h-4 w-4 text-accent" aria-hidden />
          Tracked issues ({issues.length})
        </h3>
        {issues.length === 0 ? (
          <p className="rounded-md border border-dashed border-line px-3 py-3 text-sm text-ink-muted">No issues reported yet. When something does not work, report it here before changing components blindly.</p>
        ) : (
          issues.map((issue) => <IssueCard key={issue.id} project={project} issue={issue} onProjectChange={onProjectChange} onNotice={onNotice} />)
        )}
      </div>
    </div>
  );
}
