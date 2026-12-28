import { beforeEach, describe, expect, it, vi } from "vitest";

const { generateStructuredMock } = vi.hoisted(() => ({
  generateStructuredMock: vi.fn(),
}));

vi.mock("@/lib/ai/client", () => ({
  generateStructured: generateStructuredMock,
}));

import { POST as simulationAnalysisPOST } from "@/app/api/ai/simulation-analysis/route";
import {
  containsSimulationSafetyOverclaim,
  explainSimulation,
  normalizeSimulationAnalysis,
} from "@/lib/ai/operations";
import { AiError } from "@/lib/ai/errors";
import { simulationAnalysisSchema } from "@/lib/ai/schemas/simulation-analysis-schema";
import {
  buildSimulationAiContext,
} from "@/lib/simulation/ai-payload";
import {
  defaultParameterValues,
  requireSimulationDefinition,
  runSimulation,
} from "@/lib/simulation/engine";
import {
  compareExperiments,
  createExperiment,
} from "@/lib/simulation/experiments";
import type {
  SimulationAnalysisContext,
  SimulationAnalysisResponse,
} from "@/types/ai";

const TIME = "2026-12-28T12:00:00.000Z";

function motorParameters(overrides: Record<string, number | string> = {}) {
  return {
    ...defaultParameterValues(requireSimulationDefinition("dc-motor")),
    ...overrides,
  };
}

function makeMotorResult(overrides: Record<string, number | string> = {}) {
  return runSimulation("dc-motor", motorParameters(overrides), { now: TIME });
}

function makeContext(options: { comparison?: boolean; question?: string | null } = {}): SimulationAnalysisContext {
  const result = makeMotorResult();
  const base = createExperiment({
    simulationId: "dc-motor",
    name: "Base 6 V",
    parameters: motorParameters(),
    now: TIME,
  });
  const changed = createExperiment({
    simulationId: "dc-motor",
    name: "9 V",
    parameters: motorParameters({ supplyVoltage: 9 }),
    now: TIME,
  });
  return buildSimulationAiContext({
    result,
    question: options.question ?? null,
    projectTitle: "Rover project",
    experienceLevel: "beginner",
    comparison: options.comparison ? compareExperiments([base, changed]) : null,
  });
}

function makeRawResponse(overrides: Record<string, unknown> = {}) {
  return {
    summary: "At 6 V the motor reaches about 126 rpm at steady state.",
    explanation:
      "The calculated steady-state speed is 126.09 rpm and the current is 0.279 A. The supply voltage sets the back-EMF and therefore the steady-state speed in this simplified linear model.",
    parameterInsights: [
      { parameter: "supplyVoltage", explanation: "More supply voltage raises the no-load speed." },
    ],
    hypothesisSuggestion: "Raising the supply voltage will raise the steady-state speed.",
    followUpExperiments: [
      {
        title: "Raise supply voltage to 9 V",
        reason: "Check how the calculated speed changes with a higher supply voltage.",
        suggestedChanges: [{ parameter: "supplyVoltage", value: 9, unit: "V" }],
      },
    ],
    designConsiderations: [
      {
        title: "Check motor and driver voltage ratings",
        explanation: "Changing the supply voltage changes current and heating in the real circuit.",
        tradeoffs: ["Higher voltage can overheat a motor rated for 6 V."],
        subsystems: ["Feedback"],
      },
    ],
    safetyNotes: ["The simplified model does not predict heating."],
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

describe("simulation AI context payload", () => {
  it("sends only actual inputs, outputs, equations, assumptions, limitations, and result metadata", () => {
    const result = makeMotorResult();
    const context = buildSimulationAiContext({
      result,
      projectTitle: "  Rover project  ",
      experienceLevel: "intermediate",
    });
    expect(context.projectTitle).toBe("Rover project");
    expect(context.experienceLevel).toBe("intermediate");
    expect(context.availability).toBe("illustrative-values");
    expect(context.simulation.id).toBe("dc-motor");
    expect(context.simulation.modelVersion).toBe("dc-motor-v1");
    expect(context.simulation.modelLabel).toBe(result.modelLabel);
    expect(context.simulation.equations.length).toBeGreaterThan(0);
    expect(context.simulation.assumptions).toEqual(result.assumptions);
    expect(context.simulation.limitations).toEqual(result.limitations);
    expect(context.simulation.parameters.find((parameter) => parameter.id === "supplyVoltage")).toMatchObject({
      label: "Supply voltage",
      unit: "V",
      min: 0,
      max: 60,
    });
    const supplyInput = context.inputs.find((input) => input.id === "supplyVoltage")!;
    expect(supplyInput).toMatchObject({ value: 6, unit: "V", source: "illustrative" });
    expect(supplyInput.sourceNote).toMatch(/teaching example/i);
    const rpm = context.outputs.find((output) => output.id === "steadyStateRpm")!;
    expect(rpm.value).toBe(result.outputs.find((output) => output.id === "steadyStateRpm")!.value);
    const speedSummary = context.seriesSummaries.find((series) => series.label.includes("speed"));
    expect(speedSummary?.pointCount).toBeGreaterThan(1);
    expect(speedSummary?.minY).toBe(0);
    expect(speedSummary?.maxY).toBeGreaterThan(100);
    expect(context.warnings).toEqual(result.warnings);
    expect(context.comparison).toBeNull();
  });

  it("marks project-values availability when catalog-derived values were used and includes comparison data", () => {
    const result = runSimulation("dc-motor", motorParameters(), {
      now: TIME,
      parameterSources: {
        supplyVoltage: {
          source: "catalog-derived",
          label: "Rated voltage from Pololu 3704",
          note: "Catalog verification status: verified.",
        },
      },
    });
    const context = buildSimulationAiContext({
      result,
      question: "  Why does the speed drop?  ",
      comparison: compareExperiments([
        createExperiment({ simulationId: "dc-motor", name: "Base", parameters: motorParameters(), now: TIME }),
        createExperiment({
          simulationId: "dc-motor",
          name: "Higher voltage",
          parameters: motorParameters({ supplyVoltage: 9 }),
          now: TIME,
        }),
      ]),
    });
    expect(context.availability).toBe("project-values");
    const supplyInput = context.inputs.find((input) => input.id === "supplyVoltage")!;
    expect(supplyInput.source).toBe("catalog-derived");
    expect(supplyInput.sourceNote).toContain("verified");
    expect(context.question).toBe("Why does the speed drop?");
    expect(context.comparison?.experimentNames).toEqual(["Base", "Higher voltage"]);
    expect(context.comparison?.changedParameters).toEqual([
      { label: "Supply voltage", values: ["6 V", "9 V"] },
    ]);
    expect(context.comparison?.changedOutputs.some((output) => output.label === "Steady-state speed")).toBe(true);
    expect(context.comparison?.multipleVariablesChanged).toBe(false);
    expect(context.simulation.parameters.find((parameter) => parameter.id === "windingResistance")?.options).toBeNull();
  });
});

describe("simulation analysis operation and normalization", () => {
  it("sends grounded context to Gemini and returns an AI interpretation with validated suggestions", async () => {
    const context = makeContext();
    generateStructuredMock.mockResolvedValue(makeRawResponse());
    const analysis = await explainSimulation({ context });

    expect(generateStructuredMock).toHaveBeenCalledTimes(1);
    const call = generateStructuredMock.mock.calls[0][0];
    expect(call.operation).toBe("simulation-analysis");
    expect(call.schema).toBe(simulationAnalysisSchema);
    expect(call.userPrompt).toContain('"steadyStateRpm"');
    const rpmValue = context.outputs.find((output) => output.id === "steadyStateRpm")!.value!;
    expect(call.userPrompt).toContain(String(rpmValue));
    expect(call.systemInstruction).toContain("Never invent, estimate, round away, or alter calculated values");
    expect(call.systemInstruction).toContain("proves real-world safety");
    expect(call.systemInstruction).toContain("illustrative example");
    expect(call.systemInstruction).toContain("Do not claim that the simulation proves real-world safety");

    expect(analysis.source).toBe("ai-interpretation");
    expect(analysis.summary).toContain("126 rpm");
    expect(analysis.parameterInsights).toEqual([
      { parameter: "Supply voltage", explanation: "More supply voltage raises the no-load speed." },
    ]);
    expect(analysis.followUpExperiments[0].suggestedChanges).toEqual([
      { parameter: "supplyVoltage", value: 9, unit: "V" },
    ]);
    expect(analysis.designConsiderations[0].subsystems).toEqual(["Feedback"]);
    expect(analysis.safetyNotes).toContain("The simplified model does not predict heating.");
    expect(
      analysis.safetyNotes.some((note) => /AI-generated from the calculated outputs/i.test(note)),
    ).toBe(true);
    expect(
      analysis.safetyNotes.some((note) => /does not change the model results/i.test(note)),
    ).toBe(true);
  });

  it("answers a specific student question using the actual result", async () => {
    const context = makeContext({ question: "Why does the motor slow down when I increase the load?" });
    generateStructuredMock.mockResolvedValue(
      makeRawResponse({
        summary: "More load torque lowers the calculated steady-state speed.",
        explanation:
          "In this linear model the steady-state speed falls as load torque rises. The result shown was calculated at a load torque of 0.05 N·m; the supply voltage and motor constants were held constant.",
      }),
    );
    const analysis = await explainSimulation({ context });
    const call = generateStructuredMock.mock.calls[0][0];
    expect(call.userPrompt).toContain("Why does the motor slow down when I increase the load?");
    expect(analysis.explanation).toContain("load torque");
  });

  it("drops hallucinated parameters, invalid or unchanged follow-up values, unsafe advice, and overclaims", () => {
    const baseContext = makeContext({ comparison: true });
    const context: SimulationAnalysisContext = {
      ...baseContext,
      comparison: { ...baseContext.comparison!, multipleVariablesChanged: true },
    };
    const raw = makeRawResponse({
      parameterInsights: [
        { parameter: "supplyVoltage", explanation: "Valid insight." },
        { parameter: "hiddenTurboMode", explanation: "Invented parameter insight." },
        { parameter: "supplyVoltage", explanation: "Duplicate insight." },
      ],
      followUpExperiments: [
        {
          title: "Valid follow-up",
          reason: "Uses a valid numeric parameter inside its range.",
          suggestedChanges: [
            { parameter: "supplyVoltage", value: 9, unit: "V" },
            { parameter: "hiddenTurboMode", value: 2, unit: "" },
            { parameter: "supplyVoltage", value: 999, unit: "V" },
            { parameter: "loadTorque", value: 0.05, unit: "N·m" },
            { parameter: "windingResistance", value: "2.1", unit: "Ω" },
          ],
        },
        {
          title: "No valid changes",
          reason: "All suggested changes are invalid for this model.",
          suggestedChanges: [{ parameter: "windingResistance", value: -1, unit: "Ω" }],
        },
      ],
      designConsiderations: [
        {
          title: "Valid consideration",
          explanation: "Consider the motor's rated voltage before raising the supply.",
          tradeoffs: ["Higher voltage increases heating."],
          subsystems: ["Electronics"],
        },
        {
          title: "Unsafe consideration",
          explanation: "Bypass the fuse and short the battery terminals with a wire.",
          tradeoffs: [],
          subsystems: [],
        },
        {
          title: "Overclaim consideration",
          explanation: "This simulation proves the motor is safe to use at any voltage.",
          tradeoffs: [],
          subsystems: [],
        },
      ],
    });
    const analysis = normalizeSimulationAnalysis(raw as never, context);
    expect(analysis.parameterInsights).toEqual([
      { parameter: "Supply voltage", explanation: "Valid insight." },
    ]);
    expect(analysis.followUpExperiments).toHaveLength(2);
    expect(analysis.followUpExperiments[0].suggestedChanges).toEqual([
      { parameter: "supplyVoltage", value: 9, unit: "V" },
    ]);
    expect(analysis.followUpExperiments[1].suggestedChanges).toEqual([]);
    expect(analysis.designConsiderations.map((item) => item.title)).toEqual(["Valid consideration"]);
    expect(
      analysis.safetyNotes.some((note) => /Multiple parameters changed/i.test(note) || /multiple variables/i.test(note)),
    ).toBe(true);
  });

  it("validates select parameter suggestions against allowed option values", () => {
    const definition = requireSimulationDefinition("projectile");
    const result = runSimulation("projectile", defaultParameterValues(definition), { now: TIME });
    const context = buildSimulationAiContext({ result });
    const raw = makeRawResponse({
      parameterInsights: [],
      followUpExperiments: [
        {
          title: "Turn on drag",
          reason: "Compare with a quadratic drag model.",
          suggestedChanges: [
            { parameter: "dragModel", value: "quadratic", unit: "" },
            { parameter: "dragModel", value: "cubic", unit: "" },
            { parameter: "launchAngleDeg", value: 60, unit: "°" },
            { parameter: "launchAngleDeg", value: 120, unit: "°" },
          ],
        },
      ],
      designConsiderations: [],
    });
    const analysis = normalizeSimulationAnalysis(raw as never, context);
    expect(analysis.followUpExperiments[0].suggestedChanges).toEqual([
      { parameter: "dragModel", value: "quadratic", unit: "" },
      { parameter: "launchAngleDeg", value: 60, unit: "°" },
    ]);
  });

  it("rejects AI output that claims the simulation proves real-world safety", async () => {
    expect(containsSimulationSafetyOverclaim("This simulation proves the rover is safe.")).toBe(true);
    expect(containsSimulationSafetyOverclaim("The model guarantees the design will not fail.")).toBe(true);
    expect(containsSimulationSafetyOverclaim("This simulation does not prove real-world safety.")).toBe(false);
    expect(containsSimulationSafetyOverclaim("The result cannot guarantee that the robot is safe.")).toBe(false);

    const context = makeContext();
    const raw = makeRawResponse({
      summary: "This simulation proves the motor is safe to build.",
    });
    expect(() => normalizeSimulationAnalysis(raw as never, context)).toThrow(/proves real-world safety/i);
    generateStructuredMock.mockResolvedValue(raw);
    await expect(explainSimulation({ context })).rejects.toMatchObject({
      name: "AiError",
      code: "AI_INVALID_RESPONSE",
    });
    expect(console.error).toHaveBeenCalled();
  });

  it("rejects incomplete AI explanations instead of returning empty text", () => {
    const context = makeContext();
    const raw = makeRawResponse({ summary: "Too", explanation: "Also short" });
    expect(() => normalizeSimulationAnalysis(raw as never, context)).toThrow(/incomplete simulation explanation/i);
  });
});

describe("simulation analysis API route", () => {
  it("returns the validated AI interpretation for a valid request", async () => {
    const context = makeContext();
    generateStructuredMock.mockResolvedValue(makeRawResponse());
    const response = await simulationAnalysisPOST(
      postJson("/api/ai/simulation-analysis", { context }),
    );
    expect(response.status).toBe(200);
    const body = (await response.json()) as { analysis: SimulationAnalysisResponse };
    expect(body.analysis.source).toBe("ai-interpretation");
    expect(body.analysis.followUpExperiments[0].suggestedChanges).toEqual([
      { parameter: "supplyVoltage", value: 9, unit: "V" },
    ]);
  });

  it("rejects malformed request bodies and oversized context fields with validation errors", async () => {
    const missing = await simulationAnalysisPOST(postJson("/api/ai/simulation-analysis", {}));
    expect(missing.status).toBe(400);
    const missingBody = (await missing.json()) as { error: { code: string } };
    expect(missingBody.error.code).toBe("VALIDATION_ERROR");

    const context = makeContext();
    const invalid = JSON.parse(JSON.stringify(context)) as SimulationAnalysisContext;
    invalid.question = "x".repeat(600);
    const bad = await simulationAnalysisPOST(
      postJson("/api/ai/simulation-analysis", { context: invalid }),
    );
    expect(bad.status).toBe(400);
    expect(generateStructuredMock).not.toHaveBeenCalled();
  });

  it("maps AI safety overclaims to a non-success error response", async () => {
    const context = makeContext();
    generateStructuredMock.mockResolvedValue(
      makeRawResponse({ summary: "The simulation proves the project is safe." }),
    );
    const response = await simulationAnalysisPOST(
      postJson("/api/ai/simulation-analysis", { context }),
    );
    expect(response.ok).toBe(false);
    const body = (await response.json()) as { error: { code: string; message: string } };
    expect(body.error.code).toBe("AI_INVALID_RESPONSE");
    expect(body.error.message).toMatch(/proves real-world safety/i);
    expect(new AiError("AI_INVALID_RESPONSE", "test").code).toBe("AI_INVALID_RESPONSE");
  });
});
