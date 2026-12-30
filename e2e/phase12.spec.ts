import { test, expect } from "@playwright/test";
import {
  completeRoadmapBuildTask,
  ensureStageExpanded,
  linkedProject,
  openRoadmapTask,
  readProjects,
  seedProjects,
} from "./helpers";

test.describe("FORGE Phase 12 action-driven roadmap", () => {
  test("completes a build task and records a measurement from roadmap tasks", async ({
    page,
  }) => {
    await seedProjects(page, [linkedProject]);
    await page.goto("/projects/proj-1");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Engineering roadmap" })).toBeVisible();
    await expect(page.getByRole("tab", { name: /^Roadmap/ })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await expect(page.getByText("Open full stage tools")).toHaveCount(0);

    await completeRoadmapBuildTask(
      page,
      "build-task-bt-prepare-requirements",
      "Understand the project requirements",
    );

    const afterTask = (await readProjects(page))[0];
    expect(afterTask.buildBlueprint!.tasks[0].status).toBe("completed");
    expect(afterTask.taskHistory?.some((entry) => entry.taskId === "bt-prepare-requirements")).toBe(
      true,
    );
    await expect(
      page.getByRole("button", { name: /Continue to next task|Continue to next phase/ }),
    ).toBeVisible();

    await page.getByRole("button", { name: "Return to roadmap" }).click();
    await ensureStageExpanded(page, "Test");
    const testPanel = page.locator("#roadmap-stage-test");
    await expect(testPanel.getByText("Record a physical measurement")).toBeVisible();

    await openRoadmapTask(page, "Test", "test", "test-measurement");
    await expect(page.getByRole("tab", { name: /Measurements/ })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await page.getByLabel("Measurement name").fill("Supply voltage");
    await page.getByRole("spinbutton", { name: "Value" }).fill("5");
    await page.getByRole("button", { name: "Save measurement" }).click();
    await expect(page.getByText("Recorded Supply voltage: 5 V.").first()).toBeVisible();

    const updated = (await readProjects(page))[0];
    expect(updated.buildWorkspace?.measurements).toHaveLength(1);
    expect(updated.buildWorkspace?.measurements?.[0].name).toBe("Supply voltage");
    expect(updated.blueprint?.components.length).toBe(linkedProject.blueprint!.components.length);
    expect(updated.buildBlueprint?.tasks.some((task) => task.status === "completed")).toBe(true);
  });
});
