import { test, expect, type Page } from "@playwright/test";
import * as THREE from "three";
import type { EngineeringProject } from "../types/project";
import { linkedProject, readProjects, seedProjects } from "./helpers";

function makeSecondProject(): EngineeringProject {
  return {
    ...structuredClone(linkedProject),
    id: "proj-studio-two",
    title: "Second Studio project",
    studioDesign: null,
    updatedAt: "2026-12-28T09:30:00.000Z",
  } as EngineeringProject;
}

async function openStudioTab(page: Page): Promise<void> {
  await page.getByRole("tab", { name: /^3D Studio/ }).click();
  await expect(page.getByRole("region", { name: "FORGE Studio 3D workspace" })).toBeVisible();
}

async function expectSaved(page: Page): Promise<void> {
  await expect(page.getByTestId("studio-save-status")).toHaveText("Saved.");
}

test.describe("FORGE Studio Phase 1", () => {
  test("adds, arranges, transforms, duplicates, deletes, undoes, saves, and reloads a project design", async ({
    page,
  }) => {
    test.setTimeout(90_000);
    const hydrationErrors: string[] = [];
    page.on("console", (message) => {
      if (message.type() === "error" && /hydrat/i.test(message.text())) {
        hydrationErrors.push(message.text());
      }
    });
    await seedProjects(page, [linkedProject, makeSecondProject()]);
    await page.goto(`/projects/${linkedProject.id}`);

    await expect(page.getByRole("heading", { level: 1, name: linkedProject.title })).toBeVisible();
    await openStudioTab(page);

    // The correct project is loaded inside Studio, and the project nav has no task return context.
    const studio = page.getByRole("region", { name: "FORGE Studio 3D workspace" });
    await expect(studio.getByRole("heading", { level: 1, name: linkedProject.title })).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`/projects/${linkedProject.id}\\?tab=studio`));
    await expect(page.getByRole("button", { name: "Back to task" })).toHaveCount(0);
    await expect(page.getByText("Add a component from the library to begin.")).toBeVisible();
    await expect(studio.getByText("Project", { exact: true })).toBeVisible();

    // Empty state exposes coordinate conventions and placeholder geometry disclosure.
    await expect(studio.getByText(/Units: cm/)).toBeVisible();

    // Search and inspect a catalog component.
    const search = page.getByLabel("Search components");
    await search.fill("Arduino Uno");
    const arduinoRow = page.locator('ul[aria-label="Catalog components"] li', {
      hasText: "Arduino Uno Rev3",
    });
    await expect(arduinoRow).toHaveCount(1);
    await expect(arduinoRow).toContainText("Development boards");
    await arduinoRow.getByRole("button", { name: /Inspect Arduino Uno Rev3/ }).click();
    const arduinoPreview = page.getByRole("region", { name: /Component preview: Arduino Uno Rev3/ });
    await expect(arduinoPreview).toBeVisible();
    await expect(arduinoPreview.getByText("Placeholder preview")).toBeVisible();
    await arduinoPreview.getByRole("button", { name: "Add to workspace" }).click();

    // Adding selects the instance and opens its properties.
    const properties = page.getByRole("complementary", {
      name: "Design and component properties",
    });
    await expect(page.getByRole("heading", { name: "SELECTED COMPONENT" })).toBeVisible();
    await expect(properties.getByText("Arduino Uno Rev3", { exact: true })).toBeVisible();
    await expect(properties.getByText("arduino-uno-r3", { exact: true })).toBeVisible();
    await expect(page.locator("#studio-position-x")).toHaveValue("0");
    await expect(page.locator("#studio-rotation-x")).toHaveValue("0");
    await expect(studio.getByText("1 COMPONENT", { exact: true })).toBeVisible();
    await expect(page.getByTestId("studio-save-status")).toHaveText("Unsaved changes");

    // Autosave stores the design after the short debounce without an explicit Save click.
    await expectSaved(page);
    const autosaved = await readProjects(page);
    expect(
      autosaved.find((project) => project.id === linkedProject.id)?.studioDesign?.components,
    ).toHaveLength(1);

    // Drag a second component into the viewport.
    await search.fill("HC-SR04");
    const sensorRow = page.locator('ul[aria-label="Catalog components"] li', {
      hasText: "HC-SR04",
    });
    await expect(sensorRow).toHaveCount(1);
    const viewport = page.locator("[data-studio-viewport]");
    const dataTransfer = await page.evaluateHandle(() => new DataTransfer());
    await sensorRow.dispatchEvent("dragstart", { dataTransfer });
    await viewport.dispatchEvent("dragenter", { dataTransfer });
    await viewport.dispatchEvent("dragover", { dataTransfer });
    await viewport.dispatchEvent("drop", { dataTransfer });
    await sensorRow.dispatchEvent("dragend", { dataTransfer });
    await expect(properties.getByText("hc-sr04", { exact: true })).toBeVisible();
    await expect(studio.getByText("2 COMPONENTS", { exact: true })).toBeVisible();
    await expect(page.locator("#studio-position-x")).toHaveValue("8");

    // Click empty viewport space to deselect, then click the first component to select it.
    const viewportBox = await viewport.boundingBox();
    const canvasBox = await page.locator("[data-studio-viewport] canvas").last().boundingBox();
    if (!viewportBox || !canvasBox) throw new Error("Studio viewport is not visible");
    await page.mouse.click(viewportBox.x + viewportBox.width - 30, viewportBox.y + 120);
    await expect(page.getByRole("heading", { name: "DESIGN PROPERTIES" })).toBeVisible();

    const camera = new THREE.PerspectiveCamera(42, canvasBox.width / canvasBox.height, 0.1, 500);
    camera.position.set(18, 14, 20);
    camera.lookAt(0, 1, 0);
    camera.updateMatrixWorld();
    camera.updateProjectionMatrix();
    const projectWorld = (x: number, y: number, z: number) => {
      const projected = new THREE.Vector3(x, y, z).project(camera);
      return {
        x: canvasBox.x + ((projected.x + 1) / 2) * canvasBox.width,
        y: canvasBox.y + ((1 - projected.y) / 2) * canvasBox.height,
      };
    };
    const arduinoCenter = projectWorld(0, 0.13, 0);
    await page.mouse.click(arduinoCenter.x, arduinoCenter.y);
    await expect(properties.getByText("arduino-uno-r3", { exact: true })).toBeVisible();
    await expect(page.locator("#studio-position-x")).toHaveValue("0");

    // Move the selected component with the 3D transform gizmo (Move mode required).
    const toolbar = page.getByRole("toolbar", { name: "Viewport tools" });
    await toolbar.getByRole("button", { name: "Move", exact: true }).click();
    await expect(toolbar.getByRole("button", { name: "Move", exact: true })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    const xAxisPoint = projectWorld(1, 0.13, 0);
    const axisLength = Math.hypot(xAxisPoint.x - arduinoCenter.x, xAxisPoint.y - arduinoCenter.y);
    const xDirection = {
      x: (xAxisPoint.x - arduinoCenter.x) / axisLength,
      y: (xAxisPoint.y - arduinoCenter.y) / axisLength,
    };
    const handleStart = {
      x: arduinoCenter.x + xDirection.x * 30,
      y: arduinoCenter.y + xDirection.y * 30,
    };
    await page.mouse.move(handleStart.x, handleStart.y);
    await page.mouse.down();
    await page.mouse.move(
      handleStart.x + xDirection.x * 50,
      handleStart.y + xDirection.y * 50,
      { steps: 10 },
    );
    await page.mouse.up();
    const gizmoMovedX = Number(await page.locator("#studio-position-x").inputValue());
    expect(gizmoMovedX).toBeGreaterThan(1);
    expect(gizmoMovedX).toBeLessThan(7);

    // Numeric position edits update the selected part and its persisted transform.
    await page.locator("#studio-position-x").fill("12.5");
    await page.locator("#studio-position-y").fill("6");
    await page.locator("#studio-position-z").fill("-3");
    await page.locator("#studio-position-z").blur();
    await expect(page.locator("#studio-position-x")).toHaveValue("12.5");
    await expect(page.locator("#studio-position-y")).toHaveValue("6");
    await expect(page.locator("#studio-position-z")).toHaveValue("-3");

    // Numeric rotation edits.
    await page.locator("#studio-rotation-x").fill("15");
    await page.locator("#studio-rotation-y").fill("-30");
    await page.locator("#studio-rotation-z").fill("90");
    await page.locator("#studio-rotation-z").blur();
    await expect(page.locator("#studio-rotation-z")).toHaveValue("90");

    // Rotate mode is visibly selectable; return to Select mode before using the toolbar actions.
    await toolbar.getByRole("button", { name: "Rotate", exact: true }).click();
    await expect(toolbar.getByRole("button", { name: "Rotate", exact: true })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await toolbar.getByRole("button", { name: "Select", exact: true }).click();
    await expect(toolbar.getByRole("button", { name: "Select", exact: true })).toHaveAttribute(
      "aria-pressed",
      "true",
    );

    // Camera view controls change the active view without leaving Studio.
    const cameraViews = page.getByRole("group", { name: "Camera views" });
    await cameraViews.getByRole("button", { name: "Top" }).click();
    await expect(cameraViews.getByRole("button", { name: "Top" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await cameraViews.getByRole("button", { name: "Perspective" }).click();
    await expect(cameraViews.getByRole("button", { name: "Perspective" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await toolbar.getByRole("button", { name: "Reset camera" }).click();

    // Toolbar: duplicate creates a third instance and selects it.
    await toolbar.getByRole("button", { name: "Duplicate component" }).click();
    await expect(studio.getByText("3 COMPONENTS", { exact: true })).toBeVisible();
    await expect(page.locator("#studio-position-x")).toHaveValue("14.5");

    // Toolbar: delete, then undo and redo.
    await toolbar.getByRole("button", { name: "Delete component" }).click();
    await expect(studio.getByText("2 COMPONENTS", { exact: true })).toBeVisible();
    await expect(page.getByRole("heading", { name: "DESIGN PROPERTIES" })).toBeVisible();
    await toolbar.getByRole("button", { name: "Undo" }).click();
    await expect(studio.getByText("3 COMPONENTS", { exact: true })).toBeVisible();
    await toolbar.getByRole("button", { name: "Redo" }).click();
    await expect(studio.getByText("2 COMPONENTS", { exact: true })).toBeVisible();

    // Preview mode hides editing controls and can be exited.
    await studio.getByRole("button", { name: "Preview mode" }).click();
    await expect(studio.getByText(/Preview mode — editing controls hidden/)).toBeVisible();
    await expect(toolbar).toHaveCount(0);
    await studio.getByRole("button", { name: "Exit preview" }).click();
    await expect(toolbar).toBeVisible();

    // Save explicitly and verify the saved record belongs to this project.
    await studio.getByRole("button", { name: "Save design" }).click();
    await expectSaved(page);
    const stored = await readProjects(page);
    const savedProject = stored.find((project) => project.id === linkedProject.id);
    const savedDesign = savedProject?.studioDesign;
    expect(savedDesign?.projectId).toBe(linkedProject.id);
    expect(savedDesign?.components).toHaveLength(2);
    expect(savedDesign?.name).toBeTruthy();
    expect(savedDesign?.version).toBeGreaterThanOrEqual(1);
    expect(savedDesign?.createdAt).toBeTruthy();
    expect(savedDesign?.updatedAt).toBeTruthy();
    const placedArduino = savedDesign?.components.find(
      (part) => part.catalogComponentId === "arduino-uno-r3",
    );
    expect(placedArduino?.position).toEqual({ x: 12.5, y: 6, z: -3 });
    expect(placedArduino?.rotation).toEqual({ x: 15, y: -30, z: 90 });
    const placedSensor = savedDesign?.components.find((part) => part.catalogComponentId === "hc-sr04");
    expect(placedSensor?.position.x).toBe(8);
    expect(placedSensor?.position.z).toBe(0);
    expect(placedSensor?.rotation).toEqual({ x: 0, y: 0, z: 0 });
    expect(placedSensor?.modelReference).toBeTruthy();
    expect(savedDesign?.components.every((part) => part.id && part.scale === 1)).toBe(true);

    // Refresh: Studio URL focus and the saved design both survive.
    await page.reload();
    await expect(studio).toBeVisible();
    await expect(studio.getByText("2 COMPONENTS", { exact: true })).toBeVisible();
    await expect(page.getByRole("heading", { name: "DESIGN PROPERTIES" })).toBeVisible();
    await expectSaved(page);

    // Switch projects: second project starts empty and does not see project one's design.
    await page.goto(`/projects/proj-studio-two`);
    await expect(page.getByRole("heading", { level: 1, name: "Second Studio project" })).toBeVisible();
    await openStudioTab(page);
    await expect(page.getByText("Add a component from the library to begin.")).toBeVisible();
    await expect(page.getByText("0 COMPONENTS", { exact: true })).toBeVisible();
    await search.fill("Arduino Uno");
    await page.getByRole("button", { name: /Inspect Arduino Uno Rev3/ }).click();
    await page.getByRole("button", { name: "Add to workspace" }).click();
    await expect(studio.getByText("1 COMPONENT", { exact: true })).toBeVisible();
    await studio.getByRole("button", { name: "Save design" }).click();
    await expectSaved(page);

    const storedAfterSecond = await readProjects(page);
    expect(
      storedAfterSecond.find((project) => project.id === "proj-studio-two")?.studioDesign
        ?.components,
    ).toHaveLength(1);
    expect(
      storedAfterSecond.find((project) => project.id === linkedProject.id)?.studioDesign
        ?.components,
    ).toHaveLength(2);

    await page.goto(`/projects/${linkedProject.id}`);
    await openStudioTab(page);
    await expect(studio.getByText("2 COMPONENTS", { exact: true })).toBeVisible();
    expect(hydrationErrors).toEqual([]);
  });

  test("opens Studio from the physical assembly task and returns to that exact task", async ({
    page,
  }) => {
    await seedProjects(page, [linkedProject]);
    await page.goto(`/projects/${linkedProject.id}`);

    const designToggle = page.getByRole("button", {
      name: /^(Expand|Collapse) Design stage,/,
    });
    if ((await designToggle.getAttribute("aria-expanded")) !== "true") {
      await designToggle.click();
    }
    const stepRow = page.locator('#roadmap-stage-design [data-task-id="design-studio"]');
    await expect(stepRow).toContainText("Design your physical assembly");
    await stepRow.locator("button").click();
    const taskWorkspace = page.locator('[data-task-workspace="design-studio"]');
    await expect(taskWorkspace).toBeVisible();
    await expect(taskWorkspace.getByRole("button", { name: /Open 3D Studio/ }).first()).toBeVisible();

    await taskWorkspace.getByRole("button", { name: /Open 3D Studio/ }).first().click();
    const studio = page.getByRole("region", { name: "FORGE Studio 3D workspace" });
    await expect(studio).toBeVisible();
    await expect(page).toHaveURL(/tab=studio/);
    await expect(page).toHaveURL(/fromStage=design/);
    await expect(page).toHaveURL(/fromTask=design-studio/);
    await expect(studio.getByText(/Opened from task:/)).toContainText(
      "Design your physical assembly",
    );

    await studio.getByRole("button", { name: "Back to task" }).click();
    await expect(page.locator('[data-task-workspace="design-studio"]')).toBeVisible();
    await expect(page).toHaveURL(/stage=design/);
    await expect(page).toHaveURL(/task=design-studio/);
    await expect(page).not.toHaveURL(/tab=studio/);
    await expect(page.getByRole("button", { name: "Back to task" })).toHaveCount(0);
  });

  test("grid snapping quantizes gizmo movement on the moved axis without unexpected shifts", async ({
    page,
  }) => {
    await seedProjects(page, [linkedProject]);
    await page.goto(`/projects/${linkedProject.id}`);
    await openStudioTab(page);

    const studio = page.getByRole("region", { name: "FORGE Studio 3D workspace" });
    await page.getByLabel("Search components").fill("Arduino Uno");
    await page.getByRole("button", { name: /Inspect Arduino Uno Rev3/ }).click();
    await page.getByRole("button", { name: "Add to workspace" }).click();
    await expect(page.getByRole("heading", { name: "SELECTED COMPONENT" })).toBeVisible();

    const toolbar = page.getByRole("toolbar", { name: "Viewport tools" });
    await toolbar.getByRole("button", { name: "Move", exact: true }).click();
    const snapToggle = toolbar.getByRole("button", { name: /SNAP Off/ });
    await snapToggle.click();
    await expect(toolbar.getByRole("button", { name: /SNAP On/ })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await page.getByLabel("Grid snap increment (cm)").selectOption("2");
    await expect(page.locator("#studio-position-y")).toHaveValue("0.13");

    const canvasBox = await page.locator("[data-studio-viewport] canvas").last().boundingBox();
    if (!canvasBox) throw new Error("Studio canvas is not visible");
    const camera = new THREE.PerspectiveCamera(42, canvasBox.width / canvasBox.height, 0.1, 500);
    camera.position.set(18, 14, 20);
    camera.lookAt(0, 1, 0);
    camera.updateMatrixWorld();
    camera.updateProjectionMatrix();
    const projectWorld = (x: number, y: number, z: number) => {
      const projected = new THREE.Vector3(x, y, z).project(camera);
      return {
        x: canvasBox.x + ((projected.x + 1) / 2) * canvasBox.width,
        y: canvasBox.y + ((1 - projected.y) / 2) * canvasBox.height,
      };
    };
    const center = projectWorld(0, 0.125, 0);
    const xPoint = projectWorld(1, 0.125, 0);
    const axisLength = Math.hypot(xPoint.x - center.x, xPoint.y - center.y);
    const direction = {
      x: (xPoint.x - center.x) / axisLength,
      y: (xPoint.y - center.y) / axisLength,
    };
    const handle = { x: center.x + direction.x * 30, y: center.y + direction.y * 30 };
    await page.mouse.move(handle.x, handle.y);
    await page.mouse.down();
    await page.mouse.move(handle.x + direction.x * 50, handle.y + direction.y * 50, {
      steps: 10,
    });
    await page.mouse.up();
    await expect(page.locator("#studio-position-x")).not.toHaveValue("0");
    const snappedX = Number(await page.locator("#studio-position-x").inputValue());
    expect(snappedX).toBeGreaterThan(0);
    expect(snappedX % 2).toBeCloseTo(0, 5);
    // The untouched Y axis must keep its off-grid placement instead of snapping to 0.
    await expect(page.locator("#studio-position-y")).toHaveValue("0.13");

    // Numeric edits stay exact even while snapping is enabled.
    await page.locator("#studio-position-x").fill("3.7");
    await page.locator("#studio-position-x").blur();
    await expect(page.locator("#studio-position-x")).toHaveValue("3.7");
    await expect(studio.getByText("1 COMPONENT", { exact: true })).toBeVisible();

    await toolbar.getByRole("button", { name: /SNAP On/ }).click();
    await expect(toolbar.getByRole("button", { name: /SNAP Off/ })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    await expect(page.getByLabel("Grid snap increment (cm)")).toBeDisabled();
  });

  test("keeps the in-memory design and shows a retry action when saving fails", async ({ page }) => {
    await seedProjects(page, [linkedProject]);
    await page.goto(`/projects/${linkedProject.id}`);
    await openStudioTab(page);

    const studio = page.getByRole("region", { name: "FORGE Studio 3D workspace" });
    await page.getByLabel("Search components").fill("Arduino Uno");
    await page.getByRole("button", { name: /Inspect Arduino Uno Rev3/ }).click();
    await page.getByRole("button", { name: "Add to workspace" }).click();
    await expect(studio.getByText("1 COMPONENT", { exact: true })).toBeVisible();

    await page.evaluate(() => {
      const proto = Storage.prototype as Storage & { __forgeOriginalSetItem?: Storage["setItem"] };
      proto.__forgeOriginalSetItem = proto.setItem;
      proto.setItem = function setItem(key: string, value: string) {
        if (key === "forge.projects.v1") {
          throw new DOMException("Quota exceeded", "QuotaExceededError");
        }
        return proto.__forgeOriginalSetItem!.call(this, key, value);
      };
    });

    await studio.getByRole("button", { name: "Save design" }).click();
    await expect(page.getByTestId("studio-save-status")).toHaveText("Save failed");
    const saveAlert = studio.getByRole("alert").filter({ hasText: /Save failed\./ });
    await expect(saveAlert).toBeVisible();
    await expect(saveAlert).toContainText(/current design is still here in memory/i);
    await expect(saveAlert.getByRole("button", { name: "Retry save" })).toBeVisible();
    // The design and selection still exist in memory; nothing is claimed as saved.
    await expect(studio.getByText("1 COMPONENT", { exact: true })).toBeVisible();
    await expect(page.getByRole("heading", { name: "SELECTED COMPONENT" })).toBeVisible();
    const duringFailure = await readProjects(page);
    expect(duringFailure.find((project) => project.id === linkedProject.id)?.studioDesign).toBeUndefined();

    await page.evaluate(() => {
      const proto = Storage.prototype as Storage & { __forgeOriginalSetItem?: Storage["setItem"] };
      if (proto.__forgeOriginalSetItem) {
        proto.setItem = proto.__forgeOriginalSetItem;
        delete proto.__forgeOriginalSetItem;
      }
    });
    await saveAlert.getByRole("button", { name: "Retry save" }).click();
    await expectSaved(page);
    await expect(saveAlert).toHaveCount(0);
    const afterRetry = await readProjects(page);
    expect(afterRetry.find((project) => project.id === linkedProject.id)?.studioDesign?.components).toHaveLength(1);
  });

  test("falls back cleanly when WebGL is unavailable", async ({ page }) => {
    const pageErrors: string[] = [];
    page.on("pageerror", (error) => pageErrors.push(error.message));
    await page.addInitScript(() => {
      const original = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function getContext(
        this: HTMLCanvasElement,
        type: string,
        ...args: unknown[]
      ) {
        if (type.toLowerCase().includes("webgl")) return null;
        return (original as (...parameters: unknown[]) => RenderingContext | null).call(
          this,
          type,
          ...args,
        );
      } as typeof HTMLCanvasElement.prototype.getContext;
    });
    await seedProjects(page, [linkedProject]);
    await page.goto(`/projects/${linkedProject.id}`);
    await openStudioTab(page);

    const studio = page.getByRole("region", { name: "FORGE Studio 3D workspace" });
    await expect(studio.getByRole("alert").filter({ hasText: "3D viewport unavailable" })).toBeVisible();
    await page.getByLabel("Search components").fill("Arduino Uno");
    await page.getByRole("button", { name: /Inspect Arduino Uno Rev3/ }).click();
    await page.getByRole("button", { name: "Add to workspace" }).click();
    await expect(page.getByRole("heading", { name: "SELECTED COMPONENT" })).toBeVisible();
    await page.locator("#studio-position-x").fill("4");
    await page.locator("#studio-position-x").blur();
    await studio.getByRole("button", { name: "Save design" }).click();
    await expectSaved(page);
    const stored = await readProjects(page);
    const saved = stored.find((project) => project.id === linkedProject.id)?.studioDesign;
    expect(saved?.components).toHaveLength(1);
    expect(saved?.components[0].position.x).toBe(4);
    expect(pageErrors.filter((message) => /hydration|window is not defined|document is not defined/i.test(message))).toEqual([]);
  });

  test("works on a mobile viewport with bottom drawers and no horizontal overflow", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await seedProjects(page, [linkedProject]);
    await page.goto(`/projects/${linkedProject.id}?tab=studio`);
    const studio = page.getByRole("region", { name: "FORGE Studio 3D workspace" });
    await expect(studio).toBeVisible();
    await expect(studio.getByText("Add a component from the library to begin.")).toBeVisible();

    const overflow = () =>
      page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(await overflow()).toBeLessThanOrEqual(1);
    await expect(page.getByRole("complementary", { name: "Component library" })).toBeHidden();
    await expect(page.getByRole("complementary", { name: "Design and component properties" })).toBeHidden();
    const viewportBox = await page.locator("[data-studio-viewport]").boundingBox();
    expect(viewportBox?.width).toBeGreaterThanOrEqual(340);
    expect(viewportBox?.height).toBeGreaterThanOrEqual(340);

    await studio.getByRole("button", { name: "Components" }).click();
    const library = page.getByRole("complementary", { name: "Component library" });
    await expect(library).toBeVisible();
    await page.getByLabel("Search components").fill("HC-SR04");
    await page.getByRole("button", { name: /Inspect HC-SR04/ }).click();
    await page.getByRole("button", { name: "Add to workspace" }).click();
    const properties = page.getByRole("complementary", {
      name: "Design and component properties",
    });
    await expect(library).toBeHidden();
    await expect(properties).toBeVisible();
    await expect(page.getByRole("heading", { name: "SELECTED COMPONENT" })).toBeVisible();
    expect(await overflow()).toBeLessThanOrEqual(1);
    await properties.getByRole("button", { name: "Close properties" }).click();
    await expect(properties).toBeHidden();

    await studio.getByRole("button", { name: "Properties" }).click();
    await expect(properties).toBeVisible();
    await expect(page.getByRole("heading", { name: "SELECTED COMPONENT" })).toBeVisible();
    expect(await overflow()).toBeLessThanOrEqual(1);
    await properties.getByRole("button", { name: "Close properties" }).click();
    await expect(properties).toBeHidden();
    await expect(studio.getByText("1 COMPONENT", { exact: true })).toBeVisible();
  });

  test("keeps guest and demo Studio designs isolated and persists them after refresh", async ({
    page,
  }) => {
    await page.route(/https:\/\/[^/]*\.supabase\.co\/.*/, (route) => route.abort());
    await seedProjects(page, [linkedProject]);

    // Register the guest project design first.
    await page.goto(`/projects/${linkedProject.id}`);
    await openStudioTab(page);
    const studio = page.getByRole("region", { name: "FORGE Studio 3D workspace" });
    await page.getByLabel("Search components").fill("Arduino Uno");
    await page.getByRole("button", { name: /Inspect Arduino Uno Rev3/ }).click();
    await page.getByRole("button", { name: "Add to workspace" }).click();
    await studio.getByRole("button", { name: "Save design" }).click();
    await expectSaved(page);

    // Enter the public demo account and open the demo project's Studio.
    await page.goto("/account?mode=demo");
    await expect(page.getByRole("heading", { name: "Demo account" })).toBeVisible();
    await page.getByLabel("Username").fill("DEMO");
    await page.getByLabel("Password").fill("DEMO");
    await page.getByRole("button", { name: "Enter demo workspace" }).click();
    await expect(page).toHaveURL(/\/projects\/demo-campus-rover/);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await openStudioTab(page);
    await expect(studio.getByText("Add a component from the library to begin.")).toBeVisible();
    await page.getByLabel("Search components").fill("HC-SR04");
    await page.getByRole("button", { name: /Inspect HC-SR04/ }).click();
    await page.getByRole("button", { name: "Add to workspace" }).click();
    await expect(studio.getByText("1 COMPONENT", { exact: true })).toBeVisible();
    await studio.getByRole("button", { name: "Save design" }).click();
    await expectSaved(page);

    const storage = await page.evaluate(
      ({ guestKey, demoKey }) => {
        const parse = (key: string) => {
          const raw = window.localStorage.getItem(key);
          return raw ? (JSON.parse(raw) as EngineeringProject[]) : [];
        };
        return { guest: parse(guestKey), demo: parse(demoKey) };
      },
      { guestKey: "forge.projects.v1", demoKey: "forge.demo.projects.v1" },
    );
    const guestDesign = storage.guest.find((project) => project.id === linkedProject.id)?.studioDesign;
    const demoDesign = storage.demo.find((project) => project.id === "demo-campus-rover")?.studioDesign;
    expect(guestDesign?.projectId).toBe(linkedProject.id);
    expect(guestDesign?.components.map((part) => part.catalogComponentId)).toEqual(["arduino-uno-r3"]);
    expect(demoDesign?.projectId).toBe("demo-campus-rover");
    expect(demoDesign?.components.map((part) => part.catalogComponentId)).toEqual(["hc-sr04"]);
    expect(storage.guest.some((project) => project.id === "demo-campus-rover")).toBe(false);
    expect(storage.demo.some((project) => project.id === linkedProject.id)).toBe(false);

    // Reloading keeps the demo design and the demo storage scope.
    await page.reload();
    await expect(studio).toBeVisible();
    await expect(studio.getByText("1 COMPONENT", { exact: true })).toBeVisible();
    await expectSaved(page);
  });

  test("keeps a large viewport with collapsible side panels on tablet", async ({ page }) => {
    await page.setViewportSize({ width: 820, height: 1180 });
    await seedProjects(page, [linkedProject]);
    await page.goto(`/projects/${linkedProject.id}?tab=studio`);
    const studio = page.getByRole("region", { name: "FORGE Studio 3D workspace" });
    await expect(studio).toBeVisible();
    await expect(studio.getByText("Add a component from the library to begin.")).toBeVisible();

    const overflow = () =>
      page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(await overflow()).toBeLessThanOrEqual(1);
    const viewportBox = await page.locator("[data-studio-viewport]").boundingBox();
    expect(viewportBox?.width).toBeGreaterThanOrEqual(700);

    await expect(page.getByRole("complementary", { name: "Component library" })).toBeHidden();
    await studio.getByRole("button", { name: "Components" }).click();
    const library = page.getByRole("complementary", { name: "Component library" });
    await expect(library).toBeVisible();
    const libraryBox = await library.boundingBox();
    expect(libraryBox?.width).toBeGreaterThanOrEqual(280);
    expect(libraryBox?.width).toBeLessThanOrEqual(330);
    await library.getByRole("button", { name: "Close component library" }).click();
    await expect(library).toBeHidden();

    await studio.getByRole("button", { name: "Properties" }).click();
    const properties = page.getByRole("complementary", {
      name: "Design and component properties",
    });
    await expect(properties).toBeVisible();
    await expect(page.getByRole("heading", { name: "DESIGN PROPERTIES" })).toBeVisible();
    expect(await overflow()).toBeLessThanOrEqual(1);
    await properties.getByRole("button", { name: "Close properties" }).click();
    await expect(properties).toBeHidden();
  });
});
