import type { CatalogComponent, ComponentRole } from "@/types/catalog";
import type {
  EngineeringAnalysis,
  ExperienceLevel,
  ProjectComponent,
} from "@/types/engineering";
import type { BuildTask, LearningRequirement } from "@/types/blueprint";
import { getComponentRole } from "@/lib/catalog/categories";

/* -------------------------------------------------------------------------- */
/* Context                                                                    */
/* -------------------------------------------------------------------------- */

export interface LearningComponentFact {
  project: ProjectComponent;
  catalog: CatalogComponent | null;
  role: ComponentRole;
}

export interface LearningContext {
  projectTitle: string;
  objective: string;
  desiredOutcome: string;
  experienceLevel: ExperienceLevel;
  subsystems: { id: string; name: string; function: string }[];
  components: LearningComponentFact[];
  protocols: string[];
  requiredSkills: string[];
  analysis: EngineeringAnalysis | null;
  stages: { id: string; title: string; description: string; taskIds: string[] }[];
  tasks: BuildTask[];
  projectText: string;
  scopeText: string;
}

interface RenderContext {
  level: ExperienceLevel;
  projectTitle: string;
  objective: string;
  powerNames: string[];
  controllerNames: string[];
  sensorNames: string[];
  motorNames: string[];
  mechanicalNames: string[];
  communicationNames: string[];
  allNames: string[];
  protocolList: string[];
  firstSubsystem: string | null;
  firstTask: string | null;
  primaryRoleLabel: string;
}

function namesForRoles(ctx: LearningContext, roles: ComponentRole[]): string[] {
  return ctx.components
    .filter((component) => roles.includes(component.role))
    .map((component) => component.project.name);
}

function unique(items: string[]): string[] {
  return Array.from(new Set(items.filter((item) => item.trim().length > 0)));
}

function componentNamesList(names: string[], fallback: string): string {
  if (names.length === 0) return fallback;
  if (names.length === 1) return names[0];
  if (names.length === 2) return `${names[0]} and ${names[1]}`;
  return `${names.slice(0, -1).join(", ")}, and ${names[names.length - 1]}`;
}

function makeRenderContext(ctx: LearningContext): RenderContext {
  const controllerNames = namesForRoles(ctx, ["controller"]);
  return {
    level: ctx.experienceLevel,
    projectTitle: ctx.projectTitle,
    objective: ctx.objective,
    controllerNames,
    powerNames: namesForRoles(ctx, ["power-source", "regulator", "charger"]),
    sensorNames: namesForRoles(ctx, ["sensor"]),
    motorNames: namesForRoles(ctx, ["motor", "motor-driver", "servo"]),
    mechanicalNames: namesForRoles(ctx, ["wheel", "mechanical"]),
    communicationNames: namesForRoles(ctx, ["communication"]),
    allNames: ctx.components.map((component) => component.project.name),
    protocolList: ctx.protocols.length > 0 ? ctx.protocols : ["the documented interface"],
    firstSubsystem: ctx.subsystems[0]?.name ?? null,
    firstTask:
      ctx.tasks.find((task) => task.scope === "component")?.title ??
      ctx.tasks.find((task) => task.scope !== "prepare")?.title ??
      ctx.tasks[0]?.title ??
      null,
    primaryRoleLabel: ctx.components[0]?.role ?? "component",
  };
}

/* -------------------------------------------------------------------------- */
/* Concept definitions                                                        */
/* -------------------------------------------------------------------------- */

interface ConceptDefinition {
  id: string;
  concept: string;
  prerequisites: string[];
  difficulty: ExperienceLevel;
  roles?: ComponentRole[];
  categories?: string[];
  protocols?: string[];
  pattern?: RegExp;
  exactComponentIds?: string[];
  explanations: Record<ExperienceLevel, (r: RenderContext) => string>;
  why: (r: RenderContext) => string;
  activity: (r: RenderContext, relatedTaskTitles: string[]) => string;
}

function practiceTask(titles: string[], fallback: string): string {
  if (titles.length === 0) return fallback;
  return `Before \"${titles[0]}\", practice the skill in a small step and check the result before continuing.`;
}

const CONCEPTS: ConceptDefinition[] = [
  {
    id: "engineering-requirements",
    concept: "Engineering requirements and constraints",
    prerequisites: [],
    difficulty: "beginner",
    pattern: /\b(requirement|constraint|objective|specification|scope)\b/i,
    explanations: {
      beginner: (r) =>
        `A requirement is what your project must do. A constraint is a limit you must work within, such as budget, time, or the tools you have. Separate facts you were told from guesses or assumptions. For \"${r.projectTitle}\", write the goal in one sentence, then list the budget, time, and materials that limit it.`,
      intermediate: (r) =>
        `Requirements state what the system must achieve; constraints bound the solution space. Keep them verifiable and trace each one to a build task or test. For \"${r.projectTitle}\", distinguish student-provided facts from assumptions and unresolved items, and revisit them when a design trade-off changes scope, cost, or time.`,
      advanced: (r) =>
        `Treat requirements as verifiable statements with acceptance criteria, and constraints as hard or soft bounds. Record assumptions and their sensitivity so a later change can be evaluated deterministically. For \"${r.projectTitle}\", check that each requirement is measurable, non-conflicting, and traced to verification steps; flag ambiguity before design commitments are made.`,
    },
    why: (r) =>
      `Every task and test in the build plan for \"${r.projectTitle}\" should trace back to its objective and constraints.`,
    activity: () =>
      `Rewrite each requirement as a testable sentence and circle any assumption that still needs confirmation. Keep the list next to your build plan.`,
  },
  {
    id: "component-identification",
    concept: "Reading component documentation and specifications",
    prerequisites: ["engineering-requirements"],
    difficulty: "beginner",
    roles: ["controller", "sensor", "power-source", "regulator", "charger", "motor-driver", "motor", "servo", "communication", "mechanical", "passive", "wheel", "other"],
    explanations: {
      beginner: () =>
        `Parts have an exact name or model number and a datasheet from the manufacturer. The datasheet tells you the safe voltage, current, and how to connect the part. FORGE marks catalog data as verified, partially verified, or unverified; unverified data is not proof. Check the markings on the real part before you trust a number.`,
      intermediate: () =>
        `Read specifications as minimum, typical, and maximum values under stated test conditions, not single numbers. Check the verification status and source of each value, and confirm the physical part revision and connector. Missing specifications stay unknown: find the exact datasheet instead of assuming a value from a similar part.`,
      advanced: () =>
        `Interpret datasheet limits with their test conditions, tolerances, and derating rules. Distinguish absolute maximum ratings from recommended operating conditions, verify package/board variants, and note unspecified parameters as design risks. Trace every instruction back to a source or mark it as project-plan guidance that still needs verification.`,
    },
    why: (r) =>
      `Your build plan uses catalog data for ${componentNamesList(r.allNames.slice(0, 3), "the selected components")}; wrong or missing specifications can lead to damage or wasted steps.`,
    activity: (r, tasks) =>
      practiceTask(tasks, `Find the manufacturer documentation for one selected part and locate its supply voltage and current ratings. Compare them with the values in the Components tab.`),
  },
  {
    id: "voltage-current-power",
    concept: "Voltage, current, and power",
    prerequisites: [],
    difficulty: "beginner",
    roles: ["controller", "sensor", "power-source", "regulator", "charger", "motor-driver", "motor", "servo", "communication"],
    explanations: {
      beginner: () =>
        `Voltage (V) is the electrical push, current (A) is how much charge flows each second, and power (W) is how fast energy is used: power = voltage × current. A part rated for 3.3 V can be damaged by 5 V, and a supply rated for 1 A cannot safely feed a 2 A load. Check both voltage and current for every part before applying power.`,
      intermediate: () =>
        `Voltage, current, and power are linked: P = V × I, and battery run time is roughly capacity (mAh) ÷ load current (mA). Add the current draw of all loads sharing a supply, include margin for start-up peaks, and check that each part's supply range contains the rail voltage. Trade-off: raising voltage lowers current for the same power but can exceed a component's rating, and regulators turn some power into heat.`,
      advanced: () =>
        `Build a worst-case power budget rather than summing nominal values: include quiescent current, actuator stall or inrush transients, regulator dropout, and battery sag under load. For a linear regulator dissipation is (Vin − Vout) × I; switching regulators add efficiency and ripple constraints. State assumptions about cell voltage and load current, then verify them with measurements at the supply pins under load and size margins for tolerance and aging.`,
    },
    why: (r) =>
      `If the supply for \"${r.projectTitle}\" cannot hold a compatible voltage and enough current, ${componentNamesList(r.controllerNames, "the electronics")} can reset, overheat, or be damaged.`,
    activity: () =>
      `Look up the supply voltage range and current draw of each selected part. Add the currents on each rail and compare the total with the supply rating.`,
  },
  {
    id: "circuit-fundamentals",
    concept: "Circuit fundamentals and safe wiring",
    prerequisites: ["voltage-current-power"],
    difficulty: "beginner",
    roles: ["controller", "sensor", "power-source", "regulator", "charger", "motor-driver", "motor", "servo", "communication", "passive"],
    explanations: {
      beginner: () =>
        `A circuit is a closed loop from a supply, through a load, and back again. Current returns to the supply through ground, so parts that talk to each other must share a ground. A short circuit is an accidental low-resistance path that can overheat wires or a battery. Always disconnect power before changing wiring, and use a multimeter to check continuity and polarity.`,
      intermediate: () =>
        `Use Ohm's law (V = I × R) to reason about voltage drops, current limits, and pull-up/pull-down resistors. Check that each load stays within controller pin and wire ratings, keep return paths short, and add decoupling near ICs where the datasheet calls for it. Trade-offs include breadboard contact resistance and long jumper wires causing voltage drop or unreliable signals.`,
      advanced: () =>
        `Analyze return paths, shared-impedance ground offsets, and parasitic inductance from long leads. Keep high-current motor paths separate from logic returns and evaluate connector/wire ratings, fusing, and inrush behavior. Validate assumptions about continuity and voltage drop with measurements under load; layout and harness choices affect noise margin more than nominal schematics suggest.`,
    },
    why: (r) =>
      `The build plan for \"${r.projectTitle}\" connects ${componentNamesList(r.allNames.slice(0, 3), "several parts")}; a shared ground and correct polarity prevent intermittent faults and damage.`,
    activity: () =>
      `With power disconnected, trace one connection path with a multimeter in continuity mode and confirm polarity before powering the circuit.`,
  },
  {
    id: "power-distribution",
    concept: "Power distribution and regulation",
    prerequisites: ["voltage-current-power"],
    difficulty: "intermediate",
    roles: ["power-source", "regulator", "charger", "motor-driver"],
    categories: ["battery", "power-supply", "voltage-regulator", "charging-module", "power-distribution"],
    explanations: {
      beginner: () =>
        `Power distribution means getting the right voltage to each part from your supply. Motors and servos often need their own supply because they draw large current bursts that can make a controller reset. A regulator converts one DC voltage to a lower, steady voltage. Check the regulator's input range and output current limit before using it.`,
      intermediate: () =>
        `Design the power tree explicitly: list each rail, its source, voltage window, and expected load. A regulator needs input voltage above its dropout and must handle the load current without overheating; linear regulators dissipate (Vin − Vout) × I, while buck converters need external components as documented. Separate motor and logic rails where possible, and add decoupling and protection recommended by the datasheets.`,
      advanced: () =>
        `Evaluate load transients, source impedance, regulator thermal limits, and efficiency across the input range. Draw the power tree with current budgets, protection, and measurement points, and verify worst-case ripple and dropout under load. Trade-offs among efficiency, board area, noise, and cost should be recorded with assumptions so later component changes can be re-evaluated.`,
    },
    why: (r) =>
      `${componentNamesList(r.powerNames, "The power source")} must feed every subsystem in \"${r.projectTitle}\" at a voltage and current each part can accept.`,
    activity: () =>
      `Sketch a power tree for your project: supply → rails/regulators → loads. Mark the voltage and expected current on each branch.`,
  },
  {
    id: "battery-safety",
    concept: "Rechargeable battery safety",
    prerequisites: ["voltage-current-power"],
    difficulty: "beginner",
    roles: ["power-source", "charger"],
    categories: ["battery"],
    exactComponentIds: [],
    explanations: {
      beginner: () =>
        `Rechargeable lithium batteries store a lot of energy. A single Li-ion cell is about 3.7 V nominal and must never be charged above 4.2 V. Never short the terminals, puncture, crush, or charge a damaged or swollen cell. Use only a charger made for that cell, charge under supervision, and stop immediately if the cell gets hot, puffs up, or smells strange.`,
      intermediate: () =>
        `Respect the cell's voltage window and current ratings: stay within the documented continuous discharge and charge currents, and protect the cell from over-discharge, over-current, and short circuits. Battery run time is roughly capacity (mAh) ÷ load current (mA), but connector and wire ratings may limit current below the cell rating. Verify whether your pack or charger includes protection circuitry.`,
      advanced: () =>
        `Treat lithium cells as stored-energy hazards: define charge/discharge limits, protection, thermal monitoring, physical containment, and safe storage. Evaluate voltage sag, internal resistance, and connector/wire current limits under peak loads, and verify that charging uses the correct constant-current/constant-voltage profile. Use conservative margins and qualified supervision when testing charging or high-current packs.`,
    },
    why: (r) =>
      `Your project includes ${componentNamesList(r.powerNames, "a power source")}; incorrect charging or a short circuit can cause fire or permanent damage.`,
    activity: () =>
      `Read the battery and charger notes in the component catalog and write down the maximum charge voltage and discharge current. Check your charger matches the cell.`,
  },
  {
    id: "microcontroller-basics",
    concept: "Microcontroller basics and programming",
    prerequisites: ["circuit-fundamentals"],
    difficulty: "beginner",
    roles: ["controller"],
    explanations: {
      beginner: () =>
        `A microcontroller is a small computer on a chip. It runs one program repeatedly: read inputs (buttons, sensors), decide what to do, and set outputs (LEDs, signals). You write code on a computer and upload it over USB. Start with a tiny test program, such as blinking an LED or printing a value, before combining parts. Check the board's logic voltage so inputs are not damaged.`,
      intermediate: () =>
        `Structure programs around setup and a main loop (or an equivalent task structure): configure pins and buses, then poll inputs and update outputs without blocking for long. Use the board's documented software and pin functions, watch flash/SRAM limits, and print debug values over serial early. Trade-offs include polling versus interrupts and added delay versus responsiveness.`,
      advanced: () =>
        `Account for resource limits, timing determinism, and observability: choose interrupts or DMA only when justified, keep ISRs short, guard shared state, and use a watchdog where failure recovery matters. Separate hardware abstraction from control logic so behavior can be tested. Document assumptions about clock accuracy, power modes, and library timing, and verify them on the target board.`,
    },
    why: (r) =>
      `${componentNamesList(r.controllerNames, "The controller")} runs the control logic for \"${r.projectTitle}\"; reliable pin configuration and small test programs make later integration debuggable.`,
    activity: () =>
      `Write and upload a minimal program that prints a startup message over serial and toggles one output. Change one value and observe the result.`,
  },
  {
    id: "digital-analog-signals",
    concept: "Digital and analog signals",
    prerequisites: ["circuit-fundamentals"],
    difficulty: "beginner",
    roles: ["controller", "sensor", "communication", "servo"],
    protocols: ["PWM", "Digital", "Analog"],
    explanations: {
      beginner: () =>
        `A digital signal has two states: high (near the logic voltage) and low (near 0 V). An analog signal can take any voltage in a range. A controller pins are rated for a specific logic voltage; a 5 V signal can damage a 3.3 V-only input. PWM is a digital output switched on and off quickly to control average power, such as motor speed or servo position.`,
      intermediate: () =>
        `Match logic thresholds and voltage domains before connecting devices: use a level shifter or divider when needed. Analog inputs measure a voltage against a reference and convert it to a number, so resolution and reference accuracy limit readings. For PWM, frequency and duty cycle affect motors, servos, and perceived brightness; choose values from the device datasheet and check pin current limits.`,
      advanced: () =>
        `Reason about noise margin, source impedance, and conversion error: ADC quantization, reference tolerance, input leakage, and sampling time all contribute uncertainty. PWM frequency trades switching loss and audible noise against resolution and driver limits. Verify logic compatibility across supply corners and use appropriate buffering or level translation rather than relying on marginal thresholds.`,
    },
    why: (r) =>
      `Sensors and actuators in \"${r.projectTitle}\" use ${r.protocolList.slice(0, 4).join(", ")} signals that must match the controller's logic levels.`,
    activity: () =>
      `For one signal in your project, write down its voltage levels and whether it is digital, analog, or PWM. Check the controller's rating for that pin.`,
  },
  {
    id: "communication-protocols",
    concept: "I2C, SPI, UART, and PWM communication",
    prerequisites: ["digital-analog-signals"],
    difficulty: "intermediate",
    roles: ["controller", "sensor", "communication"],
    protocols: ["I2C", "SPI", "UART", "PWM"],
    explanations: {
      beginner: () =>
        `Communication protocols are agreed rules for sending data between parts. I2C uses two shared wires and an address to talk to several devices. SPI uses a clock, data wires, and a separate chip-select wire for each device, and is faster. UART connects two devices with transmit and receive wires. All connected parts need a shared ground, and the controller must support the same protocol.`,
      intermediate: () =>
        `Choose a bus based on device support, speed, and pin count. I2C devices share two wires and need unique addresses plus pull-up resistors; SPI needs one chip-select per device and supports higher clock rates; UART is point-to-point and needs matching baud rate. Confirm voltages and pin functions in the datasheet, and scan or print raw values first to prove the bus works before adding logic.`,
      advanced: () =>
        `Evaluate bus capacitance, pull-up rise time, clock frequency, and cable length for I2C, and chip-select fan-out and clock integrity for SPI. Add timeouts and error recovery so a missing device does not hang the controller, and separate configuration from runtime data handling. Use a logic analyzer when timing or contention is suspected; trade-offs include pin count, throughput, and noise immunity.`,
    },
    why: (r) =>
      `Your selected parts use ${componentNamesList(r.protocolList, "documented interfaces")}; the controller and peripherals must share a compatible bus and addressing.`,
    activity: (r, tasks) =>
      practiceTask(tasks, `Connect one device on the simplest supported bus and read back a known value (for example a device ID or serial message) before adding other devices.`),
  },
  {
    id: "wireless-communication",
    concept: "Wireless communication basics",
    prerequisites: ["microcontroller-basics"],
    difficulty: "intermediate",
    roles: ["communication", "controller"],
    protocols: ["WiFi", "Bluetooth"],
    explanations: {
      beginner: () =>
        `Wireless communication sends data through radio waves instead of wires. A board with Wi-Fi or Bluetooth can connect to a phone or network, but it needs correct software and a stable power supply. Keep credentials out of shared code, test at short range first, and expect reconnects to be needed when the signal drops.`,
      intermediate: () =>
        `Plan the link: which device hosts the connection, what protocol carries data, and how failures are handled. Radio range and reliability depend on antenna placement, interference, and enclosure. Wi-Fi and Bluetooth transmit in bursts that draw extra current, so check the supply can handle peak current. Add reconnect logic, timeouts, and bounded buffers.`,
      advanced: () =>
        `Treat the radio link as an unreliable channel with latency, packet loss, and peak current demands. Evaluate link budget, antenna keep-out, coexistence, security (credentials, encryption, update path), and telemetry volume. Verify behavior under weak signal and reconnect storms, and record assumptions about network availability and power budget.`,
    },
    why: (r) =>
      `A wireless connection is part of \"${r.projectTitle}\"; stable power, safe credentials, and reconnect behavior determine whether it works reliably.`,
    activity: () =>
      `Send a small fixed test message from the board to your receiver and log it. Then test what happens when the receiver moves out of range and comes back.`,
  },
  {
    id: "sensor-input",
    concept: "Sensor input and calibration",
    prerequisites: ["microcontroller-basics", "digital-analog-signals"],
    difficulty: "beginner",
    roles: ["sensor"],
    explanations: {
      beginner: () =>
        `A sensor turns something physical, like distance, temperature, or light, into an electrical signal the controller can read. Sensors are not perfect: readings can jump because of noise or surfaces. Calibration means comparing the reading with a known reference, such as a ruler at 10 cm, and recording the difference. Take several readings and look for a stable value before trusting one number.`,
      intermediate: () =>
        `Define what the sensor must measure, over what range, and how accurately. Check supply and logic levels, then calibrate against a reference at several points and fit offset and gain if needed. Averaging or a median filter reduces noise but adds latency; choose a sampling rate fast enough for the task and test repeatability near range limits and known disturbances.`,
      advanced: () =>
        `Build an error budget: combine sensor resolution, nonlinearity, reference uncertainty, noise, and environmental effects. Select filtering based on signal bandwidth and latency requirements, and validate calibration across the operating range including boundary conditions. Detect stuck, saturated, or implausible readings in software, and document uncertainty rather than reporting false precision.`,
    },
    why: (r) =>
      `${componentNamesList(r.sensorNames, "Your sensor")} provides the measurements that drive decisions in \"${r.projectTitle}\"; uncalibrated or noisy readings make every later test unreliable.`,
    activity: (r, tasks) =>
      practiceTask(tasks, `Take ten readings at two known reference conditions and record the average, minimum, and maximum. Compare them with the expected values.`),
  },
  {
    id: "motor-drivers",
    concept: "Motor drivers and H-bridges",
    prerequisites: ["circuit-fundamentals", "voltage-current-power"],
    difficulty: "intermediate",
    roles: ["motor-driver", "motor", "servo"],
    explanations: {
      beginner: () =>
        `A microcontroller pin can only supply a tiny current, so it cannot power a motor directly. A motor driver is a power switch that takes a small control signal and sends a larger current from the motor supply to the motor. It can change direction and use PWM for speed. The driver must be rated for the motor's stall current, and logic ground and motor ground must be connected correctly.`,
      intermediate: () =>
        `An H-bridge switches the motor supply across the windings in either direction. Keep the logic supply (VCC) and motor supply (VM) separate and within their datasheet ranges, enable standby or control pins as documented, and check continuous and peak channel current against the motor's running and stall current. Add decoupling and watch driver temperature; PWM frequency and duty cycle set speed and torque.`,
      advanced: () =>
        `Analyze driver losses, thermal resistance, recirculation paths, and stall transients. Select current limiting or a larger driver when stall current exceeds peak rating, and account for back-EMF and supply sag during direction changes. Verify gate/enable behavior, PWM frequency limits, and measured motor current with a meter or current probe under load; document assumptions about friction and load torque.`,
    },
    why: (r) =>
      `${componentNamesList(r.motorNames, "Your actuators")} in \"${r.projectTitle}\" need a driver that can supply their current safely under the controller's logic voltage.`,
    activity: (r, tasks) =>
      practiceTask(tasks, `With the motor uncoupled from the mechanism, test forward, reverse, and one slow PWM speed using the driver's documented control pins.`),
  },
  {
    id: "torque-friction-stability",
    concept: "Torque, friction, and stability",
    prerequisites: [],
    difficulty: "intermediate",
    roles: ["motor", "servo", "wheel", "mechanical"],
    categories: ["chassis", "frame", "wheel", "dc-motor", "servo-motor"],
    explanations: {
      beginner: () =>
        `Torque is a turning force. A heavier robot or a larger wheel needs more torque to move and turn. Friction is the resistance between surfaces, such as a wheel and the floor or a shaft and its bearing. Stability means the design does not tip over easily, which depends on where the weight sits. Test gently at low power before running fast.`,
      intermediate: () =>
        `Torque equals force times distance from the pivot, and gear ratio trades output speed for torque. Compare the motor's torque at the wheel with the force needed to accelerate and climb, and check that traction is sufficient but not excessive. Place mass low and near the center to improve stability, and reduce friction by aligning shafts and using suitable bearings.`,
      advanced: () =>
        `Model the drive as torque, inertia, and traction constraints: wheel torque = motor torque × gear ratio × efficiency, reduced by rolling resistance and grade. Compute static stability margins with the center of mass inside the support polygon, and consider dynamic effects during acceleration and turning. Optimize mass distribution and gearing against speed and energy use, then validate with controlled tests.`,
    },
    why: (r) =>
      `The moving parts of \"${r.projectTitle}\" must produce enough torque without slipping, binding, or tipping, especially with ${componentNamesList([...r.motorNames, ...r.mechanicalNames].slice(0, 2), "the selected motion parts")}.`,
    activity: () =>
      `Measure the mass of your assembly and check the wheel/shaft mounting. Run the mechanism at low power and observe where it slips, binds, or leans.`,
  },
  {
    id: "mechanical-mounting",
    concept: "Mechanical mounting and alignment",
    prerequisites: [],
    difficulty: "beginner",
    roles: ["wheel", "mechanical"],
    categories: ["chassis", "frame", "wheel", "bearing", "shaft", "fastener", "structural-material", "mechanical-linkage", "gear"],
    explanations: {
      beginner: () =>
        `Mounting means attaching parts so they stay in place and line up. A wheel hub must match the motor shaft diameter and shape (round or D-shaped). Use screws or zip ties for a test fit, and check that moving parts do not rub. Align shafts before tightening so the parts turn smoothly by hand.`,
      intermediate: () =>
        `Match shaft and bore diameters, shaft type, and fastener sizes from the component data. Use bearings to support shafts and keep loads off motor gearboxes; check clearance around moving parts and ensure fasteners cannot vibrate loose. Design brackets for assembly and adjustment, and test by turning the mechanism by hand with power off before adding power.`,
      advanced: () =>
        `Specify fits, tolerances, and load paths so loads bypass sensitive components such as gearboxes and sensor packages. Consider stiffness, mass, vibration, and manufacturability; verify hole alignment and bearing preload during dry-fit assembly. Document assumptions about tolerances and inspect for binding or play before powered tests.`,
    },
    why: (r) =>
      `Parts in \"${r.projectTitle}\" must stay aligned and attached; poor mounting causes friction, slipping, and unreliable sensor readings.`,
    activity: (r, tasks) =>
      practiceTask(tasks, `Dry-fit the shaft, hub or bearing, and fasteners with power off. Turn the assembly by hand and check for wobble, rubbing, or slipping.`),
  },
  {
    id: "testing-measurement",
    concept: "Testing, measurement, and calibration",
    prerequisites: [],
    difficulty: "beginner",
    explanations: {
      beginner: () =>
        `Testing means checking one thing at a time against a clear success rule. Write down what you expect, measure it, and record what actually happened. Use simple instruments such as a multimeter or ruler. If a test fails, check power, ground, and wiring before changing code or parts. Testing each small part early makes big problems easier to find.`,
      intermediate: () =>
        `Write a short test procedure with pass/fail criteria, expected observations, and steps to isolate the subsystem. Change one variable at a time, repeat trials, and record raw values rather than only pass/fail. After any component or configuration change, re-run the affected tests and compare with earlier results.`,
      advanced: () =>
        `Define verification against requirements with measurable thresholds, uncertainty, and boundary conditions. Test worst-case loads and environmental inputs where practical, separate measurement error from system error, and keep results traceable to the build revision. Use automated logging when it reduces transcription error, and document assumptions that the test does not cover.`,
    },
    why: (r) =>
      `Each stage of \"${r.projectTitle}\" needs evidence that it works before the next dependent task starts.`,
    activity: (r, tasks) =>
      practiceTask(tasks, `Write one sentence: \"The test passes if ___.\" Then measure and record the actual value.`),
  },
  {
    id: "conditional-logic",
    concept: "Conditional logic and control flow",
    prerequisites: ["microcontroller-basics"],
    difficulty: "beginner",
    roles: ["controller"],
    pattern: /\b(threshold|condition|alert|trigger|control|logic|if\b|state|automati\w*|beep|buzzer)\b/i,
    explanations: {
      beginner: () =>
        `Conditional logic lets a program choose what to do: \"if the reading is below the threshold, turn on the buzzer; otherwise keep it off.\" A threshold is the value where behavior changes. Test both sides of the threshold and remember that noisy readings can make it flicker.`,
      intermediate: () =>
        `Use clear conditions, loops, and small state variables instead of deeply nested code. Add hysteresis or debounce around thresholds to avoid chatter, handle sensor timeouts, and keep timing non-blocking where possible. Test each branch and boundary value, and record thresholds as design parameters rather than hidden numbers.`,
      advanced: () =>
        `Structure control as explicit states or a control loop with defined inputs, outputs, and failure handling. Consider latency, jitter, saturation, and recovery behavior; judge whether filtering or hysteresis is justified by noise data. Make thresholds configurable, test boundary and fault cases, and state assumptions about sampling rate and timing determinism.`,
    },
    why: (r) =>
      `The program for \"${r.projectTitle}\" must turn sensor readings into reliable actions without flickering or missing edge cases.`,
    activity: () =>
      `Write the decision rule in plain words, then test it with values just below, at, and just above the threshold.`,
  },
  {
    id: "motion-and-navigation",
    concept: "Motion control and navigation behavior",
    prerequisites: ["motor-drivers", "conditional-logic"],
    difficulty: "intermediate",
    roles: ["motor", "servo", "wheel"],
    pattern: /\b(rover|navigat\w*|obstacle|line[- ]follow\w*|autonom\w*|drive|turn\w*|motion|steer\w*)\b/i,
    explanations: {
      beginner: () =>
        `Navigation means deciding how the project should move based on what it senses. A simple behavior is a loop: sense, decide, then act. For example, drive forward, and if an obstacle is close, stop and turn. Test at low speed and lift the wheels when you first test motor directions.`,
      intermediate: () =>
        `Break behavior into sense → decide → act steps and tune one parameter at a time. Differential-drive robots turn by changing the relative speed of two wheels; turning radius depends on speed difference and wheel spacing. Obstacle thresholds, loop timing, and sensor noise all affect reliability. Test each behavior in a controlled area and log decisions.`,
      advanced: () =>
        `Model the sense-decide-act loop with explicit latency, sampling, and actuator saturation. Analyze kinematics and closed-loop trade-offs (speed vs stability, responsiveness vs noise), and address odometry drift or sensor uncertainty where they limit performance. Validate with structured scenarios and conservative speed/power limits, and state assumptions about surface friction and environment.`,
    },
    why: (r) =>
      `\"${r.projectTitle}\" turns sensor inputs into motion; controlled behavior depends on reliable drivers, thresholds, and staged testing.`,
    activity: () =>
      `Lift the project so the wheels are off the table, test forward and turn commands, then place it on the floor at low speed and observe one behavior at a time.`,
  },
  {
    id: "system-integration",
    concept: "System integration and debugging",
    prerequisites: ["circuit-fundamentals", "testing-measurement"],
    difficulty: "intermediate",
    explanations: {
      beginner: () =>
        `Integration means joining subsystems that already work on their own. Do it in small steps: add one connection, test, then add the next. Keep a common ground, disconnect power while wiring, and change one thing at a time when something fails. Compare the actual connection with the project's component relationship map and documentation.`,
      intermediate: () =>
        `Define the interfaces between subsystems (power, ground, signals, timing) and integrate in dependency order. Check compatibility conditions and missing specifications before powering the full system, and keep a simple log of symptoms and changes. If a test fails, isolate the smallest subsystem or connection that reproduces it and re-run the affected checks.`,
      advanced: () =>
        `Treat integration as interface verification: check voltage/current margins, logic compatibility, timing, and fault propagation across subsystem boundaries. Bring the system up in controlled stages with observability (test points, serial logs) and configuration control tied to blueprint revision. Record deviations, roll back when assumptions fail, and trace each verification back to requirements.`,
    },
    why: (r) =>
      `The subsystems in \"${r.projectTitle}\" must work together, and the build plan's integration tasks check every cross-subsystem connection.`,
    activity: (r, tasks) =>
      practiceTask(tasks, `Pick one cross-subsystem connection, verify it with power off, then power only those parts and observe the result.`),
  },
  {
    id: "engineering-tradeoffs",
    concept: "Engineering trade-offs and assumptions",
    prerequisites: ["engineering-requirements"],
    difficulty: "advanced",
    explanations: {
      beginner: () =>
        `A trade-off means gaining one thing by giving up another, such as choosing a cheaper part that is slower or a stronger frame that is heavier. Engineers write down why they chose an option and what they gave up. Look back at your constraints before changing the design.`,
      intermediate: () =>
        `Engineering choices balance cost, time, performance, reliability, and safety. Compare options against the project requirements, identify which constraint is tightest, and keep a short decision record: option, reason, and remaining risk. When a part or budget changes, revisit the decisions it affects instead of redoing everything.`,
      advanced: () =>
        `Frame design as constrained optimization under uncertainty: distinguish objectives from hard constraints, examine sensitivity and Pareto trade-offs, and state model limitations explicitly. Changes should propagate through impact analysis to affected tasks, tests, feasibility, and learning requirements while preserving valid work. Record assumptions so later verification can confirm or reject them.`,
    },
    why: (r) =>
      `Design changes in \"${r.projectTitle}\" affect cost, performance, and risk; recording trade-offs makes those effects reviewable.`,
    activity: () =>
      `For one decision in your build plan, write the option you chose, why, what it costs, and what could go wrong. Revisit it after your first test.`,
  },
];

/* -------------------------------------------------------------------------- */
/* Challenge-derived learning requirements                                    */
/* -------------------------------------------------------------------------- */

const CHALLENGE_CONCEPT_HINTS: Array<{ pattern: RegExp; conceptId: string }> = [
  { pattern: /\b(reading|noise|averag\w*|median|calibrat\w*|sensor|measure\w*)\b/i, conceptId: "sensor-input" },
  { pattern: /\b(wiring|circuit|solder\w*|power|ground|voltage)\b/i, conceptId: "circuit-fundamentals" },
  { pattern: /\b(program\w*|code|coding|logic|threshold|algorithm|control)\b/i, conceptId: "conditional-logic" },
  { pattern: /\b(motor|torque|friction|stability|mount\w*|mechanical|chassis)\b/i, conceptId: "torque-friction-stability" },
  { pattern: /\b(integrat\w*|debug\w*|test\w*)\b/i, conceptId: "system-integration" },
  { pattern: /\b(communicat\w*|i2c|spi|uart|wireless|wifi|bluetooth)\b/i, conceptId: "communication-protocols" },
];

function cleanText(value: string): string {
  return value.trim().replace(/\s+/g, " ");
}

function conceptNameFor(id: string): string | null {
  return CONCEPTS.find((concept) => concept.id === id)?.concept ?? null;
}

/* -------------------------------------------------------------------------- */
/* Task matching helpers                                                      */
/* -------------------------------------------------------------------------- */

function taskMatchesConcept(task: BuildTask, def: ConceptDefinition, ctx: LearningContext): boolean {
  const roleByComponentId = new Map(
    ctx.components.map((component) => [component.project.id, component.role]),
  );
  if (def.roles && task.requiredComponents.some((id) => {
    const role = roleByComponentId.get(id);
    return role != null && def.roles!.includes(role);
  })) {
    return true;
  }
  if (def.protocols) {
    const normalized = def.protocols.map((protocol) => protocol.toLowerCase());
    if (normalized.some((protocol) => ctx.protocols.map((item) => item.toLowerCase()).includes(protocol))) {
      const taskRole = task.primaryComponentId
        ? roleByComponentId.get(task.primaryComponentId)
        : null;
      if (
        taskRole === "controller" ||
        taskRole === "sensor" ||
        taskRole === "communication" ||
        taskRole === "servo" ||
        task.scope === "integration" ||
        task.scope === "final-test" ||
        task.scope === "verify"
      ) {
        return true;
      }
    }
  }
  if (def.pattern) {
    const haystack = `${task.title} ${task.description} ${task.purpose} ${task.instructions.join(" ")} ${task.completionCriteria.join(" ")}`;
    if (def.pattern.test(haystack)) return true;
  }
  if (def.categories) {
    const categories = new Set(
      ctx.components
        .filter((component) => component.catalog != null)
        .map((component) => component.catalog!.category),
    );
    if ([...categories].some((category) => def.categories!.includes(category))) {
      const roleMatches = task.requiredComponents.some((id) => {
        const role = roleByComponentId.get(id);
        return role != null && (def.roles ?? []).includes(role);
      });
      if (roleMatches) return true;
    }
  }
  return false;
}

function addScopeLinks(def: ConceptDefinition, ctx: LearningContext): string[] {
  const ids: string[] = [];
  for (const task of ctx.tasks) {
    if (def.id === "engineering-requirements" && task.scope === "prepare" && /requirement/i.test(task.title)) {
      ids.push(task.id);
    }
    if (def.id === "component-identification" && task.scope === "prepare" && /inspect|organize|component/i.test(task.title)) {
      ids.push(task.id);
    }
    if (def.id === "testing-measurement" && (task.scope === "verify" || task.scope === "final-test" || task.scope === "integration")) {
      ids.push(task.id);
    }
    if (def.id === "system-integration" && (task.scope === "integration" || task.scope === "final-test")) {
      ids.push(task.id);
    }
    if (def.id === "engineering-tradeoffs" && task.scope === "final-test") {
      ids.push(task.id);
    }
  }
  return ids;
}

/* -------------------------------------------------------------------------- */
/* Main pathway builder                                                       */
/* -------------------------------------------------------------------------- */

export function buildLearningPathway(ctx: LearningContext): LearningRequirement[] {
  const render = makeRenderContext(ctx);
  const selectedIds = new Set<string>();

  const addConcept = (id: string) => selectedIds.add(id);

  // Always-relevant concepts tied to the deterministic task structure.
  if (ctx.tasks.some((task) => task.scope === "prepare")) {
    addConcept("engineering-requirements");
    addConcept("component-identification");
  }
  if (ctx.tasks.length > 0) addConcept("testing-measurement");
  if (ctx.tasks.some((task) => task.scope === "integration" || task.scope === "final-test")) {
    addConcept("system-integration");
  }
  if (ctx.experienceLevel === "advanced") addConcept("engineering-tradeoffs");

  // Component role, category, and protocol triggers.
  for (const def of CONCEPTS) {
    if (def.roles && ctx.components.some((component) => def.roles!.includes(component.role))) {
      addConcept(def.id);
    }
    if (def.exactComponentIds && ctx.components.some((component) => def.exactComponentIds!.includes(component.project.catalogComponentId ?? ""))) {
      addConcept(def.id);
    }
    if (def.categories && ctx.components.some((component) => component.catalog != null && def.categories!.includes(component.catalog.category))) {
      addConcept(def.id);
    }
    if (def.protocols && def.protocols.some((protocol) => ctx.protocols.includes(protocol))) {
      addConcept(def.id);
    }
    if (def.pattern && def.pattern.test(ctx.scopeText)) {
      addConcept(def.id);
    }
  }

  // Do not add every electrical concept for a trivial purely mechanical project.
  if (!ctx.components.some((component) => ["controller", "sensor", "power-source", "regulator", "charger", "motor-driver", "motor", "servo", "communication", "passive"].includes(component.role))) {
    selectedIds.delete("circuit-fundamentals");
    selectedIds.delete("voltage-current-power");
  }

  // Close prerequisites, then keep only concepts whose prerequisites are also present.
  let changed = true;
  while (changed) {
    changed = false;
    for (const id of [...selectedIds]) {
      const def = CONCEPTS.find((concept) => concept.id === id);
      if (!def) continue;
      for (const prerequisite of def.prerequisites) {
        if (!selectedIds.has(prerequisite)) {
          selectedIds.add(prerequisite);
          changed = true;
        }
      }
    }
  }

  const conceptDefs = CONCEPTS.filter((concept) => selectedIds.has(concept.id));

  // Order concepts so prerequisites come first (DFS), stable by definition order.
  const orderedIds: string[] = [];
  const state = new Map<string, 0 | 1 | 2>();
  const visit = (id: string) => {
    if (state.get(id) === 2 || state.get(id) === 1) return;
    state.set(id, 1);
    const def = conceptDefs.find((concept) => concept.id === id);
    if (def) {
      for (const prerequisite of def.prerequisites) {
        if (selectedIds.has(prerequisite)) visit(prerequisite);
      }
    }
    state.set(id, 2);
    orderedIds.push(id);
  };
  const definitionOrder = new Map(CONCEPTS.map((concept, index) => [concept.id, index]));
  for (const def of [...conceptDefs].sort((a, b) => (definitionOrder.get(a.id) ?? 0) - (definitionOrder.get(b.id) ?? 0))) {
    visit(def.id);
  }

  const taskOrder = new Map(ctx.tasks.map((task, index) => [task.id, index]));
  const requirements: LearningRequirement[] = [];
  const usedIds = new Set<string>();
  const usedConcepts = new Set<string>();

  for (const id of orderedIds) {
    const def = CONCEPTS.find((concept) => concept.id === id);
    if (!def) continue;
    const relatedSet = new Set<string>();
    for (const task of ctx.tasks) {
      if (taskMatchesConcept(task, def, ctx)) relatedSet.add(task.id);
    }
    for (const taskId of addScopeLinks(def, ctx)) relatedSet.add(taskId);
    if (relatedSet.size === 0 && ctx.tasks.length > 0) {
      const fallback =
        ctx.tasks.find((task) => task.scope === "final-test") ??
        ctx.tasks.find((task) => task.scope === "verify") ??
        ctx.tasks[0];
      relatedSet.add(fallback.id);
    }
    const relatedTaskIds = [...relatedSet].sort((a, b) => (taskOrder.get(a) ?? 0) - (taskOrder.get(b) ?? 0));
    const relatedTitles = relatedTaskIds
      .map((taskId) => ctx.tasks.find((task) => task.id === taskId)?.title ?? "")
      .filter(Boolean);
    const relatedStageIds = unique(
      relatedTaskIds
        .map((taskId) => ctx.tasks.find((task) => task.id === taskId)?.stageId ?? "")
        .filter(Boolean),
    );
    const prerequisiteConcepts = def.prerequisites
      .map((prereqId) => conceptNameFor(prereqId))
      .filter((name): name is string => name != null);

    let requirementId = `learn-${def.id}`;
    if (usedIds.has(requirementId)) {
      let suffix = 2;
      while (usedIds.has(`${requirementId}-${suffix}`)) suffix += 1;
      requirementId = `${requirementId}-${suffix}`;
    }
    usedIds.add(requirementId);
    usedConcepts.add(def.concept.toLowerCase());

    requirements.push({
      id: requirementId,
      order: requirements.length + 1,
      concept: def.concept,
      explanation: def.explanations[ctx.experienceLevel](render),
      whyItMatters: def.why(render),
      prerequisiteConceptIds: def.prerequisites.filter((prereqId) => selectedIds.has(prereqId)),
      prerequisiteConcepts,
      suggestedActivity: def.activity(render, relatedTitles),
      relatedTaskIds,
      relatedStageIds,
      difficulty: def.difficulty,
      source: "concept",
    });
  }

  // Project-specific challenge concepts from the engineering analysis.
  const challenges = ctx.analysis?.challenges ?? [];
  for (const challenge of challenges) {
    for (const rawSkill of challenge.whatToLearn) {
      const skill = cleanText(rawSkill);
      if (!skill) continue;
      const lower = skill.toLowerCase();
      const alreadyCovered = [...usedConcepts].some(
        (concept) => concept === lower || concept.includes(lower) || lower.includes(concept),
      );
      if (alreadyCovered) continue;

      const subsystemMatch = ctx.subsystems.find(
        (subsystem) => subsystem.name.toLowerCase() === challenge.subsystem.toLowerCase(),
      );
      const hint = CHALLENGE_CONCEPT_HINTS.find((item) => item.pattern.test(skill));
      const hintRequirement = hint
        ? requirements.find((requirement) => requirement.id === `learn-${hint.conceptId}`)
        : null;
      const relatedSet = new Set<string>();
      for (const task of ctx.tasks) {
        if (
          subsystemMatch &&
          task.subsystemId === subsystemMatch.id &&
          (task.scope === "component" || task.scope === "verify" || task.scope === "stage")
        ) {
          relatedSet.add(task.id);
        }
      }
      if (relatedSet.size === 0) {
        const textTarget = `${challenge.title} ${challenge.description} ${skill}`.toLowerCase();
        for (const task of ctx.tasks) {
          if (`${task.title} ${task.instructions.join(" ")}`.toLowerCase().includes(challenge.title.toLowerCase())) {
            relatedSet.add(task.id);
          }
        }
        if (relatedSet.size === 0 && textTarget.trim()) {
          const fallback =
            ctx.tasks.find((task) => task.scope === "final-test") ??
            ctx.tasks.find((task) => task.scope === "verify") ??
            ctx.tasks[0];
          if (fallback) relatedSet.add(fallback.id);
        }
      }
      const relatedTaskIds = [...relatedSet].sort((a, b) => (taskOrder.get(a) ?? 0) - (taskOrder.get(b) ?? 0));
      if (relatedTaskIds.length === 0) continue;
      const relatedTitles = relatedTaskIds
        .map((taskId) => ctx.tasks.find((task) => task.id === taskId)?.title ?? "")
        .filter(Boolean);
      const relatedStageIds = unique(
        relatedTaskIds
          .map((taskId) => ctx.tasks.find((task) => task.id === taskId)?.stageId ?? "")
          .filter(Boolean),
      );
      const difficulty: ExperienceLevel =
        /\b(pid|kalman|fusion|wireless|rf|composite|optimiz\w*|control\s+theory)\b/i.test(skill)
          ? "advanced"
          : /\b(averag\w*|median|calibrat\w*|measure\w*|record\w*|wiring|mount\w*|threshold)\b/i.test(skill)
            ? "beginner"
            : "intermediate";

      let explanation: string;
      if (hint && hintRequirement) {
        // Reuse the concept explanation style, then tie it to the specific challenge.
        const tailored =
          ctx.experienceLevel === "beginner"
            ? `This skill helps you handle \"${challenge.title}\" in the ${challenge.subsystem} subsystem. `
            : ctx.experienceLevel === "intermediate"
              ? `You need this for \"${challenge.title}\" because ${challenge.whyItMatters} `
              : `This concept supports \"${challenge.title}\". Treat the subsystem behavior as a constraint to verify, and state assumptions before trusting a model. `;
        explanation = `${tailored}${hintRequirement.explanation}`;
      } else if (ctx.experienceLevel === "beginner") {
        explanation = `\"${skill}\" is a practical skill for the ${challenge.subsystem} part of \"${ctx.projectTitle}\". It means doing the step carefully, checking the result with a simple measurement, and writing down what you observe. Start with a small test before using it in the full system.`;
      } else if (ctx.experienceLevel === "intermediate") {
        explanation = `\"${skill}\" matters for \"${challenge.title}\": ${challenge.whyItMatters} Approach it as a repeatable procedure: define what a good result looks like, test it in isolation, and compare the observed result with the expected one before integrating it.`;
      } else {
        explanation = `\"${skill}\" is part of the verification strategy for \"${challenge.title}\". Define measurable acceptance criteria, identify the assumptions that could invalidate the result, and test boundary conditions. Record the outcome so later changes can be evaluated for impact rather than re-derived.`;
      }

      const relatedTitlesForActivity = relatedTitles;
      const suggestedActivity =
        challenge.approaches[0] != null
          ? `Practice approach: ${challenge.approaches[0]} Then apply it in \"${relatedTitlesForActivity[0] ?? "the related task"}\".`
          : `Before \"${relatedTitlesForActivity[0] ?? "the related task"}\", practice this step on its own and write down the observed result.`;
      let requirementId = `learn-challenge-${requirements.length + 1}`;
      let suffix = 2;
      while (usedIds.has(requirementId)) {
        requirementId = `learn-challenge-${requirements.length + 1}-${suffix}`;
        suffix += 1;
      }
      usedIds.add(requirementId);
      usedConcepts.add(lower);
      const prerequisiteIds = [...new Set(["learn-testing-measurement", ...(hintRequirement ? [hintRequirement.id] : [])])].filter(
        (id) => requirements.some((requirement) => requirement.id === id),
      );
      requirements.push({
        id: requirementId,
        order: requirements.length + 1,
        concept: skill,
        explanation,
        whyItMatters: `Your project analysis lists \"${challenge.title}\" under ${challenge.subsystem}: ${challenge.whyItMatters}`,
        prerequisiteConceptIds: prerequisiteIds,
        prerequisiteConcepts: prerequisiteIds
          .map((id) => requirements.find((requirement) => requirement.id === id)?.concept ?? null)
          .filter((name): name is string => name != null),
        suggestedActivity,
        relatedTaskIds,
        relatedStageIds,
        difficulty,
        source: "challenge",
      });
      if (requirements.length >= 24) break;
    }
    if (requirements.length >= 24) break;
  }

  // Final deterministic ordering by related task position, then existing order.
  const sorted = [...requirements]
    .map((requirement, index) => ({
      requirement,
      index,
      firstTask: Math.min(
        ...requirement.relatedTaskIds.map((taskId) => taskOrder.get(taskId) ?? Number.MAX_SAFE_INTEGER),
      ),
    }))
    .sort((a, b) => {
      // Keep prerequisite concepts first when both are selected.
      const aIsPrereqOfB = b.requirement.prerequisiteConceptIds.includes(a.requirement.id);
      const bIsPrereqOfA = a.requirement.prerequisiteConceptIds.includes(b.requirement.id);
      if (aIsPrereqOfB) return -1;
      if (bIsPrereqOfA) return 1;
      return a.firstTask - b.firstTask || a.index - b.index;
    })
    .map((entry) => entry.requirement);

  return sorted.map((requirement, index) => ({
    ...requirement,
    order: index + 1,
  }));
}

/** Attach learning requirement IDs to each task from the generated pathway. */
export function attachLearningToTasks(
  tasks: BuildTask[],
  learningPathway: LearningRequirement[],
): BuildTask[] {
  const byTask = new Map<string, string[]>();
  for (const requirement of learningPathway) {
    for (const taskId of requirement.relatedTaskIds) {
      const list = byTask.get(taskId) ?? [];
      list.push(requirement.id);
      byTask.set(taskId, list);
    }
  }
  return tasks.map((task) => ({
    ...task,
    learningRequirementIds: byTask.get(task.id) ?? [],
  }));
}

export function catalogRoleForComponent(
  component: ProjectComponent,
  catalog: CatalogComponent | null,
): ComponentRole {
  if (catalog) return getComponentRole(catalog.category);
  const text = `${component.name} ${component.category} ${component.purpose}`.toLowerCase();
  if (/\b(microcontroller|arduino|pico|esp32|board|controller)\b/.test(text)) return "controller";
  if (/\b(battery|batteries|lipo|li-ion|power supply|psu)\b/.test(text)) return "power-source";
  if (/\b(regulator|buck|boost|ldo)\b/.test(text)) return "regulator";
  if (/\b(charger|charging)\b/.test(text)) return "charger";
  if (/\b(motor driver|h-bridge|driver)\b/.test(text)) return "motor-driver";
  if (/\b(servo)\b/.test(text)) return "servo";
  if (/\b(motor|gearmotor)\b/.test(text)) return "motor";
  if (/\b(wheel|hub)\b/.test(text)) return "wheel";
  if (/\b(sensor|probe|detector|module)\b/.test(text) && component.category !== "electronics") return "sensor";
  if (/\b(wire|jumper|cable|resistor|capacitor|transistor|connector)\b/.test(text)) return "passive";
  if (component.category === "sensors") return "sensor";
  if (component.category === "actuators") return "motor";
  if (component.category === "mechanical" || component.category === "structural") return "mechanical";
  if (component.category === "power") return "power-source";
  if (component.category === "electronics") return "controller";
  return "other";
}

export function emptyLearningContext(
  partial: Partial<LearningContext> & Pick<LearningContext, "projectTitle" | "experienceLevel">,
): LearningContext {
  return {
    objective: "",
    desiredOutcome: "",
    subsystems: [],
    components: [],
    protocols: [],
    requiredSkills: [],
    analysis: null,
    stages: [],
    tasks: [],
    projectText: "",
    scopeText: "",
    ...partial,
  };
}

