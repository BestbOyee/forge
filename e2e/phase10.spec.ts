import { test, expect } from "@playwright/test";
import { approveMotorReplacement, linkedProject, seedProjects } from "./helpers";

test.describe("FORGE Phase 10 visual roadmap and project blueprint", () => {
  test("expands stages inline, preserves expansion state, and shows one complete blueprint", async ({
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

    const buildButton = page.getByRole("button", { name: /^(Expand|Collapse) Build stage,/ });
    if ((await buildButton.getAttribute("aria-expanded")) !== "true") {
      await buildButton.click();
    }
    await expect(page.getByRole("button", { name: /^Collapse Build stage,/ })).toHaveAttribute(
      "aria-expanded",
      "true",
    );
    await expect(page.getByText("Do it here").first()).toBeVisible();
    await expect(page.getByText("Understand the project requirements").first()).toBeVisible();
    await expect(page.getByRole("tab", { name: /Materials & Tools/ })).toBeVisible();
    await expect(page.getByRole("tab", { name: /^Roadmap/ })).toHaveAttribute(
      "aria-selected",
      "true",
    );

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
    await expect(page.getByText("Do it here").first()).toBeVisible();
  });

  test("updating a component refreshes the blueprint and roadmap data", async ({ page }) => {
    await seedProjects(page, [linkedProject]);
    await page.goto("/projects/proj-1");
    await approveMotorReplacement(page);

    await page.getByRole("tab", { name: /^Blueprint/ }).click();
    await expect(page.getByText(/100:1 Gear Ratio/).first()).toBeVisible();

    await page.getByRole("tab", { name: /^Roadmap/ }).click();
    const designButton = page.getByRole("button", { name: /^(Expand|Collapse) Design stage,/ });
    if ((await designButton.getAttribute("aria-expanded")) !== "true") {
      await designButton.click();
    }
    await page
      .getByRole("group", { name: "Stage work tools" })
      .getByRole("button", { name: "Components" })
      .click();
    await expect(page.getByText(/100:1 Gear Ratio/).first()).toBeVisible();
  });

  test("expanded roadmap stages and the blueprint fit a mobile viewport", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await seedProjects(page, [linkedProject]);
    await page.goto("/projects/proj-1");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

    const buildButton = page.getByRole("button", { name: /^(Expand|Collapse) Build stage,/ });
    if ((await buildButton.getAttribute("aria-expanded")) !== "true") {
      await buildButton.click();
    }
    await expect(page.getByText("Do it here").first()).toBeVisible();
    const roadmapOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(roadmapOverflow).toBeLessThanOrEqual(1);

    await page.getByRole("tab", { name: /^Blueprint/ }).click();
    await expect(page.getByRole("heading", { name: "Project blueprint" })).toBeVisible();
    const blueprintOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(blueprintOverflow).toBeLessThanOrEqual(1);
  });
});
