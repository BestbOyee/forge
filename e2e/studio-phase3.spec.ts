import { test, expect, type Page } from "@playwright/test";
import type { EngineeringProject } from "../types/project";
import { linkedProject, openRoadmapTask, readProjects, seedProjects } from "./helpers";

const DEMO_PROJECTS_KEY = "forge.demo.projects.v1";
const DEMO_SESSION_KEY = "forge.demo.session.v1";

async function openStudioTab(page: Page): Promise<void> {
  await page.getByRole("tab", { name: /^3D Studio/ }).click();
  await expect(page.getByRole("region", { name: "FORGE Studio 3D workspace" })).toBeVisible();
}

async function addPartFromLibrary(
  page: Page,
  options: { search: string; rowText: string; inspectName: RegExp },
): Promise<void> {
  const search = page.getByLabel("Search components");
  await search.fill(options.search);
  const row = page.locator('ul[aria-label="Catalog components"] li', {
    hasText: options.rowText,
  });
  await expect(row).toHaveCount(1);
  await row.getByRole("button", { name: options.inspectName }).click();
  const preview = page.getByRole("region", { name: /Component preview:/ });
  await expect(preview).toBeVisible();
  await preview.getByRole("button", { name: "Add to workspace" }).click();
}

async function expectSaved(page: Page): Promise<void> {
  await expect(page.getByTestId("studio-save-status")).toHaveText("Saved.");
}

function phase3Project(): EngineeringProject {
  // A small budget makes the two known-price power supplies exceed the limit.
  return {
    ...structuredClone(linkedProject),
    id: "proj-phase3-e2e",
    budget: 10,
    studioDesign: null,
    designRevisions: undefined,
    designChangeHistory: undefined,
    updatedAt: "2026-12-29T09:00:00.000Z",
  } as EngineeringProject;
}

test.describe("FORGE Studio Phase 3 integration", () => {
  test("keeps Studio, BOM, budget, Blueprint preview, revisions, and roadmap tasks synchronized", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const hydrationErrors: string[] = [];
    page.on("console", (message) => {
      if (message.type() === "error" && /hydrat/i.test(message.text())) {
        hydrationErrors.push(message.text());
      }
    });
    const project = phase3Project();
    await seedProjects(page, [project]);
    await page.goto(`/projects/${project.id}`);
    await openStudioTab(page);

    // Add one power supply, then duplicate it. The BOM must aggregate quantity 2.
    await addPartFromLibrary(page, {
      search: "5V 2A",
      rowText: "Adafruit 276",
      inspectName: /Inspect 5V 2A/,
    });
    await expectSaved(page);
    await page
      .getByRole("toolbar", { name: "Viewport tools" })
      .getByRole("button", { name: "Duplicate component" })
      .click();
    await expect(
      page
        .getByRole("region", { name: "FORGE Studio 3D workspace" })
        .getByText("2 COMPONENTS", { exact: true }),
    ).toBeVisible();
    await expectSaved(page);

    // The meaningful save shows a concise summary with a review link.
    const summary = page.getByTestId("studio-change-summary");
    await expect(summary).toBeVisible();
    await expect(summary).toContainText("Design updated");
    await expect(summary).toContainText("Added: 1 ×");
    await expect(summary.getByRole("button", { name: "Review affected systems" })).toBeVisible();

    // Stored project shares one design with derived blueprint, revisions, and tasks.
    await expect
      .poll(async () => {
        const stored = (await readProjects(page)).find((item) => item.id === project.id);
        return {
          components: stored?.studioDesign?.components.length ?? 0,
          blueprintComponents: stored?.blueprint?.components.length ?? 0,
          revisions: stored?.designRevisions?.length ?? 0,
        };
      })
      .toEqual({ components: 2, blueprintComponents: 2, revisions: 2 });
    const storedBeforeBlueprint = (await readProjects(page)).find((item) => item.id === project.id)!;
    expect(storedBeforeBlueprint.budget).toBe(10);
    expect(storedBeforeBlueprint.blueprint?.components.every((component) => component.catalogComponentId === "adafruit-5v-2a-power-supply")).toBe(true);
    const supplyIds = storedBeforeBlueprint.studioDesign!.components.map((component) => component.id);
    const linkedTask = storedBeforeBlueprint.buildBlueprint!.tasks.find((task) =>
      task.componentInstanceIds?.some((id) => supplyIds.includes(id)),
    );
    expect(linkedTask).toBeDefined();
    expect(new Set(storedBeforeBlueprint.buildBlueprint!.tasks.map((task) => task.id)).size).toBe(
      storedBeforeBlueprint.buildBlueprint!.tasks.length,
    );

    // View Blueprint flushes pending saves and displays the current design.
    await page.getByRole("button", { name: "View Blueprint" }).click();
    await expect(page).toHaveURL(/tab=blueprint/);
    await expect(page.getByRole("heading", { name: "Design overview" })).toBeVisible();

    const preview = page.getByTestId("blueprint-assembly-preview");
    await expect(preview).toBeVisible();
    await expect(preview.locator("canvas")).toBeVisible();
    await expect(page.getByRole("button", { name: "Reset view" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Edit in 3D Studio" })).toBeVisible();

    const bomPanel = page.getByTestId("blueprint-bom-panel");
    const bomRow = bomPanel.locator("tbody tr", { hasText: "5V 2A" }).first();
    await expect(bomRow).toContainText("5V 2A");
    await expect(bomRow.locator("td").nth(1)).toHaveText("2");
    await expect(bomRow.locator("td").nth(2)).toHaveText("$7.95");
    await expect(bomRow.locator("td").nth(3)).toHaveText("$15.9");
    await expect(bomPanel.getByText("$10", { exact: true }).first()).toBeVisible();
    await expect(
      page.getByRole("alert").filter({ hasText: "Assembly exceeds the project budget" }).first(),
    ).toContainText("exceeds the project budget by $5.90");
    await expect(
      page.getByRole("heading", { name: "Engineering specifications" }),
    ).toBeVisible();

    // The budget warning does not remove parts or mutate the project limit.
    const afterBlueprintStorage = (await readProjects(page)).find((item) => item.id === project.id)!;
    expect(afterBlueprintStorage.budget).toBe(10);
    expect(afterBlueprintStorage.studioDesign?.components).toHaveLength(2);
    expect(afterBlueprintStorage.blueprint?.components).toHaveLength(2);
    expect(new Set(afterBlueprintStorage.blueprint?.components.map((component) => component.id)).size).toBe(2);

    // Revision history compares version 1 (one supply) with version 2 (two).
    const revisionsCard = page.locator("#blueprint-revisions");
    await expect(revisionsCard).toContainText("Version 1");
    await expect(revisionsCard).toContainText("Version 2");
    await expect(revisionsCard).toContainText("Compare revisions");
    await expect(revisionsCard).toContainText("Quantity changes");
    await expect(revisionsCard).toContainText("1 → 2 (+1)");
    await expect(revisionsCard).toContainText("$7.95 → $15.9");
    await expect(revisionsCard).toContainText("+$7.95");

    // Reload keeps the synchronized design and blueprint visible with no stale data.
    await page.reload();
    await expect(page.getByRole("heading", { name: "Design overview" })).toBeVisible();
    await expect(page.getByTestId("blueprint-bom-panel").locator("tbody tr", { hasText: "5V 2A" }).first().locator("td").nth(1)).toHaveText("2");
    await expect(page.getByTestId("blueprint-bom-panel").getByText("$15.9", { exact: true }).first()).toBeVisible();
    await expect(page.getByTestId("blueprint-assembly-preview")).toBeVisible();

    // A generated build task lists its component and opens Studio highlighting it.
    await page.getByRole("tab", { name: /^Roadmap/i }).click();
    await expect(page.getByRole("heading", { name: "Engineering roadmap" })).toBeVisible();
    await openRoadmapTask(page, "Build", "build", `build-task-${linkedTask!.id}`);
    const taskWorkspace = page.locator(`[data-task-workspace="build-task-${linkedTask!.id}"]`);
    await expect(taskWorkspace.getByText("Components in this task")).toBeVisible();
    await expect(taskWorkspace).toContainText("5V 2A");
    await taskWorkspace.getByRole("button", { name: "Open assembly in Studio" }).click();
    await expect(page.getByRole("region", { name: "FORGE Studio 3D workspace" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "SELECTED COMPONENT" })).toBeVisible();
    await expect(page.getByText("5V 2A (2000mA) switching power supply (Adafruit 276)").first()).toBeVisible();
    expect(hydrationErrors).toEqual([]);
  });

  test("persists a synchronized design for the demo account across a browser reload", async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await page.route(/https:\/\/[^/]*\.supabase\.co\/.*/, (route) => route.abort());
    await page.goto("/account?mode=demo");
    await expect(page.getByRole("heading", { name: "Demo account" })).toBeVisible();
    await page.getByLabel("Username").fill("DEMO");
    await page.getByLabel("Password").fill("DEMO");
    await page.getByRole("button", { name: "Enter demo workspace" }).click();
    await expect(page).toHaveURL(/\/projects\/demo-campus-rover/);

    await openStudioTab(page);
    await addPartFromLibrary(page, {
      search: "LiPo",
      rowText: "2000",
      inspectName: /Inspect Lithium-ion/i,
    });
    await expectSaved(page);
    await expect
      .poll(async () =>
        page.evaluate((key) => {
          const raw = window.localStorage.getItem(key);
          const projects = raw ? (JSON.parse(raw) as EngineeringProject[]) : [];
          const demo = projects.find((item) => item.id === "demo-campus-rover");
          return {
            session: window.localStorage.getItem("forge.demo.session.v1"),
            studioComponents: demo?.studioDesign?.components.length ?? 0,
            revisions: demo?.designRevisions?.length ?? 0,
            blueprintMatchesStudio: demo?.blueprint?.components.some(
              (component) => component.catalogComponentId === "lipo-3v7-2000mah",
            ) ?? false,
          };
        }, DEMO_PROJECTS_KEY),
      )
      .toMatchObject({
        session: "active",
        studioComponents: 1,
        blueprintMatchesStudio: true,
      });
    const demoState = await page.evaluate((key) => {
      const raw = window.localStorage.getItem(key);
      const projects = raw ? (JSON.parse(raw) as EngineeringProject[]) : [];
      return projects.find((item) => item.id === "demo-campus-rover");
    }, DEMO_PROJECTS_KEY);
    expect(demoState?.designRevisions?.length ?? 0).toBeGreaterThanOrEqual(1);
    expect(await page.evaluate((key) => window.localStorage.getItem(key), DEMO_SESSION_KEY)).toBe(
      "active",
    );

    await page.reload();
    await expect(page.getByRole("region", { name: "FORGE Studio 3D workspace" })).toBeVisible();
    await expectSaved(page);
    await expect(page.getByTestId("studio-header-design-summary")).toContainText("1 placed");
    // Guest storage is not polluted by the demo design.
    const guestStorage = await page.evaluate(() => window.localStorage.getItem("forge.projects.v1"));
    expect(guestStorage).toBeNull();
  });
});
