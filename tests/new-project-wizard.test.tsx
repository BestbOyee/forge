import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { NewProjectWizard } from "@/components/forms/new-project-wizard";
import { normalizeBlueprintDraft } from "@/lib/engineering/components/normalize";
import { DISCIPLINE_INFO } from "@/lib/engineering/disciplines";
import { SUGGESTED_IDEAS, buildIdeaPrefillHref } from "@/lib/projects/suggested-ideas";
import { getProjectRepository } from "@/lib/storage/project-repository";
import {
  validBlueprintDraft,
  validClarificationResult,
  validEngineeringAnalysis,
  validInterpretation,
} from "./fixtures";

const { pushMock, searchParamsMock } = vi.hoisted(() => ({
  pushMock: vi.fn(),
  searchParamsMock: { value: new URLSearchParams() },
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: pushMock,
    replace: vi.fn(),
    back: vi.fn(),
    prefetch: vi.fn(),
    refresh: vi.fn(),
  }),
  useSearchParams: () => searchParamsMock.value,
}));

const IDEA =
  "I want to build a small distance-sensing module that beeps when something gets close.";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

type User = ReturnType<typeof userEvent.setup>;

function defaultFetchMock(): ReturnType<typeof vi.fn> {
  return vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.endsWith("/api/ai/clarify-idea")) {
      return jsonResponse({ clarification: validClarificationResult });
    }
    if (url.endsWith("/api/ai/interpret-idea")) {
      return jsonResponse({ interpretation: validInterpretation });
    }
    if (url.endsWith("/api/ai/analyze-idea")) {
      return jsonResponse({ analysis: validEngineeringAnalysis });
    }
    if (url.endsWith("/api/ai/generate-blueprint")) {
      return jsonResponse({ blueprint: normalizeBlueprintDraft(validBlueprintDraft) });
    }
    throw new Error(`Unexpected request: ${url}`);
  });
}

async function fillIdeaStep(user: User, options: { projectName?: string } = {}) {
  if (options.projectName) {
    await user.type(screen.getByLabelText(/project name/i), options.projectName);
  }
  await user.type(screen.getByLabelText(/your engineering idea/i), IDEA);
  await user.click(screen.getByRole("radio", { name: /Robotics & Electronics/i }));
  await user.click(screen.getByRole("button", { name: /^Continue$/ }));
}

async function fillConstraintsStep(user: User) {
  await user.type(screen.getByLabelText(/available budget/i), "50");
  await user.type(screen.getByLabelText(/hours per week/i), "4");
  await user.type(screen.getByLabelText(/number of weeks/i), "3");
  await user.click(screen.getByRole("button", { name: /^Continue$/ }));
}

async function fillEquipmentStep(user: User, options: { withExtras?: boolean } = {}) {
  await user.type(screen.getByLabelText(/tools you can use/i), "Multimeter, Soldering iron");
  await user.type(screen.getByLabelText(/materials you already have/i), "Electrical tape");
  if (options.withExtras) {
    await user.type(
      screen.getByLabelText(/software or development environments/i),
      "Arduino IDE",
    );
    await user.type(screen.getByLabelText(/skills you already have/i), "Basic programming");
  }
  await user.click(screen.getByRole("button", { name: /^Continue$/ }));
}

describe("NewProjectWizard (Idea Studio)", () => {
  beforeEach(() => {
    window.localStorage.clear();
    pushMock.mockReset();
    searchParamsMock.value = new URLSearchParams();
    vi.stubGlobal("fetch", defaultFetchMock());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("prefills every wizard field from a starter idea", async () => {
    const idea = SUGGESTED_IDEAS[0];
    const fetchMock = defaultFetchMock();
    vi.stubGlobal("fetch", fetchMock);
    searchParamsMock.value = new URL(
      buildIdeaPrefillHref(idea),
      "http://localhost",
    ).searchParams;
    const user = userEvent.setup();
    render(<NewProjectWizard />);

    expect(screen.getByLabelText(/project name/i)).toHaveValue(idea.title);
    expect(screen.getByLabelText(/your engineering idea/i)).toHaveValue(idea.ideaPrompt);
    expect(
      screen.getByRole("radio", { name: new RegExp(DISCIPLINE_INFO[idea.discipline].label, "i") }),
    ).toBeChecked();
    expect(screen.getByLabelText(/desired outcome/i)).toHaveValue(idea.desiredOutcome);

    await user.click(screen.getByRole("button", { name: /^Continue$/ }));
    expect(screen.getByRole("radio", { name: /Individual project/i })).toBeChecked();
    expect(
      screen.getByRole("radio", { name: new RegExp(idea.experienceLevel, "i") }),
    ).toBeChecked();
    expect(screen.getByLabelText(/available budget/i)).toHaveValue(idea.suggestedBudget);
    expect(screen.getByLabelText(/hours per week/i)).toHaveValue(idea.suggestedHoursPerWeek);
    expect(screen.getByLabelText(/number of weeks/i)).toHaveValue(idea.suggestedWeeks);

    await user.click(screen.getByRole("button", { name: /^Continue$/ }));
    expect(screen.getByLabelText(/tools you can use/i)).toHaveValue(idea.tools.join(", "));
    expect(screen.getByLabelText(/materials you already have/i)).toHaveValue(
      idea.materials.join(", "),
    );
    expect(
      screen.getByLabelText(/software or development environments/i),
    ).toHaveValue(idea.software.join(", "));
    expect(screen.getByLabelText(/skills you already have/i)).toHaveValue(
      idea.skills.join(", "),
    );

    // A preset already contains the idea details, so it skips clarification fields.
    await user.click(screen.getByRole("button", { name: /^Continue$/ }));
    expect(
      screen.getByRole("heading", { level: 2, name: /Review your project brief/i }),
    ).toBeInTheDocument();
    expect(screen.getByText("Step 4 of 4")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: /Clarify your idea/i })).not.toBeInTheDocument();
    expect(
      fetchMock.mock.calls.some(([url]) => String(url).endsWith("/api/ai/clarify-idea")),
    ).toBe(false);
  });

  it("walks from an idea through clarifications and analysis to a saved blueprint", async () => {
    const user = userEvent.setup();
    render(<NewProjectWizard />);

    await fillIdeaStep(user);
    await user.click(screen.getByRole("radio", { name: /Team project/i }));
    await fillConstraintsStep(user);
    await fillEquipmentStep(user, { withExtras: true });

    // Clarification step loads targeted questions.
    const requiredAnswer = await screen.findByLabelText(
      /What should the module do when an object is close\?/i,
    );
    expect(screen.getByText(/What distance range do you need to measure\?/i)).toBeInTheDocument();
    expect(screen.getAllByText("Required").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Optional").length).toBeGreaterThan(0);

    // Essential questions must be answered before continuing.
    await user.click(screen.getByRole("button", { name: /Continue to review/i }));
    expect(
      (await screen.findAllByText(/Answer this essential question/i)).length,
    ).toBeGreaterThan(0);
    expect(screen.queryByRole("button", { name: /Interpret my idea/i })).not.toBeInTheDocument();

    // Answer the required question and leave the optional one blank (skip it).
    await user.type(requiredAnswer, "Beep below 30 cm and show the distance.");
    await user.click(screen.getByRole("button", { name: /Continue to review/i }));

    // Review brief includes the new fields and clarification answers.
    expect(await screen.findByText("Review your project brief")).toBeInTheDocument();
    expect(screen.getByText("Your clarification answers")).toBeInTheDocument();
    expect(screen.getByText("Beep below 30 cm and show the distance.")).toBeInTheDocument();
    expect(screen.getAllByText("Team project").length).toBeGreaterThan(0);
    expect(screen.getByText("Arduino IDE")).toBeInTheDocument();
    expect(screen.getByText("Basic programming")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Interpret my idea/i }));

    // Blank project name lets FORGE suggest one from the interpretation.
    const titleField = await screen.findByLabelText(/project title/i);
    expect(titleField).toHaveValue(validInterpretation.title);

    // The interpretation was saved as a draft project before blueprint generation.
    let saved = await getProjectRepository().list();
    expect(saved).toHaveLength(1);
    expect(saved[0].blueprint).toBeNull();
    expect(saved[0].status).toBe("interpreted");
    expect(saved[0].projectMode).toBe("team");
    expect(saved[0].availableSoftware).toEqual(["Arduino IDE"]);
    expect(saved[0].possessedSkills).toEqual(["Basic programming"]);
    expect(saved[0].clarifications).toEqual([
      {
        questionId: "alert-behavior",
        question: "What should the module do when an object is close?",
        answer: "Beep below 30 cm and show the distance.",
      },
    ]);

    await user.click(screen.getByRole("button", { name: /Send brief to AI/i }));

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
    expect(project.availableMaterials).toEqual(["Electrical tape"]);
    expect(project.projectMode).toBe("team");
    expect(project.availableSoftware).toEqual(["Arduino IDE"]);
    expect(project.possessedSkills).toEqual(["Basic programming"]);
    expect(project.clarifications).toHaveLength(1);
    expect(project.engineeringAnalysis).toEqual(validEngineeringAnalysis);
    expect(project.blueprint?.components).toHaveLength(3);
    expect(project.blueprint?.stages).toHaveLength(2);
    expect(project.status).toBe("blueprint-ready");
    // The generated project includes a connected visual build plan, not only a blueprint.
    expect(project.buildBlueprint).toBeTruthy();
    expect(project.buildBlueprint?.projectId).toBe(project.id);
    expect(project.buildBlueprint?.tasks.length).toBeGreaterThan(0);
    expect(project.buildBlueprint?.stages.length).toBeGreaterThan(0);
    expect(project.buildBlueprint?.taskDependencies.length).toBeGreaterThan(0);
    expect(project.recommendedSimulationId).toBeTruthy();

    // Feasibility was computed deterministically on the client before saving.
    expect(project.feasibility).not.toBeNull();
    expect(project.feasibility?.source).toBe("forge-deterministic-engine");
    expect(project.feasibility?.budgetAssessment.knownEstimatedCost).toBe(19);
    expect(project.feasibility?.budgetAssessment.remainingBudget).toBe(31);
    expect(project.feasibility?.overallAssessment.status).toBe("feasible-with-caveats");
    expect(project.feasibility?.budgetAssessment.unknownCostComponents).toContain("Jumper wires");
    expect(project.feasibility?.skillAssessment?.skillsToLearn).toEqual([
      "Reading a simple wiring diagram",
    ]);

    const fetchCalls = vi.mocked(fetch).mock.calls;
    expect(fetchCalls.map(([url]) => String(url))).toEqual([
      "/api/ai/clarify-idea",
      "/api/ai/interpret-idea",
      "/api/ai/analyze-idea",
      "/api/ai/generate-blueprint",
    ]);

    const clarifyBody = JSON.parse(String(fetchCalls[0][1]?.body)) as Record<string, unknown>;
    expect(clarifyBody.projectMode).toBe("team");
    expect(clarifyBody.availableSoftware).toEqual(["Arduino IDE"]);
    expect(clarifyBody.possessedSkills).toEqual(["Basic programming"]);

    const interpretBody = JSON.parse(String(fetchCalls[1][1]?.body)) as {
      clarifications: Array<{ questionId: string; answer: string }>;
    };
    expect(interpretBody.clarifications).toEqual([
      {
        questionId: "alert-behavior",
        question: "What should the module do when an object is close?",
        answer: "Beep below 30 cm and show the distance.",
      },
    ]);

    const analyzeBody = JSON.parse(String(fetchCalls[2][1]?.body)) as {
      constraints: { budget: number };
      clarifications: Array<{ questionId: string }>;
    };
    expect(analyzeBody.constraints.budget).toBe(50);
    expect(analyzeBody.clarifications).toHaveLength(1);

    const blueprintBody = JSON.parse(String(fetchCalls[3][1]?.body)) as {
      constraints: { budget: number };
      interpretation: { title: string };
      analysis: { requirements: { problemStatement: string } };
      clarifications: Array<{ questionId: string }>;
    };
    expect(blueprintBody.constraints.budget).toBe(50);
    expect(blueprintBody.interpretation.title).toBe(validInterpretation.title);
    expect(blueprintBody.analysis.requirements.problemStatement).toBe(
      validEngineeringAnalysis.requirements.problemStatement,
    );
    expect(blueprintBody.clarifications).toHaveLength(1);
  });

  it("uses the student's project name when provided and skips questions when the idea is clear", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.endsWith("/api/ai/clarify-idea")) {
          return jsonResponse({
            clarification: {
              needsClarification: false,
              summary: "The idea is specific enough to design without extra questions.",
              questions: [],
            },
          });
        }
        if (url.endsWith("/api/ai/interpret-idea")) {
          return jsonResponse({ interpretation: validInterpretation });
        }
        if (url.endsWith("/api/ai/analyze-idea")) {
          return jsonResponse({ analysis: validEngineeringAnalysis });
        }
        if (url.endsWith("/api/ai/generate-blueprint")) {
          return jsonResponse({ blueprint: normalizeBlueprintDraft(validBlueprintDraft) });
        }
        throw new Error(`Unexpected request: ${url}`);
      }),
    );

    const user = userEvent.setup();
    render(<NewProjectWizard />);

    await fillIdeaStep(user, { projectName: "Desk Distance Alert" });
    await fillConstraintsStep(user);
    await fillEquipmentStep(user);

    expect(
      await screen.findByText("Your idea is clear enough to interpret"),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Continue to review/i }));
    expect(await screen.findByText("Desk Distance Alert")).toBeInTheDocument();
    expect(screen.queryByText("Your clarification answers")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Interpret my idea/i }));
    const titleField = await screen.findByLabelText(/project title/i);
    expect(titleField).toHaveValue("Desk Distance Alert");

    await user.click(screen.getByRole("button", { name: /Send brief to AI/i }));
    await waitFor(() => expect(pushMock).toHaveBeenCalledTimes(1));

    const saved = await getProjectRepository().list();
    expect(saved).toHaveLength(1);
    expect(saved[0].title).toBe("Desk Distance Alert");
    expect(saved[0].projectMode).toBe("individual");
    expect(saved[0].clarifications).toEqual([]);
    expect(saved[0].engineeringAnalysis).toEqual(validEngineeringAnalysis);
  });

  it("shows inline validation for missing required information and invalid input", async () => {
    const user = userEvent.setup();
    render(<NewProjectWizard />);

    // Missing idea and discipline.
    await user.click(screen.getByRole("button", { name: /^Continue$/ }));
    expect(await screen.findByText(/Describe your idea in at least 15 characters/i)).toBeInTheDocument();
    expect(screen.getByText(/Choose the engineering discipline/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/your engineering idea/i)).toBeInTheDocument();

    // Invalid project name, budget, and partial time input.
    await fillIdeaStep(user, { projectName: "AB" });
    expect(screen.getByText(/Use at least 3 characters/i)).toBeInTheDocument();
    await user.clear(screen.getByLabelText(/project name/i));
    await user.click(screen.getByRole("button", { name: /^Continue$/ }));

    const budgetInput = screen.getByLabelText(/available budget/i);
    fireEvent.change(budgetInput, { target: { value: "-5" } });
    await user.type(screen.getByLabelText(/hours per week/i), "4");
    await user.click(screen.getByRole("button", { name: /^Continue$/ }));
    expect(await screen.findByText(/Enter a budget of 0 or more/i)).toBeInTheDocument();
    expect(
      screen.getByText(/Add both hours per week and number of weeks/i),
    ).toBeInTheDocument();

    // Fix the inputs and continue to equipment.
    fireEvent.change(budgetInput, { target: { value: "50" } });
    await user.type(screen.getByLabelText(/number of weeks/i), "3");
    await user.click(screen.getByRole("button", { name: /^Continue$/ }));
    expect(await screen.findByLabelText(/tools you can use/i)).toBeInTheDocument();

    // Overlong resource item is rejected on the equipment step.
    fireEvent.change(screen.getByLabelText(/tools you can use/i), {
      target: { value: "x".repeat(90) },
    });
    await user.click(screen.getByRole("button", { name: /^Continue$/ }));
    expect(await screen.findByText(/Keep each tools name under 80 characters/i)).toBeInTheDocument();
    expect(vi.mocked(fetch)).not.toHaveBeenCalled();
  });

  it("shows an inline error and does not advance when interpretation fails", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.endsWith("/api/ai/clarify-idea")) {
          return jsonResponse({
            clarification: {
              needsClarification: false,
              summary: "The idea is specific enough to design without extra questions.",
              questions: [],
            },
          });
        }
        if (url.endsWith("/api/ai/interpret-idea")) {
          return jsonResponse(
            {
              error: {
                code: "AI_RATE_LIMITED",
                message: "The AI service is busy right now. Wait a moment and try again.",
              },
            },
            429,
          );
        }
        throw new Error(`Unexpected request: ${url}`);
      }),
    );

    const user = userEvent.setup();
    render(<NewProjectWizard />);

    await fillIdeaStep(user);
    await fillConstraintsStep(user);
    await fillEquipmentStep(user);
    expect(await screen.findByText("Your idea is clear enough to interpret")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Continue to review/i }));
    await user.click(screen.getByRole("button", { name: /Interpret my idea/i }));

    expect(
      await screen.findByText("The AI service is busy right now. Wait a moment and try again."),
    ).toBeInTheDocument();
    expect(screen.queryByLabelText(/project title/i)).not.toBeInTheDocument();
    expect(pushMock).not.toHaveBeenCalled();
    expect(await getProjectRepository().list()).toHaveLength(0);
  });

  it("allows the student to continue without clarifications when the clarification check fails", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.endsWith("/api/ai/clarify-idea")) {
          return jsonResponse(
            {
              error: {
                code: "AI_TIMEOUT",
                message: "The AI service took too long to answer. Please try again.",
              },
            },
            504,
          );
        }
        if (url.endsWith("/api/ai/interpret-idea")) {
          return jsonResponse({ interpretation: validInterpretation });
        }
        throw new Error(`Unexpected request: ${url}`);
      }),
    );

    const user = userEvent.setup();
    render(<NewProjectWizard />);

    await fillIdeaStep(user);
    await fillConstraintsStep(user);
    await fillEquipmentStep(user);

    expect(await screen.findByText("Could not check the idea for gaps")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Skip clarifications and continue/i }));
    expect(await screen.findByText("Review your project brief")).toBeInTheDocument();
    expect(screen.queryByText("Your clarification answers")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Interpret my idea/i }));
    await screen.findByLabelText(/project title/i);

    const interpretCall = vi
      .mocked(fetch)
      .mock.calls.find(([url]) => String(url).endsWith("/api/ai/interpret-idea"));
    const interpretBody = JSON.parse(String(interpretCall?.[1]?.body)) as {
      clarifications?: unknown[];
    };
    expect(interpretBody.clarifications).toEqual([]);

    const saved = await getProjectRepository().list();
    expect(saved).toHaveLength(1);
    expect(saved[0].clarifications).toEqual([]);
  });
});
