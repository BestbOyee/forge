/**
 * Adaptive engineering guidance for Studio simulation results.
 * All component alternatives come from the real catalog and are re-evaluated
 * with the deterministic engine; no part numbers, prices, or specs are invented.
 */

import { CATALOG_COMPONENTS } from "@/lib/catalog";
import type { CatalogComponent } from "@/types/catalog";
import type {
  StudioMechanicalConfig,
  StudioProposedDesignChange,
  StudioSimulationEvaluationInput,
  StudioSimulationRecommendation,
  StudioSimulationRun,
  StudioSimulationType,
} from "@/types/studio-simulation";
import { componentCostUsd, componentMassG } from "@/lib/studio/library";
import {
  defaultCatalogLookup,
  resolveDesignComponents,
  specToAmps,
  type CatalogLookup,
  type StudioDesignInput,
} from "./shared";
import { runElectricalSimulation } from "./electrical";
import { runMechanicalSimulation } from "./mechanical";
import {
  findOutput,
  findOutputNumber,
  formatSimulationValue,
} from "./format";

export interface SimulationRecommendationOptions {
  catalogLookup?: CatalogLookup;
  catalogComponents?: ReadonlyArray<CatalogComponent>;
}

type ProposalDesign = StudioDesignInput & {
  revision?: number;
  updatedAt?: string;
};

function buildEvaluationInput(
  run: StudioSimulationRun,
  design: ProposalDesign,
  scenarioName: string,
): StudioSimulationEvaluationInput {
  return {
    projectId: run.projectId,
    design: {
      id: design.id,
      revision: design.revision ?? run.designRevision,
      updatedAt: design.updatedAt ?? run.designUpdatedAt,
      components: design.components,
      connections: design.connections,
    },
    config: run.configuration as StudioSimulationEvaluationInput["config"],
    scenarioName,
    now: run.createdAt,
    runId: `${run.id}-proposal`,
  };
}

function assemblyTotals(
  design: StudioDesignInput,
  lookup: CatalogLookup,
  replace?: { instanceId: string; catalogComponentId: string },
): { costUsd: number | null; massG: number | null } {
  let costUsd: number | null = 0;
  let massG: number | null = 0;
  for (const component of design.components) {
    const catalogId =
      replace && component.id === replace.instanceId
        ? replace.catalogComponentId
        : component.catalogComponentId;
    const catalog = lookup(catalogId);
    const cost = componentCostUsd(catalog);
    const mass = componentMassG(catalog);
    if (cost == null) costUsd = null;
    else if (costUsd != null) costUsd += cost;
    if (mass == null) massG = null;
    else if (massG != null) massG += mass;
  }
  return { costUsd, massG };
}

function replacementTotals(
  design: StudioDesignInput,
  lookup: CatalogLookup,
  instanceId: string,
  altCatalog: CatalogComponent,
): Pick<
  StudioProposedDesignChange,
  "newCostUsd" | "costDeltaUsd" | "newMassG" | "massDeltaG"
> {
  const before = assemblyTotals(design, lookup);
  const after = assemblyTotals(design, lookup, {
    instanceId,
    catalogComponentId: altCatalog.id,
  });
  return {
    newCostUsd: after.costUsd,
    costDeltaUsd:
      before.costUsd != null && after.costUsd != null
        ? Number((after.costUsd - before.costUsd).toFixed(2))
        : null,
    newMassG: after.massG,
    massDeltaG:
      before.massG != null && after.massG != null
        ? Number((after.massG - before.massG).toFixed(2))
        : null,
  };
}

function motorShaftCompatibility(
  current: CatalogComponent,
  alternative: CatalogComponent,
): string {
  const currentMechanical = current.specs.mechanical;
  const altMechanical = alternative.specs.mechanical;
  const sameDiameter =
    currentMechanical?.shaftDiameterMm?.value != null &&
    currentMechanical.shaftDiameterMm.value === altMechanical?.shaftDiameterMm?.value;
  const sameType =
    currentMechanical?.shaftType != null &&
    currentMechanical.shaftType === altMechanical?.shaftType;
  if (sameDiameter && sameType) {
    return "Uses the same catalog shaft diameter/type as the replaced motor; verify the wheel hub/collet and mounting.";
  }
  return "Shaft diameter or type differs from the replaced motor; check wheel hub/collet compatibility and mounting before applying.";
}

function motorDriverConsequences(
  design: StudioDesignInput,
  lookup: CatalogLookup,
  alternative: CatalogComponent,
): string[] {
  const consequences: string[] = [];
  const drivers = resolveDesignComponents(design, lookup).filter(
    (component) => component.category === "motor-driver",
  );
  const altStallCurrentA = specToAmps(alternative.specs.electrical?.peakCurrent);
  if (drivers.length === 0) {
    consequences.push(
      "No motor driver is present in the assembly. Motors must be driven through a compatible H-bridge driver, not directly from a controller pin.",
    );
    return consequences;
  }
  for (const driver of drivers) {
    const peakPerChannelA = specToAmps(
      driver.catalog?.specs.electrical?.perChannelPeakCurrent,
    );
    const continuousPerChannelA = specToAmps(
      driver.catalog?.specs.electrical?.perChannelContinuousCurrent,
    );
    if (altStallCurrentA != null && peakPerChannelA != null) {
      if (altStallCurrentA > peakPerChannelA + 1e-9) {
        consequences.push(
          `Alternative motor stall current (${altStallCurrentA} A) exceeds “${driver.name}” peak per-channel rating (${peakPerChannelA} A). Use a larger driver or current limiting.`,
        );
      } else {
        consequences.push(
          `Alternative motor stall current (${altStallCurrentA} A) is within “${driver.name}” peak per-channel rating (${peakPerChannelA} A); check continuous thermal limits.`,
        );
      }
    }
    if (altStallCurrentA != null && continuousPerChannelA != null) {
      consequences.push(
        `The alternative motor's stall current is not a continuous rating; keep operating current below the driver's ${continuousPerChannelA} A continuous per-channel limit.`,
      );
    }
  }
  return consequences;
}

function makeGuidanceChange(params: {
  id: string;
  simulationType: StudioSimulationType;
  title: string;
  reason: string;
  currentConfiguration: string;
  proposedConfiguration: string;
  expectedImpact: string;
  tradeoffs: string[];
  compatibilityConsequences?: string[];
}): StudioProposedDesignChange {
  return {
    id: params.id,
    simulationType: params.simulationType,
    title: params.title,
    reason: params.reason,
    currentConfiguration: params.currentConfiguration,
    proposedConfiguration: params.proposedConfiguration,
    expectedImpact: params.expectedImpact,
    tradeoffs: params.tradeoffs,
    newCostUsd: null,
    costDeltaUsd: null,
    newMassG: null,
    massDeltaG: null,
    compatibilityConsequences: params.compatibilityConsequences ?? [],
    kind: "guidance",
  };
}

function proposeCatalogReplacement(params: {
  type: "mechanical" | "electrical";
  run: StudioSimulationRun;
  design: ProposalDesign;
  instanceId: string;
  currentCatalog: CatalogComponent;
  alternative: CatalogComponent;
  lookup: CatalogLookup;
  reason: string;
  title: string;
  destinationLabel: string;
}): StudioProposedDesignChange | null {
  const { run, design, instanceId, currentCatalog, alternative, lookup } = params;
  const proposedDesign: ProposalDesign = {
    ...design,
    components: design.components.map((component) =>
      component.id === instanceId
        ? { ...component, catalogComponentId: alternative.id }
        : component,
    ),
  };
  const simulationInput: StudioSimulationEvaluationInput = buildEvaluationInput(
    run,
    proposedDesign,
    `${run.scenarioName ?? "Current scenario"} — proposed alternative`,
  );
  const outcome =
    params.type === "mechanical"
      ? runMechanicalSimulation(simulationInput, lookup)
      : runElectricalSimulation(simulationInput, lookup);
  if (!outcome.available || !outcome.run) {
    return makeGuidanceChange({
      id: `${run.id}-${instanceId}-${alternative.id}-guidance`,
      simulationType: params.type,
      title: params.title,
      reason: `${params.reason} The catalog alternative “${alternative.name}” could not be evaluated with the current design data (${outcome.requirements
        .map((requirement) => requirement.detail)
        .join(" ")}).`,
      currentConfiguration: `${params.destinationLabel}: ${currentCatalog.name}`,
      proposedConfiguration: `Catalog alternative: ${alternative.name}`,
      expectedImpact:
        "Expected impact could not be calculated because the replaced assembly is missing required simulation data.",
      tradeoffs: ["Verify the alternative's specifications and compatibility before changing the design."],
      compatibilityConsequences: [
        "The alternative could not be automatically checked for compatibility.",
      ],
    });
  }
  const proposedRun = outcome.run;
  const impactParts: string[] = [];
  if (params.type === "mechanical") {
    const oldSpeed = findOutputNumber(run, "maxLinearSpeedMps");
    const newSpeed = findOutputNumber(proposedRun, "maxLinearSpeedMps");
    const oldForce = findOutputNumber(run, "availableTractiveForceN");
    const newForce = findOutputNumber(proposedRun, "availableTractiveForceN");
    if (oldSpeed != null && newSpeed != null) {
      impactParts.push(
        `Estimated max speed ${formatSimulationValue(oldSpeed, "m/s")} → ${formatSimulationValue(
          newSpeed,
          "m/s",
        )}`,
      );
    }
    if (oldForce != null && newForce != null) {
      impactParts.push(
        `available tractive force ${formatSimulationValue(
          oldForce,
          "N",
        )} → ${formatSimulationValue(newForce, "N")}`,
      );
    }
  } else {
    const oldPower = findOutputNumber(run, "totalPowerW");
    const newPower = findOutputNumber(proposedRun, "totalPowerW");
    const oldRuntime = findOutputNumber(run, "estimatedRuntimeS");
    const newRuntime = findOutputNumber(proposedRun, "estimatedRuntimeS");
    const oldCurrent = findOutputNumber(run, "totalCurrentA");
    const newCurrent = findOutputNumber(proposedRun, "totalCurrentA");
    if (oldPower != null && newPower != null) {
      impactParts.push(
        `Estimated power ${formatSimulationValue(oldPower, "W")} → ${formatSimulationValue(
          newPower,
          "W",
        )}`,
      );
    }
    if (oldCurrent != null && newCurrent != null) {
      impactParts.push(
        `total current ${formatSimulationValue(oldCurrent, "A")} → ${formatSimulationValue(
          newCurrent,
          "A",
        )}`,
      );
    }
    if (oldRuntime != null && newRuntime != null) {
      impactParts.push(
        `estimated runtime ${formatSimulationValue(
          oldRuntime,
          "s",
        )} → ${formatSimulationValue(newRuntime, "s")}`,
      );
    }
  }
  const tradeoffs: string[] = [];
  if (params.type === "mechanical") {
    const oldSpeed = findOutputNumber(run, "maxLinearSpeedMps");
    const newSpeed = findOutputNumber(proposedRun, "maxLinearSpeedMps");
    const oldForce = findOutputNumber(run, "availableTractiveForceN");
    const newForce = findOutputNumber(proposedRun, "availableTractiveForceN");
    if (oldSpeed != null && newSpeed != null && newSpeed < oldSpeed - 1e-9) {
      tradeoffs.push(
        `Lower estimated maximum no-load speed (${formatSimulationValue(
          oldSpeed,
          "m/s",
        )} → ${formatSimulationValue(newSpeed, "m/s")}).`,
      );
    }
    if (oldForce != null && newForce != null && newForce < oldForce - 1e-9) {
      tradeoffs.push(
        `Lower available tractive force (${formatSimulationValue(
          oldForce,
          "N",
        )} → ${formatSimulationValue(newForce, "N")}).`,
      );
    }
  }
  const alternativeMassG = componentMassG(alternative);
  if (alternativeMassG == null) {
    tradeoffs.push("Catalog mass is not listed for the alternative; total assembly mass and structural balance must be checked.");
  }
  if (componentCostUsd(alternative) == null) {
    tradeoffs.push("Catalog price is unavailable for the alternative; verify the current supplier price.");
  }
  const compatibilityConsequences =
    params.type === "mechanical"
      ? [
          motorShaftCompatibility(currentCatalog, alternative),
          ...motorDriverConsequences(design, lookup, alternative),
        ]
      : [
          "Verify connector, voltage regulation, and physical mounting for the alternative battery.",
          "Battery mass and center of mass change; re-run the structural simulation after applying.",
        ];
  return {
    id: `${run.id}-${instanceId}-${alternative.id}`,
    simulationType: params.type,
    title: params.title,
    reason: params.reason,
    currentConfiguration: `${params.destinationLabel}: ${currentCatalog.name}`,
    proposedConfiguration: `Replace with catalog component: ${alternative.name}`,
    expectedImpact:
      impactParts.length > 0
        ? `${impactParts.join("; ")}. Re-calculated with the same simulation configuration and design except the replacement.`
        : "The alternative changes the selected component; re-run the simulation after applying to inspect its calculated impact.",
    tradeoffs,
    ...replacementTotals(design, lookup, instanceId, alternative),
    compatibilityConsequences,
    kind: "component-replacement",
    apply: {
      instanceId,
      catalogComponentId: alternative.id,
    },
  };
}

function buildMechanicalRecommendations(
  run: StudioSimulationRun,
  design: ProposalDesign,
  lookup: CatalogLookup,
  catalogComponents: ReadonlyArray<CatalogComponent>,
): StudioSimulationRecommendation[] {
  const config = run.configuration as StudioMechanicalConfig;
  const recommendations: StudioSimulationRecommendation[] = [];
  const resolved = resolveDesignComponents(design, lookup);
  const motors = resolved.filter((component) => component.category === "dc-motor");
  const firstMotor = motors[0] ?? null;
  const available = findOutputNumber(run, "availableTractiveForceN");
  const required = findOutputNumber(run, "requiredForceN");
  const maxSpeed = findOutputNumber(run, "maxLinearSpeedMps");
  const insufficientForce = available != null && required != null && available < required;

  if (insufficientForce && firstMotor?.catalog) {
    const currentTorqueKgCm =
      firstMotor.catalog.specs.mechanical?.stallTorqueKgCm?.value ?? null;
    const torqueAlternatives = catalogComponents
      .filter((component) => {
        if (component.category !== "dc-motor" || component.id === firstMotor.catalog!.id) {
          return false;
        }
        const torque = component.specs.mechanical?.stallTorqueKgCm?.value;
        return (
          torque != null &&
          Number.isFinite(torque) &&
          (currentTorqueKgCm == null || torque > currentTorqueKgCm)
        );
      })
      .sort((a, b) => {
        const at = a.specs.mechanical?.stallTorqueKgCm?.value ?? 0;
        const bt = b.specs.mechanical?.stallTorqueKgCm?.value ?? 0;
        return bt - at;
      });
    const proposedChanges: StudioProposedDesignChange[] = [];
    const altMotor = torqueAlternatives[0];
    if (altMotor) {
      const change = proposeCatalogReplacement({
        type: "mechanical",
        run,
        design,
        instanceId: firstMotor.instance.id,
        currentCatalog: firstMotor.catalog,
        alternative: altMotor,
        lookup,
        reason: `Available tractive force (${formatSimulationValue(
          available!,
          "N",
        )}) is below the required force (${formatSimulationValue(
          required!,
          "N",
        )}) for ${config.surface} at ${config.inclineAngleDeg}°.`,
        title: "Proposed catalog motor with higher stall torque",
        destinationLabel: "Motor",
      });
      if (change) proposedChanges.push(change);
    }
    if (proposedChanges.length === 0) {
      proposedChanges.push(
        makeGuidanceChange({
          id: `${run.id}-mechanical-force-guidance`,
          simulationType: "mechanical",
          title: "General guidance: raise tractive force or reduce required force",
          reason: `Available tractive force (${formatSimulationValue(
            available!,
            "N",
          )}) is below required force (${formatSimulationValue(required!, "N")}).`,
          currentConfiguration: `${config.surface}, ${config.inclineAngleDeg}°, payload ${config.payloadMassKg} kg`,
          proposedConfiguration:
            "Increase motor torque, reduce assembly/payload mass, lower incline angle, reduce rolling resistance, or use a smaller wheel radius for more force at lower speed.",
          expectedImpact:
            "No catalog motor with higher verified stall torque than the selected motor is available. Use the guidance to change a design variable, then re-run.",
          tradeoffs: [
            "A smaller wheel radius increases tractive force but reduces maximum linear speed.",
            "Reducing payload or mass lowers required force but may reduce capability.",
          ],
          compatibilityConsequences: [
            "Any replacement motor or wheel must match the shaft, hub, driver, and battery.",
          ],
        }),
      );
    }
    recommendations.push({
      id: "mechanical-insufficient-tractive-force",
      title: "Your estimated tractive force is insufficient for the selected incline and surface.",
      detail: `Available low-speed tractive force is ${formatSimulationValue(
        available!,
        "N",
      )}, below the required ${formatSimulationValue(required!, "N")}. Reduce mass/payload, lower incline or rolling resistance, or increase torque at the wheel.`,
      tradeoff:
        "Changing wheel radius or motor torque trades top speed against force; verify driver current and wheel-shaft compatibility.",
      proposedChanges,
    });
  }

  if (maxSpeed != null && maxSpeed < 0.05 && firstMotor?.catalog) {
    const currentSpeed =
      firstMotor.catalog.specs.mechanical?.noLoadSpeedRpm?.value ?? null;
    const speedAlternatives = catalogComponents
      .filter((component) => {
        if (component.category !== "dc-motor" || component.id === firstMotor.catalog!.id) {
          return false;
        }
        const speed = component.specs.mechanical?.noLoadSpeedRpm?.value;
        return (
          speed != null &&
          Number.isFinite(speed) &&
          (currentSpeed == null || speed > currentSpeed)
        );
      })
      .sort((a, b) => {
        const as = a.specs.mechanical?.noLoadSpeedRpm?.value ?? 0;
        const bs = b.specs.mechanical?.noLoadSpeedRpm?.value ?? 0;
        return bs - as;
      });
    const proposedChanges: StudioProposedDesignChange[] = [];
    const altMotor = speedAlternatives[0];
    if (altMotor) {
      const change = proposeCatalogReplacement({
        type: "mechanical",
        run,
        design,
        instanceId: firstMotor.instance.id,
        currentCatalog: firstMotor.catalog,
        alternative: altMotor,
        lookup,
        reason: `Estimated maximum no-load speed is only ${formatSimulationValue(
          maxSpeed,
          "m/s",
        )}.`,
        title: "Proposed catalog motor with higher no-load speed",
        destinationLabel: "Motor",
      });
      if (change) proposedChanges.push(change);
    }
    if (proposedChanges.length === 0) {
      proposedChanges.push(
        makeGuidanceChange({
          id: `${run.id}-mechanical-speed-guidance`,
          simulationType: "mechanical",
          title: "General guidance: increase speed or reduce rolling loss",
          reason: `Estimated maximum no-load speed is only ${formatSimulationValue(
            maxSpeed,
            "m/s",
          )}.`,
          currentConfiguration: `${config.surface}, ${config.inclineAngleDeg}°, payload ${config.payloadMassKg} kg`,
          proposedConfiguration:
            "Select a faster motor or a larger-diameter wheel, or reduce payload/incline. Verify the tradeoff in tractive force.",
          expectedImpact:
            "No catalog motor with a higher verified no-load speed is available. Use the guidance and re-run the simulation.",
          tradeoffs: [
            "A larger wheel or faster motor usually reduces available tractive force.",
          ],
          compatibilityConsequences: [
            "Check shaft, wheel hub, motor driver current, and battery limits before changing components.",
          ],
        }),
      );
    }
    recommendations.push({
      id: "mechanical-low-speed",
      title: "Your estimated maximum no-load speed is low.",
      detail: `The no-load speed upper bound is ${formatSimulationValue(
        maxSpeed,
        "m/s",
      )}. Consider a faster motor or larger wheel if travel speed matters.`,
      tradeoff:
        "Faster speed often reduces available tractive force; compare scenarios after changing.",
      proposedChanges,
    });
  }

  return recommendations;
}

function buildElectricalRecommendations(
  run: StudioSimulationRun,
  design: ProposalDesign,
  lookup: CatalogLookup,
  catalogComponents: ReadonlyArray<CatalogComponent>,
): StudioSimulationRecommendation[] {
  const recommendations: StudioSimulationRecommendation[] = [];
  const battery = resolveDesignComponents(design, lookup).find(
    (component) => component.category === "battery",
  );
  const runtime = findOutputNumber(run, "estimatedRuntimeS");
  const requested = findOutputNumber(run, "requestedDurationS");
  const totalCurrent = findOutputNumber(run, "totalCurrentA");
  const totalPower = findOutputNumber(run, "totalPowerW");
  const dischargeLimit = findOutputNumber(run, "batteryDischargeLimitA");
  const voltageOutput = findOutput(run, "voltageCompatibility");
  const runtimeShort = runtime != null && requested != null && runtime < requested;
  const overCurrent =
    totalCurrent != null &&
    dischargeLimit != null &&
    totalCurrent > dischargeLimit + 1e-9;
  const voltageIssue = voltageOutput?.value === "incompatible";

  const batteryAlternatives =
    battery?.catalog != null
      ? catalogComponents.filter((component) => {
          if (component.category !== "battery" || component.id === battery.catalog!.id) {
            return false;
          }
          const voltage = component.specs.power?.nominalVoltage?.value;
          const capacity = component.specs.power?.capacityMah?.value;
          return (
            voltage != null &&
            voltage > 0 &&
            capacity != null &&
            capacity > 0
          );
        })
      : [];

  const proposedChanges: StudioProposedDesignChange[] = [];
  if (battery?.catalog) {
    const currentCapacity =
      battery.catalog.specs.power?.capacityMah?.value ?? null;
    const betterBattery = batteryAlternatives
      .filter((component) => {
        const capacity = component.specs.power?.capacityMah?.value ?? 0;
        return currentCapacity == null || capacity > currentCapacity;
      })
      .sort((a, b) => {
        const ac = a.specs.power?.capacityMah?.value ?? 0;
        const bc = b.specs.power?.capacityMah?.value ?? 0;
        return bc - ac;
      })[0];
    if (betterBattery) {
      const change = proposeCatalogReplacement({
        type: "electrical",
        run,
        design,
        instanceId: battery.instance.id,
        currentCatalog: battery.catalog,
        alternative: betterBattery,
        lookup,
        reason: "The selected battery does not meet the current runtime or current demand target.",
        title: "Proposed catalog battery with greater capacity",
        destinationLabel: "Battery",
      });
      if (change) proposedChanges.push(change);
    }
  }
  if (proposedChanges.length === 0) {
    proposedChanges.push(
      makeGuidanceChange({
        id: `${run.id}-electrical-battery-guidance`,
        simulationType: "electrical",
        title: "General guidance: increase usable energy or reduce average load",
        reason:
          "The catalog does not contain another battery with verified voltage and capacity to compare as a replacement.",
        currentConfiguration: battery?.catalog
          ? `Battery: ${battery.catalog.name}`
          : "Battery selection unavailable",
        proposedConfiguration:
          "Reduce average power demand (motor load, sensor activity, unnecessary loads) or select a battery with greater usable energy and adequate discharge current from a verified supplier.",
        expectedImpact:
          "No replacement battery is available in the catalog, so no component recommendation is fabricated. Reducing average load lowers power demand and can extend estimated runtime.",
        tradeoffs: [
          "A larger battery usually adds mass and volume; re-run structural and mechanical simulations after changing it.",
          "Higher capacity alone does not fix a discharge-current limit or voltage incompatibility.",
        ],
        compatibilityConsequences: [
          "Verify battery voltage, connector, discharge current, charger compatibility, and physical mounting.",
        ],
      }),
    );
  }

  if (runtimeShort) {
    recommendations.push({
      id: "electrical-runtime-short",
      title: "Your estimated runtime is below the requested operating duration.",
      detail: `Estimated runtime is ${formatSimulationValue(
        runtime,
        "s",
      )} versus the requested ${formatSimulationValue(
        requested,
        "s",
      )}. Average power demand is ${formatSimulationValue(
        totalPower,
        "W",
      )}. Reduce load or increase usable battery energy.`,
      tradeoff:
        "A larger battery, higher load assumptions, or extra loads affect mass, cost, and mechanical/structural performance.",
      proposedChanges,
    });
  }

  if (overCurrent) {
    recommendations.push({
      id: "electrical-current-limit",
      title: "Current demand exceeds a power-system current limit.",
      detail: `Total estimated current is ${formatSimulationValue(
        totalCurrent,
        "A",
      )} versus the battery continuous discharge limit of ${formatSimulationValue(
        dischargeLimit,
        "A",
      )}. Review load assumptions, motor selection, driver current limits, or battery discharge rating.`,
      tradeoff:
        "Reducing motor load lowers tractive performance; a higher-current battery may add mass and cost.",
      proposedChanges,
    });
  } else if (
    run.warnings.some(
      (warning) =>
        warning.includes("continuous per-channel limit") ||
        warning.includes("peak per-channel limit") ||
        warning.includes("channel") && warning.includes("active motors"),
    )
  ) {
    recommendations.push({
      id: "electrical-driver-current",
      title: "Motor driver current or channel limits need attention.",
      detail:
        "One or more active motor currents or the motor count exceed a catalog motor-driver rating. Reduce estimated motor load, use a larger driver, or reduce active motors.",
      tradeoff:
        "A larger driver may add cost and mass; current limiting may reduce torque.",
      proposedChanges: [
        makeGuidanceChange({
          id: `${run.id}-electrical-driver-guidance`,
          simulationType: "electrical",
          title: "General guidance: check driver current and channel ratings",
          reason:
            "The catalog does not currently list a drop-in replacement motor driver with verified current ratings.",
          currentConfiguration: "Current motor driver configuration",
          proposedConfiguration:
            "Use a motor driver whose continuous and peak per-channel current ratings exceed motor demand, with enough channels for the active motors.",
          expectedImpact:
            "No catalog replacement driver is available; use the guidance before applying a design change.",
          tradeoffs: ["A larger driver may add cost, mass, and wiring complexity."],
          compatibilityConsequences: [
            "Verify motor supply voltage, logic voltage, and channel count.",
          ],
        }),
      ],
    });
  }

  if (voltageIssue) {
    recommendations.push({
      id: "electrical-voltage-compatibility",
      title: "Battery voltage is incompatible with one or more electrical components.",
      detail:
        "The battery nominal voltage falls outside a listed motor, driver, or controller voltage range when connected directly. Add an appropriate regulator/boost or select a compatible power source; regulator conversion is not modeled.",
      tradeoff:
        "A regulator adds components and efficiency losses; changing battery voltage can affect motor speed/torque and current.",
      proposedChanges,
    });
  }

  return recommendations;
}

function buildStructuralRecommendations(
  run: StudioSimulationRun,
): StudioSimulationRecommendation[] {
  const recommendations: StudioSimulationRecommendation[] = [];
  const stabilityOutput = findOutput(run, "stabilityStatus");
  const stabilityStatus = stabilityOutput?.value;
  const comOutput = findOutput(run, "centerOfMassXM");
  const marginOutput = findOutput(run, "stabilityMarginM");
  const config = run.configuration as {
    appliedLoadN: number;
    loadDirection: string;
    loadPositionXM: number | null;
    supportLeftXM: number | null;
    supportRightXM: number | null;
    safetyFactorTarget: number;
  };
  const stabilityConcern =
    stabilityStatus === "unstable" ||
    stabilityStatus === "marginal" ||
    run.warnings.some(
      (warning) =>
        warning.includes("outside the support span") ||
        warning.includes("negative") ||
        warning.includes("Stability margin"),
    );
  if (stabilityConcern) {
    recommendations.push({
      id: "structural-stability",
      title: "Mass distribution or support placement reduces stability.",
      detail: `Stability indicator: ${String(
        stabilityStatus ?? "unknown",
      )}. Center of mass x = ${formatSimulationValue(
        comOutput?.value ?? null,
        "m",
      )}, stability margin = ${formatSimulationValue(
        marginOutput?.value ?? null,
        "m",
      )}. Move mass toward the support span, widen the supports, or move/reduce the applied load.`,
      tradeoff:
        "Adding supports or relocating components can increase size and mass and affect other subsystems.",
      proposedChanges: [
        makeGuidanceChange({
          id: `${run.id}-structural-stability-guidance`,
          simulationType: "structural",
          title: "General guidance: center mass and load inside the support span",
          reason: `The simplified support check reports stability “${String(
            stabilityStatus ?? "unknown",
          )}”.`,
          currentConfiguration: `${config.appliedLoadN} N ${
            config.loadDirection
          } load; support positions ${
            config.supportLeftXM != null || config.supportRightXM != null
              ? "configured"
              : "assembly bounds"
          }`,
          proposedConfiguration:
            "Move heavy components toward the support span, widen the support spacing, or move the applied load closer to the center of the supports. Re-run the simulation to verify.",
          expectedImpact:
            "Support reactions and stability margin are recalculated from the actual layout after you move components or change support positions. No automatic move is applied.",
          tradeoffs: [
            "Widening supports or moving heavy parts can change packaging, wiring, and mechanical clearance.",
          ],
          compatibilityConsequences: [
            "Check component clearances and mounting after moving parts in Studio.",
          ],
        }),
      ],
    });
  }
  recommendations.push({
    id: "structural-capacity-unknown",
    title: "Structural capacity and safety factor are unknown.",
    detail:
      "The catalog does not contain material strength or section properties, so this model cannot calculate stress, deflection, buckling, or a safety factor. Use verified material data and a qualified engineering method or physical test before relying on the structure.",
    tradeoff:
      "Adding lighter or stronger materials can change mass distribution, cost, and fabrication difficulty.",
    proposedChanges: [
      makeGuidanceChange({
        id: `${run.id}-structural-capacity-guidance`,
        simulationType: "structural",
        title: "General guidance: verify material capacity separately",
        reason:
          "This educational model is limited to rigid-body mass distribution, reactions, and stability.",
        currentConfiguration: `Safety factor target: ${config ? (run.configuration as { safetyFactorTarget?: number }).safetyFactorTarget ?? "—" : "—"}`,
        proposedConfiguration:
          "Identify the actual structural members and material properties, then use documented strength data and a separate appropriate analysis or physical load test.",
        expectedImpact:
          "No stress or safety factor is fabricated here; the existing center-of-mass, reaction, and stability results remain valid within the simplified model.",
        tradeoffs: [
          "Physical testing or detailed engineering analysis takes more time and may require supervision.",
        ],
        compatibilityConsequences: [
          "Verify fasteners, joints, and support hardware separately from this model.",
        ],
      }),
    ],
  });
  return recommendations;
}

export function buildSimulationRecommendations(params: {
  run: StudioSimulationRun;
  design: StudioDesignInput & { revision?: number; updatedAt?: string };
  options?: SimulationRecommendationOptions;
}): StudioSimulationRecommendation[] {
  const lookup = params.options?.catalogLookup ?? defaultCatalogLookup;
  const catalogComponents = params.options?.catalogComponents ?? CATALOG_COMPONENTS;
  if (params.run.simulationType === "mechanical") {
    return buildMechanicalRecommendations(
      params.run,
      params.design,
      lookup,
      catalogComponents,
    );
  }
  if (params.run.simulationType === "electrical") {
    return buildElectricalRecommendations(
      params.run,
      params.design,
      lookup,
      catalogComponents,
    );
  }
  return buildStructuralRecommendations(params.run);
}
