import { beforeEach, describe, expect, it } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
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

describe("Phase 12 action-driven roadmap UI", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("shows the current stage, one next action, and each stage's goal, checklist, and finish criteria", async () => {
    await getProjectRepository().save(makeProject());
    const user = userEvent.setup();
    render(<ProjectWorkspace projectId="proj-1" />);

    await screen.findByRole("heading", { level: 1, name: validInterpretation.title });
    expect(screen.getByText("Continue your project")).toBeInTheDocument();
    expect(screen.getAllByText("Run compatibility checks").length).toBeGreaterThan(0);
    expect(screen.getAllByRole("button", { name: "Run checks" }).length).toBeGreaterThan(0);
    expect(screen.getByRole("button", { name: "Collapse Design stage, Blocked" })).toHaveAttribute(
      "aria-expanded",
      "true",
    );
    expect(screen.getAllByText("Goal:").length).toBeGreaterThan(0);
    expect(screen.getAllByText("What to do").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Finished when").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Do it here").length).toBeGreaterThan(0);
    expect(screen.getByRole("button", { name: "Run compatibility checks" })).toBeInTheDocument();
    expect(screen.queryByText("Open full stage tools")).not.toBeInTheDocument();

    // The highlighted action runs inside the roadmap and advances to the next stage.
    await user.click(screen.getAllByRole("button", { name: "Run checks" })[0]);
    await waitFor(async () => {
      const saved = await getProjectRepository().get("proj-1");
      expect(saved?.compatibility).not.toBeNull();
    });
    expect(screen.getByRole("tab", { name: /^Roadmap/ })).toHaveAttribute("aria-selected", "true");
    expect(
      await screen.findByRole("button", { name: "Collapse Simulate stage, Current stage" }),
    ).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText("Interactive Engineering Simulation Lab")).toBeInTheDocument();
    expect(screen.getByText("Run a simulation and save an experiment")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Open Simulation Lab" })).toBeInTheDocument();
  });

  it("completes a build task inside the roadmap and moves to the next ready task", async () => {
    const project = plannedProject();
    const tasks = project.buildBlueprint!.tasks;
    const readyTask = tasks.find((task) => task.status === "ready")!;
    expect(readyTask).toBeDefined();
    await getProjectRepository().save(project);
    const user = userEvent.setup();
    render(<ProjectWorkspace projectId="proj-1" />);

    await screen.findByRole("heading", { level: 1, name: validInterpretation.title });
    await expandStage(user, "Build");
    expect(screen.getByText("Project-specific build instructions")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: readyTask.title })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Start task" }));
    await waitFor(async () => {
      const saved = await getProjectRepository().get("proj-1");
      expect(
        saved?.buildBlueprint?.tasks.find((task) => task.id === readyTask.id)?.status,
      ).toBe("in-progress");
    });

    await user.click(
      screen.getByRole("checkbox", {
        name: /I completed this task and checked the verification criteria myself/i,
      }),
    );
    await user.click(screen.getByRole("button", { name: "Mark complete" }));
    await waitFor(async () => {
      const saved = await getProjectRepository().get("proj-1");
      expect(
        saved?.buildBlueprint?.tasks.find((task) => task.id === readyTask.id)?.status,
      ).toBe("completed");
    });
    expect(screen.getByRole("tab", { name: /^Roadmap/ })).toHaveAttribute("aria-selected", "true");

    const nextReady = tasks.find((task) => task.id !== readyTask.id && task.status === "ready");
    if (nextReady) {
      expect(
        await screen.findByRole("heading", { name: nextReady.title }),
      ).toBeInTheDocument();
    }
    expect(screen.getAllByText("Completed.").length).toBeGreaterThan(0);
  });

  it("records a physical measurement inside the expanded Test stage and updates its checklist", async () => {
    await getProjectRepository().save(plannedProject());
    const user = userEvent.setup();
    render(<ProjectWorkspace projectId="proj-1" />);

    await screen.findByRole("heading", { level: 1, name: validInterpretation.title });
    await expandStage(user, "Test");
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
    expect(screen.getAllByText("Supply voltage: 5 V.").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Recorded Supply voltage: 5 V.").length).toBeGreaterThan(0);
  });

  it("connects troubleshooting and proposals to the Improve stage without a separate tab", async () => {
    await getProjectRepository().save(plannedProject());
    const user = userEvent.setup();
    render(<ProjectWorkspace projectId="proj-1" />);

    await screen.findByRole("heading", { level: 1, name: validInterpretation.title });
    await expandStage(user, "Improve");
    expect(screen.getByRole("button", { name: "Proposals" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Troubleshooting" }));
    expect(screen.getByText(/No troubleshooting records yet/i)).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /^Roadmap/ })).toHaveAttribute("aria-selected", "true");
  });
});
