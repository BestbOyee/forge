import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ProjectWorkspace } from "@/components/projects/project-workspace";
import { openAdvancedTool } from "./ui-helpers";
import { getProjectRepository } from "@/lib/storage/project-repository";
import { normalizeBlueprintDraft } from "@/lib/engineering/components/normalize";
import { normalizeAlternativesDraft } from "@/lib/engineering/alternatives/normalize";
import type { EngineeringProject } from "@/types/project";
import {
  FIXED_TIME,
  makeProject,
  validAlternativeDraft,
  validBlueprintDraft,
  validEngineeringAnalysis,
  validInterpretation,
} from "./fixtures";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("ProjectWorkspace", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("shows one tab at a time, displays each section's data, and saves stage progress", async () => {
    await getProjectRepository().save(makeProject());
    const user = userEvent.setup();
    render(<ProjectWorkspace projectId="proj-1" />);

    expect(
      await screen.findByRole("heading", { level: 1, name: validInterpretation.title }),
    ).toBeInTheDocument();

    // Phase 10: five sections remain; the visual roadmap is the default view.
    expect(screen.getAllByRole("tab")).toHaveLength(5);
    for (const label of [/^Roadmap/, /^Blueprint/, /^Current Stage/, /^Activity/, /^Project Settings/]) {
      expect(screen.getByRole("tab", { name: label })).toBeInTheDocument();
    }
    expect(screen.getByRole("tab", { name: /^Roadmap/ })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    expect(screen.getByText("Continue your project")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Engineering roadmap" })).toBeInTheDocument();
    expect(
      screen.getAllByRole("button", { name: /(Expand|Collapse) .* stage, / }),
    ).toHaveLength(7);
    expect(screen.queryByText("Feasibility report")).not.toBeInTheDocument();

    // Blueprint is one organized reference with every project detail.
    await user.click(screen.getByRole("tab", { name: /^Blueprint/ }));
    expect(screen.getByRole("heading", { name: "Project blueprint" })).toBeInTheDocument();
    for (const heading of [
      "Components & materials",
      "Budget & estimated costs",
      "Tools & equipment",
      "Constraints & safety",
      "System architecture & relationships",
    ]) {
      expect(screen.getByRole("heading", { name: heading })).toBeInTheDocument();
    }
    await user.click(screen.getByRole("tab", { name: /^Roadmap/ }));

    // Detailed engineering tools remain available through Advanced tools.
    const advancedToggle = screen.getByRole("button", { name: /Advanced tools/i });
    expect(advancedToggle).toHaveAttribute("aria-expanded", "false");
    await user.click(advancedToggle);
    expect(advancedToggle).toHaveAttribute("aria-expanded", "true");
    expect(screen.getAllByRole("tab")).toHaveLength(18);
    for (const label of [
      /^Build Plan/,
      /^Build Workspace/,
      /^Learning/,
      /^Engineering Requirements/,
      /^System Architecture/,
      /^Subsystems/,
      /^Components/,
      /^Compatibility/,
      /^Feasibility/,
      /^Alternatives/,
      /^Troubleshooting/,
      /^Simulation Lab/,
      /^Development Roadmap/,
    ]) {
      expect(screen.getByRole("tab", { name: label })).toBeInTheDocument();
    }

    // Engineering requirements tab shows the stored analysis.
    await openAdvancedTool(user, /Engineering Requirements/i);
    expect(
      screen.getByRole("heading", { name: "Engineering disciplines involved" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Noisy distance readings")).toBeInTheDocument();
    expect(screen.getByText("Provided by you")).toBeInTheDocument();
    expect(screen.getByText("Needs clarification")).toBeInTheDocument();
    expect(
      screen.getByText(/Assumptions are never treated as facts\./i),
    ).toBeInTheDocument();

    // System architecture tab shows the interactive map with real dependencies.
    await openAdvancedTool(user, /System Architecture/i);
    expect(
      screen.getByRole("img", { name: `System architecture diagram for ${validInterpretation.title}` }),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Sensing subsystem, expanded/i })).toBeInTheDocument();
    expect(
      screen.getAllByText(/Distance measurements from the sensing subsystem feed/i).length,
    ).toBeGreaterThan(0);

    // Subsystems tab shows the detailed subsystem cards.
    await openAdvancedTool(user, /Subsystems/i);
    expect(screen.getByRole("listitem", { name: "Feedback subsystem" })).toBeInTheDocument();
    expect(screen.getAllByText("Required functions").length).toBeGreaterThan(0);

    // Components tab shows the component list.
    await openAdvancedTool(user, /Components/i);
    expect(screen.getByText("Preliminary component list")).toBeInTheDocument();
    expect(screen.getAllByText("Ultrasonic distance sensor").length).toBeGreaterThan(0);
    expect(screen.getByText("Known estimated total")).toBeInTheDocument();

    // Feasibility tab shows the deterministic report.
    await openAdvancedTool(user, /Feasibility/i);
    expect(screen.getByText("Feasibility report")).toBeInTheDocument();
    expect(screen.getAllByText("Budget").length).toBeGreaterThan(0);
    expect(screen.getByText("Skills and learning path")).toBeInTheDocument();
    expect(screen.getByText("Missing resources: what blocks progress")).toBeInTheDocument();

    // Development Roadmap tab shows stages and saves progress.
    await openAdvancedTool(user, /Development Roadmap/i);
    expect(screen.getByText("Development roadmap")).toBeInTheDocument();
    expect(screen.getAllByText("0 of 2 stages complete").length).toBeGreaterThan(0);

    const startButtons = screen.getAllByRole("button", { name: /Start stage/i });
    await user.click(startButtons[0]);

    await waitFor(async () => {
      const saved = await getProjectRepository().get("proj-1");
      expect(saved?.blueprint?.stages[0].status).toBe("in-progress");
      expect(saved?.status).toBe("in-progress");
    });

    // The next-step card now offers to complete the stage.
    const completeButton = await screen.findByRole("button", { name: /Mark stage complete/i });
    await user.click(completeButton);

    await waitFor(async () => {
      const saved = await getProjectRepository().get("proj-1");
      expect(saved?.blueprint?.stages[0].status).toBe("completed");
      expect(saved?.blueprint?.stages[1].status).toBe("not-started");
      expect(saved?.status).toBe("in-progress");
    });
    expect(screen.getAllByText("1 of 2 stages complete").length).toBeGreaterThan(0);
  });

  it("generates missing engineering analysis for a legacy Phase 1 project", async () => {
    const legacy = makeProject({
      engineeringAnalysis: null,
      alternatives: [],
      selectedAlternative: null,
      originalBlueprint: null,
    });
    await getProjectRepository().save(legacy);
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.endsWith("/api/ai/analyze-idea")) {
          return jsonResponse({ analysis: validEngineeringAnalysis });
        }
        throw new Error(`Unexpected request: ${url}`);
      }),
    );

    const user = userEvent.setup();
    render(<ProjectWorkspace projectId="proj-1" />);
    await screen.findByRole("heading", { level: 1, name: validInterpretation.title });

    await openAdvancedTool(user, /Engineering Requirements/i);
    expect(screen.getByText(/No engineering analysis is stored for this project yet/i)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Analyze idea/i }));

    expect(await screen.findByText("Noisy distance readings")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Engineering disciplines involved" })).toBeInTheDocument();

    const saved = await getProjectRepository().get("proj-1");
    expect(saved?.engineeringAnalysis).toEqual(validEngineeringAnalysis);
    expect(saved?.blueprint?.subsystems).toHaveLength(2);
    expect(saved?.originalIdea).toBe(legacy.originalIdea);

    const fetchCalls = vi.mocked(fetch).mock.calls;
    expect(fetchCalls.map(([url]) => String(url))).toEqual(["/api/ai/analyze-idea"]);
    const body = JSON.parse(String(fetchCalls[0][1]?.body)) as {
      interpretation: { title: string };
      constraints: { budget: number; projectMode: string };
      clarifications: unknown[];
    };
    expect(body.interpretation.title).toBe(validInterpretation.title);
    expect(body.constraints.budget).toBe(50);
    expect(body.constraints.projectMode).toBe("individual");
    expect(body.clarifications).toEqual([]);
  });

  it("generates alternatives, applies a selection, updates architecture/components/feasibility, and restores the original", async () => {
    const original = makeProject();
    await getProjectRepository().save(original);

    const serverAlternatives = normalizeAlternativesDraft(
      validAlternativeDraft,
      {
        discipline: original.discipline,
        experienceLevel: original.experienceLevel,
        budget: original.budget,
        availableTools: original.availableTools,
        availableMaterials: original.availableMaterials,
        availableTime: original.availableTime,
        desiredOutcome: original.desiredOutcome,
        availableSoftware: original.availableSoftware,
        possessedSkills: original.possessedSkills,
      },
      FIXED_TIME,
    );
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.endsWith("/api/ai/generate-alternatives")) {
          return jsonResponse({ alternatives: serverAlternatives });
        }
        throw new Error(`Unexpected request: ${url}`);
      }),
    );

    const user = userEvent.setup();
    render(<ProjectWorkspace projectId="proj-1" />);
    await screen.findByRole("heading", { level: 1, name: validInterpretation.title });

    // The fixture conflicts with constraints, so alternatives are suggested.
    await openAdvancedTool(user, /Alternatives/i);
    expect(
      screen.getByText("Your current plan conflicts with your constraints"),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /^Generate alternatives$/i }));

    expect(
      await screen.findByRole("article", { name: /Alternative A: Simplified distance alert/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("article", { name: /Alternative B: Sensor-only distance probe/i }),
    ).toBeInTheDocument();
    expect(screen.getAllByText("Capabilities reduced or lost").length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Displaying the live distance value/i).length).toBeGreaterThan(0);

    let saved = await getProjectRepository().get("proj-1");
    expect(saved?.alternatives).toHaveLength(2);
    expect(saved?.selectedAlternative).toBeNull();
    expect(saved?.blueprint?.subsystems.map((item) => item.name)).toEqual(["Sensing", "Feedback"]);

    const fetchCalls = vi.mocked(fetch).mock.calls;
    expect(fetchCalls.map(([url]) => String(url))).toEqual(["/api/ai/generate-alternatives"]);
    const generateBody = JSON.parse(String(fetchCalls[0][1]?.body)) as {
      blueprint: { objective: string };
      constraints: { budget: number };
      interpretation: { primaryObjective: string };
    };
    expect(generateBody.blueprint.objective).toContain("distance-sensing");
    expect(generateBody.constraints.budget).toBe(50);
    expect(generateBody.interpretation.primaryObjective).toBe(validInterpretation.primaryObjective);

    // Select option A and record a reason.
    const selectButtons = screen.getAllByRole("button", { name: /Select this alternative/i });
    await user.click(selectButtons[0]);
    const reasonInput = screen.getByLabelText(/Why are you choosing this option/i);
    await user.clear(reasonInput);
    await user.type(reasonInput, "Cheaper and easier to wire.");
    await user.click(screen.getByRole("button", { name: /Use this alternative/i }));

    await waitFor(async () => {
      saved = await getProjectRepository().get("proj-1");
      expect(saved?.selectedAlternative?.alternativeId).toBe("simplified-distance-alert");
    });
    expect(saved?.selectedAlternative?.reason).toBe("Cheaper and easier to wire.");
    expect(saved?.originalIdea).toBe(original.originalIdea);
    expect(saved?.objective).toBe(original.objective);
    expect(saved?.originalBlueprint).toEqual(original.blueprint);
    expect(saved?.blueprint?.subsystems.map((item) => item.name)).toEqual(["Sensing", "Alert"]);
    expect(saved?.blueprint?.components.map((item) => item.name)).toContain("Piezo buzzer");
    expect(saved?.feasibility?.source).toBe("forge-deterministic-engine");
    expect(saved?.feasibility?.budgetAssessment.knownEstimatedCost).toBe(21);
    expect(saved?.feasibility?.budgetAssessment.status).toBe("within-budget");
    // Phase 3: the selected alternative's components are not linked to catalog
    // records yet, so compatibility is Unknown and feasibility carries a caveat.
    expect(saved?.compatibility?.results.length).toBeGreaterThan(0);
    expect(saved?.feasibility?.compatibilityAssessment?.status).toBe("unknown");
    expect(saved?.feasibility?.overallAssessment.status).toBe("feasible-with-caveats");

    // The active design banner records the choice.
    expect(screen.getByText("Active design")).toBeInTheDocument();
    expect(screen.getByText("Cheaper and easier to wire.")).toBeInTheDocument();

    // Architecture tab reflects the alternative and lets the student inspect nodes.
    await openAdvancedTool(user, /System Architecture/i);
    expect(
      screen.getByRole("button", { name: /Alert subsystem, expanded/i }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /Feedback subsystem/i }),
    ).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Alert subsystem, expanded/i }));
    const details = screen.getByRole("region", { name: /Alert subsystem details/i });
    expect(within(details).getByText(/Trigger a buzzer when the object is too close/i)).toBeInTheDocument();
    expect(
      within(details).getByText(/Distance readings from the sensor feed the alert logic/i),
    ).toBeInTheDocument();

    // Components tab reflects the alternative and its recalculated known total.
    await openAdvancedTool(user, /Components/i);
    expect(screen.getAllByText("Piezo buzzer").length).toBeGreaterThan(0);
    expect(screen.getAllByText("$21").length).toBeGreaterThan(0);

    // Restore the preserved original design.
    await openAdvancedTool(user, /Alternatives/i);
    await user.click(screen.getByRole("button", { name: /Restore original design/i }));
    await waitFor(async () => {
      saved = await getProjectRepository().get("proj-1");
      expect(saved?.selectedAlternative).toBeNull();
    });
    expect(saved?.blueprint?.subsystems.map((item) => item.name)).toEqual(["Sensing", "Feedback"]);
    expect(saved?.originalBlueprint).toEqual(original.blueprint);
    expect(saved?.originalIdea).toBe(original.originalIdea);
    expect(saved?.feasibility?.budgetAssessment.knownEstimatedCost).toBe(19);
    expect(screen.queryByText("Active design")).not.toBeInTheDocument();
  });

  it("analyzes and generates a blueprint for an interpreted project that has none", async () => {
    const draft: EngineeringProject = {
      ...makeProject(),
      blueprint: null,
      originalBlueprint: null,
      feasibility: null,
      engineeringAnalysis: null,
      status: "interpreted",
    };
    await getProjectRepository().save(draft);
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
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
    render(<ProjectWorkspace projectId="proj-1" />);
    expect(await screen.findByText("AI interpretation")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Generate blueprint/i }));

    await waitFor(async () => {
      const saved = await getProjectRepository().get("proj-1");
      expect(saved?.blueprint).not.toBeNull();
    });
    const saved = await getProjectRepository().get("proj-1");
    expect(saved?.engineeringAnalysis).toEqual(validEngineeringAnalysis);
    expect(saved?.blueprint?.subsystems).toHaveLength(2);
    expect(saved?.status).toBe("blueprint-ready");
    expect(saved?.feasibility?.source).toBe("forge-deterministic-engine");
    expect(saved?.originalBlueprint).toEqual(saved?.blueprint);

    const fetchCalls = vi.mocked(fetch).mock.calls;
    expect(fetchCalls.map(([url]) => String(url))).toEqual([
      "/api/ai/analyze-idea",
      "/api/ai/generate-blueprint",
    ]);
    const blueprintBody = JSON.parse(String(fetchCalls[1][1]?.body)) as {
      analysis: { requirements: { problemStatement: string } };
    };
    expect(blueprintBody.analysis.requirements.problemStatement).toBe(
      validEngineeringAnalysis.requirements.problemStatement,
    );
  });

  it("shows a not-found state for an unknown project", async () => {
    render(<ProjectWorkspace projectId="missing-project" />);
    expect(await screen.findByText("Project not found")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Go to My Projects/i })).toHaveAttribute(
      "href",
      "/projects",
    );
  });

  it("supports arrow-key navigation in the Advanced tools tab list", async () => {
    await getProjectRepository().save(makeProject());
    const user = userEvent.setup();
    render(<ProjectWorkspace projectId="proj-1" />);
    await screen.findByRole("heading", { level: 1, name: validInterpretation.title });

    await user.click(screen.getByRole("button", { name: /Advanced tools/i }));
    const firstTab = screen.getByRole("tab", { name: /^Build Plan/ });
    expect(firstTab).toHaveAttribute("tabindex", "0");
    expect(firstTab).not.toHaveAttribute("aria-controls");
    firstTab.focus();

    await user.keyboard("{ArrowRight}");
    const secondTab = screen.getByRole("tab", { name: /^Build Workspace/ });
    expect(secondTab).toHaveAttribute("aria-selected", "true");
    expect(secondTab).toHaveFocus();
    expect(secondTab).toHaveAttribute("aria-controls", "workspace-panel-build-workspace");

    await user.keyboard("{End}");
    expect(screen.getByRole("tab", { name: /^Development Roadmap/ })).toHaveAttribute(
      "aria-selected",
      "true",
    );
  });
});
