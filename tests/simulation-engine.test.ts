import { describe, expect, it } from "vitest";
import {
  SimulationValidationError,
  defaultParameterValues,
  getOutputValue,
  getSimulationDefinition,
  listSimulationDefinitions,
  listSimulationModelVersions,
  requireSimulationDefinition,
  runSimulation,
  validateSimulationInput,
} from "@/lib/simulation/engine";
import { computeDcMotorSteadyState } from "@/lib/simulation/models/dc-motor";
import { computeDcCircuit } from "@/lib/simulation/models/circuit";
import { differentialDriveTwist } from "@/lib/simulation/models/rover";
import { computeBatteryEstimate } from "@/lib/simulation/models/battery";
import { computeProjectileAnalytical } from "@/lib/simulation/models/projectile";
import { SIMULATION_MODEL_VERSIONS } from "@/lib/simulation/constants";
import type { RoverObstacle } from "@/types/simulation";

const FIXED_TIME = "2026-12-28T12:00:00.000Z";

function run(id: string, overrides: Record<string, number | string> = {}, options: { obstacles?: RoverObstacle[] } = {}) {
  const definition = requireSimulationDefinition(id);
  return runSimulation(id, { ...defaultParameterValues(definition), ...overrides }, {
    now: FIXED_TIME,
    obstacles: options.obstacles,
  });
}

describe("simulation definitions and validation", () => {
  it("registers the required deterministic models with documented metadata", () => {
    const definitions = listSimulationDefinitions();
    expect(definitions.map((item) => item.id).sort()).toEqual(
      ["battery-life", "dc-circuit", "dc-motor", "projectile", "rover-movement"].sort(),
    );
    for (const definition of definitions) {
      expect(definition.name.length).toBeGreaterThan(3);
      expect(definition.summary.length).toBeGreaterThan(20);
      expect(definition.equations.length).toBeGreaterThan(0);
      expect(definition.assumptions.length).toBeGreaterThan(0);
      expect(definition.limitations.length).toBeGreaterThan(0);
      expect(definition.outputs.length).toBeGreaterThan(0);
      expect(definition.modelVersion).toBe(
        SIMULATION_MODEL_VERSIONS[definition.id as keyof typeof SIMULATION_MODEL_VERSIONS],
      );
      for (const parameter of definition.parameters) {
        expect(parameter.label.length).toBeGreaterThan(0);
        expect(parameter.description.length).toBeGreaterThan(10);
        if (parameter.kind === "number") {
          expect(typeof parameter.min).toBe("number");
          expect(typeof parameter.max).toBe("number");
          expect(parameter.max!).toBeGreaterThan(parameter.min!);
          expect(parameter.unit.length).toBeGreaterThan(0);
        } else {
          expect(parameter.options?.length).toBeGreaterThan(1);
        }
      }
      for (const output of definition.outputs) {
        expect(output.label.length).toBeGreaterThan(0);
        expect(output.description.length).toBeGreaterThan(5);
      }
    }
    expect(listSimulationModelVersions()).toHaveLength(5);
  });

  it("rejects invalid, missing, unknown, and non-finite inputs with explicit errors and never clamps", () => {
    const definition = requireSimulationDefinition("dc-motor");
    const base = defaultParameterValues(definition);
    const missingSupplyVoltage = { ...base } as Record<string, unknown>;
    delete missingSupplyVoltage.supplyVoltage;
    const cases: Array<[Record<string, unknown>, string]> = [
      [{ ...base, supplyVoltage: 999 }, "supplyVoltage"],
      [{ ...base, supplyVoltage: -1 }, "supplyVoltage"],
      [{ ...base, windingResistance: Number.NaN }, "windingResistance"],
      [{ ...base, supplyVoltage: "6" }, "supplyVoltage"],
      [{ ...base, mysteryParameter: 3 }, "mysteryParameter"],
      [missingSupplyVoltage, "supplyVoltage"],
    ];
    for (const [raw, parameterId] of cases) {
      let caught: unknown = null;
      try {
        runSimulation("dc-motor", raw);
      } catch (error) {
        caught = error;
      }
      expect(caught).toBeInstanceOf(SimulationValidationError);
      const validationError = caught as SimulationValidationError;
      expect(validationError.errors.some((issue) => issue.parameterId === parameterId)).toBe(true);
    }
    // Invalid input is rejected before any computation; it is not clamped to the range.
    let outOfRange: unknown = null;
    try {
      runSimulation("dc-motor", { ...base, supplyVoltage: 999 });
    } catch (error) {
      outOfRange = error;
    }
    expect((outOfRange as SimulationValidationError).errors[0].message).toContain("999");
    expect(validateSimulationInput("dc-motor", base).ok).toBe(true);
    expect(validateSimulationInput("not-a-simulation", base).ok).toBe(false);
    expect(getSimulationDefinition("missing")).toBeNull();
  });

  it("returns deterministic, bounded results and required documentation fields", () => {
    const first = run("dc-motor");
    const second = run("dc-motor");
    expect(first.computedAt).toBe(FIXED_TIME);
    expect({ ...first, computedAt: "" }).toEqual({ ...second, computedAt: "" });
    expect(first.modelVersion).toBe("dc-motor-v1");
    expect(first.modelKind).toBe("simplified-physical");
    expect(first.assumptions.length).toBeGreaterThan(0);
    expect(first.limitations.length).toBeGreaterThan(0);
    expect(first.parameterSources.supplyVoltage.source).toBe("illustrative");
    for (const definition of listSimulationDefinitions()) {
      const result = runSimulation(definition.id, defaultParameterValues(definition), { now: FIXED_TIME });
      for (const series of result.series) {
        expect(series.points.length).toBeLessThanOrEqual(400);
      }
      expect(result.events.length).toBeLessThanOrEqual(100);
      expect(result.outputs.map((item) => item.id)).toEqual(definition.outputs.map((item) => item.id));
    }
  });
});

describe("DC motor model", () => {
  it("matches the analytical steady-state equations at the default parameters", () => {
    const V = 6;
    const R = 2.1;
    const Kt = 0.18;
    const Ke = 0.41;
    const loadTorque = 0.05;
    const b = 0.00002;
    const expectedSpeed = (Kt * V - R * loadTorque) / (Kt * Ke + R * b);
    const expectedCurrent = (V - Ke * expectedSpeed) / R;
    const expectedTorque = Kt * expectedCurrent;
    const expectedRpm = (expectedSpeed * 60) / (2 * Math.PI);
    const analytical = computeDcMotorSteadyState({
      supplyVoltage: V,
      windingResistance: R,
      torqueConstant: Kt,
      backEmfConstant: Ke,
      loadTorque,
      viscousDamping: b,
    });
    expect(analytical.stalled).toBe(false);
    const result = run("dc-motor");
    expect(getOutputValue(result, "steadyStateSpeedRadPerS")).toBeCloseTo(expectedSpeed, 8);
    expect(getOutputValue(result, "steadyStateRpm")).toBeCloseTo(expectedRpm, 8);
    expect(getOutputValue(result, "steadyStateCurrentA")).toBeCloseTo(expectedCurrent, 8);
    expect(getOutputValue(result, "steadyStateTorqueNm")).toBeCloseTo(expectedTorque, 8);
    expect(getOutputValue(result, "mechanicalPowerW")).toBeCloseTo(
      expectedTorque * expectedSpeed,
      8,
    );
    expect(getOutputValue(result, "electricalPowerW")).toBeCloseTo(V * expectedCurrent, 8);
    expect(getOutputValue(result, "efficiencyPercent")).toBeCloseTo(
      ((expectedTorque * expectedSpeed) / (V * expectedCurrent)) * 100,
      6,
    );
    // Ohm's law and back-EMF at steady state: V = I R + Ke ω.
    const ohm = expectedCurrent * R + Ke * expectedSpeed;
    expect(ohm).toBeCloseTo(V, 8);
  });

  it("shows the expected qualitative response to voltage and load changes", () => {
    const base = run("dc-motor");
    const higherVoltage = run("dc-motor", { supplyVoltage: 9 });
    const heavierLoad = run("dc-motor", { loadTorque: 0.2 });
    expect(getOutputValue(higherVoltage, "steadyStateRpm")!).toBeGreaterThan(
      getOutputValue(base, "steadyStateRpm")!,
    );
    expect(getOutputValue(higherVoltage, "steadyStateCurrentA")!).toBeGreaterThan(
      getOutputValue(base, "steadyStateCurrentA")!,
    );
    expect(getOutputValue(heavierLoad, "steadyStateRpm")!).toBeLessThan(
      getOutputValue(base, "steadyStateRpm")!,
    );
    expect(getOutputValue(heavierLoad, "steadyStateCurrentA")!).toBeGreaterThan(
      getOutputValue(base, "steadyStateCurrentA")!,
    );
  });

  it("integrates a first-order transient that approaches the analytical steady state", () => {
    const result = run("dc-motor", { duration: 0.5 });
    const speedSeries = result.series.find((series) => series.id === "speed-rpm")!;
    expect(speedSeries.points[0]).toEqual({ x: 0, y: 0 });
    const finalPoint = speedSeries.points[speedSeries.points.length - 1];
    const steadyRpm = getOutputValue(result, "steadyStateRpm")!;
    expect(finalPoint.y).toBeCloseTo(steadyRpm, 1);
    expect(finalPoint.x).toBeCloseTo(0.5, 6);
    expect(getOutputValue(result, "timeConstantS")).toBeCloseTo(
      0.00025 / (0.00002 + (0.18 * 0.41) / 2.1),
      10,
    );
    expect(result.series.map((series) => series.id)).toEqual([
      "speed-rpm",
      "current-a",
      "torque-nm",
      "torque-vs-speed",
    ]);
    expect(result.warnings).toEqual([]);
  });

  it("warns when the simulated duration is too short to reach steady state", () => {
    const result = run("dc-motor", { duration: 0.02 });
    const finalRpm = getOutputValue(result, "finalRpm")!;
    const steadyRpm = getOutputValue(result, "steadyStateRpm")!;
    expect(finalRpm).toBeGreaterThan(0);
    expect(finalRpm).toBeLessThan(steadyRpm * 0.97);
    expect(result.warnings.some((warning) => /shorter than about five mechanical time constants/i.test(warning))).toBe(true);
  });

  it("handles a modeled stall without allowing a backwards runaway", () => {
    const result = run("dc-motor", { loadTorque: 0.6 });
    expect(getOutputValue(result, "steadyStateRpm")).toBe(0);
    expect(getOutputValue(result, "steadyStateSpeedRadPerS")).toBe(0);
    expect(getOutputValue(result, "mechanicalPowerW")).toBe(0);
    expect(getOutputValue(result, "steadyStateCurrentA")).toBeCloseTo(6 / 2.1, 8);
    expect(getOutputValue(result, "finalRpm")).toBe(0);
    expect(result.warnings.some((warning) => /stall/i.test(warning))).toBe(true);
    expect(result.events.some((event) => event.label === "Modeled stall condition")).toBe(true);
    const speedSeries = result.series.find((series) => series.id === "speed-rpm")!;
    expect(speedSeries.points.every((point) => point.y === 0)).toBe(true);
  });

  it("handles zero voltage and extreme valid parameter combinations with finite outputs", () => {
    const zero = run("dc-motor", { supplyVoltage: 0, loadTorque: 0 });
    expect(getOutputValue(zero, "steadyStateRpm")).toBe(0);
    expect(getOutputValue(zero, "steadyStateCurrentA")).toBe(0);
    expect(getOutputValue(zero, "mechanicalPowerW")).toBe(0);
    expect(getOutputValue(zero, "efficiencyPercent")).toBeNull();
    const extreme = run("dc-motor", {
      supplyVoltage: 24,
      windingResistance: 0.1,
      torqueConstant: 1,
      backEmfConstant: 1,
      loadTorque: 0,
      rotorInertia: 0.01,
      viscousDamping: 0.0001,
      duration: 5,
    });
    for (const output of extreme.outputs) {
      if (output.value != null) expect(Number.isFinite(output.value)).toBe(true);
    }
    expect(extreme.warnings.some((warning) => /4,000-step limit/i.test(warning))).toBe(true);
    expect(extreme.warnings.some((warning) => /Check that the motor driver/i.test(warning))).toBe(true);
  });

  it("detects numerical instability for a very stiff valid parameter set and reports it clearly", () => {
    expect(() =>
      run("dc-motor", {
        supplyVoltage: 24,
        windingResistance: 0.1,
        torqueConstant: 1,
        backEmfConstant: 1,
        loadTorque: 0,
        rotorInertia: 1e-6,
        viscousDamping: 0,
        duration: 5,
      }),
    ).toThrow(/numerically unstable/i);
  });
});

describe("DC circuit model", () => {
  it("matches Ohm's law for a series network", () => {
    const result = run("dc-circuit");
    const expectedReq = 220 + 330;
    const expectedCurrent = 9 / expectedReq;
    expect(getOutputValue(result, "equivalentResistanceOhm")).toBeCloseTo(expectedReq, 9);
    expect(getOutputValue(result, "totalCurrentA")).toBeCloseTo(expectedCurrent, 10);
    expect(getOutputValue(result, "resistor1VoltageDropV")).toBeCloseTo(expectedCurrent * 220, 10);
    expect(getOutputValue(result, "resistor2VoltageDropV")).toBeCloseTo(expectedCurrent * 330, 10);
    expect(getOutputValue(result, "resistor1PowerW")).toBeCloseTo(expectedCurrent ** 2 * 220, 10);
    expect(getOutputValue(result, "resistor2PowerW")).toBeCloseTo(expectedCurrent ** 2 * 330, 10);
    expect(getOutputValue(result, "totalPowerW")).toBeCloseTo(9 * expectedCurrent, 10);
    expect(getOutputValue(result, "resistor3VoltageDropV")).toBeNull();
    expect(result.warnings).toEqual([]);
  });

  it("matches the parallel resistance formula and shared voltage", () => {
    const result = run("dc-circuit", {
      supplyVoltage: 12,
      configuration: "parallel",
      resistorCount: "3",
      resistance1: 100,
      resistance2: 200,
      resistance3: 400,
    });
    const expectedReq = 1 / (1 / 100 + 1 / 200 + 1 / 400);
    const expectedCurrent = 12 / expectedReq;
    expect(getOutputValue(result, "equivalentResistanceOhm")).toBeCloseTo(expectedReq, 9);
    expect(getOutputValue(result, "totalCurrentA")).toBeCloseTo(expectedCurrent, 10);
    expect(getOutputValue(result, "resistor1CurrentA")).toBeCloseTo(12 / 100, 10);
    expect(getOutputValue(result, "resistor2CurrentA")).toBeCloseTo(12 / 200, 10);
    expect(getOutputValue(result, "resistor3CurrentA")).toBeCloseTo(12 / 400, 10);
    expect(getOutputValue(result, "resistor3VoltageDropV")).toBeCloseTo(12, 10);
    expect(getOutputValue(result, "totalPowerW")).toBeCloseTo(12 * expectedCurrent, 10);
    expect(computeDcCircuit({ supplyVoltage: 12, configuration: "parallel", resistances: [100, 200, 400], powerRatingW: 0.25 }).resistors).toHaveLength(3);
  });

  it("flags resistor power ratings that are exceeded", () => {
    const result = run("dc-circuit", {
      supplyVoltage: 9,
      configuration: "series",
      resistorCount: "1",
      resistance1: 10,
      resistorPowerRating: 0.25,
    });
    expect(getOutputValue(result, "resistor1PowerW")).toBeCloseTo(8.1, 6);
    expect(result.warnings.some((warning) => /R1 dissipates 8\.100 W, above the 0\.25 W rating/i.test(warning))).toBe(true);
    expect(result.events[0]).toMatchObject({ kind: "model-warning", label: "R1 over power rating" });
  });

  it("handles zero supply voltage and single-resistor parallel warnings", () => {
    const zero = run("dc-circuit", { supplyVoltage: 0 });
    expect(getOutputValue(zero, "totalCurrentA")).toBe(0);
    expect(getOutputValue(zero, "totalPowerW")).toBe(0);
    expect(zero.warnings.some((warning) => /Supply voltage is zero/i.test(warning))).toBe(true);
    const singleParallel = run("dc-circuit", { configuration: "parallel", resistorCount: "1" });
    expect(singleParallel.warnings.some((warning) => /behaves the same as a single resistor/i.test(warning))).toBe(true);
  });
});

describe("Rover differential-drive model", () => {
  it("computes differential-drive kinematics correctly", () => {
    expect(
      differentialDriveTwist({
        wheelRadius: 0.04,
        wheelSeparation: 0.18,
        leftWheelAngularVelocity: 6,
        rightWheelAngularVelocity: 6,
      }),
    ).toEqual({ linearVelocityMps: 0.24, angularVelocityRadPerS: 0 });
    const turning = differentialDriveTwist({
      wheelRadius: 0.05,
      wheelSeparation: 0.2,
      leftWheelAngularVelocity: 4,
      rightWheelAngularVelocity: 8,
    });
    expect(turning.linearVelocityMps).toBeCloseTo(0.3, 12);
    expect(turning.angularVelocityRadPerS).toBeCloseTo(1, 12);
    const spin = differentialDriveTwist({
      wheelRadius: 0.04,
      wheelSeparation: 0.18,
      leftWheelAngularVelocity: -3,
      rightWheelAngularVelocity: 3,
    });
    expect(spin.linearVelocityMps).toBeCloseTo(0, 12);
    expect(spin.angularVelocityRadPerS).toBeCloseTo((2 * 3 * 0.04) / 0.18, 12);
  });

  it("moves straight forward at constant wheel speeds and resets to the documented start", () => {
    const result = run("rover-movement", {
      duration: 2,
      leftWheelAngularVelocity: 2,
      rightWheelAngularVelocity: 2,
    });
    const trail = result.series.find((series) => series.id === "trail")!;
    expect(trail.points[0]).toMatchObject({ x: 0.6, y: 0.5, heading: 0 });
    expect(getOutputValue(result, "finalX")).toBeCloseTo(0.6 + 0.08 * 2, 8);
    expect(getOutputValue(result, "finalY")).toBeCloseTo(0.5, 8);
    expect(getOutputValue(result, "finalHeadingDeg")).toBeCloseTo(0, 8);
    expect(getOutputValue(result, "distanceTraveledM")).toBeCloseTo(0.16, 8);
    expect(getOutputValue(result, "collisionCount")).toBe(0);
    expect(result.scenario.kind).toBe("rover-arena");
    expect(result.scenario.arena).toEqual({ widthM: 4, heightM: 3 });
    expect(result.series.some((series) => series.id === "x-position")).toBe(true);
    expect(result.series.some((series) => series.id === "heading")).toBe(true);
  });

  it("turns in place with opposing wheel velocities", () => {
    const result = run("rover-movement", {
      duration: 2,
      leftWheelAngularVelocity: -3,
      rightWheelAngularVelocity: 3,
    });
    expect(getOutputValue(result, "distanceTraveledM")).toBe(0);
    expect(getOutputValue(result, "finalX")).toBeCloseTo(0.6, 10);
    expect(getOutputValue(result, "finalY")).toBeCloseTo(0.5, 10);
    const expectedTurnDeg =
      ((2 * 3 * 0.04) / 0.18) * 2 * (180 / Math.PI);
    expect(getOutputValue(result, "finalHeadingDeg")).toBeCloseTo(expectedTurnDeg, 6);
  });

  it("detects obstacles with sensor rays and turns according to the avoidance rule", () => {
    const obstacle: RoverObstacle = { id: "test-obstacle", x: 1.3, y: 0.5, radius: 0.2 };
    const result = run("rover-movement", { duration: 4 }, { obstacles: [obstacle] });
    expect(result.scenario.obstacles).toEqual([obstacle]);
    expect(getOutputValue(result, "sensorDetectionCount")!).toBeGreaterThan(0);
    expect(getOutputValue(result, "obstacleAvoidanceCount")!).toBeGreaterThan(0);
    expect(result.events.some((event) => event.kind === "sensor-detection")).toBe(true);
    expect(result.events.some((event) => event.kind === "obstacle-avoidance")).toBe(true);
    // The front sensor sees the obstacle and the rover turns left (more clearance on the left ray).
    const avoidance = result.events.find((event) => event.kind === "obstacle-avoidance")!;
    expect(avoidance.detail).toContain("Turning left");
    const headingSeries = result.series.find((series) => series.id === "heading")!;
    expect(headingSeries.points[headingSeries.points.length - 1].y).toBeGreaterThan(0);
  });

  it("stops the rover after a collision and reports it as an event and warning", () => {
    const obstacle: RoverObstacle = { id: "close-obstacle", x: 0.95, y: 0.5, radius: 0.2 };
    const result = run("rover-movement", { duration: 5, sensorRange: 0.1 }, { obstacles: [obstacle] });
    expect(getOutputValue(result, "collisionCount")).toBe(1);
    const collision = result.events.find((event) => event.kind === "collision")!;
    expect(collision.label).toBe("Obstacle collision");
    expect(result.warnings.some((warning) => /collided and stopped/i.test(warning))).toBe(true);
    const trail = result.series.find((series) => series.id === "trail")!;
    expect(trail.points.length).toBeLessThanOrEqual(400);
    const stoppedX = getOutputValue(result, "finalX")!;
    const stoppedY = getOutputValue(result, "finalY")!;
    const lastPoint = trail.points[trail.points.length - 1];
    expect(lastPoint.x).toBeCloseTo(stoppedX, 9);
    expect(lastPoint.y).toBeCloseTo(stoppedY, 9);
    // After the collision the rover stays at the stopped pose for the rest of the run.
    expect(stoppedX).toBeLessThan(0.75);
  });

  it("stops at the arena boundary and supports an empty obstacle list", () => {
    const result = run("rover-movement", { duration: 20 }, { obstacles: [] });
    expect(result.scenario.obstacles).toEqual([]);
    expect(getOutputValue(result, "collisionCount")).toBe(1);
    const collision = result.events.find((event) => event.kind === "collision")!;
    expect(collision.label).toBe("Arena boundary collision");
    expect(getOutputValue(result, "finalX")!).toBeGreaterThan(4 - 0.09 - 0.02);
    expect(getOutputValue(result, "finalX")!).toBeLessThan(4 - 0.09);
    expect(getOutputValue(result, "finalY")).toBeCloseTo(0.5, 6);
  });

  it("warns about avoidance distance greater than sensor range and maximizes steps at 400", () => {
    const result = run("rover-movement", {
      avoidanceDistance: 1.5,
      sensorRange: 1,
      duration: 120,
    });
    expect(result.warnings.some((warning) => /Avoidance distance is larger than sensor range/i.test(warning))).toBe(true);
    const trail = result.series.find((series) => series.id === "trail")!;
    expect(trail.points.length).toBeLessThanOrEqual(400);
    expect(result.warnings.some((warning) => /coarse step size/i.test(warning))).toBe(true);
  });

  it("rejects invalid obstacle lists instead of silently fixing them", () => {
    expect(() =>
      run("rover-movement", {}, { obstacles: [{ id: "bad", x: 1, y: 1, radius: 0 }] }),
    ).toThrow(/invalid/i);
    expect(() =>
      run("rover-movement", {}, {
        obstacles: Array.from({ length: 31 }, (_, index) => ({
          id: `o-${index}`,
          x: 1,
          y: 1,
          radius: 0.1,
        })),
      }),
    ).toThrow(/at most 30 obstacles/i);
  });
});

describe("Battery consumption model", () => {
  it("computes current, power, energy, and runtime from capacity, duty cycle, and efficiency", () => {
    const result = run("battery-life");
    expect(getOutputValue(result, "usableCapacityMah")).toBeCloseTo(1600, 9);
    expect(getOutputValue(result, "averageLoadCurrentMa")).toBeCloseTo(400, 9);
    expect(getOutputValue(result, "averageBatteryCurrentMa")).toBeCloseTo(400 / 0.85, 8);
    expect(getOutputValue(result, "effectiveEfficiencyPercent")).toBeCloseTo(85, 9);
    expect(getOutputValue(result, "estimatedRuntimeHours")).toBeCloseTo(1600 / (400 / 0.85), 8);
    expect(getOutputValue(result, "continuousOnlyRuntimeHours")).toBeCloseTo(1600 / (300 / 0.85), 8);
    expect(getOutputValue(result, "usableEnergyWh")).toBeCloseTo(1.6 * 3.7, 9);
    expect(getOutputValue(result, "loadEnergyWh")).toBeCloseTo(1.6 * 3.7 * 0.85, 9);
    expect(getOutputValue(result, "loadPowerW")).toBeCloseTo((3.7 * 400) / 1000, 9);
    expect(getOutputValue(result, "batteryPowerW")).toBeCloseTo((3.7 * (400 / 0.85)) / 1000, 9);
    expect(result.warnings).toEqual([]);
    const chargeSeries = result.series.find((series) => series.id === "remaining-charge-percent")!;
    expect(chargeSeries.points[0]).toEqual({ x: 0, y: 100 });
    expect(chargeSeries.points[chargeSeries.points.length - 1].y).toBeCloseTo(0, 9);
  });

  it("uses no efficiency loss when no regulator is used and warns that efficiency is ignored", () => {
    const estimate = computeBatteryEstimate({
      batteryCapacityMah: 2000,
      nominalVoltage: 3.7,
      usableCapacityPercent: 100,
      regulatorUsed: "no",
      regulatorEfficiencyPercent: 85,
      continuousLoadCurrentMa: 400,
      intermittentLoadCurrentMa: 0,
      intermittentDutyPercent: 0,
      maxContinuousDischargeMa: 2000,
    });
    expect(estimate.effectiveEfficiency).toBe(1);
    expect(estimate.estimatedRuntimeHours).toBeCloseTo(5, 9);
    const result = run("battery-life", {
      regulatorUsed: "no",
      intermittentLoadCurrentMa: 0,
      continuousLoadCurrentMa: 400,
      usableCapacityPercent: 100,
    });
    expect(getOutputValue(result, "averageBatteryCurrentMa")).toBeCloseTo(400, 9);
    expect(result.warnings.some((warning) => /regulator efficiency setting is not applied/i.test(warning))).toBe(true);
    expect(result.warnings.some((warning) => /100% of nominal/i.test(warning))).toBe(true);
  });

  it("does not treat nominal capacity as fully usable by default", () => {
    const definition = requireSimulationDefinition("battery-life");
    const usable = definition.parameters.find((parameter) => parameter.id === "usableCapacityPercent")!;
    expect(usable.defaultValue).toBe(80);
    expect(definition.assumptions.some((assumption) => /not perfectly usable/i.test(assumption.statement))).toBe(true);
    const result = run("battery-life");
    expect(getOutputValue(result, "usableCapacityMah")!).toBeLessThan(2000);
  });

  it("reports undefined runtime when no load is connected and flags discharge overload", () => {
    const noLoad = run("battery-life", { continuousLoadCurrentMa: 0, intermittentLoadCurrentMa: 0 });
    expect(getOutputValue(noLoad, "estimatedRuntimeHours")).toBeNull();
    expect(getOutputValue(noLoad, "averageBatteryCurrentMa")).toBe(0);
    expect(noLoad.series).toEqual([]);
    expect(noLoad.warnings.some((warning) => /runtime is not defined/i.test(warning))).toBe(true);
    const overload = run("battery-life", { continuousLoadCurrentMa: 5000, intermittentLoadCurrentMa: 0 });
    expect(getOutputValue(overload, "averageBatteryCurrentMa")!).toBeGreaterThan(2000);
    expect(overload.warnings.some((warning) => /exceeds the configured continuous discharge limit/i.test(warning))).toBe(true);
  });

  it("handles extreme valid capacities and zero intermittent duty", () => {
    const long = run("battery-life", {
      batteryCapacityMah: 100000,
      nominalVoltage: 60,
      continuousLoadCurrentMa: 100,
      intermittentLoadCurrentMa: 0,
      intermittentDutyPercent: 0,
      usableCapacityPercent: 100,
      regulatorUsed: "no",
    });
    expect(getOutputValue(long, "estimatedRuntimeHours")).toBeCloseTo(1000, 9);
    for (const output of long.outputs) {
      if (output.value != null) expect(Number.isFinite(output.value)).toBe(true);
    }
  });
});

describe("Projectile and trajectory model", () => {
  it("matches the analytical constant-acceleration solution with no drag", () => {
    const expected = computeProjectileAnalytical({
      initialSpeed: 20,
      launchAngleDeg: 45,
      initialHeightM: 0,
      gravity: 9.81,
    });
    expect(expected.rangeM).toBeCloseTo((20 * 20 * Math.sin(Math.PI / 2)) / 9.81, 10);
    expect(expected.maxHeightM).toBeCloseTo((20 * Math.sin(Math.PI / 4)) ** 2 / (2 * 9.81), 10);
    expect(expected.flightTimeS).toBeCloseTo((2 * 20 * Math.sin(Math.PI / 4)) / 9.81, 10);
    expect(expected.impactSpeedMps).toBeCloseTo(20, 9);
    expect(expected.impactAngleDeg).toBeCloseTo(45, 9);
    const result = run("projectile", {
      initialSpeed: 20,
      launchAngleDeg: 45,
      initialHeightM: 0,
    });
    expect(getOutputValue(result, "rangeM")).toBeCloseTo(expected.rangeM, 8);
    expect(getOutputValue(result, "maxHeightM")).toBeCloseTo(expected.maxHeightM, 8);
    expect(getOutputValue(result, "flightTimeS")).toBeCloseTo(expected.flightTimeS, 8);
    expect(getOutputValue(result, "impactSpeedMps")).toBeCloseTo(20, 8);
    expect(getOutputValue(result, "impactAngleDeg")).toBeCloseTo(45, 8);
    expect(result.modelKind).toBe("analytical");
    const trajectory = result.series.find((series) => series.id === "trajectory")!;
    expect(trajectory.points[0]).toEqual({ x: 0, y: 0 });
    expect(trajectory.points[trajectory.points.length - 1].y).toBe(0);
    expect(trajectory.points[trajectory.points.length - 1].x).toBeCloseTo(expected.rangeM, 8);
    expect(result.events[0]).toMatchObject({ kind: "ground-impact" });
  });

  it("handles vertical launches, nonzero initial height, and immediate ground contact", () => {
    const vertical = run("projectile", { launchAngleDeg: 90, initialHeightM: 0 });
    expect(getOutputValue(vertical, "rangeM")!).toBeCloseTo(0, 8);
    expect(getOutputValue(vertical, "maxHeightM")).toBeCloseTo(100 / (2 * 9.81), 8);
    expect(getOutputValue(vertical, "flightTimeS")).toBeCloseTo(20 / 9.81, 8);
    expect(vertical.warnings.some((warning) => /90°/i.test(warning))).toBe(true);

    const elevated = run("projectile", { launchAngleDeg: 0, initialHeightM: 10 });
    expect(getOutputValue(elevated, "maxHeightM")).toBeCloseTo(10, 9);
    expect(getOutputValue(elevated, "apexTimeS")).toBe(0);
    expect(getOutputValue(elevated, "flightTimeS")).toBeCloseTo(Math.sqrt(20 / 9.81), 8);
    expect(getOutputValue(elevated, "rangeM")).toBeCloseTo(10 * Math.sqrt(20 / 9.81), 8);

    const immediate = run("projectile", { launchAngleDeg: 0, initialHeightM: 0 });
    expect(getOutputValue(immediate, "rangeM")).toBe(0);
    expect(getOutputValue(immediate, "flightTimeS")).toBe(0);
    expect(immediate.warnings.some((warning) => /lands immediately/i.test(warning))).toBe(true);
  });

  it("solves quadratic drag numerically with RK4 and reduces range and height", () => {
    const noDrag = run("projectile");
    const drag = run("projectile", { dragModel: "quadratic", dragCoefficientPerM: 0.01 });
    const strongDrag = run("projectile", { dragModel: "quadratic", dragCoefficientPerM: 0.05 });
    expect(drag.modelKind).toBe("numerical-approximation");
    expect(drag.modelLabel).toContain("RK4");
    expect(getOutputValue(drag, "rangeM")!).toBeLessThan(getOutputValue(noDrag, "rangeM")!);
    expect(getOutputValue(drag, "maxHeightM")!).toBeLessThan(getOutputValue(noDrag, "maxHeightM")!);
    expect(getOutputValue(strongDrag, "rangeM")!).toBeLessThan(getOutputValue(drag, "rangeM")!);
    expect(getOutputValue(drag, "impactSpeedMps")!).toBeLessThan(
      getOutputValue(noDrag, "impactSpeedMps")!,
    );
    expect(drag.events.some((event) => event.kind === "ground-impact")).toBe(true);
    const trajectory = drag.series.find((series) => series.id === "trajectory")!;
    expect(trajectory.points[trajectory.points.length - 1].y).toBe(0);
    expect(trajectory.points.length).toBeLessThanOrEqual(400);
    // The numerical drag result is a deterministic approximation.
    expect(getOutputValue(run("projectile", { dragModel: "quadratic", dragCoefficientPerM: 0.01 }), "rangeM")).toBe(
      getOutputValue(drag, "rangeM"),
    );
  });

  it("reduces k = 0 with quadratic drag selected exactly to the no-drag analytical case", () => {
    const noDrag = run("projectile");
    const zeroDrag = run("projectile", { dragModel: "quadratic", dragCoefficientPerM: 0 });
    expect(zeroDrag.modelKind).toBe("analytical");
    expect(getOutputValue(zeroDrag, "rangeM")).toBe(getOutputValue(noDrag, "rangeM"));
    expect(getOutputValue(zeroDrag, "maxHeightM")).toBe(getOutputValue(noDrag, "maxHeightM"));
    expect(zeroDrag.warnings.some((warning) => /k = 0/i.test(warning))).toBe(true);
  });

  it("bounds extreme numerical runs and warns when the time limit truncates the result", () => {
    const extreme = run("projectile", {
      initialSpeed: 150,
      launchAngleDeg: 90,
      initialHeightM: 1000,
      gravity: 1.6,
      dragModel: "quadratic",
      dragCoefficientPerM: 1,
    });
    for (const output of extreme.outputs) {
      if (output.value != null) expect(Number.isFinite(output.value)).toBe(true);
    }
    expect(getOutputValue(extreme, "flightTimeS")).toBe(300);
    expect(extreme.warnings.some((warning) => /300 s simulation limit/i.test(warning))).toBe(true);
    expect(extreme.events.some((event) => event.label === "Simulation time limit reached")).toBe(true);
    expect(extreme.series.find((series) => series.id === "trajectory")!.points.length).toBeLessThanOrEqual(400);
  });

  it("rejects invalid launch and drag parameters", () => {
    const invalidCases: Array<Record<string, string | number>> = [
      { initialSpeed: 0 },
      { launchAngleDeg: 91 },
      { gravity: 0 },
      { initialHeightM: -1 },
      { dragCoefficientPerM: -0.1 },
      { dragModel: "cubic" },
    ];
    for (const overrides of invalidCases) {
      expect(() => run("projectile", overrides)).toThrow(SimulationValidationError);
    }
  });
});
