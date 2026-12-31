import { beforeEach, describe, expect, it, vi } from "vitest";

const { generateStructuredMock } = vi.hoisted(() => ({
  generateStructuredMock: vi.fn(),
}));

vi.mock("@/lib/ai/client", () => ({
  generateStructured: generateStructuredMock,
}));

import { POST } from "@/app/api/ai/studio-assistant/route";
import {
  buildStudioDesignContext,
  projectContextFromProject,
  type StudioAiProjectInput,
} from "@/lib/studio/ai-context";
import { analyzeStudioDesign } from "@/lib/studio/analysis";
import type { StudioDocument } from "@/lib/studio/design";
import { STUDIO_AI_SUGGESTED_PROMPTS } from "@/types/studio-ai";
import type {
  StudioAiDesignContext,
  StudioAiAssistantReply,
  StudioDesignProposal,
} from "@/types/studio-ai";
import type { StudioAssistantResponseDraft } from "@/lib/ai/schemas/studio-assistant-schema";
import type { StudioComponentInstance, StudioDesign } from "@/types/studio";

const PROJECT: StudioAiProjectInput = {
  id: "project-rover",
  title: "Phase 6 rover",
  description: "A small four-wheel rover with a camera and sensors.",
  originalIdea: "Build a rover that maps a room.",
  objective: "Carry a camera for 30 minutes on uneven terrain.",
  discipline: "robotics-electronics",
  experienceLevel: "intermediate",
  budget: 100,
  desiredOutcome: "A working prototype and a validated parts list.",
  availableTools: ["3D printer"],
  availableMaterials: ["PLA filament"],
  availableTime: { totalHours: 20 },
};

function instance(
  id: string,
  catalogComponentId: string,
  position: { x: number; y: number; z: number } = { x: 0, y: 0, z: 0 },
): StudioComponentInstance {
  return {
    id,
    catalogComponentId,
    position,
    rotation: { x: 0, y: 0, z: 0 },
    scale: 1,
    modelReference: null,
  };
}

function makeDocument(): StudioDocument {
  return {
    name: "Rover assembly",
    description: "Initial rover layout",
    components: [
      instance("controller-1", "arduino-uno-r3"),
      instance("battery-1", "lipo-3v7-2000mah", { x: 6, y: 0, z: 0 }),
      instance("motor-1", "pololu-3704-20d-100-1", { x: 0, y: 0, z: 8 }),
      instance("driver-1", "tb6612fng", { x: 10, y: 0, z: 0 }),
      instance("sensor-1", "hc-sr04", { x: 14, y: 0, z: 0 }),
    ],
    connections: [],
  };
}

function makeDesignContext(document = makeDocument()): StudioAiDesignContext {
  const design: Pick<StudioDesign, "id" | "projectId" | "name" | "description" | "revision" | "updatedAt"> = {
    id: "design-rover",
    projectId: PROJECT.id,
    name: document.name,
    description: document.description,
    revision: 4,
    updatedAt: "2026-12-31T12:00:00.000Z",
  };
  return buildStudioDesignContext({
    design,
    document,
    project: PROJECT,
    analysis: analyzeStudioDesign(document),
    simulationRuns: [],
  });
}

function requestBody(overrides: Record<string, unknown> = {}) {
  const designContext = makeDesignContext();
  return {
    message: "Analyze my current design.",
    history: [],
    designContext,
    projectContext: projectContextFromProject(PROJECT),
    activeProposal: null,
    ...overrides,
  };
}

function post(body: unknown): Request {
  return new Request("http://localhost/api/ai/studio-assistant", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

function emptyProposal(): StudioAssistantResponseDraft["proposal"] {
  return {
    mode: "none",
    title: "",
    description: "",
    rationale: "",
    discipline: "robotics-electronics",
    assumptions: [],
    unresolvedRequirements: [],
    warnings: [],
    components: [],
    connections: [],
    groups: [],
    operations: [],
  };
}

function textResponse(
  overrides: Partial<StudioAssistantResponseDraft> = {},
): StudioAssistantResponseDraft {
  return {
    reply:
      "Your battery-1 is mounted at the rear of the assembly next to the controller-1 board.",
    claims: [
      {
        statement: "battery-1 is at position x = 6 cm.",
        level: "VERIFIED",
        basis: "design context",
      },
    ],
    referencedInstanceIds: ["battery-1", "invented-instance"],
    clarifyingQuestions: [],
    proposal: emptyProposal(),
    ...overrides,
  };
}

function replaceProposalDraft(): StudioAssistantResponseDraft["proposal"] {
  return {
    mode: "replace",
    title: "Four-wheel rover",
    description: "A compact rover with a controller, battery, and distance sensor.",
    rationale: "Uses real catalog parts and estimates mass from catalog data.",
    discipline: "robotics-electronics",
    assumptions: ["Flat floor"],
    unresolvedRequirements: ["Camera not selected yet"],
    warnings: [],
    components: [
      {
        instanceId: "rover-controller",
        catalogComponentId: "arduino-uno-r3",
        position: { x: 0, y: 0, z: 0 },
        rotation: { x: 0, y: 0, z: 0 },
        scale: 1,
        configuration: [],
      },
      {
        instanceId: "rover-battery",
        catalogComponentId: "lipo-3v7-2000mah",
        position: { x: 12, y: 0, z: 0 },
        rotation: { x: 0, y: 0, z: 0 },
        scale: 1,
        configuration: [],
      },
    ],
    connections: [],
    groups: [],
    operations: [],
  };
}

function okReplaceResponse(): StudioAssistantResponseDraft {
  return textResponse({
    reply:
      "I built a preliminary four-wheel rover proposal using arduino-uno-r3 and lipo-3v7-2000mah. Review it in the 3D viewport.",
    claims: [
      {
        statement: "The controller catalog entry is arduino-uno-r3.",
        level: "VERIFIED",
        basis: "search_component_catalog",
      },
      {
        statement: "The estimated mass comes from catalog mass values.",
        level: "CALCULATED",
        basis: "calculate_total_mass",
      },
    ],
    referencedInstanceIds: ["rover-controller", "rover-battery", "battery-1"],
    proposal: replaceProposalDraft(),
  });
}

beforeEach(() => {
  generateStructuredMock.mockReset();
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

describe("POST /api/ai/studio-assistant", () => {
  it("answers questions with filtered instance references and no proposal for mode none", async () => {
    generateStructuredMock.mockResolvedValueOnce(textResponse());

    const response = await POST(post(requestBody()));
    expect(response.status).toBe(200);
    const body = (await response.json()) as { reply: StudioAiAssistantReply };
    expect(body.reply.content).toContain("battery-1");
    expect(body.reply.referencedInstanceIds).toEqual(["battery-1"]);
    expect(body.reply.proposal).toBeNull();
    expect(body.reply.claims).toEqual([
      { statement: "battery-1 is at position x = 6 cm.", level: "VERIFIED", basis: "design context" },
    ]);

    expect(generateStructuredMock).toHaveBeenCalledTimes(1);
    const call = generateStructuredMock.mock.calls[0][0] as {
      operation: string;
      systemInstruction: string;
      userPrompt: string;
      tools: Array<{ name: string }>;
      executeTool: (call: unknown) => Promise<string>;
      maxToolRounds: number;
    };
    expect(call.operation).toBe("studio-assistant");
    expect(call.systemInstruction).toContain("Never invent catalog ids");
    expect(call.systemInstruction).toContain("revision 4");
    expect(call.userPrompt).toContain("battery-1");
    expect(call.userPrompt).toContain("Analyze my current design.");
    expect(call.userPrompt).toContain("Phase 6 rover");
    expect(call.tools.length).toBe(12);
    expect(call.tools.map((tool) => tool.name)).toEqual(
      expect.arrayContaining([
        "get_current_design",
        "search_component_catalog",
        "calculate_total_mass",
        "check_component_compatibility",
        "run_design_simulation",
        "generate_design_proposal",
        "propose_design_modification",
      ]),
    );
    expect(call.maxToolRounds).toBe(4);
    expect(typeof call.executeTool).toBe("function");
  });

  it("sends structured conversation history and active proposal context to the model", async () => {
    generateStructuredMock.mockResolvedValueOnce(textResponse());
    const activeProposal = {
      proposalId: "proposal-1",
      title: "Move battery",
      description: "Center the battery.",
      mode: "modify",
      baseRevision: 4,
      components: [],
      operations: [{ id: "op-1", type: "move-component", summary: "Center the battery." }],
    };
    await POST(
      post(
        requestBody({
          message: "Make it smaller.",
          history: [
            { role: "user", content: "Generate a four-wheel rover." },
            { role: "assistant", content: "Here is a rover proposal." },
          ],
          activeProposal,
        }),
      ),
    );
    const call = generateStructuredMock.mock.calls[0][0] as { userPrompt: string; systemInstruction: string };
    expect(call.userPrompt).toContain("Generate a four-wheel rover.");
    expect(call.userPrompt).toContain("Here is a rover proposal.");
    expect(call.userPrompt).toContain("active proposal");
    expect(call.userPrompt).toContain("proposal-1");
    expect(call.userPrompt).toContain("Make it smaller.");
  });

  it("validates that the request body matches the Studio AI contract", async () => {
    const missing = await POST(post({ message: "hi" }));
    expect(missing.status).toBe(400);
    const tooShort = await POST(post(requestBody({ message: "x" })));
    expect(tooShort.status).toBe(400);
    const badBody = await POST(
      new Request("http://localhost/api/ai/studio-assistant", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: "not-json",
      }),
    );
    expect(badBody.status).toBe(400);
    expect(generateStructuredMock).not.toHaveBeenCalled();
  });

  it("normalizes a replacement proposal against the real catalog and base revision", async () => {
    generateStructuredMock.mockResolvedValueOnce(okReplaceResponse());
    const response = await POST(post(requestBody({ message: "Generate a design from an idea." })));
    expect(response.status).toBe(200);
    const body = (await response.json()) as { reply: StudioAiAssistantReply };
    expect(body.reply.proposal).not.toBeNull();
    const proposal = body.reply.proposal as StudioDesignProposal;
    expect(proposal.mode).toBe("replace");
    expect(proposal.baseRevision).toBe(4);
    expect(proposal.baseDesignId).toBe("design-rover");
    expect(proposal.components.map((component) => component.catalogComponentId)).toEqual([
      "arduino-uno-r3",
      "lipo-3v7-2000mah",
    ]);
    expect(body.reply.referencedInstanceIds).toEqual([
      "rover-controller",
      "rover-battery",
      "battery-1",
    ]);
  });

  it("retries once when the model returns an invalid proposal, then succeeds", async () => {
    const invalid = okReplaceResponse();
    invalid.proposal = replaceProposalDraft();
    invalid.proposal.components = [
      {
        instanceId: "fake",
        catalogComponentId: "invented-catalog-part",
        position: { x: 0, y: 0, z: 0 },
        rotation: { x: 0, y: 0, z: 0 },
        scale: 1,
        configuration: [],
      },
    ];
    generateStructuredMock.mockResolvedValueOnce(invalid).mockResolvedValueOnce(okReplaceResponse());

    const response = await POST(post(requestBody({ message: "Generate a design from an idea." })));
    expect(response.status).toBe(200);
    expect(generateStructuredMock).toHaveBeenCalledTimes(2);
    const retryCall = generateStructuredMock.mock.calls[1][0] as { userPrompt: string };
    expect(retryCall.userPrompt).toContain("Fix these proposal validation errors");
    expect(retryCall.userPrompt).toContain("invented-catalog-part");
    const body = (await response.json()) as { reply: StudioAiAssistantReply };
    expect(body.reply.proposal?.components.map((component) => component.catalogComponentId)).toEqual([
      "arduino-uno-r3",
      "lipo-3v7-2000mah",
    ]);
  });

  it("fails cleanly after repeated invalid catalog ids and never returns an unvalidated proposal", async () => {
    const invalid = okReplaceResponse();
    invalid.proposal = replaceProposalDraft();
    invalid.proposal.components = [
      {
        instanceId: "fake",
        catalogComponentId: "invented-catalog-part",
        position: { x: 0, y: 0, z: 0 },
        rotation: { x: 0, y: 0, z: 0 },
        scale: 1,
        configuration: [],
      },
    ];
    generateStructuredMock.mockResolvedValue(invalid);
    const response = await POST(post(requestBody({ message: "Generate a design from an idea." })));
    expect(response.status).toBe(502);
    const body = (await response.json()) as { error: { code: string; message: string } };
    expect(body.error.code).toBe("AI_INVALID_RESPONSE");
    expect(body.error.message).toMatch(/not valid for the catalog|proposal/i);
    expect(generateStructuredMock).toHaveBeenCalledTimes(2);
  });

  it("retries responses that overclaim safety", async () => {
    generateStructuredMock
      .mockResolvedValueOnce(
        textResponse({
          reply: "This design is certified safe, so you can build it now.",
        }),
      )
      .mockResolvedValueOnce(textResponse());
    const response = await POST(post(requestBody()));
    expect(response.status).toBe(200);
    expect(generateStructuredMock).toHaveBeenCalledTimes(2);
    const retryCall = generateStructuredMock.mock.calls[1][0] as { userPrompt: string };
    expect(retryCall.userPrompt).toContain("Never claim a design is certified");
    const body = (await response.json()) as { reply: StudioAiAssistantReply };
    expect(body.reply.content).not.toMatch(/certified safe/i);
  });

  it("exposes deterministic engineering tool results through the controlled tool interface", async () => {
    let massResult: Record<string, unknown> | null = null;
    let searchResult: Record<string, unknown> | null = null;
    let proposalToolResult: Record<string, unknown> | null = null;
    let badLookup: Record<string, unknown> | null = null;
    generateStructuredMock.mockImplementationOnce(async (options: {
      executeTool: (call: { name: string; arguments: Record<string, unknown> }) => Promise<string>;
    }) => {
      massResult = JSON.parse(
        await options.executeTool({ name: "calculate_total_mass", arguments: {} }),
      ) as Record<string, unknown>;
      searchResult = JSON.parse(
        await options.executeTool({
          name: "search_component_catalog",
          arguments: { query: "motor", limit: 3 },
        }),
      ) as Record<string, unknown>;
      badLookup = JSON.parse(
        await options.executeTool({
          name: "get_component_details",
          arguments: { catalogComponentId: "invented-part" },
        }),
      ) as Record<string, unknown>;
      proposalToolResult = JSON.parse(
        await options.executeTool({
          name: "propose_design_modification",
          arguments: {
            ...JSON.parse(JSON.stringify(emptyProposal())),
            mode: "modify",
            title: "Move battery",
            description: "Center the battery.",
            rationale: "Improves balance.",
            operations: [
              {
                type: "move-component",
                summary: "Move battery to center",
                instanceId: "battery-1",
                catalogComponentId: "",
                position: { x: 0, y: 0, z: 0 },
                rotation: { x: 0, y: 0, z: 0 },
                scale: 1,
                configuration: [],
                sourceInstanceId: "",
                targetInstanceId: "",
                sourcePointId: "",
                targetPointId: "",
                connectionType: "",
                connectionId: "",
                groupId: "",
                groupName: "",
                instanceIds: [],
              },
            ],
          },
        }),
      ) as Record<string, unknown>;
      return textResponse();
    });

    const response = await POST(post(requestBody()));
    expect(response.status).toBe(200);
    expect(massResult).not.toBeNull();
    const mass = massResult as unknown as { knownMassG: number; components: unknown[] };
    expect(mass.knownMassG).toBeGreaterThan(0);
    expect(mass.components).toHaveLength(5);
    const search = searchResult as unknown as { results: Array<{ id: string }> };
    expect(search.results.length).toBeGreaterThan(0);
    expect(search.results.every((item) => item.id.length > 0)).toBe(true);
    expect(badLookup).toMatchObject({ error: expect.stringContaining("does not exist") });
    expect(proposalToolResult).toMatchObject({
      valid: true,
      preview: {
        mode: "modify",
        appliedOperationIds: ["op-1"],
        skippedOperationIds: [],
      },
    });
  });

  it("does not expose invented or unavailable catalog ids as valid proposal tool results", async () => {
    let toolResult: Record<string, unknown> | null = null;
    generateStructuredMock.mockImplementationOnce(async (options: {
      executeTool: (call: { name: string; arguments: Record<string, unknown> }) => Promise<string>;
    }) => {
      toolResult = JSON.parse(
        await options.executeTool({
          name: "generate_design_proposal",
          arguments: {
            ...JSON.parse(JSON.stringify(emptyProposal())),
            mode: "replace",
            title: "Bad design",
            description: "Uses a fake part.",
            components: [
              {
                instanceId: "fake",
                catalogComponentId: "made-up-part",
                position: { x: 0, y: 0, z: 0 },
                rotation: { x: 0, y: 0, z: 0 },
                scale: 1,
                configuration: [],
              },
            ],
          },
        }),
      ) as Record<string, unknown>;
      return textResponse();
    });
    await POST(post(requestBody({ message: "Generate a design from an idea." })));
    expect(toolResult).toMatchObject({ valid: false });
    const tool = toolResult as unknown as { errors: string[] };
    expect(tool.errors.join(" ")).toMatch(/Unknown catalog component id/i);
  });

  it("keeps the suggested prompts from the product requirements", () => {
    expect([...STUDIO_AI_SUGGESTED_PROMPTS]).toEqual([
      "Analyze my current design.",
      "Generate a design from an idea.",
      "Improve my current assembly.",
      "Check component compatibility.",
      "Explain how my design works.",
    ]);
  });
});
