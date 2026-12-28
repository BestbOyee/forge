import { beforeEach, describe, expect, it, vi } from "vitest";

const { generateStructuredMock } = vi.hoisted(() => ({
  generateStructuredMock: vi.fn(),
}));

vi.mock("@/lib/ai/client", () => ({
  generateStructured: generateStructuredMock,
}));

import { POST as buildAssistantPOST } from "@/app/api/ai/build-assistant/route";
import { askBuildAssistant, normalizeBuildAssistantResponse } from "@/lib/ai/operations";
import { AiError } from "@/lib/ai/errors";
import { buildAssistantSchema, type BuildAssistantSchemaOutput } from "@/lib/ai/schemas/build-assistant-schema";
import { buildAssistantRequestSchema } from "@/lib/validation/build-ai";
import { buildBuildAssistantContext } from "@/lib/build/ai-payload";
import { addMeasurement } from "@/lib/build/measurements";
import { ensureBuildWorkspace } from "@/lib/build/workspace";
import { createEngineeringIssue } from "@/lib/build/issues";
import { generateProjectBuildBlueprint } from "@/lib/blueprint/workflow";
import type { EngineeringProject } from "@/types/project";
import type { BuildAssistantContext } from "@/types/ai";
import { FIXED_TIME, makeProject } from "./fixtures";

const TIME = "2026-12-28T12:00:00.000Z";

function projectWithTask(): { project: EngineeringProject; taskId: string } {
  const project = generateProjectBuildBlueprint(makeProject(), FIXED_TIME);
  const task = project.buildBlueprint!.tasks.find((item) => item.status === "ready")!;
  return { project, taskId: task.id };
}

function makeRaw(overrides: Partial<BuildAssistantSchemaOutput> = {}): BuildAssistantSchemaOutput {
  return {
    summary: "The task builds the sensing subsystem using the listed components and verification steps.",
    knownFacts: ["The sensor is linked in the project architecture and its verification status is shown in the context."],
    missingInformation: ["Confirm the exact pin wiring from the manufacturer datasheet."],
    possibleCauses: [
      { title: "Loose jumper connection", explanation: "A loose jumper wire could interrupt the sensor signal during the test.", certainty: "possible" },
    ],
    diagnosticSteps: [
      {
        title: "Inspect the jumper wires",
        whyItMatters: "A loose connection is a common cause of unstable sensor readings.",
        whatItTests: "Whether each jumper is firmly seated.",
        safetyNote: null,
      },
    ],
    recommendations: ["Recheck the wiring against the project instructions before powering the circuit."],
    safetyNotes: ["Disconnect power before changing wiring."],
    ...overrides,
  };
}

function postJson(path: string, body: unknown): Request {
  return new Request(`http://localhost${path}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

beforeEach(() => {
  generateStructuredMock.mockReset();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("Build Workspace assistant context and validation", () => {
  it("builds a bounded context from real project, task, measurement, and issue records", () => {
    const { project, taskId } = projectWithTask();
    let next = addMeasurement(project, { name: "Pack voltage", kind: "voltage", value: 5.8, unit: "V", valueKind: "measured", mode: "steady-state" }, TIME).project;
    next = createEngineeringIssue(next, { title: "Sensor unstable", description: "Readings jump at close range.", severity: "high" }, TIME).project;
    const taskContext = buildBuildAssistantContext(next, { kind: "task-guidance", taskId, question: "How do I verify this step?" });
    expect(taskContext.task).not.toBeNull();
    expect(taskContext.task!.id).toBe(taskId);
    expect(taskContext.task!.instructions.length).toBeGreaterThan(0);
    expect(taskContext.project.recentMeasurements[0].name).toBe("Pack voltage");
    expect(taskContext.project.openIssues[0].title).toBe("Sensor unstable");
    expect(taskContext.project.components.length).toBeGreaterThan(0);
    expect(taskContext.question).toBe("How do I verify this step?");
    expect(taskContext.issue).toBeNull();
    expect(buildAssistantRequestSchema.safeParse({ context: taskContext }).success).toBe(true);
  });

  it("rejects missing context and kind-specific missing records", () => {
    const { project } = projectWithTask();
    const taskContext = buildBuildAssistantContext(project, { kind: "task-guidance" });
    const withoutTask: BuildAssistantContext = { ...taskContext, task: null };
    expect(buildAssistantRequestSchema.safeParse({ context: withoutTask }).success).toBe(false);
    expect(buildAssistantRequestSchema.safeParse({}).success).toBe(false);
    const issueContext = buildBuildAssistantContext(project, { kind: "issue-diagnosis" });
    expect(buildAssistantRequestSchema.safeParse({ context: issueContext }).success).toBe(false);
    const discrepancyContext = buildBuildAssistantContext(project, { kind: "discrepancy" });
    expect(buildAssistantRequestSchema.safeParse({ context: discrepancyContext }).success).toBe(false);
    const testContext = buildBuildAssistantContext(project, { kind: "test-review" });
    expect(buildAssistantRequestSchema.safeParse({ context: testContext }).success).toBe(false);
  });
});

describe("normalizeBuildAssistantResponse", () => {
  it("keeps possible causes as possible/unverified and appends deterministic evidence", () => {
    const { project, taskId } = projectWithTask();
    const next = addMeasurement(project, { name: "Pack voltage", kind: "voltage", value: 5.8, unit: "V", valueKind: "measured", mode: "steady-state", conditions: "No load" }, TIME).project;
    const context = buildBuildAssistantContext(next, { kind: "task-guidance", taskId });
    const raw = makeRaw({
      possibleCauses: [
        { title: "Cause A", explanation: "Explanation for cause A that is long enough.", certainty: "possible" },
        { title: "Cause B", explanation: "Explanation for cause B that is long enough.", certainty: "confirmed" as unknown as "unverified" },
      ],
    });
    const result = normalizeBuildAssistantResponse(raw, context, TIME);
    expect(result.source).toBe("ai-build-assistant");
    expect(result.kind).toBe("task-guidance");
    expect(result.generatedAt).toBe(TIME);
    expect(result.possibleCauses[0].certainty).toBe("possible");
    expect(result.possibleCauses[1].certainty).toBe("unverified");
    expect(result.evidence.some((item) => item.label === "Project context")).toBe(true);
    expect(result.evidence.some((item) => item.label === "Task")).toBe(true);
    expect(result.evidence.some((item) => item.label === "Measurement: Pack voltage" && item.value.includes("5.8 V"))).toBe(true);
    expect(result.safetyNotes.some((note) => /not certification/i.test(note))).toBe(true);
    expect(Array.isArray(result.missingInformation)).toBe(true);
  });

  it("removes unsafe diagnostic steps and unsafe recommendations and adds a safety note", () => {
    const { project, taskId } = projectWithTask();
    const context = buildBuildAssistantContext(project, { kind: "task-guidance", taskId });
    const raw = makeRaw({
      diagnosticSteps: [
        {
          title: "Short the battery terminals",
          whyItMatters: "Short the battery terminals with a wire to see whether current flows.",
          whatItTests: "Battery current.",
          safetyNote: null,
        },
        {
          title: "Measure the supply connector",
          whyItMatters: "Measuring voltage at the connector verifies the supply reaches the board.",
          whatItTests: "Supply voltage.",
          safetyNote: "Keep probes from touching adjacent pins.",
        },
      ],
      recommendations: ["Open the battery pack and connect a wire across the terminals.", "Record the measured voltage in the Build Workspace."],
    });
    const result = normalizeBuildAssistantResponse(raw, context, TIME);
    expect(result.diagnosticSteps).toHaveLength(1);
    expect(result.diagnosticSteps[0].title).toBe("Measure the supply connector");
    expect(result.recommendations).toEqual(["Record the measured voltage in the Build Workspace."]);
    expect(result.safetyNotes.some((note) => /removed/i.test(note))).toBe(true);
  });

  it("rejects suggestions that conflict with deterministic compatibility or test results", () => {
    const { project, taskId } = projectWithTask();
    const baseContext = buildBuildAssistantContext(project, { kind: "task-guidance", taskId });
    const conflictContext: BuildAssistantContext = {
      ...baseContext,
      project: {
        ...baseContext.project,
        compatibility: {
          status: "incompatible",
          summaryText: "1 incompatible check reported by the deterministic engine.",
          issues: [{ title: "Voltage mismatch", status: "incompatible", summary: "Supply exceeds sensor rating.", nextSteps: [] }],
        },
      },
    };
    expect(() =>
      normalizeBuildAssistantResponse(makeRaw({ knownFacts: ["All components are fully compatible."] }), conflictContext, TIME),
    ).toThrow(/conflicts/i);
    try {
      normalizeBuildAssistantResponse(makeRaw({ knownFacts: ["All components are fully compatible."] }), conflictContext, TIME);
    } catch (error) {
      expect(error).toBeInstanceOf(AiError);
      expect((error as AiError).code).toBe("AI_INVALID_RESPONSE");
    }

    const testContext: BuildAssistantContext = {
      ...baseContext,
      kind: "test-review",
      test: {
        id: "test-1",
        name: "Speed test",
        objective: "Measure speed",
        hypothesis: "Speed matches prediction.",
        subsystemName: null,
        procedure: ["Run the test"],
        conditions: "",
        independentVariables: [],
        dependentVariables: [],
        controlledVariables: [],
        expectedResults: "126 rpm",
        actualResults: "118 rpm",
        resultStatus: "failed",
        conclusions: "Slower than predicted.",
        nextSteps: "",
        measurements: [],
      },
    };
    expect(() =>
      normalizeBuildAssistantResponse(makeRaw({ recommendations: ["The test passed, so no changes are needed."] }), testContext, TIME),
    ).toThrow(/conflicts/i);

    const unequalContext: BuildAssistantContext = {
      ...baseContext,
      kind: "discrepancy",
      comparison: {
        simulationName: "DC motor",
        conditionsEquivalent: "no",
        conditionNotes: "Different load",
        measurements: [],
        entries: [],
        assumptions: [],
        limitations: [],
        possibleDiscrepancySources: [],
        cautionNotes: ["Conditions are not equivalent."],
      },
    };
    expect(() =>
      normalizeBuildAssistantResponse(makeRaw({ summary: "The conditions are equivalent, so the comparison is valid and shows the cause." }), unequalContext, TIME),
    ).toThrow(/conflicts/i);
  });

  it("adds a task-based fallback step when the model returns no diagnostic steps", () => {
    const { project, taskId } = projectWithTask();
    const context = buildBuildAssistantContext(project, { kind: "task-guidance", taskId });
    const result = normalizeBuildAssistantResponse(makeRaw({ diagnosticSteps: [] }), context, TIME);
    expect(result.diagnosticSteps).toHaveLength(1);
    expect(result.diagnosticSteps[0].title).toBe("Follow the recorded task procedure");
    expect(result.diagnosticSteps[0].whatItTests).toBe(context.task!.instructions[0]);
    expect(result.safetyNotes.some((note) => /removed/i.test(note))).toBe(false);
  });

  it("blocks restricted safety-status projects", () => {
    const { project, taskId } = projectWithTask();
    const context = buildBuildAssistantContext(project, { kind: "task-guidance", taskId });
    const restricted: BuildAssistantContext = {
      ...context,
      project: { ...context.project, safetyStatus: "restricted" },
    };
    expect(() => normalizeBuildAssistantResponse(makeRaw(), restricted, TIME)).toThrow(/restricted/i);
    expect(normalizeBuildAssistantResponse(makeRaw(), context, TIME).kind).toBe("task-guidance");
  });
});

describe("Build assistant operation and API route", () => {
  it("calls structured generation with the build-assistant operation and validated schema", async () => {
    const { project, taskId } = projectWithTask();
    const context = buildBuildAssistantContext(project, { kind: "task-guidance", taskId });
    generateStructuredMock.mockResolvedValue(makeRaw());
    const result = await askBuildAssistant({ context });
    expect(result.summary).toContain("sensing subsystem");
    expect(result.evidence.length).toBeGreaterThan(0);
    const call = generateStructuredMock.mock.calls[0][0];
    expect(call.operation).toBe("build-assistant");
    expect(call.schema).toBe(buildAssistantSchema);
    expect(call.systemInstruction).toContain("Build Workspace");
    expect(call.systemInstruction).toContain("Never invent component specifications");
    expect(call.userPrompt).toContain(project.title);
    expect(call.userPrompt).toContain(context.task!.title);
  });

  it("returns 200 with validated analysis for a valid request", async () => {
    const { project, taskId } = projectWithTask();
    const context = buildBuildAssistantContext(project, { kind: "task-guidance", taskId });
    generateStructuredMock.mockResolvedValue(makeRaw());
    const response = await buildAssistantPOST(postJson("/api/ai/build-assistant", { context }));
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    const body = await response.json();
    expect(body.analysis.source).toBe("ai-build-assistant");
    expect(body.analysis.kind).toBe("task-guidance");
    expect(body.analysis.evidence.length).toBeGreaterThan(0);
  });

  it("returns 400 for invalid JSON, missing context, and incomplete kind-specific context", async () => {
    const broken = new Request("http://localhost/api/ai/build-assistant", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{broken",
    });
    expect((await buildAssistantPOST(broken)).status).toBe(400);
    expect((await buildAssistantPOST(postJson("/api/ai/build-assistant", {}))).status).toBe(400);
    const { project } = projectWithTask();
    const context = buildBuildAssistantContext(project, { kind: "task-guidance" });
    const response = await buildAssistantPOST(postJson("/api/ai/build-assistant", { context: { ...context, task: null } }));
    expect(response.status).toBe(400);
    const body = await response.json();
    expect(body.error.code).toBe("VALIDATION_ERROR");
    expect(body.error.details).toBeDefined();
  });

  it("returns user-safe errors when the AI response is malformed, credentials are missing, or the service fails", async () => {
    const { project, taskId } = projectWithTask();
    const context = buildBuildAssistantContext(project, { kind: "task-guidance", taskId });
    const request = postJson("/api/ai/build-assistant", { context });

    generateStructuredMock.mockRejectedValueOnce(
      new AiError("AI_INVALID_RESPONSE", "The AI service returned an unexpected response. Please try again."),
    );
    const malformed = await buildAssistantPOST(request);
    expect(malformed.status).toBe(502);
    expect((await malformed.json()).error.code).toBe("AI_INVALID_RESPONSE");

    generateStructuredMock.mockRejectedValueOnce(
      new AiError("AI_NOT_CONFIGURED", "The AI service is not configured on this server."),
    );
    const missing = await buildAssistantPOST(postJson("/api/ai/build-assistant", { context }));
    expect(missing.status).toBe(503);
    expect((await missing.json()).error.code).toBe("AI_NOT_CONFIGURED");

    generateStructuredMock.mockResolvedValueOnce(
      makeRaw({ knownFacts: ["All components are fully compatible."] }),
    );
    const conflictingContext = {
      ...context,
      project: {
        ...context.project,
        compatibility: { status: "incompatible", summaryText: "Incompatible result from deterministic engine.", issues: [] },
      },
    };
    const conflicting = await buildAssistantPOST(postJson("/api/ai/build-assistant", { context: conflictingContext }));
    expect(conflicting.status).toBe(502);
    const conflictBody = await conflicting.json();
    expect(conflictBody.error.code).toBe("AI_INVALID_RESPONSE");
    expect(conflictBody.error.message).toMatch(/conflicts/i);

    generateStructuredMock.mockRejectedValueOnce(new AiError("AI_TIMEOUT", "The AI service took too long to respond. Please try again."));
    const timeout = await buildAssistantPOST(postJson("/api/ai/build-assistant", { context }));
    expect(timeout.status).toBe(504);
    expect((await timeout.json()).error.code).toBe("AI_TIMEOUT");
  });

  it("schema rejects malformed structured build-assistant output", () => {
    expect(buildAssistantSchema.safeParse({ summary: "too short" }).success).toBe(false);
    expect(buildAssistantSchema.safeParse(makeRaw()).success).toBe(true);
    expect(buildAssistantSchema.safeParse(makeRaw({ diagnosticSteps: [] })).success).toBe(true);
    expect(
      buildAssistantSchema.safeParse(
        makeRaw({
          diagnosticSteps: Array.from({ length: 9 }, () => makeRaw().diagnosticSteps[0]),
        }),
      ).success,
    ).toBe(false);
    expect(buildAssistantSchema.safeParse(makeRaw({ recommendations: [] })).success).toBe(false);
  });
});

describe("build assistant does not mutate workspace records", () => {
  it("build context and normalization are read-only", async () => {
    const { project, taskId } = projectWithTask();
    const snapshot = JSON.stringify(project);
    const context = buildBuildAssistantContext(project, { kind: "task-guidance", taskId });
    normalizeBuildAssistantResponse(makeRaw(), context, TIME);
    expect(JSON.stringify(project)).toBe(snapshot);
    expect(ensureBuildWorkspace(project).measurements).toHaveLength(0);
  });
});
