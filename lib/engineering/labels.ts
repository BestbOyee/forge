import type {
  BudgetStatus,
  ComponentCategory,
  OverallStatus,
  ResourceStatus,
  RiskSeverity,
  StageStatus,
  TechnicalStatus,
  TimeStatus,
  UnresolvedCategory,
  UnresolvedSeverity,
} from "@/types/engineering";

export const COMPONENT_CATEGORY_LABELS: Record<ComponentCategory, string> = {
  electronics: "Electronics",
  sensors: "Sensors",
  actuators: "Actuators",
  power: "Power",
  mechanical: "Mechanical",
  structural: "Structural",
  materials: "Materials",
  software: "Software",
  other: "Other",
};

export const OVERALL_STATUS_LABELS: Record<OverallStatus, string> = {
  feasible: "Feasible on paper",
  "feasible-with-caveats": "Feasible with caveats",
  "not-feasible": "Does not fit constraints yet",
  unknown: "Not enough information",
};

export const BUDGET_STATUS_LABELS: Record<BudgetStatus, string> = {
  "within-budget": "Within budget",
  "over-budget": "Over budget",
  unknown: "Unknown",
};

export const RESOURCE_STATUS_LABELS: Record<ResourceStatus, string> = {
  "all-available": "All available",
  "missing-resources": "Missing resources",
  unknown: "Not checked",
};

export const TIME_STATUS_LABELS: Record<TimeStatus, string> = {
  sufficient: "Time sufficient",
  insufficient: "Not enough time",
  unknown: "Unknown",
};

export const TECHNICAL_STATUS_LABELS: Record<TechnicalStatus, string> = {
  unverified: "Unverified",
  "partially-verified": "Partly verified",
  verified: "Verified",
};

export const STAGE_STATUS_LABELS: Record<StageStatus, string> = {
  "not-started": "Not started",
  "in-progress": "In progress",
  completed: "Completed",
};

export const UNRESOLVED_CATEGORY_LABELS: Record<UnresolvedCategory, string> = {
  budget: "Budget",
  tools: "Tools",
  materials: "Materials",
  time: "Time",
  technical: "Technical",
  information: "Information",
};

export const SEVERITY_LABELS: Record<RiskSeverity | UnresolvedSeverity, string> = {
  low: "Low",
  medium: "Medium",
  high: "High",
  info: "Info",
  warning: "Warning",
  critical: "Critical",
};
