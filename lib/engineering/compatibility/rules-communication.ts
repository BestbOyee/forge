import type { CommunicationProtocol } from "@/types/catalog";
import type { CompatibilityStatus, RelevantSpecValue } from "@/types/compatibility";
import type { ResolvedComponent, VerificationOrUnknown } from "./context";
import {
  WIRED_PROTOCOLS,
  componentEvidence,
  finalizeResult,
  missingSpecRef,
  specRef,
  worstEvidence,
} from "./context";
import { specVerification } from "./rules-supply";
import type { EngineState } from "./state";
import { formatSpecNumber, specBounds } from "@/lib/catalog/format";

const PERIPHERAL_ROLES = new Set(["sensor", "communication", "motor-driver", "servo"]);
const PROTOCOL_PREFERENCE: CommunicationProtocol[] = ["I2C", "SPI", "UART", "PWM", "Digital", "Analog"];

function wiredProtocols(component: ResolvedComponent): CommunicationProtocol[] {
  const protocols = component.catalog?.specs.communication?.protocols ?? [];
  return protocols.filter((protocol) =>
    (WIRED_PROTOCOLS as readonly string[]).includes(protocol),
  );
}

function selectProtocol(
  controller: ResolvedComponent,
  peripheral: ResolvedComponent,
): CommunicationProtocol | null {
  const cp = wiredProtocols(controller);
  const pp = wiredProtocols(peripheral);
  for (const protocol of PROTOCOL_PREFERENCE) {
    if (cp.includes(protocol) && pp.includes(protocol)) return protocol;
  }
  return null;
}

interface LogicOutcome {
  status: CompatibilityStatus;
  summary: string;
  explanation: string;
  nextSteps: string[];
  specs: RelevantSpecValue[];
  evidence: VerificationOrUnknown;
}

function evaluateLogicLevels(
  controller: ResolvedComponent,
  peripheral: ResolvedComponent,
  protocol: CommunicationProtocol,
): LogicOutcome {
  const cElec = controller.catalog?.specs.electrical;
  const pElec = peripheral.catalog?.specs.electrical;
  const cLogicSpec = cElec?.logicVoltage;
  const pLogicSpec = pElec?.logicVoltage;
  const cLogic = specBounds(cLogicSpec);
  const pLogic = specBounds(pLogicSpec);
  const cHigh = cLogic.max ?? cLogic.nominal;
  const cMaxInput = cLogic.max ?? cLogic.nominal;
  const pMax = pLogic.max ?? pLogic.nominal;
  const pMin = pLogic.min ?? pLogic.nominal;
  const peripheralTolerant = pElec?.logicTolerant5V === true;

  const specs: RelevantSpecValue[] = [
    cLogicSpec
      ? specRef(controller.project.name, "Controller logic voltage", formatSpecNumber(cLogicSpec), specVerification(controller, cLogicSpec))
      : missingSpecRef(controller.project.name, "Controller logic voltage"),
    pLogicSpec
      ? specRef(peripheral.project.name, "Peripheral logic voltage", formatSpecNumber(pLogicSpec), specVerification(peripheral, pLogicSpec))
      : missingSpecRef(peripheral.project.name, "Peripheral logic voltage"),
  ];
  const evidence = worstEvidence(
    [
      componentEvidence(controller),
      componentEvidence(peripheral),
      cLogicSpec?.verification,
      pLogicSpec?.verification,
    ].filter(Boolean) as VerificationOrUnknown[],
  );

  if (cHigh == null || pMax == null || cMaxInput == null) {
    return {
      status: "unknown",
      summary: `Logic levels for ${controller.project.name} and ${peripheral.project.name} are not fully specified.`,
      explanation:
        "The selected protocol is supported, but the logic voltage of at least one part is missing, so signal levels cannot be checked. Unknown is not treated as compatible.",
      nextSteps: ["Find the logic voltage range in both datasheets and select verified catalog parts."],
      specs,
      evidence,
    };
  }

  if (cHigh > pMax + 0.05) {
    return {
      status: "incompatible",
      summary: `${controller.project.name} outputs ${cHigh} V logic, above ${peripheral.project.name}'s maximum I/O level of ${pMax} V.`,
      explanation:
        "A 5 V signal applied to a 3.3 V-only input can damage the peripheral or push current through its protection diodes. The parts share a protocol, but their signal levels conflict.",
      nextSteps: [
        "Add a logic level shifter between the controller and peripheral.",
        "Or use a controller/peripheral whose logic voltage matches the other part.",
        "Do not connect the signal line directly before checking the peripheral's absolute maximum ratings.",
      ],
      specs,
      evidence,
    };
  }

  if (peripheralTolerant) {
    return {
      status: "compatible",
      summary: `${controller.project.name}'s ${cHigh} V logic is compatible with ${peripheral.project.name}'s logic range.`,
      explanation:
        "The controller's output high level stays within the peripheral's input range, and the peripheral's logic range covers the controller's input.",
      nextSteps: ["Share a common ground between the controller and peripheral."],
      specs,
      evidence,
    };
  }

  if (pMax > cMaxInput + 0.05) {
    const wideRange =
      pMin != null &&
      pMin <= cHigh + 0.05 &&
      pMax - pMin >= 0.5 &&
      pElec?.logicTolerant5V !== false;
    if (wideRange) {
      return {
        status: "compatible-with-conditions",
        summary: `${peripheral.project.name} can use ${pMin}–${pMax} V logic, but its I/O can reach ${pMax} V while ${controller.project.name} accepts at most ${cMaxInput} V.`,
        explanation:
          "The peripheral's logic range covers the controller's voltage, so it can work if its I/O is powered from the same logic level as the controller (never above the controller's maximum input). Otherwise a level shifter is needed.",
        nextSteps: [
          `Power ${peripheral.project.name}'s I/O from a ${cHigh} V supply (or select the lowest supported logic voltage) so its outputs never exceed ${cMaxInput} V.`,
          "Or add a logic level shifter on the signal lines.",
          `For ${protocol === "Analog" ? "the analog output" : "the signal line"}, confirm the measured voltage stays within the controller's limit.`,
        ],
        specs,
        evidence,
      };
    }
    return {
      status: "incompatible",
      summary: `${peripheral.project.name}'s output can reach ${pMax} V, above ${controller.project.name}'s maximum input of ${cMaxInput} V.`,
      explanation:
        "The controller's inputs are not rated for this voltage. A signal above the maximum input can damage the controller or cause erratic readings.",
      nextSteps: [
        "Add a voltage divider or logic level shifter on the peripheral's output before it reaches the controller.",
        "Or use a controller whose inputs accept the peripheral's logic voltage.",
      ],
      specs,
      evidence,
    };
  }

  return {
    status: "compatible",
    summary: `${controller.project.name}'s ${cHigh} V logic and ${peripheral.project.name}'s logic levels are compatible.`,
    explanation: `${controller.project.name} outputs ${cHigh} V logic, which stays within ${peripheral.project.name}'s input range, and the peripheral's output does not exceed the controller's input rating.`,
    nextSteps: ["Share a common ground between the controller and peripheral."],
    specs,
    evidence,
  };
}

interface I2cUnit {
  component: ResolvedComponent;
  addresses: string[];
  flexible: boolean;
}

export function evaluateCommunicationRules(state: EngineState): void {
  const controllers = state.resolved.filter(
    (component) => component.role === "controller" && component.catalog,
  );
  const peripherals = state.resolved.filter(
    (component) => PERIPHERAL_ROLES.has(component.role),
  );
  const selectedProtocols = new Map<string, CommunicationProtocol>();

  if (controllers.length === 0) {
    for (const peripheral of peripherals) {
      if (peripheral.catalog || peripheral.role === "sensor") {
        state.addMissingRelationship({
          componentId: peripheral.project.id,
          componentName: peripheral.project.name,
          expectedRole: "Controller",
          description: `${peripheral.project.name} needs a controller to read it or send it commands. No controller is selected in this project.`,
        });
      if (peripheral.catalog) {
        state.addResult(
          finalizeResult({
            id: `comm-${peripheral.project.id}-no-controller`,
            dimension: "communication",
            ruleId: "communication.controller-missing",
            title: `Controller for ${peripheral.project.name}`,
            rawStatus: "unknown",
            summary: `${peripheral.project.name} has no controller selected in the project.`,
            explanation:
              "Sensors, communication modules, servos, and motor drivers need a controller. Without one, the interface cannot be checked.",
            nextSteps: ["Add a microcontroller or development board and re-run the compatibility check."],
            components: [peripheral],
            relevantSpecs: [
              peripheral.catalog.specs.communication?.protocols
                ? specRef(peripheral.project.name, "Supported protocols", peripheral.catalog.specs.communication.protocols.join(", "), componentEvidence(peripheral))
                : missingSpecRef(peripheral.project.name, "Supported protocols"),
            ],
            evidenceStatus: componentEvidence(peripheral),
          }),
        );
      }
      }
    }
    return;
  }

  for (const controller of controllers) {
    const controllerCatalog = controller.catalog;
    if (!controllerCatalog) continue;
    const controllerProtocols = wiredProtocols(controller);
    const controllerElec = controllerCatalog.specs.electrical;

    /* ----------------------- Controller ↔ peripheral ------------------------ */
    for (const peripheral of peripherals) {
      if (!peripheral.catalog) {
        if (peripheral.role !== "sensor" && peripheral.role !== "communication" && peripheral.role !== "motor-driver" && peripheral.role !== "servo") {
          continue;
        }
        const resultId = `comm-${controller.project.id}-${peripheral.project.id}`;
        const result = finalizeResult({
          id: resultId,
          dimension: "communication",
          ruleId: "communication.catalog-data",
          title: `Interface for ${peripheral.project.name}`,
          rawStatus: "unknown",
          summary: `${peripheral.project.name} is not linked to a catalog component, so its interface requirements are unknown.`,
          explanation:
            "FORGE does not have structured protocol, logic-level, or pin data for this component. Missing specifications are reported as unknown, not compatible.",
          nextSteps: [
            "Select a matching catalog component or add verified specifications for this part.",
            "Then re-run the compatibility check.",
          ],
          components: [controller, peripheral],
          relevantSpecs: [
            controllerProtocols.length > 0
              ? specRef(controller.project.name, "Supported protocols", controllerProtocols.join(", "), componentEvidence(controller))
              : missingSpecRef(controller.project.name, "Supported protocols"),
            missingSpecRef(peripheral.project.name, "Supported protocols"),
            missingSpecRef(peripheral.project.name, "Logic voltage"),
          ],
          evidenceStatus: "unknown",
        });
        state.addResult(result);
        state.addConnection({
          fromComponentId: controller.project.id,
          toComponentId: peripheral.project.id,
          relationship:
            peripheral.role === "sensor" || peripheral.role === "communication"
              ? "communicates-with"
              : "controls",
          label: peripheral.role === "sensor" || peripheral.role === "communication" ? "reads / communicates" : "controls",
          explanation: `Expected signal connection from ${controller.project.name} to ${peripheral.project.name}; interface details are unverified.`,
          status: result.status,
          relatedResultIds: [result.id],
        });
        continue;
      }

      const peripheralProtocols = wiredProtocols(peripheral);
      const resultId = `comm-${controller.project.id}-${peripheral.project.id}`;
      const protocol = selectProtocol(controller, peripheral);
      const peripheralComm = peripheral.catalog.specs.communication;
      const relevantSpecs: RelevantSpecValue[] = [
        controllerProtocols.length > 0
          ? specRef(controller.project.name, "Supported protocols", controllerProtocols.join(", "), componentEvidence(controller))
          : missingSpecRef(controller.project.name, "Supported protocols"),
        peripheralProtocols.length > 0
          ? specRef(peripheral.project.name, "Supported protocols", peripheralProtocols.join(", "), componentEvidence(peripheral))
          : missingSpecRef(peripheral.project.name, "Supported protocols"),
      ];

      if (controllerProtocols.length === 0 || peripheralProtocols.length === 0) {
        const missingWho =
          controllerProtocols.length === 0 ? controller.project.name : peripheral.project.name;
        state.addResult(
          finalizeResult({
            id: resultId,
            dimension: "communication",
            ruleId: "communication.protocol-logic",
            title: `Interface: ${controller.project.name} ↔ ${peripheral.project.name}`,
            rawStatus: "unknown",
            summary: `The interface requirements for ${missingWho} are not specified in the catalog.`,
            explanation:
              "FORGE cannot confirm that the controller and peripheral can communicate without structured protocol data. Unknown is not treated as compatible.",
            nextSteps: ["Find the supported interfaces in the datasheet and select a verified catalog part."],
            components: [controller, peripheral],
            relevantSpecs,
            evidenceStatus: "unknown",
          }),
        );
        state.addConnection({
          fromComponentId: controller.project.id,
          toComponentId: peripheral.project.id,
          relationship:
            peripheral.role === "sensor" || peripheral.role === "communication"
              ? "communicates-with"
              : "controls",
          label: "interface (unknown)",
          explanation: `Expected connection from ${controller.project.name} to ${peripheral.project.name}; interface requirements are unverified.`,
          status: "unknown",
          relatedResultIds: [resultId],
        });
        continue;
      }

      if (!protocol) {
        state.addResult(
          finalizeResult({
            id: resultId,
            dimension: "communication",
            ruleId: "communication.protocol-logic",
            title: `Interface: ${controller.project.name} ↔ ${peripheral.project.name}`,
            rawStatus: "incompatible",
            summary: `${peripheral.project.name} needs ${peripheralProtocols.join(" / ")}, but ${controller.project.name} supports ${controllerProtocols.join(" / ")}.`,
            explanation:
              "The controller and peripheral share no supported wired interface, so they cannot exchange data or control signals directly without an adapter.",
            nextSteps: [
              "Choose a controller that supports one of the peripheral's interfaces, or add a suitable interface adapter.",
              "Or choose a peripheral that supports one of the controller's interfaces.",
            ],
            components: [controller, peripheral],
            relevantSpecs,
            evidenceStatus: worstEvidence([componentEvidence(controller), componentEvidence(peripheral)]),
          }),
        );
        state.addConnection({
          fromComponentId: controller.project.id,
          toComponentId: peripheral.project.id,
          relationship:
            peripheral.role === "sensor" || peripheral.role === "communication"
              ? "communicates-with"
              : "controls",
          label: "interface (no shared protocol)",
          explanation: `${controller.project.name} and ${peripheral.project.name} have no shared wired protocol.`,
          status: "incompatible",
          relatedResultIds: [resultId],
        });
        continue;
      }

      selectedProtocols.set(`${controller.project.id}:${peripheral.project.id}`, protocol);
      const logic = evaluateLogicLevels(controller, peripheral, protocol);
      const busNotes: string[] = [];
      if (controllerElec?.i2cBuses != null && protocol === "I2C") busNotes.push(`${controller.project.name} has ${controllerElec.i2cBuses} I2C bus(es) available.`);
      if (peripheralComm?.notes && peripheralComm.notes.length > 0) busNotes.push(peripheralComm.notes[0]);
      const protocolSummary = `${protocol} is supported by both ${controller.project.name} and ${peripheral.project.name}.`;
      const explanation =
        logic.status === "compatible"
          ? `${protocolSummary} ${logic.explanation}${busNotes.length > 0 ? ` ${busNotes.join(" ")}` : ""}`
          : `${protocolSummary} ${logic.explanation}`;
      const result = finalizeResult({
        id: resultId,
        dimension: "communication",
        ruleId: "communication.protocol-logic",
        title: `Interface: ${controller.project.name} ↔ ${peripheral.project.name}`,
        rawStatus: logic.status,
        summary:
          logic.status === "compatible"
            ? `${protocol} interface with compatible logic levels (${logic.summary})`
            : logic.summary,
        explanation,
        nextSteps:
          logic.status === "compatible"
            ? ["Connect the bus or signal pins as specified in the datasheets.", "Share a common ground."]
            : logic.nextSteps,
        components: [controller, peripheral],
        relevantSpecs: [...relevantSpecs, ...logic.specs],
        evidenceStatus: worstEvidence([logic.evidence, componentEvidence(controller), componentEvidence(peripheral)]),
      });
      state.addResult(result);
      state.addConnection({
        fromComponentId: controller.project.id,
        toComponentId: peripheral.project.id,
        relationship:
          peripheral.role === "sensor" || peripheral.role === "communication"
            ? "communicates-with"
            : "controls",
        label: protocol,
        explanation:
          peripheral.role === "motor-driver"
            ? `${controller.project.name} sends ${protocol} control signals to ${peripheral.project.name}.`
            : peripheral.role === "servo"
              ? `${controller.project.name} sends a ${protocol} control signal to ${peripheral.project.name}.`
              : `${controller.project.name} reads or exchanges data with ${peripheral.project.name} over ${protocol}.`,
        status: result.status,
        relatedResultIds: [result.id],
      });
    }

    /* ------------------------- I2C address checks -------------------------- */
    const i2cPeripherals = peripherals.filter(
      (peripheral) =>
        peripheral.catalog &&
        selectedProtocols.get(`${controller.project.id}:${peripheral.project.id}`) === "I2C",
    );

    if (i2cPeripherals.length > 0) {
      const units: I2cUnit[] = [];
      for (const peripheral of i2cPeripherals) {
        const comm = peripheral.catalog?.specs.communication;
        const addresses = comm?.i2cAddresses ?? [];
        if (addresses.length === 0) {
          state.addResult(
            finalizeResult({
              id: `comm-i2c-address-${controller.project.id}-${peripheral.project.id}`,
              dimension: "communication",
              ruleId: "communication.i2c-address",
              title: `I2C address for ${peripheral.project.name}`,
              rawStatus: "unknown",
              summary: `${peripheral.project.name}'s I2C address is not specified in the catalog.`,
              explanation:
                "Without the I2C address, FORGE cannot check whether it conflicts with another device on the same bus.",
              nextSteps: ["Find the I2C address in the datasheet (or scan the bus) and record it in the catalog."],
              components: [controller, peripheral],
              relevantSpecs: [missingSpecRef(peripheral.project.name, "I2C address")],
              evidenceStatus: "unknown",
            }),
          );
          continue;
        }
        for (let unit = 0; unit < peripheral.quantity; unit += 1) {
          units.push({
            component: peripheral,
            addresses,
            flexible: comm?.addressSelectable === true && addresses.length > 1,
          });
        }
      }

      const allocation = new Map<string, I2cUnit[]>();
      const reassigned: Array<{ unit: I2cUnit; from: string; to: string }> = [];
      const conflicts: Array<{ address: string; units: I2cUnit[] }> = [];

      for (const unit of units) {
        const candidates = unit.flexible ? unit.addresses : [unit.addresses[0]];
        let chosen: string | null = null;
        for (const address of candidates) {
          const occupants = allocation.get(address) ?? [];
          if (occupants.length === 0) {
            chosen = address;
            break;
          }
        }
        if (chosen == null) {
          const conflictAddress = unit.addresses[0];
          const occupants = allocation.get(conflictAddress) ?? [];
          conflicts.push({ address: conflictAddress, units: [...occupants, unit] });
        } else {
          const occupants = allocation.get(chosen) ?? [];
          occupants.push(unit);
          allocation.set(chosen, occupants);
          if (chosen !== unit.addresses[0]) {
            reassigned.push({ unit, from: unit.addresses[0], to: chosen });
          }
        }
      }

      if (conflicts.length > 0) {
        for (const conflict of conflicts) {
          const unique = Array.from(
            new Map(conflict.units.map((unit) => [unit.component.project.id, unit.component])).values(),
          );
          const names = unique.map((component) => component.project.name).join(" and ");
          state.addResult(
            finalizeResult({
              id: `comm-i2c-conflict-${controller.project.id}-${conflict.address.toLowerCase()}`,
              dimension: "communication",
              ruleId: "communication.i2c-address",
              title: `I2C address conflict at ${conflict.address}`,
              rawStatus: "incompatible",
              summary: `${names} both need I2C address ${conflict.address} on ${controller.project.name}'s bus.`,
              explanation:
                "Two I2C devices at the same address cannot be selected independently on one bus. Address 0x76 on one device and 0x76 on another will respond together, corrupting readings.",
              nextSteps: [
                "Configure one device to a different address if its address pin supports it.",
                "Or place the devices on separate I2C buses, or choose a different component.",
              ],
              components: [controller, ...unique],
              relevantSpecs: unique.flatMap((component) => [
                component.catalog?.specs.communication?.i2cAddresses
                  ? specRef(component.project.name, "I2C addresses", component.catalog.specs.communication.i2cAddresses.join(" or "), componentEvidence(component))
                  : missingSpecRef(component.project.name, "I2C address"),
              ]),
              evidenceStatus: worstEvidence([componentEvidence(controller), ...unique.map((component) => componentEvidence(component))]),
            }),
          );
        }
      } else if (reassigned.length > 0) {
        const unique = Array.from(
          new Map(reassigned.map((item) => [item.unit.component.project.id, item.unit.component])).values(),
        );
        state.addResult(
          finalizeResult({
            id: `comm-i2c-address-config-${controller.project.id}`,
            dimension: "communication",
            ruleId: "communication.i2c-address",
            title: `I2C address configuration on ${controller.project.name}`,
            rawStatus: "compatible-with-conditions",
            summary: `${reassigned.map((item) => `${item.unit.component.project.name} → ${item.to}`).join("; ")} to avoid an address conflict.`,
            explanation:
              "The devices share a bus but at least one has a selectable address. The combination works if you configure each device to a different address before use.",
            nextSteps: reassigned.map(
              (item) => `Set ${item.unit.component.project.name}'s address pin to select ${item.to} instead of ${item.from}.`,
            ),
            components: [controller, ...unique],
            relevantSpecs: unique.map((component) =>
              specRef(
                component.project.name,
                "I2C addresses",
                (component.catalog?.specs.communication?.i2cAddresses ?? []).join(" or "),
                componentEvidence(component),
              ),
            ),
            evidenceStatus: worstEvidence([componentEvidence(controller), ...unique.map((component) => componentEvidence(component))]),
          }),
        );
      } else if (units.length > 0) {
        const unique = Array.from(new Map(units.map((unit) => [unit.component.project.id, unit.component])).values());
        state.addResult(
          finalizeResult({
            id: `comm-i2c-address-ok-${controller.project.id}`,
            dimension: "communication",
            ruleId: "communication.i2c-address",
            title: `I2C address allocation on ${controller.project.name}`,
            rawStatus: "compatible",
            summary: `I2C addresses do not conflict (${Array.from(allocation.keys()).join(", ")}).`,
            explanation: "Each I2C device on this bus has a distinct address, so they can share the controller's I2C bus.",
            nextSteps: ["Connect SDA and SCL with pull-up resistors and share a common ground."],
            components: [controller, ...unique],
            relevantSpecs: unique.map((component) =>
              specRef(
                component.project.name,
                "I2C addresses",
                (component.catalog?.specs.communication?.i2cAddresses ?? []).join(" or "),
                componentEvidence(component),
              ),
            ),
            evidenceStatus: worstEvidence([componentEvidence(controller), ...unique.map((component) => componentEvidence(component))]),
          }),
        );
      }
    }

    /* --------------------------- Pin resources ----------------------------- */
    const connectedPeripherals = peripherals.filter(
      (peripheral) =>
        peripheral.catalog && selectedProtocols.has(`${controller.project.id}:${peripheral.project.id}`),
    );
    if (connectedPeripherals.length === 0) continue;

    let i2cDevices = 0;
    let spiDevices = 0;
    let uartDevices = 0;
    let pwmSignals = 0;
    let digitalSignals = 0;
    let analogSignals = 0;

    for (const peripheral of connectedPeripherals) {
      const protocol = selectedProtocols.get(`${controller.project.id}:${peripheral.project.id}`);
      const comm = peripheral.catalog?.specs.communication;
      const qty = peripheral.quantity;
      if (protocol === "I2C") i2cDevices += qty;
      if (protocol === "SPI") spiDevices += qty;
      if (protocol === "UART") uartDevices += qty;
      if (protocol === "PWM") {
        pwmSignals += qty * (comm?.pwmChannels ?? 1);
      }
      digitalSignals +=
        qty *
        (comm?.digitalSignals ?? (protocol === "Digital" ? 1 : 0));
      analogSignals +=
        qty *
        (comm?.analogChannels ?? (protocol === "Analog" ? 1 : 0));
    }

    const i2cPins = i2cDevices > 0 ? 2 : 0;
    const spiPins = spiDevices > 0 ? 3 + spiDevices : 0;
    const uartPins = uartDevices * 2;
    const digitalUsed = i2cPins + spiPins + uartPins + pwmSignals + digitalSignals;

    const digitalAvailable = controllerElec?.digitalPins ?? null;
    const pwmAvailable = controllerElec?.pwmPins ?? null;
    const analogAvailable = controllerElec?.analogPins ?? null;
    const uartAvailable = controllerElec?.uartBuses ?? null;

    const problems: string[] = [];
    let missingInfo = false;
    if (digitalUsed > 0) {
      if (digitalAvailable == null) {
        missingInfo = true;
      } else if (digitalUsed > digitalAvailable) {
        problems.push(`needs ${digitalUsed} digital pins, but ${controller.project.name} has ${digitalAvailable}`);
      }
    }
    if (pwmSignals > 0) {
      if (pwmAvailable == null) {
        missingInfo = true;
      } else if (pwmSignals > pwmAvailable) {
        problems.push(`needs ${pwmSignals} PWM outputs, but ${controller.project.name} has ${pwmAvailable}`);
      }
    }
    if (analogSignals > 0) {
      if (analogAvailable == null) {
        missingInfo = true;
      } else if (analogSignals > analogAvailable) {
        problems.push(`needs ${analogSignals} analog inputs, but ${controller.project.name} has ${analogAvailable}`);
      }
    }
    if (uartDevices > 0 && uartAvailable != null && uartDevices > uartAvailable) {
      problems.push(`needs ${uartDevices} UART ports, but ${controller.project.name} has ${uartAvailable}`);
    }

    const usageParts: string[] = [];
    if (i2cPins > 0) usageParts.push(`I2C: 2 shared pins for ${i2cDevices} device(s)`);
    if (spiPins > 0) usageParts.push(`SPI: 3 shared pins + ${spiDevices} chip-select(s)`);
    if (uartPins > 0) usageParts.push(`UART: ${uartDevices} port(s) (2 pins each)`);
    if (pwmSignals > 0) usageParts.push(`PWM: ${pwmSignals}`);
    if (digitalSignals > 0) usageParts.push(`digital signals: ${digitalSignals}`);
    if (analogSignals > 0) usageParts.push(`analog inputs: ${analogSignals}`);

    const pinSpecs: RelevantSpecValue[] = [
      digitalAvailable != null
        ? specRef(controller.project.name, "Digital I/O pins", `${digitalAvailable}`, componentEvidence(controller))
        : missingSpecRef(controller.project.name, "Digital I/O pins"),
      pwmAvailable != null
        ? specRef(controller.project.name, "PWM-capable pins", `${pwmAvailable}`, componentEvidence(controller))
        : pwmSignals > 0
          ? missingSpecRef(controller.project.name, "PWM-capable pins")
          : specRef(controller.project.name, "PWM-capable pins", "Not needed", "verified"),
      analogAvailable != null
        ? specRef(controller.project.name, "Analog input pins", `${analogAvailable}`, componentEvidence(controller))
        : analogSignals > 0
          ? missingSpecRef(controller.project.name, "Analog input pins")
          : specRef(controller.project.name, "Analog input pins", "Not needed", "verified"),
      specRef(controller.project.name, "Pin usage", `Digital ${digitalUsed}${digitalAvailable != null ? ` / ${digitalAvailable}` : ""}; PWM ${pwmSignals}${pwmAvailable != null ? ` / ${pwmAvailable}` : ""}; analog ${analogSignals}${analogAvailable != null ? ` / ${analogAvailable}` : ""}`, componentEvidence(controller)),
    ];

    let rawStatus: CompatibilityStatus;
    let summary: string;
    let explanation: string;
    let nextSteps: string[];
    const usageText = usageParts.join("; ");
    if (problems.length > 0) {
      rawStatus = "incompatible";
      summary = `${controller.project.name} ${problems.join("; ")}.`;
      explanation = `Connected devices ${usageText}. Each signal needs its own pin (I2C and SPI share bus pins), and the controller does not have enough pins as selected.`;
      nextSteps = [
        "Move some devices to another controller, add a port expander, or reduce the number of connected devices.",
        "Or choose a controller with more suitable pins.",
      ];
    } else if (missingInfo) {
      rawStatus = "unknown";
      summary = `Pin usage on ${controller.project.name} (${usageText}), but its pin counts are not fully specified in the catalog.`;
      explanation =
        "FORGE cannot confirm enough pins are available because the controller record is missing pin counts. Unknown is not treated as compatible.";
      nextSteps = ["Verify the controller's digital, PWM, and analog pin counts from its datasheet or pinout."];
    } else {
      rawStatus = "compatible";
      summary = `${controller.project.name} has enough pins (${usageText}).`;
      explanation = `Pin and bus usage stays within the controller's available pins: digital ${digitalUsed}${digitalAvailable != null ? ` of ${digitalAvailable}` : ""}, PWM ${pwmSignals}${pwmAvailable != null ? ` of ${pwmAvailable}` : ""}, analog ${analogSignals}${analogAvailable != null ? ` of ${analogAvailable}` : ""}. Shared I2C/SPI bus pins are counted once.`;
      nextSteps = ["Keep a record of assigned pins to avoid wiring conflicts.", "Reserve pins used by USB/serial programming if your board shares them."];
    }

    const result = finalizeResult({
      id: `comm-pins-${controller.project.id}`,
      dimension: "communication",
      ruleId: "communication.pin-resources",
      title: `Pin and bus availability on ${controller.project.name}`,
      rawStatus,
      summary,
      explanation,
      nextSteps,
      components: [controller, ...connectedPeripherals],
      relevantSpecs: pinSpecs,
      evidenceStatus: worstEvidence([
        componentEvidence(controller),
        ...connectedPeripherals.map((peripheral) => componentEvidence(peripheral)),
      ]),
    });
    state.addResult(result);
  }
}
