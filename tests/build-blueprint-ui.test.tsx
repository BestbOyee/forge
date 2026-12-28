import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ProjectWorkspace } from "@/components/projects/project-workspace";
import { getProjectRepository } from "@/lib/storage/project-repository";
import { normalizeAlternativesDraft } from "@/lib/engineering/alternatives/normalize";
import {
  completeBuildTask,
  generateProjectBuildBlueprint,
  startBuildTask,
} from "@/lib/blueprint/workflow";
import type { EngineeringProject } from "@/types/project";
import {
  FIXED_TIME,
  makeProject,
  validAlternativeDraft,
} from "./fixtures";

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

beforeEach(() => {
  window.localStorage.clear();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("Phase 4 build plan UI", () => {
  it("generates a build plan, requires explicit completion confirmation, saves notes, explains with AI, reopens, and links learning tasks", async () => {
    await getProjectRepository().save(makeProject());
    const user = userEvent.setup();
    const { unmount } = render(<ProjectWorkspace projectId="proj-1" />);
    expect(
      await screen.findByRole("heading", { level: 1, name: "Obstacle-aware distance sensing module" }),
    ).toBeInTheDocument();

    // Build Plan starts with a deterministic generation action.
    await user.click(screen.getByRole("tab", { name: /^Build Plan/ }));
    expect(screen.getByText("No adaptive build plan yet")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Generate build plan" }));

    await waitFor(async () => {
      const saved = await savedProject();
      expect(saved.buildBlueprint).toBeDefined();
    });
    const generated = await savedProject();
    expect(generated.buildBlueprint!.revision).toBe(1);
    expect(generated.blueprintVersions).toHaveLength(1);
    expect(generated.buildBlueprint!.tasks.length).toBeGreaterThan(4);
    expect(await screen.findByRole("heading", { name: "Adaptive build plan" })).toBeInTheDocument();
    expect(screen.getAllByText(/Revision 1/).length).toBeGreaterThan(0);

    // The recommended first task can be opened from the Next steps card.
    const recommendedButton = screen.getByRole("button", { name: /Open recommended task:/ });
    const recommendedLabel = recommendedButton.getAttribute("aria-label")!;
    const firstTaskTitle = recommendedLabel.replace("Open recommended task: ", "");
    expect(firstTaskTitle).toBe("Understand the project requirements");
    await user.click(recommendedButton);

    expect(await screen.findByRole("heading", { level: 3, name: firstTaskTitle })).toBeInTheDocument();
    expect(screen.getAllByText("Purpose").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Procedure").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Completion criteria").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Common problems").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Safety considerations").length).toBeGreaterThan(0);

    const firstTaskId = generated.buildBlueprint!.tasks.find((task) => task.title === firstTaskTitle)!.id;

    // Start the task explicitly.
    await user.click(screen.getByRole("button", { name: "Start task" }));
    await waitFor(async () => {
      const saved = await savedProject();
      expect(saved.buildBlueprint!.tasks.find((task) => task.id === firstTaskId)?.status).toBe(
        "in-progress",
      );
    });

    // Completion requires the explicit confirmation checkbox.
    await user.click(screen.getByRole("button", { name: "Mark task complete" }));
    const confirmCompletion = screen.getByRole("button", { name: "Confirm completion" });
    expect(confirmCompletion).toBeDisabled();
    const confirmCheckbox = screen.getByRole("checkbox", {
      name: /I confirm I completed this task and met its completion criteria/i,
    });
    await user.click(confirmCheckbox);
    expect(confirmCompletion).toBeEnabled();
    await user.type(
      screen.getByLabelText("Completion note (optional)"),
      "Read the objective and constraints.",
    );
    await user.click(confirmCompletion);

    await waitFor(async () => {
      const saved = await savedProject();
      const task = saved.buildBlueprint!.tasks.find((item) => item.id === firstTaskId);
      expect(task?.status).toBe("completed");
      expect(task?.notes.some((note) => note.text === "Read the objective and constraints.")).toBe(
        true,
      );
    });
    expect(
      screen.getByRole("button", { name: "Reopen task" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Explain this task with AI" })).toBeInTheDocument();

    // Add a separate note after completion without changing status.
    await user.type(screen.getByLabelText("Note or issue description"), "Recorded a baseline measurement.");
    await user.click(screen.getByRole("button", { name: "Add note" }));
    await waitFor(async () => {
      const saved = await savedProject();
      const task = saved.buildBlueprint!.tasks.find((item) => item.id === firstTaskId);
      expect(task?.notes.map((note) => note.text)).toContain("Recorded a baseline measurement.");
      expect(task?.status).toBe("completed");
    });

    // AI guidance is additive only: status and deterministic fields do not change.
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.endsWith("/api/ai/blueprint-guidance")) {
          return jsonResponse({
            guidance: {
              taskGuidance: [
                {
                  taskId: firstTaskId,
                  summary: "This task turns the project goal into concrete constraints to check.",
                  whyItMatters: "Every later task assumes these requirements are understood.",
                  procedure: ["Read the objective and list the measurable constraints."],
                  verificationSteps: ["Check that each constraint has a number or clear condition."],
                  commonProblems: ["Treating an assumption as confirmed."],
                  safetyNotes: ["Disconnect power before changing wiring."],
                },
              ],
              notes: [],
            },
          });
        }
        throw new Error(`Unexpected request: ${url}`);
      }),
    );
    const beforeGuidance = await savedProject();
    const beforeTask = beforeGuidance.buildBlueprint!.tasks.find((task) => task.id === firstTaskId)!;
    await user.click(screen.getByRole("button", { name: "Explain this task with AI" }));

    await waitFor(async () => {
      const saved = await savedProject();
      const task = saved.buildBlueprint!.tasks.find((item) => item.id === firstTaskId);
      expect(task?.aiGuidance?.summary).toContain("concrete constraints");
      expect(task?.aiGuidance?.whyItMatters).toContain("Every later task");
    });
    const afterGuidance = await savedProject();
    const afterTask = afterGuidance.buildBlueprint!.tasks.find((task) => task.id === firstTaskId)!;
    expect(afterTask.status).toBe("completed");
    expect(afterTask.completedAt).toBe(beforeTask.completedAt);
    expect(afterTask.instructions).toEqual(beforeTask.instructions);
    expect(afterTask.verification).toEqual(beforeTask.verification);
    expect(afterTask.completionCriteria).toEqual(beforeTask.completionCriteria);
    expect(afterTask.prerequisiteTaskIds).toEqual(beforeTask.prerequisiteTaskIds);
    expect(afterTask.notes.map((note) => note.text)).toEqual(beforeTask.notes.map((note) => note.text));
    expect(
      afterGuidance.taskHistory!.some(
        (entry) => typeof entry.note === "string" && /AI explanation guidance added/i.test(entry.note),
      ),
    ).toBe(true);
    expect(screen.getByText("Why it matters:")).toBeInTheDocument();
    expect(screen.getAllByText(/concrete constraints/i).length).toBeGreaterThan(0);

    // Reopening keeps notes and history and returns the task to the plan.
    await user.click(screen.getByRole("button", { name: "Reopen task" }));
    await waitFor(async () => {
      const saved = await savedProject();
      const task = saved.buildBlueprint!.tasks.find((item) => item.id === firstTaskId);
      expect(task?.status).toBe("ready");
      expect(task?.completedAt).toBeNull();
      expect(task?.notes.map((note) => note.text)).toContain("Recorded a baseline measurement.");
    });
    const reopened = await savedProject();
    expect(reopened.buildBlueprint!.revision).toBe(1);
    expect(reopened.taskHistory!.some((entry) => entry.type === "reopened")).toBe(true);

    // Learning tab links back to related tasks.
    await user.click(screen.getByRole("tab", { name: /^Learning/ }));
    expect(await screen.findByRole("heading", { name: "Learning pathway" })).toBeInTheDocument();
    const learningTaskButtons = await screen.findAllByRole("button", {
      name: /Open task from learning:/,
    });
    expect(learningTaskButtons.length).toBeGreaterThan(0);
    const learningTitle = learningTaskButtons[0].getAttribute("aria-label")!.replace(
      "Open task from learning: ",
      "",
    );
    await user.click(learningTaskButtons[0]);
    expect(screen.getByRole("tab", { name: /^Build Plan/ })).toHaveAttribute("aria-selected", "true");
    expect(
      await screen.findByRole("heading", { level: 3, name: learningTitle }),
    ).toBeInTheDocument();

    // Persistence roundtrip: remount reads the same saved plan and reopened state.
    unmount();
    render(<ProjectWorkspace projectId="proj-1" />);
    expect(
      await screen.findByRole("heading", { level: 1, name: "Obstacle-aware distance sensing module" }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("tab", { name: /^Build Plan/ }));
    expect(await screen.findByRole("heading", { name: "Adaptive build plan" })).toBeInTheDocument();
    expect(screen.getAllByText(/Revision 1/).length).toBeGreaterThan(0);
    const persisted = await savedProject();
    expect(persisted.buildBlueprint!.tasks.find((task) => task.id === firstTaskId)?.status).toBe(
      "ready",
    );
  });

  it("previews, cancels, and approves adaptive budget changes while preserving completed work and gating component removal", async () => {
    let project = makeProject();
    // Add two generated alternatives so the adaptive controls can propose one.
    project = {
      ...project,
      alternatives: normalizeAlternativesDraft(
        validAlternativeDraft,
        {
          discipline: project.discipline,
          experienceLevel: project.experienceLevel,
          budget: project.budget,
          availableTools: project.availableTools,
          availableMaterials: project.availableMaterials,
          availableTime: project.availableTime,
          desiredOutcome: project.desiredOutcome,
          availableSoftware: project.availableSoftware,
          possessedSkills: project.possessedSkills,
        },
        FIXED_TIME,
      ),
    };
    project = generateProjectBuildBlueprint(project, FIXED_TIME);
    const firstTask = project.buildBlueprint!.tasks.find((task) => task.status === "ready")!;
    project = startBuildTask(project, firstTask.id, FIXED_TIME);
    project = completeBuildTask(
      project,
      firstTask.id,
      { confirm: true, note: "Baseline requirement notes." },
      FIXED_TIME,
    );
    await getProjectRepository().save(project);

    const user = userEvent.setup();
    const { unmount } = render(<ProjectWorkspace projectId="proj-1" />);
    expect(
      await screen.findByRole("heading", { level: 1, name: "Obstacle-aware distance sensing module" }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("tab", { name: /^Build Plan/ }));
    expect(await screen.findByRole("heading", { name: "Adaptive build plan" })).toBeInTheDocument();
    expect(screen.getByText(/1 of \d+ tasks completed/)).toBeInTheDocument();

    // Propose a budget change: nothing is persisted until approval.
    const budgetInput = screen.getByLabelText("Project budget (USD)");
    await user.clear(budgetInput);
    await user.type(budgetInput, "5");
    await user.click(screen.getByRole("button", { name: "Propose budget change" }));

    expect(
      await screen.findByText("Change impact report — approval required"),
    ).toBeInTheDocument();
    expect(screen.getByText("Nothing has been changed yet")).toBeInTheDocument();
    expect(screen.getAllByText(/Feasibility impact/i).length).toBeGreaterThan(0);
    await waitFor(async () => {
      const saved = await savedProject();
      expect(saved.budget).toBe(50);
      expect(saved.buildBlueprint!.revision).toBe(1);
      expect(saved.projectChanges ?? []).toHaveLength(0);
    });

    // Cancel leaves the project untouched.
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() => {
      expect(screen.queryByText("Change impact report — approval required")).not.toBeInTheDocument();
    });
    const afterCancel = await savedProject();
    expect(afterCancel.budget).toBe(50);
    expect(afterCancel.buildBlueprint!.revision).toBe(1);

    // Propose again and approve.
    await user.clear(screen.getByLabelText("Project budget (USD)"));
    await user.type(screen.getByLabelText("Project budget (USD)"), "5");
    await user.click(screen.getByRole("button", { name: "Propose budget change" }));
    expect(
      await screen.findByText("Change impact report — approval required"),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Approve and apply change" }));

    await waitFor(async () => {
      const saved = await savedProject();
      expect(saved.budget).toBe(5);
      expect(saved.buildBlueprint!.revision).toBe(2);
    });
    const approved = await savedProject();
    expect(approved.projectChanges).toHaveLength(1);
    expect(approved.projectChanges![0].approval.approvedBy).toBe("student");
    expect(approved.blueprintVersions!.map((version) => version.revision)).toEqual([1, 2]);
    expect(approved.feasibility?.budgetAssessment.availableBudget).toBe(5);
    expect(approved.feasibility?.budgetAssessment.status).toBe("over-budget");
    // Completed work is preserved, never erased.
    const preservedTask = approved.buildBlueprint!.tasks.find((task) => task.id === firstTask.id)!;
    expect(preservedTask.status).toBe("completed");
    expect(preservedTask.completedAt).not.toBeNull();
    expect(preservedTask.notes.map((note) => note.text)).toContain("Baseline requirement notes.");
    expect(approved.taskHistory!.some((entry) => entry.type === "completed")).toBe(true);
    expect(screen.getByText("Change approved and applied")).toBeInTheDocument();
    expect(screen.queryByText("Change impact report — approval required")).not.toBeInTheDocument();

    // The adaptive controls reset from the approved project values.
    expect(screen.getByLabelText("Project budget (USD)")).toHaveValue(5);

    // Component removal is gated by the same approval report.
    await user.click(screen.getByRole("tab", { name: /^Components/ }));
    expect(await screen.findByText("Preliminary component list")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Remove Jumper wires" }));
    const removeAnyway = screen.queryByRole("button", { name: "Remove anyway" });
    if (removeAnyway) await user.click(removeAnyway);

    expect(
      await screen.findByText("Change impact report — approval required"),
    ).toBeInTheDocument();
    expect(screen.getByText("Nothing has been changed yet")).toBeInTheDocument();
    const duringRemovalPreview = await savedProject();
    expect(duringRemovalPreview.blueprint!.components).toHaveLength(3);
    expect(duringRemovalPreview.buildBlueprint!.revision).toBe(2);

    await user.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() => {
      expect(screen.queryByText("Change impact report — approval required")).not.toBeInTheDocument();
    });
    const afterRemovalCancel = await savedProject();
    expect(afterRemovalCancel.blueprint!.components).toHaveLength(3);
    expect(afterRemovalCancel.buildBlueprint!.revision).toBe(2);

    // Persistence roundtrip after adaptive approval.
    unmount();
    render(<ProjectWorkspace projectId="proj-1" />);
    expect(
      await screen.findByRole("heading", { level: 1, name: "Obstacle-aware distance sensing module" }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("tab", { name: /^Build Plan/ }));
    expect(await screen.findByRole("heading", { name: "Adaptive build plan" })).toBeInTheDocument();
    expect(screen.getAllByText("Revision 2").length).toBeGreaterThan(0);
    expect(screen.getByLabelText("Project budget (USD)")).toHaveValue(5);
  });

  it("creates a project-aware troubleshooting record, merges mocked AI suggestions, and resolves it", async () => {
    const project = generateProjectBuildBlueprint(makeProject(), FIXED_TIME);
    await getProjectRepository().save(project);

    const suggestions = {
      summary: "Check the sensor supply and connections before changing the code.",
      hypotheses: [
        {
          title: "Sensor supply is out of range",
          explanation: "A supply outside the sensor's documented range can make readings unstable.",
          certainty: "confirmed",
          rationale: "The project pairs a 5 V sensor with a 3.3 V controller.",
          safetyNote: null,
        },
      ],
      diagnosticQuestions: ["What voltage do you measure at the sensor supply?"],
      diagnosticSteps: [
        "Short the battery terminals to test the power path.",
        "Measure the sensor supply voltage and compare it with the documented range.",
      ],
      safetyNotes: ["Disconnect power before changing wiring."],
    };
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      void init;
      const url = String(input);
      if (url.endsWith("/api/ai/troubleshooting")) {
        return jsonResponse({ suggestions });
      }
      throw new Error(`Unexpected request: ${url}`);
    });
    vi.stubGlobal("fetch", fetchMock);

    const user = userEvent.setup();
    render(<ProjectWorkspace projectId="proj-1" />);
    expect(
      await screen.findByRole("heading", { level: 1, name: "Obstacle-aware distance sensing module" }),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("tab", { name: /^Troubleshooting/ }));
    await user.type(
      screen.getByLabelText("Describe the problem"),
      "The distance sensor gives wrong readings",
    );
    await user.click(screen.getByRole("button", { name: "Analyze problem" }));

    await waitFor(async () => {
      const saved = await savedProject();
      expect(saved.troubleshootingHistory).toHaveLength(1);
      expect(saved.troubleshootingHistory![0].source).toBe("deterministic");
    });
    const created = await savedProject();
    expect(created.troubleshootingHistory![0].subsystemName).toBe("Sensing");
    expect(await screen.findByText("Subsystem: Sensing")).toBeInTheDocument();
    expect(screen.getByText("Describe the problem")).toBeInTheDocument();
    expect(screen.getByText("Safe diagnostic steps")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Suggest AI hypotheses" })).toBeInTheDocument();

    // Request optional AI hypotheses; unsafe steps and confirmed claims are sanitized.
    await user.click(screen.getByRole("button", { name: "Suggest AI hypotheses" }));
    await waitFor(async () => {
      const saved = await savedProject();
      expect(saved.troubleshootingHistory![0].source).toBe("deterministic-and-ai");
    });
    const withAi = await savedProject();
    const merged = withAi.troubleshootingHistory![0];
    expect(merged.ai!.hypotheses[0].certainty).toBe("unverified");
    expect(merged.steps.some((step) => /short the battery/i.test(step.prompt))).toBe(false);
    expect(screen.getAllByText(/AI hypothesis: Sensor supply is out of range/i).length).toBeGreaterThan(
      0,
    );
    expect(
      screen.getByText(/AI suggestions are never marked confirmed, and unsafe steps are removed/i),
    ).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const body = JSON.parse(String(fetchMock.mock.calls[0][1]?.body)) as {
      context: { projectTitle: string };
      deterministic: { problem: string };
    };
    expect(body.context.projectTitle).toBe(project.title);
    expect(body.deterministic.problem).toBe("The distance sensor gives wrong readings");

    // Resolve the record and keep the history.
    await user.type(
      screen.getByLabelText("Resolution notes"),
      "Documented supply mismatch and replaced the sensor power path.",
    );
    await user.click(screen.getByRole("button", { name: "Mark troubleshooting resolved" }));
    await waitFor(async () => {
      const saved = await savedProject();
      const record = saved.troubleshootingHistory![0];
      expect(record.status).toBe("resolved");
      expect(record.resolutionNotes).toContain("Documented supply mismatch");
    });
    const resolved = await savedProject();
    expect(resolved.troubleshootingHistory).toHaveLength(1);
    expect(await screen.findByText("Record resolved")).toBeInTheDocument();
    expect(
      screen.getByText("Documented supply mismatch and replaced the sensor power path."),
    ).toBeInTheDocument();
    // Build plan tasks were not changed by troubleshooting.
    expect(resolved.buildBlueprint!.revision).toBe(1);
    expect(resolved.buildBlueprint!.tasks.every((task) => task.status !== "completed")).toBe(true);
  });
});
