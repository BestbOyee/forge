import type {
  CatalogCategory,
  CatalogDiscipline,
  CatalogGroup,
  ComponentRole,
} from "@/types/catalog";

export const CATALOG_DISCIPLINE_LABELS: Record<CatalogDiscipline, string> = {
  electronics: "Electronics",
  robotics: "Robotics",
  "power-systems": "Power Systems",
  mechanical: "Mechanical Engineering",
  aerospace: "Aerospace Engineering",
  environmental: "Environmental Engineering",
};

export const CATALOG_CATEGORIES: CatalogCategory[] = [
  /* Electronics */
  {
    id: "microcontroller",
    label: "Microcontrollers",
    disciplines: ["electronics"],
    description: "Chips and boards that run control code: sensing, decisions, and outputs.",
  },
  {
    id: "development-board",
    label: "Development boards",
    disciplines: ["electronics", "robotics", "environmental"],
    description: "Ready-to-program boards with power, pins, and programming connectors.",
  },
  {
    id: "sensor",
    label: "Sensors",
    disciplines: ["electronics", "robotics"],
    description: "General-purpose sensing modules that convert a physical quantity into a signal.",
  },
  {
    id: "motor-driver",
    label: "Motor drivers",
    disciplines: ["electronics", "robotics"],
    description: "Power stages that let a low-current controller drive motors safely.",
  },
  {
    id: "voltage-regulator",
    label: "Voltage regulators",
    disciplines: ["electronics", "power-systems"],
    description: "Circuits that convert one DC voltage to a stable lower voltage.",
  },
  {
    id: "resistor",
    label: "Resistors",
    disciplines: ["electronics"],
    description: "Limit current, divide voltage, and pull signal lines to a known level.",
  },
  {
    id: "capacitor",
    label: "Capacitors",
    disciplines: ["electronics"],
    description: "Store small amounts of energy for filtering, decoupling, and timing.",
  },
  {
    id: "transistor",
    label: "Transistors",
    disciplines: ["electronics"],
    description: "Electronic switches and amplifiers used to control larger currents.",
  },
  {
    id: "connector",
    label: "Connectors and wiring",
    disciplines: ["electronics"],
    description: "Plugs, headers, and jumper wires that join components electrically.",
  },
  {
    id: "communication-module",
    label: "Communication modules",
    disciplines: ["electronics"],
    description: "Wireless or wired links such as Wi-Fi, Bluetooth, and serial transceivers.",
  },
  {
    id: "single-board-computer",
    label: "Single-board computers",
    group: "electronics",
    disciplines: ["electronics", "robotics"],
    description: "Full computers on a small board for vision, data logging, and connected projects.",
  },
  {
    id: "display",
    label: "Displays",
    group: "electronics",
    disciplines: ["electronics"],
    description: "Small screens and indicator modules that show readings and status.",
  },
  {
    id: "diode",
    label: "Diodes",
    group: "electronics",
    disciplines: ["electronics"],
    description: "Semiconductor devices that conduct in one direction for rectification and protection.",
  },
  {
    id: "led",
    label: "LEDs",
    group: "electronics",
    disciplines: ["electronics"],
    description: "Light-emitting diodes used for status indication and illumination.",
  },
  {
    id: "level-shifter",
    label: "Logic level shifters",
    group: "electronics",
    disciplines: ["electronics"],
    description: "Interface boards that translate digital signals between voltage levels.",
  },
  {
    id: "adc-dac",
    label: "ADC and DAC modules",
    group: "electronics",
    disciplines: ["electronics"],
    description: "Analog-to-digital and digital-to-analog converters for mixed-signal projects.",
  },
  {
    id: "breadboard",
    label: "Breadboards and prototyping",
    group: "electronics",
    disciplines: ["electronics"],
    description: "Solderless breadboards and prototyping boards for temporary and permanent circuits.",
  },

  /* Robotics */
  {
    id: "dc-motor",
    label: "DC motors",
    disciplines: ["robotics"],
    description: "Rotary motors driven by DC voltage through a motor driver.",
  },
  {
    id: "servo-motor",
    label: "Servo motors",
    disciplines: ["robotics"],
    description: "Motors with position feedback, controlled by a PWM signal.",
  },
  {
    id: "stepper-motor",
    label: "Stepper motors",
    disciplines: ["robotics"],
    description: "Motors that move in discrete steps for precise positioning.",
  },
  {
    id: "wheel",
    label: "Wheels",
    disciplines: ["robotics", "mechanical"],
    description: "Wheels and hubs that attach to a motor shaft for rolling motion.",
  },
  {
    id: "motor-controller",
    label: "Motor controllers",
    disciplines: ["robotics", "electronics"],
    description: "Complete controller boards that drive motors and manage current.",
  },
  {
    id: "actuator",
    label: "Actuators",
    disciplines: ["robotics"],
    description: "Devices that produce motion or force, such as linear actuators.",
  },
  {
    id: "encoder",
    label: "Encoders",
    disciplines: ["robotics"],
    description: "Sensors that measure rotation speed or position.",
  },
  {
    id: "chassis",
    label: "Chassis components",
    disciplines: ["robotics", "mechanical"],
    description: "Structural parts that hold a robot together.",
  },
  {
    id: "gripper",
    label: "Robotic grippers",
    disciplines: ["robotics"],
    description: "Mechanisms that grasp and release objects.",
  },

  /* Power Systems */
  {
    id: "battery",
    label: "Batteries",
    disciplines: ["power-systems"],
    description: "Portable electrochemical energy storage.",
  },
  {
    id: "battery-management",
    label: "Battery management",
    disciplines: ["power-systems"],
    description: "Circuits that protect cells and balance charge.",
  },
  {
    id: "power-supply",
    label: "Power supplies",
    disciplines: ["power-systems", "electronics"],
    description: "Mains or bench supplies that provide a regulated DC voltage.",
  },
  {
    id: "charging-module",
    label: "Charging modules",
    disciplines: ["power-systems", "electronics"],
    description: "Circuits that safely charge rechargeable batteries.",
  },
  {
    id: "power-distribution",
    label: "Power distribution",
    disciplines: ["power-systems"],
    description: "Switches, fuses, and distribution boards for DC power.",
  },

  /* Mechanical Engineering */
  {
    id: "structural-material",
    label: "Structural materials",
    disciplines: ["mechanical", "aerospace"],
    description: "Sheet, wood, plastic, and metal stock for frames and mounts.",
  },
  {
    id: "bearing",
    label: "Bearings",
    disciplines: ["mechanical"],
    description: "Components that support rotating shafts with low friction.",
  },
  {
    id: "gear",
    label: "Gears",
    disciplines: ["mechanical"],
    description: "Toothed wheels that change speed, torque, or direction.",
  },
  {
    id: "shaft",
    label: "Shafts",
    disciplines: ["mechanical"],
    description: "Rods that transmit rotation between components.",
  },
  {
    id: "fastener",
    label: "Fasteners",
    disciplines: ["mechanical"],
    description: "Bolts, nuts, and screws that hold assemblies together.",
  },
  {
    id: "frame",
    label: "Frames",
    disciplines: ["mechanical"],
    description: "Extrusions and frame members that carry structural loads.",
  },
  {
    id: "mechanical-linkage",
    label: "Mechanical linkages",
    group: "mechanical",
    disciplines: ["mechanical"],
    description: "Arms, pivots, and joints that transmit motion.",
  },
  {
    id: "pulley-belt",
    label: "Pulleys and belts",
    group: "mechanical",
    disciplines: ["mechanical", "robotics"],
    description: "Timing pulleys, belts, and related parts for transferring rotation over distance.",
  },
  {
    id: "spring",
    label: "Springs",
    group: "mechanical",
    disciplines: ["mechanical"],
    description: "Compression, extension, and torsion springs for storing and returning energy.",
  },
  {
    id: "linear-motion",
    label: "Linear motion",
    group: "mechanical",
    disciplines: ["mechanical", "robotics"],
    description: "Linear rails, lead screws, and linear bearings that guide straight movement.",
  },
  {
    id: "coupling",
    label: "Shaft couplings",
    group: "mechanical",
    disciplines: ["mechanical", "robotics"],
    description: "Couplers that join a motor shaft to a driven shaft or lead screw.",
  },
  {
    id: "bracket",
    label: "Brackets and mounts",
    group: "mechanical",
    disciplines: ["mechanical", "robotics"],
    description: "Brackets, hinges, mounting plates, and structural connectors.",
  },
  {
    id: "panel",
    label: "Panels",
    group: "structural-materials",
    disciplines: ["mechanical", "aerospace"],
    description: "Sheet panels and plates used for guards, decks, and enclosures.",
  },

  /* Aerospace Engineering */
  {
    id: "flight-controller",
    label: "Flight-control hardware",
    disciplines: ["aerospace", "electronics"],
    description: "Controllers that stabilize and guide small aircraft or rockets where legal and supervised.",
  },
  {
    id: "inertial-sensor",
    label: "Inertial measurement sensors",
    disciplines: ["aerospace", "robotics"],
    description: "Accelerometers and gyroscopes that measure motion.",
  },
  {
    id: "pressure-sensor",
    label: "Pressure sensors",
    disciplines: ["aerospace", "environmental"],
    description: "Barometric pressure sensors used for weather and altitude estimation.",
  },
  {
    id: "data-acquisition",
    label: "Data acquisition hardware",
    disciplines: ["aerospace", "electronics"],
    description: "Boards and modules that record sensor data.",
  },
  {
    id: "educational-propulsion",
    label: "Educational propulsion",
    disciplines: ["aerospace"],
    description: "Safe educational propulsion demonstrations such as water rockets or rubber-band power.",
  },
  {
    id: "propeller",
    label: "Propellers",
    group: "aerospace",
    disciplines: ["aerospace", "mechanical"],
    description: "Small-scale propellers for educational aircraft and thrust experiments.",
  },
  {
    id: "airframe",
    label: "Airframe components",
    group: "aerospace",
    disciplines: ["aerospace"],
    description: "Model aircraft and rocket structural parts for supervised educational projects.",
  },
  {
    id: "recovery",
    label: "Recovery components",
    group: "aerospace",
    disciplines: ["aerospace"],
    description: "Parachutes, shock cords, and recovery hardware for educational model rockets.",
  },

  /* Environmental Engineering */
  {
    id: "temperature-sensor",
    label: "Temperature sensors",
    disciplines: ["environmental"],
    description: "Sensors that measure air, water, or surface temperature.",
  },
  {
    id: "humidity-sensor",
    label: "Humidity sensors",
    disciplines: ["environmental"],
    description: "Sensors that measure relative humidity.",
  },
  {
    id: "air-quality-sensor",
    label: "Air-quality sensors",
    disciplines: ["environmental"],
    description: "Sensors that estimate gases, smoke, or particulates.",
  },
  {
    id: "water-quality-sensor",
    label: "Water-quality sensors",
    disciplines: ["environmental"],
    description: "Sensors that measure water properties such as turbidity.",
  },
  {
    id: "flow-sensor",
    label: "Flow sensors",
    disciplines: ["environmental"],
    description: "Sensors that measure liquid flow rate.",
  },
  {
    id: "environmental-controller",
    label: "Environmental monitoring controllers",
    group: "environmental",
    disciplines: ["environmental"],
    description: "Controllers packaged for field monitoring and data logging.",
  },
  {
    id: "pump",
    label: "Pumps",
    group: "environmental",
    disciplines: ["environmental", "mechanical"],
    description: "Small DC pumps for moving water and other fluids in monitoring systems.",
  },
  {
    id: "filtration",
    label: "Filtration media",
    group: "environmental",
    disciplines: ["environmental"],
    description: "Sediment, carbon, and membrane filters for water treatment experiments.",
  },
  {
    id: "solar-panel",
    label: "Solar panels",
    group: "environmental",
    disciplines: ["environmental", "power-systems"],
    description: "Small photovoltaic panels for solar-powered monitoring projects.",
  },
  {
    id: "support-hardware",
    label: "Supporting hardware",
    group: "tools-connectors",
    disciplines: ["mechanical", "electronics"],
    description: "Enclosures, heatsinks, fans, switches, wire management, tools, and test equipment.",
  },
];

export const CATALOG_CATEGORY_MAP: ReadonlyMap<string, CatalogCategory> = new Map(
  CATALOG_CATEGORIES.map((category) => [category.id, category]),
);

export function getCatalogCategory(id: string): CatalogCategory | null {
  return CATALOG_CATEGORY_MAP.get(id) ?? null;
}

export function getCategoryLabel(id: string): string {
  return CATALOG_CATEGORY_MAP.get(id)?.label ?? id;
}

export function categoriesForDiscipline(discipline: CatalogDiscipline | "all"): CatalogCategory[] {
  if (discipline === "all") return CATALOG_CATEGORIES;
  return CATALOG_CATEGORIES.filter((category) => category.disciplines.includes(discipline));
}

const GROUP_BY_CATEGORY: Record<string, CatalogGroup> = {
  microcontroller: "electronics",
  "development-board": "electronics",
  "single-board-computer": "electronics",
  sensor: "sensors-instrumentation",
  "motor-driver": "electronics",
  "voltage-regulator": "electronics",
  resistor: "electronics",
  capacitor: "electronics",
  transistor: "electronics",
  diode: "electronics",
  led: "electronics",
  display: "electronics",
  "level-shifter": "electronics",
  "adc-dac": "electronics",
  breadboard: "electronics",
  connector: "tools-connectors",
  "communication-module": "electronics",
  "dc-motor": "motors-actuators",
  "servo-motor": "motors-actuators",
  "stepper-motor": "motors-actuators",
  actuator: "motors-actuators",
  wheel: "robotics-motion",
  "motor-controller": "motors-actuators",
  encoder: "sensors-instrumentation",
  chassis: "robotics-motion",
  gripper: "robotics-motion",
  battery: "power-systems",
  "battery-management": "power-systems",
  "power-supply": "power-systems",
  "charging-module": "power-systems",
  "power-distribution": "power-systems",
  "solar-panel": "environmental",
  "structural-material": "structural-materials",
  panel: "structural-materials",
  bearing: "mechanical",
  gear: "mechanical",
  shaft: "mechanical",
  fastener: "mechanical",
  frame: "mechanical",
  "mechanical-linkage": "mechanical",
  "pulley-belt": "mechanical",
  spring: "mechanical",
  "linear-motion": "mechanical",
  coupling: "mechanical",
  bracket: "mechanical",
  "flight-controller": "aerospace",
  "inertial-sensor": "sensors-instrumentation",
  "pressure-sensor": "sensors-instrumentation",
  "temperature-sensor": "sensors-instrumentation",
  "humidity-sensor": "sensors-instrumentation",
  "air-quality-sensor": "sensors-instrumentation",
  "water-quality-sensor": "sensors-instrumentation",
  "flow-sensor": "sensors-instrumentation",
  "environmental-controller": "environmental",
  "data-acquisition": "electronics",
  "educational-propulsion": "aerospace",
  propeller: "aerospace",
  airframe: "aerospace",
  recovery: "aerospace",
  pump: "environmental",
  filtration: "environmental",
  "support-hardware": "tools-connectors",
};

export function getCategoryGroup(categoryId: string): CatalogGroup {
  const category = CATALOG_CATEGORY_MAP.get(categoryId);
  return category?.group ?? GROUP_BY_CATEGORY[categoryId] ?? "tools-connectors";
}

export function categoriesForGroup(group: CatalogGroup | "all"): CatalogCategory[] {
  if (group === "all") return CATALOG_CATEGORIES;
  return CATALOG_CATEGORIES.filter((category) => getCategoryGroup(category.id) === group);
}

export function getComponentGroup(component: { category: string; group?: CatalogGroup | null }): CatalogGroup {
  return component.group ?? getCategoryGroup(component.category);
}

export function getComponentSubcategory(component: { category: string; subcategory?: string | null }): string {
  return component.subcategory?.trim() || getCategoryLabel(component.category);
}

const ROLE_BY_CATEGORY: Record<string, ComponentRole> = {
  microcontroller: "controller",
  "development-board": "controller",
  "flight-controller": "controller",
  "data-acquisition": "controller",
  battery: "power-source",
  "power-supply": "power-source",
  "voltage-regulator": "regulator",
  "charging-module": "charger",
  "motor-driver": "motor-driver",
  "motor-controller": "motor-driver",
  "single-board-computer": "controller",
  "dc-motor": "motor",
  "stepper-motor": "motor",
  "servo-motor": "servo",
  wheel: "wheel",
  sensor: "sensor",
  "inertial-sensor": "sensor",
  "pressure-sensor": "sensor",
  "temperature-sensor": "sensor",
  "humidity-sensor": "sensor",
  "air-quality-sensor": "sensor",
  "water-quality-sensor": "sensor",
  "flow-sensor": "sensor",
  encoder: "sensor",
  "communication-module": "communication",
  bearing: "mechanical",
  gear: "mechanical",
  shaft: "mechanical",
  fastener: "mechanical",
  "structural-material": "mechanical",
  frame: "mechanical",
  "mechanical-linkage": "mechanical",
  chassis: "mechanical",
  resistor: "passive",
  capacitor: "passive",
  transistor: "passive",
  connector: "passive",
  diode: "passive",
  led: "passive",
  "level-shifter": "passive",
  breadboard: "passive",
  display: "other",
  "adc-dac": "other",
  "pulley-belt": "mechanical",
  spring: "mechanical",
  "linear-motion": "mechanical",
  coupling: "mechanical",
  bracket: "mechanical",
  panel: "mechanical",
  propeller: "mechanical",
  airframe: "mechanical",
  recovery: "mechanical",
  pump: "mechanical",
  filtration: "mechanical",
  "solar-panel": "power-source",
  "support-hardware": "other",
};

export function getComponentRole(category: string): ComponentRole {
  return ROLE_BY_CATEGORY[category] ?? "other";
}

export function isPeripheralRole(role: ComponentRole): boolean {
  return (
    role === "sensor" ||
    role === "communication" ||
    role === "motor-driver" ||
    role === "servo"
  );
}
