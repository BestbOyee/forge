/**
 * Phase 6 physical test records. Tests are planned, performed, repeated, and
 * recorded separately; earlier iterations and results are never overwritten.
 */

import type { EngineeringProject } from "@/types/project";
import type {
  CreatePhysicalTestInput,
  PhysicalTest,
  PhysicalTestStatus,
  RecordTestResultInput,
  TestResult,
  TestResultStatus,
} from "@/types/build";
import { createId } from "@/lib/utils/id";
import { appendBuildHistory, ensureBuildWorkspace, saveBuildWorkspace } from "./workspace";
import { cleanText, makeBuildHistoryEvent, normalizeIso, splitLines, splitList, uniqueStrings } from "./shared";

function statusFromResult(status: TestResultStatus): PhysicalTestStatus {
  if (status === "passed") return "completed";
  if (status === "failed") return "failed";
  return "needs-investigation";
}

export function createPhysicalTest(
  project: EngineeringProject,
  input: CreatePhysicalTestInput,
  now?: string,
): { project: EngineeringProject; test: PhysicalTest } {
  const timestamp = now ?? new Date().toISOString();
  const name = cleanText(input.name, 160);
  const objective = cleanText(input.objective, 800);
  if (name.length < 3) throw new Error("Enter a test name with at least 3 characters.");
  if (objective.length < 5) throw new Error("Describe the test objective.");
  const procedure = splitLines(input.procedure, 25, 500);
  if (procedure.length === 0) throw new Error("Add at least one test procedure step.");
  const workspace = ensureBuildWorkspace(project, timestamp);
  const componentIds = project.blueprint?.components.map((component) => component.id) ?? [];
  const components = uniqueStrings(input.componentIds ?? []).filter((id) => componentIds.includes(id));
  const subsystem = project.blueprint?.subsystems.find((item) => item.id === input.subsystemId) ?? null;
  if (input.relatedTaskId && !project.buildBlueprint?.tasks.some((task) => task.id === input.relatedTaskId)) {
    throw new Error("The related build task was not found.");
  }
  if (input.scheduledFor && Number.isNaN(Date.parse(input.scheduledFor))) {
    throw new Error("Enter a valid scheduled date and time.");
  }
  const test: PhysicalTest = {
    id: createId("test"),
    projectId: project.id,
    name,
    objective,
    hypothesis: cleanText(input.hypothesis, 1000),
    subsystemId: subsystem?.id ?? null,
    subsystemName: subsystem?.name ?? null,
    componentIds: components,
    procedure,
    conditions: cleanText(input.conditions, 800),
    independentVariables: splitList(input.independentVariables, 20, 120),
    dependentVariables: splitList(input.dependentVariables, 20, 120),
    controlledVariables: splitList(input.controlledVariables, 20, 120),
    expectedResults: cleanText(input.expectedResults, 1000),
    status: input.scheduledFor ? "scheduled" : "draft",
    iteration: 1,
    parentTestId: null,
    relatedTaskId: input.relatedTaskId ?? null,
    scheduledFor: input.scheduledFor ? normalizeIso(input.scheduledFor, timestamp) : null,
    measurementIds: [],
    result: null,
    createdAt: timestamp,
    updatedAt: timestamp,
  };
  const nextWorkspace = appendBuildHistory(
    { ...workspace, tests: [...workspace.tests, test].slice(-200), updatedAt: timestamp },
    [
      makeBuildHistoryEvent({
        at: timestamp,
        kind: "test-created",
        title: `Test created: ${test.name}`,
        detail: test.scheduledFor ? `Scheduled for ${test.scheduledFor}.` : "Draft test ready to run.",
        subsystemId: test.subsystemId,
        referenceId: test.id,
      }),
    ],
  );
  return { project: saveBuildWorkspace(project, nextWorkspace, timestamp), test };
}

export function schedulePhysicalTest(
  project: EngineeringProject,
  testId: string,
  scheduledFor: string | null,
  now?: string,
): { project: EngineeringProject; test: PhysicalTest } {
  const timestamp = now ?? new Date().toISOString();
  const workspace = ensureBuildWorkspace(project, timestamp);
  const test = workspace.tests.find((item) => item.id === testId);
  if (!test) throw new Error("That physical test was not found.");
  if (test.result) throw new Error("This test already has a recorded result. Repeat the test for another run.");
  if (scheduledFor && Number.isNaN(Date.parse(scheduledFor))) {
    throw new Error("Enter a valid scheduled date and time.");
  }
  const updated: PhysicalTest = {
    ...test,
    scheduledFor: scheduledFor ? normalizeIso(scheduledFor, timestamp) : null,
    status: scheduledFor ? "scheduled" : "draft",
    updatedAt: timestamp,
  };
  const nextWorkspace = saveBuildWorkspace(
    project,
    {
      ...workspace,
      tests: workspace.tests.map((item) => (item.id === testId ? updated : item)),
      updatedAt: timestamp,
    },
    timestamp,
  );
  return { project: nextWorkspace, test: updated };
}

export function recordTestResult(
  project: EngineeringProject,
  testId: string,
  input: RecordTestResultInput,
  now?: string,
): { project: EngineeringProject; test: PhysicalTest } {
  const timestamp = now ?? new Date().toISOString();
  const workspace = ensureBuildWorkspace(project, timestamp);
  const test = workspace.tests.find((item) => item.id === testId);
  if (!test) throw new Error("That physical test was not found.");
  if (test.result) {
    throw new Error(
      "This test already has a recorded result. Use Repeat test to create a new iteration so earlier results stay preserved.",
    );
  }
  if (!["passed", "failed", "needs-investigation"].includes(input.status)) {
    throw new Error("Choose passed, failed, or needs investigation.");
  }
  const actualResults = cleanText(input.actualResults, 2000);
  if (actualResults.length < 2) throw new Error("Describe the actual test results.");
  const measurementIds = uniqueStrings(input.measurementIds ?? []).filter((id) =>
    workspace.measurements.some((measurement) => measurement.id === id),
  );
  const result: TestResult = {
    id: createId("tres"),
    testId: test.id,
    recordedAt: timestamp,
    status: input.status,
    actualResults,
    measurementIds,
    conclusions: cleanText(input.conclusions, 1200),
    nextSteps: cleanText(input.nextSteps, 1000),
  };
  const updated: PhysicalTest = {
    ...test,
    status: statusFromResult(result.status),
    measurementIds: uniqueStrings([...test.measurementIds, ...measurementIds]),
    result,
    updatedAt: timestamp,
  };
  const nextWorkspace = appendBuildHistory(
    {
      ...workspace,
      tests: workspace.tests.map((item) => (item.id === testId ? updated : item)),
      updatedAt: timestamp,
    },
    [
      makeBuildHistoryEvent({
        at: timestamp,
        kind: "test-completed",
        title: `Test ${result.status === "passed" ? "passed" : result.status === "failed" ? "failed" : "needs investigation"}: ${test.name}`,
        detail: `Iteration ${test.iteration}. ${actualResults.slice(0, 180)}`,
        subsystemId: test.subsystemId,
        referenceId: test.id,
      }),
    ],
  );
  return { project: saveBuildWorkspace(project, nextWorkspace, timestamp), test: updated };
}

/** Create the next iteration of a test without modifying any earlier iteration. */
export function repeatPhysicalTest(
  project: EngineeringProject,
  testId: string,
  now?: string,
): { project: EngineeringProject; test: PhysicalTest } {
  const timestamp = now ?? new Date().toISOString();
  const workspace = ensureBuildWorkspace(project, timestamp);
  const original = workspace.tests.find((item) => item.id === testId);
  if (!original) throw new Error("That physical test was not found.");
  const lineageRoot = original.parentTestId ?? original.id;
  const lineage = workspace.tests.filter(
    (item) => item.id === lineageRoot || item.parentTestId === lineageRoot || item.parentTestId === original.id,
  );
  const iteration = Math.max(...lineage.map((item) => item.iteration), original.iteration) + 1;
  const repeated: PhysicalTest = {
    ...original,
    id: createId("test"),
    name: original.name.replace(/\s*\(iteration \d+\)$/i, "").concat(` (iteration ${iteration})`),
    status: "draft",
    iteration,
    parentTestId: original.id,
    scheduledFor: null,
    measurementIds: [],
    result: null,
    createdAt: timestamp,
    updatedAt: timestamp,
  };
  const nextWorkspace = appendBuildHistory(
    { ...workspace, tests: [...workspace.tests, repeated].slice(-200), updatedAt: timestamp },
    [
      makeBuildHistoryEvent({
        at: timestamp,
        kind: "test-created",
        title: `Test iteration ${iteration} created: ${repeated.name}`,
        detail: `Repeats "${original.name}" as a new record. Earlier result${original.result ? "" : " (draft)"} preserved.`,
        subsystemId: repeated.subsystemId,
        referenceId: repeated.id,
      }),
    ],
  );
  return { project: saveBuildWorkspace(project, nextWorkspace, timestamp), test: repeated };
}

export function deletePhysicalTest(
  project: EngineeringProject,
  testId: string,
  now?: string,
): EngineeringProject {
  const timestamp = now ?? new Date().toISOString();
  const workspace = ensureBuildWorkspace(project, timestamp);
  if (!workspace.tests.some((test) => test.id === testId)) {
    throw new Error("That physical test was not found.");
  }
  return saveBuildWorkspace(
    project,
    {
      ...workspace,
      tests: workspace.tests.filter((test) => test.id !== testId),
      updatedAt: timestamp,
    },
    timestamp,
  );
}

export function physicalTestStatusLabel(status: PhysicalTestStatus): string {
  switch (status) {
    case "draft":
      return "Draft";
    case "scheduled":
      return "Scheduled";
    case "completed":
      return "Completed";
    case "failed":
      return "Failed";
    case "needs-investigation":
      return "Needs investigation";
  }
}

/** Group repeated iterations of the same test lineage, sorted by iteration. */
export function testIterations(workspaceTests: ReadonlyArray<PhysicalTest>, test: PhysicalTest): PhysicalTest[] {
  const rootId = test.parentTestId ?? test.id;
  return workspaceTests
    .filter(
      (item) =>
        item.id === rootId ||
        item.parentTestId === rootId ||
        (item.parentTestId != null && testIterationsRoot(workspaceTests, item.parentTestId) === rootId),
    )
    .sort((a, b) => a.iteration - b.iteration);
}

function testIterationsRoot(tests: ReadonlyArray<PhysicalTest>, id: string, depth = 0): string {
  if (depth > 10) return id;
  const found = tests.find((item) => item.id === id);
  if (!found || !found.parentTestId) return found?.id ?? id;
  return testIterationsRoot(tests, found.parentTestId, depth + 1);
}
