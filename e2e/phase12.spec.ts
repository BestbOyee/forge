import { test, expect } from "@playwright/test";
import { linkedProject, readProjects, seedProjects } from "./helpers";

async function ensureExpanded(page: import("@playwright/test").Page, title: string) {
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

test.describe("FORGE Phase 12 action-driven roadmap", () => {
  test("completes a build task and records a measurement without leaving the roadmap", async ({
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

    await ensureExpanded(page, "Build");
    const buildPanel = page.locator("#roadmap-stage-build");
    await expect(buildPanel.getByText("What to do")).toBeVisible();
    await expect(buildPanel.getByText("Finished when")).toHaveCount(0);
    await expect(buildPanel.getByText("Do it here")).toBeVisible();
    await expect(buildPanel.getByText("Project-specific build instructions")).toBeVisible();

    await buildPanel.getByRole("button", { name: "Start task" }).click();
    await buildPanel.getByLabel(/I completed this task and checked/i).check();
    await buildPanel.getByRole("button", { name: "Mark complete", exact: true }).click();
    await expect(buildPanel.getByText("Task marked complete.").first()).toBeVisible();

    const afterTask = (await readProjects(page))[0];
    expect(afterTask.buildBlueprint!.tasks.some((task) => task.status === "completed")).toBe(true);

    await ensureExpanded(page, "Test");
    const testPanel = page.locator("#roadmap-stage-test");
    await expect(testPanel.getByText("Record a measurement")).toBeVisible();
    await testPanel.getByLabel("Measurement name").fill("Supply voltage");
    await testPanel.getByRole("spinbutton", { name: "Value" }).fill("5");
    await testPanel.getByRole("button", { name: "Save measurement" }).click();
    await expect(testPanel.getByText("Recorded Supply voltage: 5 V.").first()).toBeVisible();

    const updated = (await readProjects(page))[0];
    expect(updated.buildWorkspace?.measurements).toHaveLength(1);
    expect(updated.buildWorkspace?.measurements?.[0].name).toBe("Supply voltage");
    expect(updated.blueprint?.components.length).toBe(linkedProject.blueprint!.components.length);
    expect(updated.buildBlueprint?.tasks.some((task) => task.status === "completed")).toBe(true);
  });
});
