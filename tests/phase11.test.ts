import { describe, expect, it } from "vitest";
import type { EngineeringProject } from "@/types/project";
import type { MeasurementRecord } from "@/types/build";
import type { EngineeringExperiment } from "@/types/simulation";
import {
  buildSimulationComparison,
  comparisonDeviationLevel,
  createSimulationComparison,
} from "@/lib/build/comparisons";
import { addMeasurement } from "@/lib/build/measurements";
import { ensureBuildWorkspace } from "@/lib/build/workspace";
import { buildProjectReport } from "@/lib/build/report";
import { createPhysicalTest, recordTestResult } from "@/lib/build/tests";
import { createExperiment, saveExperimentToProject } from "@/lib/simulation/experiments";
import { defaultParameterValues, requireSimulationDefinition } from "@/lib/simulation/engine";
import {
  catalogEvidenceConfidence,
  componentEvidenceConfidence,
  componentPriceConfidence,
  simulationParameterConfidence,
} from "@/lib/engineering/labels";
import { getCatalogComponent } from "@/lib/catalog/data";
import { CatalogComponent } from "@/types/catalog";
import {
  generateProjectBuildBlueprint,
} from "@/lib/blueprint/workflow";
import {
  selectCatalogComponentForProject,
} from "@/lib/projects/workflow";
import { makeProject } from "./fixtures";

const TIME = "2026-12-28T12:00:00.000Z";
const LATER = "2026-12-28T12:30:00.000Z";

function temperatureExperiment(): EngineeringExperiment {
  const base = createExperiment({
    simulationId: "dc-motor",
    name: "Temperature check",
    parameters: defaultParameterValues(requireSimulationDefinition("dc-motor")),
    projectId: "p1",
    projectTitle: "Test project",
    now: TIME,
  });
  return {
    ...base,
    result: {
      ...base.result,
      outputs: [
        {
          id: "steadyStateTemperature",
          label: "Steady-state temperature",
          value: 68,
          unit: "°F",
        },
      ],
    },
    createdAt: TIME,
    updatedAt: LATER,
  };
}

function temperatureMeasurement(overrides: Partial<MeasurementRecord> = {}): MeasurementRecord {
  return {
    id: "meas-temp",
    projectId: "p1",
    name: "Motor winding temperature",
    kind: "temperature",
    value: 30,
    unit: "°C",
    canonicalValue: 303.15,
    canonicalUnit: "K",
    dimension: "temperature",
    timestamp: LATER,
    subsystemId: null,
    subsystemName: null,
    componentId: null,
    componentName: null,
    method: "Thermocouple attached to housing",
    instrument: "Digital thermometer",
    conditions: "Room 22 °C, 6 V supply, steady state after 5 min",
    notes: "",
    uncertainty: "±1 °C",
    valueKind: "measured",
    mode: "steady-state",
    createdAt: TIME,
    updatedAt: TIME,
    ...overrides,
  };
}

function linkedProject(): EngineeringProject {
  let project = makeProject();
  project = selectCatalogComponentForProject(project, "comp-mcu", "arduino-uno-r3", TIME);
  project = selectCatalogComponentForProject(project, "comp-sensor", "hc-sr04", TIME);
  return generateProjectBuildBlueprint(project, TIME);
}

function addMotorExperiment(project: EngineeringProject, name = "6 V baseline") {
  const experiment = createExperiment({
    simulationId: "dc-motor",
    name,
    parameters: defaultParameterValues(requireSimulationDefinition("dc-motor")),
    projectId: project.id,
    projectTitle: project.title,
    now: TIME,
  });
  return { project: saveExperimentToProject(project, experiment), experiment };
}

describe("Phase 11 evidence labels", () => {
  it("maps catalog verification, prices, and simulation sources to the four shared labels", () => {
    const verified = getCatalogComponent("arduino-uno-r3") as CatalogComponent;
    const partial = getCatalogComponent("hc-sr04") as CatalogComponent;
    const generic = getCatalogComponent("generic-jumper-wires") as CatalogComponent;

    expect(catalogEvidenceConfidence("verified", true)).toBe("verified");
    expect(catalogEvidenceConfidence("partially-verified", true)).toBe("verified");
    expect(catalogEvidenceConfidence("verified", false)).toBe("unknown");
    expect(catalogEvidenceConfidence("estimated", true)).toBe("estimated");
    expect(catalogEvidenceConfidence("unverified", true)).toBe("unknown");

    expect(
      componentEvidenceConfidence(
        { verificationStatus: "verified" },
        verified,
      ),
    ).toBe("verified");
    expect(
      componentPriceConfidence(
        { estimatedCost: verified.estimatedCostUsd, verificationStatus: "verified" },
        verified,
      ),
    ).toBe(verified.estimatedCostUsd != null ? "verified" : "unknown");
    expect(
      componentPriceConfidence(
        { estimatedCost: null, verificationStatus: "ai-estimated" },
        partial,
      ),
    ).toBe("unknown");
    expect(
      componentEvidenceConfidence({ verificationStatus: "unverified" }, generic),
    ).toBe("unknown");
    expect(
      componentEvidenceConfidence({ verificationStatus: "ai-estimated" }, null),
    ).toBe("estimated");

    expect(simulationParameterConfidence(undefined)).toBe("assumed");
    expect(
      simulationParameterConfidence({ source: "illustrative", label: "Example value" }),
    ).toBe("assumed");
    expect(
      simulationParameterConfidence({
        source: "catalog-derived",
        label: "Rated voltage from catalog",
        note: "Catalog verification status: verified.",
      }),
    ).toBe("verified");
    expect(
      simulationParameterConfidence({
        source: "catalog-derived",
        label: "Derived back-EMF constant",
        note: "Derived Kt, Ke, and R from a simplified linear model. Catalog verification status: verified.",
      }),
    ).toBe("estimated");
    expect(
      simulationParameterConfidence({
        source: "catalog-derived",
        label: "Value from unverified part",
        note: "Catalog verification status: unverified.",
      }),
    ).toBe("unknown");
    expect(simulationParameterConfidence({ source: "student", label: "Your value" })).toBe(
      "assumed",
    );
  });
});

describe("Phase 11 simulation vs reality comparisons", () => {
  it("computes temperature differences correctly, preserves context, and flags large deviations", () => {
    const experiment = temperatureExperiment();
    const measurement = temperatureMeasurement();
    const comparison = buildSimulationComparison(
      "p1",
      {
        experiments: [experiment],
        measurements: [measurement],
        conditionsEquivalent: "yes",
        conditionNotes: "Same mounting point and supply.",
        outputOverrides: { [measurement.id]: "steadyStateTemperature" },
      },
      LATER,
    );
    const entry = comparison.comparisons[0].entries[0];
    expect(entry.status).toBe("comparable");
    expect(entry.predictedConvertedToMeasurementUnit).toBeCloseTo(20);
    expect(entry.difference).toBeCloseTo(10);
    expect(entry.differenceUnit).toBe("°C");
    expect(entry.percentDifference).toBeCloseTo(50);
    expect(entry.deviationLevel).toBe("large");
    expect(entry.deviationNote).toMatch(/review threshold/i);
    expect(entry.measurementConditions).toContain("Room 22 °C");
    expect(entry.measurementRecordedAt).toBe(LATER);
    expect(entry.measurementValueKind).toBe("measured");
    expect(comparison.experiments[0].experimentCreatedAt).toBe(TIME);
    expect(comparison.experiments[0].experimentUpdatedAt).toBe(LATER);
    expect(comparison.cautionNotes.some((note) => /large difference/i.test(note))).toBe(true);
  });

  it("safely rejects invalid measurements and does not compute misleading percentages", () => {
    const experiment = temperatureExperiment();
    const invalid = temperatureMeasurement({
      id: "meas-invalid",
      value: Number.NaN,
      canonicalValue: Number.NaN,
    });
    const zeroPredictionExperiment = {
      ...experiment,
      result: {
        ...experiment.result,
        outputs: [
          { id: "steadyStateTemperature", label: "Steady-state temperature", value: 0, unit: "°C" },
        ],
      },
    } satisfies EngineeringExperiment;
    const zeroMeasurement = temperatureMeasurement({
      id: "meas-zero",
      value: 0,
      canonicalValue: 273.15,
      unit: "°C",
    });

    const comparison = buildSimulationComparison(
      "p1",
      {
        experiments: [zeroPredictionExperiment],
        measurements: [invalid, zeroMeasurement],
        conditionsEquivalent: "yes",
        outputOverrides: {
          "meas-invalid": "steadyStateTemperature",
          "meas-zero": "steadyStateTemperature",
        },
      },
      LATER,
    );
    const entries = comparison.comparisons[0].entries;
    expect(entries[0].status).toBe("invalid-measurement");
    expect(entries[0].comparable).toBe(false);
    expect(entries[0].percentDifference).toBeNull();
    expect(entries[0].deviationLevel).toBe("not-assessed");
    expect(entries[1].status).toBe("comparable");
    expect(entries[1].percentDifference).toBeNull();
    expect(entries[1].notes.some((note) => /zero/i.test(note))).toBe(true);
    expect(comparison.cautionNotes.some((note) => /invalid/i.test(note))).toBe(true);
  });

  it("preserves comparison and experiment history across iterations", () => {
    let project = generateProjectBuildBlueprint(makeProject(), TIME);
    const saved = addMotorExperiment(project);
    project = saved.project;
    const experiment = saved.experiment;
    const predicted = experiment.result.outputs.find(
      (output) => output.id === "steadyStateSpeedRpm" || output.unit === "rpm",
    )!;
    const first = addMeasurement(
      project,
      {
        name: "Shaft speed",
        kind: "motor-speed",
        value: (predicted.value as number) - 10,
        unit: "rpm",
        mode: "steady-state",
        valueKind: "measured",
        conditions: "6 V no-load bench",
      },
      TIME,
    );
    project = first.project;
    const second = addMeasurement(
      project,
      {
        name: "Shaft speed",
        kind: "motor-speed",
        value: (predicted.value as number) * 0.95,
        unit: "rpm",
        mode: "steady-state",
        valueKind: "measured",
        conditions: "6 V no-load bench, adjusted wheel",
      },
      LATER,
    );
    project = second.project;
    const originalExperiment = JSON.stringify(project.experiments![0]);

    project = createSimulationComparison(
      project,
      {
        experimentIds: [experiment.id],
        measurementIds: [first.measurement.id],
        conditionsEquivalent: "yes",
      },
      TIME,
    ).project;
    project = createSimulationComparison(
      project,
      {
        experimentIds: [experiment.id],
        measurementIds: [second.measurement.id],
        conditionsEquivalent: "yes",
      },
      LATER,
    ).project;

    const workspace = ensureBuildWorkspace(project);
    expect(workspace.comparisons).toHaveLength(2);
    expect(JSON.stringify(project.experiments![0])).toBe(originalExperiment);
    expect(workspace.comparisons[0].measurementIds).toEqual([second.measurement.id]);
    expect(workspace.comparisons[1].measurementIds).toEqual([first.measurement.id]);
    const lowEntry = workspace.comparisons[1].comparisons[0].entries[0];
    expect(comparisonDeviationLevel(lowEntry)).toBe("low");
  });

  it("includes source-backed component evidence, confidence summary, and limitations in the report", () => {
    let project = linkedProject();
    const saved = addMotorExperiment(project);
    project = saved.project;
    project = addMeasurement(
      project,
      {
        name: "Supply voltage",
        kind: "voltage",
        value: 5,
        unit: "V",
        mode: "steady-state",
        valueKind: "measured",
        conditions: "USB bench supply",
      },
      LATER,
    ).project;
    const test = createPhysicalTest(
      project,
      {
        name: "Power check",
        objective: "Check the 5 V rail.",
        hypothesis: "Voltage stays near 5 V.",
        procedure: "Measure the rail\nRecord the value",
        expectedResults: "Around 5 V",
      },
      LATER,
    );
    project = recordTestResult(
      test.project,
      test.test.id,
      { status: "passed", actualResults: "Measured 5.0 V.", conclusions: "Rail is stable." },
      LATER,
    ).project;

    const report = buildProjectReport(project, LATER);
    expect(report.componentEvidence.length).toBe(project.blueprint!.components.length);
    const mcu = report.componentEvidence.find(
      (item) => item.catalogComponentId === "arduino-uno-r3",
    )!;
    expect(mcu.confidence).toBe("verified");
    expect(mcu.sources.length).toBeGreaterThan(0);
    expect(mcu.sources.some((source) => Boolean(source.url))).toBe(true);
    expect(mcu.specifications.length).toBeGreaterThan(0);
    expect(mcu.specifications.every((spec) => Boolean(spec.sourceLabel))).toBe(true);

    const unlinked = report.componentEvidence.find((item) => !item.catalogComponentId)!;
    expect(unlinked).toBeDefined();
    expect(["unknown", "estimated"]).toContain(unlinked.confidence);
    expect(unlinked.sources).toEqual([]);
    expect(unlinked.note).toMatch(/No linked catalog|unverified/i);

    const areas = report.evidenceSummary.items.map((item) => item.area);
    expect(areas).toContain("Cost and budget");
    expect(areas).toContain("Component specifications");
    expect(areas).toContain("Simulation predictions");
    expect(areas).toContain("Physical measurements");
    expect(areas).toContain("Physical tests");
    expect(report.evidenceSummary.items.find((item) => item.area === "Cost and budget")!.confidence).toBe(
      "estimated",
    );
    expect(report.predictions[0].inputSources.length).toBeGreaterThan(0);
    expect(
      report.predictions[0].inputSources.every((input) => Boolean(input.confidence)),
    ).toBe(true);
    expect(report.limitations.length).toBeGreaterThan(0);
    expect(report.limitations.join(" ")).toMatch(/educational planning estimate|not a professional/i);
    expect(report.summary.finalOutcomeStatus).toBe("in-progress");
  });
});
