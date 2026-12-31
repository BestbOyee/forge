import { describe, expect, it } from "vitest";
import type { CatalogComponent, SpecNumber } from "@/types/catalog";
import type { EngineeringProject } from "@/types/project";
import type { StudioDesign } from "@/types/studio";
import type {
  StudioMechanicalConfig,
  StudioSimulationEvaluationInput,
  StudioStructuralConfig,
} from "@/types/studio-simulation";
import { makeProject } from "./fixtures";
import {
  addComponentToDocument,
  createEmptyStudioDesign,
  studioDocumentOf,
  updateInstanceInDocument,
} from "@/lib/studio/design";
import { synchronizeStudioDesign } from "@/lib/studio/sync";
import { getStudioCatalogComponent, componentCostUsd, componentMassG } from "@/lib/studio/library";
import {
  calculateStructuralStatics,
  formatSimulationValue,
  getDefaultSimulationConfig,
  listSimulationScenarios,
  runElectricalSimulation,
  runMechanicalSimulation,
  runStudioSimulation,
  runStructuralSimulation,
  studioDesignFingerprint,
} from "@/lib/studio/simulation";
import type { CatalogLookup } from "@/lib/studio/simulation/shared";
import {
  motorOutputTorqueNm,
  requiredForceN,
  tractiveForceN,
  wheelLinearSpeedMps,
} from "@/lib/studio/simulation/mechanical";
import {
  gearStageOutput,
  kgCmToNm,
  rpmToRadPerS,
  rimLinearSpeedMps,
} from "@/lib/studio/simulation/units";
import {
  batteryEnergyWh,
  electricalPowerW,
  estimatedRuntimeSeconds,
  interpolatedMotorCurrentA,
} from "@/lib/studio/simulation/electrical";
import {
  configurationDifferences,
  normalizeStudioSimulationRuns,
  compareStudioSimulationRuns,
  isRunOutdated,
  latestRunForType,
  latestRunPerType,
} from "@/lib/studio/simulation/history";
import { buildSimulationRecommendations } from "@/lib/studio/simulation/recommendations";
import {
  findSimulationReviewTask,
  SIMULATION_REVIEW_STAGE_ID,
  simulationReviewTaskId,
  syncSimulationReviewTask,
} from "@/lib/studio/simulation/roadmap";

const NOW = "2026-12-30T15:00:00.000Z";
const LATER = "2026-12-30T16:00:00.000Z";

function makeDesign(
  components: Array<{
    id: string;
    catalogComponentId: string;
    position?: { x: number; y: number; z: number };
  }>,
  connections: Array<{
    id: string;
    sourceInstanceId: string;
    targetInstanceId: string;
    connectionType: string;
  }> = [],
  overrides: { id?: string; revision?: number; updatedAt?: string } = {},
): StudioSimulationEvaluationInput["design"] {
  return {
    id: overrides.id ?? "design-phase4",
    revision: overrides.revision ?? 2,
    updatedAt: overrides.updatedAt ?? NOW,
    components: components.map((component, index) => ({
      id: component.id,
      catalogComponentId: component.catalogComponentId,
      position: component.position ?? { x: index * 12 - 12, y: 0, z: 0 },
      rotation: { x: 0, y: 0, z: 0 },
      scale: 1,
      configuration: {},
    })),
    connections,
  };
}

function withCatalogOverrides(
  overrides: Record<string, CatalogComponent | null>,
): CatalogLookup {
  return (id) => {
    if (Object.prototype.hasOwnProperty.call(overrides, id)) {
      return overrides[id];
    }
    return getStudioCatalogComponent(id);
  };
}

function cloneCatalog(id: string): CatalogComponent {
  const record = getStudioCatalogComponent(id);
  if (!record) throw new Error(`Catalog fixture missing ${id}`);
  return JSON.parse(JSON.stringify(record)) as CatalogComponent;
}

function mechanicalDesign(motorId = "pololu-3704-20d-100-1") {
  return makeDesign([
    { id: "motor-1", catalogComponentId: motorId, position: { x: 0, y: 0, z: 0 } },
    { id: "wheel-1", catalogComponentId: "pololu-3690-multi-hub-wheel", position: { x: 0, y: 0, z: 0 } },
    { id: "wheel-2", catalogComponentId: "pololu-3690-multi-hub-wheel", position: { x: 10, y: 0, z: 0 } },
    { id: "battery-1", catalogComponentId: "lipo-3v7-2000mah", position: { x: -10, y: 0, z: 0 } },
  ]);
}

function mechanicalConfig(
  overrides: Partial<StudioMechanicalConfig> = {},
): StudioMechanicalConfig {
  return {
    ...(getDefaultSimulationConfig("mechanical") as StudioMechanicalConfig),
    assemblyMassOverrideKg: 0.8,
    drivenWheelCount: 1,
    payloadMassKg: 0,
    surface: "smooth",
    inclineAngleDeg: 0,
    ...overrides,
  };
}

function electricalDesign() {
  return makeDesign([
    { id: "battery-1", catalogComponentId: "lipo-3v7-2000mah", position: { x: -12, y: 0, z: 0 } },
    { id: "motor-1", catalogComponentId: "pololu-3704-20d-100-1", position: { x: 0, y: 0, z: 0 } },
    { id: "driver-1", catalogComponentId: "tb6612fng", position: { x: 0, y: 0, z: 4 } },
    { id: "controller-1", catalogComponentId: "arduino-uno-r3", position: { x: 12, y: 0, z: 0 } },
    { id: "sensor-1", catalogComponentId: "hc-sr04", position: { x: 14, y: 0, z: 0 } },
  ]);
}

function structuralDesign() {
  return makeDesign([
    { id: "battery-1", catalogComponentId: "lipo-3v7-2000mah", position: { x: -10, y: 0, z: 0 } },
    { id: "controller-1", catalogComponentId: "arduino-uno-r3", position: { x: 10, y: 0, z: 0 } },
  ]);
}

describe("Studio Phase 4 — mechanical simulation", () => {
  it("converts torque, wheel speed, gear stage, tractive force, incline force, and acceleration", () => {
    expect(kgCmToNm(1)).toBeCloseTo(0.0980665, 7);
    expect(motorOutputTorqueNm(5.4)).toBeCloseTo(5.4 * 0.0980665, 6);

    // Extra gear stage multiplies torque and divides speed; catalog output ratings are not multiplied twice.
    const geared = gearStageOutput({
      inputTorqueNm: 0.2,
      inputSpeedRadPerS: 100,
      gearRatio: 5,
      efficiency: 0.8,
    });
    expect(geared.torqueNm).toBeCloseTo(0.8, 8);
    expect(geared.speedRadPerS).toBeCloseTo(20, 8);
    expect(() =>
      gearStageOutput({ inputTorqueNm: 0.2, inputSpeedRadPerS: 100, gearRatio: 0 }),
    ).toThrow(/Gear ratio/);

    const rpm = 140;
    const wheelDiameterMm = 80;
    const radiusM = 0.04;
    expect(wheelLinearSpeedMps(rpm, wheelDiameterMm)).toBeCloseTo(
      rpmToRadPerS(rpm) * radiusM,
      6,
    );
    expect(wheelLinearSpeedMps(rpm, wheelDiameterMm)).toBeCloseTo(0.58643, 4);
    expect(rimLinearSpeedMps(rpmToRadPerS(rpm), radiusM)).toBeCloseTo(0.58643, 4);

    expect(
      requiredForceN({
        massKg: 1,
        inclineAngleDeg: 30,
        rollingCoefficient: 0,
        gravity: 9.80665,
      }),
    ).toBeCloseTo(4.903325, 5);
    expect(
      requiredForceN({
        massKg: 2,
        inclineAngleDeg: 0,
        rollingCoefficient: 0.05,
        gravity: 10,
      }),
    ).toBeCloseTo(1, 8);

    expect(
      tractiveForceN({ totalTorqueNm: 0.5, wheelRadiusM: 0.04, efficiency: 0.7 }),
    ).toBeCloseTo(8.75, 8);

    const outcome = runMechanicalSimulation({
      projectId: "proj-phase4",
      design: mechanicalDesign(),
      config: mechanicalConfig({ payloadMassKg: 0.2 }),
      now: NOW,
      runId: "run-mech-1",
    });
    expect(outcome.available).toBe(true);
    const run = outcome.run!;
    expect(run.simulationType).toBe("mechanical");
    expect(run.designRevision).toBe(2);
    expect(run.id).toBe("run-mech-1");
    expect(run.approximate).toBe(true);
    expect(run.createdAt).toBe(NOW);

    const output = (id: string) =>
      run.outputs.find((item) => item.id === id)?.value as number;
    // Catalog output-shaft torque must NOT be multiplied by the 100:1 integrated gearbox again.
    expect(output("outputTorquePerMotorNm")).toBeCloseTo(0.5295591, 6);
    expect(output("totalOutputTorqueNm")).toBeCloseTo(0.5295591, 6);
    expect(output("wheelAngularVelocityRadS")).toBeCloseTo(rpmToRadPerS(140), 5);
    expect(output("maxLinearSpeedMps")).toBeCloseTo(
      rpmToRadPerS(140) * 0.04,
      5,
    );
    expect(output("availableTractiveForceN")).toBeCloseTo(9.26728425, 4);
    // Base assembly 0.8 kg plus 0.2 kg payload = 1.0 kg total moving mass.
    expect(output("totalMassKg")).toBeCloseTo(1.0, 6);
    expect(output("requiredForceN")).toBeCloseTo(1.0 * 9.80665 * 0.01, 5);
    expect(output("netTractiveForceN")).toBeCloseTo(
      output("availableTractiveForceN") - output("requiredForceN"),
      5,
    );
    expect(output("accelerationMps2")).toBeCloseTo(
      (output("availableTractiveForceN") - output("requiredForceN")) / 1.0,
      5,
    );
    expect(output("powerRequiredW")).toBeCloseTo(
      output("requiredForceN") * output("maxLinearSpeedMps"),
      5,
    );
    const torqueInput = run.inputs.find((item) => item.id.endsWith(".stallTorqueKgCm"));
    expect(torqueInput?.source).toBe("catalog");
    expect(torqueInput?.unit).toBe("kg·cm");
  });

  it("handles incline and acceleration mass changes deterministically", () => {
    const flat = runMechanicalSimulation({
      projectId: "proj-phase4",
      design: mechanicalDesign(),
      config: mechanicalConfig({ surface: "smooth", inclineAngleDeg: 0, assemblyMassOverrideKg: 0.8 }),
      now: NOW,
      runId: "run-flat",
    }).run!;
    const steep = runMechanicalSimulation({
      projectId: "proj-phase4",
      design: mechanicalDesign(),
      config: mechanicalConfig({ surface: "carpet", inclineAngleDeg: 30, assemblyMassOverrideKg: 0.8 }),
      now: NOW,
      runId: "run-steep",
    }).run!;
    const heavy = runMechanicalSimulation({
      projectId: "proj-phase4",
      design: mechanicalDesign(),
      config: mechanicalConfig({ surface: "smooth", inclineAngleDeg: 0, assemblyMassOverrideKg: 2.0 }),
      now: NOW,
      runId: "run-heavy",
    }).run!;
    const flatRequired = flat.outputs.find((item) => item.id === "requiredForceN")?.value as number;
    const steepRequired = steep.outputs.find((item) => item.id === "requiredForceN")?.value as number;
    expect(steepRequired).toBeGreaterThan(flatRequired);
    const steepAccel = steep.outputs.find((item) => item.id === "accelerationMps2")?.value as number;
    const heavyAccel = heavy.outputs.find((item) => item.id === "accelerationMps2")?.value as number;
    expect(steepAccel).toBeLessThan(flat.outputs.find((item) => item.id === "accelerationMps2")?.value as number);
    const flatAccel = flat.outputs.find((item) => item.id === "accelerationMps2")?.value as number;
    const availableForce = flat.outputs.find((item) => item.id === "availableTractiveForceN")
      ?.value as number;
    const heavyRequired = flat.outputs.find((item) => item.id === "requiredForceN")
      ?.value as number;
    expect(flatAccel).toBeCloseTo((availableForce - heavyRequired) / 0.8, 5);
    expect(heavyAccel).toBeCloseTo(
      (availableForce - (heavyRequired / 0.8) * 2.0) / 2.0,
      5,
    );
    // Identical inputs produce identical results.
    const repeat = runMechanicalSimulation({
      projectId: "proj-phase4",
      design: mechanicalDesign(),
      config: mechanicalConfig({ surface: "carpet", inclineAngleDeg: 30, assemblyMassOverrideKg: 0.8 }),
      now: NOW,
      runId: "run-steep-again",
    }).run!;
    expect(repeat.outputs).toEqual(steep.outputs);
  });

  it("blocks missing motor data with an explicit requirement instead of inventing values", () => {
    const brokenMotor = cloneCatalog("pololu-3704-20d-100-1");
    delete (brokenMotor.specs.mechanical as Record<string, SpecNumber | undefined>).stallTorqueKgCm;
    const outcome = runMechanicalSimulation(
      {
        projectId: "proj-phase4",
        design: mechanicalDesign(),
        config: mechanicalConfig(),
        now: NOW,
      },
      withCatalogOverrides({ "pololu-3704-20d-100-1": brokenMotor }),
    );
    expect(outcome.available).toBe(false);
    expect(outcome.run).toBeNull();
    const requirement = outcome.requirements.find((item) => item.id === "motor-spec-motor-1");
    expect(requirement?.label).toBe("Required motor data missing");
    expect(requirement?.detail).toContain("stall torque");
    expect(requirement?.action).toBe("select-component");
  });

  it("blocks invalid wheel dimensions", () => {
    for (const mutate of [
      (wheel: CatalogComponent) => {
        (wheel.specs.mechanical!.diameterMm as { value?: number }).value = 0;
      },
      (wheel: CatalogComponent) => {
        delete (wheel.specs.mechanical as Record<string, SpecNumber | undefined>).diameterMm;
      },
    ]) {
      const brokenWheel = cloneCatalog("pololu-3690-multi-hub-wheel");
      mutate(brokenWheel);
      const outcome = runMechanicalSimulation(
        {
          projectId: "proj-phase4",
          design: mechanicalDesign(),
          config: mechanicalConfig(),
          now: NOW,
        },
        withCatalogOverrides({ "pololu-3690-multi-hub-wheel": brokenWheel }),
      );
      expect(outcome.available).toBe(false);
      const requirement = outcome.requirements.find((item) => item.id === "wheel-diameter-wheel-1");
      expect(requirement?.label).toBe("Invalid wheel dimensions");
      expect(requirement?.detail).toContain("positive catalog diameter");
    }
  });

  it("requires mass data when no assembly mass override exists and labels source values", () => {
    const outcome = runMechanicalSimulation({
      projectId: "proj-phase4",
      design: mechanicalDesign(),
      config: mechanicalConfig({ assemblyMassOverrideKg: null }),
      now: NOW,
    });
    expect(outcome.available).toBe(false);
    expect(outcome.requirements.some((item) => item.action === "enter-mass")).toBe(true);
    const available = runMechanicalSimulation({
      projectId: "proj-phase4",
      design: mechanicalDesign(),
      config: mechanicalConfig({ assemblyMassOverrideKg: 0.8 }),
      now: NOW,
      runId: "mass-override",
    });
    expect(available.available).toBe(true);
    const massInput = available.run!.inputs.find((item) => item.id === "assembly.baseMassKg");
    expect(massInput?.source).toBe("user");
  });
});

describe("Studio Phase 4 — electrical simulation", () => {
  it("calculates power, battery energy, runtime, and multiple loads deterministically", () => {
    expect(electricalPowerW(3.7, 0.765)).toBeCloseTo(2.8305, 8);
    expect(batteryEnergyWh(3.7, 2)).toBeCloseTo(7.4, 8);
    expect(estimatedRuntimeSeconds({ usableEnergyWh: 6.29, averagePowerW: 2.8305 })).toBeCloseTo(
      (6.29 / 2.8305) * 3600,
      4,
    );
    expect(estimatedRuntimeSeconds({ usableEnergyWh: 6.29, averagePowerW: 0 })).toBeNull();
    expect(
      interpolatedMotorCurrentA({
        noLoadCurrentA: 0.15,
        stallCurrentA: 2.9,
        loadPercent: 20,
      }),
    ).toBeCloseTo(0.7, 8);

    const outcome = runElectricalSimulation({
      projectId: "proj-phase4",
      design: electricalDesign(),
      config: {
        operatingDurationMin: 30,
        activeMotorCount: 1,
        motorLoadPercent: 20,
        sensorActivityPercent: 100,
        additionalLoadMa: 50,
        usableBatteryFraction: null,
      },
      now: NOW,
      runId: "run-elec-1",
    });
    expect(outcome.available).toBe(true);
    const run = outcome.run!;
    const out = (id: string) => run.outputs.find((item) => item.id === id)?.value as number;
    expect(out("totalCurrentA")).toBeCloseTo(0.765, 6);
    expect(out("totalPowerW")).toBeCloseTo(3.7 * 0.765, 6);
    expect(out("batteryEnergyWh")).toBeCloseTo(7.4, 6);
    expect(out("usableBatteryEnergyWh")).toBeCloseTo(6.29, 6);
    expect(out("estimatedRuntimeS")).toBeCloseTo((6.29 / (3.7 * 0.765)) * 3600, 3);
    // Multiple loads: motor, ultrasonic sensor (15 mA catalog max), and 50 mA configured additional load.
    const roles = run.contributions.map((item) => item.role);
    expect(roles).toContain("battery");
    expect(roles).toContain("motor");
    expect(roles).toContain("sensor");
    expect(roles).toContain("load");
    expect(run.contributions.find((item) => item.role === "load")?.currentA).toBeCloseTo(0.05, 8);
    expect(run.contributions.find((item) => item.role === "sensor")?.currentA).toBeCloseTo(0.015, 8);
    // Unknown Arduino/driver current is excluded, explicitly flagged, and marks the result limited.
    expect(run.status).toBe("limited");
    expect(run.missingInputs.some((item) => item.includes("Arduino"))).toBe(true);
    expect(run.warnings.some((item) => item.includes("Arduino"))).toBe(true);
    expect(run.inputs.find((item) => item.id === "battery.capacityAh")?.source).toBe("catalog");
    expect(run.inputs.find((item) => item.id === "motor.motor-1.estimatedCurrentA")?.source).toBe(
      "estimated",
    );
    expect(run.inputs.find((item) => item.id === "usableBatteryFraction")?.source).toBe("assumed");

    const halfSensor = runElectricalSimulation({
      projectId: "proj-phase4",
      design: electricalDesign(),
      config: {
        operatingDurationMin: 30,
        activeMotorCount: 1,
        motorLoadPercent: 20,
        sensorActivityPercent: 50,
        additionalLoadMa: 50,
        usableBatteryFraction: null,
      },
      now: NOW,
      runId: "run-elec-half",
    }).run!;
    expect(halfSensor.outputs.find((item) => item.id === "totalCurrentA")?.value).toBeCloseTo(
      0.7575,
      6,
    );
  });

  it("flags battery and driver current-limit violations and voltage incompatibility", () => {
    const outcome = runElectricalSimulation({
      projectId: "proj-phase4",
      design: electricalDesign(),
      config: {
        operatingDurationMin: 60,
        activeMotorCount: 1,
        motorLoadPercent: 80,
        sensorActivityPercent: 100,
        additionalLoadMa: 0,
        usableBatteryFraction: null,
      },
      now: NOW,
      runId: "run-elec-limits",
    });
    expect(outcome.available).toBe(true);
    const run = outcome.run!;
    const out = (id: string) => run.outputs.find((item) => item.id === id)?.value;
    // 0.15 + 0.8*(2.9-0.15) = 2.35 A motor + 0.015 A sensor = 2.365 A > 2 A battery limit.
    expect(out("totalCurrentA")).toBeCloseTo(2.365, 6);
    expect(out("voltageCompatibility")).toBe("incompatible");
    expect(run.reviewNeeded).toBe(true);
    expect(run.warnings.some((item) => item.includes("continuous discharge limit"))).toBe(true);
    expect(run.warnings.some((item) => item.includes("continuous per-channel limit"))).toBe(true);
    expect(run.warnings.some((item) => item.includes("differs from motor"))).toBe(true);
    expect(run.warnings.some((item) => item.includes("outside controller"))).toBe(true);
    expect(typeof out("powerDemandRatio")).toBe("number");
    expect(out("powerDemandRatio")).toBeGreaterThan(1);
    // Runtime request 60 min is longer than the high-load estimate.
    expect(run.warnings.some((item) => item.includes("below the requested operating duration"))).toBe(
      true,
    );
  });

  it("blocks missing battery data and missing battery with clear requirements", () => {
    const brokenBattery = cloneCatalog("lipo-3v7-2000mah");
    delete (brokenBattery.specs.power as Record<string, SpecNumber | undefined>).capacityMah;
    const missingSpecs = runElectricalSimulation(
      {
        projectId: "proj-phase4",
        design: electricalDesign(),
        config: { ...(getDefaultSimulationConfig("electrical")) },
        now: NOW,
      },
      withCatalogOverrides({ "lipo-3v7-2000mah": brokenBattery }),
    );
    expect(missingSpecs.available).toBe(false);
    const requirement = missingSpecs.requirements.find(
      (item) => item.id === "electrical-battery-specs",
    );
    expect(requirement?.label).toBe("Battery voltage and capacity required");
    expect(requirement?.detail).toContain("battery voltage and capacity");
    expect(requirement?.action).toBe("inspect-component");

    const noBatteryDesign = makeDesign([
      { id: "motor-1", catalogComponentId: "pololu-3704-20d-100-1" },
      { id: "driver-1", catalogComponentId: "tb6612fng" },
    ]);
    const missingBattery = runElectricalSimulation({
      projectId: "proj-phase4",
      design: noBatteryDesign,
      config: { ...(getDefaultSimulationConfig("electrical")) },
      now: NOW,
    });
    expect(missingBattery.available).toBe(false);
    expect(missingBattery.requirements.some((item) => item.id === "electrical-battery-required")).toBe(
      true,
    );
  });
});

describe("Studio Phase 4 — structural simulation", () => {
  it("calculates moment, weight, and two-support reactions deterministically", () => {
    const statics = calculateStructuralStatics({
      totalMassKg: 2,
      centerOfMassXM: 0.25,
      supportLeftXM: 0,
      supportRightXM: 1,
      appliedLoadN: 10,
      loadDirection: "down",
      loadPositionXM: 0.75,
      gravity: 10,
    });
    expect(statics.weightN).toBeCloseTo(20, 8);
    expect(statics.totalDownN).toBeCloseTo(30, 8);
    expect(statics.momentAboutLeftSupportNm).toBeCloseTo(2 * 10 * 0.25 + 10 * 0.75, 8);
    expect(statics.rightReactionN).toBeCloseTo(12.5, 8);
    expect(statics.leftReactionN).toBeCloseTo(17.5, 8);
    expect(statics.supportSpanM).toBe(1);
    expect(statics.stabilityStatus).toBe("stable");
    expect(statics.comInsideSupports).toBe(true);

    const tipping = calculateStructuralStatics({
      totalMassKg: 2,
      centerOfMassXM: 1.2,
      supportLeftXM: 0,
      supportRightXM: 1,
      appliedLoadN: 0,
      loadDirection: "down",
      loadPositionXM: 1.2,
      gravity: 10,
    });
    expect(tipping.stabilityStatus).toBe("unstable");
    expect(tipping.comInsideSupports).toBe(false);
    expect(tipping.leftReactionN).toBeLessThan(0);
    expect(tipping.stabilityMarginM).toBeLessThan(0);
  });

  it("computes center of mass, total mass, and weight from catalog masses and placement", () => {
    const outcome = runStructuralSimulation({
      projectId: "proj-phase4",
      design: structuralDesign(),
      config: {
        ...(getDefaultSimulationConfig("structural") as StudioStructuralConfig),
        appliedLoadN: 2,
        loadDirection: "down",
        loadPositionXM: 0.05,
        supportLeftXM: -0.1,
        supportRightXM: 0.1,
        safetyFactorTarget: 2,
        componentMassOverridesKg: {},
      },
      now: NOW,
      runId: "run-struct-1",
    });
    expect(outcome.available).toBe(true);
    const run = outcome.run!;
    const out = (id: string) => run.outputs.find((item) => item.id === id)?.value as number;
    const totalMass = (34 + 25) / 1000;
    const comX = ((-10 * 34 + 10 * 25) / 59) / 100;
    const weight = totalMass * 9.80665;
    expect(out("totalMassKg")).toBeCloseTo(totalMass, 8);
    expect(out("centerOfMassXM")).toBeCloseTo(comX, 6);
    expect(out("totalWeightN")).toBeCloseTo(weight, 6);
    const moment = weight * (comX + 0.1) + 2 * (0.05 + 0.1);
    expect(out("momentAboutLeftSupportNm")).toBeCloseTo(moment, 6);
    expect(out("rightReactionN")).toBeCloseTo(moment / 0.2, 6);
    expect(out("leftReactionN")).toBeCloseTo(weight + 2 - moment / 0.2, 6);
    expect(out("stabilityStatus")).toBe("stable");
    expect(out("safetyFactor")).toBeNull();
    expect(run.status).toBe("limited");
    expect(run.warnings.some((item) => item.includes("capacity"))).toBe(true);
    expect(run.inputs.find((item) => item.id === "gravity")?.source).toBe("assumed");
    expect(run.inputs.find((item) => item.id === "structuralCapacity")?.source).toBe("unknown");
    expect(run.inputs.find((item) => item.id === "component.battery-1.massKg")?.source).toBe(
      "catalog",
    );
  });

  it("blocks missing component mass and missing geometry with explicit requirements", () => {
    const missingMassDesign = makeDesign([
      { id: "motor-1", catalogComponentId: "pololu-3704-20d-100-1", position: { x: -5, y: 0, z: 0 } },
      { id: "wheel-1", catalogComponentId: "pololu-3690-multi-hub-wheel", position: { x: 5, y: 0, z: 0 } },
    ]);
    const blocked = runStructuralSimulation({
      projectId: "proj-phase4",
      design: missingMassDesign,
      config: { ...(getDefaultSimulationConfig("structural")) },
      now: NOW,
    });
    expect(blocked.available).toBe(false);
    const requirement = blocked.requirements.find((item) => item.id === "structural-mass-motor-1");
    expect(requirement?.label).toBe("Component mass missing");
    expect(requirement?.action).toBe("enter-mass");

    const withOverride = runStructuralSimulation({
      projectId: "proj-phase4",
      design: missingMassDesign,
      config: {
        ...(getDefaultSimulationConfig("structural") as StudioStructuralConfig),
        componentMassOverridesKg: { "motor-1": 0.03 },
      },
      now: NOW,
      runId: "struct-override",
    });
    expect(withOverride.available).toBe(true);
    expect(withOverride.run!.outputs.find((item) => item.id === "totalMassKg")?.value).toBeCloseTo(
      0.053,
      5,
    );
    expect(withOverride.run!.inputs.find((item) => item.id === "component.motor-1.massKg")?.source).toBe(
      "user",
    );

    const unknownGeometry = makeDesign([
      { id: "unknown-1", catalogComponentId: "not-in-catalog" },
    ]);
    const missingGeometry = runStructuralSimulation({
      projectId: "proj-phase4",
      design: unknownGeometry,
      config: { ...(getDefaultSimulationConfig("structural")) },
      now: NOW,
    });
    expect(missingGeometry.available).toBe(false);
    expect(
      missingGeometry.requirements.some((item) => item.label === "Component geometry unknown"),
    ).toBe(true);

    const empty = runStructuralSimulation({
      projectId: "proj-phase4",
      design: makeDesign([]),
      config: { ...(getDefaultSimulationConfig("structural")) },
      now: NOW,
    });
    expect(empty.available).toBe(false);
    expect(empty.requirements.some((item) => item.id === "structural-empty")).toBe(true);

    const invalidPosition = makeDesign(
      [{ id: "battery-1", catalogComponentId: "lipo-3v7-2000mah" }],
    );
    invalidPosition.components[0].position = { x: Number.NaN, y: 0, z: 0 };
    const missingPlacement = runStructuralSimulation({
      projectId: "proj-phase4",
      design: invalidPosition,
      config: { ...(getDefaultSimulationConfig("structural")) },
      now: NOW,
    });
    expect(missingPlacement.available).toBe(false);
    expect(missingPlacement.requirements.some((item) => item.id === "structural-geometry")).toBe(true);
  });

  it("warns when the center of mass or load is outside the support span", () => {
    const outcome = runStructuralSimulation({
      projectId: "proj-phase4",
      design: structuralDesign(),
      config: {
        ...(getDefaultSimulationConfig("structural") as StudioStructuralConfig),
        appliedLoadN: 20,
        loadDirection: "down",
        loadPositionXM: 0.5,
        supportLeftXM: -0.05,
        supportRightXM: 0.05,
        safetyFactorTarget: 2,
        componentMassOverridesKg: {},
      },
      now: NOW,
      runId: "run-struct-tip",
    });
    const run = outcome.run!;
    expect(run.reviewNeeded).toBe(true);
    expect(run.outputs.find((item) => item.id === "stabilityStatus")?.value).toBe("unstable");
    expect(run.warnings.some((item) => item.includes("outside the support span"))).toBe(true);
    expect(run.warnings.some((item) => item.includes("negative"))).toBe(true);
  });
});

describe("Studio Phase 4 — scenarios, history, adaptive engineering, Blueprint and Roadmap integration", () => {
  it("runs scenarios without mutating the authoritative design and compares configuration differences", () => {
    const design = mechanicalDesign();
    const before = JSON.stringify(design);
    const presets = listSimulationScenarios("mechanical", design);
    expect(presets.map((preset) => preset.id)).toEqual([
      "flat",
      "moderate-incline",
      "steep-incline",
      "extra-payload",
    ]);
    const flatPreset = presets.find((preset) => preset.id === "flat")!;
    const steepPreset = presets.find((preset) => preset.id === "steep-incline")!;
    const flat = runStudioSimulation({
      type: "mechanical",
      input: {
        projectId: "proj-phase4",
        design,
        config: { ...(flatPreset.config as StudioMechanicalConfig), assemblyMassOverrideKg: 0.8, drivenWheelCount: 1 },
        scenarioName: flatPreset.name,
        now: NOW,
        runId: "scenario-flat",
      },
    }).run!;
    const steep = runStudioSimulation({
      type: "mechanical",
      input: {
        projectId: "proj-phase4",
        design,
        config: { ...(steepPreset.config as StudioMechanicalConfig), assemblyMassOverrideKg: 0.8, drivenWheelCount: 1 },
        scenarioName: steepPreset.name,
        now: NOW,
        runId: "scenario-steep",
      },
    }).run!;
    expect(JSON.stringify(design)).toBe(before);
    expect(flat.scenarioName).toBe("Flat surface");
    expect(steep.scenarioName).toBe("Steep incline");
    expect(steep.outputs.find((item) => item.id === "requiredForceN")?.value).toBeGreaterThan(
      flat.outputs.find((item) => item.id === "requiredForceN")?.value as number,
    );
    const comparison = compareStudioSimulationRuns(flat, steep);
    expect(comparison.sameSimulationType).toBe(true);
    expect(comparison.sameConfiguration).toBe(false);
    expect(comparison.designChanged).toBe(false);
    expect(comparison.summary).toContain("Configurations differ");
    const keys = comparison.configurationDifferences.map((item) => item.key);
    expect(keys).toContain("inclineAngleDeg");
    expect(keys).toContain("surface");
    expect(
      configurationDifferences("mechanical", flat.configuration, steep.configuration).length,
    ).toBeGreaterThan(0);
  });

  it("links runs to design revisions, marks old runs outdated, keeps history, and compares reruns", () => {
    const designRev2 = mechanicalDesign();
    const config = mechanicalConfig({ assemblyMassOverrideKg: 0.8, drivenWheelCount: 1 });
    const runRev2 = runMechanicalSimulation({
      projectId: "proj-phase4",
      design: designRev2,
      config,
      scenarioName: "Flat surface",
      now: NOW,
      runId: "run-rev2",
    }).run!;
    expect(runRev2.designId).toBe("design-phase4");
    expect(runRev2.designRevision).toBe(2);
    expect(runRev2.designFingerprint).toBe(studioDesignFingerprint(designRev2));

    const designRev2Moved = makeDesign(
      [
        { id: "motor-1", catalogComponentId: "pololu-3704-20d-100-1", position: { x: 1, y: 0, z: 0 } },
        { id: "wheel-1", catalogComponentId: "pololu-3690-multi-hub-wheel", position: { x: 0, y: 0, z: 0 } },
        { id: "wheel-2", catalogComponentId: "pololu-3690-multi-hub-wheel", position: { x: 10, y: 0, z: 0 } },
        { id: "battery-1", catalogComponentId: "lipo-3v7-2000mah", position: { x: -10, y: 0, z: 0 } },
      ],
      [],
      { revision: 2 },
    );
    expect(isRunOutdated(runRev2, designRev2, 2)).toBe(false);
    expect(isRunOutdated(runRev2, designRev2Moved, 2)).toBe(true);

    const designRev3 = makeDesign(
      [
        { id: "motor-1", catalogComponentId: "pololu-3702-20d-63-1", position: { x: 0, y: 0, z: 0 } },
        { id: "wheel-1", catalogComponentId: "pololu-3690-multi-hub-wheel", position: { x: 0, y: 0, z: 0 } },
        { id: "wheel-2", catalogComponentId: "pololu-3690-multi-hub-wheel", position: { x: 10, y: 0, z: 0 } },
        { id: "battery-1", catalogComponentId: "lipo-3v7-2000mah", position: { x: -10, y: 0, z: 0 } },
      ],
      [],
      { revision: 3, updatedAt: LATER },
    );
    const runRev3 = runMechanicalSimulation({
      projectId: "proj-phase4",
      design: designRev3,
      config,
      scenarioName: "Flat surface",
      now: LATER,
      runId: "run-rev3",
    }).run!;
    expect(runRev3.designRevision).toBe(3);
    expect(runRev3.designFingerprint).not.toBe(runRev2.designFingerprint);
    expect(isRunOutdated(runRev2, designRev3, 3)).toBe(true);
    expect(isRunOutdated(runRev3, designRev3, 3)).toBe(false);

    const history = normalizeStudioSimulationRuns([runRev3, runRev2, { bad: true }]);
    expect(history).toHaveLength(2);
    expect(history.map((run) => run.id)).toEqual(["run-rev2", "run-rev3"]);
    expect(latestRunForType(history, "mechanical")?.id).toBe("run-rev3");
    expect(latestRunPerType(history).find((entry) => entry.type === "mechanical")?.run?.id).toBe(
      "run-rev3",
    );
    expect(latestRunPerType(history).find((entry) => entry.type === "electrical")?.run).toBeNull();

    const comparison = compareStudioSimulationRuns(runRev2, runRev3);
    expect(comparison.sameConfiguration).toBe(true);
    expect(comparison.designChanged).toBe(true);
    expect(comparison.summary).toContain("output changes reflect the design change");
    const speedComparison = comparison.outputComparisons.find(
      (item) => item.id === "maxLinearSpeedMps",
    );
    expect(speedComparison?.direction).toBe("improved");
    const forceComparison = comparison.outputComparisons.find(
      (item) => item.id === "availableTractiveForceN",
    );
    expect(forceComparison?.direction).toBe("worsened");
    expect(formatSimulationValue(speedComparison?.to ?? null, "m/s")).toContain("m/s");
  });

  it("proposes a real catalog motor alternative with calculated impact and requires no silent mutation", () => {
    const design = mechanicalDesign("pololu-3702-20d-63-1");
    const before = JSON.stringify(design);
    const run = runMechanicalSimulation({
      projectId: "proj-phase4",
      design,
      config: mechanicalConfig({
        surface: "carpet",
        inclineAngleDeg: 30,
        assemblyMassOverrideKg: 1.5,
        drivenWheelCount: 1,
      }),
      scenarioName: "Steep incline",
      now: NOW,
      runId: "run-proposal",
    }).run!;
    expect(run.reviewNeeded).toBe(true);
    expect(run.warnings.some((item) => item.includes("Available tractive force"))).toBe(true);
    const recommendations = buildSimulationRecommendations({ run, design });
    const forceRecommendation = recommendations.find(
      (item) => item.id === "mechanical-insufficient-tractive-force",
    );
    expect(forceRecommendation).toBeDefined();
    const proposal = forceRecommendation!.proposedChanges.find(
      (change) => change.kind === "component-replacement",
    );
    expect(proposal).toBeDefined();
    expect(proposal!.apply).toEqual({
      instanceId: "motor-1",
      catalogComponentId: "pololu-3704-20d-100-1",
    });
    expect(proposal!.currentConfiguration).toContain("63:1 Gear Ratio");
    expect(proposal!.proposedConfiguration).toContain("100:1 Gear Ratio");
    expect(proposal!.expectedImpact).toContain("available tractive force");
    expect(proposal!.compatibilityConsequences.length).toBeGreaterThan(0);
    expect(JSON.stringify(design)).toBe(before);

    // The proposed replacement was evaluated with the deterministic engine and improves force.
    const proposedDesign = makeDesign(
      [
        { id: "motor-1", catalogComponentId: "pololu-3704-20d-100-1", position: { x: 0, y: 0, z: 0 } },
        { id: "wheel-1", catalogComponentId: "pololu-3690-multi-hub-wheel", position: { x: 0, y: 0, z: 0 } },
        { id: "wheel-2", catalogComponentId: "pololu-3690-multi-hub-wheel", position: { x: 10, y: 0, z: 0 } },
        { id: "battery-1", catalogComponentId: "lipo-3v7-2000mah", position: { x: -10, y: 0, z: 0 } },
      ],
      [],
      { revision: 3 },
    );
    const proposedRun = runMechanicalSimulation({
      projectId: "proj-phase4",
      design: proposedDesign,
      config: run.configuration as StudioMechanicalConfig,
      scenarioName: run.scenarioName,
      now: NOW,
      runId: "run-proposal-eval",
    }).run!;
    expect(proposedRun.outputs.find((item) => item.id === "availableTractiveForceN")?.value).toBeGreaterThan(
      run.outputs.find((item) => item.id === "availableTractiveForceN")?.value as number,
    );
    expect(componentCostUsd(getStudioCatalogComponent("pololu-3704-20d-100-1"))).toBeNull();
    expect(componentMassG(getStudioCatalogComponent("pololu-3704-20d-100-1"))).toBeNull();
  });

  it("creates and updates Roadmap review tasks once, preserves completed work, and never auto-clears warnings", () => {
    let doc = studioDocumentOf(createEmptyStudioDesign("proj-phase4", "Phase 4 rover", NOW));
    const add = (catalogId: string, id: string, position: { x: number; y: number; z: number }) => {
      const added = addComponentToDocument(doc, catalogId, { explicitId: id, now: NOW });
      if (!added) throw new Error(`Missing catalog fixture ${catalogId}`);
      doc = updateInstanceInDocument(added.document, id, { position }) ?? added.document;
    };
    add("lipo-3v7-2000mah", "battery-1", { x: -10, y: 0, z: 0 });
    add("pololu-3702-20d-63-1", "motor-1", { x: 0, y: 0, z: 0 });
    add("pololu-3690-multi-hub-wheel", "wheel-1", { x: 0, y: 0, z: 0 });
    add("pololu-3690-multi-hub-wheel", "wheel-2", { x: 10, y: 0, z: 0 });
    add("arduino-uno-r3", "controller-1", { x: 12, y: 0, z: 0 });

    const base = makeProject({ id: "proj-phase4", budget: 50 });
    if (!base.blueprint) throw new Error("Fixture project needs blueprint");
    const projectFixture: EngineeringProject = {
      ...base,
      blueprint: {
        ...base.blueprint,
        components: [],
        stages: [],
        subsystems: [],
        requiredTools: [],
        requiredMaterials: [],
        requiredSkills: [],
      },
      buildBlueprint: null,
      studioDesign: null,
      buildWorkspace: null,
      studioSimulationRuns: [],
    };
    const design: StudioDesign = {
      id: "design-phase4",
      projectId: "proj-phase4",
      name: doc.name,
      version: 1,
      createdAt: NOW,
      updatedAt: NOW,
      components: doc.components,
      connections: doc.connections,
    };
    const synced = synchronizeStudioDesign(projectFixture, design, { now: NOW });
    let project = synced.project;
    expect(project.buildBlueprint).not.toBeNull();
    expect(project.studioDesign?.revision).toBe(1);
    const designInput: StudioSimulationEvaluationInput["design"] = {
      id: project.studioDesign!.id,
      revision: project.studioDesign!.revision,
      updatedAt: project.studioDesign!.updatedAt,
      components: project.studioDesign!.components,
      connections: project.studioDesign!.connections ?? [],
    };
    const run = runMechanicalSimulation({
      projectId: project.id,
      design: designInput,
      config: mechanicalConfig({
        surface: "carpet",
        inclineAngleDeg: 30,
        assemblyMassOverrideKg: 1.5,
        drivenWheelCount: 1,
      }),
      scenarioName: "Steep incline",
      now: NOW,
      runId: "run-roadmap-1",
    }).run!;
    expect(run.reviewNeeded).toBe(true);
    project = {
      ...project,
      studioSimulationRuns: [run],
      updatedAt: NOW,
    };
    project = syncSimulationReviewTask(project, run, NOW);
    const taskId = simulationReviewTaskId("mechanical");
    const task = findSimulationReviewTask(project, "mechanical");
    expect(task?.id).toBe(taskId);
    expect(task?.title).toContain("Review mechanical performance");
    expect(task?.description).toContain(project.title);
    expect(task?.description).toContain("design revision 1");
    expect(task?.simulationRunId).toBe(run.id);
    expect(task?.componentInstanceIds).toEqual(designInput.components.map((item) => item.id));
    expect(project.buildBlueprint?.tasks.filter((item) => item.id === taskId)).toHaveLength(1);
    expect(
      project.buildBlueprint?.stages.find((stage) => stage.id === SIMULATION_REVIEW_STAGE_ID)
        ?.taskIds,
    ).toContain(taskId);

    // Saving another run with the same finding updates the same task, no duplicates.
    const secondRun = runMechanicalSimulation({
      projectId: project.id,
      design: designInput,
      config: mechanicalConfig({
        surface: "wood",
        inclineAngleDeg: 25,
        assemblyMassOverrideKg: 1.8,
        drivenWheelCount: 1,
      }),
      scenarioName: "Second check",
      now: LATER,
      runId: "run-roadmap-2",
    }).run!;
    expect(secondRun.reviewNeeded).toBe(true);
    project = syncSimulationReviewTask(
      { ...project, studioSimulationRuns: [...(project.studioSimulationRuns ?? []), secondRun] },
      secondRun,
      LATER,
    );
    expect(project.buildBlueprint?.tasks.filter((item) => item.id === taskId)).toHaveLength(1);
    expect(findSimulationReviewTask(project, "mechanical")?.simulationRunId).toBe(secondRun.id);

    // Completing the task does not clear the stored simulation warning.
    project = {
      ...project,
      buildBlueprint: {
        ...project.buildBlueprint!,
        tasks: project.buildBlueprint!.tasks.map((item) =>
          item.id === taskId
            ? {
                ...item,
                status: "completed",
                completedAt: LATER,
                completedValidity: "still-valid",
              }
            : item,
        ),
      },
    };
    expect(
      project.studioSimulationRuns?.find((item) => item.id === secondRun.id)?.warnings.length,
    ).toBeGreaterThan(0);
    expect(findSimulationReviewTask(project, "mechanical")?.status).toBe("completed");

    // A fresh run where the design meets the requirement removes/resolves the review task.
    const resolvedRun = runMechanicalSimulation({
      projectId: project.id,
      design: designInput,
      config: mechanicalConfig({
        surface: "smooth",
        inclineAngleDeg: 0,
        assemblyMassOverrideKg: 0.5,
        drivenWheelCount: 1,
      }),
      scenarioName: "Flat light",
      now: "2026-12-30T17:00:00.000Z",
      runId: "run-roadmap-resolved",
    }).run!;
    expect(resolvedRun.reviewNeeded).toBe(false);
    project = syncSimulationReviewTask(
      { ...project, studioSimulationRuns: [...(project.studioSimulationRuns ?? []), resolvedRun] },
      resolvedRun,
      "2026-12-30T17:00:00.000Z",
    );
    const resolvedTask = findSimulationReviewTask(project, "mechanical");
    expect(resolvedTask?.status).toBe("completed");
    expect(resolvedTask?.completedValidity).toBe("no-longer-relevant");
    expect(resolvedTask?.validityReason).toContain("no longer flags this concern");

    // Completing an unrelated task and changing the design keeps it completed.
    const unrelatedTask = project.buildBlueprint!.tasks.find(
      (item) => item.id !== taskId && item.primaryComponentId === "battery-1",
    );
    expect(unrelatedTask).toBeDefined();
    const completedUnrelatedId = unrelatedTask!.id;
    project = {
      ...project,
      buildBlueprint: {
        ...project.buildBlueprint!,
        tasks: project.buildBlueprint!.tasks.map((item) =>
          item.id === completedUnrelatedId
            ? { ...item, status: "completed", completedAt: LATER, completedValidity: "still-valid" }
            : item,
        ),
      },
    };
    const replacementDoc = updateInstanceInDocument(doc, "motor-1", {
      position: { x: 2, y: 0, z: 0 },
    })!;
    const changedDesign: StudioDesign = {
      ...design,
      updatedAt: "2026-12-30T18:00:00.000Z",
      components: replacementDoc.components,
      connections: replacementDoc.connections,
    };
    const afterChange = synchronizeStudioDesign(project, changedDesign, {
      now: "2026-12-30T18:00:00.000Z",
    }).project;
    const preservedUnrelated = afterChange.buildBlueprint?.tasks.find(
      (item) => item.id === completedUnrelatedId,
    );
    expect(preservedUnrelated?.status).toBe("completed");
    expect(preservedUnrelated?.completedValidity).toBe("still-valid");

    // A later simulation that still finds the limitation marks the completed review for re-check.
    const lingeringRun = runMechanicalSimulation({
      projectId: afterChange.id,
      design: {
        id: afterChange.studioDesign!.id,
        revision: afterChange.studioDesign!.revision,
        updatedAt: afterChange.studioDesign!.updatedAt,
        components: afterChange.studioDesign!.components,
        connections: afterChange.studioDesign!.connections ?? [],
      },
      config: mechanicalConfig({
        surface: "carpet",
        inclineAngleDeg: 30,
        assemblyMassOverrideKg: 1.5,
        drivenWheelCount: 1,
      }),
      scenarioName: "Steep again",
      now: "2026-12-30T19:00:00.000Z",
      runId: "run-roadmap-lingering",
    }).run!;
    expect(lingeringRun.reviewNeeded).toBe(true);
    const afterLingering = syncSimulationReviewTask(
      {
        ...afterChange,
        studioSimulationRuns: [...(afterChange.studioSimulationRuns ?? []), lingeringRun],
      },
      lingeringRun,
      "2026-12-30T19:00:00.000Z",
    );
    const lingeringTask = findSimulationReviewTask(afterLingering, "mechanical");
    expect(lingeringTask?.status).toBe("completed");
    expect(lingeringTask?.designReviewRequired).toBe(true);
    expect(lingeringTask?.completedValidity).toBe("requires-verification");
    void getDefaultSimulationConfig;
  });
});
