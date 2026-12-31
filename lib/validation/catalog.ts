import { z } from "zod";
import {
  CATALOG_DATA_CONFIDENCE,
  CATALOG_DISCIPLINES,
  CATALOG_GEOMETRY_CONFIDENCE,
  CATALOG_GEOMETRY_FAMILIES,
  CATALOG_GROUPS,
  CATALOG_INTERFACE_KINDS,
  CATALOG_SOURCE_TYPES,
  CATALOG_VERIFICATION_STATUSES,
  COMMUNICATION_PROTOCOLS,
  SPEC_UNITS,
  type CatalogComponent,
  type SpecUnit,
} from "@/types/catalog";
import { CATALOG_CATEGORY_MAP } from "@/lib/catalog/categories";

const nonEmpty = (max: number) => z.string().trim().min(1).max(max);

export const catalogSourceSchema = z
  .object({
    id: nonEmpty(60),
    title: nonEmpty(240),
    publisher: nonEmpty(120),
    url: z.string().trim().max(600).nullable(),
    type: z.enum(CATALOG_SOURCE_TYPES),
    accessedAt: z.string().trim().max(30).nullable().optional(),
    note: z.string().trim().max(400).optional(),
  })
  .strict();

export const catalogSpecNumberSchema = z
  .object({
    value: z.number().finite().optional(),
    min: z.number().finite().optional(),
    max: z.number().finite().optional(),
    unit: z.enum(SPEC_UNITS),
    note: z.string().trim().max(400).optional(),
    verification: z.enum(CATALOG_VERIFICATION_STATUSES).optional(),
    sourceIds: z.array(z.string().trim().min(1).max(60)).max(8).optional(),
  })
  .strict()
  .refine(
    (spec) => spec.value !== undefined || spec.min !== undefined || spec.max !== undefined,
    { message: "A specification needs a value, min, or max." },
  )
  .refine(
    (spec) => spec.min === undefined || spec.max === undefined || spec.min <= spec.max,
    { message: "Specification min must not exceed max." },
  );

const regulatedOutputSchema = z
  .object({
    name: nonEmpty(80),
    voltage: z.number().finite(),
    maxCurrentMa: z.number().finite().nonnegative(),
    note: z.string().trim().max(300).optional(),
    sourceIds: z.array(z.string().trim().min(1).max(60)).max(6).optional(),
  })
  .strict();

export const electricalSpecsSchema = z
  .object({
    supplyVoltage: catalogSpecNumberSchema.optional(),
    externalInputVoltage: catalogSpecNumberSchema.optional(),
    logicVoltage: catalogSpecNumberSchema.optional(),
    logicTolerant5V: z.boolean().optional(),
    currentDrawTypical: catalogSpecNumberSchema.optional(),
    currentDrawMax: catalogSpecNumberSchema.optional(),
    peakCurrent: catalogSpecNumberSchema.optional(),
    outputVoltage: catalogSpecNumberSchema.optional(),
    outputCurrentMax: catalogSpecNumberSchema.optional(),
    outputCurrentPeak: catalogSpecNumberSchema.optional(),
    inputVoltage: catalogSpecNumberSchema.optional(),
    motorSupplyVoltage: catalogSpecNumberSchema.optional(),
    perChannelContinuousCurrent: catalogSpecNumberSchema.optional(),
    perChannelPeakCurrent: catalogSpecNumberSchema.optional(),
    channels: z.number().int().min(1).max(100).optional(),
    digitalPins: z.number().int().min(0).max(500).optional(),
    pwmPins: z.number().int().min(0).max(500).optional(),
    analogPins: z.number().int().min(0).max(500).optional(),
    i2cBuses: z.number().int().min(0).max(20).optional(),
    spiBuses: z.number().int().min(0).max(20).optional(),
    uartBuses: z.number().int().min(0).max(20).optional(),
    maxCurrentPerIoPin: catalogSpecNumberSchema.optional(),
    connector: z.string().trim().max(120).optional(),
    regulatedOutputs: z.array(regulatedOutputSchema).max(6).optional(),
  })
  .strict();

export const powerSpecsSchema = z
  .object({
    nominalVoltage: catalogSpecNumberSchema.optional(),
    voltageRange: catalogSpecNumberSchema.optional(),
    capacityMah: catalogSpecNumberSchema.optional(),
    continuousDischargeCurrent: catalogSpecNumberSchema.optional(),
    peakDischargeCurrent: catalogSpecNumberSchema.optional(),
    chargeVoltageMax: catalogSpecNumberSchema.optional(),
    chargeCurrentMax: catalogSpecNumberSchema.optional(),
    energyWh: catalogSpecNumberSchema.optional(),
    cells: z.number().int().min(1).max(1000).optional(),
    chemistry: z.string().trim().max(120).optional(),
    connector: z.string().trim().max(120).optional(),
  })
  .strict();

export const mechanicalSpecsSchema = z
  .object({
    lengthMm: catalogSpecNumberSchema.optional(),
    widthMm: catalogSpecNumberSchema.optional(),
    thicknessMm: catalogSpecNumberSchema.optional(),
    heightMm: catalogSpecNumberSchema.optional(),
    diameterMm: catalogSpecNumberSchema.optional(),
    massG: catalogSpecNumberSchema.optional(),
    material: z.string().trim().max(160).optional(),
    densityKgM3: catalogSpecNumberSchema.optional(),
    tensileStrengthMpa: catalogSpecNumberSchema.optional(),
    mountingHoleSpacingMm: catalogSpecNumberSchema.optional(),
    mountingHoleDiameterMm: catalogSpecNumberSchema.optional(),
    threadSize: z.string().trim().max(40).optional(),
    shaftDiameterMm: catalogSpecNumberSchema.optional(),
    shaftType: z.enum(["D-shaft", "round"]).optional(),
    shaftLengthMm: catalogSpecNumberSchema.optional(),
    boreDiameterMm: catalogSpecNumberSchema.optional(),
    outerDiameterMm: catalogSpecNumberSchema.optional(),
    bearingWidthMm: catalogSpecNumberSchema.optional(),
    supportedShaftTypes: z.array(z.enum(["D-shaft", "round"])).max(4).optional(),
    supportedBoreMm: z.array(z.number().finite().positive()).max(6).optional(),
    gearRatio: catalogSpecNumberSchema.optional(),
    gearTeeth: z.number().int().min(1).max(10000).optional(),
    gearModuleMm: catalogSpecNumberSchema.optional(),
    stallTorqueKgCm: catalogSpecNumberSchema.optional(),
    ratedTorqueKgCm: catalogSpecNumberSchema.optional(),
    noLoadSpeedRpm: catalogSpecNumberSchema.optional(),
    speedRpm: catalogSpecNumberSchema.optional(),
    dynamicLoadRatingN: catalogSpecNumberSchema.optional(),
    staticLoadRatingN: catalogSpecNumberSchema.optional(),
    limitingSpeedRpm: catalogSpecNumberSchema.optional(),
    forceRatingN: catalogSpecNumberSchema.optional(),
    strokeLengthMm: catalogSpecNumberSchema.optional(),
    rotationRangeDeg: catalogSpecNumberSchema.optional(),
    loadCapacityKg: catalogSpecNumberSchema.optional(),
    propellerPitchIn: catalogSpecNumberSchema.optional(),
    flowRateLpm: catalogSpecNumberSchema.optional(),
    mountingNote: z.string().trim().max(400).optional(),
  })
  .strict();

export const communicationSpecsSchema = z
  .object({
    protocols: z.array(z.enum(COMMUNICATION_PROTOCOLS)).max(12).optional(),
    i2cAddresses: z.array(z.string().trim().regex(/^0x[0-9a-fA-F]{2}$/, "Use a 7-bit hex I2C address like 0x76.")).max(4).optional(),
    addressSelectable: z.boolean().optional(),
    pwmChannels: z.number().int().min(0).max(64).optional(),
    digitalSignals: z.number().int().min(0).max(64).optional(),
    analogChannels: z.number().int().min(0).max(64).optional(),
    notes: z.array(z.string().trim().min(1).max(300)).max(8).optional(),
  })
  .strict();

export const environmentalSpecsSchema = z
  .object({
    temperatureRange: catalogSpecNumberSchema.optional(),
    humidityRange: catalogSpecNumberSchema.optional(),
    pressureRange: catalogSpecNumberSchema.optional(),
    responseTimeMs: catalogSpecNumberSchema.optional(),
    preheatHours: catalogSpecNumberSchema.optional(),
  })
  .strict();

export const computeSpecsSchema = z
  .object({
    processor: z.string().trim().max(120).optional(),
    clockMhz: catalogSpecNumberSchema.optional(),
    flashKb: catalogSpecNumberSchema.optional(),
    sramKb: catalogSpecNumberSchema.optional(),
  })
  .strict();

export const catalogSpecsSchema = z
  .object({
    electrical: electricalSpecsSchema.optional(),
    power: powerSpecsSchema.optional(),
    mechanical: mechanicalSpecsSchema.optional(),
    communication: communicationSpecsSchema.optional(),
    environmental: environmentalSpecsSchema.optional(),
    compute: computeSpecsSchema.optional(),
  })
  .strict();

const catalogGeometrySchema = z
  .object({
    family: z.enum(CATALOG_GEOMETRY_FAMILIES),
    modelAsset: z.string().trim().max(300).nullable().optional(),
    defaultOrientation: z
      .object({ x: z.number().finite(), y: z.number().finite(), z: z.number().finite() })
      .strict()
      .optional(),
    defaultScale: z.number().finite().positive().max(1000).optional(),
    connectionPoints: z.array(z.string().trim().min(1).max(80)).max(24).optional(),
    geometryConfidence: z.enum(CATALOG_GEOMETRY_CONFIDENCE),
  })
  .strict();

const catalogInterfaceSchema = z
  .object({
    id: z.string().trim().min(1).max(80),
    kind: z.enum(CATALOG_INTERFACE_KINDS),
    type: z.string().trim().min(1).max(120),
    direction: z.enum(["in", "out", "bidirectional"]).optional(),
    protocol: z.string().trim().max(60).optional(),
    connector: z.string().trim().max(120).optional(),
    notes: z.string().trim().max(300).optional(),
    sourceIds: z.array(z.string().trim().min(1).max(60)).max(8).optional(),
  })
  .strict();

const catalogFieldProvenanceSchema = z
  .object({
    status: z.enum(CATALOG_DATA_CONFIDENCE),
    sourceIds: z.array(z.string().trim().min(1).max(60)).max(8).optional(),
    note: z.string().trim().max(300).optional(),
  })
  .strict();

const catalogProvenanceSchema = z
  .object({
    specificationSource: nonEmpty(300),
    datasheetReference: z.string().trim().max(600).nullable(),
    manufacturerReference: z.string().trim().max(600).nullable(),
    verificationStatus: z.enum(CATALOG_VERIFICATION_STATUSES),
    lastVerifiedDate: z.string().trim().max(30).nullable(),
    dataConfidence: z.enum(CATALOG_DATA_CONFIDENCE),
    fields: z.record(z.string().trim().min(1).max(200), catalogFieldProvenanceSchema).optional(),
  })
  .strict();

const catalogProcurementSchema = z
  .object({
    manufacturerProductUrl: z.string().trim().max(600).nullable(),
    datasheetUrl: z.string().trim().max(600).nullable(),
    distributorProductUrl: z.string().trim().max(600).nullable(),
    manufacturerReportedPrice: z.number().finite().nonnegative().nullable(),
    priceCurrency: z.string().trim().max(10).nullable(),
    priceLastCheckedDate: z.string().trim().max(30).nullable(),
    priceIsEstimate: z.boolean(),
  })
  .strict();

export const catalogComponentSchema = z
  .object({
    id: z.string().trim().regex(/^[a-z0-9][a-z0-9-]*$/, "Use a lowercase slug id.").max(80),
    name: nonEmpty(160),
    manufacturer: z.string().trim().max(120).nullable(),
    model: z.string().trim().max(120).nullable(),
    category: nonEmpty(60),
    subcategory: z.string().trim().min(1).max(100).nullable().optional(),
    group: z.enum(CATALOG_GROUPS).nullable().optional(),
    disciplines: z.array(z.enum(CATALOG_DISCIPLINES)).min(1).max(6),
    description: nonEmpty(1200),
    primaryFunction: nonEmpty(300),
    typicalApplications: z.array(z.string().trim().min(1).max(200)).max(10),
    specs: catalogSpecsSchema,
    operatingRequirements: z.array(z.string().trim().min(1).max(300)).max(12),
    compatibilityConstraints: z.array(z.string().trim().min(1).max(360)).max(12),
    requiredSupportingComponents: z.array(z.string().trim().min(1).max(160)).max(10),
    resourceRequirements: z
      .object({
        software: z.array(z.string().trim().min(1).max(120)).max(10).optional(),
        tools: z.array(z.string().trim().min(1).max(120)).max(10).optional(),
        programmingLanguage: z.string().trim().max(120).optional(),
      })
      .strict(),
    estimatedCostUsd: z.number().finite().nonnegative().nullable(),
    costNote: z.string().trim().max(300).nullable(),
    currency: z.literal("USD"),
    dataSource: nonEmpty(300),
    sources: z.array(catalogSourceSchema).max(10),
    verificationStatus: z.enum(CATALOG_VERIFICATION_STATUSES),
    verificationNotes: z.array(z.string().trim().min(1).max(400)).min(1).max(10),
    lastVerifiedDate: z.string().trim().nullable(),
    aliases: z.array(z.string().trim().min(1).max(120)).max(12),
    tags: z.array(z.string().trim().min(1).max(40)).max(12),
    addedAt: z.string().trim().max(30).nullable().optional(),
    provenance: catalogProvenanceSchema.nullable().optional(),
    procurement: catalogProcurementSchema.nullable().optional(),
    geometry: catalogGeometrySchema.nullable().optional(),
    interfaces: z.array(catalogInterfaceSchema).max(24).nullable().optional(),
  })
  .strict();

export interface CatalogValidationIssue {
  path: string;
  message: string;
  componentId?: string;
}

export interface CatalogValidationResult {
  valid: boolean;
  issues: CatalogValidationIssue[];
}

const VOLTAGE_SPEC_KEYS = new Set([
  "supplyVoltage",
  "externalInputVoltage",
  "logicVoltage",
  "outputVoltage",
  "inputVoltage",
  "motorSupplyVoltage",
  "nominalVoltage",
  "voltageRange",
  "chargeVoltageMax",
]);

const CURRENT_SPEC_KEYS = new Set([
  "currentDrawTypical",
  "currentDrawMax",
  "peakCurrent",
  "outputCurrentMax",
  "outputCurrentPeak",
  "perChannelContinuousCurrent",
  "perChannelPeakCurrent",
  "continuousDischargeCurrent",
  "peakDischargeCurrent",
  "chargeCurrentMax",
  "maxCurrentPerIoPin",
]);

const EXPECTED_UNITS: Record<string, readonly SpecUnit[]> = {
  capacityMah: ["mAh"],
  energyWh: ["Wh"],
  lengthMm: ["mm"],
  widthMm: ["mm"],
  heightMm: ["mm"],
  thicknessMm: ["mm"],
  diameterMm: ["mm"],
  massG: ["g"],
  densityKgM3: ["kg/m³"],
  tensileStrengthMpa: ["MPa"],
  mountingHoleSpacingMm: ["mm"],
  mountingHoleDiameterMm: ["mm"],
  gearModuleMm: ["mm"],
  forceRatingN: ["N"],
  strokeLengthMm: ["mm"],
  rotationRangeDeg: ["°"],
  loadCapacityKg: ["kg"],
  propellerPitchIn: ["in"],
  flowRateLpm: ["L/min"],
  shaftDiameterMm: ["mm"],
  shaftLengthMm: ["mm"],
  boreDiameterMm: ["mm"],
  outerDiameterMm: ["mm"],
  bearingWidthMm: ["mm"],
  gearRatio: [":1"],
  stallTorqueKgCm: ["kg·cm"],
  ratedTorqueKgCm: ["kg·cm"],
  noLoadSpeedRpm: ["rpm"],
  speedRpm: ["rpm"],
  limitingSpeedRpm: ["rpm"],
  dynamicLoadRatingN: ["N"],
  staticLoadRatingN: ["N"],
  temperatureRange: ["°C"],
  humidityRange: ["%RH"],
  pressureRange: ["hPa", "mbar"],
  responseTimeMs: ["ms"],
  preheatHours: ["h"],
  clockMhz: ["MHz"],
  flashKb: ["KB"],
  sramKb: ["KB"],
};

const NON_NEGATIVE_KEYS = new Set([
  ...VOLTAGE_SPEC_KEYS,
  ...CURRENT_SPEC_KEYS,
  "capacityMah",
  "lengthMm",
  "widthMm",
  "heightMm",
  "thicknessMm",
  "diameterMm",
  "massG",
  "densityKgM3",
  "tensileStrengthMpa",
  "mountingHoleSpacingMm",
  "mountingHoleDiameterMm",
  "gearModuleMm",
  "forceRatingN",
  "strokeLengthMm",
  "rotationRangeDeg",
  "loadCapacityKg",
  "propellerPitchIn",
  "flowRateLpm",
  "energyWh",
  "shaftDiameterMm",
  "shaftLengthMm",
  "boreDiameterMm",
  "outerDiameterMm",
  "bearingWidthMm",
  "gearRatio",
  "stallTorqueKgCm",
  "ratedTorqueKgCm",
  "noLoadSpeedRpm",
  "speedRpm",
  "limitingSpeedRpm",
  "dynamicLoadRatingN",
  "staticLoadRatingN",
  "responseTimeMs",
  "preheatHours",
  "clockMhz",
  "flashKb",
  "sramKb",
]);

const OFFICIAL_SOURCE_TYPES = new Set([
  "manufacturer-datasheet",
  "manufacturer-product-page",
  "official-documentation",
]);

function isValidDateString(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime());
}

function isValidHttpUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

function validateSpecs(
  component: CatalogComponent,
  issues: CatalogValidationIssue[],
): void {
  const sourceIds = new Set(component.sources.map((source) => source.id));
  const blocks: Array<[string, Record<string, unknown> | undefined]> = [
    ["specs.electrical", component.specs.electrical as Record<string, unknown> | undefined],
    ["specs.power", component.specs.power as Record<string, unknown> | undefined],
    ["specs.mechanical", component.specs.mechanical as Record<string, unknown> | undefined],
    ["specs.environmental", component.specs.environmental as Record<string, unknown> | undefined],
    ["specs.compute", component.specs.compute as Record<string, unknown> | undefined],
  ];

  for (const [blockPath, block] of blocks) {
    if (!block) continue;
    for (const [key, raw] of Object.entries(block)) {
      if (!raw || typeof raw !== "object") continue;
      const spec = raw as { unit?: string; value?: number; min?: number; max?: number; sourceIds?: string[]; verification?: string };
      if (typeof spec.unit !== "string") continue;
      const path = `${blockPath}.${key}`;

      if (VOLTAGE_SPEC_KEYS.has(key) && spec.unit !== "V") {
        issues.push({ path, message: `Expected unit "V" for ${key}, received "${spec.unit}".`, componentId: component.id });
      } else if (CURRENT_SPEC_KEYS.has(key) && !["mA", "A", "µA"].includes(spec.unit)) {
        issues.push({ path, message: `Expected a current unit (mA, A, or µA) for ${key}, received "${spec.unit}".`, componentId: component.id });
      } else if (EXPECTED_UNITS[key] && !EXPECTED_UNITS[key].includes(spec.unit as SpecUnit)) {
        issues.push({ path, message: `Expected unit ${EXPECTED_UNITS[key].join(" or ")} for ${key}, received "${spec.unit}".`, componentId: component.id });
      }

      if (NON_NEGATIVE_KEYS.has(key)) {
        for (const field of ["value", "min", "max"] as const) {
          const number = spec[field];
          if (typeof number === "number" && number < 0) {
            issues.push({ path: `${path}.${field}`, message: `${key} cannot be negative.`, componentId: component.id });
          }
        }
      }

      if (key === "humidityRange") {
        if (typeof spec.min === "number" && spec.min < 0) {
          issues.push({ path: `${path}.min`, message: "Relative humidity cannot be below 0 %RH.", componentId: component.id });
        }
        if (typeof spec.max === "number" && spec.max > 100) {
          issues.push({ path: `${path}.max`, message: "Relative humidity cannot exceed 100 %RH.", componentId: component.id });
        }
      }
      if (key === "temperatureRange") {
        for (const field of ["value", "min", "max"] as const) {
          const number = spec[field];
          if (typeof number === "number" && (number < -273.15 || number > 1500)) {
            issues.push({ path: `${path}.${field}`, message: "Temperature is outside a plausible physical range.", componentId: component.id });
          }
        }
      }

      for (const sourceId of spec.sourceIds ?? []) {
        if (!sourceIds.has(sourceId)) {
          issues.push({ path: `${path}.sourceIds`, message: `Unknown source id "${sourceId}".`, componentId: component.id });
        }
      }
      if (spec.verification === "verified" && component.sources.length === 0) {
        issues.push({ path: `${path}.verification`, message: "A verified specification needs a source on the component.", componentId: component.id });
      }
    }
  }

  for (const [index, output] of (component.specs.electrical?.regulatedOutputs ?? []).entries()) {
    for (const sourceId of output.sourceIds ?? []) {
      if (!sourceIds.has(sourceId)) {
        issues.push({
          path: `specs.electrical.regulatedOutputs[${index}].sourceIds`,
          message: `Unknown source id "${sourceId}".`,
          componentId: component.id,
        });
      }
    }
  }
}

function validateSourcesAndVerification(
  component: CatalogComponent,
  issues: CatalogValidationIssue[],
): void {
  const seenSourceIds = new Set<string>();
  for (const [index, source] of component.sources.entries()) {
    const path = `sources[${index}]`;
    if (seenSourceIds.has(source.id)) {
      issues.push({ path: `${path}.id`, message: `Duplicate source id "${source.id}".`, componentId: component.id });
    }
    seenSourceIds.add(source.id);
    if (source.url != null && !isValidHttpUrl(source.url)) {
      issues.push({ path: `${path}.url`, message: "Source URL must be a valid http(s) URL.", componentId: component.id });
    }
    if (source.type !== "estimated-reference" && source.type !== "student-provided" && !source.url) {
      issues.push({ path: `${path}.url`, message: "A manufacturer or official source must include a URL.", componentId: component.id });
    }
  }

  const hasOfficialSource = component.sources.some(
    (source) => OFFICIAL_SOURCE_TYPES.has(source.type) && source.url != null && isValidHttpUrl(source.url),
  );

  if (component.addedAt != null && !isValidDateString(component.addedAt)) {
    issues.push({
      path: "addedAt",
      message: "addedAt must be a YYYY-MM-DD date.",
      componentId: component.id,
    });
  }
  for (const key of [
    "procurement.manufacturerProductUrl",
    "procurement.datasheetUrl",
    "procurement.distributorProductUrl",
  ] as const) {
    const url = key === "procurement.manufacturerProductUrl"
      ? component.procurement?.manufacturerProductUrl
      : key === "procurement.datasheetUrl"
        ? component.procurement?.datasheetUrl
        : component.procurement?.distributorProductUrl;
    if (url != null && !isValidHttpUrl(url)) {
      issues.push({ path: key, message: "Procurement URL must be a valid http(s) URL.", componentId: component.id });
    }
  }
  const procurementDate = component.procurement?.priceLastCheckedDate;
  if (procurementDate != null && !isValidDateString(procurementDate)) {
    issues.push({
      path: "procurement.priceLastCheckedDate",
      message: "Price last checked date must be a YYYY-MM-DD date.",
      componentId: component.id,
    });
  }
  if (component.procurement?.manufacturerReportedPrice != null && !component.procurement.priceCurrency) {
    issues.push({
      path: "procurement.priceCurrency",
      message: "A recorded price needs a currency.",
      componentId: component.id,
    });
  }
  for (const [index, entry] of (component.interfaces ?? []).entries()) {
    for (const sourceId of entry.sourceIds ?? []) {
      if (!seenSourceIds.has(sourceId)) {
        issues.push({
          path: `interfaces[${index}].sourceIds`,
          message: `Unknown source id "${sourceId}".`,
          componentId: component.id,
        });
      }
    }
  }
  for (const [field, entry] of Object.entries(component.provenance?.fields ?? {})) {
    for (const sourceId of entry.sourceIds ?? []) {
      if (!seenSourceIds.has(sourceId)) {
        issues.push({
          path: `provenance.fields.${field}.sourceIds`,
          message: `Unknown source id "${sourceId}".`,
          componentId: component.id,
        });
      }
    }
    if (entry.status === "verified" && component.sources.length === 0) {
      issues.push({
        path: `provenance.fields.${field}.status`,
        message: "A verified field needs at least one source on the component.",
        componentId: component.id,
      });
    }
  }

  if (component.verificationStatus === "verified" && !hasOfficialSource) {
    issues.push({
      path: "sources",
      message: "A verified component needs at least one manufacturer datasheet, product page, or official documentation source with a URL.",
      componentId: component.id,
    });
  }
  if (component.verificationStatus === "partially-verified" && !hasOfficialSource) {
    issues.push({
      path: "sources",
      message: "A partially verified component needs at least one manufacturer or official source with a URL.",
      componentId: component.id,
    });
  }
  if (component.verificationStatus === "verified" || component.verificationStatus === "partially-verified") {
    if (!component.lastVerifiedDate || !isValidDateString(component.lastVerifiedDate)) {
      issues.push({
        path: "lastVerifiedDate",
        message: "Verified and partially verified components need a YYYY-MM-DD last verified date.",
        componentId: component.id,
      });
    }
  }
  if (component.verificationStatus === "unverified" && component.verificationNotes.length === 0) {
    issues.push({
      path: "verificationNotes",
      message: "Unverified records must explain what is not verified.",
      componentId: component.id,
    });
  }
  if (component.verificationStatus === "estimated" && component.verificationNotes.length === 0) {
    issues.push({
      path: "verificationNotes",
      message: "Estimated records must explain the basis of the estimate.",
      componentId: component.id,
    });
  }

  if (component.estimatedCostUsd != null) {
    if (!component.costNote) {
      issues.push({
        path: "costNote",
        message: "A catalog price needs a cost note that says where and when it was observed.",
        componentId: component.id,
      });
    }
    if (component.sources.length === 0) {
      issues.push({
        path: "estimatedCostUsd",
        message: "A catalog price needs at least one source.",
        componentId: component.id,
      });
    }
  }
}

/** Validate one catalog record and return all issues. */
export function validateCatalogComponent(value: unknown): CatalogValidationResult {
  const parsed = catalogComponentSchema.safeParse(value);
  const issues: CatalogValidationIssue[] = [];
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      issues.push({
        path: issue.path.join(".") || "(root)",
        message: issue.message,
        componentId:
          value && typeof value === "object" && typeof (value as { id?: unknown }).id === "string"
            ? (value as { id: string }).id
            : undefined,
      });
    }
    return { valid: false, issues };
  }

  const component = parsed.data as CatalogComponent;

  const category = CATALOG_CATEGORY_MAP.get(component.category);
  if (!category) {
    issues.push({
      path: "category",
      message: `Unknown category "${component.category}".`,
      componentId: component.id,
    });
  } else {
    const overlaps = component.disciplines.some((discipline) => category.disciplines.includes(discipline));
    if (!overlaps) {
      issues.push({
        path: "disciplines",
        message: `Component disciplines do not overlap the "${component.category}" category disciplines.`,
        componentId: component.id,
      });
    }
  }

  validateSourcesAndVerification(component, issues);
  validateSpecs(component, issues);

  return { valid: issues.length === 0, issues };
}

/** Validate a whole catalog list: one invalid record or duplicate id fails it. */
export function validateCatalog(records: unknown): CatalogValidationResult {
  if (!Array.isArray(records)) {
    return { valid: false, issues: [{ path: "(root)", message: "Catalog must be an array of components." }] };
  }
  const issues: CatalogValidationIssue[] = [];
  const seenIds = new Map<string, number>();
  const seenProducts = new Map<string, number>();
  records.forEach((record, index) => {
    const result = validateCatalogComponent(record);
    for (const issue of result.issues) {
      issues.push({ ...issue, path: `[${index}].${issue.path}` });
    }
    if (record && typeof record === "object" && typeof (record as { id?: unknown }).id === "string") {
      const id = (record as { id: string }).id;
      if (seenIds.has(id)) {
        issues.push({
          path: `[${index}].id`,
          message: `Duplicate component id "${id}" (first seen at index ${seenIds.get(id)}).`,
          componentId: id,
        });
      } else {
        seenIds.set(id, index);
      }
    }
    const candidate = record as Partial<CatalogComponent> | null;
    if (candidate && candidate.manufacturer && candidate.model) {
      const productKey =
        `${candidate.manufacturer.trim().toLowerCase()}|${candidate.model.trim().toLowerCase()}`;
      if (seenProducts.has(productKey)) {
        issues.push({
          path: `[${index}].model`,
          message: `Duplicate manufacturer/model combination "${candidate.manufacturer} ${candidate.model}" (first seen at index ${seenProducts.get(productKey)}).`,
          componentId: candidate.id,
        });
      } else {
        seenProducts.set(productKey, index);
      }
    }
  });
  return { valid: issues.length === 0, issues };
}
