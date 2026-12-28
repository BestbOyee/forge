import { describe, expect, it } from "vitest";
import { SimulationValidationError, defaultParameterValues, requireSimulationDefinition } from "@/lib/simulation/engine";
import {
  MAX_EXPERIMENTS_PER_PROJECT,
  compareExperiments,
  createExperiment,
  linkExperimentToChange,
  reloadExperiment,
  removeExperimentFromProject,
  saveExperimentToProject,
} from "@/lib/simulation/experiments";
import { makeProject } from "./fixtures";

const TIME = "2026-12-28T12:00:00.000Z";

function motorParameters(overrides: Record<string, number | string> = {}) {
  return {
    ...defaultParameterValues(requireSimulationDefinition("dc-motor")),
    ...overrides,
  };
}

describe("experiment creation and persistence", () => {
  it("creates a reproducible experiment with hypothesis, notes, parameters, model version, and result", () => {
    const experiment = createExperiment({
      simulationId: "dc-motor",
      name: "  Higher voltage run  ",
      hypothesis: "  Increasing the supply voltage will increase the steady-state speed.  ",
      notes: "Start from the illustrative defaults.",
      parameters: motorParameters(),
      projectId: "proj-1",
      projectTitle: "Rover project",
      subsystemId: "sub-feedback",
      subsystemName: "Feedback",
      taskId: "task-1",
      taskTitle: "Test the motor",
      now: TIME,
    });
    expect(experiment.name).toBe("Higher voltage run");
    expect(experiment.hypothesis).toBe(
      "Increasing the supply voltage will increase the steady-state speed.",
    );
    expect(experiment.notes).toBe("Start from the illustrative defaults.");
    expect(experiment.simulationId).toBe("dc-motor");
    expect(experiment.simulationName).toBe("DC motor behavior");
    expect(experiment.modelVersion).toBe("dc-motor-v1");
    expect(experiment.configuration.modelVersion).toBe("dc-motor-v1");
    expect(experiment.configuration.parameters.supplyVoltage).toBe(6);
    expect(experiment.result.modelVersion).toBe("dc-motor-v1");
    expect(experiment.result.outputs.find((output) => output.id === "steadyStateRpm")?.value).toBeGreaterThan(0);
    expect(experiment.assumptions.length).toBeGreaterThan(0);
    expect(experiment.createdAt).toBe(TIME);
    expect(experiment.updatedAt).toBe(TIME);
    expect(experiment.projectId).toBe("proj-1");
    expect(experiment.subsystemName).toBe("Feedback");
    expect(experiment.taskTitle).toBe("Test the motor");
  });

  it("saves rover obstacle configuration with the experiment", () => {
    const obstacles = [{ id: "box-1", x: 1.2, y: 0.5, radius: 0.2 }];
    const experiment = createExperiment({
      simulationId: "rover-movement",
      name: "Box ahead",
      parameters: {
        ...defaultParameterValues(requireSimulationDefinition("rover-movement")),
        duration: 4,
      },
      obstacles,
      now: TIME,
    });
    expect(experiment.configuration.obstacles).toEqual(obstacles);
    expect(experiment.result.scenario.obstacles).toEqual(obstacles);
    expect(experiment.result.outputs.find((output) => output.id === "collisionCount")?.value).toBe(1);
  });

  it("rejects experiments without a name, with invalid parameters, or with invalid obstacles", () => {
    expect(() =>
      createExperiment({
        simulationId: "dc-motor",
        name: "   ",
        parameters: motorParameters(),
        now: TIME,
      }),
    ).toThrow(/give the experiment a name/i);
    expect(() =>
      createExperiment({
        simulationId: "dc-motor",
        name: "Bad voltage",
        parameters: motorParameters({ supplyVoltage: 999 }),
        now: TIME,
      }),
    ).toThrow(SimulationValidationError);
    expect(() =>
      createExperiment({
        simulationId: "rover-movement",
        name: "Bad obstacle",
        parameters: defaultParameterValues(requireSimulationDefinition("rover-movement")),
        obstacles: [{ id: "bad", x: 1, y: 1, radius: -1 }],
        now: TIME,
      }),
    ).toThrow(/invalid/i);
  });

  it("saves against a project, caps history at 50, and rejects a different project's experiment", () => {
    const base = createExperiment({
      simulationId: "dc-motor",
      name: "Base",
      parameters: motorParameters(),
      projectId: "proj-1",
      now: TIME,
    });
    const existing = Array.from({ length: MAX_EXPERIMENTS_PER_PROJECT }, (_, index) => ({
      ...base,
      id: `exp-existing-${index}`,
      name: `Existing ${index}`,
    }));
    const project = { ...makeProject(), experiments: existing };
    const newest = { ...base, id: "exp-new", name: "Newest" };
    const saved = saveExperimentToProject(project, newest);
    expect(saved.experiments).toHaveLength(MAX_EXPERIMENTS_PER_PROJECT);
    expect(saved.experiments![0].id).toBe("exp-existing-1");
    expect(saved.experiments![saved.experiments!.length - 1].id).toBe("exp-new");
    expect(saved.experiments![saved.experiments!.length - 1].projectId).toBe("proj-1");
    // The original project object is not mutated.
    expect(project.experiments).toHaveLength(MAX_EXPERIMENTS_PER_PROJECT);
    expect(project.experiments![0].id).toBe("exp-existing-0");

    const otherProjectExperiment = { ...base, id: "exp-other", projectId: "proj-2" };
    expect(() => saveExperimentToProject(makeProject(), otherProjectExperiment)).toThrow(/different project/i);

    const removed = removeExperimentFromProject(saved, "exp-new");
    expect(removed.experiments).toHaveLength(MAX_EXPERIMENTS_PER_PROJECT - 1);
    expect(removed.experiments!.some((item) => item.id === "exp-new")).toBe(false);
    expect(removeExperimentFromProject(saved, "missing-id")).toBe(saved);
  });

  it("records an experiment as supporting evidence for an approved change", () => {
    const experiment = createExperiment({
      simulationId: "dc-motor",
      name: "Voltage evidence",
      parameters: motorParameters({ supplyVoltage: 9 }),
      projectId: "proj-1",
      now: TIME,
    });
    const project = saveExperimentToProject(makeProject(), experiment);
    const linked = linkExperimentToChange(project, experiment.id, "change-1");
    const stored = linked.experiments![0];
    expect(stored.appliedChangeId).toBe("change-1");
    expect(stored.supportingChangeIds).toEqual(["change-1"]);
    expect(stored.result).toEqual(experiment.result);
    const linkedTwice = linkExperimentToChange(linked, experiment.id, "change-1");
    expect(linkedTwice.experiments![0].supportingChangeIds).toEqual(["change-1"]);
    expect(linkExperimentToChange(project, "missing-id", "change-1")).toBe(project);
  });
});

describe("experiment reloading and model version preservation", () => {
  it("reloads an experiment with its stored result, model version, and configuration unchanged", () => {
    const experiment = createExperiment({
      simulationId: "dc-motor",
      name: "Original run",
      parameters: motorParameters({ supplyVoltage: 7 }),
      now: TIME,
    });
    const reloaded = reloadExperiment(experiment);
    expect(reloaded.modelVersionChanged).toBe(false);
    expect(reloaded.currentModelVersion).toBe("dc-motor-v1");
    expect(reloaded.note).toMatch(/reproducible with the current model/i);
    expect(reloaded.experiment).toEqual(experiment);
    expect(reloaded.experiment).not.toBe(experiment);
    // Reloading never recomputes the result.
    expect(reloaded.experiment.result.computedAt).toBe(experiment.result.computedAt);
    expect(reloaded.experiment.configuration.parameters.supplyVoltage).toBe(7);
  });

  it("keeps a historical result and flags a changed model version", () => {
    const original = createExperiment({
      simulationId: "dc-motor",
      name: "Old model run",
      parameters: motorParameters(),
      now: TIME,
    });
    const historic = {
      ...original,
      modelVersion: "dc-motor-v0",
      configuration: { ...original.configuration, modelVersion: "dc-motor-v0" },
      result: {
        ...original.result,
        modelVersion: "dc-motor-v0",
        outputs: original.result.outputs.map((output) =>
          output.id === "steadyStateRpm" ? { ...output, value: 42 } : output,
        ),
      },
    };
    const reloaded = reloadExperiment(historic);
    expect(reloaded.modelVersionChanged).toBe(true);
    expect(reloaded.currentModelVersion).toBe("dc-motor-v1");
    expect(reloaded.experiment.modelVersion).toBe("dc-motor-v0");
    expect(reloaded.experiment.configuration.modelVersion).toBe("dc-motor-v0");
    expect(reloaded.experiment.result.modelVersion).toBe("dc-motor-v0");
    expect(reloaded.experiment.result.outputs.find((output) => output.id === "steadyStateRpm")?.value).toBe(42);
    expect(reloaded.note).toContain("dc-motor-v0");
    expect(reloaded.note).toContain("dc-motor-v1");
    expect(reloaded.note).toMatch(/preserved/i);
  });

  it("explains when a saved experiment uses a simulation that is no longer registered", () => {
    const original = createExperiment({
      simulationId: "dc-motor",
      name: "Removed model run",
      parameters: motorParameters(),
      now: TIME,
    });
    const unknown = { ...original, simulationId: "removed-model", modelVersion: "removed-v3" };
    const reloaded = reloadExperiment(unknown);
    expect(reloaded.modelVersionChanged).toBe(false);
    expect(reloaded.currentModelVersion).toBe("removed-v3");
    expect(reloaded.note).toMatch(/no longer registered/i);
    expect(reloaded.experiment.result).toEqual(original.result);
  });
});

describe("experiment comparison", () => {
  it("compares parameters, outputs, and charts for a single changed variable", () => {
    const base = createExperiment({
      simulationId: "dc-motor",
      name: "6 V run",
      parameters: motorParameters(),
      now: TIME,
    });
    const changed = createExperiment({
      simulationId: "dc-motor",
      name: "9 V run",
      parameters: motorParameters({ supplyVoltage: 9 }),
      now: TIME,
    });
    const comparison = compareExperiments([base, changed]);
    expect(comparison.simulationName).toBe("DC motor behavior");
    expect(comparison.experimentIds).toEqual([base.id, changed.id]);
    expect(comparison.changedParameterIds).toEqual(["supplyVoltage"]);
    const voltage = comparison.parameterDifferences.find((item) => item.key === "supplyVoltage")!;
    expect(voltage).toMatchObject({ label: "Supply voltage", unit: "V", values: [6, 9], changed: true });
    expect(comparison.parameterDifferences.find((item) => item.key === "loadTorque")?.changed).toBe(false);
    expect(comparison.multipleVariablesChanged).toBe(false);
    expect(comparison.caution).toBeNull();
    const rpm = comparison.outputDifferences.find((item) => item.key === "steadyStateRpm")!;
    expect(rpm.changed).toBe(true);
    expect(Number(rpm.values[0])).toBeLessThan(Number(rpm.values[1]));
    expect(comparison.outputDifferences.find((item) => item.key === "timeConstantS")?.changed).toBe(false);
    expect(comparison.seriesByExperiment).toHaveLength(2);
    expect(comparison.seriesByExperiment[0].experimentName).toBe("6 V run");
    expect(comparison.seriesByExperiment[0].series.length).toBeGreaterThan(0);
    expect(comparison.assumptions.length).toBeGreaterThan(0);
    expect(comparison.modelVersions).toEqual(["dc-motor-v1"]);
  });

  it("warns that causation cannot be attributed when multiple variables changed", () => {
    const base = createExperiment({
      simulationId: "dc-motor",
      name: "Base",
      parameters: motorParameters(),
      now: TIME,
    });
    const multiple = createExperiment({
      simulationId: "dc-motor",
      name: "Two changes",
      parameters: motorParameters({ supplyVoltage: 9, loadTorque: 0.15 }),
      now: TIME,
    });
    const comparison = compareExperiments([base, multiple]);
    expect(comparison.multipleVariablesChanged).toBe(true);
    expect(comparison.changedParameterIds).toEqual(expect.arrayContaining(["supplyVoltage", "loadTorque"]));
    expect(comparison.caution).toMatch(/More than one parameter changed/i);
    expect(comparison.caution).toMatch(/cannot attribute the output differences to one variable/i);
    expect(comparison.outputDifferences.find((item) => item.key === "steadyStateRpm")?.changed).toBe(true);
  });

  it("notes when no parameter differs or when model versions differ", () => {
    const base = createExperiment({
      simulationId: "dc-motor",
      name: "Base",
      parameters: motorParameters(),
      now: TIME,
    });
    const same = { ...base, id: "exp-same-params", name: "Same params" };
    const sameComparison = compareExperiments([base, same]);
    expect(sameComparison.changedParameterIds).toEqual([]);
    expect(sameComparison.multipleVariablesChanged).toBe(false);
    expect(sameComparison.caution).toMatch(/No parameter values differ/i);

    const oldVersion = {
      ...base,
      id: "exp-old-version",
      name: "Old model",
      modelVersion: "dc-motor-v0",
      configuration: { ...base.configuration, modelVersion: "dc-motor-v0" },
      result: { ...base.result, modelVersion: "dc-motor-v0" },
    };
    const versionComparison = compareExperiments([base, oldVersion]);
    expect(versionComparison.modelVersions).toEqual(["dc-motor-v1", "dc-motor-v0"]);
    expect(versionComparison.notes.some((note) => /different model versions/i.test(note))).toBe(true);
  });

  it("rejects invalid comparison selections", () => {
    const motor = createExperiment({
      simulationId: "dc-motor",
      name: "Motor",
      parameters: motorParameters(),
      now: TIME,
    });
    const battery = createExperiment({
      simulationId: "battery-life",
      name: "Battery",
      parameters: defaultParameterValues(requireSimulationDefinition("battery-life")),
      now: TIME,
    });
    expect(() => compareExperiments([motor])).toThrow(/at least two/i);
    expect(() => compareExperiments([motor, battery])).toThrow(/same simulation/i);
    const seven = Array.from({ length: 7 }, (_, index) => ({ ...motor, id: `exp-${index}` }));
    expect(() => compareExperiments(seven)).toThrow(/at most six/i);
  });
});
