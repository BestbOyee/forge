import type {
  SimulationDefinition,
  SimulationEvent,
  SimulationModelModule,
  SimulationParameterValues,
  SimulationSeries,
  SimulationSeriesPoint,
} from "@/types/simulation";
import { MAX_SERIES_POINTS, SIMULATION_MODEL_VERSIONS, STANDARD_GRAVITY_MPS2 } from "../constants";
import { downsamplePoints, rk4Step } from "../integration";
import { numericParameter, selectParameter } from "../validation";

export const PROJECTILE_DEFINITION: SimulationDefinition = {
  id: "projectile",
  name: "Projectile and trajectory",
  category: "aerospace",
  disciplines: ["aerospace", "mechanical"],
  summary:
    "Explore projectile motion with no drag (analytical) or quadratic air drag (numerical). Change speed, launch angle, initial height, and gravity.",
  purpose:
    "Connect launch parameters to range, maximum height, flight time, and impact speed, and see how drag changes a trajectory.",
  modelKind: "analytical",
  modelLabel: "Analytical model (no drag) with optional quadratic-drag numerical model",
  modelVersion: SIMULATION_MODEL_VERSIONS.projectile,
  relatedCatalogCategories: ["inertial-sensor", "pressure-sensor"],
  parameters: [
    {
      id: "initialSpeed",
      label: "Initial speed",
      description: "Magnitude of the launch velocity. A hand-thrown foam glider is typically 8–12 m/s.",
      unit: "m/s",
      kind: "number",
      min: 0.5,
      max: 150,
      step: 0.5,
      defaultValue: 10,
      illustrativeDefault: true,
    },
    {
      id: "launchAngleDeg",
      label: "Launch angle",
      description: "Angle above horizontal. 0° is horizontal and 90° is straight up. A gentle hand launch is about 10°–15°.",
      unit: "°",
      kind: "number",
      min: 0,
      max: 90,
      step: 1,
      defaultValue: 12,
      illustrativeDefault: true,
    },
    {
      id: "initialHeightM",
      label: "Initial height",
      description: "Height above the ground at launch. A standing hand launch is about 1.5 m.",
      unit: "m",
      kind: "number",
      min: 0,
      max: 1000,
      step: 0.5,
      defaultValue: 1.5,
      illustrativeDefault: true,
    },
    {
      id: "gravity",
      label: "Gravitational acceleration",
      description: "Local gravitational acceleration. Earth is about 9.81 m/s²; the Moon is about 1.62 m/s².",
      unit: "m/s²",
      kind: "number",
      min: 1.6,
      max: 30,
      step: 0.01,
      defaultValue: STANDARD_GRAVITY_MPS2,
    },
    {
      id: "dragModel",
      label: "Drag model",
      description: "No drag uses closed-form equations. Quadratic drag adds air resistance proportional to speed squared and is solved numerically.",
      unit: "",
      kind: "select",
      options: [
        { value: "none", label: "None (analytical)" },
        { value: "quadratic", label: "Quadratic drag (numerical)" },
      ],
      defaultValue: "none",
      advanced: true,
    },
    {
      id: "dragCoefficientPerM",
      label: "Quadratic drag coefficient (k)",
      description: "k = ρ·Cd·A / (2m) in 1/m. Used only when quadratic drag is selected.",
      unit: "1/m",
      kind: "number",
      min: 0,
      max: 1,
      step: 0.001,
      defaultValue: 0.01,
      advanced: true,
      illustrativeDefault: true,
    },
  ],
  equations: [
    {
      id: "no-drag",
      title: "No-drag projectile motion (constant acceleration)",
      expression:
        "x(t) = v0·cos(θ)·t   |   y(t) = h + v0·sin(θ)·t − ½·g·t²   |   vx = v0·cos(θ)   |   vy = v0·sin(θ) − g·t",
      variables: [
        { symbol: "v0", meaning: "Initial speed", unit: "m/s" },
        { symbol: "θ", meaning: "Launch angle", unit: "rad" },
        { symbol: "h", meaning: "Initial height", unit: "m" },
        { symbol: "g", meaning: "Gravitational acceleration", unit: "m/s²" },
        { symbol: "x, y", meaning: "Position", unit: "m" },
      ],
    },
    {
      id: "no-drag-range",
      title: "No-drag flight time and range",
      expression:
        "tflight = (v0·sinθ + √((v0·sinθ)² + 2·g·h)) / g   |   R = v0·cosθ · tflight   |   Hmax = h + (v0·sinθ)² / (2g) when vy0 > 0",
      variables: [
        { symbol: "tflight", meaning: "Time until y = 0", unit: "s" },
        { symbol: "R", meaning: "Horizontal range at impact", unit: "m" },
        { symbol: "Hmax", meaning: "Maximum height", unit: "m" },
      ],
    },
    {
      id: "drag-ode",
      title: "Quadratic drag equations (solved with RK4)",
      expression:
        "dvx/dt = −k · |v| · vx   |   dvy/dt = −g − k · |v| · vy   |   dx/dt = vx   |   dy/dt = vy",
      variables: [
        { symbol: "k", meaning: "Quadratic drag coefficient ρ·Cd·A/(2m)", unit: "1/m" },
        { symbol: "|v|", meaning: "Speed √(vx² + vy²)", unit: "m/s" },
      ],
    },
  ],
  assumptions: [
    {
      id: "constant-gravity",
      statement:
        "Gravity is constant and points straight down. Altitude dependence, Earth rotation, and wind are ignored.",
    },
    {
      id: "point-mass",
      statement:
        "The projectile is a point mass. Size, shape, spin, lift, and Magnus forces are ignored.",
    },
    {
      id: "drag-isotropic",
      statement:
        "Quadratic drag acts opposite to the velocity vector with a constant coefficient k. Air density and drag coefficient do not change with speed or altitude.",
    },
    {
      id: "flat-ground",
      statement: "The ground is a flat horizontal line at y = 0, and the projectile stops at first impact.",
    },
  ],
  limitations: [
    "Real trajectories include lift, spin, wind, changing air density, and non-constant gravity. This model does not.",
    "This is not a high-fidelity flight simulation and must not be used for safety-critical predictions or real launch planning.",
    "The quadratic drag coefficient k is an illustrative default unless you calculate it from your object's mass, area, and drag coefficient.",
    "The no-drag model is exact for the stated assumptions. The drag model is a numerical approximation whose accuracy depends on the fixed step size.",
    "Predictions are theoretical; only physical measurement validates real behavior.",
  ],
  outputs: [
    { id: "rangeM", label: "Horizontal range", unit: "m", description: "Horizontal distance at impact." },
    { id: "maxHeightM", label: "Maximum height", unit: "m", description: "Peak height above the ground." },
    { id: "flightTimeS", label: "Flight time", unit: "s", description: "Time from launch to impact." },
    { id: "impactSpeedMps", label: "Impact speed", unit: "m/s", description: "Speed magnitude at impact." },
    { id: "impactAngleDeg", label: "Impact angle", unit: "°", description: "Angle of the velocity below horizontal at impact." },
    { id: "apexTimeS", label: "Time to maximum height", unit: "s", description: "Time of peak height, or zero when launched at or below the peak." },
  ],
  visualizations: ["trajectory", "chart"],
};

export interface ProjectileAnalyticalInput {
  initialSpeed: number;
  launchAngleDeg: number;
  initialHeightM: number;
  gravity: number;
}

export interface ProjectileSummary {
  rangeM: number;
  maxHeightM: number;
  flightTimeS: number;
  impactSpeedMps: number;
  impactAngleDeg: number;
  apexTimeS: number;
}

/** Closed-form projectile solution for constant gravity with no drag. */
export function computeProjectileAnalytical(input: ProjectileAnalyticalInput): ProjectileSummary {
  const angleRad = (input.launchAngleDeg * Math.PI) / 180;
  const v0x = input.initialSpeed * Math.cos(angleRad);
  const v0y = input.initialSpeed * Math.sin(angleRad);
  const g = input.gravity;
  const h = input.initialHeightM;

  const flightTimeS = (v0y + Math.sqrt(v0y * v0y + 2 * g * h)) / g;
  const rangeM = v0x * flightTimeS;
  const apexTimeS = v0y > 0 ? v0y / g : 0;
  const maxHeightM = h + (v0y > 0 ? (v0y * v0y) / (2 * g) : 0);
  const impactVy = v0y - g * flightTimeS;
  const impactSpeedMps = Math.sqrt(v0x * v0x + impactVy * impactVy);
  const impactAngleDeg = (Math.atan2(Math.abs(impactVy), Math.abs(v0x)) * 180) / Math.PI;

  return {
    rangeM,
    maxHeightM,
    flightTimeS,
    impactSpeedMps,
    impactAngleDeg: v0x === 0 ? 90 : impactAngleDeg,
    apexTimeS,
  };
}

interface DragResult {
  summary: ProjectileSummary;
  trajectory: SimulationSeriesPoint[];
  heightVsTime: SimulationSeriesPoint[];
  truncated: boolean;
}

const DRAG_DT = 0.005;
const DRAG_MAX_TIME = 300;

function simulateQuadraticDrag(input: {
  initialSpeed: number;
  launchAngleDeg: number;
  initialHeightM: number;
  gravity: number;
  dragCoefficientPerM: number;
}): DragResult {
  const angleRad = (input.launchAngleDeg * Math.PI) / 180;
  const k = input.dragCoefficientPerM;
  const g = input.gravity;
  const vx0 = input.initialSpeed * Math.cos(angleRad);
  const vy0 = input.initialSpeed * Math.sin(angleRad);

  const derivative = (state: readonly number[]) => {
    const vx = state[2];
    const vy = state[3];
    const speed = Math.sqrt(vx * vx + vy * vy);
    return [vx, vy, -k * speed * vx, -g - k * speed * vy];
  };

  let state = [0, input.initialHeightM, vx0, vy0];
  let t = 0;
  let maxHeight = input.initialHeightM;
  let apexTime = 0;
  const trajectory: SimulationSeriesPoint[] = [{ x: 0, y: input.initialHeightM }];
  const heightVsTime: SimulationSeriesPoint[] = [{ x: 0, y: input.initialHeightM }];
  const maxSteps = Math.ceil(DRAG_MAX_TIME / DRAG_DT);
  let impact = false;
  let impactState = state;
  let impactTime = 0;
  let previous = state;

  // Immediate ground contact when launched horizontally from the ground.
  if (input.initialHeightM === 0 && vy0 <= 0) {
    return {
      summary: {
        rangeM: 0,
        maxHeightM: 0,
        flightTimeS: 0,
        impactSpeedMps: input.initialSpeed,
        impactAngleDeg: 0,
        apexTimeS: 0,
      },
      trajectory,
      heightVsTime,
      truncated: false,
    };
  }

  for (let step = 1; step <= maxSteps; step += 1) {
    previous = state;
    const next = rk4Step(state, derivative, DRAG_DT);
    if (next.some((value) => !Number.isFinite(value))) {
      throw new Error("The drag integration became numerically unstable. Try a smaller drag coefficient or initial speed.");
    }
    const nextT = step * DRAG_DT;
    if (next[1] <= 0) {
      // Interpolate to the ground crossing inside this step.
      const yPrev = previous[1];
      const yNext = next[1];
      const fraction = yPrev === yNext ? 0 : yPrev / (yPrev - yNext);
      const clamped = Math.min(1, Math.max(0, fraction));
      impactState = [
        previous[0] + (next[0] - previous[0]) * clamped,
        0,
        previous[2] + (next[2] - previous[2]) * clamped,
        previous[3] + (next[3] - previous[3]) * clamped,
      ];
      impactTime = t + (nextT - t) * clamped;
      t = impactTime;
      state = impactState;
      impact = true;
      trajectory.push({ x: impactState[0], y: 0 });
      heightVsTime.push({ x: impactTime, y: 0 });
      break;
    }
    state = next;
    t = nextT;
    if (state[1] > maxHeight) {
      maxHeight = state[1];
      apexTime = t;
    }
    if (step % Math.max(1, Math.floor((1 / DRAG_DT) * 0.02)) === 0 || step === maxSteps) {
      trajectory.push({ x: state[0], y: state[1] });
      heightVsTime.push({ x: t, y: state[1] });
    }
  }

  if (!impact) {
    // Truncated at the time limit; report the state at the limit clearly.
    trajectory.push({ x: state[0], y: state[1] });
    heightVsTime.push({ x: t, y: state[1] });
    const speed = Math.sqrt(state[2] * state[2] + state[3] * state[3]);
    return {
      summary: {
        rangeM: state[0],
        maxHeightM: maxHeight,
        flightTimeS: t,
        impactSpeedMps: speed,
        impactAngleDeg: (Math.atan2(Math.abs(state[3]), Math.abs(state[2])) * 180) / Math.PI,
        apexTimeS: apexTime,
      },
      trajectory,
      heightVsTime,
      truncated: true,
    };
  }

  const finalSpeed = Math.sqrt(
    impactState[2] * impactState[2] + impactState[3] * impactState[3],
  );
  const impactAngleDeg =
    Math.atan2(Math.abs(impactState[3]), Math.abs(impactState[2])) * 180 / Math.PI;

  return {
    summary: {
      rangeM: impactState[0],
      maxHeightM: maxHeight,
      flightTimeS: impactTime,
      impactSpeedMps: finalSpeed,
      impactAngleDeg: impactState[2] === 0 && impactState[3] === 0 ? 0 : impactAngleDeg,
      apexTimeS: apexTime,
    },
    trajectory,
    heightVsTime,
    truncated: false,
  };
}

function output(
  id: string,
  label: string,
  value: number | null,
  unit: string,
  note?: string | null,
) {
  return { id, label, value, unit, ...(note ? { note } : {}) };
}

function runProjectile(
  parameters: SimulationParameterValues,
): ReturnType<SimulationModelModule["run"]> {
  const initialSpeed = numericParameter(parameters, "initialSpeed");
  const launchAngleDeg = numericParameter(parameters, "launchAngleDeg");
  const initialHeightM = numericParameter(parameters, "initialHeightM");
  const gravity = numericParameter(parameters, "gravity");
  const dragModelValue = selectParameter(parameters, "dragModel");
  const dragModel = dragModelValue === "quadratic" ? "quadratic" : "none";
  const dragCoefficientPerM = numericParameter(parameters, "dragCoefficientPerM");

  // k = 0 in the quadratic model reduces exactly to the no-drag analytical solution.
  const useAnalytical = dragModel === "none" || dragCoefficientPerM === 0;
  const warnings: string[] = [];
  const events: SimulationEvent[] = [];
  let summary: ProjectileSummary;
  let trajectory: SimulationSeriesPoint[];
  let heightVsTime: SimulationSeriesPoint[];
  let modelKind: ReturnType<SimulationModelModule["run"]>["modelKind"];
  let modelLabel: string | undefined;

  if (useAnalytical) {
    summary = computeProjectileAnalytical({
      initialSpeed,
      launchAngleDeg,
      initialHeightM,
      gravity,
    });
    const angleRad = (launchAngleDeg * Math.PI) / 180;
    const v0x = initialSpeed * Math.cos(angleRad);
    const v0y = initialSpeed * Math.sin(angleRad);
    trajectory = [];
    heightVsTime = [];
    const samples = 120;
    for (let i = 0; i <= samples; i += 1) {
      const fraction = i / samples;
      const t = summary.flightTimeS * fraction;
      const y = Math.max(0, initialHeightM + v0y * t - 0.5 * gravity * t * t);
      trajectory.push({ x: v0x * t, y });
      heightVsTime.push({ x: t, y });
    }
    // Ensure the exact impact point is the last point.
    trajectory[trajectory.length - 1] = { x: summary.rangeM, y: 0 };
    heightVsTime[heightVsTime.length - 1] = { x: summary.flightTimeS, y: 0 };
    modelKind = "analytical";
    modelLabel =
      dragModel === "quadratic"
        ? "Analytical model (quadratic drag with k = 0 equals no drag)"
        : "Analytical model (no drag)";
    if (dragModel === "quadratic" && dragCoefficientPerM === 0) {
      warnings.push(
        "Quadratic drag is selected with k = 0, so the trajectory reduces exactly to the no-drag analytical case.",
      );
    }
  } else {
    const drag = simulateQuadraticDrag({
      initialSpeed,
      launchAngleDeg,
      initialHeightM,
      gravity,
      dragCoefficientPerM,
    });
    summary = drag.summary;
    trajectory = downsamplePoints(drag.trajectory, MAX_SERIES_POINTS);
    heightVsTime = downsamplePoints(drag.heightVsTime, 200);
    modelKind = "numerical-approximation";
    modelLabel = "Numerical approximation — quadratic drag (RK4, fixed step)";
    if (drag.truncated) {
      warnings.push(
        `The projectile was still above the ground after the ${DRAG_MAX_TIME} s simulation limit, so the result is truncated at that time.`,
      );
      events.push({
        id: "event-truncated",
        kind: "model-warning",
        time: DRAG_MAX_TIME,
        label: "Simulation time limit reached",
        detail: "The projectile was still airborne at the time limit; values are truncated, not an impact.",
      });
    }
  }

  if (summary.flightTimeS > 0) {
    events.push({
      id: "event-impact",
      kind: "ground-impact",
      time: summary.flightTimeS,
      label: "Ground impact",
      detail: `Impact at ${summary.rangeM.toFixed(2)} m horizontal distance after ${summary.flightTimeS.toFixed(2)} s at ${summary.impactSpeedMps.toFixed(2)} m/s.`,
    });
  }

  if (launchAngleDeg === 90) {
    warnings.push("The launch angle is 90°, so horizontal range is zero and the projectile moves straight up and down.");
  }
  if (initialHeightM === 0 && launchAngleDeg === 0) {
    warnings.push("The projectile starts on the ground with a horizontal launch, so it lands immediately.");
  }

  const series: SimulationSeries[] = [
    {
      id: "trajectory",
      label: "Height vs horizontal distance",
      xLabel: "Horizontal distance",
      xUnit: "m",
      yLabel: "Height",
      yUnit: "m",
      points: trajectory,
    },
    {
      id: "height-vs-time",
      label: "Height vs time",
      xLabel: "Time",
      xUnit: "s",
      yLabel: "Height",
      yUnit: "m",
      points: heightVsTime,
    },
  ];

  const outputs = [
    output("rangeM", "Horizontal range", summary.rangeM, "m"),
    output("maxHeightM", "Maximum height", summary.maxHeightM, "m"),
    output("flightTimeS", "Flight time", summary.flightTimeS, "s"),
    output("impactSpeedMps", "Impact speed", summary.impactSpeedMps, "m/s"),
    output("impactAngleDeg", "Impact angle", summary.impactAngleDeg, "°"),
    output("apexTimeS", "Time to maximum height", summary.apexTimeS, "s"),
  ];

  return {
    outputs,
    series,
    events,
    warnings: Array.from(new Set(warnings)),
    scenario: { kind: "trajectory" },
    ...(modelKind ? { modelKind } : {}),
    ...(modelLabel ? { modelLabel } : {}),
  };
}

export const PROJECTILE_MODULE: SimulationModelModule = {
  definition: PROJECTILE_DEFINITION,
  run: (parameters) => runProjectile(parameters),
};
