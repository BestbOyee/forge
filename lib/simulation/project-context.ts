import type { CatalogComponent, SpecNumber } from "@/types/catalog";
import type { ProjectComponent } from "@/types/engineering";
import type { EngineeringProject } from "@/types/project";
import type {
  LoadedSimulationInput,
  ParameterSourceInfo,
  SimulationDefinition,
  SimulationParameterValues,
} from "@/types/simulation";
import { getCatalogComponent } from "@/lib/catalog/data";
import { defaultParameterSources, defaultParameterValues, requireSimulationDefinition } from "./engine";

/** One project component with its optional linked catalog record. */
export interface ScopedProjectComponent {
  component: ProjectComponent;
  catalog: CatalogComponent | null;
}

function specValue(spec: SpecNumber | undefined): number | null {
  if (!spec) return null;
  if (typeof spec.value === "number" && Number.isFinite(spec.value)) return spec.value;
  return null;
}

function specCurrentAmp(spec: SpecNumber | undefined): number | null {
  const value = specValue(spec);
  if (value == null) return null;
  if (spec?.unit === "mA") return value / 1000;
  if (spec?.unit === "µA") return value / 1_000_000;
  return value;
}

function specCurrentMa(spec: SpecNumber | undefined): number | null {
  const amp = specCurrentAmp(spec);
  return amp == null ? null : amp * 1000;
}

/** Components in a subsystem, or all project components when subsystemId is null. */
export function listScopedComponents(
  project: EngineeringProject,
  subsystemId: string | null | undefined,
): ScopedProjectComponent[] {
  const components = project.blueprint?.components ?? [];
  const subsystem = subsystemId
    ? project.blueprint?.subsystems.find((item) => item.id === subsystemId) ?? null
    : null;
  const subsystemComponentIds = new Set(subsystem?.componentIds ?? []);
  const scoped = subsystemId
    ? components.filter(
        (component) =>
          component.subsystemId === subsystemId || subsystemComponentIds.has(component.id),
      )
    : components;
  return scoped.map((component) => ({
    component,
    catalog: getCatalogComponent(component.catalogComponentId),
  }));
}

export function findLinkedByCategory(
  scoped: ReadonlyArray<ScopedProjectComponent>,
  categories: ReadonlyArray<string>,
): ScopedProjectComponent | null {
  return (
    scoped.find(
      (entry) => entry.catalog != null && categories.includes(entry.catalog.category),
    ) ?? null
  );
}

/** First project component that looks like a DC motor (linked or unlinked). */
export function findProjectMotorComponent(
  project: EngineeringProject,
  subsystemId?: string | null,
): ScopedProjectComponent | null {
  const scoped = listScopedComponents(project, subsystemId);
  const linked = findLinkedByCategory(scoped, ["dc-motor", "servo-motor"]);
  if (linked) return linked;
  return (
    scoped.find(
      (entry) =>
        entry.component.category === "actuators" ||
        /\b(dc\s*motor|motor|gearmotor)\b/i.test(entry.component.name),
    ) ?? null
  );
}

export function findProjectBatteryComponent(
  project: EngineeringProject,
  subsystemId?: string | null,
): ScopedProjectComponent | null {
  const scoped = listScopedComponents(project, subsystemId);
  const linked = findLinkedByCategory(scoped, ["battery"]);
  if (linked) return linked;
  return (
    scoped.find((entry) =>
      /\b(battery|li-?po|li-?ion|nimh|ni-mh|alkaline|9v)\b/i.test(entry.component.name),
    ) ?? null
  );
}

export function findProjectDistanceSensor(
  project: EngineeringProject,
  subsystemId?: string | null,
): ScopedProjectComponent | null {
  const scoped = listScopedComponents(project, subsystemId);
  const linked = scoped.find(
    (entry) =>
      entry.catalog?.category === "sensor" &&
      /ultrasonic|distance|proximity|range/i.test(
        `${entry.catalog.name} ${entry.catalog.primaryFunction} ${entry.catalog.tags.join(" ")}`,
      ),
  );
  if (linked) return linked;
  return (
    scoped.find((entry) =>
      /ultrasonic|distance sensor|proximity sensor|range sensor/i.test(entry.component.name),
    ) ?? null
  );
}

interface LoaderContext {
  definition: SimulationDefinition;
  parameters: SimulationParameterValues;
  sources: Record<string, ParameterSourceInfo>;
  loadedNotes: string[];
  missingInformation: string[];
}

function makeContext(
  definition: SimulationDefinition,
  initial?: Partial<LoadedSimulationInput> & { parameters?: SimulationParameterValues },
): LoaderContext {
  return {
    definition,
    parameters: { ...defaultParameterValues(definition), ...(initial?.parameters ?? {}) },
    sources: { ...defaultParameterSources(definition), ...(initial?.sources ?? {}) },
    loadedNotes: [...(initial?.loadedNotes ?? [])],
    missingInformation: [...(initial?.missingInformation ?? [])],
  };
}

function applyValue(
  ctx: LoaderContext,
  parameterId: string,
  value: number | string | null,
  source: ParameterSourceInfo,
  note?: string,
): boolean {
  if (value == null) return false;
  const parameter = ctx.definition.parameters.find((item) => item.id === parameterId);
  if (!parameter) return false;
  if (parameter.kind === "number") {
    if (typeof value !== "number" || !Number.isFinite(value)) return false;
    const min = parameter.min ?? Number.NEGATIVE_INFINITY;
    const max = parameter.max ?? Number.POSITIVE_INFINITY;
    if (value < min || value > max) {
      ctx.missingInformation.push(
        `The project value for ${parameter.label} (${value}) is outside this model's validated range (${parameter.min} to ${parameter.max} ${parameter.unit}). The illustrative default is kept instead; adjust it after loading.`,
      );
      return false;
    }
    ctx.parameters[parameterId] = value;
  } else {
    if (typeof value !== "string") return false;
    const options = parameter.options ?? [];
    if (!options.some((option) => option.value === value)) {
      ctx.missingInformation.push(
        `The project value for ${parameter.label} (${value}) is not a valid option. The default is kept.`,
      );
      return false;
    }
    ctx.parameters[parameterId] = value;
  }
  ctx.sources[parameterId] = { ...source, ...(note ? { note } : {}) };
  return true;
}

function finalize(ctx: LoaderContext): LoadedSimulationInput {
  return {
    parameters: { ...ctx.parameters },
    sources: { ...ctx.sources },
    loadedNotes: Array.from(new Set(ctx.loadedNotes)),
    missingInformation: Array.from(new Set(ctx.missingInformation)),
  };
}

function loadDcMotor(ctx: LoaderContext, scoped: ScopedProjectComponent[]): LoadedSimulationInput {
  const motor = findLinkedByCategory(scoped, ["dc-motor", "servo-motor"]);
  if (!motor || !motor.catalog) {
    ctx.missingInformation.push(
      "No catalog-linked DC motor was found in the selected scope. Motor parameters are illustrative examples, not manufacturer specifications.",
    );
    return finalize(ctx);
  }
  const catalog = motor.catalog;
  const ratedVoltage =
    specValue(catalog.specs.power?.nominalVoltage) ??
    specValue(catalog.specs.electrical?.supplyVoltage);
  const rpm = specValue(catalog.specs.mechanical?.noLoadSpeedRpm);
  const stallTorqueKgCm = specValue(catalog.specs.mechanical?.stallTorqueKgCm);
  const stallCurrentA = specCurrentAmp(catalog.specs.electrical?.peakCurrent);
  const verificationNote = `Catalog verification status: ${catalog.verificationStatus}.`;

  if (ratedVoltage != null) {
    if (
      applyValue(ctx, "supplyVoltage", ratedVoltage, {
        source: "catalog-derived",
        label: `Rated voltage from ${catalog.name}`,
        note: verificationNote,
      })
    ) {
      ctx.loadedNotes.push(
        `Loaded rated supply voltage ${ratedVoltage} V from ${catalog.name}.`,
      );
    }
  }

  if (ratedVoltage != null && rpm != null && rpm > 0) {
    const speedRadPerS = (rpm * 2 * Math.PI) / 60;
    const ke = ratedVoltage / speedRadPerS;
    applyValue(ctx, "backEmfConstant", ke, {
      source: "catalog-derived",
      label: `Derived from ${catalog.name} no-load speed`,
      note: `Ke = rated voltage / no-load speed. ${verificationNote} Simplified linear-model derivation, not a datasheet constant.`,
    });
  }
  if (stallTorqueKgCm != null && stallCurrentA != null && stallCurrentA > 0) {
    const stallTorqueNm = stallTorqueKgCm * 0.0980665;
    const kt = stallTorqueNm / stallCurrentA;
    applyValue(ctx, "torqueConstant", kt, {
      source: "catalog-derived",
      label: `Derived from ${catalog.name} stall torque and current`,
      note: `Kt = stall torque / stall current. ${verificationNote} Simplified linear-model derivation, not a datasheet constant.`,
    });
  }
  if (ratedVoltage != null && stallCurrentA != null && stallCurrentA > 0) {
    const resistance = ratedVoltage / stallCurrentA;
    applyValue(ctx, "windingResistance", resistance, {
      source: "catalog-derived",
      label: `Derived from ${catalog.name} rated voltage and stall current`,
      note: `R = rated voltage / stall current. ${verificationNote} Simplified linear-model derivation, not a datasheet constant.`,
    });
  }
  ctx.missingInformation.push(
    `Rotor inertia, viscous damping, and load torque are illustrative because ${catalog.name} does not list them.`,
    `Derived Kt, Ke, and R come from a simplified linear motor model applied to catalog measurements; they are approximations for teaching, not manufacturer parameters.`,
  );
  ctx.loadedNotes.push(`Loaded motor data from ${catalog.name}.`);
  return finalize(ctx);
}

function loadDcCircuit(ctx: LoaderContext, scoped: ScopedProjectComponent[]): LoadedSimulationInput {
  const source = findLinkedByCategory(scoped, ["power-supply", "battery", "voltage-regulator"]);
  if (!source || !source.catalog) {
    ctx.missingInformation.push(
      "No catalog-linked power source (supply, battery, or regulator) was found in the selected scope. The supply voltage and resistors are illustrative examples.",
    );
    return finalize(ctx);
  }
  const catalog = source.catalog;
  const voltage =
    specValue(catalog.specs.electrical?.outputVoltage) ??
    specValue(catalog.specs.power?.nominalVoltage);
  if (voltage != null) {
    if (
      applyValue(ctx, "supplyVoltage", voltage, {
        source: "catalog-derived",
        label: `Voltage from ${catalog.name}`,
        note: `Catalog verification status: ${catalog.verificationStatus}.`,
      })
    ) {
      ctx.loadedNotes.push(`Loaded supply voltage ${voltage} V from ${catalog.name}.`);
    }
  }
  ctx.missingInformation.push(
    "Resistor values and resistor power ratings are illustrative examples. The catalog lists only a generic unverified resistor kit with no values.",
  );
  return finalize(ctx);
}

function loadRover(ctx: LoaderContext, scoped: ScopedProjectComponent[]): LoadedSimulationInput {
  const wheel = findLinkedByCategory(scoped, ["wheel"]);
  if (wheel?.catalog) {
    const diameterMm = specValue(wheel.catalog.specs.mechanical?.diameterMm);
    if (diameterMm != null && diameterMm > 0) {
      const radiusM = diameterMm / 2 / 1000;
      if (
        applyValue(ctx, "wheelRadius", radiusM, {
          source: "catalog-derived",
          label: `Derived from ${wheel.catalog.name} diameter`,
          note: `Wheel radius = ${diameterMm} mm diameter / 2. Catalog verification status: ${wheel.catalog.verificationStatus}.`,
        })
      ) {
        ctx.loadedNotes.push(
          `Loaded wheel radius ${radiusM.toFixed(4)} m from ${wheel.catalog.name}.`,
        );
      }
    }
  } else {
    ctx.missingInformation.push(
      "No catalog-linked wheel was found. Wheel radius is an illustrative example.",
    );
  }

  const motor = findLinkedByCategory(scoped, ["dc-motor"]);
  if (motor?.catalog) {
    const rpm = specValue(motor.catalog.specs.mechanical?.noLoadSpeedRpm);
    if (rpm != null && rpm > 0) {
      const wheelAngular = (rpm * 2 * Math.PI) / 60;
      const source: ParameterSourceInfo = {
        source: "catalog-derived",
        label: `Derived from ${motor.catalog.name} no-load speed`,
        note: `Wheel angular velocity = no-load motor rpm converted to rad/s (ignoring gearing beyond the gearmotor). Catalog verification status: ${motor.catalog.verificationStatus}.`,
      };
      const leftOk = applyValue(ctx, "leftWheelAngularVelocity", wheelAngular, source);
      const rightOk = applyValue(ctx, "rightWheelAngularVelocity", wheelAngular, source);
      if (leftOk && rightOk) {
        ctx.loadedNotes.push(
          `Loaded wheel speed ${wheelAngular.toFixed(2)} rad/s from ${motor.catalog.name} no-load speed.`,
        );
      }
    }
  }

  const sensor = findLinkedByCategory(scoped, ["sensor"]);
  if (sensor?.catalog) {
    ctx.missingInformation.push(
      `Sensor range and avoidance settings are illustrative. ${sensor.catalog.name} does not list a structured ranging distance in its catalog record; check the datasheet.`,
    );
  } else {
    ctx.missingInformation.push(
      "Sensor range, avoidance settings, wheel separation, rover radius, and duration are illustrative examples.",
    );
  }
  return finalize(ctx);
}

function loadBattery(ctx: LoaderContext, scoped: ScopedProjectComponent[]): LoadedSimulationInput {
  const battery = findLinkedByCategory(scoped, ["battery"]);
  if (!battery || !battery.catalog) {
    const unlinked = scoped.find((entry) =>
      /\b(battery|li-?po|li-?ion|nimh|ni-mh|alkaline|9v)\b/i.test(entry.component.name),
    );
    if (unlinked) {
      ctx.missingInformation.push(
        `The battery component "${unlinked.component.name}" is not linked to a catalog record. Battery capacity, voltage, and discharge current remain illustrative until it is linked.`,
      );
    } else {
      ctx.missingInformation.push(
        "No catalog-linked battery was found in the selected scope. Battery parameters are illustrative examples.",
      );
    }
    return finalize(ctx);
  }

  const catalog = battery.catalog;
  const capacityMah = specValue(catalog.specs.power?.capacityMah);
  const nominalVoltage = specValue(catalog.specs.power?.nominalVoltage);
  const dischargeMa = specCurrentMa(catalog.specs.power?.continuousDischargeCurrent);
  const verificationNote = `Catalog verification status: ${catalog.verificationStatus}.`;

  if (capacityMah != null) {
    applyValue(ctx, "batteryCapacityMah", capacityMah, {
      source: "catalog-derived",
      label: `Capacity from ${catalog.name}`,
      note: verificationNote,
    });
  }
  if (nominalVoltage != null) {
    applyValue(ctx, "nominalVoltage", nominalVoltage, {
      source: "catalog-derived",
      label: `Nominal voltage from ${catalog.name}`,
      note: verificationNote,
    });
  }
  if (dischargeMa != null) {
    applyValue(ctx, "maxContinuousDischargeMa", dischargeMa, {
      source: "catalog-derived",
      label: `Discharge rating from ${catalog.name}`,
      note: `${verificationNote} Continuous discharge rating from the catalog record.`,
    });
  }
  ctx.loadedNotes.push(`Loaded battery data from ${catalog.name}.`);

  const nonLoadCategories = new Set([
    "battery",
    "power-supply",
    "voltage-regulator",
    "charging-module",
    "battery-management",
    "power-distribution",
    "connector",
    "resistor",
    "capacitor",
    "transistor",
    "fastener",
    "structural-material",
    "frame",
    "shaft",
    "bearing",
    "gear",
    "wheel",
    "chassis",
    "mechanical-linkage",
  ]);
  let totalMa = 0;
  const known: string[] = [];
  const unknown: string[] = [];
  for (const entry of scoped) {
    if (entry.component.id === battery.component.id) continue;
    if (entry.catalog && nonLoadCategories.has(entry.catalog.category)) continue;
    if (!entry.catalog) {
      unknown.push(entry.component.name);
      continue;
    }
    const max = specCurrentMa(entry.catalog.specs.electrical?.currentDrawMax);
    const typical = specCurrentMa(entry.catalog.specs.electrical?.currentDrawTypical);
    const value = max ?? typical;
    if (value == null || value <= 0) {
      unknown.push(entry.component.name);
      continue;
    }
    totalMa += value * Math.max(1, entry.component.quantity);
    known.push(entry.component.name);
  }
  if (totalMa > 0) {
    const loadSource: ParameterSourceInfo = {
      source: "project-data",
      label: "Sum of known catalog load currents",
      note: `Sum of catalog current draw values for: ${known.join(", ")}. Uses maximum current when listed, otherwise typical current.`,
    };
    applyValue(ctx, "continuousLoadCurrentMa", totalMa, loadSource);
    applyValue(ctx, "intermittentLoadCurrentMa", 0, {
      source: "project-data",
      label: "Intermittent load set to zero",
      note: "Known catalog loads are modeled as continuous. Use the intermittency controls to explore duty-cycled loads.",
    });
    applyValue(ctx, "intermittentDutyPercent", 0, {
      source: "project-data",
      label: "Intermittent duty set to zero",
    });
    ctx.loadedNotes.push(
      `Summed known catalog load currents (${totalMa.toFixed(1)} mA) from ${known.join(", ")}.`,
    );
  } else {
    ctx.missingInformation.push(
      "No connected component has a known catalog current draw. Load currents are illustrative.",
    );
  }
  if (unknown.length > 0) {
    ctx.missingInformation.push(
      `Current draw is unknown for: ${unknown.join(", ")}. These loads are not included in the loaded current total.`,
    );
  }

  const regulator = findLinkedByCategory(scoped, ["voltage-regulator"]);
  if (regulator?.catalog) {
    applyValue(ctx, "regulatorUsed", "yes", {
      source: "project-data",
      label: `Regulator present: ${regulator.catalog.name}`,
      note: "A voltage regulator component is in the project scope; efficiency remains an illustrative assumption.",
    });
  } else {
    applyValue(ctx, "regulatorUsed", "no", {
      source: "project-data",
      label: "No regulator found in project scope",
      note: "No voltage regulator component is listed in the selected scope; conversion loss is not applied. Check whether your board has its own regulator.",
    });
  }
  ctx.missingInformation.push(
    `Usable capacity percentage and regulator efficiency are illustrative. ${catalog.name} does not list a usable-capacity fraction or efficiency curve.`,
  );
  return finalize(ctx);
}

function loadProjectile(ctx: LoaderContext): LoadedSimulationInput {
  ctx.missingInformation.push(
    "Projectile parameters are illustrative examples. No catalog component maps directly to launch speed, angle, height, gravity, or drag.",
  );
  return finalize(ctx);
}

/**
 * Build validated initial parameters for a simulation from the project's
 * linked catalog components. Values that the catalog does not list stay as
 * clearly labelled illustrative defaults, and every missing value is reported.
 */
export function loadSimulationParametersFromProject(
  simulationId: string,
  project: EngineeringProject | null,
  subsystemId?: string | null,
): LoadedSimulationInput {
  const definition = requireSimulationDefinition(simulationId);
  const ctx = makeContext(definition);

  if (!project) {
    ctx.missingInformation.push(
      "No project selected. Every value is an illustrative example, not a verified component specification.",
    );
    return finalize(ctx);
  }
  if (!project.blueprint) {
    ctx.missingInformation.push(
      "This project has no engineering blueprint yet, so component values could not be loaded. All values are illustrative examples.",
    );
    return finalize(ctx);
  }

  const scoped = listScopedComponents(project, subsystemId);
  if (scoped.length === 0) {
    ctx.missingInformation.push(
      subsystemId
        ? "The selected subsystem has no components. All values are illustrative examples."
        : "This project has no components yet. All values are illustrative examples.",
    );
    return finalize(ctx);
  }

  switch (simulationId) {
    case "dc-motor":
      return loadDcMotor(ctx, scoped);
    case "dc-circuit":
      return loadDcCircuit(ctx, scoped);
    case "rover-movement":
      return loadRover(ctx, scoped);
    case "battery-life":
      return loadBattery(ctx, scoped);
    case "projectile":
      return loadProjectile(ctx);
    default:
      ctx.missingInformation.push(
        "This simulation has no project mapping yet. All values are illustrative examples.",
      );
      return finalize(ctx);
  }
}
