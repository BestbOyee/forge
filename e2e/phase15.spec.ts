import { test, expect, type Page } from "@playwright/test";
import { linkedProject, readProjects, seedProjects } from "./helpers";

async function ensureExpanded(page: Page, title: string) {
  const toggle = page.getByRole("button", {
    name: new RegExp(`^(Expand|Collapse) ${title} stage,`),
  });
  if ((await toggle.getAttribute("aria-expanded")) !== "true") {
    await toggle.click();
  }
  await expect(
    page.getByRole("button", { name: new RegExp(`^Collapse ${title} stage,`) }),
  ).toHaveAttribute("aria-expanded", "true");
}

test.describe("FORGE Phase 15 interactive task roadmap", () => {
  test("reopens a task, guards stage completion, completes it again, and keeps status after reload", async ({
    page,
  }) => {
    await seedProjects(page, [linkedProject]);
    await page.goto("/projects/proj-1");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await ensureExpanded(page, "Define");

    const definePanel = page.locator("#roadmap-stage-define");
    const taskCard = definePanel.locator('[data-task-id="define-objective"]');
    await expect(taskCard).toBeVisible();

    const checkedToggle = taskCard.getByRole("checkbox", {
      name: /Reopen task.*Write the project objective/i,
    });
    await expect(checkedToggle).toHaveAttribute("aria-checked", "true");
    await checkedToggle.click();

    await expect(taskCard.getByText("Reopened")).toBeVisible();
    await expect(definePanel.getByText(/Finish \d+ required task/)).toBeVisible();
    await expect(definePanel.getByRole("button", { name: "Complete stage" })).toBeDisabled();
    await expect(page.getByRole("status")).toHaveText(
      /Task reopened: Write the project objective/i,
    );

    await expect
      .poll(
        async () =>
          (await readProjects(page))[0]?.roadmapTasks?.records["define:define-objective"]?.status,
      )
      .toBe("reopened");

    await taskCard.getByRole("button", { name: /Write the project objective/i }).click();
    await expect(taskCard.getByText("Done when")).toBeVisible();
    await taskCard.getByRole("button", { name: "Mark task complete", exact: true }).click();
    await expect(page.getByRole("status")).toHaveText(
      /Task marked complete: Write the project objective/i,
    );
    await expect
      .poll(
        async () =>
          (await readProjects(page))[0]?.roadmapTasks?.records["define:define-objective"]?.status,
      )
      .toBe("completed");

    await ensureExpanded(page, "Define");
    await expect(
      definePanel.locator('[data-task-id="define-objective"]').getByText("Completion saved"),
    ).toBeVisible();

    await page.reload();
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await ensureExpanded(page, "Define");
    const reloadedCard = page.locator('#roadmap-stage-define [data-task-id="define-objective"]');
    await expect(reloadedCard.getByText("Completion saved")).toBeVisible();
    await expect(
      reloadedCard.getByRole("checkbox", { name: /Reopen task.*Write the project objective/i }),
    ).toHaveAttribute("aria-checked", "true");
  });

  test("keeps task cards usable on a phone viewport", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await seedProjects(page, [linkedProject]);
    await page.goto("/projects/proj-1");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await ensureExpanded(page, "Define");

    const card = page.locator('#roadmap-stage-define [data-task-id="define-objective"]');
    await expect(card).toBeVisible();
    const box = await card
      .getByRole("checkbox", { name: /Reopen task/i })
      .boundingBox();
    expect(box?.width ?? 0).toBeGreaterThanOrEqual(28);
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(28);

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow).toBeLessThanOrEqual(1);
  });
});
