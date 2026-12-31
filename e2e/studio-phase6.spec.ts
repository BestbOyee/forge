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

function phase6Project(): EngineeringProject {
  return {
    ...structuredClone(linkedProject),
    id: "proj-phase6-e2e",
    title: "Phase 6 rover lab",
    budget: 100,
    studioDesign: null,
    studioSimulationRuns: [],
    designRevisions: undefined,
    designChangeHistory: undefined,
    updatedAt: "2026-12-31T09:00:00.000Z",
  } as EngineeringProject;
}

interface StudioAiRequestBody {
  message: string;
  designContext: {
    design: {
      designId: string;
      projectId: string;
      revision: number;
      discipline: string;
    };
    components: Array<{
      instanceId: string;
      catalogComponentId: string;
      name: string;
      position: { x: number; y: number; z: number };
    }>;
  };
}

const OPERATION_DEFAULTS = {
  instanceId: "",
  catalogComponentId: "",
  position: { x: 0, y: 0, z: 0 },
  rotation: { x: 0, y: 0, z: 0 },
  scale: 1,
  configuration: [],
  sourceInstanceId: "",
  targetInstanceId: "",
  sourcePointId: "",
  targetPointId: "",
  connectionType: "",
  connectionId: "",
  groupId: "",
  groupName: "",
  instanceIds: [],
};

test.describe("FORGE Studio Phase 6 AI engineering assistant", () => {
  test("analyzes the real assembly, previews an improvement in 3D, applies it as a new revision, and persists it after refresh", async ({
    page,
  }) => {
    test.setTimeout(180_000);
    const hydrationErrors: string[] = [];
    page.on("console", (message) => {
      if (message.type() === "error" && /hydrat/i.test(message.text())) {
        hydrationErrors.push(message.text());
      }
    });

    const project = phase6Project();
    await seedProjects(page, [project]);

    const aiRequests: StudioAiRequestBody[] = [];
    await page.route("**/api/ai/studio-assistant", async (route) => {
      const body = route.request().postDataJSON() as StudioAiRequestBody;
      aiRequests.push(body);
      const components = body.designContext.components;
      const first = components[0];
      const battery = components.find((component) =>
        component.catalogComponentId.includes("lipo"),
      ) ?? first;

      if (body.message === "Analyze my current design.") {
        const last = components[components.length - 1] ?? first;
        await route.fulfill({
          json: {
            reply: {
              content: `You currently have ${components.length} components. ${first.name} is instance ${first.instanceId}, and ${last.name} is instance ${last.instanceId}. The battery ${battery.instanceId} sits at x ${battery.position.x}, y ${battery.position.y}, z ${battery.position.z} cm. This is a preliminary assembly, not a physically validated design.`,
              claims: [
                {
                  statement: `${first.name} is placed as ${first.instanceId}.`,
                  level: "VERIFIED",
                  basis: "design context",
                },
                {
                  statement: `The battery position is ${battery.position.x}, ${battery.position.y}, ${battery.position.z} cm.`,
                  level: "VERIFIED",
                  basis: "design context",
                },
              ],
              referencedInstanceIds: components.map((component) => component.instanceId),
              clarifyingQuestions: [],
              proposal: null,
            },
          },
        });
        return;
      }

      const revision = body.designContext.design.revision;
      await route.fulfill({
        json: {
          reply: {
            content: `I proposed moving the battery ${battery.instanceId} to the chassis center and adding a front HC-SR04 distance sensor. The estimated mass and cost come from catalog values where available, and the sensor clearance still needs a physical check.`,
            claims: [
              {
                statement: "The move keeps the battery on the same assembly.",
                level: "ASSUMED",
                basis: "proposal assumption",
              },
              {
                statement: "hc-sr04 is a real catalog component.",
                level: "VERIFIED",
                basis: "search_component_catalog",
              },
            ],
            referencedInstanceIds: [battery.instanceId],
            clarifyingQuestions: [],
            proposal: {
              id: `proposal-e2e-${revision}`,
              projectId: body.designContext.design.projectId,
              baseDesignId: body.designContext.design.designId,
              baseRevision: revision,
              mode: "modify",
              title: "Improve the rover balance and sensing",
              description: "Center the battery and add a forward-facing ultrasonic sensor.",
              rationale:
                "Moving the battery toward the center reduces the rear-biased layout, and the HC-SR04 adds distance sensing for obstacle detection.",
              discipline: body.designContext.design.discipline,
              assumptions: ["Flat indoor floor", "Battery is charged"],
              unresolvedRequirements: ["Camera not selected yet"],
              warnings: ["The new sensor position has not been validated for clearance."],
              components: [],
              connections: [],
              groups: [],
              operations: [
                {
                  ...OPERATION_DEFAULTS,
                  id: "op-1",
                  type: "move-component",
                  summary: "Move the battery to the chassis center",
                  instanceId: battery.instanceId,
                  position: { x: 0, y: 0, z: 0 },
                },
                {
                  ...OPERATION_DEFAULTS,
                  id: "op-2",
                  type: "add-component",
                  summary: "Add a front ultrasonic sensor",
                  instanceId: "ai-sensor-front",
                  component: {
                    id: "ai-sensor-front",
                    catalogComponentId: "hc-sr04",
                    position: { x: 0, y: 4, z: 12 },
                    rotation: { x: 0, y: 0, z: 0 },
                    scale: 1,
                    modelReference: null,
                  },
                },
              ],
              createdAt: "2026-12-31T12:00:00.000Z",
            },
          },
        },
      });
    });

    await page.goto(`/projects/${project.id}`);
    await openStudioTab(page);
    await expect(page.getByTestId("studio-header-design-summary")).toContainText("0 placed");

    await addPartFromLibrary(page, {
      search: "3.7 V 2000",
      rowText: "Adafruit 2011",
      inspectName: /Inspect Lithium-ion polymer battery/,
    });
    await addPartFromLibrary(page, {
      search: "Uno",
      rowText: "Arduino Uno",
      inspectName: /Inspect Arduino Uno/,
    });
    await addPartFromLibrary(page, {
      search: "3702",
      rowText: "63:1 Gear Ratio",
      inspectName: /Inspect Pololu 20D Metal Gearmotor/,
    });
    await expect
      .poll(async () => (await storedProject(page, project.id)).studioDesign?.components.length ?? 0)
      .toBe(3);
    const beforeAi = await storedProject(page, project.id);
    const beforeRevision = beforeAi.studioDesign?.revision ?? 1;
    const beforeComponentIds = (beforeAi.studioDesign?.components ?? []).map((item) => item.id);
    const beforeRevisionsCount = beforeAi.designRevisions?.length ?? 0;

    // Open the AI assistant from the existing Studio workspace.
    await page.getByTestId("studio-ai-toggle").click();
    const assistant = page.getByRole("complementary", { name: "AI Engineering Assistant" });
    await expect(assistant).toBeVisible();
    await expect(page.getByTestId("studio-ai-context-indicator")).toContainText("Phase 6 rover lab");
    await expect(page.getByTestId("studio-ai-context-indicator")).toContainText("Rev");
    await expect(page.getByTestId("studio-ai-context-indicator")).toContainText("3 components");
    for (const prompt of [
      "Analyze my current design.",
      "Generate a design from an idea.",
      "Improve my current assembly.",
      "Check component compatibility.",
      "Explain how my design works.",
    ]) {
      await expect(page.getByRole("button", { name: prompt })).toBeVisible();
    }

    // Ask the assistant to analyze the actual assembly.
    await page.getByRole("button", { name: "Analyze my current design." }).click();
    const analyzeMessage = assistant.getByTestId("studio-ai-message-assistant").first();
    await expect(analyzeMessage).toBeVisible();
    await expect(analyzeMessage).toContainText(firstComponentName(aiRequests, 0, 0));
    await expect(analyzeMessage).toContainText(beforeComponentIds[beforeComponentIds.length - 1]);
    expect(aiRequests).toHaveLength(1);
    expect(aiRequests[0].message).toBe("Analyze my current design.");
    expect(aiRequests[0].designContext.design.revision).toBe(beforeRevision);
    expect(aiRequests[0].designContext.components.map((component) => component.instanceId)).toEqual(
      beforeComponentIds,
    );
    await expect(analyzeMessage.getByText("VERIFIED").first()).toBeVisible();

    // Referenced component chips select and highlight the real instance in the viewport.
    const referencedChips = analyzeMessage.getByTestId("studio-ai-referenced-component");
    await expect(referencedChips).toHaveCount(3);
    await expect(referencedChips.first()).toContainText(/Lithium-ion polymer battery/i);
    await referencedChips.first().click();
    await expect(page.getByTestId("studio-ai-highlight-indicator")).toContainText(
      "AI highlighted 1 component",
    );
    await page.getByTestId("studio-ai-highlight-indicator").getByRole("button", { name: "Clear highlight" }).click();
    await expect(page.getByTestId("studio-ai-highlight-indicator")).toHaveCount(0);

    // Ask for an improvement; the assistant returns a structured modification proposal.
    await page.getByLabel("Message FORGE AI").fill("Improve my current assembly.");
    await page.getByRole("button", { name: "Send" }).click();
    const proposalCard = page.getByTestId("studio-ai-proposal");
    await expect(proposalCard).toBeVisible();
    await expect(proposalCard).toContainText("Improve the rover balance and sensing");
    await expect(proposalCard).toContainText("Modification");
    await expect(proposalCard).toContainText("Operations (2/2)");
    await expect(proposalCard).toContainText("HC-SR04");
    await expect(proposalCard).toContainText("Flat indoor floor");
    await expect(proposalCard).toContainText("Camera not selected yet");
    await expect(proposalCard).toContainText("The new sensor position has not been validated for clearance.");
    expect(aiRequests).toHaveLength(2);
    expect(aiRequests[1].message).toBe("Improve my current assembly.");
    expect(aiRequests[1].designContext.design.revision).toBe(beforeRevision);

    // Preview renders in the 3D viewport while the authoritative design stays unchanged.
    await expect(page.getByTestId("studio-ai-preview-banner")).toBeVisible();
    await expect(page.getByTestId("studio-ai-preview-banner")).toContainText("AI proposal preview");
    await expect(page.getByTestId("studio-ai-preview-banner")).toContainText("4 components");
    const storedDuringPreview = await storedProject(page, project.id);
    expect(storedDuringPreview.studioDesign?.components.map((item) => item.id)).toEqual(beforeComponentIds);
    expect(storedDuringPreview.studioDesign?.revision ?? 1).toBe(beforeRevision);

    // Apply the proposal; the authoritative design updates, saves, and gets a new revision.
    await proposalCard.getByRole("button", { name: "Apply design" }).click();
    await expect(page.getByTestId("studio-ai-notice")).toContainText(/Proposal applied/);
    await expect(page.getByTestId("studio-ai-proposal")).toHaveCount(0);
    await expect(page.getByTestId("studio-ai-preview-banner")).toHaveCount(0);
    await expect(page.getByTestId("studio-save-status")).toHaveText("Saved.");
    await expect(page.getByTestId("studio-ai-context-indicator")).toContainText("4 components");

    const applied = await storedProject(page, project.id);
    expect(applied.studioDesign?.components).toHaveLength(4);
    expect(applied.studioDesign?.components.some((item) => item.id === "ai-sensor-front")).toBe(true);
    expect(
      applied.studioDesign?.components.find((item) => item.id === beforeComponentIds[0])?.position,
    ).toEqual({ x: 0, y: 0, z: 0 });
    const appliedRevision = applied.studioDesign?.revision ?? 1;
    expect(appliedRevision).toBeGreaterThan(beforeRevision);
    expect(applied.designRevisions?.length ?? 0).toBeGreaterThan(beforeRevisionsCount);
    await expect(page.getByTestId("studio-change-summary")).toContainText(`Revision ${appliedRevision}`);

    // The applied proposal is one history step: undo restores the old assembly and redo restores the proposal.
    await page.getByRole("button", { name: "Undo" }).first().click();
    await expect(page.getByTestId("studio-header-design-summary")).toContainText("3 placed");
    await page.getByRole("button", { name: "Redo" }).first().click();
    await expect(page.getByTestId("studio-header-design-summary")).toContainText("4 placed");
    await expect(page.getByTestId("studio-save-status")).toHaveText("Saved.");
    const afterUndoRedo = await storedProject(page, project.id);
    expect(afterUndoRedo.studioDesign?.components).toHaveLength(4);
    expect(afterUndoRedo.studioDesign?.components.some((item) => item.id === "ai-sensor-front")).toBe(true);
    const finalRevision = afterUndoRedo.studioDesign?.revision ?? 1;

    // Refresh and verify the updated design persists and the assistant sees the new revision.
    await page.reload();
    await openStudioTab(page);
    await expect(page.getByTestId("studio-header-design-summary")).toContainText("4 placed");
    const afterReload = await storedProject(page, project.id);
    expect(afterReload.studioDesign?.components).toHaveLength(4);
    expect(afterReload.studioDesign?.components.some((item) => item.id === "ai-sensor-front")).toBe(true);
    expect(afterReload.studioDesign?.revision).toBe(finalRevision);
    await page.getByTestId("studio-ai-toggle").click();
    await expect(page.getByTestId("studio-ai-context-indicator")).toContainText("4 components");
    await expect(page.getByTestId("studio-ai-context-indicator")).toContainText(`Rev ${finalRevision}`);
    expect(hydrationErrors).toEqual([]);
  });
});

function firstComponentName(
  requests: StudioAiRequestBody[],
  requestIndex: number,
  componentIndex: number,
): string {
  return requests[requestIndex]?.designContext.components[componentIndex]?.name ?? "";
}
