import { beforeEach, describe, expect, it } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ProjectWorkspace } from "@/components/projects/project-workspace";
import { getProjectRepository } from "@/lib/storage/project-repository";
import { buildProjectRoadmap } from "@/lib/workflow/roadmap";
import { makeProject, validInterpretation } from "./fixtures";

type User = ReturnType<typeof userEvent.setup>;

function panel(id: string): HTMLElement {
  const element = document.querySelector(`#roadmap-stage-${id}`);
  expect(element).not.toBeNull();
  return element as HTMLElement;
}

function taskCard(stageId: string, taskId: string): HTMLElement {
  const element =
    document.querySelector(`#roadmap-stage-${stageId} [data-task-id="${taskId}"]`) ??
    document.querySelector(`[data-task-id="${taskId}"]`);
  expect(element).not.toBeNull();
  return element as HTMLElement;
}

async function ensureStageExpanded(user: User, title: string) {
  const toggle = screen.getByRole("button", {
    name: new RegExp(`^(Expand|Collapse) ${title} stage,`),
  });
  if (toggle.getAttribute("aria-expanded") !== "true") {
    await user.click(toggle);
  }
}

describe("Phase 15 interactive task roadmap UI", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("shows ordered task cards, highlights the next task, guards phase completion, and expands task details", async () => {
    await getProjectRepository().save(makeProject());
    const user = userEvent.setup();
    render(<ProjectWorkspace projectId="proj-1" />);

    await screen.findByRole("heading", { level: 1, name: validInterpretation.title });
    const design = panel("design");

    const nextTask = taskCard("design", "design-compatibility");
    expect(within(nextTask).getByText("Next task")).toBeInTheDocument();
    expect(
      within(nextTask).getByText("Run deterministic checks on the selected parts."),
    ).toBeInTheDocument();
    const blockedToggle = within(nextTask).getByRole("checkbox", {
      name: /Mark task complete: Run compatibility checks/i,
    });
    expect(blockedToggle).toBeDisabled();
    expect(blockedToggle).toHaveAccessibleDescription(
      /complete the task criteria in compatibility/i,
    );

    expect(within(design).getByRole("button", { name: "Complete stage" })).toBeDisabled();
    expect(within(design).getByText(/Finish \d+ required task/)).toBeInTheDocument();
    expect(within(design).queryByText("Finished when")).not.toBeInTheDocument();

    await user.click(
      within(nextTask).getByRole("button", { name: /Run compatibility checks/ }),
    );
    expect(within(nextTask).getByText("Steps")).toBeInTheDocument();
    expect(within(nextTask).getByText("Done when")).toBeInTheDocument();
    expect(within(nextTask).getByText("Compatibility checks have been run.")).toBeInTheDocument();
    expect(within(nextTask).getByRole("button", { name: "Run checks" })).toBeInTheDocument();

    await user.click(within(nextTask).getByRole("button", { name: /Run compatibility checks/ }));
    expect(within(nextTask).queryByText("Steps")).not.toBeInTheDocument();
  });

  it("reopens a completed task, updates phase progress, completes it again, and keeps saved status after reload", async () => {
    await getProjectRepository().save(makeProject());
    const user = userEvent.setup();
    const firstRender = render(<ProjectWorkspace projectId="proj-1" />);

    await screen.findByRole("heading", { level: 1, name: validInterpretation.title });
    await ensureStageExpanded(user, "Define");
    const objectiveCard = taskCard("define", "define-objective");
    expect(within(objectiveCard).getByText("Verified by project data")).toBeInTheDocument();

    const checkbox = within(objectiveCard).getByRole("checkbox", {
      name: /Reopen task.*Write the project objective/i,
    });
    expect(checkbox).toHaveAttribute("aria-checked", "true");
    await user.click(checkbox);

    await waitFor(async () => {
      const saved = await getProjectRepository().get("proj-1");
      expect(saved?.roadmapTasks?.records["define:define-objective"]?.status).toBe("reopened");
    });
    expect(
      await screen.findByRole("button", { name: "Collapse Define stage, Current stage" }),
    ).toBeInTheDocument();
    expect(within(panel("define")).getByText(/Finish \d+ required task/)).toBeInTheDocument();

    const reopenedCard = taskCard("define", "define-objective");
    expect(within(reopenedCard).getByText("Reopened")).toBeInTheDocument();
    const reopenCheckbox = within(reopenedCard).getByRole("checkbox", {
      name: /Mark task complete: Write the project objective/i,
    });
    expect(reopenCheckbox).toHaveAttribute("aria-checked", "false");
    expect(reopenCheckbox).toBeEnabled();
    expect(screen.getByRole("status")).toHaveTextContent(
      "Task reopened: Write the project objective and desired outcome",
    );

    await user.click(
      within(reopenedCard).getByRole("button", { name: /Write the project objective/ }),
    );
    const completeButton = within(reopenedCard).getByRole("button", {
      name: "Mark task complete",
    });
    expect(completeButton).toBeEnabled();
    await user.click(completeButton);

    await waitFor(async () => {
      const saved = await getProjectRepository().get("proj-1");
      expect(saved?.roadmapTasks?.records["define:define-objective"]?.status).toBe("completed");
      expect(saved?.roadmapTasks?.records["define:define-objective"]?.completedAt).toBeTruthy();
    });

    const saved = await getProjectRepository().get("proj-1");
    expect(buildProjectRoadmap(saved!).stages[0].requiredTasksComplete).toBe(true);

    firstRender.unmount();
    render(<ProjectWorkspace projectId="proj-1" />);
    await screen.findByRole("heading", { level: 1, name: validInterpretation.title });
    await ensureStageExpanded(user, "Define");
    const persistedCard = taskCard("define", "define-objective");
    expect(within(persistedCard).getByText("Completion saved")).toBeInTheDocument();
    expect(
      within(persistedCard).getByRole("checkbox", {
        name: /Reopen task.*Write the project objective/i,
      }),
    ).toHaveAttribute("aria-checked", "true");
    expect(
      screen.getByRole("button", { name: "Expand Design stage, Blocked" }),
    ).toBeInTheDocument();
  });

  it("opens an upcoming task's existing tool inside the roadmap and can return to the phase overview", async () => {
    const project = makeProject();
    expect(project.id).toBeDefined();
    await getProjectRepository().save(project);
    const user = userEvent.setup();
    render(<ProjectWorkspace projectId="proj-1" />);

    await screen.findByRole("heading", { level: 1, name: validInterpretation.title });
    await user.click(screen.getByRole("button", { name: "Expand Simulate stage, Upcoming" }));
    panel("simulate");
    const simulateCard = taskCard("simulate", "simulate-run");
    expect(within(simulateCard).getByText("Upcoming")).toBeInTheDocument();

    await user.click(
      within(simulateCard).getByRole("button", { name: /Run and save a simulation/ }),
    );
    expect(within(simulateCard).getByText("Steps")).toBeInTheDocument();
    expect(
      within(simulateCard).getByText("A current simulation experiment is saved."),
    ).toBeInTheDocument();

    await user.click(within(simulateCard).getByRole("button", { name: "Run simulation" }));
    expect(screen.getByRole("tab", { name: /^Roadmap/ })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    expect(await screen.findByText("Interactive Engineering Simulation Lab")).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /Save experiment/ }).length).toBeGreaterThan(0);

    const focusedCard = taskCard("simulate", "simulate-run");
    await user.click(
      within(focusedCard).getByRole("button", { name: /Run and save a simulation/ }),
    );
    expect(within(focusedCard).queryByText("Steps")).not.toBeInTheDocument();
    expect(screen.queryByText("Finished when")).not.toBeInTheDocument();
  });

  it("keeps guided task navigation consistent when switching sections", async () => {
    const project = makeProject();
    await getProjectRepository().save(project);
    const user = userEvent.setup();
    render(<ProjectWorkspace projectId="proj-1" />);

    await screen.findByRole("heading", { level: 1, name: validInterpretation.title });
    expect(screen.getByRole("heading", { level: 2, name: "Design" })).toBeInTheDocument();
    const nextTask = taskCard("design", "design-compatibility");
    expect(within(nextTask).getByText("Next task")).toBeInTheDocument();

    await user.click(screen.getByRole("tab", { name: /^Resources/ }));
    expect(screen.getByRole("button", { name: /^Build Plan/ })).toBeInTheDocument();
    await user.click(screen.getByRole("tab", { name: /^Roadmap/ }));
    expect(screen.getByRole("button", { name: "Collapse Design stage, Blocked" })).toHaveAttribute(
      "aria-expanded",
      "true",
    );
    expect(buildProjectRoadmap(project).stages).toHaveLength(7);
  });

  it("asks before leaving Project Settings with unsaved edits", async () => {
    await getProjectRepository().save(makeProject());
    const user = userEvent.setup();
    render(<ProjectWorkspace projectId="proj-1" />);

    await screen.findByRole("heading", { level: 1, name: validInterpretation.title });
    await user.click(screen.getByRole("tab", { name: /^Resources/ }));
    await user.click(screen.getByRole("button", { name: /^Project Settings/ }));
    const titleField = screen.getByLabelText("Project title");
    await user.type(titleField, " revised");
    expect(screen.getByText("Unsaved changes")).toBeInTheDocument();

    await user.click(screen.getByRole("tab", { name: /^Blueprint/ }));
    const dialog = screen.getByRole("dialog", { name: /Discard unsaved settings changes/i });
    expect(screen.getByRole("button", { name: /^Project Settings/ })).toHaveAttribute(
      "aria-pressed",
      "true",
    );

    await user.click(within(dialog).getByRole("button", { name: "Keep editing" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(titleField).toHaveValue(`${makeProject().title} revised`);

    await user.click(screen.getByRole("tab", { name: /^Blueprint/ }));
    const secondDialog = screen.getByRole("dialog", {
      name: /Discard unsaved settings changes/i,
    });
    await user.click(within(secondDialog).getByRole("button", { name: "Discard and leave" }));
    expect(screen.getByRole("tab", { name: /^Blueprint/ })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    const saved = await getProjectRepository().get("proj-1");
    expect(saved?.title).toBe(makeProject().title);
  });
});
