import type {
  SimulationDefinition,
  SimulationModelModule,
  SimulationParameterValues,
  SimulationSeries,
} from "@/types/simulation";
import { SIMULATION_MODEL_VERSIONS } from "../constants";
import { numericParameter, selectParameter } from "../validation";

export const BATTERY_DEFINITION: SimulationDefinition = {
  id: "battery-life",
  name: "Battery consumption and runtime",
  category: "robotics-electronics",
  disciplines: ["robotics-electronics", "environmental"],
  summary:
    "Estimate average current, power, usable energy, and operating duration from battery capacity, load currents, duty cycle, and efficiency assumptions.",
  purpose:
    "Understand why nominal battery capacity is not fully usable and how continuous and intermittent loads change battery life.",
  modelKind: "analytical",
  modelLabel: "Analytical model (linear runtime estimate)",
  modelVersion: SIMULATION_MODEL_VERSIONS["battery-life"],
  relatedCatalogCategories: ["battery", "voltage-regulator", "development-board", "motor-driver", "sensor"],
  parameters: [
    {
      id: "batteryCapacityMah",
      label: "Battery capacity",
      description: "Nominal rated capacity printed on the battery label.",
      unit: "mAh",
      kind: "number",
      min: 100,
      max: 100000,
      step: 100,
      defaultValue: 2000,
      illustrativeDefault: true,
    },
    {
      id: "nominalVoltage",
      label: "Nominal battery voltage",
      description: "Nominal voltage used to convert current to power.",
      unit: "V",
      kind: "number",
      min: 1.5,
      max: 60,
      step: 0.1,
      defaultValue: 3.7,
      illustrativeDefault: true,
    },
    {
      id: "continuousLoadCurrentMa",
      label: "Continuous load current",
      description: "Average current drawn continuously by the electronics and continuous loads.",
      unit: "mA",
      kind: "number",
      min: 0,
      max: 50000,
      step: 10,
      defaultValue: 300,
      illustrativeDefault: true,
    },
    {
      id: "intermittentLoadCurrentMa",
      label: "Intermittent load current",
      description: "Current drawn only while an intermittent load (for example a motor or buzzer) is active.",
      unit: "mA",
      kind: "number",
      min: 0,
      max: 50000,
      step: 10,
      defaultValue: 500,
      illustrativeDefault: true,
    },
    {
      id: "intermittentDutyPercent",
      label: "Intermittent duty cycle",
      description: "Fraction of time the intermittent load is active, as a percentage.",
      unit: "%",
      kind: "number",
      min: 0,
      max: 100,
      step: 1,
      defaultValue: 20,
      illustrativeDefault: true,
    },
    {
      id: "usableCapacityPercent",
      label: "Usable capacity",
      description: "Share of nominal capacity you assume can be used before the voltage drops too low. 80% is a conservative example for many cells.",
      unit: "%",
      kind: "number",
      min: 10,
      max: 100,
      step: 1,
      defaultValue: 80,
      advanced: true,
      illustrativeDefault: true,
    },
    {
      id: "regulatorUsed",
      label: "Regulator between battery and loads",
      description: "Choose yes if a regulator or converter sits between the battery and the loads. Its efficiency increases battery current.",
      unit: "",
      kind: "select",
      options: [
        { value: "yes", label: "Yes, regulator or converter" },
        { value: "no", label: "No, direct connection" },
      ],
      defaultValue: "yes",
      advanced: true,
    },
    {
      id: "regulatorEfficiencyPercent",
      label: "Regulator efficiency",
      description: "Assumed efficiency of the regulator or converter. Ignored when no regulator is used.",
      unit: "%",
      kind: "number",
      min: 50,
      max: 100,
      step: 1,
      defaultValue: 85,
      advanced: true,
      illustrativeDefault: true,
    },
    {
      id: "maxContinuousDischargeMa",
      label: "Maximum continuous discharge current",
      description: "Battery rating for continuous discharge, used to flag overload in the model.",
      unit: "mA",
      kind: "number",
      min: 1,
      max: 100000,
      step: 100,
      defaultValue: 2000,
      advanced: true,
      illustrativeDefault: true,
    },
  ],
  equations: [
    {
      id: "usable-capacity",
      title: "Usable capacity",
      expression: "Qusable = Qnominal · (usable% / 100)",
      variables: [
        { symbol: "Qusable", meaning: "Usable charge", unit: "mAh" },
        { symbol: "Qnominal", meaning: "Nominal rated capacity", unit: "mAh" },
      ],
    },
    {
      id: "average-load",
      title: "Average load current",
      expression: "Iload = Icontinuous + Iintermittent · (duty% / 100)",
      variables: [
        { symbol: "Iload", meaning: "Average load current", unit: "mA" },
        { symbol: "Icontinuous", meaning: "Continuous load current", unit: "mA" },
        { symbol: "Iintermittent", meaning: "Intermittent load current while active", unit: "mA" },
      ],
    },
    {
      id: "battery-current",
      title: "Battery-side current",
      expression: "Ibattery = Iload / η   (η = efficiency / 100, or 1 without a regulator)",
      variables: [
        { symbol: "Ibattery", meaning: "Average current drawn from the battery", unit: "mA" },
        { symbol: "η", meaning: "Regulator efficiency as a fraction", unit: "" },
      ],
    },
    {
      id: "runtime",
      title: "Estimated runtime",
      expression: "truntime = Qusable / Ibattery   |   P = Vnominal · I / 1000   |   Eusable = (Qusable / 1000) · Vnominal",
      variables: [
        { symbol: "truntime", meaning: "Estimated operating time", unit: "h" },
        { symbol: "P", meaning: "Power", unit: "W" },
        { symbol: "Eusable", meaning: "Usable energy", unit: "Wh" },
      ],
    },
  ],
  assumptions: [
    {
      id: "usable-fraction",
      statement:
        "Only the chosen usable percentage of nominal capacity is treated as available. Nominal capacity is not perfectly usable because of cutoff voltage, protection circuits, and derating.",
    },
    {
      id: "constant-currents",
      statement:
        "Load currents are treated as constant averages at the nominal voltage. Current that changes with voltage or motor load is not modeled.",
    },
    {
      id: "efficiency",
      statement:
        "A single constant regulator efficiency is assumed when a regulator is present. Quiescent current, converter drop at light load, and wiring losses are ignored.",
    },
    {
      id: "intermittent-average",
      statement:
        "The intermittent load is averaged over time using the duty cycle. Burst current peaks and battery internal resistance are not modeled.",
    },
  ],
  limitations: [
    "No discharge curve: voltage sag near empty, Peukert effect, temperature, cell aging, and self-discharge are not modeled.",
    "Motor stall and start-up peaks are much higher than average currents; the battery and protection circuit must still handle them.",
    "Estimated runtime is theoretical. Real runtime is usually shorter and varies with battery condition, temperature, and usage.",
    "The continuous discharge rating check uses one average current value and does not check peak currents or wiring limits.",
    "This is not a battery safety analysis or a substitute for manufacturer specifications.",
  ],
  outputs: [
    { id: "usableCapacityMah", label: "Usable capacity", unit: "mAh", description: "Nominal capacity × usable percentage." },
    { id: "averageLoadCurrentMa", label: "Average load current", unit: "mA", description: "Continuous load plus averaged intermittent load." },
    { id: "averageBatteryCurrentMa", label: "Average battery current", unit: "mA", description: "Current drawn from the battery after regulator efficiency." },
    { id: "effectiveEfficiencyPercent", label: "Effective efficiency", unit: "%", description: "Efficiency applied between battery and load." },
    { id: "loadPowerW", label: "Average load power", unit: "W", description: "Power delivered to the loads at nominal voltage." },
    { id: "batteryPowerW", label: "Average battery power", unit: "W", description: "Power drawn from the battery at nominal voltage." },
    { id: "usableEnergyWh", label: "Usable battery energy", unit: "Wh", description: "Usable charge × nominal voltage." },
    { id: "loadEnergyWh", label: "Energy delivered to loads", unit: "Wh", description: "Usable battery energy × effective efficiency." },
    { id: "estimatedRuntimeHours", label: "Estimated runtime", unit: "h", description: "Usable capacity divided by average battery current, or null when no load current is set." },
    { id: "continuousOnlyRuntimeHours", label: "Runtime with continuous load only", unit: "h", description: "Runtime if the intermittent load is never switched on." },
  ],
  visualizations: ["chart", "battery"],
};

export interface BatteryModelInput {
  batteryCapacityMah: number;
  nominalVoltage: number;
  usableCapacityPercent: number;
  regulatorUsed: "yes" | "no";
  regulatorEfficiencyPercent: number;
  continuousLoadCurrentMa: number;
  intermittentLoadCurrentMa: number;
  intermittentDutyPercent: number;
  maxContinuousDischargeMa: number;
}

export interface BatteryEstimate {
  usableCapacityMah: number;
  averageLoadCurrentMa: number;
  averageBatteryCurrentMa: number;
  effectiveEfficiency: number;
  effectiveEfficiencyPercent: number;
  loadPowerW: number;
  batteryPowerW: number;
  usableEnergyWh: number;
  loadEnergyWh: number;
  estimatedRuntimeHours: number | null;
  continuousOnlyRuntimeHours: number | null;
}

/** Deterministic linear battery runtime estimate. */
export function computeBatteryEstimate(input: BatteryModelInput): BatteryEstimate {
  const usableFraction = input.usableCapacityPercent / 100;
  const efficiency =
    input.regulatorUsed === "yes" ? input.regulatorEfficiencyPercent / 100 : 1;
  const usableCapacityMah = input.batteryCapacityMah * usableFraction;
  const averageLoadCurrentMa =
    input.continuousLoadCurrentMa +
    input.intermittentLoadCurrentMa * (input.intermittentDutyPercent / 100);
  const averageBatteryCurrentMa = averageLoadCurrentMa / efficiency;
  const estimatedRuntimeHours =
    averageBatteryCurrentMa > 0 ? usableCapacityMah / averageBatteryCurrentMa : null;
  const continuousBatteryCurrentMa = input.continuousLoadCurrentMa / efficiency;
  const continuousOnlyRuntimeHours =
    continuousBatteryCurrentMa > 0 ? usableCapacityMah / continuousBatteryCurrentMa : null;
  const usableEnergyWh = (usableCapacityMah / 1000) * input.nominalVoltage;
  const loadEnergyWh = usableEnergyWh * efficiency;
  const loadPowerW = (input.nominalVoltage * averageLoadCurrentMa) / 1000;
  const batteryPowerW = (input.nominalVoltage * averageBatteryCurrentMa) / 1000;

  return {
    usableCapacityMah,
    averageLoadCurrentMa,
    averageBatteryCurrentMa,
    effectiveEfficiency: efficiency,
    effectiveEfficiencyPercent: efficiency * 100,
    loadPowerW,
    batteryPowerW,
    usableEnergyWh,
    loadEnergyWh,
    estimatedRuntimeHours,
    continuousOnlyRuntimeHours,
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

function runBattery(
  parameters: SimulationParameterValues,
): ReturnType<SimulationModelModule["run"]> {
  const capacity = numericParameter(parameters, "batteryCapacityMah");
  const nominalVoltage = numericParameter(parameters, "nominalVoltage");
  const usablePercent = numericParameter(parameters, "usableCapacityPercent");
  const regulatorUsedValue = selectParameter(parameters, "regulatorUsed");
  const regulatorUsed = regulatorUsedValue === "no" ? "no" : "yes";
  const efficiencyPercent = numericParameter(parameters, "regulatorEfficiencyPercent");
  const continuous = numericParameter(parameters, "continuousLoadCurrentMa");
  const intermittent = numericParameter(parameters, "intermittentLoadCurrentMa");
  const duty = numericParameter(parameters, "intermittentDutyPercent");
  const maxDischarge = numericParameter(parameters, "maxContinuousDischargeMa");

  const estimate = computeBatteryEstimate({
    batteryCapacityMah: capacity,
    nominalVoltage,
    usableCapacityPercent: usablePercent,
    regulatorUsed,
    regulatorEfficiencyPercent: efficiencyPercent,
    continuousLoadCurrentMa: continuous,
    intermittentLoadCurrentMa: intermittent,
    intermittentDutyPercent: duty,
    maxContinuousDischargeMa: maxDischarge,
  });

  const warnings: string[] = [];
  if (estimate.averageBatteryCurrentMa === 0) {
    warnings.push(
      "Average load current is zero, so runtime is not defined. Increase a load current to estimate battery life.",
    );
  }
  if (estimate.averageBatteryCurrentMa > maxDischarge) {
    warnings.push(
      `Average battery current (${estimate.averageBatteryCurrentMa.toFixed(0)} mA) exceeds the configured continuous discharge limit (${maxDischarge.toFixed(0)} mA). Choose a higher-current battery, reduce the load, or lower the duty cycle.`,
    );
  }
  if (regulatorUsed === "no" && efficiencyPercent !== 100) {
    warnings.push(
      "No regulator is selected, so the regulator efficiency setting is not applied in this run.",
    );
  }
  if (usablePercent === 100) {
    warnings.push(
      "Usable capacity is set to 100% of nominal. Many batteries deliver less usable capacity before their voltage falls below the cutoff; this makes the runtime estimate optimistic.",
    );
  }

  const series: SimulationSeries[] = [];
  if (estimate.estimatedRuntimeHours != null) {
    const runtime = estimate.estimatedRuntimeHours;
    const sampleCount = 60;
    const capacityPoints = [];
    const percentPoints = [];
    for (let i = 0; i <= sampleCount; i += 1) {
      const fraction = i / sampleCount;
      const t = runtime * fraction;
      capacityPoints.push({ x: t, y: estimate.usableCapacityMah * (1 - fraction) });
      percentPoints.push({ x: t, y: 100 * (1 - fraction) });
    }
    series.push(
      {
        id: "remaining-capacity-mah",
        label: "Remaining usable capacity vs time",
        xLabel: "Time",
        xUnit: "h",
        yLabel: "Remaining usable capacity",
        yUnit: "mAh",
        points: capacityPoints,
      },
      {
        id: "remaining-charge-percent",
        label: "Battery charge vs time",
        xLabel: "Time",
        xUnit: "h",
        yLabel: "Charge remaining",
        yUnit: "%",
        points: percentPoints,
      },
    );
  }

  const outputs = [
    output("usableCapacityMah", "Usable capacity", estimate.usableCapacityMah, "mAh"),
    output("averageLoadCurrentMa", "Average load current", estimate.averageLoadCurrentMa, "mA"),
    output("averageBatteryCurrentMa", "Average battery current", estimate.averageBatteryCurrentMa, "mA"),
    output("effectiveEfficiencyPercent", "Effective efficiency", estimate.effectiveEfficiencyPercent, "%"),
    output("loadPowerW", "Average load power", estimate.loadPowerW, "W"),
    output("batteryPowerW", "Average battery power", estimate.batteryPowerW, "W"),
    output("usableEnergyWh", "Usable battery energy", estimate.usableEnergyWh, "Wh"),
    output("loadEnergyWh", "Energy delivered to loads", estimate.loadEnergyWh, "Wh"),
    output(
      "estimatedRuntimeHours",
      "Estimated runtime",
      estimate.estimatedRuntimeHours,
      "h",
      estimate.estimatedRuntimeHours == null ? "No load current is set." : null,
    ),
    output(
      "continuousOnlyRuntimeHours",
      "Runtime with continuous load only",
      estimate.continuousOnlyRuntimeHours,
      "h",
      estimate.continuousOnlyRuntimeHours == null
        ? "No continuous load current is set."
        : null,
    ),
  ];

  return {
    outputs,
    series,
    events: [],
    warnings: Array.from(new Set(warnings)),
    scenario: { kind: "none" },
  };
}

export const BATTERY_MODULE: SimulationModelModule = {
  definition: BATTERY_DEFINITION,
  run: (parameters) => runBattery(parameters),
};
