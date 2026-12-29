import { test, expect } from "@playwright/test";
import analysisData from "./fixtures/analysis.json";
import blueprintData from "./fixtures/blueprint.json";
import clarificationData from "./fixtures/clarification.json";
import interpretationData from "./fixtures/interpretation.json";
import {
  STORAGE_KEY,
  approveMotorReplacement,
  componentCard,
  createProjectViaWizard,
  linkedProject,
  makeDraftProject,
  mockAiRoutes,
  openAdvancedTab,
  readProjects,
  seedProjects,
} from "./helpers";

test.describe("FORGE Phase 8 browser workflows", () => {
  test("TEST 1 — new project creation builds one connected project package and persists", async ({
    page,
  }) => {
    await mockAiRoutes(page);
    const projectId = await createProjectViaWizard(page, "E2E Distance Alert");

    const projects = await readProjects(page);
    expect(projects).toHaveLength(1);
    const saved = projects[0];
    expect(saved.id).toBe(projectId);
    expect(saved.title).toBe("E2E Distance Alert");
    expect(saved.blueprint?.components).toHaveLength(3);
    expect(saved.blueprint?.subsystems.length).toBeGreaterThan(0);
    expect(saved.buildBlueprint).toBeTruthy();
    expect(saved.buildBlueprint?.projectId).toBe(saved.id);
    expect(saved.buildBlueprint?.tasks.length).toBeGreaterThan(0);
    expect(saved.recommendedSimulationId).toBeTruthy();
    expect(saved.feasibility?.source).toBe("forge-deterministic-engine");
    expect(saved.compatibility?.source).toBe("forge-deterministic-engine");
    const taskIds = new Set(saved.buildBlueprint!.tasks.map((task) => task.id));
    for (const task of saved.buildBlueprint!.tasks) {
      for (const prerequisite of task.prerequisiteTaskIds) {
        expect(taskIds.has(prerequisite)).toBe(true);
      }
    }
    const componentIds = new Set(saved.blueprint!.components.map((component) => component.id));
    for (const task of saved.buildBlueprint!.tasks) {
      for (const componentId of task.requiredComponents) {
        expect(componentIds.has(componentId)).toBe(true);
      }
    }

    // The workspace presents the connected visual plan and survives reload.
    await expect(page.getByRole("heading", { level: 1, name: "E2E Distance Alert" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Engineering roadmap" })).toBeVisible();
    await page.reload();
    await expect(page.getByRole("heading", { level: 1, name: "E2E Distance Alert" })).toBeVisible();
    await page.getByRole("tab", { name: /^Roadmap/ }).click();
    await expect(page.getByRole("heading", { name: "Engineering roadmap" })).toBeVisible();
    await expect(
      page.getByRole("button", { name: /(Expand|Collapse) .* stage,/ }),
    ).toHaveCount(7);
    await page.getByRole("tab", { name: /^Blueprint/ }).click();
    await expect(page.getByRole("heading", { name: "Project blueprint" })).toBeVisible();
  });

  test("TEST 2 — project progression completes ready work, identifies the next task, and protects blocked tasks", async ({
    page,
  }) => {
    await seedProjects(page, [linkedProject]);
    await page.goto("/projects/proj-1");
    await page.getByRole("tab", { name: /^Current Stage/ }).click();
    await expect(page.getByRole("heading", { level: 2, name: "Build" })).toBeVisible();

    // A blocked task cannot be completed prematurely.
    await page.getByRole("button", { name: /Advanced engineering details/i }).click();
    const toolGroup = page.getByRole("group", { name: "Stage tools" });
    await toolGroup.getByRole("button", { name: /^Build Plan$/ }).click();
    await page
      .getByRole("button", { name: /Open task Inspect and organize components/ })
      .first()
      .click();
    await expect(page.getByText("Blocked by prerequisites", { exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Mark task complete" })).toHaveCount(0);

    // Start and complete the ready prerequisite task.
    await page.getByRole("button", { name: "Start task" }).first().click();
    await page.getByRole("button", { name: "Start task" }).last().click();
    await page.getByLabel(/I completed this task and checked/i).check();
    await page.getByRole("button", { name: "Mark complete", exact: true }).click();
    await expect(page.getByText("Task marked complete.").first()).toBeVisible();

    const saved = (await readProjects(page))[0];
    const tasks = saved.buildBlueprint!.tasks;
    expect(tasks[0].status).toBe("completed");
    expect(tasks.find((task) => task.id === "bt-prepare-inspect-components")?.status).toBe("ready");
    expect(tasks.find((task) => task.id === "bt-stage-1-comp-sensor")?.status).toBe("blocked");
    expect(saved.taskHistory?.some((entry) => entry.taskId === "bt-prepare-requirements")).toBe(true);

    // The next available task is identified in the workspace.
    await expect(page.getByText(/Inspect and organize components/).first()).toBeVisible();
    await expect(page.getByRole("button", { name: "Start task" }).first()).toBeVisible();
  });

  test("TEST 3 — compatible component alternative propagates and preserves unaffected work", async ({
    page,
  }) => {
    await seedProjects(page, [linkedProject]);
    await page.goto("/projects/proj-1");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    const before = (await readProjects(page))[0];
    const unchangedTaskIds = before.buildBlueprint!.tasks.map((task) => task.id);

    await approveMotorReplacement(page);
    await page.waitForFunction(
      (key) => {
        const raw = window.localStorage.getItem(key);
        if (!raw) return false;
        const projects = JSON.parse(raw) as Array<{
          blueprint?: { components?: Array<{ catalogComponentId?: string | null }> };
        }>;
        return Boolean(
          projects[0]?.blueprint?.components?.some(
            (component) => component.catalogComponentId === "pololu-3704-20d-100-1",
          ),
        );
      },
      STORAGE_KEY,
    );

    const saved = (await readProjects(page))[0];
    expect(saved.blueprint!.components.some((c) => c.catalogComponentId === "pololu-3704-20d-100-1")).toBe(true);
    expect(saved.blueprint!.components.some((c) => c.catalogComponentId === "pololu-3702-20d-63-1")).toBe(false);
    expect(saved.buildBlueprint!.revision).toBeGreaterThan(before.buildBlueprint!.revision);
    expect(saved.projectChanges?.at(-1)?.kind).toBe("replace-component");
    expect(saved.compatibility?.source).toBe("forge-deterministic-engine");
    expect(saved.feasibility?.source).toBe("forge-deterministic-engine");
    expect(saved.experiments?.[0].invalidatedByChangeId).toBeTruthy();
    // Unaffected tasks remain present.
    for (const taskId of unchangedTaskIds) {
      expect(saved.buildBlueprint!.tasks.some((task) => task.id === taskId)).toBe(true);
    }

    await openAdvancedTab(page, /^Simulation Lab/);
    await expect(page.getByText("Outdated — design changed")).toBeVisible();
    await expect(page.getByText(/The project design changed after this experiment was saved/)).toBeVisible();
  });

  test("TEST 4 — incompatible alternative is detected, explained, and rejected without changing the project", async ({
    page,
  }) => {
    await seedProjects(page, [linkedProject]);
    await page.goto("/projects/proj-1");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    const before = (await readProjects(page))[0];

    await openAdvancedTab(page, /^Components/);
    const card = componentCard(page, /Arduino Uno Rev3/i);
    await card.getByRole("button", { name: /Change linked catalog part/i }).click();
    await card.getByLabel(/Search catalog parts to replace/i).fill("Pico");
    await card.getByRole("button", { name: /Replace with Raspberry Pi Pico for/i }).click();

    const alert = page.getByRole("alert").filter({ hasText: /incompatible and was not applied/i });
    await expect(alert).toBeVisible();
    await expect(alert).toContainText(/not rated|voltage|logic/i);
    await expect(page.getByText("Change impact report — approval required")).toHaveCount(0);

    const after = (await readProjects(page))[0];
    expect(after.updatedAt).toBe(before.updatedAt);
    expect(after.blueprint!.components.find((c) => c.id === "comp-mcu")?.catalogComponentId).toBe(
      "arduino-uno-r3",
    );
    expect(after.buildBlueprint!.revision).toBe(before.buildBlueprint!.revision);
  });

  test("TEST 5 — constraint change previews impact, recalculates feasibility, and revises tasks after approval", async ({
    page,
  }) => {
    await seedProjects(page, [linkedProject]);
    await page.goto("/projects/proj-1");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    const before = (await readProjects(page))[0];
    expect(before.budget).toBe(50);

    await page.getByRole("tab", { name: /^Project Settings/ }).click();
    await page.getByLabel(/Budget \(USD\)/).fill("5");
    await page.getByLabel("Available tools").fill("");
    await page.getByRole("button", { name: "Save changes" }).click();

    await expect(page.getByText("Change impact report — approval required")).toBeVisible();
    await expect(page.getByText("Feasibility impact")).toBeVisible();
    await expect(page.getByText(/budget \$5/i).first()).toBeVisible();
    expect((await readProjects(page))[0].budget).toBe(50); // nothing changes before approval
    expect((await readProjects(page))[0].availableTools).toEqual(["Multimeter"]);

    await page.getByRole("button", { name: /Approve and apply change/i }).click();
    await expect(page.getByText("Change approved and applied")).toBeVisible();
    const saved = (await readProjects(page))[0];
    expect(saved.budget).toBe(5);
    expect(saved.availableTools).toEqual([]);
    expect(saved.feasibility?.budgetAssessment.status).toBe("over-budget");
    expect(saved.feasibility?.resourceAssessment.missingTools).toContain("Multimeter");
    expect(saved.buildBlueprint!.revision).toBeGreaterThan(before.buildBlueprint!.revision);
    expect(saved.projectChanges?.at(-1)?.kind).toBe("settings");
    expect(saved.projectChanges!.at(-1)!.affectedTaskIds.length).toBeGreaterThan(0);
    const toolResources = saved.buildBlueprint!.tasks.flatMap((task) =>
      task.resources.filter((resource) => resource.kind === "tool"),
    );
    expect(toolResources.some((resource) => resource.available === false)).toBe(true);
  });

  test("TEST 6 — simulation uses current project values, reflects an approved change, and keeps old records distinguishable", async ({
    page,
  }) => {
    await seedProjects(page, [linkedProject]);
    await page.goto("/projects/proj-1");
    await openAdvancedTab(page, /^Simulation Lab/);
    await expect(page.getByText(/63:1 Gear Ratio/).first()).toBeVisible();
    const fixtureExperiment = linkedProject.experiments![0];

    await approveMotorReplacement(page);
    await page.waitForFunction(
      (key) => {
        const raw = window.localStorage.getItem(key);
        if (!raw) return false;
        const projects = JSON.parse(raw) as Array<{
          blueprint?: { components?: Array<{ catalogComponentId?: string | null }> };
        }>;
        return Boolean(
          projects[0]?.blueprint?.components?.some(
            (component) => component.catalogComponentId === "pololu-3704-20d-100-1",
          ),
        );
      },
      STORAGE_KEY,
    );

    await openAdvancedTab(page, /^Simulation Lab/);
    await expect(page.getByText(/100:1 Gear Ratio/).first()).toBeVisible();
    await expect(page.getByText("Outdated — design changed")).toBeVisible();
    const saved = (await readProjects(page))[0];
    expect(saved.experiments).toHaveLength(1);
    expect(saved.experiments![0].result).toEqual(fixtureExperiment.result);
    expect(saved.experiments![0].configuration).toEqual(fixtureExperiment.configuration);
    expect(saved.experiments![0].invalidatedByChangeId).toBeTruthy();
  });

  test("TEST 7 — build measurement, physical test, and improvement recommendation stay linked to the project", async ({
    page,
  }) => {
    await seedProjects(page, [linkedProject]);
    await page.goto("/projects/proj-1");
    await openAdvancedTab(page, /^Build Workspace/);

    await openAdvancedTab(page, /^Measurements/);
    await page.getByLabel("Measurement name").fill("Pack voltage under load");
    await page.getByLabel("Value", { exact: true }).fill("4.82");
    await page.getByRole("button", { name: "Save measurement" }).click();
    await expect(page.getByText(/Recorded Pack voltage under load/)).toBeVisible();

    await openAdvancedTab(page, /^Experiments & Tests/);
    await page.getByLabel("Test name").fill("Motor load voltage check");
    await page.getByLabel("Test objective").fill("Check that supply voltage stays above 5 V under load.");
    await page.getByLabel("Test procedure").fill("Connect multimeter\nRun motor\nRead voltage");
    await page.getByRole("button", { name: "Create physical test" }).click();
    await expect(page.getByRole("heading", { level: 4, name: "Motor load voltage check" })).toBeVisible();

    await page.getByLabel("Result status").selectOption("failed");
    await page.getByLabel("Actual results").fill("Measured 4.82 V under motor load.");
    await page.getByLabel("Conclusions").fill("The supply sags below the expected level.");
    await page.getByLabel("Next steps").fill("Check the supply current rating.");
    await page.getByRole("button", { name: "Record test result" }).click();
    await expect(page.getByText("Recorded result")).toBeVisible();

    await page.getByRole("button", { name: "Propose design improvement from this test" }).click();
    await page.getByLabel("Proposed change").fill("Use a higher-current 5 V supply and repeat the test.");
    await page.getByLabel("Expected benefit").fill("Voltage stays above 5 V under load.");
    await page.getByRole("button", { name: "Create proposal for review" }).click();
    await expect(page.getByText(/Design improvement proposal created/).first()).toBeVisible();

    const saved = (await readProjects(page))[0];
    expect(saved.id).toBe("proj-1");
    expect(saved.buildWorkspace?.measurements).toHaveLength(1);
    expect(saved.buildWorkspace?.measurements[0].projectId).toBe("proj-1");
    expect(saved.buildWorkspace?.tests.some((item) => item.name === "Motor load voltage check")).toBe(true);
    const test = saved.buildWorkspace!.tests.find((item) => item.name === "Motor load voltage check")!;
    expect(test.result?.status).toBe("failed");
    expect(test.result?.actualResults).toContain("4.82 V");
    expect(saved.buildWorkspace?.proposals).toHaveLength(1);
    expect(saved.buildWorkspace?.proposals[0].projectId).toBe("proj-1");
    expect(saved.buildWorkspace?.proposals[0].sourceTestId).toBe(test.id);
  });

  test("TEST 8 — AI failure, invalid data, failed save, and network interruption preserve existing project data", async ({
    page,
  }) => {
    const draft = makeDraftProject("proj-draft");
    await seedProjects(page, [draft]);
    let analysisMode: "fail" | "ok" = "fail";
    await page.route("**/api/ai/analyze-idea", async (route) => {
      if (analysisMode === "fail") {
        await route.fulfill({
          status: 503,
          json: {
            error: {
              code: "AI_UNAVAILABLE",
              message: "Gemini is not configured on this server.",
            },
          },
        });
      } else {
        await route.fulfill({ json: { analysis: analysisData } });
      }
    });
    await page.route("**/api/ai/generate-blueprint", async (route) => {
      await route.fulfill({ json: { blueprint: {} } });
    });

    await page.goto("/projects/proj-draft");
    await page.getByRole("button", { name: "Generate blueprint" }).click();
    await expect(page.getByRole("alert").filter({ hasText: /Blueprint generation failed/i })).toContainText(
      "Gemini is not configured on this server.",
    );
    let savedDraft = (await readProjects(page))[0];
    expect(savedDraft.blueprint).toBeNull();
    expect(savedDraft.buildBlueprint).toBeNull();
    expect(savedDraft.originalIdea).toBe(draft.originalIdea);

    analysisMode = "ok";
    await page.getByRole("button", { name: "Generate blueprint" }).click();
    await expect(page.getByRole("alert").filter({ hasText: /invalid project data/i })).toBeVisible();
    savedDraft = (await readProjects(page))[0];
    expect(savedDraft.blueprint).toBeNull();
    expect(savedDraft.buildBlueprint).toBeNull();
    expect(savedDraft.status).toBe("interpreted");
    expect(savedDraft.originalIdea).toBe(draft.originalIdea);

    // Failed save: the workspace reports the error and keeps the persisted version intact.
    await page.evaluate(
      ({ key, project }) => {
        window.localStorage.setItem(key, JSON.stringify([project]));
      },
      { key: STORAGE_KEY, project: linkedProject },
    );
    await page.goto("/projects/proj-1");
    await openAdvancedTab(page, /^Build Workspace/);
    await openAdvancedTab(page, /^Measurements/);
    await page.getByLabel("Measurement name").fill("Unsaved measurement");
    await page.getByLabel("Value", { exact: true }).fill("1.23");
    await page.evaluate(() => {
      const original = Storage.prototype.setItem;
      (window as unknown as { __forgeSetItem?: typeof original }).__forgeSetItem = original;
      Storage.prototype.setItem = function () {
        throw new DOMException("QuotaExceededError");
      };
    });
    await page.getByRole("button", { name: "Save measurement" }).click();
    await expect(page.getByText("Changes not saved")).toBeVisible();
    expect((await readProjects(page))[0].buildWorkspace?.measurements ?? []).toHaveLength(0);
    await page.evaluate(() => {
      const original = (window as unknown as { __forgeSetItem?: (this: Storage, key: string, value: string) => void })
        .__forgeSetItem;
      if (original) Storage.prototype.setItem = original;
    });

    // Network interruption during an optional AI explanation keeps deterministic results.
    await page.route("**/api/ai/simulation-analysis", async (route) => {
      await route.abort("failed");
    });
    await openAdvancedTab(page, /^Simulation Lab/);
    await expect(page.getByRole("region", { name: "Calculated outputs" })).toBeVisible();
    await page.getByRole("button", { name: /Explain results with AI/i }).click();
    await expect(page.getByRole("alert").filter({ hasText: /could not reach the server/i })).toBeVisible();
    await expect(page.getByRole("region", { name: "Calculated outputs" })).toBeVisible();
  });

  test("TEST 9 — multiple projects keep independent state when switching", async ({ page }) => {
    await seedProjects(page, [linkedProject]);
    await mockAiRoutes(page);
    const secondId = await createProjectViaWizard(page, "Second Rover Project");

    let projects = await readProjects(page);
    expect(projects).toHaveLength(2);
    expect(projects.find((item) => item.id === "proj-1")?.title).toBe(
      "Obstacle-aware distance sensing module",
    );
    expect(projects.find((item) => item.id === secondId)?.title).toBe("Second Rover Project");
    // The generated project has independent task IDs and experiment history.
    expect(projects.find((item) => item.id === secondId)?.experiments ?? []).toHaveLength(0);
    expect(projects.find((item) => item.id === "proj-1")?.experiments).toHaveLength(1);

    // Edit the second project's budget.
    await page.getByRole("tab", { name: /^Project Settings/ }).click();
    await page.getByLabel(/Budget \(USD\)/).fill("25");
    await page.getByRole("button", { name: "Save changes" }).click();
    await page.getByRole("button", { name: /Approve and apply change/i }).click();
    await expect(page.getByText("Change approved and applied")).toBeVisible();

    // Switch through My Projects to the original project.
    await page.goto("/projects");
    await page
      .getByRole("link", { name: "Obstacle-aware distance sensing module", exact: true })
      .first()
      .click();
    await expect(page.getByRole("heading", { level: 1, name: "Obstacle-aware distance sensing module" })).toBeVisible();
    projects = await readProjects(page);
    expect(projects.find((item) => item.id === "proj-1")?.budget).toBe(50);
    expect(projects.find((item) => item.id === "proj-1")?.buildBlueprint?.revision).toBe(
      linkedProject.buildBlueprint!.revision,
    );
    expect(projects.find((item) => item.id === "proj-1")?.experiments).toHaveLength(1);
    expect(projects.find((item) => item.id === secondId)?.budget).toBe(25);
  });

  test("TEST 10 — refresh and navigation preserve progress, component choices, and experiment records", async ({
    page,
  }) => {
    await seedProjects(page, [linkedProject]);
    await page.goto("/projects/proj-1");
    await page.getByRole("tab", { name: /^Current Stage/ }).click();
    await page.getByRole("button", { name: "Start task" }).first().click();
    await page.getByRole("button", { name: "Start task" }).last().click();
    await page.getByLabel(/I completed this task and checked/i).check();
    await page.getByRole("button", { name: "Mark complete", exact: true }).click();
    await expect(page.getByText("Task marked complete.").first()).toBeVisible();

    await approveMotorReplacement(page);
    await page.waitForFunction(
      (key) => {
        const raw = window.localStorage.getItem(key);
        if (!raw) return false;
        const projects = JSON.parse(raw) as Array<{
          blueprint?: { components?: Array<{ catalogComponentId?: string | null }> };
        }>;
        return Boolean(
          projects[0]?.blueprint?.components?.some(
            (component) => component.catalogComponentId === "pololu-3704-20d-100-1",
          ),
        );
      },
      STORAGE_KEY,
    );

    await page.reload();
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    let saved = (await readProjects(page))[0];
    expect(saved.buildBlueprint!.tasks[0].status).toBe("completed");
    expect(saved.blueprint!.components.some((c) => c.catalogComponentId === "pololu-3704-20d-100-1")).toBe(true);
    expect(saved.experiments).toHaveLength(1);
    expect(saved.experiments![0].invalidatedByChangeId).toBeTruthy();

    // Navigate away and return through the app.
        await page.goto("/dashboard");
    await page.getByRole("link", { name: /My Projects/ }).first().click();
    await expect(page.getByRole("heading", { level: 1, name: "My Projects" })).toBeVisible();
    await page.getByRole("link", { name: "Obstacle-aware distance sensing module", exact: true }).first().click();
    await expect(page.getByRole("heading", { level: 1, name: "Obstacle-aware distance sensing module" })).toBeVisible();
    await openAdvancedTab(page, /^Simulation Lab/);
    await expect(page.getByText("Outdated — design changed")).toBeVisible();
    await expect(page.getByText(/100:1 Gear Ratio/).first()).toBeVisible();
    saved = (await readProjects(page))[0];
    expect(saved.buildBlueprint!.tasks[0].status).toBe("completed");
    expect(saved.experiments).toHaveLength(1);
  });

  test("TEST 11 — wizard recovers from a failed save and regenerates a fresh blueprint and build plan", async ({
    page,
  }) => {
    let blueprintCalls = 0;
    await page.route("**/api/ai/**", async (route) => {
      const url = route.request().url();
      if (url.endsWith("/api/ai/clarify-idea")) {
        await route.fulfill({ json: { clarification: clarificationData } });
        return;
      }
      if (url.endsWith("/api/ai/interpret-idea")) {
        await route.fulfill({ json: { interpretation: interpretationData } });
        return;
      }
      if (url.endsWith("/api/ai/analyze-idea")) {
        await route.fulfill({ json: { analysis: analysisData } });
        return;
      }
      if (url.endsWith("/api/ai/generate-blueprint")) {
        blueprintCalls += 1;
        const payload = structuredClone(blueprintData) as {
          components: Array<{ name: string }>;
        };
        if (blueprintCalls >= 2) {
          payload.components[0].name = "Updated ultrasonic sensor";
        }
        await route.fulfill({ json: { blueprint: payload } });
        return;
      }
      await route.fulfill({ status: 404, json: { error: { code: "NOT_FOUND", message: url } } });
    });

    await page.goto("/projects/new");
    await page.getByLabel(/Project name/i).fill("E2E Recovery Project");
    await page
      .getByLabel(/Your engineering idea/i)
      .fill("I want to build a small distance-sensing module that beeps when something gets close.");
    await page.getByRole("radio", { name: /Robotics & Electronics/i }).check({ force: true });
    await page.getByRole("button", { name: /^Continue$/ }).click();
    await page.getByLabel(/Available budget/i).fill("50");
    await page.getByLabel(/Hours per week/i).fill("4");
    await page.getByLabel(/Number of weeks/i).fill("3");
    await page.getByRole("button", { name: /^Continue$/ }).click();
    await page.getByLabel(/Tools you can use/i).fill("Multimeter");
    await page.getByLabel(/Materials you already have/i).fill("Electrical tape");
    await page.getByRole("button", { name: /^Continue$/ }).click();
    await page
      .getByLabel(/What should the module do when an object is close\?/i)
      .fill("Beep below 30 cm and show the distance.");
    await page.getByRole("button", { name: /Continue to review/i }).click();
    await page.getByRole("button", { name: /Interpret my idea/i }).click();
    await expect(page.getByLabel(/Project title/i)).toBeVisible();

    // The first blueprint is generated but cannot be saved.
    await page.evaluate(() => {
      const original = Storage.prototype.setItem;
      (window as unknown as { __forgeSetItem?: typeof original }).__forgeSetItem = original;
      Storage.prototype.setItem = function () {
        throw new DOMException("QuotaExceededError");
      };
    });
    await page.getByRole("button", { name: /Send brief to AI/i }).click();
    await expect(
      page.getByRole("alert").filter({ hasText: /could not save the project in this browser/i }),
    ).toBeVisible();
    expect(await readProjects(page)).toHaveLength(1);
    expect((await readProjects(page))[0].blueprint).toBeNull();

    // Restore storage and retry: the second AI response replaces the stale unsaved design.
    await page.evaluate(() => {
      const original = (
        window as unknown as {
          __forgeSetItem?: (this: Storage, key: string, value: string) => void;
        }
      ).__forgeSetItem;
      if (original) Storage.prototype.setItem = original;
    });
    await page.getByRole("button", { name: /Send brief to AI/i }).click();
    await page.waitForURL(/\/projects\/proj_/);
    await expect(page.getByRole("heading", { level: 1, name: "E2E Recovery Project" })).toBeVisible();

    expect(blueprintCalls).toBe(2);
    const projects = await readProjects(page);
    expect(projects).toHaveLength(1);
    const saved = projects[0];
    expect(saved.blueprint?.components[0].name).toBe("Updated ultrasonic sensor");
    expect(saved.buildBlueprint).toBeTruthy();
    expect(saved.buildBlueprint!.revision).toBe(1);
    expect(saved.blueprintVersions).toHaveLength(1);
    expect(
      saved.buildBlueprint!.tasks.some((task) =>
        `${task.title} ${task.description}`.includes("Updated ultrasonic sensor"),
      ),
    ).toBe(true);

    // The saved package is complete and survives a reload.
    await page.reload();
    await expect(page.getByRole("heading", { level: 1, name: "E2E Recovery Project" })).toBeVisible();
    await page.getByRole("tab", { name: /^Roadmap/ }).click();
    await expect(page.getByRole("heading", { level: 3, name: "Build" })).toBeVisible();
  });

  test("TEST 12 — a failed build save reports the real error, leaves data unchanged, and persists on retry", async ({
    page,
  }) => {
    await seedProjects(page, [linkedProject]);
    await page.goto("/projects/proj-1");
    await openAdvancedTab(page, /^Build Workspace/);
    await openAdvancedTab(page, /^Measurements/);
    await page.getByLabel("Measurement name").fill("Recovered voltage");
    await page.getByLabel("Value", { exact: true }).fill("5.4");

    await page.evaluate(() => {
      const original = Storage.prototype.setItem;
      (window as unknown as { __forgeSetItem?: typeof original }).__forgeSetItem = original;
      Storage.prototype.setItem = function () {
        throw new DOMException("QuotaExceededError");
      };
    });
    await page.getByRole("button", { name: "Save measurement" }).click();
    await expect(page.getByText(/could not save this measurement in your browser/i)).toBeVisible();
    await expect(page.getByText(/Recorded Recovered voltage/)).toHaveCount(0);
    expect((await readProjects(page))[0].buildWorkspace?.measurements ?? []).toHaveLength(0);
    await page.evaluate(() => {
      const original = (
        window as unknown as {
          __forgeSetItem?: (this: Storage, key: string, value: string) => void;
        }
      ).__forgeSetItem;
      if (original) Storage.prototype.setItem = original;
    });

    // The form still holds the student's input, and retrying now saves it.
    await page.getByRole("button", { name: "Save measurement" }).click();
    await expect(page.getByText(/Recorded Recovered voltage/)).toBeVisible();
    expect((await readProjects(page))[0].buildWorkspace?.measurements ?? []).toHaveLength(1);

    await page.reload();
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await openAdvancedTab(page, /^Build Workspace/);
    await openAdvancedTab(page, /^Measurements/);
    await expect(page.getByText(/Recovered voltage/).first()).toBeVisible();
  });
});

test.describe("Responsive layout and accessibility inspection", () => {
  const viewports = [
    { name: "desktop-1440", width: 1440, height: 900 },
    { name: "laptop-1280", width: 1280, height: 800 },
    { name: "tablet-768", width: 768, height: 1024 },
    { name: "mobile-390", width: 390, height: 844 },
    { name: "narrow-320", width: 320, height: 568 },
  ];

  for (const viewport of viewports) {
    test(`${viewport.name} — key pages have no horizontal overflow or console errors`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: viewport.width, height: viewport.height });
      const errors: string[] = [];
      page.on("pageerror", (error) => errors.push(String(error)));
      page.on("console", (message) => {
        if (message.type() === "error") errors.push(message.text());
      });

      const assertNoOverflow = async () => {
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        );
        expect(overflow, `${page.url()} overflows by ${overflow}px`).toBeLessThanOrEqual(1);
      };

      await page.goto("/");
      await assertNoOverflow();
      await page.goto("/projects/new");
      await assertNoOverflow();
      await expect(page.getByLabel(/Your engineering idea/i)).toBeVisible();

      await seedProjects(page, [linkedProject]);
      await page.goto("/projects/proj-1");
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await assertNoOverflow();
      await expect(page.locator("h1")).toHaveCount(1);

      await page.getByRole("tab", { name: /^Roadmap/ }).click();
      await assertNoOverflow();
      await page.getByRole("tab", { name: /^Blueprint/ }).click();
      await assertNoOverflow();
      await page.getByRole("tab", { name: /^Current Stage/ }).click();
      await assertNoOverflow();
      await page.getByRole("tab", { name: /^Project Settings/ }).click();
      await assertNoOverflow();
      await openAdvancedTab(page, /^Simulation Lab/);
      await assertNoOverflow();
      await openAdvancedTab(page, /^Build Workspace/);
      await assertNoOverflow();

      expect(errors).toEqual([]);
    });
  }

  test("keyboard navigation, focus visibility, labels, and heading order", async ({ page }) => {
    await seedProjects(page, [linkedProject]);
    await page.goto("/projects/proj-1");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

    // Skip link is first in tab order.
    await page.keyboard.press("Tab");
    await expect(page.getByRole("link", { name: "Skip to content" })).toBeFocused();

    // Tabs support arrow-key navigation and expose selected state.
    const roadmapTab = page.getByRole("tab", { name: /^Roadmap/ });
    await expect(roadmapTab).toHaveAttribute("aria-selected", "true");
    await roadmapTab.focus();
    await page.keyboard.press("ArrowRight");
    await expect(page.getByRole("tab", { name: /^Blueprint/ })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await page.keyboard.press("ArrowLeft");
    await expect(roadmapTab).toHaveAttribute("aria-selected", "true");

    // Visible focus ring on interactive tab controls.
    await roadmapTab.focus();
    const focusStyle = await roadmapTab.evaluate((element) => {
      const style = window.getComputedStyle(element);
      return { outline: style.outlineStyle, shadow: style.boxShadow };
    });
    expect(focusStyle.shadow !== "none" || focusStyle.outline !== "none").toBe(true);

    // Form controls in settings are labelled.
    await page.getByRole("tab", { name: /^Project Settings/ }).click();
    await expect(page.getByLabel("Project title")).toBeVisible();
    await expect(page.getByLabel("Project objective")).toBeVisible();
    await expect(page.getByLabel(/Budget \(USD\)/)).toBeVisible();
    await expect(page.getByLabel("Available tools")).toBeVisible();
    await expect(page.getByLabel("Available materials")).toBeVisible();
  });
});
