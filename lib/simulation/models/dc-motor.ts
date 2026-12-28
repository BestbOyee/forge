import type {
  SimulationDefinition,
  SimulationModelModule,
  SimulationParameterValues,
  SimulationSeries,
  SimulationSeriesPoint,
} from "@/types/simulation";
import { SIMULATION_MODEL_VERSIONS } from "../constants";
import { chooseStepPlan, downsamplePoints, rk4Step } from "../integration";
import { numericParameter } from "../validation";

export const DC_MOTOR_DEFINITION: SimulationDefinition = {
  id: "dc-motor",
  name: "DC motor behavior",
  category: "robotics-electronics",
  disciplines: ["robotics-electronics", "mechanical"],
  summary:
    "Model a brushed permanent-magnet DC motor from supply voltage, winding resistance, motor constants, load torque, inertia, and damping.",
  purpose:
    "Understand how voltage and load torque change angular speed, current, torque, and power before selecting a motor or driver.",
  modelKind: "simplified-physical",
  modelLabel: "Simplified physical model, RK4 time integration",
  modelVersion: SIMULATION_MODEL_VERSIONS["dc-motor"],
  relatedCatalogCategories: ["dc-motor", "servo-motor", "motor-driver", "power-supply", "battery"],
  parameters: [
    {
      id: "supplyVoltage",
      label: "Supply voltage",
      description: "DC voltage applied to the motor terminals.",
      unit: "V",
      kind: "number",
      min: 0,
      max: 60,
      step: 0.1,
      defaultValue: 6,
      illustrativeDefault: true,
    },
    {
      id: "loadTorque",
      label: "Load torque",
      description: "Constant torque the motor must turn at the output shaft.",
      unit: "N·m",
      kind: "number",
      min: 0,
      max: 100,
      step: 0.005,
      defaultValue: 0.05,
      illustrativeDefault: true,
    },
    {
      id: "duration",
      label: "Simulation duration",
      description: "How long to simulate the motor start-up from rest.",
      unit: "s",
      kind: "number",
      min: 0.02,
      max: 60,
      step: 0.05,
      defaultValue: 0.3,
      illustrativeDefault: true,
    },
    {
      id: "windingResistance",
      label: "Winding resistance",
      description: "Armature winding resistance. Very small values allow very high current.",
      unit: "Ω",
      kind: "number",
      min: 0.01,
      max: 1000,
      step: 0.01,
      defaultValue: 2.1,
      advanced: true,
      illustrativeDefault: true,
    },
    {
      id: "torqueConstant",
      label: "Torque constant (Kt)",
      description: "Torque produced per amp of armature current.",
      unit: "N·m/A",
      kind: "number",
      min: 0.0001,
      max: 5,
      step: 0.001,
      defaultValue: 0.18,
      advanced: true,
      illustrativeDefault: true,
    },
    {
      id: "backEmfConstant",
      label: "Back-EMF constant (Ke)",
      description: "Back-EMF generated per radian per second of rotation.",
      unit: "V·s/rad",
      kind: "number",
      min: 0.0001,
      max: 5,
      step: 0.005,
      defaultValue: 0.41,
      advanced: true,
      illustrativeDefault: true,
    },
    {
      id: "rotorInertia",
      label: "Rotational inertia",
      description: "Total inertia of the rotor, gears, and reflected load.",
      unit: "kg·m²",
      kind: "number",
      min: 0.0000001,
      max: 1,
      step: 0.00005,
      defaultValue: 0.00025,
      advanced: true,
      illustrativeDefault: true,
    },
    {
      id: "viscousDamping",
      label: "Viscous damping",
      description: "Friction and drag torque per unit angular velocity.",
      unit: "N·m·s/rad",
      kind: "number",
      min: 0,
      max: 1,
      step: 0.00001,
      defaultValue: 0.00002,
      advanced: true,
      illustrativeDefault: true,
    },
  ],
  equations: [
    {
      id: "electrical",
      title: "Electrical balance",
      expression: "I = (V − Ke · ω) / R",
      variables: [
        { symbol: "V", meaning: "Supply voltage", unit: "V" },
        { symbol: "I", meaning: "Armature current", unit: "A" },
        { symbol: "R", meaning: "Winding resistance", unit: "Ω" },
        { symbol: "Ke", meaning: "Back-EMF constant", unit: "V·s/rad" },
        { symbol: "ω", meaning: "Angular velocity", unit: "rad/s" },
      ],
    },
    {
      id: "mechanical",
      title: "Mechanical balance",
      expression: "J · dω/dt = Kt · I − τload − b · ω",
      variables: [
        { symbol: "J", meaning: "Rotational inertia", unit: "kg·m²" },
        { symbol: "Kt", meaning: "Torque constant", unit: "N·m/A" },
        { symbol: "τload", meaning: "Load torque", unit: "N·m" },
        { symbol: "b", meaning: "Viscous damping", unit: "N·m·s/rad" },
      ],
    },
    {
      id: "steady-state",
      title: "Steady-state speed",
      expression: "ωss = (Kt · V − R · τload) / (Kt · Ke + R · b)",
      variables: [
        { symbol: "ωss", meaning: "Steady-state angular velocity", unit: "rad/s" },
      ],
    },
    {
      id: "power",
      title: "Power and torque",
      expression: "τem = Kt · I   |   Pmech = τem · ω   |   Pelec = V · I",
      variables: [
        { symbol: "τem", meaning: "Electromagnetic torque", unit: "N·m" },
        { symbol: "Pmech", meaning: "Mechanical power", unit: "W" },
        { symbol: "Pelec", meaning: "Electrical input power", unit: "W" },
      ],
    },
  ],
  assumptions: [
    {
      id: "linear-motor",
      statement:
        "The motor is modeled as a linear brushed permanent-magnet DC motor with constant Kt, Ke, R, and b. Armature inductance is neglected, so current responds instantly.",
    },
    {
      id: "constant-load",
      statement:
        "Load torque is constant and does not depend on speed. Real loads (wheels, gears, propellers) often change with speed.",
    },
    {
      id: "damping",
      statement:
        "Viscous damping lumps friction and drag into one term proportional to speed. Static friction and gearbox backlash are not modeled.",
    },
    {
      id: "stall",
      statement:
        "If the load torque is at least the modeled starting torque, the motor is treated as stalled at zero speed. Real stall behavior includes heating and possible damage.",
    },
  ],
  limitations: [
    "No thermal model: winding temperature, resistance rise, and continuous-current heating are not predicted.",
    "No magnetic saturation, brush drop, gearbox efficiency, or nonlinear friction.",
    "No inductance means start-up current jumps instantly; real current rises over a short electrical time constant.",
    "Gearmotor catalog values are whole-motor measurements. Values derived from them with this linear model are approximations, not datasheet Kt/Ke/R.",
    "Predictions are theoretical model outputs, not measurements.",
  ],
  outputs: [
    { id: "steadyStateRpm", label: "Steady-state speed", unit: "rpm", description: "Analytical steady-state rotational speed." },
    { id: "steadyStateSpeedRadPerS", label: "Steady-state angular speed", unit: "rad/s", description: "Analytical steady-state angular velocity." },
    { id: "steadyStateCurrentA", label: "Steady-state current", unit: "A", description: "Armature current at steady state." },
    { id: "steadyStateTorqueNm", label: "Electromagnetic torque", unit: "N·m", description: "Torque produced at steady state." },
    { id: "mechanicalPowerW", label: "Mechanical output power", unit: "W", description: "Torque × steady-state angular speed." },
    { id: "electricalPowerW", label: "Electrical input power", unit: "W", description: "Supply voltage × steady-state current." },
    { id: "efficiencyPercent", label: "Efficiency", unit: "%", description: "Mechanical output power divided by electrical input power." },
    { id: "startingCurrentA", label: "Starting current (t = 0)", unit: "A", description: "Current at rest with the rotor not yet turning." },
    { id: "finalRpm", label: "Speed at end of simulation", unit: "rpm", description: "Integrated speed after the chosen duration." },
    { id: "timeConstantS", label: "Mechanical time constant", unit: "s", description: "Approximate time to reach 63% of steady-state speed." },
    { id: "noLoadSpeedRpm", label: "Modeled no-load speed", unit: "rpm", description: "Analytical speed with zero load torque and zero damping." },
  ],
  visualizations: ["chart", "motor-diagram"],
};

export interface DcMotorSteadyStateInput {
  supplyVoltage: number;
  windingResistance: number;
  torqueConstant: number;
  backEmfConstant: number;
  loadTorque: number;
  viscousDamping: number;
}

export interface DcMotorSteadyState {
  speedRadPerS: number;
  rpm: number;
  currentA: number;
  torqueNm: number;
  mechanicalPowerW: number;
  electricalPowerW: number;
  efficiencyPercent: number | null;
  noLoadSpeedRpm: number;
  startTorqueNm: number;
  stalled: boolean;
}

/** Analytical steady-state solution of the linear DC motor model. */
export function computeDcMotorSteadyState(input: DcMotorSteadyStateInput): DcMotorSteadyState {
  const { supplyVoltage: V, windingResistance: R, torqueConstant: Kt, backEmfConstant: Ke } = input;
  const { loadTorque, viscousDamping: b } = input;
  const noLoadSpeedRadPerS = V / Ke;
  const noLoadSpeedRpm = (noLoadSpeedRadPerS * 60) / (2 * Math.PI);
  const startTorqueNm = (Kt * V) / R;
  const stalled = startTorqueNm <= loadTorque;

  if (stalled) {
    const currentA = V / R;
    const torqueNm = Kt * currentA;
    const electricalPowerW = V * currentA;
    return {
      speedRadPerS: 0,
      rpm: 0,
      currentA,
      torqueNm,
      mechanicalPowerW: 0,
      electricalPowerW,
      efficiencyPercent: electricalPowerW > 0 ? 0 : null,
      noLoadSpeedRpm,
      startTorqueNm,
      stalled: true,
    };
  }

  const speedRadPerS = (Kt * V - R * loadTorque) / (Kt * Ke + R * b);
  const currentA = (V - Ke * speedRadPerS) / R;
  const torqueNm = Kt * currentA;
  const mechanicalPowerW = torqueNm * speedRadPerS;
  const electricalPowerW = V * currentA;
  const rpm = (speedRadPerS * 60) / (2 * Math.PI);

  return {
    speedRadPerS,
    rpm,
    currentA,
    torqueNm,
    mechanicalPowerW,
    electricalPowerW,
    efficiencyPercent: electricalPowerW > 0 ? (mechanicalPowerW / electricalPowerW) * 100 : null,
    noLoadSpeedRpm,
    startTorqueNm,
    stalled: false,
  };
}

function output(
  id: string,
  label: string,
  value: number | null,
  unit: string,
  note?: string | null,
): { id: string; label: string; value: number | null; unit: string; note?: string } {
  return { id, label, value, unit, ...(note ? { note } : {}) };
}

function runDcMotor(
  parameters: SimulationParameterValues,
): ReturnType<SimulationModelModule["run"]> {
  const V = numericParameter(parameters, "supplyVoltage");
  const R = numericParameter(parameters, "windingResistance");
  const Kt = numericParameter(parameters, "torqueConstant");
  const Ke = numericParameter(parameters, "backEmfConstant");
  const loadTorque = numericParameter(parameters, "loadTorque");
  const J = numericParameter(parameters, "rotorInertia");
  const b = numericParameter(parameters, "viscousDamping");
  const duration = numericParameter(parameters, "duration");

  const steady = computeDcMotorSteadyState({
    supplyVoltage: V,
    windingResistance: R,
    torqueConstant: Kt,
    backEmfConstant: Ke,
    loadTorque,
    viscousDamping: b,
  });

  const timeConstantS = J / (b + (Kt * Ke) / R);
  const warnings: string[] = [];
  const events: ReturnType<SimulationModelModule["run"]>["events"] = [];

  const targetDt = Math.min(duration / 200, timeConstantS / 20);
  const rawSteps = Math.ceil(duration / targetDt);
  const plan = chooseStepPlan(duration, targetDt, { minSteps: 200, maxSteps: 4000 });
  if (rawSteps > 4000) {
    warnings.push(
      "The mechanical time constant is very short compared with the simulated duration. The solver used the 4,000-step limit; the analytical steady-state outputs stay exact for this model.",
    );
  }

  const speedRadStart = 0;
  const currentFor = (omega: number) => (V - Ke * omega) / R;
  const derivative = (state: readonly number[]) => {
    const omega = state[0];
    const current = currentFor(omega);
    return [(Kt * current - loadTorque - b * omega) / J];
  };

  const timePoints: SimulationSeriesPoint[] = [];
  const speedPoints: SimulationSeriesPoint[] = [];
  const currentPoints: SimulationSeriesPoint[] = [];
  const torquePoints: SimulationSeriesPoint[] = [];
  const torqueSpeedPoints: SimulationSeriesPoint[] = [];

  const record = (t: number, omega: number) => {
    const current = currentFor(omega);
    const torque = Kt * current;
    timePoints.push({ x: t, y: omega });
    speedPoints.push({ x: t, y: (omega * 60) / (2 * Math.PI) });
    currentPoints.push({ x: t, y: current });
    torquePoints.push({ x: t, y: torque });
    torqueSpeedPoints.push({ x: omega, y: torque });
  };

  if (steady.stalled) {
    // A stalled motor stays at rest: we do not let the linear ODE spin backwards.
    record(0, 0);
    record(duration, 0);
    warnings.push(
      "The load torque is at least the modeled starting torque, so the motor cannot start this load from rest. In a real motor this is a stall: current stays high, no mechanical power is produced, and the winding can overheat quickly.",
    );
    events.push({
      id: "event-motor-stall",
      kind: "model-warning",
      time: 0,
      label: "Modeled stall condition",
      detail: `Starting torque ${steady.startTorqueNm.toFixed(4)} N·m is not greater than load torque ${loadTorque.toFixed(4)} N·m.`,
    });
  } else {
    let omega = speedRadStart;
    record(0, omega);
    const sampleEvery = Math.max(1, Math.floor(plan.steps / 200));
    for (let step = 1; step <= plan.steps; step += 1) {
      omega = rk4Step([omega], derivative, plan.dt)[0];
      if (!Number.isFinite(omega)) {
        throw new Error("The motor integration became numerically unstable. Try a different duration or parameter set.");
      }
      if (step % sampleEvery === 0 || step === plan.steps) {
        record(Math.min(duration, step * plan.dt), omega);
      }
    }
    const toleranceRpm = Math.max(0.5, Math.abs(steady.rpm) * 0.05);
    if (Math.abs((omega * 60) / (2 * Math.PI) - steady.rpm) > toleranceRpm) {
      warnings.push(
        "The simulated duration is shorter than about five mechanical time constants, so the final integrated speed has not fully reached steady state. Increase the duration to see the transient settle.",
      );
    }
  }

  if (steady.startTorqueNm > 5 && V > 0) {
    warnings.push(
      `The modeled starting current is ${(V / R).toFixed(2)} A. Check that the motor driver, wiring, and supply are rated for this current; this model does not predict heating or driver current limiting.`,
    );
  }

  const finalOmega = timePoints[timePoints.length - 1]?.y ?? 0;
  const finalRpm = (finalOmega * 60) / (2 * Math.PI);
  const finalCurrent = currentFor(finalOmega);
  const finalTorque = Kt * finalCurrent;

  const series: SimulationSeries[] = [
    {
      id: "speed-rpm",
      label: "Motor speed vs time",
      xLabel: "Time",
      xUnit: "s",
      yLabel: "Speed",
      yUnit: "rpm",
      points: downsamplePoints(speedPoints, 200),
    },
    {
      id: "current-a",
      label: "Motor current vs time",
      xLabel: "Time",
      xUnit: "s",
      yLabel: "Current",
      yUnit: "A",
      points: downsamplePoints(currentPoints, 200),
    },
    {
      id: "torque-nm",
      label: "Electromagnetic torque vs time",
      xLabel: "Time",
      xUnit: "s",
      yLabel: "Torque",
      yUnit: "N·m",
      points: downsamplePoints(torquePoints, 200),
    },
    {
      id: "torque-vs-speed",
      label: "Torque vs rotational speed",
      xLabel: "Angular speed",
      xUnit: "rad/s",
      yLabel: "Torque",
      yUnit: "N·m",
      points: downsamplePoints(torqueSpeedPoints, 200),
    },
  ];

  const outputs = [
    output("steadyStateRpm", "Steady-state speed", steady.rpm, "rpm"),
    output("steadyStateSpeedRadPerS", "Steady-state angular speed", steady.speedRadPerS, "rad/s"),
    output("steadyStateCurrentA", "Steady-state current", steady.currentA, "A"),
    output("steadyStateTorqueNm", "Electromagnetic torque", steady.torqueNm, "N·m"),
    output("mechanicalPowerW", "Mechanical output power", steady.mechanicalPowerW, "W"),
    output("electricalPowerW", "Electrical input power", steady.electricalPowerW, "W"),
    output(
      "efficiencyPercent",
      "Efficiency",
      steady.efficiencyPercent,
      "%",
      steady.efficiencyPercent == null ? "No electrical input power (supply voltage is zero)." : null,
    ),
    output("startingCurrentA", "Starting current (t = 0)", V / R, "A"),
    output(
      "finalRpm",
      "Speed at end of simulation",
      finalRpm,
      "rpm",
      steady.stalled ? "Motor is modeled as stalled." : null,
    ),
    output("timeConstantS", "Mechanical time constant", timeConstantS, "s"),
    output("noLoadSpeedRpm", "Modeled no-load speed", steady.noLoadSpeedRpm, "rpm"),
  ];

  if (steady.stalled) {
    warnings.push(
      `Final simulated torque (${finalTorque.toFixed(4)} N·m) is limited to the stalled motor's starting torque; no mechanical power is available.`,
    );
  }

  return {
    outputs,
    series,
    events,
    warnings: Array.from(new Set(warnings)),
    scenario: { kind: "none" },
  };
}

export const DC_MOTOR_MODULE: SimulationModelModule = {
  definition: DC_MOTOR_DEFINITION,
  run: (parameters) => runDcMotor(parameters),
};
