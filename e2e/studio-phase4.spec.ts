import { test, expect, type Page } from "@playwright/test";
import type { EngineeringProject } from "../types/project";
import { linkedProject, readProjects, seedProjects } from "./helpers";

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
  await preview.getByRole("button", { name: "Close component preview" }).click();
  await expect(preview).toHaveCount(0);
  await expect(page.getByTestId("studio-save-status")).toHaveText("Saved.");
}

async function storedProject(page: Page, id: string): Promise<EngineeringProject> {
  const project = (await readProjects(page)).find((item) => item.id === id);
  if (!project) throw new Error(`Project ${id} not found in localStorage`);
  return project;
}

function phase4Project(): EngineeringProject {
  // Weak 63:1 motor + heavy assembly on a steep incline triggers a real mechanical review finding.
  return {
    ...structuredClone(linkedProject),
    id: "proj-phase4-e2e",
    title: "Phase 4 rover",
    budget: 80,
    studioDesign: null,
    studioSimulationRuns: [],
    designRevisions: undefined,
    designChangeHistory: undefined,
    updatedAt: "2026-12-30T09:00:00.000Z",
  } as EngineeringProject;
}

test.describe("FORGE Studio Phase 4 simulation integration", () => {
  test("runs deterministic simulation, saves history/roadmap/Blueprint links, marks changes outdated, compares reruns, and uses AI explanation safely", async ({
    page,
  }) => {
    test.setTimeout(180_000);
    const project = phase4Project();
    await seedProjects(page, [project]);

    const aiRequests: Array<{
      context?: { simulationType?: string; outputs?: Array<{ label: string }> };
    }> = [];
    await page.route("**/api/ai/studio-simulation", async (route) => {
      aiRequests.push(route.request().postDataJSON() as (typeof aiRequests)[number]);
      await route.fulfill({
        json: {
          explanation: {
            summary:
              "The rover cannot produce enough wheel force for this steep carpet incline at the configured mass.",
            calculatedResults: [
              {
                label: "Available tractive force",
                statement: "The deterministic engine reports the available wheel force from torque, wheel radius, and efficiency.",
              },
            ],
            engineeringAssumptions: ["The assembly mass override is user-provided."],
            suggestedImprovements: [
              {
                title: "Use the higher-torque catalog motor",
                rationale: "The proposed 100:1 motor was recalculated by the engine with the same configuration.",
                tradeoff: "Top speed decreases.",
              },
            ],
            requiresVerification: ["Verify motor mass, driver current, and wheel mounting."],
            limitations: ["This is a simplified educational model, not a physical test."],
          },
        },
      });
    });

    await page.goto(`/projects/${project.id}`);
    await openStudioTab(page);

    await addPartFromLibrary(page, {
      search: "3.7 V 2000",
      rowText: "Adafruit 2011",
      inspectName: /Inspect Lithium-ion polymer battery/,
    });
    await addPartFromLibrary(page, {
      search: "3702",
      rowText: "63:1 Gear Ratio",
      inspectName: /Inspect Pololu 20D Metal Gearmotor/,
    });
    await addPartFromLibrary(page, {
      search: "3690",
      rowText: "Multi-Hub Wheel",
      inspectName: /Inspect Pololu Multi-Hub Wheel/,
    });
    await addPartFromLibrary(page, {
      search: "3690",
      rowText: "Multi-Hub Wheel",
      inspectName: /Inspect Pololu Multi-Hub Wheel/,
    });
    await addPartFromLibrary(page, {
      search: "Uno",
      rowText: "Arduino Uno",
      inspectName: /Inspect Arduino Uno/,
    });

    await expect
      .poll(async () => (await storedProject(page, project.id)).studioDesign?.components.length ?? 0)
      .toBe(5);
    const afterAssembly = await storedProject(page, project.id);
    expect(afterAssembly.studioDesign?.components).toHaveLength(5);
    const assemblyRevision = afterAssembly.studioDesign?.revision ?? 1;
    const assemblyFingerprint = JSON.stringify(afterAssembly.studioDesign?.components ?? []);

    // Simulation opens inside Studio; unavailable mechanical initially explains missing mass.
    await page.getByTestId("studio-simulate-button").click();
    await expect(page.getByTestId("studio-simulation-environment")).toBeVisible();
    const mechanicalCard = page.getByTestId("simulation-type-mechanical");
    await expect(mechanicalCard).toContainText("Needs input");
    await expect(mechanicalCard).toContainText(/mass/i);
    await expect(page.getByTestId("simulation-type-electrical")).toContainText("Available");
    await mechanicalCard.click();

    // Enter a clearly user-provided mass override and choose the steep incline scenario.
    await page.getByTestId("mechanical-mass-override-g").fill("1500");
    await page.getByRole("button", { name: /Steep incline/ }).click();
    await expect(page.getByText("Scenario: Steep incline").first()).toBeVisible();
    await page.getByTestId("simulation-run").click();
    await expect(page.getByTestId("simulation-result-details")).toBeVisible();
    await expect(page.getByTestId("simulation-status")).toHaveText("Completed (unsaved)");
    await expect(page.getByTestId("simulation-key-outputs")).toContainText("Available tractive force");
    await expect(page.getByTestId("simulation-warnings")).toContainText("Available tractive force");
    await expect(page.getByTestId("simulation-viewport")).toBeVisible();

    // The scenario changed simulation inputs only, not the authoritative project design.
    const afterScenarioRun = await storedProject(page, project.id);
    expect(afterScenarioRun.studioDesign?.revision).toBe(assemblyRevision);
    expect(JSON.stringify(afterScenarioRun.studioDesign?.components ?? [])).toBe(assemblyFingerprint);
    expect(afterScenarioRun.studioSimulationRuns ?? []).toHaveLength(0);
    await page.getByTestId("simulation-save").click();
    await expect(page.getByTestId("simulation-save")).toHaveText("Result saved");
    await expect(page.getByTestId("simulation-status")).toHaveText("Saved");

    const afterFirstSave = await storedProject(page, project.id);
    expect(afterFirstSave.studioSimulationRuns).toHaveLength(1);
    const firstRun = afterFirstSave.studioSimulationRuns![0];
    expect(firstRun.designRevision).toBe(assemblyRevision);
    expect(firstRun.id).toMatch(/^sim-/);
    expect(firstRun.warnings.length).toBeGreaterThan(0);
    const mechanicalTasks = afterFirstSave.buildBlueprint!.tasks.filter(
      (task) => task.id === "bt-studio-sim-mechanical-review",
    );
    expect(mechanicalTasks).toHaveLength(1);
    expect(mechanicalTasks[0].simulationReviewType).toBe("mechanical");
    expect(mechanicalTasks[0].simulationRunId).toBe(firstRun.id);
    expect(mechanicalTasks[0].description).toContain(project.title);

    // AI explanation uses the deterministic result context and displays separated categories.
    await page.getByTestId("simulation-explain-ai").click();
    await expect(
      page.getByText(
        "The rover cannot produce enough wheel force for this steep carpet incline at the configured mass.",
      ),
    ).toBeVisible();
    await expect(page.getByText("Calculated results (from engine)")).toBeVisible();
    await expect(page.getByText("Information requiring verification")).toBeVisible();
    expect(aiRequests).toHaveLength(1);
    expect(aiRequests[0]?.context?.simulationType).toBe("mechanical");
    expect(
      aiRequests[0]?.context?.outputs?.some((item) => item.label === "Available tractive force"),
    ).toBe(true);

    // Blueprint shows the compact current summary linked to the saved run.
    await page.getByRole("button", { name: "View Blueprint" }).click();
    await expect(page).toHaveURL(/tab=blueprint/);
    const blueprintSimulationCard = page.locator("#blueprint-simulations");
    await expect(blueprintSimulationCard).toBeVisible();
    const summaryRow = page.getByTestId("blueprint-simulation-mechanical");
    await expect(summaryRow).toContainText("Mechanical performance");
    await expect(summaryRow).toContainText(`Rev ${assemblyRevision} tested`);
    await expect(summaryRow).toContainText("Current");
    await expect(summaryRow).toContainText("Steep incline");
    await expect(summaryRow).toContainText("Available tractive force");
    await expect(summaryRow).not.toContainText("Outdated");
    await summaryRow.getByRole("button", { name: "Open simulation results" }).click();
    await expect(page).toHaveURL(/tab=studio/);
    await expect(page.getByTestId("studio-simulation-environment")).toBeVisible();
    await expect(page.getByTestId("simulation-status")).toHaveText("Saved");
    await expect(page.getByTestId("simulation-outdated")).toHaveCount(0);
    await expect(page.getByTestId("simulation-viewport")).toBeVisible();

    // Return to assembly without losing design state, then change the design.
    await page.getByTestId("simulation-return").click();
    await expect(page.getByTestId("studio-simulate-button")).toBeVisible();
    await addPartFromLibrary(page, {
      search: "HC-SR04",
      rowText: "HC-SR04",
      inspectName: /Inspect HC-SR04/,
    });
    const afterChange = await storedProject(page, project.id);
    const changedRevision = afterChange.studioDesign?.revision ?? 1;
    expect(changedRevision).toBeGreaterThan(assemblyRevision);
    expect(afterChange.studioDesign?.components).toHaveLength(6);

    // Blueprint must never show the old result as current after the design change.
    await page.getByRole("button", { name: "View Blueprint" }).click();
    const outdatedBlueprintRow = page.getByTestId("blueprint-simulation-mechanical");
    await expect(outdatedBlueprintRow).toContainText("Outdated");
    await expect(outdatedBlueprintRow).toContainText("Design changed since this simulation.");
    await expect(outdatedBlueprintRow).not.toContainText("Current");
    await expect(outdatedBlueprintRow).toHaveAttribute("data-simulation-outdated", "true");

    // Open the saved results again: outdated banner appears and rerun creates a new linked run.
    await outdatedBlueprintRow.getByRole("button", { name: "Open simulation results" }).click();
    await expect(page.getByTestId("studio-simulation-environment")).toBeVisible();
    await expect(page.getByTestId("simulation-revision")).toHaveText(`Design rev ${changedRevision}`);
    const outdatedBanner = page.getByTestId("simulation-outdated");
    await expect(outdatedBanner).toBeVisible();
    await expect(outdatedBanner).toContainText("Design changed since this simulation.");
    await expect(outdatedBanner).toContainText(`revision ${assemblyRevision}`);
    await page.getByRole("button", { name: "Run again on current design" }).click();
    await expect(page.getByTestId("simulation-result-details")).toBeVisible();
    await expect(page.getByTestId("simulation-outdated")).toHaveCount(0);
    await expect(page.getByTestId("simulation-revision")).toHaveText(`Design rev ${changedRevision}`);
    await expect(page.getByTestId("simulation-status")).toHaveText("Completed (unsaved)");
    await page.getByTestId("simulation-save").click();
    await expect(page.getByTestId("simulation-save")).toHaveText("Result saved");

    const afterSecondSave = await storedProject(page, project.id);
    expect(afterSecondSave.studioSimulationRuns).toHaveLength(2);
    expect(afterSecondSave.studioSimulationRuns![0].designRevision).toBe(assemblyRevision);
    expect(afterSecondSave.studioSimulationRuns![1].designRevision).toBe(changedRevision);
    expect(new Set(afterSecondSave.studioSimulationRuns!.map((run) => run.id)).size).toBe(2);
    const updatedMechanicalTasks = afterSecondSave.buildBlueprint!.tasks.filter(
      (task) => task.id === "bt-studio-sim-mechanical-review",
    );
    expect(updatedMechanicalTasks).toHaveLength(1);
    expect(updatedMechanicalTasks[0].simulationRunId).toBe(
      afterSecondSave.studioSimulationRuns![1].id,
    );
    expect(updatedMechanicalTasks[0].simulationReviewRevision).toBe(changedRevision);

    // History and comparison show what changed and distinguish design change from config change.
    await page.getByTestId("simulation-history-tab").click();
    await expect(page.getByTestId("simulation-history")).toBeVisible();
    await expect(page.getByTestId("simulation-history")).toContainText(`Revision ${assemblyRevision}`);
    await expect(page.getByTestId("simulation-history")).toContainText(`Revision ${changedRevision}`);
    await expect(page.getByTestId("simulation-history")).toContainText("Outdated");
    const compare = page.getByTestId("simulation-compare");
    await expect(compare).toBeVisible();
    await expect(compare).toContainText(
      "The simulation configuration is the same, so output changes reflect the design change",
    );
    await expect(compare).not.toContainText("Configuration differences");

    // A separate scenario test still does not modify the design or overwrite history.
    await page.getByRole("button", { name: "Results", exact: true }).click();
    await page.getByRole("button", { name: /Flat surface/ }).click();
    await page.getByTestId("simulation-run").click();
    await expect(page.getByTestId("simulation-result-details")).toBeVisible();
    const afterFlatRun = await storedProject(page, project.id);
    expect(afterFlatRun.studioSimulationRuns).toHaveLength(2);
    expect(afterFlatRun.studioDesign?.revision).toBe(changedRevision);
    expect(JSON.stringify(afterFlatRun.studioDesign?.components ?? [])).toBe(
      JSON.stringify(afterChange.studioDesign?.components ?? []),
    );

    // Blueprint again shows the latest saved run as current.
    await page.getByTestId("simulation-return").click();
    await page.getByRole("button", { name: "View Blueprint" }).click();
    const finalBlueprintRow = page.getByTestId("blueprint-simulation-mechanical");
    await expect(finalBlueprintRow).toContainText(`Rev ${changedRevision} tested`);
    await expect(finalBlueprintRow).toContainText("Current");
    await expect(finalBlueprintRow).not.toContainText("Outdated");

    // Roadmap surfaces a specific simulation review task; no duplicates were created.
    await page.getByRole("tab", { name: /^Roadmap/i }).click();
    await expect(page.getByRole("heading", { name: "Engineering roadmap" })).toBeVisible();
    await page.getByRole("button", { name: /^Expand Build stage,/ }).click();
    await expect(page.locator("#roadmap-stage-build")).toContainText(
      "Review mechanical performance",
    );
    const simulationTaskRow = page.locator(
      '#roadmap-stage-build [data-task-id="build-task-bt-studio-sim-mechanical-review"]',
    );
    await expect(simulationTaskRow).toHaveCount(1);
    await simulationTaskRow.locator("button").click();
    await expect(
      page.locator('[data-task-workspace="build-task-bt-studio-sim-mechanical-review"]'),
    ).toBeVisible();
    await expect(page.locator('[data-task-workspace="build-task-bt-studio-sim-mechanical-review"]')).toContainText(
      `design revision ${changedRevision}`,
    );
    const finalStored = await storedProject(page, project.id);
    expect(
      finalStored.buildBlueprint!.tasks.filter(
        (task) => task.id === "bt-studio-sim-mechanical-review",
      ),
    ).toHaveLength(1);
  });
});
