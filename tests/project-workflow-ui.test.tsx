import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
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
    window.history.replaceState(null, "", "/projects/proj-1");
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
    expect(screen.getAllByRole("tab")).toHaveLength(4);
    for (const label of [/^Roadmap/, /^Blueprint/, /^3D Studio/, /^Resources/]) {
      expect(screen.getByRole("tab", { name: label })).toBeInTheDocument();
    }
    expect(screen.getByRole("tab", { name: /^Roadmap/ })).toHaveAttribute("aria-selected", "true");
    expect(screen.queryByRole("button", { name: /^Build Plan/ })).not.toBeInTheDocument();

    expect(screen.getByRole("heading", { name: "Engineering roadmap" })).toBeInTheDocument();
    expect(screen.getAllByText("Run compatibility checks").length).toBeGreaterThan(0);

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

    // Resources is the secondary home for tools and project records.
    await user.click(screen.getByRole("tab", { name: /^Resources/ }));
    expect(screen.getByRole("button", { name: /^Build Plan/ })).toBeInTheDocument();
    await user.click(screen.getByRole("tab", { name: /^Roadmap/ }));
    expect(screen.queryByRole("button", { name: /^Build Plan/ })).not.toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /^Roadmap/ })).toHaveAttribute("aria-selected", "true");
  });

  it("runs the next task from the roadmap and continues to the next phase", async () => {
    await getProjectRepository().save(makeProject());
    const user = userEvent.setup();
    render(<ProjectWorkspace projectId="proj-1" />);

    await screen.findByRole("heading", { level: 1, name: validInterpretation.title });
    const row = document.querySelector(
      '#roadmap-stage-design [data-task-id="design-compatibility"] button',
    ) as HTMLElement;
    await user.click(row);
    expect(
      screen.getByRole("heading", { level: 2, name: "Run compatibility checks" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Complete task" })).toBeDisabled();

    await user.click(screen.getByRole("button", { name: "Run compatibility checks" }));

    await waitFor(async () => {
      const saved = await getProjectRepository().get("proj-1");
      expect(saved?.compatibility).not.toBeNull();
    });
    expect(screen.getByRole("tab", { name: /^Roadmap/ })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await user.click(
      await screen.findByRole("button", { name: /Continue to next phase: Simulate/i }),
    );
    expect(await screen.findByText("Interactive Engineering Simulation Lab")).toBeInTheDocument();
    expect(
      screen.getByRole("heading", {
        level: 2,
        name: new RegExp(`Run and save a simulation for ${validInterpretation.title}`),
      }),
    ).toBeInTheDocument();
  });

  it("previews an upcoming phase, opens a task workspace, and returns to the phase list", async () => {
    await getProjectRepository().save(makeProject());
    const user = userEvent.setup();
    render(<ProjectWorkspace projectId="proj-1" />);

    await screen.findByRole("heading", { level: 1, name: validInterpretation.title });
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

    await user.click(screen.getByRole("button", { name: "Expand Simulate stage, Upcoming" }));
    expect(screen.getByRole("tab", { name: /^Roadmap/ })).toHaveAttribute("aria-selected", "true");
    expect(
      screen.getByRole("button", { name: "Collapse Simulate stage, Upcoming" }),
    ).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("button", { name: "Expand Design stage, Blocked" })).toHaveAttribute(
      "aria-expanded",
      "false",
    );

    const row = document.querySelector(
      '#roadmap-stage-simulate [data-task-id="simulate-run"] button',
    ) as HTMLElement;
    await user.click(row);
    expect(screen.getByText("Interactive Engineering Simulation Lab")).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /Save experiment/ }).length).toBeGreaterThan(0);
    expect(screen.getByText("Task completion")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Complete task" })).toBeDisabled();
    expect(screen.queryByText("Open full stage tools")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Back to Simulate phase" }));
    expect(
      screen.getByRole("button", { name: "Collapse Simulate stage, Upcoming" }),
    ).toHaveAttribute("aria-expanded", "true");

    // Collapsing and reopening keeps the phase list usable.
    await user.click(screen.getByRole("button", { name: "Collapse Simulate stage, Upcoming" }));
    expect(screen.getByRole("button", { name: "Expand Simulate stage, Upcoming" })).toHaveAttribute(
      "aria-expanded",
      "false",
    );
    await user.click(screen.getByRole("button", { name: "Expand Simulate stage, Upcoming" }));
    expect(screen.getByRole("button", { name: "Collapse Simulate stage, Upcoming" })).toHaveAttribute(
      "aria-expanded",
      "true",
    );
  });

  it("keeps the phase view concise and opens each task with its contextual work area", async () => {
    await getProjectRepository().save(makeProject());
    const user = userEvent.setup();
    render(<ProjectWorkspace projectId="proj-1" />);

    await screen.findByRole("heading", { level: 1, name: validInterpretation.title });
    expect(await screen.findByRole("heading", { level: 2, name: "Design" })).toBeInTheDocument();
    expect(screen.getAllByText("Objective:").length).toBeGreaterThan(0);
    expect(screen.queryByText("Finished when")).not.toBeInTheDocument();
    expect(screen.queryByText("Do it here")).not.toBeInTheDocument();

    const compatibilityRow = document.querySelector(
      '#roadmap-stage-design [data-task-id="design-compatibility"] button',
    ) as HTMLElement;
    await user.click(compatibilityRow);
    expect(screen.getByText("What to do")).toBeInTheDocument();
    expect(screen.getByText("Work area")).toBeInTheDocument();
    expect(screen.getByText("Task completion")).toBeInTheDocument();
    expect(screen.getAllByText(/No compatibility checks have been run yet/i).length).toBeGreaterThan(0);
    expect(screen.getByRole("button", { name: "Run compatibility checks" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Back to Design phase" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Back to Design phase" }));
    const partsRow = document.querySelector(
      '#roadmap-stage-design [data-task-id="design-parts"] button',
    ) as HTMLElement;
    await user.click(partsRow);
    expect(await screen.findByText("Subsystem assignments")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "Confirm the architecture and selected components" })).toBeInTheDocument();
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
    await user.click(screen.getByRole("tab", { name: /^Resources/ }));
    await user.click(screen.getByRole("button", { name: "Activity history" }));
    expect(screen.getByRole("heading", { name: "Project activity" })).toBeInTheDocument();
    expect(screen.getAllByText(/Supply voltage/).length).toBeGreaterThan(0);
    expect(screen.getByText("Measurements")).toBeInTheDocument();
    expect(screen.getAllByText("Physical tests").length).toBeGreaterThan(0);

    const openButtons = screen.getAllByRole("button", { name: "Open in stage" });
    expect(openButtons.length).toBeGreaterThan(0);
    await user.click(openButtons[0]);
    expect(screen.getByRole("tab", { name: /^Roadmap/ })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    expect(
      await screen.findByRole("heading", { level: 2, name: "Record a physical measurement" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /Measurements/ })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await user.click(screen.getByRole("button", { name: "Back to Test phase" }));
    expect(
      screen.getByRole("button", { name: /^Collapse Test stage,/ }),
    ).toHaveAttribute("aria-expanded", "true");
  });

  it("surfaces the real storage error and does not claim settings were saved", async () => {
    await getProjectRepository().save(makeProject());
    const user = userEvent.setup();
    render(<ProjectWorkspace projectId="proj-1" />);
    await screen.findByRole("heading", { level: 1, name: validInterpretation.title });
    await user.click(screen.getByRole("tab", { name: /^Resources/ }));
    await user.click(screen.getByRole("button", { name: /^Project Settings/ }));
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
    await user.click(screen.getByRole("tab", { name: /^Resources/ }));
    await user.click(screen.getByRole("button", { name: /^Project Settings/ }));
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
    await user.click(screen.getByRole("tab", { name: /^Resources/ }));
    await user.click(screen.getByRole("button", { name: /^Project Settings/ }));
    expect(screen.getByLabelText(/Budget \(USD\)/)).toHaveValue(40);
    expect(screen.getByLabelText("Project objective")).toHaveValue(
      "Build an alert module that shows calibrated distance readings and beeps below the threshold.",
    );
  });
});
