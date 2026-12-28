import type {
  RoverObstacle,
  SimulationDefinition,
  SimulationEvent,
  SimulationModelModule,
  SimulationParameterValues,
  SimulationSeries,
  SimulationSeriesPoint,
} from "@/types/simulation";
import {
  DEFAULT_ROVER_OBSTACLES,
  MAX_SIMULATION_EVENTS,
  ROVER_ARENA,
  ROVER_SENSOR_ANGLES_RAD,
  SIMULATION_MODEL_VERSIONS,
} from "../constants";
import { downsamplePoints } from "../integration";
import { numericParameter } from "../validation";

export const ROVER_DEFINITION: SimulationDefinition = {
  id: "rover-movement",
  name: "Autonomous rover movement",
  category: "robotics-electronics",
  disciplines: ["robotics-electronics", "mechanical"],
  summary:
    "Experiment with a differential-drive rover in a top-down arena. It follows your wheel speeds and turns away from obstacles detected by three simple range sensors.",
  purpose:
    "Understand wheel speed, wheel spacing, turning radius, sensor range, and obstacle avoidance before building a mobile robot.",
  modelKind: "simplified-physical",
  modelLabel: "Simplified kinematic model with rule-based sensor avoidance",
  modelVersion: SIMULATION_MODEL_VERSIONS["rover-movement"],
  relatedCatalogCategories: ["wheel", "dc-motor", "motor-driver", "sensor"],
  parameters: [
    {
      id: "leftWheelAngularVelocity",
      label: "Left wheel angular velocity",
      description: "Commanded angular velocity of the left wheel. Use a negative value to reverse it.",
      unit: "rad/s",
      kind: "number",
      min: -50,
      max: 50,
      step: 0.5,
      defaultValue: 6,
      illustrativeDefault: true,
    },
    {
      id: "rightWheelAngularVelocity",
      label: "Right wheel angular velocity",
      description: "Commanded angular velocity of the right wheel. Equal speeds drive straight; different speeds turn.",
      unit: "rad/s",
      kind: "number",
      min: -50,
      max: 50,
      step: 0.5,
      defaultValue: 6,
      illustrativeDefault: true,
    },
    {
      id: "sensorRange",
      label: "Sensor range",
      description: "Maximum distance a range sensor can detect an obstacle.",
      unit: "m",
      kind: "number",
      min: 0.1,
      max: 10,
      step: 0.1,
      defaultValue: 1.2,
      illustrativeDefault: true,
    },
    {
      id: "avoidanceDistance",
      label: "Avoidance distance",
      description: "When the front sensor detects an obstacle within this distance, the rover turns in place instead of driving forward.",
      unit: "m",
      kind: "number",
      min: 0.05,
      max: 5,
      step: 0.05,
      defaultValue: 0.35,
      illustrativeDefault: true,
    },
    {
      id: "avoidanceTurnRate",
      label: "Avoidance turn rate",
      description: "Angular velocity used to turn in place while avoiding an obstacle.",
      unit: "rad/s",
      kind: "number",
      min: 0.1,
      max: 20,
      step: 0.1,
      defaultValue: 2.5,
      illustrativeDefault: true,
    },
    {
      id: "wheelRadius",
      label: "Wheel radius",
      description: "Radius of each drive wheel. Wheel speed = angular velocity × radius.",
      unit: "m",
      kind: "number",
      min: 0.01,
      max: 0.5,
      step: 0.005,
      defaultValue: 0.04,
      illustrativeDefault: true,
    },
    {
      id: "wheelSeparation",
      label: "Wheel separation",
      description: "Distance between the contact points of the left and right wheels.",
      unit: "m",
      kind: "number",
      min: 0.05,
      max: 2,
      step: 0.01,
      defaultValue: 0.18,
      illustrativeDefault: true,
    },
    {
      id: "roverRadius",
      label: "Rover body radius",
      description: "Radius of the circular rover body used for collision checks.",
      unit: "m",
      kind: "number",
      min: 0.02,
      max: 0.5,
      step: 0.01,
      defaultValue: 0.09,
      advanced: true,
      illustrativeDefault: true,
    },
    {
      id: "duration",
      label: "Simulation duration",
      description: "Total time to simulate. The model uses at most 400 steps, so longer runs use larger steps.",
      unit: "s",
      kind: "number",
      min: 2,
      max: 120,
      step: 1,
      defaultValue: 20,
      advanced: true,
      illustrativeDefault: true,
    },
  ],
  equations: [
    {
      id: "wheel-velocities",
      title: "Wheel linear velocities",
      expression: "vL = ωL · r   |   vR = ωR · r",
      variables: [
        { symbol: "ωL, ωR", meaning: "Left and right wheel angular velocities", unit: "rad/s" },
        { symbol: "r", meaning: "Wheel radius", unit: "m" },
        { symbol: "vL, vR", meaning: "Wheel contact linear velocities", unit: "m/s" },
      ],
    },
    {
      id: "differential-drive",
      title: "Differential-drive kinematics",
      expression: "v = (vL + vR) / 2   |   ω = (vR − vL) / L",
      variables: [
        { symbol: "v", meaning: "Rover linear velocity", unit: "m/s" },
        { symbol: "ω", meaning: "Rover angular velocity (positive = counterclockwise)", unit: "rad/s" },
        { symbol: "L", meaning: "Wheel separation", unit: "m" },
      ],
    },
    {
      id: "pose-update",
      title: "Pose update (forward Euler)",
      expression: "x' = x + v · cos(θ) · Δt   |   y' = y + v · sin(θ) · Δt   |   θ' = θ + ω · Δt",
      variables: [
        { symbol: "x, y", meaning: "Rover position", unit: "m" },
        { symbol: "θ", meaning: "Heading (0 = +x direction, counterclockwise positive)", unit: "rad" },
        { symbol: "Δt", meaning: "Time step", unit: "s" },
      ],
    },
    {
      id: "sensor-rule",
      title: "Sensor avoidance rule",
      expression: "If dfront ≤ davoid: v = 0, ω = ±ωavoid toward the side with more clearance",
      variables: [
        { symbol: "dfront", meaning: "Front sensor distance to nearest obstacle", unit: "m" },
        { symbol: "davoid", meaning: "Avoidance distance", unit: "m" },
        { symbol: "ωavoid", meaning: "Avoidance turn rate", unit: "rad/s" },
      ],
    },
  ],
  assumptions: [
    {
      id: "planar-motion",
      statement:
        "The rover moves on a flat plane with no wheel slip, no acceleration limit, and no motor dynamics. Turns are instantaneous changes of wheel speed.",
    },
    {
      id: "sensor-model",
      statement:
        "Three ideal range sensors look straight ahead and ±30° from the heading. They measure the distance to the nearest circular obstacle along each ray up to the sensor range and give no noise.",
    },
    {
      id: "control-logic",
      statement:
        "The only autonomous behavior is the documented rule: if the front sensor sees an obstacle within the avoidance distance, turn in place toward the side with more clearance. There is no path planning or memory of earlier obstacles.",
    },
    {
      id: "arena",
      statement: "The arena is a fixed 4 m × 3 m rectangle. The rover starts at (0.6, 0.5) m heading along +x.",
    },
    {
      id: "collision",
      statement:
        "A collision with an obstacle or the arena boundary stops the rover for the rest of the run. The model does not simulate bouncing, sliding, damage, or recovery.",
    },
  ],
  limitations: [
    "No wheel slip, inertia, motor dynamics, or real sensor noise, beam width, or latency.",
    "Obstacles are circles; real obstacles have arbitrary shapes and soft or angled surfaces can mislead ultrasonic sensors.",
    "The avoidance rule is deliberately simple. It can get stuck in local traps and is not a navigation algorithm.",
    "The arena boundary is a hard stop; the rover cannot detect walls unless an obstacle represents them.",
    "Coarse time steps are used for long runs, so obstacle detection may miss very close approaches.",
    "Results are model predictions, not a guarantee that a physical rover will avoid collisions.",
  ],
  outputs: [
    { id: "distanceTraveledM", label: "Distance traveled", unit: "m", description: "Total path length actually driven." },
    { id: "finalX", label: "Final x position", unit: "m", description: "Rover x position at the end of the run." },
    { id: "finalY", label: "Final y position", unit: "m", description: "Rover y position at the end of the run." },
    { id: "finalHeadingDeg", label: "Final heading", unit: "°", description: "Heading measured counterclockwise from +x." },
    { id: "averageSpeedMps", label: "Average speed", unit: "m/s", description: "Distance traveled divided by simulated duration." },
    { id: "collisionCount", label: "Collisions", unit: "", description: "Number of obstacle or boundary collisions." },
    { id: "sensorDetectionCount", label: "Sensor detections", unit: "", description: "Number of new obstacle detections by the sensors." },
    { id: "obstacleAvoidanceCount", label: "Avoidance maneuvers", unit: "", description: "Times the rover began turning to avoid an obstacle." },
    { id: "minimumObstacleClearanceM", label: "Minimum obstacle clearance", unit: "m", description: "Smallest gap between the rover body and any obstacle." },
  ],
  visualizations: ["rover-arena", "chart"],
};

export interface DifferentialDriveTwist {
  linearVelocityMps: number;
  angularVelocityRadPerS: number;
}

/** Differential-drive kinematics: linear and angular velocity from wheel speeds. */
export function differentialDriveTwist(input: {
  wheelRadius: number;
  wheelSeparation: number;
  leftWheelAngularVelocity: number;
  rightWheelAngularVelocity: number;
}): DifferentialDriveTwist {
  const vLeft = input.leftWheelAngularVelocity * input.wheelRadius;
  const vRight = input.rightWheelAngularVelocity * input.wheelRadius;
  return {
    linearVelocityMps: (vLeft + vRight) / 2,
    angularVelocityRadPerS: (vRight - vLeft) / input.wheelSeparation,
  };
}

export interface Point2D {
  x: number;
  y: number;
}

/**
 * Distance along a ray to the first intersection with a circle, or null when
 * the ray does not hit the circle. Origin inside the circle returns 0.
 */
export function rayToCircleDistance(
  origin: Point2D,
  angleRad: number,
  circle: { x: number; y: number; radius: number },
): number | null {
  const dx = Math.cos(angleRad);
  const dy = Math.sin(angleRad);
  const ox = origin.x - circle.x;
  const oy = origin.y - circle.y;
  const b = ox * dx + oy * dy;
  const c = ox * ox + oy * oy - circle.radius * circle.radius;
  const discriminant = b * b - c;
  if (discriminant < 0) return null;
  const sqrt = Math.sqrt(discriminant);
  const t1 = -b - sqrt;
  const t2 = -b + sqrt;
  if (t1 >= 0) return t1;
  if (t2 >= 0) return 0;
  return null;
}

function validateObstacles(obstacles: readonly RoverObstacle[]): RoverObstacle[] {
  if (!Array.isArray(obstacles)) {
    throw new Error("Rover obstacles must be a list.");
  }
  if (obstacles.length > 30) {
    throw new Error("The rover arena supports at most 30 obstacles.");
  }
  return obstacles.map((obstacle, index) => {
    if (
      !obstacle ||
      typeof obstacle.id !== "string" ||
      !Number.isFinite(obstacle.x) ||
      !Number.isFinite(obstacle.y) ||
      !Number.isFinite(obstacle.radius) ||
      obstacle.radius <= 0 ||
      obstacle.radius > 2
    ) {
      throw new Error(
        `Obstacle ${index + 1} is invalid. Each obstacle needs a finite position and a radius between 0 and 2 m.`,
      );
    }
    return { ...obstacle };
  });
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

function runRover(
  parameters: SimulationParameterValues,
  context: { obstacles?: RoverObstacle[] },
): ReturnType<SimulationModelModule["run"]> {
  const wheelRadius = numericParameter(parameters, "wheelRadius");
  const wheelSeparation = numericParameter(parameters, "wheelSeparation");
  const leftWheelAngularVelocity = numericParameter(parameters, "leftWheelAngularVelocity");
  const rightWheelAngularVelocity = numericParameter(parameters, "rightWheelAngularVelocity");
  const sensorRange = numericParameter(parameters, "sensorRange");
  const avoidanceDistance = numericParameter(parameters, "avoidanceDistance");
  const avoidanceTurnRate = numericParameter(parameters, "avoidanceTurnRate");
  const roverRadius = numericParameter(parameters, "roverRadius");
  const duration = numericParameter(parameters, "duration");

  const obstacles = validateObstacles(
    context.obstacles ?? DEFAULT_ROVER_OBSTACLES.map((obstacle) => ({ ...obstacle })),
  );

  const warnings: string[] = [];
  if (avoidanceDistance > sensorRange) {
    warnings.push(
      "Avoidance distance is larger than sensor range. The rover can only start avoiding after an obstacle is inside the sensor range.",
    );
  }
  if (roverRadius > ROVER_ARENA.widthM / 2 || roverRadius > ROVER_ARENA.heightM / 2) {
    throw new Error("Rover body radius is too large for the fixed 4 m × 3 m arena.");
  }

  const steps = Math.min(400, Math.max(80, Math.ceil(duration / 0.05)));
  const dt = duration / steps;
  if (dt > 0.1) {
    warnings.push(
      `The duration needs ${steps} steps, so each step is ${dt.toFixed(2)} s. Close obstacles may be missed at this coarse step size.`,
    );
  }

  const twist = differentialDriveTwist({
    wheelRadius,
    wheelSeparation,
    leftWheelAngularVelocity,
    rightWheelAngularVelocity,
  });

  let x: number = ROVER_ARENA.startX;
  let y: number = ROVER_ARENA.startY;
  let heading: number = ROVER_ARENA.startHeadingRad;
  let distanceTraveled = 0;
  let collisionCount = 0;
  let sensorDetectionCount = 0;
  let avoidanceCount = 0;
  let minClearance: number | null = obstacles.length > 0 ? Infinity : null;
  let wasAvoiding = false;
  let stoppedByCollision = false;

  const events: SimulationEvent[] = [];
  const pushEvent = (event: Omit<SimulationEvent, "id">) => {
    if (events.length >= MAX_SIMULATION_EVENTS) return;
    events.push({ ...event, id: `rover-event-${events.length + 1}` });
  };

  const trailPoints: SimulationSeriesPoint[] = [{ x, y, heading }];
  const xPoints: SimulationSeriesPoint[] = [{ x: 0, y: x }];
  const yPoints: SimulationSeriesPoint[] = [{ x: 0, y }];
  const headingPoints: SimulationSeriesPoint[] = [{ x: 0, y: (heading * 180) / Math.PI }];

  let activeDetections = new Set<string>();

  const sensorReadings = (poseX: number, poseY: number, poseHeading: number) => {
    const rays: { key: "left" | "center" | "right"; label: string; offset: number }[] = [
      { key: "left", label: "front-left sensor", offset: ROVER_SENSOR_ANGLES_RAD.left },
      { key: "center", label: "front sensor", offset: ROVER_SENSOR_ANGLES_RAD.center },
      { key: "right", label: "front-right sensor", offset: ROVER_SENSOR_ANGLES_RAD.right },
    ];
    const distances: Record<"left" | "center" | "right", number | null> = {
      left: null,
      center: null,
      right: null,
    };
    const detections: { key: string; label: string; obstacle: RoverObstacle; distance: number }[] = [];
    for (const ray of rays) {
      const angle = poseHeading + ray.offset;
      let nearest: { distance: number; obstacle: RoverObstacle } | null = null;
      for (const obstacle of obstacles) {
        const distance = rayToCircleDistance({ x: poseX, y: poseY }, angle, obstacle);
        if (distance == null || distance > sensorRange) continue;
        if (nearest == null || distance < nearest.distance) {
          nearest = { distance, obstacle };
        }
      }
      distances[ray.key] = nearest ? nearest.distance : null;
      if (nearest) {
        detections.push({
          key: `${ray.key}:${nearest.obstacle.id}`,
          label: ray.label,
          obstacle: nearest.obstacle,
          distance: nearest.distance,
        });
      }
    }
    return { distances, detections };
  };

  for (let step = 1; step <= steps; step += 1) {
    const t = step * dt;

    if (stoppedByCollision) {
      trailPoints.push({ x, y, heading });
      xPoints.push({ x: t, y: x });
      yPoints.push({ x: t, y });
      headingPoints.push({ x: t, y: (heading * 180) / Math.PI });
      continue;
    }

    // 1. Sense.
    const sensed = sensorReadings(x, y, heading);
    const presentKeys = new Set(sensed.detections.map((detection) => detection.key));
    for (const detection of sensed.detections) {
      if (!activeDetections.has(detection.key)) {
        sensorDetectionCount += 1;
        pushEvent({
          kind: "sensor-detection",
          time: t,
          label: "Obstacle detected",
          detail: `The ${detection.label} detected an obstacle at ${detection.distance.toFixed(2)} m.`,
        });
      } else {
        // Keep the active key; no new event.
      }
    }
    activeDetections = presentKeys;

    // 2. Decide motion using the documented rule.
    const frontDistance = sensed.distances.center;
    const avoid = frontDistance != null && frontDistance <= avoidanceDistance;
    let v = 0;
    let omega = 0;
    if (avoid) {
      const leftClearance = sensed.distances.left ?? Infinity;
      const rightClearance = sensed.distances.right ?? Infinity;
      const turnLeft = leftClearance >= rightClearance;
      omega = turnLeft ? avoidanceTurnRate : -avoidanceTurnRate;
      if (!wasAvoiding) {
        avoidanceCount += 1;
        pushEvent({
          kind: "obstacle-avoidance",
          time: t,
          label: "Avoidance turn started",
          detail: `Front obstacle at ${(frontDistance ?? 0).toFixed(2)} m (within ${avoidanceDistance.toFixed(2)} m). Turning ${turnLeft ? "left" : "right"} in place at ${avoidanceTurnRate.toFixed(2)} rad/s.`,
        });
      }
      wasAvoiding = true;
    } else {
      v = twist.linearVelocityMps;
      omega = twist.angularVelocityRadPerS;
      wasAvoiding = false;
    }

    // 3. Integrate pose with forward Euler.
    const nextHeading = heading + omega * dt;
    const nextX = x + v * Math.cos(heading) * dt;
    const nextY = y + v * Math.sin(heading) * dt;

    // 4. Collision checks (arena boundary and circular obstacles).
    let collision: { label: string; detail: string } | null = null;
    if (Math.abs(v) > 1e-12) {
      const minX = roverRadius;
      const maxX = ROVER_ARENA.widthM - roverRadius;
      const minY = roverRadius;
      const maxY = ROVER_ARENA.heightM - roverRadius;
      if (nextX < minX || nextX > maxX || nextY < minY || nextY > maxY) {
        collision = {
          label: "Arena boundary collision",
          detail: `At ${t.toFixed(2)} s the rover reached the arena boundary and stopped. The arena is 4 m × 3 m.`,
        };
      } else {
        for (const obstacle of obstacles) {
          const dx = nextX - obstacle.x;
          const dy = nextY - obstacle.y;
          const gap = Math.sqrt(dx * dx + dy * dy) - (roverRadius + obstacle.radius);
          if (gap < -1e-9) {
            const index = obstacles.findIndex((item) => item.id === obstacle.id);
            collision = {
              label: "Obstacle collision",
              detail: `At ${t.toFixed(2)} s the rover body hit obstacle ${index + 1} at (${obstacle.x.toFixed(2)}, ${obstacle.y.toFixed(2)}) m. The rover stopped.`,
            };
            break;
          }
        }
      }
    }

    if (collision) {
      collisionCount += 1;
      stoppedByCollision = true;
      pushEvent({
        kind: "collision",
        time: t,
        label: collision.label,
        detail: collision.detail,
      });
      trailPoints.push({ x, y, heading });
      xPoints.push({ x: t, y: x });
      yPoints.push({ x: t, y });
      headingPoints.push({ x: t, y: (heading * 180) / Math.PI });
      continue;
    }

    heading = nextHeading;
    x = nextX;
    y = nextY;
    distanceTraveled += Math.abs(v) * dt;

    // Clearance at the new pose.
    if (obstacles.length > 0) {
      for (const obstacle of obstacles) {
        const dx = x - obstacle.x;
        const dy = y - obstacle.y;
        const gap = Math.sqrt(dx * dx + dy * dy) - roverRadius - obstacle.radius;
        if (minClearance == null || gap < minClearance) minClearance = gap;
      }
    }

    trailPoints.push({ x, y, heading });
    xPoints.push({ x: t, y: x });
    yPoints.push({ x: t, y });
    headingPoints.push({ x: t, y: (heading * 180) / Math.PI });
  }

  if (collisionCount > 0) {
    warnings.push(
      "The rover collided and stopped. This simplified model does not simulate bouncing, damage, or recovery. Adjust wheel speeds, avoidance distance, or obstacle placement and run again.",
    );
  }

  const series: SimulationSeries[] = [
    {
      id: "trail",
      label: "Rover path (top-down trail)",
      xLabel: "x",
      xUnit: "m",
      yLabel: "y",
      yUnit: "m",
      points: trailPoints,
    },
    {
      id: "x-position",
      label: "Rover x position vs time",
      xLabel: "Time",
      xUnit: "s",
      yLabel: "x position",
      yUnit: "m",
      points: downsamplePoints(xPoints, 200),
    },
    {
      id: "y-position",
      label: "Rover y position vs time",
      xLabel: "Time",
      xUnit: "s",
      yLabel: "y position",
      yUnit: "m",
      points: downsamplePoints(yPoints, 200),
    },
    {
      id: "heading",
      label: "Rover heading vs time",
      xLabel: "Time",
      xUnit: "s",
      yLabel: "Heading",
      yUnit: "°",
      points: downsamplePoints(headingPoints, 200),
    },
  ];

  const outputs = [
    output("distanceTraveledM", "Distance traveled", distanceTraveled, "m"),
    output("finalX", "Final x position", x, "m"),
    output("finalY", "Final y position", y, "m"),
    output("finalHeadingDeg", "Final heading", (heading * 180) / Math.PI, "°"),
    output("averageSpeedMps", "Average speed", distanceTraveled / duration, "m/s"),
    output("collisionCount", "Collisions", collisionCount, ""),
    output("sensorDetectionCount", "Sensor detections", sensorDetectionCount, ""),
    output("obstacleAvoidanceCount", "Avoidance maneuvers", avoidanceCount, ""),
    output(
      "minimumObstacleClearanceM",
      "Minimum obstacle clearance",
      obstacles.length > 0 && minClearance != null && Number.isFinite(minClearance)
        ? minClearance
        : null,
      "m",
      obstacles.length === 0
        ? "No obstacles are placed in the arena."
        : "Negative values mean the circular rover body would overlap an obstacle.",
    ),
  ];

  return {
    outputs,
    series,
    events: events.map((event) => ({ ...event })),
    warnings: Array.from(new Set(warnings)),
    scenario: {
      kind: "rover-arena",
      arena: { widthM: ROVER_ARENA.widthM, heightM: ROVER_ARENA.heightM },
      obstacles,
    },
  };
}

export const ROVER_MODULE: SimulationModelModule = {
  definition: ROVER_DEFINITION,
  run: (parameters, context) => runRover(parameters, context),
};
