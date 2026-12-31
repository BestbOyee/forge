import { describe, expect, it } from "vitest";
import { CATALOG_COMPONENTS } from "@/lib/catalog/data";
import { buildCatalogReport, formatCatalogReport } from "@/lib/catalog/report";
import { validateCatalog } from "@/lib/validation/catalog";

describe("Phase 5 catalog validation report", () => {
  const report = buildCatalogReport(CATALOG_COMPONENTS);

  it("reports the actual catalog contents and meets the 500+ real component target", () => {
    // Print the report so `npm run catalog:report` shows the measured numbers.
    console.log(formatCatalogReport(report));

    expect(report.totalEntries).toBeGreaterThanOrEqual(500);
    expect(report.realEntries).toBeGreaterThanOrEqual(500);
    expect(report.uniqueIds).toBe(report.totalEntries);
    expect(report.uniqueIds).toBe(CATALOG_COMPONENTS.length);
    expect(report.duplicateIds).toEqual([]);
    expect(report.duplicateProducts).toEqual([]);
    expect(report.invalidIssues).toEqual([]);
    expect(report.invalidEntries).toBe(0);
    expect(validateCatalog(CATALOG_COMPONENTS).valid).toBe(true);
  });

  it("has real entries in every engineering group and maps every real entry to a geometry family", () => {
    for (const [group, count] of Object.entries(report.byGroup)) {
      expect(count, `group ${group} should contain real entries`).toBeGreaterThan(0);
    }
    expect(report.missingGeometryMapping).toEqual([]);
    expect(report.missingSpecs).toEqual([]);
    expect(report.missingSources).toEqual([]);
    expect(Object.keys(report.byManufacturer).length).toBeGreaterThan(50);
  });

  it("keeps generic placeholders separate from the real component count", () => {
    expect(report.genericEntries).toBeGreaterThan(0);
    expect(report.realEntries + report.genericEntries).toBe(report.totalEntries);
  });
});
