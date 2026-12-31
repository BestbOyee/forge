/**
 * Studio Simulation B — Electrical power and battery performance.
 *
 * Deterministic steady-state power budget. Uses catalog specs for battery,
 * motors, drivers, controllers, and sensors. Missing non-critical currents are
 * excluded and labelled; missing battery voltage/capacity blocks the run.
 */

import type {
  StudioElectricalConfig,
  StudioSimulationContribution,
  StudioSimulationDataSource,
  StudioSimulationEvaluationInput,
  StudioSimulationInput,
  StudioSimulationOutcome,
  StudioSimulationOutput,
  StudioSimulationRequirement,
} from "@/types/studio-simulation";
import {
  buildRunRecord,
  catalogSourceDetail,
  defaultCatalogLookup,
  formatSpecValue,
  pushInput,
  pushOutput,
  resolveDesignComponents,
  specSingleValue,
  specToAmps,
  specToVolts,
  specVoltageBounds,
  validateDesignStructure,
  type CatalogLookup,
  type ResolvedComponent,
} from "./shared";
import { mahToAh, minutesToSeconds, roundValue } from "./units";

export const DEFAULT_ELECTRICAL_CONFIG: StudioElectricalConfig = {
  operatingDurationMin: 30,
  activeMotorCount: null,
  motorLoadPercent: 30,
  sensorActivityPercent: 100,
  additionalLoadMa: 0,
  usableBatteryFraction: null,
};

export const DEFAULT_USABLE_BATTERY_FRACTION = 0.85;

const SENSOR_CATEGORY_KEYWORDS = [
  "sensor",
  "sensors",
  "air-quality",
  "flow",
  "water-quality",
  "encoder",
];

export function isSensorCategory(category: string): boolean {
  return SENSOR_CATEGORY_KEYWORDS.some((keyword) => category.includes(keyword));
}

export function isControllerCategory(category: string): boolean {
  return [
    "development-board",
    "microcontroller",
    "single-board-computer",
    "flight-controller",
    "data-acquisition",
    "environmental-controller",
  ].includes(category);
}

function voltageRangeLabel(component: ResolvedComponent): string | null {
  const supply = component.catalog?.specs.electrical?.supplyVoltage;
  return supply ? formatSpecValue(supply) : null;
}

function controllerSupplyBounds(component: ResolvedComponent): { min: number; max: number } | null {
  return specVoltageBounds(component.catalog?.specs.electrical?.supplyVoltage);
}

function driverMotorSupplyBounds(
  component: ResolvedComponent,
): { min: number; max: number } | null {
  return specVoltageBounds(component.catalog?.specs.electrical?.motorSupplyVoltage);
}

function sensorCurrentA(component: ResolvedComponent): {
  amps: number | null;
  basis: "typical" | "maximum" | null;
  note: string;
} {
  const electrical = component.catalog?.specs.electrical;
  const typical = specToAmps(electrical?.currentDrawTypical);
  const max = specToAmps(electrical?.currentDrawMax);
  if (typical != null && typical >= 0) {
    return {
      amps: typical,
      basis: "typical",
      note: `Catalog typical current ${formatSpecValue(electrical?.currentDrawTypical)} used.`,
    };
  }
  if (max != null && max >= 0) {
    return {
      amps: max,
      basis: "maximum",
      note: `Catalog maximum current ${formatSpecValue(
        electrical?.currentDrawMax,
      )} used as a conservative estimate.`,
    };
  }
  return { amps: null, basis: null, note: "Catalog record does not list current draw." };
}

function controllerCurrentA(component: ResolvedComponent): {
  amps: number | null;
  note: string;
} {
  const electrical = component.catalog?.specs.electrical;
  const typical = specToAmps(electrical?.currentDrawTypical);
  const max = specToAmps(electrical?.currentDrawMax);
  if (typical != null && typical >= 0) {
    return {
      amps: typical,
      note: `Catalog typical current ${formatSpecValue(electrical?.currentDrawTypical)} used.`,
    };
  }
  if (max != null && max >= 0) {
    return {
      amps: max,
      note: `Catalog maximum current ${formatSpecValue(
        electrical?.currentDrawMax,
      )} used as a conservative estimate.`,
    };
  }
  return { amps: null, note: "Catalog record does not list current draw." };
}

function motorCurrentSpecs(component: ResolvedComponent): {
  noLoadA: number | null;
  stallA: number | null;
} {
  const electrical = component.catalog?.specs.electrical;
  return {
    noLoadA: specToAmps(electrical?.currentDrawTypical),
    stallA: specToAmps(electrical?.peakCurrent),
  };
}

function motorRatedVoltage(component: ResolvedComponent): number | null {
  return specToVolts(component.catalog?.specs.power?.nominalVoltage);
}

function driverSpecs(component: ResolvedComponent): {
  motorSupply: { min: number; max: number } | null;
  continuousPerChannelA: number | null;
  peakPerChannelA: number | null;
  channels: number | null;
} {
  const electrical = component.catalog?.specs.electrical;
  return {
    motorSupply: driverMotorSupplyBounds(component),
    continuousPerChannelA: specToAmps(electrical?.perChannelContinuousCurrent),
    peakPerChannelA: specToAmps(electrical?.perChannelPeakCurrent),
    channels:
      typeof electrical?.channels === "number" && Number.isFinite(electrical.channels)
        ? electrical.channels
        : null,
  };
}

export function normalizeElectricalConfig(
  raw: Partial<StudioElectricalConfig> | undefined,
): StudioElectricalConfig {
  const merged = { ...DEFAULT_ELECTRICAL_CONFIG, ...(raw ?? {}) };
  const operatingDurationMin = Number(merged.operatingDurationMin);
  if (
    !Number.isFinite(operatingDurationMin) ||
    operatingDurationMin < 0.5 ||
    operatingDurationMin > 1440
  ) {
    throw new Error("Operating duration must be between 0.5 and 1440 minutes.");
  }
  const activeMotorCount =
    merged.activeMotorCount == null ? null : Number(merged.activeMotorCount);
  if (
    activeMotorCount != null &&
    (!Number.isInteger(activeMotorCount) || activeMotorCount < 0 || activeMotorCount > 100)
  ) {
    throw new Error("Active motor count must be a whole number of at least 0.");
  }
  const motorLoadPercent = Number(merged.motorLoadPercent);
  if (!Number.isFinite(motorLoadPercent) || motorLoadPercent < 0 || motorLoadPercent > 100) {
    throw new Error("Estimated motor load must be between 0% and 100%.");
  }
  const sensorActivityPercent = Number(merged.sensorActivityPercent);
  if (
    !Number.isFinite(sensorActivityPercent) ||
    sensorActivityPercent < 0 ||
    sensorActivityPercent > 100
  ) {
    throw new Error("Sensor activity must be between 0% and 100%.");
  }
  const additionalLoadMa = Number(merged.additionalLoadMa ?? 0);
  if (!Number.isFinite(additionalLoadMa) || additionalLoadMa < 0 || additionalLoadMa > 20_000) {
    throw new Error("Additional load current must be between 0 and 20000 mA.");
  }
  const usableBatteryFraction =
    merged.usableBatteryFraction == null
      ? null
      : Number(merged.usableBatteryFraction);
  if (
    usableBatteryFraction != null &&
    (!Number.isFinite(usableBatteryFraction) ||
      usableBatteryFraction <= 0 ||
      usableBatteryFraction > 1)
  ) {
    throw new Error("Usable battery fraction must be between 0.05 and 1.00.");
  }
  return {
    operatingDurationMin,
    activeMotorCount,
    motorLoadPercent,
    sensorActivityPercent,
    additionalLoadMa,
    usableBatteryFraction,
  };
}

/** Current demand interpolation between no-load and stall current. */
export function interpolatedMotorCurrentA(params: {
  noLoadCurrentA: number;
  stallCurrentA: number;
  loadPercent: number;
}): number {
  const fraction = Math.min(100, Math.max(0, params.loadPercent)) / 100;
  return params.noLoadCurrentA + fraction * (params.stallCurrentA - params.noLoadCurrentA);
}

export function batteryEnergyWh(voltageV: number, capacityAh: number): number {
  return voltageV * capacityAh;
}

export function estimatedRuntimeSeconds(params: {
  usableEnergyWh: number;
  averagePowerW: number;
}): number | null {
  if (!(params.averagePowerW > 0)) return null;
  return (params.usableEnergyWh / params.averagePowerW) * 3600;
}

export function electricalPowerW(voltageV: number, currentA: number): number {
  return voltageV * currentA;
}

export function runElectricalSimulation(
  input: StudioSimulationEvaluationInput,
  catalogLookup?: CatalogLookup,
): StudioSimulationOutcome {
  const lookup = catalogLookup ?? defaultCatalogLookup;
  let config: StudioElectricalConfig;
  try {
    config = normalizeElectricalConfig(
      input.config as Partial<StudioElectricalConfig> | undefined,
    );
  } catch (error) {
    return {
      available: false,
      requirements: [
        {
          id: "electrical-config",
          label: "Invalid simulation configuration",
          detail: error instanceof Error ? error.message : "Check the electrical inputs.",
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
  const batteries = resolved.filter((item) => item.category === "battery");
  const motors = resolved.filter((item) => item.category === "dc-motor");
  const drivers = resolved.filter((item) => item.category === "motor-driver");
  const controllers = resolved.filter((item) => isControllerCategory(item.category));
  const sensors = resolved.filter((item) => isSensorCategory(item.category));
  const requirements: StudioSimulationRequirement[] = [];
  const warnings: string[] = [];
  const missingInputs: string[] = [];
  const assumptions: string[] = [];
  const inputs: StudioSimulationInput[] = [];
  const outputs: StudioSimulationOutput[] = [];
  const contributions: StudioSimulationContribution[] = [];

  if (batteries.length === 0) {
    requirements.push({
      id: "electrical-battery-required",
      label: "Battery required",
      detail:
        "Electrical power simulation requires a battery with catalog voltage and capacity. Add a battery from the component library.",
      instanceIds: [],
      action: "select-component",
    });
  }

  const battery = batteries[0];
  const batteryVoltageV = battery
    ? specToVolts(battery.catalog?.specs.power?.nominalVoltage)
    : null;
  const batteryCapacityMah = battery
    ? specSingleValue(battery.catalog?.specs.power?.capacityMah)
    : null;
  const batteryDischargeA = battery
    ? specToAmps(battery.catalog?.specs.power?.continuousDischargeCurrent)
    : null;

  if (battery && (!battery.catalog || batteryVoltageV == null || batteryCapacityMah == null || batteryVoltageV <= 0 || batteryCapacityMah <= 0)) {
    requirements.push({
      id: "electrical-battery-specs",
      label: "Battery voltage and capacity required",
      detail:
        "Electrical simulation requires battery voltage and capacity. Your selected battery does not currently have verified catalog values for both. Inspect the component or select a different catalog battery.",
      instanceIds: [battery.instance.id],
      action: "inspect-component",
    });
  }
  if (batteries.length > 1) {
    warnings.push(
      `Multiple batteries are present. The steady-state model uses only the first battery, “${batteries[0].name}”; parallel or series pack behavior is not modeled.`,
    );
  }

  const activeMotorCount = config.activeMotorCount ?? motors.length;
  if (activeMotorCount > motors.length) {
    requirements.push({
      id: "electrical-active-motors",
      label: "Active motor count exceeds placed motors",
      detail: `The assembly contains ${motors.length} motor${
        motors.length === 1 ? "" : "s"
      }, so the active motor count cannot exceed ${motors.length}.`,
      instanceIds: motors.map((motor) => motor.instance.id),
      action: "enter-value",
    });
  }
  const activeMotors = motors.slice(0, Math.min(activeMotorCount, motors.length));
  for (const motor of activeMotors) {
    const { noLoadA, stallA } = motorCurrentSpecs(motor);
    if (noLoadA == null || stallA == null || stallA < noLoadA || noLoadA < 0) {
      requirements.push({
        id: `motor-current-${motor.instance.id}`,
        label: "Motor current data missing",
        detail: `The catalog does not list both no-load and stall/peak current for “${motor.name}”. Select a motor with current ratings or inspect this component.`,
        instanceIds: [motor.instance.id],
        action: "select-component",
      });
    }
  }

  if (requirements.length > 0) {
    return { available: false, requirements, run: null };
  }

  const potentialLoads =
    motors.length > 0 ||
    sensors.length > 0 ||
    controllers.length > 0 ||
    config.additionalLoadMa > 0 ||
    activeMotorCount > 0;
  if (!potentialLoads) {
    return {
      available: false,
      requirements: [
        {
          id: "electrical-load-required",
          label: "Electrical load required",
          detail:
            "Add a motor, sensor, controller, or a user-provided additional load current so the battery has something to power.",
          instanceIds: [],
          action: "select-component",
        },
      ],
      run: null,
    };
  }

  const voltageV = batteryVoltageV as number;
  const capacityAh = mahToAh(batteryCapacityMah as number);
  const usableFraction =
    config.usableBatteryFraction ?? DEFAULT_USABLE_BATTERY_FRACTION;
  const usableFractionSource: StudioSimulationDataSource =
    config.usableBatteryFraction != null ? "user" : "assumed";
  const batteryEnergy = batteryEnergyWh(voltageV, capacityAh);
  const usableEnergyWh = batteryEnergy * usableFraction;
  const requestedDurationS = minutesToSeconds(config.operatingDurationMin);
  let limited = false;
  const voltageProblems: string[] = [];
  const voltageUnknowns: string[] = [];
  const reviewWarnings: string[] = [];

  pushInput(inputs, {
    id: "battery.nominalVoltageV",
    label: `${battery!.name} — nominal voltage`,
    value: voltageV,
    unit: "V",
    source: "catalog",
    detail: catalogSourceDetail(battery!.catalog),
  });
  pushInput(inputs, {
    id: "battery.capacityAh",
    label: `${battery!.name} — capacity`,
    value: roundValue(capacityAh, 6),
    unit: "Ah",
    source: "catalog",
    detail: `Catalog capacity ${batteryCapacityMah} mAh converted to Ah.`,
  });
  pushInput(inputs, {
    id: "battery.continuousDischargeA",
    label: `${battery!.name} — continuous discharge limit`,
    value: batteryDischargeA,
    unit: "A",
    source: batteryDischargeA != null ? "catalog" : "unknown",
    detail:
      batteryDischargeA != null
        ? "Catalog continuous discharge current limit."
        : "Catalog record does not list a continuous discharge current limit; current-limit check not evaluated.",
  });
  if (batteryDischargeA == null) {
    limited = true;
    missingInputs.push(`${battery!.name}: continuous discharge current limit`);
    warnings.push(
      `The continuous discharge limit for “${battery!.name}” is not listed. The current-limit check was skipped; do not assume the battery can supply this current.`,
    );
  }

  let motorTotalCurrentA = 0;
  for (const motor of activeMotors) {
    const { noLoadA, stallA } = motorCurrentSpecs(motor);
    const perMotorA = interpolatedMotorCurrentA({
      noLoadCurrentA: noLoadA as number,
      stallCurrentA: stallA as number,
      loadPercent: config.motorLoadPercent,
    });
    motorTotalCurrentA += perMotorA;
    const ratedVoltage = motorRatedVoltage(motor);
    pushInput(inputs, {
      id: `motor.${motor.instance.id}.noLoadCurrentA`,
      label: `${motor.name} — no-load current`,
      value: noLoadA,
      unit: "A",
      source: "catalog",
      detail: `${catalogSourceDetail(motor.catalog)} Typically the no-load current at rated voltage.`,
    });
    pushInput(inputs, {
      id: `motor.${motor.instance.id}.stallCurrentA`,
      label: `${motor.name} — stall/peak current`,
      value: stallA,
      unit: "A",
      source: "catalog",
      detail: `${catalogSourceDetail(motor.catalog)} Maximum stall current at rated voltage.`,
    });
    pushInput(inputs, {
      id: `motor.${motor.instance.id}.ratedVoltageV`,
      label: `${motor.name} — rated voltage`,
      value: ratedVoltage,
      unit: "V",
      source: ratedVoltage != null ? "catalog" : "unknown",
      detail:
        ratedVoltage != null
          ? "Catalog nominal motor voltage."
          : "Catalog record does not list a rated motor voltage.",
    });
    pushInput(inputs, {
      id: `motor.${motor.instance.id}.estimatedCurrentA`,
      label: `${motor.name} — estimated current at ${config.motorLoadPercent}% load`,
      value: perMotorA,
      unit: "A",
      source: "estimated",
      detail:
        "Linear interpolation between catalog no-load and stall current using the configured load percentage.",
    });
    contributions.push({
      instanceId: motor.instance.id,
      name: motor.name,
      role: "motor",
      currentA: perMotorA,
      powerW: electricalPowerW(voltageV, perMotorA),
      source: "estimated",
      note: `At ${config.motorLoadPercent}% load: ${roundValue(perMotorA, 4)} A, ${roundValue(
        electricalPowerW(voltageV, perMotorA),
        3,
      )} W at ${voltageV} V.`,
    });

    if (ratedVoltage == null) {
      voltageUnknowns.push(motor.name);
      limited = true;
      missingInputs.push(`${motor.name}: rated voltage`);
    } else if (voltageV < ratedVoltage * 0.9 || voltageV > ratedVoltage * 1.1) {
      const message = `Battery nominal voltage (${voltageV} V) differs from motor “${motor.name}” rated voltage (${ratedVoltage} V). Direct connection is not predicted to deliver rated speed and torque; a regulator/boost is not modeled.`;
      voltageProblems.push(message);
      warnings.push(message);
      reviewWarnings.push(message);
    }
  }
  if (activeMotors.length > 0) {
    pushInput(inputs, {
      id: "activeMotorCount",
      label: "Active motors",
      value: activeMotors.length,
      unit: "motors",
      source: "user",
      detail: "Configured number of motors included in the power budget.",
    });
    pushInput(inputs, {
      id: "motorLoadPercent",
      label: "Estimated motor load",
      value: config.motorLoadPercent,
      unit: "%",
      source: "user",
      detail:
        "Configured load fraction used to interpolate between catalog no-load and stall current; not a measured load.",
    });
  }

  // Motor drivers: voltage compatibility and per-channel current limits.
  for (const driver of drivers) {
    const specs = driverSpecs(driver);
    pushInput(inputs, {
      id: `driver.${driver.instance.id}.motorSupplyVoltage`,
      label: `${driver.name} — motor supply range`,
      value:
        specs.motorSupply != null
          ? `${specs.motorSupply.min}–${specs.motorSupply.max}`
          : null,
      unit: "V",
      source: specs.motorSupply != null ? "catalog" : "unknown",
      detail:
        specs.motorSupply != null
          ? catalogSourceDetail(driver.catalog)
          : "Catalog record does not list a motor supply voltage range.",
    });
    pushInput(inputs, {
      id: `driver.${driver.instance.id}.perChannelContinuousA`,
      label: `${driver.name} — continuous current per channel`,
      value: specs.continuousPerChannelA,
      unit: "A",
      source: specs.continuousPerChannelA != null ? "catalog" : "unknown",
      detail:
        specs.continuousPerChannelA != null
          ? catalogSourceDetail(driver.catalog)
          : "Catalog record does not list per-channel continuous current.",
    });
    if (specs.motorSupply == null) {
      voltageUnknowns.push(driver.name);
      limited = true;
      missingInputs.push(`${driver.name}: motor supply voltage range`);
      warnings.push(
        `The motor-supply range for “${driver.name}” is not listed; driver voltage compatibility is unknown.`,
      );
    } else if (
      voltageV < specs.motorSupply.min ||
      voltageV > specs.motorSupply.max
    ) {
      const message = `Battery nominal voltage (${voltageV} V) is outside motor driver “${driver.name}” motor supply range (${specs.motorSupply.min}–${specs.motorSupply.max} V).`;
      voltageProblems.push(message);
      warnings.push(message);
      reviewWarnings.push(message);
    }
    if (specs.continuousPerChannelA == null) {
      limited = true;
      missingInputs.push(`${driver.name}: per-channel continuous current`);
      warnings.push(
        `The per-channel continuous current rating for “${driver.name}” is not listed; driver current-limit checks were skipped.`,
      );
    } else {
      for (const motor of activeMotors) {
        const { noLoadA, stallA } = motorCurrentSpecs(motor);
        const perMotorA = interpolatedMotorCurrentA({
          noLoadCurrentA: noLoadA as number,
          stallCurrentA: stallA as number,
          loadPercent: config.motorLoadPercent,
        });
        if (perMotorA > specs.continuousPerChannelA + 1e-9) {
          const message = `Estimated current for motor “${motor.name}” (${roundValue(
            perMotorA,
            3,
          )} A) exceeds the continuous per-channel limit of driver “${driver.name}” (${specs.continuousPerChannelA} A).`;
          warnings.push(message);
          reviewWarnings.push(message);
        }
        if (
          specs.peakPerChannelA != null &&
          stallA != null &&
          (stallA as number) > specs.peakPerChannelA + 1e-9
        ) {
          const message = `Stall current for motor “${motor.name}” (${stallA} A) exceeds the peak per-channel limit of driver “${driver.name}” (${specs.peakPerChannelA} A).`;
          warnings.push(message);
          reviewWarnings.push(message);
        }
      }
      if (specs.channels != null && activeMotors.length > specs.channels) {
        const message = `Driver “${driver.name}” has ${specs.channels} channel${
          specs.channels === 1 ? "" : "s"
        }, but ${activeMotors.length} active motors are configured.`;
        warnings.push(message);
        reviewWarnings.push(message);
      }
    }
    const driverCurrent = controllerCurrentA(driver);
    if (driverCurrent.amps == null) {
      limited = true;
      missingInputs.push(`${driver.name}: current draw`);
      warnings.push(
        `Current draw for motor driver “${driver.name}” is not listed and was excluded from the power budget. Add it in the additional load field if known.`,
      );
      contributions.push({
        instanceId: driver.instance.id,
        name: driver.name,
        role: "driver",
        currentA: null,
        powerW: null,
        source: "unknown",
        note: "Current draw not listed in catalog; excluded from estimate.",
      });
    } else {
      contributions.push({
        instanceId: driver.instance.id,
        name: driver.name,
        role: "driver",
        currentA: driverCurrent.amps,
        powerW: electricalPowerW(voltageV, driverCurrent.amps),
        source: "catalog",
        note: driverCurrent.note,
      });
    }
  }

  // Controllers / development boards: voltage compatibility and known current.
  let controllerLoadA = 0;
  for (const controller of controllers) {
    const bounds = controllerSupplyBounds(controller);
    pushInput(inputs, {
      id: `controller.${controller.instance.id}.supplyVoltage`,
      label: `${controller.name} — supply voltage`,
      value: voltageRangeLabel(controller),
      unit: "V",
      source: bounds != null ? "catalog" : "unknown",
      detail:
        bounds != null
          ? catalogSourceDetail(controller.catalog)
          : "Catalog record does not list a supply voltage.",
    });
    if (bounds == null) {
      voltageUnknowns.push(controller.name);
      limited = true;
      missingInputs.push(`${controller.name}: supply voltage`);
      warnings.push(
        `The supply-voltage range for controller “${controller.name}” is not listed; voltage compatibility is unknown.`,
      );
    } else if (voltageV < bounds.min || voltageV > bounds.max) {
      const message = `Battery nominal voltage (${voltageV} V) is outside controller “${controller.name}” supply range (${bounds.min}–${bounds.max} V). A regulator or separate supply is not modeled.`;
      voltageProblems.push(message);
      warnings.push(message);
      reviewWarnings.push(message);
    }
    const current = controllerCurrentA(controller);
    if (current.amps == null) {
      limited = true;
      missingInputs.push(`${controller.name}: current draw`);
      warnings.push(
        `Current draw for controller “${controller.name}” is not listed and was excluded from the power budget. Add it in the additional load field if known.`,
      );
      pushInput(inputs, {
        id: `controller.${controller.instance.id}.currentA`,
        label: `${controller.name} — current draw`,
        value: null,
        unit: "A",
        source: "unknown",
        detail: "Catalog record does not list current draw; excluded from the estimate.",
      });
      contributions.push({
        instanceId: controller.instance.id,
        name: controller.name,
        role: "controller",
        currentA: null,
        powerW: null,
        source: "unknown",
        note: "Current draw not listed; excluded from estimate.",
      });
    } else {
      controllerLoadA += current.amps;
      pushInput(inputs, {
        id: `controller.${controller.instance.id}.currentA`,
        label: `${controller.name} — current draw`,
        value: current.amps,
        unit: "A",
        source: "catalog",
        detail: current.note,
      });
      contributions.push({
        instanceId: controller.instance.id,
        name: controller.name,
        role: "controller",
        currentA: current.amps,
        powerW: electricalPowerW(voltageV, current.amps),
        source: "catalog",
        note: current.note,
      });
    }
  }

  // Sensors and other catalog loads with listed current.
  let sensorLoadA = 0;
  for (const sensor of [...sensors]) {
    const current = sensorCurrentA(sensor);
    if (current.amps == null) {
      limited = true;
      missingInputs.push(`${sensor.name}: current draw`);
      warnings.push(
        `Current draw for sensor “${sensor.name}” is not listed and was excluded from the power budget. Add it in the additional load field if known.`,
      );
      pushInput(inputs, {
        id: `sensor.${sensor.instance.id}.currentA`,
        label: `${sensor.name} — current draw`,
        value: null,
        unit: "A",
        source: "unknown",
        detail: "Catalog record does not list current draw; excluded from estimate.",
      });
      contributions.push({
        instanceId: sensor.instance.id,
        name: sensor.name,
        role: "sensor",
        currentA: null,
        powerW: null,
        source: "unknown",
        note: "Current draw not listed; excluded from estimate.",
      });
      continue;
    }
    const scaledA = current.amps * (config.sensorActivityPercent / 100);
    sensorLoadA += scaledA;
    pushInput(inputs, {
      id: `sensor.${sensor.instance.id}.currentA`,
      label: `${sensor.name} — current at ${config.sensorActivityPercent}% activity`,
      value: roundValue(scaledA, 9),
      unit: "A",
      source: "estimated",
      detail: `${current.note} Scaled by sensor activity (${config.sensorActivityPercent}%).`,
    });
    contributions.push({
      instanceId: sensor.instance.id,
      name: sensor.name,
      role: "sensor",
      currentA: scaledA,
      powerW: electricalPowerW(voltageV, scaledA),
      source: current.basis === "maximum" ? "estimated" : "catalog",
      note: `${current.note} Activity factor ${config.sensorActivityPercent}%.`,
    });
  }

  const additionalLoadA = config.additionalLoadMa / 1000;
  if (additionalLoadA > 0) {
    contributions.push({
      instanceId: "configured-additional-load",
      name: "Additional configured loads",
      role: "load",
      currentA: additionalLoadA,
      powerW: electricalPowerW(voltageV, additionalLoadA),
      source: "user",
      note: `User-provided additional load current: ${config.additionalLoadMa} mA at battery voltage.`,
    });
  }

  const totalCurrentA =
    motorTotalCurrentA + controllerLoadA + sensorLoadA + additionalLoadA;
  const totalPowerW = electricalPowerW(voltageV, totalCurrentA);
  const runtimeS = estimatedRuntimeSeconds({
    usableEnergyWh,
    averagePowerW: totalPowerW,
  });
  if (runtimeS == null) {
    warnings.push(
      "No active electrical load current is included in the estimate, so battery runtime cannot be calculated.",
    );
    limited = true;
    missingInputs.push("Active electrical load current");
  }

  pushInput(inputs, {
    id: "operatingDurationMin",
    label: "Requested operating duration",
    value: config.operatingDurationMin,
    unit: "min",
    source: "user",
    detail: `Requested runtime target (${requestedDurationS} s) used for comparison.`,
  });
  pushInput(inputs, {
    id: "sensorActivityPercent",
    label: "Sensor activity",
    value: config.sensorActivityPercent,
    unit: "%",
    source: "user",
    detail: "Configured activity factor applied to catalog sensor current draw.",
  });
  pushInput(inputs, {
    id: "additionalLoadMa",
    label: "Additional electrical load",
    value: config.additionalLoadMa,
    unit: "mA",
    source: config.additionalLoadMa > 0 ? "user" : "assumed",
    detail:
      config.additionalLoadMa > 0
        ? "User-provided extra load current included at battery voltage."
        : "No additional load configured.",
  });
  pushInput(inputs, {
    id: "usableBatteryFraction",
    label: "Usable battery energy fraction",
    value: usableFraction,
    unit: "fraction",
    source: usableFractionSource,
    detail:
      config.usableBatteryFraction != null
        ? "User-provided usable fraction of battery capacity."
        : "Model default: 85% of nominal battery energy is treated as usable.",
  });

  if (batteryDischargeA != null) {
    const powerLimitW = electricalPowerW(voltageV, batteryDischargeA);
    if (totalCurrentA > batteryDischargeA + 1e-9) {
      const message = `Total current demand (${roundValue(
        totalCurrentA,
        3,
      )} A) exceeds the battery continuous discharge limit (${batteryDischargeA} A).`;
      warnings.push(message);
      reviewWarnings.push(message);
    }
    pushOutput(outputs, {
      id: "batteryDischargeLimitA",
      label: "Battery continuous discharge limit",
      value: batteryDischargeA,
      unit: "A",
      detail: "Catalog continuous discharge limit used for the current check.",
    });
    pushOutput(outputs, {
      id: "batteryPowerLimitW",
      label: "Battery continuous power limit",
      value: powerLimitW,
      unit: "W",
      detail: "Nominal battery voltage × continuous discharge current limit.",
    });
    pushOutput(outputs, {
      id: "powerDemandRatio",
      label: "Power demand / battery limit",
      value: powerLimitW > 0 ? totalPowerW / powerLimitW : null,
      unit: "ratio",
      detail: "Total estimated power demand divided by continuous battery power limit.",
    });
  } else {
    pushOutput(outputs, {
      id: "batteryDischargeLimitA",
      label: "Battery continuous discharge limit",
      value: null,
      unit: "A",
      source: "unknown",
      detail: "Not listed in catalog; current-limit check not evaluated.",
    });
    pushOutput(outputs, {
      id: "batteryPowerLimitW",
      label: "Battery continuous power limit",
      value: null,
      unit: "W",
      source: "unknown",
      detail: "Requires a catalog discharge current limit.",
    });
    pushOutput(outputs, {
      id: "powerDemandRatio",
      label: "Power demand / battery limit",
      value: null,
      unit: "ratio",
      source: "unknown",
      detail: "Requires a catalog discharge current limit.",
    });
  }

  if (runtimeS != null && runtimeS < requestedDurationS) {
    const message = `Estimated runtime (${roundValue(
      runtimeS / 60,
      1,
    )} min) is below the requested operating duration (${config.operatingDurationMin} min) under the configured average load.`;
    warnings.push(message);
    reviewWarnings.push(message);
  }

  const voltageStatus =
    voltageProblems.length > 0
      ? "incompatible"
      : voltageUnknowns.length > 0
        ? "unknown"
        : "compatible";
  pushOutput(outputs, {
    id: "voltageCompatibility",
    label: "Voltage compatibility",
    value: voltageStatus,
    unit: "",
    source: voltageStatus === "unknown" ? "unknown" : "estimated",
    detail:
      voltageStatus === "compatible"
        ? "Battery nominal voltage is within the listed ranges of the checked electrical components."
        : voltageStatus === "incompatible"
          ? "One or more checked components have a listed supply/motor range that does not include the battery nominal voltage."
          : "One or more component voltage ranges are unknown.",
  });
  pushOutput(outputs, {
    id: "totalCurrentA",
    label: "Total current demand",
    value: totalCurrentA,
    unit: "A",
    detail: "Sum of estimated motor, controller, sensor, and additional load currents.",
  });
  pushOutput(outputs, {
    id: "totalPowerW",
    label: "Total estimated power demand",
    value: totalPowerW,
    unit: "W",
    detail: "P = V × I using battery nominal voltage and total estimated current.",
  });
  pushOutput(outputs, {
    id: "batteryEnergyWh",
    label: "Battery energy capacity",
    value: batteryEnergy,
    unit: "Wh",
    detail: "Wh = nominal voltage × capacity in Ah.",
  });
  pushOutput(outputs, {
    id: "usableBatteryEnergyWh",
    label: "Usable battery energy",
    value: usableEnergyWh,
    unit: "Wh",
    detail: `Battery energy × ${roundValue(usableFraction * 100, 2)}% usable fraction.`,
  });
  pushOutput(outputs, {
    id: "estimatedRuntimeS",
    label: "Estimated runtime",
    value: runtimeS,
    unit: "s",
    detail:
      runtimeS != null
        ? "Usable battery energy divided by average power demand; constant average load is assumed."
        : "No active load current is included.",
  });
  pushOutput(outputs, {
    id: "requestedDurationS",
    label: "Requested operating duration",
    value: requestedDurationS,
    unit: "s",
    detail: "Configured target duration for runtime comparison.",
  });

  contributions.unshift({
    instanceId: battery!.instance.id,
    name: battery!.name,
    role: "battery",
    currentA: null,
    powerW: null,
    source: "catalog",
    note: `${voltageV} V nominal, ${batteryCapacityMah} mAh, ${
      batteryDischargeA != null ? `${batteryDischargeA} A continuous limit` : "discharge limit unknown"
    }.`,
  });

  assumptions.push(
    "Motor current is interpolated linearly between catalog no-load current (0% load) and stall/peak current (100% load) using the configured motor load percentage; motors are not assumed to draw stall current continuously.",
    "Battery energy uses Wh = nominal voltage × capacity in Ah; usable energy applies the stated usable fraction.",
    "Estimated runtime = usable battery energy / average electrical power demand, assuming a constant average load and battery voltage.",
    "Power demand uses P = battery nominal voltage × total current; DC-DC converter losses and voltage conversion are not modeled.",
    "Sensor current uses catalog typical current when listed, otherwise catalog maximum current as a conservative estimate, scaled by sensor activity.",
    "Voltage compatibility compares the battery nominal voltage directly with catalog supply/motor voltage ranges; wiring and regulators are not modeled.",
    `Usable battery fraction = ${roundValue(usableFraction * 100, 2)}% (${usableFractionSource}).`,
  );
  const limitations = [
    "Simplified steady-state power budget; it is not a real-time circuit simulator or a battery discharge-curve model.",
    "Battery voltage sag, motor startup surges, temperature effects, wire resistance, and converter efficiency are not modeled.",
    "Estimated runtime is an educational estimate, not a guaranteed operating time; actual runtime varies with load, battery condition, and cut-off voltage.",
  ];

  const uniqueWarnings = Array.from(new Set(warnings));
  const uniqueReviewWarnings = Array.from(new Set(reviewWarnings));
  const reviewSummary =
    uniqueReviewWarnings.length > 0
      ? uniqueReviewWarnings[0]
      : uniqueWarnings.some((warning) => warning.toLowerCase().includes("runtime"))
        ? uniqueWarnings.find((warning) => warning.toLowerCase().includes("runtime")) ?? null
        : null;
  const normalizedConfig: StudioElectricalConfig = {
    ...config,
    activeMotorCount: activeMotorCount,
    usableBatteryFraction: usableFraction,
  };

  const run = buildRunRecord({
    type: "electrical",
    input,
    configuration: normalizedConfig,
    inputs,
    outputs,
    contributions,
    assumptions,
    warnings: uniqueWarnings,
    limitations,
    missingInputs: Array.from(new Set(missingInputs)),
    approximate: true,
    status: limited ? "limited" : "completed",
    reviewNeeded: uniqueReviewWarnings.length > 0,
    reviewSummary,
    componentIds: input.design.components.map((component) => component.id),
  });
  return { available: true, requirements: [], run };
}
