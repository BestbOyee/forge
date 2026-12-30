import { beforeEach, describe, expect, it } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ProjectWorkspace } from "@/components/projects/project-workspace";
import { getProjectRepository } from "@/lib/storage/project-repository";
import { rerunProjectCompatibility } from "@/lib/projects/workflow";
import { generateProjectBuildBlueprint } from "@/lib/blueprint/workflow";
import type { EngineeringProject } from "@/types/project";
import { FIXED_TIME, makeProject, validInterpretation } from "./fixtures";

type User = ReturnType<typeof userEvent.setup>;

function plannedProject(): EngineeringProject {
  const compatible = rerunProjectCompatibility(makeProject(), FIXED_TIME);
  return generateProjectBuildBlueprint(compatible, FIXED_TIME);
}

async function expandStage(user: User, title: string) {
  const button = screen.getByRole("button", {
    name: new RegExp(`^(Expand|Collapse) ${title} stage,`),
  });
  if (button.getAttribute("aria-expanded") !== "true") {
    await user.click(button);
  }
  expect(
    screen.getByRole("button", { name: new RegExp(`^Collapse ${title} stage,`) }),
  ).toHaveAttribute("aria-expanded", "true");
}

async function openTask(user: User, stageId: string, stepId: string) {
  const row = document.querySelector(
    `#roadmap-stage-${stageId} [data-task-id="${stepId}"] button`,
  ) as HTMLElement | null;
  expect(row).not.toBeNull();
  await user.click(row!);
}

describe("Phase 12 action-driven roadmap UI", () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.history.replaceState(null, "", "/projects/proj-1");
  });

  it("shows the current phase and task list, opens a task workspace, and advances after the work", async () => {
    await getProjectRepository().save(makeProject());
    const user = userEvent.setup();
    render(<ProjectWorkspace projectId="proj-1" />);

    await screen.findByRole("heading", { level: 1, name: validInterpretation.title });
    expect(screen.getAllByText("Run compatibility checks").length).toBeGreaterThan(0);
    expect(screen.getByRole("button", { name: "Collapse Design stage, Blocked" })).toHaveAttribute(
      "aria-expanded",
      "true",
    );
    expect(screen.getAllByText("Objective:").length).toBeGreaterThan(0);
    expect(screen.queryByText("Finished when")).not.toBeInTheDocument();
    expect(screen.queryByText("Do it here")).not.toBeInTheDocument();

    await openTask(user, "design", "design-compatibility");
    expect(
      screen.getByRole("heading", { level: 2, name: "Run compatibility checks" }),
    ).toBeInTheDocument();
    expect(screen.getByText("What to do")).toBeInTheDocument();
    expect(screen.getByText("Validation criteria")).toBeInTheDocument();
    expect(screen.getByText("Task completion")).toBeInTheDocument();
    expect(screen.getAllByText("Compatibility checks have been run.").length).toBeGreaterThan(0);
    const completeButton = screen.getByRole("button", { name: "Complete task" });
    expect(completeButton).toBeDisabled();

    await user.click(screen.getByRole("button", { name: "Run compatibility checks" }));
    await waitFor(async () => {
      const saved = await getProjectRepository().get("proj-1");
      expect(saved?.compatibility).not.toBeNull();
    });

    expect(screen.getByRole("tab", { name: /^Roadmap/ })).toHaveAttribute("aria-selected", "true");
    const continueButton = await screen.findByRole("button", {
      name: /Continue to next phase: Simulate/i,
    });
    await user.click(continueButton);

    expect(
      await screen.findByRole("heading", {
        level: 2,
        name: new RegExp(`Run and save a simulation for ${validInterpretation.title}`),
      }),
    ).toBeInTheDocument();
    expect(screen.getByText("Interactive Engineering Simulation Lab")).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /Save experiment/ }).length).toBeGreaterThan(0);
  });

  it("starts, checks subtasks, and completes a build task inside the roadmap", async () => {
    const project = plannedProject();
    const tasks = project.buildBlueprint!.tasks;
    const readyTask = tasks.find((task) => task.status === "ready")!;
    expect(readyTask).toBeDefined();
    await getProjectRepository().save(project);
    const user = userEvent.setup();
    render(<ProjectWorkspace projectId="proj-1" />);

    await screen.findByRole("heading", { level: 1, name: validInterpretation.title });
    await expandStage(user, "Build");
    await openTask(user, "build", `build-task-${readyTask.id}`);

    expect(
      screen.getByRole("heading", { level: 2, name: readyTask.title }),
    ).toBeInTheDocument();
    expect(screen.getByText("Project-specific build instructions")).toBeInTheDocument();
    expect(screen.getByText("Required subtasks")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Start task" }));
    await waitFor(async () => {
      const saved = await getProjectRepository().get("proj-1");
      expect(
        saved?.buildBlueprint?.tasks.find((task) => task.id === readyTask.id)?.status,
      ).toBe("in-progress");
    });

    const completeButton = screen.getByRole("button", { name: "Complete task" });
    expect(completeButton).toBeDisabled();
    const checkboxes = screen.getAllByRole("checkbox", { name: /Mark subtask complete:/ });
    expect(checkboxes.length).toBeGreaterThan(0);
    for (const checkbox of checkboxes) {
      await user.click(checkbox);
    }
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Complete task" })).toBeEnabled();
    });
    await user.click(screen.getByRole("button", { name: "Complete task" }));
    await waitFor(async () => {
      const saved = await getProjectRepository().get("proj-1");
      expect(
        saved?.buildBlueprint?.tasks.find((task) => task.id === readyTask.id)?.status,
      ).toBe("completed");
    });
    expect(screen.getByRole("tab", { name: /^Roadmap/ })).toHaveAttribute("aria-selected", "true");
    expect(
      screen
        .getAllByRole("status")
        .some((item) => /Task completed|Subtask/.test(item.textContent ?? "")),
    ).toBe(true);
    expect(screen.getAllByText("Task completed.").length).toBeGreaterThan(0);
    expect(
      screen.getByRole("button", { name: /Continue to next task|Continue to next phase/ }),
    ).toBeInTheDocument();
  });

  it("records a physical measurement inside the Test task work area and updates its checklist", async () => {
    await getProjectRepository().save(plannedProject());
    const user = userEvent.setup();
    render(<ProjectWorkspace projectId="proj-1" />);

    await screen.findByRole("heading", { level: 1, name: validInterpretation.title });
    await expandStage(user, "Test");
    const testPanel = document.querySelector("#roadmap-stage-test") as HTMLElement;
    expect(within(testPanel).getByText("Record a physical measurement")).toBeInTheDocument();
    await openTask(user, "test", "test-measurement");

    expect(screen.getByRole("tab", { name: /Measurements/ })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    expect(screen.getByText("Record a measurement")).toBeInTheDocument();

    await user.type(screen.getByLabelText("Measurement name"), "Supply voltage");
    await user.type(screen.getByLabelText("Value"), "5");
    await user.click(screen.getByRole("button", { name: "Save measurement" }));

    await waitFor(async () => {
      const saved = await getProjectRepository().get("proj-1");
      expect(saved?.buildWorkspace?.measurements).toHaveLength(1);
      expect(saved?.buildWorkspace?.measurements?.[0].name).toBe("Supply voltage");
    });
    expect(screen.getByRole("tab", { name: /^Roadmap/ })).toHaveAttribute("aria-selected", "true");
    expect(screen.getAllByText("Recorded Supply voltage: 5 V.").length).toBeGreaterThan(0);
  });

  it("opens proposals and troubleshooting work areas from Improve tasks", async () => {
    await getProjectRepository().save(plannedProject());
    const user = userEvent.setup();
    render(<ProjectWorkspace projectId="proj-1" />);

    await screen.findByRole("heading", { level: 1, name: validInterpretation.title });
    await expandStage(user, "Improve");

    await openTask(user, "improve", "improve-proposals");
    expect(screen.getByRole("heading", { level: 2, name: "Decide pending design improvement proposals" })).toBeInTheDocument();
    expect(screen.getAllByText(/proposal/i).length).toBeGreaterThan(0);
    expect(screen.getByRole("tab", { name: /^Roadmap/ })).toHaveAttribute("aria-selected", "true");
    await user.click(screen.getByRole("button", { name: "Back to Improve phase" }));

    await openTask(user, "improve", "improve-problems");
    expect(screen.getByRole("heading", { level: 2, name: "Resolve open issues and troubleshooting records" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /^Roadmap/ })).toHaveAttribute("aria-selected", "true");
  });
});
