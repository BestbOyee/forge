import { describe, expect, it } from "vitest";
import { CATALOG_COMPONENTS, CATALOG_VERSION } from "@/lib/catalog/data";
import { catalogStats, filterCatalog, findCatalogMatches, sortCatalog } from "@/lib/catalog/search";
import { buildSpecRows, formatSpecNumber } from "@/lib/catalog/format";
import { CATALOG_CATEGORIES } from "@/lib/catalog/categories";
import { validateCatalog, validateCatalogComponent } from "@/lib/validation/catalog";
import type { CatalogComponent } from "@/types/catalog";

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function sampleVerified(): CatalogComponent {
  return clone(CATALOG_COMPONENTS.find((component) => component.id === "arduino-uno-r3")!);
}

describe("component catalog data", () => {
  it("passes structural and semantic validation", () => {
    const result = validateCatalog(CATALOG_COMPONENTS);
    expect(result.issues).toEqual([]);
    expect(result.valid).toBe(true);
  });

  it("contains real verified records, partially verified records, and clearly unverified generic records", () => {
    const stats = catalogStats(CATALOG_COMPONENTS);
    expect(stats.total).toBe(CATALOG_COMPONENTS.length);
    expect(stats.byVerification.verified).toBeGreaterThanOrEqual(15);
    expect(stats.byVerification["partially-verified"]).toBeGreaterThanOrEqual(4);
    expect(stats.byVerification.unverified).toBeGreaterThanOrEqual(5);
    expect(stats.byVerification.estimated).toBeGreaterThanOrEqual(500);
    expect(stats.withSources).toBeGreaterThanOrEqual(20);
    expect(CATALOG_VERSION).toContain("2026-12-31");

    for (const component of CATALOG_COMPONENTS) {
      if (component.verificationStatus === "verified") {
        expect(component.sources.length).toBeGreaterThan(0);
        expect(component.lastVerifiedDate).toBe("2026-12-28");
      }
      if (component.verificationStatus === "unverified") {
        expect(component.sources).toEqual([]);
        expect(component.estimatedCostUsd).toBeNull();
      }
      if (component.estimatedCostUsd != null) {
        expect(component.costNote).toBeTruthy();
      }
    }
  });

  it("covers every initial discipline and a broad set of categories", () => {
    const disciplines = new Set(CATALOG_COMPONENTS.flatMap((component) => component.disciplines));
    expect(Array.from(disciplines).sort()).toEqual(
      ["aerospace", "electronics", "environmental", "mechanical", "power-systems", "robotics"],
    );
    const usedCategories = new Set(CATALOG_COMPONENTS.map((component) => component.category));
    expect(usedCategories.size).toBeGreaterThanOrEqual(20);
    for (const categoryId of usedCategories) {
      expect(CATALOG_CATEGORIES.some((category) => category.id === categoryId)).toBe(true);
    }
  });

  it("only attaches the Adafruit price to a source-backed record", () => {
    const priced = CATALOG_COMPONENTS.filter((component) => component.estimatedCostUsd != null);
    expect(priced.map((component) => component.id)).toEqual(["adafruit-5v-2a-power-supply"]);
    expect(priced[0].estimatedCostUsd).toBe(7.95);
    expect(priced[0].currency).toBe("USD");
  });
});

describe("catalog validation rules", () => {
  it("rejects a record missing required fields", () => {
    const record = sampleVerified() as unknown as Record<string, unknown>;
    delete record.name;
    delete record.category;
    const result = validateCatalogComponent(record);
    expect(result.valid).toBe(false);
    expect(result.issues.some((issue) => issue.path === "name")).toBe(true);
    expect(result.issues.some((issue) => issue.path === "category")).toBe(true);
  });

  it("rejects an invalid unit for a voltage field", () => {
    const record = sampleVerified();
    record.specs.electrical!.supplyVoltage = { value: 5, unit: "mA" };
    const result = validateCatalogComponent(record);
    expect(result.valid).toBe(false);
    expect(
      result.issues.some(
        (issue) =>
          issue.path === "specs.electrical.supplyVoltage" &&
          issue.message.includes('Expected unit "V"'),
      ),
    ).toBe(true);
  });

  it("rejects unknown unit strings and unknown specification keys", () => {
    const record = sampleVerified() as unknown as {
      specs: { electrical: Record<string, unknown>; mystery?: Record<string, unknown> };
    };
    record.specs.electrical.warpDrive = { value: 9, unit: "V" };
    record.specs.mystery = { value: 1 };
    const result = validateCatalogComponent(record);
    expect(result.valid).toBe(false);
    expect(
      result.issues.some(
        (issue) =>
          issue.path.includes("warpDrive") ||
          issue.message.includes("warpDrive") ||
          (issue.path.includes("specs.electrical") && issue.message.includes("Unrecognized key")),
      ),
    ).toBe(true);
    expect(
      result.issues.some(
        (issue) =>
          issue.path.includes("mystery") ||
          issue.message.includes("mystery") ||
          (issue.path.includes("specs") && issue.message.includes("Unrecognized key")),
      ),
    ).toBe(true);

    const badUnit = sampleVerified();
    (badUnit.specs.electrical!.supplyVoltage as { unit: string }).unit = "furlongs";
    expect(validateCatalogComponent(badUnit).valid).toBe(false);
  });

  it("rejects a negative or inverted numeric range", () => {
    const record = sampleVerified();
    record.specs.electrical!.supplyVoltage = { min: 5, max: 3, unit: "V" };
    expect(validateCatalogComponent(record).valid).toBe(false);
    record.specs.electrical!.supplyVoltage = { value: -5, unit: "V" };
    expect(validateCatalogComponent(record).valid).toBe(false);
  });

  it("enforces verification status and source attribution rules", () => {
    const verifiedWithoutSource = sampleVerified();
    verifiedWithoutSource.sources = [];
    let result = validateCatalogComponent(verifiedWithoutSource);
    expect(result.valid).toBe(false);
    expect(result.issues.some((issue) => issue.message.includes("verified component needs"))).toBe(true);

    const partialWithoutSource = sampleVerified();
    partialWithoutSource.verificationStatus = "partially-verified";
    partialWithoutSource.sources = [];
    result = validateCatalogComponent(partialWithoutSource);
    expect(result.valid).toBe(false);
    expect(result.issues.some((issue) => issue.message.includes("partially verified"))).toBe(true);

    const unverifiedNoNotes = clone(CATALOG_COMPONENTS.find((component) => component.id === "generic-jumper-wires")!);
    unverifiedNoNotes.verificationNotes = [];
    result = validateCatalogComponent(unverifiedNoNotes);
    expect(result.valid).toBe(false);
    expect(result.issues.some((issue) => issue.path === "verificationNotes")).toBe(true);

    const badUrl = sampleVerified();
    badUrl.sources[0].url = "not-a-url";
    result = validateCatalogComponent(badUrl);
    expect(result.valid).toBe(false);

    const unknownSourceId = sampleVerified();
    unknownSourceId.specs.electrical!.supplyVoltage = {
      value: 5,
      unit: "V",
      sourceIds: ["missing-source"],
    };
    result = validateCatalogComponent(unknownSourceId);
    expect(result.valid).toBe(false);
    expect(result.issues.some((issue) => issue.message.includes("Unknown source id"))).toBe(true);

    const badDate = sampleVerified();
    badDate.lastVerifiedDate = "yesterday";
    expect(validateCatalogComponent(badDate).valid).toBe(false);
  });

  it("marks duplicate component ids and unknown categories as invalid", () => {
    const a = sampleVerified();
    const b = sampleVerified();
    const result = validateCatalog([a, b]);
    expect(result.valid).toBe(false);
    expect(result.issues.some((issue) => issue.message.includes("Duplicate component id"))).toBe(true);

    const unknownCategory = sampleVerified();
    unknownCategory.category = "made-up-category";
    expect(validateCatalogComponent(unknownCategory).valid).toBe(false);
  });
});

describe("catalog explorer helpers", () => {
  it("filters by search, discipline, category, verification, and protocol", () => {
    expect(filterCatalog(CATALOG_COMPONENTS, { query: "BME280" }).map((c) => c.id)).toContain("bme280");
    expect(
      filterCatalog(CATALOG_COMPONENTS, { query: "raspberry", discipline: "electronics" }).map((c) => c.id),
    ).toContain("raspberry-pi-pico");
    expect(
      filterCatalog(CATALOG_COMPONENTS, { discipline: "environmental" }),
    ).toEqual(expect.arrayContaining([expect.objectContaining({ id: "sht31-dis-b" })]));
    const wheels = filterCatalog(CATALOG_COMPONENTS, { category: "wheel" });
    expect(wheels.map((c) => c.id)).toContain("pololu-3690-multi-hub-wheel");
    expect(wheels.length).toBeGreaterThanOrEqual(10);
    expect(wheels.every((component) => component.category === "wheel")).toBe(true);
    expect(
      filterCatalog(CATALOG_COMPONENTS, { verification: "unverified" }).every(
        (component) => component.verificationStatus === "unverified",
      ),
    ).toBe(true);
    expect(
      filterCatalog(CATALOG_COMPONENTS, { protocol: "I2C" }).map((c) => c.id),
    ).toEqual(expect.arrayContaining(["bme280", "sht31-dis-b", "mpu-6050"]));
  });

  it("sorts deterministically by verification with verified first", () => {
    const sorted = sortCatalog(CATALOG_COMPONENTS, "verification");
    expect(sorted[0].verificationStatus).toBe("verified");
    expect(sorted[sorted.length - 1].verificationStatus).toBe("unverified");
    const byName = sortCatalog(CATALOG_COMPONENTS, "name");
    expect(byName.map((c) => c.name)).toEqual(
      [...byName].map((c) => c.name).sort((a, b) => a.localeCompare(b)),
    );
  });

  it("suggests catalog matches conservatively without changing the record", () => {
    expect(findCatalogMatches("Arduino Uno R3")[0]?.component.id).toBe("arduino-uno-r3");
    expect(findCatalogMatches("BME280")[0]?.component.id).toBe("bme280");
    expect(findCatalogMatches("HC-SR04 ultrasonic sensor")[0]?.component.id).toBe("hc-sr04");
    expect(findCatalogMatches("Jumper wires")[0]?.component.id).toBe("generic-jumper-wires");
    expect(findCatalogMatches("Mystery custom board")).toEqual([]);
  });

  it("formats typed numeric specs with explicit units", () => {
    expect(formatSpecNumber({ value: 5, unit: "V" })).toBe("5 V");
    expect(formatSpecNumber({ min: 1.71, max: 3.6, unit: "V" })).toBe("1.71–3.6 V");
    expect(formatSpecNumber({ min: 7, max: 12, unit: "V" })).toBe("7–12 V");
    expect(formatSpecNumber({ value: 100, unit: ":1" })).toBe("100:1");
    expect(formatSpecNumber(undefined)).toBe("Unavailable");
  });

  it("builds student-friendly spec rows with verification and source", () => {
    const bme = CATALOG_COMPONENTS.find((component) => component.id === "bme280")!;
    const rows = buildSpecRows(bme);
    const supply = rows.find((row) => row.id === "supplyVoltage");
    expect(supply?.value).toBe("1.71–3.6 V");
    expect(supply?.verification).toBe("verified");
    expect(supply?.sourceLabel).toContain("Bosch Sensortec");
    expect(supply?.sourceUrl).toContain("bosch-sensortec.com");
    expect(supply?.explanation.toLowerCase()).toContain("damage");

    const unverified = CATALOG_COMPONENTS.find((component) => component.id === "generic-jumper-wires")!;
    const unverifiedRows = buildSpecRows(unverified);
    expect(unverifiedRows).toEqual([]);
    expect(unverified.sources).toEqual([]);
  });
});
