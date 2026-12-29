import type {
  AssistantProjectContext,
  AssistantWorkflowContext,
  IdeaInterpretation,
} from "@/types/ai";
import type { CatalogComponent } from "@/types/catalog";
import type { ProjectCompatibilityReport, ComponentChangeRecord } from "@/types/compatibility";
import type {
  EngineeringAnalysis,
  EngineeringBlueprint,
  FeasibilityInput,
  FeasibilityReport,
  OverallStatus,
  ProjectAlternative,
  ProjectComponent,
  ProjectSubsystem,
  StageStatus,
} from "@/types/engineering";
import {
  COMPONENT_CATEGORIES,
  VERIFICATION_STATUSES,
} from "@/types/engineering";
import type {
  EngineeringProject,
  ProjectConstraints,
  ProjectIdeaRequest,
  ProjectStatus,
} from "@/types/project";
import { CATALOG_COMPONENTS } from "@/lib/catalog/data";
import { getComponentRole } from "@/lib/catalog/categories";
import {
  applyCatalogToComponent,
  createProjectComponentFromCatalog,
} from "@/lib/catalog/project-link";
import {
  applyAlternativeOperations,
  assessCompatibility,
  evaluateProjectCompatibility,
} from "@/lib/engineering/compatibility";
import { evaluateFeasibility } from "@/lib/engineering/feasibility/evaluate";
import { buildFeasibilityInputFromBlueprint } from "@/lib/engineering/feasibility/inputs";
import { buildBuildPlanAssistantContext } from "@/lib/blueprint/assistant-context";
import { isTaskCompletionValid } from "@/lib/blueprint/dependencies";
import { ensureBuildWorkspace } from "@/lib/build/workspace";
import { recommendSimulationId } from "@/lib/simulation/recommendation";

/* -------------------------------------------------------------------------- */
/* Project creation and updates                                               */
/* -------------------------------------------------------------------------- */

export interface CreateProjectInput {
  id: string;
  request: ProjectIdeaRequest;
  interpretation: IdeaInterpretation;
  /** Engineering analysis, when it has already been generated. */
  analysis?: EngineeringAnalysis | null;
  now?: string;
}

export function createProjectFromInterpretation({
  id,
  request,
  interpretation,
  analysis,
  now,
}: CreateProjectInput): EngineeringProject {
  const timestamp = now ?? new Date().toISOString();
  return {
    id,
    title: request.projectName?.trim() || interpretation.title,
    description: interpretation.summary,
    discipline: interpretation.discipline,
    originalIdea: request.idea,
    objective: interpretation.primaryObjective,
    experienceLevel: request.experienceLevel,
    budget: request.budget,
    availableTools: [...request.availableTools],
    availableMaterials: [...request.availableMaterials],
    availableTime: { ...request.availableTime },
    desiredOutcome: request.desiredOutcome,
    complexity: interpretation.preliminaryComplexity,
    status: "interpreted",
    createdAt: timestamp,
    updatedAt: timestamp,
    interpretation,
    blueprint: null,
    feasibility: null,
    assistantHistory: [],
    projectMode: request.projectMode ?? "individual",
    availableSoftware: [...(request.availableSoftware ?? [])],
    possessedSkills: [...(request.possessedSkills ?? [])],
    clarifications: [...(request.clarifications ?? [])],
    engineeringAnalysis: analysis ?? null,
    alternatives: [],
    originalBlueprint: null,
    selectedAlternative: null,
    compatibility: null,
    componentHistory: [],
  };
}

export interface ApplyBlueprintOptions {
  /** Updated interpretation (for example after the student edited title or objective). */
  interpretation?: IdeaInterpretation;
  /** Engineering analysis generated before the blueprint. */
  analysis?: EngineeringAnalysis | null;
  now?: string;
}

/**
 * Attach a blueprint to a project, compute the deterministic feasibility report,
 * and mark the project as blueprint-ready. The first blueprint is preserved as
 * `originalBlueprint` so later adaptive alternatives never erase it.
 */
export function applyBlueprintToProject(
  project: EngineeringProject,
  blueprint: EngineeringBlueprint,
  options: ApplyBlueprintOptions = {},
): EngineeringProject {
  const timestamp = options.now ?? new Date().toISOString();
  const interpretation = options.interpretation ?? project.interpretation;

  const base: EngineeringProject = {
    ...project,
    interpretation,
    title: interpretation?.title ?? project.title,
    description: interpretation?.summary ?? project.description,
    objective: interpretation?.primaryObjective ?? project.objective,
    discipline: interpretation?.discipline ?? project.discipline,
    complexity: blueprint.estimatedDifficulty,
    blueprint,
    originalBlueprint: project.originalBlueprint ?? blueprint,
    engineeringAnalysis:
      options.analysis !== undefined ? options.analysis : (project.engineeringAnalysis ?? null),
    alternatives: project.alternatives ?? [],
    selectedAlternative: project.selectedAlternative ?? null,
  };

  const compatibility = computeProjectCompatibility(base, timestamp);
  const withCompatibility: EngineeringProject = { ...base, compatibility };
  const feasibility = computeProjectFeasibility(withCompatibility, timestamp);
  const next: EngineeringProject = {
    ...withCompatibility,
    feasibility,
    status: "blueprint-ready",
    updatedAt: timestamp,
  };
  return { ...next, status: refreshProjectStatus(next) };
}

/**
 * Derive the project status from the active work. When an adaptive build plan
 * exists, its real task progress is authoritative so the project badge cannot
 * stay "blueprint-ready" after a student has started or finished build work.
 */
export function refreshProjectStatus(project: EngineeringProject): ProjectStatus {
  if (!project.blueprint) return "interpreted";
  const tasks = (project.buildBlueprint?.tasks ?? []).filter(
    (task) => task.completedValidity !== "no-longer-relevant",
  );
  if (tasks.length > 0) {
    if (tasks.every((task) => task.status === "completed" && isTaskCompletionValid(task))) {
      return "completed";
    }
    if (tasks.some((task) => task.status !== "not-started")) {
      return "in-progress";
    }
    return "blueprint-ready";
  }
  const stages = project.blueprint.stages;
  if (stages.length === 0) return "blueprint-ready";
  if (stages.every((stage) => stage.status === "completed")) return "completed";
  if (stages.some((stage) => stage.status !== "not-started")) return "in-progress";
  return "blueprint-ready";
}

/** Update one stage's status and persist the derived project status. */
export function updateStageStatus(
  project: EngineeringProject,
  stageId: string,
  status: StageStatus,
  now?: string,
): EngineeringProject {
  if (!project.blueprint) return project;
  const stages = project.blueprint.stages.map((stage) =>
    stage.id === stageId ? { ...stage, status } : stage,
  );
  const next: EngineeringProject = {
    ...project,
    blueprint: { ...project.blueprint, stages },
    updatedAt: now ?? new Date().toISOString(),
  };
  return { ...next, status: refreshProjectStatus(next) };
}

/* -------------------------------------------------------------------------- */
/* Feasibility helpers                                                        */
/* -------------------------------------------------------------------------- */

function constraintsFromProject(project: EngineeringProject): ProjectConstraints {
  return {
    discipline: project.discipline,
    experienceLevel: project.experienceLevel,
    budget: project.budget,
    availableTools: project.availableTools,
    availableMaterials: project.availableMaterials,
    availableTime: project.availableTime,
    desiredOutcome: project.desiredOutcome,
    availableSoftware: project.availableSoftware ?? [],
    possessedSkills: project.possessedSkills ?? [],
  };
}

/** Translate a project into the explicit input of the deterministic engine. */
export function buildFeasibilityInput(project: EngineeringProject): FeasibilityInput {
  return buildFeasibilityInputFromBlueprint(
    project.blueprint,
    constraintsFromProject(project),
    project.compatibility ?? null,
  );
}

/**
 * Run the deterministic compatibility engine for the current blueprint.
 * Returns null when the project has no blueprint yet. Never calls AI.
 */
export function computeProjectCompatibility(
  project: EngineeringProject,
  generatedAt?: string,
): ProjectCompatibilityReport | null {
  if (!project.blueprint) return null;
  return evaluateProjectCompatibility({
    projectId: project.id,
    title: project.title,
    components: project.blueprint.components ?? [],
    subsystems: project.blueprint.subsystems ?? [],
    availableSoftware: project.availableSoftware ?? [],
    availableTools: project.availableTools ?? [],
    availableMaterials: project.availableMaterials ?? [],
    budget: project.budget,
    ...(generatedAt !== undefined ? { generatedAt } : {}),
  });
}

export function computeProjectFeasibility(
  project: EngineeringProject,
  generatedAt?: string,
): FeasibilityReport {
  const input = buildFeasibilityInput(project);
  return evaluateFeasibility({
    ...input,
    ...(generatedAt !== undefined ? { generatedAt } : {}),
  });
}

/** True when constraints conflict or block progress, so alternatives are useful. */
export function shouldSuggestAlternatives(report: FeasibilityReport | null): boolean {
  if (!report) return false;
  if (report.overallAssessment.status === "not-feasible") return true;
  if (report.resourceAssessment.status === "missing-resources") return true;
  if ((report.resourceAnalysis?.blockingResources.length ?? 0) > 0) return true;
  return false;
}

/* -------------------------------------------------------------------------- */
/* Adaptive alternatives                                                      */
/* -------------------------------------------------------------------------- */

function cloneBlueprint(blueprint: EngineeringBlueprint): EngineeringBlueprint {
  return JSON.parse(JSON.stringify(blueprint)) as EngineeringBlueprint;
}

/** Store generated alternatives without changing the active design. */
export function setProjectAlternatives(
  project: EngineeringProject,
  alternatives: ProjectAlternative[],
  now?: string,
): EngineeringProject {
  return {
    ...project,
    alternatives,
    updatedAt: now ?? new Date().toISOString(),
  };
}

/**
 * Activate a generated alternative. The original idea, interpretation, and
 * first blueprint are kept. The selection reason is recorded, and feasibility
 * is recalculated deterministically for the new design.
 */
export function selectProjectAlternative(
  project: EngineeringProject,
  alternativeId: string,
  reason?: string,
  now?: string,
): EngineeringProject {
  const alternative = (project.alternatives ?? []).find((item) => item.id === alternativeId);
  if (!alternative) return project;

  const timestamp = now ?? new Date().toISOString();
  const trimmedReason = reason?.trim();
  const defaultReason =
    alternative.fitsConstraintsBecause[0] ??
    `Selected "${alternative.name}" because it better fits the stated constraints.`;
  const originalBlueprint = project.originalBlueprint ?? project.blueprint ?? null;

  const base: EngineeringProject = {
    ...project,
    blueprint: cloneBlueprint(alternative.blueprint),
    originalBlueprint,
    complexity: alternative.blueprint.estimatedDifficulty,
    selectedAlternative: {
      alternativeId: alternative.id,
      alternativeName: alternative.name,
      selectedAt: timestamp,
      reason: (trimmedReason && trimmedReason.length > 0 ? trimmedReason : defaultReason).slice(0, 600),
    },
    compatibility: null,
    updatedAt: timestamp,
  };
  const next = recomputeProjectEngineering(base, timestamp);
  assertNoIntroducedIncompatibility(project, next, "alternative");
  return next;
}

/** Switch back from an alternative to the preserved original blueprint. */
export function restoreOriginalProjectDesign(
  project: EngineeringProject,
  now?: string,
): EngineeringProject {
  if (!project.originalBlueprint) return project;
  const timestamp = now ?? new Date().toISOString();
  const base: EngineeringProject = {
    ...project,
    blueprint: cloneBlueprint(project.originalBlueprint),
    complexity: project.originalBlueprint.estimatedDifficulty,
    selectedAlternative: null,
    compatibility: null,
    updatedAt: timestamp,
  };
  return recomputeProjectEngineering(base, timestamp);
}

/* -------------------------------------------------------------------------- */
/* Component selection, compatibility, and replacement history (Phase 3)     */
/* -------------------------------------------------------------------------- */

function catalogById(catalogComponentId: string | null | undefined): CatalogComponent | null {
  if (!catalogComponentId) return null;
  return CATALOG_COMPONENTS.find((component) => component.id === catalogComponentId) ?? null;
}

function incompatibilityKey(result: NonNullable<EngineeringProject["compatibility"]>["results"][number]): string {
  const components = result.components
    .map((item) => item.id)
    .sort()
    .join(",");
  return `${result.ruleId}|${components}`;
}

/**
 * Reject an update that introduces a known incompatibility which was not
 * already present in the previous compatibility report. Existing unrelated
 * conflicts and unknown checks are not treated as new failures.
 */
export function assertNoIntroducedIncompatibility(
  previous: EngineeringProject,
  next: EngineeringProject,
  subject = "change",
): void {
  if (!next.compatibility) return;
  const previousKeys = new Set(
    (previous.compatibility?.results ?? [])
      .filter((result) => result.status === "incompatible")
      .map(incompatibilityKey),
  );
  const introduced = next.compatibility.results.filter(
    (result) => result.status === "incompatible" && !previousKeys.has(incompatibilityKey(result)),
  );
  if (introduced.length === 0) return;
  const details = introduced
    .slice(0, 3)
    .map((result) => `${result.title}: ${result.explanation || result.summary}`)
    .join(" ");
  throw new Error(
    `This ${subject} is incompatible and was not applied. ${details} The original project is unchanged; choose a compatible option.`,
  );
}

/** Recompute compatibility and feasibility after a component or blueprint change. */
function recomputeProjectEngineering(project: EngineeringProject, timestamp: string): EngineeringProject {
  if (!project.blueprint) {
    return { ...project, compatibility: null, updatedAt: timestamp };
  }
  const compatibility = computeProjectCompatibility(project, timestamp);
  const withCompatibility: EngineeringProject = { ...project, compatibility };
  const feasibility = computeProjectFeasibility(withCompatibility, timestamp);
  const next: EngineeringProject = {
    ...withCompatibility,
    feasibility,
    recommendedSimulationId: recommendSimulationId(withCompatibility),
    updatedAt: timestamp,
  };
  return { ...next, status: refreshProjectStatus(next) };
}

function snapshotComponents(components: ReadonlyArray<ProjectComponent>): unknown[] {
  return JSON.parse(JSON.stringify(components)) as unknown[];
}

function appendHistory(
  project: EngineeringProject,
  record: Omit<ComponentChangeRecord, "id">,
): ComponentChangeRecord[] {
  const existing = project.componentHistory ?? [];
  const entry: ComponentChangeRecord = {
    ...record,
    id: `change-${record.timestamp}-${existing.length + 1}`,
  };
  return [...existing, entry].slice(-50);
}

function syncSubsystemMembership(
  subsystems: ProjectSubsystem[],
  components: ProjectComponent[],
): ProjectSubsystem[] {
  const subsystemIds = new Set(subsystems.map((subsystem) => subsystem.id));
  const componentById = new Map(components.map((component) => [component.id, component]));
  const assigned = new Map<string, string>();
  for (const component of components) {
    if (component.subsystemId && subsystemIds.has(component.subsystemId)) {
      assigned.set(component.id, component.subsystemId);
    }
  }
  return subsystems.map((subsystem) => {
    const kept = (subsystem.componentIds ?? []).filter((id) => {
      const component = componentById.get(id);
      if (!component) return false;
      // An explicit null assignment means the student unassigned this part.
      if (component.subsystemId === null) return false;
      const assignedSubsystem = assigned.get(id);
      return assignedSubsystem == null || assignedSubsystem === subsystem.id;
    });
    const additions = components
      .filter((component) => assigned.get(component.id) === subsystem.id && !kept.includes(component.id))
      .map((component) => component.id);
    return { ...subsystem, componentIds: [...kept, ...additions] };
  });
}

function withUpdatedComponents(
  project: EngineeringProject,
  nextComponents: ProjectComponent[],
  timestamp: string,
  record: Omit<ComponentChangeRecord, "id">,
): EngineeringProject {
  const blueprint = project.blueprint!;
  const validIds = new Set(nextComponents.map((component) => component.id));
  const nextBlueprint: EngineeringBlueprint = {
    ...blueprint,
    components: nextComponents,
    subsystems: syncSubsystemMembership(blueprint.subsystems ?? [], nextComponents),
    stages: (blueprint.stages ?? []).map((stage) => ({
      ...stage,
      requiredComponents: stage.requiredComponents.filter((id) => validIds.has(id)),
    })),
  };
  const base: EngineeringProject = {
    ...project,
    blueprint: nextBlueprint,
    componentHistory: appendHistory(project, record),
  };
  return recomputeProjectEngineering(base, timestamp);
}

function nextCatalogComponentId(catalogId: string, existingIds: Set<string>): string {
  const base = `cat-${catalogId}`.slice(0, 52);
  let id = base;
  let suffix = 2;
  while (existingIds.has(id)) {
    id = `${base}-${suffix}`;
    suffix += 1;
  }
  return id;
}

function normalizeName(value: string): string {
  return value.trim().toLowerCase();
}

export interface ComponentDependents {
  /** Other components that rely on the component. */
  componentIds: string[];
  /** Plain-language reasons the component matters to the rest of the design. */
  reasons: string[];
}

/**
 * Find components, stages, or system roles that rely on a selected component.
 * Used to warn the student before an accidental deletion.
 */
export function getComponentDependents(
  project: EngineeringProject,
  componentId: string,
): ComponentDependents {
  const blueprint = project.blueprint;
  if (!blueprint) return { componentIds: [], reasons: [] };
  const components = blueprint.components ?? [];
  const target = components.find((component) => component.id === componentId);
  if (!target) return { componentIds: [], reasons: [] };

  const affected = new Set<string>();
  const reasons: string[] = [];
  const targetNames = new Set<string>([normalizeName(target.name)]);
  const targetCatalog = catalogById(target.catalogComponentId);
  if (targetCatalog) {
    targetNames.add(normalizeName(targetCatalog.name));
    for (const alias of targetCatalog.aliases) targetNames.add(normalizeName(alias));
  }

  for (const other of components) {
    if (other.id === componentId) continue;
    const supports = (other.supportingComponents ?? []).some((name) =>
      targetNames.has(normalizeName(name)),
    );
    if (supports) {
      affected.add(other.id);
      reasons.push(`"${other.name}" lists "${target.name}" as a supporting component.`);
    }
  }

  for (const stage of blueprint.stages ?? []) {
    if (stage.requiredComponents.includes(componentId)) {
      reasons.push(`Build stage "${stage.title}" lists "${target.name}" as a required component.`);
    }
  }

  const linked = components
    .map((component) => ({ component, catalog: catalogById(component.catalogComponentId) }))
    .filter((entry): entry is { component: ProjectComponent; catalog: CatalogComponent } => entry.catalog != null);
  const roleOf = (entry: { catalog: CatalogComponent }) => getComponentRole(entry.catalog.category);

  if (targetCatalog) {
    const targetRole = getComponentRole(targetCatalog.category);
    if (targetRole === "controller") {
      const otherControllers = linked.filter(
        (entry) => entry.component.id !== componentId && roleOf(entry) === "controller",
      );
      const peripherals = linked.filter(
        (entry) =>
          entry.component.id !== componentId &&
          ["sensor", "communication", "motor-driver", "servo"].includes(roleOf(entry)),
      );
      if (otherControllers.length === 0 && peripherals.length > 0) {
        for (const entry of peripherals) affected.add(entry.component.id);
        reasons.push(
          `${peripherals.length} other component(s) need a controller to connect to, and this is the only controller selected.`,
        );
      }
    } else if (targetRole === "power-source" || targetRole === "regulator") {
      const otherProviders = linked.filter(
        (entry) =>
          entry.component.id !== componentId &&
          ["power-source", "regulator"].includes(roleOf(entry)),
      );
      const consumers = linked.filter(
        (entry) =>
          entry.component.id !== componentId &&
          !["power-source", "regulator", "passive", "mechanical", "other"].includes(roleOf(entry)),
      );
      if (otherProviders.length === 0 && consumers.length > 0) {
        for (const entry of consumers) affected.add(entry.component.id);
        reasons.push(
          `${consumers.length} other component(s) need power, and this is the only power source or regulator selected.`,
        );
      }
    } else if (targetRole === "motor-driver") {
      const otherDrivers = linked.filter(
        (entry) => entry.component.id !== componentId && roleOf(entry) === "motor-driver",
      );
      const motors = linked.filter(
        (entry) =>
          entry.component.id !== componentId && ["motor", "servo"].includes(roleOf(entry)),
      );
      if (otherDrivers.length === 0 && motors.length > 0) {
        for (const entry of motors) affected.add(entry.component.id);
        reasons.push(
          `${motors.length} motor(s) need a driver, and this is the only motor driver selected.`,
        );
      }
    }
  }

  return { componentIds: Array.from(affected), reasons: Array.from(new Set(reasons)) };
}

/**
 * Link an existing project component to a catalog record. Does not change its
 * subsystem, quantity, or custom purpose.
 */
export function selectCatalogComponentForProject(
  project: EngineeringProject,
  projectComponentId: string,
  catalogComponentId: string,
  now?: string,
): EngineeringProject {
  if (!project.blueprint) throw new Error("Generate a blueprint before selecting components.");
  const catalog = catalogById(catalogComponentId);
  if (!catalog) throw new Error("That catalog component was not found.");
  const existing = project.blueprint.components.find((component) => component.id === projectComponentId);
  if (!existing) throw new Error("That project component was not found.");

  const timestamp = now ?? new Date().toISOString();
  const nextComponents = project.blueprint.components.map((component) =>
    component.id === projectComponentId ? applyCatalogToComponent(component, catalog) : component,
  );
  const summary = existing.catalogComponentId
    ? `Replaced ${existing.name} with catalog part ${catalog.name}.`
    : `Linked ${existing.name} to catalog part ${catalog.name}.`;
  return withUpdatedComponents(project, nextComponents, timestamp, {
    kind: "select-catalog-component",
    summary,
    timestamp,
    previousComponents: snapshotComponents(project.blueprint.components),
    nextComponents: snapshotComponents(nextComponents),
    alternativeId: null,
  });
}

export interface AddCatalogComponentOptions {
  subsystemId?: string | null;
  purpose?: string;
  quantity?: number;
  now?: string;
}

/** Add a catalog part to the project as a new component. */
export function addCatalogComponentToProject(
  project: EngineeringProject,
  catalogComponentId: string,
  options: AddCatalogComponentOptions = {},
): EngineeringProject {
  if (!project.blueprint) throw new Error("Generate a blueprint before adding components.");
  const catalog = catalogById(catalogComponentId);
  if (!catalog) throw new Error("That catalog component was not found.");
  const subsystemId = options.subsystemId ?? null;
  if (subsystemId && !project.blueprint.subsystems.some((subsystem) => subsystem.id === subsystemId)) {
    throw new Error("That subsystem was not found in this project.");
  }
  const quantity = Math.max(1, Math.round(options.quantity ?? 1));
  const timestamp = options.now ?? new Date().toISOString();
  const existingIds = new Set(project.blueprint.components.map((component) => component.id));
  const id = nextCatalogComponentId(catalog.id, existingIds);
  const added = createProjectComponentFromCatalog({
    id,
    catalog,
    subsystemId,
    purpose: options.purpose,
    quantity,
  });
  const nextComponents = [...project.blueprint.components, added];
  return withUpdatedComponents(project, nextComponents, timestamp, {
    kind: "add-component",
    summary: `Added ${catalog.name} from the catalog${subsystemId ? " to a subsystem" : ""}.`,
    timestamp,
    previousComponents: snapshotComponents(project.blueprint.components),
    nextComponents: snapshotComponents(nextComponents),
    alternativeId: null,
  });
}

/**
 * Remove a project component. If other components or stages depend on it,
 * removal is refused unless `force` is true. Call getComponentDependents first
 * to show the student a warning.
 */
export function removeProjectComponent(
  project: EngineeringProject,
  componentId: string,
  options: { force?: boolean; now?: string } = {},
): EngineeringProject {
  if (!project.blueprint) return project;
  const target = project.blueprint.components.find((component) => component.id === componentId);
  if (!target) return project;
  const dependents = getComponentDependents(project, componentId);
  if (dependents.reasons.length > 0 && !options.force) return project;

  const timestamp = options.now ?? new Date().toISOString();
  const nextComponents = project.blueprint.components.filter((component) => component.id !== componentId);
  const forceNote = dependents.reasons.length > 0 ? " (forced removal despite dependents)" : "";
  return withUpdatedComponents(project, nextComponents, timestamp, {
    kind: "remove-component",
    summary: `Removed ${target.name}${forceNote}.`,
    timestamp,
    previousComponents: snapshotComponents(project.blueprint.components),
    nextComponents: snapshotComponents(nextComponents),
    alternativeId: null,
  });
}

/** Assign a component to a subsystem, or pass null to leave it unassigned. */
export function assignComponentToSubsystem(
  project: EngineeringProject,
  componentId: string,
  subsystemId: string | null,
  now?: string,
): EngineeringProject {
  if (!project.blueprint) throw new Error("Generate a blueprint before assigning components.");
  const component = project.blueprint.components.find((item) => item.id === componentId);
  if (!component) throw new Error("That project component was not found.");
  if (subsystemId && !project.blueprint.subsystems.some((subsystem) => subsystem.id === subsystemId)) {
    throw new Error("That subsystem was not found in this project.");
  }
  const timestamp = now ?? new Date().toISOString();
  const nextComponents = project.blueprint.components.map((item) =>
    item.id === componentId ? { ...item, subsystemId } : item,
  );
  const subsystem = subsystemId
    ? project.blueprint.subsystems.find((item) => item.id === subsystemId)
    : null;
  return withUpdatedComponents(project, nextComponents, timestamp, {
    kind: "assign-subsystem",
    summary: subsystem
      ? `Assigned ${component.name} to subsystem "${subsystem.name}".`
      : `Removed ${component.name} from its subsystem assignment.`,
    timestamp,
    previousComponents: snapshotComponents(project.blueprint.components),
    nextComponents: snapshotComponents(nextComponents),
    alternativeId: null,
  });
}

/**
 * Apply a deterministic compatibility alternative that the student explicitly
 * selected. Updates components, subsystems, compatibility, and feasibility,
 * and stores the previous configuration in component history.
 */
export function applyComponentAlternative(
  project: EngineeringProject,
  alternativeId: string,
  now?: string,
): EngineeringProject {
  if (!project.blueprint) throw new Error("Generate a blueprint before applying a compatibility change.");
  const timestamp = now ?? new Date().toISOString();
  const report = project.compatibility ?? computeProjectCompatibility(project, timestamp);
  const alternative = report?.alternatives.find((item) => item.id === alternativeId);
  if (!alternative) {
    throw new Error("That recommendation is no longer available. Re-run the compatibility check and try again.");
  }
  if (!alternative.actionable || alternative.operations.length === 0) {
    throw new Error("This recommendation only lists information needed; it cannot be applied as a design change.");
  }

  const catalogMap = new Map(CATALOG_COMPONENTS.map((component) => [component.id, component]));
  let nextComponents = applyAlternativeOperations(
    project.blueprint.components,
    alternative.operations,
    catalogMap,
    (catalogId) => `cat-${catalogId}`.slice(0, 52),
  );
  const validSubsystemIds = new Set(project.blueprint.subsystems.map((subsystem) => subsystem.id));
  nextComponents = nextComponents.map((component) =>
    component.subsystemId && !validSubsystemIds.has(component.subsystemId)
      ? { ...component, subsystemId: null }
      : component,
  );

  return withUpdatedComponents(project, nextComponents, timestamp, {
    kind: "apply-alternative",
    summary: `Applied recommendation: ${alternative.title}.`,
    timestamp,
    previousComponents: snapshotComponents(project.blueprint.components),
    nextComponents: snapshotComponents(nextComponents),
    alternativeId: alternative.id,
    resolvedIssueIds: [alternative.issueResultId],
  });
}

function isProjectComponentLike(value: unknown): value is ProjectComponent {
  if (!value || typeof value !== "object") return false;
  const component = value as Record<string, unknown>;
  return (
    typeof component.id === "string" &&
    component.id.trim().length > 0 &&
    typeof component.name === "string" &&
    component.name.trim().length > 0 &&
    typeof component.category === "string" &&
    (COMPONENT_CATEGORIES as readonly string[]).includes(component.category) &&
    typeof component.quantity === "number" &&
    Number.isFinite(component.quantity) &&
    component.quantity >= 1 &&
    typeof component.purpose === "string" &&
    (component.estimatedCost === null ||
      (typeof component.estimatedCost === "number" && Number.isFinite(component.estimatedCost))) &&
    Array.isArray(component.specifications) &&
    component.specifications.every((item) => typeof item === "string") &&
    Array.isArray(component.compatibilityRequirements) &&
    component.compatibilityRequirements.every((item) => typeof item === "string") &&
    typeof component.verificationStatus === "string" &&
    (VERIFICATION_STATUSES as readonly string[]).includes(component.verificationStatus)
  );
}

/** Restore the component configuration saved with an earlier history record. */
export function restoreComponentHistory(
  project: EngineeringProject,
  historyId: string,
  now?: string,
): EngineeringProject {
  if (!project.blueprint) return project;
  const record = (project.componentHistory ?? []).find((item) => item.id === historyId);
  if (!record) return project;
  if (!Array.isArray(record.previousComponents) || !record.previousComponents.every(isProjectComponentLike)) {
    return project;
  }

  const timestamp = now ?? new Date().toISOString();
  const validSubsystemIds = new Set(project.blueprint.subsystems.map((subsystem) => subsystem.id));
  const restoredComponents = (record.previousComponents as ProjectComponent[]).map((component) => {
    const clone = JSON.parse(JSON.stringify(component)) as ProjectComponent;
    return {
      ...clone,
      subsystemId:
        clone.subsystemId && validSubsystemIds.has(clone.subsystemId) ? clone.subsystemId : null,
    };
  });

  return withUpdatedComponents(project, restoredComponents, timestamp, {
    kind: "restore-history",
    summary: `Restored components from: ${record.summary}`,
    timestamp,
    previousComponents: snapshotComponents(project.blueprint.components),
    nextComponents: snapshotComponents(restoredComponents),
    alternativeId: null,
  });
}

/** Re-run compatibility and feasibility without changing any selection. */
export function rerunProjectCompatibility(project: EngineeringProject, now?: string): EngineeringProject {
  if (!project.blueprint) return project;
  return recomputeProjectEngineering(project, now ?? new Date().toISOString());
}

/* -------------------------------------------------------------------------- */
/* Progress and next-step guidance                                            */
/* -------------------------------------------------------------------------- */

export interface ProjectProgress {
  hasBlueprint: boolean;
  completedStages: number;
  totalStages: number;
  /** 0-100 */
  percent: number;
}

export function getProjectProgress(project: EngineeringProject): ProjectProgress {
  const stages = project.blueprint?.stages ?? [];
  const totalStages = stages.length;
  const completedStages = stages.filter((stage) => stage.status === "completed").length;
  return {
    hasBlueprint: project.blueprint != null,
    completedStages,
    totalStages,
    percent: totalStages === 0 ? 0 : Math.round((completedStages / totalStages) * 100),
  };
}

export type NextActionKind =
  | "generate-blueprint"
  | "start-stage"
  | "continue-stage"
  | "complete";

export interface NextRecommendedAction {
  kind: NextActionKind;
  title: string;
  description: string;
  stageId?: string;
}

/** Tell the student clearly what to do next in the workspace. */
export function getNextRecommendedAction(project: EngineeringProject): NextRecommendedAction {
  const blueprint = project.blueprint;
  if (!blueprint) {
    return {
      kind: "generate-blueprint",
      title: "Generate your blueprint",
      description:
        "Your idea is interpreted. Generate a preliminary blueprint to see components, build stages, and a feasibility check.",
    };
  }

  const inProgressIndex = blueprint.stages.findIndex((stage) => stage.status === "in-progress");
  if (inProgressIndex >= 0) {
    const stage = blueprint.stages[inProgressIndex];
    return {
      kind: "continue-stage",
      title: `Continue stage ${inProgressIndex + 1}: ${stage.title}`,
      description:
        stage.completionCriteria[0] != null
          ? `Finish when: ${stage.completionCriteria[0]}`
          : stage.description,
      stageId: stage.id,
    };
  }

  const notStartedIndex = blueprint.stages.findIndex((stage) => stage.status === "not-started");
  if (notStartedIndex >= 0) {
    const stage = blueprint.stages[notStartedIndex];
    return {
      kind: "start-stage",
      title: `Start stage ${notStartedIndex + 1}: ${stage.title}`,
      description:
        stage.completionCriteria[0] != null
          ? `Finish when: ${stage.completionCriteria[0]}`
          : stage.description,
      stageId: stage.id,
    };
  }

  return {
    kind: "complete",
    title: "All build stages are complete",
    description:
      "Record your test results, note what changed from the blueprint, and write a short summary of what you learned.",
  };
}

/* -------------------------------------------------------------------------- */
/* Assistant context                                                          */
/* -------------------------------------------------------------------------- */

/**
 * Build the compact project snapshot sent with each assistant question.
 * The feasibility inputs travel with it so the assistant route can run
 * deterministic what-if checks without database access.
 */
function clip(value: string | null | undefined, max: number): string {
  return (value ?? "").slice(0, max);
}

/** Recent Phase 5/6 records used by the stage workspace chat. */
export function buildAssistantWorkflowContext(project: EngineeringProject): AssistantWorkflowContext {
  const workspace = ensureBuildWorkspace(project);
  const tasks = [...(project.buildBlueprint?.tasks ?? [])]
    .filter((task) => task.status !== "completed")
    .slice(0, 20);
  const descending = <T,>(items: T[], getDate: (item: T) => string | null | undefined): T[] =>
    [...items].sort((a, b) => Date.parse(getDate(b) ?? "") - Date.parse(getDate(a) ?? ""));

  return {
    activeTasks: tasks.map((task) => ({
      id: clip(task.id, 140),
      title: clip(task.title, 200),
      status: clip(task.status, 30),
      purpose: clip(task.purpose, 500),
      missingInformation: (task.missingInformation ?? []).slice(0, 8).map((item) => clip(item, 300)),
    })),
    recentMeasurements: descending(workspace.measurements, (item) => item.timestamp)
      .slice(0, 8)
      .map((item) => ({
        name: clip(item.name, 200),
        value: item.value,
        unit: clip(item.unit, 40),
        valueKind: clip(item.valueKind, 40),
        mode: clip(item.mode, 40),
        conditions: clip(item.conditions, 500),
        recordedAt: clip(item.timestamp, 40),
      })),
    recentTests: descending(workspace.tests, (item) => item.updatedAt)
      .slice(0, 8)
      .map((item) => ({
        name: clip(item.name, 200),
        objective: clip(item.objective, 600),
        status: clip(item.status, 30),
        resultStatus: item.result ? clip(item.result.status, 30) : null,
        actualResults: item.result ? clip(item.result.actualResults, 900) : null,
        conclusions: item.result ? clip(item.result.conclusions, 900) : null,
        nextSteps: item.result ? clip(item.result.nextSteps, 900) : null,
      })),
    recentExperiments: descending(project.experiments ?? [], (item) => item.updatedAt)
      .slice(0, 5)
      .map((item) => ({
        name: clip(item.name, 200),
        simulationName: clip(item.simulationName, 160),
        modelVersion: clip(item.modelVersion, 60),
        outputs: (item.result?.outputs ?? []).slice(0, 12).map((output) => ({
          label: clip(output.label, 160),
          value:
            typeof output.value === "string" ? clip(output.value, 200) : output.value,
          unit: clip(output.unit, 40),
        })),
        assumptions: (item.assumptions ?? []).slice(0, 8).map((entry) => clip(entry, 300)),
        limitations: (item.limitations ?? []).slice(0, 8).map((entry) => clip(entry, 300)),
        createdAt: clip(item.createdAt, 40),
      })),
    openIssues: descending(
      workspace.issues.filter((issue) => issue.status === "open" || issue.status === "investigating"),
      (item) => item.updatedAt,
    )
      .slice(0, 8)
      .map((item) => ({
        title: clip(item.title, 200),
        description: clip(item.description, 900),
        severity: clip(item.severity, 30),
        status: clip(item.status, 30),
        evidence: clip(item.evidence, 900),
      })),
    recentBuildLogs: descending(workspace.buildLog, (item) => item.occurredAt)
      .slice(0, 5)
      .map((item) => ({
        workPerformed: clip(item.workPerformed, 900),
        changesMade: clip(item.changesMade, 900),
        observations: clip(item.observations, 900),
        unexpectedProblems: clip(item.unexpectedProblems, 900),
        occurredAt: clip(item.occurredAt, 40),
      })),
    recentRevisions: descending(workspace.revisions, (item) => item.createdAt)
      .slice(0, 5)
      .map((item) => ({
        title: clip(item.title, 200),
        summary: clip(item.summary, 900),
        kind: clip(item.kind, 40),
        createdAt: clip(item.createdAt, 40),
      })),
    openTroubleshooting: (project.troubleshootingHistory ?? [])
      .filter((record) => record.status === "open")
      .slice(0, 5)
      .map((record) => ({
        problem: clip(record.problem, 600),
        status: clip(record.status, 30),
        subsystemName: record.subsystemName ? clip(record.subsystemName, 120) : null,
      })),
  };
}

export function buildAssistantContext(project: EngineeringProject): AssistantProjectContext {
  const blueprint = project.blueprint;
  const componentNames = new Map(
    (blueprint?.components ?? []).map((component) => [component.id, component.name]),
  );
  const subsystemNames = new Map(
    (blueprint?.subsystems ?? []).map((subsystem) => [subsystem.id, subsystem.name]),
  );
  const feasibility = project.feasibility ?? (blueprint ? computeProjectFeasibility(project) : null);
  const compatibilityReport =
    project.compatibility ?? (blueprint ? computeProjectCompatibility(project) : null);
  const compatibilityAssessment = compatibilityReport ? assessCompatibility(compatibilityReport) : null;
  const compatibility =
    compatibilityReport && compatibilityAssessment
      ? {
          status: compatibilityAssessment.status,
          summary: compatibilityReport.summary,
          summaryText: compatibilityAssessment.summaryText,
          results: compatibilityReport.results.slice(0, 80).map((result) => ({
            id: result.id,
            status: result.status,
            dimension: result.dimension,
            ruleId: result.ruleId,
            title: result.title,
            summary: result.summary,
            explanation: result.explanation,
            components: result.components.map((component) => component.name),
            nextSteps: result.nextSteps,
          })),
          alternatives: compatibilityReport.alternatives.slice(0, 30).map((alternative) => ({
            id: alternative.id,
            kind: alternative.kind,
            title: alternative.title,
            summary: alternative.summary,
            actionable: alternative.actionable,
            simulatedIssueStatus: alternative.simulatedIssueStatus,
          })),
          unmatchedComponentNames: compatibilityReport.unmatchedComponents.map(
            (item) => item.componentName,
          ),
          missingSpecifications: compatibilityReport.missingSpecifications.map((item) => ({
            componentName: item.componentName,
            missing: item.missing,
          })),
          supportingComponents: compatibilityReport.supportingComponents.map((item) => ({
            name: item.name,
            neededBy: item.neededBy,
            presentInProject: item.presentInProject,
          })),
          recentChanges: (project.componentHistory ?? []).slice(-10).map((record) => ({
            summary: record.summary,
            timestamp: record.timestamp,
          })),
        }
      : null;
  const analysis = project.engineeringAnalysis ?? null;
  const selectedAlternative = project.selectedAlternative ?? null;
  const selectedAlternativeRecord = selectedAlternative
    ? (project.alternatives ?? []).find((item) => item.id === selectedAlternative.alternativeId) ?? null
    : null;

  return {
    projectId: project.id,
    title: project.title,
    discipline: project.discipline,
    experienceLevel: project.experienceLevel,
    summary: project.description,
    objective: project.objective,
    budget: project.budget,
    availableTimeHours: project.availableTime.totalHours,
    subsystems: (blueprint?.subsystems ?? []).map((subsystem) => ({
      name: subsystem.name,
      function: subsystem.function,
      purpose: subsystem.purpose,
      dependencies: (subsystem.dependencies ?? []).map(
        (id) => subsystemNames.get(id) ?? id,
      ),
      componentNames: (subsystem.componentIds ?? [])
        .map((id) => componentNames.get(id))
        .filter((name): name is string => Boolean(name)),
      completionCriteria: subsystem.completionCriteria ?? [],
      majorChallenges: subsystem.majorChallenges ?? [],
    })),
    components: (blueprint?.components ?? []).map((component) => ({
      name: component.name,
      category: component.category,
      quantity: component.quantity,
      estimatedCost: component.estimatedCost,
      purpose: component.purpose,
      verificationStatus: component.verificationStatus,
      compatibilityRequirements: component.compatibilityRequirements,
      whyNeeded: component.whyNeeded,
      subsystemName: component.subsystemId
        ? (subsystemNames.get(component.subsystemId) ?? null)
        : null,
      specifications: component.specifications,
      supportingComponents: component.supportingComponents ?? [],
    })),
    stages: (blueprint?.stages ?? []).map((stage) => ({
      title: stage.title,
      description: stage.description,
      status: stage.status,
      completionCriteria: stage.completionCriteria,
      estimatedDurationHours: stage.estimatedDurationHours,
      requiredComponentNames: stage.requiredComponents
        .map((id) => componentNames.get(id))
        .filter((name): name is string => Boolean(name)),
    })),
    safetyNotes: blueprint?.safetyNotes ?? [],
    unverifiedItems: blueprint?.unverifiedItems ?? [],
    feasibility: feasibility
      ? {
          overallStatus: feasibility.overallAssessment.status,
          summary: feasibility.overallAssessment.summary,
          recommendations: feasibility.recommendations,
        }
      : null,
    feasibilityInput: buildFeasibilityInput(project),
    originalIdea: project.originalIdea,
    projectMode: project.projectMode ?? "individual",
    availableTools: project.availableTools,
    availableMaterials: project.availableMaterials,
    availableSoftware: project.availableSoftware ?? [],
    engineeringAnalysis: analysis
      ? {
          requirements: analysis.requirements,
          disciplines: analysis.disciplines,
          challenges: analysis.challenges,
        }
      : null,
    dependencies: (blueprint?.dependencyDetails ?? []).map((dependency) => ({
      subsystem: subsystemNames.get(dependency.subsystemId) ?? dependency.subsystemId,
      dependsOn: subsystemNames.get(dependency.dependsOnId) ?? dependency.dependsOnId,
      description: dependency.description,
      ifUnavailable: dependency.ifUnavailable,
    })),
    alternatives: (project.alternatives ?? []).map((item) => ({
      id: item.id,
      name: item.name,
      summary: item.summary,
    })),
    selectedAlternative: selectedAlternative
      ? {
          alternativeName: selectedAlternative.alternativeName,
          reason: selectedAlternative.reason,
          capabilitiesLost: selectedAlternativeRecord?.capabilitiesLost ?? [],
          capabilitiesPreserved: selectedAlternativeRecord?.capabilitiesPreserved ?? [],
        }
      : null,
    learning: feasibility?.skillAssessment
      ? {
          skillsToLearn: feasibility.skillAssessment.skillsToLearn,
          difficultConcepts: feasibility.skillAssessment.difficultConcepts,
          prerequisites: feasibility.skillAssessment.prerequisites,
        }
      : null,
    compatibility,
    buildPlan: buildBuildPlanAssistantContext(project),
    workflow: buildAssistantWorkflowContext(project),
  };
}

/** Status label helper for the workspace alternatives summary. */
export function isConstraintConflict(status: OverallStatus): boolean {
  return status === "not-feasible" || status === "feasible-with-caveats";
}
