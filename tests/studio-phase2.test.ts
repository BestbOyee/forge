import { describe, expect, it } from "vitest";
import type { StudioConnectionType } from "@/types/studio";
import {
  addComponentToDocument,
  createEmptyStudioDesign,
  deleteComponentFromDocument,
  normalizeStudioDesign,
  studioDocumentOf,
  updateInstanceInDocument,
  updateInstanceConfigurationInDocument,
  type StudioDocument,
} from "@/lib/studio/design";
import {
  addConnectionToDocument,
  findConnectionPoint,
  findConnectionSnapCandidate,
  getConnectionPointsForInstance,
  getConnectionPointWorldPose,
  removeConnectionFromDocument,
  snapPoseForConnectionPoints,
  validateStudioConnection,
  validateStoredConnection,
} from "@/lib/studio/connections";
import {
  computeAssemblyDimensions,
  validateStudioSpatial,
} from "@/lib/studio/spatial";
import { evaluateStudioCompatibility } from "@/lib/studio/compatibility";
import { analyzeStudioDesign, sortStudioIssues } from "@/lib/studio/analysis";
import {
  LocalStorageProjectRepository,
  PROJECTS_STORAGE_KEY,
} from "@/lib/storage/project-repository";
import type { EngineeringProject } from "@/types/project";
import { makeProject } from "./fixtures";

const NOW = "2026-12-30T12:00:00.000Z";

function emptyDoc(name = "Phase 2 assembly"): StudioDocument {
  return studioDocumentOf(createEmptyStudioDesign("proj-phase2", name, NOW));
}

function addPart(
  doc: StudioDocument,
  catalogComponentId: string,
  id: string,
  position?: { x: number; y: number; z: number },
  rotation?: { x: number; y: number; z: number },
): StudioDocument {
  const added = addComponentToDocument(doc, catalogComponentId, {
    explicitId: id,
    now: NOW,
  });
  if (!added) throw new Error(`Missing fixture catalog component ${catalogComponentId}`);
  let next = added.document;
  if (position || rotation) {
    next = updateInstanceInDocument(next, id, {
      ...(position ? { position } : {}),
      ...(rotation ? { rotation } : {}),
    })!;
  }
  return next;
}

function point(doc: StudioDocument, instanceId: string, pointId: string) {
  const instance = doc.components.find((item) => item.id === instanceId)!;
  const found = findConnectionPoint(instance, pointId);
  if (!found) throw new Error(`Missing point ${pointId} on ${instanceId}`);
  return { instance, point: found };
}

function connect(
  doc: StudioDocument,
  sourceInstanceId: string,
  sourcePointId: string,
  targetInstanceId: string,
  targetPointId: string,
) {
  return addConnectionToDocument(doc, {
    sourceInstanceId,
    sourcePointId,
    targetInstanceId,
    targetPointId,
    now: NOW,
    explicitId: `conn-${sourceInstanceId}-${targetInstanceId}`,
  });
}

function validationBetween(
  doc: StudioDocument,
  sourceInstanceId: string,
  sourcePointId: string,
  targetInstanceId: string,
  targetPointId: string,
) {
  const source = point(doc, sourceInstanceId, sourcePointId);
  const target = point(doc, targetInstanceId, targetPointId);
  return validateStudioConnection({
    sourceInstance: source.instance,
    targetInstance: target.instance,
    sourcePoint: source.point,
    targetPoint: target.point,
    existingConnections: doc.connections,
  });
}

describe("Studio Phase 2 connection engine", () => {
  it("derives relevant connection points for each component category", () => {
    const doc = addPart(
      addPart(
        addPart(
          addPart(emptyDoc(), "pololu-3704-20d-100-1", "motor"),
          "pololu-3690-multi-hub-wheel",
          "wheel",
        ),
        "lipo-3v7-2000mah",
        "battery",
      ),
      "hc-sr04",
      "sensor",
    );
    const typesFor = (id: string): StudioConnectionType[] =>
      getConnectionPointsForInstance(doc.components.find((item) => item.id === id)!).map(
        (item) => item.type,
      );
    expect(typesFor("motor")).toEqual(["shaft-coupling", "mechanical-mount"]);
    expect(typesFor("wheel")).toEqual(["shaft-coupling"]);
    expect(typesFor("battery")).toEqual(["electrical-power", "mechanical-mount"]);
    expect(typesFor("sensor")).toEqual([
      "electrical-signal",
      "electrical-power",
      "mechanical-mount",
    ]);

    const motorPoint = point(doc, "motor", "motor:shaft").point;
    expect(motorPoint.parentInstanceId).toBe("motor");
    expect(motorPoint.localDirection).toEqual({ x: 1, y: 0, z: 0 });
    expect(motorPoint.dimensions?.shaftDiameterMm).toBe(4);
    expect(motorPoint.dimensions?.shaftType).toBe("D-shaft");
    expect(motorPoint.dimensions?.dimensionsKnown).toBe(false);
  });

  it("marks a matching motor shaft and wheel hub as compatible", () => {
    const doc = addPart(
      addPart(emptyDoc(), "pololu-3704-20d-100-1", "motor"),
      "pololu-3690-multi-hub-wheel",
      "wheel",
    );
    const validation = validationBetween(doc, "motor", "motor:shaft", "wheel", "wheel:hub");
    expect(validation.status).toBe("compatible");
    expect(validation.typeCompatible).toBe(true);
    expect(validation.evidence.some((item) => item.value.includes("4 mm"))).toBe(true);
    expect(validation.explanation).toMatch(/4 mm D-shaft/);
  });

  it("rejects incompatible connection types and incompatible power voltages", () => {
    const doc = addPart(
      addPart(
        addPart(emptyDoc(), "lipo-3v7-2000mah", "battery"),
        "arduino-uno-r3",
        "board",
      ),
      "hc-sr04",
      "sensor",
    );
    const typeMismatch = validationBetween(doc, "battery", "battery:mount", "board", "board:signal-a");
    expect(typeMismatch.status).toBe("incompatible");
    expect(typeMismatch.typeCompatible).toBe(false);
    expect(typeMismatch.explanation).toMatch(/cannot mate directly/i);

    const voltageMismatch = validationBetween(
      doc,
      "battery",
      "battery:power",
      "board",
      "board:power",
    );
    expect(voltageMismatch.status).toBe("incompatible");
    expect(voltageMismatch.explanation).toMatch(/3\.7–4\.2 V|does not meet/i);
    expect(voltageMismatch.suggestedAction).toMatch(/power source|regulator/i);

    const bothOutputs = addPart(doc, "adafruit-5v-2a-power-supply", "supply");
    expect(
      validationBetween(bothOutputs, "battery", "battery:power", "supply", "supply:power").status,
    ).toBe("incompatible");
  });

  it("reports missing connection data as unknown and lists exactly what is missing", () => {
    const doc = addPart(
      addPart(
        addPart(emptyDoc(), "lipo-3v7-2000mah", "battery"),
        "raspberry-pi-pico",
        "pico",
      ),
      "generic-aluminum-extrusion",
      "beam",
    );
    const power = validationBetween(doc, "battery", "battery:power", "pico", "pico:power");
    expect(power.status).toBe("unknown");
    expect(power.missingInformation.join(" ")).toMatch(/Current draw for Raspberry Pi Pico/i);

    const mount = validationBetween(doc, "pico", "pico:mount", "beam", "beam:top-mount");
    expect(mount.status).toBe("unknown");
    expect(mount.missingInformation.join(" ")).toMatch(/Mounting hole spacing/i);

    const structural = validationBetween(doc, "beam", "beam:left-joint", "beam", "beam:right-joint");
    // A component cannot connect to itself.
    expect(structural.status).toBe("incompatible");

    const doc2 = addPart(doc, "generic-aluminum-extrusion", "beam2");
    const structural2 = validationBetween(doc2, "beam", "beam:left-joint", "beam2", "beam2:right-joint");
    expect(structural2.status).toBe("unknown");
    expect(structural2.missingInformation[0]).toMatch(/Overall dimensions/i);
  });

  it("prevents duplicate connections and occupied connection points", () => {
    const doc = addPart(
      addPart(
        addPart(emptyDoc(), "pololu-3704-20d-100-1", "motor"),
        "pololu-3690-multi-hub-wheel",
        "wheel",
      ),
      "pololu-3690-multi-hub-wheel",
      "wheel2",
    );
    const first = connect(doc, "motor", "motor:shaft", "wheel", "wheel:hub");
    expect(first.ok).toBe(true);
    expect(first.validation?.status).toBe("compatible");
    const withConnection = first.document;

    const duplicate = validationBetween(
      withConnection,
      "motor",
      "motor:shaft",
      "wheel",
      "wheel:hub",
    );
    expect(duplicate.status).toBe("incompatible");
    expect(duplicate.title).toMatch(/already exists/i);

    const occupiedHub = validationBetween(
      withConnection,
      "wheel2",
      "wheel2:hub",
      "wheel",
      "wheel:hub",
    );
    expect(occupiedHub.status).toBe("incompatible");
    expect(occupiedHub.title).toMatch(/already occupied/i);

    // A different connection point on the same wheel is still available.
    const duplicateAttempt = connect(
      withConnection,
      "motor",
      "motor:shaft",
      "wheel",
      "wheel:hub",
    );
    expect(duplicateAttempt.ok).toBe(false);
    expect(duplicateAttempt.document).toBe(withConnection);
    expect(duplicateAttempt.validation?.status).toBe("incompatible");

    // Adding an uncertain connection is allowed for confirmation.
    const docWithMounts = addPart(
      addPart(emptyDoc(), "hc-sr04", "sensor"),
      "generic-aluminum-extrusion",
      "frame",
    );
    const uncertain = connect(
      docWithMounts,
      "sensor",
      "sensor:mount",
      "frame",
      "frame:top-mount",
    );
    expect(uncertain.ok).toBe(true);
    expect(uncertain.validation?.status).toBe("unknown");
  });

  it("validates electrical signals by protocol and logic voltage", () => {
    const doc = addPart(
      addPart(
        addPart(emptyDoc(), "hc-sr04", "sensor5"),
        "arduino-uno-r3",
        "uno",
      ),
      "bme280",
      "sensor33",
    );
    const ok = validationBetween(doc, "sensor5", "sensor5:signal", "uno", "uno:signal-a");
    expect(ok.status).toBe("compatible");
    expect(ok.explanation).toMatch(/Digital/);

    const badLogic = validationBetween(doc, "sensor33", "sensor33:signal", "uno", "uno:signal-a");
    expect(badLogic.status).toBe("incompatible");
    expect(badLogic.explanation).toMatch(/5 V logic.*maximum I\/O level/i);
  });

  it("checks mechanical shaft dimensions and reports mismatches", () => {
    const doc = addPart(
      addPart(emptyDoc(), "pololu-3704-20d-100-1", "motor"),
      "skf-608-2rsh",
      "bearing",
    );
    const mismatch = validationBetween(doc, "motor", "motor:shaft", "bearing", "bearing:left-bore");
    expect(mismatch.status).toBe("incompatible");
    expect(mismatch.explanation).toMatch(/4 mm shaft.*8 mm/i);
  });

  it("snaps a nearby compatible component with correct relative orientation", () => {
    const doc = addPart(
      addPart(
        addPart(emptyDoc(), "pololu-3704-20d-100-1", "motor", { x: 0, y: 0, z: 0 }),
        "pololu-3690-multi-hub-wheel",
        "wheel",
      ),
      "arduino-uno-r3",
      "board",
    );
    let positioned = updateInstanceInDocument(doc, "wheel", {
      position: { x: 7.5, y: 0, z: 0 },
      rotation: { x: 0, y: 35, z: 0 },
    })!;
    positioned = updateInstanceInDocument(positioned, "board", {
      position: { x: -40, y: 0, z: 0 },
    })!;
    const candidate = findConnectionSnapCandidate(positioned, "wheel", {
      position: { x: 7.5, y: 0, z: 0 },
      rotation: { x: 0, y: 35, z: 0 },
    });
    expect(candidate).not.toBeNull();
    expect(candidate!.fixedInstanceId).toBe("motor");
    expect(candidate!.fixedPointId).toBe("motor:shaft");
    expect(candidate!.movingPointId).toBe("wheel:hub");
    expect(candidate!.validation.status).toBe("compatible");
    expect(candidate!.snappedPose.position.x).toBeCloseTo(2.75, 2);
    expect(candidate!.snappedPose.position.y).toBeCloseTo(0, 2);
    expect(candidate!.snappedPose.position.z).toBeCloseTo(0, 2);
    expect(candidate!.snappedPose.rotation.y).toBeCloseTo(0, 1);

    const motor = positioned.components.find((item) => item.id === "motor")!;
    const wheel = positioned.components.find((item) => item.id === "wheel")!;
    const motorShaft = findConnectionPoint(motor, "motor:shaft")!;
    const wheelHub = findConnectionPoint(wheel, "wheel:hub")!;
    const snappedPose = snapPoseForConnectionPoints(wheel, wheelHub, motor, motorShaft);
    const snappedWheel = { ...wheel, position: snappedPose.position, rotation: snappedPose.rotation };
    const wheelWorld = getConnectionPointWorldPose(snappedWheel, wheelHub).position;
    const motorWorld = getConnectionPointWorldPose(motor, motorShaft).position;
    expect(wheelWorld.x).toBeCloseTo(motorWorld.x, 2);
    expect(wheelWorld.y).toBeCloseTo(motorWorld.y, 2);
    expect(wheelWorld.z).toBeCloseTo(motorWorld.z, 2);

    // An incompatible-only target is never offered as a snap.
    const far = updateInstanceInDocument(positioned, "board", {
      position: { x: 20, y: 0, z: 0 },
    })!;
    const noWheel = deleteComponentFromDocument(far, "motor")!;
    const nearBoard = updateInstanceInDocument(noWheel, "wheel", {
      position: { x: 22, y: 0, z: 0 },
      rotation: { x: 0, y: 0, z: 0 },
    })!;
    expect(
      findConnectionSnapCandidate(nearBoard, "wheel", {
        position: { x: 22, y: 0, z: 0 },
        rotation: { x: 0, y: 0, z: 0 },
      }),
    ).toBeNull();
  });

  it("allows removing a connection and removes connections with deleted components", () => {
    let doc = addPart(
      addPart(emptyDoc(), "pololu-3704-20d-100-1", "motor"),
      "pololu-3690-multi-hub-wheel",
      "wheel",
    );
    const added = connect(doc, "motor", "motor:shaft", "wheel", "wheel:hub");
    doc = added.document;
    expect(doc.connections).toHaveLength(1);
    expect(validateStoredConnection(doc, doc.connections[0]).status).toBe("compatible");

    const removed = removeConnectionFromDocument(doc, doc.connections[0].id)!;
    expect(removed.connections).toHaveLength(0);
    expect(removeConnectionFromDocument(removed, "missing")).toBeNull();

    const deleted = deleteComponentFromDocument(doc, "wheel")!;
    expect(deleted.connections).toHaveLength(0);
  });

  it("keeps connection points attached to the moved component and flags the misalignment", () => {
    let doc = addPart(
      addPart(emptyDoc(), "pololu-3704-20d-100-1", "motor", { x: 0, y: 0, z: 0 }),
      "pololu-3690-multi-hub-wheel",
      "wheel",
      { x: 7, y: 0, z: 0 },
    );
    const motor = doc.components.find((item) => item.id === "motor")!;
    const wheel = doc.components.find((item) => item.id === "wheel")!;
    const motorShaft = findConnectionPoint(motor, "motor:shaft")!;
    const wheelHub = findConnectionPoint(wheel, "wheel:hub")!;
    const snappedPose = snapPoseForConnectionPoints(wheel, wheelHub, motor, motorShaft);
    doc = updateInstanceInDocument(doc, "wheel", snappedPose)!;
    doc = connect(doc, "motor", "motor:shaft", "wheel", "wheel:hub").document;
    const aligned = analyzeStudioDesign(doc, { now: NOW });
    expect(aligned.connections[0]?.aligned).toBe(true);
    expect(aligned.issues.some((issue) => issue.ruleId === "spatial.connection-alignment")).toBe(
      false,
    );

    // Moving the connected wheel moves its point on the connection line.
    const snappedWheel = { ...wheel, ...snappedPose };
    const beforeWorld = getConnectionPointWorldPose(snappedWheel, wheelHub).position;
    const movedDoc = updateInstanceInDocument(doc, "wheel", {
      position: {
        x: snappedPose.position.x + 3,
        y: snappedPose.position.y,
        z: snappedPose.position.z,
      },
    })!;
    const movedWheel = movedDoc.components.find((item) => item.id === "wheel")!;
    const afterWorld = getConnectionPointWorldPose(movedWheel, wheelHub).position;
    expect(afterWorld.x - beforeWorld.x).toBeCloseTo(3, 2);
    const moved = analyzeStudioDesign(movedDoc, { now: NOW });
    const connection = moved.connections[0];
    expect(connection?.status).toBe("compatible");
    expect(connection?.aligned).toBe(false);
    expect(connection?.separationCm).toBeCloseTo(3, 1);
    const alignment = moved.issues.find((issue) => issue.ruleId === "spatial.connection-alignment");
    expect(alignment?.proposedAdjustment?.instanceId).toBe("wheel");
    expect(movedDoc.connections).toEqual(doc.connections);
  });
});

describe("Studio Phase 2 spatial validation", () => {
  it("does not report non-overlapping components", () => {
    let doc = addPart(emptyDoc(), "hc-sr04", "a", { x: 0, y: 0.75, z: 0 });
    doc = addPart(doc, "hc-sr04", "b", { x: 20, y: 0.75, z: 0 });
    expect(validateStudioSpatial(doc, { now: NOW }).issues).toHaveLength(0);
  });

  it("detects significant overlap and proposes a safe clearance adjustment for known dimensions", () => {
    let doc = addPart(emptyDoc(), "hc-sr04", "a", { x: 0, y: 0.75, z: 0 });
    doc = addPart(doc, "hc-sr04", "b", { x: 0.5, y: 0.75, z: 0 });
    const result = validateStudioSpatial(doc, { now: NOW });
    const collision = result.issues.find((issue) => issue.id.startsWith("spatial-overlap-"));
    expect(collision).toBeTruthy();
    expect(collision!.status).toBe("fail");
    expect(collision!.explanation).toMatch(/overlap/i);
    expect(collision!.affectedInstanceIds.sort()).toEqual(["a", "b"]);
    expect(collision!.approximateLocationCm).not.toBeNull();
    expect(collision!.proposedAdjustment).toBeTruthy();
    expect(collision!.proposedAdjustment!.instanceId).toBe("b");

    const adjusted = updateInstanceInDocument(doc, "b", {
      position: collision!.proposedAdjustment!.position!,
    })!;
    const after = validateStudioSpatial(adjusted, { now: NOW });
    expect(after.issues.some((issue) => issue.status === "fail")).toBe(false);
  });

  it("treats small contact between connected parts as expected and warns on deep connected overlap", () => {
    let doc = addPart(
      addPart(emptyDoc(), "pololu-3704-20d-100-1", "motor", { x: 0, y: 0, z: 0 }),
      "pololu-3690-multi-hub-wheel",
      "wheel",
      { x: 2.2, y: 0, z: 0 },
    );
    doc = connect(doc, "motor", "motor:shaft", "wheel", "wheel:hub").document;
    const touching = validateStudioSpatial(doc, { now: NOW });
    expect(
      touching.issues.some(
        (issue) =>
          issue.ruleId === "spatial.collision" ||
          issue.ruleId === "spatial.overlap-inspection" ||
          issue.ruleId === "spatial.connected-overlap",
      ),
    ).toBe(false);

    const deep = updateInstanceInDocument(doc, "wheel", {
      position: { x: 0, y: 0, z: 0 },
    })!;
    const deepResult = validateStudioSpatial(deep, { now: NOW });
    const warning = deepResult.issues.find((issue) => issue.ruleId === "spatial.connected-overlap");
    expect(warning).toBeTruthy();
    expect(warning!.status).toBe("warning");
    expect(warning!.explanation).toMatch(/connected/i);
  });

  it("uses rotation-aware assembly dimensions and keeps placeholder overlaps as warnings", () => {
    const doc = addPart(emptyDoc(), "arduino-uno-r3", "board", { x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 90 });
    const dims = computeAssemblyDimensions(doc.components)!;
    expect(dims.x).toBeCloseTo(0.25, 2);
    expect(dims.y).toBeCloseTo(6.86, 2);
    expect(dims.z).toBeCloseTo(5.34, 2);
    expect(validateStudioSpatial(doc, { now: NOW }).assemblyDimensionsCm).toEqual(dims);

    let placeholderDoc = addPart(emptyDoc(), "generic-acrylic-sheet", "sheet", { x: 0, y: 0, z: 0 });
    placeholderDoc = addPart(placeholderDoc, "generic-balsa-wood-sheet", "wood", { x: 0, y: 0, z: 0 });
    const result = validateStudioSpatial(placeholderDoc, { now: NOW });
    const overlap = result.issues.find((issue) => issue.id.startsWith("spatial-overlap-"));
    expect(overlap).toBeTruthy();
    expect(overlap!.status).toBe("warning");
    expect(overlap!.proposedAdjustment).toBeNull();
    expect(overlap!.explanation).toMatch(/placeholder|partial/i);
  });

  it("evaluates configured clearances and reports unknown clearance requirements", () => {
    let doc = addPart(emptyDoc(), "pololu-3690-multi-hub-wheel", "wheel", { x: 0, y: 0, z: 0 });
    doc = addPart(doc, "hc-sr04", "sensor", { x: 5, y: 0.75, z: 0 });
    const missingRequirement = validateStudioSpatial(doc, { now: NOW });
    const unknown = missingRequirement.issues.find((issue) => issue.ruleId === "spatial.clearance-data");
    expect(unknown).toBeTruthy();
    expect(unknown!.status).toBe("unknown");
    expect(unknown!.suggestedAction).toMatch(/check clearance by hand/i);

    const configured = updateInstanceConfigurationInDocument(doc, "wheel", "requiredClearanceCm", 5)!;
    const result = validateStudioSpatial(configured, { now: NOW });
    const violation = result.issues.find((issue) => issue.ruleId === "spatial.clearance");
    expect(violation).toBeTruthy();
    expect(violation!.status).toBe("fail");
    expect(violation!.explanation).toMatch(/5\.0 cm/);
    expect(violation!.proposedAdjustment).toBeTruthy();

    const cleared = updateInstanceInDocument(configured, "sensor", {
      position: { x: 20, y: 0.75, z: 0 },
    })!;
    expect(
      validateStudioSpatial(cleared, { now: NOW }).issues.some(
        (issue) => issue.ruleId === "spatial.clearance",
      ),
    ).toBe(false);
  });
});

describe("Studio Phase 2 compatibility integration", () => {
  it("uses the existing compatibility engine for compatible voltage and current", () => {
    let doc = addPart(emptyDoc(), "adafruit-5v-2a-power-supply", "supply");
    doc = addPart(doc, "hc-sr04", "sensor");
    const evaluation = evaluateStudioCompatibility(doc, { now: NOW });
    const supplyResult = evaluation.report.results.find(
      (result) => result.id === "el-supply-sensor",
    );
    // The sensor record is partially verified, so the existing engine keeps a condition instead of a plain pass.
    expect(supplyResult?.status).toBe("compatible-with-conditions");
    expect(evaluation.issues.some((issue) => issue.status === "fail")).toBe(false);
    const mapped = evaluation.issues.find((issue) => issue.id === "compat-el-supply-sensor");
    expect(mapped?.status).toBe("warning");
    expect([...mapped!.affectedInstanceIds].sort()).toEqual(["sensor", "supply"]);
    expect(mapped?.explanation).toMatch(/within the required|supplies a voltage/i);
  });

  it("reports an incompatible battery voltage as a failure with an actionable next step", () => {
    let doc = addPart(emptyDoc(), "lipo-3v7-2000mah", "battery");
    doc = addPart(doc, "arduino-uno-r3", "board");
    const evaluation = evaluateStudioCompatibility(doc, { now: NOW });
    const result = evaluation.report.results.find((item) => item.id === "el-supply-board");
    expect(result?.status).toBe("incompatible");
    const issue = evaluation.issues.find((item) => item.id === "compat-el-supply-board");
    expect(issue?.status).toBe("fail");
    expect(issue?.category).toBe("electrical");
    expect(issue?.explanation).toMatch(/does not supply a voltage/i);
    expect(issue?.suggestedAction).toBeTruthy();
  });

  it("reports missing specifications as unknown instead of passing", () => {
    let doc = addPart(emptyDoc(), "generic-jumper-wires", "wires");
    doc = addPart(doc, "esp32-devkitc-v4", "esp32");
    const evaluation = evaluateStudioCompatibility(doc, { now: NOW });
    expect(evaluation.missingSpecifications.length).toBeGreaterThan(0);
    const unknownSpec = evaluation.issues.find(
      (issue) => issue.ruleId === "compatibility.missing-specifications",
    );
    expect(unknownSpec).toBeTruthy();
    expect(unknownSpec!.status).toBe("unknown");
    expect(unknownSpec!.category).toBe("information");
    expect(unknownSpec!.explanation).toMatch(/never treated as compatible/i);
    expect(unknownSpec!.suggestedAction).toMatch(/datasheet|verified/i);
  });

  it("reports missing component roles and mechanical dimension mismatches", () => {
    let doc = addPart(emptyDoc(), "pololu-3704-20d-100-1", "motor");
    doc = addPart(doc, "pololu-3690-multi-hub-wheel", "wheel");
    const roles = evaluateStudioCompatibility(doc, { now: NOW });
    expect(roles.missingRelationships.some((item) => item.expectedRole === "Motor driver")).toBe(true);
    const roleIssue = roles.issues.find((issue) => issue.ruleId === "role.missing-relationship");
    expect(roleIssue?.status).toBe("warning");
    expect(roleIssue?.title).toMatch(/Missing motor driver/i);

    let mechDoc = addPart(emptyDoc(), "pololu-3704-20d-100-1", "motor");
    mechDoc = addPart(mechDoc, "skf-608-2rsh", "bearing");
    const mech = validationBetween(
      mechDoc,
      "motor",
      "motor:shaft",
      "bearing",
      "bearing:left-bore",
    );
    expect(mech.status).toBe("incompatible");
    expect(mech.explanation).toMatch(/4 mm.*8 mm/i);
  });
});

describe("Studio Phase 2 integrated analysis, snapping, and persistence", () => {
  it("assembles analysis results, orders issues by priority, and locates affected components", () => {
    let doc = addPart(emptyDoc(), "pololu-3704-20d-100-1", "motor", { x: 0, y: 0, z: 0 });
    doc = addPart(doc, "pololu-3690-multi-hub-wheel", "wheel", { x: 7, y: 0, z: 0 });
    doc = addPart(doc, "lipo-3v7-2000mah", "battery", { x: -12, y: 0, z: 0 });
    const connection = connect(doc, "motor", "motor:shaft", "wheel", "wheel:hub");
    expect(connection.ok).toBe(true);
    doc = connection.document;

    const analysis = analyzeStudioDesign(doc, { now: NOW });
    expect(analysis.evaluatedAt).toBe(NOW);
    expect(analysis.overview.componentCount).toBe(3);
    expect(analysis.overview.connections.total).toBe(1);
    expect(analysis.overview.connections.compatible).toBe(1);
    expect(analysis.overview.assemblyDimensionsCm).not.toBeNull();
    expect(analysis.overview.checkCounts.fail).toBeGreaterThan(0);
    expect(analysis.overview.checkCounts.warning).toBeGreaterThan(0);
    expect(analysis.overview.checkCounts.unknown).toBeGreaterThan(0);
    expect(analysis.overview.checkCounts.pass).toBeGreaterThan(0);
    expect(analysis.status).toBe("fail");
    expect(analysis.issues.some((issue) => issue.category === "connection")).toBe(true);
    expect(analysis.spatialIssues.length).toBeGreaterThan(0);
    expect(analysis.compatibilityIssues.length).toBeGreaterThan(0);
    expect(analysis.compatibilityReport.source).toBe("forge-deterministic-engine");

    const order = analysis.issues.map((issue) => issue.status);
    expect(order.indexOf("fail")).toBeLessThan(order.indexOf("warning"));
    expect(order.indexOf("warning")).toBeLessThan(order.indexOf("unknown"));
    expect(order.indexOf("unknown")).toBeLessThan(order.indexOf("pass"));

    // Connection points are far apart, so alignment has a deterministic correction.
    const alignment = analysis.issues.find(
      (issue) => issue.ruleId === "spatial.connection-alignment",
    );
    expect(alignment).toBeTruthy();
    expect(alignment!.status).toBe("warning");
    expect(alignment!.proposedAdjustment).toBeTruthy();
    expect(alignment!.approximateLocationCm).not.toBeNull();
    const realigned = updateInstanceInDocument(doc, alignment!.proposedAdjustment!.instanceId, {
      position: alignment!.proposedAdjustment!.position!,
      rotation: alignment!.proposedAdjustment!.rotation!,
    })!;
    const after = analyzeStudioDesign(realigned, { now: NOW });
    expect(
      after.issues.some((issue) => issue.ruleId === "spatial.connection-alignment"),
    ).toBe(false);
    expect(
      after.connections.find((item) => item.connectionId === connection.connection!.id)?.aligned,
    ).toBe(true);
  });

  it("reports invalid stored connections and unconnected components", () => {
    let doc = addPart(emptyDoc(), "pololu-3704-20d-100-1", "motor");
    doc = addPart(doc, "pololu-3690-multi-hub-wheel", "wheel");
    doc = addPart(doc, "hc-sr04", "sensor");
    doc = connect(doc, "motor", "motor:shaft", "wheel", "wheel:hub").document;
    const broken: StudioDocument = {
      ...doc,
      connections: [
        ...doc.connections,
        {
          id: "conn-broken",
          sourceInstanceId: "motor",
          sourcePointId: "motor:shaft",
          targetInstanceId: "missing-component",
          targetPointId: "missing:point",
          connectionType: "shaft-coupling",
        },
      ],
    };
    const analysis = analyzeStudioDesign(broken, { now: NOW });
    expect(analysis.overview.connections.invalid).toBe(1);
    expect(analysis.overview.connections.unconnectedComponents).toEqual(["sensor"]);
    const invalid = analysis.issues.find((issue) => issue.ruleId === "connection.invalid");
    expect(invalid?.status).toBe("fail");
    expect(invalid?.explanation).toMatch(/no longer in the design/i);
  });

  it("sorts issues deterministically", () => {
    const doc = addPart(emptyDoc(), "lipo-3v7-2000mah", "battery");
    const analysis = analyzeStudioDesign(doc, { now: NOW });
    const again = analyzeStudioDesign(doc, { now: NOW });
    expect(analysis.issues.map((issue) => issue.id)).toEqual(
      again.issues.map((issue) => issue.id),
    );
    expect(analysis.issues.map((issue) => issue.id)).toEqual(
      sortStudioIssues(analysis.issues).map((issue) => issue.id),
    );
  });

  it("saves and reloads connections and safe-loads corrupt connection data", async () => {
    let doc = addPart(emptyDoc(), "pololu-3704-20d-100-1", "motor");
    doc = addPart(doc, "pololu-3690-multi-hub-wheel", "wheel");
    const added = connect(doc, "motor", "motor:shaft", "wheel", "wheel:hub");
    const design = {
      id: "design-phase2",
      projectId: "proj-phase2-save",
      name: doc.name,
      version: 1,
      createdAt: NOW,
      updatedAt: NOW,
      components: added.document.components,
      connections: added.document.connections,
    };
    const normalized = normalizeStudioDesign(JSON.parse(JSON.stringify(design)), "proj-phase2-save");
    expect(normalized?.connections).toEqual(design.connections);
    expect(normalizeStudioDesign(design, "other-project")).toBeNull();

    const messy = normalizeStudioDesign(
      {
        id: "design-messy-2",
        projectId: "proj-phase2-save",
        name: "Messy",
        components: design.components,
        connections: [
          null,
          { id: "", sourceInstanceId: "motor" },
          {
            id: "conn-bad-points-but-shaped",
            sourceInstanceId: "motor",
            sourcePointId: "motor:shaft",
            targetInstanceId: "missing",
            targetPointId: "missing:hub",
            connectionType: "not-a-type",
          },
          {
            id: "conn-ok",
            sourceInstanceId: "motor",
            sourcePointId: "motor:shaft",
            targetInstanceId: "wheel",
            targetPointId: "wheel:hub",
            connectionType: "shaft-coupling",
          },
          {
            id: "conn-ok",
            sourceInstanceId: "motor",
            sourcePointId: "motor:shaft",
            targetInstanceId: "wheel",
            targetPointId: "wheel:hub",
            connectionType: "shaft-coupling",
          },
        ],
      },
      "proj-phase2-save",
    );
    expect(messy?.connections).toHaveLength(1);
    expect(messy?.connections?.[0].id).toBe("conn-ok");

    const project: EngineeringProject = {
      ...makeProject({ id: "proj-phase2-save" }),
      studioDesign: normalized!,
    };
    const repository = new LocalStorageProjectRepository();
    await repository.save(project);
    const raw = window.localStorage.getItem(PROJECTS_STORAGE_KEY)!;
    expect(raw).toContain("shaft-coupling");
    expect(raw).toContain("conn-motor-wheel");
    const loaded = await repository.get("proj-phase2-save");
    expect(loaded?.studioDesign?.connections).toEqual(design.connections);
  });

  it("updates configuration without mutating prior documents and triggers analysis recalculation", () => {
    const doc = addPart(
      addPart(emptyDoc(), "pololu-3690-multi-hub-wheel", "wheel", { x: 0, y: 0, z: 0 }),
      "hc-sr04",
      "sensor",
      { x: 5, y: 0.75, z: 0 },
    );
    const before = analyzeStudioDesign(doc, { now: NOW });
    expect(before.issues.some((issue) => issue.ruleId === "spatial.clearance-data")).toBe(true);
    const configured = updateInstanceConfigurationInDocument(doc, "wheel", "requiredClearanceCm", 5)!;
    expect(doc.components[0].configuration).toBeUndefined();
    expect(configured.components[0].configuration?.requiredClearanceCm).toBe(5);
    const after = analyzeStudioDesign(configured, { now: NOW });
    expect(after.issues.some((issue) => issue.ruleId === "spatial.clearance")).toBe(true);
    expect(after.issues.some((issue) => issue.ruleId === "spatial.clearance-data")).toBe(false);
    const cleared = updateInstanceConfigurationInDocument(configured, "wheel", "requiredClearanceCm", null)!;
    expect(cleared.components[0].configuration).toBeUndefined();
  });
});
