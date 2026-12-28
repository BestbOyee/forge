/**
 * Shared physical constants and bounded limits for the deterministic
 * simulation engine. Units are SI unless stated otherwise in the name.
 */

/** Standard gravity used as the projectile default (m/s²). */
export const STANDARD_GRAVITY_MPS2 = 9.81;

/** 1 kgf·cm in newton-metres. Used to convert catalog torque ratings. */
export const KGF_CM_TO_NM = 0.0980665;

/** Maximum number of points kept in one stored series. */
export const MAX_SERIES_POINTS = 400;

/** Maximum events kept in one simulation result. */
export const MAX_SIMULATION_EVENTS = 100;

/** Rover arena geometry (metres). Fixed and documented in the model. */
export const ROVER_ARENA = {
  widthM: 4,
  heightM: 3,
  startX: 0.6,
  startY: 0.5,
  startHeadingRad: 0,
} as const;

/** Sensor ray angles relative to the rover heading (radians). */
export const ROVER_SENSOR_ANGLES_RAD = {
  left: Math.PI / 6,
  center: 0,
  right: -Math.PI / 6,
} as const;

/** Illustrative obstacle used when no obstacle list is supplied. */
export const DEFAULT_ROVER_OBSTACLES = [
  { id: "rover-obstacle-default", x: 2.2, y: 1.5, radius: 0.25 },
] as const;

/** Model version identifiers. Old experiments keep the version they ran with. */
export const SIMULATION_MODEL_VERSIONS = {
  "dc-motor": "dc-motor-v1",
  "dc-circuit": "dc-circuit-v1",
  "rover-movement": "rover-movement-v1",
  "battery-life": "battery-life-v1",
  projectile: "projectile-v1",
} as const;
