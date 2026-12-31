/**
 * FORGE Studio data models: serializable 3D assembly, connections, and
 * deterministic engineering findings.
 *
 * Designs belong to one EngineeringProject and are persisted inside the
 * project record. Three.js scene objects are never stored here.
 */

export interface StudioVector3 {
  x: number;
  y: number;
  z: number;
}

export interface StudioComponentInstance {
  /** Unique instance id inside this design. */
  id: string;
  /** Original catalog component id. The catalog remains the source of specs. */
  catalogComponentId: string;
  /** Position in centimeters. X = right, Y = up, Z = toward the viewer. */
  position: StudioVector3;
  /** Euler rotation in degrees, applied in XYZ order. */
  rotation: StudioVector3;
  /** Uniform visual scale. Defaults to 1. */
  scale: number;
  /** Optional instance-specific settings for later phases. */
  configuration?: Record<string, string | number | boolean>;
  /** Primitive model key used to reconstruct the scene. */
  modelReference: string | null;
}

export const STUDIO_CONNECTION_TYPES = [
  "mechanical-mount",
  "shaft-coupling",
  "structural-join",
  "electrical-power",
  "electrical-signal",
  "general-attachment",
] as const;
export type StudioConnectionType = (typeof STUDIO_CONNECTION_TYPES)[number];

export const STUDIO_CONNECTION_TYPE_LABELS: Record<StudioConnectionType, string> = {
  "mechanical-mount": "Mechanical mounting",
  "shaft-coupling": "Shaft coupling",
  "structural-join": "Structural joining",
  "electrical-power": "Electrical power",
  "electrical-signal": "Electrical signal",
  "general-attachment": "General attachment",
};

export const STUDIO_CONNECTION_DIRECTION_LABELS = {
  in: "Input",
  out: "Output",
  bidirectional: "Bidirectional",
} as const;
export type StudioConnectionDirection = keyof typeof STUDIO_CONNECTION_DIRECTION_LABELS;

export interface StudioConnectionDimensions {
  /** Provider output voltage range (V) when known. */
  voltageMinV?: number;
  voltageMaxV?: number;
  voltageNominalV?: number;
  /** Continuous and peak current capacity (A) for a power output point. */
  currentContinuousA?: number;
  currentPeakA?: number;
  /** Known consumer current draw (A) for a power input point. */
  currentDrawA?: number;
  /** Known shaft data for an output point, or accepted hub data for an input. */
  shaftDiameterMm?: number;
  shaftType?: string;
  supportedBoreMm?: number[];
  supportedShaftTypes?: string[];
  /** Which catalog voltage requirement a power input point represents. */
  powerRequirement?: "supply" | "motor-supply" | "regulator-input" | "charger-input";
  /** True when the component body dimensions come from full catalog data. */
  dimensionsKnown?: boolean;
}

/**
 * A connection point is derived deterministically from the placed instance,
 * catalog record, and geometry descriptor. Only connection references are saved.
 */
export interface StudioConnectionPoint {
  /** Stable id for this point on this placed instance. */
  id: string;
  parentInstanceId: string;
  name: string;
  type: StudioConnectionType;
  /** Connection types this point can accept. */
  accepts: StudioConnectionType[];
  /** Local position in centimeters relative to the instance origin. */
  localPosition: StudioVector3;
  /** Local outward orientation in degrees (XYZ). */
  localRotation: StudioVector3;
  /** Local outward unit direction used for mating direction checks. */
  localDirection: StudioVector3;
  /** Power/signal flow direction or mechanical mating role. */
  direction: StudioConnectionDirection;
  /** Optional relevant connection data from the catalog. */
  dimensions?: StudioConnectionDimensions;
}

export interface StudioConnection {
  id: string;
  sourceInstanceId: string;
  sourcePointId: string;
  targetInstanceId: string;
  targetPointId: string;
  connectionType: StudioConnectionType;
  /** ISO timestamp for the connection creation. */
  createdAt?: string;
}

export const STUDIO_CONNECTION_STATUSES = [
  "compatible",
  "incompatible",
  "unknown",
] as const;
export type StudioConnectionStatus = (typeof STUDIO_CONNECTION_STATUSES)[number];

export const STUDIO_CONNECTION_STATUS_LABELS: Record<StudioConnectionStatus, string> = {
  compatible: "Compatible",
  incompatible: "Incompatible",
  unknown: "Unknown — missing information",
};

export interface StudioEvidenceItem {
  label: string;
  value: string;
  component?: string;
}

export interface StudioConnectionValidation {
  status: StudioConnectionStatus;
  title: string;
  /** What was checked, what was found, and why it matters. */
  explanation: string;
  suggestedAction: string;
  /** Exact missing fields when status is unknown. */
  missingInformation: string[];
  evidence: StudioEvidenceItem[];
  typeCompatible: boolean;
}

export const STUDIO_CHECK_STATUSES = ["pass", "warning", "fail", "unknown"] as const;
export type StudioCheckStatus = (typeof STUDIO_CHECK_STATUSES)[number];

export const STUDIO_CHECK_CATEGORIES = [
  "connection",
  "spatial",
  "electrical",
  "mechanical",
  "role",
  "information",
] as const;
export type StudioCheckCategory = (typeof STUDIO_CHECK_CATEGORIES)[number];

export interface StudioProposedAdjustment {
  label: string;
  description: string;
  instanceId: string;
  position?: StudioVector3;
  rotation?: StudioVector3;
}

export interface StudioValidationIssue {
  id: string;
  checkId: string;
  status: StudioCheckStatus;
  category: StudioCheckCategory;
  title: string;
  /** What was checked, what was found, and why it matters. */
  explanation: string;
  suggestedAction: string;
  affectedInstanceIds: string[];
  connectionId: string | null;
  evidence: StudioEvidenceItem[];
  approximateLocationCm: StudioVector3 | null;
  evaluatedAt: string;
  ruleId?: string;
  proposedAdjustment?: StudioProposedAdjustment | null;
}

export const STUDIO_ANALYSIS_STATUSES = ["pass", "warning", "fail", "unknown"] as const;
export type StudioAnalysisStatus = (typeof STUDIO_ANALYSIS_STATUSES)[number];

export interface StudioAnalysisOverview {
  componentCount: number;
  knownMassG: number;
  unknownMassCount: number;
  knownCostUsd: number;
  unknownCostCount: number;
  assemblyDimensionsCm: { x: number; y: number; z: number } | null;
  checkCounts: {
    pass: number;
    warning: number;
    fail: number;
    unknown: number;
    total: number;
  };
  connections: {
    total: number;
    compatible: number;
    incompatible: number;
    unknown: number;
    invalid: number;
    unconnectedComponents: string[];
  };
}

/** Cached snapshot stored alongside a saved design for reference only. */
export interface StudioAnalysisSnapshot {
  evaluatedAt: string;
  status: StudioAnalysisStatus;
  overview: StudioAnalysisOverview;
  issues: StudioValidationIssue[];
}

/** Optional logical group of placed instances (for example a drive subsystem). */
export interface StudioComponentGroup {
  id: string;
  name: string;
  instanceIds: string[];
}

export interface StudioDesign {
  id: string;
  projectId: string;
  name: string;
  /** Optional engineering description written by the student or an applied AI proposal. */
  description?: string;
  version: number;
  /** Meaningful design revision. Drag-only changes keep the current revision. */
  revision?: number;
  createdAt: string;
  updatedAt: string;
  components: StudioComponentInstance[];
  /** Present on Phase 2 designs; older Phase 1 designs load with no connections. */
  connections?: StudioConnection[];
  /** Optional logical component groups. Older designs load with no groups. */
  groups?: StudioComponentGroup[];
  /** Last analysis snapshot at save time. It is never treated as authoritative. */
  lastAnalysis?: StudioAnalysisSnapshot;
}

/**
 * Which project systems a Studio design change affects. Used to recalculate only
 * the needed derived views and to explain the impact in plain language.
 */
export type StudioDesignImpactCategory =
  | "inventory"
  | "cost"
  | "mass"
  | "spatial"
  | "connection"
  | "compatibility"
  | "build-plan";

export interface StudioDesignChangeImpact {
  inventory: boolean;
  cost: boolean;
  mass: boolean;
  spatial: boolean;
  connection: boolean;
  compatibility: boolean;
  buildPlan: boolean;
  categories: StudioDesignImpactCategory[];
}

/** One concise, persisted summary of a meaningful Studio design change. */
export interface StudioDesignChangeRecord {
  id: string;
  projectId: string;
  at: string;
  designId: string;
  /** Design revision after this change. A move keeps the current revision. */
  revision: number;
  kind: "add" | "remove" | "replace" | "move" | "connection" | "revision" | "mixed";
  title: string;
  summary: string;
  addedInstanceIds: string[];
  removedInstanceIds: string[];
  replacedInstanceIds: string[];
  movedInstanceIds: string[];
  connectionChanges: { added: number; removed: number };
  massDeltaG: number | null;
  costDeltaUsd: number | null;
  addedCatalogComponentIds: string[];
  removedCatalogComponentIds: string[];
  affectedSystems: StudioDesignImpactCategory[];
  newBuildTaskIds: string[];
  reviewTaskIds: string[];
  reviewReasons: string[];
  revisionCreated: boolean;
}

/** Full snapshot stored with a named or meaningful design revision. */
export interface StudioDesignRevisionSnapshot {
  name: string;
  components: StudioComponentInstance[];
  connections: StudioConnection[];
}

export interface StudioDesignRevisionSummary {
  componentCount: number;
  knownMassG: number;
  unknownMassCount: number;
  knownCostUsd: number;
  unknownCostCount: number;
  costStatus: "complete" | "estimated" | "incomplete" | "unknown";
  massStatus: "complete" | "estimated" | "incomplete" | "unknown";
  dimensionsCm: { x: number; y: number; z: number } | null;
}

export interface StudioDesignRevision {
  id: string;
  revision: number;
  designId: string;
  createdAt: string;
  label: string;
  description: string;
  explicit: boolean;
  snapshot: StudioDesignRevisionSnapshot;
  summary: StudioDesignRevisionSummary;
}

export interface StudioSaveOptions {
  /** Create a new revision even when the geometry and inventory did not change. */
  explicitRevision?: boolean;
  /** Optional short label for an explicit or named revision. */
  revisionLabel?: string;
}

/** Result returned by the project workspace when a Studio design is saved. */
export interface StudioSaveResult {
  saved: boolean;
  design?: StudioDesign;
  /** Summary of the meaningful change made by this save, when there was one. */
  change?: StudioDesignChangeRecord | null;
  error?: string;
}

export type StudioSaveStatus = "saved" | "dirty" | "saving" | "error";

export type StudioViewPreset = "perspective" | "top" | "front" | "right" | "left";

export type StudioToolMode = "select" | "move" | "rotate";
