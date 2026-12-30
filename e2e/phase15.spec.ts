import { test, expect } from "@playwright/test";
import {
  ensureStageExpanded,
  linkedProject,
  openRoadmapTask,
  readProjects,
  seedProjects,
} from "./helpers";

test.describe("FORGE Phase 15 interactive task roadmap", () => {
  test("reopens a validated task, completes it again, and keeps the task workspace after reload", async ({
    page,
  }) => {
    await seedProjects(page, [linkedProject]);
    await page.goto("/projects/proj-1");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

    await openRoadmapTask(page, "Define", "define", "define-objective");
    const workspace = page.locator('[data-task-workspace="define-objective"]');
    await expect(
      page.getByRole("heading", {
        level: 2,
        name: "Write the project objective and desired outcome",
      }),
    ).toBeVisible();
    await expect(workspace.getByText("Completed").first()).toBeVisible();
    await expect(workspace.getByText("Validation criteria")).toBeVisible();

    await workspace.getByRole("button", { name: /Reopen task/ }).click();
    await expect
      .poll(
        async () =>
          (await readProjects(page))[0]?.roadmapTasks?.records["define:define-objective"]?.status,
      )
      .toBe("reopened");
    await expect(workspace.getByText("Ready to complete").first()).toBeVisible();
    const completeButton = workspace.getByRole("button", { name: "Complete task" });
    await expect(completeButton).toBeEnabled();
    await completeButton.click();

    await expect(workspace.getByText("Task completed.").first()).toBeVisible();
    await expect
      .poll(
        async () =>
          (await readProjects(page))[0]?.roadmapTasks?.records["define:define-objective"]?.status,
      )
      .toBe("completed");
    await expect(
      workspace.getByRole("button", { name: /Continue to next task|Continue to next phase/ }),
    ).toBeVisible();

    await page.reload();
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(workspace).toBeVisible();
    await expect(workspace.getByRole("button", { name: /Reopen task/ })).toBeVisible();

    await workspace.getByRole("button", { name: "Return to roadmap" }).click();
    await expect(page.getByRole("heading", { name: "Engineering roadmap" })).toBeVisible();
  });

  test("opens a blocked task, explains why, and routes to the resolution", async ({ page }) => {
    await seedProjects(page, [linkedProject]);
    await page.goto("/projects/proj-1");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

    await ensureStageExpanded(page, "Test");
    const simulateRow = page.locator('#roadmap-stage-test [data-task-id="test-measurement"]');
    await expect(simulateRow).toContainText("Blocked");

    await openRoadmapTask(page, "Test", "test", "test-measurement");
    await expect(
      page.getByRole("heading", { level: 2, name: "Record a physical measurement" }),
    ).toBeVisible();
    await expect(page.getByText("Complete Build before completing this task.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Complete task" })).toBeDisabled();

    await page.getByRole("button", { name: "Open Build" }).click();
    await expect(
      page.getByRole("heading", {
        level: 2,
        name: "Gather the required components, tools, and materials",
      }),
    ).toBeVisible();
    await expect(page.getByText(/Missing required resources/i)).toBeVisible();
    await page.getByRole("button", { name: "Open Project Settings" }).click();
    await expect(page.getByLabel("Project title")).toBeVisible();
  });

  test("completes a build task on a phone viewport with the sticky completion area", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await seedProjects(page, [linkedProject]);
    await page.goto("/projects/proj-1");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

    await openRoadmapTask(page, "Build", "build", "build-task-bt-prepare-requirements");
    await page.getByRole("button", { name: "Start task" }).click();
    const completion = page.getByRole("region", { name: "Task completion" });
    await expect(completion).toBeVisible();
    await expect(completion.getByText(/Required steps: 0 of \d+ completed/)).toBeVisible();
    await expect(completion.getByText("Outstanding")).toBeVisible();
    await expect(completion.getByRole("button", { name: "Complete task" })).toBeDisabled();

    const firstSubtask = page.getByRole("checkbox", { name: /Mark subtask complete:/ }).first();
    const box = await firstSubtask.boundingBox();
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(36);

    const pending = page.getByRole("checkbox", { name: /Mark subtask complete:/ });
    const total = await pending.count();
    for (let remaining = total - 1; remaining >= 0; remaining -= 1) {
      await pending.first().click();
      await expect(pending).toHaveCount(remaining);
    }
    await expect(completion.getByText("Ready to complete").first()).toBeVisible();
    await expect(completion.getByRole("button", { name: "Complete task" })).toBeEnabled();
    await completion.getByRole("button", { name: "Complete task" }).click();
    await expect(completion.getByText("Task completed.").first()).toBeVisible();

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow).toBeLessThanOrEqual(1);
  });
});
