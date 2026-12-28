import type { CatalogComponent } from "@/types/catalog";
import { range, spec, src } from "../data-helpers";

export const POWER_RECORDS: CatalogComponent[] = [
  {
    id: "adafruit-5v-2a-power-supply",
    name: "5V 2A (2000mA) switching power supply (Adafruit 276)",
    manufacturer: "Adafruit",
    model: "276",
    category: "power-supply",
    disciplines: ["power-systems", "electronics"],
    description:
      "A wall-mounted regulated 5 V DC switching supply with a 2.1 mm center-positive barrel plug. It provides up to 2 A from a 110–220 V AC outlet.",
    primaryFunction: "Provide a regulated 5 V DC supply for boards and circuits from mains power.",
    typicalApplications: [
      "Powering 5 V development boards on a bench",
      "Fixed environmental monitoring stations",
      "Testing motors or LED projects that need a 5 V rail",
    ],
    specs: {
      electrical: {
        outputVoltage: spec(5, "V", { note: "Regulated output, approximately 5 V DC." }),
        outputCurrentMax: spec(2000, "mA"),
      },
      mechanical: {
        lengthMm: spec(47, "mm", { note: "Supply housing only; cable is about 1.83 m long." }),
        widthMm: spec(33, "mm"),
        heightMm: spec(33, "mm"),
      },
    },
    operatingRequirements: [
      "Input: 110–220 V AC mains (US 2-prong plug).",
      "Output: 5 V DC through a 5.5 mm outer / 2.1 mm inner center-positive barrel plug.",
    ],
    compatibilityConstraints: [
      "Mains voltage can shock. Keep the supply dry and use it only with the correct plug/adapter.",
      "Barrel plug polarity and size must match the device (center positive, 5.5 mm OD / 2.1 mm ID).",
      "The 5 V output is below the Arduino Uno's recommended 7–12 V barrel-jack range; use USB or the 5 V pin path instead.",
    ],
    requiredSupportingComponents: [],
    resourceRequirements: {},
    estimatedCostUsd: 7.95,
    costNote:
      "Listed price on the Adafruit product page on 2026-12-28; excludes shipping and tax. Prices can change.",
    currency: "USD",
    dataSource: "Adafruit product page for product 276.",
    sources: [
      src(
        "adafruit-276",
        "5V 2A (2000mA) switching power supply - UL Listed (ID 276)",
        "Adafruit",
        "https://www.adafruit.com/products/276",
        "manufacturer-product-page",
      ),
    ],
    verificationStatus: "verified",
    verificationNotes: [
      "Output voltage, current, housing dimensions, connector size, and listed price are from the Adafruit product page.",
      "No load regulation curve or ripple specification is entered.",
    ],
    lastVerifiedDate: "2026-12-28",
    aliases: ["5v power supply", "5v 2a supply", "adafruit 276", "wall power supply"],
    tags: ["5v", "ac-dc", "mains", "power"],
  },
  {
    id: "lm2596s-5",
    name: "LM2596S-5.0 step-down voltage regulator (IC)",
    manufacturer: "Texas Instruments",
    model: "LM2596S-5.0",
    category: "voltage-regulator",
    disciplines: ["electronics", "power-systems"],
    description:
      "A fixed 5 V step-down (buck) switching regulator IC rated for up to 3 A. It needs an external inductor, catch diode, and capacitors. This record describes the IC, not a pre-built module board.",
    primaryFunction: "Convert a higher DC input voltage to a regulated 5 V output efficiently.",
    typicalApplications: [
      "Powering 5 V electronics from a higher-voltage battery or supply",
      "Robot power distribution with a 5 V rail",
      "Replacing linear regulators in higher-current projects",
    ],
    specs: {
      electrical: {
        inputVoltage: range(4.5, 40, "V", {
          note: "Step-down only: input must exceed 5 V plus dropout for regulation.",
        }),
        outputVoltage: spec(5, "V"),
        outputCurrentMax: spec(3, "A"),
      },
      mechanical: {
        mountingNote: "TO-263 (DDPAK) surface-mount package; needs thermal copper area and external components.",
      },
    },
    operatingRequirements: [
      "Input at least about 1.5–2 V above the 5 V output for stable regulation.",
      "External power inductor, Schottky catch diode, and input/output capacitors per datasheet.",
      "PCB layout and thermal design required.",
    ],
    compatibilityConstraints: [
      "This is the LM2596S-5.0 IC, not a pre-built buck module. Module boards vary in input range, current capability, and protection.",
      "Step-down only: it cannot boost a single 3.7 V Li-ion cell to 5 V.",
      "The 3 A rating depends on external components, input voltage, and cooling.",
    ],
    requiredSupportingComponents: [
      "Power inductor",
      "Schottky catch diode",
      "Input and output capacitors",
    ],
    resourceRequirements: {},
    estimatedCostUsd: null,
    costNote: null,
    currency: "USD",
    dataSource: "Texas Instruments LM2596 product page and LM2596 datasheet.",
    sources: [
      src(
        "lm2596-product",
        "LM2596S-5.0 product page",
        "Texas Instruments",
        "https://www.ti.com/product/LM2596/part-details/LM2596S-5.0/NOPB",
        "manufacturer-product-page",
      ),
      src(
        "lm2596-datasheet",
        "LM2596 SIMPLE SWITCHER 3 A step-down voltage regulator datasheet",
        "Texas Instruments",
        "https://www.ti.com/lit/ds/symlink/lm2596.pdf",
        "manufacturer-datasheet",
      ),
    ],
    verificationStatus: "verified",
    verificationNotes: [
      "Input range, fixed 5 V output, 3 A rating, and package are from the TI product page and datasheet.",
      "External component values and efficiency curves depend on the application and are not entered.",
    ],
    lastVerifiedDate: "2026-12-28",
    aliases: ["lm2596", "lm2596s-5.0", "buck converter 5v", "step-down regulator"],
    tags: ["5v", "buck", "step-down", "regulator"],
  },
  {
    id: "lm1117-3v3",
    name: "LM1117-3.3 linear voltage regulator (IC)",
    manufacturer: "Texas Instruments",
    model: "LM1117-3.3",
    category: "voltage-regulator",
    disciplines: ["electronics", "power-systems"],
    description:
      "A fixed 3.3 V low-dropout linear regulator IC rated for up to 800 mA. It is simple to use but dissipates excess voltage as heat. This record describes the IC, not a module board.",
    primaryFunction: "Convert a higher DC input to a regulated 3.3 V output for sensors and 3.3 V logic.",
    typicalApplications: [
      "Powering 3.3 V sensors from a 5 V rail",
      "Adding a 3.3 V rail to a 5 V project",
      "Low-current analog and digital circuits",
    ],
    specs: {
      electrical: {
        inputVoltage: range(4.5, 15, "V", {
          note: "Must stay at least about 1.2 V above 3.3 V at full load (LM1117 dropout).",
        }),
        outputVoltage: spec(3.3, "V"),
        outputCurrentMax: spec(800, "mA"),
      },
      mechanical: {
        mountingNote: "Common packages include SOT-223 and TO-220; module boards add capacitors. Thermal design is required.",
      },
    },
    operatingRequirements: [
      "Input at least about 4.5 V for a 3.3 V output at full load.",
      "Input and output capacitors per datasheet.",
      "Heat dissipation: (Vin − 3.3 V) × load current is turned into heat.",
    ],
    compatibilityConstraints: [
      "This is the LM1117-3.3 IC, not a pre-built module. AMS1117-style modules use different clones and may have different limits.",
      "Linear regulator: large input-to-output voltage drops at high current will overheat without a heatsink.",
      "Input must remain above about 4.5 V at full load; it cannot regulate from a single 3.7 V cell.",
    ],
    requiredSupportingComponents: ["Input and output capacitors", "Heatsink or copper area for higher currents"],
    resourceRequirements: {},
    estimatedCostUsd: null,
    costNote: null,
    currency: "USD",
    dataSource: "Texas Instruments LM1117 product page and datasheet.",
    sources: [
      src(
        "lm1117-product",
        "LM1117 product page",
        "Texas Instruments",
        "https://www.ti.com/product/LM1117",
        "manufacturer-product-page",
      ),
      src(
        "lm1117-datasheet",
        "LM1117 800 mA low-dropout linear regulator datasheet",
        "Texas Instruments",
        "https://www.ti.com/lit/ds/symlink/lm1117.pdf",
        "manufacturer-datasheet",
      ),
    ],
    verificationStatus: "verified",
    verificationNotes: [
      "Fixed 3.3 V output, 800 mA output current, dropout, and input range are from the TI product page and datasheet.",
      "Thermal resistance depends on package and copper area and is not entered.",
    ],
    lastVerifiedDate: "2026-12-28",
    aliases: ["lm1117", "lm1117-3.3", "3.3v regulator", "ams1117"],
    tags: ["3.3v", "linear", "ldo", "regulator"],
  },
  {
    id: "tp4056",
    name: "TP4056 single-cell Li-ion charger (IC)",
    manufacturer: "Top Power",
    model: "TP4056",
    category: "charging-module",
    disciplines: ["power-systems", "electronics"],
    description:
      "A constant-current / constant-voltage linear charger IC for a single 3.6–4.2 V lithium-ion cell. It accepts 4.0–8.0 V input and has a programmable charge current up to 1000 mA.",
    primaryFunction: "Charge one lithium-ion or LiPo cell to 4.2 V with constant-current / constant-voltage control.",
    typicalApplications: [
      "Charging a single-cell LiPo battery from USB power",
      "Portable environmental sensors and small robots",
      "Learning battery charging safety with a single cell",
    ],
    specs: {
      electrical: {
        supplyVoltage: range(4.0, 8.0, "V", { note: "Charger input supply range; 5 V USB is typical." }),
        outputVoltage: spec(4.2, "V", { note: "Final float voltage for a single-cell Li-ion battery (±1%)." }),
      },
      power: {
        chargeCurrentMax: spec(1000, "mA", { note: "Programmed with an external resistor; linear charger power dissipation applies." }),
      },
    },
    operatingRequirements: [
      "Input 4.0–8.0 V DC (5 V USB typical).",
      "External resistor sets charge current up to 1000 mA.",
      "Single-cell Li-ion / LiPo battery only (4.2 V charge voltage).",
    ],
    compatibilityConstraints: [
      "Bare TP4056 has no battery protection. Many modules add a DW01 protection IC, but verify your board.",
      "Linear charger: charging at high current from 5 V can heat the IC; thermal limits and copper area matter.",
      "Do not use for 2S or multi-cell packs (charge voltage is 4.2 V).",
    ],
    requiredSupportingComponents: [
      "Charge-current programming resistor",
      "Input and output capacitors",
      "Battery protection circuit if the module lacks one",
    ],
    resourceRequirements: {},
    estimatedCostUsd: null,
    costNote: null,
    currency: "USD",
    dataSource: "TP4056 manufacturer datasheet (Top Power) and commonly referenced module documentation.",
    sources: [
      src(
        "tp4056-datasheet",
        "TP4056 1 A standalone linear Li-Ion battery charger with thermal regulation",
        "Top Power",
        "https://toppwr.com/uploadfile/file/20260702/6a45ff9f6dfe2.pdf",
        "manufacturer-datasheet",
        "Datasheet URL recorded from search results on 2026-12-28; verify the link and revision before relying on it.",
      ),
    ],
    verificationStatus: "partially-verified",
    verificationNotes: [
      "Input range, 4.2 V charge voltage, and 1000 mA maximum charge current are from the TP4056 datasheet.",
      "Breakout-board protection circuitry, thermal limits, and the charge-current resistor table are not entered; verify your exact board and battery.",
    ],
    lastVerifiedDate: "2026-12-28",
    aliases: ["tp4056", "li-ion charger", "lipo charger", "battery charger"],
    tags: ["charger", "li-ion", "single-cell", "usb"],
  },
  {
    id: "lipo-3v7-2000mah",
    name: "Lithium-ion polymer battery 3.7 V 2000 mAh (Adafruit 2011)",
    manufacturer: "Adafruit",
    model: "2011",
    category: "battery",
    disciplines: ["power-systems"],
    description:
      "A rechargeable single-cell LiPo pouch battery: 3.7 V nominal, 4.2 V maximum charge voltage, 2000 mAh capacity, with a JST-PH connector. The datasheet lists a 1C maximum continuous discharge rate.",
    primaryFunction: "Store energy and provide portable DC power around 3.7 V nominal.",
    typicalApplications: [
      "Portable environmental monitoring stations",
      "Small battery-powered robots",
      "Projects that need a rechargeable single-cell supply",
    ],
    specs: {
      power: {
        nominalVoltage: spec(3.7, "V"),
        chargeVoltageMax: spec(4.2, "V"),
        capacityMah: spec(2000, "mAh"),
        continuousDischargeCurrent: spec(2000, "mA", {
          note: "Datasheet maximum continuous discharge is 1C (2 A).",
        }),
        chemistry: "Li-ion polymer (single cell)",
        connector: "JST-PH 2-pin",
      },
      mechanical: {
        lengthMm: spec(60, "mm"),
        widthMm: spec(36, "mm"),
        heightMm: spec(7, "mm"),
        massG: spec(34, "g"),
      },
    },
    operatingRequirements: [
      "Charge only with a single-cell Li-ion charger at 4.2 V maximum.",
      "Do not puncture, crush, or short the cell. Do not charge unattended.",
      "Protect the cell from over-discharge and over-current.",
    ],
    compatibilityConstraints: [
      "Single-cell voltage is 3.7–4.2 V, which can exceed 3.3 V-only components; use a regulator where specified.",
      "JST-PH connectors and small wires limit practical current; verify connector and wire ratings before drawing 2 A.",
      "Do not use a 5 V source or 2S charger directly on this cell.",
    ],
    requiredSupportingComponents: [
      "Single-cell Li-ion charger (e.g., TP4056)",
      "Protection circuit (verify whether the cell or pack includes one)",
    ],
    resourceRequirements: {},
    estimatedCostUsd: null,
    costNote: null,
    currency: "USD",
    dataSource: "Adafruit product page (product 2011) and Li-ion 2000 mAh 3.7 V datasheet.",
    sources: [
      src(
        "adafruit-2011",
        "Lithium Ion Polymer Battery - 3.7V 2000mAh (ID 2011)",
        "Adafruit",
        "https://www.adafruit.com/product/2011",
        "manufacturer-product-page",
      ),
      src(
        "lipo-2000mah-datasheet",
        "Li-ion 2000 mAh 3.7 V battery datasheet",
        "Adafruit",
        "https://cdn-shop.adafruit.com/datasheets/LiIon2000mAh37V.pdf",
        "manufacturer-datasheet",
      ),
    ],
    verificationStatus: "verified",
    verificationNotes: [
      "Nominal voltage, 4.2 V charge cutoff, 2000 mAh capacity, 1C maximum continuous discharge, JST-PH connector, and dimensions are from the Adafruit product page and datasheet.",
      "Discharge curve, internal resistance, and whether a protection circuit is built into every unit are not entered; verify the actual pack.",
    ],
    lastVerifiedDate: "2026-12-28",
    aliases: ["3.7v lipo", "lipo battery", "li-ion battery 2000mah", "jst-ph battery", "adafruit 2011"],
    tags: ["battery", "lipo", "single-cell", "3.7v"],
  },
];
