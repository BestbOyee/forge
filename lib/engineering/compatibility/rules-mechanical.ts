import type { CatalogComponent } from "@/types/catalog";
import type { CompatibilityStatus, RelevantSpecValue } from "@/types/compatibility";
import type { ResolvedComponent, VerificationOrUnknown } from "./context";
import {
  componentEvidence,
  finalizeResult,
  missingSpecRef,
  specRef,
  worstEvidence,
} from "./context";
import { specVerification } from "./rules-supply";
import type { EngineState } from "./state";
import { formatSpecNumber, specBounds } from "@/lib/catalog/format";

interface ShaftFitOutcome {
  status: CompatibilityStatus;
  summary: string;
  explanation: string;
  nextSteps: string[];
  specs: RelevantSpecValue[];
  evidence: VerificationOrUnknown;
}

function evaluateShaftToHub(
  shaftComponent: ResolvedComponent,
  hubComponent: ResolvedComponent,
  shaftMechanical: CatalogComponent["specs"]["mechanical"] | undefined,
  hubMechanical: CatalogComponent["specs"]["mechanical"] | undefined,
): ShaftFitOutcome {
  const shaftSpec = shaftMechanical?.shaftDiameterMm;
  const shaftType = shaftMechanical?.shaftType;
  const shaftDiameter = specBounds(shaftSpec).nominal;
  const supportedBores = hubMechanical?.supportedBoreMm ?? [];
  const boreSpec = hubMechanical?.boreDiameterMm;
  const boreDiameter = specBounds(boreSpec).nominal;
  const supportedTypes = hubMechanical?.supportedShaftTypes ?? [];

  const specs: RelevantSpecValue[] = [
    shaftSpec
      ? specRef(shaftComponent.project.name, "Shaft diameter", formatSpecNumber(shaftSpec), specVerification(shaftComponent, shaftSpec))
      : missingSpecRef(shaftComponent.project.name, "Shaft diameter"),
    shaftType
      ? specRef(shaftComponent.project.name, "Shaft type", shaftType, componentEvidence(shaftComponent))
      : missingSpecRef(shaftComponent.project.name, "Shaft type"),
    supportedBores.length > 0
      ? specRef(hubComponent.project.name, "Supported shaft diameters", supportedBores.map((value) => `${value} mm`).join(", "), componentEvidence(hubComponent))
      : boreSpec
        ? specRef(hubComponent.project.name, "Bore diameter", formatSpecNumber(boreSpec), specVerification(hubComponent, boreSpec))
        : missingSpecRef(hubComponent.project.name, "Bore diameter"),
    supportedTypes.length > 0
      ? specRef(hubComponent.project.name, "Supported shaft types", supportedTypes.join(", "), componentEvidence(hubComponent))
      : missingSpecRef(hubComponent.project.name, "Supported shaft types"),
  ];
  const evidence = worstEvidence(
    [
      componentEvidence(shaftComponent),
      componentEvidence(hubComponent),
      shaftSpec?.verification,
      boreSpec?.verification,
    ].filter(Boolean) as VerificationOrUnknown[],
  );

  const hasBoreInfo = supportedBores.length > 0 || boreDiameter != null;
  if (shaftDiameter == null || !hasBoreInfo) {
    return {
      status: "unknown",
      summary: `Shaft diameter or hub bore is not specified for ${shaftComponent.project.name} / ${hubComponent.project.name}.`,
      explanation:
        "FORGE does not claim two mechanical parts fit without dimensions. Missing shaft or bore data is reported as unknown, not compatible.",
      nextSteps: [
        "Find the shaft diameter/type and the hub bore/collet sizes in both datasheets.",
        "Measure the actual parts before assembly.",
      ],
      specs,
      evidence: "unknown",
    };
  }

  const boreOk =
    supportedBores.length > 0
      ? supportedBores.some((bore) => Math.abs(bore - shaftDiameter) <= 0.01)
      : boreDiameter != null && Math.abs(boreDiameter - shaftDiameter) <= 0.01;
  if (!boreOk) {
    const boreText =
      supportedBores.length > 0
        ? `${supportedBores.map((value) => `${value} mm`).join(" or ")}`
        : `${boreDiameter} mm`;
    return {
      status: "incompatible",
      summary: `${shaftComponent.project.name} has a ${shaftDiameter} mm shaft, which does not fit ${hubComponent.project.name}'s ${boreText} bore.`,
      explanation:
        "A hub or collet cannot grip a shaft of the wrong diameter securely. A loose fit slips under load; forcing it can damage the part.",
      nextSteps: [
        "Choose a wheel or hub with a collet/hub that matches the shaft diameter.",
        "Or use a shaft/adapter with the matching diameter and type.",
      ],
      specs,
      evidence,
    };
  }

  if (supportedTypes.length > 0) {
    if (!shaftType) {
      return {
        status: "unknown",
        summary: `The shaft diameter matches (${shaftDiameter} mm), but the shaft type (D-shaft or round) is not specified.`,
        explanation:
          "Hub collets often differ for D-shafts and round shafts. Without the shaft type, the fit cannot be confirmed.",
        nextSteps: ["Check whether the shaft is D-shaped or round and match the hub insert."],
        specs,
        evidence: "unknown",
      };
    }
    if (!supportedTypes.includes(shaftType)) {
      return {
        status: "incompatible",
        summary: `${shaftComponent.project.name}'s ${shaftType} shaft is not supported by ${hubComponent.project.name} (accepts ${supportedTypes.join(", ")}).`,
        explanation:
          "The hub's inserts or collet only grip the listed shaft types. Using the wrong type can slip or damage the hub.",
        nextSteps: [
          "Choose a wheel or hub that supports this shaft type, or use an adapter/coupling.",
        ],
        specs,
        evidence,
      };
    }
  }

  return {
    status: "compatible",
    summary: `${shaftComponent.project.name}'s ${shaftDiameter} mm${shaftType ? ` ${shaftType}` : ""} shaft matches ${hubComponent.project.name}'s supported hub.`,
    explanation:
      "The shaft diameter matches the hub's bore/collet size, and the shaft type is supported when the hub lists supported types.",
    nextSteps: ["Use the matching collet or set screw and check the hub is tight before running the motor."],
    specs,
    evidence,
  };
}

export function evaluateMechanicalRules(state: EngineState): void {
  const motors = state.resolved.filter(
    (component) => component.role === "motor" && component.catalog,
  );
  const wheels = state.resolved.filter(
    (component) => component.role === "wheel" && component.catalog,
  );
  const shafts = state.resolved.filter(
    (component) => component.catalog?.category === "shaft",
  );
  const bearings = state.resolved.filter(
    (component) => component.catalog?.category === "bearing",
  );
  const drivers = state.resolved.filter(
    (component) => component.role === "motor-driver" && component.catalog,
  );

  for (const driver of drivers) {
    if (motors.length === 0) {
      state.addMissingRelationship({
        componentId: driver.project.id,
        componentName: driver.project.name,
        expectedRole: "Motor",
        description: `${driver.project.name} needs a motor (or other load) connected to its outputs. No motor is selected in this project.`,
      });
    }
  }
  for (const wheel of wheels) {
    if (motors.length === 0) {
      state.addMissingRelationship({
        componentId: wheel.project.id,
        componentName: wheel.project.name,
        expectedRole: "Motor",
        description: `${wheel.project.name} needs a motor with a matching shaft to drive it. No motor is selected in this project.`,
      });
    }
  }
  for (const bearing of bearings) {
    if (shafts.length === 0) {
      state.addMissingRelationship({
        componentId: bearing.project.id,
        componentName: bearing.project.name,
        expectedRole: "Shaft",
        description: `${bearing.project.name} needs a shaft or axle with a matching diameter. No shaft is selected in this project.`,
      });
    }
  }

  /* --------------------------- Motor ↔ wheel fit --------------------------- */
  for (const motor of motors) {
    const motorMech = motor.catalog?.specs.mechanical;
    for (const wheel of wheels) {
      const wheelMech = wheel.catalog?.specs.mechanical;
      const outcome = evaluateShaftToHub(motor, wheel, motorMech, wheelMech);
      const result = finalizeResult({
        id: `mech-motor-wheel-${motor.project.id}-${wheel.project.id}`,
        dimension: "mechanical",
        ruleId: "mechanical.shaft-fit",
        title: `Shaft fit: ${motor.project.name} ↔ ${wheel.project.name}`,
        rawStatus: outcome.status,
        summary: outcome.summary,
        explanation: outcome.explanation,
        nextSteps: outcome.nextSteps,
        components: [motor, wheel],
        relevantSpecs: outcome.specs,
        evidenceStatus: outcome.evidence,
      });
      state.addResult(result);
      state.addConnection({
        fromComponentId: motor.project.id,
        toComponentId: wheel.project.id,
        relationship: "mounts-to",
        label: "shaft fits hub",
        explanation: `${wheel.project.name} mounts on ${motor.project.name}'s output shaft.`,
        status: result.status,
        relatedResultIds: [result.id],
      });
    }
  }

  /* --------------------------- Shaft ↔ bearing fit ------------------------- */
  for (const shaft of shafts) {
    const shaftMech = shaft.catalog?.specs.mechanical;
    for (const bearing of bearings) {
      const bearingMech = bearing.catalog?.specs.mechanical;
      const shaftSpec = shaftMech?.shaftDiameterMm;
      const boreSpec = bearingMech?.boreDiameterMm;
      const shaftDiameter = specBounds(shaftSpec).nominal;
      const boreDiameter = specBounds(boreSpec).nominal;
      const specs: RelevantSpecValue[] = [
        shaftSpec
          ? specRef(shaft.project.name, "Shaft diameter", formatSpecNumber(shaftSpec), specVerification(shaft, shaftSpec))
          : missingSpecRef(shaft.project.name, "Shaft diameter"),
        boreSpec
          ? specRef(bearing.project.name, "Bore diameter", formatSpecNumber(boreSpec), specVerification(bearing, boreSpec))
          : missingSpecRef(bearing.project.name, "Bore diameter"),
      ];
      const evidence = worstEvidence(
        [
          componentEvidence(shaft),
          componentEvidence(bearing),
          shaftSpec?.verification,
          boreSpec?.verification,
        ].filter(Boolean) as VerificationOrUnknown[],
      );

      let rawStatus: CompatibilityStatus;
      let summary: string;
      let explanation: string;
      let nextSteps: string[];
      if (shaftDiameter == null || boreDiameter == null) {
        rawStatus = "unknown";
        summary = `Shaft diameter or bearing bore is not specified for ${shaft.project.name} / ${bearing.project.name}.`;
        explanation =
          "Without both dimensions, FORGE cannot confirm the shaft fits the bearing. Missing data is unknown, not compatible.";
        nextSteps = ["Find the shaft diameter and the bearing bore in their datasheets or measure them."];
      } else if (Math.abs(shaftDiameter - boreDiameter) <= 0.01) {
        rawStatus = "compatible";
        summary = `${shaft.project.name}'s ${shaftDiameter} mm shaft matches ${bearing.project.name}'s ${boreDiameter} mm bore.`;
        explanation = "The nominal shaft diameter matches the bearing bore. Check the required fit tolerance before assembly.";
        nextSteps = ["Check shaft tolerance and bearing fit (slip or press fit) in the bearing datasheet."];
      } else {
        rawStatus = "incompatible";
        summary = `${shaft.project.name}'s ${shaftDiameter} mm shaft does not fit ${bearing.project.name}'s ${boreDiameter} mm bore.`;
        explanation = "A shaft and bearing must share the nominal diameter. A mismatch cannot be assembled without an adapter or a different part.";
        nextSteps = ["Choose a bearing with the matching bore, or a shaft with the matching diameter."];
      }

      const result = finalizeResult({
        id: `mech-shaft-bearing-${shaft.project.id}-${bearing.project.id}`,
        dimension: "mechanical",
        ruleId: "mechanical.shaft-bearing-fit",
        title: `Shaft ↔ bearing: ${shaft.project.name} / ${bearing.project.name}`,
        rawStatus,
        summary,
        explanation,
        nextSteps,
        components: [shaft, bearing],
        relevantSpecs: specs,
        evidenceStatus: evidence,
      });
      state.addResult(result);
      state.addConnection({
        fromComponentId: shaft.project.id,
        toComponentId: bearing.project.id,
        relationship: "mounts-to",
        label: "shaft in bearing",
        explanation: `${shaft.project.name} runs inside ${bearing.project.name}'s bore.`,
        status: result.status,
        relatedResultIds: [result.id],
      });
    }
  }

  /* ---------------------------- Shaft ↔ wheel fit -------------------------- */
  for (const shaft of shafts) {
    const shaftMech = shaft.catalog?.specs.mechanical;
    for (const wheel of wheels) {
      const wheelMech = wheel.catalog?.specs.mechanical;
      const outcome = evaluateShaftToHub(shaft, wheel, shaftMech, wheelMech);
      const result = finalizeResult({
        id: `mech-shaft-wheel-${shaft.project.id}-${wheel.project.id}`,
        dimension: "mechanical",
        ruleId: "mechanical.shaft-hub-fit",
        title: `Shaft ↔ wheel hub: ${shaft.project.name} / ${wheel.project.name}`,
        rawStatus: outcome.status,
        summary: outcome.summary,
        explanation: outcome.explanation,
        nextSteps: outcome.nextSteps,
        components: [shaft, wheel],
        relevantSpecs: outcome.specs,
        evidenceStatus: outcome.evidence,
      });
      state.addResult(result);
      state.addConnection({
        fromComponentId: shaft.project.id,
        toComponentId: wheel.project.id,
        relationship: "mounts-to",
        label: "shaft fits hub",
        explanation: `${wheel.project.name} mounts on ${shaft.project.name}.`,
        status: result.status,
        relatedResultIds: [result.id],
      });
    }
  }
}
