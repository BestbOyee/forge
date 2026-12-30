import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { EngineeringProject } from "@/types/project";
import type { StudioDesign } from "@/types/studio";
import { CATALOG_COMPONENTS } from "@/lib/catalog";
import {
  STUDIO_LIBRARY_CATEGORIES,
  componentCostUsd,
  componentMassG,
  componentMassLabel,
  componentPriceLabel,
  filterStudioComponents,
  formatStudioCost,
  formatStudioMass,
  getStudioCatalogComponent,
} from "@/lib/studio/library";
import {
  describeStudioGeometry,
  geometryKindForCategory,
  geometryStatusNote,
} from "@/lib/studio/geometry";
import {
  addComponentToDocument,
  createEmptyStudioDesign,
  deleteComponentFromDocument,
  duplicateComponentInDocument,
  normalizeStudioDesign,
  radiansToDegrees,
  renameDocument,
  serializeStudioDocument,
  snapPosition,
  snapValue,
  studioDocumentOf,
  summarizeStudioDesign,
  updateInstanceInDocument,
} from "@/lib/studio/design";
import {
  STUDIO_HISTORY_LIMIT,
  commitStudioDocument,
  commitStudioSnapshot,
  createStudioHistory,
  redoStudioHistory,
  replaceStudioDocument,
  undoStudioHistory,
} from "@/lib/studio/history";
import { taskOffersStudio } from "@/lib/studio/access";
import { buildProjectRoadmap } from "@/lib/workflow/roadmap";
import { projectRecordSchema } from "@/lib/validation/project-record";
import {
  LocalStorageProjectRepository,
  PROJECTS_STORAGE_KEY,
  getProjectRepository,
} from "@/lib/storage/project-repository";
import { getSupabaseAuthStorageKey } from "@/lib/supabase/config";
import { DEMO_PROJECTS_STORAGE_KEY, DEMO_SESSION_STORAGE_KEY } from "@/lib/demo/config";
import { makeProject } from "./fixtures";

const TIME = "2026-12-30T10:00:00.000Z";

function emptyDocument(name = "Test assembly") {
  return studioDocumentOf(createEmptyStudioDesign("proj-studio", name, TIME));
}

function designWithParts(projectId = "proj-studio"): StudioDesign {
  let doc = emptyDocument("Saved assembly");
  const first = addComponentToDocument(doc, "arduino-uno-r3", {
    now: TIME,
    explicitId: "part-arduino",
  })!;
  doc = first.document;
  const second = addComponentToDocument(doc, "hc-sr04", {
    now: TIME,
    explicitId: "part-sensor",
  })!;
  doc = second.document;
  doc = updateInstanceInDocument(doc, "part-sensor", {
    position: { x: 12.5, y: 6, z: -3 },
    rotation: { x: 15, y: -30, z: 90 },
  })!;
  return {
    id: "design-studio-1",
    projectId,
    name: doc.name,
    version: 1,
    createdAt: TIME,
    updatedAt: TIME,
    components: doc.components,
  };
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function clearCookies() {
  for (const part of document.cookie.split(";")) {
    const name = part.split("=")[0]?.trim();
    if (name) document.cookie = `${name}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/`;
  }
}

beforeEach(() => {
  window.localStorage.clear();
  clearCookies();
  vi.unstubAllEnvs();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  clearCookies();
});

describe("Studio catalog library", () => {
  it("maps every existing catalog component into a library category", () => {
    const covered = new Set(STUDIO_LIBRARY_CATEGORIES.flatMap((group) => group.categoryIds));
    for (const component of CATALOG_COMPONENTS) {
      expect(covered.has(component.category), component.id).toBe(true);
    }
    const sensors = filterStudioComponents({ categoryId: "sensors" });
    expect(sensors.length).toBeGreaterThan(0);
    expect(sensors.every((component) => component.category.includes("sensor") || component.category === "encoder")).toBe(
      true,
    );
    expect(filterStudioComponents({ query: "HC-SR04" }).some((item) => item.id === "hc-sr04")).toBe(true);
    expect(filterStudioComponents({ query: "no-such-component-xyz" })).toHaveLength(0);
  });

  it("formats known mass and cost without turning missing catalog values into zero", () => {
    const arduino = getStudioCatalogComponent("arduino-uno-r3")!;
    expect(componentMassG(arduino)).toBe(25);
    expect(componentMassLabel(arduino)).toBe("25 g");
    expect(componentCostUsd(arduino)).toBeNull();
    expect(componentPriceLabel(arduino)).toBe("Unavailable");

    const jumperWires = getStudioCatalogComponent("generic-jumper-wires")!;
    expect(componentMassG(jumperWires)).toBeNull();
    expect(componentMassLabel(jumperWires)).not.toBe("0 g");
    expect(componentCostUsd(jumperWires)).toBeNull();

    const supply = getStudioCatalogComponent("adafruit-5v-2a-power-supply")!;
    const cost = componentCostUsd(supply);
    expect(cost).not.toBeNull();
    expect(componentPriceLabel(supply)).toBe(formatStudioCost(cost!));

    expect(formatStudioMass(245)).toBe("245 g");
    expect(formatStudioMass(1250)).toBe("1.25 kg");
    expect(formatStudioCost(18.5)).toBe("$18.50");
  });
});

describe("Studio placeholder geometry", () => {
  it("maps catalog categories to reusable primitive model kinds", () => {
    expect(geometryKindForCategory("dc-motor")).toBe("motor");
    expect(geometryKindForCategory("battery")).toBe("battery");
    expect(geometryKindForCategory("wheel")).toBe("wheel");
    expect(geometryKindForCategory("structural-material")).toBe("beam");
    expect(geometryKindForCategory("sensor")).toBe("sensor");
    expect(geometryKindForCategory("development-board")).toBe("board");
    expect(geometryKindForCategory("fastener")).toBe("fastener");
    expect(geometryKindForCategory("unknown-category")).toBe("generic");
    expect(geometryKindForCategory(null)).toBe("generic");
  });

  it("uses catalog dimensions when listed and labels placeholder scale when missing", () => {
    const arduino = describeStudioGeometry(getStudioCatalogComponent("arduino-uno-r3"));
    expect(arduino.kind).toBe("board");
    expect(arduino.dimensionsSource).toBe("partial");
    expect(arduino.dimensionsLabel).toContain("68.6");
    expect(arduino.dimensionsLabel).toContain("53.4");
    expect(arduino.dimensionsLabel).toContain("unknown");
    expect(arduino.geometrySource).toBe("placeholder");
    expect(arduino.modelReference).toBe("primitive:board");
    expect(geometryStatusNote(arduino)).toMatch(/not manufacturer-accurate/i);

    const sensor = describeStudioGeometry(getStudioCatalogComponent("hc-sr04"));
    expect(sensor.kind).toBe("sensor");
    expect(sensor.dimensionsSource).toBe("catalog");
    expect(sensor.boxCm.x).toBeCloseTo(4.5);
    expect(sensor.boxCm.y).toBeCloseTo(1.5);
    expect(sensor.boxCm.z).toBeCloseTo(2);

    const generic = describeStudioGeometry(getStudioCatalogComponent("generic-jumper-wires"));
    expect(generic.dimensionsSource).toBe("placeholder");
    expect(generic.dimensionsLabel).toMatch(/^Unknown — placeholder scale approx\./);
    expect(geometryStatusNote(generic)).toMatch(/placeholder scale/i);
    expect(generic.boxCm.x).toBeGreaterThan(0);
    expect(generic.boxCm.y).toBeGreaterThan(0);
    expect(generic.boxCm.z).toBeGreaterThan(0);

    const motor = describeStudioGeometry(getStudioCatalogComponent("pololu-3704-20d-100-1"));
    expect(motor.kind).toBe("motor");
    expect(motor.boxCm.x).toBeGreaterThan(motor.boxCm.y);
    expect(motor.dimensionsLabel).toMatch(/Ø .* mm/);

    const missing = describeStudioGeometry(null);
    expect(missing.kind).toBe("generic");
    expect(missing.dimensionsSource).toBe("placeholder");
    expect(missing.dimensionsLabel).toContain("Unknown");
  });
});

describe("Studio design operations and history", () => {
  it("creates serializable designs with unique ids and project association", () => {
    const design = createEmptyStudioDesign("proj-a", "Assembly A", TIME);
    expect(design.projectId).toBe("proj-a");
    expect(design.name).toBe("Assembly A — 3D assembly");
    expect(design.version).toBe(1);
    expect(design.createdAt).toBe(TIME);
    expect(design.updatedAt).toBe(TIME);
    expect(design.components).toEqual([]);
    expect(createEmptyStudioDesign("proj-a", "Assembly A").id).not.toBe(design.id);
    expect(JSON.parse(JSON.stringify(design))).toEqual(design);
  });

  it("places added components near the center with non-overlapping offsets", () => {
    let doc = emptyDocument();
    const first = addComponentToDocument(doc, "arduino-uno-r3", {
      now: TIME,
      explicitId: "part-one",
    })!;
    expect(first.instanceId).toBe("part-one");
    expect(first.document.components[0].position).toEqual({ x: 0, y: 0.125, z: 0 });
    expect(first.document.components[0].modelReference).toBe("primitive:board");
    doc = first.document;
    const second = addComponentToDocument(doc, "hc-sr04", {
      now: TIME,
      explicitId: "part-two",
    })!;
    expect(second.document.components[1].position.x).toBe(8);
    expect(second.document.components[1].position).not.toEqual(
      second.document.components[0].position,
    );
    expect(addComponentToDocument(doc, "does-not-exist")).toBeNull();
    const autoIds = new Set<string>();
    let autoDoc = emptyDocument();
    for (let index = 0; index < 12; index += 1) {
      const added = addComponentToDocument(autoDoc, "arduino-uno-r3")!;
      autoIds.add(added.instanceId);
      autoDoc = added.document;
    }
    expect(autoIds.size).toBe(12);
  });

  it("updates, duplicates, deletes, and renames without mutating prior documents", () => {
    const original = designWithParts();
    const doc = studioDocumentOf(original);
    const sensor = doc.components[1];
    expect(sensor.position).toEqual({ x: 12.5, y: 6, z: -3 });
    expect(sensor.rotation).toEqual({ x: 15, y: -30, z: 90 });

    const updated = updateInstanceInDocument(doc, sensor.id, {
      position: { x: 2, y: 3, z: 4 },
    })!;
    expect(updated.components[1].position).toEqual({ x: 2, y: 3, z: 4 });
    expect(updated.components[1].rotation).toEqual({ x: 15, y: -30, z: 90 });
    expect(doc.components[1].position.x).toBe(12.5);
    expect(updateInstanceInDocument(doc, sensor.id, { position: { x: NaN, y: 0, z: 0 } })).toBeNull();
    expect(updateInstanceInDocument(doc, "missing", { position: { x: 1, y: 1, z: 1 } })).toBeNull();

    const duplicated = duplicateComponentInDocument(doc, sensor.id, { explicitId: "copy-1" })!;
    expect(duplicated.instanceId).toBe("copy-1");
    expect(duplicated.document.components).toHaveLength(3);
    expect(duplicated.document.components[2]).toMatchObject({
      id: "copy-1",
      catalogComponentId: "hc-sr04",
      position: { x: 14.5, y: 6, z: -1 },
      rotation: { x: 15, y: -30, z: 90 },
      scale: 1,
    });

    const deleted = deleteComponentFromDocument(duplicated.document, "copy-1")!;
    expect(deleted.components.map((item) => item.id)).toEqual(["part-arduino", "part-sensor"]);
    expect(deleteComponentFromDocument(deleted, "missing")).toBeNull();
    expect(renameDocument(doc, "x".repeat(200)).name).toHaveLength(120);
  });

  it("safely loads valid designs and rejects corrupt or cross-project records", () => {
    const valid = designWithParts("proj-load");
    const loaded = normalizeStudioDesign(JSON.parse(JSON.stringify(valid)), "proj-load");
    expect(loaded).toEqual(valid);
    expect(normalizeStudioDesign(valid, "other-project")).toBeNull();
    expect(normalizeStudioDesign(null, "proj-load")).toBeNull();
    expect(normalizeStudioDesign({ id: "x", projectId: "proj-load", components: "bad" }, "proj-load")).toMatchObject({
      id: "x",
      name: "Untitled assembly",
      version: 1,
      components: [],
    });

    const messy = normalizeStudioDesign(
      {
        id: "design-messy",
        projectId: "proj-load",
        name: "",
        version: -4,
        createdAt: "not-a-date",
        components: [
          null,
          { id: "", catalogComponentId: "arduino-uno-r3" },
          {
            id: "part-ok",
            catalogComponentId: "arduino-uno-r3",
            position: { x: 3, y: "bad", z: 4 },
            rotation: { x: 0, y: 90, z: Infinity },
            scale: -2,
            modelReference: 5,
            configuration: { threshold: 30, enabled: true, nested: { nope: true }, bad: NaN },
          },
        ],
      },
      "proj-load",
    );
    expect(messy).not.toBeNull();
    expect(messy!.name).toBe("Untitled assembly");
    expect(messy!.version).toBe(1);
    expect(messy!.components).toHaveLength(1);
    expect(messy!.components[0]).toMatchObject({
      id: "part-ok",
      position: { x: 3, y: 0, z: 4 },
      rotation: { x: 0, y: 90, z: 0 },
      scale: 1,
      modelReference: null,
      configuration: { threshold: 30, enabled: true },
    });
  });

  it("summarizes known mass and cost while keeping missing values incomplete", () => {
    let doc = emptyDocument("Summary");
    let added = addComponentToDocument(doc, "arduino-uno-r3", { explicitId: "a" })!;
    doc = added.document;
    let summary = summarizeStudioDesign(doc);
    expect(summary.componentCount).toBe(1);
    expect(summary.knownMassG).toBe(25);
    expect(summary.unknownMassCount).toBe(0);
    expect(summary.knownCostUsd).toBe(0);
    expect(summary.unknownCostCount).toBe(1);
    expect(summary.boundingBoxCm).not.toBeNull();
    expect(summary.boundingBoxCm!.x).toBeCloseTo(6.86);
    expect(summary.boundingBoxCm!.z).toBeCloseTo(5.34);
    expect(summary.hasPlaceholderGeometry).toBe(true);

    added = addComponentToDocument(doc, "generic-jumper-wires", { explicitId: "b" })!;
    doc = added.document;
    added = addComponentToDocument(doc, "adafruit-5v-2a-power-supply", { explicitId: "c" })!;
    doc = added.document;
    summary = summarizeStudioDesign(doc);
    expect(summary.componentCount).toBe(3);
    expect(summary.knownMassG).toBe(25);
    expect(summary.unknownMassCount).toBe(2);
    expect(summary.knownCostUsd).toBe(componentCostUsd(getStudioCatalogComponent("adafruit-5v-2a-power-supply")));
    expect(summary.unknownCostCount).toBe(2);
    expect(summary.knownCostUsd).toBeGreaterThan(0);

    // Rotation changes approximate bounding box dimensions without mutating the catalog.
    const single = addComponentToDocument(emptyDocument(), "arduino-uno-r3", {
      explicitId: "board",
    })!.document;
    const rotated = updateInstanceInDocument(single, "board", {
      rotation: { x: 0, y: 0, z: 90 },
    })!;
    const rotatedSummary = summarizeStudioDesign(rotated);
    expect(rotatedSummary.boundingBoxCm!.x).toBeCloseTo(0.25);
    expect(rotatedSummary.boundingBoxCm!.y).toBeCloseTo(6.86);
    expect(summarizeStudioDesign(emptyDocument()).boundingBoxCm).toBeNull();
    expect(summarizeStudioDesign(emptyDocument()).componentCount).toBe(0);
  });

  it("snaps movement consistently and converts radians to persisted degrees", () => {
    expect(snapValue(2.74, 1)).toBe(3);
    expect(snapValue(-1.2, 2)).toBe(-2);
    expect(snapValue(1.26, 0.5)).toBe(1.5);
    expect(snapValue(3.3, 0)).toBe(3.3);
    expect(snapPosition({ x: 2.74, y: 0.34, z: -2.6 }, 1)).toEqual({ x: 3, y: 0, z: -3 });
    expect(snapPosition({ x: 2.74, y: 0.34, z: -2.6 }, 2)).toEqual({ x: 2, y: 0, z: -2 });
    expect(radiansToDegrees({ x: 0, y: Math.PI / 2, z: -Math.PI })).toEqual({
      x: 0,
      y: 90,
      z: -180,
    });
  });

  it("maintains undo/redo history for additions, moves, duplicates, and deletions", () => {
    const startDoc = emptyDocument("History");
    let history = createStudioHistory(startDoc);
    const added = addComponentToDocument(history.present, "arduino-uno-r3", {
      explicitId: "a",
    })!;
    history = commitStudioDocument(history, added.document);
    expect(history.past).toHaveLength(1);

    // Live drag updates do not create a history step until the gesture ends.
    const dragStart = history.present;
    history = replaceStudioDocument(
      history,
      updateInstanceInDocument(history.present, "a", {
        position: { x: 5, y: 0.13, z: 0 },
      })!,
    );
    expect(history.past).toHaveLength(1);
    history = commitStudioSnapshot(history, dragStart);
    expect(history.past).toHaveLength(2);
    expect(history.present.components[0].position.x).toBe(5);

    const duplicated = duplicateComponentInDocument(history.present, "a", { explicitId: "b" })!;
    history = commitStudioDocument(history, duplicated.document);
    const deleted = deleteComponentFromDocument(history.present, "b")!;
    history = commitStudioDocument(history, deleted);
    expect(history.present.components).toHaveLength(1);

    history = undoStudioHistory(history);
    expect(history.present.components.map((item) => item.id)).toEqual(["a", "b"]);
    history = redoStudioHistory(history);
    expect(history.present.components.map((item) => item.id)).toEqual(["a"]);
    history = undoStudioHistory(history);
    history = undoStudioHistory(history);
    expect(history.present.components[0].position.x).toBe(5);
    history = undoStudioHistory(history);
    expect(history.present.components[0].position.x).toBe(0);
    expect(history.past).toHaveLength(1);
    const initial = undoStudioHistory(history);
    expect(initial.present.components).toHaveLength(0);
    expect(undoStudioHistory(initial)).toBe(initial);

    const branch = commitStudioDocument(history, renameDocument(history.present, "New name"));
    expect(branch.future).toHaveLength(0);
    expect(redoStudioHistory(branch)).toBe(branch);

    let capped = createStudioHistory(emptyDocument("Cap"));
    for (let index = 0; index < STUDIO_HISTORY_LIMIT + 10; index += 1) {
      capped = commitStudioDocument(capped, renameDocument(capped.present, `Name ${index}`));
    }
    expect(capped.past).toHaveLength(STUDIO_HISTORY_LIMIT);
    expect(capped.present.name).toBe(`Name ${STUDIO_HISTORY_LIMIT + 9}`);
  });

  it("serializes only plain design data", () => {
    const design = designWithParts();
    const doc = studioDocumentOf(design);
    const serialized = serializeStudioDocument(doc);
    expect(JSON.parse(serialized)).toEqual({
      name: design.name,
      components: design.components,
    });
    expect(serialized).not.toContain("THREE");
    expect(serialized).not.toContain("undefined");
  });
});

describe("Studio access rules", () => {
  it("offers Studio only for assembly-related tasks", () => {
    expect(
      taskOffersStudio({ id: "design-studio", label: "Design your physical assembly", tool: "studio" }),
    ).toBe(true);
    expect(
      taskOffersStudio({ id: "custom", label: "Mount the sensor bracket", tool: "components" }),
    ).toBe(true);
    expect(
      taskOffersStudio(
        { id: "build-task-1", label: "Build the circuit", tool: "build-workspace" },
        { title: "Mount the sensor on the chassis", purpose: "Assemble the frame", description: "" },
      ),
    ).toBe(true);
    expect(
      taskOffersStudio(
        { id: "build-task-2", label: "Measure baseline readings", tool: "build-workspace" },
        { title: "Measure distance output", purpose: "Record sensor readings", description: "Log values." },
      ),
    ).toBe(false);
    expect(
      taskOffersStudio({ id: "compat", label: "Run compatibility checks", tool: "compatibility" }),
    ).toBe(false);
  });
});

describe("Studio roadmap integration", () => {
  it("tracks a saved Studio assembly in the optional Design task without altering required progress", () => {
    const project = makeProject();
    const before = buildProjectRoadmap(project);
    const designBefore = before.stages.find((stage) => stage.id === "design")!;
    const stepBefore = designBefore.steps.find((step) => step.id === "design-studio")!;
    expect(stepBefore.label).toBe("Design your physical assembly");
    expect(stepBefore.required).toBe(false);
    expect(stepBefore.done).toBe(false);
    expect(stepBefore.tool).toBe("studio");

    const after = buildProjectRoadmap({ ...project, studioDesign: designWithParts(project.id) });
    const designAfter = after.stages.find((stage) => stage.id === "design")!;
    const stepAfter = designAfter.steps.find((step) => step.id === "design-studio")!;
    expect(stepAfter.done).toBe(true);
    expect(stepAfter.criteriaMet).toBe(true);
    expect(designAfter.status).toBe(designBefore.status);
    expect(designAfter.requiredTasksComplete).toBe(designBefore.requiredTasksComplete);
    expect(designAfter.nextStepId).toBe(designBefore.nextStepId);
    expect(after.overallProgressPercent).toBe(before.overallProgressPercent);
  });
});

describe("Studio persistence through the existing project repository", () => {
  it("preserves Studio designs through validated cloud project saves", () => {
    const design = designWithParts("proj-record");
    const project = { ...makeProject({ id: "proj-record" }), studioDesign: design };
    const parsed = projectRecordSchema.parse(JSON.parse(JSON.stringify(project))) as unknown as EngineeringProject;
    expect(parsed.studioDesign).toEqual(design);
  });

  it("saves guest designs in the existing localStorage project repository", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "");
    const design = designWithParts("proj-guest-studio");
    const project: EngineeringProject = {
      ...makeProject({ id: "proj-guest-studio" }),
      studioDesign: design,
    };
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    const saved = await getProjectRepository().save(project);
    expect(saved.studioDesign).toEqual(design);
    expect(fetchMock).not.toHaveBeenCalled();
    const raw = window.localStorage.getItem(PROJECTS_STORAGE_KEY);
    expect(raw).toContain("design-studio-1");
    const reloaded = await new LocalStorageProjectRepository().get("proj-guest-studio");
    expect(reloaded?.studioDesign).toEqual(design);
    expect(reloaded?.studioDesign?.components[1].position).toEqual({ x: 12.5, y: 6, z: -3 });
  });

  it("saves registered designs through the Supabase-backed repository and preserves ownership payload", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://testproject.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "sb_publishable_test_key");
    const authCookie = getSupabaseAuthStorageKey();
    expect(authCookie).toBe("sb-testproject-auth-token");
    document.cookie = `${authCookie}=value; path=/`;
    const design = designWithParts("proj-cloud-studio");
    const project: EngineeringProject = {
      ...makeProject({ id: "proj-cloud-studio" }),
      studioDesign: design,
    };
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url === "/api/projects/proj-cloud-studio" && init?.method === "PUT") {
        const body = JSON.parse(String(init.body));
        return jsonResponse({ project: body.project });
      }
      return jsonResponse({ error: { code: "NOT_FOUND", message: "missing" } }, 404);
    });
    vi.stubGlobal("fetch", fetchMock);

    const saved = await getProjectRepository().save(project, {
      expectedUpdatedAt: project.updatedAt,
    });
    expect(saved.studioDesign).toEqual(design);
    const putCall = fetchMock.mock.calls.find(([, init]) => init?.method === "PUT");
    expect(putCall).toBeTruthy();
    const body = JSON.parse(String(putCall?.[1]?.body));
    expect(body.project.id).toBe("proj-cloud-studio");
    expect(body.project.studioDesign).toEqual(design);
    expect(body.expectedUpdatedAt).toBe(project.updatedAt);
    expect(putCall?.[1]?.credentials).toBe("same-origin");
    expect(body.project).not.toHaveProperty("user_id");
    expect(body.project).not.toHaveProperty("ownerId");
  });

  it("keeps demo designs isolated from guest and registered storage", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://testproject.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "sb_publishable_test_key");
    document.cookie = `${getSupabaseAuthStorageKey()}=value; path=/`;
    const guestProject: EngineeringProject = {
      ...makeProject({ id: "proj-guest-only" }),
      studioDesign: designWithParts("proj-guest-only"),
    };
    await new LocalStorageProjectRepository().save(guestProject);

    window.localStorage.setItem(DEMO_SESSION_STORAGE_KEY, "active");
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const demoDesign = designWithParts("demo-studio-project");
    const demoProject: EngineeringProject = {
      ...makeProject({ id: "demo-studio-project" }),
      title: "Demo Studio project",
      studioDesign: demoDesign,
    };
    await getProjectRepository().save(demoProject);

    const demoRaw = window.localStorage.getItem(DEMO_PROJECTS_STORAGE_KEY);
    const guestRaw = window.localStorage.getItem(PROJECTS_STORAGE_KEY);
    expect(demoRaw).toContain("demo-studio-project");
    expect(demoRaw).toContain("design-studio-1");
    expect(guestRaw).toContain("proj-guest-only");
    expect(guestRaw).not.toContain("demo-studio-project");
    expect(fetchMock).not.toHaveBeenCalled();
    const loadedDemo = await getProjectRepository().get("demo-studio-project");
    expect(loadedDemo?.studioDesign).toEqual(demoDesign);
    expect(await new LocalStorageProjectRepository().get("demo-studio-project")).toBeNull();
    expect(await new LocalStorageProjectRepository().get("proj-guest-only")).not.toBeNull();
  });
});
