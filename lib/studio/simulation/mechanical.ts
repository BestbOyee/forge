/**
 * Studio Simulation A — Mechanical performance.
 *
 * Deterministic simplified wheeled-drive model. See assumptions/limitations
 * returned with each result. Outputs stay in SI units; display formatting is
 * done only at the UI boundary.
 */

import type { CatalogComponent } from "@/types/catalog";
import type {
  StudioMechanicalConfig,
  StudioMechanicalSurface,
  StudioSimulationContribution,
  StudioSimulationEvaluationInput,
  StudioSimulationInput,
  StudioSimulationOutcome,
  StudioSimulationOutput,
  StudioSimulationRequirement,
} from "@/types/studio-simulation";
import {
  buildRunRecord,
  catalogMassKg,
  catalogSourceDetail,
  defaultCatalogLookup,
  formatSpecValue,
  pushInput,
  pushOutput,
  resolveComponentMasses,
  resolveDesignComponents,
  validateDesignStructure,
  type CatalogLookup,
} from "./shared";
import {
  STANDARD_GRAVITY_M_S2,
  degToRad,
  gToKg,
  kgCmToNm,
  mmToM,
  rimLinearSpeedMps,
  rpmToRadPerS,
} from "./units";

export const DEFAULT_MECHANICAL_EFFICIENCY = 0.7;
export const DEFAULT_MECHANICAL_CONFIG: StudioMechanicalConfig = {
  surface: "smooth",
  inclineAngleDeg: 0,
  payloadMassKg: 0,
  efficiencyFraction: null,
  operatingCondition: "intermittent-start",
  drivenWheelCount: null,
  assemblyMassOverrideKg: null,
};

export const SURFACE_ROLLING_COEFFICIENTS: Record<
  StudioMechanicalSurface,
  { label: string; crr: number; note: string }
> = {
  smooth: {
    label: "Smooth tile / hard floor",
    crr: 0.01,
    note: "Assumed low rolling resistance for hard indoor surfaces.",
  },
  wood: {
    label: "Wood / laminate",
    crr: 0.02,
    note: "Assumed moderate rolling resistance for wood or laminate.",
  },
  carpet: {
    label: "Low-pile carpet",
    crr: 0.05,
    note: "Assumed higher rolling resistance for carpet.",
  },
  gravel: {
    label: "Gravel / rough ground",
    crr: 0.08,
    note: "Assumed rough-surface rolling resistance; wheel slip is not modeled.",
  },
};

/** Convert catalog kg·cm stall torque to SI N·m. */
export function motorOutputTorqueNm(stallTorqueKgCm: number): number {
  return kgCmToNm(stallTorqueKgCm);
}

/** Wheel rim linear speed from motor RPM and wheel diameter in mm. */
export function wheelLinearSpeedMps(noLoadRpm: number, wheelDiameterMm: number): number {
  if (!Number.isFinite(wheelDiameterMm) || wheelDiameterMm <= 0) {
    throw new Error("Wheel diameter must be greater than zero.");
  }
  const radiusM = mmToM(wheelDiameterMm) / 2;
  return rimLinearSpeedMps(rpmToRadPerS(noLoadRpm), radiusM);
}

/** Required force along an incline with rolling resistance. */
export function requiredForceN(params: {
  massKg: number;
  inclineAngleDeg: number;
  rollingCoefficient: number;
  gravity?: number;
}): number {
  const gravity = params.gravity ?? STANDARD_GRAVITY_M_S2;
  const theta = degToRad(params.inclineAngleDeg);
  return (
    params.massKg *
    gravity *
    (Math.sin(theta) + params.rollingCoefficient * Math.cos(theta))
  );
}

/** Low-speed tractive force from total output torque at the wheel radius. */
export function tractiveForceN(params: {
  totalTorqueNm: number;
  wheelRadiusM: number;
  efficiency: number;
}): number {
  if (!Number.isFinite(params.wheelRadiusM) || params.wheelRadiusM <= 0) {
    throw new Error("Wheel radius must be greater than zero.");
  }
  return (params.totalTorqueNm * params.efficiency) / params.wheelRadiusM;
}

/** Simplified acceleration estimate; returns 0 when tractive force is insufficient. */
export function accelerationEstimateMps2(params: {
  availableTractiveForceN: number;
  requiredForceN: number;
  massKg: number;
}): number {
  if (!Number.isFinite(params.massKg) || params.massKg <= 0) return 0;
  const net = params.availableTractiveForceN - params.requiredForceN;
  return net > 0 ? net / params.massKg : 0;
}

export function normalizeMechanicalConfig(
  raw: Partial<StudioMechanicalConfig> | undefined,
): StudioMechanicalConfig {
  const merged = { ...DEFAULT_MECHANICAL_CONFIG, ...(raw ?? {}) };
  const surface = merged.surface;
  if (!(surface in SURFACE_ROLLING_COEFFICIENTS)) {
    throw new Error("Choose a supported surface type.");
  }
  const inclineAngleDeg = Number(merged.inclineAngleDeg);
  if (!Number.isFinite(inclineAngleDeg) || inclineAngleDeg < 0 || inclineAngleDeg > 45) {
    throw new Error("Incline angle must be between 0° and 45°.");
  }
  const payloadMassKg = Number(merged.payloadMassKg ?? 0);
  if (!Number.isFinite(payloadMassKg) || payloadMassKg < 0 || payloadMassKg > 50) {
    throw new Error("Payload mass must be between 0 and 50 kg.");
  }
  const efficiency =
    merged.efficiencyFraction == null ? null : Number(merged.efficiencyFraction);
  if (
    efficiency != null &&
    (!Number.isFinite(efficiency) || efficiency < 0.05 || efficiency > 1)
  ) {
    throw new Error("Mechanical efficiency must be between 0.05 and 1.00 (5%–100%).");
  }
  const drivenWheelCount =
    merged.drivenWheelCount == null ? null : Number(merged.drivenWheelCount);
  if (
    drivenWheelCount != null &&
    (!Number.isInteger(drivenWheelCount) || drivenWheelCount < 1 || drivenWheelCount > 100)
  ) {
    throw new Error("Driven wheel count must be a whole number of at least 1.");
  }
  const assemblyMassOverrideKg =
    merged.assemblyMassOverrideKg == null
      ? null
      : Number(merged.assemblyMassOverrideKg);
  if (
    assemblyMassOverrideKg != null &&
    (!Number.isFinite(assemblyMassOverrideKg) || assemblyMassOverrideKg <= 0 || assemblyMassOverrideKg > 10_000)
  ) {
    throw new Error("Total assembly mass override must be greater than 0 kg.");
  }
  if (
    merged.operatingCondition !== "intermittent-start" &&
    merged.operatingCondition !== "continuous"
  ) {
    throw new Error("Choose a supported operating condition.");
  }
  return {
    surface,
    inclineAngleDeg,
    payloadMassKg,
    efficiencyFraction: efficiency,
    operatingCondition: merged.operatingCondition,
    drivenWheelCount,
    assemblyMassOverrideKg,
  };
}

interface ValidMotor {
  instanceId: string;
  name: string;
  catalog: CatalogComponent;
  stallTorqueKgCm: number;
  noLoadRpm: number;
  gearRatio: number | null;
  stallCurrentA: number | null;
}

interface ValidWheel {
  instanceId: string;
  name: string;
  catalog: CatalogComponent;
  diameterMm: number;
}

function checkMotorSpecs(
  resolved: ReturnType<typeof resolveDesignComponents>[number],
): ValidMotor | StudioSimulationRequirement {
  const { instance, catalog, name } = resolved;
  if (!catalog) {
    return {
      id: `motor-missing-${instance.id}`,
      label: "Motor catalog data unavailable",
      detail: `The catalog record for motor “${name}” is unavailable. Select a different motor to run the mechanical simulation.`,
      instanceIds: [instance.id],
      action: "inspect-component",
    };
  }
  const torqueSpec = catalog.specs.mechanical?.stallTorqueKgCm;
  const speedSpec = catalog.specs.mechanical?.noLoadSpeedRpm;
  const stallTorqueKgCm = torqueSpec?.value;
  const noLoadRpm = speedSpec?.value;
  const missing: string[] = [];
  if (
    typeof stallTorqueKgCm !== "number" ||
    !Number.isFinite(stallTorqueKgCm) ||
    stallTorqueKgCm <= 0
  ) {
    missing.push("stall torque");
  }
  if (
    typeof noLoadRpm !== "number" ||
    !Number.isFinite(noLoadRpm) ||
    noLoadRpm <= 0
  ) {
    missing.push("no-load speed");
  }
  if (missing.length > 0) {
    return {
      id: `motor-spec-${instance.id}`,
      label: "Required motor data missing",
      detail: `“${name}” does not have verified catalog values for ${missing.join(
        " and ",
      )}. Select a motor with those specifications or inspect this component.`,
      instanceIds: [instance.id],
      action: "select-component",
    };
  }
  const gearRatioSpec = catalog.specs.mechanical?.gearRatio;
  const gearRatio =
    gearRatioSpec && typeof gearRatioSpec.value === "number" && gearRatioSpec.value > 0
      ? gearRatioSpec.value
      : null;
  const peakCurrentMa = catalog.specs.electrical?.peakCurrent;
  const stallCurrentA =
    peakCurrentMa?.unit === "mA" && typeof peakCurrentMa.value === "number"
      ? peakCurrentMa.value / 1000
      : peakCurrentMa?.unit === "A" && typeof peakCurrentMa.value === "number"
        ? peakCurrentMa.value
        : null;
  return {
    instanceId: instance.id,
    name,
    catalog,
    stallTorqueKgCm: stallTorqueKgCm as number,
    noLoadRpm: noLoadRpm as number,
    gearRatio,
    stallCurrentA,
  };
}

function checkWheelSpecs(
  resolved: ReturnType<typeof resolveDesignComponents>[number],
): ValidWheel | StudioSimulationRequirement {
  const { instance, catalog, name } = resolved;
  if (!catalog) {
    return {
      id: `wheel-missing-${instance.id}`,
      label: "Wheel catalog data unavailable",
      detail: `The catalog record for wheel “${name}” is unavailable. Select a wheel with a listed diameter.`,
      instanceIds: [instance.id],
      action: "select-component",
    };
  }
  const diameterSpec = catalog.specs.mechanical?.diameterMm;
  const diameterMm = diameterSpec?.value;
  if (
    typeof diameterMm !== "number" ||
    !Number.isFinite(diameterMm) ||
    diameterMm <= 0 ||
    diameterMm > 1000
  ) {
    return {
      id: `wheel-diameter-${instance.id}`,
      label: "Invalid wheel dimensions",
      detail: `Wheel “${name}” needs a positive catalog diameter up to 1000 mm. Check the wheel dimensions and replace the wheel if needed.`,
      instanceIds: [instance.id],
      action: "inspect-component",
    };
  }
  return {
    instanceId: instance.id,
    name,
    catalog,
    diameterMm,
  };
}

export function runMechanicalSimulation(
  input: StudioSimulationEvaluationInput,
  catalogLookup?: CatalogLookup,
): StudioSimulationOutcome {
  const lookup = catalogLookup ?? defaultCatalogLookup;
  const requirements: StudioSimulationRequirement[] = [];
  let config: StudioMechanicalConfig;
  try {
    config = normalizeMechanicalConfig(
      input.config as Partial<StudioMechanicalConfig> | undefined,
    );
  } catch (error) {
    return {
      available: false,
      requirements: [
        {
          id: "mechanical-config",
          label: "Invalid simulation configuration",
          detail: error instanceof Error ? error.message : "Check the mechanical inputs.",
          instanceIds: [],
          action: "enter-value",
        },
      ],
      run: null,
    };
  }

  const designError = validateDesignStructure(input.design);
  if (designError) {
    return {
      available: false,
      requirements: [
        {
          id: "design-geometry",
          label: "Design data unavailable",
          detail: designError,
          instanceIds: [],
          action: "inspect-component",
        },
      ],
      run: null,
    };
  }

  const resolved = resolveDesignComponents(input.design, lookup);
  const motorComponents = resolved.filter((item) => item.category === "dc-motor");
  const wheelComponents = resolved.filter((item) => item.category === "wheel");

  if (motorComponents.length === 0) {
    requirements.push({
      id: "mechanical-motor-required",
      label: "DC motor required",
      detail:
        "Mechanical performance simulation requires at least one DC motor in the assembly. Add a motor from the component library.",
      instanceIds: [],
      action: "select-component",
    });
  }
  if (wheelComponents.length === 0) {
    requirements.push({
      id: "mechanical-wheel-required",
      label: "Wheel required",
      detail:
        "Mechanical performance simulation requires at least one wheel with a catalog diameter. Add a wheel from the component library.",
      instanceIds: [],
      action: "select-component",
    });
  }

  const motors: ValidMotor[] = [];
  for (const component of motorComponents) {
    const checked = checkMotorSpecs(component);
    if ("id" in checked) requirements.push(checked);
    else motors.push(checked);
  }
  const wheels: ValidWheel[] = [];
  for (const component of wheelComponents) {
    const checked = checkWheelSpecs(component);
    if ("id" in checked) requirements.push(checked);
    else wheels.push(checked);
  }

  const masses = resolveComponentMasses({
    design: input.design,
    lookup,
    overridesKg: undefined,
  });
  let baseMassKg: number;
  let baseMassSource: "catalog" | "user" | "estimated";
  if (config.assemblyMassOverrideKg != null) {
    baseMassKg = config.assemblyMassOverrideKg;
    baseMassSource = "user";
  } else {
    const missingMasses = masses.filter((entry) => entry.massKg == null);
    for (const missing of missingMasses) {
      requirements.push({
        id: `component-mass-${missing.instanceId}`,
        label: "Component mass missing",
        detail: `The catalog does not list a mass for “${missing.name}”. Enter a total assembly mass override or choose a component with listed mass.`,
        instanceIds: [missing.instanceId],
        action: "enter-mass",
      });
    }
    if (missingMasses.length > 0) {
      baseMassKg = 0;
      baseMassSource = "estimated";
    } else {
      baseMassKg = masses.reduce((sum, entry) => sum + (entry.massKg ?? 0), 0);
      baseMassSource = masses.some((entry) => entry.source === "user")
        ? "user"
        : "catalog";
    }
  }

  if (requirements.length > 0 || motors.length === 0 || wheels.length === 0) {
    return { available: false, requirements, run: null };
  }

  const requestedDrivenWheels = config.drivenWheelCount ?? wheels.length;
  if (requestedDrivenWheels > wheels.length) {
    return {
      available: false,
      requirements: [
        {
          id: "mechanical-driven-wheel-count",
          label: "Too many driven wheels",
          detail: `The design has ${wheels.length} wheel${
            wheels.length === 1 ? "" : "s"
          }, so the driven wheel count cannot exceed ${wheels.length}.`,
          instanceIds: wheels.map((wheel) => wheel.instanceId),
          action: "enter-value",
        },
      ],
      run: null,
    };
  }

  const activeMotorCount = Math.min(motors.length, requestedDrivenWheels);
  const activeMotors = motors.slice(0, activeMotorCount);
  const wheelDiameters = new Set(wheels.map((wheel) => wheel.diameterMm));
  const wheel = wheels[0];
  const wheelRadiusM = mmToM(wheel.diameterMm) / 2;
  const payloadMassKg = config.payloadMassKg;
  const totalMassKg = baseMassKg + payloadMassKg;
  if (!(totalMassKg > 0)) {
    return {
      available: false,
      requirements: [
        {
          id: "mechanical-total-mass",
          label: "Positive assembly mass required",
          detail: "Total assembly mass must be greater than zero.",
          instanceIds: [],
          action: "enter-value",
        },
      ],
      run: null,
    };
  }

  const efficiency =
    config.efficiencyFraction ?? DEFAULT_MECHANICAL_EFFICIENCY;
  const surfaceInfo = SURFACE_ROLLING_COEFFICIENTS[config.surface];
  const torquePerMotorNm = activeMotors.map((motor) =>
    motorOutputTorqueNm(motor.stallTorqueKgCm),
  );
  const totalOutputTorqueNm = torquePerMotorNm.reduce((sum, torque) => sum + torque, 0);
  const minNoLoadRpm = Math.min(...activeMotors.map((motor) => motor.noLoadRpm));
  const wheelAngularVelocityRadS = rpmToRadPerS(minNoLoadRpm);
  const maxLinearSpeedMps = rimLinearSpeedMps(
    wheelAngularVelocityRadS,
    wheelRadiusM,
  );
  const availableTractiveForceN = tractiveForceN({
    totalTorqueNm: totalOutputTorqueNm,
    wheelRadiusM,
    efficiency,
  });
  const requiredForce = requiredForceN({
    massKg: totalMassKg,
    inclineAngleDeg: config.inclineAngleDeg,
    rollingCoefficient: surfaceInfo.crr,
  });
  const netForceN = availableTractiveForceN - requiredForce;
  const accelerationMps2 = accelerationEstimateMps2({
    availableTractiveForceN,
    requiredForceN: requiredForce,
    massKg: totalMassKg,
  });
  const powerRequiredW = requiredForce * maxLinearSpeedMps;

  const warnings: string[] = [];
  const missingInputs: string[] = [];
  if (config.operatingCondition === "continuous") {
    warnings.push(
      "Continuous operation was selected, but the catalog lists only stall torque and no-load speed. Continuous torque and thermal limits are unknown; the result is an upper-bound estimate only.",
    );
    missingInputs.push("Continuous torque rating unavailable");
  }
  if (requestedDrivenWheels > motors.length) {
    warnings.push(
      `${requestedDrivenWheels} driven wheels were requested but only ${motors.length} motor${
        motors.length === 1 ? " is" : "s are"
      } present. The calculation uses ${activeMotorCount} powered wheel${
        activeMotorCount === 1 ? "" : "s"
      }.`,
    );
  }
  if (wheelDiameters.size > 1) {
    warnings.push(
      `Multiple wheel diameters are present (${Array.from(wheelDiameters).join(
        " mm, ",
      )} mm). The speed and tractive-force estimate uses the first wheel, ${wheel.diameterMm} mm.`,
    );
  }
  if (config.inclineAngleDeg > 30) {
    warnings.push(
      "Inclines above 30° are outside the typical small-robot range; treat this estimate as approximate.",
    );
  }
  const insufficientForce = availableTractiveForceN < requiredForce;
  if (insufficientForce) {
    warnings.push(
      `Available tractive force (${availableTractiveForceN.toFixed(
        2,
      )} N) is below the required force (${requiredForce.toFixed(
        2,
      )} N) on the selected ${surfaceInfo.label.toLowerCase()} at ${config.inclineAngleDeg}°. The model predicts the assembly cannot start or climb under these assumptions.`,
    );
  }
  if (maxLinearSpeedMps < 0.05) {
    warnings.push(
      `Estimated maximum no-load speed is very low (${maxLinearSpeedMps.toFixed(
        3,
      )} m/s). A faster motor or larger wheel may be needed if speed matters.`,
    );
  }

  const normalizedConfig: StudioMechanicalConfig = {
    ...config,
    efficiencyFraction: efficiency,
    drivenWheelCount: requestedDrivenWheels,
    assemblyMassOverrideKg: config.assemblyMassOverrideKg ?? null,
  };

  const inputs: StudioSimulationInput[] = [];
  for (const motor of activeMotors) {
    pushInput(inputs, {
      id: `motor.${motor.instanceId}.stallTorqueKgCm`,
      label: `${motor.name} — stall torque`,
      value: motor.stallTorqueKgCm,
      unit: "kg·cm",
      source: "catalog",
      detail: `${catalogSourceDetail(motor.catalog)} Output-shaft rating after any integrated gearbox.`,
    });
    pushInput(inputs, {
      id: `motor.${motor.instanceId}.noLoadSpeedRpm`,
      label: `${motor.name} — no-load speed`,
      value: motor.noLoadRpm,
      unit: "rpm",
      source: "catalog",
      detail: `${catalogSourceDetail(motor.catalog)} Output-shaft rating after any integrated gearbox.`,
    });
    pushInput(inputs, {
      id: `motor.${motor.instanceId}.gearRatio`,
      label: `${motor.name} — integrated gear ratio`,
      value: motor.gearRatio,
      unit: ":1",
      source: motor.gearRatio != null ? "catalog" : "unknown",
      detail:
        motor.gearRatio != null
          ? "Catalog gearbox ratio. Catalog torque and speed are already measured at the output shaft, so this ratio is not multiplied again."
          : "Catalog record does not list a gear ratio.",
    });
  }
  pushInput(inputs, {
    id: "wheel.diameterMm",
    label: `${wheel.name} — wheel diameter`,
    value: wheel.diameterMm,
    unit: "mm",
    source: "catalog",
    detail: catalogSourceDetail(wheel.catalog),
  });
  pushInput(inputs, {
    id: "assembly.baseMassKg",
    label: "Assembly mass (components)",
    value: baseMassKg,
    unit: "kg",
    source: baseMassSource,
    detail:
      config.assemblyMassOverrideKg != null
        ? "User-provided total assembly mass override; it replaces the sum of catalog component masses."
        : baseMassSource === "catalog"
          ? "Sum of catalog component masses in this assembly."
          : "Sum of catalog and user-provided component masses.",
  });
  pushInput(inputs, {
    id: "payloadMassKg",
    label: "Payload mass",
    value: payloadMassKg,
    unit: "kg",
    source: payloadMassKg > 0 ? "user" : "assumed",
    detail: payloadMassKg > 0 ? "Configured payload for this scenario." : "No payload configured.",
  });
  pushInput(inputs, {
    id: "totalMassKg",
    label: "Total moving mass",
    value: totalMassKg,
    unit: "kg",
    source: "estimated",
    detail: "Assembly mass plus payload mass.",
  });
  pushInput(inputs, {
    id: "drivenWheelCount",
    label: "Driven wheels used",
    value: activeMotorCount,
    unit: "wheels",
    source: "user",
    detail: `Configured ${requestedDrivenWheels}; ${activeMotorCount} motor-driven wheel${
      activeMotorCount === 1 ? " is" : "s are"
    } modeled.`,
  });
  pushInput(inputs, {
    id: "inclineAngleDeg",
    label: "Incline angle",
    value: config.inclineAngleDeg,
    unit: "°",
    source: config.inclineAngleDeg > 0 ? "user" : "assumed",
    detail: "Configured slope angle used in the incline force calculation.",
  });
  pushInput(inputs, {
    id: "surface.crr",
    label: `Rolling resistance coefficient (${surfaceInfo.label})`,
    value: surfaceInfo.crr,
    unit: "—",
    source: "assumed",
    detail: surfaceInfo.note,
  });
  pushInput(inputs, {
    id: "efficiencyFraction",
    label: "Mechanical efficiency",
    value: efficiency,
    unit: "fraction",
    source:
      config.efficiencyFraction != null
        ? "user"
        : "assumed",
    detail:
      config.efficiencyFraction != null
        ? "User-configured fraction of torque delivered to the wheel rims."
        : "Model default: 70% mechanical efficiency between motor output and wheel rim.",
  });
  pushInput(inputs, {
    id: "gravity",
    label: "Standard gravity",
    value: STANDARD_GRAVITY_M_S2,
    unit: "m/s²",
    source: "assumed",
    detail: "Standard gravitational acceleration used for weight and incline force.",
  });
  pushInput(inputs, {
    id: "operatingCondition",
    label: "Operating condition",
    value:
      config.operatingCondition === "continuous"
        ? "Continuous operation"
        : "Intermittent start-up",
    unit: "",
    source: "user",
    detail:
      config.operatingCondition === "continuous"
        ? "Continuous operation requested; catalog torque is a stall upper bound."
        : "Intermittent start-up estimate using catalog stall torque as the low-speed upper bound.",
  });

  const outputs: StudioSimulationOutput[] = [];
  pushOutput(outputs, {
    id: "outputTorquePerMotorNm",
    label: "Output torque per motor",
    value: torquePerMotorNm[0] ?? 0,
    unit: "N·m",
    detail: `Converted from catalog stall torque using 1 kg·cm = 0.0980665 N·m.`,
  });
  pushOutput(outputs, {
    id: "totalOutputTorqueNm",
    label: "Total active motor torque",
    value: totalOutputTorqueNm,
    unit: "N·m",
    detail: `Sum of ${activeMotorCount} active motor stall torque${
      activeMotorCount === 1 ? "" : "s"
    }.`,
  });
  pushOutput(outputs, {
    id: "wheelAngularVelocityRadS",
    label: "Wheel angular speed (no-load)",
    value: wheelAngularVelocityRadS,
    unit: "rad/s",
    detail: `No-load motor speed ${minNoLoadRpm} rpm converted with ω = rpm × 2π / 60.`,
  });
  pushOutput(outputs, {
    id: "maxLinearSpeedMps",
    label: "Estimated maximum speed",
    value: maxLinearSpeedMps,
    unit: "m/s",
    detail: "No-load upper bound using v = ω × wheel radius. Real speed drops under load.",
  });
  pushOutput(outputs, {
    id: "availableTractiveForceN",
    label: "Available tractive force",
    value: availableTractiveForceN,
    unit: "N",
    detail: "Low-speed upper bound: F = total stall torque × efficiency / wheel radius.",
  });
  pushOutput(outputs, {
    id: "requiredForceN",
    label: "Required force",
    value: requiredForce,
    unit: "N",
    detail: "Gravity component along the slope plus rolling resistance.",
  });
  pushOutput(outputs, {
    id: "netTractiveForceN",
    label: "Net tractive force",
    value: netForceN,
    unit: "N",
    detail: "Available tractive force minus required force.",
  });
  pushOutput(outputs, {
    id: "accelerationMps2",
    label: "Estimated acceleration",
    value: accelerationMps2,
    unit: "m/s²",
    detail: insufficientForce
      ? "0 because available tractive force is below the required force."
      : "Simplified initial estimate a = (F_available − F_required) / total mass.",
  });
  pushOutput(outputs, {
    id: "powerRequiredW",
    label: "Mechanical power requirement",
    value: powerRequiredW,
    unit: "W",
    detail: "Required force × estimated maximum no-load speed.",
  });
  pushOutput(outputs, {
    id: "totalMassKg",
    label: "Total moving mass",
    value: totalMassKg,
    unit: "kg",
  });

  const contributions: StudioSimulationContribution[] = [];
  for (const motor of activeMotors) {
    contributions.push({
      instanceId: motor.instanceId,
      name: motor.name,
      role: "motor",
      torqueNm: kgCmToNm(motor.stallTorqueKgCm),
      source: "catalog",
      note: `Stall torque ${motor.stallTorqueKgCm} kg·cm (${kgCmToNm(
        motor.stallTorqueKgCm,
      ).toFixed(3)} N·m) per motor.`,
    });
  }
  for (const massEntry of masses) {
    contributions.push({
      instanceId: massEntry.instanceId,
      name: massEntry.name,
      role: massEntry.category === "wheel" ? "wheel" : "component",
      massKg: massEntry.massKg,
      source: massEntry.source,
      note: massEntry.massKg != null ? massEntry.detail : "Mass unknown from catalog.",
    });
  }

  const assumptions = [
    "Catalog motor stall torque and no-load speed are output-shaft ratings after any integrated gearbox; the listed gear ratio is not applied a second time.",
    "Wheel angular speed uses ω = rpm × 2π / 60 and linear speed uses v = ω × wheel radius.",
    "Tractive force uses stall torque × active motors × efficiency / wheel radius as a low-speed upper bound.",
    "Required force uses F = m g (sin θ + Crr cos θ), with m including assembly mass and payload.",
    "Acceleration is a simplified initial estimate a = max(0, (F_available − F_required) / m); drivetrain losses, tire slip, and motor dynamics are not modeled.",
    `Rolling resistance coefficient Crr = ${surfaceInfo.crr} for ${surfaceInfo.label} (${surfaceInfo.note})`,
    `Mechanical efficiency = ${(efficiency * 100).toFixed(0)}% (${
      config.efficiencyFraction != null ? "user-provided" : "model default, assumed"
    }).`,
    `Active motor count = ${activeMotorCount} for ${requestedDrivenWheels} driven wheel${
      requestedDrivenWheels === 1 ? "" : "s"
    }.`,
  ];
  const limitations = [
    "Educational simplified model; it is not a physical test, certified analysis, or high-fidelity vehicle dynamics simulation.",
    "Stall torque is an upper bound; continuous torque, thermal limits, and a motor torque-speed curve are not listed in the catalog.",
    "Wheel slip, chassis flex, battery voltage sag, and motor-driver current limiting are not modeled.",
  ];

  const run = buildRunRecord({
    type: "mechanical",
    input,
    configuration: normalizedConfig,
    inputs,
    outputs,
    contributions,
    assumptions,
    warnings,
    limitations,
    missingInputs,
    approximate: true,
    status: "completed",
    reviewNeeded: insufficientForce,
    reviewSummary: insufficientForce
      ? `Mechanical simulation flags insufficient tractive force: ${availableTractiveForceN.toFixed(
          2,
        )} N available versus ${requiredForce.toFixed(
          2,
        )} N required at ${config.inclineAngleDeg}° on ${surfaceInfo.label.toLowerCase()}.`
      : null,
    componentIds: input.design.components.map((component) => component.id),
  });
  return { available: true, requirements: [], run };
}

export function mechanicalShortfallKg(gapN: number): number {
  return gToKg(gapN / STANDARD_GRAVITY_M_S2);
}

export function mechanicalTorqueCatalogLabel(component: CatalogComponent): string {
  return formatSpecValue(component.specs.mechanical?.stallTorqueKgCm);
}

export function mechanicalMassForDisplay(component: CatalogComponent): string {
  const mass = catalogMassKg(component);
  return mass != null ? `${mass} kg` : "Unknown";
}
