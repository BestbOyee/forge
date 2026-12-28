import type {
  SimulationDefinition,
  SimulationModelModule,
  SimulationParameterValues,
} from "@/types/simulation";
import { SIMULATION_MODEL_VERSIONS } from "../constants";
import { numericParameter, selectParameter } from "../validation";

export const DC_CIRCUIT_DEFINITION: SimulationDefinition = {
  id: "dc-circuit",
  name: "DC circuit and power",
  category: "robotics-electronics",
  disciplines: ["robotics-electronics"],
  summary:
    "Calculate equivalent resistance, current, voltage drops, and power dissipation for one to three resistors in series or parallel across a DC supply.",
  purpose:
    "Practice Ohm's law and power relationships and check whether resistor power ratings are exceeded before building a circuit.",
  modelKind: "analytical",
  modelLabel: "Analytical model (closed-form circuit equations)",
  modelVersion: SIMULATION_MODEL_VERSIONS["dc-circuit"],
  relatedCatalogCategories: ["power-supply", "battery", "voltage-regulator", "resistor"],
  parameters: [
    {
      id: "supplyVoltage",
      label: "Supply voltage",
      description: "Ideal DC voltage across the resistor network.",
      unit: "V",
      kind: "number",
      min: 0,
      max: 60,
      step: 0.1,
      defaultValue: 9,
      illustrativeDefault: true,
    },
    {
      id: "configuration",
      label: "Resistor configuration",
      description: "Series shares one current path. Parallel puts each resistor across the full supply.",
      unit: "",
      kind: "select",
      options: [
        { value: "series", label: "Series" },
        { value: "parallel", label: "Parallel" },
      ],
      defaultValue: "series",
    },
    {
      id: "resistorCount",
      label: "Active resistors",
      description: "How many resistors are connected in the network. Unused resistor values are ignored.",
      unit: "",
      kind: "select",
      options: [
        { value: "1", label: "1 resistor" },
        { value: "2", label: "2 resistors" },
        { value: "3", label: "3 resistors" },
      ],
      defaultValue: "2",
    },
    {
      id: "resistance1",
      label: "R1 resistance",
      description: "Resistance of the first resistor.",
      unit: "Ω",
      kind: "number",
      min: 0.1,
      max: 1000000,
      step: 1,
      defaultValue: 220,
      illustrativeDefault: true,
    },
    {
      id: "resistance2",
      label: "R2 resistance",
      description: "Resistance of the second resistor (used when 2 or 3 resistors are active).",
      unit: "Ω",
      kind: "number",
      min: 0.1,
      max: 1000000,
      step: 1,
      defaultValue: 330,
      illustrativeDefault: true,
    },
    {
      id: "resistance3",
      label: "R3 resistance",
      description: "Resistance of the third resistor (used when 3 resistors are active).",
      unit: "Ω",
      kind: "number",
      min: 0.1,
      max: 1000000,
      step: 1,
      defaultValue: 470,
      advanced: true,
      illustrativeDefault: true,
    },
    {
      id: "resistorPowerRating",
      label: "Resistor power rating",
      description: "Rated power for each resistor. The model flags any resistor dissipating more than this.",
      unit: "W",
      kind: "number",
      min: 0.01,
      max: 100,
      step: 0.01,
      defaultValue: 0.25,
      illustrativeDefault: true,
    },
  ],
  equations: [
    {
      id: "ohm",
      title: "Ohm's law",
      expression: "V = I · R   |   P = V · I = I² · R = V² / R",
      variables: [
        { symbol: "V", meaning: "Voltage", unit: "V" },
        { symbol: "I", meaning: "Current", unit: "A" },
        { symbol: "R", meaning: "Resistance", unit: "Ω" },
        { symbol: "P", meaning: "Power", unit: "W" },
      ],
    },
    {
      id: "series",
      title: "Series network",
      expression: "Req = R1 + R2 + R3   |   I = V / Req   |   Vn = I · Rn",
      variables: [
        { symbol: "Req", meaning: "Equivalent resistance", unit: "Ω" },
        { symbol: "Vn", meaning: "Voltage drop across resistor n", unit: "V" },
      ],
    },
    {
      id: "parallel",
      title: "Parallel network",
      expression: "1/Req = 1/R1 + 1/R2 + 1/R3   |   Vn = V   |   In = V / Rn",
      variables: [
        { symbol: "Req", meaning: "Equivalent resistance", unit: "Ω" },
        { symbol: "In", meaning: "Current through resistor n", unit: "A" },
      ],
    },
  ],
  assumptions: [
    {
      id: "ideal-supply",
      statement:
        "The supply is an ideal voltage source with zero internal resistance. Real batteries and small supplies droop under load.",
    },
    {
      id: "fixed-resistance",
      statement:
        "Resistors are ideal constant resistances. Temperature change, tolerance, and voltage coefficient are not modeled.",
    },
    {
      id: "ideal-wires",
      statement: "Wires and connections have zero resistance. No capacitors, inductors, diodes, or transistors are modeled.",
    },
  ],
  limitations: [
    "This is a basic DC resistor-network calculator, not a circuit simulator. It cannot model time-dependent, AC, semiconductor, or nonlinear circuits.",
    "The power-rating check only compares calculated dissipation with the entered rating. It does not model temperature rise, derating, or thermal resistance.",
    "Resistor voltage limits and pulse power limits are not checked.",
    "Voltage drops on wires, connectors, and breadboard contacts are ignored.",
  ],
  outputs: [
    { id: "equivalentResistanceOhm", label: "Equivalent resistance", unit: "Ω", description: "Total resistance seen by the supply." },
    { id: "totalCurrentA", label: "Total current", unit: "A", description: "Current drawn from the supply." },
    { id: "totalPowerW", label: "Total power", unit: "W", description: "Total power delivered by the supply." },
    { id: "resistor1VoltageDropV", label: "R1 voltage drop", unit: "V", description: "Voltage across R1." },
    { id: "resistor1CurrentA", label: "R1 current", unit: "A", description: "Current through R1." },
    { id: "resistor1PowerW", label: "R1 power", unit: "W", description: "Power dissipated in R1." },
    { id: "resistor2VoltageDropV", label: "R2 voltage drop", unit: "V", description: "Voltage across R2." },
    { id: "resistor2CurrentA", label: "R2 current", unit: "A", description: "Current through R2." },
    { id: "resistor2PowerW", label: "R2 power", unit: "W", description: "Power dissipated in R2." },
    { id: "resistor3VoltageDropV", label: "R3 voltage drop", unit: "V", description: "Voltage across R3." },
    { id: "resistor3CurrentA", label: "R3 current", unit: "A", description: "Current through R3." },
    { id: "resistor3PowerW", label: "R3 power", unit: "W", description: "Power dissipated in R3." },
  ],
  visualizations: ["circuit-diagram"],
};

export interface ResistorResult {
  index: number;
  resistanceOhm: number;
  active: boolean;
  voltageDropV: number | null;
  currentA: number | null;
  powerW: number | null;
  exceedsPowerRating: boolean;
}

export interface CircuitResult {
  configuration: "series" | "parallel";
  equivalentResistanceOhm: number;
  totalCurrentA: number;
  totalPowerW: number;
  resistors: ResistorResult[];
  overRatedResistorIndexes: number[];
}

/** Closed-form calculation for a purely resistive DC network. */
export function computeDcCircuit(input: {
  supplyVoltage: number;
  configuration: "series" | "parallel";
  resistances: number[];
  powerRatingW: number;
}): CircuitResult {
  const { supplyVoltage, configuration, resistances, powerRatingW } = input;
  if (resistances.length === 0) {
    throw new Error("At least one resistor is required.");
  }
  if (resistances.some((r) => !Number.isFinite(r) || r <= 0)) {
    throw new Error("Every active resistor must have a positive, finite resistance.");
  }

  const equivalentResistanceOhm =
    configuration === "series"
      ? resistances.reduce((sum, r) => sum + r, 0)
      : 1 / resistances.reduce((sum, r) => sum + 1 / r, 0);
  const totalCurrentA = supplyVoltage / equivalentResistanceOhm;
  const totalPowerW = supplyVoltage * totalCurrentA;

  const resistors: ResistorResult[] = resistances.map((resistanceOhm, index) => {
    const currentA = configuration === "series" ? totalCurrentA : supplyVoltage / resistanceOhm;
    const voltageDropV = configuration === "series" ? currentA * resistanceOhm : supplyVoltage;
    const powerW = voltageDropV * currentA;
    return {
      index,
      resistanceOhm,
      active: true,
      voltageDropV,
      currentA,
      powerW,
      exceedsPowerRating: powerW > powerRatingW + 1e-12,
    };
  });

  return {
    configuration,
    equivalentResistanceOhm,
    totalCurrentA,
    totalPowerW,
    resistors,
    overRatedResistorIndexes: resistors
      .filter((resistor) => resistor.exceedsPowerRating)
      .map((resistor) => resistor.index),
  };
}

function output(
  id: string,
  label: string,
  value: number | null,
  unit: string,
  note?: string | null,
) {
  return { id, label, value, unit, ...(note ? { note } : {}) };
}

function runDcCircuit(
  parameters: SimulationParameterValues,
): ReturnType<SimulationModelModule["run"]> {
  const supplyVoltage = numericParameter(parameters, "supplyVoltage");
  const configurationValue = selectParameter(parameters, "configuration");
  const configuration = configurationValue === "parallel" ? "parallel" : "series";
  const count = Number(selectParameter(parameters, "resistorCount"));
  const activeCount = count === 1 || count === 3 ? count : 2;
  const allValues = [
    numericParameter(parameters, "resistance1"),
    numericParameter(parameters, "resistance2"),
    numericParameter(parameters, "resistance3"),
  ];
  const powerRatingW = numericParameter(parameters, "resistorPowerRating");
  const resistances = allValues.slice(0, activeCount);

  const result = computeDcCircuit({
    supplyVoltage,
    configuration,
    resistances,
    powerRatingW,
  });

  const warnings: string[] = [];
  for (const resistor of result.resistors) {
    if (resistor.exceedsPowerRating) {
      warnings.push(
        `R${resistor.index + 1} dissipates ${(resistor.powerW ?? 0).toFixed(3)} W, above the ${powerRatingW} W rating. Choose a higher-wattage resistor or a larger resistance whose dissipation stays under the rating.`,
      );
    }
  }
  if (configuration === "parallel" && activeCount === 1) {
    warnings.push("A parallel network with one resistor behaves the same as a single resistor.");
  }
  if (supplyVoltage === 0) {
    warnings.push("Supply voltage is zero, so every current, voltage drop, and power value is zero.");
  }

  const outputs = [
    output("equivalentResistanceOhm", "Equivalent resistance", result.equivalentResistanceOhm, "Ω"),
    output("totalCurrentA", "Total current", result.totalCurrentA, "A"),
    output("totalPowerW", "Total power", result.totalPowerW, "W"),
  ];

  for (let index = 0; index < 3; index += 1) {
    const resistor = result.resistors[index] ?? null;
    const prefix = `resistor${index + 1}`;
    const note =
      resistor == null ? `Not fitted because only ${activeCount} resistor(s) are active.` : null;
    outputs.push(
      output(`${prefix}VoltageDropV`, `R${index + 1} voltage drop`, resistor?.voltageDropV ?? null, "V", note ?? undefined),
      output(`${prefix}CurrentA`, `R${index + 1} current`, resistor?.currentA ?? null, "A", note ?? undefined),
      output(`${prefix}PowerW`, `R${index + 1} power`, resistor?.powerW ?? null, "W", note ?? undefined),
    );
  }

  return {
    outputs,
    series: [],
    events: result.overRatedResistorIndexes.map((index) => ({
      id: `event-over-rated-${index + 1}`,
      kind: "model-warning" as const,
      time: 0,
      label: `R${index + 1} over power rating`,
      detail: `Dissipation ${(result.resistors[index].powerW ?? 0).toFixed(3)} W exceeds ${powerRatingW} W.`,
    })),
    warnings: Array.from(new Set(warnings)),
    scenario: { kind: "none" },
  };
}

export const DC_CIRCUIT_MODULE: SimulationModelModule = {
  definition: DC_CIRCUIT_DEFINITION,
  run: (parameters) => runDcCircuit(parameters),
};
