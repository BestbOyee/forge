import { test, expect } from "@playwright/test";

test.describe("Starter ideas", () => {
  test("choosing a starter idea prefills the new project form boxes", async ({ page }) => {
    await page.goto("/explore");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await page.getByRole("link", { name: /Use this idea/ }).first().click();
    await expect(page).toHaveURL(/\/projects\/new\?/);

    const params = new URL(page.url()).searchParams;
    const name = params.get("name") ?? "";
    const idea = params.get("idea") ?? "";
    const discipline = params.get("discipline");
    const outcome = params.get("outcome") ?? "";
    const budget = params.get("budget") ?? "";
    const hours = params.get("hours") ?? "";
    const weeks = params.get("weeks") ?? "";
    const tools = params.get("tools") ?? "";
    const materials = params.get("materials") ?? "";
    const software = params.get("software") ?? "";
    const skills = params.get("skills") ?? "";
    for (const value of [name, idea, discipline, outcome, budget, hours, weeks, tools, materials, software, skills]) {
      expect(value).toBeTruthy();
    }

    // Step 1: idea, project name, discipline, outcome.
    await expect(page.getByLabel(/Project name/i)).toHaveValue(name);
    await expect(page.getByLabel(/Your engineering idea/i)).toHaveValue(idea);
    await expect(page.getByLabel(/Desired outcome/i)).toHaveValue(outcome);
    const checkedDiscipline = page.locator('input[type="radio"]:checked');
    await expect(checkedDiscipline).toHaveCount(1);

    // Step 2: mode, experience, budget, and time are already filled.
    await page.getByRole("button", { name: /^Continue$/ }).click();
    await expect(page.getByRole("radio", { name: /Individual project/i })).toBeChecked();
    await expect(page.getByLabel(/Available budget/i)).toHaveValue(budget);
    await expect(page.getByLabel(/Hours per week/i)).toHaveValue(hours);
    await expect(page.getByLabel(/Number of weeks/i)).toHaveValue(weeks);
    await expect(page.locator('input[type="radio"][name="experience"]:checked')).toHaveCount(1);

    // Step 3: tools, materials, software, and skills are already filled.
    await page.getByRole("button", { name: /^Continue$/ }).click();
    await expect(page.getByLabel(/Tools you can use/i)).toHaveValue(tools);
    await expect(page.getByLabel(/Materials you already have/i)).toHaveValue(materials);
    await expect(page.getByLabel(/Software or development environments/i)).toHaveValue(software);
    await expect(page.getByLabel(/Skills you already have/i)).toHaveValue(skills);
    await expect(page.getByRole("button", { name: /^Continue$/ })).toBeEnabled();

    // A preset already contains the idea details, so it skips clarification fields.
    await page.getByRole("button", { name: /^Continue$/ }).click();
    await expect(
      page.getByRole("heading", { level: 2, name: /Review your project brief/i }),
    ).toBeVisible();
    await expect(page.getByText("Step 4 of 4")).toBeVisible();
    await expect(page.getByRole("heading", { name: /Clarify your idea/i })).toHaveCount(0);
  });
});
