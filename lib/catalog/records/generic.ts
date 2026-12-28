import type { CatalogComponent } from "@/types/catalog";
import { genericRecord } from "../data-helpers";

/**
 * Generic records exist so common student parts can be matched to a category
 * without inventing product specifications. They carry no numeric specs,
 * no price, no manufacturer, and no sources, and are always `unverified`.
 */
export const GENERIC_RECORDS: CatalogComponent[] = [
  genericRecord({
    id: "generic-jumper-wires",
    name: "Jumper wires (generic)",
    category: "connector",
    disciplines: ["electronics", "robotics"],
    description:
      "Generic male-to-male or male-to-female jumper wires for breadboard prototyping. Wire gauge, length, and connector quality are not specified.",
    primaryFunction: "Connect components and breakout boards on a breadboard.",
    aliases: ["jumper wires", "jumper wire", "dupont wires", "hookup wire"],
    typicalApplications: ["Breadboard prototypes", "Connecting sensors to a controller"],
  }),
  genericRecord({
    id: "generic-resistor-kit",
    name: "Resistor assortment kit (generic)",
    category: "resistor",
    disciplines: ["electronics"],
    description:
      "A mixed assortment of through-hole resistors. Values, tolerance, power rating, and count vary by kit and are not verified.",
    primaryFunction: "Limit current, divide voltage, and pull up signal lines.",
    aliases: ["resistor", "resistors", "resistor kit"],
  }),
  genericRecord({
    id: "generic-capacitor-kit",
    name: "Ceramic and electrolytic capacitor assortment (generic)",
    category: "capacitor",
    disciplines: ["electronics"],
    description:
      "A mixed assortment of decoupling and bulk capacitors. Capacitance values, voltage ratings, and dielectric types vary by kit and are not verified.",
    primaryFunction: "Filter power rails and decouple components.",
    aliases: ["capacitor", "capacitors", "capacitor kit"],
  }),
  genericRecord({
    id: "generic-npn-transistor",
    name: "NPN transistor, 2N2222-class (generic)",
    category: "transistor",
    disciplines: ["electronics"],
    description:
      "A generic small-signal NPN transistor in a TO-92 style package. Manufacturer, pinout, gain, current, and voltage ratings are not verified.",
    primaryFunction: "Switch low-current loads or buffer a digital output.",
    aliases: ["transistor", "2n2222", "npn transistor"],
  }),
  genericRecord({
    id: "generic-m3-fastener-kit",
    name: "M3 screw and nut kit (generic)",
    category: "fastener",
    disciplines: ["mechanical", "robotics"],
    description:
      "A generic assortment of M3 screws, nuts, and standoffs. Lengths, material, and strength grade are not verified.",
    primaryFunction: "Fasten brackets, boards, and mechanisms together.",
    aliases: ["m3 screws", "screws", "nuts and bolts", "fasteners"],
  }),
  genericRecord({
    id: "generic-acrylic-sheet",
    name: "Acrylic sheet (generic)",
    category: "structural-material",
    disciplines: ["mechanical", "robotics"],
    description:
      "Generic clear acrylic sheet stock. Thickness, dimensions, and cut tolerance are not verified.",
    primaryFunction: "Build flat chassis plates, brackets, and protective covers.",
    aliases: ["acrylic sheet", "plexiglass", "plastic sheet"],
  }),
  genericRecord({
    id: "generic-balsa-wood-sheet",
    name: "Balsa wood sheet (generic)",
    category: "structural-material",
    disciplines: ["mechanical", "aerospace"],
    description:
      "Generic lightweight balsa wood sheet for models and small structures. Thickness, density, and dimensions are not verified.",
    primaryFunction: "Build lightweight frames, fins, and prototypes.",
    aliases: ["balsa wood", "balsa sheet", "wood sheet"],
  }),
  genericRecord({
    id: "generic-aluminum-extrusion",
    name: "Aluminum extrusion (generic)",
    category: "frame",
    disciplines: ["mechanical", "robotics"],
    description:
      "Generic aluminum T-slot extrusion stock. Profile size, length, and alloy are not verified.",
    primaryFunction: "Build rigid frames and mounting structures.",
    aliases: ["aluminum extrusion", "2020 extrusion", "t-slot extrusion"],
  }),
  genericRecord({
    id: "generic-metal-shaft",
    name: "Round metal shaft (generic)",
    category: "shaft",
    disciplines: ["mechanical"],
    description:
      "Generic round metal shaft or rod stock. Diameter, material, straightness, and tolerances are not verified.",
    primaryFunction: "Transmit rotation or support wheels and mechanisms.",
    aliases: ["metal shaft", "steel rod", "axle"],
  }),
];
