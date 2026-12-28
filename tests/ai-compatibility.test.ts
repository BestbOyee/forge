import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { createMock, ctorMock } = vi.hoisted(() => ({
  createMock: vi.fn(),
  ctorMock: vi.fn(),
}));

vi.mock("@google/genai", () => ({
  GoogleGenAI: class MockGoogleGenAI {
    interactions = { create: createMock };
    constructor(options: unknown) {
      ctorMock(options);
    }
  },
}));

import { askEngineeringAssistant } from "@/lib/ai/operations";
import { AiError } from "@/lib/ai/errors";
import { resetGeminiClientCache } from "@/lib/ai/client";
import { CATALOG_COMPONENTS } from "@/lib/catalog/data";
import { createProjectComponentFromCatalog } from "@/lib/catalog/project-link";
import {
  applyBlueprintToProject,
  buildAssistantContext,
  createProjectFromInterpretation,
} from "@/lib/projects/workflow";
import type { AssistantProjectContext, AssistantResponse } from "@/types/ai";
import type { EngineeringBlueprint } from "@/types/engineering";
import type { EngineeringProject, ProjectIdeaRequest } from "@/types/project";
import { assistantProjectContextSchema } from "@/lib/validation/assistant";
import { validIdeaRequest, validInterpretation } from "./fixtures";

const NOW = "2026-12-28T10:00:00.000Z";
const originalKey = process.env.GEMINI_API_KEY;

function completed(outputText: string) {
  return { id: "int-phase3", status: "completed", output_text: outputText, steps: [] };
}

function makeProject(): EngineeringProject {
  const request: ProjectIdeaRequest = {
    ...validIdeaRequest,
    budget: 200,
    availableTools: ["Multimeter", "Soldering iron"],
    availableMaterials: ["Electrical tape"],
    availableSoftware: ["Arduino IDE"],
    availableTime: { hoursPerWeek: 5, weeks: 8, totalHours: 40 },
  };
  const make = (id: string, catalogId: string, subsystemId: string) => {
    const catalog = CATALOG_COMPONENTS.find((component) => component.id === catalogId)!;
    return createProjectComponentFromCatalog({ id, catalog, subsystemId });
  };
  const components = [
    make("bat", "lipo-3v7-2000mah", "power"),
    make("uno", "arduino-uno-r3", "control"),
    make("wires", "generic-jumper-wires", "control"),
  ];
  const blueprint: EngineeringBlueprint = {
    objective: "Build a small battery-powered project safely.",
    systemOverview: "A microcontroller, battery, and wiring.",
    subsystems: [
      {
        id: "power",
        name: "Power",
        description: "Battery power.",
        function: "Store and deliver power.",
        componentIds: ["bat"],
        dependencies: [],
      },
      {
        id: "control",
        name: "Control",
        description: "Controller and wiring.",
        function: "Run the project logic.",
        componentIds: ["uno", "wires"],
        dependencies: ["power"],
      },
    ],
    components,
    requiredTools: ["Multimeter", "Soldering iron"],
    requiredMaterials: ["Electrical tape"],
    requiredSoftware: ["Arduino IDE"],
    requiredSkills: ["Basic programming"],
    stages: [
      {
        id: "stage-1",
        title: "Assemble the prototype",
        description: "Connect power and controller.",
        prerequisites: [],
        requiredComponents: ["bat", "uno", "wires"],
        completionCriteria: ["The board powers on."],
        expectedResult: "A powered controller.",
        estimatedDuration: "4 hours",
        estimatedDurationHours: 4,
        phase: "construction",
        status: "not-started",
      },
    ],
    estimatedDifficulty: "low",
    technicalRisks: [],
    testingObjectives: [],
    safetyNotes: ["Check polarity before applying power."],
    safetyStatus: "standard",
    assumptions: [],
    unverifiedItems: [],
    estimatedTotalHours: 4,
  };
  const interpreted = createProjectFromInterpretation({
    id: "phase3-ai-project",
    request,
    interpretation: validInterpretation,
    now: NOW,
  });
  return applyBlueprintToProject(interpreted, blueprint, { now: NOW });
}

function serializedContext(project: EngineeringProject): AssistantProjectContext {
  return JSON.parse(JSON.stringify(buildAssistantContext(project))) as AssistantProjectContext;
}

const validReply: AssistantResponse = {
  answer:
    "The deterministic check reports that the battery supply is incompatible with the Arduino Uno. Use the listed supported alternative or add a 5 V supply.",
  keyPoints: [
    "The battery voltage is outside the Arduino Uno's required supply range.",
    "The compatibility result comes from the deterministic engine, not from me.",
  ],
  followUpQuestions: ["Do you want to compare the supported power-supply changes?"],
  safetyNotes: ["Do not connect a voltage outside the board's rated input range."],
};

beforeEach(() => {
  createMock.mockReset();
  ctorMock.mockReset();
  resetGeminiClientCache();
  process.env.GEMINI_API_KEY = "phase3-test-key-not-real";
  delete process.env.GEMINI_MODEL;
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  resetGeminiClientCache();
  if (originalKey === undefined) delete process.env.GEMINI_API_KEY;
  else process.env.GEMINI_API_KEY = originalKey;
});

describe("Gemini explanation of deterministic compatibility results", () => {
  it("sends real compatibility results in the prompt and returns the validated answer", async () => {
    const project = makeProject();
    const context = serializedContext(project);
    expect(assistantProjectContextSchema.safeParse(context).success).toBe(true);
    expect(context.compatibility?.status).toBe("conflict");

    createMock.mockResolvedValue(completed(JSON.stringify(validReply)));
    const result = await askEngineeringAssistant({
      message: "Why is my battery not compatible with the Arduino?",
      history: [],
      projectContext: context,
    });

    expect(result).toEqual(validReply);
    expect(createMock).toHaveBeenCalledTimes(1);
    const request = createMock.mock.calls[0][0];
    expect(request.system_instruction).toMatch(/compatibility is authoritative/i);
    expect(request.system_instruction).toMatch(/never override/i);
    expect(request.system_instruction).toMatch(/never present Unknown as compatible/i);
    expect(request.input).toContain('"compatibility"');
    expect(request.input).toContain('"status": "incompatible"');
    expect(request.input).toContain("el-supply-uno");
    expect(request.input).toContain("Raspberry Pi Pico");
    expect(request.input).toContain("Power supply for Arduino Uno Rev3");
    expect(request.tools.map((tool: { name: string }) => tool.name)).toContain(
      "run_feasibility_check",
    );
    // The API key is only passed to the SDK constructor, never in the prompt.
    expect(JSON.stringify(request)).not.toContain("phase3-test-key-not-real");
    expect(request.input).not.toContain("phase3-test-key-not-real");
  });

  it("handles invalid Gemini output without altering deterministic compatibility results", async () => {
    const project = makeProject();
    const context = serializedContext(project);
    const before = JSON.stringify(project.compatibility);

    createMock.mockResolvedValue(completed("not json at all {"));
    await expect(
      askEngineeringAssistant({ message: "Explain the issue.", history: [], projectContext: context }),
    ).rejects.toMatchObject({ code: "AI_INVALID_RESPONSE", httpStatus: 502 });

    createMock.mockResolvedValue(completed(JSON.stringify({ answer: "Missing arrays" })));
    await expect(
      askEngineeringAssistant({ message: "Explain the issue.", history: [], projectContext: context }),
    ).rejects.toMatchObject({ code: "AI_INVALID_RESPONSE" });

    // Deterministic report is unchanged: the AI cannot edit compatibility results.
    expect(JSON.stringify(project.compatibility)).toBe(before);
    expect(
      project.compatibility?.results.find((result) => result.id === "el-supply-uno")?.status,
    ).toBe("incompatible");
  });

  it("keeps deterministic compatibility authoritative even if model text disagrees", async () => {
    const project = makeProject();
    const context = serializedContext(project);
    createMock.mockResolvedValue(
      completed(
        JSON.stringify({
          ...validReply,
          answer: "The battery is fully compatible with the Arduino.",
        }),
      ),
    );
    const result = await askEngineeringAssistant({
      message: "Is it compatible?",
      history: [],
      projectContext: context,
    });
    expect(result.answer).toContain("fully compatible");
    // The stored engineering result remains incompatible; AI output never overwrites it.
    expect(project.compatibility?.results.find((r) => r.id === "el-supply-uno")?.status).toBe(
      "incompatible",
    );
    expect(project.feasibility?.compatibilityAssessment?.status).toBe("conflict");
    expect(context.compatibility?.summary.incompatible).toBeGreaterThan(0);
  });

  it("never exposes the API key when Gemini authentication fails", async () => {
    const project = makeProject();
    const context = serializedContext(project);
    process.env.GEMINI_API_KEY = "ultra-secret-phase3-key";
    createMock.mockRejectedValue(
      Object.assign(new Error("API key ultra-secret-phase3-key is invalid"), { status: 401 }),
    );
    try {
      await askEngineeringAssistant({
        message: "Explain the compatibility results.",
        history: [],
        projectContext: context,
      });
      throw new Error("Expected the assistant call to fail");
    } catch (error) {
      expect(error).toBeInstanceOf(AiError);
      const aiError = error as AiError;
      expect(aiError.code).toBe("AI_AUTH_FAILED");
      expect(aiError.message).not.toContain("ultra-secret-phase3-key");
      expect(aiError.userMessage).not.toContain("ultra-secret-phase3-key");
    }
    const request = createMock.mock.calls[0][0];
    expect(JSON.stringify(request)).not.toContain("ultra-secret-phase3-key");
  });

  it("does not need a live key or make a request when credentials are missing", async () => {
    delete process.env.GEMINI_API_KEY;
    const project = makeProject();
    const context = serializedContext(project);
    await expect(
      askEngineeringAssistant({ message: "Explain the issue.", history: [], projectContext: context }),
    ).rejects.toMatchObject({ code: "AI_NOT_CONFIGURED" });
    expect(createMock).not.toHaveBeenCalled();
  });
});
