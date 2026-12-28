import type { CompatibilityStatus, RelevantSpecValue } from "@/types/compatibility";
import type { ResolvedComponent, VerificationOrUnknown } from "./context";
import {
  componentEvidence,
  finalizeResult,
  fitVoltage,
  formatCurrentMa,
  formatVoltageRange,
  missingSpecRef,
  specRef,
  toMilliamps,
  worstEvidence,
} from "./context";
import { specVerification } from "./rules-supply";
import type { EngineState, PowerProvider } from "./state";
import { formatSpecNumber, specBounds } from "@/lib/catalog/format";

function motorSupplyFitRank(provider: PowerProvider, motorNominal: number | null): number {
  if (motorNominal == null || provider.min == null || provider.max == null) return 1;
  if (
    provider.min >= motorNominal * 0.9 - 0.01 &&
    provider.max <= motorNominal * 1.1 + 0.01
  ) {
    return 0;
  }
  if (
    provider.min >= motorNominal * 0.75 - 0.01 &&
    provider.max <= motorNominal * 1.15 + 0.01
  ) {
    return 1;
  }
  return 2;
}

function motorNominalFor(motor: ResolvedComponent): number | null {
  return specBounds(motor.catalog?.specs.power?.nominalVoltage).nominal ?? null;
}

function assignMotorsToDrivers(
  drivers: ResolvedComponent[],
  motors: ResolvedComponent[],
): Map<string, ResolvedComponent[]> {
  const map = new Map<string, ResolvedComponent[]>();
  for (const driver of drivers) map.set(driver.project.id, []);
  if (drivers.length === 0) return map;
  let unitIndex = 0;
  for (const motor of motors) {
    for (let unit = 0; unit < motor.quantity; unit += 1) {
      const driver = drivers[unitIndex % drivers.length];
      const list = map.get(driver.project.id) ?? [];
      list.push({ ...motor, quantity: 1 });
      map.set(driver.project.id, list);
      unitIndex += 1;
    }
  }
  return map;
}

export function evaluateMotorDriveRules(state: EngineState): void {
  const drivers = state.resolved.filter(
    (component) => component.role === "motor-driver" && component.catalog,
  );
  const motors = state.resolved.filter(
    (component) => component.role === "motor" && component.catalog,
  );
  const motorSupplyProviderByDriver = new Map<string, PowerProvider>();

  for (const motor of motors) {
    const hasDriver = drivers.length > 0;
    if (!hasDriver) {
      state.addMissingRelationship({
        componentId: motor.project.id,
        componentName: motor.project.name,
        expectedRole: "Motor driver",
        description: `${motor.project.name} needs a motor driver between it and the power supply. A microcontroller pin cannot drive a motor directly.`,
      });
    }
  }

  /* -------------------- Motor driver VM (motor power) ---------------------- */
  for (const driver of drivers) {
    const electrical = driver.catalog?.specs.electrical;
    const vmSpec = electrical?.motorSupplyVoltage;
    const resultId = `el-driver-vm-${driver.project.id}`;

    if (!vmSpec) {
      state.addResult(
        finalizeResult({
          id: resultId,
          dimension: "electrical",
          ruleId: "electrical.driver-motor-supply",
          title: `Motor supply for ${driver.project.name}`,
          rawStatus: "unknown",
          summary: `The catalog record for ${driver.project.name} does not specify a motor supply voltage (VM) range.`,
          explanation:
            "A motor driver has separate logic and motor supplies. Without the VM range, FORGE cannot check whether the battery or supply is safe for the driver.",
          nextSteps: ["Verify the driver's motor supply (VM) range from its datasheet."],
          components: [driver],
          relevantSpecs: [missingSpecRef(driver.project.name, "Motor supply voltage (VM)")],
          evidenceStatus: "unknown",
        }),
      );
      continue;
    }

    const candidates = state.providers.filter(
      (provider) =>
        provider.component.project.id !== driver.project.id &&
        provider.kind !== "regulated-output",
    );
    if (candidates.length === 0) {
      state.addResult(
        finalizeResult({
          id: resultId,
          dimension: "electrical",
          ruleId: "electrical.driver-motor-supply",
          title: `Motor supply for ${driver.project.name}`,
          rawStatus: "unknown",
          summary: `${driver.project.name} accepts ${formatSpecNumber(vmSpec)} on VM, but the project has no battery, power supply, or regulator for motor power.`,
          explanation:
            "Motor power is separate from logic power. With no motor power source selected, the VM supply cannot be checked.",
          nextSteps: ["Add a battery or power supply whose voltage stays inside the driver's VM range."],
          components: [driver],
          relevantSpecs: [
            specRef(driver.project.name, "Motor supply voltage (VM)", formatSpecNumber(vmSpec), specVerification(driver, vmSpec)),
          ],
          evidenceStatus: componentEvidence(driver),
        }),
      );
      continue;
    }

    const motorNominal = motors.length > 0 ? motorNominalFor(motors[0]) : null;
    const ranked = candidates
      .map((provider) => {
        const fit = fitVoltage(provider.min, provider.max, provider.nominal, vmSpec);
        const fitRank = fit.fit === "compatible" ? 0 : fit.fit === "conditional" ? 1 : 2;
        const rank = fitRank * 6 + motorSupplyFitRank(provider, motorNominal) * 2 + (provider.kind === "source" ? 0 : 1);
        return { provider, fit, rank };
      })
      .sort((a, b) => a.rank - b.rank || a.provider.key.localeCompare(b.provider.key));

    const best = ranked[0];
    const status: CompatibilityStatus =
      best.fit.fit === "compatible"
        ? "compatible"
        : best.fit.fit === "conditional"
          ? "compatible-with-conditions"
          : best.fit.fit === "unknown"
            ? "unknown"
            : "incompatible";
    const providerRange = formatVoltageRange(best.provider.min, best.provider.max);

    const result = finalizeResult({
      id: resultId,
      dimension: "electrical",
      ruleId: "electrical.driver-motor-supply",
      title: `Motor supply for ${driver.project.name}`,
      rawStatus: status,
      summary:
        status === "compatible"
          ? `${best.provider.label} supplies ${providerRange}, within the driver VM range of ${formatSpecNumber(vmSpec)}.`
          : status === "compatible-with-conditions"
            ? `${best.provider.label} supplies ${providerRange}; its nominal voltage fits ${formatSpecNumber(vmSpec)} but the range can swing outside it.`
            : status === "unknown"
              ? `${best.provider.label}'s output voltage is not specified, so the driver VM supply cannot be checked.`
              : `${best.provider.label} supplies ${providerRange}, outside the driver VM range of ${formatSpecNumber(vmSpec)}.`,
      explanation:
        status === "incompatible"
          ? "Applying a motor supply outside VM can damage the driver or stop it from switching. VM is separate from the logic supply VCC."
          : status === "unknown"
            ? "The motor supply voltage is not known from the catalog. Missing voltage data is treated as unknown, not compatible or incompatible."
            : "Motor power flows from the supply through the driver's H-bridge to the motors. Check VM and VCC separately and share a common ground.",
      nextSteps:
        status === "compatible"
          ? ["Connect VM to the motor supply and VCC to the logic supply; share ground."]
          : status === "compatible-with-conditions"
            ? [`Use a motor supply that always stays within ${formatSpecNumber(vmSpec)}.`]
            : status === "unknown"
              ? ["Find the motor supply's voltage range in its datasheet or measure it before connecting the driver."]
              : [
                  `Use a motor supply within ${formatSpecNumber(vmSpec)}.`,
                  "Do not connect a higher-voltage battery to VM.",
                ],
      components: [driver, best.provider.component],
      relevantSpecs: [
        specRef(driver.project.name, "Motor supply voltage (VM)", formatSpecNumber(vmSpec), specVerification(driver, vmSpec)),
        specRef(best.provider.component.project.name, `${best.provider.roleLabel} voltage`, best.provider.voltageText, best.provider.evidence),
      ],
      evidenceStatus: worstEvidence([
        componentEvidence(driver),
        specVerification(driver, vmSpec),
        best.provider.evidence,
      ]),
    });
    state.addResult(result);
    state.addConnection({
      fromComponentId: best.provider.component.project.id,
      toComponentId: driver.project.id,
      relationship: "powers",
      label: "motor power",
      explanation: `${best.provider.component.project.name} supplies motor power (${best.provider.voltageText}) to ${driver.project.name}.`,
      status: result.status,
      relatedResultIds: [result.id],
    });
    if (status === "compatible" || status === "compatible-with-conditions") {
      state.assignments.push({
        consumerId: driver.project.id,
        providerKey: best.provider.key,
        resultId,
        status: result.status,
        kind: "motor-supply",
      });
      motorSupplyProviderByDriver.set(driver.project.id, best.provider);
    }
  }

  /* ------------------------- Channel count per driver ---------------------- */
  for (const driver of drivers) {
    if (motors.length === 0) continue;
    const electrical = driver.catalog?.specs.electrical;
    const channelsPerBoard = electrical?.channels ?? null;
    const totalMotors = motors.reduce((sum, motor) => sum + motor.quantity, 0);
    const channelResultId = `motor-channels-${driver.project.id}`;
    const relevant = [
      electrical?.channels != null
        ? specRef(driver.project.name, "Motor channels", `${electrical.channels} per driver`, componentEvidence(driver))
        : missingSpecRef(driver.project.name, "Motor channels"),
      specRef("Motors", "Motor count", `${totalMotors}`, "verified"),
    ];

    if (channelsPerBoard == null) {
      state.addResult(
        finalizeResult({
          id: channelResultId,
          dimension: "electrical",
          ruleId: "electrical.motor-driver-channels",
          title: `Motor channels on ${driver.project.name}`,
          rawStatus: "unknown",
          summary: `The catalog record for ${driver.project.name} does not list how many motors one board can drive.`,
          explanation: "Without the channel count, FORGE cannot tell whether every motor has its own H-bridge output.",
          nextSteps: ["Verify the driver channel count from its datasheet."],
          components: [driver, ...motors],
          relevantSpecs: relevant,
          evidenceStatus: "unknown",
        }),
      );
      continue;
    }

    const availableChannels = channelsPerBoard * driver.quantity;
    const ok = totalMotors <= availableChannels;
    const result = finalizeResult({
      id: channelResultId,
      dimension: "electrical",
      ruleId: "electrical.motor-driver-channels",
      title: `Motor channels on ${driver.project.name}`,
      rawStatus: ok ? "compatible" : "incompatible",
      summary: ok
        ? `${totalMotors} motor(s) fit the ${availableChannels} driver channel(s) available.`
        : `${totalMotors} motors need ${totalMotors} channels, but the selected driver(s) provide only ${availableChannels}.`,
      explanation: ok
        ? "Each motor needs its own H-bridge channel. The selected driver boards have enough channels for the motors."
        : "A single H-bridge channel cannot independently drive two motors. Add another driver board or reduce the motor count.",
      nextSteps: ok
        ? ["Assign one motor to channel A and the other to channel B."]
        : [
            "Add another motor driver board to provide more channels, or use fewer motors.",
            "Update the motor list, then re-run the compatibility check.",
          ],
      components: [driver, ...motors],
      relevantSpecs: relevant,
      evidenceStatus: worstEvidence([
        componentEvidence(driver),
        ...motors.map((motor) => componentEvidence(motor)),
      ]),
    });
    state.addResult(result);
  }

  /* -------------------- Driver ↔ motor voltage and current ---------------- */
  for (const driver of drivers) {
    const electrical = driver.catalog?.specs.electrical;
    const vmSpec = electrical?.motorSupplyVoltage;
    const continuousMa = toMilliamps(electrical?.perChannelContinuousCurrent);
    const peakMa = toMilliamps(electrical?.perChannelPeakCurrent);

    for (const motor of motors) {
      const resultId = `el-motor-driver-${driver.project.id}-${motor.project.id}`;
      const motorNominal = motorNominalFor(motor);
      const vmBounds = specBounds(vmSpec);
      const stallMa = toMilliamps(motor.catalog?.specs.electrical?.peakCurrent);
      const motorPeakSpec = motor.catalog?.specs.electrical?.peakCurrent;
      const motorVoltageSpec = motor.catalog?.specs.power?.nominalVoltage;
      const channelResultId = `motor-channels-${driver.project.id}`;

      let rawStatus: CompatibilityStatus = "unknown";
      let summary = "Motor or driver electrical specifications are incomplete.";
      let explanation =
        "FORGE cannot confirm this driver and motor combination without the motor voltage/current and driver per-channel ratings. Unknown is not treated as compatible.";
      let nextSteps = ["Find the motor voltage and stall current and the driver per-channel ratings in their datasheets."];

      if (vmSpec && vmBounds.min != null && vmBounds.max != null && motorNominal == null) {
        summary = `The motor's rated voltage is not specified in the catalog record for ${motor.project.name}.`;
      } else if (vmSpec && vmBounds.min != null && vmBounds.max != null && motorNominal != null) {
        if (motorNominal < vmBounds.min - 0.01 || motorNominal > vmBounds.max + 0.01) {
          rawStatus = "incompatible";
          summary = `${motor.project.name} is rated ${motorNominal} V, outside ${driver.project.name}'s motor supply range of ${formatSpecNumber(vmSpec)}.`;
          explanation =
            "The driver's VM range must cover the motor's rated voltage. Outside it, the driver may not switch correctly or may be damaged.";
          nextSteps = [
            "Choose a motor driver whose VM range covers the motor's rated voltage.",
            "Or choose a motor rated within the driver's VM range.",
          ];
        } else if (stallMa == null) {
          rawStatus = "unknown";
          summary = `Motor voltage fits the driver, but ${motor.project.name}'s current draw is not specified.`;
          explanation =
            "The voltage ranges match, but without the motor's stall and operating current, FORGE cannot confirm the driver channel can supply it.";
          nextSteps = ["Find the motor's stall current in its datasheet, or measure it with a suitable supply."];
        } else if (continuousMa == null && peakMa == null) {
          rawStatus = "unknown";
          summary = `The motor's stall current is ${formatCurrentMa(stallMa)}, but the driver's per-channel current ratings are not specified.`;
          explanation = "Without per-channel continuous and peak current ratings, the driver's current capacity cannot be verified.";
          nextSteps = ["Find the driver per-channel continuous and peak current ratings in its datasheet."];
        } else if (peakMa != null && stallMa > peakMa + 0.1) {
          rawStatus = "incompatible";
          summary = `${motor.project.name}'s stall current (${formatCurrentMa(stallMa)}) exceeds the driver's peak rating of ${formatCurrentMa(peakMa)} per channel.`;
          explanation =
            "A stalled or heavily loaded motor can draw its stall current. Exceeding the driver's peak rating can trigger protection, overheat the driver, or damage it.";
          nextSteps = [
            "Use a motor driver with a higher per-channel peak current rating.",
            "Or use a motor with lower stall current / add current limiting.",
          ];
        } else if (continuousMa != null && stallMa > continuousMa + 0.1) {
          if (peakMa != null && stallMa <= peakMa + 0.1) {
            rawStatus = "compatible-with-conditions";
            summary = `${motor.project.name}'s stall current (${formatCurrentMa(stallMa)}) exceeds the driver's continuous rating (${formatCurrentMa(continuousMa)}) but is within its peak rating (${formatCurrentMa(peakMa)}).`;
            explanation =
              "The combination works as long as the motor does not stall or run at high load for long. Continuous current above the rating heats the driver; avoid stalls and give the driver airflow or a heatsink.";
            nextSteps = [
              "Avoid stalling or continuously loading the motor at its limit.",
              "Add current limiting or a larger driver if the motor will run near stall.",
              "Check driver temperature during testing.",
            ];
          } else {
            rawStatus = "unknown";
            summary = `${motor.project.name}'s stall current (${formatCurrentMa(stallMa)}) exceeds the driver's continuous rating (${formatCurrentMa(continuousMa)}), and a peak rating is not specified.`;
            explanation =
              "The continuous rating alone is not enough to judge short stall events, and the datasheet peak rating is missing. Unknown is not treated as compatible.";
            nextSteps = ["Find the driver's peak per-channel current rating, or measure the motor's actual running current under load."];
          }
        } else {
          rawStatus = "compatible";
          summary = `${motor.project.name}'s stall current (${formatCurrentMa(stallMa)}) stays within ${driver.project.name}'s per-channel continuous rating (${formatCurrentMa(continuousMa)}).`;
          explanation =
            "The motor voltage is inside the driver VM range and the motor's stall current does not exceed the driver's continuous per-channel current rating.";
          nextSteps = ["Connect one motor per channel and test at low supply current first."];
        }
      }

      const evidence = worstEvidence(
        [
          componentEvidence(driver),
          componentEvidence(motor),
          vmSpec?.verification,
          motorVoltageSpec?.verification,
          motorPeakSpec?.verification,
          electrical?.perChannelContinuousCurrent?.verification,
          electrical?.perChannelPeakCurrent?.verification,
        ].filter(Boolean) as VerificationOrUnknown[],
      );
      const result = finalizeResult({
        id: resultId,
        dimension: "electrical",
        ruleId: "electrical.motor-driver",
        title: `Motor driver ↔ motor: ${driver.project.name} / ${motor.project.name}`,
        rawStatus,
        summary,
        explanation,
        nextSteps,
        components: [driver, motor],
        relevantSpecs: [
          vmSpec
            ? specRef(driver.project.name, "Motor supply voltage (VM)", formatSpecNumber(vmSpec), specVerification(driver, vmSpec))
            : missingSpecRef(driver.project.name, "Motor supply voltage (VM)"),
          motorVoltageSpec
            ? specRef(motor.project.name, "Rated motor voltage", formatSpecNumber(motorVoltageSpec), specVerification(motor, motorVoltageSpec))
            : missingSpecRef(motor.project.name, "Rated motor voltage"),
          electrical?.perChannelContinuousCurrent
            ? specRef(driver.project.name, "Per-channel continuous current", formatSpecNumber(electrical.perChannelContinuousCurrent), specVerification(driver, electrical.perChannelContinuousCurrent))
            : missingSpecRef(driver.project.name, "Per-channel continuous current"),
          electrical?.perChannelPeakCurrent
            ? specRef(driver.project.name, "Per-channel peak current", formatSpecNumber(electrical.perChannelPeakCurrent), specVerification(driver, electrical.perChannelPeakCurrent))
            : missingSpecRef(driver.project.name, "Per-channel peak current"),
          motorPeakSpec
            ? specRef(motor.project.name, "Stall current", formatSpecNumber(motorPeakSpec), specVerification(motor, motorPeakSpec))
            : missingSpecRef(motor.project.name, "Stall current"),
        ],
        evidenceStatus: evidence,
      });
      state.addResult(result);
      state.addConnection({
        fromComponentId: driver.project.id,
        toComponentId: motor.project.id,
        relationship: "drives",
        label: "drives",
        explanation: `${driver.project.name} drives ${motor.project.name} (${rawStatus === "incompatible" ? "incompatible electrically" : rawStatus.replace(/-/g, " ")}).`,
        status: result.status,
        relatedResultIds: [result.id, channelResultId],
      });
    }
  }

  /* ------------------------- Motor supply voltage -------------------------- */
  for (const motor of motors) {
    const motorVoltageSpec = motor.catalog?.specs.power?.nominalVoltage;
    const nominal = specBounds(motorVoltageSpec).nominal;
    const resultId = `el-motor-supply-${motor.project.id}`;
    const linkedDriver = drivers.find((driver) => {
      const provider = motorSupplyProviderByDriver.get(driver.project.id);
      return provider != null;
    });

    let provider: PowerProvider | null = linkedDriver
      ? (motorSupplyProviderByDriver.get(linkedDriver.project.id) ?? null)
      : null;

    if (!provider) {
      const candidates = state.providers.filter(
        (item) => item.kind !== "regulated-output" && item.component.project.id !== motor.project.id,
      );
      candidates.sort((a, b) => {
        const rankA = a.min != null && a.max != null && nominal != null ? (motorSupplyFitRank(a, nominal)) : 2;
        const rankB = b.min != null && b.max != null && nominal != null ? (motorSupplyFitRank(b, nominal)) : 2;
        return rankA - rankB || a.key.localeCompare(b.key);
      });
      provider = candidates[0] ?? null;
    }

    if (!motorVoltageSpec || nominal == null) {
      state.addResult(
        finalizeResult({
          id: resultId,
          dimension: "electrical",
          ruleId: "electrical.motor-supply",
          title: `Motor supply voltage for ${motor.project.name}`,
          rawStatus: "unknown",
          summary: `The rated voltage of ${motor.project.name} is not specified in the catalog record.`,
          explanation:
            "Without the motor's rated voltage, FORGE cannot check whether the available supply will drive it properly.",
          nextSteps: ["Find the motor's rated voltage in its datasheet and select a verified catalog part."],
          components: [motor],
          relevantSpecs: [missingSpecRef(motor.project.name, "Rated motor voltage")],
          evidenceStatus: "unknown",
        }),
      );
      continue;
    }

    if (!provider || provider.min == null || provider.max == null) {
      state.addResult(
        finalizeResult({
          id: resultId,
          dimension: "electrical",
          ruleId: "electrical.motor-supply",
          title: `Motor supply voltage for ${motor.project.name}`,
          rawStatus: "unknown",
          summary: `${motor.project.name} is rated ${nominal} V, but no power source with a known voltage is available for the motor.`,
          explanation:
            "The motor needs a supply close to its rated voltage. With no usable motor power source selected, the supply voltage is unknown.",
          nextSteps: ["Add a battery or power supply near the motor's rated voltage and check the motor driver VM range."],
          components: [motor],
          relevantSpecs: [
            specRef(motor.project.name, "Rated motor voltage", formatSpecNumber(motorVoltageSpec), specVerification(motor, motorVoltageSpec)),
            missingSpecRef("Power source", "Motor supply voltage"),
          ],
          evidenceStatus: componentEvidence(motor),
        }),
      );
      continue;
    }

    const rangeText = formatVoltageRange(provider.min, provider.max);
    const viaText = linkedDriver
      ? `through ${linkedDriver.project.name}`
      : "from the available power source";
    let rawStatus: CompatibilityStatus;
    let summary: string;
    let explanation: string;
    let nextSteps: string[];

    if (provider.min >= nominal * 0.9 - 0.01 && provider.max <= nominal * 1.1 + 0.01) {
      rawStatus = "compatible";
      summary = `${provider.label} supplies ${rangeText} ${viaText}, close to the motor's rated ${nominal} V.`;
      explanation = "The supply stays within about ±10% of the motor's rated voltage, so the motor should run near its rated speed and torque.";
      nextSteps = ["Check that the motor driver VM range also accepts this supply, then test at low load."];
    } else if (
      provider.min >= nominal * 0.75 - 0.01 &&
      provider.max <= nominal * 1.15 + 0.01
    ) {
      rawStatus = "compatible-with-conditions";
      if (provider.nominal != null && provider.nominal < nominal * 0.9) {
        summary = `${provider.label} supplies ${rangeText} ${viaText}, below the motor's rated ${nominal} V.`;
        explanation = "The motor will run slower and with less torque than its ratings. This is safe for most brushed DC motors if it still starts under load, but performance is reduced.";
        nextSteps = ["Check that the motor starts reliably under load at the lower voltage.", "Use a supply closer to the rated voltage if full speed or torque is needed."];
      } else {
        summary = `${provider.label} supplies ${rangeText} ${viaText}, above the motor's rated ${nominal} V.`;
        explanation = "The supply is modestly above the rated voltage. Speed increases, but so does heating and brush wear. Verify the motor's maximum voltage.";
        nextSteps = ["Verify the motor's maximum allowed voltage before running it above the rating.", "Monitor motor temperature during testing."];
      }
    } else if (provider.max < nominal * 0.75) {
      rawStatus = "incompatible";
      summary = `${motor.project.name} is rated ${nominal} V, but ${provider.label} supplies only ${rangeText} ${viaText}.`;
      explanation =
        "The available supply cannot provide the motor's rated voltage. The motor will not reach its rated speed or torque and may not start under load. This is a power-system mismatch, not a wiring fault.";
      nextSteps = [
        `Use a power source or regulator close to ${nominal} V (within about ±10%).`,
        "Or select a motor rated for the available supply voltage.",
        "If the motor driver's VM range accepts it, check the driver current rating with the new supply.",
      ];
    } else {
      rawStatus = "incompatible";
      summary = `${motor.project.name} is rated ${nominal} V, but ${provider.label} supplies ${rangeText} ${viaText}, more than 15% above the rating.`;
      explanation =
        "Over-voltage increases motor current, heating, and brush wear, and can overheat or damage the motor. Do not run this motor directly from this supply.";
      nextSteps = [
        `Use a supply or regulator close to ${nominal} V.`,
        "Or choose a motor rated for the available supply voltage.",
      ];
    }

    const result = finalizeResult({
      id: resultId,
      dimension: "electrical",
      ruleId: "electrical.motor-supply",
      title: `Motor supply voltage for ${motor.project.name}`,
      rawStatus,
      summary,
      explanation,
      nextSteps,
      components: [motor, provider.component],
      relevantSpecs: [
        specRef(motor.project.name, "Rated motor voltage", formatSpecNumber(motorVoltageSpec), specVerification(motor, motorVoltageSpec)),
        specRef(provider.component.project.name, `${provider.roleLabel} voltage`, provider.voltageText, provider.evidence),
      ],
      evidenceStatus: worstEvidence([
        componentEvidence(motor),
        specVerification(motor, motorVoltageSpec),
        provider.evidence,
      ]),
    });
    state.addResult(result);
  }

  /* ------------------------------- Capacity -------------------------------- */
  evaluatePowerCapacity(state, drivers, motors);
}

interface LoadItem {
  key: string;
  components: ResolvedComponent[];
  continuousMa: number | null;
  continuousApprox: boolean;
  peakMa: number | null;
  unknownReason: string | null;
  label: string;
  specs: RelevantSpecValue[];
  evidence: VerificationOrUnknown;
  via: string | null;
}

function consumerLoadItem(
  consumer: ResolvedComponent,
  via: string | null = null,
): LoadItem {
  const electrical = consumer.catalog?.specs.electrical;
  const specs = electrical ?? {};
  const typical = toMilliamps(specs.currentDrawTypical);
  const max = toMilliamps(specs.currentDrawMax);
  const peak = toMilliamps(specs.peakCurrent);
  const qty = consumer.quantity;

  let continuousMa: number | null = null;
  let continuousApprox = false;
  let unknownReason: string | null = null;
  if (max != null) {
    continuousMa = max * qty;
  } else if (typical != null) {
    continuousMa = typical * qty;
    continuousApprox = true;
  } else {
    unknownReason = "Neither a maximum nor a typical current draw is specified.";
  }
  const peakMa = (peak ?? max ?? typical) != null ? (peak ?? max ?? typical)! * qty : null;

  const specList: RelevantSpecValue[] = [];
  if (specs.currentDrawMax) {
    specList.push(specRef(consumer.project.name, "Maximum current draw", formatSpecNumber(specs.currentDrawMax), specVerification(consumer, specs.currentDrawMax)));
  } else if (specs.currentDrawTypical) {
    specList.push(specRef(consumer.project.name, "Typical current draw", formatSpecNumber(specs.currentDrawTypical), specVerification(consumer, specs.currentDrawTypical)));
  } else {
    specList.push(missingSpecRef(consumer.project.name, "Current draw"));
  }
  if (specs.peakCurrent) {
    specList.push(specRef(consumer.project.name, "Peak current", formatSpecNumber(specs.peakCurrent), specVerification(consumer, specs.peakCurrent)));
  }

  return {
    key: `consumer:${consumer.project.id}${via ? `:${via}` : ""}`,
    components: [consumer],
    continuousMa,
    continuousApprox,
    peakMa,
    unknownReason,
    label: `${consumer.project.name}${consumer.quantity > 1 ? ` ×${consumer.quantity}` : ""}`,
    specs: specList,
    evidence: worstEvidence([
      componentEvidence(consumer),
      specs.currentDrawMax?.verification,
      specs.currentDrawTypical?.verification,
      specs.peakCurrent?.verification,
    ].filter(Boolean) as VerificationOrUnknown[]),
    via,
  };
}

function chargerLoadItem(charger: ResolvedComponent): LoadItem {
  const power = charger.catalog?.specs.power;
  const current = toMilliamps(power?.chargeCurrentMax);
  return {
    key: `charger:${charger.project.id}`,
    components: [charger],
    continuousMa: current,
    continuousApprox: false,
    peakMa: current,
    unknownReason: current == null ? "The charger's maximum input current is not specified." : null,
    label: `${charger.project.name} (charger, max charge current)`,
    specs: [
      power?.chargeCurrentMax
        ? specRef(charger.project.name, "Maximum charge current", formatSpecNumber(power.chargeCurrentMax), specVerification(charger, power.chargeCurrentMax))
        : missingSpecRef(charger.project.name, "Maximum charge current"),
    ],
    evidence: worstEvidence([
      componentEvidence(charger),
      power?.chargeCurrentMax?.verification,
    ].filter(Boolean) as VerificationOrUnknown[]),
    via: null,
  };
}

function motorLoadItem(
  driver: ResolvedComponent,
  motors: ResolvedComponent[],
): LoadItem {
  const driverElectrical = driver.catalog?.specs.electrical;
  if (motors.length === 0) {
    return consumerLoadItem(driver);
  }
  let peakTotal: number | null = 0;
  let peakMissing = false;
  const specs: RelevantSpecValue[] = [];
  const statuses: VerificationOrUnknown[] = [componentEvidence(driver)];
  for (const motor of motors) {
    const peakSpec = motor.catalog?.specs.electrical?.peakCurrent;
    const peakMa = toMilliamps(peakSpec);
    if (peakMa == null) {
      peakMissing = true;
      specs.push(missingSpecRef(motor.project.name, "Stall current"));
    } else {
      peakTotal = (peakTotal ?? 0) + peakMa * motor.quantity;
      specs.push(specRef(motor.project.name, "Stall current", formatSpecNumber(peakSpec), specVerification(motor, peakSpec)));
    }
    statuses.push(componentEvidence(motor));
    if (peakSpec?.verification) statuses.push(peakSpec.verification);
  }
  const driverSpecs = driverElectrical?.currentDrawMax
    ? [specRef(driver.project.name, "Maximum current draw", formatSpecNumber(driverElectrical.currentDrawMax), specVerification(driver, driverElectrical.currentDrawMax))]
    : [];
  return {
    key: `driver-motors:${driver.project.id}`,
    components: [driver, ...motors],
    continuousMa: null,
    continuousApprox: false,
    peakMa: peakMissing ? null : peakTotal,
    unknownReason:
      "Motor operating current under load is not specified in the catalog (only no-load and stall current are known).",
    label: `${driver.project.name} motor load (${motors.length} motor${motors.length === 1 ? "" : "s"})`,
    specs: [...driverSpecs, ...specs],
    evidence: worstEvidence(statuses),
    via: null,
  };
}

function evaluatePowerCapacity(
  state: EngineState,
  drivers: ResolvedComponent[],
  motors: ResolvedComponent[],
): void {
  const loadsByProvider = new Map<string, LoadItem[]>();
  const addLoad = (providerKey: string, item: LoadItem) => {
    const list = loadsByProvider.get(providerKey) ?? [];
    list.push(item);
    loadsByProvider.set(providerKey, list);
  };

  const motorAssignments = assignMotorsToDrivers(drivers, motors);

  for (const assignment of state.assignments) {
    if (assignment.kind === "supply") {
      const consumer = state.byId.get(assignment.consumerId);
      if (!consumer) continue;
      addLoad(assignment.providerKey, consumerLoadItem(consumer));
    } else if (assignment.kind === "charger-input") {
      const charger = state.byId.get(assignment.consumerId);
      if (charger) addLoad(assignment.providerKey, chargerLoadItem(charger));
    } else if (assignment.kind === "motor-supply") {
      const driver = state.byId.get(assignment.consumerId);
      if (!driver) continue;
      const assignedMotors = motorAssignments.get(driver.project.id) ?? [];
      if (assignedMotors.length > 0) {
        addLoad(assignment.providerKey, motorLoadItem(driver, assignedMotors));
      }
    }
  }

  // Regulator output loads flow from the regulator's input supply.
  for (const regulator of state.resolved) {
    const outputProvider = state.providerByKey.get(`${regulator.project.id}:regulator`);
    if (!outputProvider) continue;
    const outputLoads = loadsByProvider.get(outputProvider.key) ?? [];
    if (outputLoads.length === 0) continue;
    const inputAssignment = state.assignments.find(
      (assignment) =>
        assignment.kind === "regulator-input" && assignment.consumerId === regulator.project.id,
    );
    if (!inputAssignment) continue;
    for (const load of outputLoads) {
      addLoad(inputAssignment.providerKey, {
        ...load,
        key: `${load.key}:via-reg:${regulator.project.id}`,
        via: `through ${regulator.project.name}`,
      });
    }
  }

  // Loads on a board's regulated output also draw from the board's own supply.
  for (const provider of state.providers) {
    if (provider.kind !== "regulated-output") continue;
    const outputLoads = loadsByProvider.get(provider.key) ?? [];
    if (outputLoads.length === 0) continue;
    const board = provider.component;
    const boardAssignment = state.assignments.find(
      (assignment) =>
        assignment.kind === "supply" && assignment.consumerId === board.project.id,
    );
    if (!boardAssignment) continue;
    for (const load of outputLoads) {
      addLoad(boardAssignment.providerKey, {
        ...load,
        key: `${load.key}:via-out:${provider.key}`,
        via: `through ${provider.label}`,
      });
    }
  }

  for (const provider of state.providers) {
    const loads = loadsByProvider.get(provider.key) ?? [];
    if (loads.length === 0) continue;

    let knownContinuous = 0;
    let knownPeak = 0;
    let unknownContinuous = 0;
    let approximateContinuous = 0;
    const unknownLabels: string[] = [];
    const allComponents: ResolvedComponent[] = [provider.component];
    const specs: RelevantSpecValue[] = [];
    const evidenceStatuses: VerificationOrUnknown[] = [provider.evidence];

    specs.push(
      provider.continuousMa != null
        ? specRef(provider.component.project.name, `${provider.roleLabel} current capacity`, formatCurrentMa(provider.continuousMa), provider.evidence)
        : missingSpecRef(provider.component.project.name, `${provider.roleLabel} current capacity`),
    );
    if (provider.peakMa != null) {
      specs.push(specRef(provider.component.project.name, `${provider.roleLabel} peak current capacity`, formatCurrentMa(provider.peakMa), provider.evidence));
    }

    for (const load of loads) {
      allComponents.push(...load.components);
      specs.push(...load.specs);
      evidenceStatuses.push(load.evidence);
      if (load.continuousMa == null) {
        unknownContinuous += 1;
        unknownLabels.push(load.label);
      } else {
        knownContinuous += load.continuousMa;
        if (load.continuousApprox) approximateContinuous += 1;
      }
      if (load.peakMa != null) {
        knownPeak += load.peakMa;
      }
    }

    const capacity = provider.continuousMa;
    const peakCapacity = provider.peakMa;
    const uniqueComponents = Array.from(
      new Map(allComponents.map((component) => [component.project.id, component])).values(),
    );
    const resultId = `power-load-${provider.component.project.id}-${provider.outputIndex != null ? `out-${provider.outputIndex}` : provider.kind}`;
    const margin = capacity != null && capacity > 0 ? knownContinuous / capacity : null;
    const capacityText = capacity != null ? formatCurrentMa(capacity) : "not specified";
    const viaNote = (load: LoadItem) => (load.via ? ` (${load.via})` : "");

    let rawStatus: CompatibilityStatus;
    let summary: string;
    let explanation: string;
    let nextSteps: string[];

    if (capacity == null) {
      rawStatus = "unknown";
      summary =
        knownContinuous > 0
          ? `${provider.label}'s continuous current capacity is not specified; known loads total ${formatCurrentMa(knownContinuous)}.`
          : `${provider.label}'s continuous current capacity and some load currents are not specified.`;
      explanation =
        "Without a rated current capacity, FORGE cannot confirm that this supply can carry the combined load. Missing battery/supply information is treated as unknown, not safe.";
      nextSteps = [
        "Find the supply's continuous current rating in its datasheet.",
        "Measure the actual current draw under normal and peak load.",
      ];
    } else if (knownContinuous > capacity + 0.001) {
      rawStatus = "incompatible";
      summary = `Known combined load (${formatCurrentMa(knownContinuous)})${unknownContinuous > 0 ? ` plus ${unknownContinuous} unknown load(s)` : ""} exceeds ${provider.label}'s ${capacityText} continuous capacity.`;
      explanation =
        "Drawing more current than the supply can deliver causes voltage drops, resets, or overheating. Unknown loads would make the overload worse.";
      nextSteps = [
        "Reduce the load, split it across separate supplies, or choose a supply with a higher continuous current rating.",
        "Check which components you can remove or power separately.",
      ];
    } else if (unknownContinuous > 0) {
      rawStatus = "unknown";
      summary = `Known loads total ${formatCurrentMa(knownContinuous)} of ${capacityText}, but ${unknownContinuous} component${unknownContinuous === 1 ? "" : "s"} have unknown current consumption.`;
      explanation = `The total could exceed the supply rating once the unknown loads are added. FORGE does not assume unknown consumption is small. Unknown loads: ${unknownLabels.join("; ")}.`;
      nextSteps = [
        `Find datasheet current draw or measure: ${unknownLabels.join("; ")}.`,
        "Re-run the compatibility check after entering or measuring the missing current values.",
      ];
    } else if (peakCapacity != null && knownPeak > peakCapacity + 0.001) {
      rawStatus = "incompatible";
      summary = `Peak demand (${formatCurrentMa(knownPeak)}) exceeds ${provider.label}'s peak capacity of ${formatCurrentMa(peakCapacity)}.`;
      explanation =
        "Motors, servos, and other loads draw extra current briefly. If the peak exceeds the supply's peak rating, the voltage can sag and reset the controller or damage the supply.";
      nextSteps = [
        "Choose a supply with a higher peak current rating, or limit inrush/starting current.",
        "Add bulk capacitance only after checking the supply can handle the initial charge.",
      ];
    } else if (knownPeak > capacity + 0.001) {
      rawStatus = "compatible-with-conditions";
      summary =
        peakCapacity != null
          ? `Peak demand (${formatCurrentMa(knownPeak)}) is within the ${formatCurrentMa(peakCapacity)} peak rating, but exceeds the ${capacityText} continuous rating.`
          : `Peak demand (${formatCurrentMa(knownPeak)}) exceeds the ${capacityText} continuous rating, and a peak rating is not specified.`;
      explanation =
        "The continuous load fits, but short peaks (such as motor start-up or stall) go above the continuous rating. Keep peaks brief and make sure the supply can tolerate them.";
      nextSteps = [
        "Avoid stalling motors or switching all loads on at once.",
        "Verify the supply's peak current capability or measure the voltage sag during peaks.",
      ];
    } else if (approximateContinuous > 0) {
      rawStatus = "compatible-with-conditions";
      summary = `Known typical loads total ${formatCurrentMa(knownContinuous)} of ${capacityText}, but ${approximateContinuous} component${approximateContinuous === 1 ? "" : "s"} only specify typical current.`;
      explanation =
        "The combined total fits using typical current values. Maximum current could be higher, so the supply is not proven safe without margin.";
      nextSteps = [
        "Find maximum current ratings for components that only list typical values, or measure the peak current.",
        "Keep headroom in the supply rating.",
      ];
    } else if (margin != null && margin > 0.8) {
      rawStatus = "compatible-with-conditions";
      summary = `Combined load (${formatCurrentMa(knownContinuous)}) uses ${Math.round(margin * 100)}% of ${provider.label}'s ${capacityText} capacity.`;
      explanation =
        "The load fits, but there is less than 20% headroom. Adding a sensor, servo movement, or start-up transient could push the supply over its rating.";
      nextSteps = [
        "Leave at least 20% current margin, or choose a supply with more capacity.",
        "Measure the current under worst-case load.",
      ];
    } else {
      rawStatus = "compatible";
      summary = `Combined load (${formatCurrentMa(knownContinuous)}) fits ${provider.label}'s ${capacityText} capacity${margin != null ? ` (${Math.round(margin * 100)}% used)` : ""}.`;
      explanation =
        "The sum of the selected components' continuous current draw stays within the supply's continuous rating, with at least 20% headroom.";
      nextSteps = ["Re-check load current after adding or replacing components."];
    }

    if (
      provider.ownerRole === "power-source" &&
      provider.component.catalog?.category === "battery" &&
      capacity != null &&
      knownContinuous > 0 &&
      unknownContinuous === 0
    ) {
      const capacityMahSpec = provider.component.catalog.specs.power?.capacityMah;
      const bounds = specBounds(capacityMahSpec);
      const mah = bounds.nominal ?? bounds.max;
      if (mah != null && mah > 0) {
        const runtimeHours = mah / knownContinuous;
        explanation += ` At the known combined load, the ${Math.round(mah)} mAh battery would last about ${Math.round(runtimeHours * 10) / 10} hours (capacity ÷ current, ignoring conversion losses and temperature).`;
      }
    }

    const viaTexts = Array.from(new Set(loads.map(viaNote).filter((text) => text.length > 0)));
    if (viaTexts.length > 0) {
      explanation += ` Loads marked ${viaTexts.join(", ")} draw power through that intermediate component.`;
    }

    const result = finalizeResult({
      id: resultId,
      dimension: "power",
      ruleId: "power.supply-capacity",
      title: `Combined load on ${provider.label}`,
      rawStatus,
      summary,
      explanation,
      nextSteps,
      components: uniqueComponents,
      relevantSpecs: specs.slice(0, 10),
      evidenceStatus: worstEvidence(evidenceStatuses),
    });
    state.addResult(result);
  }
}
