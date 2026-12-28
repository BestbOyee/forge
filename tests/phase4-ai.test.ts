import { beforeEach, describe, expect, it, vi } from "vitest";

const { generateStructuredMock } = vi.hoisted(() => ({
  generateStructuredMock: vi.fn(),
}));

vi.mock("@/lib/ai/client", () => ({
  generateStructured: generateStructuredMock,
}));

import { POST as guidancePOST } from "@/app/api/ai/blueprint-guidance/route";
import { POST as troubleshootingPOST } from "@/app/api/ai/troubleshooting/route";
import {
  generateBlueprintGuidance,
  suggestTroubleshooting,
} from "@/lib/ai/operations";
import { blueprintGuidanceSchema } from "@/lib/ai/schemas/blueprint-guidance-schema";
import { troubleshootingResponseSchema } from "@/lib/ai/schemas/troubleshooting-schema";
import { assistantResponseSchema } from "@/lib/ai/schemas/assistant-schema";
import { toGeminiJsonSchema } from "@/lib/ai/schemas/json-schema";
import { assistantProjectContextSchema } from "@/lib/validation/assistant";
import type { BlueprintGuidanceContext } from "@/types/ai";
import type { EngineeringProject } from "@/types/project";
import { buildBlueprintGuidanceContext } from "@/lib/blueprint/ai-payload";
import { buildBuildPlanAssistantContext } from "@/lib/blueprint/assistant-context";
import {
  AI_STEP_FALLBACK_NOTE,
  buildTroubleshootingAiContext,
  buildTroubleshootingRecord,
  summarizeTroubleshootingForAi,
} from "@/lib/blueprint/troubleshooting";
import { generateProjectBuildBlueprint } from "@/lib/blueprint/workflow";
import {
  buildAssistantContext,
  rerunProjectCompatibility,
  selectCatalogComponentForProject,
} from "@/lib/projects/workflow";
import { FIXED_TIME, makeProject } from "./fixtures";

const TIME = "2026-12-28T10:00:00.000Z";

function postJson(path: string, body: unknown): Request {
  return new Request(`http://localhost${path}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

function makeLinkedProject(): EngineeringProject {
  let project = makeProject();
  project = selectCatalogComponentForProject(project, "comp-sensor", "hc-sr04", FIXED_TIME);
  project = selectCatalogComponentForProject(project, "comp-mcu", "raspberry-pi-pico", FIXED_TIME);
  project = selectCatalogComponentForProject(project, "comp-wires", "generic-jumper-wires", FIXED_TIME);
  project = rerunProjectCompatibility(project, FIXED_TIME);
  return generateProjectBuildBlueprint(project, FIXED_TIME);
}

function makeGuidanceResponse(context: BlueprintGuidanceContext) {
  return {
    taskGuidance: context.tasks.map((task) => ({
      taskId: task.id,
      summary: `This task covers ${task.title.toLowerCase()} for the project.`,
      whyItMatters: "It matters because later build tasks rely on the result of this step.",
      procedure: [
        task.instructions[0] ?? "Follow the provided task instructions in order.",
        "Record what you observe before moving to the next step.",
      ],
      verificationSteps: ["Compare the observed result with the completion criteria."],
      commonProblems: ["Skipping a prerequisite check before starting the step."],
      safetyNotes: ["Disconnect power before changing wiring."],
    })),
    notes: [] as string[],
  };
}

beforeEach(() => {
  generateStructuredMock.mockReset();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("blueprint guidance AI context and operation", () => {
  it("builds a real project payload and marks missing catalog documentation", () => {
    const project = generateProjectBuildBlueprint(makeProject(), FIXED_TIME);
    const blueprint = project.buildBlueprint!;
    const taskIds = blueprint.tasks.slice(0, 2).map((task) => task.id);
    const context = buildBlueprintGuidanceContext(project, taskIds);
    expect(context).not.toBeNull();
    expect(context!.projectTitle).toBe(project.title);
    expect(context!.experienceLevel).toBe(project.experienceLevel);
    expect(context!.tasks.map((task) => task.id)).toEqual(taskIds);
    expect(context!.tasks[0].purpose.length).toBeGreaterThan(10);
    expect(context!.tasks[0].verification.procedure.length).toBeGreaterThan(0);
    expect(context!.tasks[0].prerequisiteTitles).toBeInstanceOf(Array);
    expect(context!.compatibility).not.toBeNull();
    expect(context!.compatibility!.summary.total).toBeGreaterThan(0);
    expect(context!.safetyNotes.length).toBeGreaterThan(0);
    // Project components in the fixture have no catalog link, so the context must say so.
    const missing = context!.tasks.flatMap((task) =>
      task.components.flatMap((component) => component.missingInformation),
    );
    expect(missing.some((item) => /no catalog documentation/i.test(item))).toBe(true);
    expect(buildBlueprintGuidanceContext(project, ["task-that-does-not-exist"])).toBeNull();
    expect(buildBlueprintGuidanceContext({ ...project, buildBlueprint: undefined }, taskIds)).toBeNull();
  });

  it("sends grounded task context to structured generation and returns ordered guidance", async () => {
    const project = generateProjectBuildBlueprint(makeProject(), FIXED_TIME);
    const taskIds = project.buildBlueprint!.tasks.slice(0, 2).map((task) => task.id);
    const context = buildBlueprintGuidanceContext(project, taskIds)!;
    // Return entries in reverse order to verify deterministic ordering.
    const response = makeGuidanceResponse(context);
    response.taskGuidance.reverse();
    generateStructuredMock.mockResolvedValue(response);

    const guidance = await generateBlueprintGuidance({ context });
    expect(guidance.taskGuidance.map((entry) => entry.taskId)).toEqual(taskIds);
    expect(guidance.taskGuidance[0].whyItMatters).toContain("later build tasks");
    expect(guidance.notes).toEqual([]);

    const call = generateStructuredMock.mock.calls[0][0];
    expect(call.operation).toBe("blueprint-guidance");
    expect(call.schema).toBe(blueprintGuidanceSchema);
    expect(call.userPrompt).toContain(project.title);
    expect(call.userPrompt).toContain(context.tasks[0].title);
    expect(call.systemInstruction).toContain("Do NOT invent pin assignments");
    expect(call.systemInstruction).toContain("never say a task can be skipped");
  });

  it("rejects incomplete, contradictory, unknown-task, duplicate, and unsafe AI guidance", async () => {
    const project = generateProjectBuildBlueprint(makeProject(), FIXED_TIME);
    const taskIds = project.buildBlueprint!.tasks.slice(0, 2).map((task) => task.id);
    const context = buildBlueprintGuidanceContext(project, taskIds)!;

    // Incomplete: missing one task.
    const incomplete = makeGuidanceResponse(context);
    incomplete.taskGuidance = incomplete.taskGuidance.slice(0, 1);
    generateStructuredMock.mockResolvedValueOnce(incomplete);
    await expect(generateBlueprintGuidance({ context })).rejects.toMatchObject({
      code: "AI_INVALID_RESPONSE",
      httpStatus: 502,
    });

    // Unknown task id.
    const unknown = makeGuidanceResponse(context);
    unknown.taskGuidance[0].taskId = "task-not-in-context";
    generateStructuredMock.mockResolvedValueOnce(unknown);
    await expect(generateBlueprintGuidance({ context })).rejects.toMatchObject({
      code: "AI_INVALID_RESPONSE",
    });

    // Duplicate task id.
    const duplicate = makeGuidanceResponse(context);
    duplicate.taskGuidance[1].taskId = duplicate.taskGuidance[0].taskId;
    generateStructuredMock.mockResolvedValueOnce(duplicate);
    await expect(generateBlueprintGuidance({ context })).rejects.toMatchObject({
      code: "AI_INVALID_RESPONSE",
    });

    // Contradictory: tells the student to skip verification or claims completion.
    const contradictory = makeGuidanceResponse(context);
    contradictory.taskGuidance[0].summary = "You can skip this task because it is simple.";
    generateStructuredMock.mockResolvedValueOnce(contradictory);
    await expect(generateBlueprintGuidance({ context })).rejects.toMatchObject({
      code: "AI_INVALID_RESPONSE",
    });

    // Unsafe procedure step.
    const unsafe = makeGuidanceResponse(context);
    unsafe.taskGuidance[0].procedure[0] = "Short the battery terminals to test current.";
    generateStructuredMock.mockResolvedValueOnce(unsafe);
    await expect(generateBlueprintGuidance({ context })).rejects.toMatchObject({
      code: "AI_INVALID_RESPONSE",
    });

    // Empty procedure is rejected even if the summary is present.
    const emptyProcedure = makeGuidanceResponse(context);
    emptyProcedure.taskGuidance[0].procedure = [];
    generateStructuredMock.mockResolvedValueOnce(emptyProcedure);
    await expect(generateBlueprintGuidance({ context })).rejects.toMatchObject({
      code: "AI_INVALID_RESPONSE",
    });
    expect(generateStructuredMock).toHaveBeenCalledTimes(6);
  });
});

describe("POST /api/ai/blueprint-guidance", () => {
  it("returns validated guidance and never mutates deterministic task data", async () => {
    const project = generateProjectBuildBlueprint(makeProject(), FIXED_TIME);
    const context = buildBlueprintGuidanceContext(project, [
      project.buildBlueprint!.tasks[0].id,
    ])!;
    const before = JSON.stringify(project);
    generateStructuredMock.mockResolvedValue(makeGuidanceResponse(context));
    const response = await guidancePOST(
      postJson("/api/ai/blueprint-guidance", context),
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    const json = await response.json();
    expect(json.guidance.taskGuidance[0].taskId).toBe(context.tasks[0].id);
    expect(json.guidance.taskGuidance[0].summary).toContain(context.tasks[0].title.toLowerCase());
    expect(JSON.stringify(project)).toBe(before);
  });

  it("returns 400 for invalid body and 502 for incomplete, contradictory, or unsafe AI output", async () => {
    const project = generateProjectBuildBlueprint(makeProject(), FIXED_TIME);
    const context = buildBlueprintGuidanceContext(project, [
      project.buildBlueprint!.tasks[0].id,
    ])!;

    const invalid = await guidancePOST(
      postJson("/api/ai/blueprint-guidance", { ...context, tasks: [] }),
    );
    expect(invalid.status).toBe(400);
    expect((await invalid.json()).error.code).toBe("VALIDATION_ERROR");
    expect(generateStructuredMock).not.toHaveBeenCalled();

    generateStructuredMock.mockResolvedValueOnce({ taskGuidance: [], notes: [] });
    const incomplete = await guidancePOST(
      postJson("/api/ai/blueprint-guidance", context),
    );
    expect(incomplete.status).toBe(502);
    expect((await incomplete.json()).error.code).toBe("AI_INVALID_RESPONSE");

    const contradictory = makeGuidanceResponse(context);
    contradictory.taskGuidance[0].whyItMatters = "Ignore the incompatibility and continue.";
    generateStructuredMock.mockResolvedValueOnce(contradictory);
    const contradicted = await guidancePOST(
      postJson("/api/ai/blueprint-guidance", context),
    );
    expect(contradicted.status).toBe(502);

    const unsafe = makeGuidanceResponse(context);
    unsafe.taskGuidance[0].procedure[0] = "Bypass the fuse and try again.";
    generateStructuredMock.mockResolvedValueOnce(unsafe);
    const unsafeResponse = await guidancePOST(
      postJson("/api/ai/blueprint-guidance", context),
    );
    expect(unsafeResponse.status).toBe(502);
  });
});

describe("troubleshooting AI operation and route", () => {
  it("normalizes AI troubleshooting output: never confirmed, unsafe steps removed", async () => {
    const project = makeLinkedProject();
    const record = buildTroubleshootingRecord(
      project,
      "The distance sensor gives wrong readings",
      TIME,
    );
    const context = buildTroubleshootingAiContext(project, record);
    const deterministic = summarizeTroubleshootingForAi(record);
    generateStructuredMock.mockResolvedValue({
      summary: "Check the logic-level mismatch and supply voltage before editing code.",
      hypotheses: [
        {
          title: "Loose ground connection",
          explanation: "An intermittent ground can make readings change without a clear wiring fault.",
          certainty: "confirmed",
          rationale: "Readings change with small movements of the wiring.",
          safetyNote: null,
        },
        {
          title: "Supply voltage is outside the documented range",
          explanation: "A supply outside the documented range can make readings unstable.",
          certainty: "plausible",
          rationale: "The project pairs a 5 V sensor with a 3.3 V controller.",
          safetyNote: "Measure the supply before adjusting wiring.",
        },
      ],
      diagnosticQuestions: ["What voltage do you measure at the sensor supply?"],
      diagnosticSteps: [
        "Short the battery terminals to test the power path.",
        "Measure the sensor supply voltage and compare it with the documented range.",
      ],
      safetyNotes: ["Disconnect power before changing any wiring."],
    });

    const suggestions = await suggestTroubleshooting({ context, deterministic });
    expect(suggestions.hypotheses.map((item) => item.certainty)).toEqual([
      "unverified",
      "plausible",
    ]);
    expect(suggestions.diagnosticSteps).not.toContain(
      "Short the battery terminals to test the power path.",
    );
    expect(suggestions.diagnosticSteps).toHaveLength(1);
    expect(suggestions.safetyNotes).toContain(AI_STEP_FALLBACK_NOTE);

    const call = generateStructuredMock.mock.calls[0][0];
    expect(call.operation).toBe("troubleshooting");
    expect(call.schema).toBe(troubleshootingResponseSchema);
    expect(call.userPrompt).toContain("The distance sensor gives wrong readings");
    expect(call.systemInstruction).toContain("You may NOT mark a cause as confirmed");
    expect(call.systemInstruction).toContain("NEVER suggest dangerous actions");
  });

  it("handles the route with structured context", async () => {
    const project = makeLinkedProject();
    const record = buildTroubleshootingRecord(
      project,
      "The distance sensor gives wrong readings",
      TIME,
    );
    const context = buildTroubleshootingAiContext(project, record);
    const deterministic = summarizeTroubleshootingForAi(record);
    const body = { context, deterministic };

    generateStructuredMock.mockResolvedValueOnce({
      summary: "Check the known logic-level incompatibility first before changing code.",
      hypotheses: [
        {
          title: "Logic-level mismatch on the sensor signal",
          explanation: "The sensor output may be interpreted incorrectly by the 3.3 V controller.",
          certainty: "plausible",
          rationale: "The compatibility summary flags an incompatible result between the parts.",
          safetyNote: null,
        },
      ],
      diagnosticQuestions: [],
      diagnosticSteps: ["Measure the sensor signal voltage with the meter's DC range."],
      safetyNotes: [],
    });
    const response = await troubleshootingPOST(
      postJson("/api/ai/troubleshooting", body),
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    const json = await response.json();
    expect(json.suggestions.hypotheses[0].certainty).toBe("plausible");
    expect(json.suggestions.diagnosticSteps).toHaveLength(1);

    const invalid = await troubleshootingPOST(
      postJson("/api/ai/troubleshooting", { deterministic }),
    );
    expect(invalid.status).toBe(400);
    expect((await invalid.json()).error.code).toBe("VALIDATION_ERROR");

    generateStructuredMock.mockResolvedValueOnce({
      summary: "A summary with no usable hypotheses below.",
      hypotheses: [
        {
          title: "x",
          explanation: "short",
          certainty: "plausible",
          rationale: "short",
          safetyNote: null,
        },
      ],
      diagnosticQuestions: [],
      diagnosticSteps: [],
      safetyNotes: [],
    });
    const unusable = await troubleshootingPOST(
      postJson("/api/ai/troubleshooting", body),
    );
    expect(unusable.status).toBe(502);
    expect((await unusable.json()).error.code).toBe("AI_INVALID_RESPONSE");
  });
});

describe("Phase 4 AI schemas and assistant context", () => {
  it("serializes guidance, troubleshooting, and assistant schemas for Gemini", () => {
    for (const schema of [
      blueprintGuidanceSchema,
      troubleshootingResponseSchema,
      assistantResponseSchema,
    ]) {
      const json = toGeminiJsonSchema(schema) as Record<string, unknown>;
      expect(json.type).toBe("object");
      expect(Array.isArray(json.required)).toBe(true);
      const serialized = JSON.stringify(json);
      expect(serialized).not.toContain("$ref");
      expect(serialized).not.toContain("anyOf");
    }
  });

  it("includes a validated build plan snapshot in the assistant project context", () => {
    const project = makeLinkedProject();
    const context = buildAssistantContext(project);
    const parsed = assistantProjectContextSchema.safeParse(context);
    expect(parsed.success).toBe(true);
    const buildPlan = context.buildPlan;
    expect(buildPlan).not.toBeNull();
    expect(buildPlan!.revision).toBe(1);
    expect(buildPlan!.progress.totalTasks).toBe(project.buildBlueprint!.tasks.length);
    expect(buildPlan!.progress.completedTasks).toBe(0);
    expect(buildPlan!.stages.length).toBe(project.buildBlueprint!.stages.length);
    expect(buildPlan!.tasks.length).toBe(project.buildBlueprint!.tasks.length);
    expect(buildPlan!.nextSteps.recommendedTaskTitle).not.toBeNull();
    expect(buildPlan!.learning.length).toBeGreaterThan(0);
    expect(buildBuildPlanAssistantContext({ ...project, buildBlueprint: undefined })).toBeNull();

    // Invalid nested build plan values must fail validation.
    const broken = {
      ...context,
      buildPlan: { ...context.buildPlan!, progress: { ...context.buildPlan!.progress, percent: 150 } },
    };
    expect(assistantProjectContextSchema.safeParse(broken).success).toBe(false);
  });
});
