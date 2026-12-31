import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { StudioAiPanel, type StudioAiApplyOutcome } from "@/components/studio/studio-ai-panel";
import {
  buildStudioDesignContext,
  projectContextFromProject,
  summarizeActiveProposalContext,
  type StudioAiProjectInput,
} from "@/lib/studio/ai-context";
import { analyzeStudioDesign } from "@/lib/studio/analysis";
import { summarizeStudioDesign, type StudioDocument } from "@/lib/studio/design";
import { buildProposalPreview, normalizeStudioProposal } from "@/lib/studio/proposal";
import type {
  StudioAiDesignContext,
  StudioAiProjectContext,
  StudioAiResponse,
  StudioDesignProposal,
} from "@/types/studio-ai";
import type { StudioComponentInstance, StudioDesign } from "@/types/studio";

const PROJECT: StudioAiProjectInput = {
  id: "project-rover",
  title: "Phase 6 rover",
  description: "A rover with a camera.",
  originalIdea: "Build a rover.",
  objective: "Carry a camera for 30 minutes.",
  discipline: "robotics-electronics",
  experienceLevel: "intermediate",
  budget: 100,
  desiredOutcome: "Working prototype.",
  availableTools: [],
  availableMaterials: [],
  availableTime: null,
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
    description: "Initial layout",
    components: [
      instance("controller-1", "arduino-uno-r3"),
      instance("battery-1", "lipo-3v7-2000mah", { x: 6, y: 0, z: 0 }),
      instance("motor-1", "pololu-3704-20d-100-1", { x: 0, y: 0, z: 8 }),
      instance("driver-1", "tb6612fng", { x: 10, y: 0, z: 0 }),
    ],
    connections: [],
  };
}

const DOCUMENT = makeDocument();
const DESIGN: Pick<StudioDesign, "id" | "projectId" | "name" | "description" | "revision" | "updatedAt"> = {
  id: "design-rover",
  projectId: PROJECT.id,
  name: DOCUMENT.name,
  description: DOCUMENT.description,
  revision: 4,
  updatedAt: "2026-12-31T12:00:00.000Z",
};
const DESIGN_CONTEXT: StudioAiDesignContext = buildStudioDesignContext({
  design: DESIGN,
  document: DOCUMENT,
  project: PROJECT,
  analysis: analyzeStudioDesign(DOCUMENT),
  simulationRuns: [],
});
const PROJECT_CONTEXT: StudioAiProjectContext = projectContextFromProject(PROJECT);

const MODIFY_PROPOSAL = normalizeStudioProposal(
  {
    mode: "modify",
    title: "Improve the rover",
    description: "Move the battery and change the motor.",
    rationale: "Better balance and more torque.",
    discipline: "robotics-electronics",
    assumptions: ["Same chassis"],
    unresolvedRequirements: [],
    warnings: ["The replacement motor has not been tested under load."],
    components: [],
    connections: [],
    groups: [],
    operations: [
      {
        type: "move-component",
        summary: "Move battery to the chassis center",
        instanceId: "battery-1",
        position: { x: 0, y: 0, z: 0 },
      },
      {
        type: "replace-component",
        summary: "Use a higher-torque motor",
        instanceId: "motor-1",
        catalogComponentId: "pololu-3702-20d-63-1",
      },
    ],
  },
  { context: DESIGN_CONTEXT, proposalId: "proposal-modify" },
);

const REPLACE_PROPOSAL = normalizeStudioProposal(
  {
    mode: "replace",
    title: "Four-wheel rover",
    description: "A compact rover with a controller, battery, and distance sensor.",
    rationale: "Uses real catalog parts.",
    discipline: "robotics-electronics",
    assumptions: ["Flat indoor floor"],
    unresolvedRequirements: ["Camera not selected yet"],
    warnings: [],
    components: [
      {
        instanceId: "rover-controller",
        catalogComponentId: "arduino-uno-r3",
        position: { x: 0, y: 0, z: 0 },
        rotation: { x: 0, y: 0, z: 0 },
        scale: 1,
      },
      {
        instanceId: "rover-battery",
        catalogComponentId: "lipo-3v7-2000mah",
        position: { x: 12, y: 0, z: 0 },
        rotation: { x: 0, y: 0, z: 0 },
        scale: 1,
      },
      {
        instanceId: "rover-sensor",
        catalogComponentId: "hc-sr04",
        position: { x: -12, y: 0, z: 0 },
        rotation: { x: 0, y: 0, z: 0 },
        scale: 1,
      },
    ],
    connections: [],
    groups: [],
    operations: [],
  },
  { context: DESIGN_CONTEXT, proposalId: "proposal-replace" },
);

interface Handlers {
  onApplyProposal: (ids?: string[]) => Promise<StudioAiApplyOutcome>;
  onRejectProposal: () => void;
  onInspectInstance: (id: string) => void;
  onHighlightInstances: (ids: string[]) => void;
  onClearHighlight: () => void;
  onCollapse: () => void;
}

function Harness({
  initialProposal = null,
  handlers,
}: {
  initialProposal?: StudioDesignProposal | null;
  handlers: Handlers;
}) {
  const [activeProposal, setActiveProposal] = useState<StudioDesignProposal | null>(initialProposal);
  const preview = activeProposal ? buildProposalPreview(activeProposal, DOCUMENT) : null;
  const summary = preview ? summarizeStudioDesign(preview.document) : null;
  const analysis = preview ? analyzeStudioDesign(preview.document) : null;
  const catalog: Record<string, string> = {};
  for (const component of DOCUMENT.components) catalog[component.id] = component.catalogComponentId;
  for (const component of preview?.document.components ?? []) {
    catalog[component.id] = component.catalogComponentId;
  }
  return (
    <StudioAiPanel
      projectId={PROJECT.id}
      designId={DESIGN.id!}
      designName={DESIGN.name!}
      designRevision={DESIGN.revision!}
      componentCount={DOCUMENT.components.length}
      activeProposal={activeProposal}
      activeProposalContext={
        activeProposal
          ? summarizeActiveProposalContext(activeProposal, preview?.document.components)
          : null
      }
      preview={preview}
      previewSummary={summary}
      previewAnalysis={analysis}
      instanceCatalog={catalog}
      proposalConflict={null}
      highlightedInstanceIds={[]}
      buildRequestContexts={() => ({
        designContext: DESIGN_CONTEXT,
        projectContext: PROJECT_CONTEXT,
      })}
      onProposalReceived={(proposal) => setActiveProposal(proposal)}
      onApplyProposal={handlers.onApplyProposal}
      onRejectProposal={() => {
        handlers.onRejectProposal();
        setActiveProposal(null);
      }}
      onInspectInstance={handlers.onInspectInstance}
      onHighlightInstances={handlers.onHighlightInstances}
      onClearHighlight={handlers.onClearHighlight}
      onCollapse={handlers.onCollapse}
    />
  );
}

function mockHandlers(overrides: Partial<Handlers> = {}): Handlers {
  return {
    onApplyProposal: vi.fn(async () => ({ ok: true })),
    onRejectProposal: vi.fn(),
    onInspectInstance: vi.fn(),
    onHighlightInstances: vi.fn(),
    onClearHighlight: vi.fn(),
    onCollapse: vi.fn(),
    ...overrides,
  };
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function reply(overrides: Partial<StudioAiResponse["reply"]> = {}): StudioAiResponse {
  return {
    reply: {
      content: "The battery-1 is mounted at the rear of the assembly next to controller-1.",
      claims: [
        {
          statement: "battery-1 is at position x = 6 cm.",
          level: "VERIFIED",
          basis: "design context",
        },
      ],
      referencedInstanceIds: ["battery-1"],
      clarifyingQuestions: [],
      proposal: null,
      ...overrides,
    },
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("StudioAiPanel", () => {
  it("shows the five suggested prompts and sends a grounded request with design context", async () => {
    const fetchMock = vi.fn(async () => jsonResponse(reply()));
    vi.stubGlobal("fetch", fetchMock);
    const handlers = mockHandlers();
    const user = userEvent.setup();
    render(<Harness handlers={handlers} />);

    for (const prompt of [
      "Analyze my current design.",
      "Generate a design from an idea.",
      "Improve my current assembly.",
      "Check component compatibility.",
      "Explain how my design works.",
    ]) {
      expect(screen.getByRole("button", { name: prompt })).toBeInTheDocument();
    }
    expect(screen.getByTestId("studio-ai-context-indicator")).toHaveTextContent("Rover assembly");
    expect(screen.getByTestId("studio-ai-context-indicator")).toHaveTextContent("Rev 4");
    expect(screen.getByTestId("studio-ai-context-indicator")).toHaveTextContent("4 components");

    await user.click(screen.getByRole("button", { name: "Analyze my current design." }));
    await screen.findByText(/battery-1 is mounted/i);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("/api/ai/studio-assistant");
    expect(init.method).toBe("POST");
    const body = JSON.parse(String(init.body)) as {
      message: string;
      history: unknown[];
      designContext: { design: { revision: number; designId: string } };
      projectContext: { projectId: string };
      activeProposal: unknown;
    };
    expect(body.message).toBe("Analyze my current design.");
    expect(body.history).toEqual([]);
    expect(body.designContext.design.designId).toBe("design-rover");
    expect(body.designContext.design.revision).toBe(4);
    expect(body.projectContext.projectId).toBe("project-rover");
    expect(body.activeProposal).toBeNull();

    // Claim trust badge and referenced component chip are rendered.
    expect(screen.getByText("VERIFIED")).toBeInTheDocument();
    const chip = await screen.findByTestId("studio-ai-referenced-component");
    expect(chip).toHaveTextContent(/battery-1/i);
    expect(chip).toHaveTextContent(/Lithium-ion polymer battery/i);
    expect(handlers.onHighlightInstances).toHaveBeenCalledWith(["battery-1"]);
    await user.click(chip);
    expect(handlers.onInspectInstance).toHaveBeenCalledWith("battery-1");
  });

  it("sends structured conversation history on follow-up messages", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(reply()))
      .mockResolvedValueOnce(
        jsonResponse(
          reply({
            content: "Compared with battery-1, controller-1 has no mass estimate in the catalog.",
            referencedInstanceIds: ["controller-1"],
          }),
        ),
      );
    vi.stubGlobal("fetch", fetchMock);
    const user = userEvent.setup();
    render(<Harness handlers={mockHandlers()} />);

    await user.type(screen.getByLabelText("Message FORGE AI"), "Explain how power flows.");
    await user.click(screen.getByRole("button", { name: "Send" }));
    await screen.findByText(/battery-1 is mounted/i);

    await user.type(screen.getByLabelText("Message FORGE AI"), "What about controller-1?");
    await user.click(screen.getByRole("button", { name: "Send" }));
    await screen.findByText(/Compared with battery-1/);

    expect(fetchMock).toHaveBeenCalledTimes(2);
    const secondBody = JSON.parse(
      String((fetchMock.mock.calls[1] as unknown as [string, RequestInit])[1].body),
    ) as { message: string; history: Array<{ role: string; content: string }> };
    expect(secondBody.message).toBe("What about controller-1?");
    expect(secondBody.history).toEqual([
      { role: "user", content: "Explain how power flows." },
      {
        role: "assistant",
        content: "The battery-1 is mounted at the rear of the assembly next to controller-1.",
      },
    ]);
  });

  it("shows a replacement proposal preview with component list, mass, cost, assumptions, and missing info", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse(
          reply({
            content: "I created a preliminary four-wheel rover proposal using arduino-uno-r3, lipo-3v7-2000mah, and hc-sr04.",
            referencedInstanceIds: ["rover-controller", "rover-battery", "rover-sensor"],
            proposal: REPLACE_PROPOSAL,
          }),
        ),
      );
    vi.stubGlobal("fetch", fetchMock);
    const handlers = mockHandlers();
    const user = userEvent.setup();
    render(<Harness handlers={handlers} />);

    await user.click(screen.getByRole("button", { name: "Generate a design from an idea." }));
    const proposalCard = await screen.findByTestId("studio-ai-proposal");
    expect(within(proposalCard).getByText("Four-wheel rover")).toBeInTheDocument();
    expect(within(proposalCard).getByText(/New design/)).toBeInTheDocument();
    expect(within(proposalCard).getByText(/Proposed components \(3\)/)).toBeInTheDocument();
    expect(within(proposalCard).getAllByText(/Arduino/i).length).toBeGreaterThan(0);
    expect(within(proposalCard).getByText(/Estimated mass/)).toBeInTheDocument();
    expect(within(proposalCard).getByText(/Estimated cost/)).toBeInTheDocument();
    expect(within(proposalCard).getByText("Assumptions")).toBeInTheDocument();
    expect(within(proposalCard).getByText("Flat indoor floor")).toBeInTheDocument();
    expect(within(proposalCard).getByText(/Missing specifications \/ unresolved/)).toBeInTheDocument();
    expect(within(proposalCard).getByText("Camera not selected yet")).toBeInTheDocument();
    expect(screen.getByTestId("studio-ai-context-indicator")).toHaveTextContent("Previewing: Four-wheel rover");

    await user.click(within(proposalCard).getByRole("button", { name: "Apply design" }));
    await waitFor(() => expect(handlers.onApplyProposal).toHaveBeenCalledWith(undefined));
    await screen.findByTestId("studio-ai-notice");
    expect(screen.getByTestId("studio-ai-notice")).toHaveTextContent(/Proposal applied/);
  });

  it("shows a modification proposal with selectable operations and applies only checked operations", async () => {
    const handlers = mockHandlers();
    const user = userEvent.setup();
    render(<Harness initialProposal={MODIFY_PROPOSAL} handlers={handlers} />);

    const proposalCard = screen.getByTestId("studio-ai-proposal");
    expect(within(proposalCard).getByText("Improve the rover")).toBeInTheDocument();
    expect(within(proposalCard).getByText(/Modification/)).toBeInTheDocument();
    expect(within(proposalCard).getByText(/Operations \(2\/2\)/)).toBeInTheDocument();
    expect(within(proposalCard).getByText(/The replacement motor has not been tested under load/)).toBeInTheDocument();
    const motorCheckbox = within(proposalCard).getByRole("checkbox", {
      name: /Replace component: Use a higher-torque motor/,
    });
    expect(motorCheckbox).toBeChecked();
    await user.click(motorCheckbox);
    expect(motorCheckbox).not.toBeChecked();
    expect(within(proposalCard).getByText(/Operations \(1\/2\)/)).toBeInTheDocument();

    await user.click(within(proposalCard).getByRole("button", { name: "Apply design" }));
    await waitFor(() => expect(handlers.onApplyProposal).toHaveBeenCalledWith(["op-1"]));
  });

  it("rejects a proposal without changing the design and keeps the conversation", async () => {
    const handlers = mockHandlers();
    const user = userEvent.setup();
    const before = JSON.stringify(DOCUMENT);
    render(<Harness initialProposal={MODIFY_PROPOSAL} handlers={handlers} />);

    await user.click(screen.getByRole("button", { name: "Reject proposal" }));
    expect(handlers.onRejectProposal).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId("studio-ai-proposal")).not.toBeInTheDocument();
    expect(screen.getByTestId("studio-ai-notice")).toHaveTextContent(/not changed/i);
    expect(JSON.stringify(DOCUMENT)).toBe(before);
  });

  it("refines the active proposal by sending it as activeProposal context", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse(
          reply({
            content: "I revised the proposal to move the battery closer to the center.",
            referencedInstanceIds: ["battery-1"],
            proposal: MODIFY_PROPOSAL,
          }),
        ),
      );
    vi.stubGlobal("fetch", fetchMock);
    const user = userEvent.setup();
    render(<Harness initialProposal={MODIFY_PROPOSAL} handlers={mockHandlers()} />);

    await user.click(screen.getByRole("button", { name: "Refine with AI" }));
    const input = screen.getByLabelText("Message FORGE AI");
    expect(input).toHaveFocus();
    await user.type(input, "Make the battery lighter instead.");
    await user.click(screen.getByRole("button", { name: "Send" }));
    await screen.findByText(/I revised the proposal/);

    const body = JSON.parse(
      String((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].body),
    ) as { message: string; activeProposal: { proposalId: string; title: string; mode: string } | null };
    expect(body.message).toBe("Make the battery lighter instead.");
    expect(body.activeProposal).toMatchObject({
      proposalId: "proposal-modify",
      title: "Improve the rover",
      mode: "modify",
    });
  });

  it("shows API errors, restores the message, and keeps the design unchanged", async () => {
    const fetchMock = vi.fn(async () =>
      jsonResponse(
        {
          error: {
            code: "AI_RATE_LIMITED",
            message: "FORGE AI is busy right now. Please try again in a moment.",
          },
        },
        429,
      ),
    );
    vi.stubGlobal("fetch", fetchMock);
    const user = userEvent.setup();
    render(<Harness handlers={mockHandlers()} />);

    await user.type(screen.getByLabelText("Message FORGE AI"), "Analyze my current design.");
    await user.click(screen.getByRole("button", { name: "Send" }));
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(/FORGE AI is busy right now/);
    expect(alert).toHaveTextContent(/design is unchanged/i);
    expect(screen.getByLabelText("Message FORGE AI")).toHaveValue("Analyze my current design.");
    expect(screen.queryByTestId("studio-ai-proposal")).not.toBeInTheDocument();
    expect(screen.queryAllByTestId("studio-ai-message-user")).toHaveLength(0);
    expect(screen.queryAllByTestId("studio-ai-message-assistant")).toHaveLength(0);
  });

  it("clears the conversation and removes the preview without touching the design", async () => {
    const handlers = mockHandlers();
    const user = userEvent.setup();
    render(<Harness initialProposal={MODIFY_PROPOSAL} handlers={handlers} />);

    await user.click(screen.getByRole("button", { name: "Clear conversation" }));
    expect(handlers.onRejectProposal).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId("studio-ai-proposal")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Analyze my current design." })).toBeInTheDocument();
    expect(screen.getByTestId("studio-ai-notice")).toHaveTextContent(/Conversation cleared/);
  });

  it("keeps apply disabled when the proposal conflicts with a newer design revision", async () => {
    const user = userEvent.setup();
    const handlers = mockHandlers();
    // Render with a conflict message through the same harness shape.
    function ConflictHarness() {
      const [activeProposal] = useState<StudioDesignProposal | null>(MODIFY_PROPOSAL);
      const preview = activeProposal ? buildProposalPreview(activeProposal, DOCUMENT) : null;
      const summary = preview ? summarizeStudioDesign(preview.document) : null;
      const analysis = preview ? analyzeStudioDesign(preview.document) : null;
      return (
        <StudioAiPanel
          projectId={PROJECT.id}
          designId="design-rover"
          designName="Rover assembly"
          designRevision={5}
          componentCount={4}
          activeProposal={activeProposal}
          activeProposalContext={null}
          preview={preview}
          previewSummary={summary}
          previewAnalysis={analysis}
          instanceCatalog={{}}
          proposalConflict="The design changed to revision 5 after this proposal was created for revision 4."
          highlightedInstanceIds={[]}
          buildRequestContexts={() => ({
            designContext: DESIGN_CONTEXT,
            projectContext: PROJECT_CONTEXT,
          })}
          onProposalReceived={() => {}}
          onApplyProposal={handlers.onApplyProposal}
          onRejectProposal={() => {}}
          onInspectInstance={() => {}}
          onHighlightInstances={() => {}}
          onClearHighlight={() => {}}
          onCollapse={() => {}}
        />
      );
    }
    render(<ConflictHarness />);
    expect(screen.getByRole("alert")).toHaveTextContent(/changed to revision 5/);
    expect(screen.getByRole("button", { name: "Apply design" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Reject proposal" })).toBeEnabled();
    await user.click(screen.getByRole("button", { name: "Refine with AI" }));
    expect(screen.getByLabelText("Message FORGE AI")).toHaveFocus();
  });
});
