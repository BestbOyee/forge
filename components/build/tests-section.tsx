"use client";

import { useState } from "react";
import { Bot, Plus, RotateCcw, Trash2 } from "lucide-react";
import type { EngineeringProject } from "@/types/project";
import type { PhysicalTest, TestResultStatus } from "@/types/build";
import { ensureBuildWorkspace } from "@/lib/build/workspace";
import {
  createPhysicalTest,
  deletePhysicalTest,
  recordTestResult,
  repeatPhysicalTest,
  schedulePhysicalTest,
} from "@/lib/build/tests";
import { possibleCausesForTest } from "@/lib/build/proposals";
import { nowIso } from "@/lib/utils/id";
import { commitProjectChange, type ProjectChangeHandler } from "@/lib/utils/project-change";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, Input, Select, Textarea } from "@/components/ui/form";
import { BuildAiPanel, InlineError, InlineNotice, SectionIntro, TestResultBadge, TestStatusBadge, formatDateTime } from "./shared-ui";
import { ProposalForm, ProposalList } from "./proposals-panel";

export interface TestsSectionProps {
  project: EngineeringProject;
  onProjectChange: ProjectChangeHandler;
  onNotice?: (message: string) => void;
}

function TestCard({
  project,
  test,
  onProjectChange,
  onNotice,
}: {
  project: EngineeringProject;
  test: PhysicalTest;
  onProjectChange: ProjectChangeHandler;
  onNotice?: (message: string) => void;
}) {
  const workspace = ensureBuildWorkspace(project);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [resultStatus, setResultStatus] = useState<TestResultStatus>("passed");
  const [actualResults, setActualResults] = useState("");
  const [conclusions, setConclusions] = useState("");
  const [nextSteps, setNextSteps] = useState("");
  const [measurementIds, setMeasurementIds] = useState<string[]>([]);
  const [scheduleValue, setScheduleValue] = useState("");
  const [showProposal, setShowProposal] = useState(false);
  const [showAi, setShowAi] = useState(false);

  async function run(action: () => EngineeringProject, message: string) {
    setError(null);
    setNotice(null);
    try {
      const saved = await commitProjectChange(onProjectChange, action());
      if (!saved) {
        setError("FORGE could not save this test update in your browser. Your previous saved version is unchanged.");
        return false;
      }
      setNotice(message);
      onNotice?.(message);
      return true;
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "FORGE could not update this test.");
      return false;
    }
  }

  const linkedMeasurements = test.measurementIds
    .map((id) => workspace.measurements.find((measurement) => measurement.id === id))
    .filter((measurement): measurement is NonNullable<typeof measurement> => measurement != null);

  return (
    <article className="rounded-lg border border-line bg-surface p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <h4 className="text-sm font-semibold text-ink">
              {test.name}
              {test.iteration > 1 || test.parentTestId ? <span className="ml-1.5 font-normal text-ink-faint">iteration {test.iteration}</span> : null}
            </h4>
            <TestStatusBadge status={test.status} />
            {test.result ? <TestResultBadge status={test.result.status} /> : null}
          </div>
          <p className="mt-1 text-xs text-ink-faint">
            Created {formatDateTime(test.createdAt)}
            {test.subsystemName ? ` · ${test.subsystemName}` : ""}
            {test.scheduledFor ? ` · Scheduled ${formatDateTime(test.scheduledFor)}` : ""}
          </p>
        </div>
        <div className="flex flex-wrap gap-1">
          <Button size="sm" variant="ghost" aria-label={`Ask AI to review test ${test.name}`} onClick={() => setShowAi((value) => !value)}>
            <Bot className="h-3.5 w-3.5" aria-hidden />
            AI test review
          </Button>
          <Button
            size="sm"
            variant="ghost"
            aria-label={`Delete test ${test.name}`}
            onClick={async () => {
              setError(null);
              setNotice(null);
              try {
                const saved = await commitProjectChange(onProjectChange, deletePhysicalTest(project, test.id, nowIso()));
                if (!saved) {
                  setError("FORGE could not save the deletion in your browser. The test is still saved.");
                  return;
                }
                setNotice("Test deleted.");
                onNotice?.("Test deleted.");
              } catch (caught) {
                setError(caught instanceof Error ? caught.message : "FORGE could not delete the test.");
              }
            }}
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden />
          </Button>
        </div>
      </div>

      <div className="mt-3 grid gap-3 text-sm sm:grid-cols-2">
        <div className="rounded-md border border-line bg-surface-subtle p-3">
          <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-ink-faint">Objective and hypothesis</p>
          <p className="mt-1 text-xs leading-relaxed text-ink-muted">{test.objective}</p>
          {test.hypothesis ? <p className="mt-1 text-xs leading-relaxed text-ink-muted"><span className="font-medium text-ink">Hypothesis:</span> {test.hypothesis}</p> : null}
          {test.expectedResults ? <p className="mt-1 text-xs leading-relaxed text-ink-muted"><span className="font-medium text-ink">Expected:</span> {test.expectedResults}</p> : null}
        </div>
        <div className="rounded-md border border-line bg-surface-subtle p-3">
          <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-ink-faint">Procedure and conditions</p>
          <ol className="mt-1 list-decimal space-y-0.5 pl-4 text-xs leading-relaxed text-ink-muted">
            {test.procedure.map((step, index) => (
              <li key={`${index}-${step}`}>{step}</li>
            ))}
          </ol>
          {test.conditions ? <p className="mt-1 text-xs text-ink-muted">Conditions: {test.conditions}</p> : null}
          <p className="mt-1 text-xs text-ink-faint">
            IV: {test.independentVariables.join(", ") || "—"} · DV: {test.dependentVariables.join(", ") || "—"} · Controlled: {test.controlledVariables.join(", ") || "—"}
          </p>
        </div>
      </div>

      {test.result ? (
        <div className="mt-3 rounded-md border border-line bg-surface-subtle p-3">
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-sm font-semibold text-ink">Recorded result</p>
            <TestResultBadge status={test.result.status} />
            <span className="text-xs text-ink-faint">{formatDateTime(test.result.recordedAt)}</span>
          </div>
          <p className="mt-1.5 text-sm leading-relaxed text-ink">{test.result.actualResults}</p>
          {test.result.conclusions ? <p className="mt-1 text-xs leading-relaxed text-ink-muted"><span className="font-medium text-ink">Conclusions:</span> {test.result.conclusions}</p> : null}
          {test.result.nextSteps ? <p className="mt-1 text-xs leading-relaxed text-ink-muted"><span className="font-medium text-ink">Next steps:</span> {test.result.nextSteps}</p> : null}
          {linkedMeasurements.length > 0 ? (
            <ul className="mt-2 list-disc space-y-0.5 pl-4 text-xs text-ink-muted">
              {linkedMeasurements.map((measurement) => (
                <li key={measurement.id}>
                  {measurement.name}: {measurement.value} {measurement.unit} ({measurement.valueKind})
                </li>
              ))}
            </ul>
          ) : null}
          <div className="mt-3 flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="secondary"
              onClick={() => void run(() => repeatPhysicalTest(project, test.id, nowIso()).project, "New test iteration created. Earlier result is preserved.")}
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden />
              Repeat test (new iteration)
            </Button>
            <Button size="sm" variant="outline" onClick={() => setShowProposal((value) => !value)}>
              Propose design improvement from this test
            </Button>
          </div>
        </div>
      ) : (
        <div className="mt-3 space-y-3 rounded-md border border-line bg-surface-subtle p-3">
          {test.status === "draft" ? (
            <div className="flex flex-wrap items-end gap-2">
              <Field label="Schedule test" htmlFor={`test-schedule-${test.id}`} optional>
                <Input id={`test-schedule-${test.id}`} type="datetime-local" value={scheduleValue} onChange={(event) => setScheduleValue(event.target.value)} />
              </Field>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => void run(() => schedulePhysicalTest(project, test.id, scheduleValue ? new Date(scheduleValue).toISOString() : null, nowIso()).project, scheduleValue ? "Test scheduled." : "Test kept as draft.")}
              >
                Save schedule
              </Button>
            </div>
          ) : null}
          <div>
            <p className="text-sm font-semibold text-ink">Record test result</p>
            <p className="mt-0.5 text-xs text-ink-muted">Earlier iterations are preserved. Repeating a test creates a new record.</p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Result status" htmlFor={`test-result-status-${test.id}`}>
              <Select id={`test-result-status-${test.id}`} value={resultStatus} onChange={(event) => setResultStatus(event.target.value as TestResultStatus)}>
                <option value="passed">Passed</option>
                <option value="failed">Failed</option>
                <option value="needs-investigation">Needs investigation</option>
              </Select>
            </Field>
            <Field label="Link measurements" htmlFor={`test-result-measurements-${test.id}`} optional hint="Hold Ctrl/Cmd to select more than one.">
              <select
                id={`test-result-measurements-${test.id}`}
                multiple
                value={measurementIds}
                onChange={(event) => setMeasurementIds(Array.from(event.target.selectedOptions).map((option) => option.value))}
                className="min-h-16 w-full rounded-md border border-line bg-surface-subtle px-3 py-2 text-sm text-ink focus:border-accent/60 focus:outline-none"
              >
                {workspace.measurements.map((measurement) => (
                  <option key={measurement.id} value={measurement.id}>
                    {measurement.name}: {measurement.value} {measurement.unit}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          <Field label="Actual results" htmlFor={`test-actual-${test.id}`}>
            <Textarea id={`test-actual-${test.id}`} value={actualResults} onChange={(event) => setActualResults(event.target.value)} placeholder="What actually happened? Include observed values." />
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Conclusions" htmlFor={`test-conclusions-${test.id}`} optional>
              <Textarea id={`test-conclusions-${test.id}`} value={conclusions} onChange={(event) => setConclusions(event.target.value)} className="min-h-16" />
            </Field>
            <Field label="Next steps" htmlFor={`test-next-${test.id}`} optional>
              <Textarea id={`test-next-${test.id}`} value={nextSteps} onChange={(event) => setNextSteps(event.target.value)} className="min-h-16" />
            </Field>
          </div>
          <Button
            size="sm"
            onClick={async () => {
              if (
                await run(
                  () =>
                    recordTestResult(
                      project,
                      test.id,
                      { status: resultStatus, actualResults, measurementIds, conclusions, nextSteps },
                      nowIso(),
                    ).project,
                  "Test result recorded. Compare related measurements with simulation predictions next.",
                )
              ) {
                setActualResults("");
                setConclusions("");
                setNextSteps("");
                setMeasurementIds([]);
              }
            }}
          >
            Record test result
          </Button>
        </div>
      )}

      <InlineError message={error} />
      <InlineNotice message={notice} />
      {showAi ? (
        <div className="mt-3">
          <BuildAiPanel
            key={`ai-${test.id}`}
            project={project}
            kind="test-review"
            testId={test.id}
            buttonLabel="Ask AI to interpret this test"
          />
        </div>
      ) : null}
      {showProposal ? (
        <div className="mt-3">
          <ProposalForm
            project={project}
            source={{ testId: test.id }}
            onProjectChange={onProjectChange}
            onNotice={(message) => {
              setNotice(message);
              onNotice?.(message);
            }}
            heading="Design improvement proposal from this test"
            defaultTitle={`Improve based on test: ${test.name}`}
            defaultProblem={test.result?.actualResults ?? `Test ${test.name} failed or needs investigation.`}
            defaultCauses={possibleCausesForTest(project, test.id).join("\n")}
          />
        </div>
      ) : null}
    </article>
  );
}

export function TestsSection({ project, onProjectChange, onNotice }: TestsSectionProps) {
  const workspace = ensureBuildWorkspace(project);
  const subsystems = project.blueprint?.subsystems ?? [];
  const components = project.blueprint?.components ?? [];
  const tasks = project.buildBlueprint?.tasks ?? [];

  const [name, setName] = useState("");
  const [objective, setObjective] = useState("");
  const [hypothesis, setHypothesis] = useState("");
  const [subsystemId, setSubsystemId] = useState("");
  const [relatedTaskId, setRelatedTaskId] = useState("");
  const [componentIds, setComponentIds] = useState<string[]>([]);
  const [procedure, setProcedure] = useState("");
  const [conditions, setConditions] = useState("");
  const [independentVariables, setIndependentVariables] = useState("");
  const [dependentVariables, setDependentVariables] = useState("");
  const [controlledVariables, setControlledVariables] = useState("");
  const [expectedResults, setExpectedResults] = useState("");
  const [scheduledFor, setScheduledFor] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function handleCreate(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setNotice(null);
    try {
      const result = createPhysicalTest(
        project,
        {
          name,
          objective,
          hypothesis,
          subsystemId: subsystemId || null,
          relatedTaskId: relatedTaskId || null,
          componentIds,
          procedure,
          conditions,
          independentVariables,
          dependentVariables,
          controlledVariables,
          expectedResults,
          scheduledFor: scheduledFor ? new Date(scheduledFor).toISOString() : null,
        },
        nowIso(),
      );
      const saved = await commitProjectChange(onProjectChange, result.project);
      if (!saved) {
        setError("FORGE could not save the new test in your browser. Your previous saved version is unchanged.");
        return;
      }
      const message = `Physical test created: ${result.test.name}.`;
      setNotice(message);
      onNotice?.(message);
      setName("");
      setObjective("");
      setHypothesis("");
      setProcedure("");
      setConditions("");
      setIndependentVariables("");
      setDependentVariables("");
      setControlledVariables("");
      setExpectedResults("");
      setScheduledFor("");
      setComponentIds([]);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "FORGE could not create the test.");
    }
  }

  const tests = [...workspace.tests].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  const proposals = workspace.proposals.filter((proposal) => proposal.sourceTestId);

  return (
    <div className="space-y-4">
      <SectionIntro title="Experiments and test results">
        Plan a physical test, run it, record results and linked measurements, then repeat it or propose an improvement.
        Earlier test results are preserved; repeating a test creates a new iteration.
      </SectionIntro>
      <InlineError message={error} />
      <InlineNotice message={notice} />

      <Card>
        <CardHeader>
          <div>
            <CardTitle>Create a physical test</CardTitle>
            <CardDescription>Define the objective, hypothesis, procedure, variables, and expected results before you run it.</CardDescription>
          </div>
        </CardHeader>
        <CardContent>
          <form onSubmit={(event) => void handleCreate(event)} className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Test name" htmlFor="test-name">
                <Input id="test-name" value={name} onChange={(event) => setName(event.target.value)} placeholder="e.g. Motor speed at 6 V under load" />
              </Field>
              <Field label="Related subsystem" htmlFor="test-subsystem" optional>
                <Select id="test-subsystem" value={subsystemId} onChange={(event) => setSubsystemId(event.target.value)}>
                  <option value="">None</option>
                  {subsystems.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Related build task" htmlFor="test-task" optional>
                <Select id="test-task" value={relatedTaskId} onChange={(event) => setRelatedTaskId(event.target.value)}>
                  <option value="">None</option>
                  {tasks.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.title}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Schedule test" htmlFor="test-scheduled" optional>
                <Input id="test-scheduled" type="datetime-local" value={scheduledFor} onChange={(event) => setScheduledFor(event.target.value)} />
              </Field>
            </div>
            <Field label="Test objective" htmlFor="test-objective">
              <Textarea id="test-objective" value={objective} onChange={(event) => setObjective(event.target.value)} className="min-h-16" placeholder="What are you trying to find out?" />
            </Field>
            <Field label="Hypothesis" htmlFor="test-hypothesis" optional>
              <Textarea id="test-hypothesis" value={hypothesis} onChange={(event) => setHypothesis(event.target.value)} className="min-h-16" placeholder="What do you expect to happen and why?" />
            </Field>
            <Field label="Test procedure" htmlFor="test-procedure" hint="One step per line.">
              <Textarea id="test-procedure" value={procedure} onChange={(event) => setProcedure(event.target.value)} placeholder={"1. Connect the motor driver to the 6 V supply\n2. Set the throttle to 50%\n3. Measure shaft speed with the tachometer"} />
            </Field>
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label="Independent variables" htmlFor="test-iv" optional>
                <Input id="test-iv" value={independentVariables} onChange={(event) => setIndependentVariables(event.target.value)} placeholder="e.g. Supply voltage (V)" />
              </Field>
              <Field label="Dependent variables" htmlFor="test-dv" optional>
                <Input id="test-dv" value={dependentVariables} onChange={(event) => setDependentVariables(event.target.value)} placeholder="e.g. Shaft speed (RPM)" />
              </Field>
              <Field label="Controlled variables" htmlFor="test-cv" optional>
                <Input id="test-cv" value={controlledVariables} onChange={(event) => setControlledVariables(event.target.value)} placeholder="e.g. Load, wheel, surface" />
              </Field>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Test conditions" htmlFor="test-conditions" optional>
                <Input id="test-conditions" value={conditions} onChange={(event) => setConditions(event.target.value)} placeholder="e.g. Indoor floor, 22 °C, charged battery" />
              </Field>
              <Field label="Expected results" htmlFor="test-expected" optional>
                <Textarea id="test-expected" value={expectedResults} onChange={(event) => setExpectedResults(event.target.value)} className="min-h-16" placeholder="What result would support your hypothesis?" />
              </Field>
            </div>
            {components.length > 0 ? (
              <fieldset>
                <legend className="text-sm font-medium text-ink">Components involved</legend>
                <div className="mt-1.5 flex flex-wrap gap-2">
                  {components.map((component) => (
                    <label key={component.id} className="flex items-center gap-1.5 rounded-sm border border-line bg-surface-subtle px-2 py-1 text-xs text-ink-muted">
                      <input
                        type="checkbox"
                        checked={componentIds.includes(component.id)}
                        onChange={() => setComponentIds(componentIds.includes(component.id) ? componentIds.filter((id) => id !== component.id) : [...componentIds, component.id])}
                        className="accent-accent"
                      />
                      {component.name}
                    </label>
                  ))}
                </div>
              </fieldset>
            ) : null}
            <Button type="submit">
              <Plus className="h-4 w-4" aria-hidden />
              Create physical test
            </Button>
          </form>
        </CardContent>
      </Card>

      <div className="space-y-3">
        <h3 className="text-sm font-semibold text-ink">Physical tests ({tests.length})</h3>
        {tests.length === 0 ? (
          <Alert tone="info">No physical tests yet. Create a test above, or use the Simulation Lab to save an experiment prediction first.</Alert>
        ) : (
          tests.map((test) => (
            <TestCard key={test.id} project={project} test={test} onProjectChange={onProjectChange} onNotice={onNotice} />
          ))
        )}
      </div>

      <Card>
        <CardHeader>
          <div>
            <CardTitle>Design improvement proposals from tests</CardTitle>
            <CardDescription>
              Proposals preserve the evidence and possible causes. Approve a proposal to trigger the Adaptive Engineering
              impact analysis and update the blueprint.
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent>
          <ProposalList
            project={project}
            proposals={proposals}
            onProjectChange={onProjectChange}
            onNotice={onNotice}
            emptyText="No test-based proposals yet. Open a test result and choose Propose design improvement."
          />
        </CardContent>
      </Card>
    </div>
  );
}
