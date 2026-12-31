/**
 * Studio Simulation C — Structural load and stability.
 *
 * Simplified rigid-body mass distribution and two-support static reactions.
 * Does not perform finite element, stress, deflection, or certified safety
 * analysis because material strength and section data are unavailable.
 */

import type { StudioComponentInstance } from "@/types/studio";
import type {
  StudioSimulationContribution,
  StudioSimulationEvaluationInput,
  StudioSimulationInput,
  StudioSimulationOutcome,
  StudioSimulationOutput,
  StudioSimulationRequirement,
  StudioStructuralConfig,
} from "@/types/studio-simulation";
import { getBoundsForInstances } from "@/lib/studio/spatial";
import {
  buildRunRecord,
  defaultCatalogLookup,
  pushInput,
  pushOutput,
  resolveComponentMasses,
  resolveDesignComponents,
  validateDesignStructure,
  type CatalogLookup,
} from "./shared";
import {
  STANDARD_GRAVITY_M_S2,
  cmToM,
  mToCm,
  roundValue,
} from "./units";

export const DEFAULT_STRUCTURAL_CONFIG: StudioStructuralConfig = {
  appliedLoadN: 0,
  loadDirection: "down",
  loadPositionXM: null,
  supportLeftXM: null,
  supportRightXM: null,
  safetyFactorTarget: 2,
  componentMassOverridesKg: {},
};

export function normalizeStructuralConfig(
  raw: Partial<StudioStructuralConfig> | undefined,
): StudioStructuralConfig {
  const merged = { ...DEFAULT_STRUCTURAL_CONFIG, ...(raw ?? {}) };
  const appliedLoadN = Number(merged.appliedLoadN ?? 0);
  if (!Number.isFinite(appliedLoadN) || appliedLoadN < 0 || appliedLoadN > 5000) {
    throw new Error("Applied load must be between 0 and 5000 N.");
  }
  if (merged.loadDirection !== "down" && merged.loadDirection !== "up") {
    throw new Error("Load direction must be down or up.");
  }
  const optionalPosition = (value: unknown, label: string): number | null => {
    if (value == null || value === "") return null;
    const numberValue = Number(value);
    if (!Number.isFinite(numberValue) || numberValue < -1000 || numberValue > 1000) {
      throw new Error(`${label} must be a finite position in metres.`);
    }
    return numberValue;
  };
  const loadPositionXM = optionalPosition(merged.loadPositionXM, "Load position");
  const supportLeftXM = optionalPosition(merged.supportLeftXM, "Left support position");
  const supportRightXM = optionalPosition(merged.supportRightXM, "Right support position");
  if (
    supportLeftXM != null &&
    supportRightXM != null &&
    supportLeftXM >= supportRightXM
  ) {
    throw new Error("Left support position must be to the left of the right support position.");
  }
  const safetyFactorTarget = Number(merged.safetyFactorTarget ?? 2);
  if (
    !Number.isFinite(safetyFactorTarget) ||
    safetyFactorTarget < 1 ||
    safetyFactorTarget > 10
  ) {
    throw new Error("Safety factor target must be between 1.0 and 10.0.");
  }
  const rawOverrides = merged.componentMassOverridesKg;
  const componentMassOverridesKg: Record<string, number> = {};
  if (rawOverrides && typeof rawOverrides === "object") {
    for (const [key, value] of Object.entries(rawOverrides)) {
      if (value == null) continue;
      const mass = Number(value);
      if (!Number.isFinite(mass) || mass <= 0 || mass > 10_000) {
        throw new Error(`Mass override for component ${key} must be greater than 0 kg.`);
      }
      componentMassOverridesKg[key] = mass;
    }
  }
  return {
    appliedLoadN,
    loadDirection: merged.loadDirection,
    loadPositionXM,
    supportLeftXM,
    supportRightXM,
    safetyFactorTarget,
    componentMassOverridesKg,
  };
}

export interface StructuralStaticsInput {
  totalMassKg: number;
  centerOfMassXM: number;
  supportLeftXM: number;
  supportRightXM: number;
  appliedLoadN: number;
  loadDirection: "down" | "up";
  loadPositionXM: number;
  gravity?: number;
}

export interface StructuralStaticsResult {
  weightN: number;
  appliedDownN: number;
  totalDownN: number;
  momentAboutLeftSupportNm: number;
  leftReactionN: number;
  rightReactionN: number;
  supportSpanM: number;
  comInsideSupports: boolean;
  loadInsideSupports: boolean;
  stabilityMarginM: number;
  stabilityStatus: "stable" | "marginal" | "unstable";
}

/** Pure two-support static reaction and stability calculation. */
export function calculateStructuralStatics(
  input: StructuralStaticsInput,
): StructuralStaticsResult {
  const gravity = input.gravity ?? STANDARD_GRAVITY_M_S2;
  const span = input.supportRightXM - input.supportLeftXM;
  if (!(span > 0)) {
    throw new Error("Right support must be to the right of the left support.");
  }
  const weightN = input.totalMassKg * gravity;
  const appliedDownN = input.loadDirection === "down" ? input.appliedLoadN : -input.appliedLoadN;
  const totalDownN = weightN + appliedDownN;
  const momentAboutLeftSupportNm =
    weightN * (input.centerOfMassXM - input.supportLeftXM) +
    appliedDownN * (input.loadPositionXM - input.supportLeftXM);
  const rightReactionN = momentAboutLeftSupportNm / span;
  const leftReactionN = totalDownN - rightReactionN;
  const tolerance = 1e-9;
  const comInsideSupports =
    input.centerOfMassXM >= input.supportLeftXM - tolerance &&
    input.centerOfMassXM <= input.supportRightXM + tolerance;
  const loadInsideSupports =
    input.appliedLoadN === 0 ||
    (input.loadPositionXM >= input.supportLeftXM - tolerance &&
      input.loadPositionXM <= input.supportRightXM + tolerance);
  const stabilityMarginM = Math.min(
    input.centerOfMassXM - input.supportLeftXM,
    input.supportRightXM - input.centerOfMassXM,
  );
  const reactionNegative = leftReactionN < -tolerance || rightReactionN < -tolerance;
  let stabilityStatus: StructuralStaticsResult["stabilityStatus"] = "stable";
  if (!comInsideSupports || reactionNegative || totalDownN <= tolerance) {
    stabilityStatus = "unstable";
  } else if (stabilityMarginM < span * 0.05) {
    stabilityStatus = "marginal";
  }
  return {
    weightN,
    appliedDownN,
    totalDownN,
    momentAboutLeftSupportNm,
    leftReactionN,
    rightReactionN,
    supportSpanM: span,
    comInsideSupports,
    loadInsideSupports,
    stabilityMarginM,
    stabilityStatus,
  };
}

export function runStructuralSimulation(
  input: StudioSimulationEvaluationInput,
  catalogLookup?: CatalogLookup,
): StudioSimulationOutcome {
  const lookup = catalogLookup ?? defaultCatalogLookup;
  let config: StudioStructuralConfig;
  try {
    config = normalizeStructuralConfig(
      input.config as Partial<StudioStructuralConfig> | undefined,
    );
  } catch (error) {
    return {
      available: false,
      requirements: [
        {
          id: "structural-config",
          label: "Invalid simulation configuration",
          detail: error instanceof Error ? error.message : "Check the structural inputs.",
          instanceIds: [],
          action: "enter-value",
        },
      ],
      run: null,
    };
  }

  const designError = validateDesignStructure(input.design);
  if (designError) {
    return {
      available: false,
      requirements: [
        {
          id: "structural-geometry",
          label: "Geometry or placement missing",
          detail: designError,
          instanceIds: [],
          action: "inspect-component",
        },
      ],
      run: null,
    };
  }

  if (input.design.components.length === 0) {
    return {
      available: false,
      requirements: [
        {
          id: "structural-empty",
          label: "Assembly geometry and mass required",
          detail:
            "Add components to the Studio assembly so mass distribution, supports, and center of mass can be calculated.",
          instanceIds: [],
          action: "select-component",
        },
      ],
      run: null,
    };
  }

  const resolved = resolveDesignComponents(input.design, lookup);
  const geometry = getBoundsForInstances(
    input.design.components as unknown as StudioComponentInstance[],
  );
  const requirements: StudioSimulationRequirement[] = [];
  const warnings: string[] = [];
  const missingInputs: string[] = [];
  const inputs: StudioSimulationInput[] = [];
  const outputs: StudioSimulationOutput[] = [];
  const contributions: StudioSimulationContribution[] = [];

  for (const component of resolved) {
    if (!component.catalog) {
      requirements.push({
        id: `structural-geometry-${component.instance.id}`,
        label: "Component geometry unknown",
        detail: `The catalog record for “${component.name}” is unavailable, so its dimensions and mass distribution cannot be evaluated. Inspect or replace this component.`,
        instanceIds: [component.instance.id],
        action: "inspect-component",
      });
    }
  }

  const masses = resolveComponentMasses({
    design: input.design,
    lookup,
    overridesKg: config.componentMassOverridesKg,
  });
  for (const massEntry of masses) {
    if (massEntry.catalog == null) continue;
    if (massEntry.massKg == null) {
      requirements.push({
        id: `structural-mass-${massEntry.instanceId}`,
        label: "Component mass missing",
        detail: `The catalog does not list a mass for “${massEntry.name}”. Enter a user-provided mass for this component to run the structural simulation.`,
        instanceIds: [massEntry.instanceId],
        action: "enter-mass",
      });
    }
  }

  const bounds = geometry.bounds;
  if (!bounds) {
    requirements.push({
      id: "structural-bounds",
      label: "Assembly dimensions unavailable",
      detail:
        "The assembly has no usable bounding-box geometry. Place components with valid positions and dimensions.",
      instanceIds: [],
      action: "inspect-component",
    });
  }

  if (requirements.length > 0 || !bounds) {
    return { available: false, requirements, run: null };
  }

  const boundsLeftM = cmToM(bounds.min.x);
  const boundsRightM = cmToM(bounds.max.x);
  const supportLeftXM = config.supportLeftXM ?? boundsLeftM;
  const supportRightXM = config.supportRightXM ?? boundsRightM;
  const supportSpanM = supportRightXM - supportLeftXM;
  if (!(supportSpanM > 0)) {
    return {
      available: false,
      requirements: [
        {
          id: "structural-support-span",
          label: "Invalid support positions",
          detail:
            "Support positions must define a positive span along Studio X. Adjust the left/right support positions or assemble components along X.",
          instanceIds: [],
          action: "enter-value",
        },
      ],
      run: null,
    };
  }

  const entriesById = new Map(
    geometry.entries.map((entry) => [entry.instance.id, entry]),
  );
  let totalMassKg = 0;
  let massMomentXKgCm = 0;
  let massMomentYKgCm = 0;
  let massMomentZKgCm = 0;
  for (const massEntry of masses) {
    const massKg = massEntry.massKg as number;
    const entry = entriesById.get(massEntry.instanceId);
    const center = entry?.center ?? {
      x: input.design.components.find((component) => component.id === massEntry.instanceId)?.position.x ?? 0,
      y: input.design.components.find((component) => component.id === massEntry.instanceId)?.position.y ?? 0,
      z: input.design.components.find((component) => component.id === massEntry.instanceId)?.position.z ?? 0,
    };
    totalMassKg += massKg;
    massMomentXKgCm += massKg * center.x;
    massMomentYKgCm += massKg * center.y;
    massMomentZKgCm += massKg * center.z;
  }
  if (!(totalMassKg > 0)) {
    return {
      available: false,
      requirements: [
        {
          id: "structural-total-mass",
          label: "Positive total mass required",
          detail: "Component masses must add up to a positive value.",
          instanceIds: [],
          action: "enter-mass",
        },
      ],
      run: null,
    };
  }
  const centerOfMassX = massMomentXKgCm / totalMassKg;
  const centerOfMassY = massMomentYKgCm / totalMassKg;
  const centerOfMassZ = massMomentZKgCm / totalMassKg;
  const centerOfMassXM = cmToM(centerOfMassX);
  const centerOfMassYM = cmToM(centerOfMassY);
  const centerOfMassZM = cmToM(centerOfMassZ);
  const loadPositionXM = config.loadPositionXM ?? centerOfMassXM;
  const statics = calculateStructuralStatics({
    totalMassKg,
    centerOfMassXM,
    supportLeftXM,
    supportRightXM,
    appliedLoadN: config.appliedLoadN,
    loadDirection: config.loadDirection,
    loadPositionXM,
  });

  const reviewWarnings: string[] = [];
  if (!statics.comInsideSupports) {
    const message = `Center of mass (x = ${roundValue(
      centerOfMassXM,
      4,
    )} m) lies outside the support span (${roundValue(
      supportLeftXM,
      4,
    )}–${roundValue(supportRightXM, 4)} m); the simplified model predicts tipping.`;
    warnings.push(message);
    reviewWarnings.push(message);
  }
  if (!statics.loadInsideSupports) {
    const message = `Applied load position (x = ${roundValue(
      loadPositionXM,
      4,
    )} m) lies outside the support span (${roundValue(
      supportLeftXM,
      4,
    )}–${roundValue(supportRightXM, 4)} m); the resultant load creates a tipping tendency.`;
    warnings.push(message);
    reviewWarnings.push(message);
  }
  const reactionNegative =
    statics.leftReactionN < -1e-9 || statics.rightReactionN < -1e-9;
  if (reactionNegative) {
    const message = `One or more support reactions are negative (left ${roundValue(
      statics.leftReactionN,
      3,
    )} N, right ${roundValue(
      statics.rightReactionN,
      3,
    )} N). A negative reaction means that support would need to pull the assembly down, indicating tipping or uplift.`;
    warnings.push(message);
    reviewWarnings.push(message);
  }
  if (statics.stabilityStatus === "marginal") {
    const message = `Stability margin is small: the center of mass is ${roundValue(
      mToCm(Math.abs(statics.stabilityMarginM)),
      2,
    )} cm from the nearest support edge (less than 5% of the ${roundValue(
      mToCm(statics.supportSpanM),
      1,
    )} cm support span).`;
    warnings.push(message);
    reviewWarnings.push(message);
  }
  if (config.appliedLoadN > 0 && config.loadDirection === "up" && statics.totalDownN <= 0) {
    const message =
      "The upward applied load is greater than the assembly weight, so the net vertical load is upward; the support reactions are not a resting support condition.";
    warnings.push(message);
    reviewWarnings.push(message);
  }

  const capacityWarning =
    "Structural capacity (material strength and section properties) is unavailable in the catalog and this simplified model. Stress, deflection, buckling, and the requested safety factor are not calculated.";
  warnings.push(capacityWarning);
  missingInputs.push(
    `${capacityWarning} Safety factor target: ${config.safetyFactorTarget}.`,
  );

  const placeholderEntries = geometry.entries.filter(
    (entry) => entry.dimensionsSource !== "catalog",
  );
  if (placeholderEntries.length > 0) {
    warnings.push(
      `Placeholder or partial geometry is used for ${placeholderEntries
        .map((entry) => entry.name)
        .join(", ")}. Center-of-mass positions use placed component bounds; treat dimensions as approximate.`,
    );
    missingInputs.push("Verified component dimensions for one or more components");
  }

  pushInput(inputs, {
    id: "gravity",
    label: "Standard gravity",
    value: STANDARD_GRAVITY_M_S2,
    unit: "m/s²",
    source: "assumed",
    detail: "Standard gravitational acceleration used to calculate weight W = m g.",
  });
  for (const massEntry of masses) {
    const entry = entriesById.get(massEntry.instanceId);
    const center = entry?.center ?? null;
    pushInput(inputs, {
      id: `component.${massEntry.instanceId}.massKg`,
      label: `${massEntry.name} — mass`,
      value: massEntry.massKg,
      unit: "kg",
      source: massEntry.source,
      detail: massEntry.detail,
    });
    if (center) {
      pushInput(inputs, {
        id: `component.${massEntry.instanceId}.centerXM`,
        label: `${massEntry.name} — placement x`,
        value: cmToM(center.x),
        unit: "m",
        source: "user",
        detail: "Studio placement coordinate along X (converted from cm to m).",
      });
      pushInput(inputs, {
        id: `component.${massEntry.instanceId}.centerYM`,
        label: `${massEntry.name} — placement y`,
        value: cmToM(center.y),
        unit: "m",
        source: "user",
        detail: "Studio placement coordinate along Y (up, converted from cm to m).",
      });
      pushInput(inputs, {
        id: `component.${massEntry.instanceId}.centerZM`,
        label: `${massEntry.name} — placement z`,
        value: cmToM(center.z),
        unit: "m",
        source: "user",
        detail: "Studio placement coordinate along Z (converted from cm to m).",
      });
    }
    if (massEntry.massKg != null) {
      contributions.push({
        instanceId: massEntry.instanceId,
        name: massEntry.name,
        role: massEntry.category === "wheel" ? "wheel" : "component",
        massKg: massEntry.massKg,
        source: massEntry.source,
        note: `${roundValue(massEntry.massKg * 1000, 3)} g at x = ${roundValue(
          cmToM(center?.x ?? 0),
          4,
        )} m.`,
      });
    }
  }
  pushInput(inputs, {
    id: "totalMassKg",
    label: "Total assembly mass",
    value: totalMassKg,
    unit: "kg",
    source: "estimated",
    detail: "Sum of resolved component masses.",
  });
  pushInput(inputs, {
    id: "centerOfMassXM",
    label: "Center of mass — x",
    value: centerOfMassXM,
    unit: "m",
    source: "estimated",
    detail: "Mass-weighted mean of component placement coordinates along X.",
  });
  pushInput(inputs, {
    id: "supportLeftXM",
    label: "Left support position",
    value: supportLeftXM,
    unit: "m",
    source: config.supportLeftXM != null ? "user" : "assumed",
    detail:
      config.supportLeftXM != null
        ? "User-configured left support position along Studio X."
        : "Assumed at the assembly bounding-box minimum X.",
  });
  pushInput(inputs, {
    id: "supportRightXM",
    label: "Right support position",
    value: supportRightXM,
    unit: "m",
    source: config.supportRightXM != null ? "user" : "assumed",
    detail:
      config.supportRightXM != null
        ? "User-configured right support position along Studio X."
        : "Assumed at the assembly bounding-box maximum X.",
  });
  pushInput(inputs, {
    id: "appliedLoadN",
    label: "Applied external load",
    value: config.appliedLoadN,
    unit: "N",
    source: config.appliedLoadN > 0 ? "user" : "assumed",
    detail:
      config.appliedLoadN > 0
        ? "User-configured external force for this scenario."
        : "No external load configured.",
  });
  pushInput(inputs, {
    id: "loadDirection",
    label: "Load direction",
    value: config.loadDirection === "down" ? "Downward (−Y)" : "Upward (+Y)",
    unit: "",
    source: "user",
    detail: "Direction of the applied vertical load.",
  });
  pushInput(inputs, {
    id: "loadPositionXM",
    label: "Load position — x",
    value: loadPositionXM,
    unit: "m",
    source: config.loadPositionXM != null ? "user" : "assumed",
    detail:
      config.loadPositionXM != null
        ? "User-configured load position along Studio X."
        : "Assumed at the center of mass when no load position is configured.",
  });
  pushInput(inputs, {
    id: "safetyFactorTarget",
    label: "Safety factor target",
    value: config.safetyFactorTarget,
    unit: "factor",
    source: "user",
    detail:
      "Requested safety factor target. It is recorded but not evaluated because material capacity data are unavailable.",
  });
  pushInput(inputs, {
    id: "structuralCapacity",
    label: "Material strength / section capacity",
    value: null,
    unit: "MPa",
    source: "unknown",
    detail:
      "Catalog records and the simplified model do not contain material strength or cross-section data, so stress and safety factor are not fabricated.",
  });

  pushOutput(outputs, {
    id: "totalMassKg",
    label: "Total mass",
    value: totalMassKg,
    unit: "kg",
    detail: "Sum of catalog and user-provided component masses.",
  });
  pushOutput(outputs, {
    id: "centerOfMassXM",
    label: "Center of mass — x",
    value: centerOfMassXM,
    unit: "m",
    detail: "Mass-weighted mean component position along Studio X.",
  });
  pushOutput(outputs, {
    id: "centerOfMassYM",
    label: "Center of mass — y",
    value: centerOfMassYM,
    unit: "m",
    detail: "Mass-weighted mean component position along Studio Y (up).",
  });
  pushOutput(outputs, {
    id: "centerOfMassZM",
    label: "Center of mass — z",
    value: centerOfMassZM,
    unit: "m",
    detail: "Mass-weighted mean component position along Studio Z.",
  });
  pushOutput(outputs, {
    id: "totalWeightN",
    label: "Total weight",
    value: statics.weightN,
    unit: "N",
    detail: "W = total mass × standard gravity.",
  });
  pushOutput(outputs, {
    id: "appliedLoadDownN",
    label: "Net applied vertical load",
    value: statics.appliedDownN,
    unit: "N",
    detail:
      config.loadDirection === "down"
        ? "Downward external load added to gravity."
        : "Upward external load subtracted from gravity.",
  });
  pushOutput(outputs, {
    id: "loadPositionXM",
    label: "Applied load position — x",
    value: loadPositionXM,
    unit: "m",
    source: config.loadPositionXM != null ? "user" : "assumed",
    detail:
      config.loadPositionXM != null
        ? "Configured external load position along Studio X."
        : "Load applied at the center of mass by default.",
  });
  pushOutput(outputs, {
    id: "supportLeftXM",
    label: "Left support position",
    value: supportLeftXM,
    unit: "m",
  });
  pushOutput(outputs, {
    id: "supportRightXM",
    label: "Right support position",
    value: supportRightXM,
    unit: "m",
  });
  pushOutput(outputs, {
    id: "supportSpanM",
    label: "Support span",
    value: statics.supportSpanM,
    unit: "m",
    detail: "Distance between left and right support points along Studio X.",
  });
  pushOutput(outputs, {
    id: "momentAboutLeftSupportNm",
    label: "Moment about left support",
    value: statics.momentAboutLeftSupportNm,
    unit: "N·m",
    detail:
      "Static moment of gravity at the center of mass plus the applied load about the left support.",
  });
  pushOutput(outputs, {
    id: "leftReactionN",
    label: "Left support reaction",
    value: statics.leftReactionN,
    unit: "N",
    detail: "Total downward load minus the right support reaction.",
  });
  pushOutput(outputs, {
    id: "rightReactionN",
    label: "Right support reaction",
    value: statics.rightReactionN,
    unit: "N",
    detail: "Moment about the left support divided by the support span.",
  });
  pushOutput(outputs, {
    id: "stabilityMarginM",
    label: "Stability margin",
    value: statics.stabilityMarginM,
    unit: "m",
    detail:
      "Distance from the center of mass to the nearest support edge along X. Negative values mean the center of mass is outside the support span.",
  });
  pushOutput(outputs, {
    id: "stabilityStatus",
    label: "Stability indicator",
    value: statics.stabilityStatus,
    unit: "",
    detail:
      statics.stabilityStatus === "stable"
        ? "Center of mass is inside the support span with a margin of at least 5% of the span."
        : statics.stabilityStatus === "marginal"
          ? "Center of mass is inside the support span but the margin is less than 5% of the span."
          : "Center of mass is outside the support span or a support reaction is negative, indicating tipping/uplift in the simplified model.",
  });
  pushOutput(outputs, {
    id: "safetyFactor",
    label: "Actual safety factor",
    value: null,
    unit: "factor",
    source: "unknown",
    detail:
      "Not calculated: material strength and section properties are unavailable. The safety factor target is a design check setting, not a calculated result.",
  });

  const assumptions = [
    "Center of mass is the mass-weighted mean of component placement coordinates in Studio space (X right, Y up, Z toward viewer).",
    "Weight uses W = m g with standard gravity 9.80665 m/s².",
    "Supports are modeled as two vertical reaction points along the Studio X axis. Default support positions are the assembly bounding-box X limits.",
    "Support reactions use static moment balance about the left support: R_right = [W (x_com − x_left) + F_load (x_load − x_left)] / span; R_left = total downward load − R_right.",
    "Applied load is a single vertical force along Y at one X position; side loads, torsion, and dynamic loads are not modeled.",
    `Safety factor target = ${config.safetyFactorTarget} (recorded only; not evaluated because material strength and section properties are unknown).`,
  ];
  const limitations = [
    "Simplified educational rigid-body statics model; it is not finite element analysis, stress analysis, or certified structural safety analysis.",
    "Material stress, deflection, buckling, fasteners, joints, and load sharing among more than two supports are not modeled.",
    "Component placement coordinates and placeholder geometry limit precision when catalog dimensions or masses are missing.",
  ];

  const uniqueWarnings = Array.from(new Set(warnings));
  const uniqueReviewWarnings = Array.from(new Set(reviewWarnings));
  const reviewSummary =
    uniqueReviewWarnings.length > 0
      ? uniqueReviewWarnings[0]
      : capacityWarning;

  const run = buildRunRecord({
    type: "structural",
    input,
    configuration: { ...config, componentMassOverridesKg: { ...config.componentMassOverridesKg } },
    inputs,
    outputs,
    contributions,
    assumptions,
    warnings: uniqueWarnings,
    limitations,
    missingInputs: Array.from(new Set(missingInputs)),
    approximate: true,
    status: "limited",
    reviewNeeded: true,
    reviewSummary,
    componentIds: input.design.components.map((component) => component.id),
  });
  return { available: true, requirements: [], run };
}
