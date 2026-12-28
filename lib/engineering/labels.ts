import type {
  BudgetStatus,
  BuildPhase,
  ComponentCategory,
  OverallStatus,
  RequirementSource,
  ResourceStatus,
  RiskSeverity,
  SkillStatus,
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
  feasible: "Feasible",
  "feasible-with-caveats": "Feasible with modifications",
  "not-feasible": "Significant constraints",
  unknown: "Insufficient information",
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

export const SKILL_STATUS_LABELS: Record<SkillStatus, string> = {
  "skills-available": "Skills covered",
  "skills-to-learn": "Skills to learn",
  unknown: "Not assessed",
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
  software: "Software",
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

export const BUILD_PHASE_LABELS: Record<BuildPhase, string> = {
  design: "Design",
  acquisition: "Component acquisition",
  construction: "Construction",
  programming: "Programming",
  integration: "Integration",
  testing: "Testing",
  iteration: "Iteration",
};

export const REQUIREMENT_SOURCE_LABELS: Record<RequirementSource, string> = {
  student: "Provided by you",
  assumption: "Assumption",
  "needs-clarification": "Needs clarification",
};
