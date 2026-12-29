import { test, expect } from "@playwright/test";
import { linkedProject, seedProjects } from "./helpers";

test.describe("FORGE Phase 13 accounts and guest mode", () => {
  test("enters as guest, keeps guest projects across reloads, and works when Supabase is unreachable", async ({
    page,
  }) => {
    // Guest mode must not depend on the account service.
    await page.route(/https:\/\/[^/]*\.supabase\.co\/.*/, (route) => route.abort());
    await seedProjects(page, [linkedProject]);

    await page.goto("/");
    await expect(page.getByRole("link", { name: "Continue as guest" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Sign in", exact: true })).toBeVisible();
    await expect(page.getByRole("link", { name: "Create account", exact: true })).toBeVisible();

    await page.getByRole("link", { name: "Continue as guest" }).first().click();
    await expect(page).toHaveURL(/\/dashboard/);

    const guestMenu = page.getByRole("button", { name: /Current mode: Guest/i });
    await expect(guestMenu).toBeVisible();
    await guestMenu.click();
    const guestMenuPanel = page.getByLabel("Guest account menu");
    await expect(guestMenuPanel.getByText("Guest mode", { exact: true })).toBeVisible();
    await expect(guestMenuPanel.getByText(/do not sync to other devices/i)).toBeVisible();
    await expect(page.getByRole("link", { name: "Create account" })).toHaveAttribute(
      "href",
      "/account?mode=signup",
    );
    await expect(guestMenuPanel.getByRole("link", { name: "Sign in" })).toHaveAttribute(
      "href",
      "/account?mode=signin",
    );

    await page.getByRole("link", { name: "Create account" }).click();
    await expect(page).toHaveURL(/\/account\?mode=signup/);
    await expect(page.getByRole("heading", { name: "Create account" })).toBeVisible();
    await expect(page.getByText("No account needed")).toBeVisible();
    await expect(
      page.getByText(/guest projects are saved in this browser only and do not sync/i),
    ).toBeVisible();

    await page.getByRole("link", { name: "Continue as guest" }).click();
    await expect(page).toHaveURL(/\/dashboard/);

    await page.goto("/projects");
    await expect(page.getByText("Guest mode", { exact: true }).first()).toBeVisible();
    await expect(page.getByRole("heading", { name: linkedProject.title })).toBeVisible();
    await page.reload();
    await expect(page.getByRole("heading", { name: linkedProject.title })).toBeVisible();
    await expect(page.getByRole("button", { name: /Current mode: Guest/i })).toBeVisible();
  });

  test("shows sign-in, reset, and guest entry points and keeps the account menu on phone width", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/account?mode=signin");
    await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
    await expect(page.getByLabel("Email")).toBeVisible();
    await expect(page.getByLabel("Password")).toBeVisible();
    await expect(page.getByRole("button", { name: /Forgot password\?/i })).toBeVisible();

    await page.getByRole("button", { name: /Forgot password\?/i }).click();
    await expect(page.getByRole("heading", { name: "Reset password" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Send reset link" })).toBeVisible();
    await page.getByRole("button", { name: "Back to sign in" }).click();
    await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();

    await page.getByRole("link", { name: "Continue as guest" }).click();
    await expect(page).toHaveURL(/\/dashboard/);
    await page.getByRole("button", { name: /Current mode: Guest/i }).click();
    await expect(page.getByRole("link", { name: "Create account" })).toBeVisible();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow).toBeLessThanOrEqual(1);
  });
});
