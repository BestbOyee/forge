import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ComponentExplorer } from "@/components/catalog/component-explorer";
import { ComponentDetail } from "@/components/catalog/component-detail";
import { ComponentComparison } from "@/components/catalog/component-comparison";
import { ProjectWorkspace } from "@/components/projects/project-workspace";
import { openAdvancedTool } from "./ui-helpers";
import { CATALOG_COMPONENTS } from "@/lib/catalog/data";
import { createProjectComponentFromCatalog } from "@/lib/catalog/project-link";
import {
  applyBlueprintToProject,
  createProjectFromInterpretation,
} from "@/lib/projects/workflow";
import { getProjectRepository } from "@/lib/storage/project-repository";
import type { EngineeringBlueprint } from "@/types/engineering";
import type { EngineeringProject, ProjectIdeaRequest } from "@/types/project";
import { validIdeaRequest, validInterpretation } from "./fixtures";

const searchParamsState = vi.hoisted(() => ({ params: new URLSearchParams() }));

vi.mock("next/navigation", () => ({
  useSearchParams: () => searchParamsState.params,
  usePathname: () => "/components/compare",
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
    refresh: vi.fn(),
    back: vi.fn(),
    forward: vi.fn(),
    prefetch: vi.fn(),
  }),
}));

function catalogItem(id: string) {
  const found = CATALOG_COMPONENTS.find((component) => component.id === id);
  if (!found) throw new Error(`Missing catalog fixture ${id}`);
  return found;
}

function makePhase3Project(): EngineeringProject {
  const request: ProjectIdeaRequest = {
    ...validIdeaRequest,
    budget: 200,
    availableTools: ["Multimeter", "Soldering iron"],
    availableMaterials: ["Electrical tape"],
    availableSoftware: ["Arduino IDE"],
    availableTime: { hoursPerWeek: 5, weeks: 8, totalHours: 40 },
  };
  const make = (id: string, catalogId: string, subsystemId: string) =>
    createProjectComponentFromCatalog({
      id,
      catalog: catalogItem(catalogId),
      subsystemId,
    });
  const components = [
    make("bat", "lipo-3v7-2000mah", "power"),
    make("uno", "arduino-uno-r3", "control"),
    make("wires", "generic-jumper-wires", "control"),
  ];
  const blueprint: EngineeringBlueprint = {
    objective: "Build a small battery-powered microcontroller prototype safely.",
    systemOverview: "A battery, microcontroller, and wiring.",
    subsystems: [
      {
        id: "power",
        name: "Power",
        description: "Battery power.",
        function: "Store and deliver power.",
        componentIds: ["bat"],
        dependencies: [],
      },
      {
        id: "control",
        name: "Control",
        description: "Controller and wiring.",
        function: "Run the project logic.",
        componentIds: ["uno", "wires"],
        dependencies: ["power"],
      },
    ],
    components,
    requiredTools: ["Multimeter", "Soldering iron"],
    requiredMaterials: ["Electrical tape"],
    requiredSoftware: ["Arduino IDE"],
    requiredSkills: ["Basic programming"],
    stages: [
      {
        id: "stage-1",
        title: "Assemble the prototype",
        description: "Connect power and controller.",
        prerequisites: [],
        requiredComponents: ["bat", "uno", "wires"],
        completionCriteria: ["The board powers on safely."],
        expectedResult: "A powered controller.",
        estimatedDuration: "4 hours",
        estimatedDurationHours: 4,
        phase: "construction",
        status: "not-started",
      },
    ],
    estimatedDifficulty: "low",
    technicalRisks: [],
    testingObjectives: [],
    safetyNotes: ["Check polarity before applying power."],
    safetyStatus: "standard",
    assumptions: [],
    unverifiedItems: [],
    estimatedTotalHours: 4,
  };
  const interpreted = createProjectFromInterpretation({
    id: "ui-phase3-project",
    request,
    interpretation: validInterpretation,
    now: "2026-12-28T10:00:00.000Z",
  });
  return applyBlueprintToProject(interpreted, blueprint, { now: "2026-12-28T10:00:00.000Z" });
}

describe("Component Explorer", () => {
  it("searches, filters, sorts, and starts a comparison without any cart", async () => {
    const user = userEvent.setup();
    render(<ComponentExplorer />);

    const showing = screen.getByText(/matching components/);
    expect(showing).toHaveTextContent(
      `Showing 1–24 of ${CATALOG_COMPONENTS.length} matching components (${CATALOG_COMPONENTS.length} total)`,
    );
    expect(screen.queryByText(/add to cart/i)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /buy/i })).not.toBeInTheDocument();

    const search = screen.getByLabelText("Search components by name, manufacturer, or model");
    await user.type(search, "BME280");
    expect(screen.getByRole("link", { name: /BME280/ })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Arduino Uno Rev3" })).not.toBeInTheDocument();

    await user.clear(search);
    await user.selectOptions(screen.getByLabelText("Verification status"), "unverified");
    expect(screen.queryByRole("link", { name: /BME280/ })).not.toBeInTheDocument();
    expect(screen.getAllByText("Unverified").length).toBeGreaterThan(0);
    expect(screen.getByText(/unverified generic/i)).toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText("Verification status"), "all");
    await user.selectOptions(screen.getByLabelText("Supported interface or protocol"), "WiFi");
    expect(screen.queryByRole("link", { name: /BME280/ })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: /ESP32-DevKitC V4/ })).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText("Supported interface or protocol"), "all");

    await user.selectOptions(screen.getByLabelText("Engineering discipline"), "environmental");
    expect(screen.getByRole("button", { name: /^Clear 1 filter/ })).toBeInTheDocument();
    await user.type(search, "SHT31");
    expect(screen.getByRole("link", { name: /SHT31-DIS-B/ })).toBeInTheDocument();
    await user.clear(search);

    await user.selectOptions(screen.getByLabelText("Engineering discipline"), "all");
    await user.selectOptions(screen.getByLabelText("Sort components"), "verification");
    const cards = screen.getAllByRole("article");
    expect(within(cards[0]).getByText("Verified")).toBeInTheDocument();

    await user.click(screen.getByRole("checkbox", { name: "Compare Arduino Uno Rev3" }));
    expect(screen.getByText(/Select one more part with the same purpose/)).toBeInTheDocument();
    await user.click(screen.getByRole("checkbox", { name: "Compare Raspberry Pi Pico" }));
    const compareLink = screen.getByRole("link", { name: "Compare selected" });
    expect(compareLink.getAttribute("href")).toContain("/components/compare?ids=");
    expect(compareLink.getAttribute("href")).toContain("arduino-uno-r3");
    expect(compareLink.getAttribute("href")).toContain("raspberry-pi-pico");
  });

  it("handles an empty search result without inventing components", async () => {
    const user = userEvent.setup();
    render(<ComponentExplorer />);
    await user.type(
      screen.getByLabelText("Search components by name, manufacturer, or model"),
      "zzzz-not-a-part",
    );
    expect(screen.getByText("No components match those filters")).toBeInTheDocument();
    expect(screen.queryAllByRole("article")).toHaveLength(0);
  });
});

describe("Component detail page", () => {
  it("shows purposes, student-friendly specs, verification, sources, and advanced disclosure", () => {
    render(<ComponentDetail component={catalogItem("bme280")} />);
    expect(
      screen.getByRole("heading", {
        level: 1,
        name: "Bosch Sensortec BME280 temperature, humidity and pressure sensor",
      }),
    ).toBeInTheDocument();
    expect(screen.getByText("What it does")).toBeInTheDocument();
    expect(screen.getByText("Technical specifications")).toBeInTheDocument();
    expect(screen.getByText("1.71–3.6 V")).toBeInTheDocument();
    expect(screen.getByText(/Too little can cause resets or wrong readings/i)).toBeInTheDocument();
    expect(screen.getAllByText("Verified").length).toBeGreaterThan(0);
    const sourceLink = screen
      .getAllByRole("link")
      .find((link) => link.getAttribute("href")?.includes("bosch-sensortec.com"));
    expect(sourceLink).toBeTruthy();
    expect(screen.getByText(/Advanced specifications/)).toBeInTheDocument();
    expect(screen.getByText(/No verified price recorded/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Compare with another/i })).toHaveAttribute(
      "href",
      expect.stringContaining("/components/compare?ids="),
    );
  });

  it("keeps unverified generic records clearly marked as unknown with no invented specifications", () => {
    render(<ComponentDetail component={catalogItem("generic-jumper-wires")} />);
    expect(screen.getByText("Unverified generic record")).toBeInTheDocument();
    expect(screen.getByText(/No structured specifications are recorded/i)).toBeInTheDocument();
    expect(screen.getByText(/No verified price recorded/)).toBeInTheDocument();
    expect(screen.getByText(/No source URL is stored/i)).toBeInTheDocument();
  });
});

describe("Component comparison", () => {
  beforeEach(() => {
    searchParamsState.params = new URLSearchParams();
    window.localStorage.clear();
  });

  it("compares parts side by side, marks missing values unavailable, and evaluates project-dependent fit", async () => {
    const project = makePhase3Project();
    await getProjectRepository().save(project);
    const user = userEvent.setup();
    render(<ComponentComparison />);

    const arduino = screen.getByRole("checkbox", { name: /Arduino Uno Rev3/ });
    const pico = screen.getByRole("checkbox", { name: /^Raspberry Pi Pico(?! W)/ });
    await user.click(arduino);
    await user.click(pico);

    expect(screen.getByRole("heading", { name: "Side-by-side technical comparison" })).toBeInTheDocument();
    expect(screen.getAllByText("5 V").length).toBeGreaterThan(0);
    expect(screen.getAllByText("1.8–5.5 V").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Unavailable").length).toBeGreaterThan(0);
    expect(screen.getAllByText(/universal winner/i).length).toBeGreaterThan(0);

    // Before a project is chosen, no universal recommendation is made.
    expect(screen.queryByText(/fits best on the deterministic checks/i)).not.toBeInTheDocument();

    const projectSelect = screen.getByLabelText("Check fit with a project (optional)");
    await waitFor(() => {
      expect(screen.getByRole("option", { name: project.title })).toBeInTheDocument();
    });
    await user.selectOptions(projectSelect, project.id);

    expect(
      await screen.findByText(new RegExp(`For "${project.title}", Raspberry Pi Pico fits best`, "i")),
    ).toBeInTheDocument();
    expect(screen.getAllByText(/Best fit for this project/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/not a universal winner/i).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Simulated in place of/i).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Currently selected as/i).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/does not change your project/i).length).toBeGreaterThan(0);
  });

  it("asks for at least two parts instead of comparing a single component", () => {
    searchParamsState.params = new URLSearchParams("ids=arduino-uno-r3");
    render(<ComponentComparison />);
    expect(screen.getByText("Pick at least two components")).toBeInTheDocument();
    expect(screen.getByText(/Select at least one more part/i)).toBeInTheDocument();
  });
});

describe("Workspace compatibility workflow", () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.history.replaceState(null, "", "/projects/ui-phase3-project");
    searchParamsState.params = new URLSearchParams();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("shows compatibility results, applies a supported change, and restores the previous configuration", async () => {
    await getProjectRepository().save(makePhase3Project());
    const user = userEvent.setup();
    render(<ProjectWorkspace projectId="ui-phase3-project" />);

    await screen.findByRole("heading", { level: 1, name: validInterpretation.title });
    expect(screen.getByRole("tab", { name: /^Resources/ })).toBeInTheDocument();

    await openAdvancedTool(user, /^Compatibility/);
    expect(screen.getByText("Component compatibility")).toBeInTheDocument();
    expect(screen.getByText("Compatibility summary")).toBeInTheDocument();
    expect(screen.getAllByText("Power supply for Arduino Uno Rev3").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Suggested changes").length).toBeGreaterThan(0);
    expect(screen.getByRole("img", { name: /Component relationship map for 3 components/i })).toBeInTheDocument();

    const changeCard = screen.getByRole("article", {
      name: /Suggested change: Modify power system: add/i,
    });
    const applyButton = within(changeCard).getByRole("button", { name: /Apply this change/i });
    expect(screen.getAllByText(/Nothing changes until you click Apply/i).length).toBeGreaterThan(0);
    await user.click(applyButton);

    await waitFor(async () => {
      const saved = await getProjectRepository().get("ui-phase3-project");
      expect(saved?.blueprint?.components.some((component) => component.catalogComponentId === "adafruit-5v-2a-power-supply")).toBe(true);
      expect(saved?.componentHistory).toHaveLength(1);
    });
    const saved = await getProjectRepository().get("ui-phase3-project");
    expect(saved?.compatibility?.summary.incompatible).toBe(0);
    expect(saved?.feasibility?.compatibilityAssessment?.status).not.toBe("conflict");
    expect(saved?.componentHistory?.[0].kind).toBe("apply-alternative");

    // The components tab shows history and restores the earlier configuration.
    await openAdvancedTool(user, /^Components/);
    expect(screen.getByText("Component change history (1)")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Restore this configuration/i }));
    await waitFor(async () => {
      const restored = await getProjectRepository().get("ui-phase3-project");
      expect(restored?.blueprint?.components.map((component) => component.id)).toEqual([
        "bat",
        "uno",
        "wires",
      ]);
      expect(restored?.componentHistory).toHaveLength(2);
    });
  });

  it("warns before removing a component that others depend on and allows keeping it", async () => {
    await getProjectRepository().save(makePhase3Project());
    const user = userEvent.setup();
    render(<ProjectWorkspace projectId="ui-phase3-project" />);
    await screen.findByRole("heading", { level: 1, name: validInterpretation.title });
    await openAdvancedTool(user, /^Components/);

    await user.click(screen.getByRole("button", { name: /^Remove Lithium-ion polymer battery/i }));
    expect(screen.getByText(/Other parts depend on it/i)).toBeInTheDocument();
    expect(screen.getAllByText(/only power source or regulator/i).length).toBeGreaterThan(0);

    await user.click(screen.getByRole("button", { name: /Keep component/i }));
    expect(screen.queryByText(/Other parts depend on it/i)).not.toBeInTheDocument();
    const unchanged = await getProjectRepository().get("ui-phase3-project");
    expect(unchanged?.blueprint?.components).toHaveLength(3);
    expect(unchanged?.componentHistory).toEqual([]);

    await user.click(screen.getByRole("button", { name: /^Remove Lithium-ion polymer battery/i }));
    await user.click(screen.getByRole("button", { name: /Remove anyway/i }));
    await waitFor(async () => {
      const saved = await getProjectRepository().get("ui-phase3-project");
      expect(saved?.blueprint?.components.map((component) => component.id)).toEqual(["uno", "wires"]);
      expect(saved?.componentHistory?.[0].kind).toBe("remove-component");
    });
  });

  it("shows the extended relationship map in the architecture tab", async () => {
    await getProjectRepository().save(makePhase3Project());
    const user = userEvent.setup();
    render(<ProjectWorkspace projectId="ui-phase3-project" />);
    await screen.findByRole("heading", { level: 1, name: validInterpretation.title });
    await openAdvancedTool(user, /^System Architecture/);
    expect(screen.getByRole("img", { name: /Component relationship map/i })).toBeInTheDocument();
    expect(screen.getByText("Component relationship map")).toBeInTheDocument();
    expect(screen.getAllByText(/Cross-subsystem|Power supply for|Battery/i).length).toBeGreaterThan(0);
  });
});
