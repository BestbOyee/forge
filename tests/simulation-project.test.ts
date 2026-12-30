import { describe, expect, it } from "vitest";
import type { EngineeringProject } from "@/types/project";
import type { RoverObstacle } from "@/types/simulation";
import {
  addCatalogComponentToProject,
  computeProjectFeasibility,
  rerunProjectCompatibility,
  selectCatalogComponentForProject,
} from "@/lib/projects/workflow";
import {
  applyApprovedProjectChange,
  generateProjectBuildBlueprint,
  previewProjectChange,
} from "@/lib/blueprint/workflow";
import { defaultParameterValues, requireSimulationDefinition, runSimulation } from "@/lib/simulation/engine";
import { loadSimulationParametersFromProject } from "@/lib/simulation/project-context";
import { assessProjectBattery } from "@/lib/engineering/feasibility/battery-project";
import { buildDesignChangeProposals } from "@/lib/simulation/design-changes";
import {
  createExperiment,
  linkExperimentToChange,
  saveExperimentToProject,
} from "@/lib/simulation/experiments";
import { makeProject } from "./fixtures";

const TIME = "2026-12-28T10:00:00.000Z";
const CHANGE_TIME = "2026-12-28T11:00:00.000Z";

interface LinkedProjectOptions {
  motorId?: string;
  withWheel?: boolean;
  withBattery?: boolean;
  withSensor?: boolean;
}

function makeLinkedProject(options: LinkedProjectOptions = {}): EngineeringProject {
  const {
    motorId = "pololu-3704-20d-100-1",
    withWheel = true,
    withBattery = true,
    withSensor = true,
  } = options;
  let project = makeProject();
  if (withSensor) {
    project = selectCatalogComponentForProject(project, "comp-sensor", "hc-sr04", TIME);
  }
  project = selectCatalogComponentForProject(project, "comp-mcu", "raspberry-pi-pico", TIME);
  project = selectCatalogComponentForProject(project, "comp-wires", "generic-jumper-wires", TIME);
  project = addCatalogComponentToProject(project, motorId, { subsystemId: "sub-feedback", now: TIME });
  if (withWheel) {
    project = addCatalogComponentToProject(project, "pololu-3690-multi-hub-wheel", {
      subsystemId: "sub-feedback",
      now: TIME,
    });
  }
  if (withBattery) {
    project = addCatalogComponentToProject(project, "lipo-3v7-2000mah", {
      subsystemId: "sub-feedback",
      now: TIME,
    });
  }
  project = rerunProjectCompatibility(project, TIME);
  return generateProjectBuildBlueprint(project, TIME);
}

function getComponentByCatalog(project: EngineeringProject, catalogId: string) {
  const component = project.blueprint!.components.find((item) => item.catalogComponentId === catalogId);
  if (!component) throw new Error(`Missing test component ${catalogId}`);
  return component;
}

function projectWithoutDistanceSensor(project: EngineeringProject): EngineeringProject {
  const blueprint = project.blueprint!;
  const components = blueprint.components.filter(
    (component) =>
      component.catalogComponentId !== "hc-sr04" &&
      !/ultrasonic|distance sensor/i.test(component.name),
  );
  const ids = new Set(components.map((component) => component.id));
  return {
    ...project,
    blueprint: {
      ...blueprint,
      components,
      subsystems: blueprint.subsystems.map((subsystem) => ({
        ...subsystem,
        componentIds: (subsystem.componentIds ?? []).filter((id) => ids.has(id)),
      })),
    },
  };
}

function projectWithoutBattery(project: EngineeringProject): EngineeringProject {
  const blueprint = project.blueprint!;
  return {
    ...project,
    blueprint: {
      ...blueprint,
      components: blueprint.components.filter(
        (component) =>
          component.catalogComponentId !== "lipo-3v7-2000mah" &&
          !/lipo|li-ion|battery/i.test(component.name),
      ),
    },
  };
}

function projectWithUnlinkedBattery(project: EngineeringProject): EngineeringProject {
  const blueprint = project.blueprint!;
  const battery = getComponentByCatalog(project, "lipo-3v7-2000mah");
  return {
    ...project,
    blueprint: {
      ...blueprint,
      components: blueprint.components.map((component) =>
        component.id === battery.id
          ? {
              ...component,
              id: "unlinked-battery",
              name: "LiPo battery pack",
              catalogComponentId: null,
              verificationStatus: "unverified",
            }
          : component,
      ),
    },
  };
}

describe("loading real project data into simulations", () => {
  it("loads catalog motor voltage and derives Kt, Ke, and R while marking missing values illustrative", () => {
    const project = makeLinkedProject();
    const loaded = loadSimulationParametersFromProject("dc-motor", project, "sub-feedback");
    const supplyVoltage = loaded.parameters.supplyVoltage as number;
    const resistance = loaded.parameters.windingResistance as number;
    const torqueConstant = loaded.parameters.torqueConstant as number;
    const backEmfConstant = loaded.parameters.backEmfConstant as number;
    expect(supplyVoltage).toBe(6);
    expect(resistance).toBeCloseTo(6 / 2.9, 9);
    expect(torqueConstant).toBeCloseTo((5.4 * 0.0980665) / 2.9, 9);
    expect(backEmfConstant).toBeCloseTo(6 / ((140 * 2 * Math.PI) / 60), 9);
    expect(loaded.sources.supplyVoltage.source).toBe("catalog-derived");
    expect(loaded.sources.windingResistance.source).toBe("catalog-derived");
    expect(loaded.sources.torqueConstant.source).toBe("catalog-derived");
    expect(loaded.sources.backEmfConstant.source).toBe("catalog-derived");
    expect(loaded.sources.rotorInertia.source).toBe("illustrative");
    expect(loaded.sources.loadTorque.source).toBe("illustrative");
    expect(loaded.missingInformation.some((note) => /Rotor inertia, viscous damping, and load torque are illustrative/i.test(note))).toBe(true);
    expect(loaded.missingInformation.some((note) => /not manufacturer parameters/i.test(note))).toBe(true);
    expect(loaded.loadedNotes.some((note) => /Pololu 20D Metal Gearmotor/i.test(note))).toBe(true);
  });

  it("handles a subsystem with no matching component by keeping clearly labeled illustrative values", () => {
    const project = makeLinkedProject();
    const loaded = loadSimulationParametersFromProject("dc-motor", project, "sub-sensing");
    expect(loaded.parameters.supplyVoltage).toBe(6);
    expect(loaded.sources.supplyVoltage.source).toBe("illustrative");
    expect(loaded.loadedNotes).toEqual([]);
    expect(loaded.missingInformation.some((note) => /No catalog-linked DC motor was found/i.test(note))).toBe(true);
  });

  it("loads wheel radius and motor no-load speed for the rover and marks sensor range illustrative", () => {
    const project = makeLinkedProject();
    const loaded = loadSimulationParametersFromProject("rover-movement", project, null);
    expect(loaded.parameters.wheelRadius).toBeCloseTo(0.04, 9);
    expect(loaded.parameters.leftWheelAngularVelocity).toBeCloseTo((140 * 2 * Math.PI) / 60, 9);
    expect(loaded.parameters.rightWheelAngularVelocity).toBeCloseTo((140 * 2 * Math.PI) / 60, 9);
    expect(loaded.sources.wheelRadius.source).toBe("catalog-derived");
    expect(loaded.sources.leftWheelAngularVelocity.source).toBe("catalog-derived");
    expect(loaded.sources.sensorRange.source).toBe("illustrative");
    expect(loaded.sources.wheelSeparation.source).toBe("illustrative");
    expect(loaded.missingInformation.some((note) => /Sensor range and avoidance settings are illustrative/i.test(note))).toBe(true);
    const feedbackOnly = loadSimulationParametersFromProject("rover-movement", project, "sub-feedback");
    expect(feedbackOnly.parameters.wheelRadius).toBeCloseTo(0.04, 9);
    expect(feedbackOnly.sources.leftWheelAngularVelocity.source).toBe("catalog-derived");
    expect(feedbackOnly.missingInformation.some((note) => /wheel separation, rover radius, and duration are illustrative/i.test(note))).toBe(true);
  });

  it("loads battery data and sums known catalog load currents while reporting unknown loads", () => {
    const project = makeLinkedProject();
    const loaded = loadSimulationParametersFromProject("battery-life", project, null);
    expect(loaded.parameters.batteryCapacityMah).toBe(2000);
    expect(loaded.parameters.nominalVoltage).toBe(3.7);
    expect(loaded.parameters.maxContinuousDischargeMa).toBe(2000);
    expect(loaded.parameters.continuousLoadCurrentMa).toBe(165);
    expect(loaded.parameters.regulatorUsed).toBe("no");
    expect(loaded.sources.batteryCapacityMah.source).toBe("catalog-derived");
    expect(loaded.sources.continuousLoadCurrentMa.source).toBe("project-data");
    expect(loaded.sources.regulatorUsed.source).toBe("project-data");
    expect(loaded.missingInformation.some((note) => /Current draw is unknown for: Raspberry Pi Pico/i.test(note))).toBe(true);
    expect(loaded.missingInformation.some((note) => /Usable capacity percentage and regulator efficiency are illustrative/i.test(note))).toBe(true);
    expect(loaded.parameters.usableCapacityPercent).toBe(80);
  });

  it("loads supply voltage for the circuit model and states that resistor values are illustrative", () => {
    const project = makeLinkedProject();
    const loaded = loadSimulationParametersFromProject("dc-circuit", project, "sub-feedback");
    expect(loaded.parameters.supplyVoltage).toBe(3.7);
    expect(loaded.sources.supplyVoltage.source).toBe("catalog-derived");
    expect(loaded.missingInformation.some((note) => /Resistor values and resistor power ratings are illustrative/i.test(note))).toBe(true);
    const sensing = loadSimulationParametersFromProject("dc-circuit", project, "sub-sensing");
    expect(sensing.parameters.supplyVoltage).toBe(9);
    expect(sensing.sources.supplyVoltage.source).toBe("illustrative");
    expect(sensing.missingInformation.some((note) => /No catalog-linked power source/i.test(note))).toBe(true);
  });

  it("reports illustrative values and missing project information explicitly", () => {
    const project = makeLinkedProject();
    const projectile = loadSimulationParametersFromProject("projectile", project, null);
    expect(projectile.parameters.initialSpeed).toBe(10);
    expect(projectile.parameters.launchAngleDeg).toBe(12);
    expect(projectile.parameters.initialHeightM).toBe(1.5);
    expect(projectile.missingInformation.some((note) => /Projectile parameters are illustrative/i.test(note))).toBe(true);
    expect(loadSimulationParametersFromProject("dc-motor", null, null).missingInformation).toEqual([
      "No project selected. Every value is an illustrative example, not a verified component specification.",
    ]);
    const noBlueprint: EngineeringProject = { ...project, blueprint: null };
    const missing = loadSimulationParametersFromProject("dc-motor", noBlueprint, null);
    expect(missing.parameters.supplyVoltage).toBe(6);
    expect(missing.missingInformation.some((note) => /no engineering blueprint/i.test(note))).toBe(true);

    const unlinked = loadSimulationParametersFromProject(
      "battery-life",
      projectWithUnlinkedBattery(project),
      null,
    );
    expect(unlinked.parameters.batteryCapacityMah).toBe(2000);
    expect(unlinked.sources.batteryCapacityMah.source).toBe("illustrative");
    expect(unlinked.missingInformation.some((note) => /not linked to a catalog record/i.test(note))).toBe(true);
  });
});

describe("battery feasibility integration", () => {
  it("adds a conservative battery assessment to the feasibility report without guessing unknown loads", () => {
    const project = makeLinkedProject();
    const assessment = assessProjectBattery(project.blueprint!.components);
    expect(assessment.status).toBe("within-estimate");
    expect(assessment.capacityMah).toBe(2000);
    expect(assessment.nominalVoltage).toBe(3.7);
    expect(assessment.averageCurrentMa).toBe(165);
    expect(assessment.estimatedRuntimeHours).toBeCloseTo(1600 / 165, 8);
    expect(assessment.usableCapacityFraction).toBe(0.8);
    expect(assessment.knownLoadComponents.some((item) => /HC-SR04/.test(item))).toBe(true);
    expect(assessment.knownLoadComponents.some((item) => /Pololu/.test(item))).toBe(true);
    expect(assessment.unknownCurrentComponents).toContain("Raspberry Pi Pico");
    expect(assessment.assumptions.some((item) => /80% of nominal capacity/i.test(item))).toBe(true);
    expect(assessment.summary).toMatch(/theoretical estimate, not a measurement/i);
    expect(assessment.unknowns.some((item) => /Raspberry Pi Pico/.test(item))).toBe(true);

    const feasibility = computeProjectFeasibility(project, TIME);
    expect(feasibility.batteryAssessment).toEqual(assessment);
    expect(feasibility.overallAssessment.status).toBeTruthy();
  });

  it("reports unknown battery status for missing, unlinked, or unloaded batteries", () => {
    const project = makeLinkedProject();
    const noBattery = assessProjectBattery(projectWithoutBattery(project).blueprint!.components);
    expect(noBattery.status).toBe("unknown");
    expect(noBattery.summary).toMatch(/No battery component/i);
    expect(noBattery.estimatedRuntimeHours).toBeNull();

    const unlinkedComponents = projectWithUnlinkedBattery(project).blueprint!.components;
    const unlinked = assessProjectBattery(unlinkedComponents);
    expect(unlinked.status).toBe("unknown");
    expect(unlinked.unknowns.some((item) => /not linked to a catalog record/i.test(item))).toBe(true);

    const battery = getComponentByCatalog(project, "lipo-3v7-2000mah");
    const onlyBattery = assessProjectBattery([battery]);
    expect(onlyBattery.status).toBe("unknown");
    expect(onlyBattery.summary).toMatch(/no connected load has a known catalog current draw/i);
    expect(onlyBattery.estimatedRuntimeHours).toBeNull();

    const shortRuntime = assessProjectBattery([
      battery,
      {
        ...getComponentByCatalog(project, "hc-sr04"),
        quantity: 200,
      },
    ]);
    expect(shortRuntime.status).toBe("short-runtime");
    expect(shortRuntime.estimatedRuntimeHours).toBeLessThan(1);
  });
});

function motorResultFor(project: EngineeringProject, overrides: Record<string, number | string> = {}) {
  const loaded = loadSimulationParametersFromProject("dc-motor", project, "sub-feedback");
  return runSimulation(
    "dc-motor",
    { ...loaded.parameters, ...overrides },
    { parameterSources: loaded.sources, now: TIME },
  );
}

function roverResult(
  overrides: Record<string, number | string> = {},
  obstacles?: RoverObstacle[],
) {
  const definition = requireSimulationDefinition("rover-movement");
  return runSimulation(
    "rover-movement",
    { ...defaultParameterValues(definition), ...overrides },
    { obstacles, now: TIME },
  );
}

function batteryResult(overrides: Record<string, number | string> = {}) {
  const definition = requireSimulationDefinition("battery-life");
  return runSimulation(
    "battery-life",
    { ...defaultParameterValues(definition), ...overrides },
    { now: TIME },
  );
}

function circuitResult(overrides: Record<string, number | string> = {}) {
  const definition = requireSimulationDefinition("dc-circuit");
  return runSimulation(
    "dc-circuit",
    { ...defaultParameterValues(definition), ...overrides },
    { now: TIME },
  );
}

describe("design change proposals", () => {
  it("proposes a catalog motor replacement with actual simulation evidence and trade-offs", () => {
    const project = makeLinkedProject({ motorId: "pololu-3702-20d-63-1" });
    const motor = getComponentByCatalog(project, "pololu-3702-20d-63-1");
    const result = motorResultFor(project);
    const proposals = buildDesignChangeProposals({
      project,
      simulationId: "dc-motor",
      result,
      subsystemId: "sub-feedback",
      experimentId: "exp-1",
      now: TIME,
    });
    const replacement = proposals.find((proposal) => proposal.proposedChanges.length > 0)!;
    expect(replacement.experimentId).toBe("exp-1");
    expect(replacement.requiresApproval).toBe(true);
    expect(replacement.title).toMatch(/Replace .*63:1.* with .*100:1/i);
    expect(replacement.proposedChanges).toEqual([
      {
        kind: "replace-component",
        componentId: motor.id,
        catalogComponentId: "pololu-3704-20d-100-1",
      },
    ]);
    expect(replacement.reasoning.some((line) => /DC motor model predicted/i.test(line))).toBe(true);
    expect(replacement.evidence.some((item) => item.label === "Steady-state speed" && /rpm/.test(item.value))).toBe(true);
    expect(replacement.evidence.some((item) => /Deterministic|Analytical|Simplified|dc-motor-v1/i.test(item.value))).toBe(true);
    expect(replacement.affectedSubsystems).toContain("Feedback");
    expect(replacement.tradeoffs.length).toBeGreaterThan(0);
    expect(replacement.tradeoffs.some((line) => /stall current/i.test(line))).toBe(true);
    expect(replacement.createdAt).toBe(TIME);

    const advisory = proposals.find((proposal) => proposal.proposedChanges.length === 0);
    expect(advisory?.parameterRecommendations.some((rec) => rec.parameterId === "supplyVoltage")).toBe(true);
  });

  it("suggests reducing modeled load torque when the motor is stalled", () => {
    const project = makeLinkedProject();
    const result = motorResultFor(project, { loadTorque: 0.6 });
    const proposals = buildDesignChangeProposals({
      project,
      simulationId: "dc-motor",
      result,
      subsystemId: "sub-feedback",
      now: TIME,
    });
    const advisory = proposals.find((proposal) => proposal.proposedChanges.length === 0)!;
    const loadRecommendation = advisory.parameterRecommendations.find((rec) => rec.parameterId === "loadTorque")!;
    expect(loadRecommendation.currentValue).toBe("0.6 N·m");
    expect(loadRecommendation.suggestedValue).toBe("0.3 N·m");
    expect(loadRecommendation.reason).toMatch(/stall/i);
    expect(advisory.evidence.some((item) => /Modeled stall|stall/i.test(`${item.label} ${item.value}`))).toBe(true);
  });

  it("proposes adding an HC-SR04 sensor after a collision only when the project has no distance sensor", () => {
    const withoutSensor = projectWithoutDistanceSensor(makeLinkedProject({ withSensor: false }));
    const obstacle: RoverObstacle = { id: "box", x: 0.95, y: 0.5, radius: 0.2 };
    const result = roverResult({ duration: 3, sensorRange: 0.1 }, [obstacle]);
    const proposals = buildDesignChangeProposals({
      project: withoutSensor,
      simulationId: "rover-movement",
      result,
      subsystemId: "sub-feedback",
      now: TIME,
    });
    const sensorProposal = proposals.find((proposal) => proposal.proposedChanges.length > 0)!;
    expect(sensorProposal.title).toMatch(/HC-SR04/i);
    expect(sensorProposal.proposedChanges).toEqual([
      { kind: "add-component", catalogComponentId: "hc-sr04", subsystemId: "sub-feedback" },
    ]);
    expect(sensorProposal.reasoning.some((line) => /collision/i.test(line))).toBe(true);
    expect(sensorProposal.reasoning.some((line) => /does not by itself prove collision-free/i.test(line))).toBe(true);
    expect(sensorProposal.tradeoffs.some((line) => /5 V supply/i.test(line))).toBe(true);
    expect(sensorProposal.affectedSubsystems).toContain("Feedback");

    const withSensor = makeLinkedProject();
    const sensorProposals = buildDesignChangeProposals({
      project: withSensor,
      simulationId: "rover-movement",
      result,
      subsystemId: "sub-feedback",
      now: TIME,
    });
    expect(sensorProposals.every((proposal) => proposal.proposedChanges.length === 0)).toBe(true);
    const advisory = sensorProposals[0];
    expect(advisory.title).toMatch(/Slow the rover/i);
    expect(advisory.parameterRecommendations.map((rec) => rec.parameterId)).toEqual(
      expect.arrayContaining(["leftWheelAngularVelocity", "rightWheelAngularVelocity"]),
    );
    expect(advisory.parameterRecommendations[0].suggestedValue).toBe("4.5 rad/s");
  });

  it("offers a faster wheel speed advisory when the rover detects and avoids obstacles without a collision", () => {
    const project = makeLinkedProject();
    const obstacle: RoverObstacle = { id: "box", x: 1.3, y: 0.5, radius: 0.2 };
    const result = roverResult({ duration: 2, leftWheelAngularVelocity: 3, rightWheelAngularVelocity: 3 }, [obstacle]);
    const proposals = buildDesignChangeProposals({
      project,
      simulationId: "rover-movement",
      result,
      now: TIME,
    });
    expect(proposals[0]?.proposedChanges).toEqual([]);
    expect(proposals[0]?.parameterRecommendations.length).toBeGreaterThan(0);
    expect(proposals[0]?.parameterRecommendations.every((rec) => /rad\/s/.test(rec.suggestedValue))).toBe(true);
  });

  it("proposes linking or adding the catalog LiPo battery and reducing loads when runtime is short", () => {
    const linked = makeLinkedProject();
    const unlinkedProject = projectWithUnlinkedBattery(linked);
    const unlinkedResult = batteryResult();
    const linkProposals = buildDesignChangeProposals({
      project: unlinkedProject,
      simulationId: "battery-life",
      result: unlinkedResult,
      now: TIME,
    });
    const linkProposal = linkProposals.find((proposal) => proposal.proposedChanges.length > 0)!;
    expect(linkProposal.proposedChanges).toEqual([
      {
        kind: "replace-component",
        componentId: "unlinked-battery",
        catalogComponentId: "lipo-3v7-2000mah",
      },
    ]);
    expect(linkProposal.summary).toMatch(/estimated 3\.4 h|estimated 3\.40 h/i);

    const noBatteryProject = projectWithoutBattery(linked);
    const addProposals = buildDesignChangeProposals({
      project: noBatteryProject,
      simulationId: "battery-life",
      result: unlinkedResult,
      subsystemId: "sub-feedback",
      now: TIME,
    });
    const addProposal = addProposals.find((proposal) => proposal.proposedChanges.length > 0)!;
    expect(addProposal.proposedChanges).toEqual([
      { kind: "add-component", catalogComponentId: "lipo-3v7-2000mah", subsystemId: "sub-feedback" },
    ]);

    const overloadResult = batteryResult({
      continuousLoadCurrentMa: 5000,
      intermittentLoadCurrentMa: 500,
      intermittentDutyPercent: 20,
      maxContinuousDischargeMa: 2000,
    });
    const overloadProposals = buildDesignChangeProposals({
      project: linked,
      simulationId: "battery-life",
      result: overloadResult,
      now: TIME,
    });
    const reduceProposal = overloadProposals.find((proposal) => proposal.proposedChanges.length === 0)!;
    expect(reduceProposal.title).toMatch(/Reduce load/i);
    expect(reduceProposal.parameterRecommendations).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ parameterId: "intermittentDutyPercent", suggestedValue: "10%" }),
        expect.objectContaining({ parameterId: "continuousLoadCurrentMa", suggestedValue: "4000 mA" }),
      ]),
    );
    expect(reduceProposal.reasoning.some((line) => /exceeds the configured continuous discharge rating/i.test(line))).toBe(true);
  });

  it("suggests reducing supply voltage when resistors exceed their power rating", () => {
    const project = makeLinkedProject();
    const overRated = circuitResult({
      supplyVoltage: 9,
      resistorCount: "1",
      resistance1: 10,
      resistorPowerRating: 0.25,
    });
    const proposals = buildDesignChangeProposals({
      project,
      simulationId: "dc-circuit",
      result: overRated,
      now: TIME,
    });
    expect(proposals).toHaveLength(1);
    expect(proposals[0].title).toMatch(/Reduce resistor power dissipation/i);
    expect(proposals[0].proposedChanges).toEqual([]);
    expect(proposals[0].parameterRecommendations[0]).toMatchObject({
      parameterId: "supplyVoltage",
      currentValue: "9 V",
      suggestedValue: "7.2 V",
    });
    expect(proposals[0].reasoning.some((line) => /R1 over power rating/i.test(line))).toBe(true);
    const healthy = circuitResult();
    expect(
      buildDesignChangeProposals({
        project,
        simulationId: "dc-circuit",
        result: healthy,
        now: TIME,
      }),
    ).toEqual([]);
  });

  it("suggests comparing projectile drag and a 45-degree launch angle without changing the project", () => {
    const project = makeLinkedProject();
    const definition = requireSimulationDefinition("projectile");
    const result = runSimulation(
      "projectile",
      { ...defaultParameterValues(definition), launchAngleDeg: 30, initialHeightM: 0 },
      { now: TIME },
    );
    const proposals = buildDesignChangeProposals({
      project,
      simulationId: "projectile",
      result,
      now: TIME,
    });
    expect(proposals).toHaveLength(1);
    expect(proposals[0].proposedChanges).toEqual([]);
    const recs = proposals[0].parameterRecommendations;
    expect(recs.find((rec) => rec.parameterId === "dragModel")?.suggestedValue).toBe(
      "Quadratic drag (numerical)",
    );
    expect(recs.find((rec) => rec.parameterId === "launchAngleDeg")?.suggestedValue).toBe("45°");
    expect(proposals[0].reasoning.some((line) => /not a high-fidelity flight simulation/i.test(line))).toBe(true);
    const dragResult = runSimulation(
      "projectile",
      { ...defaultParameterValues(definition), dragModel: "quadratic", dragCoefficientPerM: 0.01 },
      { now: TIME },
    );
    expect(
      buildDesignChangeProposals({
        project,
        simulationId: "projectile",
        result: dragResult,
        now: TIME,
      }),
    ).toEqual([]);
  });
});

describe("approved simulation-driven design changes", () => {
  it("previews impact without mutation, applies on approval, updates compatibility/feasibility/blueprint, and preserves experiment evidence", () => {
    const project = makeLinkedProject({ motorId: "pololu-3702-20d-63-1" });
    const motor = getComponentByCatalog(project, "pololu-3702-20d-63-1");
    const loaded = loadSimulationParametersFromProject("dc-motor", project, "sub-feedback");
    const result = runSimulation("dc-motor", loaded.parameters, {
      parameterSources: loaded.sources,
      now: TIME,
    });
    const proposals = buildDesignChangeProposals({
      project,
      simulationId: "dc-motor",
      result,
      subsystemId: "sub-feedback",
      now: TIME,
    });
    const proposal = proposals.find((item) => item.proposedChanges.length > 0)!;
    const change = proposal.proposedChanges[0];

    const experiment = createExperiment({
      simulationId: "dc-motor",
      name: "Motor replacement evidence",
      hypothesis: "A higher-torque gearmotor will change the torque margin.",
      parameters: loaded.parameters,
      parameterSources: loaded.sources,
      projectId: project.id,
      projectTitle: project.title,
      subsystemId: "sub-feedback",
      subsystemName: "Feedback",
      now: TIME,
    });
    const projectWithEvidence = saveExperimentToProject(project, experiment);
    const snapshot = JSON.stringify(projectWithEvidence);

    const preview = previewProjectChange(projectWithEvidence, change, CHANGE_TIME);
    expect(JSON.stringify(projectWithEvidence)).toBe(snapshot);
    expect(preview.report.requiresApproval).toBe(true);
    expect(preview.report.affected.tasks.length).toBeGreaterThan(0);
    expect(preview.report.compatibilityChange).not.toBeNull();
    expect(preview.report.feasibilityChange).not.toBeNull();
    expect(preview.nextFeasibilityStatus).toBeTruthy();

    const applied = applyApprovedProjectChange(projectWithEvidence, change, CHANGE_TIME);
    expect(applied.project.blueprint!.components.find((item) => item.id === motor.id)?.catalogComponentId).toBe(
      "pololu-3704-20d-100-1",
    );
    expect(applied.project.buildBlueprint!.revision).toBeGreaterThan(project.buildBlueprint!.revision);
    expect(applied.project.compatibility).toBeTruthy();
    expect(applied.project.feasibility).toBeTruthy();
    expect(applied.project.feasibility!.batteryAssessment).toBeTruthy();
    expect(applied.report.affected.tasks.length).toBeGreaterThan(0);
    expect(applied.change.affectedTaskIds.length).toBeGreaterThan(0);
    expect(applied.change.approval.approvedBy).toBe("student");

    // The experiment remains stored as evidence, and the approved change links to it.
    expect(applied.project.experiments).toHaveLength(1);
    expect(applied.project.experiments![0].id).toBe(experiment.id);
    expect(applied.project.experiments![0].result).toEqual(experiment.result);
    const evidenceLinked = linkExperimentToChange(applied.project, experiment.id, applied.change.id);
    const stored = evidenceLinked.experiments![0];
    expect(stored.appliedChangeId).toBe(applied.change.id);
    expect(stored.supportingChangeIds).toContain(applied.change.id);
    expect(stored.result).toEqual(experiment.result);
    expect(stored.hypothesis).toBe(experiment.hypothesis);
    // The original project object and its evidence remain unchanged.
    expect(JSON.stringify(projectWithEvidence)).toBe(snapshot);
  });
});
