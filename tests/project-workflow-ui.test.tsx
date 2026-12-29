import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ProjectWorkspace } from "@/components/projects/project-workspace";
import { getProjectRepository } from "@/lib/storage/project-repository";
import { rerunProjectCompatibility } from "@/lib/projects/workflow";
import { generateProjectBuildBlueprint } from "@/lib/blueprint/workflow";
import { addMeasurement } from "@/lib/build/measurements";
import { FIXED_TIME, makeProject, validInterpretation } from "./fixtures";

const TIME = "2026-12-28T12:30:00.000Z";

describe("Phase 7 unified project experience", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("shows the roadmap as the primary view, opens the blueprint, and keeps advanced tools hidden", async () => {
    await getProjectRepository().save(makeProject());
    const user = userEvent.setup();
    render(<ProjectWorkspace projectId="proj-1" />);

    expect(
      await screen.findByRole("heading", { level: 1, name: validInterpretation.title }),
    ).toBeInTheDocument();
    expect(screen.getAllByText(validInterpretation.primaryObjective).length).toBeGreaterThan(0);
    expect(
      screen.getAllByRole("progressbar", { name: "Overall project progress" }).length,
    ).toBeGreaterThan(0);
    expect(screen.getAllByRole("tab")).toHaveLength(5);
    for (const label of [/^Roadmap/, /^Blueprint/, /^Current Stage/, /^Activity/, /^Project Settings/]) {
      expect(screen.getByRole("tab", { name: label })).toBeInTheDocument();
    }
    expect(screen.getByRole("tab", { name: /^Roadmap/ })).toHaveAttribute("aria-selected", "true");
    expect(screen.queryByRole("tab", { name: /^Build Plan/ })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Advanced tools/i })).toHaveAttribute(
      "aria-expanded",
      "false",
    );

    expect(screen.getByText("Continue your project")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Engineering roadmap" })).toBeInTheDocument();
    expect(screen.getAllByText("Run compatibility checks").length).toBeGreaterThan(0);
    expect(screen.getAllByRole("button", { name: "Run checks" }).length).toBeGreaterThan(0);

    // Blueprint consolidates overview, parts, costs, tools, constraints, and architecture.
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
    expect(screen.getByText("System overview")).toBeInTheDocument();

    // Advanced tools expand on demand and collapse back to the primary sections.
    await user.click(screen.getByRole("button", { name: /Advanced tools/i }));
    expect(screen.getByRole("tab", { name: /^Build Plan/ })).toBeInTheDocument();
    await user.click(screen.getByRole("tab", { name: /^Roadmap/ }));
    expect(screen.queryByRole("tab", { name: /^Build Plan/ })).not.toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /^Roadmap/ })).toHaveAttribute("aria-selected", "true");
  });

  it("runs the highlighted check from Continue your project and opens the focused stage workspace", async () => {
    await getProjectRepository().save(makeProject());
    const user = userEvent.setup();
    render(<ProjectWorkspace projectId="proj-1" />);

    await screen.findByRole("heading", { level: 1, name: validInterpretation.title });
    const runButtons = screen.getAllByRole("button", { name: "Run checks" });
    await user.click(runButtons[0]);

    await waitFor(async () => {
      const saved = await getProjectRepository().get("proj-1");
      expect(saved?.compatibility).not.toBeNull();
    });
    expect(screen.getByRole("tab", { name: /^Current Stage/ })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    expect(await screen.findByRole("heading", { level: 2, name: "Design" })).toBeInTheDocument();
    expect(screen.getAllByText(/Compatibility summary/i).length).toBeGreaterThan(0);
    expect(screen.getAllByRole("button", { name: /Re-run checks/ }).length).toBeGreaterThan(0);
    expect(
      await screen.findByRole("button", { name: /Next stage: Simulate/i }),
    ).toBeInTheDocument();
  });

  it("expands a roadmap stage inline, keeps the roadmap open, and connects to its full stage tools", async () => {
    await getProjectRepository().save(makeProject());
    const user = userEvent.setup();
    render(<ProjectWorkspace projectId="proj-1" />);

    await screen.findByRole("heading", { level: 1, name: validInterpretation.title });
    expect(screen.getByText("Blocked in Design")).toBeInTheDocument();
    expect(
      screen.getAllByRole("button", { name: /(Expand|Collapse) .* stage, / }),
    ).toHaveLength(7);
    expect(
      screen.getByRole("button", { name: "Expand Define stage, Completed" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Collapse Design stage, Blocked" })).toHaveAttribute(
      "aria-expanded",
      "true",
    );
    expect(screen.getByRole("button", { name: "Expand Simulate stage, Upcoming" })).toHaveAttribute(
      "aria-expanded",
      "false",
    );

    const simulateButton = screen.getByRole("button", {
      name: "Expand Simulate stage, Upcoming",
    });
    await user.click(simulateButton);
    expect(screen.getByRole("tab", { name: /^Roadmap/ })).toHaveAttribute("aria-selected", "true");
    expect(
      screen.getByRole("button", { name: "Collapse Simulate stage, Upcoming" }),
    ).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("button", { name: "Expand Design stage, Blocked" })).toHaveAttribute(
      "aria-expanded",
      "false",
    );
    expect(screen.getByText("Latest prediction")).toBeInTheDocument();
    expect(screen.getByText("Open full stage tools")).toBeInTheDocument();

    // Collapsing and reopening keeps the same project state.
    await user.click(screen.getByRole("button", { name: "Collapse Simulate stage, Upcoming" }));
    expect(screen.getByRole("button", { name: "Expand Simulate stage, Upcoming" })).toHaveAttribute(
      "aria-expanded",
      "false",
    );

    await user.click(screen.getByRole("button", { name: "Expand Simulate stage, Upcoming" }));
    await user.click(screen.getByRole("button", { name: "Open full stage tools" }));
    expect(screen.getByRole("tab", { name: /^Current Stage/ })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    expect(await screen.findByRole("heading", { level: 2, name: "Simulate" })).toBeInTheDocument();
    expect(await screen.findByText("Interactive Engineering Simulation Lab")).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /Save experiment/ }).length).toBeGreaterThan(0);
  });

  it("keeps Current Stage concise, expands advanced tools on demand, and supplies contextual AI suggestions", async () => {
    await getProjectRepository().save(makeProject());
    const user = userEvent.setup();
    render(<ProjectWorkspace projectId="proj-1" />);

    await screen.findByRole("heading", { level: 1, name: validInterpretation.title });
    await user.click(screen.getByRole("tab", { name: /^Current Stage/ }));

    expect(await screen.findByRole("heading", { level: 2, name: "Design" })).toBeInTheDocument();
    for (const text of [
      "Your next actions",
      "Visual explanation",
      "What you need",
      "Completion criteria",
      "Need help?",
    ]) {
      expect(screen.getByText(text)).toBeInTheDocument();
    }
    expect(screen.getByText("Why this matters:")).toBeInTheDocument();
    expect(
      screen.getByText(/Compatibility checks have not been run yet/i),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "What should I do next in the Design stage?" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Resolve .* incompatible|Run compatibility checks|Start task|Open/ }),
    ).toBeInTheDocument();

    // Level 3 engineering tools start collapsed.
    const detailsToggle = screen.getByRole("button", { name: /Advanced engineering details/i });
    expect(detailsToggle).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByText("Subsystem assignments")).not.toBeInTheDocument();
    await user.click(detailsToggle);
    expect(detailsToggle).toHaveAttribute("aria-expanded", "true");

    const toolGroup = screen.getByRole("group", { name: "Stage tools" });
    await user.click(within(toolGroup).getByRole("button", { name: "Components" }));
    expect(await screen.findByText("Subsystem assignments")).toBeInTheDocument();
    await user.click(within(toolGroup).getByRole("button", { name: "Compatibility" }));
    expect(
      await screen.findByText(/No compatibility checks have been run yet/i),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Run compatibility checks" }),
    ).toBeInTheDocument();
  });

  it("shows project activity and opens the stage where an event happened", async () => {
    let project = rerunProjectCompatibility(makeProject(), FIXED_TIME);
    project = generateProjectBuildBlueprint(project, FIXED_TIME);
    const measured = addMeasurement(
      project,
      {
        name: "Supply voltage",
        kind: "voltage",
        value: 5,
        unit: "V",
        valueKind: "measured",
        mode: "steady-state",
        conditions: "Bench supply",
      },
      TIME,
    );
    await getProjectRepository().save(measured.project);
    const user = userEvent.setup();
    render(<ProjectWorkspace projectId="proj-1" />);

    await screen.findByRole("heading", { level: 1, name: validInterpretation.title });
    await user.click(screen.getByRole("tab", { name: /^Activity/ }));
    expect(screen.getByRole("heading", { name: "Project activity" })).toBeInTheDocument();
    expect(screen.getAllByText(/Supply voltage/).length).toBeGreaterThan(0);
    expect(screen.getByText("Measurements")).toBeInTheDocument();
    expect(screen.getAllByText("Physical tests").length).toBeGreaterThan(0);

    const openButtons = screen.getAllByRole("button", { name: "Open in stage" });
    expect(openButtons.length).toBeGreaterThan(0);
    await user.click(openButtons[0]);
    expect(screen.getByRole("tab", { name: /^Current Stage/ })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    expect(await screen.findByRole("heading", { level: 2, name: "Test" })).toBeInTheDocument();
    expect(screen.getByText("Measurements", { selector: "button" })).toBeInTheDocument();
  });

  it("surfaces the real storage error and does not claim settings were saved", async () => {
    await getProjectRepository().save(makeProject());
    const user = userEvent.setup();
    render(<ProjectWorkspace projectId="proj-1" />);
    await screen.findByRole("heading", { level: 1, name: validInterpretation.title });
    await user.click(screen.getByRole("tab", { name: /^Project Settings/ }));
    const titleInput = screen.getByLabelText("Project title");
    await user.clear(titleInput);
    await user.type(titleInput, "Unsaved settings title");
    const spy = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("QuotaExceededError");
    });
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    spy.mockRestore();

    expect(
      (await screen.findAllByText(/Browser storage may be full or turned off/i)).length,
    ).toBeGreaterThan(0);
    expect(screen.queryByText("Project settings saved.")).not.toBeInTheDocument();
    expect((await getProjectRepository().get("proj-1"))?.title).toBe(validInterpretation.title);
  });

  it("validates and saves project settings, rechecks engineering state, and persists after remount", async () => {
    await getProjectRepository().save(makeProject());
    const user = userEvent.setup();
    const { unmount } = render(<ProjectWorkspace projectId="proj-1" />);

    await screen.findByRole("heading", { level: 1, name: validInterpretation.title });
    await user.click(screen.getByRole("tab", { name: /^Project Settings/ }));
    expect(screen.getByRole("heading", { name: "Project settings" })).toBeInTheDocument();

    // Invalid input shows an error state and does not save.
    const titleInput = screen.getByLabelText("Project title");
    await user.clear(titleInput);
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/at least 3 characters/i);
    expect((await getProjectRepository().get("proj-1"))?.title).toBe(validInterpretation.title);

    // Valid changes update the same record and rerun deterministic checks.
    await user.type(titleInput, "Calibrated distance alert module");
    const objectiveInput = screen.getByLabelText("Project objective");
    await user.clear(objectiveInput);
    await user.type(
      objectiveInput,
      "Build an alert module that shows calibrated distance readings and beeps below the threshold.",
    );
    const budgetInput = screen.getByLabelText(/Budget \(USD\)/);
    await user.clear(budgetInput);
    await user.type(budgetInput, "40");
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    expect(await screen.findByText("Project settings saved.")).toBeInTheDocument();
    await waitFor(async () => {
      const saved = await getProjectRepository().get("proj-1");
      expect(saved?.title).toBe("Calibrated distance alert module");
      expect(saved?.budget).toBe(40);
      expect(saved?.objective).toMatch(/calibrated distance readings/i);
      expect(saved?.compatibility).not.toBeNull();
      expect(saved?.feasibility).not.toBeNull();
    });
    expect(
      screen.getByRole("heading", { level: 1, name: "Calibrated distance alert module" }),
    ).toBeInTheDocument();

    // Reloading reads the updated project record and roadmap state.
    unmount();
    render(<ProjectWorkspace projectId="proj-1" />);
    expect(
      await screen.findByRole("heading", { level: 1, name: "Calibrated distance alert module" }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("tab", { name: /^Project Settings/ }));
    expect(screen.getByLabelText(/Budget \(USD\)/)).toHaveValue(40);
    expect(screen.getByLabelText("Project objective")).toHaveValue(
      "Build an alert module that shows calibrated distance readings and beeps below the threshold.",
    );
  });
});
