import { expect, type Page } from "@playwright/test";
import type { EngineeringProject } from "../types/project";
import linkedProjectData from "./fixtures/linked-project.json";
import blueprintData from "./fixtures/blueprint.json";
import analysisData from "./fixtures/analysis.json";
import interpretationData from "./fixtures/interpretation.json";
import clarificationData from "./fixtures/clarification.json";

export const STORAGE_KEY = "forge.projects.v1";
export const linkedProject = linkedProjectData as unknown as EngineeringProject;

export function makeDraftProject(id = "proj-draft"): EngineeringProject {
  return {
    ...linkedProject,
    id,
    title: "Draft distance alert module",
    status: "interpreted",
    blueprint: null,
    originalBlueprint: null,
    feasibility: null,
    compatibility: null,
    engineeringAnalysis: null,
    buildBlueprint: null,
    blueprintVersions: [],
    projectChanges: [],
    taskHistory: [],
    experiments: [],
    buildWorkspace: null,
    recommendedSimulationId: null,
    componentHistory: [],
    updatedAt: "2026-12-28T09:00:00.000Z",
  } as unknown as EngineeringProject;
}

export async function seedProjects(
  page: Page,
  projects: ReadonlyArray<EngineeringProject>,
): Promise<void> {
  await page.addInitScript(
    ({ key, value }) => {
      if (!window.localStorage.getItem(key)) {
        window.localStorage.setItem(key, JSON.stringify(value));
      }
    },
    { key: STORAGE_KEY, value: projects },
  );
}

export async function readProjects(page: Page): Promise<EngineeringProject[]> {
  return page.evaluate((key) => {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as unknown[]) : [];
  }, STORAGE_KEY) as Promise<EngineeringProject[]>;
}

export async function mockAiRoutes(page: Page): Promise<void> {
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
      await route.fulfill({ json: { blueprint: blueprintData } });
      return;
    }
    await route.fulfill({
      status: 404,
      json: { error: { code: "NOT_FOUND", message: `Unexpected request in test: ${url}` } },
    });
  });
}

export async function createProjectViaWizard(page: Page, projectName?: string): Promise<string> {
  await page.goto("/projects/new");
  if (projectName) {
    await page.getByLabel(/Project name/i).fill(projectName);
  }
  await page
    .getByLabel(/Your engineering idea/i)
    .fill("I want to build a small distance-sensing module that beeps when something gets close.");
  await page.getByRole("radio", { name: /Robotics & Electronics/i }).check({ force: true });
  await page.getByRole("button", { name: /^Continue$/ }).click();

  await page.getByLabel(/Available budget/i).fill("50");
  await page.getByLabel(/Hours per week/i).fill("4");
  await page.getByLabel(/Number of weeks/i).fill("3");
  await page.getByRole("button", { name: /^Continue$/ }).click();

  await page.getByLabel(/Tools you can use/i).fill("Multimeter, Soldering iron");
  await page.getByLabel(/Materials you already have/i).fill("Electrical tape");
  await page.getByRole("button", { name: /^Continue$/ }).click();

  await page
    .getByLabel(/What should the module do when an object is close\?/i)
    .fill("Beep below 30 cm and show the distance.");
  await page.getByRole("button", { name: /Continue to review/i }).click();

  await page.getByRole("button", { name: /Interpret my idea/i }).click();
  await expect(page.getByLabel(/Project title/i)).toBeVisible();
  await page.getByRole("button", { name: /Send brief to AI/i }).click();
  await page.waitForURL(/\/projects\/proj_/);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  const match = page.url().match(/\/projects\/([^/?#]+)/);
  if (!match) throw new Error(`Could not read project id from ${page.url()}`);
  return match[1];
}

export function componentCard(page: Page, name: RegExp) {
  return page.getByRole("heading", { name, level: 3 }).locator("xpath=ancestor::li[1]");
}

export async function openAdvancedTab(page: Page, tabName: RegExp): Promise<void> {
  const innerTab = page.getByRole("tab", { name: tabName });
  if ((await innerTab.count()) > 0) {
    await innerTab.first().click();
    return;
  }
  const resourcesTab = page.getByRole("tab", { name: /^Resources/ });
  if ((await resourcesTab.getAttribute("aria-selected")) !== "true") {
    await resourcesTab.click();
  }
  await page.getByRole("button", { name: tabName }).click();
}

export async function previewAndApproveComponentReplacement(
  page: Page,
  options: { current: RegExp; search: string; replacement: RegExp },
): Promise<void> {
  await openAdvancedTab(page, /^Components/);
  const card = componentCard(page, options.current);
  await card.getByRole("button", { name: /Change linked catalog part/i }).click();
  await card.getByLabel(/Search catalog parts to replace/i).fill(options.search);
  await card.getByRole("button", { name: options.replacement }).click();
  await expect(page.getByText("Change impact report — approval required")).toBeVisible();
  await page.getByRole("button", { name: /Approve and apply change/i }).click();
  await expect(page.getByText("Change approved and applied")).toBeVisible();
}

export async function approveMotorReplacement(page: Page): Promise<void> {
  await previewAndApproveComponentReplacement(page, {
    current: /63:1 Gear Ratio/i,
    search: "100:1",
    replacement: /Replace with .*100:1 Gear Ratio for/i,
  });
}

export async function ensureStageExpanded(page: Page, title: string): Promise<void> {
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

export async function openRoadmapTask(
  page: Page,
  stageTitle: string,
  stageId: string,
  stepId: string,
): Promise<void> {
  await ensureStageExpanded(page, stageTitle);
  await page
    .locator(`#roadmap-stage-${stageId} [data-task-id="${stepId}"] button`)
    .click();
  await expect(page.locator(`[data-task-workspace="${stepId}"]`)).toBeVisible();
}

export async function completeRoadmapBuildTask(
  page: Page,
  stepId: string,
  expectedTitle?: string,
): Promise<void> {
  await openRoadmapTask(page, "Build", "build", stepId);
  if (expectedTitle) {
    await expect(page.getByRole("heading", { level: 2, name: expectedTitle })).toBeVisible();
  }
  await page.getByRole("button", { name: "Start task" }).click();
  const pending = page.getByRole("checkbox", { name: /Mark subtask complete:/ });
  const total = await pending.count();
  expect(total).toBeGreaterThan(0);
  for (let remaining = total - 1; remaining >= 0; remaining -= 1) {
    await pending.first().click();
    await expect(pending).toHaveCount(remaining);
  }
  await expect(page.getByRole("button", { name: "Complete task" })).toBeEnabled();
  await page.getByRole("button", { name: "Complete task" }).click();
  await expect(page.getByText("Task completed.").first()).toBeVisible();
}
