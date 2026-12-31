import { describe, expect, it } from "vitest";
import type { EngineeringProject } from "@/types/project";
import type { StudioDesign } from "@/types/studio";
import type {
  StudioMechanicalConfig,
  StudioSimulationEvaluationInput,
  StudioStructuralConfig,
} from "@/types/studio-simulation";
import { makeProject } from "./fixtures";
import { CATALOG_COMPONENTS } from "@/lib/catalog/data";
import {
  filterCatalog,
  listCatalogComponentTypes,
  listCatalogManufacturers,
  listCatalogMaterials,
  sortCatalog,
  supportsVoltage,
} from "@/lib/catalog/search";
import { getComponentGroup, getComponentSubcategory } from "@/lib/catalog/categories";
import { geometryFamilyForComponent, geometryMetaForComponent } from "@/lib/catalog/geometry";
import { getCatalogAlternatives } from "@/lib/catalog/alternatives";
import {
  STUDIO_LIBRARY_GROUPS,
  filterStudioComponents,
  getStudioCatalogComponent,
} from "@/lib/studio/library";
import {
  addComponentToDocument,
  createEmptyStudioDesign,
  normalizeStudioDesign,
  studioDocumentOf,
} from "@/lib/studio/design";
import { describeStudioGeometry } from "@/lib/studio/geometry";
import {
  addConnectionToDocument,
  getConnectionPointsForInstance,
  validateStudioConnection,
} from "@/lib/studio/connections";
import { buildDesignSnapshotBom } from "@/lib/studio/bom";
import {
  getDefaultSimulationConfig,
  runElectricalSimulation,
  runMechanicalSimulation,
  runStructuralSimulation,
} from "@/lib/studio/simulation";
import { getProjectRepository } from "@/lib/storage/project-repository";

const NOW = "2026-12-31T12:00:00.000Z";

function makeDesign(
  entries: Array<{ id: string; catalogComponentId: string; position?: { x: number; y: number; z: number } }>,
): StudioSimulationEvaluationInput["design"] {
  return {
    id: "design-phase5",
    revision: 1,
    updatedAt: NOW,
    components: entries.map((entry, index) => ({
      id: entry.id,
      catalogComponentId: entry.catalogComponentId,
      position: entry.position ?? { x: index * 12 - 12, y: 0, z: 0 },
      rotation: { x: 0, y: 0, z: 0 },
      scale: 1,
      configuration: {},
    })),
    connections: [],
  };
}

function buildDesign(entries: Array<{ id: string; catalogComponentId: string }>): StudioDesign {
  let document = studioDocumentOf(createEmptyStudioDesign("proj-phase5", "Phase 5 assembly", NOW));
  for (const entry of entries) {
    const result = addComponentToDocument(document, entry.catalogComponentId, {
      now: NOW,
      explicitId: entry.id,
    });
    if (!result) throw new Error(`Could not place ${entry.catalogComponentId}`);
    document = result.document;
  }
  const base = createEmptyStudioDesign("proj-phase5", "Phase 5 assembly", NOW);
  return {
    ...base,
    name: document.name,
    components: document.components,
    connections: document.connections,
  };
}

describe("Phase 5 catalog search", () => {
  it("searches by name, manufacturer, model, category, and specification", () => {
    expect(filterCatalog(CATALOG_COMPONENTS, { query: "stepper" }).length).toBeGreaterThan(10);
    expect(filterCatalog(CATALOG_COMPONENTS, { query: "TMC2209" }).map((c) => c.id)).toContain(
      "tmc2209",
    );
    expect(filterCatalog(CATALOG_COMPONENTS, { query: "A000005" }).map((c) => c.id)).toContain(
      "arduino-nano-v3",
    );
    expect(filterCatalog(CATALOG_COMPONENTS, { query: "VL53L0X" }).map((c) => c.id)).toContain(
      "vl53l0x",
    );
    expect(
      filterCatalog(CATALOG_COMPONENTS, { query: "Pololu" }).every(
        (component) => (component.manufacturer ?? "").toLowerCase() === "pololu",
      ),
    ).toBe(true);
    expect(filterCatalog(CATALOG_COMPONENTS, { query: "brushless" }).length).toBeGreaterThan(5);
    expect(filterCatalog(CATALOG_COMPONENTS, { query: "time-of-flight" }).map((c) => c.id)).toContain(
      "vl53l0x",
    );
  });

  it("matches 5V against documented voltage ranges, not just literal text", () => {
    const results = filterCatalog(CATALOG_COMPONENTS, { query: "5V" });
    expect(results.length).toBeGreaterThan(50);
    expect(results.every((component) => supportsVoltage(component, 5))).toBe(true);
    expect(results.map((c) => c.id)).toContain("arduino-uno-r3");
    expect(results.map((c) => c.id)).not.toContain("vl53l0x");

    const motorResults = filterCatalog(CATALOG_COMPONENTS, { query: "5V motor" });
    expect(motorResults.length).toBeGreaterThan(0);
    expect(motorResults.every((component) => supportsVoltage(component, 5))).toBe(true);

    const threeVolt = filterCatalog(CATALOG_COMPONENTS, { query: "3.3V" });
    expect(threeVolt.every((component) => supportsVoltage(component, 3.3))).toBe(true);
    expect(threeVolt.length).toBeGreaterThan(4);
  });

  it("handles empty queries, empty results, and special characters without throwing", () => {
    expect(filterCatalog(CATALOG_COMPONENTS, { query: "   " })).toHaveLength(
      CATALOG_COMPONENTS.length,
    );
    expect(filterCatalog(CATALOG_COMPONENTS, { query: "zzzz-not-a-part" })).toEqual([]);
    expect(filterCatalog(CATALOG_COMPONENTS, { query: "BME280 (temperature & humidity) *" }).map((c) => c.id)).toContain(
      "bme280",
    );
    expect(filterCatalog(CATALOG_COMPONENTS, { query: "@#$%^&*()[{]}" })).toHaveLength(
      CATALOG_COMPONENTS.length,
    );
    expect(filterCatalog(CATALOG_COMPONENTS, { query: "A4988, stepper; driver!" }).map((c) => c.id)).toContain(
      "a4988",
    );
    expect(filterCatalog(CATALOG_COMPONENTS, { query: "TMC2209: UART — driver" }).map((c) => c.id)).toContain(
      "tmc2209",
    );
  });

  it("filters by group, category, manufacturer, voltage, mass, material, and engineering specs", () => {
    const mechanical = filterCatalog(CATALOG_COMPONENTS, { group: "mechanical" });
    expect(mechanical.length).toBeGreaterThan(50);
    expect(mechanical.every((component) => getComponentGroup(component) === "mechanical")).toBe(true);

    const pololu = filterCatalog(CATALOG_COMPONENTS, { manufacturer: "Pololu" });
    expect(pololu.length).toBeGreaterThan(8);
    expect(pololu.every((component) => component.manufacturer === "Pololu")).toBe(true);

    const fiveVolt = filterCatalog(CATALOG_COMPONENTS, { voltageV: 5 });
    expect(fiveVolt.length).toBeGreaterThan(50);
    expect(fiveVolt.every((component) => supportsVoltage(component, 5))).toBe(true);

    const light = filterCatalog(CATALOG_COMPONENTS, { maxWeightG: 10 });
    expect(light.length).toBeGreaterThan(0);
    expect(
      light.every((component) => {
        const mass = component.specs.mechanical?.massG?.value;
        return typeof mass === "number" && mass <= 10;
      }),
    ).toBe(true);
    expect(filterCatalog(CATALOG_COMPONENTS, { minWeightG: 1_000_000 })).toEqual([]);

    const aluminum = filterCatalog(CATALOG_COMPONENTS, {
      material: "aluminum",
      maxDensityKgM3: 3000,
    });
    expect(aluminum.length).toBeGreaterThan(5);
    expect(
      aluminum.every((component) =>
        (component.specs.mechanical?.material ?? "").toLowerCase().includes("aluminum"),
      ),
    ).toBe(true);

    const strong = filterCatalog(CATALOG_COMPONENTS, { minTensileStrengthMpa: 200 });
    expect(strong.length).toBeGreaterThan(0);
    expect(
      strong.every((component) => {
        const strength = component.specs.mechanical?.tensileStrengthMpa?.value;
        return typeof strength === "number" && strength >= 200;
      }),
    ).toBe(true);

    const fastMotors = filterCatalog(CATALOG_COMPONENTS, {
      group: "motors-actuators",
      minRpm: 100,
    });
    expect(fastMotors.length).toBeGreaterThan(0);
    expect(
      fastMotors.every((component) => {
        const m = component.specs.mechanical;
        const rpm = m?.noLoadSpeedRpm?.value ?? m?.speedRpm?.value;
        return typeof rpm === "number" && rpm >= 100;
      }),
    ).toBe(true);

    const strongMotors = filterCatalog(CATALOG_COMPONENTS, { minTorqueKgCm: 5 });
    expect(strongMotors.length).toBeGreaterThan(0);
    expect(
      strongMotors.every((component) => {
        const m = component.specs.mechanical;
        const torque = m?.ratedTorqueKgCm?.value ?? m?.stallTorqueKgCm?.value;
        return typeof torque === "number" && torque >= 5;
      }),
    ).toBe(true);

    const combined = filterCatalog(CATALOG_COMPONENTS, {
      group: "motors-actuators",
      manufacturer: "Pololu",
      voltageV: 12,
    });
    expect(combined.length).toBeGreaterThan(0);
    expect(
      combined.every(
        (component) =>
          getComponentGroup(component) === "motors-actuators" &&
          component.manufacturer === "Pololu" &&
          supportsVoltage(component, 12),
      ),
    ).toBe(true);

    const types = listCatalogComponentTypes();
    expect(types.length).toBeGreaterThan(20);
    expect(types).toContain("Deep groove ball bearings");
    expect(listCatalogManufacturers().length).toBeGreaterThan(50);
    expect(listCatalogMaterials().length).toBeGreaterThan(5);
    expect(
      filterCatalog(CATALOG_COMPONENTS, { componentType: "Deep groove ball bearings" }).every(
        (component) => getComponentSubcategory(component) === "Deep groove ball bearings",
      ),
    ).toBe(true);
  });

  it("sorts with unknown values last and supports recently added and relevance", () => {
    const byWeight = sortCatalog(CATALOG_COMPONENTS, "weight");
    const lastWeight = byWeight[byWeight.length - 1].specs.mechanical?.massG;
    expect(lastWeight?.value).toBeUndefined();
    let seenUnknown = false;
    for (const component of byWeight) {
      const known = component.specs.mechanical?.massG?.value != null;
      if (!known) seenUnknown = true;
      else expect(seenUnknown, "known masses must not appear after unknown masses").toBe(false);
    }

    const byPrice = sortCatalog(CATALOG_COMPONENTS, "price");
    expect(byPrice[0].estimatedCostUsd).not.toBeNull();
    expect(byPrice[byPrice.length - 1].estimatedCostUsd).toBeNull();

    const recent = sortCatalog(CATALOG_COMPONENTS, "recently-added");
    expect(recent[0].addedAt).toBe("2026-12-31");

    const relevant = sortCatalog(filterCatalog(CATALOG_COMPONENTS, { query: "BME280" }), "relevance", {
      query: "BME280",
    });
    expect(relevant[0].id).toBe("bme280");
  });
});

describe("Phase 5 geometry mapping", () => {
  it("maps every real catalog entry to a reusable geometry family", () => {
    const real = CATALOG_COMPONENTS.filter((component) => component.verificationStatus !== "unverified");
    expect(real.every((component) => geometryFamilyForComponent(component) !== "generic")).toBe(true);
    expect(geometryFamilyForComponent(getStudioCatalogComponent("extrusion-2020-300mm")!)).toBe("beam");
    expect(geometryFamilyForComponent(getStudioCatalogComponent("arduino-nano-v3")!)).toBe("board");
    expect(geometryFamilyForComponent(getStudioCatalogComponent("pololu-wheel-80x10-pair")!)).toBe("wheel");
    expect(geometryFamilyForComponent(getStudioCatalogComponent("samsung-inr18650-25r")!)).toBe("battery");
    expect(geometryFamilyForComponent(getStudioCatalogComponent("vl53l0x")!)).toBe("sensor");
    expect(geometryFamilyForComponent(getStudioCatalogComponent("pololu-37d-metal-gearmotor-50to1-12v")!)).toBe("motor");
    expect(geometryFamilyForComponent(getStudioCatalogComponent("apc-10x4v7sf")!)).toBe("propeller");
    expect(geometryFamilyForComponent(getStudioCatalogComponent("skf-608-zz")!)).toBe("cylinder");
    expect(geometryFamilyForComponent(getStudioCatalogComponent("flexible-coupler-5mm-8mm")!)).toBe("cylinder");
  });

  it("uses listed catalog dimensions and labels unknown dimensions as approximate placeholders", () => {
    const extrusion = describeStudioGeometry(getStudioCatalogComponent("extrusion-2020-300mm")!);
    expect(extrusion.kind).toBe("beam");
    expect(extrusion.dimensionsSource).toBe("catalog");
    expect(extrusion.boxCm.x).toBeCloseTo(30);
    expect(extrusion.boxCm.y).toBeCloseTo(2);
    expect(extrusion.boxCm.z).toBeCloseTo(2);

    const battery = describeStudioGeometry(getStudioCatalogComponent("samsung-inr18650-25r")!);
    expect(battery.kind).toBe("battery");
    expect(battery.dimensionsSource).toBe("placeholder");
    expect(battery.dimensionsLabel).toMatch(/^Unknown — placeholder scale approx\./);
    expect(battery.geometryConfidence).toBe("placeholder");

    const nano = describeStudioGeometry(getStudioCatalogComponent("arduino-nano-v3")!);
    expect(nano.dimensionsSource).toBe("partial");
    expect(nano.dimensionsLabel).toContain("45");
    expect(nano.dimensionsLabel).toContain("18");
    expect(nano.dimensionsLabel).toContain("unknown");
    expect(nano.geometryConfidence).toBe("estimated");

    const meta = geometryMetaForComponent(getStudioCatalogComponent("extrusion-2020-300mm")!);
    expect(meta.family).toBe("beam");
    expect(meta.defaultScale).toBe(1);
    expect(meta.defaultOrientation).toEqual({ x: 0, y: 0, z: 0 });
  });
});

describe("Phase 5 Studio library and persistence", () => {
  it("serves all catalog groups through the hierarchical library filter", () => {
    expect(STUDIO_LIBRARY_GROUPS).toHaveLength(10);
    const motors = filterStudioComponents({ groupId: "motors", sort: "name" });
    expect(motors.length).toBeGreaterThan(40);
    expect(motors.every((component) => getComponentGroup(component) === "motors-actuators")).toBe(true);

    const wheelCategory = filterStudioComponents({ categoryId: "wheel", sort: "name" });
    expect(wheelCategory.every((component) => component.category === "wheel")).toBe(true);
    expect(wheelCategory.map((c) => c.id)).toContain("pololu-wheel-80x10-pair");

    const filtered = filterStudioComponents({
      groupId: "mechanical",
      query: "aluminum",
      filters: { maxDensityKgM3: 3000 },
    });
    expect(filtered.length).toBeGreaterThan(0);
    expect(
      filtered.every(
        (component) =>
          getComponentGroup(component) === "mechanical" &&
          (component.specs.mechanical?.material ?? "").toLowerCase().includes("aluminum"),
      ),
    ).toBe(true);
  });

  it("saves and reloads placed catalog components and supports replacing them", async () => {
    window.localStorage.clear();
    const design = buildDesign([
      { id: "placed-nano", catalogComponentId: "arduino-nano-v3" },
      { id: "placed-sensor", catalogComponentId: "vl53l0x" },
    ]);
    const project: EngineeringProject = makeProject({
      id: "proj-phase5",
      title: "Saved Phase 5 design",
      studioDesign: design,
    });
    await getProjectRepository().save(project);
    const reloaded = await getProjectRepository().get("proj-phase5");
    expect(reloaded?.studioDesign?.components.map((component) => component.catalogComponentId)).toEqual([
      "arduino-nano-v3",
      "vl53l0x",
    ]);
    const normalized = normalizeStudioDesign(reloaded?.studioDesign, "proj-phase5");
    expect(normalized?.components).toHaveLength(2);
    expect(normalized?.components[0].modelReference).toBe("primitive:board");
    expect(normalized?.components[1].modelReference).toBe("primitive:sensor");
  });
});

describe("Phase 5 connections and compatibility", () => {
  it("creates connection points for new component categories and validates with honest states", () => {
    const design = buildDesign([
      { id: "battery", catalogComponentId: "samsung-inr18650-25r" },
      { id: "sbc", catalogComponentId: "raspberry-pi-4-model-b" },
      { id: "motor", catalogComponentId: "pololu-37d-metal-gearmotor-50to1-12v" },
      { id: "wheel", catalogComponentId: "pololu-wheel-80x10-pair" },
      { id: "coupler", catalogComponentId: "flexible-coupler-6mm-6mm" },
    ]);
    const document = studioDocumentOf(design);
    const byId = (id: string) => document.components.find((component) => component.id === id)!;

    const batteryPoints = getConnectionPointsForInstance(byId("battery"));
    const sbcPoints = getConnectionPointsForInstance(byId("sbc"));
    const motorPoints = getConnectionPointsForInstance(byId("motor"));
    const wheelPoints = getConnectionPointsForInstance(byId("wheel"));
    const couplerPoints = getConnectionPointsForInstance(byId("coupler"));

    expect(batteryPoints.some((point) => point.type === "electrical-power" && point.direction === "out")).toBe(true);
    expect(sbcPoints.some((point) => point.type === "electrical-power")).toBe(true);
    expect(motorPoints.some((point) => point.type === "shaft-coupling" && point.direction === "out")).toBe(true);
    expect(motorPoints.find((point) => point.type === "shaft-coupling")?.dimensions?.shaftDiameterMm).toBe(6);
    expect(wheelPoints.some((point) => point.type === "shaft-coupling" && point.direction === "in")).toBe(true);
    expect(couplerPoints.filter((point) => point.type === "shaft-coupling")).toHaveLength(2);
    expect(couplerPoints[0].dimensions?.supportedBoreMm).toEqual([6]);

    const powerSource = batteryPoints.find((point) => point.type === "electrical-power" && point.direction === "out")!;
    const powerInput = sbcPoints.find((point) => point.type === "electrical-power" && point.direction !== "out")!;
    const incompatible = validateStudioConnection({
      sourceInstance: byId("battery"),
      targetInstance: byId("sbc"),
      sourcePoint: powerSource,
      targetPoint: powerInput,
    });
    // A single 3.6 V cell does not meet the 5 V board input; FORGE flags it rather than guessing.
    expect(incompatible.status).toBe("incompatible");

    const shaft = motorPoints.find((point) => point.type === "shaft-coupling")!;
    const hub = wheelPoints.find((point) => point.type === "shaft-coupling")!;
    const unknownFit = validateStudioConnection({
      sourceInstance: byId("motor"),
      targetInstance: byId("wheel"),
      sourcePoint: shaft,
      targetPoint: hub,
    });
    // The wheel record does not list a bore, so the result stays unknown, not compatible.
    expect(unknownFit.typeCompatible).toBe(true);
    expect(unknownFit.status).toBe("unknown");

    const rejected = addConnectionToDocument(document, {
      sourceInstanceId: "battery",
      sourcePointId: powerSource.id,
      targetInstanceId: "sbc",
      targetPointId: powerInput.id,
    });
    expect(rejected.ok).toBe(false);
    expect(rejected.validation?.status).toBe("incompatible");
    expect(rejected.document.connections).toHaveLength(0);

    const added = addConnectionToDocument(document, {
      sourceInstanceId: "motor",
      sourcePointId: shaft.id,
      targetInstanceId: "wheel",
      targetPointId: hub.id,
    });
    expect(added.ok).toBe(true);
    expect(added.connection?.sourceInstanceId).toBe("motor");
    expect(added.validation?.status).toBe("unknown");
  });
});

describe("Phase 5 BOM and budget integration", () => {
  it("aggregates quantities, preserves instance ids, and marks unknown pricing honestly", () => {
    const design = buildDesign([
      { id: "nano-a", catalogComponentId: "arduino-nano-v3" },
      { id: "nano-b", catalogComponentId: "arduino-nano-v3" },
      { id: "supply", catalogComponentId: "adafruit-5v-2a-power-supply" },
    ]);
    const bom = buildDesignSnapshotBom(design);
    const nanoLine = bom.lines.find((line) => line.catalogComponentId === "arduino-nano-v3")!;
    expect(nanoLine.quantity).toBe(2);
    expect(nanoLine.instanceIds.sort()).toEqual(["nano-a", "nano-b"]);
    expect(nanoLine.unitMassG).toBe(7);
    expect(nanoLine.totalMassG).toBe(14);
    expect(nanoLine.unitCostUsd).toBeNull();
    expect(nanoLine.costStatus).toBe("unknown");
    expect(nanoLine.costNote).toBeNull();
    expect(nanoLine.verificationLabel.toLowerCase()).toContain("estimated");

    const supplyLine = bom.lines.find((line) => line.catalogComponentId === "adafruit-5v-2a-power-supply")!;
    expect(supplyLine.unitCostUsd).toBe(7.95);
    expect(supplyLine.costStatus).not.toBe("unknown");

    expect(bom.knownMassG).toBe(14);
    expect(bom.totalMassStatus).toBe("incomplete");
    expect(bom.unknownMassItemNames.length).toBeGreaterThan(0);
    expect(bom.knownCostUsd).toBe(7.95);
    expect(bom.unknownCostCount).toBeGreaterThan(0);
    expect(bom.unknownCostItemNames.join(" ")).toContain("Arduino Nano");
  });
});

describe("Phase 5 catalog alternatives", () => {
  it("ranks same-role alternatives with tradeoffs and never mutates or auto-replaces", () => {
    const cell = getStudioCatalogComponent("samsung-inr18650-25r")!;
    const snapshot = JSON.stringify(cell);
    const alternatives = getCatalogAlternatives(cell, { limit: 5 });
    expect(alternatives.length).toBeGreaterThan(0);
    expect(alternatives.length).toBeLessThanOrEqual(5);
    expect(alternatives.every((item) => item.component.id !== cell.id)).toBe(true);
    expect(alternatives.every((item) => item.component.verificationStatus !== "unverified")).toBe(true);
    const sameChemistry = alternatives.find((item) => item.component.id === "samsung-inr18650-30q");
    expect(sameChemistry).toBeTruthy();
    expect(sameChemistry!.tradeoffs.join(" ")).toMatch(/capacity/i);
    expect(JSON.stringify(cell)).toBe(snapshot);
    expect(JSON.stringify(getStudioCatalogComponent("samsung-inr18650-25r"))).toBe(snapshot);
  });
});

describe("Phase 5 simulation input mapping", () => {
  it("uses a new battery and SBC in the electrical simulation and explains missing controller current", () => {
    const outcome = runElectricalSimulation({
      projectId: "proj-phase5",
      design: makeDesign([
        { id: "battery-1", catalogComponentId: "samsung-inr18650-25r" },
        { id: "controller-1", catalogComponentId: "raspberry-pi-4-model-b" },
      ]),
      config: {
        operatingDurationMin: 60,
        activeMotorCount: 0,
        motorLoadPercent: 0,
        sensorActivityPercent: 0,
        additionalLoadMa: 100,
        usableBatteryFraction: 0.85,
      },
      now: NOW,
      runId: "run-phase5-elec",
    });
    expect(outcome.available).toBe(true);
    const run = outcome.run!;
    const capacity = run.inputs.find((item) => item.id === "battery.capacityAh");
    expect(capacity?.value).toBeCloseTo(2.5, 6);
    expect(capacity?.source).toBe("catalog");
    expect(run.contributions.some((item) => item.role === "controller")).toBe(true);
    expect(run.missingInputs.some((item) => /Raspberry Pi 4/i.test(item))).toBe(true);
    expect(run.outputs.find((item) => item.id === "totalCurrentA")?.value).toBeCloseTo(0.1, 6);
  });

  it("uses a new wheel in the mechanical simulation and explains missing motor data for a new motor", () => {
    const config: StudioMechanicalConfig = {
      ...(getDefaultSimulationConfig("mechanical") as StudioMechanicalConfig),
      assemblyMassOverrideKg: 1,
      drivenWheelCount: 1,
      payloadMassKg: 0,
      surface: "smooth",
      inclineAngleDeg: 0,
    };
    const withNewWheel = runMechanicalSimulation({
      projectId: "proj-phase5",
      design: makeDesign([
        { id: "motor-1", catalogComponentId: "pololu-3704-20d-100-1" },
        { id: "wheel-1", catalogComponentId: "pololu-wheel-80x10-pair" },
      ]),
      config,
      now: NOW,
      runId: "run-phase5-mech-wheel",
    });
    expect(withNewWheel.available).toBe(true);
    expect(withNewWheel.run?.contributions.some((item) => item.role === "wheel")).toBe(true);
    const wheelDiameter = withNewWheel.run?.inputs.find((item) => item.id.endsWith(".diameterMm"));
    expect(wheelDiameter?.value).toBe(80);

    const withNewMotor = runMechanicalSimulation({
      projectId: "proj-phase5",
      design: makeDesign([
        { id: "motor-1", catalogComponentId: "pololu-37d-metal-gearmotor-50to1-12v" },
        { id: "wheel-1", catalogComponentId: "pololu-wheel-80x10-pair" },
      ]),
      config,
      now: NOW,
      runId: "run-phase5-mech-motor",
    });
    expect(withNewMotor.available).toBe(false);
    expect(withNewMotor.run).toBeNull();
    const missingMotor = withNewMotor.requirements.find((item) => item.instanceIds.includes("motor-1"));
    expect(missingMotor?.detail).toMatch(/Pololu 37D/i);
    expect(missingMotor?.detail).toMatch(/stall torque/i);
    expect(missingMotor?.detail).toMatch(/no-load speed/i);
  });

  it("uses new catalog mass and dimensions in the structural simulation", () => {
    const baseConfig = getDefaultSimulationConfig("structural") as StudioStructuralConfig;
    const missingMass = runStructuralSimulation({
      projectId: "proj-phase5",
      design: makeDesign([
        { id: "nano-1", catalogComponentId: "arduino-nano-v3" },
        { id: "sbc-1", catalogComponentId: "raspberry-pi-4-model-b" },
      ]),
      config: { ...baseConfig, appliedLoadN: 5, safetyFactorTarget: 2 },
      now: NOW,
      runId: "run-phase5-struct-missing",
    });
    expect(missingMass.available).toBe(false);
    expect(
      missingMass.requirements.some(
        (item) => item.instanceIds.includes("sbc-1") && /mass/i.test(item.detail),
      ),
    ).toBe(true);

    const withOverride = runStructuralSimulation({
      projectId: "proj-phase5",
      design: makeDesign([
        { id: "nano-1", catalogComponentId: "arduino-nano-v3" },
        { id: "sbc-1", catalogComponentId: "raspberry-pi-4-model-b" },
      ]),
      config: {
        ...baseConfig,
        appliedLoadN: 5,
        safetyFactorTarget: 2,
        componentMassOverridesKg: { "sbc-1": 0.05 },
      },
      now: NOW,
      runId: "run-phase5-struct-ok",
    });
    expect(withOverride.available).toBe(true);
    expect(withOverride.run?.inputs.find((item) => item.id === "component.nano-1.massKg")?.value).toBeCloseTo(
      0.007,
      6,
    );
    expect(withOverride.run?.inputs.find((item) => item.id === "component.nano-1.massKg")?.source).toBe(
      "catalog",
    );
    expect(withOverride.run?.inputs.find((item) => item.id === "component.sbc-1.massKg")?.source).toBe(
      "user",
    );
    expect(withOverride.run?.outputs.find((item) => item.id === "totalMassKg")?.value).toBeCloseTo(
      0.057,
      6,
    );
  });
});

describe("Phase 5 catalog responsiveness", () => {
  it("keeps search, filtering, category switching, geometry, and placement fast across 500+ entries", () => {
    const start = performance.now();
    for (const query of ["5V", "motor", "Pololu", "BME280", "A000005", "stepper", "bearing", "pump"]) {
      filterCatalog(CATALOG_COMPONENTS, { query });
    }
    const searchMs = performance.now() - start;

    const switchStart = performance.now();
    for (const group of ["electronics", "motors-actuators", "sensors-instrumentation", "power-systems", "mechanical", "structural-materials", "robotics-motion", "aerospace", "environmental", "tools-connectors"] as const) {
      filterStudioComponents({ groupId: group, sort: "name" });
    }
    const switchMs = performance.now() - switchStart;

    const geometryStart = performance.now();
    for (const component of CATALOG_COMPONENTS) describeStudioGeometry(component);
    const geometryMs = performance.now() - geometryStart;

    const placeStart = performance.now();
    const design = buildDesign(
      Array.from({ length: 50 }, (_, index) => ({
        id: `placed-${index}`,
        catalogComponentId: index % 2 === 0 ? "arduino-nano-v3" : "vl53l0x",
      })),
    );
    const placeMs = performance.now() - placeStart;

    expect(design.components).toHaveLength(50);
    expect(searchMs).toBeLessThan(2500);
    expect(switchMs).toBeLessThan(2500);
    expect(geometryMs).toBeLessThan(2500);
    expect(placeMs).toBeLessThan(2500);
  });
});
