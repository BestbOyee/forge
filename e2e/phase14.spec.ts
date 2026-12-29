import { test, expect } from "@playwright/test";
import { linkedProject, seedProjects, STORAGE_KEY } from "./helpers";

const DEMO_PROJECTS_KEY = "forge.demo.projects.v1";
const DEMO_SESSION_KEY = "forge.demo.session.v1";
const DEMO_TITLE = "Obstacle-Aware Delivery Rover";

async function loginAsDemo(page: import("@playwright/test").Page) {
  await page.goto("/account?mode=demo");
  await expect(page.getByRole("heading", { name: "Demo account" })).toBeVisible();
  await page.getByLabel("Username").fill("DEMO");
  await page.getByLabel("Password").fill("DEMO");
  await page.getByRole("button", { name: "Enter demo workspace" }).click();
  await expect(page).toHaveURL(/\/projects\/demo-campus-rover/);
  await expect(page.getByRole("heading", { level: 1, name: DEMO_TITLE })).toBeVisible();
}

test.describe("FORGE Phase 14 public DEMO account", () => {
  test("logs in with DEMO / DEMO, labels the session, isolates data, and exits to guest", async ({
    page,
  }) => {
    await page.route(/https:\/\/[^/]*\.supabase\.co\/.*/, (route) => route.abort());
    await seedProjects(page, [linkedProject]);

    await page.goto("/account?mode=demo");
    await expect(page.getByRole("heading", { name: "Demo account" })).toBeVisible();
    await expect(page.getByRole("link", { name: /Continue as guest/i })).toHaveAttribute(
      "href",
      "/dashboard",
    );
    await expect(page.getByRole("button", { name: /Create account/i })).toBeVisible();
    await expect(page.getByText("Demo credentials")).toBeVisible();

    // Wrong credentials are rejected clearly.
    await page.getByLabel("Username").fill("DEMO");
    await page.getByLabel("Password").fill("WRONG");
    await page.getByRole("button", { name: "Enter demo workspace" }).click();
    await expect(page.getByRole("alert").filter({ hasText: /Demo username or password/ })).toContainText(
      "Demo username or password is incorrect",
    );
    await expect(page).toHaveURL(/\/account\?mode=demo/);

    await page.getByLabel("Password").fill("DEMO");
    await page.getByRole("button", { name: "Enter demo workspace" }).click();
    await expect(page).toHaveURL(/\/projects\/demo-campus-rover/);
    await expect(page.getByRole("heading", { level: 1, name: DEMO_TITLE })).toBeVisible();

    // The session is visibly labelled DEMO and has the demo controls.
    await expect(page.getByRole("region", { name: "DEMO session" })).toBeVisible();
    await expect(page.getByRole("button", { name: /Exit Demo/i })).toBeVisible();
    await expect(page.getByRole("button", { name: /Reset demo/i })).toBeVisible();
    await expect(
      page.getByRole("button", { name: /Demo account menu\. Current session: DEMO/i }),
    ).toBeVisible();

    // The prepared project has visible progress and core workspace sections.
    await expect(page.getByText(/completed/i).first()).toBeVisible();
    await expect(page.getByRole("heading", { name: "Obstacle-Aware Delivery Rover" })).toBeVisible();

    // Demo storage is isolated from guest storage.
    const storage = await page.evaluate(
      ({ guestKey, demoKey, sessionKey }) => {
        const parse = (key: string) => {
          const raw = window.localStorage.getItem(key);
          return raw ? (JSON.parse(raw) as { id: string; title: string }[]) : [];
        };
        return {
          guest: parse(guestKey),
          demo: parse(demoKey),
          session: window.localStorage.getItem(sessionKey),
        };
      },
      { guestKey: STORAGE_KEY, demoKey: DEMO_PROJECTS_KEY, sessionKey: DEMO_SESSION_KEY },
    );
    expect(storage.guest.map((project) => project.id)).toEqual(["proj-1"]);
    expect(storage.demo.map((project) => project.id)).toEqual(["demo-campus-rover"]);
    expect(storage.demo[0].title).toBe(DEMO_TITLE);
    expect(storage.session).toBe("active");

    // The demo project list shows only the demo workspace project.
    await page.goto("/projects");
    await expect(page.getByRole("heading", { name: DEMO_TITLE })).toBeVisible();
    await expect(page.getByRole("heading", { name: linkedProject.title })).toHaveCount(0);

    await page.getByRole("button", { name: /Exit Demo/i }).click();
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole("link", { name: /Continue as guest/i })).toBeVisible();

    // Guest projects remain available after leaving the demo.
    await page.goto("/projects");
    await expect(page.getByRole("heading", { name: linkedProject.title })).toBeVisible();
    await expect(page.getByRole("heading", { name: DEMO_TITLE })).toHaveCount(0);
    expect(await page.evaluate((key) => window.localStorage.getItem(key), DEMO_SESSION_KEY)).toBeNull();
  });

  test("resets the demo environment to a consistent starting state", async ({ page }) => {
    await seedProjects(page, [linkedProject]);
    await loginAsDemo(page);

    await page.goto("/projects");
    await expect(page.getByRole("heading", { name: DEMO_TITLE })).toBeVisible();
    await page.getByRole("button", { name: `Delete ${DEMO_TITLE}` }).click();
    await page.getByRole("button", { name: "Delete project" }).click();
    await expect(page.getByRole("heading", { name: "No projects yet" })).toBeVisible();

    await page.getByRole("button", { name: /Reset demo/i }).click();
    await expect(page.getByRole("status")).toContainText("Demo workspace reset");
    await expect(page.getByRole("heading", { name: DEMO_TITLE })).toBeVisible();

    // Reset restores the same prepared project and leaves guest data untouched.
    const stored = await page.evaluate(
      ({ guestKey, demoKey }) => {
        const guest = window.localStorage.getItem(guestKey);
        const demo = window.localStorage.getItem(demoKey);
        return {
          guest: guest ? (JSON.parse(guest) as { id: string }[]) : [],
          demo: demo ? (JSON.parse(demo) as { id: string; title: string }[]) : [],
        };
      },
      { guestKey: STORAGE_KEY, demoKey: DEMO_PROJECTS_KEY },
    );
    expect(stored.demo.map((project) => project.id)).toEqual(["demo-campus-rover"]);
    expect(stored.demo[0].title).toBe(DEMO_TITLE);
    expect(stored.guest.map((project) => project.id)).toContain("proj-1");

    // The restored example is explorable and account settings remain hidden.
    await page.goto("/account");
    await expect(page.getByRole("heading", { name: "Demo workspace active" })).toBeVisible();
    await expect(page.getByText(/Account settings are hidden/i)).toBeVisible();
    await expect(page.getByRole("heading", { name: "Sign in" })).toHaveCount(0);
  });
});
