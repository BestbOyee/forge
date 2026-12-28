import { describe, expect, it } from "vitest";
import type {
  CatalogComponent,
  CatalogSpecs,
  CatalogVerificationStatus,
} from "@/types/catalog";
import type { ProjectComponent } from "@/types/engineering";
import { CATALOG_COMPONENTS } from "@/lib/catalog/data";
import { legacyCategoryForCatalog } from "@/lib/catalog/project-link";
import {
  evaluateCompatibilityCore,
  evaluateProjectCompatibility,
  type CompatibilityInput,
} from "@/lib/engineering/compatibility";
import { applyAlternativeOperations } from "@/lib/engineering/compatibility/operations";

function cat(id: string): CatalogComponent {
  const found = CATALOG_COMPONENTS.find((component) => component.id === id);
  if (!found) throw new Error(`Missing catalog fixture ${id}`);
  return found;
}

function fixtureCatalog(
  id: string,
  category: string,
  specs: CatalogSpecs,
  overrides: Partial<CatalogComponent> = {},
): CatalogComponent {
  return {
    id,
    name: overrides.name ?? id,
    manufacturer: "Test",
    model: null,
    category,
    disciplines: ["electronics"],
    description: "Test fixture component for deterministic compatibility tests.",
    primaryFunction: "Test function",
    typicalApplications: [],
    specs,
    operatingRequirements: [],
    compatibilityConstraints: [],
    requiredSupportingComponents: [],
    resourceRequirements: {},
    estimatedCostUsd: null,
    costNote: null,
    currency: "USD",
    dataSource: "Test fixture",
    sources: [
      {
        id: "s1",
        title: "Fixture datasheet",
        publisher: "Test",
        url: "https://example.com/fixture.pdf",
        type: "manufacturer-datasheet",
      },
    ],
    verificationStatus: "verified",
    verificationNotes: ["Fixture"],
    lastVerifiedDate: "2026-12-28",
    aliases: [],
    tags: [],
    ...overrides,
  } as CatalogComponent;
}

function pc(
  id: string,
  catalogId: string,
  catalog: CatalogComponent[],
  overrides: Partial<ProjectComponent> = {},
): ProjectComponent {
  const catalogComponent = catalog.find((component) => component.id === catalogId);
  return {
    id,
    name: catalogComponent?.name ?? id,
    category: catalogComponent ? legacyCategoryForCatalog(catalogComponent) : "electronics",
    quantity: 1,
    purpose: "Test purpose",
    estimatedCost: null,
    specifications: [],
    compatibilityRequirements: [],
    verificationStatus: "unverified",
    catalogComponentId: catalogId,
    ...overrides,
  };
}

function evaluate(
  components: ProjectComponent[],
  catalog: CatalogComponent[],
  extra: Partial<CompatibilityInput> = {},
) {
  return evaluateCompatibilityCore({
    components,
    catalog,
    generatedAt: "2026-12-28T12:00:00.000Z",
    ...extra,
  });
}

const supply5v = fixtureCatalog("sup5", "power-supply", {
  electrical: {
    outputVoltage: { value: 5, unit: "V" },
    outputCurrentMax: { value: 1000, unit: "mA" },
  },
});

const controller5v = fixtureCatalog("ctrl5", "development-board", {
  electrical: {
    supplyVoltage: { value: 5, unit: "V" },
    logicVoltage: { value: 5, unit: "V" },
    digitalPins: 14,
    pwmPins: 6,
    analogPins: 6,
    currentDrawTypical: { value: 50, unit: "mA" },
  },
  communication: { protocols: ["I2C", "SPI", "UART", "PWM", "Digital", "Analog"] },
});

describe("electrical compatibility", () => {
  it("accepts a matching supply voltage and protocol", () => {
    const sensor = fixtureCatalog("temp-i2c", "temperature-sensor", {
      electrical: {
        supplyVoltage: { min: 3.3, max: 5, unit: "V" },
        logicVoltage: { min: 3.3, max: 5, unit: "V" },
        currentDrawMax: { value: 10, unit: "mA" },
      },
      communication: { protocols: ["I2C"], i2cAddresses: ["0x48"] },
    });
    const catalog = [supply5v, controller5v, sensor];
    const report = evaluate(
      [pc("mcu", "ctrl5", catalog), pc("sensor", "temp-i2c", catalog), pc("psu", "sup5", catalog)],
      catalog,
    );
    expect(report.results.find((r) => r.id === "el-supply-sensor")?.status).toBe("compatible");
    expect(report.results.find((r) => r.id === "el-supply-mcu")?.status).toBe("compatible");
    expect(report.results.find((r) => r.id === "comm-mcu-sensor")?.status).toBe("compatible");
  });

  it("reports a voltage mismatch as incompatible and explains why", () => {
    const sensor33 = fixtureCatalog("sensor33", "sensor", {
      electrical: {
        supplyVoltage: { value: 3.3, unit: "V" },
        logicVoltage: { value: 3.3, unit: "V" },
        currentDrawMax: { value: 10, unit: "mA" },
      },
      communication: { protocols: ["I2C"] },
    });
    const catalog = [supply5v, sensor33];
    const report = evaluate([pc("sensor", "sensor33", catalog), pc("psu", "sup5", catalog)], catalog);
    const result = report.results.find((r) => r.id === "el-supply-sensor")!;
    expect(result.status).toBe("incompatible");
    expect(result.explanation).toMatch(/does not meet|damage/i);
    expect(result.nextSteps.length).toBeGreaterThan(0);
    expect(result.components.map((c) => c.id).sort()).toEqual(["psu", "sensor"]);
    expect(result.relevantSpecs.length).toBeGreaterThanOrEqual(2);
    expect(result.ruleId).toBe("electrical.supply-voltage");
  });

  it("detects a current-capacity mismatch on the combined load", () => {
    const supply = fixtureCatalog("sup100", "power-supply", {
      electrical: {
        outputVoltage: { value: 5, unit: "V" },
        outputCurrentMax: { value: 100, unit: "mA" },
      },
    });
    const sensor = fixtureCatalog("sensor150", "sensor", {
      electrical: {
        supplyVoltage: { value: 5, unit: "V" },
        logicVoltage: { value: 5, unit: "V" },
        currentDrawMax: { value: 150, unit: "mA" },
      },
      communication: { protocols: ["I2C"] },
    });
    const catalog = [supply, sensor];
    const report = evaluate([pc("sensor", "sensor150", catalog), pc("psu", "sup100", catalog)], catalog);
    const result = report.results.find((r) => r.ruleId === "power.supply-capacity")!;
    expect(result.status).toBe("incompatible");
    expect(result.summary).toMatch(/exceeds/i);
    expect(result.dimension).toBe("power");
  });

  it("reports unknown when voltage data is missing instead of incompatible", () => {
    const supplyNoVoltage = fixtureCatalog(
      "supNoV",
      "power-supply",
      { electrical: { outputCurrentMax: { value: 1000, unit: "mA" } } },
      { name: "Mystery supply" },
    );
    const sensor = fixtureCatalog("sensor5", "sensor", {
      electrical: {
        supplyVoltage: { value: 5, unit: "V" },
        logicVoltage: { value: 5, unit: "V" },
        currentDrawMax: { value: 10, unit: "mA" },
      },
      communication: { protocols: ["I2C"] },
    });
    const catalog = [supplyNoVoltage, sensor];
    const report = evaluate([pc("sensor", "sensor5", catalog), pc("psu", "supNoV", catalog)], catalog);
    const result = report.results.find((r) => r.id === "el-supply-sensor")!;
    expect(result.status).toBe("unknown");
    expect(result.explanation.toLowerCase()).toContain("unknown");
    expect(report.results.some((r) => r.status === "incompatible")).toBe(false);
  });

  it("reports a logic-level mismatch between a 5 V controller and a 3.3 V peripheral", () => {
    const sensor = fixtureCatalog("sensor33i2c", "sensor", {
      electrical: {
        supplyVoltage: { min: 4.5, max: 5.5, unit: "V" },
        logicVoltage: { max: 3.6, unit: "V" },
        logicTolerant5V: false,
        currentDrawMax: { value: 10, unit: "mA" },
      },
      communication: { protocols: ["I2C"], i2cAddresses: ["0x40"] },
    });
    const catalog = [supply5v, controller5v, sensor];
    const report = evaluate(
      [pc("mcu", "ctrl5", catalog), pc("sensor", "sensor33i2c", catalog), pc("psu", "sup5", catalog)],
      catalog,
    );
    const result = report.results.find((r) => r.id === "comm-mcu-sensor")!;
    expect(result.status).toBe("incompatible");
    expect(result.explanation).toMatch(/5 V signal.*3\.3 V-only input/i);
    expect(result.nextSteps.join(" ")).toMatch(/level shifter/i);
  });

  it("returns unknown when a component has no supply or protocol specifications", () => {
    const noSpecs = fixtureCatalog("noSpecs", "sensor", {});
    const report = evaluate(
      [pc("sensor", "noSpecs", [noSpecs]), pc("psu", "sup5", [supply5v, noSpecs])],
      [supply5v, noSpecs],
    );
    const supplyResult = report.results.find((r) => r.id === "el-supply-sensor")!;
    expect(supplyResult.status).toBe("unknown");
    const missing = report.missingSpecifications.find((item) => item.componentId === "sensor");
    expect(missing?.missing).toEqual(
      expect.arrayContaining(["Supply voltage", "Logic voltage", "Supported protocols", "Current draw"]),
    );
    // A sensor without a controller also gets a missing relationship.
    expect(report.missingRelationships.some((item) => item.expectedRole === "Controller")).toBe(true);
  });
});

describe("power compatibility", () => {
  it("adds combined loads and catches an overload", () => {
    const sensor = (name: string) =>
      fixtureCatalog(name, "sensor", {
        electrical: {
          supplyVoltage: { value: 5, unit: "V" },
          logicVoltage: { value: 5, unit: "V" },
          currentDrawMax: { value: 300, unit: "mA" },
        },
        communication: { protocols: ["I2C"] },
      });
    const supply = fixtureCatalog("sup500", "power-supply", {
      electrical: {
        outputVoltage: { value: 5, unit: "V" },
        outputCurrentMax: { value: 500, unit: "mA" },
      },
    });
    const a = sensor("senseA");
    const b = sensor("senseB");
    const catalog = [supply, a, b];
    const report = evaluate(
      [pc("a", "senseA", catalog), pc("b", "senseB", catalog), pc("psu", "sup500", catalog)],
      catalog,
    );
    const result = report.results.find((r) => r.ruleId === "power.supply-capacity")!;
    expect(result.status).toBe("incompatible");
    expect(result.summary).toMatch(/600 mA.*500 mA/);
  });

  it("distinguishes continuous from peak current limits", () => {
    const supply = fixtureCatalog("supPulse", "power-supply", {
      electrical: {
        outputVoltage: { value: 5, unit: "V" },
        outputCurrentMax: { value: 500, unit: "mA" },
        outputCurrentPeak: { value: 1000, unit: "mA" },
      },
    });
    const motorish = fixtureCatalog("actuatorLoad", "sensor", {
      electrical: {
        supplyVoltage: { value: 5, unit: "V" },
        logicVoltage: { value: 5, unit: "V" },
        currentDrawMax: { value: 300, unit: "mA" },
        peakCurrent: { value: 900, unit: "mA" },
      },
      communication: { protocols: ["Digital"] },
    });
    const catalog = [supply, motorish];
    const report = evaluate(
      [pc("load", "actuatorLoad", catalog), pc("psu", "supPulse", catalog)],
      catalog,
    );
    const result = report.results.find((r) => r.ruleId === "power.supply-capacity")!;
    expect(result.status).toBe("compatible-with-conditions");
    expect(result.summary).toMatch(/Peak demand \(900 mA\) is within the 1 A peak rating/);

    const overloaded = fixtureCatalog("actuatorLoad2", "sensor", {
      electrical: {
        supplyVoltage: { value: 5, unit: "V" },
        logicVoltage: { value: 5, unit: "V" },
        currentDrawMax: { value: 300, unit: "mA" },
        peakCurrent: { value: 1500, unit: "mA" },
      },
      communication: { protocols: ["Digital"] },
    });
    const catalog2 = [supply, overloaded];
    const report2 = evaluate(
      [pc("load", "actuatorLoad2", catalog2), pc("psu", "supPulse", catalog2)],
      catalog2,
    );
    const result2 = report2.results.find((r) => r.ruleId === "power.supply-capacity")!;
    expect(result2.status).toBe("incompatible");
    expect(result2.summary).toMatch(/Peak demand.*exceeds/i);
  });

  it("reports unknown when one component's current consumption is unknown", () => {
    const supply = fixtureCatalog("sup500b", "power-supply", {
      electrical: {
        outputVoltage: { value: 5, unit: "V" },
        outputCurrentMax: { value: 500, unit: "mA" },
      },
    });
    const known = fixtureCatalog("knownLoad", "sensor", {
      electrical: {
        supplyVoltage: { value: 5, unit: "V" },
        logicVoltage: { value: 5, unit: "V" },
        currentDrawMax: { value: 100, unit: "mA" },
      },
      communication: { protocols: ["I2C"] },
    });
    const unknown = fixtureCatalog("unknownLoad", "sensor", {
      electrical: {
        supplyVoltage: { value: 5, unit: "V" },
        logicVoltage: { value: 5, unit: "V" },
      },
      communication: { protocols: ["I2C"] },
    });
    const catalog = [supply, known, unknown];
    const report = evaluate(
      [
        pc("known", "knownLoad", catalog),
        pc("unknown", "unknownLoad", catalog),
        pc("psu", "sup500b", catalog),
      ],
      catalog,
    );
    const result = report.results.find((r) => r.ruleId === "power.supply-capacity")!;
    expect(result.status).toBe("unknown");
    expect(result.summary).toMatch(/unknown current consumption/i);
    expect(result.explanation).toContain("unknownLoad");
  });

  it("reports insufficient battery information as unknown", () => {
    const battery = fixtureCatalog("batNoInfo", "battery", {
      power: { nominalVoltage: { value: 3.7, unit: "V" } },
    });
    const sensor = fixtureCatalog("lowPower", "sensor", {
      electrical: {
        supplyVoltage: { min: 3.3, max: 5, unit: "V" },
        logicVoltage: { value: 3.3, unit: "V" },
        currentDrawMax: { value: 10, unit: "mA" },
      },
      communication: { protocols: ["I2C"] },
    });
    const catalog = [battery, sensor];
    const report = evaluate(
      [pc("sensor", "lowPower", catalog), pc("bat", "batNoInfo", catalog)],
      catalog,
    );
    expect(report.results.find((r) => r.id === "el-supply-sensor")?.status).toBe("compatible");
    const capacity = report.results.find((r) => r.ruleId === "power.supply-capacity")!;
    expect(capacity.status).toBe("unknown");
    expect(capacity.summary).toMatch(/continuous current capacity is not specified/i);
    const missing = report.missingSpecifications.find((item) => item.componentId === "bat");
    expect(missing?.missing).toEqual(
      expect.arrayContaining(["Continuous discharge current", "Peak discharge current", "Capacity (mAh)", "Maximum charge voltage"]),
    );
  });

  it("downgrades a passing capacity result when currents are only typical or unverified", () => {
    const supply = fixtureCatalog(
      "supPartial",
      "power-supply",
      {
        electrical: {
          outputVoltage: { value: 5, unit: "V" },
          outputCurrentMax: { value: 1000, unit: "mA" },
        },
      },
      { verificationStatus: "partially-verified" as CatalogVerificationStatus },
    );
    const sensor = fixtureCatalog("senseTypical", "sensor", {
      electrical: {
        supplyVoltage: { value: 5, unit: "V" },
        logicVoltage: { value: 5, unit: "V" },
        currentDrawTypical: { value: 20, unit: "mA" },
      },
      communication: { protocols: ["I2C"] },
    });
    const catalog = [supply, sensor];
    const report = evaluate(
      [pc("sensor", "senseTypical", catalog), pc("psu", "supPartial", catalog)],
      catalog,
    );
    const capacity = report.results.find((r) => r.ruleId === "power.supply-capacity")!;
    expect(capacity.status).toBe("compatible-with-conditions");
    expect(capacity.summary).toMatch(/typical current/i);
  });

  it("matches a charger to a single-cell LiPo and rejects a mismatched charge voltage", () => {
    const baseRc = {
      tp4056: cat("tp4056"),
      lipo: cat("lipo-3v7-2000mah"),
      psu: cat("adafruit-5v-2a-power-supply"),
    };
    const catalog = [baseRc.tp4056, baseRc.lipo, baseRc.psu];
    const report = evaluate(
      [
        pc("charger", "tp4056", catalog),
        pc("battery", "lipo-3v7-2000mah", catalog),
        pc("psu", "adafruit-5v-2a-power-supply", catalog),
      ],
      catalog,
    );
    // TP4056 is only partially verified, so its passing results are conditional.
    expect(report.results.find((r) => r.id === "el-charger-input-charger")?.status).toBe("compatible-with-conditions");
    expect(report.results.find((r) => r.id === "el-charge-charger-battery")?.status).toBe("compatible-with-conditions");

    const battery2s = fixtureCatalog("bat2s", "battery", {
      power: {
        nominalVoltage: { value: 7.4, unit: "V" },
        chargeVoltageMax: { value: 8.4, unit: "V" },
        continuousDischargeCurrent: { value: 2000, unit: "mA" },
        capacityMah: { value: 2000, unit: "mAh" },
      },
    });
    const catalog2 = [baseRc.tp4056, battery2s, baseRc.psu];
    const report2 = evaluate(
      [pc("charger", "tp4056", catalog2), pc("battery", "bat2s", catalog2), pc("psu", "adafruit-5v-2a-power-supply", catalog2)],
      catalog2,
    );
    const chargeResult = report2.results.find((r) => r.ruleId === "electrical.charge-voltage")!;
    expect(chargeResult.status).toBe("incompatible");
    expect(chargeResult.summary).toMatch(/4\.2 V.*8\.4 V/);
  });
});

describe("mechanical compatibility", () => {
  const motor = fixtureCatalog("motor4d", "dc-motor", {
    power: { nominalVoltage: { value: 6, unit: "V" } },
    electrical: {
      currentDrawTypical: { value: 150, unit: "mA" },
      peakCurrent: { value: 2000, unit: "mA" },
    },
    mechanical: {
      shaftDiameterMm: { value: 4, unit: "mm" },
      shaftType: "D-shaft",
      noLoadSpeedRpm: { value: 200, unit: "rpm" },
    },
  });

  it("accepts a matching shaft and hub", () => {
    const wheel = fixtureCatalog("wheel4d", "wheel", {
      mechanical: {
        diameterMm: { value: 60, unit: "mm" },
        supportedBoreMm: [4],
        supportedShaftTypes: ["D-shaft", "round"],
      },
    });
    const report = evaluate([pc("motor", "motor4d", [motor, wheel]), pc("wheel", "wheel4d", [motor, wheel])], [motor, wheel]);
    const result = report.results.find((r) => r.ruleId === "mechanical.shaft-fit")!;
    expect(result.status).toBe("compatible");
    expect(result.summary).toMatch(/4 mm D-shaft/);
  });

  it("reports a known dimensional conflict", () => {
    const wheel8 = fixtureCatalog("wheel8", "wheel", {
      mechanical: {
        supportedBoreMm: [8],
        supportedShaftTypes: ["D-shaft"],
      },
    });
    const report = evaluate([pc("motor", "motor4d", [motor, wheel8]), pc("wheel", "wheel8", [motor, wheel8])], [motor, wheel8]);
    const result = report.results.find((r) => r.ruleId === "mechanical.shaft-fit")!;
    expect(result.status).toBe("incompatible");
    expect(result.summary).toMatch(/4 mm shaft.*8 mm bore/i);
  });

  it("reports an unsupported shaft type", () => {
    const roundOnly = fixtureCatalog("wheelRound", "wheel", {
      mechanical: { supportedBoreMm: [4], supportedShaftTypes: ["round"] },
    });
    const report = evaluate([pc("motor", "motor4d", [motor, roundOnly]), pc("wheel", "wheelRound", [motor, roundOnly])], [motor, roundOnly]);
    const result = report.results.find((r) => r.ruleId === "mechanical.shaft-fit")!;
    expect(result.status).toBe("incompatible");
    expect(result.summary).toMatch(/D-shaft.*not supported/i);
  });

  it("does not claim a fit when dimensions are missing", () => {
    const motorNoDims = fixtureCatalog("motorNoDims", "dc-motor", {
      power: { nominalVoltage: { value: 6, unit: "V" } },
      electrical: { peakCurrent: { value: 2000, unit: "mA" } },
    });
    const wheelNoDims = fixtureCatalog("wheelNoDims", "wheel", { functional: undefined } as CatalogSpecs);
    const catalog = [motorNoDims, wheelNoDims];
    const report = evaluate(
      [pc("motor", "motorNoDims", catalog), pc("wheel", "wheelNoDims", catalog)],
      catalog,
    );
    const result = report.results.find((r) => r.ruleId === "mechanical.shaft-fit")!;
    expect(result.status).toBe("unknown");
    expect(result.explanation).toMatch(/does not claim|unknown/i);
    expect(report.missingSpecifications.find((m) => m.componentId === "wheel")?.missing).toEqual(
      expect.arrayContaining(["Supported shaft diameter", "Supported shaft types"]),
    );
  });

  it("checks shaft-to-bearing diameter fit", () => {
    const shaft8 = fixtureCatalog("shaft8", "shaft", {
      mechanical: { shaftDiameterMm: { value: 8, unit: "mm" }, shaftType: "round" },
    });
    const bearing = fixtureCatalog("bearing8", "bearing", {
      mechanical: {
        boreDiameterMm: { value: 8, unit: "mm" },
        outerDiameterMm: { value: 22, unit: "mm" },
        bearingWidthMm: { value: 7, unit: "mm" },
      },
    });
    const shaft6 = fixtureCatalog("shaft6", "shaft", {
      mechanical: { shaftDiameterMm: { value: 6, unit: "mm" }, shaftType: "round" },
    });
    const good = evaluate(
      [pc("shaft", "shaft8", [shaft8, bearing]), pc("bearing", "bearing8", [shaft8, bearing])],
      [shaft8, bearing],
    );
    expect(good.results.find((r) => r.ruleId === "mechanical.shaft-bearing-fit")?.status).toBe("compatible");
    const bad = evaluate(
      [pc("shaft", "shaft6", [shaft6, bearing]), pc("bearing", "bearing8", [shaft6, bearing])],
      [shaft6, bearing],
    );
    expect(bad.results.find((r) => r.ruleId === "mechanical.shaft-bearing-fit")?.status).toBe("incompatible");

    const unknown = evaluate(
      [pc("shaft", "generic-metal-shaft", [cat("generic-metal-shaft"), cat("skf-608-2rsh")]), pc("bearing", "skf-608-2rsh", [cat("generic-metal-shaft"), cat("skf-608-2rsh")])],
      [cat("generic-metal-shaft"), cat("skf-608-2rsh")],
    );
    expect(unknown.results.find((r) => r.ruleId === "mechanical.shaft-bearing-fit")?.status).toBe("unknown");
  });
});

describe("communication compatibility", () => {
  const i2cSensor = (id: string, addresses: string[], selectable = false) =>
    fixtureCatalog(id, "sensor", {
      electrical: {
        supplyVoltage: { value: 5, unit: "V" },
        logicVoltage: { value: 5, unit: "V" },
        currentDrawMax: { value: 5, unit: "mA" },
      },
      communication: {
        protocols: ["I2C"],
        i2cAddresses: addresses,
        addressSelectable: selectable,
      },
    });

  it("accepts a supported protocol and matching logic levels", () => {
    const sensor = i2cSensor("i2cTemp", ["0x40"]);
    const catalog = [supply5v, controller5v, sensor];
    const report = evaluate(
      [pc("mcu", "ctrl5", catalog), pc("sensor", "i2cTemp", catalog), pc("psu", "sup5", catalog)],
      catalog,
    );
    expect(report.results.find((r) => r.id === "comm-mcu-sensor")?.status).toBe("compatible");
    expect(report.results.find((r) => r.ruleId === "communication.i2c-address")?.status).toBe("compatible");
    expect(report.results.find((r) => r.ruleId === "communication.pin-resources")?.status).toBe("compatible");
  });

  it("reports an unsupported protocol as incompatible", () => {
    const spiOnly = fixtureCatalog("spiOnly", "sensor", {
      electrical: {
        supplyVoltage: { value: 5, unit: "V" },
        logicVoltage: { value: 5, unit: "V" },
        currentDrawMax: { value: 5, unit: "mA" },
      },
      communication: { protocols: ["SPI"] },
    });
    const i2cController = fixtureCatalog("i2cOnly", "development-board", {
      electrical: {
        supplyVoltage: { value: 5, unit: "V" },
        logicVoltage: { value: 5, unit: "V" },
        digitalPins: 10,
        pwmPins: 0,
        analogPins: 0,
      },
      communication: { protocols: ["I2C"] },
    });
    const catalog = [i2cController, spiOnly, supply5v];
    const report = evaluate(
      [pc("mcu", "i2cOnly", catalog), pc("sensor", "spiOnly", catalog), pc("psu", "sup5", catalog)],
      catalog,
    );
    const result = report.results.find((r) => r.id === "comm-mcu-sensor")!;
    expect(result.status).toBe("incompatible");
    expect(result.summary).toMatch(/needs SPI.*supports I2C/);
  });

  it("reports a pin conflict when connected devices need more pins than available", () => {
    const smallBoard = fixtureCatalog("smallBoard", "development-board", {
      electrical: {
        supplyVoltage: { value: 5, unit: "V" },
        logicVoltage: { value: 5, unit: "V" },
        digitalPins: 3,
        pwmPins: 1,
        analogPins: 1,
      },
      communication: { protocols: ["Digital", "PWM", "I2C"] },
    });
    const digitalSensor = (id: string) =>
      fixtureCatalog(id, "sensor", {
        electrical: {
          supplyVoltage: { value: 5, unit: "V" },
          logicVoltage: { value: 5, unit: "V" },
          currentDrawMax: { value: 5, unit: "mA" },
        },
        communication: { protocols: ["Digital"], digitalSignals: 2 },
      });
    const a = digitalSensor("digA");
    const b = digitalSensor("digB");
    const catalog = [smallBoard, a, b, supply5v];
    const report = evaluate(
      [
        pc("mcu", "smallBoard", catalog),
        pc("a", "digA", catalog),
        pc("b", "digB", catalog),
        pc("psu", "sup5", catalog),
      ],
      catalog,
    );
    const pins = report.results.find((r) => r.ruleId === "communication.pin-resources")!;
    expect(pins.status).toBe("incompatible");
    expect(pins.summary).toMatch(/needs 4 digital pins.*has 3/);
  });

  it("returns unknown when interface requirements are missing", () => {
    const noInterface = fixtureCatalog("noInterface", "sensor", {
      electrical: {
        supplyVoltage: { value: 5, unit: "V" },
        logicVoltage: { value: 5, unit: "V" },
        currentDrawMax: { value: 5, unit: "mA" },
      },
    });
    const catalog = [controller5v, noInterface, supply5v];
    const report = evaluate(
      [pc("mcu", "ctrl5", catalog), pc("sensor", "noInterface", catalog), pc("psu", "sup5", catalog)],
      catalog,
    );
    const result = report.results.find((r) => r.id === "comm-mcu-sensor")!;
    expect(result.status).toBe("unknown");
    expect(report.missingSpecifications.find((m) => m.componentId === "sensor")?.missing).toContain(
      "Supported protocols",
    );
  });

  it("detects fixed I2C address conflicts and resolves selectable addresses with conditions", () => {
    const sensor = i2cSensor("i2cFixed", ["0x40"]);
    const catalog = [controller5v, sensor, supply5v];
    const conflict = evaluate(
      [
        pc("mcu", "ctrl5", catalog),
        pc("a", "i2cFixed", catalog),
        pc("b", "i2cFixed", catalog, { name: "Second sensor" }),
        pc("psu", "sup5", catalog),
      ],
      catalog,
    );
    const conflictResult = conflict.results.find((r) => r.ruleId === "communication.i2c-address")!;
    expect(conflictResult.status).toBe("incompatible");
    expect(conflictResult.title).toContain("0x40");

    const selectable = i2cSensor("i2cFlex", ["0x40", "0x41"], true);
    const catalog2 = [controller5v, selectable, supply5v];
    const flexible = evaluate(
      [
        pc("mcu", "ctrl5", catalog2),
        pc("a", "i2cFlex", catalog2),
        pc("b", "i2cFlex", catalog2, { name: "Second sensor" }),
        pc("psu", "sup5", catalog2),
      ],
      catalog2,
    );
    const config = flexible.results.find((r) => r.ruleId === "communication.i2c-address")!;
    expect(config.status).toBe("compatible-with-conditions");
    expect(config.summary).toContain("0x41");

    const fixedQuantity = evaluate(
      [pc("mcu", "ctrl5", catalog), pc("a", "i2cFixed", catalog, { quantity: 2 }), pc("psu", "sup5", catalog)],
      catalog,
    );
    const fixedQtyResult = fixedQuantity.results.find((r) => r.ruleId === "communication.i2c-address")!;
    expect(fixedQtyResult.status).toBe("incompatible");
  });

  it("reports a missing I2C address as unknown", () => {
    const sensorNoAddress = fixtureCatalog("i2cNoAddr", "sensor", {
      electrical: {
        supplyVoltage: { value: 5, unit: "V" },
        logicVoltage: { value: 5, unit: "V" },
        currentDrawMax: { value: 5, unit: "mA" },
      },
      communication: { protocols: ["I2C"] },
    });
    const catalog = [controller5v, sensorNoAddress, supply5v];
    const report = evaluate(
      [pc("mcu", "ctrl5", catalog), pc("sensor", "i2cNoAddr", catalog), pc("psu", "sup5", catalog)],
      catalog,
    );
    expect(report.results.find((r) => r.id === "comm-i2c-address-mcu-sensor")?.status).toBe("unknown");
  });

  it("handles real catalog 5 V vs 3.3 V parts consistently", () => {
    const catalog = [cat("raspberry-pi-pico"), cat("hc-sr04"), cat("adafruit-5v-2a-power-supply"), cat("generic-jumper-wires")];
    const report = evaluate(
      [
        pc("pico", "raspberry-pi-pico", catalog),
        pc("sonar", "hc-sr04", catalog),
        pc("psu", "adafruit-5v-2a-power-supply", catalog),
        pc("wires", "generic-jumper-wires", catalog),
      ],
      catalog,
    );
    const comm = report.results.find((r) => r.id === "comm-pico-sonar")!;
    expect(comm.status).toBe("incompatible");
    expect(comm.explanation).toMatch(/5 V|maximum input/i);
    // HC-SR04 is partially verified, so no result based on it may be a plain compatible.
    expect(report.results.filter((r) => r.status === "compatible").every((r) => r.evidenceStatus === "verified")).toBe(true);
  });
});

describe("resource compatibility and missing data", () => {
  it("marks required software missing as a condition, not a hardware conflict", () => {
    const catalog = [cat("arduino-uno-r3"), cat("adafruit-5v-2a-power-supply"), cat("generic-jumper-wires")];
    const report = evaluate(
      [
        pc("uno", "arduino-uno-r3", catalog),
        pc("psu", "adafruit-5v-2a-power-supply", catalog),
        pc("wires", "generic-jumper-wires", catalog),
      ],
      catalog,
      { availableSoftware: ["Arduino IDE"] },
    );
    const software = report.results.find((r) => r.id === "resources-software-uno")!;
    expect(software.status).toBe("compatible");

    const reportMissing = evaluate(
      [pc("uno", "arduino-uno-r3", catalog), pc("psu", "adafruit-5v-2a-power-supply", catalog), pc("wires", "generic-jumper-wires", catalog)],
      catalog,
      { availableSoftware: [] },
    );
    const missingSoftware = reportMissing.results.find((r) => r.id === "resources-software-uno")!;
    expect(missingSoftware.status).toBe("compatible-with-conditions");
    expect(missingSoftware.dimension).toBe("resources");
    expect(missingSoftware.summary).toContain("Arduino IDE");
  });

  it("lists missing supporting components and recognizes two-wire supports present in the project", () => {
    const catalog = [cat("arduino-uno-r3"), cat("adafruit-5v-2a-power-supply"), cat("generic-jumper-wires")];
    const report = evaluate(
      [pc("uno", "arduino-uno-r3", catalog), pc("psu", "adafruit-5v-2a-power-supply", catalog), pc("wires", "generic-jumper-wires", catalog)],
      catalog,
    );
    const support = report.results.find((r) => r.id === "resources-support-uno")!;
    expect(support.status).toBe("compatible-with-conditions");
    expect(support.summary).toContain("USB-A to USB-B cable");
    expect(support.summary).not.toMatch(/Jumper wires/);
    const status = report.supportingComponents.find((item) => item.name === "USB-A to USB-B cable");
    expect(status?.presentInProject).toBe(false);
    expect(status?.neededBy).toContain("Arduino Uno Rev3");
  });

  it("flags unlinked and generic unverified components as unknown with reasons", () => {
    const catalog = [cat("generic-jumper-wires"), supply5v];
    const report = evaluate(
      [
        pc("mystery", "not-a-real-id", catalog, { name: "Mystery board", catalogComponentId: null }),
        pc("wires", "generic-jumper-wires", catalog),
        pc("psu", "sup5", catalog),
      ],
      catalog,
    );
    const mystery = report.results.find((r) => r.id === "catalog-data-mystery")!;
    expect(mystery.status).toBe("unknown");
    expect(report.unmatchedComponents.map((c) => c.componentId)).toEqual(["mystery"]);
    const generic = report.results.find((r) => r.id === "catalog-data-wires")!;
    expect(generic.status).toBe("unknown");
    expect(generic.evidenceStatus).toBe("unverified");
  });

  it("rejects claims of compatibility for unverified generic parts", () => {
    const catalog = [cat("generic-jumper-wires"), supply5v];
    const report = evaluate([pc("wires", "generic-jumper-wires", catalog), pc("psu", "sup5", catalog)], catalog);
    expect(report.results.some((r) => r.status === "compatible")).toBe(false);
  });
});

describe("component alternative recommendations", () => {
  it("proposes supported replacements and power-system changes for an incompatible supply", () => {
    const catalog = CATALOG_COMPONENTS;
    const components = [
      pc("bat", "lipo-3v7-2000mah", catalog),
      pc("uno", "arduino-uno-r3", catalog),
      pc("wires", "generic-jumper-wires", catalog),
    ];
    const report = evaluateProjectCompatibility({ components, catalog, generatedAt: "2026-12-28T12:00:00.000Z" });
    const supply = report.results.find((r) => r.id === "el-supply-uno")!;
    expect(supply.status).toBe("incompatible");

    const related = report.alternatives.filter((alt) => alt.issueResultId === "el-supply-uno");
    const actionable = related.filter((alt) => alt.actionable);
    expect(actionable.length).toBeGreaterThanOrEqual(2);
    expect(actionable.every((alt) => alt.simulatedIssueStatus !== "incompatible" && alt.simulatedIssueStatus !== "unknown")).toBe(true);
    expect(actionable.some((alt) => alt.operations.some((op) => op.type === "replace-component" && op.catalogComponentId === "raspberry-pi-pico"))).toBe(true);
    expect(actionable.some((alt) => alt.operations.some((op) => op.type === "add-component" && op.catalogComponentId === "adafruit-5v-2a-power-supply"))).toBe(true);
    expect(actionable.some((alt) => alt.kind === "modify-power-system")).toBe(true);
    for (const alt of actionable) {
      expect(alt.changes.length).toBeGreaterThan(0);
      expect(alt.remainsUnchanged.length).toBeGreaterThan(0);
      expect(alt.tradeoffs.length).toBeGreaterThan(0);
      expect(alt.simulatedSummary).not.toBeNull();
      expect(alt.costImplication.length).toBeGreaterThan(0);
    }
    // Catalog prices are applied only when known; unknown prices stay unknown.
    const psuAlt = actionable.find((alt) => alt.operations.some((op) => op.type === "add-component" && op.catalogComponentId === "adafruit-5v-2a-power-supply"))!;
    expect(psuAlt.costDeltaUsd).toBe(7.95);
    const picoAlt = actionable.find((alt) => alt.operations.some((op) => op.type === "replace-component" && op.catalogComponentId === "raspberry-pi-pico"))!;
    expect(picoAlt.costDeltaUsd).toBeNull();
    expect(picoAlt.costImplication).toMatch(/unknown/i);
  });

  it("does not introduce new incompatibilities in a recommended alternative", () => {
    const catalog = CATALOG_COMPONENTS;
    const components = [
      pc("pico", "raspberry-pi-pico", catalog),
      pc("sonar", "hc-sr04", catalog),
      pc("psu", "adafruit-5v-2a-power-supply", catalog),
      pc("wires", "generic-jumper-wires", catalog),
    ];
    const report = evaluateProjectCompatibility({ components, catalog });
    const commIssue = report.results.find((r) => r.id === "comm-pico-sonar")!;
    expect(commIssue.status).toBe("incompatible");
    const alternatives = report.alternatives.filter((alt) => alt.issueResultId === commIssue.id && alt.actionable);
    expect(alternatives.length).toBeGreaterThan(0);
    const baseIncompatible = new Set(report.results.filter((r) => r.status === "incompatible").map((r) => r.id));
    const catalogMap = new Map(catalog.map((component) => [component.id, component]));
    for (const alt of alternatives) {
      const sim = applyAlternativeOperations(components, alt.operations, catalogMap, (id) => `alt-add-${id}`);
      const simReport = evaluateCompatibilityCore({ components: sim, catalog });
      const newIncompat = simReport.results.filter(
        (r) => r.status === "incompatible" && !baseIncompatible.has(r.id),
      );
      expect(newIncompat).toEqual([]);
    }
  });

  it("explains what information is needed when no supported replacement exists", () => {
    const catalog = [cat("raspberry-pi-pico"), cat("hc-sr04"), cat("generic-jumper-wires")];
    // Remove every controller and sensor alternative so only info-needed guidance remains.
    const tinyCatalog = [cat("raspberry-pi-pico"), cat("hc-sr04"), cat("generic-jumper-wires"), cat("adafruit-5v-2a-power-supply")];
    const components = [
      pc("pico", "raspberry-pi-pico", tinyCatalog),
      pc("sonar", "hc-sr04", tinyCatalog),
      pc("psu", "adafruit-5v-2a-power-supply", tinyCatalog),
      pc("wires", "generic-jumper-wires", tinyCatalog),
    ];
    const unknownProject = evaluateProjectCompatibility({
      components: [
        ...components,
        pc("mystery", "not-in-catalog", tinyCatalog, { name: "Custom sensor", catalogComponentId: null }),
      ],
      catalog: tinyCatalog,
    });
    const catalogIssue = unknownProject.results.find((r) => r.id === "catalog-data-mystery")!;
    expect(catalogIssue.status).toBe("unknown");
    const info = unknownProject.alternatives.find((alt) => alt.issueResultId === catalogIssue.id);
    expect(info).toBeDefined();
    expect(info?.actionable).toBe(false);
    expect(info?.kind).toBe("information-needed");
    expect(info?.operations).toEqual([]);
    expect(info?.informationNeeded.join(" ")).toMatch(/catalog specifications|Structured/i);

    // A catalog without any alternatives for a mismatch still produces guidance, not invented parts.
    const onlyPicoAndSonar = [cat("raspberry-pi-pico"), cat("hc-sr04"), cat("generic-jumper-wires")];
    const limited = evaluateProjectCompatibility({
      components: [pc("pico", "raspberry-pi-pico", onlyPicoAndSonar), pc("sonar", "hc-sr04", onlyPicoAndSonar)],
      catalog: onlyPicoAndSonar,
    });
    const mismatch = limited.results.find((r) => r.id === "comm-pico-sonar");
    if (mismatch?.status === "incompatible") {
      const all = limited.alternatives.filter((alt) => alt.issueResultId === mismatch.id);
      expect(all.length).toBeGreaterThan(0);
      expect(all.every((alt) => alt.actionable || alt.informationNeeded.length > 0)).toBe(true);
    } else {
      expect(mismatch).toBeUndefined();
    }
    expect(catalog.length).toBeGreaterThan(0);
  });
});
