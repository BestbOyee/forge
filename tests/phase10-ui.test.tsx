import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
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

describe("Phase 10 visual roadmap and project blueprint", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("expands each roadmap stage inline with only its relevant project content", async () => {
    let project = rerunProjectCompatibility(makeProject(), FIXED_TIME);
    project = generateProjectBuildBlueprint(project, FIXED_TIME);
    await getProjectRepository().save(project);
    const user = userEvent.setup();
    render(<ProjectWorkspace projectId="proj-1" />);

    await screen.findByRole("heading", { level: 1, name: validInterpretation.title });
    expect(screen.getByRole("heading", { name: "Engineering roadmap" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /^Roadmap/ })).toHaveAttribute("aria-selected", "true");

    await ensureStageExpanded(user, "Define");
    expect(screen.getAllByText("What to do").length).toBeGreaterThan(0);
    expect(screen.queryByText("Finished when")).not.toBeInTheDocument();
    expect(screen.getAllByText("Do it here").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Requirements").length).toBeGreaterThan(0);
    expect(screen.getByRole("button", { name: "Architecture" })).toBeInTheDocument();

    await ensureStageExpanded(user, "Design");
    expect(screen.getAllByText("Components").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Compatibility").length).toBeGreaterThan(0);
    await user.click(screen.getByRole("button", { name: "Architecture" }));
    expect(screen.getByText("Component relationship map")).toBeInTheDocument();

    await ensureStageExpanded(user, "Validate");
    expect(screen.getAllByText("Feasibility").length).toBeGreaterThan(0);
    expect(screen.getByRole("button", { name: "Alternatives" })).toBeInTheDocument();

    await ensureStageExpanded(user, "Simulate");
    expect(screen.getByText("Interactive Engineering Simulation Lab")).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /Save experiment/ }).length).toBeGreaterThan(0);

    await ensureStageExpanded(user, "Build");
    expect(screen.getByRole("tab", { name: /Build Instructions/ })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /Materials & Tools/ })).toBeInTheDocument();
    expect(
      screen.getAllByText(project.buildBlueprint!.tasks[0].title).length,
    ).toBeGreaterThan(0);

    await ensureStageExpanded(user, "Test");
    expect(screen.getByRole("tab", { name: /Measurements/ })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /Simulation vs Reality/ })).toBeInTheDocument();

    await ensureStageExpanded(user, "Improve");
    expect(screen.getByRole("button", { name: "Proposals" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Troubleshooting" })).toBeInTheDocument();
    expect(screen.getAllByText("Goal:").length).toBeGreaterThan(0);
    expect(screen.queryByText("Finished when")).not.toBeInTheDocument();
  });

  it("keeps stage expansion state when switching to the blueprint and back", async () => {
    const project = generateProjectBuildBlueprint(
      rerunProjectCompatibility(makeProject(), FIXED_TIME),
      FIXED_TIME,
    );
    await getProjectRepository().save(project);
    const user = userEvent.setup();
    render(<ProjectWorkspace projectId="proj-1" />);
    await screen.findByRole("heading", { level: 1, name: validInterpretation.title });

    await ensureStageExpanded(user, "Build");
    expect(screen.getByRole("tab", { name: /Build Instructions/ })).toBeInTheDocument();

    await user.click(screen.getByRole("tab", { name: /^Blueprint/ }));
    expect(screen.getByRole("heading", { name: "Project blueprint" })).toBeInTheDocument();
    await user.click(screen.getByRole("tab", { name: /^Roadmap/ }));

    expect(
      screen.getByRole("button", { name: /^Collapse Build stage,/ }),
    ).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("tab", { name: /Build Instructions/ })).toBeInTheDocument();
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
