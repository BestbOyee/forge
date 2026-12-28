import type { CatalogComponent, ComponentRole } from "@/types/catalog";
import type { ProjectCompatibilityReport } from "@/types/compatibility";
import type {
  EngineeringAnalysis,
  EngineeringBlueprint,
  ExperienceLevel,
  ProjectComponent,
  ProjectStage,
  ProjectSubsystem,
  SafetyStatus,
} from "@/types/engineering";
import type { EngineeringProject } from "@/types/project";
import type {
  BlueprintArchitectureComponent,
  BlueprintArchitectureRelationship,
  BlueprintArchitectureSection,
  BlueprintFinalIntegrationSection,
  BlueprintIntegrationConnection,
  BlueprintOverview,
  BlueprintResourceLine,
  BlueprintResourceSection,
  BlueprintStage,
  BlueprintTestItem,
  BlueprintTestingSection,
  BuildBlueprint,
  BuildTask,
  BuildTaskStatus,
  LearningRequirement,
  TaskDocumentationBasis,
  TaskResource,
  TaskVerification,
} from "@/types/blueprint";
import { CATALOG_COMPONENTS, getCatalogComponent } from "@/lib/catalog/data";
import { formatSpecNumber, buildSpecRows, CATALOG_VERIFICATION_LABELS } from "@/lib/catalog/format";
import { evaluateProjectCompatibility } from "@/lib/engineering/compatibility";
import {
  cleanResourceList,
  findMissingResources,
  resourceMatches,
} from "@/lib/engineering/components/matching";
import { summarizeComponentCosts } from "@/lib/engineering/calculations/money";
import {
  attachLearningToTasks,
  buildLearningPathway,
  catalogRoleForComponent,
  type LearningContext,
} from "./learning";
import { computeTaskStatuses, tasksToDependencies, validateTaskDependencies } from "./dependencies";

/* -------------------------------------------------------------------------- */
/* Small helpers                                                              */
/* -------------------------------------------------------------------------- */

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

export function formatEstimatedDuration(hours: number | null): string {
  if (hours == null || !Number.isFinite(hours) || hours <= 0) return "Not estimated";
  if (hours < 1) return `About ${Math.max(5, Math.round(hours * 60))} min`;
  if (hours < 24) return `About ${round1(hours)} hour${round1(hours) === 1 ? "" : "s"}`;
  const days = round1(hours / 8);
  return `About ${days} day${days === 1 ? "" : "s"} (${round1(hours)} h)`;
}

function sanitizeIdPart(value: string): string {
  return value.replace(/[^a-zA-Z0-9_-]+/g, "-").replace(/^-+|-+$/g, "") || "item";
}

function uniqueId(base: string, used: Set<string>, maxLength = 100): string {
  const trimmed = base.slice(0, maxLength);
  let id = trimmed;
  let suffix = 2;
  while (used.has(id)) {
    const suffixText = `-${suffix}`;
    id = `${trimmed.slice(0, maxLength - suffixText.length)}${suffixText}`;
    suffix += 1;
  }
  used.add(id);
  return id;
}

function uniqueStrings(items: ReadonlyArray<string>): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of items) {
    const trimmed = item.trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(trimmed);
  }
  return result;
}

function statusLabel(status: string): string {
  if (status === "compatible-with-conditions") return "compatible with conditions";
  if (status === "incompatible") return "incompatible";
  if (status === "unknown") return "unknown";
  if (status === "compatible") return "compatible";
  return status.replace(/-/g, " ");
}

/* -------------------------------------------------------------------------- */
/* Generation context                                                         */
/* -------------------------------------------------------------------------- */

interface BuildContext {
  project: EngineeringProject;
  blueprint: EngineeringBlueprint;
  analysis: EngineeringAnalysis | null;
  report: ProjectCompatibilityReport;
  components: ProjectComponent[];
  componentById: Map<string, ProjectComponent>;
  catalogByProjectId: Map<string, CatalogComponent | null>;
  roleByProjectId: Map<string, ComponentRole>;
  subsystemById: Map<string, ProjectSubsystem>;
  componentNames: Map<string, string>;
  catalog: Map<string, CatalogComponent>;
  experienceLevel: ExperienceLevel;
}

function makeContext(project: EngineeringProject, timestamp: string): BuildContext | null {
  const blueprint = project.blueprint;
  if (!blueprint) return null;
  const components = blueprint.components ?? [];
  const report =
    project.compatibility ??
    evaluateProjectCompatibility({
      projectId: project.id,
      title: project.title,
      components,
      subsystems: blueprint.subsystems ?? [],
      availableSoftware: project.availableSoftware ?? [],
      availableTools: project.availableTools ?? [],
      availableMaterials: project.availableMaterials ?? [],
      budget: project.budget,
      generatedAt: timestamp,
    });
  const catalogByProjectId = new Map<string, CatalogComponent | null>();
  const roleByProjectId = new Map<string, ComponentRole>();
  for (const component of components) {
    const catalog = getCatalogComponent(component.catalogComponentId);
    catalogByProjectId.set(component.id, catalog);
    roleByProjectId.set(component.id, catalogRoleForComponent(component, catalog));
  }
  return {
    project,
    blueprint,
    analysis: project.engineeringAnalysis ?? null,
    report,
    components,
    componentById: new Map(components.map((component) => [component.id, component])),
    catalogByProjectId,
    roleByProjectId,
    subsystemById: new Map((blueprint.subsystems ?? []).map((subsystem) => [subsystem.id, subsystem])),
    componentNames: new Map(components.map((component) => [component.id, component.name])),
    catalog: new Map(CATALOG_COMPONENTS.map((component) => [component.id, component])),
    experienceLevel: project.experienceLevel,
  };
}

/* -------------------------------------------------------------------------- */
/* Component documentation + spec helpers                                     */
/* -------------------------------------------------------------------------- */

const SPEC_ROW_IDS = new Set([
  "supplyVoltage",
  "logicVoltage",
  "logicTolerant5V",
  "currentDrawTypical",
  "currentDrawMax",
  "peakCurrent",
  "outputVoltage",
  "outputCurrentMax",
  "outputCurrentPeak",
  "inputVoltage",
  "motorSupplyVoltage",
  "perChannelContinuousCurrent",
  "perChannelPeakCurrent",
  "channels",
  "maxCurrentPerIoPin",
  "pwmPins",
  "analogPins",
  "digitalPins",
  "protocols",
  "i2cAddresses",
  "nominalVoltage",
  "voltageRange",
  "capacityMah",
  "continuousDischargeCurrent",
  "peakDischargeCurrent",
  "chargeVoltageMax",
  "chargeCurrentMax",
  "chemistry",
  "connector",
  "shaftDiameterMm",
  "shaftType",
  "shaftLengthMm",
  "supportedBoreMm",
  "supportedShaftTypes",
  "boreDiameterMm",
  "noLoadSpeedRpm",
  "stallTorqueKgCm",
  "ratedTorqueKgCm",
  "gearRatio",
  "speedRpm",
  "massG",
  "mountingNote",
]);

interface SpecItem {
  id: string;
  label: string;
  value: string;
  verification: string;
}

function specItems(catalog: CatalogComponent, max = 6): SpecItem[] {
  return buildSpecRows(catalog)
    .filter((row) => SPEC_ROW_IDS.has(row.id) || row.id.startsWith("communicationNote-") || row.id.startsWith("regulatedOutput-"))
    .slice(0, max)
    .map((row) => ({
      id: row.id,
      label: row.label,
      value: row.value,
      verification: CATALOG_VERIFICATION_LABELS[row.verification],
    }));
}

function specSummary(catalog: CatalogComponent): string[] {
  return specItems(catalog, 8).map((item) => `${item.label}: ${item.value} (${item.verification})`);
}

function documentationNotesFor(component: ProjectComponent, catalog: CatalogComponent | null): string[] {
  if (!catalog) {
    return [
      `No catalog documentation is linked for "${component.name}". The physical part, its exact specifications, pinout, and limits are not verified in FORGE.`,
      "Exact pin numbers, connector pinouts, and wiring diagrams are not stored in FORGE; obtain the manufacturer documentation before connecting anything.",
    ];
  }
  const notes: string[] = [];
  const label = CATALOG_VERIFICATION_LABELS[catalog.verificationStatus];
  notes.push(
    `Catalog record: ${catalog.name}${catalog.manufacturer ? ` by ${catalog.manufacturer}` : ""}${catalog.model ? ` (model ${catalog.model})` : ""}. Verification status: ${label}.`,
  );
  if (catalog.sources.length > 0) {
    notes.push(
      `Sources: ${catalog.sources
        .slice(0, 3)
        .map((source) => `${source.publisher} — ${source.title}${source.url ? ` (${source.url})` : ""}`)
        .join("; ")}`,
    );
  } else {
    notes.push("The catalog record has no source link. Look up the manufacturer documentation before wiring.");
  }
  for (const note of catalog.verificationNotes.slice(0, 2)) {
    notes.push(`Verification note: ${note}`);
  }
  notes.push(
    "Exact pin numbers, connector pinouts, and wiring diagrams are not stored in FORGE; use the manufacturer documentation for those details.",
  );
  return notes;
}

function missingInfoForComponent(component: ProjectComponent, catalog: CatalogComponent | null, role: ComponentRole): string[] {
  const missing: string[] = [];
  if (!catalog) {
    missing.push(
      `"${component.name}" is not linked to a catalog record. Its voltage, current, logic, connector, and pin specifications are unverified; check the exact part datasheet.`,
    );
    return missing;
  }
  const electrical = catalog.specs.electrical;
  const power = catalog.specs.power;
  const mechanical = catalog.specs.mechanical;
  const communication = catalog.specs.communication;
  const fields: string[] = [];
  if (role === "controller") {
    if (!electrical?.supplyVoltage) fields.push("supply voltage");
    if (!electrical?.logicVoltage) fields.push("logic-level voltage");
    if (!(electrical?.digitalPins != null || electrical?.pwmPins != null || electrical?.analogPins != null)) fields.push("pin counts");
    if (!communication?.protocols || communication.protocols.length === 0) fields.push("supported protocols");
  } else if (role === "sensor") {
    if (!electrical?.supplyVoltage) fields.push("supply voltage");
    if (!electrical?.logicVoltage) fields.push("logic-level voltage");
    if (!communication?.protocols || communication.protocols.length === 0) fields.push("supported protocols");
  } else if (role === "communication") {
    if (!electrical?.supplyVoltage) fields.push("supply voltage");
    if (!electrical?.logicVoltage) fields.push("logic-level voltage");
    if (!communication?.protocols || communication.protocols.length === 0) fields.push("supported protocols");
  } else if (role === "power-source") {
    if (catalog.category === "battery") {
      if (!power?.nominalVoltage) fields.push("nominal voltage");
      if (!power?.capacityMah) fields.push("capacity");
      if (!power?.chargeVoltageMax) fields.push("maximum charge voltage");
      if (!power?.continuousDischargeCurrent) fields.push("continuous discharge current");
    } else {
      if (!electrical?.outputVoltage) fields.push("output voltage");
      if (!electrical?.outputCurrentMax) fields.push("continuous output current");
    }
  } else if (role === "regulator" || role === "charger") {
    if (!electrical?.inputVoltage) fields.push("input voltage range");
    if (!electrical?.outputVoltage) fields.push("output voltage");
    if (!electrical?.outputCurrentMax) fields.push("output current limit");
  } else if (role === "motor-driver") {
    if (!electrical?.motorSupplyVoltage) fields.push("motor supply range");
    if (!electrical?.perChannelContinuousCurrent) fields.push("continuous current per channel");
    if (!electrical?.perChannelPeakCurrent) fields.push("peak current per channel");
    if (!communication?.protocols || communication.protocols.length === 0) fields.push("supported control interfaces");
  } else if (role === "motor" || role === "servo") {
    if (!electrical?.supplyVoltage && !power?.nominalVoltage) fields.push("operating voltage");
    if (role === "motor" && !mechanical?.stallTorqueKgCm) fields.push("stall torque");
    if (role === "servo" && !mechanical?.ratedTorqueKgCm) fields.push("rated torque");
    if (!mechanical?.shaftDiameterMm && role === "motor") fields.push("shaft diameter");
  } else if (role === "wheel") {
    if (!mechanical?.supportedBoreMm || mechanical.supportedBoreMm.length === 0) fields.push("supported shaft/bore sizes");
    if (!mechanical?.supportedShaftTypes || mechanical.supportedShaftTypes.length === 0) fields.push("supported shaft types");
  } else if (role === "mechanical") {
    if (!mechanical) fields.push("dimensions or mounting data");
  } else if (role === "passive") {
    if (!electrical && !power && !mechanical && !communication) {
      fields.push("current, voltage, and connector ratings");
    }
  }
  if (catalog.sources.length === 0) fields.push("a source link");
  if (fields.length > 0) {
    missing.push(
      `Catalog record "${catalog.name}" does not list: ${uniqueStrings(fields).join(", ")}. Confirm these values in the manufacturer documentation before relying on them.`,
    );
  }
  return missing;
}

function documentationBasisFor(
  entries: ReadonlyArray<{ catalog: CatalogComponent | null; role: ComponentRole }>,
  scope: "component" | "verify" | "integration" | "stage" | "prepare" | "final-test",
): TaskDocumentationBasis {
  if (entries.length === 0) return scope === "verify" || scope === "integration" ? "project-plan" : "project-plan";
  const linked = entries.filter((entry): entry is { catalog: CatalogComponent; role: ComponentRole } => entry.catalog != null);
  if (linked.length === 0) return "unlinked";
  const verified = linked.filter((entry) => entry.catalog.verificationStatus === "verified").length;
  if (verified === linked.length && entries.length === linked.length) return "verified-catalog";
  if (verified > 0) return "partially-verified-catalog";
  return "unverified-catalog";
}

function roleLabel(role: ComponentRole): string {
  switch (role) {
    case "controller":
      return "controller";
    case "power-source":
      return "power source";
    case "regulator":
      return "voltage regulator";
    case "charger":
      return "charger";
    case "motor-driver":
      return "motor driver";
    case "motor":
      return "motor";
    case "servo":
      return "servo";
    case "wheel":
      return "wheel";
    case "sensor":
      return "sensor";
    case "communication":
      return "communication module";
    case "mechanical":
      return "mechanical part";
    case "passive":
      return "wiring/electronic part";
    default:
      return "part";
  }
}

/* -------------------------------------------------------------------------- */
/* Safety helpers                                                             */
/* -------------------------------------------------------------------------- */

function supervisionRecommended(ctx: BuildContext): boolean {
  const status: SafetyStatus = ctx.blueprint.safetyStatus;
  if (status === "supervision-advised" || status === "restricted") return true;
  const text = `${ctx.project.title} ${ctx.project.objective} ${ctx.blueprint.safetyNotes.join(" ")} ${ctx.blueprint.subsystems
    .map((subsystem) => subsystem.function)
    .join(" ")}`;
  return /\b(mains|high[- ]voltage|chemical|propulsion|rocket|laser|high[- ]current|thermal|pressure vessel)\b/i.test(text);
}

function baseSafetyNotes(ctx: BuildContext, role?: ComponentRole, catalog?: CatalogComponent | null): string[] {
  const notes: string[] = [];
  if (ctx.blueprint.safetyStatus === "restricted") {
    notes.push(
      "This project is marked as restricted: work under qualified supervision and do not perform steps that require training or equipment you do not have.",
    );
  } else if (supervisionRecommended(ctx)) {
    notes.push("Qualified supervision is advised for this project. Check the safety notes before each powered test.");
  }
  if (role) {
    if (["power-source", "motor-driver", "motor", "servo", "regulator", "charger"].includes(role)) {
      notes.push("Disconnect power before changing any wiring, and double-check polarity before reconnecting.");
    }
    if (["motor", "servo", "wheel", "mechanical"].includes(role)) {
      notes.push("Keep fingers, hair, and loose clothing away from moving parts. Test with the mechanism lifted or unloaded first.");
      notes.push("Wear eye protection when cutting, drilling, or trimming material.");
    }
    if (role === "power-source" && catalog?.category === "power-supply") {
      notes.push(
        "This supply connects to mains AC. Keep it dry, use the correct plug and adapter, do not open or modify it, and connect or disconnect it only under qualified supervision.",
      );
    }
    if (role === "power-source" && catalog?.category === "battery") {
      notes.push(
        "Rechargeable batteries can deliver large currents. Never short the terminals, never use a damaged or swollen cell, charge only with a compatible charger under supervision, and stop if a cell becomes hot or swollen.",
      );
    }
    if (role === "charger") {
      notes.push(
        "Use a charger matched to the battery chemistry and cell count. Never leave charging unattended, and stop if the cell becomes hot or swollen.",
      );
    }
    if (role === "sensor" && catalog) {
      notes.push("Use only the supply voltage in the documented range; many sensors are damaged by 5 V if rated for 3.3 V.");
    }
  }
  for (const note of ctx.blueprint.safetyNotes.slice(0, 2)) {
    if (!notes.includes(note)) notes.push(note);
  }
  const unique = uniqueStrings(notes);
  if (unique.length === 0) {
    unique.push(
      "Follow the project safety notes, keep the work area dry and clear, and disconnect power before changing any wiring.",
    );
  }
  return unique;
}

/* -------------------------------------------------------------------------- */
/* Resource helpers                                                           */
/* -------------------------------------------------------------------------- */

const ROLE_TOOL_PATTERNS: Record<ComponentRole, RegExp | null> = {
  controller: /computer|laptop|usb|programmer|\bide\b|debug/i,
  sensor: /multimeter|oscilloscope|soldering|computer|breadboard|caliper|ruler|tape/i,
  "power-source": /multimeter|wire|stripper|crimper|soldering/i,
  regulator: /multimeter|soldering|wire|breadboard/i,
  charger: /multimeter|wire|soldering|stripper/i,
  "motor-driver": /multimeter|soldering|wire|oscilloscope|breadboard/i,
  motor: /screwdriver|multimeter|caliper|ruler|clamp|wrench|hex|soldering/i,
  servo: /screwdriver|multimeter|caliper|ruler|clamp/i,
  wheel: /screwdriver|caliper|ruler|saw|drill|file|cutter|clamp/i,
  mechanical: /screwdriver|drill|saw|caliper|ruler|file|3d printer|clamp|cutter|wrench|hex/i,
  communication: /computer|multimeter|soldering|usb|breadboard/i,
  passive: /soldering|wire|stripper|cutter|multimeter|breadboard/i,
  other: null,
};

const ROLE_MATERIAL_PATTERNS: Record<ComponentRole, RegExp | null> = {
  controller: /usb|standoff|screw|tape|mount|velcro|adhesive|glue/i,
  sensor: /tape|mount|bracket|screw|wire|heat.?shrink|adhesive|glue|velcro|standoff/i,
  "power-source": /tape|wire|connector|heat.?shrink|solder|glue|holder|velcro|mount|adhesive/i,
  regulator: /wire|tape|solder|heat.?shrink|connector|breadboard/i,
  charger: /wire|tape|connector|heat.?shrink|solder/i,
  "motor-driver": /wire|tape|solder|heat.?shrink|connector|standoff|screw/i,
  motor: /screw|tape|zip|bracket|mount|glue|adhesive|wire|double-sided/i,
  servo: /screw|tape|zip|bracket|mount|glue|adhesive|double-sided/i,
  wheel: /screw|glue|adhesive|tape|zip|bracket/i,
  mechanical: /glue|tape|screw|bolt|zip|bracket|sheet|rod|bearing|string|fabric|double-sided|adhesive/i,
  communication: /wire|tape|solder|heat.?shrink|connector|standoff|screw/i,
  passive: /wire|tape|heat.?shrink|solder|connector|adhesive/i,
  other: /tape|glue|mount|screw|velcro|adhesive/i,
};

const ROLE_SKILL_PATTERNS: Record<ComponentRole, RegExp | null> = {
  controller: /program|cod|software|logic|micro|ide|debug/i,
  sensor: /sensor|test|measure|calibrat|reading|wiring|circuit|diagram|multimeter|debug/i,
  "power-source": /power|wiring|circuit|multimeter|safety|battery|diagram/i,
  regulator: /power|wiring|circuit|multimeter|diagram/i,
  charger: /power|wiring|circuit|battery|safety|multimeter/i,
  "motor-driver": /power|wiring|circuit|motor|multimeter|diagram/i,
  motor: /mechanic|mount|tool|drawing|measure|fabricat|screwdriver|motor/i,
  servo: /mechanic|mount|tool|drawing|measure|fabricat|motor/i,
  wheel: /mechanic|mount|tool|drawing|measure|fabricat/i,
  mechanical: /mechanic|mount|tool|drawing|measure|fabricat|design|3d/i,
  communication: /program|cod|wiring|circuit|debug|network/i,
  passive: /wiring|circuit|soldering|tool|diagram|multimeter/i,
  other: /tool|measure|wiring/i,
};

function toolsForRole(ctx: BuildContext, role: ComponentRole, catalog: CatalogComponent | null): string[] {
  const fromCatalog = catalog?.resourceRequirements.tools ?? [];
  const pattern = ROLE_TOOL_PATTERNS[role];
  const fromProject = pattern
    ? ctx.blueprint.requiredTools.filter((tool) => pattern.test(tool))
    : [];
  return cleanResourceList([...fromCatalog, ...fromProject]);
}

function materialsForRole(ctx: BuildContext, role: ComponentRole): string[] {
  const pattern = ROLE_MATERIAL_PATTERNS[role];
  if (!pattern) return [];
  return cleanResourceList(ctx.blueprint.requiredMaterials.filter((material) => pattern.test(material)));
}

function skillsForRole(ctx: BuildContext, role: ComponentRole): string[] {
  const pattern = ROLE_SKILL_PATTERNS[role];
  if (!pattern) return [];
  return cleanResourceList(ctx.blueprint.requiredSkills.filter((skill) => pattern.test(skill)));
}

function softwareForComponent(catalog: CatalogComponent | null): string[] {
  if (!catalog) return [];
  const software = [...(catalog.resourceRequirements.software ?? [])];
  if (catalog.resourceRequirements.programmingLanguage) {
    software.push(`${catalog.resourceRequirements.programmingLanguage} (programming language)`);
  }
  return cleanResourceList(software);
}

function buildTaskResources(
  ctx: BuildContext,
  input: {
    componentIds: string[];
    tools: string[];
    materials: string[];
    software: string[];
    skills: string[];
  },
): TaskResource[] {
  const resources: TaskResource[] = [];
  for (const componentId of input.componentIds) {
    const component = ctx.componentById.get(componentId);
    if (!component) {
      resources.push({
        kind: "component",
        name: `Missing component (${componentId})`,
        componentId,
        available: false,
        note: "This component is not in the project's selected components. Regenerate the blueprint or fix the reference.",
      });
      continue;
    }
    resources.push({
      kind: "component",
      name: component.name,
      componentId: component.id,
      quantity: component.quantity,
      available: true,
      note: component.catalogComponentId ? "Selected in this project (catalog-linked)." : "Selected in this project (not linked to catalog documentation).",
    });
  }
  for (const tool of input.tools) {
    resources.push({
      kind: "tool",
      name: tool,
      available: ctx.project.availableTools.some((item) => resourceMatches(tool, item)),
      note: null,
    });
  }
  for (const material of input.materials) {
    resources.push({
      kind: "material",
      name: material,
      available: ctx.project.availableMaterials.some((item) => resourceMatches(material, item)),
      note: null,
    });
  }
  for (const software of input.software) {
    const availableList = ctx.project.availableSoftware ?? [];
    resources.push({
      kind: "software",
      name: software,
      available: availableList.length > 0 ? availableList.some((item) => resourceMatches(software, item)) : false,
      note: availableList.length > 0 ? null : "Not listed in your available software.",
    });
  }
  for (const skill of input.skills) {
    const available = (ctx.project.possessedSkills ?? []).some((item) => resourceMatches(skill, item));
    resources.push({
      kind: "skill",
      name: skill,
      available,
      note: available ? null : "Not yet listed as a possessed skill; see the learning pathway.",
    });
  }
  return resources;
}

/* -------------------------------------------------------------------------- */
/* Task content helpers                                                       */
/* -------------------------------------------------------------------------- */

interface TaskContent {
  title: string;
  description: string;
  purpose: string;
  instructions: string[];
  expectedResult: string;
  completionCriteria: string[];
  verification: TaskVerification;
  commonProblems: string[];
  safetyConsiderations: string[];
  documentationBasis: TaskDocumentationBasis;
  documentationNotes: string[];
  missingInformation: string[];
}

function compatibilityFindings(ctx: BuildContext, componentIds: string[]): string[] {
  const relevant = ctx.report.results.filter((result) =>
    result.components.some((component) => componentIds.includes(component.id)),
  );
  const lines: string[] = [];
  for (const result of relevant) {
    if (result.status === "incompatible") {
      lines.push(
        `Known incompatibility — ${result.title}: ${result.summary} ${result.nextSteps[0] ?? "Resolve this before relying on the connection."}`,
      );
    } else if (result.status === "compatible-with-conditions") {
      lines.push(`Condition — ${result.title}: ${result.summary} ${result.nextSteps[0] ?? "Confirm the condition before assembly."}`);
    } else if (result.status === "unknown") {
      lines.push(`Unverified — ${result.title}: ${result.summary} Confirm the missing specification from documentation before powering.`);
    }
  }
  return lines.slice(0, 4);
}

function docInstruction(component: ProjectComponent, catalog: CatalogComponent | null): string {
  if (!catalog) {
    return `No catalog record is linked for ${component.name}. Find the exact part number and manufacturer datasheet, and record its voltage, current, logic, and connector requirements before wiring. Treat all specifications as unverified.`;
  }
  const source = catalog.sources[0];
  const sourceText = source
    ? `Start with ${source.publisher} — ${source.title}${source.url ? ` (${source.url})` : ""}.`
    : "The catalog has no source link, so find the manufacturer documentation.";
  return `Open the documentation for ${component.name}${catalog.model ? ` (${catalog.model})` : ""}. ${sourceText} The catalog verification status is "${CATALOG_VERIFICATION_LABELS[catalog.verificationStatus]}" — treat values as unverified where the status is not verified.`;
}

function specInstruction(component: ProjectComponent, catalog: CatalogComponent | null): string {
  if (!catalog) {
    return `The specifications for ${component.name} are missing from FORGE. Do not guess its supply voltage, current draw, or pin functions — confirm them from the manufacturer documentation first.`;
  }
  const items = specSummary(catalog);
  if (items.length === 0) {
    return `The catalog record for ${component.name} has no structured electrical or mechanical specifications. Find and record the values needed for this build from the manufacturer documentation.`;
  }
  return `Check the catalog specifications for ${component.name}: ${items.join("; ")}. Verify each value against the manufacturer documentation if its verification status is not verified.`;
}

/* ------------------------------ Role content ------------------------------ */

function controllerContent(ctx: BuildContext, component: ProjectComponent, catalog: CatalogComponent | null): TaskContent {
  const related = ctx.components.filter((item) => item.id !== component.id);
  const relatedNames = related.slice(0, 5).map((item) => item.name);
  const software = softwareForComponent(catalog);
  const pinsPrereq = catalog?.specs.communication;
  const missing = missingInfoForComponent(component, catalog, "controller");
  const compatibility = compatibilityFindings(ctx, [component.id]);
  const instructions: string[] = [
    docInstruction(component, catalog),
    specInstruction(component, catalog),
    compatibility.length > 0
      ? `Review the compatibility findings for this controller before connecting parts: ${compatibility.join(" | ")}`
      : "Run the Compatibility tab check and confirm the controller's pin, voltage, and bus limits against every peripheral you plan to connect.",
    catalog && software.length > 0
      ? `Install the documented software toolchain: ${software.join(", ")}. Use a computer with the required USB or programming cable.`
      : "No programming software is recorded for this controller. Identify the manufacturer's toolchain and required programming cable from its documentation before continuing.",
    "Connect the board to the computer with the documented cable and confirm the computer detects it. Upload the smallest possible test program (for example, print a startup message and blink one built-in LED).",
    relatedNames.length > 0
      ? `Plan which documented pins and buses will connect to: ${relatedNames.join(", ")}.${
          pinsPrereq?.protocols?.length ? ` The catalog lists these interfaces: ${pinsPrereq.protocols.join(", ")}.` : ""
        } Exact pin numbers are not stored in FORGE; look them up in the board documentation before wiring.`
      : "No peripherals are selected yet. Continue once you know which parts the controller must read or drive.",
    "Record the observed startup output and any pin/bus assignments you chose.",
  ];
  return {
    title: `Configure the ${component.name}`,
    description: `Set up ${component.name} as the controller for ${ctx.project.title} and confirm it can be programmed safely before connecting peripherals.`,
    purpose: `The ${roleLabel("controller")} runs the control logic for the project. Completing this task proves the board powers on, accepts a program, and has documented pins/buses reserved for ${relatedNames.length > 0 ? relatedNames.slice(0, 3).join(", ") : "later peripherals"}.`,
    instructions,
    expectedResult: `${component.name} runs a minimal test program and is ready to be connected to the rest of the system.`,
    completionCriteria: [
      "The controller is detected by the computer and accepts an uploaded test program.",
      "A startup message or output change confirms the program is running.",
      "You have recorded which documented pins/buses will connect to other parts.",
    ],
    verification: {
      procedure: [
        "With power disconnected, check that the planned supply voltage and polarity are inside the documented controller range.",
        "Connect the programming cable, upload the minimal test, and observe the output.",
        "Record the observed behavior and any compatibility warnings for the controller.",
      ],
      expectedObservation: "The board powers on safely, is detected by the computer, and runs the test program.",
      failureConditions: [
        "The board is not detected or does not accept the program.",
        "The board resets or overheats during the test.",
        "The planned supply voltage is outside the documented range.",
      ],
      troubleshooting: [
        "Not detected: change the USB cable and port, and confirm the correct board driver or port is selected.",
        "Program uploads but nothing changes: confirm the test output pin and indicator match the board documentation.",
        "Board resets when accessories are added: check supply current and voltage under load before continuing.",
      ],
    },
    commonProblems: [
      "Computer does not detect the board — try a known-good USB data cable and another port.",
      "Upload fails — verify the selected board and port match the physical hardware.",
      "Board works alone but resets when peripherals connect — the supply may be too weak or a pin may be overloaded.",
    ],
    safetyConsiderations: baseSafetyNotes(ctx, "controller", catalog),
    documentationBasis: documentationBasisFor([{ catalog, role: "controller" }], "component"),
    documentationNotes: documentationNotesFor(component, catalog),
    missingInformation: missing,
  };
}

function sensorContent(ctx: BuildContext, component: ProjectComponent, catalog: CatalogComponent | null): TaskContent {
  const subsysName = ctx.subsystemById.get(component.subsystemId ?? "")?.name ?? "the project";
  const protocols = catalog?.specs.communication?.protocols ?? [];
  const i2c = catalog?.specs.communication?.i2cAddresses ?? [];
  const compatibility = compatibilityFindings(ctx, [component.id]);
  const missing = missingInfoForComponent(component, catalog, "sensor");
  const instructions: string[] = [
    docInstruction(component, catalog),
    specInstruction(component, catalog),
    compatibility.length > 0
      ? `Review the compatibility findings for this sensor: ${compatibility.join(" | ")}`
      : "Check the sensor's supply voltage and logic level against the controller before connecting power.",
    `Identify the sensor's power, ground, and signal connections using its manufacturer documentation. Confirm that its voltage and logic-level requirements are compatible with the selected controller before connecting it.${
      protocols.length > 0 ? ` The catalog lists these interfaces: ${protocols.join(", ")}.` : ""
    }${i2c.length > 0 ? ` I2C address: ${i2c.join(" or ")}.` : ""} Exact pin numbers are not stored in FORGE — use the datasheet.`,
    "With power disconnected, wire the sensor. Double-check polarity and confirm the sensor and controller share ground where the documentation requires it.",
    `Power on and configure the corresponding input according to the documentation. For ${subsysName}, take several readings at a known condition (for example a measured distance, room temperature, or a covered/uncovered sensor).`,
    "Record the readings. If they jump around, take repeated samples and compare a median value with the raw reading before changing the wiring.",
  ];
  return {
    title: `Connect and test the ${component.name}`,
    description: `Wire ${component.name} to the controller and prove it produces plausible readings for ${subsysName}.`,
    purpose: `This sensor gives the ${subsysName} subsystem the measurements it needs. Testing it in isolation proves the wiring, supply, and reading method before other parts depend on it.`,
    instructions,
    expectedResult: `${component.name} produces stable, plausible readings at a known test condition and responds when that condition changes.`,
    completionCriteria: [
      "Sensor wiring matches the documented power, ground, and signal connections.",
      "Readings change in the expected direction when the test condition changes.",
      "At least three readings at a known condition are recorded.",
    ],
    verification: {
      procedure: [
        "With power off, confirm supply, ground, and signal connections against the documentation.",
        "Power on and record a baseline reading at a known reference condition.",
        "Change the condition (for example move a target, cover the sensor, or warm the air) and record the new readings.",
        "Compare the readings with the expected behavior and note any noise or unexpected values.",
      ],
      expectedObservation: "Readings are stable near the reference condition and change in the expected direction when the condition changes.",
      failureConditions: [
        "No reading or a constant impossible value (for example always zero or always maximum).",
        "Readings change randomly without a change in the physical condition.",
        "The sensor or controller becomes hot, resets, or smells unusual — disconnect power immediately.",
      ],
      troubleshooting: [
        "Constant or zero reading: recheck supply, ground, and signal wiring; confirm the controller input matches the documented interface.",
        "Noisy readings: take a median of several samples, check cable length and connections, and keep the sensor away from motor power wires.",
        "Sensor not detected on a bus: confirm protocol, address, and pull-up requirements from the datasheet.",
      ],
    },
    commonProblems: [
      "Readings stay at zero or maximum — check power, ground, and the configured input pin or bus.",
      "Readings jump between values — use repeated samples or a median and separate signal wires from motor power wires.",
      "Sensor gets warm — disconnect power and confirm the supply voltage and polarity against the datasheet.",
    ],
    safetyConsiderations: baseSafetyNotes(ctx, "sensor", catalog),
    documentationBasis: documentationBasisFor([{ catalog, role: "sensor" }], "component"),
    documentationNotes: documentationNotesFor(component, catalog),
    missingInformation: missing,
  };
}

function powerSourceContent(ctx: BuildContext, component: ProjectComponent, catalog: CatalogComponent | null): TaskContent {
  const isBattery = catalog ? catalog.category === "battery" : /battery|batteries|lipo|li-ion|cell/i.test(component.name);
  const compatibility = compatibilityFindings(ctx, [component.id]);
  const missing = missingInfoForComponent(component, catalog, "power-source");
  const instructions: string[] = [
    docInstruction(component, catalog),
    specInstruction(component, catalog),
    compatibility.length > 0
      ? `Review the supply compatibility findings: ${compatibility.join(" | ")}`
      : "Compare the supply voltage and current rating with every load in the project and resolve any mismatch before connecting it.",
  ];
  if (isBattery) {
    instructions.push(
      "Inspect the battery for swelling, punctures, damaged insulation, or loose wires. Do not use a damaged cell. Confirm the maximum charge voltage from the documentation and use only a charger designed for this exact cell type.",
      "With nothing connected, measure the battery voltage with a multimeter and record it. Stay within the cell's documented voltage window and never short the terminals.",
      "Confirm the battery's continuous discharge rating is at least the total expected load current, including motor start-up peaks if motors are used.",
      "Plan how you will disconnect power quickly in an emergency and how the battery will be charged under supervision.",
    );
  } else {
    instructions.push(
      "Inspect the supply, plug, and cable for damage. If the supply connects to mains AC, keep it dry, do not open or modify it, and use only the correct plug and adapter under qualified supervision.",
      "With the load disconnected, measure the DC output voltage with a multimeter and record it. Never probe or open the mains side.",
      "Confirm the supply's continuous current rating is at least the total expected load current, including start-up peaks.",
      "Check connector polarity and barrel-jack size against the documentation before connecting the project.",
    );
  }
  return {
    title: `Prepare and check the ${component.name}`,
    description: `Verify ${component.name} is safe, correctly rated, and ready to supply the project before any load is connected.`,
    purpose: `${ctx.project.title} depends on a supply that holds a compatible voltage and enough current. Checking it unloaded first prevents damage to the controller and other parts.`,
    instructions,
    expectedResult: `${component.name} shows no damage, measures within its documented voltage range, and its current rating is enough for the project.`,
    completionCriteria: [
      "The supply shows no visible damage and its connector/polarity are correct.",
      "Measured voltage with no load is within the documented range and is recorded.",
      "The voltage and current ratings have been compared with the project loads and compatibility results.",
    ],
    verification: {
      procedure: [
        "Inspect the supply and leads for damage with power disconnected.",
        isBattery
          ? "Measure the open-circuit battery voltage with a multimeter and record it."
          : "Measure the DC output voltage with a multimeter, keeping the mains side untouched, and record it.",
        "Compare the measured value and current rating with the catalog and the project's loads.",
      ],
      expectedObservation: "The measured voltage is inside the documented range and the current rating is at least the expected load.",
      failureConditions: [
        "Measured voltage is outside the documented range or drops sharply when a small load is applied.",
        "The battery is swollen, hot, damaged, or below its safe minimum voltage.",
        "The supply, connector, or wiring becomes hot — disconnect immediately.",
      ],
      troubleshooting: [
        "Wrong or zero output voltage: confirm the supply is switched on, the plug/adapter is correct, and the meter is on the right range and socket.",
        "Voltage collapses when a load connects: the supply current rating may be too low or the battery may be discharged.",
        "Battery gets warm or puffs up: stop immediately, disconnect, and move it to a safe location away from flammable material.",
      ],
    },
    commonProblems: isBattery
      ? [
          "Robot resets or controller browns out when motors start — the battery may be discharged or its peak current rating too low.",
          "Battery voltage differs from nominal — a full Li-ion cell sits above 3.7 V and falls under load; compare with the documented range.",
        ]
      : [
          "Wrong barrel-jack size or polarity — check the connector marking and documentation before plugging it in.",
          "Supply voltage sags when motors run — use a separate motor supply or a supply with a higher current rating.",
        ],
    safetyConsiderations: baseSafetyNotes(ctx, "power-source", catalog),
    documentationBasis: documentationBasisFor([{ catalog, role: "power-source" }], "component"),
    documentationNotes: documentationNotesFor(component, catalog),
    missingInformation: missing,
  };
}

function regulatorContent(ctx: BuildContext, component: ProjectComponent, catalog: CatalogComponent | null, role: "regulator" | "charger"): TaskContent {
  const compatibility = compatibilityFindings(ctx, [component.id]);
  const missing = missingInfoForComponent(component, catalog, role);
  const isCharger = role === "charger";
  const instructions: string[] = [
    docInstruction(component, catalog),
    specInstruction(component, catalog),
    compatibility.length > 0
      ? `Review the compatibility findings: ${compatibility.join(" | ")}`
      : "Compare the input range, output voltage, and output current limit with the supply and loads before wiring.",
    isCharger
      ? "Confirm the charger's output voltage and charge profile match the battery's chemistry and cell count from the documentation. Do not use it on a different battery type."
      : "Wire the input and output according to the documentation. Add any decoupling capacitors or components the datasheet requires, and keep polarity correct.",
    "With the load disconnected, apply input power and measure the output voltage with a multimeter. Confirm it is inside the expected range for the loads.",
    "Connect the load only after the unloaded output is correct. Under load, check that the component stays within its current rating and does not overheat.",
  ];
  return {
    title: `${isCharger ? "Set up" : "Wire"} the ${component.name}`,
    description: `Connect and verify ${component.name} so it delivers the documented voltage/charge safely to the project.`,
    purpose: `${component.name} conditions power for the system. Verifying its output before connecting the load prevents damage from wrong voltage or reversed polarity.`,
    instructions,
    expectedResult: `${component.name} produces the documented output voltage with the load disconnected and remains within its current and temperature limits when connected.`,
    completionCriteria: [
      "Input and output wiring match the manufacturer documentation, including polarity and required external parts.",
      "Measured unloaded output voltage is within the documented range.",
      "The load current is within the component's rating and the part stays cool enough to touch safely.",
    ],
    verification: {
      procedure: [
        "With power disconnected, check input/output wiring, polarity, and required decoupling against the datasheet.",
        "Apply input power with no load and measure the output voltage.",
        "Connect the load, measure current/voltage under load, and check the part for overheating after a short test.",
      ],
      expectedObservation: "Output voltage is within the documented range at no load and under load, and the part does not overheat.",
      failureConditions: [
        "Output voltage is outside the documented range.",
        "The part becomes too hot to touch or smells hot — disconnect immediately.",
        "A battery becomes hot or swollen while charging — stop immediately.",
      ],
      troubleshooting: [
        "No output: check input voltage, polarity, enable pins, and required external components.",
        "Output drops under load: check input voltage headroom, current limit, and wiring resistance.",
        "Overheating: reduce load current or input voltage, and verify the package's thermal limits in the datasheet.",
      ],
    },
    commonProblems: [
      "Output voltage is low — input may be below dropout or the battery/supply may sag under load.",
      "Part overheats — loads may draw more current than the rating, or the input/output voltage difference may be too large.",
      isCharger ? "Battery does not charge — confirm the charger matches the battery chemistry and cell count." : "Load resets intermittently — check output current rating and decoupling.",
    ],
    safetyConsiderations: baseSafetyNotes(ctx, role, catalog),
    documentationBasis: documentationBasisFor([{ catalog, role }], "component"),
    documentationNotes: documentationNotesFor(component, catalog),
    missingInformation: missing,
  };
}

function motorDriverContent(ctx: BuildContext, component: ProjectComponent, catalog: CatalogComponent | null): TaskContent {
  const compatibility = compatibilityFindings(ctx, [component.id]);
  const missing = missingInfoForComponent(component, catalog, "motor-driver");
  const motors = ctx.components
    .filter((item) => ["motor", "servo"].includes(ctx.roleByProjectId.get(item.id) ?? ""))
    .map((item) => item.name);
  const electrical = catalog?.specs.electrical;
  const motorNotes: string[] = [];
  if (electrical) {
    if (electrical.perChannelContinuousCurrent) {
      motorNotes.push(`continuous per-channel current: ${formatSpecNumber(electrical.perChannelContinuousCurrent)}`);
    }
    if (electrical.perChannelPeakCurrent) {
      motorNotes.push(`peak per-channel current: ${formatSpecNumber(electrical.perChannelPeakCurrent)}`);
    }
    if (electrical.motorSupplyVoltage) {
      motorNotes.push(`motor supply (VM): ${formatSpecNumber(electrical.motorSupplyVoltage)}`);
    }
  }
  const instructions: string[] = [
    docInstruction(component, catalog),
    specInstruction(component, catalog),
    compatibility.length > 0
      ? `Review the compatibility findings for this driver: ${compatibility.join(" | ")}`
      : "Confirm the driver's channel current rating, motor supply range, and logic voltage match the selected motors and controller.",
    motors.length > 0
      ? `Compare the motor stall/peak current from the motor documentation with the driver's rating${
          motorNotes.length > 0 ? ` (catalog: ${motorNotes.join("; ")})` : ""
        }. If either value is missing, look it up before connecting the motor.`
      : "No motors are selected yet. Confirm the driver's channel count and current rating will match the motors you plan to use.",
    "Keep the logic supply and motor supply within their documented ranges. Exact control pin numbers and PWM frequency limits are not stored in FORGE — look them up in the datasheet.",
    "With power disconnected, wire the logic supply, motor supply, motor outputs, and common ground as documented. Add decoupling and flyback protection only where the datasheet calls for it.",
    motors.length > 0
      ? "Lift the driven mechanism or remove the load, then set the enable/standby pins as documented and test one motor at a time: slow forward, stop, slow reverse."
      : "Set the enable/standby pins as documented and confirm the driver powers up without a motor connected.",
    "Measure supply current and check the driver temperature after each short test. Record direction and speed behavior.",
  ];
  return {
    title: `Wire and test the ${component.name}`,
    description: `Connect ${component.name} between the controller and the motors and prove it switches current safely.`,
    purpose: `A controller pin cannot supply motor current. The motor driver provides a controlled high-current path, so verifying its wiring and current rating protects both the controller and the motors${motors.length > 0 ? ` (${motors.slice(0, 3).join(", ")})` : ""}.`,
    instructions,
    expectedResult: "The driver powers up safely and the motor responds to forward, stop, and reverse control without the driver overheating.",
    completionCriteria: [
      "Logic supply, motor supply, and ground wiring match the documentation.",
      "Each connected motor responds correctly to forward, stop, and reverse commands with the load lifted.",
      "Driver temperature and supply current stay within safe limits during short tests.",
    ],
    verification: {
      procedure: [
        "With power disconnected, check logic supply, motor supply, ground, and motor wiring against the datasheet.",
        "Power the driver with no motor command and confirm it does not overheat or draw excessive current.",
        "Lift the wheels/mechanism, send slow forward and reverse commands, and observe direction and speed.",
        "Measure supply current and check the driver temperature after the test.",
      ],
      expectedObservation: "The motor turns in the commanded direction at slow speed, and the driver remains cool and within current limits.",
      failureConditions: [
        "Driver gets hot immediately or draws large current with no command — disconnect power.",
        "Motor does not move or moves in only one direction.",
        "Controller resets when the motor starts — supply or grounding problem.",
      ],
      troubleshooting: [
        "Motor does not spin: confirm enable/standby state, motor supply voltage, and output wiring; test the motor on a known-good output if possible.",
        "Driver heats quickly: compare motor stall current with driver rating, check for shorted outputs, and lower PWM duty during testing.",
        "Motor direction is reversed: disconnect power and swap the two motor leads or invert the direction command.",
        "Controller resets when the motor starts: separate motor and logic supplies, add decoupling as documented, and check the supply current rating.",
      ],
    },
    commonProblems: [
      "Motor does not turn — enable/standby pin not set, motor supply missing, or output wiring wrong.",
      "Driver becomes hot — motor stall current may exceed the driver rating, or the motor is stalled.",
      "Motor spins the wrong way — swap motor leads with power off.",
    ],
    safetyConsiderations: baseSafetyNotes(ctx, "motor-driver", catalog),
    documentationBasis: documentationBasisFor([{ catalog, role: "motor-driver" }], "component"),
    documentationNotes: documentationNotesFor(component, catalog),
    missingInformation: missing,
  };
}

function motorContent(ctx: BuildContext, component: ProjectComponent, catalog: CatalogComponent | null, role: "motor" | "servo"): TaskContent {
  const compatibility = compatibilityFindings(ctx, [component.id]);
  const missing = missingInfoForComponent(component, catalog, role);
  const driverNames = ctx.components
    .filter((item) => ctx.roleByProjectId.get(item.id) === "motor-driver")
    .map((item) => item.name);
  const mechanical = catalog?.specs.mechanical;
  const fitNote =
    mechanical?.shaftDiameterMm != null
      ? `The catalog lists a shaft diameter of ${formatSpecNumber(mechanical.shaftDiameterMm)}${mechanical.shaftType ? ` (${mechanical.shaftType})` : ""}. Check the hub, coupler, or horn matches.`
      : "The shaft diameter/type is not listed in the catalog; measure the shaft or check the datasheet before choosing a hub or coupler.";
  if (!driverNames.length) {
    missing.push(
      role === "motor"
        ? "No motor driver is selected. A motor must not be connected directly to a controller pin; add a compatible motor driver."
        : "No controller or driver is selected for this servo's control signal. Confirm the PWM signal and supply are available.",
    );
  }
  const instructions: string[] = [
    docInstruction(component, catalog),
    specInstruction(component, catalog),
    compatibility.length > 0
      ? `Review the compatibility findings for this actuator: ${compatibility.join(" | ")}`
      : "Confirm the actuator's voltage, current, and control requirements match the supply, driver, and controller.",
    role === "motor"
      ? `Mount the motor securely in its bracket or chassis. ${fitNote} Tighten the coupling or set screw so it cannot slip, but do not crush the shaft or gearbox.`
      : `Mount the servo with its horn or linkage aligned to the mechanism. Check that the linkage moves freely through its full intended range without forcing the servo against a stop.`,
    role === "motor"
      ? driverNames.length > 0
        ? `Connect the motor only to the outputs of ${driverNames.slice(0, 2).join(" or ")}. Never connect a motor directly to a controller pin.`
        : "Do not connect this motor directly to a controller pin. Select and wire a compatible motor driver first."
      : "Connect the servo's power, ground, and control signal according to its documentation. Power servos from a supply sized for their current, not from a controller logic pin.",
    role === "motor"
      ? "Lift the driven mechanism off the surface (or remove the load), then command slow forward and reverse through the driver. Observe shaft rotation and listen for binding."
      : "Before attaching the linkage, center the servo using a documented test signal, then attach the horn at the mid-position. Test slow movement through its intended range.",
    "Secure all cables away from moving parts and record the observed direction, speed, and any binding or slipping.",
  ];
  return {
    title: role === "motor" ? `Install and test the ${component.name}` : `Install and test the ${component.name}`,
    description: `Mount ${component.name}, couple it to its mechanical load, and confirm controlled motion through its driver or controller.`,
    purpose: `${component.name} produces the mechanical motion for the project. Correct mounting, coupling, and current-limited testing prevent damage to the actuator and gearbox.`,
    instructions,
    expectedResult: `${component.name} is securely mounted, coupled without slipping or binding, and moves in both directions under control.`,
    completionCriteria: [
      "The actuator is securely mounted and its coupling or linkage matches the shaft and moves freely.",
      "It is connected through a compatible driver or supply, never directly to a controller logic pin.",
      "Slow forward and reverse tests show controlled motion without binding, slipping, or overheating.",
    ],
    verification: {
      procedure: [
        "With power disconnected, check the mounting, shaft coupling, and clearance around moving parts.",
        "Confirm the supply/driver wiring and polarity match the documentation.",
        "Lift the load or remove it, then command slow motion in both directions and observe.",
        "Reconnect the intended load and repeat at low speed, checking for slipping, binding, and unusual heat.",
      ],
      expectedObservation: "Motion is smooth and controllable in both directions without slipping, binding, or overheating.",
      failureConditions: [
        "The actuator stalls, buzzes, or gets hot without moving.",
        "The coupling slips or the shaft wobbles.",
        "The controller resets or the driver overheats during motion — disconnect power.",
      ],
      troubleshooting: [
        "No motion: confirm driver enable/supply, control signal, and wiring; test the actuator uncoupled.",
        "Motion is weak or stalls under load: reduce the load, check the supply voltage/current, or choose a higher-torque actuator or gearing.",
        "Coupling slips: confirm shaft diameter/type match and tighten the set screw or use a matching hub.",
        "Servo buzzes at the end of travel: the linkage is hitting a mechanical stop; realign the horn and limit the range in software.",
      ],
    },
    commonProblems: [
      "Motor does not move — no driver, missing supply, or control wiring wrong.",
      "Motion is weak — load exceeds torque or supply current; reduce load or gearing.",
      "Shaft slips in the hub — wrong bore/shaft type or loose set screw.",
    ],
    safetyConsiderations: baseSafetyNotes(ctx, role, catalog),
    documentationBasis: documentationBasisFor([{ catalog, role }], "component"),
    documentationNotes: documentationNotesFor(component, catalog),
    missingInformation: missing,
  };
}

function wheelContent(ctx: BuildContext, component: ProjectComponent, catalog: CatalogComponent | null): TaskContent {
  const compatibility = compatibilityFindings(ctx, [component.id]);
  const missing = missingInfoForComponent(component, catalog, "wheel");
  const mechanical = catalog?.specs.mechanical;
  const fitFacts: string[] = [];
  if (mechanical?.supportedBoreMm?.length) fitFacts.push(`supported shaft diameters: ${mechanical.supportedBoreMm.map((value) => `${value} mm`).join(", ")}`);
  if (mechanical?.supportedShaftTypes?.length) fitFacts.push(`supported shaft types: ${mechanical.supportedShaftTypes.join(", ")}`);
  if (mechanical?.diameterMm) fitFacts.push(`wheel diameter: ${formatSpecNumber(mechanical.diameterMm)}`);
  const instructions: string[] = [
    docInstruction(component, catalog),
    specInstruction(component, catalog),
    compatibility.length > 0
      ? `Review the compatibility findings for this part: ${compatibility.join(" | ")}`
      : "Check the hub's bore and shaft type against the selected motor's shaft before mounting.",
    fitFacts.length > 0
      ? `Compare the catalog fit data (${fitFacts.join("; ")}) with the motor or axle shaft. If the shaft diameter/type is not listed, measure it with calipers before mounting.`
      : "The catalog does not list bore or shaft fit data for this part. Measure the shaft and hub before mounting.",
    "With power disconnected, slide the wheel/hub onto the shaft and check that it seats fully without forcing. Tighten the set screw, nut, or collar so the wheel cannot slip on the shaft.",
    "Spin the wheel by hand and check for wobble, rubbing against the chassis or wires, and free rotation. Adjust spacing or washers as needed.",
  ];
  return {
    title: `Fit the ${component.name}`,
    description: `Match, attach, and check ${component.name} on its shaft so it runs true without slipping or rubbing.`,
    purpose: `The wheel transfers motor torque to the surface. A matched bore, tight coupling, and free rotation prevent slipping, wobble, and wasted energy.`,
    instructions,
    expectedResult: `${component.name} is seated fully on a matching shaft, secured against slipping, and spins freely without rubbing.`,
    completionCriteria: [
      "The wheel/hub bore and shaft type match, or a documented adapter is used.",
      "The wheel is secured and does not slip when turned by hand against light resistance.",
      "The wheel spins freely without rubbing on the chassis, motor, or wires.",
    ],
    verification: {
      procedure: [
        "With power off, check the wheel is fully seated and the fastener is tight.",
        "Spin the wheel by hand and listen/feel for rubbing or wobble.",
        "Hold the wheel and gently try to rotate the shaft to check for slip.",
      ],
      expectedObservation: "The wheel rotates freely, runs true, and cannot be slipped by hand on the shaft.",
      failureConditions: [
        "The wheel wobbles, rubs, or does not fit the shaft.",
        "The wheel slips on the shaft under light hand torque.",
      ],
      troubleshooting: [
        "Wheel does not fit the shaft: confirm shaft diameter and type (round vs D-shaft) and use a matching hub or adapter.",
        "Wheel rubs the chassis: add spacing washers or adjust the motor mount position.",
        "Wheel slips: tighten the set screw onto the flat of a D-shaft or add a collar; check for a cracked hub.",
      ],
    },
    commonProblems: [
      "Wheel wobbles — hub or shaft is worn, bent, or not seated fully.",
      "Wheel slips — set screw loose or shaft/hub type mismatch.",
      "Wheel rubs — insufficient clearance; adjust spacing.",
    ],
    safetyConsiderations: baseSafetyNotes(ctx, "wheel", catalog),
    documentationBasis: documentationBasisFor([{ catalog, role: "wheel" }], "component"),
    documentationNotes: documentationNotesFor(component, catalog),
    missingInformation: missing,
  };
}

function mechanicalContent(ctx: BuildContext, component: ProjectComponent, catalog: CatalogComponent | null): TaskContent {
  const compatibility = compatibilityFindings(ctx, [component.id]);
  const missing = missingInfoForComponent(component, catalog, "mechanical");
  const note = catalog?.specs.mechanical?.mountingNote;
  const instructions: string[] = [
    docInstruction(component, catalog),
    specInstruction(component, catalog),
    compatibility.length > 0
      ? `Review the compatibility findings for this part: ${compatibility.join(" | ")}`
      : "Check dimensions, hole spacing, and fastener sizes against the parts it mounts to.",
    note
      ? `Mounting note from the catalog: ${note} Confirm hole positions and clearances on the physical part before drilling or cutting.`
      : "No mounting note or drawing is stored in the catalog. Measure the physical part and check clearances before cutting or drilling.",
    "Dry-fit the part in place with power disconnected. Check clearance for moving parts, cables, and fasteners, and confirm the assembly sits flat and stable.",
    "Fasten the part securely, then re-check alignment and free movement of any mechanisms near it.",
  ];
  return {
    title: `Install the ${component.name}`,
    description: `Prepare, fit, and secure ${component.name} in the assembly, checking alignment and clearance.`,
    purpose: `${component.name} is part of the project structure. Careful fitting prevents binding, vibration, and misalignment that would affect later mechanical and electrical tests.`,
    instructions,
    expectedResult: `${component.name} is fitted in the correct position, secured, and does not interfere with moving parts or wiring.`,
    completionCriteria: [
      "The part is mounted in the intended position with matching fasteners or material.",
      "Moving parts and cables have clearance from the part.",
      "The assembly is secure and does not rock, bind, or wobble.",
    ],
    verification: {
      procedure: [
        "With power off, check the part is seated and fastened correctly.",
        "Move any nearby mechanism by hand through its full range and check for interference.",
        "Apply light hand pressure to check the part does not move or flex excessively.",
      ],
      expectedObservation: "The part stays firmly in place with no interference or wobble.",
      failureConditions: ["The part is loose, misaligned, or blocks moving parts.", "The structure flexes or cracks under light hand pressure."],
      troubleshooting: [
        "Part does not fit: recheck dimensions and hole spacing against the physical parts.",
        "Assembly rocks or flexes: add a brace, use a thicker material, or tighten fasteners evenly.",
        "Moving parts rub: adjust position or add clearance/spacers.",
      ],
    },
    commonProblems: [
      "Part rocks — mounting surface uneven or fasteners not tightened evenly.",
      "Fastener strips or cracks plastic — pilot hole missing or too much force; use the correct screw size.",
      "Moving parts bind — part misaligned or too close to the mechanism.",
    ],
    safetyConsiderations: [
      ...baseSafetyNotes(ctx, "mechanical", catalog),
      "Wear eye protection and secure loose clothing when cutting, drilling, or filing.",
    ],
    documentationBasis: documentationBasisFor([{ catalog, role: "mechanical" }], "component"),
    documentationNotes: documentationNotesFor(component, catalog),
    missingInformation: missing,
  };
}

function communicationContent(ctx: BuildContext, component: ProjectComponent, catalog: CatalogComponent | null): TaskContent {
  const compatibility = compatibilityFindings(ctx, [component.id]);
  const missing = missingInfoForComponent(component, catalog, "communication");
  const protocols = catalog?.specs.communication?.protocols ?? [];
  const instructions: string[] = [
    docInstruction(component, catalog),
    specInstruction(component, catalog),
    compatibility.length > 0
      ? `Review the compatibility findings for this module: ${compatibility.join(" | ")}`
      : "Confirm the module's supply voltage, logic levels, and interface match the controller before wiring.",
    protocols.length > 0
      ? `Connect the module using a supported interface (${protocols.join(", ")}). Exact pin numbers, antenna keep-out areas, and required external components are not stored in FORGE — use the manufacturer documentation.`
      : "Identify the required interface from the manufacturer documentation and confirm the controller supports it.",
    "With power disconnected, wire power, ground, and signal lines. Keep signal wires short and route them away from motor power wires.",
    "Power on and send a small fixed test message or scan for the device. Log the observed result before building the full application logic.",
    "Record the test result, including range or connection behavior and any reconnection issue.",
  ];
  return {
    title: `Connect and test the ${component.name}`,
    description: `Wire ${component.name} to the controller and verify a basic communication link.`,
    purpose: `${component.name} links the project to another device or network. A minimal link test separates wiring and configuration problems from application logic.`,
    instructions,
    expectedResult: `${component.name} is detected or connects, and a small test message is sent or received successfully.`,
    completionCriteria: [
      "Supply, ground, and signal wiring match the documentation and the controller's logic levels.",
      "The controller detects the module or establishes a basic link.",
      "A small test message is observed and recorded.",
    ],
    verification: {
      procedure: [
        "With power off, confirm supply, ground, and signal connections against the documentation.",
        "Power on and run the smallest communication test (scan, read ID, or send a fixed message).",
        "Record the result and repeat once to check reliability.",
      ],
      expectedObservation: "The module is detected or connects reliably and the test message is observed.",
      failureConditions: [
        "The module is not detected or never connects.",
        "The module or controller becomes hot, resets, or shows unstable behavior.",
        "Data is garbled or the connection repeatedly drops.",
      ],
      troubleshooting: [
        "Not detected: confirm wiring, logic voltage, and interface settings; check whether pull-ups or level shifters are required.",
        "Garbled data: check baud rate, clock speed, common ground, and wire length.",
        "Drops or resets: the radio transmit peak current may exceed the supply; add decoupling or a stronger supply as documented.",
      ],
    },
    commonProblems: [
      "Not detected — wrong pins, missing ground, or wrong logic voltage.",
      "Intermittent connection — weak signal, power dips, or long/unshielded wires.",
      "Garbled data — mismatched baud/clock settings or shared ground missing.",
    ],
    safetyConsiderations: [
      ...baseSafetyNotes(ctx, "communication", catalog),
      ...(protocols.some((protocol) => ["WiFi", "Bluetooth"].includes(protocol))
        ? ["Keep network passwords and keys out of shared code and screenshots."]
        : []),
    ],
    documentationBasis: documentationBasisFor([{ catalog, role: "communication" }], "component"),
    documentationNotes: documentationNotesFor(component, catalog),
    missingInformation: missing,
  };
}

function passiveContent(ctx: BuildContext, component: ProjectComponent, catalog: CatalogComponent | null): TaskContent {
  const compatibility = compatibilityFindings(ctx, [component.id]);
  const missing = missingInfoForComponent(component, catalog, "passive");
  const isWiring = /wire|jumper|cable|connector/i.test(`${component.name} ${catalog?.name ?? ""}`);
  const instructions: string[] = [
    docInstruction(component, catalog),
    specInstruction(component, catalog),
    compatibility.length > 0
      ? `Review the compatibility findings for this part: ${compatibility.join(" | ")}`
      : "Check the part's voltage, current, and connector ratings against the circuit it will join.",
    isWiring
      ? "Inspect each wire and connector for damage. Confirm the connector type and pin count match the parts being joined, and keep power wires separated from sensitive signal wires where practical."
      : "Identify the part's value/rating from its markings or documentation and confirm it is suitable for the circuit position described in the project.",
    "With power disconnected, make the connections. Check for stray strands, loose connectors, and correct polarity.",
    "Use a multimeter in continuity mode to check each intended connection and confirm there is no short between supply and ground.",
  ];
  return {
    title: `Prepare connections for the ${component.name}`,
    description: `Inspect and install ${component.name}, then verify continuity before applying power.`,
    purpose: `${component.name} carries power or signals between parts. Checking connections and ratings now prevents intermittent faults and short circuits.`,
    instructions,
    expectedResult: `${component.name} is installed with secure, correct connections and passes a continuity check.`,
    completionCriteria: [
      "The part or wiring is intact and its rating matches the circuit use.",
      "Connections are secure, with correct polarity and pin count.",
      "A continuity check passes for intended connections and shows no supply-to-ground short.",
    ],
    verification: {
      procedure: [
        "With power off, inspect each connection for loose strands, wrong pins, or damage.",
        "Measure continuity end-to-end for each intended connection.",
        "Check that supply and ground are not shorted together.",
      ],
      expectedObservation: "Each planned connection shows continuity (near 0 Ω) and there is no short between supply and ground.",
      failureConditions: ["A planned connection is open or intermittent.", "Continuity exists between supply and ground."],
      troubleshooting: [
        "Open connection: re-seat the connector, strip and re-terminate the wire, or replace the jumper.",
        "Intermittent connection: tighten connectors, shorten exposed wire, or replace damaged leads.",
        "Short between supply and ground: find the stray strand or misplaced jumper before applying power.",
      ],
    },
    commonProblems: [
      "Loose jumper wires cause intermittent resets — use shorter wires and check contact.",
      "Wires plugged into the wrong row on a breadboard — trace each connection carefully.",
      "Reversed polarity — check connector orientation before powering.",
    ],
    safetyConsiderations: baseSafetyNotes(ctx, "passive", catalog),
    documentationBasis: documentationBasisFor([{ catalog, role: "passive" }], "component"),
    documentationNotes: documentationNotesFor(component, catalog),
    missingInformation: missing,
  };
}

function otherContent(ctx: BuildContext, component: ProjectComponent, catalog: CatalogComponent | null): TaskContent {
  const compatibility = compatibilityFindings(ctx, [component.id]);
  const missing = missingInfoForComponent(component, catalog, "other");
  missing.push(
    `FORGE has no role-specific guide for "${component.name}". Follow its manufacturer documentation and describe any special handling in your task notes.`,
  );
  return {
    title: `Prepare and test the ${component.name}`,
    description: `Inspect, install, and perform a basic check of ${component.name} per its documentation.`,
    purpose: `${component.name} is part of the project. A basic documented check confirms it is ready before integration.`,
    instructions: [
      docInstruction(component, catalog),
      specInstruction(component, catalog),
      compatibility.length > 0
        ? `Review the compatibility findings: ${compatibility.join(" | ")}`
        : "Confirm the part's supply, interface, and physical requirements against the project before connecting it.",
      "Follow the manufacturer's documented preparation and installation steps for this exact part.",
      "Record what you checked, any values you measured, and anything that remains unverified.",
    ],
    expectedResult: `${component.name} is prepared and passes a documented basic test.`,
    completionCriteria: [
      "The part is installed as described by its documentation.",
      "A basic documented check is performed and recorded.",
      "Any missing specifications are noted for follow-up.",
    ],
    verification: {
      procedure: ["Inspect the part against its documentation.", "Perform the basic documented check and record the observed result."],
      expectedObservation: "The part behaves as described in its documentation during the basic check.",
      failureConditions: ["The part does not respond as documented, is damaged, or becomes hot."],
      troubleshooting: ["Re-check wiring and supply first.", "If behavior still differs from the documentation, stop and record the symptom before asking for help."],
    },
    commonProblems: ["Wiring or supply mismatch — compare each connection with the documentation.", "Unclear behavior — confirm the exact part model before assuming it matches a similar component."],
    safetyConsiderations: baseSafetyNotes(ctx, "other", catalog),
    documentationBasis: documentationBasisFor([{ catalog, role: "other" }], "component"),
    documentationNotes: documentationNotesFor(component, catalog),
    missingInformation: missing,
  };
}

function componentTaskContent(
  ctx: BuildContext,
  component: ProjectComponent,
  catalog: CatalogComponent | null,
  role: ComponentRole,
): TaskContent {
  let content: TaskContent;
  switch (role) {
    case "controller":
      content = controllerContent(ctx, component, catalog);
      break;
    case "sensor":
      content = sensorContent(ctx, component, catalog);
      break;
    case "power-source":
      content = powerSourceContent(ctx, component, catalog);
      break;
    case "regulator":
      content = regulatorContent(ctx, component, catalog, "regulator");
      break;
    case "charger":
      content = regulatorContent(ctx, component, catalog, "charger");
      break;
    case "motor-driver":
      content = motorDriverContent(ctx, component, catalog);
      break;
    case "motor":
    case "servo":
      content = motorContent(ctx, component, catalog, role);
      break;
    case "wheel":
      content = wheelContent(ctx, component, catalog);
      break;
    case "mechanical":
      content = mechanicalContent(ctx, component, catalog);
      break;
    case "communication":
      content = communicationContent(ctx, component, catalog);
      break;
    case "passive":
      content = passiveContent(ctx, component, catalog);
      break;
    default:
      content = otherContent(ctx, component, catalog);
  }
  return content;
}

/* -------------------------------------------------------------------------- */
/* Planned task specs (before IDs are linked)                                 */
/* -------------------------------------------------------------------------- */

function makeTask(input: {
  id: string;
  title: string;
  description: string;
  purpose: string;
  stageId: string;
  subsystemId: string | null;
  subsystemName: string | null;
  scope: BuildTask["scope"];
  primaryComponentId: string | null;
  requiredComponents: string[];
  requiredTools: string[];
  requiredMaterials: string[];
  requiredSkills: string[];
  requiredSoftware: string[];
  resources: TaskResource[];
  estimatedDurationHours: number | null;
  prerequisiteTaskIds: string[];
  instructions: string[];
  expectedResult: string;
  completionCriteria: string[];
  verification: TaskVerification;
  commonProblems: string[];
  safetyConsiderations: string[];
  documentationBasis: TaskDocumentationBasis;
  documentationNotes: string[];
  missingInformation: string[];
  status?: BuildTaskStatus;
}): BuildTask {
  return {
    id: input.id,
    title: input.title,
    description: input.description,
    purpose: input.purpose,
    stageId: input.stageId,
    subsystemId: input.subsystemId,
    subsystemName: input.subsystemName,
    scope: input.scope,
    primaryComponentId: input.primaryComponentId,
    requiredComponents: uniqueStrings(input.requiredComponents),
    requiredTools: cleanResourceList(input.requiredTools),
    requiredMaterials: cleanResourceList(input.requiredMaterials),
    requiredSkills: cleanResourceList(input.requiredSkills),
    requiredSoftware: cleanResourceList(input.requiredSoftware),
    resources: input.resources,
    estimatedDurationHours: input.estimatedDurationHours,
    estimatedDuration: formatEstimatedDuration(input.estimatedDurationHours),
    prerequisiteTaskIds: uniqueStrings(input.prerequisiteTaskIds),
    instructions: input.instructions,
    expectedResult: input.expectedResult,
    completionCriteria: input.completionCriteria,
    verification: input.verification,
    commonProblems: input.commonProblems,
    safetyConsiderations: input.safetyConsiderations,
    learningRequirementIds: [],
    status: input.status ?? "not-started",
    documentationBasis: input.documentationBasis,
    documentationNotes: input.documentationNotes,
    missingInformation: uniqueStrings(input.missingInformation),
    notes: [],
    completedAt: null,
    completedValidity: null,
    validityReason: null,
    aiGuidance: null,
    updatedAt: null,
  };
}

/* -------------------------------------------------------------------------- */
/* Stage/task builders                                                        */
/* -------------------------------------------------------------------------- */

function requirementsTaskContent(ctx: BuildContext): TaskContent {
  const blueprint = ctx.blueprint;
  const analysis = ctx.analysis;
  const capabilities =
    analysis?.requirements.expectedCapabilities?.slice(0, 5) ??
    (blueprint.systemOverview ? [blueprint.systemOverview] : []);
  const items = analysis?.requirements.items ?? [];
  const uncertain = items.filter((item) => item.source !== "student").slice(0, 4);
  const constraints: string[] = [];
  constraints.push(
    ctx.project.budget != null
      ? `Budget: up to $${ctx.project.budget} (known component estimates only; shipping and unknowns are not included).`
      : "Budget: not set — record what you can spend before buying parts.",
  );
  const time = ctx.project.availableTime;
  constraints.push(
    time.totalHours != null
      ? `Time: about ${time.totalHours} hours available${time.hoursPerWeek != null ? ` (${time.hoursPerWeek} h/week)` : ""}.`
      : "Time: not set — record how many hours per week you can build.",
  );
  constraints.push(`Experience level: ${ctx.experienceLevel}.`);
  constraints.push(`Available tools: ${ctx.project.availableTools.length > 0 ? ctx.project.availableTools.join(", ") : "none listed"}.`);
  constraints.push(`Available materials: ${ctx.project.availableMaterials.length > 0 ? ctx.project.availableMaterials.join(", ") : "none listed"}.`);
  if (ctx.blueprint.safetyStatus !== "standard") {
    constraints.push(`Safety status: ${ctx.blueprint.safetyStatus.replace(/-/g, " ")}.`);
  }
  const instructions = [
    `Read the project objective: ${blueprint.objective || ctx.project.objective}`,
    capabilities.length > 0
      ? `List what the finished project should be able to do: ${capabilities.join("; ")}.`
      : "Write down what the finished project should be able to do and how you will observe it working.",
    `Review the project constraints before starting: ${constraints.join(" ")}`,
    uncertain.length > 0
      ? `These requirement items are assumptions or still need clarification — do not treat them as confirmed: ${uncertain.map((item) => `${item.text} (${item.source.replace(/-/g, " ")})`).join("; ")}.`
      : "The engineering analysis lists no marked assumptions. Still, note any detail you had to guess.",
    "Open the build plan overview and note how each stage traces back to the objective. Later tasks become ready only when their prerequisites are complete.",
  ];
  const missing = [
    ...(analysis?.missingInformation ?? []).slice(0, 3),
    ...uncertain.map((item) => `Unconfirmed requirement (${item.source.replace(/-/g, " ")}): ${item.text}`),
  ];
  return {
    title: "Understand the project requirements",
    description: `Read the objective, capabilities, constraints, and open questions for ${ctx.project.title} before touching parts.`,
    purpose: `Every build task should trace back to the project objective. Reading the requirements and constraints first prevents building the wrong thing or exceeding budget, time, or safety limits.`,
    instructions,
    expectedResult: "You can state the project objective, intended capabilities, and main constraints, and you know which items are still assumptions.",
    completionCriteria: [
      "You can state the project objective and intended capabilities in your own words.",
      "Budget, time, tools, and materials constraints are recorded and understood.",
      "Every assumption or unresolved requirement is marked for verification.",
    ],
    verification: {
      procedure: [
        "Explain the objective and constraints in one or two sentences without looking at the screen.",
        "Check that each blueprint stage supports at least one objective or capability.",
        "List any assumption or missing detail you will verify during the build.",
      ],
      expectedObservation: "The objective, capabilities, and constraints are clear and consistent with the planned stages.",
      failureConditions: ["You cannot explain why a stage is needed.", "A stated capability is not supported by any stage or component."],
      troubleshooting: [
        "If a requirement feels vague, write a measurable version and mark it for review.",
        "If the scope is too large for your time or budget, use the feasibility and alternatives tabs before starting assembly.",
      ],
    },
    commonProblems: [
      "Skipping the requirements makes later changes harder to judge — do not rush this task.",
      "Treating an assumption as a fact can lead to buying the wrong part; mark it clearly.",
    ],
    safetyConsiderations: baseSafetyNotes(ctx),
    documentationBasis: "project-plan",
    documentationNotes: ["This task derives from your project requirements and engineering analysis, not from component datasheets."],
    missingInformation: uniqueStrings(missing).slice(0, 5),
  };
}

function inspectComponentsTaskContent(ctx: BuildContext): TaskContent {
  const componentLines = ctx.components.map((component) => {
    const catalog = ctx.catalogByProjectId.get(component.id) ?? null;
    if (!catalog) {
      return `- ${component.name}${component.quantity > 1 ? ` ×${component.quantity}` : ""}: NOT LINKED to catalog documentation. Find the exact part number and datasheet; treat specifications as unverified.`;
    }
    const summary = specSummary(catalog).slice(0, 3).join("; ");
    return `- ${component.name}${component.quantity > 1 ? ` ×${component.quantity}` : ""} (${CATALOG_VERIFICATION_LABELS[catalog.verificationStatus]}): confirm the physical part matches ${catalog.manufacturer ?? "the catalog record"}${catalog.model ? ` model ${catalog.model}` : ""}. Catalog specs: ${summary || "none listed"}.`;
  });
  const missingTools = findMissingResources(ctx.blueprint.requiredTools, ctx.project.availableTools);
  const missingMaterials = findMissingResources(ctx.blueprint.requiredMaterials, ctx.project.availableMaterials);
  const missingSoftware = findMissingResources(ctx.blueprint.requiredSoftware ?? [], ctx.project.availableSoftware ?? []);
  const cost = summarizeComponentCosts(ctx.components);
  const missingBudgetNote =
    ctx.project.budget != null && cost.knownTotal > ctx.project.budget
      ? `Known component estimates already exceed the budget by $${(cost.knownTotal - ctx.project.budget).toFixed(2)}. Do not buy parts until you decide how to adjust the design or budget.`
      : null;
  const incompatible = ctx.report.results.filter((result) => result.status === "incompatible");
  const conditional = ctx.report.results.filter((result) => result.status === "compatible-with-conditions");
  const unknownResults = ctx.report.results.filter((result) => result.status === "unknown");
  const instructions: string[] = [
    "Lay out all selected components on a clean, dry surface away from power. Count quantities against the Required Resources list.",
    componentLines.length > 0
      ? `Inspect each selected component against its documentation:\n${componentLines.join("\n")}`
      : "No components are recorded in this project yet. Add components in the Components tab and regenerate the blueprint before assembly.",
    `Review the available tools and materials. Missing tools: ${missingTools.length > 0 ? missingTools.join(", ") : "none identified by name matching"}. Missing materials: ${missingMaterials.length > 0 ? missingMaterials.join(", ") : "none identified"}. Missing software: ${missingSoftware.length > 0 ? missingSoftware.join(", ") : "none identified"}. Name matching does not check condition or quantity — inspect items yourself.`,
    `Check the compatibility results: ${ctx.report.summary.compatible} compatible, ${ctx.report.summary.conditional} with conditions, ${ctx.report.summary.incompatible} incompatible, ${ctx.report.summary.unknown} unknown.${
      incompatible.length > 0
        ? ` Incompatibilities to resolve before assembly: ${incompatible.slice(0, 5).map((result) => `${result.title} — ${result.summary}`).join(" | ")}.`
        : " No incompatible results are currently listed."
    }${
      conditional.length > 0
        ? ` Conditions to check: ${conditional.slice(0, 4).map((result) => `${result.title} — ${result.summary}`).join(" | ")}.`
        : ""
    }${unknownResults.length > 0 ? ` ${unknownResults.length} result(s) are unknown because specifications are missing; look them up in the datasheets.` : ""}`,
    cost.unknownCostComponents.length > 0
      ? `Known component estimates total $${cost.knownTotal.toFixed(2)}; ${cost.unknownCostComponents.length} item(s) have no cost data (${cost.unknownCostComponents.slice(0, 5).join(", ")}).`
      : `Known component estimates total $${cost.knownTotal.toFixed(2)} (rough estimates, not supplier quotes).`,
    ...(missingBudgetNote ? [missingBudgetNote] : []),
    "Record any damaged, missing, or different parts in this task's notes/issues before continuing.",
  ];
  const missing = [
    ...ctx.components
      .filter((component) => !ctx.catalogByProjectId.get(component.id))
      .map((component) => `"${component.name}" has no linked catalog documentation.`),
    ...ctx.report.missingSpecifications.slice(0, 4).map((item) => `${item.componentName}: ${item.missing.join(", ")} missing (${item.reason})`),
  ];
  return {
    title: "Inspect and organize components",
    description: `Check every selected part for ${ctx.project.title} against its documentation, count the kit, and confirm tools and materials before assembly.`,
    purpose: "Inspecting parts first catches wrong models, missing pieces, and known compatibility problems before they become hard-to-find faults during assembly.",
    instructions,
    expectedResult: "Every selected part is counted and checked against its documentation, tools and materials are laid out, and unresolved issues are recorded.",
    completionCriteria: [
      "Every selected component is present and matches its planned role or catalog record.",
      "Missing tools, materials, and software are identified and do not block the next stage without a plan.",
      "Known incompatibilities and missing specifications are recorded before assembly starts.",
    ],
    verification: {
      procedure: [
        "Count each component line against the Required Resources section.",
        "Compare each physical part marking/model with its catalog record or datasheet.",
        "Review the compatibility summary and record any unresolved incompatibility or missing specification.",
      ],
      expectedObservation: "The physical kit matches the plan, or every mismatch is recorded with a plan to resolve it.",
      failureConditions: ["A required part is missing or is a different model.", "An incompatible pair is present and has no approved resolution."],
      troubleshooting: [
        "Part differs from the catalog — do not substitute without checking its datasheet and updating the project component.",
        "Component missing from the kit — record it as an issue and wait to start tasks that need it.",
      ],
    },
    commonProblems: [
      "Using a similar part without checking its specifications can cause damage — verify the exact model.",
      "Trusting unverified catalog or estimated data — confirm critical values in the datasheet.",
    ],
    safetyConsiderations: baseSafetyNotes(ctx),
    documentationBasis: documentationBasisFor(
      ctx.components.map((component) => ({
        catalog: ctx.catalogByProjectId.get(component.id) ?? null,
        role: ctx.roleByProjectId.get(component.id) ?? "other",
      })),
      "prepare",
    ),
    documentationNotes: [
      "This inspection task summarizes catalog records and verification statuses for every selected component.",
    ],
    missingInformation: uniqueStrings(missing).slice(0, 6),
  };
}

function resolveCompatibilityTaskContent(ctx: BuildContext): TaskContent {
  const incompatible = ctx.report.results.filter((result) => result.status === "incompatible");
  const results = incompatible.slice(0, 6);
  const instructions = [
    "Do not power or assemble the affected parts yet. Review each open incompatibility below with the Compatibility tab open.",
    ...results.map(
      (result, index) =>
        `${index + 1}. ${result.title}: ${result.summary} Why: ${result.explanation} Suggested next step: ${result.nextSteps[0] ?? "Use the Compatibility tab to review approved alternatives."}`,
    ),
    "Choose a resolution in the Compatibility tab (an alternative part, added component, or design change) and review its change-impact report before approving it. If a result is caused by missing or unverified data, look up the specification instead of guessing.",
    "After applying an approved change, regenerate or review the updated build plan and confirm this task's incompatibility list is clear before continuing.",
  ];
  return {
    title: "Resolve known compatibility conflicts",
    description: `Address the ${incompatible.length} incompatible compatibility result${incompatible.length === 1 ? "" : "s"} found in ${ctx.project.title} before building.`,
    purpose: "Known incompatibilities such as wrong voltage, current, or logic levels can damage parts or prevent the system from working. Resolving them first avoids building on a flawed design.",
    instructions,
    expectedResult: "Every listed incompatibility is resolved, or the student has an approved design change recorded, before any affected assembly task starts.",
    completionCriteria: [
      "Each listed incompatibility has an approved resolution or is confirmed not to apply.",
      "The compatibility report no longer lists an unresolved incompatibility for the selected parts.",
      "The build plan has been updated after the resolution.",
    ],
    verification: {
      procedure: [
        "Open the Compatibility tab and check for remaining incompatible results.",
        "Compare each resolved result with the approved change in the project change history.",
        "Re-run the compatibility check and record the new summary.",
      ],
      expectedObservation: "No incompatible results remain for the selected components, or every remaining item has a documented plan.",
      failureConditions: ["An incompatible result remains and assembly has started.", "The chosen replacement introduces a new conflict."],
      troubleshooting: [
        "The same conflict persists — confirm the replacement was actually applied and the components were refreshed.",
        "A new conflict appears — review its impact report and compare alternatives before approving another change.",
      ],
    },
    commonProblems: [
      "Selecting a replacement without checking its own specs — review the new compatibility results.",
      "Assuming a missing value is fine — unknown results are not proof of compatibility.",
    ],
    safetyConsiderations: [
      ...baseSafetyNotes(ctx),
      "Do not apply power to components with a known electrical incompatibility.",
    ],
    documentationBasis: "project-plan",
    documentationNotes: [
      "This task comes from deterministic compatibility results and the selected components' catalog data.",
    ],
    missingInformation: results.length === 0 ? ["No incompatibility details were found when generating this task. Re-run compatibility and regenerate the blueprint."] : [],
  };
}

interface StagePlanTaskContent {
  content: TaskContent;
  tools: string[];
  materials: string[];
  skills: string[];
  software: string[];
}

function noComponentStageContent(ctx: BuildContext, stage: ProjectStage): StagePlanTaskContent {
  const text = `${stage.title} ${stage.description} ${stage.phase ?? ""} ${stage.estimatedDuration}`.toLowerCase();
  const isDesign = /\b(design|layout|plan|sketch|diagram|blueprint|architecture)\b/.test(text);
  const isProgram = /\b(program|code|software|firmware|configur)\b/.test(text) && !/\b(configur\w*)\b.*\b(power|motor)\b/.test(text);
  const isTest = /\b(test|calibrat|measur|verify|validat|inspect)\b/.test(text);
  const isAcquire = /\b(acquire|purchase|order|gather|collect|buy|shop)\b/.test(text);
  const controllerNames = ctx.components
    .filter((component) => ctx.roleByProjectId.get(component.id) === "controller")
    .map((component) => component.name);
  const subsystemNames = (ctx.blueprint.subsystems ?? []).map((subsystem) => subsystem.name);
  const stageCriteria =
    stage.completionCriteria.length > 0
      ? stage.completionCriteria
      : [`The outcome described for "${stage.title}" is achieved and can be demonstrated.`];
  const stageComponents = (stage.requiredComponents ?? [])
    .map((id) => ctx.componentById.get(id)?.name)
    .filter((name): name is string => Boolean(name));
  const instructions: string[] = [];
  if (isDesign) {
    instructions.push(
      `Review the requirements and constraints that apply to "${stage.title}": ${ctx.blueprint.objective || ctx.project.objective}`,
      stageComponents.length > 0
        ? `Use the selected component dimensions and specifications where available: ${stageComponents.slice(0, 5).join(", ")}. Check any dimension that is not listed in the catalog by measuring the physical part or reading its datasheet.`
        : `List the subsystems and parts affected by this design step${subsystemNames.length > 0 ? ` (${subsystemNames.slice(0, 5).join(", ")})` : ""}.`,
      "Sketch the layout or design with dimensions. Mark mounting points, clearances, cable routes, and moving parts so nothing rubs or blocks another part.",
      `Check the design against the stage description: ${stage.description}`,
      "Record design decisions, assumptions, and anything that must be measured or verified before building.",
    );
  } else if (isProgram) {
    instructions.push(
      controllerNames.length > 0
        ? `Open the development environment for ${controllerNames.slice(0, 2).join(" and ")} and confirm the board is detected. Use the documented libraries and pin/bus assignments from earlier tasks.`
        : "No controller is linked to this project. Confirm which device will run this software before writing code; otherwise mark this task blocked in your notes.",
      `Break the required behavior into small steps: ${stage.description}`,
      "Implement one step at a time and print or display a debug value over serial so you can see what the program observes and decides.",
      "Test each branch and threshold with realistic values, including just below and above any threshold you choose. Record the thresholds in your notes.",
      "Save a copy of the working program and record which version was tested on the hardware.",
    );
  } else if (isTest) {
    instructions.push(
      `Review the test goal for "${stage.title}": ${stage.description}`,
      `Write down the expected result before measuring: ${stage.expectedResult || stageCriteria[0]}`,
      "Perform each measurement or check in the stage completion criteria one at a time and record the actual value, not just pass/fail.",
      "If a result is outside the expected range, check power, ground, and wiring first, then use the Troubleshooting tab with the observed symptom.",
      "Record the test conditions (supply voltage, environment, load) alongside the results so the test can be repeated.",
    );
  } else if (isAcquire) {
    const missingTools = findMissingResources(ctx.blueprint.requiredTools, ctx.project.availableTools);
    const missingMaterials = findMissingResources(ctx.blueprint.requiredMaterials, ctx.project.availableMaterials);
    instructions.push(
      `List the parts, tools, and materials this stage needs for: ${stage.description}`,
      `Check the Required Resources section. Currently missing by name matching — tools: ${missingTools.length > 0 ? missingTools.join(", ") : "none listed"}; materials: ${missingMaterials.length > 0 ? missingMaterials.join(", ") : "none listed"}.`,
      "Confirm sizes, voltages, and connector types against the selected component records before ordering or borrowing anything.",
      "Record what you obtained, what is still missing, and any substitution you had to make. If you substitute a part, update the project components and review the change impact before building.",
    );
  } else {
    instructions.push(
      `Review the stage goal: ${stage.description}`,
      stageComponents.length > 0
        ? `Gather the parts involved: ${stageComponents.slice(0, 6).join(", ")}.`
        : `Gather the tools and materials listed for this task and review the related components and subsystems${subsystemNames.length > 0 ? ` (${subsystemNames.slice(0, 4).join(", ")})` : ""}.`,
      "Perform the work in small, reversible steps. Disconnect power before changing connections, and keep cables and moving parts clear.",
      `Compare the observed result with the expected result: ${stage.expectedResult || stageCriteria[0]}`,
      "Record what you did, what you observed, and anything that remains unverified.",
    );
  }
  if (isProgram && controllerNames.length === 0) {
    // Missing controller note follows below.
  }
  const missing: string[] = [];
  if (controllerNames.length === 0 && isProgram) {
    missing.push("No controller with linked documentation is selected, so the programming environment and pin functions are not confirmed.");
  }
  if (isDesign) {
    missing.push("Exact dimensions, hole patterns, and mounting details must be checked against the physical parts or manufacturer drawings; they are not stored for this stage.");
  }
  if (isProgram && !isDesign) {
    missing.push("Exact pin assignments and library APIs are not stored in FORGE; confirm them from the controller and component documentation.");
  }
  if (!isDesign && !isProgram && !isTest && !isAcquire) {
    missing.push("This stage has no linked component tasks, so its detailed technical steps are based only on the project plan and need verification against component documentation.");
  }
  const tools = isProgram
    ? ctx.blueprint.requiredTools.filter((tool) => /computer|laptop|software|ide|programmer|usb/i.test(tool))
    : ctx.blueprint.requiredTools;
  const materials = isDesign || isAcquire
    ? ctx.blueprint.requiredMaterials
    : [];
  const skills = ctx.blueprint.requiredSkills;
  const software = isProgram ? (ctx.blueprint.requiredSoftware ?? []) : [];
  return {
    content: {
      title: stage.title,
    description: stage.description,
    purpose: `Complete the project stage "${stage.title}" so the next dependent stage has what it needs.`,
    instructions,
    expectedResult: stage.expectedResult || `The work in "${stage.title}" is complete and meets its completion criteria.`,
    completionCriteria: stageCriteria.length > 0 ? stageCriteria : [`"${stage.title}" is finished and checked against its expected result.`],
    verification: {
      procedure: [
        ...stageCriteria.map((criterion) => `Check: ${criterion}`),
        "Record pass/fail and the evidence (measurement, observation, or saved file).",
      ],
      expectedObservation: stage.expectedResult || "Each completion criterion is satisfied.",
      failureConditions: ["Any completion criterion is not met.", "The result cannot be repeated under the same conditions."],
      troubleshooting: [
        "Re-read the stage description and check each step was performed in order.",
        "Check power, connections, and saved software version before changing the design.",
        "Describe the symptom in the Troubleshooting tab to get project-aware diagnostic steps.",
      ],
    },
    commonProblems: [
      "Rushing to the next stage before recording results — record what you observed first.",
      "Changing several things at once when something fails — change one thing at a time.",
    ],
    safetyConsiderations: baseSafetyNotes(ctx),
    documentationBasis: "project-plan",
      documentationNotes: [
        "This stage has no component-specific task in the current project data; steps are derived from the project plan and require verification against component documentation.",
      ],
      missingInformation: uniqueStrings(missing).slice(0, 4),
    },
    tools,
    materials,
    skills,
    software,
  };
}

/* -------------------------------------------------------------------------- */
/* Main generator                                                             */
/* -------------------------------------------------------------------------- */

export interface GenerateBuildBlueprintOptions {
  now?: string;
  revision?: number;
  versionId?: string;
  changeSummary?: string | null;
}

export function generateBuildBlueprint(
  project: EngineeringProject,
  options: GenerateBuildBlueprintOptions = {},
): BuildBlueprint | null {
  return buildBlueprintInternal(project, options);
}

function buildBlueprintInternal(
  project: EngineeringProject,
  options: GenerateBuildBlueprintOptions,
): BuildBlueprint | null {
  const timestamp = options.now ?? new Date().toISOString();
  const ctx = makeContext(project, timestamp);
  if (!ctx) return null;
  const blueprint = ctx.blueprint;
  const revision = options.revision ?? (project.buildBlueprint?.revision ?? 0) + 1;
  const versionId = options.versionId ?? `bpv-${sanitizeIdPart(project.id)}-r${revision}`;
  const blueprintId = `bp-${sanitizeIdPart(project.id)}-r${revision}`;
  const stagesInput = blueprint.stages ?? [];
  const subsystems = blueprint.subsystems ?? [];

  /* ------------------------------ IDs and ordering ----------------------- */

  const usedStageIds = new Set<string>();
  const usedTaskIds = new Set<string>();
  const tasks: BuildTask[] = [];
  const buildStages: BlueprintStage[] = [];
  const buildStageLastTask = new Map<string, string>(); // build stage id -> last task id

  const makeStageId = (base: string) => uniqueId(base, usedStageIds, 90);
  const makeTaskId = (base: string) => uniqueId(base, usedTaskIds, 110);

  /* ------------------------------ Duration split ------------------------- */

  const totalHours = blueprint.estimatedTotalHours;
  const incompatibleResults = ctx.report.results.filter((result) => result.status === "incompatible");
  const needsResolveTask = incompatibleResults.length > 0;
  const prepHours = totalHours != null ? round1(totalHours * 0.15) : null;
  const integrationHours = totalHours != null ? round1(totalHours * 0.08) : null;
  const finalHours = totalHours != null ? round1(totalHours * 0.07) : null;
  const contentPoolHours =
    totalHours != null
      ? Math.max(0.1, totalHours - (prepHours ?? 0) - (integrationHours ?? 0) - (finalHours ?? 0))
      : null;

  // Components that are not referenced by any source stage's requiredComponents.
  const sourceStageComponentIds = new Set<string>();
  for (const stage of stagesInput) {
    for (const id of stage.requiredComponents ?? []) {
      if (ctx.componentById.has(id)) sourceStageComponentIds.add(id);
    }
  }
  // Also treat components referenced by stages that no longer exist? Any component not
  // explicitly covered gets its own extra stage so every selected part has a task.
  const extraComponentIds = ctx.components
    .map((component) => component.id)
    .filter((id) => !sourceStageComponentIds.has(id));
  const hasExtraStage = extraComponentIds.length > 0;

  const stageWeights: { key: string; weight: number; explicitHours: number | null; sourceIndex: number }[] = [];
  stagesInput.forEach((stage, index) => {
    stageWeights.push({
      key: `source:${stage.id}`,
      weight: stage.estimatedDurationHours != null && stage.estimatedDurationHours > 0 ? stage.estimatedDurationHours : 1,
      explicitHours:
        stage.estimatedDurationHours != null && stage.estimatedDurationHours > 0
          ? stage.estimatedDurationHours
          : null,
      sourceIndex: index,
    });
  });
  if (hasExtraStage) {
    stageWeights.push({ key: "extra", weight: 0.5, explicitHours: null, sourceIndex: stagesInput.length });
  }
  const totalWeight = stageWeights.reduce((sum, item) => sum + item.weight, 0);
  const stageAllocatedHours = new Map<string, number | null>();
  for (const item of stageWeights) {
    if (item.explicitHours != null) {
      stageAllocatedHours.set(item.key, item.explicitHours);
    } else if (contentPoolHours != null && totalWeight > 0) {
      stageAllocatedHours.set(item.key, round1((contentPoolHours * item.weight) / totalWeight));
    } else {
      stageAllocatedHours.set(item.key, null);
    }
  }

  /* ------------------------------ Preparation stage ----------------------- */

  const prepStageId = makeStageId(`bb-stage-prepare-${project.id}`);
  const prepTaskIds: string[] = [];
  let lastName: string | null = null;
  {
    const content = requirementsTaskContent(ctx);
    const taskId = makeTaskId("bt-prepare-requirements");
    const hours = prepHours != null ? round1(prepHours * (needsResolveTask ? 0.3 : 0.4)) : null;
    tasks.push(
      makeTask({
        ...content,
        id: taskId,
        stageId: prepStageId,
        subsystemId: null,
        subsystemName: null,
        scope: "prepare",
        primaryComponentId: null,
        requiredComponents: [],
        requiredTools: [],
        requiredMaterials: [],
        requiredSkills: [],
        requiredSoftware: [],
        resources: [],
        estimatedDurationHours: hours,
        prerequisiteTaskIds: [],
        status: "not-started",
      }),
    );
    prepTaskIds.push(taskId);
    lastName = taskId;
  }
  {
    const content = inspectComponentsTaskContent(ctx);
    const taskId = makeTaskId("bt-prepare-inspect-components");
    const hours = prepHours != null ? round1(prepHours * (needsResolveTask ? 0.4 : 0.6)) : null;
    const requiredComponents = ctx.components.map((component) => component.id);
    tasks.push(
      makeTask({
        ...content,
        id: taskId,
        stageId: prepStageId,
        subsystemId: null,
        subsystemName: null,
        scope: "prepare",
        primaryComponentId: null,
        requiredComponents,
        requiredTools: blueprint.requiredTools,
        requiredMaterials: blueprint.requiredMaterials,
        requiredSkills: blueprint.requiredSkills,
        requiredSoftware: blueprint.requiredSoftware ?? [],
        resources: buildTaskResources(ctx, {
          componentIds: requiredComponents,
          tools: blueprint.requiredTools,
          materials: blueprint.requiredMaterials,
          software: blueprint.requiredSoftware ?? [],
          skills: blueprint.requiredSkills,
        }),
        estimatedDurationHours: hours,
        prerequisiteTaskIds: [lastName],
        status: "not-started",
      }),
    );
    prepTaskIds.push(taskId);
    lastName = taskId;
  }
  if (needsResolveTask) {
    const content = resolveCompatibilityTaskContent(ctx);
    const taskId = makeTaskId("bt-prepare-resolve-compatibility");
    const hours = prepHours != null ? Math.max(0.1, round1(prepHours * 0.3)) : null;
    const affectedIds = uniqueStrings(
      incompatibleResults.flatMap((result) => result.components.map((component) => component.id)),
    ).filter((id) => ctx.componentById.has(id));
    const requiredComponents = affectedIds.length > 0 ? affectedIds : ctx.components.map((component) => component.id);
    tasks.push(
      makeTask({
        ...content,
        id: taskId,
        stageId: prepStageId,
        subsystemId: null,
        subsystemName: null,
        scope: "prepare",
        primaryComponentId: null,
        requiredComponents,
        requiredTools: ["Multimeter"],
        requiredMaterials: [],
        requiredSkills: blueprint.requiredSkills,
        requiredSoftware: blueprint.requiredSoftware ?? [],
        resources: buildTaskResources(ctx, {
          componentIds: requiredComponents,
          tools: blueprint.requiredTools,
          materials: [],
          software: [],
          skills: blueprint.requiredSkills,
        }),
        estimatedDurationHours: hours,
        prerequisiteTaskIds: [lastName],
        status: "not-started",
      }),
    );
    prepTaskIds.push(taskId);
    lastName = taskId;
  }
  const prepStage: BlueprintStage = {
    id: prepStageId,
    title: "Plan and prepare",
    description: "Understand the requirements, check components against documentation, and resolve known compatibility conflicts before building.",
    order: 1,
    sourceStageId: null,
    taskIds: prepTaskIds,
    prerequisiteStageIds: [],
    estimatedDurationHours: prepHours,
  };
  buildStages.push(prepStage);
  buildStageLastTask.set(prepStageId, lastName!);

  const stageEntryReason = (stageTitle: string) => `Stage "${stageTitle}" must be completed first.`;

  /* ------------------------------ Subsystem ordering ---------------------- */

  const subsystemDependencies = new Map<string, string[]>();
  for (const subsystem of subsystems) {
    subsystemDependencies.set(
      subsystem.id,
      (subsystem.dependencies ?? []).filter((depId) => subsystems.some((item) => item.id === depId)),
    );
  }
  // Topological order of subsystems (dependencies first) for stable task order.
  const subsystemOrder = new Map<string, number>();
  {
    const visited = new Set<string>();
    const visiting = new Set<string>();
    let counter = 0;
    const visit = (id: string) => {
      if (visited.has(id) || visiting.has(id)) return;
      visiting.add(id);
      for (const dep of subsystemDependencies.get(id) ?? []) visit(dep);
      visiting.delete(id);
      visited.add(id);
      subsystemOrder.set(id, counter++);
    };
    for (const subsystem of subsystems) visit(subsystem.id);
  }
  const subsystemSort = (a: ProjectComponent, b: ProjectComponent): number => {
    const orderA = subsystemOrder.get(a.subsystemId ?? "") ?? Number.MAX_SAFE_INTEGER;
    const orderB = subsystemOrder.get(b.subsystemId ?? "") ?? Number.MAX_SAFE_INTEGER;
    return orderA - orderB;
  };
  // Latest task created for each subsystem (for architecture dependency edges).
  const latestTaskBySubsystem = new Map<string, string>();

  /* ------------------------------ Stage builder helper -------------------- */

  const buildContentStage = (
    input: {
      key: string;
      sourceStage: ProjectStage | null;
      title: string;
      description: string;
      sourceStageId: string | null;
      stageOrder: number;
      entryPrereqTaskIds: string[];
      entryReasonTexts: Map<string, string>;
      prerequisiteStageIds: string[];
      stageHours: number | null;
      componentIds: string[];
      verifyTask: boolean;
    },
  ): BlueprintStage => {
    const stageId = makeStageId(
      input.sourceStage ? `bb-stage-${input.sourceStage.id}` : `bb-stage-extra-components`,
    );
    const taskIdsForStage: string[] = [];
    let previousTaskId: string | null = null;
    const firstPrereqs = [...input.entryPrereqTaskIds];
    const reasons = new Map(input.entryReasonTexts);
    const componentsSorted = [...input.componentIds]
      .map((id) => ctx.componentById.get(id))
      .filter((component): component is ProjectComponent => component != null)
      .sort(subsystemSort);

    const componentCount = componentsSorted.length;
    const verifyCount = input.verifyTask && componentCount > 0 ? 1 : 0;
    const totalUnits = componentCount + verifyCount;
    const componentShare =
      input.stageHours != null && totalUnits > 0
        ? round1((input.stageHours * (verifyCount > 0 ? 0.7 : 1)) / Math.max(1, componentCount))
        : null;
    const verifyHours =
      input.stageHours != null && verifyCount > 0
        ? Math.max(0.1, round1(input.stageHours - (componentShare ?? 0) * componentCount))
        : null;

    for (const component of componentsSorted) {
      const catalog = ctx.catalogByProjectId.get(component.id) ?? null;
      const role = ctx.roleByProjectId.get(component.id) ?? "other";
      const content = componentTaskContent(ctx, component, catalog, role);
      const subsystem = component.subsystemId ? ctx.subsystemById.get(component.subsystemId) ?? null : null;
      const baseTaskId = makeTaskId(
        input.sourceStage
          ? `bt-${input.sourceStage.id}-${component.id}`
          : `bt-extra-${component.id}`,
      );
      const prereqIds: string[] = [];
      const prereqReasons = new Map(reasons);
      if (previousTaskId) {
        prereqIds.push(previousTaskId);
        prereqReasons.set(previousTaskId, `Previous task in stage "${input.title}" must be completed first.`);
      } else {
        for (const entryId of firstPrereqs) prereqIds.push(entryId);
      }
      // Subsystem dependency edges: only to tasks that already exist, preserving acyclicity.
      for (const depSubsystemId of subsystemDependencies.get(component.subsystemId ?? "") ?? []) {
        const depTaskId = latestTaskBySubsystem.get(depSubsystemId);
        if (depTaskId && !prereqIds.includes(depTaskId) && depTaskId !== baseTaskId) {
          prereqIds.push(depTaskId);
          const depSubsystem = ctx.subsystemById.get(depSubsystemId);
          prereqReasons.set(
            depTaskId,
            `Subsystem "${subsystem?.name ?? subsystem?.id}" depends on "${depSubsystem?.name ?? depSubsystemId}".`,
          );
        }
      }
      const tools = toolsForRole(ctx, role, catalog);
      const materials = materialsForRole(ctx, role);
      const software = softwareForComponent(catalog);
      const skills = skillsForRole(ctx, role);
      const task = makeTask({
        ...content,
        id: baseTaskId,
        stageId,
        subsystemId: component.subsystemId ?? null,
        subsystemName: subsystem?.name ?? null,
        scope: "component",
        primaryComponentId: component.id,
        requiredComponents: [component.id],
        requiredTools: tools,
        requiredMaterials: materials,
        requiredSkills: skills,
        requiredSoftware: software,
        resources: buildTaskResources(ctx, {
          componentIds: [component.id],
          tools,
          materials,
          software,
          skills,
        }),
        estimatedDurationHours: componentShare,
        prerequisiteTaskIds: prereqIds,
        status: "not-started",
      });
      tasks.push(task);
      taskIdsForStage.push(task.id);
      previousTaskId = task.id;
      if (component.subsystemId) latestTaskBySubsystem.set(component.subsystemId, task.id);
    }

    if (componentCount === 0 && input.sourceStage) {
      const stagePlan = noComponentStageContent(ctx, input.sourceStage);
      const { content, tools, materials, skills, software } = stagePlan;
      const task = makeTask({
        ...content,
        id: makeTaskId(`bt-${input.sourceStage.id}`),
        stageId,
        subsystemId: null,
        subsystemName: null,
        scope: "stage",
        primaryComponentId: null,
        requiredComponents: [],
        requiredTools: tools,
        requiredMaterials: materials,
        requiredSkills: skills,
        requiredSoftware: software,
        resources: buildTaskResources(ctx, {
          componentIds: [],
          tools,
          materials,
          software,
          skills,
        }),
        estimatedDurationHours: input.stageHours,
        prerequisiteTaskIds: firstPrereqs,
        status: "not-started",
      });
      tasks.push(task);
      taskIdsForStage.push(task.id);
      previousTaskId = task.id;
    }

    if (verifyCount > 0 && input.sourceStage) {
      const sourceStage = input.sourceStage;
      const stageComponents = componentsSorted;
      const componentIds = stageComponents.map((component) => component.id);
      const stageEntries = stageComponents.map((component) => ({
        catalog: ctx.catalogByProjectId.get(component.id) ?? null,
        role: ctx.roleByProjectId.get(component.id) ?? "other",
      }));
      const criteria =
        sourceStage.completionCriteria.length > 0
          ? sourceStage.completionCriteria
          : ["The stage's required components are assembled and pass a basic check."];
      const findings = compatibilityFindings(ctx, componentIds);
      const stageMissing = uniqueStrings(
        stageComponents.flatMap((component) =>
          missingInfoForComponent(
            component,
            ctx.catalogByProjectId.get(component.id) ?? null,
            ctx.roleByProjectId.get(component.id) ?? "other",
          ),
        ),
      ).slice(0, 4);
      const instructions: string[] = [
        `Review the stage completion criteria for "${input.title}" and gather the parts and tools needed to check them.`,
        ...criteria.map((criterion) => `Verify: ${criterion}`),
        findings.length > 0
          ? `Review the compatibility findings involving this stage's components: ${findings.join(" | ")}`
          : "Review the Compatibility tab for conditions or unknown results involving this stage's components before treating the stage as done.",
        "Record the actual observed result for each criterion, including any value that differs from the expected result or any specification that is still unverified.",
        "If a check fails, keep the task in progress, describe the symptom, and use the troubleshooting steps in the component tasks before continuing.",
      ];
      const verifyPrereqs = previousTaskId ? [previousTaskId] : firstPrereqs;
      const task = makeTask({
        id: makeTaskId(`bt-verify-${sourceStage.id}`),
        title: `Verify stage: ${input.title}`,
        description: `Confirm the completed work in "${input.title}" meets the stage completion criteria before the next stage depends on it.`,
        purpose: `The next stage assumes "${input.title}" works. Recording evidence for each criterion catches problems before they are buried under later work.`,
        stageId,
        subsystemId: null,
        subsystemName: null,
        scope: "verify",
        primaryComponentId: null,
        requiredComponents: componentIds,
        requiredTools: blueprint.requiredTools,
        requiredMaterials: blueprint.requiredMaterials,
        requiredSkills: blueprint.requiredSkills,
        requiredSoftware: blueprint.requiredSoftware ?? [],
        resources: buildTaskResources(ctx, {
          componentIds,
          tools: blueprint.requiredTools,
          materials: blueprint.requiredMaterials,
          software: blueprint.requiredSoftware ?? [],
          skills: blueprint.requiredSkills,
        }),
        estimatedDurationHours: verifyHours,
        prerequisiteTaskIds: verifyPrereqs,
        status: "not-started",
        instructions,
        expectedResult: sourceStage.expectedResult || "All stage completion criteria are met and the observed results are recorded.",
        completionCriteria: [
          ...criteria,
          "Observed results (pass/fail and evidence) are recorded for each criterion.",
        ],
        verification: {
          procedure: [
            ...criteria.map((criterion) => `Check: ${criterion}`),
            "Record the observed value, behavior, or artifact for each check.",
            "Confirm no known incompatibility or missing specification is left unaddressed for the parts in this stage.",
          ],
          expectedObservation: sourceStage.expectedResult || "Every stage completion criterion is satisfied.",
          failureConditions: [
            "Any completion criterion is not met.",
            "A known incompatibility remains unresolved for components in this stage.",
            "A result cannot be repeated.",
          ],
          troubleshooting: [
            "Re-test with the correct supply voltage and secure connections.",
            "Check the component tasks' verification sections for the failing part.",
            "Describe the symptom in the Troubleshooting tab for project-aware diagnostic steps.",
          ],
        },
        commonProblems: [
          "Marking a stage done because parts are assembled — confirm the behavior criteria first.",
          "Ignoring a conditional compatibility result — confirm the stated condition in the verification evidence.",
        ],
        safetyConsiderations: baseSafetyNotes(ctx),
        documentationBasis: documentationBasisFor(stageEntries, "verify"),
        documentationNotes: [
          `This verification covers the selected components in stage "${input.title}" using their catalog verification statuses and compatibility results.`,
          "Exact pin/wiring details are not stored in FORGE; use the component documentation during verification.",
        ],
        missingInformation: [
          ...stageMissing,
          "Pin-level wiring and measurement points must be taken from the component documentation; they are not generated by FORGE.",
        ].slice(0, 5),
      });
      tasks.push(task);
      taskIdsForStage.push(task.id);
      previousTaskId = task.id;
    }

    const stage: BlueprintStage = {
      id: stageId,
      title: input.title,
      description: input.description,
      order: input.stageOrder,
      sourceStageId: input.sourceStageId,
      taskIds: taskIdsForStage,
      prerequisiteStageIds: input.prerequisiteStageIds,
      estimatedDurationHours:
        input.stageHours ?? (taskIdsForStage.length > 0 && tasks.some((task) => taskIdsForStage.includes(task.id) && task.estimatedDurationHours != null)
          ? Math.round(
              taskIdsForStage.reduce((sum, id) => sum + (tasks.find((task) => task.id === id)?.estimatedDurationHours ?? 0), 0) * 10,
            ) / 10
          : null),
    };
    buildStages.push(stage);
    buildStageLastTask.set(stageId, previousTaskId ?? lastName ?? "");
    return stage;
  };

  /* ------------------------------ Source stages --------------------------- */

  let orderCounter = 2;
  const sourceStageBuildId = new Map<string, string>();
  const sourceStageBuildIdByTitle = new Map<string, string>();
  let lastSourceStageBuildId: string | null = null;
  const coveredComponentIds = new Set<string>();
  for (const sourceStage of stagesInput) {
    // Resolve prerequisite stages that were already built, accepting either
    // the original stage ID or its title (older blueprints use titles).
    const builtPrereqStageIds: string[] = [];
    for (const ref of sourceStage.prerequisites ?? []) {
      const resolved =
        sourceStageBuildId.get(ref) ?? sourceStageBuildIdByTitle.get(ref.trim().toLowerCase());
      if (resolved && !builtPrereqStageIds.includes(resolved)) builtPrereqStageIds.push(resolved);
    }
    // Construction stages always wait for the preparation stage. If a stage
    // lists no built prerequisite, it also follows the previous stage in order.
    const prerequisiteStageIds: string[] = [prepStageId, ...builtPrereqStageIds];
    if (builtPrereqStageIds.length === 0 && lastSourceStageBuildId) {
      prerequisiteStageIds.push(lastSourceStageBuildId);
    }
    const entryPrereqTaskIds: string[] = [];
    const reasons = new Map<string, string>();
    for (const prereqBuildId of prerequisiteStageIds) {
      const lastTask = buildStageLastTask.get(prereqBuildId);
      if (lastTask && !entryPrereqTaskIds.includes(lastTask)) {
        entryPrereqTaskIds.push(lastTask);
        const prereqStage = buildStages.find((stage) => stage.id === prereqBuildId);
        reasons.set(lastTask, stageEntryReason(prereqStage?.title ?? "Prerequisite stage"));
      }
    }
    const explicitIds = (sourceStage.requiredComponents ?? []).filter(
      (id) => ctx.componentById.has(id) && !coveredComponentIds.has(id),
    );
    for (const id of explicitIds) coveredComponentIds.add(id);
    // Each component gets one component task in the first stage that references it.
    // Components in no stage's requiredComponents get their own "additional components" stage.
    const sourceStageId = sourceStage.id;
    const stageKey = `source:${sourceStageId}`;
    const stageHours = stageAllocatedHours.get(stageKey) ?? null;
    const stage = buildContentStage({
      key: stageKey,
      sourceStage,
      title: sourceStage.title,
      description: sourceStage.description,
      sourceStageId,
      stageOrder: orderCounter++,
      entryPrereqTaskIds,
      entryReasonTexts: reasons,
      prerequisiteStageIds,
      stageHours,
      componentIds: explicitIds,
      verifyTask: true,
    });
    sourceStageBuildId.set(sourceStageId, stage.id);
    sourceStageBuildIdByTitle.set(sourceStage.title.trim().toLowerCase(), stage.id);
    lastSourceStageBuildId = stage.id;
  }

  /* ------------------------------ Extra components stage ------------------ */

  if (hasExtraStage) {
    const entryPrereqTaskIds: string[] = [];
    const reasons = new Map<string, string>();
    const lastSourceStageId = buildStages[buildStages.length - 1]?.id;
    if (lastSourceStageId && lastSourceStageId !== prepStageId) {
      const lastTask = buildStageLastTask.get(lastSourceStageId);
      if (lastTask) {
        entryPrereqTaskIds.push(lastTask);
        reasons.set(lastTask, stageEntryReason(buildStages[buildStages.length - 1]?.title ?? "Previous stage"));
      }
    } else {
      const prepLast = buildStageLastTask.get(prepStageId);
      if (prepLast) {
        entryPrereqTaskIds.push(prepLast);
        reasons.set(prepLast, stageEntryReason(prepStage.title));
      }
    }
    const prerequisiteStageIds = buildStages
      .filter((stage) => stage.id !== prepStageId)
      .map((stage) => stage.id);
    // If there were no source stages, the extra stage depends on the prep stage.
    if (prerequisiteStageIds.length === 0) prerequisiteStageIds.push(prepStageId);
    buildContentStage({
      key: "extra",
      sourceStage: null,
      title: "Assemble additional selected components",
      description:
        "Prepare and connect selected components that are not assigned to a build stage. Assign them to a stage in the Components tab if you want them grouped with that stage.",
      sourceStageId: null,
      stageOrder: orderCounter++,
      entryPrereqTaskIds,
      entryReasonTexts: reasons,
      prerequisiteStageIds,
      stageHours: stageAllocatedHours.get("extra") ?? null,
      componentIds: extraComponentIds,
      verifyTask: false,
    });
  }

  /* ------------------------------ Integration stage ----------------------- */

  const previousStageIds = buildStages.map((stage) => stage.id);
  const integrationEntryTaskIds: string[] = [];
  const integrationReasons = new Map<string, string>();
  for (const stage of buildStages) {
    const lastTask = buildStageLastTask.get(stage.id);
    if (lastTask && !integrationEntryTaskIds.includes(lastTask)) {
      integrationEntryTaskIds.push(lastTask);
      integrationReasons.set(lastTask, stageEntryReason(stage.title));
    }
  }
  const integrationStageId = makeStageId(`bb-stage-integration-${project.id}`);
  const integrationTaskId = makeTaskId("bt-integration");
  {
    const connections = ctx.report.connections;
    const dependencyDetails = blueprint.dependencyDetails ?? [];
    const subsystemName = (id: string) => ctx.subsystemById.get(id)?.name ?? id;
    const connectionLines = connections.slice(0, 8).map((connection) => {
      const from = ctx.componentNames.get(connection.fromComponentId) ?? connection.fromComponentId;
      const to = ctx.componentNames.get(connection.toComponentId) ?? connection.toComponentId;
      const status = connection.status ? ` [${statusLabel(connection.status)}]` : "";
      return `${from} → ${to}: ${connection.label} — ${connection.explanation}${status}`;
    });
    const dependencyLines = dependencyDetails.slice(0, 6).map(
      (dep) => `${subsystemName(dep.subsystemId)} depends on ${subsystemName(dep.dependsOnId)}: ${dep.description} If unavailable: ${dep.ifUnavailable}`,
    );
    const missingRelationshipLines = ctx.report.missingRelationships.slice(0, 4).map(
      (item) => `${item.componentName} needs ${item.expectedRole}: ${item.description}`,
    );
    const findings = compatibilityFindings(
      ctx,
      ctx.components.map((component) => component.id),
    );
    const instructions: string[] = [
      "Power off. Review the component relationship map and the connection list below before joining subsystems.",
      connectionLines.length > 0
        ? `Connections to make (confirm exact pins and connectors in each component's documentation):\n${connectionLines.join("\n")}`
        : "No component-level connections are inferred yet. Link components to catalog records and run the compatibility check so FORGE can list real connections; otherwise plan the connections from the architecture and documentation.",
      dependencyLines.length > 0
        ? `Subsystem dependencies to respect during integration:\n${dependencyLines.join("\n")}`
        : "No subsystem dependencies are recorded. Confirm which subsystem must work before another during staged power-up.",
      ...(missingRelationshipLines.length > 0
        ? [`Missing relationships flagged by compatibility: ${missingRelationshipLines.join(" | ")}`]
        : []),
      ...(findings.length > 0
        ? [`Compatibility findings to resolve or confirm before applying full power: ${findings.join(" | ")}`]
        : ["Review the Compatibility tab and confirm no incompatible result remains for the selected parts."]),
      "Apply power in stages: first the power subsystem alone and measure its output; then the controller; then connect each peripheral one at a time with power off between changes.",
      "After each step, observe the expected behavior and record any reset, heat, unexpected reading, or unusual noise. Disconnect power immediately if something gets hot or smells unusual.",
    ];
    const integrationTests = ctx.report.results.filter((result) => result.dimension === "electrical" || result.dimension === "power" || result.dimension === "communication");
    const testLines = integrationTests.slice(0, 5).map((result) => `${result.title}: ${result.summary} [${statusLabel(result.status)}]`);
    const missing: string[] = [
      "Exact pin numbers, connector pinouts, and wiring diagrams are not stored in FORGE. Use each component's manufacturer documentation for the physical connections.",
    ];
    if (connections.length === 0) {
      missing.push("No component connections are available from the compatibility report; connection details must come from component documentation.");
    }
    if (ctx.report.missingSpecifications.length > 0) {
      missing.push(
        `${ctx.report.missingSpecifications.length} specification gap(s) remain in the compatibility report; confirm these before integration.`,
      );
    }
    const tools = blueprint.requiredTools;
    const materials = blueprint.requiredMaterials;
    const skills = blueprint.requiredSkills;
    tasks.push(
      makeTask({
        id: integrationTaskId,
        title: "Integrate subsystems and check cross-connections",
        description: `Join the subsystems of ${ctx.project.title} in dependency order and verify each cross-subsystem connection.`,
        purpose: "Subsystems that work alone can still fail when joined. Staged integration checks power, ground, and signal interfaces before the final system test.",
        stageId: integrationStageId,
        subsystemId: null,
        subsystemName: null,
        scope: "integration",
        primaryComponentId: null,
        requiredComponents: ctx.components.map((component) => component.id),
        requiredTools: tools,
        requiredMaterials: materials,
        requiredSkills: skills,
        requiredSoftware: blueprint.requiredSoftware ?? [],
        resources: buildTaskResources(ctx, {
          componentIds: ctx.components.map((component) => component.id),
          tools,
          materials,
          software: blueprint.requiredSoftware ?? [],
          skills,
        }),
        estimatedDurationHours: integrationHours,
        prerequisiteTaskIds: integrationEntryTaskIds,
        status: "not-started",
        instructions,
        expectedResult: `All subsystems of ${ctx.project.title} are connected as documented and power up together without resets, overheating, or unexpected behavior.`,
        completionCriteria: [
          "Every cross-subsystem connection is checked against the documented pin and connector details.",
          "Power is applied in stages, and the supply voltage stays within range at each step.",
          "All compatibility conditions for the selected components are reviewed and any remaining unknown is recorded.",
        ],
        verification: {
          procedure: [
            "With power off, check each cross-subsystem connection and confirm common ground where required.",
            ...(testLines.length > 0 ? testLines.map((line) => `Check: ${line}`) : ["Check the power and signal interface between each subsystem pair."]),
            "Power the system in stages and record voltage and behavior after each step.",
          ],
          expectedObservation: "Every subsystem powers up and communicates through its documented interfaces without resets, heat, or unexpected readings.",
          failureConditions: [
            "A subsystem fails to power up or resets when another subsystem is connected.",
            "A connection overheats, smells unusual, or shows wrong polarity.",
            "A cross-subsystem signal is at the wrong logic level or does not appear.",
          ],
          troubleshooting: [
            "Isolate the failing subsystem by disconnecting it and re-testing the rest.",
            "Re-check ground, supply voltage, and signal levels against the documentation.",
            "Use the Troubleshooting tab with the affected subsystem and observed symptom for targeted diagnostic steps.",
          ],
        },
        commonProblems: [
          "Missing common ground between subsystems — signals appear to work but readings drift or fail.",
          "Motor current causing controller resets — separate motor and logic supply paths.",
          "Swapped signal/ground wires — verify against the documentation with power off.",
        ],
        safetyConsiderations: baseSafetyNotes(ctx),
        documentationBasis: documentationBasisFor(
          ctx.components.map((component) => ({
            catalog: ctx.catalogByProjectId.get(component.id) ?? null,
            role: ctx.roleByProjectId.get(component.id) ?? "other",
          })),
          "integration",
        ),
        documentationNotes: [
          "Connection and dependency details come from the deterministic compatibility report and subsystem architecture.",
          "Exact pin/wiring connections must be taken from the component documentation.",
        ],
        missingInformation: uniqueStrings(missing).slice(0, 5),
      }),
    );
  }
  const integrationStage: BlueprintStage = {
    id: integrationStageId,
    title: "Integrate subsystems",
    description: "Join the completed subsystems in dependency order and check every cross-subsystem connection.",
    order: orderCounter++,
    sourceStageId: null,
    taskIds: [integrationTaskId],
    prerequisiteStageIds: previousStageIds,
    estimatedDurationHours: integrationHours,
  };
  buildStages.push(integrationStage);
  buildStageLastTask.set(integrationStageId, integrationTaskId);

  /* ------------------------------ Final test stage ------------------------ */

  const finalStageId = makeStageId(`bb-stage-final-test-${project.id}`);
  const finalTaskId = makeTaskId("bt-final-test");
  {
    const objectives =
      blueprint.testingObjectives.length > 0
        ? blueprint.testingObjectives
        : [
            `Demonstrate the project objective: ${blueprint.objective || ctx.project.objective}`,
          ];
    const capabilities = ctx.analysis?.requirements.expectedCapabilities ?? [];
    const criteria = uniqueStrings([
      ...objectives.map((objective) => `Test and record: ${objective}`),
      ...(capabilities.length > 0 ? [`Capability demonstrated: ${capabilities[0]}`] : []),
      "Observed results and any remaining limitations or unverified specifications are recorded in the notes.",
    ]).slice(0, 6);
    const instructions = [
      "Set up the completed system in a safe, clear test area with the intended supply and any required supervision present.",
      `Test each objective under controlled conditions and record the actual observation: ${objectives.join("; ")}.`,
      "Compare every observed result with its completion criterion and the expected final outcome. Do not mark this task complete if an objective fails or was not tested.",
      "Record any behavior that differs from the plan, any remaining missing information, and what you would change next. If a test fails, note the symptom and use the Troubleshooting tab with the relevant subsystem.",
      "Ask a teacher, mentor, or partner to review the recorded results and confirm they match what was demonstrated.",
    ];
    const missing = [
      "Final test thresholds and pass values should come from your stated requirements. Any threshold not in the project data must be chosen and recorded by you.",
      "Exact pin/wiring details are not stored in FORGE; verification relies on the documented connections from earlier tasks.",
    ];
    const tools = blueprint.requiredTools;
    const materials = blueprint.requiredMaterials;
    const skills = blueprint.requiredSkills;
    tasks.push(
      makeTask({
        id: finalTaskId,
        title: "Run the final system test and record results",
        description: `Test the completed ${ctx.project.title} against its stated objectives and confirm the final outcome.`,
        purpose: "The final test proves the completed system meets its objective under the intended conditions, and records evidence rather than assuming success.",
        stageId: finalStageId,
        subsystemId: null,
        subsystemName: null,
        scope: "final-test",
        primaryComponentId: null,
        requiredComponents: ctx.components.map((component) => component.id),
        requiredTools: tools,
        requiredMaterials: materials,
        requiredSkills: skills,
        requiredSoftware: blueprint.requiredSoftware ?? [],
        resources: buildTaskResources(ctx, {
          componentIds: ctx.components.map((component) => component.id),
          tools,
          materials,
          software: blueprint.requiredSoftware ?? [],
          skills,
        }),
        estimatedDurationHours: finalHours,
        prerequisiteTaskIds: [integrationTaskId],
        status: "not-started",
        instructions,
        expectedResult: ctx.project.desiredOutcome
          ? `The completed system works as intended: ${ctx.project.desiredOutcome}`
          : `The completed system demonstrates its objectives and the recorded results match the completion criteria for ${ctx.project.title}.`,
        completionCriteria: criteria,
        verification: {
          procedure: [
            ...objectives.slice(0, 4).map((objective) => `Test: ${objective} — record the observed result.`),
            "Walk through the system with all subsystems connected and confirm normal operation.",
            "Compare each recorded observation with the completion criteria and note any mismatch.",
          ],
          expectedObservation: blueprint.testingObjectives.length > 0
            ? blueprint.testingObjectives.join("; ")
            : "The system performs its intended objective under the stated test conditions.",
          failureConditions: [
            "One or more stated objectives is not met or was not tested.",
            "The system resets, overheats, or behaves unpredictably during the test.",
            "A known incompatibility remains unresolved.",
          ],
          troubleshooting: [
            "Return to the affected subsystem task and re-run its verification.",
            "Use the Troubleshooting tab with the subsystem and symptom for targeted diagnostics.",
            "Record what changed before the failure and undo one change at a time.",
          ],
        },
        commonProblems: [
          "Marking complete without testing every objective — complete means observed and recorded.",
          "Testing in conditions different from the intended use — record the actual conditions.",
          "Skipping the review conversation — another person should confirm the evidence matches the claim.",
        ],
        safetyConsiderations: baseSafetyNotes(ctx),
        documentationBasis: documentationBasisFor(
          ctx.components.map((component) => ({
            catalog: ctx.catalogByProjectId.get(component.id) ?? null,
            role: ctx.roleByProjectId.get(component.id) ?? "other",
          })),
          "final-test",
        ),
        documentationNotes: [
          "Final verification objectives come from the project blueprint and engineering analysis, not from component datasheets.",
        ],
        missingInformation: uniqueStrings(missing),
      }),
    );
  }
  const finalStage: BlueprintStage = {
    id: finalStageId,
    title: "Final system test",
    description: "Test the completed system against its objectives, record the evidence, and confirm the final outcome.",
    order: orderCounter++,
    sourceStageId: null,
    taskIds: [finalTaskId],
    prerequisiteStageIds: [integrationStageId],
    estimatedDurationHours: finalHours,
  };
  buildStages.push(finalStage);
  buildStageLastTask.set(finalStageId, finalTaskId);

  /* ------------------------------ Dependency reasons & validation --------- */

  // Rebuild dependency reasons from the task-specific reasons collected above.
  const reasonByEdge = new Map<string, string>();
  // We need reasons that were passed during creation. Recompute from known structure:
  const stageTitleByIdEarly = new Map(buildStages.map((stage) => [stage.id, stage.title]));
  for (const task of tasks) {
    const stageTitle = stageTitleByIdEarly.get(task.stageId) ?? "stage";
    for (const prereqId of task.prerequisiteTaskIds) {
      const key = `${task.id}->${prereqId}`;
      if (reasonByEdge.has(key)) continue;
      const prereq = tasks.find((item) => item.id === prereqId);
      if (!prereq) {
        reasonByEdge.set(key, "Missing prerequisite task.");
        continue;
      }
      const prereqStageTitle = stageTitleByIdEarly.get(prereq.stageId) ?? "Prerequisite stage";
      if (prereq.stageId !== task.stageId) {
        reasonByEdge.set(key, stageEntryReason(prereqStageTitle));
      } else if (task.scope === "integration") {
        reasonByEdge.set(key, `Stage "${prereqStageTitle}" must be completed before integration.`);
      } else if (task.scope === "final-test") {
        reasonByEdge.set(key, `Integration task "${prereq.title}" must be completed first.`);
      } else {
        reasonByEdge.set(key, `Previous task in stage "${stageTitle}" must be completed first.`);
      }
      // Subsystem dependency reason refinement.
      if (prereq.subsystemId && task.subsystemId && prereq.subsystemId !== task.subsystemId) {
        const taskSub = ctx.subsystemById.get(task.subsystemId);
        const prereqSub = ctx.subsystemById.get(prereq.subsystemId);
        const deps = subsystemDependencies.get(task.subsystemId) ?? [];
        if (deps.includes(prereq.subsystemId)) {
          reasonByEdge.set(
            key,
            `Subsystem "${taskSub?.name ?? task.subsystemId}" depends on "${prereqSub?.name ?? prereq.subsystemId}".`,
          );
        }
      }
    }
  }

  // Validate the generated graph before writing dependencies.
  const dependencyPreview = tasksToDependencies(tasks);
  for (const dependency of dependencyPreview) {
    const key = `${dependency.taskId}->${dependency.dependsOnTaskId}`;
    dependency.reason = reasonByEdge.get(key) ?? dependency.reason;
  }
  const validation = validateTaskDependencies(tasks, dependencyPreview);
  if (!validation.valid) {
    // Deterministic safeguard: drop duplicate self/missing edges if any slipped through.
    // Cycles cannot occur with backward-only edges, so report a clear error if they do.
    throw new Error(`Generated build plan has invalid dependencies: ${validation.errors.map((error) => error.message).join(" ")}`);
  }

  /* ------------------------------ Learning pathway ------------------------ */

  const protocols = uniqueStrings(
    ctx.components.flatMap((component) => {
      const catalog = ctx.catalogByProjectId.get(component.id) ?? null;
      return catalog?.specs.communication?.protocols ?? [];
    }),
  );
  const projectText = [
    ctx.project.title,
    ctx.project.objective,
    ctx.project.originalIdea,
    ctx.project.desiredOutcome,
    blueprint.systemOverview,
    ...blueprint.stages.map((stage) => `${stage.title} ${stage.description}`),
    ...blueprint.subsystems.map((subsystem) => `${subsystem.name} ${subsystem.function} ${subsystem.description}`),
  ]
    .filter(Boolean)
    .join(" ");
  const analysisChallenges = ctx.analysis?.challenges ?? [];
  const scopeText = [
    projectText,
    ...analysisChallenges.map((challenge) => `${challenge.title} ${challenge.description} ${challenge.whatToLearn.join(" ")}`),
  ].join(" ");
  const learningContext: LearningContext = {
    projectTitle: ctx.project.title,
    objective: blueprint.objective || ctx.project.objective,
    desiredOutcome: ctx.project.desiredOutcome,
    experienceLevel: ctx.project.experienceLevel,
    subsystems: subsystems.map((subsystem) => ({
      id: subsystem.id,
      name: subsystem.name,
      function: subsystem.function,
    })),
    components: ctx.components.map((component) => ({
      project: component,
      catalog: ctx.catalogByProjectId.get(component.id) ?? null,
      role: ctx.roleByProjectId.get(component.id) ?? "other",
    })),
    protocols,
    requiredSkills: blueprint.requiredSkills,
    analysis: ctx.analysis,
    stages: buildStages.map((stage) => ({
      id: stage.id,
      title: stage.title,
      description: stage.description,
      taskIds: stage.taskIds,
    })),
    tasks,
    projectText,
    scopeText,
  };
  const learningPathway: LearningRequirement[] = buildLearningPathway(learningContext);
  const tasksWithLearning = attachLearningToTasks(tasks, learningPathway);

  /* ------------------------------ Compute statuses ------------------------ */

  const computed = computeTaskStatuses(tasksWithLearning);
  const finalTasks = computed.tasks;
  const dependencies = tasksToDependencies(finalTasks, dependencyPreview);
  const taskById = new Map(finalTasks.map((task) => [task.id, task]));

  // Sync stage taskIds & estimated durations with final tasks.
  const finalStages: BlueprintStage[] = buildStages.map((stage) => {
    const stageTasks = stage.taskIds
      .map((id) => taskById.get(id))
      .filter((task): task is BuildTask => task != null);
    const knownHours = stageTasks.some((task) => task.estimatedDurationHours != null)
      ? round1(stageTasks.reduce((sum, task) => sum + (task.estimatedDurationHours ?? 0), 0))
      : stage.estimatedDurationHours;
    return {
      ...stage,
      taskIds: stageTasks.map((task) => task.id),
      estimatedDurationHours: knownHours,
    };
  });

  /* ------------------------------ Architecture section -------------------- */

  const architectureComponents: BlueprintArchitectureComponent[] = ctx.components.map((component) => {
    const catalog = ctx.catalogByProjectId.get(component.id) ?? null;
    const subsystem = component.subsystemId ? ctx.subsystemById.get(component.subsystemId) : null;
    return {
      id: component.id,
      name: component.name,
      category: component.category,
      catalogComponentId: component.catalogComponentId ?? null,
      subsystemId: component.subsystemId ?? null,
      subsystemName: subsystem?.name ?? null,
      role: roleLabel(ctx.roleByProjectId.get(component.id) ?? "other"),
      quantity: component.quantity,
      purpose: component.purpose,
      verificationStatus: component.verificationStatus,
      specifications: catalog ? specSummary(catalog) : component.specifications,
    };
  });
  const relationships: BlueprintArchitectureRelationship[] = ctx.report.connections.map((connection) => ({
    fromComponentId: connection.fromComponentId,
    fromName: ctx.componentNames.get(connection.fromComponentId) ?? connection.fromComponentId,
    toComponentId: connection.toComponentId,
    toName: ctx.componentNames.get(connection.toComponentId) ?? connection.toComponentId,
    relationship: connection.relationship,
    label: connection.label,
    explanation: connection.explanation,
    status: connection.status,
    crossSubsystem: connection.crossSubsystem,
  }));
  const subsystemNameFn = (id: string) => ctx.subsystemById.get(id)?.name ?? id;
  const integrationRequirements: string[] = [];
  for (const dep of blueprint.dependencyDetails ?? []) {
    integrationRequirements.push(
      `${subsystemNameFn(dep.subsystemId)} depends on ${subsystemNameFn(dep.dependsOnId)}: ${dep.description}${dep.ifUnavailable ? ` If unavailable: ${dep.ifUnavailable}` : ""}`,
    );
  }
  for (const connection of relationships) {
    if (connection.status === "incompatible") {
      integrationRequirements.push(
        `Resolve the incompatibility between "${connection.fromName}" and "${connection.toName}" (${connection.label}) before integration.`,
      );
    } else if (connection.status === "compatible-with-conditions") {
      integrationRequirements.push(
        `Confirm the condition for "${connection.fromName}" → "${connection.toName}" (${connection.label}): ${connection.explanation}`,
      );
    } else if (connection.status === "unknown") {
      integrationRequirements.push(
        `Verify the missing specification for "${connection.fromName}" → "${connection.toName}" (${connection.label}) before integration.`,
      );
    }
  }
  for (const missing of ctx.report.missingRelationships.slice(0, 4)) {
    integrationRequirements.push(`${missing.componentName} needs ${missing.expectedRole}: ${missing.description}`);
  }
  if (integrationRequirements.length === 0) {
    integrationRequirements.push(
      "No subsystem dependencies or cross-subsystem constraints are recorded yet. Review the architecture and add details if the system has more than one subsystem.",
    );
  }
  const architecture: BlueprintArchitectureSection = {
    subsystems,
    components: architectureComponents,
    relationships,
    integrationRequirements: uniqueStrings(integrationRequirements).slice(0, 12),
  };

  /* ------------------------------ Resource section ------------------------ */

  const missingTools = findMissingResources(blueprint.requiredTools, ctx.project.availableTools);
  const missingMaterials = findMissingResources(blueprint.requiredMaterials, ctx.project.availableMaterials);
  const missingSoftware = findMissingResources(blueprint.requiredSoftware ?? [], ctx.project.availableSoftware ?? []);
  const cost = summarizeComponentCosts(ctx.components);
  const resourceLines: BlueprintResourceLine[] = ctx.components.map((component) => ({
    componentId: component.id,
    name: component.name,
    quantity: component.quantity,
    catalogComponentId: component.catalogComponentId ?? null,
    subsystemId: component.subsystemId ?? null,
    estimatedCost: component.estimatedCost,
    verificationStatus: component.verificationStatus,
  }));
  const resourceNotes: string[] = [];
  if (cost.unknownCostComponents.length > 0) {
    resourceNotes.push(
      `Cost estimates are incomplete: ${cost.unknownCostComponents.join(", ")} have no price data. Known estimates total $${cost.knownTotal.toFixed(2)} and are rough, not supplier quotes.`,
    );
  } else if (ctx.components.length > 0) {
    resourceNotes.push(
      `Known cost estimates total $${cost.knownTotal.toFixed(2)}. These are rough catalog/user estimates, not live supplier prices or shipping.`,
    );
  }
  if (ctx.components.some((component) => !component.catalogComponentId)) {
    resourceNotes.push(
      "Some components are not linked to catalog documentation; their tool, material, and software requirements may be incomplete.",
    );
  }
  if (ctx.report.missingSpecifications.length > 0) {
    resourceNotes.push(
      `${ctx.report.missingSpecifications.length} component specification gap(s) remain; confirm them in the manufacturer documentation.`,
    );
  }
  const resources: BlueprintResourceSection = {
    components: resourceLines,
    materials: cleanResourceList(blueprint.requiredMaterials),
    tools: cleanResourceList(blueprint.requiredTools),
    software: cleanResourceList(blueprint.requiredSoftware ?? []),
    technicalKnowledge: cleanResourceList(blueprint.requiredSkills),
    missingResources: [...missingTools, ...missingMaterials, ...missingSoftware],
    notes: resourceNotes,
  };

  /* ------------------------------ Overview section ------------------------ */

  const constraints = uniqueStrings([
    ctx.project.budget != null
      ? `Budget: $${ctx.project.budget} (known component estimates total $${cost.knownTotal.toFixed(2)}; ${cost.unknownCostComponents.length} unpriced item${cost.unknownCostComponents.length === 1 ? "" : "s"}).`
      : `Budget: not set. Known component estimates total $${cost.knownTotal.toFixed(2)}.`,
    ctx.project.availableTime.totalHours != null
      ? `Time: about ${ctx.project.availableTime.totalHours} hours available${ctx.project.availableTime.hoursPerWeek != null ? ` (${ctx.project.availableTime.hoursPerWeek} h/week)` : ""}.`
      : "Time: not set. Stage durations are rough estimates only.",
    ctx.project.experienceLevel === "beginner"
      ? "Experience level: beginner — tasks assume no prior experience and define new terms."
      : ctx.project.experienceLevel === "intermediate"
        ? "Experience level: intermediate — tasks include trade-offs and calculations where relevant."
        : "Experience level: advanced — tasks include assumptions, limitations, and verification reasoning.",
    `Compatibility: ${ctx.report.summary.compatible} compatible, ${ctx.report.summary.conditional} with conditions, ${ctx.report.summary.incompatible} incompatible, ${ctx.report.summary.unknown} unknown.`,
    ...(resources.missingResources.length > 0
      ? [`Missing resources: ${resources.missingResources.join(", ")} (name matching only; check condition and quantity yourself).`]
      : []),
    ...(blueprint.safetyStatus !== "standard"
      ? [`Safety status: ${blueprint.safetyStatus.replace(/-/g, " ")}.`]
      : []),
    ...blueprint.safetyNotes.slice(0, 2),
  ]);
  const capabilities = ctx.analysis?.requirements.expectedCapabilities ?? [];
  const overview: BlueprintOverview = {
    objective: blueprint.objective || ctx.project.objective,
    intendedCapabilities:
      capabilities.length > 0
        ? capabilities
        : blueprint.testingObjectives.length > 0
          ? blueprint.testingObjectives
          : [ctx.project.desiredOutcome || ctx.project.objective || "Complete the planned project objective."],
    majorSystems: subsystems.map((subsystem) => `${subsystem.name}: ${subsystem.function}`),
    expectedFinalOutcome:
      ctx.project.desiredOutcome ||
      (blueprint.stages.length > 0
        ? blueprint.stages[blueprint.stages.length - 1].expectedResult
        : `A completed ${ctx.project.title} that meets its objective.`),
    keyConstraints: constraints,
  };

  /* ------------------------------ Testing section ------------------------- */

  const subsystemTests: BlueprintTestItem[] = subsystems.map((subsystem) => {
    const subsystemTasks = finalTasks.filter(
      (task) =>
        task.subsystemId === subsystem.id &&
        ["component", "stage", "verify"].includes(task.scope),
    );
    const procedures = uniqueStrings(
      subsystemTasks.flatMap((task) =>
        task.verification.procedure.length > 0
          ? task.verification.procedure
          : task.completionCriteria.map((criterion) => `Check: ${criterion}`),
      ),
    ).slice(0, 8);
    const expected = uniqueStrings([
      ...(subsystem.completionCriteria ?? []),
      ...subsystemTasks.flatMap((task) => task.completionCriteria).slice(0, 3),
    ]).slice(0, 5);
    const failures = uniqueStrings(
      subsystemTasks.flatMap((task) => task.verification.failureConditions),
    ).slice(0, 6);
    const troubleshooting = uniqueStrings(
      subsystemTasks.flatMap((task) => task.verification.troubleshooting),
    ).slice(0, 6);
    const relatedTask =
      subsystemTasks.find((task) => task.scope === "verify") ??
      subsystemTasks[subsystemTasks.length - 1];
    const componentNames = (subsystem.componentIds ?? [])
      .map((id) => ctx.componentNames.get(id))
      .filter((name): name is string => Boolean(name));
    const hasTasks = subsystemTasks.length > 0;
    return {
      id: `test-subsystem-${subsystem.id}`,
      kind: "subsystem",
      title: `Test the ${subsystem.name} subsystem`,
      subsystemId: subsystem.id,
      subsystemName: subsystem.name,
      taskId: relatedTask?.id ?? "",
      procedure:
        procedures.length > 0
          ? procedures
          : [
              hasTasks
                ? `Exercise the ${subsystem.name} subsystem and compare its behavior with its function.`
                : `No build task is assigned to this subsystem yet. Confirm its components${componentNames.length > 0 ? ` (${componentNames.join(", ")})` : ""} and add or assign components, then regenerate the plan.`,
            ],
      expectedObservations:
        expected.length > 0
          ? expected
          : [`The ${subsystem.name} subsystem performs its function: ${subsystem.function}`],
      failureConditions:
        failures.length > 0
          ? failures
          : ["The subsystem does not perform its function or fails its completion criteria."],
      troubleshooting:
        troubleshooting.length > 0
          ? troubleshooting
          : ["Check power, ground, and signal connections for the subsystem's components.", "Use the Troubleshooting tab with this subsystem and the observed symptom."],
    };
  });
  const integrationTask = taskById.get(integrationTaskId);
  const finalTask = taskById.get(finalTaskId);
  const integrationTests: BlueprintTestItem[] = integrationTask
    ? [
        {
          id: "test-integration",
          kind: "integration",
          title: "Integration test: subsystems connected",
          subsystemId: null,
          subsystemName: null,
          taskId: integrationTask.id,
          procedure: integrationTask.verification.procedure,
          expectedObservations: [integrationTask.expectedResult, ...integrationTask.completionCriteria].slice(0, 5),
          failureConditions: integrationTask.verification.failureConditions,
          troubleshooting: integrationTask.verification.troubleshooting,
        },
      ]
    : [];
  const finalTests: BlueprintTestItem[] = finalTask
    ? [
        {
          id: "test-final",
          kind: "final",
          title: "Final system verification",
          subsystemId: null,
          subsystemName: null,
          taskId: finalTask.id,
          procedure: finalTask.verification.procedure,
          expectedObservations: blueprint.testingObjectives.length > 0 ? blueprint.testingObjectives : [finalTask.expectedResult],
          failureConditions: finalTask.verification.failureConditions,
          troubleshooting: finalTask.verification.troubleshooting,
        },
      ]
    : [];
  const testing: BlueprintTestingSection = { subsystemTests, integrationTests, finalTests };

  /* ------------------------------ Final integration section --------------- */

  const integrationConnections: BlueprintIntegrationConnection[] = ctx.report.connections.map((connection) => {
    const from = ctx.componentNames.get(connection.fromComponentId) ?? connection.fromComponentId;
    const to = ctx.componentNames.get(connection.toComponentId) ?? connection.toComponentId;
    let verify: string;
    if (connection.status === "incompatible") {
      verify = "Resolve this known incompatibility before applying power.";
    } else if (connection.status === "compatible-with-conditions") {
      verify = "Confirm the stated compatibility condition before applying power.";
    } else if (connection.status === "unknown") {
      verify = "Verify the missing specification against the manufacturer documentation before applying power.";
    } else if (connection.status === "compatible") {
      verify = "Verify the wiring against the datasheet, then check the connection during staged power-up.";
    } else {
      verify = "Inspect the connection against the component documentation during staged power-up.";
    }
    return {
      fromName: from,
      toName: to,
      relationship: connection.relationship,
      label: connection.label,
      howToConnect: `${connection.explanation} Use the component documentation for exact pin and connector assignments; FORGE does not store pin numbers.`,
      verify,
      status: connection.status,
    };
  });
  const systemOperation: string[] = [
    ...subsystems.map((subsystem) => `${subsystem.name}: ${subsystem.function}`),
    ...[
      ...(blueprint.dependencyDetails ?? []).map(
        (dep) => `${subsystemNameFn(dep.subsystemId)} depends on ${subsystemNameFn(dep.dependsOnId)}: ${dep.description}`,
      ),
    ],
  ];
  if (systemOperation.length === 0) {
    systemOperation.push(
      "No subsystem functions are recorded yet. Describe the architecture subsystems to explain how the finished system operates.",
    );
  }
  const finalIntegration: BlueprintFinalIntegrationSection = {
    connections: integrationConnections,
    systemOperation: uniqueStrings(systemOperation).slice(0, 12),
    verificationRequirements: uniqueStrings([
      ...(finalTask?.completionCriteria ?? []),
      ...(ctx.report.summary.incompatible > 0
        ? ["Resolve all known incompatibilities before final verification."]
        : []),
      "No known compatibility conditions remain unconfirmed at final verification.",
      "Recorded results are reviewed with a teacher, mentor, or partner where supervision is advised.",
    ]).slice(0, 8),
  };

  /* ------------------------------ Assumptions & missing info -------------- */

  const assumptions = uniqueStrings([
    ...blueprint.assumptions,
    ...(ctx.analysis?.assumptions ?? []),
    "Task durations are rough planning estimates derived from the project's stage estimates, not measured build times.",
    "Exact pin assignments, connector pinouts, wiring diagrams, and manufacturer procedures are not stored in FORGE and must come from component documentation.",
  ]);
  const missingInformation = uniqueStrings([
    ...finalTasks.flatMap((task) => task.missingInformation),
    ...ctx.report.missingSpecifications.map(
      (item) => `${item.componentName}: missing ${item.missing.join(", ")} (${item.reason}).`,
    ),
    ...ctx.report.unmatchedComponents.map(
      (item) => `${item.componentName} is not linked to catalog data (${item.reason}).`,
    ),
  ]).slice(0, 24);

  /* ------------------------------ Assemble blueprint ---------------------- */

  const finalBlueprint: BuildBlueprint = {
    id: blueprintId,
    projectId: ctx.project.id,
    revision,
    versionId,
    generatedAt: timestamp,
    title: `${ctx.project.title} — Build Blueprint`,
    source: "forge-deterministic-blueprint-generator",
    overview,
    architecture,
    resources,
    stages: finalStages,
    tasks: finalTasks,
    taskDependencies: dependencies,
    testing,
    finalIntegration,
    learningPathway,
    assumptions,
    missingInformation,
    changeSummary: options.changeSummary ?? null,
  };
  return finalBlueprint;
}
