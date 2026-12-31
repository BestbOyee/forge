/** Shared explicit engineering unit conversions for Studio simulations. */

export const STANDARD_GRAVITY_M_S2 = 9.80665;

export function kgCmToNm(valueKgCm: number): number {
  return valueKgCm * 0.0980665;
}

export function nmToKgCm(valueNm: number): number {
  return valueNm / 0.0980665;
}

export function rpmToRadPerS(rpm: number): number {
  return (rpm * 2 * Math.PI) / 60;
}

export function radPerSToRpm(radPerS: number): number {
  return (radPerS * 60) / (2 * Math.PI);
}

export function degToRad(degrees: number): number {
  return (degrees * Math.PI) / 180;
}

export function radToDeg(radians: number): number {
  return (radians * 180) / Math.PI;
}

export function mmToM(mm: number): number {
  return mm / 1000;
}

export function cmToM(cm: number): number {
  return cm / 100;
}

export function mToCm(m: number): number {
  return m * 100;
}

export function gToKg(g: number): number {
  return g / 1000;
}

export function kgToG(kg: number): number {
  return kg * 1000;
}

export function mahToAh(mah: number): number {
  return mah / 1000;
}

export function ahToMah(ah: number): number {
  return ah * 1000;
}

export function minutesToSeconds(minutes: number): number {
  return minutes * 60;
}

export function secondsToMinutes(seconds: number): number {
  return seconds / 60;
}

export function roundValue(value: number, digits = 4): number {
  if (!Number.isFinite(value)) return NaN;
  const factor = 10 ** digits;
  return Math.round((value + Number.EPSILON) * factor) / factor;
}

/**
 * Torque/speed change across an additional gear stage.
 * Ratios are speed-reducing (> 1 slows the output and multiplies torque).
 */
export function gearStageOutput(params: {
  inputTorqueNm: number;
  inputSpeedRadPerS: number;
  gearRatio: number;
  efficiency?: number;
}): { torqueNm: number; speedRadPerS: number } {
  const { inputTorqueNm, inputSpeedRadPerS, gearRatio } = params;
  const efficiency = params.efficiency ?? 1;
  if (!Number.isFinite(gearRatio) || gearRatio <= 0) {
    throw new Error("Gear ratio must be greater than zero.");
  }
  if (!Number.isFinite(efficiency) || efficiency <= 0 || efficiency > 1) {
    throw new Error("Gear efficiency must be between 0 and 1.");
  }
  return {
    torqueNm: inputTorqueNm * gearRatio * efficiency,
    speedRadPerS: inputSpeedRadPerS / gearRatio,
  };
}

/** Linear speed at the rim of a wheel with radius r and angular speed ω. */
export function rimLinearSpeedMps(angularSpeedRadPerS: number, radiusM: number): number {
  if (!Number.isFinite(radiusM) || radiusM <= 0) {
    throw new Error("Wheel radius must be greater than zero.");
  }
  return angularSpeedRadPerS * radiusM;
}
