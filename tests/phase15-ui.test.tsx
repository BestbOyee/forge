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

async function openTask(user: User, stageId: string, taskId: string) {
  const row = document.querySelector(
    `#roadmap-stage-${stageId} [data-task-id="${taskId}"] button`,
  ) as HTMLElement | null;
  expect(row).not.toBeNull();
  await user.click(row!);
}

describe("Phase 15 interactive task roadmap UI", () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.history.replaceState(null, "", "/projects/proj-1");
  });

  it("shows ordered phase task rows, highlights the next task, and opens a standard task workspace", async () => {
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
    expect(within(nextTask).getByText("In progress")).toBeInTheDocument();

    expect(within(design).queryByRole("button", { name: "Complete stage" })).not.toBeInTheDocument();
    expect(within(design).getByText(/Finish \d+ required task/)).toBeInTheDocument();
    expect(within(design).queryByText("Finished when")).not.toBeInTheDocument();

    await openTask(user, "design", "design-compatibility");
    expect(
      screen.getByRole("heading", { level: 2, name: "Run compatibility checks" }),
    ).toBeInTheDocument();
    expect(screen.getByText("What to do")).toBeInTheDocument();
    expect(screen.getByText("Validation criteria")).toBeInTheDocument();
    expect(screen.getByText("Task completion")).toBeInTheDocument();
    expect(screen.getAllByText("Compatibility checks have been run.").length).toBeGreaterThan(0);
    expect(screen.getByRole("button", { name: "Complete task" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Run compatibility checks" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Back to Design phase" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Back to Design phase" }));
    expect(panel("design")).toBeInTheDocument();
    expect(taskCard("design", "design-compatibility")).toBeInTheDocument();
  });

  it("explains how to write the objective and desired outcome for the first task", async () => {
    await getProjectRepository().save(makeProject({ desiredOutcome: "" }));
    const user = userEvent.setup();
    render(<ProjectWorkspace projectId="proj-1" />);

    await screen.findByRole("heading", { level: 1, name: validInterpretation.title });
    await ensureStageExpanded(user, "Define");
    await openTask(user, "define", "define-objective");

    expect(screen.getByText("How to finish this task")).toBeInTheDocument();
    expect(
      screen.getByText(/Write a result you can check in Desired outcome/i),
    ).toBeInTheDocument();
    expect(
      screen.getAllByText(/Select Save changes, then select Back to task/i).length,
    ).toBeGreaterThan(0);
    expect(
      screen.getAllByText("Desired outcome is written in Project Settings.").length,
    ).toBeGreaterThan(0);
  });

  it("reopens a completed task, completes it again, and keeps saved status after reload", async () => {
    await getProjectRepository().save(makeProject());
    const user = userEvent.setup();
    const firstRender = render(<ProjectWorkspace projectId="proj-1" />);

    await screen.findByRole("heading", { level: 1, name: validInterpretation.title });
    await ensureStageExpanded(user, "Define");
    await openTask(user, "define", "define-objective");

    expect(
      screen.getByRole("heading", { level: 2, name: "Write the project objective and desired outcome" }),
    ).toBeInTheDocument();
    expect(screen.getAllByText("Completed").length).toBeGreaterThan(0);
    expect(screen.getByText("Validation criteria")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Reopen task/ }));
    await waitFor(async () => {
      const saved = await getProjectRepository().get("proj-1");
      expect(saved?.roadmapTasks?.records["define:define-objective"]?.status).toBe("reopened");
    });

    expect((await screen.findAllByText("Ready to complete")).length).toBeGreaterThan(0);
    expect(
      screen.getByText("Task reopened: Write the project objective and desired outcome"),
    ).toBeInTheDocument();
    const completeButton = screen.getByRole("button", { name: "Complete task" });
    expect(completeButton).toBeEnabled();
    await user.click(completeButton);

    await waitFor(async () => {
      const saved = await getProjectRepository().get("proj-1");
      expect(saved?.roadmapTasks?.records["define:define-objective"]?.status).toBe("completed");
      expect(saved?.roadmapTasks?.records["define:define-objective"]?.completedAt).toBeTruthy();
    });

    expect(await screen.findByText("Task completed.")).toBeInTheDocument();
    expect(screen.getAllByText("Completed").length).toBeGreaterThan(0);
    expect(
      screen.getByRole("button", { name: /Continue to next phase: Design/i }),
    ).toBeInTheDocument();

    const saved = await getProjectRepository().get("proj-1");
    expect(buildProjectRoadmap(saved!).stages[0].requiredTasksComplete).toBe(true);

    firstRender.unmount();
    render(<ProjectWorkspace projectId="proj-1" />);
    await screen.findByRole("heading", { level: 1, name: validInterpretation.title });
    expect((await screen.findAllByText("Completed")).length).toBeGreaterThan(0);
    expect(screen.getByRole("button", { name: /Reopen task/ })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Back to Define phase" }));
    expect(screen.getByRole("button", { name: "Expand Design stage, Blocked" })).toBeInTheDocument();
  });

  it("shows a blocked upcoming task with a route to resolve its dependency", async () => {
    const project = makeProject();
    expect(project.id).toBeDefined();
    await getProjectRepository().save(project);
    const user = userEvent.setup();
    render(<ProjectWorkspace projectId="proj-1" />);

    await screen.findByRole("heading", { level: 1, name: validInterpretation.title });
    await user.click(screen.getByRole("button", { name: "Expand Simulate stage, Upcoming" }));
    panel("simulate");
    const simulateCard = taskCard("simulate", "simulate-run");
    expect(within(simulateCard).getByText("Blocked")).toBeInTheDocument();

    await openTask(user, "simulate", "simulate-run");
    expect(
      screen.getByRole("heading", {
        level: 2,
        name: new RegExp(`Run and save a simulation for ${validInterpretation.title}`),
      }),
    ).toBeInTheDocument();
    expect(screen.getByText("Complete Design before completing this task.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Complete task" })).toBeDisabled();
    expect(screen.getByText("Interactive Engineering Simulation Lab")).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /Save experiment/ }).length).toBeGreaterThan(0);

    await user.click(screen.getByRole("button", { name: "Back to Simulate phase" }));
    expect(panel("simulate")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Collapse Simulate stage, Upcoming" })).toHaveAttribute(
      "aria-expanded",
      "true",
    );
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
