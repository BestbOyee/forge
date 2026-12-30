import { test, expect, type Page } from "@playwright/test";
import {
  completeRoadmapBuildTask,
  ensureStageExpanded,
  linkedProject,
  openRoadmapTask,
  readProjects,
  seedProjects,
} from "./helpers";

async function checkAllSubtasks(page: Page): Promise<number> {
  const pending = page.getByRole("checkbox", { name: /Mark subtask complete:/ });
  const total = await pending.count();
  for (let remaining = total - 1; remaining >= 0; remaining -= 1) {
    await pending.first().click();
    await expect(pending).toHaveCount(remaining);
  }
  return total;
}

test.describe("FORGE workflow overhaul", () => {
  test("Part 15.2 — open project, roadmap, current phase, next task, work, verify, complete, continue", async ({
    page,
  }) => {
    await seedProjects(page, [linkedProject]);

    // Open FORGE, open the current project.
    await page.goto("/projects");
    await expect(page.getByRole("heading", { level: 1, name: "My Projects" })).toBeVisible();
    await page
      .getByRole("link", { name: linkedProject.title, exact: true })
      .first()
      .click();
    await expect(
      page.getByRole("heading", { level: 1, name: linkedProject.title }),
    ).toBeVisible();

    // Roadmap is the default destination and the current phase is readable.
    await expect(page.getByRole("tab", { name: /^Roadmap/ })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await expect(page.getByRole("heading", { name: "Engineering roadmap" })).toBeVisible();
    await expect(page.getByText(/Current phase: 05 Build/)).toBeVisible();

    // Open the current phase and see a scannable task list.
    await ensureStageExpanded(page, "Build");
    const buildPanel = page.locator("#roadmap-stage-build");
    await expect(buildPanel.locator("[data-task-id]")).not.toHaveCount(0);

    // A blocked task shows its actual reason before the student opens it.
    const blockedRow = buildPanel.locator('[data-task-id="build-resources"]');
    await expect(blockedRow).toContainText("Blocked");
    await expect(buildPanel.getByText(/required resources still missing/i)).toBeVisible();

    // Open the next incomplete task.
    const nextRow = buildPanel.locator(
      '[data-task-id="build-task-bt-prepare-requirements"]',
    );
    await expect(nextRow).toContainText("Next task");
    await nextRow.locator("button").click();
    const workspace = page.locator(
      '[data-task-workspace="build-task-bt-prepare-requirements"]',
    );
    await expect(workspace).toBeVisible();
    await expect(
      page.getByRole("heading", { level: 2, name: "Understand the project requirements" }),
    ).toBeVisible();

    // The task says what to do, shows subtasks, and exposes the relevant tool.
    await expect(workspace.getByText("What to do")).toBeVisible();
    await expect(workspace.getByText("Required subtasks")).toBeVisible();
    await expect(workspace.getByRole("region", { name: "Work area" })).toBeVisible();
    await expect(workspace.getByText("Project-specific build instructions")).toBeVisible();
    const materialsTab = workspace.getByRole("tab", { name: /Materials & Tools/ });
    await expect(materialsTab).toBeVisible();
    await materialsTab.click();
    await expect(materialsTab).toHaveAttribute("aria-selected", "true");

    // Return to the phase and reopen the exact same task.
    await workspace.getByRole("button", { name: "Back to Build phase" }).click();
    await expect(buildPanel).toBeVisible();
    await nextRow.locator("button").click();
    await expect(workspace).toBeVisible();

    // The completion area states what remains before work is done.
    const completion = workspace.getByRole("region", { name: "Task completion" });
    await expect(completion).toBeVisible();
    await expect(completion.getByText(/Required steps: 0 of \d+ completed/)).toBeVisible();
    await expect(completion.getByText("Outstanding")).toBeVisible();
    await expect(completion.getByRole("button", { name: "Complete task" })).toHaveCount(0);

    // Start the task, check one subtask, and verify it persists across refresh
    // without leaving the current task.
    await workspace.getByRole("button", { name: "Start task" }).click();
    await expect(workspace.getByRole("button", { name: "Start task" })).toHaveCount(0);
    await expect(completion.getByRole("button", { name: "Complete task" })).toBeDisabled();
    const pending = workspace.getByRole("checkbox", { name: /Mark subtask complete:/ });
    const total = await pending.count();
    expect(total).toBeGreaterThan(0);
    await pending.first().click();
    await expect(workspace.getByRole("checkbox", { name: /Reopen subtask:/ })).toHaveCount(1);

    await page.reload();
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(workspace).toBeVisible();
    await expect(workspace.getByRole("checkbox", { name: /Reopen subtask:/ })).toHaveCount(1);
    await expect(pending).toHaveCount(total - 1);

    // Finish the remaining subtasks; the primary completion button becomes available.
    for (let remaining = total - 2; remaining >= 0; remaining -= 1) {
      await pending.first().click();
      await expect(pending).toHaveCount(remaining);
    }
    await expect(completion.getByText("Ready to complete").first()).toBeVisible();
    const completeButton = completion.getByRole("button", { name: "Complete task" });
    await expect(completeButton).toBeEnabled();
    await completeButton.click();

    // Completion is confirmed and persisted.
    await expect(workspace.getByText("Task completed.").first()).toBeVisible();
    await expect
      .poll(async () => (await readProjects(page))[0]?.buildBlueprint?.tasks[0]?.status)
      .toBe("completed");
    await expect(workspace.getByText(/Next:/)).toContainText("Inspect and organize components");

    // The next task is immediately accessible.
    const continueButton = workspace.getByRole("button", {
      name: /Continue to next task|Continue to next phase/,
    });
    await expect(continueButton).toBeVisible();
    await continueButton.click();
    await expect(
      page.getByRole("heading", { level: 2, name: "Inspect and organize components" }),
    ).toBeVisible();

    // The roadmap reflects the completed task and highlights the next one.
    await page.getByRole("button", { name: "Back to Build phase" }).click();
    await expect(buildPanel).toBeVisible();
    await expect(nextRow).toContainText("Completed");
    await expect(
      buildPanel.locator('[data-task-id="build-task-bt-prepare-inspect-components"]'),
    ).toContainText("Next task");
  });

  test("failed task completion save does not show completion and can be retried", async ({
    page,
  }) => {
    await seedProjects(page, [linkedProject]);
    await page.goto("/projects/proj-1");
    await openRoadmapTask(page, "Build", "build", "build-task-bt-prepare-requirements");
    const workspace = page.locator(
      '[data-task-workspace="build-task-bt-prepare-requirements"]',
    );
    await workspace.getByRole("button", { name: "Start task" }).click();
    await checkAllSubtasks(page);
    await expect(workspace.getByRole("button", { name: "Complete task" })).toBeEnabled();

    await page.evaluate(() => {
      const original = Storage.prototype.setItem;
      (window as unknown as { __forgeSetItem?: typeof original }).__forgeSetItem = original;
      Storage.prototype.setItem = function () {
        throw new DOMException("QuotaExceededError");
      };
    });
    await workspace.getByRole("button", { name: "Complete task" }).click();
    await expect(
      workspace.getByRole("alert").filter({ hasText: /could not save this task change/i }),
    ).toBeVisible();
    await expect(workspace.getByText("Task completed.")).toHaveCount(0);
    expect((await readProjects(page))[0].buildBlueprint!.tasks[0].status).toBe("in-progress");

    await page.evaluate(() => {
      const original = (
        window as unknown as {
          __forgeSetItem?: (this: Storage, key: string, value: string) => void;
        }
      ).__forgeSetItem;
      if (original) Storage.prototype.setItem = original;
    });
    await workspace.getByRole("button", { name: "Complete task" }).click();
    await expect(workspace.getByText("Task completed.").first()).toBeVisible();
    await expect
      .poll(async () => (await readProjects(page))[0]?.buildBlueprint?.tasks[0]?.status)
      .toBe("completed");
  });

  test("switching projects keeps task progress isolated", async ({ page }) => {
    const secondProject = {
      ...linkedProject,
      id: "proj-2",
      title: "Second calibration project",
    };
    await seedProjects(page, [linkedProject, secondProject]);

    await page.goto("/projects/proj-1");
    await openRoadmapTask(page, "Build", "build", "build-task-bt-prepare-requirements");
    await page.getByRole("button", { name: "Start task" }).click();
    await expect
      .poll(async () => (await readProjects(page))[0]?.buildBlueprint?.tasks[0]?.status)
      .toBe("in-progress");

    await page.goto("/projects");
    await page
      .getByRole("link", { name: "Second calibration project", exact: true })
      .first()
      .click();
    await expect(
      page.getByRole("heading", { level: 1, name: "Second calibration project" }),
    ).toBeVisible();
    await openRoadmapTask(page, "Build", "build", "build-task-bt-prepare-requirements");
    await expect(page.getByRole("button", { name: "Start task" })).toBeVisible();
    await expect(
      page.locator('[data-task-workspace]').getByText("Not started").first(),
    ).toBeVisible();

    await page.goto("/projects/proj-1");
    await expect(
      page.getByRole("heading", { level: 1, name: linkedProject.title }),
    ).toBeVisible();
    await ensureStageExpanded(page, "Build");
    const firstProjects = await readProjects(page);
    expect(firstProjects.find((project) => project.id === "proj-1")?.buildBlueprint?.tasks[0]?.status).toBe(
      "in-progress",
    );
    expect(firstProjects.find((project) => project.id === "proj-2")?.buildBlueprint?.tasks[0]?.status).toBe(
      "ready",
    );
  });

  test("completed build task stays completed after refresh and guest reload", async ({ page }) => {
    await seedProjects(page, [linkedProject]);
    await page.goto("/projects/proj-1");
    await completeRoadmapBuildTask(
      page,
      "build-task-bt-prepare-requirements",
      "Understand the project requirements",
    );
    await page.reload();
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.locator('[data-task-workspace]')).toBeVisible();
    await page.getByRole("button", { name: "Back to Build phase" }).click();
    await ensureStageExpanded(page, "Build");
    await expect(
      page.locator('#roadmap-stage-build [data-task-id="build-task-bt-prepare-requirements"]'),
    ).toContainText("Completed");
    expect((await readProjects(page))[0].buildBlueprint!.tasks[0].status).toBe("completed");
  });
});
