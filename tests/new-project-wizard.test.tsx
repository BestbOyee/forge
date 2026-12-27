import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { NewProjectWizard } from "@/components/forms/new-project-wizard";
import { normalizeBlueprintDraft } from "@/lib/engineering/components/normalize";
import { getProjectRepository } from "@/lib/storage/project-repository";
import { validBlueprintDraft, validInterpretation } from "./fixtures";

const { pushMock } = vi.hoisted(() => ({ pushMock: vi.fn() }));

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: pushMock,
    replace: vi.fn(),
    back: vi.fn(),
    prefetch: vi.fn(),
    refresh: vi.fn(),
  }),
  useSearchParams: () => new URLSearchParams(),
}));

function jsonResponse(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}

type User = ReturnType<typeof userEvent.setup>;

/** The step tracker also renders buttons for later steps; click the enabled action button. */
async function clickActionButton(user: User, name: string | RegExp) {
  const enabled = screen
    .getAllByRole("button", { name })
    .filter((button) => !(button as HTMLButtonElement).disabled);
  expect(enabled).toHaveLength(1);
  await user.click(enabled[0]);
}

describe("NewProjectWizard", () => {
  beforeEach(() => {
    window.localStorage.clear();
    pushMock.mockReset();
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.endsWith("/api/ai/interpret-idea")) {
          return jsonResponse({ interpretation: validInterpretation });
        }
        if (url.endsWith("/api/ai/generate-blueprint")) {
          return jsonResponse({ blueprint: normalizeBlueprintDraft(validBlueprintDraft) });
        }
        throw new Error(`Unexpected request: ${url}`);
      }),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("walks from an idea to a saved blueprint and opens the workspace", async () => {
    const user = userEvent.setup();
    render(<NewProjectWizard />);

    await user.type(
      screen.getByLabelText(/your engineering idea/i),
      "I want to build a small distance-sensing module that beeps when something gets close.",
    );
    await user.click(screen.getByRole("radio", { name: /Robotics & Electronics/i }));
    await user.click(screen.getByRole("button", { name: /^Continue$/ }));

    await user.type(screen.getByLabelText(/available budget/i), "50");
    await user.type(screen.getByLabelText(/hours per week/i), "4");
    await user.type(screen.getByLabelText(/number of weeks/i), "3");
    await user.click(screen.getByRole("button", { name: /^Continue$/ }));

    await user.type(screen.getByLabelText(/tools you can use/i), "Multimeter, Soldering iron");
    await user.type(screen.getByLabelText(/materials you already have/i), "Electrical tape");
    await clickActionButton(user, /^Review$/);

    await user.click(screen.getByRole("button", { name: /Interpret my idea/i }));

    const titleField = await screen.findByLabelText(/project title/i);
    expect(titleField).toHaveValue(validInterpretation.title);

    // The interpretation was saved as a draft project before blueprint generation.
    let saved = await getProjectRepository().list();
    expect(saved).toHaveLength(1);
    expect(saved[0].blueprint).toBeNull();
    expect(saved[0].status).toBe("interpreted");

    await user.click(screen.getByRole("button", { name: /Generate blueprint/i }));

    await waitFor(() => expect(pushMock).toHaveBeenCalledTimes(1));
    const target = pushMock.mock.calls[0][0] as string;
    expect(target).toMatch(/^\/projects\/proj_/);

    saved = await getProjectRepository().list();
    expect(saved).toHaveLength(1);
    const project = saved[0];
    expect(target).toBe(`/projects/${project.id}`);
    expect(project.title).toBe(validInterpretation.title);
    expect(project.objective).toBe(validInterpretation.primaryObjective);
    expect(project.budget).toBe(50);
    expect(project.availableTime.totalHours).toBe(12);
    expect(project.availableTools).toEqual(["Multimeter", "Soldering iron"]);
    expect(project.blueprint?.components).toHaveLength(3);
    expect(project.blueprint?.stages).toHaveLength(2);
    expect(project.status).toBe("blueprint-ready");

    // Feasibility was computed deterministically on the client before saving.
    expect(project.feasibility).not.toBeNull();
    expect(project.feasibility?.source).toBe("forge-deterministic-engine");
    expect(project.feasibility?.budgetAssessment.knownEstimatedCost).toBe(19);
    expect(project.feasibility?.budgetAssessment.remainingBudget).toBe(31);
    // One component has no cost estimate, so the engine reports caveats.
    expect(project.feasibility?.overallAssessment.status).toBe("feasible-with-caveats");
    expect(project.feasibility?.budgetAssessment.unknownCostComponents).toContain("Jumper wires");

    const fetchCalls = vi.mocked(fetch).mock.calls;
    expect(fetchCalls.map(([url]) => String(url))).toEqual([
      "/api/ai/interpret-idea",
      "/api/ai/generate-blueprint",
    ]);
    const blueprintBody = JSON.parse(String(fetchCalls[1][1]?.body)) as {
      constraints: { budget: number };
      interpretation: { title: string };
    };
    expect(blueprintBody.constraints.budget).toBe(50);
    expect(blueprintBody.interpretation.title).toBe(validInterpretation.title);
  });

  it("shows an inline error and does not advance when interpretation fails", async () => {
    vi.mocked(fetch).mockImplementationOnce(
      async () =>
        new Response(
          JSON.stringify({
            error: {
              code: "AI_RATE_LIMITED",
              message: "The AI service is busy right now. Wait a moment and try again.",
            },
          }),
          { status: 429, headers: { "Content-Type": "application/json" } },
        ),
    );

    const user = userEvent.setup();
    render(<NewProjectWizard />);

    await user.type(
      screen.getByLabelText(/your engineering idea/i),
      "I want to build a small distance-sensing module that beeps when something gets close.",
    );
    await user.click(screen.getByRole("radio", { name: /Robotics & Electronics/i }));
    await user.click(screen.getByRole("button", { name: /^Continue$/ }));
    await user.click(screen.getByRole("button", { name: /^Continue$/ }));
    await clickActionButton(user, /^Review$/);
    await user.click(screen.getByRole("button", { name: /Interpret my idea/i }));

    expect(
      await screen.findByText("The AI service is busy right now. Wait a moment and try again."),
    ).toBeInTheDocument();
    expect(screen.queryByLabelText(/project title/i)).not.toBeInTheDocument();
    expect(pushMock).not.toHaveBeenCalled();
    expect(await getProjectRepository().list()).toHaveLength(0);
  });
});
