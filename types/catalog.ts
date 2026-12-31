/**
 * Structured component catalog types for FORGE.
 *
 * The catalog is global, read-only reference data stored separately from
 * project selections. Project components reference a catalog record by id but
 * never modify it.
 *
 * Phase 5 expands the catalog with explicit subcategories, catalog groups,
 * field-level provenance, geometry metadata, interfaces, and procurement
 * references. All new fields are optional so existing saved projects and
 * catalog records stay compatible.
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

/** Top-level library groups used for hierarchical navigation and reporting. */
export const CATALOG_GROUPS = [
  "electronics",
  "motors-actuators",
  "sensors-instrumentation",
  "power-systems",
  "mechanical",
  "structural-materials",
  "robotics-motion",
  "aerospace",
  "environmental",
  "tools-connectors",
] as const;
export type CatalogGroup = (typeof CATALOG_GROUPS)[number];

export const CATALOG_GROUP_LABELS: Record<CatalogGroup, string> = {
  electronics: "Electronics and microcontrollers",
  "motors-actuators": "Motors and actuators",
  "sensors-instrumentation": "Sensors and instrumentation",
  "power-systems": "Power systems and batteries",
  mechanical: "Mechanical components and hardware",
  "structural-materials": "Structural materials and components",
  "robotics-motion": "Robotics and motion systems",
  aerospace: "Aerospace components",
  environmental: "Environmental engineering",
  "tools-connectors": "Tools, connectors, and supporting hardware",
};

export const CATALOG_VERIFICATION_STATUSES = [
  "verified",
  "partially-verified",
  "estimated",
  "unverified",
] as const;
export type CatalogVerificationStatus = (typeof CATALOG_VERIFICATION_STATUSES)[number];

/** Field-level confidence status used in provenance records. */
export const CATALOG_DATA_CONFIDENCE = ["verified", "estimated", "unknown"] as const;
export type CatalogDataConfidence = (typeof CATALOG_DATA_CONFIDENCE)[number];

export const CATALOG_SOURCE_TYPES = [
  "manufacturer-datasheet",
  "manufacturer-product-page",
  "official-documentation",
  "distributor-product-page",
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
  | "mW"
  | "kW"
  | "Wh"
  | "kWh"
  | "mAh"
  | "mm"
  | "cm"
  | "m"
  | "in"
  | "mm²"
  | "g"
  | "kg"
  | "kg·cm"
  | "gf·cm"
  | "N·m"
  | "N"
  | "kN"
  | "rpm"
  | "m/s"
  | "°"
  | "Hz"
  | "kHz"
  | "MHz"
  | "ms"
  | "h"
  | "°C"
  | "%RH"
  | "hPa"
  | "mbar"
  | "Pa"
  | "kPa"
  | "bar"
  | "MPa"
  | "kg/m³"
  | "L/min"
  | "pulses/L"
  | "lx"
  | "nm"
  | "µF"
  | "nF"
  | "pF"
  | "µH"
  | "mH"
  | "Ω"
  | "kΩ"
  | "MΩ"
  | "KB"
  | ":1";

export const SPEC_UNITS: readonly SpecUnit[] = [
  "V",
  "A",
  "mA",
  "µA",
  "W",
  "mW",
  "kW",
  "Wh",
  "kWh",
  "mAh",
  "mm",
  "cm",
  "m",
  "in",
  "mm²",
  "g",
  "kg",
  "kg·cm",
  "gf·cm",
  "N·m",
  "N",
  "kN",
  "rpm",
  "m/s",
  "°",
  "Hz",
  "kHz",
  "MHz",
  "ms",
  "h",
  "°C",
  "%RH",
  "hPa",
  "mbar",
  "Pa",
  "kPa",
  "bar",
  "MPa",
  "kg/m³",
  "L/min",
  "pulses/L",
  "lx",
  "nm",
  "µF",
  "nF",
  "pF",
  "µH",
  "mH",
  "Ω",
  "kΩ",
  "MΩ",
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
  /** Connector used for the main electrical connection when documented. */
  connector?: string;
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
  energyWh?: SpecNumber;
  cells?: number;
  chemistry?: string;
  connector?: string;
}

export type ShaftType = "D-shaft" | "round";

export interface MechanicalSpecs {
  lengthMm?: SpecNumber;
  widthMm?: SpecNumber;
  heightMm?: SpecNumber;
  thicknessMm?: SpecNumber;
  diameterMm?: SpecNumber;
  massG?: SpecNumber;
  material?: string;
  densityKgM3?: SpecNumber;
  tensileStrengthMpa?: SpecNumber;
  mountingNote?: string;
  mountingHoleSpacingMm?: SpecNumber;
  mountingHoleDiameterMm?: SpecNumber;
  threadSize?: string;
  shaftDiameterMm?: SpecNumber;
  shaftType?: ShaftType;
  shaftLengthMm?: SpecNumber;
  boreDiameterMm?: SpecNumber;
  outerDiameterMm?: SpecNumber;
  bearingWidthMm?: SpecNumber;
  supportedShaftTypes?: ShaftType[];
  supportedBoreMm?: number[];
  gearRatio?: SpecNumber;
  gearTeeth?: number;
  gearModuleMm?: SpecNumber;
  stallTorqueKgCm?: SpecNumber;
  ratedTorqueKgCm?: SpecNumber;
  noLoadSpeedRpm?: SpecNumber;
  speedRpm?: SpecNumber;
  dynamicLoadRatingN?: SpecNumber;
  staticLoadRatingN?: SpecNumber;
  limitingSpeedRpm?: SpecNumber;
  forceRatingN?: SpecNumber;
  strokeLengthMm?: SpecNumber;
  rotationRangeDeg?: SpecNumber;
  loadCapacityKg?: SpecNumber;
  /** Propeller pitch in inches (diameter is the usual inch designation in the name). */
  propellerPitchIn?: SpecNumber;
  /** Liquid or air flow rate for pumps, valves, and flow sensors. */
  flowRateLpm?: SpecNumber;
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
  "CAN",
  "RS485",
  "1-Wire",
  "LoRa",
  "Ethernet",
  "I2S",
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

/** Geometry family used by the reusable 3D placeholder model system. */
export const CATALOG_GEOMETRY_FAMILIES = [
  "rectangular-enclosure",
  "cylinder",
  "wheel",
  "shaft",
  "gear",
  "beam",
  "plate",
  "board",
  "battery",
  "motor",
  "sensor",
  "connector",
  "panel",
  "bracket",
  "fastener",
  "propeller",
  "generic",
] as const;
export type CatalogGeometryFamily = (typeof CATALOG_GEOMETRY_FAMILIES)[number];

export const CATALOG_GEOMETRY_CONFIDENCE = ["verified", "estimated", "placeholder"] as const;
export type CatalogGeometryConfidence = (typeof CATALOG_GEOMETRY_CONFIDENCE)[number];

export interface CatalogGeometryMeta {
  family: CatalogGeometryFamily;
  /** Future external asset reference such as a local .glb or .gltf file. */
  modelAsset?: string | null;
  /** Default orientation in degrees (XYZ) for the reusable primitive. */
  defaultOrientation?: { x: number; y: number; z: number };
  defaultScale?: number;
  /** Connection point ids described by the interface list. */
  connectionPoints?: string[];
  geometryConfidence: CatalogGeometryConfidence;
}

export const CATALOG_INTERFACE_KINDS = [
  "electrical-power",
  "electrical-signal",
  "communication",
  "shaft",
  "mounting-hole",
  "threaded-mount",
  "structural-join",
  "fluid-port",
] as const;
export type CatalogInterfaceKind = (typeof CATALOG_INTERFACE_KINDS)[number];

export interface CatalogInterface {
  id: string;
  kind: CatalogInterfaceKind;
  type: string;
  direction?: "in" | "out" | "bidirectional";
  protocol?: string;
  connector?: string;
  notes?: string;
  sourceIds?: string[];
}

export interface CatalogFieldProvenance {
  status: CatalogDataConfidence;
  sourceIds?: string[];
  note?: string;
}

export interface CatalogProvenance {
  specificationSource: string;
  datasheetReference: string | null;
  manufacturerReference: string | null;
  verificationStatus: CatalogVerificationStatus;
  lastVerifiedDate: string | null;
  dataConfidence: CatalogDataConfidence;
  /** Optional explicit field-level provenance keyed by field path. */
  fields?: Record<string, CatalogFieldProvenance>;
}

export interface CatalogProcurement {
  manufacturerProductUrl: string | null;
  datasheetUrl: string | null;
  distributorProductUrl: string | null;
  /** Manufacturer-reported price when available; never invented. */
  manufacturerReportedPrice: number | null;
  priceCurrency: string | null;
  priceLastCheckedDate: string | null;
  priceIsEstimate: boolean;
}

export interface CatalogComponent {
  id: string;
  name: string;
  manufacturer: string | null;
  model: string | null;
  category: string;
  /** Optional subcategory for hierarchical browsing and relevant filters. */
  subcategory?: string | null;
  /** Optional top-level catalog group for navigation and reporting. */
  group?: CatalogGroup | null;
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
  /** ISO date used for "recently added" sorting. */
  addedAt?: string | null;
  provenance?: CatalogProvenance | null;
  procurement?: CatalogProcurement | null;
  geometry?: CatalogGeometryMeta | null;
  interfaces?: CatalogInterface[] | null;
}

export interface CatalogCategory {
  id: string;
  label: string;
  group?: CatalogGroup;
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
