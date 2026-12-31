import { beforeEach, describe, expect, it, vi } from "vitest";

const { generateStructuredMock } = vi.hoisted(() => ({
  generateStructuredMock: vi.fn(),
}));

vi.mock("@/lib/ai/client", () => ({
  generateStructured: generateStructuredMock,
}));

import { POST } from "@/app/api/ai/studio-simulation/route";
import { explainStudioSimulation } from "@/lib/ai/operations";
import type { StudioSimulationAiContext } from "@/types/studio-simulation";

const CONTEXT: StudioSimulationAiContext = {
  projectTitle: "Phase 4 rover",
  simulationType: "mechanical",
  designRevision: 3,
  scenarioName: "Steep incline",
  status: "completed",
  approximate: true,
  inputs: [
    {
      label: "Motor stall torque",
      value: 4,
      unit: "kg·cm",
      source: "catalog",
    },
    {
      label: "Assembly mass override",
      value: 1.5,
      unit: "kg",
      source: "user",
    },
  ],
  outputs: [
    {
      label: "Available tractive force",
      value: 6.8646,
      unit: "N",
      source: "estimated",
      detail: "Calculated from catalog stall torque, wheel radius, and efficiency.",
    },
    {
      label: "Required force",
      value: 7.994,
      unit: "N",
      source: "estimated",
    },
  ],
  assumptions: ["Standard gravity is used."],
  warnings: ["Available tractive force is below the required force."],
  limitations: ["Stall torque is an upper bound."],
  improvements: [
    {
      title: "Proposed catalog motor with higher stall torque",
      detail: "Replacement recalculated with the same configuration.",
      tradeoff: "Lower top speed.",
    },
  ],
};

function post(body: unknown): Request {
  return new Request("http://localhost/api/ai/studio-simulation", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

function explanationResponse() {
  return {
    summary:
      "The deterministic engine reports that available wheel force is below the force required on this incline.",
    calculatedResults: [
      {
        label: "Available tractive force",
        statement: "The engine reports 6.8646 N of available tractive force.",
      },
      {
        label: "Required force",
        statement: "The engine reports 7.994 N required for the selected scenario.",
      },
    ],
    engineeringAssumptions: ["Standard gravity is assumed by the model."],
    suggestedImprovements: [
      {
        title: "Higher-torque catalog motor",
        rationale: "The engine recalculated the catalog alternative with the same configuration.",
        tradeoff: "Lower maximum speed.",
      },
    ],
    requiresVerification: ["Verify motor mass, driver current, and wheel mounting."],
    limitations: ["This simplified educational model does not replace a physical test."],
  };
}

beforeEach(() => {
  generateStructuredMock.mockReset();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("Studio Phase 4 — AI simulation explanations", () => {
  it("sends only structured deterministic context and returns AI text without altering engine outputs", async () => {
    generateStructuredMock.mockResolvedValue(explanationResponse());
    const response = await POST(post({ context: CONTEXT }));
    expect(response.status).toBe(200);
    const body = (await response.json()) as {
      explanation: {
        calculatedResults: Array<{ statement: string }>;
        summary: string;
        requiresVerification: string[];
      };
    };
    expect(generateStructuredMock).toHaveBeenCalledTimes(1);
    const call = generateStructuredMock.mock.calls[0][0];
    expect(call.operation).toBe("studio-simulation-explanation");
    expect(call.temperature).toBe(0.3);
    expect(call.userPrompt).toContain("Available tractive force");
    expect(call.userPrompt).toContain("6.8646");
    expect(call.userPrompt).toContain("Steep incline");
    expect(call.userPrompt).toContain("user");
    expect(call.userPrompt).toContain("catalog");
    // The route returns explanation text only; deterministic numerical outputs are not mutable by AI.
    expect(JSON.stringify(body)).not.toContain('"outputs"');
    expect(body.explanation.summary).toBe(explanationResponse().summary);
    expect(body.explanation.calculatedResults[0].statement).toContain("6.8646 N");
    expect(Array.isArray(body.explanation.requiresVerification)).toBe(true);
  });

  it("rejects malformed requests before calling Gemini", async () => {
    const missingContext = await POST(post({}));
    expect(missingContext.status).toBe(400);
    const badType = await POST(
      post({ context: { ...CONTEXT, simulationType: "cfd" } }),
    );
    expect(badType.status).toBe(400);
    expect(generateStructuredMock).not.toHaveBeenCalled();
  });

  it("rejects model responses that falsely claim certification or a physical test", async () => {
    generateStructuredMock.mockResolvedValue({
      ...explanationResponse(),
      summary: "This simulation proves the design is certified safe and no physical test is needed.",
    });
    await expect(explainStudioSimulation(CONTEXT)).rejects.toThrow(/overclaimed/i);
    const response = await POST(post({ context: CONTEXT }));
    expect(response.ok).toBe(false);
    expect(generateStructuredMock).toHaveBeenCalledTimes(2);
  });
});
