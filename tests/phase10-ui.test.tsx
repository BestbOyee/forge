import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ProjectWorkspace } from "@/components/projects/project-workspace";
import { getProjectRepository } from "@/lib/storage/project-repository";
import { rerunProjectCompatibility } from "@/lib/projects/workflow";
import { generateProjectBuildBlueprint } from "@/lib/blueprint/workflow";
import { FIXED_TIME, makeProject, validInterpretation } from "./fixtures";

type User = ReturnType<typeof userEvent.setup>;

async function ensureStageExpanded(user: User, title: string) {
  const button = screen.getByRole("button", {
    name: new RegExp(`^(Expand|Collapse) ${title} stage,`),
  });
  if (button.getAttribute("aria-expanded") !== "true") {
    await user.click(button);
  }
  return screen.getByRole("button", {
    name: new RegExp(`^Collapse ${title} stage,`),
  });
}

function panel(id: string): HTMLElement {
  const element = document.querySelector(`#roadmap-stage-${id}`);
  expect(element).not.toBeNull();
  return element as HTMLElement;
}

async function openTask(user: User, stageId: string, stepId: string) {
  const row = document.querySelector(
    `#roadmap-stage-${stageId} [data-task-id="${stepId}"] button`,
  ) as HTMLElement | null;
  expect(row).not.toBeNull();
  await user.click(row!);
}

async function backToPhase(user: User, title: string) {
  await user.click(screen.getByRole("button", { name: `Back to ${title} phase` }));
}

describe("Phase 10 visual roadmap and project blueprint", () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.history.replaceState(null, "", "/projects/proj-1");
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("opens each phase task list and embeds only the relevant engineering work area", async () => {
    let project = rerunProjectCompatibility(makeProject(), FIXED_TIME);
    project = generateProjectBuildBlueprint(project, FIXED_TIME);
    await getProjectRepository().save(project);
    const user = userEvent.setup();
    render(<ProjectWorkspace projectId="proj-1" />);

    await screen.findByRole("heading", { level: 1, name: validInterpretation.title });
    expect(screen.getByRole("heading", { name: "Engineering roadmap" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /^Roadmap/ })).toHaveAttribute("aria-selected", "true");

    await ensureStageExpanded(user, "Define");
    await openTask(user, "define", "define-architecture");
    expect(screen.getByRole("heading", { level: 2, name: "Record the system architecture" })).toBeInTheDocument();
    expect(screen.getByText("What to do")).toBeInTheDocument();
    expect(screen.getByText("Task completion")).toBeInTheDocument();
    expect(screen.getByText("Component relationship map")).toBeInTheDocument();
    await backToPhase(user, "Define");

    await ensureStageExpanded(user, "Design");
    expect(within(panel("design")).getByText("Run compatibility checks")).toBeInTheDocument();
    await openTask(user, "design", "design-compatibility");
    expect(screen.getAllByText(/Compatibility summary/i).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Check results/i).length).toBeGreaterThan(0);
    await backToPhase(user, "Design");

    await ensureStageExpanded(user, "Validate");
    await openTask(user, "validate", "validate-feasibility");
    expect(screen.getByRole("button", { name: "Re-check" })).toBeInTheDocument();
    expect(screen.getAllByText(/Feasibility/i).length).toBeGreaterThan(0);
    await backToPhase(user, "Validate");

    await ensureStageExpanded(user, "Simulate");
    await openTask(user, "simulate", "simulate-run");
    expect(screen.getByText("Interactive Engineering Simulation Lab")).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /Save experiment/ }).length).toBeGreaterThan(0);
    await backToPhase(user, "Simulate");

    await ensureStageExpanded(user, "Build");
    await openTask(user, "build", `build-task-${project.buildBlueprint!.tasks[0].id}`);
    expect(
      screen.getAllByText(project.buildBlueprint!.tasks[0].title).length,
    ).toBeGreaterThan(0);
    expect(screen.getByRole("tab", { name: /Build Instructions/ })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /Materials & Tools/ })).toBeInTheDocument();
    expect(screen.getByText("Required subtasks")).toBeInTheDocument();
    await backToPhase(user, "Build");

    await ensureStageExpanded(user, "Test");
    await openTask(user, "test", "test-measurement");
    expect(screen.getByRole("tab", { name: /Measurements/ })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    expect(screen.getByRole("tab", { name: /Simulation vs Reality/ })).toBeInTheDocument();
    await backToPhase(user, "Test");

    await ensureStageExpanded(user, "Improve");
    expect(within(panel("improve")).getByText("Decide pending design improvement proposals")).toBeInTheDocument();
    await openTask(user, "improve", "improve-proposals");
    expect(screen.getAllByText(/proposal/i).length).toBeGreaterThan(0);
    expect(screen.getAllByText("Objective:").length).toBeGreaterThan(0);
    expect(screen.queryByText("Finished when")).not.toBeInTheDocument();
  });

  it("keeps phase selection when switching to the blueprint and back", async () => {
    const project = generateProjectBuildBlueprint(
      rerunProjectCompatibility(makeProject(), FIXED_TIME),
      FIXED_TIME,
    );
    await getProjectRepository().save(project);
    const user = userEvent.setup();
    render(<ProjectWorkspace projectId="proj-1" />);
    await screen.findByRole("heading", { level: 1, name: validInterpretation.title });

    await ensureStageExpanded(user, "Build");
    expect(within(panel("build")).getByText("Gather the required components, tools, and materials")).toBeInTheDocument();
    await openTask(user, "build", "build-resources");
    expect(screen.getByText("Task completion")).toBeInTheDocument();

    await user.click(screen.getByRole("tab", { name: /^Blueprint/ }));
    expect(screen.getByRole("heading", { name: "Project blueprint" })).toBeInTheDocument();
    await user.click(screen.getByRole("tab", { name: /^Roadmap/ }));

    expect(
      screen.getByRole("button", { name: /^Collapse Build stage,/ }),
    ).toHaveAttribute("aria-expanded", "true");
    expect(within(panel("build")).getByText("Gather the required components, tools, and materials")).toBeInTheDocument();
  });

  it("shows one organized project blueprint with parts, costs, tools, constraints, safety, and architecture", async () => {
    const project = rerunProjectCompatibility(makeProject(), FIXED_TIME);
    await getProjectRepository().save(project);
    const user = userEvent.setup();
    render(<ProjectWorkspace projectId="proj-1" />);
    await screen.findByRole("heading", { level: 1, name: validInterpretation.title });

    await user.click(screen.getByRole("tab", { name: /^Blueprint/ }));
    expect(screen.getByRole("heading", { name: "Project blueprint" })).toBeInTheDocument();
    expect(screen.getByText("Objective", { selector: "p" })).toBeInTheDocument();
    expect(screen.getByText("Desired outcome")).toBeInTheDocument();
    expect(screen.getByText("System overview")).toBeInTheDocument();

    expect(screen.getByRole("heading", { name: "Components & materials" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Budget & estimated costs" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Tools & equipment" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Constraints & safety" })).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "System architecture & relationships" }),
    ).toBeInTheDocument();

    for (const component of project.blueprint!.components) {
      expect(screen.getAllByText(new RegExp(component.name, "i")).length).toBeGreaterThan(0);
    }
    for (const tool of project.blueprint!.requiredTools) {
      expect(screen.getAllByText(tool).length).toBeGreaterThan(0);
    }
    for (const material of project.blueprint!.requiredMaterials) {
      expect(screen.getAllByText(material).length).toBeGreaterThan(0);
    }
    for (const note of project.blueprint!.safetyNotes) {
      expect(screen.getByText(note)).toBeInTheDocument();
    }
    expect(
      screen.getByRole("img", {
        name: `System architecture diagram for ${validInterpretation.title}`,
      }),
    ).toBeInTheDocument();
    expect(screen.getAllByText(/estimated/i).length).toBeGreaterThan(0);
  });
});
