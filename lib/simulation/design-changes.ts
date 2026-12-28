import type { CatalogComponent, SpecNumber } from "@/types/catalog";
import type { EngineeringProject } from "@/types/project";
import type {
  DesignChangeEvidenceItem,
  DesignChangeParameterRecommendation,
  DesignChangeProposal,
  SimulationResult,
} from "@/types/simulation";
import type { ProposedChange } from "@/types/blueprint";
import { CATALOG_COMPONENTS, getCatalogComponent } from "@/lib/catalog/data";
import { formatUsd } from "@/lib/utils/format";
import { getOutputValue, requireSimulationDefinition } from "./engine";
import {
  findProjectBatteryComponent,
  findProjectDistanceSensor,
  findProjectMotorComponent,
} from "./project-context";

export interface BuildDesignChangesInput {
  project: EngineeringProject;
  simulationId: string;
  result: SimulationResult;
  experimentId?: string | null;
  subsystemId?: string | null;
  now?: string;
}

const EVIDENCE_OUTPUT_IDS: Record<string, string[]> = {
  "dc-motor": [
    "steadyStateRpm",
    "steadyStateCurrentA",
    "steadyStateTorqueNm",
    "mechanicalPowerW",
    "electricalPowerW",
    "efficiencyPercent",
  ],
  "dc-circuit": ["equivalentResistanceOhm", "totalCurrentA", "totalPowerW"],
  "rover-movement": [
    "distanceTraveledM",
    "collisionCount",
    "sensorDetectionCount",
    "obstacleAvoidanceCount",
    "finalX",
    "finalY",
  ],
  "battery-life": [
    "estimatedRuntimeHours",
    "averageBatteryCurrentMa",
    "usableCapacityMah",
    "loadPowerW",
  ],
  projectile: ["rangeM", "maxHeightM", "flightTimeS", "impactSpeedMps"],
};

function formatNumber(value: number, digits = 2): string {
  if (!Number.isFinite(value)) return "not finite";
  let text = value.toFixed(digits);
  if (text.includes(".")) {
    text = text.replace(/0+$/, "").replace(/\.$/, "");
  }
  return text === "-0" ? "0" : text;
}

function specValue(spec: SpecNumber | undefined): number | null {
  if (!spec) return null;
  if (typeof spec.value === "number" && Number.isFinite(spec.value)) return spec.value;
  return null;
}

function paramNumber(result: SimulationResult, id: string): number | null {
  const value = result.parameters[id];
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function numberParamRange(
  simulationId: string,
  parameterId: string,
): { min: number; max: number } {
  const parameter = requireSimulationDefinition(simulationId).parameters.find(
    (item) => item.id === parameterId,
  );
  return {
    min: parameter?.min ?? Number.NEGATIVE_INFINITY,
    max: parameter?.max ?? Number.POSITIVE_INFINITY,
  };
}

function clampToRange(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function round(value: number, digits = 2): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

function buildEvidence(result: SimulationResult): DesignChangeEvidenceItem[] {
  const ids = EVIDENCE_OUTPUT_IDS[result.simulationId] ?? result.outputs.slice(0, 5).map((o) => o.id);
  const items: DesignChangeEvidenceItem[] = [];
  for (const id of ids) {
    const output = result.outputs.find((item) => item.id === id);
    if (!output || output.value == null) continue;
    items.push({
      label: output.label,
      value: `${formatNumber(output.value, 3)}${output.unit ? ` ${output.unit}` : ""}`,
    });
  }
  items.push({
    label: "Model",
    value: `${result.modelLabel} (v${result.modelVersion})`,
  });
  for (const warning of result.warnings.slice(0, 2)) {
    items.push({ label: "Model warning", value: warning });
  }
  return items;
}

function subsystemNameFor(project: EngineeringProject, subsystemId: string | null | undefined): string | null {
  if (!subsystemId) return null;
  return project.blueprint?.subsystems.find((subsystem) => subsystem.id === subsystemId)?.name ?? null;
}

function affectedSubsystemsFor(
  project: EngineeringProject,
  options: {
    subsystemId?: string | null;
    componentIds?: ReadonlyArray<string | null | undefined>;
    extraCatalogIds?: ReadonlyArray<string>;
    fallback: ReadonlyArray<string>;
  },
): string[] {
  const labels = new Set<string>();
  const selected = subsystemNameFor(project, options.subsystemId);
  if (selected) labels.add(selected);
  for (const componentId of options.componentIds ?? []) {
    if (!componentId) continue;
    const component = project.blueprint?.components.find((item) => item.id === componentId);
    if (!component) continue;
    const name = subsystemNameFor(project, component.subsystemId);
    if (name) labels.add(name);
  }
  if (labels.size === 0) {
    for (const fallback of options.fallback) labels.add(fallback);
  }
  return [...labels];
}

function makeProposal(
  input: BuildDesignChangesInput,
  definitionId: string,
  slug: string,
  parts: {
    title: string;
    summary: string;
    reasoning: string[];
    tradeoffs: string[];
    affectedSubsystems: string[];
    proposedChanges: ProposedChange[];
    parameterRecommendations: DesignChangeParameterRecommendation[];
  },
): DesignChangeProposal {
  const simulationName = requireSimulationDefinition(definitionId).name;
  return {
    id: `proposal-${definitionId}-${slug}`,
    simulationId: definitionId,
    simulationName,
    experimentId: input.experimentId ?? null,
    title: parts.title,
    summary: parts.summary,
    reasoning: parts.reasoning,
    evidence: buildEvidence(input.result),
    tradeoffs: parts.tradeoffs,
    affectedSubsystems: parts.affectedSubsystems,
    proposedChanges: parts.proposedChanges,
    parameterRecommendations: parts.parameterRecommendations,
    requiresApproval: true,
    createdAt: input.now ?? new Date().toISOString(),
  };
}

function costText(catalog: CatalogComponent): string {
  return catalog.estimatedCostUsd != null
    ? `${formatUsd(catalog.estimatedCostUsd)} (rough reference price)`
    : "cost not listed";
}

function motorProposals(input: BuildDesignChangesInput): DesignChangeProposal[] {
  const { project, result } = input;
  const proposals: DesignChangeProposal[] = [];
  const definitionId = "dc-motor";
  const supplyVoltage = paramNumber(result, "supplyVoltage");
  const loadTorque = paramNumber(result, "loadTorque");
  const rpm = getOutputValue(result, "steadyStateRpm");
  const current = getOutputValue(result, "steadyStateCurrentA");
  const stallWarning =
    result.warnings.some((warning) => /stall/i.test(warning)) ||
    result.events.some(
      (event) => event.kind === "model-warning" && /stall/i.test(`${event.label} ${event.detail}`),
    );
  const motor = findProjectMotorComponent(project, input.subsystemId ?? null);
  const simulationSentence = `The DC motor model predicted ${rpm != null ? formatNumber(rpm, 1) : "n/a"} rpm and ${current != null ? formatNumber(current, 2) : "n/a"} A at ${supplyVoltage != null ? formatNumber(supplyVoltage, 2) : "n/a"} V with a load torque of ${loadTorque != null ? formatNumber(loadTorque, 3) : "n/a"} N·m.`;

  if (motor?.catalog && motor.catalog.category === "dc-motor") {
    const catalog = motor.catalog;
    const currentStallTorque = specValue(catalog.specs.mechanical?.stallTorqueKgCm);
    const currentNoLoadRpm = specValue(catalog.specs.mechanical?.noLoadSpeedRpm);
    const candidates = CATALOG_COMPONENTS.filter(
      (item) => item.category === "dc-motor" && item.id !== catalog.id,
    );
    const torqueCandidate = candidates
      .filter(
        (item) =>
          (specValue(item.specs.mechanical?.stallTorqueKgCm) ?? 0) >
          (currentStallTorque ?? 0),
      )
      .sort(
        (a, b) =>
          (specValue(b.specs.mechanical?.stallTorqueKgCm) ?? 0) -
          (specValue(a.specs.mechanical?.stallTorqueKgCm) ?? 0),
      )[0];
    const speedCandidate = candidates
      .filter(
        (item) =>
          (specValue(item.specs.mechanical?.noLoadSpeedRpm) ?? 0) >
          (currentNoLoadRpm ?? 0),
      )
      .sort(
        (a, b) =>
          (specValue(b.specs.mechanical?.noLoadSpeedRpm) ?? 0) -
          (specValue(a.specs.mechanical?.noLoadSpeedRpm) ?? 0),
      )[0];

    const wantsTorque =
      stallWarning || (rpm != null && rpm > 0 && rpm < 100) || (rpm != null && rpm < 0);
    const candidate = wantsTorque
      ? torqueCandidate ?? speedCandidate
      : speedCandidate ?? torqueCandidate;

    if (candidate) {
      const candidateTorque = specValue(candidate.specs.mechanical?.stallTorqueKgCm);
      const candidateRpm = specValue(candidate.specs.mechanical?.noLoadSpeedRpm);
      const candidateStallCurrent = (() => {
        const peak = candidate.specs.electrical?.peakCurrent;
        const value = specValue(peak);
        if (value == null) return null;
        return peak?.unit === "mA" ? value / 1000 : value;
      })();
      const title = `Replace ${motor.component.name} with ${candidate.name}`;
      const summary = `${simulationSentence} ${candidate.name} lists ${candidateRpm != null ? formatNumber(candidateRpm, 0) : "n/a"} rpm no-load speed and ${candidateTorque != null ? formatNumber(candidateTorque, 2) : "n/a"} kg·cm stall torque (catalog verification: ${candidate.verificationStatus}).`;
      proposals.push(
        makeProposal(input, definitionId, `replace-${candidate.id}`, {
          title,
          summary,
          reasoning: [
            simulationSentence,
            wantsTorque
              ? `The simulated result shows low speed under load${stallWarning ? " or a modeled stall condition" : ""}. ${candidate.name} has a higher catalog stall torque than ${catalog.name}${currentStallTorque != null ? ` (${formatNumber(currentStallTorque, 2)} kg·cm)` : ""}.`
              : `The motor is running, but ${candidate.name} lists a higher no-load speed than ${catalog.name}${currentNoLoadRpm != null ? ` (${formatNumber(currentNoLoadRpm, 0)} rpm)` : ""}.`,
            "This is a deterministic comparison of catalog specifications. FORGE will re-run compatibility, feasibility, and blueprint impact checks before anything changes.",
            "Verify that the replacement fits the mount, shaft, and motor driver before building.",
          ],
          tradeoffs: [
            "A different motor changes wheel speed, torque, current draw, and possibly the motor driver requirements.",
            candidateStallCurrent != null
              ? `The replacement lists a ${formatNumber(candidateStallCurrent, 1)} A stall current${candidateStallCurrent > (specValue(catalog.specs.electrical?.peakCurrent) != null && catalog.specs.electrical?.peakCurrent?.unit === "mA" ? (specValue(catalog.specs.electrical?.peakCurrent) ?? 0) / 1000 : 0) ? ", which may be higher than the current motor" : ""}. Check the driver and battery current limits.`
              : "Stall current is not listed for the replacement; check the driver current limit.",
            `Reference price: ${costText(candidate)} versus ${costText(catalog)}.`,
          ],
          affectedSubsystems: affectedSubsystemsFor(project, {
            subsystemId: input.subsystemId,
            componentIds: [motor.component.id],
            fallback: ["Mechanical", "Electronics"],
          }),
          proposedChanges: [
            {
              kind: "replace-component",
              componentId: motor.component.id,
              catalogComponentId: candidate.id,
            },
          ],
          parameterRecommendations: [],
        }),
      );
    }
  }

  const recommendations: DesignChangeParameterRecommendation[] = [];
  if (stallWarning && loadTorque != null && loadTorque > 0) {
    const range = numberParamRange(definitionId, "loadTorque");
    const suggested = clampToRange(round(loadTorque * 0.5, 3), range.min, range.max);
    if (suggested < loadTorque) {
      recommendations.push({
        parameterId: "loadTorque",
        label: "Load torque",
        currentValue: `${formatNumber(loadTorque, 3)} N·m`,
        suggestedValue: `${formatNumber(suggested, 3)} N·m`,
        reason:
          "The simplified linear motor model shows a stall condition or zero speed at the current load torque. Reducing the modeled load torque lowers the required armature current and lets the rotor turn; it is also worth checking whether the real load is lower or the motor is undersized.",
      });
    }
  } else if (supplyVoltage != null) {
    const range = numberParamRange(definitionId, "supplyVoltage");
    const suggested = clampToRange(round(supplyVoltage * 1.25, 2), range.min, range.max);
    if (suggested > supplyVoltage + 1e-9) {
      recommendations.push({
        parameterId: "supplyVoltage",
        label: "Supply voltage",
        currentValue: `${formatNumber(supplyVoltage, 2)} V`,
        suggestedValue: `${formatNumber(suggested, 2)} V`,
        reason:
          "In the simplified linear DC motor model, a higher supply voltage raises no-load speed and torque margin. It also raises current and heating, so do not exceed the motor's rated voltage from its datasheet. This is a model recommendation, not an approved project change.",
      });
    }
  }
  if (recommendations.length > 0) {
    proposals.push(
      makeProposal(input, definitionId, "advisory", {
        title: stallWarning
          ? "Reduce modeled load torque or add torque margin"
          : "Explore a higher supply voltage in the model",
        summary: stallWarning
          ? `${simulationSentence} Reducing the modeled load torque (or choosing a higher-torque motor) addresses the modeled stall condition.`
          : `${simulationSentence} Test a higher supply voltage in the simulation to see how speed and current respond.`,
        reasoning: [
          simulationSentence,
          "These are parameter suggestions for the model. They do not modify the project automatically and do not prove real motor behavior.",
        ],
        tradeoffs: [
          "Higher voltage increases current, heating, and driver stress; stay within every component's rated voltage.",
          "Lowering the modeled load torque may not match the real mechanism; verify the real load before changing hardware.",
        ],
        affectedSubsystems: affectedSubsystemsFor(project, {
          subsystemId: input.subsystemId,
          componentIds: [motor?.component.id ?? null],
          fallback: ["Mechanical", "Electronics"],
        }),
        proposedChanges: [],
        parameterRecommendations: recommendations,
      }),
    );
  }
  return proposals;
}

function circuitProposals(input: BuildDesignChangesInput): DesignChangeProposal[] {
  const { project, result } = input;
  const overPower = result.events.filter(
    (event) => event.kind === "model-warning" && /power rating/i.test(`${event.label} ${event.detail}`),
  );
  const warnings = result.warnings.filter((warning) => /power rating|exceed/i.test(warning));
  const output = getOutputValue(result, "totalPowerW");
  const equivalent = getOutputValue(result, "equivalentResistanceOhm");
  const supplyVoltage = paramNumber(result, "supplyVoltage");
  if (overPower.length === 0 && warnings.length === 0) return [];
  const recommendations: DesignChangeParameterRecommendation[] = [];
  if (supplyVoltage != null) {
    const range = numberParamRange("dc-circuit", "supplyVoltage");
    const suggested = clampToRange(round(supplyVoltage * 0.8, 2), range.min, range.max);
    if (suggested < supplyVoltage) {
      recommendations.push({
        parameterId: "supplyVoltage",
        label: "Supply voltage",
        currentValue: `${formatNumber(supplyVoltage, 2)} V`,
        suggestedValue: `${formatNumber(suggested, 2)} V`,
        reason:
          "Resistor power scales with V²/R. A lower supply voltage reduces the predicted resistor power below its rating, but may fall below the voltage your circuit needs. You can also use a higher-power or higher-resistance resistor.",
      });
    }
  }
  return [
    makeProposal(input, "dc-circuit", "power-rating", {
      title: "Reduce resistor power dissipation",
      summary: `The circuit model predicts ${output != null ? formatNumber(output, 3) : "n/a"} W total power across ${equivalent != null ? formatNumber(equivalent, 1) : "n/a"} Ω equivalent resistance. At least one resistor exceeds its configured power rating.`,
      reasoning: [
        ...overPower.slice(0, 3).map((event) => `${event.label}: ${event.detail}`),
        ...warnings.slice(0, 2),
        "Real resistors can overheat and fail when they dissipate more than their rated power. Treat the configured power ratings as assumptions unless you check the actual resistor datasheet.",
      ],
      tradeoffs: [
        "Lowering the supply voltage may stop the circuit from working; changing resistor values changes currents and voltage drops everywhere in the circuit.",
        "The circuit model does not include resistor temperature rise, tolerance, or thermal resistance.",
      ],
      affectedSubsystems: affectedSubsystemsFor(project, {
        subsystemId: input.subsystemId,
        fallback: ["Electronics"],
      }),
      proposedChanges: [],
      parameterRecommendations: recommendations,
    }),
  ];
}

function roverProposals(input: BuildDesignChangesInput): DesignChangeProposal[] {
  const { project, result } = input;
  const collisions = result.events.filter((event) => event.kind === "collision");
  const detectionCount = result.outputs.find((item) => item.id === "sensorDetectionCount")?.value ?? 0;
  const avoidanceCount = result.outputs.find((item) => item.id === "obstacleAvoidanceCount")?.value ?? 0;
  const distance = result.outputs.find((item) => item.id === "distanceTraveledM")?.value ?? null;
  const leftSpeed = paramNumber(result, "leftWheelAngularVelocity");
  const rightSpeed = paramNumber(result, "rightWheelAngularVelocity");
  const avoidanceDistance = paramNumber(result, "avoidanceDistance");
  const sensorInProject = findProjectDistanceSensor(project, null);
  const existingComponents = project.blueprint?.components ?? [];
  const hasHcSr04 = existingComponents.some(
    (component) =>
      component.catalogComponentId === "hc-sr04" || /hc-?sr04|ultrasonic/i.test(component.name),
  );
  const firstCollision = collisions[0];
  const collisionSummary = firstCollision
    ? `The rover model registered ${collisions.length} collision event${collisions.length === 1 ? "" : "s"}; the first is "${firstCollision.label}" at ${formatNumber(firstCollision.time, 2)} s.`
    : "The rover completed its run without collisions.";

  if (collisions.length > 0 && !sensorInProject && !hasHcSr04) {
    const catalog = getCatalogComponent("hc-sr04");
    if (catalog) {
      return [
        makeProposal(input, "rover-movement", "add-distance-sensor", {
          title: "Add an HC-SR04 ultrasonic distance sensor",
          summary: `${collisionSummary} The project has no distance sensor. Adding the HC-SR04 gives the design a sensor for obstacle detection; the rover simulation's three rays are still a simplified illustration.`,
          reasoning: [
            collisionSummary,
            distance != null
              ? `The rover traveled ${formatNumber(distance, 2)} m in the simulated arena before/while encountering obstacles.`
              : "The rover encountered an obstacle in the simulated arena.",
            `The HC-SR04 lists a 5 V supply and about ${formatNumber(specValue(catalog.specs.electrical?.currentDrawMax) ?? 15, 0)} mA maximum current draw (catalog verification: ${catalog.verificationStatus}).`,
            "Approving only adds the component and updates the blueprint. You must still mount the sensor, wire it, and tune the avoidance logic; adding a sensor does not by itself prove collision-free behavior.",
          ],
          tradeoffs: [
            "Adds cost and wiring complexity; the HC-SR04 needs a 5 V supply, which may require a regulator or level shifter depending on the controller.",
            "The simulated three-ray sensor is illustrative and does not reproduce the HC-SR04 beam pattern, blind spots, or latency.",
            "A sensor alone does not prevent collisions unless the control logic uses it correctly.",
          ],
          affectedSubsystems: affectedSubsystemsFor(project, {
            subsystemId: input.subsystemId,
            componentIds: existingComponents
              .filter((component) => component.category === "electronics" || component.category === "sensors")
              .map((component) => component.id),
            fallback: ["Sensors & Control", "Electronics"],
          }),
          proposedChanges: [
            {
              kind: "add-component",
              catalogComponentId: "hc-sr04",
              subsystemId: input.subsystemId ?? null,
            },
          ],
          parameterRecommendations: [],
        }),
      ];
    }
  }

  const recommendations: DesignChangeParameterRecommendation[] = [];
  if (collisions.length > 0) {
    for (const [parameterId, label, value] of [
      ["leftWheelAngularVelocity", "Left wheel angular velocity", leftSpeed],
      ["rightWheelAngularVelocity", "Right wheel angular velocity", rightSpeed],
    ] as const) {
      if (value == null) continue;
      const range = numberParamRange("rover-movement", parameterId);
      const magnitude = Math.abs(value);
      const suggestedMagnitude = clampToRange(round(magnitude * 0.75, 2), Math.max(range.min, 0), Math.abs(range.max));
      if (suggestedMagnitude < magnitude) {
        recommendations.push({
          parameterId,
          label,
          currentValue: `${formatNumber(value, 2)} rad/s`,
          suggestedValue: `${formatNumber(Math.sign(value) * suggestedMagnitude, 2)} rad/s`,
          reason:
            "A lower wheel speed gives the simplified avoidance rule more steps to turn before reaching an obstacle. The three-ray sensor is still illustrative.",
        });
      }
    }
  } else if (avoidanceCount > 0 || detectionCount > 0) {
    for (const [parameterId, label, value] of [
      ["leftWheelAngularVelocity", "Left wheel angular velocity", leftSpeed],
      ["rightWheelAngularVelocity", "Right wheel angular velocity", rightSpeed],
    ] as const) {
      if (value == null) continue;
      const range = numberParamRange("rover-movement", parameterId);
      const magnitude = Math.abs(value);
      const suggestedMagnitude = clampToRange(round(magnitude * 1.2, 2), Math.max(range.min, 0), Math.abs(range.max));
      if (suggestedMagnitude > magnitude) {
        recommendations.push({
          parameterId,
          label,
          currentValue: `${formatNumber(value, 2)} rad/s`,
          suggestedValue: `${formatNumber(Math.sign(value) * suggestedMagnitude, 2)} rad/s`,
          reason:
            "The rover avoided obstacles without a collision in this run, so a slightly higher wheel speed may reduce travel time. Higher speed can also cause collisions; re-run the simulation to check.",
        });
      }
    }
  }

  if (recommendations.length === 0) return [];
  return [
    makeProposal(input, "rover-movement", "speed-avoidance", {
      title: collisions.length > 0 ? "Slow the rover to give avoidance more time" : "Test a faster wheel speed after a clean run",
      summary: collisions.length > 0
        ? `${collisionSummary} Lower wheel angular velocities can give the differential-drive avoidance logic more time to turn.`
        : `${collisionSummary} The model recorded ${detectionCount} sensor detection${detectionCount === 1 ? "" : "s"} and ${avoidanceCount} avoidance maneuver${avoidanceCount === 1 ? "" : "s"}. A higher wheel speed is worth testing.`,
      reasoning: [
        collisionSummary,
        distance != null ? `Distance traveled in the simulated run: ${formatNumber(distance, 2)} m.` : "Distance traveled is reported in the run outputs.",
        avoidanceDistance != null
          ? `Current avoidance distance setting: ${formatNumber(avoidanceDistance, 2)} m.`
          : "Avoidance distance is unchanged.",
        "These are model parameter suggestions only. They do not modify the project and do not guarantee physical behavior.",
      ],
      tradeoffs: [
        "Slower speed increases travel time; faster speed reduces reaction time to obstacles.",
        "Arena obstacles and the three-ray sensor model are simplified; real rooms, floors, and sensor noise differ.",
      ],
      affectedSubsystems: affectedSubsystemsFor(project, {
        subsystemId: input.subsystemId,
        fallback: ["Mechanical", "Sensors & Control"],
      }),
      proposedChanges: [],
      parameterRecommendations: recommendations,
    }),
  ];
}

function batteryProposals(input: BuildDesignChangesInput): DesignChangeProposal[] {
  const { project, result } = input;
  const battery =
    findProjectBatteryComponent(project, input.subsystemId ?? null) ??
    findProjectBatteryComponent(project, null);
  const runtime = getOutputValue(result, "estimatedRuntimeHours");
  const averageCurrent = getOutputValue(result, "averageBatteryCurrentMa");
  const dischargeOverload = result.warnings.some((warning) =>
    /exceeds the configured continuous discharge limit/i.test(warning),
  );
  const runtimeSentence =
    runtime != null
      ? `The battery model estimated ${formatNumber(runtime, 2)} h runtime at ${averageCurrent != null ? formatNumber(averageCurrent, 1) : "n/a"} mA average battery current using the stated illustrative capacity and efficiency assumptions.`
      : "The battery model could not estimate runtime from the current inputs.";
  const proposals: DesignChangeProposal[] = [];

  const lipo = getCatalogComponent("lipo-3v7-2000mah");
  const hasAnyBatteryInProject = Boolean(findProjectBatteryComponent(project, null));

  if (!hasAnyBatteryInProject && lipo) {
    proposals.push(
      makeProposal(input, "battery-life", "add-battery", {
        title: "Add a 3.7 V 2000 mAh LiPo battery to the project",
        summary: `${runtimeSentence} The project has no battery component, so adding the catalog LiPo battery gives the design a defined power source.`,
        reasoning: [
          runtimeSentence,
          "No battery component was found in the project.",
          `The catalog lists ${formatNumber(specValue(lipo.specs.power?.capacityMah) ?? 2000, 0)} mAh and ${formatNumber(specValue(lipo.specs.power?.nominalVoltage) ?? 3.7, 1)} V nominal (catalog verification: ${lipo.verificationStatus}).`,
          "Approving adds the component and re-runs compatibility, feasibility, and blueprint checks. Check connector and voltage compatibility with your other components.",
        ],
        tradeoffs: [
          `Adds cost (${costText(lipo)}) and needs a compatible charger and connector.`,
          "The single-cell LiPo supplies 3.7 V nominal; motors or sensors that need 5 V may require a boost regulator.",
          "The battery's listed continuous discharge current must cover motor stall and startup peaks, which the average-current model does not predict.",
        ],
        affectedSubsystems: affectedSubsystemsFor(project, {
          subsystemId: input.subsystemId,
          fallback: ["Power"],
        }),
        proposedChanges: [
          {
            kind: "add-component",
            catalogComponentId: lipo.id,
            subsystemId: input.subsystemId ?? null,
          },
        ],
        parameterRecommendations: [],
      }),
    );
  } else if (
    battery &&
    lipo &&
    battery.catalog?.category !== "battery" &&
    battery.component.catalogComponentId !== lipo.id &&
    (battery.catalog == null || battery.catalog.category !== "battery")
  ) {
    const batteryName = battery.component.name;
    proposals.push(
      makeProposal(input, "battery-life", "link-lipo-battery", {
        title: `Link ${batteryName} to the 3.7 V 2000 mAh LiPo battery`,
        summary: `${runtimeSentence} The battery component "${batteryName}" is not linked to a catalog battery record, so capacity and voltage are not verified. Linking it to the catalog LiPo supplies verified specifications.`,
        reasoning: [
          runtimeSentence,
          `"${batteryName}" has no linked battery catalog record.`,
          `The catalog lists ${formatNumber(specValue(lipo.specs.power?.capacityMah) ?? 2000, 0)} mAh and ${formatNumber(specValue(lipo.specs.power?.nominalVoltage) ?? 3.7, 1)} V nominal, with a continuous discharge rating (catalog verification: ${lipo.verificationStatus}).`,
        ],
        tradeoffs: [
          "Only link this record if it matches the battery you actually plan to use; do not present an illustrative or different cell as verified.",
          `Reference price: ${costText(lipo)}.`,
        ],
        affectedSubsystems: affectedSubsystemsFor(project, {
          subsystemId: input.subsystemId,
          componentIds: [battery.component.id],
          fallback: ["Power"],
        }),
        proposedChanges: [
          {
            kind: "replace-component",
            componentId: battery.component.id,
            catalogComponentId: lipo.id,
          },
        ],
        parameterRecommendations: [],
      }),
    );
  } else if (
    battery &&
    battery.catalog?.category === "battery" &&
    battery.catalog.id !== lipo?.id &&
    lipo
  ) {
    proposals.push(
      makeProposal(input, "battery-life", "replace-lipo-battery", {
        title: `Replace ${battery.catalog.name} with the 3.7 V 2000 mAh LiPo battery`,
        summary: `${runtimeSentence} ${battery.catalog.name} is linked, but the catalog's LiPo battery offers a different capacity and voltage. Check which battery matches your design.`,
        reasoning: [
          runtimeSentence,
          `Current battery: ${battery.catalog.name} (catalog verification: ${battery.catalog.verificationStatus}).`,
        ],
        tradeoffs: [
          "Changing the battery changes voltage compatibility and may require a different regulator or charger.",
          `Reference price: ${costText(lipo)}.`,
        ],
        affectedSubsystems: affectedSubsystemsFor(project, {
          subsystemId: input.subsystemId,
          componentIds: [battery.component.id],
          fallback: ["Power"],
        }),
        proposedChanges: [
          {
            kind: "replace-component",
            componentId: battery.component.id,
            catalogComponentId: lipo.id,
          },
        ],
        parameterRecommendations: [],
      }),
    );
  }

  const recommendations: DesignChangeParameterRecommendation[] = [];
  const continuous = paramNumber(result, "continuousLoadCurrentMa");
  const intermittent = paramNumber(result, "intermittentLoadCurrentMa");
  const duty = paramNumber(result, "intermittentDutyPercent");
  if (dischargeOverload || (runtime != null && runtime < 1)) {
    if (intermittent != null && intermittent > 0 && duty != null && duty > 0) {
      const range = numberParamRange("battery-life", "intermittentDutyPercent");
      recommendations.push({
        parameterId: "intermittentDutyPercent",
        label: "Intermittent duty cycle",
        currentValue: `${formatNumber(duty, 0)}%`,
        suggestedValue: `${formatNumber(clampToRange(duty - 10, range.min, range.max), 0)}%`,
        reason:
          "Reducing the duty cycle lowers the averaged load current, which reduces battery current and extends estimated runtime. It does not change peak current during a burst.",
      });
    }
    if (continuous != null && continuous > 0) {
      const range = numberParamRange("battery-life", "continuousLoadCurrentMa");
      const suggested = clampToRange(round(continuous * 0.8, 1), range.min, range.max);
      if (suggested < continuous) {
        recommendations.push({
          parameterId: "continuousLoadCurrentMa",
          label: "Continuous load current",
          currentValue: `${formatNumber(continuous, 1)} mA`,
          suggestedValue: `${formatNumber(suggested, 1)} mA`,
          reason:
            "A lower continuous load current reduces average battery current and extends runtime. Explore which component can be powered down or replaced with a lower-current part.",
        });
      }
    }
  }
  if (recommendations.length > 0) {
    proposals.push(
      makeProposal(input, "battery-life", "reduce-load", {
        title: runtime != null && runtime < 1 ? "Reduce load current to extend battery life" : "Reduce load to stay within the discharge rating",
        summary: `${runtimeSentence}${dischargeOverload ? " The average battery current also exceeds the configured continuous discharge rating." : ""}`,
        reasoning: [
          runtimeSentence,
          ...(dischargeOverload
            ? ["The average battery current also exceeds the configured continuous discharge rating."]
            : []),
          "Runtime and current are linear estimates based on constant average loads; real batteries and regulators behave less ideally.",
        ],
        tradeoffs: [
          "Powering down loads or lowering duty cycle may reduce capability or responsiveness.",
          "Peak motor currents still matter for battery and regulator selection even if the average current is low.",
        ],
        affectedSubsystems: affectedSubsystemsFor(project, {
          subsystemId: input.subsystemId,
          componentIds: [battery?.component.id ?? null],
          fallback: ["Power"],
        }),
        proposedChanges: [],
        parameterRecommendations: recommendations,
      }),
    );
  }
  return proposals;
}

function projectileProposals(input: BuildDesignChangesInput): DesignChangeProposal[] {
  const { project, result } = input;
  const recommendations: DesignChangeParameterRecommendation[] = [];
  const dragModel = result.parameters.dragModel;
  const angle = paramNumber(result, "launchAngleDeg");
  const height = paramNumber(result, "initialHeightM");
  if (dragModel === "none") {
    recommendations.push({
      parameterId: "dragModel",
      label: "Drag model",
      currentValue: "None (analytical)",
      suggestedValue: "Quadratic drag (numerical)",
      reason:
        "Real projectiles experience air drag. Turning on quadratic drag compares the analytical no-drag trajectory with a numerical drag model; choose k to match the object's mass, area, and drag coefficient.",
    });
  }
  if (dragModel === "none" && angle != null && angle !== 45 && (height == null || height === 0)) {
    recommendations.push({
      parameterId: "launchAngleDeg",
      label: "Launch angle",
      currentValue: `${formatNumber(angle, 1)}°`,
      suggestedValue: "45°",
      reason:
        "For a fixed launch speed from ground level with no drag, 45° is the analytical angle that maximizes horizontal range.",
    });
  }
  if (recommendations.length === 0) return [];
  const range = getOutputValue(result, "rangeM");
  return [
    makeProposal(input, "projectile", "trajectory-model", {
      title: dragModel === "none" ? "Compare the no-drag trajectory with a drag model" : "Explore another launch angle",
      summary: `The ${result.modelLabel.toLowerCase()} predicts a horizontal range of ${range != null ? formatNumber(range, 2) : "n/a"} m. Try the suggested model settings to see how assumptions change the result.`,
      reasoning: [
        "These are simulation parameter suggestions only. They do not modify the project and do not represent real launch planning.",
        "Projectile motion in FORGE is a teaching model; it is not a high-fidelity flight simulation and must not be used for safety-critical predictions.",
      ],
      tradeoffs: [
        "Adding drag always reduces range and changes the optimal launch angle; the drag coefficient k is an illustrative assumption unless you calculate it.",
        "Real trajectories include wind, lift, spin, and changing air density that this model does not represent.",
      ],
      affectedSubsystems: affectedSubsystemsFor(project, {
        subsystemId: input.subsystemId,
        fallback: ["Projectile study"],
      }),
      proposedChanges: [],
      parameterRecommendations: recommendations,
    }),
  ];
}

/**
 * Deterministically compare the actual simulation result with the project's
 * components and catalog to propose next steps. Nothing is modified: every
 * project change must be previewed and approved separately.
 */
export function buildDesignChangeProposals(
  input: BuildDesignChangesInput,
): DesignChangeProposal[] {
  if (!input.project.blueprint) return [];
  switch (input.simulationId) {
    case "dc-motor":
      return motorProposals(input);
    case "dc-circuit":
      return circuitProposals(input);
    case "rover-movement":
      return roverProposals(input);
    case "battery-life":
      return batteryProposals(input);
    case "projectile":
      return projectileProposals(input);
    default:
      return [];
  }
}
