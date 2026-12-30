import { test, expect, type Page } from "@playwright/test";
import * as THREE from "three";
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
}

async function expectSaved(page: Page): Promise<void> {
  await expect(page.getByTestId("studio-save-status")).toHaveText("Saved.");
}

test.describe("FORGE Studio Phase 2", () => {
  test("creates a compatible connection, evaluates the design, focuses an issue, applies and undoes the adjustment, and reloads the connection", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await seedProjects(page, [linkedProject]);
    await page.goto(`/projects/${linkedProject.id}`);
    await openStudioTab(page);

    const studio = page.getByRole("region", { name: "FORGE Studio 3D workspace" });
    const properties = page.getByRole("complementary", {
      name: "Design and component properties",
    });
    const toolbar = page.getByRole("toolbar", { name: "Viewport tools" });

    // Add the motor, then begin a connection from its shaft point.
    await addPartFromLibrary(page, {
      search: "20D Metal Gearmotor",
      rowText: "100:1 Gear Ratio",
      inspectName: /Inspect Pololu 20D Metal Gearmotor/,
    });
    await expect(page.getByRole("heading", { name: "SELECTED COMPONENT" })).toBeVisible();
    await properties.getByRole("button", { name: "Use Output shaft connection point" }).click();

    const proposal = page.getByTestId("studio-connection-proposal");
    await expect(proposal).toBeVisible();
    await expect(proposal).toContainText("Connection mode");
    await expect(proposal).toContainText("Output shaft");
    await expect(toolbar.getByRole("button", { name: "Connection mode" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );

    // Add the wheel while the connection draft is pending, then choose its hub point.
    await addPartFromLibrary(page, {
      search: "Multi-Hub Wheel",
      rowText: "Multi-Hub Wheel",
      inspectName: /Inspect Pololu Multi-Hub Wheel/,
    });
    await expect(properties.getByRole("button", { name: "Use Wheel hub connection point" })).toBeVisible();
    await properties.getByRole("button", { name: "Use Wheel hub connection point" }).click();

    await expect(proposal).toContainText("Wheel hub");
    await expect(proposal.getByText("Compatible", { exact: true })).toBeVisible();
    await proposal.getByRole("button", { name: "Confirm connection" }).click();

    await expect(proposal).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "SELECTED CONNECTION" })).toBeVisible();
    const connectionProps = properties.getByTestId("studio-connection-properties");
    await expect(connectionProps).toContainText("Pololu 20D Metal Gearmotor");
    await expect(connectionProps).toContainText("Multi-Hub Wheel");
    await expect(connectionProps).toContainText("Shaft coupling");
    await expect(connectionProps).toContainText("Output shaft");
    await expect(connectionProps).toContainText("Wheel hub");
    await expect(connectionProps.getByText("Compatible", { exact: true })).toBeVisible();

    // The wheel keeps its free placement until a student accepts an adjustment.
    await connectionProps.getByRole("button", { name: /Pololu Multi-Hub Wheel/ }).click();
    await expect(page.getByRole("heading", { name: "SELECTED COMPONENT" })).toBeVisible();
    await expect(page.locator("#studio-position-x")).toHaveValue("8");
    await expect(page.locator("#studio-position-y")).toHaveValue("4");

    // Open the analysis panel and verify every section.
    await toolbar.getByRole("button", { name: "Engineering analysis", exact: true }).click();
    const panel = page.getByTestId("studio-analysis-panel");
    await expect(panel).toBeVisible();
    await expect(panel.getByRole("tab", { name: "Overview" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await expect(panel.getByTestId("studio-analysis-status")).toBeVisible();
    await expect(panel.getByText("Placed components")).toBeVisible();
    await expect(panel.getByText("Known mass")).toBeVisible();
    await expect(panel.getByText("Known cost")).toBeVisible();
    await expect(panel.getByText("Overall dimensions")).toBeVisible();
    await expect(panel.getByText("Passed checks")).toBeVisible();
    await expect(panel.getByText("Failures")).toBeVisible();

    await panel.getByRole("tab", { name: "Connections" }).click();
    const focusConnection = panel.getByRole("button", { name: /^Focus connection / });
    await expect(focusConnection).toHaveCount(1);
    await expect(panel.getByRole("tabpanel")).toContainText("Shaft coupling");
    await focusConnection.click();
    await expect(page.getByRole("heading", { name: "SELECTED CONNECTION" })).toBeVisible();

    await panel.getByRole("tab", { name: "Spatial" }).click();
    await expect(panel.getByRole("tabpanel")).toContainText("Overall assembly dimensions");
    await expect(panel.getByRole("tabpanel")).toContainText("X");
    await expect(panel.getByRole("tabpanel")).toContainText("cm");

    await panel.getByRole("tab", { name: "Compatibility" }).click();
    await expect(panel.getByRole("tabpanel")).toContainText("Electrical checks");
    await expect(panel.getByRole("tabpanel")).toContainText("Mechanical checks");
    await expect(panel.getByRole("tabpanel")).toContainText("Component-role checks");
    await expect(panel.getByRole("tabpanel")).toContainText("Missing specification information");

    await panel.getByRole("tab", { name: "Issues" }).click();
    const alignmentIssue = panel
      .getByTestId("studio-issue")
      .filter({ hasText: "Connection points are not aligned" });
    await expect(alignmentIssue).toHaveCount(1);
    await alignmentIssue
      .getByRole("button", { name: /Connection points are not aligned/ })
      .click();
    await expect(alignmentIssue).toContainText(
      "FORGE measured the distance between the two connected points",
    );
    await expect(alignmentIssue).toContainText("Suggested action:");
    await expect(alignmentIssue.getByTestId("studio-apply-adjustment")).toBeVisible();
    await expect(page.getByTestId("studio-focus-indicator")).toBeVisible();
    await expect(panel.getByRole("tab", { name: "Issues" })).toHaveAttribute(
      "aria-selected",
      "true",
    );

    // Return to selection clears the focus highlight without changing the design.
    await page.getByTestId("studio-return-to-selection").click();
    await expect(page.getByTestId("studio-focus-indicator")).toHaveCount(0);

    // Apply the calculated alignment adjustment, then undo it.
    await alignmentIssue
      .getByRole("button", { name: /Connection points are not aligned/ })
      .click();
    await alignmentIssue.getByTestId("studio-apply-adjustment").click();
    await expect
      .poll(async () => Number(await page.locator("#studio-position-x").inputValue()))
      .toBeGreaterThan(1);
    const adjustedX = Number(await page.locator("#studio-position-x").inputValue());
    expect(adjustedX).toBeLessThan(5);
    await expect(page.getByTestId("studio-adjustment-notice")).toContainText(
      "Applied suggested adjustment",
    );
    await page
      .getByTestId("studio-adjustment-notice")
      .getByRole("button", { name: "Undo" })
      .click();
    await expect(page.locator("#studio-position-x")).toHaveValue("8");
    await expect(page.getByTestId("studio-adjustment-notice")).toHaveCount(0);

    // Save and verify the connection and analysis snapshot are serialized.
    await studio.getByRole("button", { name: "Save design" }).click();
    await expectSaved(page);
    const savedProjects = await readProjects(page);
    const savedDesign = savedProjects.find((project) => project.id === linkedProject.id)?.studioDesign;
    expect(savedDesign?.connections).toHaveLength(1);
    const savedConnection = savedDesign?.connections?.[0];
    expect(savedConnection?.connectionType).toBe("shaft-coupling");
    expect(savedConnection?.sourcePointId).toMatch(/:shaft$/);
    expect(savedConnection?.targetPointId).toMatch(/:hub$/);
    expect(savedDesign?.lastAnalysis?.status).toBeTruthy();
    const savedMotor = savedDesign?.components.find(
      (part) => part.catalogComponentId === "pololu-3704-20d-100-1",
    );
    const savedWheel = savedDesign?.components.find(
      (part) => part.catalogComponentId === "pololu-3690-multi-hub-wheel",
    );
    expect(savedConnection?.sourceInstanceId).toBe(savedMotor?.id);
    expect(savedConnection?.targetInstanceId).toBe(savedWheel?.id);

    // Reload and confirm the connection is still present in analysis.
    await page.reload();
    await expect(studio).toBeVisible();
    await expect(studio.getByText("2 COMPONENTS", { exact: true })).toBeVisible();
    await studio.getByRole("button", { name: "Engineering analysis", exact: true }).click();
    const reloadedPanel = page.getByTestId("studio-analysis-panel");
    await expect(reloadedPanel).toBeVisible();
    await reloadedPanel.getByRole("tab", { name: "Connections" }).click();
    await expect(reloadedPanel.getByRole("button", { name: /^Focus connection / })).toHaveCount(1);
    await expect(reloadedPanel.getByRole("tabpanel")).toContainText("Shaft coupling");
  });

  test("blocks an incompatible connection and never creates it", async ({ page }) => {
    test.setTimeout(90_000);
    await seedProjects(page, [linkedProject]);
    await page.goto(`/projects/${linkedProject.id}`);
    await openStudioTab(page);

    const studio = page.getByRole("region", { name: "FORGE Studio 3D workspace" });
    const properties = page.getByRole("complementary", {
      name: "Design and component properties",
    });

    await addPartFromLibrary(page, {
      search: "20D Metal Gearmotor",
      rowText: "100:1 Gear Ratio",
      inspectName: /Inspect Pololu 20D Metal Gearmotor/,
    });
    await properties.getByRole("button", { name: "Use Motor mount connection point" }).click();
    await addPartFromLibrary(page, {
      search: "Multi-Hub Wheel",
      rowText: "Multi-Hub Wheel",
      inspectName: /Inspect Pololu Multi-Hub Wheel/,
    });
    await properties.getByRole("button", { name: "Use Wheel hub connection point" }).click();

    const proposal = page.getByTestId("studio-connection-proposal");
    await expect(proposal).toBeVisible();
    await expect(proposal.getByText("Incompatible", { exact: true })).toBeVisible();
    await expect(proposal).toContainText("This connection is incompatible and cannot be created.");
    await expect(proposal.getByRole("button", { name: "Confirm connection" })).toHaveCount(0);
    await expect(proposal.getByRole("button", { name: "Choose another point" })).toBeVisible();

    // Choosing another point resets only the target, so a valid flow can continue.
    await proposal.getByRole("button", { name: "Choose another point" }).click();
    await expect(proposal).not.toContainText("Wheel hub");
    await proposal.getByRole("button", { name: "Cancel" }).click();
    await expect(proposal).toHaveCount(0);
    await expect(
      page.getByRole("toolbar", { name: "Viewport tools" }).getByRole("button", {
        name: "Connection mode",
      }),
    ).toHaveAttribute("aria-pressed", "false");

    await studio.getByRole("button", { name: "Save design" }).click();
    await expectSaved(page);
    const stored = await readProjects(page);
    const savedDesign = stored.find((project) => project.id === linkedProject.id)?.studioDesign;
    expect(savedDesign?.components).toHaveLength(2);
    expect(savedDesign?.connections ?? []).toHaveLength(0);
  });

  test("reports overlapping placeholder components as an inspection warning and focuses them from the issues list", async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await seedProjects(page, [linkedProject]);
    await page.goto(`/projects/${linkedProject.id}`);
    await openStudioTab(page);

    const studio = page.getByRole("region", { name: "FORGE Studio 3D workspace" });
    const toolbar = page.getByRole("toolbar", { name: "Viewport tools" });
    const properties = page.getByRole("complementary", {
      name: "Design and component properties",
    });
    await addPartFromLibrary(page, {
      search: "Acrylic sheet",
      rowText: "Acrylic sheet (generic)",
      inspectName: /Inspect Acrylic sheet/,
    });
    await expect(
      properties.getByText("Acrylic sheet (generic)", { exact: true }),
    ).toBeVisible();
    async function setNumberField(selector: string, value: string): Promise<void> {
      const field = page.locator(selector);
      await field.click();
      await field.selectText();
      await field.press(value);
      await field.blur();
    }
    for (const selector of ["#studio-position-x", "#studio-position-y", "#studio-position-z"]) {
      await setNumberField(selector, "0");
    }
    await addPartFromLibrary(page, {
      search: "Balsa wood sheet",
      rowText: "Balsa wood sheet (generic)",
      inspectName: /Inspect Balsa wood sheet/,
    });
    await expect(
      properties.getByText("Balsa wood sheet (generic)", { exact: true }),
    ).toBeVisible();
    for (const selector of ["#studio-position-x", "#studio-position-y", "#studio-position-z"]) {
      await setNumberField(selector, "0");
    }
    await expect(page.locator("#studio-position-x")).toHaveValue("0");

    await toolbar.getByRole("button", { name: "Engineering analysis", exact: true }).click();
    const panel = page.getByTestId("studio-analysis-panel");
    await expect(panel.getByTestId("studio-analysis-status")).toBeVisible();
    await panel.getByRole("tab", { name: "Spatial" }).click();
    await expect(panel.getByRole("tabpanel")).toContainText("Overall assembly dimensions");
    await expect(panel.getByRole("tabpanel")).toContainText("overlap");

    await panel.getByRole("tab", { name: "Connections" }).click();
    await expect(panel.getByRole("tabpanel")).toContainText("Unconnected components");

    await panel.getByRole("tab", { name: "Issues" }).click();
    const overlapIssue = panel.getByTestId("studio-issue").filter({ hasText: "overlaps" }).first();
    await expect(overlapIssue).toBeVisible();
    await expect(overlapIssue).toHaveAttribute("data-issue-status", "warning");
    await overlapIssue.getByRole("button").first().click();
    await expect(overlapIssue).toContainText("bounding boxes");
    await expect(overlapIssue).toContainText("Suggested action:");
    await expect(overlapIssue.getByTestId("studio-apply-adjustment")).toHaveCount(0);
    await expect(page.getByTestId("studio-focus-indicator")).toBeVisible();
    await page.getByTestId("studio-return-to-selection").click();
    await expect(page.getByTestId("studio-focus-indicator")).toHaveCount(0);

    await studio.getByRole("button", { name: "Save design" }).click();
    await expectSaved(page);
  });

  test("snaps a dragged component to a compatible connection point when connection snapping is on, and leaves it free when off", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await seedProjects(page, [linkedProject]);
    await page.goto(`/projects/${linkedProject.id}`);
    await openStudioTab(page);

    const toolbar = page.getByRole("toolbar", { name: "Viewport tools" });
    await addPartFromLibrary(page, {
      search: "20D Metal Gearmotor",
      rowText: "100:1 Gear Ratio",
      inspectName: /Inspect Pololu 20D Metal Gearmotor/,
    });
    await addPartFromLibrary(page, {
      search: "Multi-Hub Wheel",
      rowText: "Multi-Hub Wheel",
      inspectName: /Inspect Pololu Multi-Hub Wheel/,
    });
    await expect(page.locator("#studio-position-x")).toHaveValue("8");
    await expect(page.locator("#studio-position-y")).toHaveValue("4");

    await expect(
      toolbar.getByRole("button", { name: "Toggle connection snapping" }),
    ).toHaveAttribute("aria-pressed", "true");
    await toolbar.getByRole("button", { name: "Toggle connection point visibility" }).click();
    await expect(
      toolbar.getByRole("button", { name: "Toggle connection point visibility" }),
    ).toHaveAttribute("aria-pressed", "true");
    await toolbar.getByRole("button", { name: "Toggle connection point visibility" }).click();
    await toolbar.getByRole("button", { name: "Move", exact: true }).click();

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
    async function dragWheelAlongX(): Promise<void> {
      const center = projectWorld(8, 4, 0);
      const xPoint = projectWorld(9, 4, 0);
      const axisLength = Math.hypot(xPoint.x - center.x, xPoint.y - center.y);
      const direction = {
        x: (xPoint.x - center.x) / axisLength,
        y: (xPoint.y - center.y) / axisLength,
      };
      const handle = { x: center.x + direction.x * 30, y: center.y + direction.y * 30 };
      await page.mouse.move(handle.x, handle.y);
      await page.mouse.down();
      await page.mouse.move(handle.x + direction.x * 28, handle.y + direction.y * 28, {
        steps: 10,
      });
      await expect(page.getByTestId("studio-live-spatial")).toBeVisible();
      await page.mouse.up();
    }

    await dragWheelAlongX();
    // Snapped to the motor shaft: position moves onto the shaft axis.
    const snappedX = Number(await page.locator("#studio-position-x").inputValue());
    const snappedY = Number(await page.locator("#studio-position-y").inputValue());
    expect(snappedX).toBeLessThan(5);
    expect(snappedY).toBeCloseTo(1, 1);

    await toolbar.getByRole("button", { name: "Undo" }).click();
    await expect(page.locator("#studio-position-x")).toHaveValue("8");
    await expect(page.locator("#studio-position-y")).toHaveValue("4");

    await toolbar.getByRole("button", { name: "Toggle connection snapping" }).click();
    await expect(
      toolbar.getByRole("button", { name: "Toggle connection snapping" }),
    ).toHaveAttribute("aria-pressed", "false");
    await toolbar.getByRole("button", { name: "Move", exact: true }).click();
    await dragWheelAlongX();
    const freeX = Number(await page.locator("#studio-position-x").inputValue());
    await expect(page.locator("#studio-position-y")).toHaveValue("4");
    expect(freeX).toBeGreaterThan(6);
  });

  test("keeps engineering analysis accessible on a mobile viewport without horizontal overflow", async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width: 390, height: 844 });
    await seedProjects(page, [linkedProject]);
    await page.goto(`/projects/${linkedProject.id}?tab=studio`);
    const studio = page.getByRole("region", { name: "FORGE Studio 3D workspace" });
    await expect(studio).toBeVisible();
    const overflow = () =>
      page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(await overflow()).toBeLessThanOrEqual(1);

    const analysisButton = studio.getByRole("button", {
      name: "Engineering analysis",
      exact: true,
    });
    await expect(analysisButton).toBeVisible();
    await analysisButton.click();
    const panel = page.getByTestId("studio-analysis-panel");
    await expect(panel).toBeVisible();
    await expect(panel.getByRole("tab", { name: "Overview" })).toBeVisible();
    await expect(panel.getByTestId("studio-analysis-status")).toBeVisible();
    expect(await overflow()).toBeLessThanOrEqual(1);
    await panel.getByRole("button", { name: "Close engineering analysis" }).click();
    await expect(panel).toHaveCount(0);
  });
});
