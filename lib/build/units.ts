/**
 * Phase 6 measurement units and validation.
 *
 * Measurement values stay in the student's chosen unit. A canonical base value
 * is stored only for compatible comparisons and trends; incompatible units are
 * rejected, never silently converted.
 */

import type {
  MeasurementInput,
  MeasurementKind,
  MeasurementRecord,
  MeasurementTrend,
  MeasurementValidationIssue,
  MeasurementValueKind,
} from "@/types/build";

interface UnitDefinition {
  unit: string;
  dimension: string;
  baseUnit: string;
  toBase: (value: number) => number;
  fromBase: (value: number) => number;
  aliases?: string[];
}

function linear(unit: string, dimension: string, baseUnit: string, factor: number, aliases: string[] = []): UnitDefinition {
  return {
    unit,
    dimension,
    baseUnit,
    toBase: (value) => value * factor,
    fromBase: (value) => value / factor,
    aliases,
  };
}

const UNITS: UnitDefinition[] = [
  linear("V", "voltage", "V", 1, ["v", "volt", "volts"]),
  linear("mV", "voltage", "V", 0.001, ["mv", "millivolt", "millivolts"]),
  linear("kV", "voltage", "V", 1000, ["kv", "kilovolt", "kilovolts"]),
  linear("A", "current", "A", 1, ["a", "amp", "amps", "ampere", "amperes"]),
  linear("mA", "current", "A", 0.001, ["ma", "milliamp", "milliamps"]),
  linear("µA", "current", "A", 0.000001, ["ua", "µa", "μa", "microamp", "microamps"]),
  {
    unit: "°C",
    dimension: "temperature",
    baseUnit: "K",
    toBase: (value) => value + 273.15,
    fromBase: (value) => value - 273.15,
    aliases: ["c", "°c", "degc"],
  },
  {
    unit: "°F",
    dimension: "temperature",
    baseUnit: "K",
    toBase: (value) => ((value - 32) * 5) / 9 + 273.15,
    fromBase: (value) => ((value - 273.15) * 9) / 5 + 32,
    aliases: ["f", "°f", "degf"],
  },
  {
    unit: "K",
    dimension: "temperature",
    baseUnit: "K",
    toBase: (value) => value,
    fromBase: (value) => value,
    aliases: ["kelvin"],
  },
  linear("rpm", "rotational-speed", "rad/s", (2 * Math.PI) / 60, ["RPM", "rev/min"]),
  linear("rad/s", "rotational-speed", "rad/s", 1, ["radps", "rad/sec"]),
  linear("m", "distance", "m", 1, ["meter", "meters", "metre", "metres"]),
  linear("cm", "distance", "m", 0.01, ["centimeter", "centimeters"]),
  linear("mm", "distance", "m", 0.001, ["millimeter", "millimeters"]),
  linear("km", "distance", "m", 1000, ["kilometer", "kilometers"]),
  linear("kg", "mass", "kg", 1, ["kilogram", "kilograms"]),
  linear("g", "mass", "kg", 0.001, ["gram", "grams"]),
  linear("mg", "mass", "kg", 0.000001, ["milligram", "milligrams"]),
  linear("s", "time", "s", 1, ["sec", "second", "seconds"]),
  linear("ms", "time", "s", 0.001, ["millisecond", "milliseconds"]),
  linear("min", "time", "s", 60, ["minute", "minutes"]),
  linear("h", "time", "s", 3600, ["hr", "hour", "hours"]),
  linear("W", "power", "W", 1, ["w", "watt", "watts"]),
  linear("mW", "power", "W", 0.001, ["mw", "milliwatt", "milliwatts"]),
  linear("kW", "power", "W", 1000, ["kw", "kilowatt", "kilowatts"]),
  linear("N·m", "torque", "N·m", 1, ["nm", "N*m", "newton meter", "newton meters"]),
  linear("mN·m", "torque", "N·m", 0.001, ["mnm", "mN*m"]),
  linear("N", "force", "N", 1, ["newton", "newtons"]),
  linear("mN", "force", "N", 0.001, ["millinewton", "millinewtons"]),
  linear("Ω", "resistance", "Ω", 1, ["ohm", "ohms", "ω"]),
  linear("mΩ", "resistance", "Ω", 0.001, ["milliohm", "milliohms"]),
  linear("kΩ", "resistance", "Ω", 1000, ["kohm", "kiloohm", "kiloohms"]),
  linear("Hz", "frequency", "Hz", 1, ["hz", "hertz"]),
  linear("kHz", "frequency", "Hz", 1000, ["khz"]),
  linear("°", "angle", "°", 1, ["deg", "degree", "degrees"]),
  linear("rad", "angle", "°", 180 / Math.PI, ["radian", "radians"]),
  linear("%", "percentage", "%", 1, ["percent"]),
  linear("%RH", "humidity", "%RH", 1, ["%rh", "rh"]),
  linear("lux", "illuminance", "lux", 1, ["lx"]),
  linear("dB", "sound-level", "dB", 1, ["db", "decibel", "decibels"]),
  linear("Pa", "pressure", "Pa", 1, ["pa", "pascal", "pascals"]),
  linear("hPa", "pressure", "Pa", 100, ["hpa"]),
  linear("kPa", "pressure", "Pa", 1000, ["kpa"]),
  linear("m/s", "speed", "m/s", 1, ["mps"]),
  linear("cm/s", "speed", "m/s", 0.01, ["cmps"]),
  linear("km/h", "speed", "m/s", 1000 / 3600, ["kmh", "kph"]),
  linear("ppm", "concentration", "ppm", 1),
];

const UNIT_BY_ALIAS = new Map<string, UnitDefinition>();
for (const definition of UNITS) {
  UNIT_BY_ALIAS.set(definition.unit.toLowerCase(), definition);
  for (const alias of definition.aliases ?? []) {
    UNIT_BY_ALIAS.set(alias.toLowerCase(), definition);
  }
}

export const MEASUREMENT_KIND_DIMENSIONS: Record<MeasurementKind, string[]> = {
  voltage: ["voltage"],
  current: ["current"],
  temperature: ["temperature"],
  "motor-speed": ["rotational-speed"],
  distance: ["distance"],
  mass: ["mass"],
  time: ["time"],
  power: ["power"],
  torque: ["torque"],
  force: ["force"],
  resistance: ["resistance"],
  frequency: ["frequency"],
  speed: ["speed"],
  environmental: [
    "temperature",
    "percentage",
    "humidity",
    "illuminance",
    "sound-level",
    "pressure",
    "concentration",
    "speed",
  ],
  other: [],
};

export function getUnitDefinition(unit: string): UnitDefinition | null {
  return UNIT_BY_ALIAS.get(unit.trim().toLowerCase()) ?? null;
}

export function normalizeMeasurementUnit(unit: string): string {
  return getUnitDefinition(unit)?.unit ?? unit.trim();
}

/** Suggested units shown in the form. "other" accepts a custom unit. */
export function unitsForMeasurementKind(kind: MeasurementKind): string[] {
  if (kind === "other") return [];
  const dimensions = new Set(MEASUREMENT_KIND_DIMENSIONS[kind]);
  return UNITS.filter((definition) => dimensions.has(definition.dimension)).map(
    (definition) => definition.unit,
  );
}

export function dimensionForMeasurement(kind: MeasurementKind, unit: string): string | null {
  if (kind === "other") {
    const trimmed = unit.trim();
    return trimmed ? `custom:${trimmed.toLowerCase()}` : null;
  }
  const definition = getUnitDefinition(unit);
  if (!definition) return null;
  if (!MEASUREMENT_KIND_DIMENSIONS[kind].includes(definition.dimension)) return null;
  return definition.dimension;
}

export function toCanonicalMeasurement(
  kind: MeasurementKind,
  unit: string,
  value: number,
): { canonicalValue: number; canonicalUnit: string; dimension: string } | null {
  if (kind === "other") {
    const trimmed = unit.trim();
    if (!trimmed || !Number.isFinite(value)) return null;
    return {
      canonicalValue: value,
      canonicalUnit: trimmed,
      dimension: `custom:${trimmed.toLowerCase()}`,
    };
  }
  const definition = getUnitDefinition(unit);
  if (!definition) return null;
  return {
    canonicalValue: definition.toBase(value),
    canonicalUnit: definition.baseUnit,
    dimension: definition.dimension,
  };
}

export function convertUnitValue(
  value: number,
  fromUnit: string,
  toUnit: string,
): number | null {
  const from = getUnitDefinition(fromUnit);
  const to = getUnitDefinition(toUnit);
  if (!from || !to) return null;
  if (from.dimension !== to.dimension) return null;
  return to.fromBase(from.toBase(value));
}

const NON_NEGATIVE_DIMENSIONS = new Set([
  "voltage",
  "current",
  "rotational-speed",
  "distance",
  "mass",
  "time",
  "power",
  "torque",
  "force",
  "resistance",
  "frequency",
  "percentage",
  "humidity",
  "illuminance",
  "pressure",
  "concentration",
  "speed",
]);

function valueBoundsError(dimension: string, canonicalValue: number): string | null {
  if (!Number.isFinite(canonicalValue)) return "Enter a finite numeric measurement value.";
  if (dimension === "temperature") {
    if (canonicalValue < 0) return "Temperature is below absolute zero (0 K).";
    if (canonicalValue > 100000) return "Temperature is outside a plausible recorded range.";
    return null;
  }
  if (NON_NEGATIVE_DIMENSIONS.has(dimension) && canonicalValue < 0) {
    return "This measurement cannot be negative.";
  }
  if ((dimension === "percentage" || dimension === "humidity") && canonicalValue > 100) {
    return "Percentage and relative humidity values cannot be greater than 100%.";
  }
  if (Math.abs(canonicalValue) > 1e12) {
    return "The measurement value is outside a plausible numeric range.";
  }
  return null;
}

export function validateMeasurementInput(
  input: Partial<MeasurementInput> & Record<string, unknown>,
): MeasurementValidationIssue[] {
  const issues: MeasurementValidationIssue[] = [];
  const name = typeof input.name === "string" ? input.name.trim() : "";
  if (name.length < 2) {
    issues.push({ field: "name", message: "Enter a measurement name with at least 2 characters." });
  } else if (name.length > 120) {
    issues.push({ field: "name", message: "Measurement name must be 120 characters or fewer." });
  }
  const kind = input.kind as MeasurementKind | undefined;
  if (!kind || !(kind in MEASUREMENT_KIND_DIMENSIONS)) {
    issues.push({ field: "kind", message: "Choose a valid measurement kind." });
    return issues;
  }
  const unit = typeof input.unit === "string" ? normalizeMeasurementUnit(input.unit) : "";
  if (!unit) {
    issues.push({ field: "unit", message: "Enter a unit of measurement." });
  }
  if (kind !== "other" && unit) {
    const definition = getUnitDefinition(unit);
    if (!definition) {
      issues.push({
        field: "unit",
        message: `"${unit}" is not a known unit. Choose a compatible unit for ${kind}, or use the Other kind for a custom unit.`,
      });
    } else if (!MEASUREMENT_KIND_DIMENSIONS[kind].includes(definition.dimension)) {
      issues.push({
        field: "unit",
        message: `"${definition.unit}" measures ${definition.dimension}, which is not compatible with ${kind}. Choose a compatible ${kind} unit instead.`,
      });
    }
  }
  const rawValue = input.value;
  const numeric = typeof rawValue === "number" ? rawValue : rawValue === "" || rawValue == null ? NaN : Number(rawValue);
  if (!Number.isFinite(numeric)) {
    issues.push({ field: "value", message: "Enter a valid numeric measurement value." });
  } else if (!issues.some((issue) => issue.field === "unit")) {
    const canonical = toCanonicalMeasurement(kind, unit, numeric);
    if (!canonical) {
      issues.push({ field: "unit", message: "That unit is not compatible with the selected measurement kind." });
    } else {
      const bounds = valueBoundsError(canonical.dimension, canonical.canonicalValue);
      if (bounds) issues.push({ field: "value", message: bounds });
    }
  }
  if (input.timestamp != null && input.timestamp !== "") {
    const parsed = Date.parse(String(input.timestamp));
    if (Number.isNaN(parsed)) {
      issues.push({ field: "timestamp", message: "Enter a valid measurement date and time." });
    }
  }
  if (input.uncertainty != null && String(input.uncertainty).trim().length > 80) {
    issues.push({ field: "uncertainty", message: "Uncertainty note must be 80 characters or fewer." });
  }
  if (input.valueKind != null && !["measured", "calculated", "estimated"].includes(String(input.valueKind))) {
    issues.push({ field: "valueKind", message: "Choose measured, calculated, or estimated." });
  }
  if (
    input.mode != null &&
    !["steady-state", "transient", "peak", "unspecified"].includes(String(input.mode))
  ) {
    issues.push({ field: "mode", message: "Choose a valid measurement mode." });
  }
  return issues;
}

export function buildMeasurementRecord(
  input: MeasurementInput,
  context: {
    id: string;
    projectId: string;
    now: string;
    subsystemName: string | null;
    componentName: string | null;
  },
): MeasurementRecord {
  const issues = validateMeasurementInput(input as unknown as Record<string, unknown>);
  if (issues.length > 0) throw new Error(issues[0].message);
  const kind = input.kind;
  const value = typeof input.value === "number" ? input.value : Number(input.value);
  const unit = normalizeMeasurementUnit(input.unit);
  const canonical = toCanonicalMeasurement(kind, unit, value)!;
  const clean = (text: string | undefined, max: number) => (text ?? "").trim().slice(0, max);
  const timestamp = input.timestamp?.trim() || context.now;
  const valueKind: MeasurementValueKind = input.valueKind ?? "measured";
  return {
    id: context.id,
    projectId: context.projectId,
    name: input.name.trim().slice(0, 120),
    kind,
    value,
    unit,
    canonicalValue: canonical.canonicalValue,
    canonicalUnit: canonical.canonicalUnit,
    dimension: canonical.dimension,
    timestamp,
    subsystemId: input.subsystemId ?? null,
    subsystemName: input.subsystemId ? context.subsystemName : null,
    componentId: input.componentId ?? null,
    componentName: input.componentId ? context.componentName : null,
    method: clean(input.method, 240),
    instrument: clean(input.instrument, 160),
    conditions: clean(input.conditions, 400),
    notes: clean(input.notes, 600),
    uncertainty: input.uncertainty?.trim() ? input.uncertainty.trim().slice(0, 80) : null,
    valueKind,
    mode: input.mode ?? "unspecified",
    createdAt: context.now,
    updatedAt: context.now,
  };
}

export function formatMeasurementValue(
  value: number,
  unit: string,
  digits?: number,
): string {
  if (!Number.isFinite(value)) return `— ${unit}`;
  const magnitude = Math.abs(value);
  const chosen = digits ?? (magnitude >= 1000 ? 1 : magnitude >= 10 ? 2 : magnitude >= 1 ? 3 : 4);
  const rounded = Number(value.toFixed(chosen));
  return unit === "%" || unit === "%RH" ? `${rounded}${unit}` : `${rounded} ${unit}`.trim();
}

export function buildMeasurementTrends(
  records: ReadonlyArray<MeasurementRecord>,
): MeasurementTrend[] {
  const groups = new Map<string, MeasurementRecord[]>();
  for (const record of records) {
    const key = `${record.name.trim().toLowerCase()}||${record.kind}||${record.dimension}`;
    const list = groups.get(key) ?? [];
    list.push(record);
    groups.set(key, list);
  }
  const trends: MeasurementTrend[] = [];
  for (const [key, list] of groups) {
    const sorted = [...list].sort((a, b) => a.timestamp.localeCompare(b.timestamp));
    trends.push({
      key,
      name: sorted[sorted.length - 1].name,
      kind: sorted[sorted.length - 1].kind,
      unit: sorted[sorted.length - 1].canonicalUnit,
      canonicalUnit: sorted[sorted.length - 1].canonicalUnit,
      points: sorted.map((record) => ({
        timestamp: record.timestamp,
        value: record.canonicalValue,
        unit: record.canonicalUnit,
        canonicalValue: record.canonicalValue,
        canonicalUnit: record.canonicalUnit,
        valueKind: record.valueKind,
      })),
    });
  }
  return trends.sort((a, b) => a.name.localeCompare(b.name));
}

export function latestMeasurement(records: ReadonlyArray<MeasurementRecord>): MeasurementRecord | null {
  if (records.length === 0) return null;
  return [...records].sort((a, b) => b.timestamp.localeCompare(a.timestamp))[0];
}
