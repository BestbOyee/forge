/**
 * Structured component catalog types for FORGE Phase 3.
 *
 * The catalog is global, read-only reference data stored separately from
 * project selections. Project components reference a catalog record by id but
 * never modify it.
 */

export const CATALOG_DISCIPLINES = [
  "electronics",
  "robotics",
  "power-systems",
  "mechanical",
  "aerospace",
  "environmental",
] as const;
export type CatalogDiscipline = (typeof CATALOG_DISCIPLINES)[number];

export const CATALOG_VERIFICATION_STATUSES = [
  "verified",
  "partially-verified",
  "estimated",
  "unverified",
] as const;
export type CatalogVerificationStatus = (typeof CATALOG_VERIFICATION_STATUSES)[number];

export const CATALOG_SOURCE_TYPES = [
  "manufacturer-datasheet",
  "manufacturer-product-page",
  "official-documentation",
  "estimated-reference",
  "student-provided",
] as const;
export type CatalogSourceType = (typeof CATALOG_SOURCE_TYPES)[number];

export interface ComponentSource {
  id: string;
  title: string;
  publisher: string;
  url: string | null;
  type: CatalogSourceType;
  accessedAt?: string | null;
  note?: string;
}

export type SpecUnit =
  | "V"
  | "A"
  | "mA"
  | "µA"
  | "W"
  | "mAh"
  | "mm"
  | "cm"
  | "m"
  | "g"
  | "kg"
  | "kg·cm"
  | "rpm"
  | "Hz"
  | "kHz"
  | "MHz"
  | "ms"
  | "h"
  | "°C"
  | "%RH"
  | "hPa"
  | "mbar"
  | "MPa"
  | "L/min"
  | "pulses/L"
  | "N"
  | "kN"
  | "Ω"
  | "KB"
  | ":1";

export const SPEC_UNITS: readonly SpecUnit[] = [
  "V",
  "A",
  "mA",
  "µA",
  "W",
  "mAh",
  "mm",
  "cm",
  "m",
  "g",
  "kg",
  "kg·cm",
  "rpm",
  "Hz",
  "kHz",
  "MHz",
  "ms",
  "h",
  "°C",
  "%RH",
  "hPa",
  "mbar",
  "MPa",
  "L/min",
  "pulses/L",
  "N",
  "kN",
  "Ω",
  "KB",
  ":1",
] as const;

/**
 * A numeric specification with explicit units. Use `value` for a single
 * rating or `min`/`max` for a range. At least one numeric field is required.
 * A field-level verification or source can override the component default.
 */
export interface SpecNumber {
  value?: number;
  min?: number;
  max?: number;
  unit: SpecUnit;
  note?: string;
  verification?: CatalogVerificationStatus;
  sourceIds?: string[];
}

export interface RegulatedOutputSpec {
  name: string;
  voltage: number;
  maxCurrentMa: number;
  note?: string;
  sourceIds?: string[];
}

export interface ElectricalSpecs {
  /** Supply voltage accepted by the component in its normal wiring. */
  supplyVoltage?: SpecNumber;
  /** Optional alternate input (for example an onboard barrel-jack regulator). */
  externalInputVoltage?: SpecNumber;
  /** Input/output logic-level voltage of the digital I/O. */
  logicVoltage?: SpecNumber;
  /** True only when the source documents 5 V tolerance on 3.3 V inputs. */
  logicTolerant5V?: boolean;
  currentDrawTypical?: SpecNumber;
  currentDrawMax?: SpecNumber;
  peakCurrent?: SpecNumber;
  /** Regulated output voltage (power supply, regulator, or charger). */
  outputVoltage?: SpecNumber;
  /** Continuous output current capacity. */
  outputCurrentMax?: SpecNumber;
  /** Peak output current capacity when documented. */
  outputCurrentPeak?: SpecNumber;
  /** Input voltage accepted by a regulator or charger. */
  inputVoltage?: SpecNumber;
  /** Motor supply (VM) for motor drivers. */
  motorSupplyVoltage?: SpecNumber;
  perChannelContinuousCurrent?: SpecNumber;
  perChannelPeakCurrent?: SpecNumber;
  channels?: number;
  digitalPins?: number;
  pwmPins?: number;
  analogPins?: number;
  i2cBuses?: number;
  spiBuses?: number;
  uartBuses?: number;
  maxCurrentPerIoPin?: SpecNumber;
  regulatedOutputs?: RegulatedOutputSpec[];
}

export interface PowerSpecs {
  nominalVoltage?: SpecNumber;
  voltageRange?: SpecNumber;
  capacityMah?: SpecNumber;
  continuousDischargeCurrent?: SpecNumber;
  peakDischargeCurrent?: SpecNumber;
  chargeVoltageMax?: SpecNumber;
  chargeCurrentMax?: SpecNumber;
  chemistry?: string;
  connector?: string;
}

export type ShaftType = "D-shaft" | "round";

export interface MechanicalSpecs {
  lengthMm?: SpecNumber;
  widthMm?: SpecNumber;
  heightMm?: SpecNumber;
  diameterMm?: SpecNumber;
  massG?: SpecNumber;
  shaftDiameterMm?: SpecNumber;
  shaftType?: ShaftType;
  shaftLengthMm?: SpecNumber;
  boreDiameterMm?: SpecNumber;
  outerDiameterMm?: SpecNumber;
  bearingWidthMm?: SpecNumber;
  supportedShaftTypes?: ShaftType[];
  supportedBoreMm?: number[];
  gearRatio?: SpecNumber;
  stallTorqueKgCm?: SpecNumber;
  ratedTorqueKgCm?: SpecNumber;
  noLoadSpeedRpm?: SpecNumber;
  speedRpm?: SpecNumber;
  dynamicLoadRatingN?: SpecNumber;
  staticLoadRatingN?: SpecNumber;
  limitingSpeedRpm?: SpecNumber;
  mountingNote?: string;
}

export const COMMUNICATION_PROTOCOLS = [
  "I2C",
  "SPI",
  "UART",
  "PWM",
  "Digital",
  "Analog",
  "USB",
  "WiFi",
  "Bluetooth",
] as const;
export type CommunicationProtocol = (typeof COMMUNICATION_PROTOCOLS)[number];

export interface CommunicationSpecs {
  protocols?: CommunicationProtocol[];
  i2cAddresses?: string[];
  addressSelectable?: boolean;
  pwmChannels?: number;
  digitalSignals?: number;
  analogChannels?: number;
  notes?: string[];
}

export interface EnvironmentalSpecs {
  temperatureRange?: SpecNumber;
  humidityRange?: SpecNumber;
  pressureRange?: SpecNumber;
  responseTimeMs?: SpecNumber;
  preheatHours?: SpecNumber;
}

export interface ComputeSpecs {
  processor?: string;
  clockMhz?: SpecNumber;
  flashKb?: SpecNumber;
  sramKb?: SpecNumber;
}

export interface CatalogSpecs {
  electrical?: ElectricalSpecs;
  power?: PowerSpecs;
  mechanical?: MechanicalSpecs;
  communication?: CommunicationSpecs;
  environmental?: EnvironmentalSpecs;
  compute?: ComputeSpecs;
}

export const CATALOG_SOURCE_DATA_KINDS = [
  "manufacturer-datasheet",
  "manufacturer-product-page",
  "official-documentation",
  "estimated",
  "unverified",
] as const;
export type CatalogDataSourceKind = (typeof CATALOG_SOURCE_DATA_KINDS)[number];

export interface CatalogResourceRequirements {
  software?: string[];
  tools?: string[];
  programmingLanguage?: string;
}

export interface CatalogComponent {
  id: string;
  name: string;
  manufacturer: string | null;
  model: string | null;
  category: string;
  disciplines: CatalogDiscipline[];
  description: string;
  primaryFunction: string;
  typicalApplications: string[];
  specs: CatalogSpecs;
  operatingRequirements: string[];
  compatibilityConstraints: string[];
  requiredSupportingComponents: string[];
  resourceRequirements: CatalogResourceRequirements;
  /** Rough reference price in USD, only when a reliable source exists. */
  estimatedCostUsd: number | null;
  costNote: string | null;
  currency: "USD";
  dataSource: string;
  sources: ComponentSource[];
  verificationStatus: CatalogVerificationStatus;
  verificationNotes: string[];
  lastVerifiedDate: string | null;
  aliases: string[];
  tags: string[];
}

export interface CatalogCategory {
  id: string;
  label: string;
  disciplines: CatalogDiscipline[];
  description: string;
}

/** How the compatibility engine interprets a catalog component's role. */
export type ComponentRole =
  | "controller"
  | "power-source"
  | "regulator"
  | "charger"
  | "motor-driver"
  | "motor"
  | "servo"
  | "wheel"
  | "sensor"
  | "communication"
  | "mechanical"
  | "passive"
  | "other";
