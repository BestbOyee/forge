import { test, expect } from "@playwright/test";
import {
  approveMotorReplacement,
  ensureStageExpanded,
  linkedProject,
  openRoadmapTask,
  seedProjects,
} from "./helpers";

test.describe("FORGE Phase 10 visual roadmap and project blueprint", () => {
  test("opens phases and tasks, preserves state, and shows one complete blueprint", async ({
    page,
  }) => {
    await seedProjects(page, [linkedProject]);
    await page.goto("/projects/proj-1");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.getByRole("tab", { name: /^Roadmap/ })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await expect(page.getByRole("heading", { name: "Engineering roadmap" })).toBeVisible();
    await expect(
      page.getByRole("button", { name: /(Expand|Collapse) .* stage,/ }),
    ).toHaveCount(7);

    await ensureStageExpanded(page, "Build");
    const buildPanel = page.locator("#roadmap-stage-build");
    await expect(
      buildPanel.locator('[data-task-id="build-task-bt-prepare-requirements"]'),
    ).toContainText("Understand the project requirements");
    await expect(
      buildPanel.locator('[data-task-id="build-task-bt-prepare-requirements"]'),
    ).toContainText("Next task");
    await expect(buildPanel.locator('[data-task-id="build-resources"]')).toContainText(
      "Blocked",
    );
    await expect(buildPanel.getByText(/required resources still missing/i)).toBeVisible();
    await expect(page.getByRole("tab", { name: /^Roadmap/ })).toHaveAttribute(
      "aria-selected",
      "true",
    );

    await openRoadmapTask(page, "Build", "build", "build-task-bt-prepare-requirements");
    await expect(
      page.getByRole("heading", { level: 2, name: "Understand the project requirements" }),
    ).toBeVisible();
    await expect(page.getByText("What to do")).toBeVisible();
    await expect(page.getByRole("tab", { name: /Materials & Tools/ })).toBeVisible();
    await page.getByRole("button", { name: "Back to Build phase" }).click();
    await expect(buildPanel).toBeVisible();

    await page.getByRole("tab", { name: /^Blueprint/ }).click();
    await expect(page.getByRole("heading", { name: "Project blueprint" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Components & materials" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Budget & estimated costs" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Tools & equipment" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Constraints & safety" })).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "System architecture & relationships" }),
    ).toBeVisible();
    await expect(
      page.getByText("HC-SR04 ultrasonic distance sensor module (5 V)").first(),
    ).toBeVisible();
    await expect(page.getByText("Multimeter").first()).toBeVisible();
    await expect(page.getByText("Electrical tape").first()).toBeVisible();
    await expect(
      page.getByText("Use only a low-voltage supply and keep liquids away from the circuit."),
    ).toBeVisible();
    await expect(page.getByRole("img", { name: /System architecture diagram for/ })).toBeVisible();

    await page.getByRole("tab", { name: /^Roadmap/ }).click();
    await expect(page.getByRole("button", { name: /^Collapse Build stage,/ })).toHaveAttribute(
      "aria-expanded",
      "true",
    );
    await expect(
      page.locator('#roadmap-stage-build [data-task-id="build-task-bt-prepare-requirements"]'),
    ).toContainText("Understand the project requirements");
  });

  test("updating a component refreshes the blueprint and roadmap data", async ({ page }) => {
    await seedProjects(page, [linkedProject]);
    await page.goto("/projects/proj-1");
    await approveMotorReplacement(page);

    await page.getByRole("tab", { name: /^Blueprint/ }).click();
    await expect(page.getByText(/100:1 Gear Ratio/).first()).toBeVisible();

    await page.getByRole("tab", { name: /^Roadmap/ }).click();
    await openRoadmapTask(page, "Design", "design", "design-parts");
    await expect(
      page.getByRole("heading", {
        level: 2,
        name: "Confirm the architecture and selected components",
      }),
    ).toBeVisible();
    await expect(page.getByText(/100:1 Gear Ratio/).first()).toBeVisible();
  });

  test("expanded roadmap phases, task workspace, and blueprint fit a mobile viewport", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await seedProjects(page, [linkedProject]);
    await page.goto("/projects/proj-1");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

    await ensureStageExpanded(page, "Build");
    await expect(
      page.locator('#roadmap-stage-build [data-task-id="build-task-bt-prepare-requirements"]'),
    ).toBeVisible();
    const roadmapOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(roadmapOverflow).toBeLessThanOrEqual(1);

    await openRoadmapTask(page, "Build", "build", "build-task-bt-prepare-requirements");
    const taskOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(taskOverflow).toBeLessThanOrEqual(1);

    await page.getByRole("tab", { name: /^Blueprint/ }).click();
    await expect(page.getByRole("heading", { name: "Project blueprint" })).toBeVisible();
    const blueprintOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(blueprintOverflow).toBeLessThanOrEqual(1);
  });
});
