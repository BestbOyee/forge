import type {
  CatalogComponent,
  CatalogVerificationStatus,
  ComponentSource,
  SpecNumber,
} from "@/types/catalog";
import type { EvidenceConfidence } from "@/types/engineering";
import { catalogEvidenceConfidence } from "@/lib/engineering/labels";

export const CATALOG_VERIFICATION_LABELS: Record<CatalogVerificationStatus, string> = {
  verified: "Verified",
  "partially-verified": "Partially verified",
  estimated: "Estimated",
  unverified: "Unverified",
};

function formatNumber(value: number): string {
  if (!Number.isFinite(value)) return "—";
  const rounded = Math.round(value * 100) / 100;
  return String(rounded);
}

export function formatSpecNumber(spec: SpecNumber | undefined | null): string {
  if (!spec) return "Unavailable";
  const unit = spec.unit === ":1" ? ":1" : ` ${spec.unit}`;
  if (spec.min != null && spec.max != null) {
    if (spec.min === spec.max) return `${formatNumber(spec.min)}${unit}`;
    return `${formatNumber(spec.min)}–${formatNumber(spec.max)}${unit}`;
  }
  if (spec.value != null) return `${formatNumber(spec.value)}${unit}`;
  if (spec.min != null) return `≥ ${formatNumber(spec.min)}${unit}`;
  if (spec.max != null) return `≤ ${formatNumber(spec.max)}${unit}`;
  return "Unavailable";
}

/** Numeric bounds of a spec, regardless of whether it is a value or a range. */
export function specBounds(spec: SpecNumber | undefined | null): {
  min: number | null;
  max: number | null;
  nominal: number | null;
} {
  if (!spec) return { min: null, max: null, nominal: null };
  const min = spec.min ?? spec.value ?? null;
  const max = spec.max ?? spec.value ?? null;
  const nominal = spec.value ?? (spec.min != null && spec.max != null ? (spec.min + spec.max) / 2 : (spec.value ?? null));
  return { min, max, nominal };
}

export interface SpecRow {
  id: string;
  section: string;
  label: string;
  value: string;
  explanation: string;
  verification: CatalogVerificationStatus;
  evidence: EvidenceConfidence;
  sourceLabel: string | null;
  sourceUrl: string | null;
  advanced: boolean;
}

interface RowContext {
  component: CatalogComponent;
  verification?: CatalogVerificationStatus;
  sourceIds?: string[];
  advanced?: boolean;
}

function pickSource(component: CatalogComponent, sourceIds?: string[]): ComponentSource | null {
  if (component.sources.length === 0) return null;
  if (sourceIds && sourceIds.length > 0) {
    const found = component.sources.find((source) => sourceIds.includes(source.id));
    if (found) return found;
  }
  return component.sources[0];
}

function row(
  ctx: RowContext,
  id: string,
  section: string,
  label: string,
  value: string,
  explanation: string,
  options: { verification?: CatalogVerificationStatus; sourceIds?: string[]; advanced?: boolean } = {},
): SpecRow {
  const source = pickSource(ctx.component, options.sourceIds ?? ctx.sourceIds);
  const verification = options.verification ?? ctx.verification ?? ctx.component.verificationStatus;
  const evidence: EvidenceConfidence = source
    ? catalogEvidenceConfidence(verification, true)
    : verification === "estimated"
      ? "estimated"
      : "unknown";
  return {
    id,
    section,
    label,
    value,
    explanation,
    verification,
    evidence,
    sourceLabel: source ? `${source.publisher} — ${source.title}` : null,
    sourceUrl: source?.url ?? null,
    advanced: options.advanced ?? ctx.advanced ?? false,
  };
}

function addNumber(
  rows: SpecRow[],
  ctx: RowContext,
  section: string,
  id: string,
  label: string,
  spec: SpecNumber | undefined,
  explanation: string,
  options: { advanced?: boolean } = {},
): void {
  if (!spec) return;
  rows.push(
    row(ctx, id, section, label, formatSpecNumber(spec), explanation, {
      verification: spec.verification,
      sourceIds: spec.sourceIds,
      advanced: options.advanced,
    }),
  );
}

const EXPLANATIONS = {
  supplyVoltage:
    "The voltage range the component needs to operate. Too little can cause resets or wrong readings; too much can permanently damage it.",
  externalInputVoltage:
    "An extra power input (like a barrel jack) with its own allowed range. Check which input you are using.",
  logicVoltage:
    "The voltage used for digital signals. A controller and a peripheral must use compatible logic levels; 5 V into a 3.3 V-only input can damage it.",
  currentDrawTypical:
    "Normal current use. Add all components together to check the supply can provide enough current.",
  currentDrawMax:
    "The highest current the component should draw in normal use. Combined loads must stay under the supply's rating.",
  peakCurrent:
    "Short-term maximum current, such as a motor stall. The supply and driver must handle this peak, not only the average.",
  outputVoltage: "The voltage this part delivers to the circuit it powers.",
  outputCurrentMax: "The most current this part can supply continuously. Loads must stay below it, with margin.",
  outputCurrentPeak: "The most current this part can supply briefly, such as during motor start-up.",
  inputVoltage: "The voltage range this part accepts on its input. Outside it, the output cannot stay regulated.",
  motorSupplyVoltage: "The motor power voltage for a driver. It must match the motor and battery, separate from logic voltage.",
  perChannelContinuousCurrent:
    "Current a driver channel can supply continuously. Compare it with the motor's normal and stall current.",
  perChannelPeakCurrent: "Short-term current a driver channel can supply. Stall current must not exceed the driver's peak rating.",
  channels: "How many separate outputs this part can drive. Each motor needs one channel.",
  digitalPins: "Total general-purpose digital pins available. Sensors, drivers, and displays all need pins.",
  pwmPins: "Pins that can produce PWM signals, needed for speed and servo control.",
  analogPins: "Pins that can read analog voltages directly. Analog sensors need one each.",
  i2cBuses: "Number of I2C buses. Many I2C devices can share one bus if their addresses are different.",
  spiBuses: "Number of SPI buses. Each device on a bus also needs its own chip-select pin.",
  uartBuses: "Number of UART serial ports. Each UART device needs one port (two pins).",
  maxCurrentPerIoPin: "Maximum current one I/O pin should supply. Motors and servos need a separate driver, not a GPIO pin.",
  nominalVoltage: "The typical operating voltage. A battery starts above this when fully charged and falls as it discharges.",
  voltageRange: "The voltage the battery or supply can deliver over its operating range.",
  capacityMah: "Battery capacity in milliampere-hours. Higher capacity means longer run time at the same current.",
  continuousDischargeCurrent: "The current the battery can supply continuously. The total load must stay below it.",
  peakDischargeCurrent: "The highest current the battery can supply briefly. Motor start-up and stall draw peaks.",
  chargeVoltageMax: "The maximum voltage used to charge the battery. Use a charger designed for this exact cell type.",
  chargeCurrentMax: "The maximum charging current supported by the charger. Charging too fast can damage a cell.",
  lengthMm: "One physical dimension. Use it to check fit inside your frame or enclosure.",
  widthMm: "One physical dimension. Use it to check fit inside your frame or enclosure.",
  heightMm: "One physical dimension. Use it to check fit inside your frame or enclosure.",
  diameterMm: "A round dimension such as a motor body or wheel diameter. It affects mounting and motion.",
  massG: "Mass in grams. Weight adds up and affects motor load and frame strength.",
  shaftDiameterMm: "The diameter of the rotating shaft. A wheel or hub must match this size and shaft type.",
  shaftLengthMm: "How far the shaft extends, which limits how the hub or coupling can attach.",
  boreDiameterMm: "The inside diameter of a bearing or hub. The shaft must match it for a proper fit.",
  outerDiameterMm: "The outside diameter of a bearing. The mount or housing must match it.",
  bearingWidthMm: "The width of the bearing, which affects how it sits in a housing.",
  gearRatio: "How many motor turns produce one output turn. Larger numbers give more torque and lower speed.",
  stallTorqueKgCm: "Maximum torque at stall (when the output cannot turn). Continuous torque is lower.",
  ratedTorqueKgCm: "Torque the motor or servo can deliver continuously without overheating.",
  noLoadSpeedRpm: "How fast the output turns with no load, in revolutions per minute. Speed drops under load.",
  speedRpm: "Rotational speed in revolutions per minute.",
  dynamicLoadRatingN: "Load a bearing can carry while rotating for its rated life. Exceeding it shortens bearing life.",
  staticLoadRatingN: "Load a bearing can hold while stationary without permanent deformation.",
  limitingSpeedRpm: "Maximum recommended rotational speed for the bearing.",
  temperatureRange: "Temperature range where the sensor is specified to work accurately.",
  humidityRange: "Relative humidity range where the sensor is specified to work.",
  pressureRange: "Atmospheric pressure range the sensor can measure. 1 hPa equals 1 mbar.",
  responseTimeMs: "How quickly the sensor responds to a change. Slower sensors are fine for weather, not fast control.",
  preheatHours: "Time the sensor must be powered before readings become stable.",
  clockMhz: "Processor clock speed. Higher is faster, but most student sensor tasks need very little.",
  flashKb: "Program storage memory. Larger programs or libraries need more flash.",
  sramKb: "Working memory for variables and buffers. Large buffers or many libraries can exceed it.",
} as const;

/**
 * Build student-friendly specification rows from the structured catalog data.
 * Missing fields are simply omitted; they are never shown as "N/A" specs.
 */
export function buildSpecRows(component: CatalogComponent): SpecRow[] {
  const rows: SpecRow[] = [];
  const ctx: RowContext = { component };
  const sectionE = "Power & electrical";
  const sectionC = "Communication & pins";
  const sectionM = "Mechanical";
  const sectionV = "Environment";
  const sectionP = "Processing";

  const e = component.specs.electrical;
  if (e) {
    addNumber(rows, ctx, sectionE, "supplyVoltage", "Supply voltage", e.supplyVoltage, EXPLANATIONS.supplyVoltage);
    addNumber(rows, ctx, sectionE, "externalInputVoltage", "Alternate input voltage", e.externalInputVoltage, EXPLANATIONS.externalInputVoltage, { advanced: true });
    addNumber(rows, ctx, sectionE, "logicVoltage", "Logic-level voltage", e.logicVoltage, EXPLANATIONS.logicVoltage);
    if (e.logicTolerant5V !== undefined) {
      rows.push(
        row(
          ctx,
          "logicTolerant5V",
          sectionE,
          "5 V tolerant inputs",
          e.logicTolerant5V ? "Yes (per source)" : "No (per source)",
          "Whether 5 V signals can be applied directly to digital inputs. When false, use level shifting.",
          { advanced: true },
        ),
      );
    }
    addNumber(rows, ctx, sectionE, "currentDrawTypical", "Typical current draw", e.currentDrawTypical, EXPLANATIONS.currentDrawTypical);
    addNumber(rows, ctx, sectionE, "currentDrawMax", "Maximum current draw", e.currentDrawMax, EXPLANATIONS.currentDrawMax);
    addNumber(rows, ctx, sectionE, "peakCurrent", "Peak current", e.peakCurrent, EXPLANATIONS.peakCurrent, { advanced: true });
    addNumber(rows, ctx, sectionE, "outputVoltage", "Output voltage", e.outputVoltage, EXPLANATIONS.outputVoltage);
    addNumber(rows, ctx, sectionE, "outputCurrentMax", "Continuous output current", e.outputCurrentMax, EXPLANATIONS.outputCurrentMax);
    addNumber(rows, ctx, sectionE, "outputCurrentPeak", "Peak output current", e.outputCurrentPeak, EXPLANATIONS.outputCurrentPeak, { advanced: true });
    addNumber(rows, ctx, sectionE, "inputVoltage", "Input voltage range", e.inputVoltage, EXPLANATIONS.inputVoltage);
    addNumber(rows, ctx, sectionE, "motorSupplyVoltage", "Motor supply voltage (VM)", e.motorSupplyVoltage, EXPLANATIONS.motorSupplyVoltage);
    addNumber(rows, ctx, sectionE, "perChannelContinuousCurrent", "Continuous current per channel", e.perChannelContinuousCurrent, EXPLANATIONS.perChannelContinuousCurrent);
    addNumber(rows, ctx, sectionE, "perChannelPeakCurrent", "Peak current per channel", e.perChannelPeakCurrent, EXPLANATIONS.perChannelPeakCurrent, { advanced: true });
    if (e.channels != null) {
      rows.push(row(ctx, "channels", sectionE, "Channels", String(e.channels), EXPLANATIONS.channels));
    }
    if (e.digitalPins != null) rows.push(row(ctx, "digitalPins", sectionC, "Digital I/O pins", String(e.digitalPins), EXPLANATIONS.digitalPins));
    if (e.pwmPins != null) rows.push(row(ctx, "pwmPins", sectionC, "PWM-capable pins", String(e.pwmPins), EXPLANATIONS.pwmPins));
    if (e.analogPins != null) rows.push(row(ctx, "analogPins", sectionC, "Analog input pins", String(e.analogPins), EXPLANATIONS.analogPins));
    if (e.i2cBuses != null) rows.push(row(ctx, "i2cBuses", sectionC, "I2C buses", String(e.i2cBuses), EXPLANATIONS.i2cBuses, { advanced: true }));
    if (e.spiBuses != null) rows.push(row(ctx, "spiBuses", sectionC, "SPI buses", String(e.spiBuses), EXPLANATIONS.spiBuses, { advanced: true }));
    if (e.uartBuses != null) rows.push(row(ctx, "uartBuses", sectionC, "UART ports", String(e.uartBuses), EXPLANATIONS.uartBuses, { advanced: true }));
    addNumber(rows, ctx, sectionE, "maxCurrentPerIoPin", "Maximum current per I/O pin", e.maxCurrentPerIoPin, EXPLANATIONS.maxCurrentPerIoPin, { advanced: true });
    for (const output of e.regulatedOutputs ?? []) {
      rows.push(
        row(
          ctx,
          `regulatedOutput-${output.name}`,
          sectionE,
          `Regulated output: ${output.name}`,
          `${formatNumber(output.voltage)} V, up to ${formatNumber(output.maxCurrentMa)} mA`,
          `A voltage rail this board can provide to small external circuits. Keep the total load under ${formatNumber(output.maxCurrentMa)} mA.${output.note ? ` ${output.note}` : ""}`,
          { sourceIds: output.sourceIds, advanced: true },
        ),
      );
    }
  }

  const p = component.specs.power;
  if (p) {
    addNumber(rows, ctx, sectionE, "nominalVoltage", "Nominal voltage", p.nominalVoltage, EXPLANATIONS.nominalVoltage);
    addNumber(rows, ctx, sectionE, "voltageRange", "Voltage range", p.voltageRange, EXPLANATIONS.voltageRange, { advanced: true });
    addNumber(rows, ctx, sectionE, "capacityMah", "Capacity", p.capacityMah, EXPLANATIONS.capacityMah);
    addNumber(rows, ctx, sectionE, "continuousDischargeCurrent", "Continuous discharge current", p.continuousDischargeCurrent, EXPLANATIONS.continuousDischargeCurrent);
    addNumber(rows, ctx, sectionE, "peakDischargeCurrent", "Peak discharge current", p.peakDischargeCurrent, EXPLANATIONS.peakDischargeCurrent, { advanced: true });
    addNumber(rows, ctx, sectionE, "chargeVoltageMax", "Maximum charge voltage", p.chargeVoltageMax, EXPLANATIONS.chargeVoltageMax);
    addNumber(rows, ctx, sectionE, "chargeCurrentMax", "Maximum charge current", p.chargeCurrentMax, EXPLANATIONS.chargeCurrentMax);
    if (p.chemistry) rows.push(row(ctx, "chemistry", sectionE, "Chemistry", p.chemistry, "The battery chemistry determines the safe charge voltage and handling rules."));
    if (p.connector) rows.push(row(ctx, "connector", sectionE, "Connector", p.connector, "The physical plug on the battery or power lead. Adapters must match polarity and current rating.", { advanced: true }));
  }

  const c = component.specs.communication;
  if (c) {
    if (c.protocols && c.protocols.length > 0) {
      rows.push(
        row(
          ctx,
          "protocols",
          sectionC,
          "Supported protocols",
          c.protocols.join(", "),
          "How this component talks to a controller. The controller must support at least one of the same interfaces.",
        ),
      );
    }
    if (c.i2cAddresses && c.i2cAddresses.length > 0) {
      rows.push(
        row(
          ctx,
          "i2cAddresses",
          sectionC,
          "I2C address",
          c.i2cAddresses.join(" or "),
          "The address used on an I2C bus. Two devices at the same fixed address cannot share a bus; selectable addresses can be changed.",
        ),
      );
    }
    if (c.addressSelectable !== undefined) {
      rows.push(row(ctx, "addressSelectable", sectionC, "Address selectable", c.addressSelectable ? "Yes" : "No", "Whether the address can be changed with a pin or jumper.", { advanced: true }));
    }
    if (c.pwmChannels != null) rows.push(row(ctx, "pwmChannels", sectionC, "PWM channels needed", String(c.pwmChannels), "PWM outputs this device needs from the controller.", { advanced: true }));
    if (c.digitalSignals != null) rows.push(row(ctx, "digitalSignals", sectionC, "Digital signals needed", String(c.digitalSignals), "Ordinary digital pins this device needs in addition to shared buses.", { advanced: true }));
    if (c.analogChannels != null) rows.push(row(ctx, "analogChannels", sectionC, "Analog inputs needed", String(c.analogChannels), "Analog input pins this device needs from the controller.", { advanced: true }));
    for (const [index, note] of (c.notes ?? []).entries()) {
      rows.push(row(ctx, `communicationNote-${index}`, sectionC, "Interface note", note, "Related details about wiring and using the interface.", { advanced: true }));
    }
  }

  const m = component.specs.mechanical;
  if (m) {
    addNumber(rows, ctx, sectionM, "lengthMm", "Length", m.lengthMm, EXPLANATIONS.lengthMm);
    addNumber(rows, ctx, sectionM, "widthMm", "Width", m.widthMm, EXPLANATIONS.widthMm);
    addNumber(rows, ctx, sectionM, "heightMm", "Height", m.heightMm, EXPLANATIONS.heightMm);
    addNumber(rows, ctx, sectionM, "diameterMm", "Diameter", m.diameterMm, EXPLANATIONS.diameterMm);
    addNumber(rows, ctx, sectionM, "massG", "Mass", m.massG, EXPLANATIONS.massG);
    addNumber(rows, ctx, sectionM, "shaftDiameterMm", "Shaft diameter", m.shaftDiameterMm, EXPLANATIONS.shaftDiameterMm);
    if (m.shaftType) rows.push(row(ctx, "shaftType", sectionM, "Shaft type", m.shaftType, "The shape of the shaft. A D-shaft has a flat side for a set screw; round shafts need a press fit or collar."));
    addNumber(rows, ctx, sectionM, "shaftLengthMm", "Shaft length", m.shaftLengthMm, EXPLANATIONS.shaftLengthMm, { advanced: true });
    addNumber(rows, ctx, sectionM, "boreDiameterMm", "Bore diameter", m.boreDiameterMm, EXPLANATIONS.boreDiameterMm);
    addNumber(rows, ctx, sectionM, "outerDiameterMm", "Outer diameter", m.outerDiameterMm, EXPLANATIONS.outerDiameterMm);
    addNumber(rows, ctx, sectionM, "bearingWidthMm", "Width", m.bearingWidthMm, EXPLANATIONS.bearingWidthMm, { advanced: true });
    if (m.supportedBoreMm && m.supportedBoreMm.length > 0) {
      rows.push(row(ctx, "supportedBoreMm", sectionM, "Supported shaft diameters", m.supportedBoreMm.map((value) => `${value} mm`).join(", "), "Shaft sizes this hub or coupling can grip."));
    }
    if (m.supportedShaftTypes && m.supportedShaftTypes.length > 0) {
      rows.push(row(ctx, "supportedShaftTypes", sectionM, "Supported shaft types", m.supportedShaftTypes.join(", "), "Shaft shapes this hub or coupling can grip without an adapter."));
    }
    addNumber(rows, ctx, sectionM, "gearRatio", "Gear ratio", m.gearRatio, EXPLANATIONS.gearRatio);
    addNumber(rows, ctx, sectionM, "stallTorqueKgCm", "Stall torque", m.stallTorqueKgCm, EXPLANATIONS.stallTorqueKgCm);
    addNumber(rows, ctx, sectionM, "ratedTorqueKgCm", "Rated torque", m.ratedTorqueKgCm, EXPLANATIONS.ratedTorqueKgCm);
    addNumber(rows, ctx, sectionM, "noLoadSpeedRpm", "No-load speed", m.noLoadSpeedRpm, EXPLANATIONS.noLoadSpeedRpm);
    addNumber(rows, ctx, sectionM, "speedRpm", "Speed", m.speedRpm, EXPLANATIONS.speedRpm);
    addNumber(rows, ctx, sectionM, "dynamicLoadRatingN", "Dynamic load rating", m.dynamicLoadRatingN, EXPLANATIONS.dynamicLoadRatingN, { advanced: true });
    addNumber(rows, ctx, sectionM, "staticLoadRatingN", "Static load rating", m.staticLoadRatingN, EXPLANATIONS.staticLoadRatingN, { advanced: true });
    addNumber(rows, ctx, sectionM, "limitingSpeedRpm", "Limiting speed", m.limitingSpeedRpm, EXPLANATIONS.limitingSpeedRpm, { advanced: true });
    if (m.mountingNote) rows.push(row(ctx, "mountingNote", sectionM, "Mounting", m.mountingNote, "How the part attaches mechanically. Check hole spacing and fastener sizes against your design.", { advanced: true }));
  }

  const env = component.specs.environmental;
  if (env) {
    addNumber(rows, ctx, sectionV, "temperatureRange", "Temperature range", env.temperatureRange, EXPLANATIONS.temperatureRange);
    addNumber(rows, ctx, sectionV, "humidityRange", "Humidity range", env.humidityRange, EXPLANATIONS.humidityRange);
    addNumber(rows, ctx, sectionV, "pressureRange", "Pressure range", env.pressureRange, EXPLANATIONS.pressureRange);
    addNumber(rows, ctx, sectionV, "responseTimeMs", "Response time", env.responseTimeMs, EXPLANATIONS.responseTimeMs, { advanced: true });
    addNumber(rows, ctx, sectionV, "preheatHours", "Preheat time", env.preheatHours, EXPLANATIONS.preheatHours);
  }

  const comp = component.specs.compute;
  if (comp) {
    if (comp.processor) rows.push(row(ctx, "processor", sectionP, "Processor", comp.processor, "The main chip that runs your program."));
    addNumber(rows, ctx, sectionP, "clockMhz", "Clock speed", comp.clockMhz, EXPLANATIONS.clockMhz, { advanced: true });
    addNumber(rows, ctx, sectionP, "flashKb", "Program memory (flash)", comp.flashKb, EXPLANATIONS.flashKb, { advanced: true });
    addNumber(rows, ctx, sectionP, "sramKb", "Working memory (SRAM)", comp.sramKb, EXPLANATIONS.sramKb, { advanced: true });
  }

  return rows;
}

/** Short text summaries used to seed project component specification lists. */
export function summarizeCatalogSpecs(component: CatalogComponent, maxItems = 8): string[] {
  const rows = buildSpecRows(component).filter(
    (item) =>
      ["supplyVoltage", "logicVoltage", "nominalVoltage", "protocols", "i2cAddresses", "shaftDiameterMm", "shaftType", "outputVoltage", "outputCurrentMax", "currentDrawMax", "noLoadSpeedRpm", "stallTorqueKgCm"].includes(
        item.id,
      ),
  );
  return rows.slice(0, maxItems).map((item) => `${item.label}: ${item.value}`);
}

export function formatSourceLine(source: ComponentSource): string {
  return `${source.publisher} — ${source.title}`;
}
