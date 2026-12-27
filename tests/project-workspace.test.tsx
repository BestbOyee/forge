import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ProjectWorkspace } from "@/components/projects/project-workspace";
import { getProjectRepository } from "@/lib/storage/project-repository";
import { makeProject, validInterpretation } from "./fixtures";

describe("ProjectWorkspace", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("renders a blueprint project and saves stage progress", async () => {
    await getProjectRepository().save(makeProject());
    const user = userEvent.setup();
    render(<ProjectWorkspace projectId="proj-1" />);

    expect(
      await screen.findByRole("heading", { level: 1, name: validInterpretation.title }),
    ).toBeInTheDocument();
    expect(screen.getByText("Project overview")).toBeInTheDocument();
    expect(screen.getByText("Feasibility report")).toBeInTheDocument();
    expect(screen.getAllByText("Ultrasonic distance sensor").length).toBeGreaterThan(0);
    expect(screen.getAllByText("0 of 2 stages complete").length).toBeGreaterThan(0);

    // Start the first stage from the stage list.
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

  it("shows a not-found state for an unknown project", async () => {
    render(<ProjectWorkspace projectId="missing-project" />);
    expect(await screen.findByText("Project not found")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Go to My Projects/i })).toHaveAttribute(
      "href",
      "/projects",
    );
  });
});
