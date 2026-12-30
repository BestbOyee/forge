import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ProjectWorkspace } from "@/components/projects/project-workspace";
import { openAdvancedTool } from "./ui-helpers";
import { ProjectReportView } from "@/components/build/project-report-view";
import { getProjectRepository } from "@/lib/storage/project-repository";
import { generateProjectBuildBlueprint } from "@/lib/blueprint/workflow";
import { addMeasurement } from "@/lib/build/measurements";
import { createPhysicalTest, recordTestResult } from "@/lib/build/tests";
import { createEngineeringIssue } from "@/lib/build/issues";
import type { EngineeringProject } from "@/types/project";
import { FIXED_TIME, makeProject } from "./fixtures";

const TIME = "2026-12-28T12:00:00.000Z";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

async function savedProject(): Promise<EngineeringProject> {
  const saved = await getProjectRepository().get("proj-1");
  if (!saved) throw new Error("Project was not found in local storage.");
  return saved;
}

function withBuildWorkspace(): EngineeringProject {
  let project = generateProjectBuildBlueprint(makeProject(), FIXED_TIME);
  project = addMeasurement(
    project,
    { name: "Pack voltage", kind: "voltage", value: 5.8, unit: "V", valueKind: "measured", mode: "steady-state", conditions: "No load" },
    TIME,
  ).project;
  const test = createPhysicalTest(
    project,
    { name: "Voltage sag test", objective: "Measure voltage under load.", hypothesis: "Voltage stays above 5 V.", procedure: "Connect the meter\nRun the motor\nRead voltage", expectedResults: "Above 5 V", conditions: "Motor running" },
    TIME,
  );
  project = recordTestResult(
    test.project,
    test.test.id,
    { status: "failed", actualResults: "Measured 4.8 V under load.", conclusions: "Supply sags under load.", nextSteps: "Check battery charge." },
    TIME,
  ).project;
  project = createEngineeringIssue(
    project,
    { title: "Supply voltage sag", description: "The supply falls below the expected level when the motor starts.", severity: "high", evidence: "4.8 V measured under load." },
    TIME,
  ).project;
  return project;
}

beforeEach(() => {
  window.localStorage.clear();
  window.history.replaceState(null, "", "/projects/proj-1");
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("Phase 6 Build Workspace UI", () => {
  it("does not claim a measurement was recorded when browser storage rejects the save", async () => {
    await getProjectRepository().save(generateProjectBuildBlueprint(makeProject(), FIXED_TIME));
    const user = userEvent.setup();
    render(<ProjectWorkspace projectId="proj-1" />);
    await screen.findByRole("heading", { level: 1, name: "Obstacle-aware distance sensing module" });
    await openAdvancedTool(user, /^Build Workspace/);
    await openAdvancedTool(user, /^Measurements/);
    await user.type(screen.getByLabelText("Measurement name"), "Unsaved voltage");
    await user.type(screen.getByLabelText("Value"), "5.9");

    const spy = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("QuotaExceededError");
    });
    await user.click(screen.getByRole("button", { name: "Save measurement" }));
    spy.mockRestore();

    expect(
      await screen.findByText(/could not save this measurement\./i),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Recorded Unsaved voltage/)).not.toBeInTheDocument();
    expect(await screen.findByText("Changes not saved")).toBeInTheDocument();
    expect((await savedProject()).buildWorkspace?.measurements ?? []).toHaveLength(0);
  });

  it("opens the workspace, shows all sections, records a measurement and test, and preserves progress", async () => {
    await getProjectRepository().save(generateProjectBuildBlueprint(makeProject(), FIXED_TIME));
    const user = userEvent.setup();
    render(<ProjectWorkspace projectId="proj-1" />);
    expect(
      await screen.findByRole("heading", { level: 1, name: "Obstacle-aware distance sensing module" }),
    ).toBeInTheDocument();

    await openAdvancedTool(user, /^Build Workspace/);
    expect(await screen.findByRole("heading", { name: "Build Workspace" })).toBeInTheDocument();
    expect(screen.getAllByText("Recommended next action").length).toBeGreaterThan(0);
    expect(screen.getByRole("button", { name: /Continue Building/ })).toBeInTheDocument();

    for (const label of [
      /^Build Overview/,
      /^Construction Stages/,
      /^Build Instructions/,
      /^Materials & Tools/,
      /^Engineering Log/,
      /^Measurements/,
      /^Experiments & Tests/,
      /^Simulation vs Reality/,
      /^Issues & Troubleshooting/,
      /^Build History & Report/,
    ]) {
      expect(screen.getByRole("tab", { name: label })).toBeInTheDocument();
    }

    // Continue Building goes straight to the next actionable task's instructions.
    await user.click(screen.getByRole("button", { name: /Continue Building/ }));
    expect(screen.getByText("Project-specific build instructions")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Start task" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Start task" }));
    await waitFor(async () => {
      const saved = await savedProject();
      expect(saved.buildBlueprint!.tasks.some((task) => task.status === "in-progress")).toBe(true);
    });

    // Record a measurement with unit-aware validation.
    await openAdvancedTool(user, /^Measurements/);
    await user.type(screen.getByLabelText("Measurement name"), "Battery voltage");
    await user.type(screen.getByLabelText("Value"), "5.9");
    await user.click(screen.getByRole("button", { name: "Save measurement" }));
    await waitFor(async () => {
      const saved = await savedProject();
      expect(saved.buildWorkspace!.measurements).toHaveLength(1);
      expect(saved.buildWorkspace!.measurements[0].name).toBe("Battery voltage");
      expect(saved.buildWorkspace!.measurements[0].unit).toBe("V");
    });
    expect(await screen.findByText(/Recorded Battery voltage/)).toBeInTheDocument();

    // Create a physical test.
    await openAdvancedTool(user, /^Experiments & Tests/);
    await user.type(screen.getByLabelText("Test name"), "Motor speed check");
    await user.type(screen.getByLabelText("Test objective"), "Measure steady-state speed at 6 V.");
    await user.type(screen.getByLabelText("Test procedure"), "Connect the supply\nRun the motor\nMeasure shaft speed");
    await user.click(screen.getByRole("button", { name: "Create physical test" }));
    await waitFor(async () => {
      const saved = await savedProject();
      expect(saved.buildWorkspace!.tests.some((test) => test.name === "Motor speed check")).toBe(true);
    });
    expect((await savedProject()).buildWorkspace!.tests).toHaveLength(1);

    // Stages view lists project-derived stages and opens a task's instructions.
    await openAdvancedTool(user, /^Construction Stages/);
    expect(screen.getByText("Construction stages")).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /Instructions/ }).length).toBeGreaterThan(0);
  });

  it("sends real workspace context to the AI build assistant and displays validated guidance without changing task state", async () => {
    await getProjectRepository().save(generateProjectBuildBlueprint(makeProject(), FIXED_TIME));
    const fetchMock = vi.fn(async (...args: [RequestInfo | URL, RequestInit?]) => {
      const [input] = args;
      if (String(input).endsWith("/api/ai/build-assistant")) {
        return jsonResponse({
          analysis: {
            source: "ai-build-assistant",
            kind: "task-guidance",
            summary: "Read the objective and constraints, then confirm the sensor distance threshold.",
            knownFacts: ["The task title and objective come from your current build plan."],
            missingInformation: ["Confirm the sensor pin wiring in the manufacturer documentation."],
            possibleCauses: [],
            diagnosticSteps: [
              {
                title: "Review the task constraints",
                whyItMatters: "The build must match the project constraints.",
                whatItTests: "Whether the constraints are understood.",
                safetyNote: null,
              },
            ],
            recommendations: ["Write the distance threshold in the build log."],
            safetyNotes: ["AI guidance is not certification."],
            evidence: [{ label: "Task", value: "Understand the project requirements" }],
            generatedAt: TIME,
          },
        });
      }
      return jsonResponse({ error: { code: "NOT_FOUND", message: "Not found" } }, 404);
    });
    vi.stubGlobal("fetch", fetchMock);
    const user = userEvent.setup();
    render(<ProjectWorkspace projectId="proj-1" />);
    await screen.findByRole("heading", { level: 1, name: "Obstacle-aware distance sensing module" });
    await openAdvancedTool(user, /^Build Workspace/);
    await openAdvancedTool(user, /^Build Instructions/);
    await user.click(screen.getByRole("button", { name: "Explain this task" }));
    expect(
      await screen.findByText("Read the objective and constraints, then confirm the sensor distance threshold."),
    ).toBeInTheDocument();
    expect(screen.getByText("Evidence from your project records (deterministic)")).toBeInTheDocument();
    expect(screen.getByText("AI explanation · not certification")).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/ai/build-assistant",
      expect.objectContaining({ method: "POST" }),
    );
    const callBody = JSON.parse(String(fetchMock.mock.calls[0][1]?.body)) as {
      context: { kind: string; task: { title: string } | null; project: { title: string } };
    };
    expect(callBody.context.kind).toBe("task-guidance");
    expect(callBody.context.task?.title).toBe("Understand the project requirements");
    expect(callBody.context.project.title).toBe("Obstacle-aware distance sensing module");
    const saved = await savedProject();
    expect(saved.buildBlueprint!.tasks[0].status).toBe("ready");
  });

  it("shows a user-safe error when the AI build assistant fails", async () => {
    await getProjectRepository().save(generateProjectBuildBlueprint(makeProject(), FIXED_TIME));
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        jsonResponse({ error: { code: "AI_INVALID_RESPONSE", message: "The AI service returned an unexpected response. Please try again." } }, 502),
      ),
    );
    const user = userEvent.setup();
    render(<ProjectWorkspace projectId="proj-1" />);
    await screen.findByRole("heading", { level: 1, name: "Obstacle-aware distance sensing module" });
    await openAdvancedTool(user, /^Build Workspace/);
    await openAdvancedTool(user, /^Build Instructions/);
    await user.click(screen.getByRole("button", { name: "Explain this task" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/unexpected response/i);
  });
});

describe("Phase 6 project report view", () => {
  it("renders the organized report with predictions, measurements, tests, unresolved issues, and a print action", async () => {
    await getProjectRepository().save(withBuildWorkspace());
    render(<ProjectReportView projectId="proj-1" />);
    expect(await screen.findByRole("heading", { level: 1, name: "Obstacle-aware distance sensing module" })).toBeInTheDocument();
    expect(screen.getByText("FORGE engineering project report")).toBeInTheDocument();
    expect(screen.getByText(/Verification incomplete/i)).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "1. Original project objective and requirements" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "4. Original predictions (simulation experiments)" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "5. Actual measurements and observations" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "7. Physical tests and verified results" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "10. Unresolved issues and limitations" })).toBeInTheDocument();
    expect(screen.getAllByText(/Supply voltage sag/i).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Measured 4.8 V under load/).length).toBeGreaterThan(0);
    expect(screen.getByRole("button", { name: /Print \/ Save as PDF/ })).toBeInTheDocument();
    expect(screen.getAllByText(/student-recorded|not an independent/i).length).toBeGreaterThan(0);
  });

  it("shows a clear error when the project does not exist", async () => {
    render(<ProjectReportView projectId="missing-project" />);
    expect(await screen.findByRole("alert")).toHaveTextContent(/Project not found/i);
  });
});
