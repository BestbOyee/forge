import { beforeEach, describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { ProjectBlueprintView } from "@/components/workflow/project-blueprint-view";
import { ProjectReportView } from "@/components/build/project-report-view";
import { generateProjectBuildBlueprint } from "@/lib/blueprint/workflow";
import { selectCatalogComponentForProject } from "@/lib/projects/workflow";
import { createExperiment, saveExperimentToProject } from "@/lib/simulation/experiments";
import { defaultParameterValues, requireSimulationDefinition } from "@/lib/simulation/engine";
import { addMeasurement } from "@/lib/build/measurements";
import { createSimulationComparison } from "@/lib/build/comparisons";
import { getProjectRepository } from "@/lib/storage/project-repository";
import { makeProject } from "./fixtures";

const TIME = "2026-12-28T12:00:00.000Z";
const LATER = "2026-12-28T12:30:00.000Z";

function linkedProject() {
  let project = makeProject();
  project = selectCatalogComponentForProject(project, "comp-mcu", "arduino-uno-r3", TIME);
  project = selectCatalogComponentForProject(project, "comp-sensor", "hc-sr04", TIME);
  return generateProjectBuildBlueprint(project, TIME);
}

describe("Phase 11 evidence UI", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("shows component price and specification sources plus evidence labels in the blueprint", () => {
    render(<ProjectBlueprintView project={linkedProject()} />);
    expect(screen.getByText("Evidence and confidence labels")).toBeInTheDocument();
    expect(screen.getAllByText(/Price source:/i).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Specification source:/i).length).toBeGreaterThan(0);
    expect(
      screen.getAllByRole("link").some((link) =>
        link.getAttribute("href")?.includes("docs.arduino.cc"),
      ),
    ).toBe(true);
    expect(screen.getAllByText(/No verifiable source recorded/i).length).toBeGreaterThan(0);
    expect(screen.getAllByText("Verified").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Unknown").length).toBeGreaterThan(0);
  });

  it("renders the report evidence summary, source links, comparison visuals, and limitations", async () => {
    let project = linkedProject();
    const experiment = createExperiment({
      simulationId: "dc-motor",
      name: "6 V baseline",
      parameters: defaultParameterValues(requireSimulationDefinition("dc-motor")),
      projectId: project.id,
      projectTitle: project.title,
      now: TIME,
    });
    project = saveExperimentToProject(project, experiment);
    const predicted = experiment.result.outputs.find(
      (output) => output.id === "steadyStateSpeedRpm" || output.unit === "rpm",
    )!;
    const measured = addMeasurement(
      project,
      {
        name: "Shaft speed",
        kind: "motor-speed",
        value: (predicted.value as number) * 0.7,
        unit: "rpm",
        mode: "steady-state",
        valueKind: "measured",
        conditions: "6 V no-load bench",
      },
      LATER,
    );
    project = measured.project;
    project = createSimulationComparison(
      project,
      {
        experimentIds: [experiment.id],
        measurementIds: [measured.measurement.id],
        conditionsEquivalent: "yes",
        conditionNotes: "Same supply and bench.",
      },
      LATER,
    ).project;
    await getProjectRepository().save(project);

    render(<ProjectReportView projectId={project.id} />);
    expect(
      await screen.findByRole("heading", { level: 1, name: project.title }),
    ).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Evidence and confidence summary" })).toBeInTheDocument();
    expect(screen.getByText("Component evidence, prices, and sources")).toBeInTheDocument();
    expect(screen.getAllByText(/Measured vs predicted \(same unit/i).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Remaining limitations/i).length).toBeGreaterThan(0);
    expect(screen.getByText(/Possible explanations \(not confirmed causes\)/i)).toBeInTheDocument();
    expect(
      screen.getAllByRole("link").some((link) =>
        link.getAttribute("href")?.includes("docs.arduino.cc"),
      ),
    ).toBe(true);
    expect(screen.getAllByText(/Large difference/i).length).toBeGreaterThan(0);
  });
});
