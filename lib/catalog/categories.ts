import type {
  CatalogCategory,
  CatalogDiscipline,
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
    disciplines: ["mechanical"],
    description: "Arms, pivots, and joints that transmit motion.",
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
    disciplines: ["environmental"],
    description: "Controllers packaged for field monitoring and data logging.",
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
