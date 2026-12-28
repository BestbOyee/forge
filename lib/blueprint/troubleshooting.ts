import type { ComponentRole } from "@/types/catalog";
import type { CompatibilityResult } from "@/types/compatibility";
import type {
  EngineeringBlueprint,
  ProjectComponent,
  ProjectSubsystem,
  SafetyStatus,
} from "@/types/engineering";
import type { EngineeringProject } from "@/types/project";
import type {
  BuildTask,
  TroubleshootingAiRecord,
  TroubleshootingCause,
  TroubleshootingCertainty,
  TroubleshootingDiagnostic,
  TroubleshootingRecord,
} from "@/types/blueprint";
import type {
  TroubleshootingAiContext,
  TroubleshootingDeterministicSummary,
  TroubleshootingSuggestionResponse,
} from "@/types/ai";
import type { ProjectCompatibilityReport } from "@/types/compatibility";
import { evaluateProjectCompatibility } from "@/lib/engineering/compatibility";
import { catalogRoleForComponent } from "./learning";
import { getCatalogComponent } from "@/lib/catalog/data";
import { createId } from "@/lib/utils/id";

/* -------------------------------------------------------------------------- */
/* Small helpers                                                              */
/* -------------------------------------------------------------------------- */

const STOPWORDS = new Set([
  "the",
  "and",
  "for",
  "not",
  "are",
  "but",
  "with",
  "that",
  "this",
  "from",
  "have",
  "has",
  "was",
  "were",
  "when",
  "what",
  "why",
  "how",
  "does",
  "did",
  "can",
  "could",
  "would",
  "should",
  "into",
  "onto",
  "its",
  "it's",
  "our",
  "your",
  "their",
  "there",
  "here",
  "then",
  "than",
  "too",
  "very",
  "just",
  "about",
  "after",
  "before",
  "while",
  "working",
  "work",
  "works",
  "problem",
  "issue",
  "project",
  "system",
  "nothing",
  "something",
  "everything",
  "really",
]);

function normalizeText(value: string): string {
  return value.trim().replace(/\s+/g, " ");
}

function tokenize(value: string): string[] {
  return (value.toLowerCase().match(/[a-z0-9]+/g) ?? []).filter(
    (token) => token.length > 2 && !STOPWORDS.has(token),
  );
}

function unique<T>(items: T[], key: (item: T) => string): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const item of items) {
    const k = key(item);
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(item);
  }
  return out;
}

function uniqueStrings(items: ReadonlyArray<string>): string[] {
  return unique(
    items.map((item) => normalizeText(item)).filter((item) => item.length > 0),
    (item) => item.toLowerCase(),
  );
}

/* -------------------------------------------------------------------------- */
/* Problem-to-subsystem/role matching                                         */
/* -------------------------------------------------------------------------- */

type HintGroupId = "motion" | "sensor" | "power" | "controller" | "communication" | "mechanical";

interface HintGroup {
  id: HintGroupId;
  pattern: RegExp;
  roles: ComponentRole[];
}

const HINT_GROUPS: HintGroup[] = [
  {
    id: "motion",
    pattern:
      /\b(motor|motors|servo|servos|wheel|wheels|drive|drives|driving|motion|move|moves|moving|movement|turn|turns|turning|rotate|rotation|stuck|vibrat\w*|rover|steer\w*|spin\w*|propel\w*)\b/i,
    roles: ["motor", "motor-driver", "servo", "wheel"],
  },
  {
    id: "sensor",
    pattern:
      /\b(sensor|sensors|reading|readings|measure|measurement|measurements|distance|temperature|humidity|light|detect\w*|value|values|noise|noisy|inaccurate|calibrat\w*|threshold)\b/i,
    roles: ["sensor"],
  },
  {
    id: "power",
    pattern:
      /\b(power|battery|batteries|cell|charger|charging|charge|reset|resets|resetting|restart|restarts|brownout|shut|shuts|dead|voltage|current|regulator|supply)\b/i,
    roles: ["power-source", "regulator", "charger"],
  },
  {
    id: "controller",
    pattern:
      /\b(program|programming|code|upload|uploading|serial|controller|board|arduino|pico|esp32|compile|port|computer|firmware|boot|sketch)\b/i,
    roles: ["controller"],
  },
  {
    id: "communication",
    pattern:
      /\b(wifi|wi-fi|bluetooth|wireless|network|connect|connects|connection|signal|data|i2c|spi|uart|communication|pair|pairing|transmit|receive)\b/i,
    roles: ["communication", "controller"],
  },
  {
    id: "mechanical",
    pattern:
      /\b(chassis|frame|mount|mounting|slip|slipping|wobble|wobbles|bind|binding|rubbing|loose|axle|bearing|gear|gears|horn)\b/i,
    roles: ["mechanical", "wheel"],
  },
];

export interface TroubleshootingContextSummary {
  affectedSubsystem: ProjectSubsystem | null;
  relevantComponents: ProjectComponent[];
  relevantResults: CompatibilityResult[];
  relevantTasks: BuildTask[];
  hintGroups: HintGroupId[];
  compatibility: ProjectCompatibilityReport | null;
}

function reportForProject(project: EngineeringProject, timestamp: string): ProjectCompatibilityReport | null {
  if (!project.blueprint) return null;
  if (project.compatibility) return project.compatibility;
  return evaluateProjectCompatibility({
    projectId: project.id,
    title: project.title,
    components: project.blueprint.components ?? [],
    subsystems: project.blueprint.subsystems ?? [],
    availableSoftware: project.availableSoftware ?? [],
    availableTools: project.availableTools,
    availableMaterials: project.availableMaterials,
    budget: project.budget,
    generatedAt: timestamp,
  });
}

function roleFor(project: EngineeringProject, component: ProjectComponent): ComponentRole {
  const catalog = getCatalogComponent(component.catalogComponentId);
  return catalogRoleForComponent(component, catalog);
}

function scoreSubsystem(
  subsystem: ProjectSubsystem,
  project: EngineeringProject,
  problem: string,
  problemTokens: string[],
  hintGroups: HintGroup[],
): number {
  const components = (project.blueprint?.components ?? []).filter(
    (component) => component.subsystemId === subsystem.id,
  );
  const haystack = `${subsystem.name} ${subsystem.function} ${subsystem.description} ${subsystem.purpose ?? ""} ${(subsystem.completionCriteria ?? []).join(" ")} ${(subsystem.requiredFunctions ?? []).join(" ")}`;
  const haystackTokens = new Set(tokenize(haystack));
  let score = 0;
  const lowerProblem = problem.toLowerCase();
  if (lowerProblem.includes(subsystem.name.toLowerCase())) score += 5;
  for (const token of problemTokens) {
    if (haystackTokens.has(token)) score += 2;
  }
  for (const component of components) {
    const nameTokens = tokenize(component.name);
    if (nameTokens.some((token) => problemTokens.includes(token))) score += 3;
    const categoryTokens = tokenize(`${component.category} ${component.purpose}`);
    if (categoryTokens.some((token) => problemTokens.includes(token))) score += 1;
    const role = roleFor(project, component);
    if (hintGroups.some((group) => group.roles.includes(role))) score += 2;
  }
  if (components.length === 0 && hintGroups.length > 0) {
    // Small preference against picking a subsystem with no components to inspect.
    score -= 1;
  }
  return score;
}

/**
 * Match a free-text problem to the project's architecture. Everything here is
 * keyword and data matching; no AI is used.
 */
export function collectTroubleshootingContext(
  project: EngineeringProject,
  problem: string,
): TroubleshootingContextSummary {
  const timestamp = new Date().toISOString();
  const blueprint: EngineeringBlueprint | null = project.blueprint;
  const components = blueprint?.components ?? [];
  const subsystems = blueprint?.subsystems ?? [];
  const compatibility = reportForProject(project, timestamp);
  const trimmed = normalizeText(problem);
  const problemTokens = tokenize(trimmed);
  const hintGroups = HINT_GROUPS.filter((group) => group.pattern.test(trimmed));
  const hintRoles = new Set<ComponentRole>(hintGroups.flatMap((group) => group.roles));

  // Pick the affected subsystem by deterministic score.
  let affectedSubsystem: ProjectSubsystem | null = null;
  let bestScore = 0;
  for (const subsystem of subsystems) {
    const score = scoreSubsystem(subsystem, project, trimmed, problemTokens, hintGroups);
    if (score > bestScore) {
      bestScore = score;
      affectedSubsystem = subsystem;
    }
  }
  if (bestScore < 2) affectedSubsystem = null;

  // Relevant components: subsystem members, named parts, and role matches.
  const relevant: ProjectComponent[] = [];
  for (const component of components) {
    const inSubsystem = affectedSubsystem != null && component.subsystemId === affectedSubsystem.id;
    const nameTokens = tokenize(component.name);
    const named = nameTokens.some(
      (token) => problemTokens.includes(token) || trimmed.toLowerCase().includes(token),
    );
    const roleMatch = hintRoles.has(roleFor(project, component));
    if (inSubsystem || named || roleMatch) relevant.push(component);
  }
  const relevantComponents = relevant.slice(0, 12);
  const relevantIds = new Set(relevantComponents.map((component) => component.id));

  // Relevant compatibility results: involve relevant components/subsystem or
  // whose words overlap the problem.
  const resultMatchesProblem = (result: CompatibilityResult): boolean => {
    const resultTokens = tokenize(`${result.title} ${result.summary} ${result.ruleId}`);
    return resultTokens.some((token) => problemTokens.includes(token));
  };
  const relevantResults = (compatibility?.results ?? []).filter((result) => {
    if (result.components.some((component) => relevantIds.has(component.id))) return true;
    if (affectedSubsystem && result.subsystemIds.includes(affectedSubsystem.id)) return true;
    if (
      relevantComponents.length === 0 &&
      result.status !== "compatible" &&
      resultMatchesProblem(result)
    ) {
      return true;
    }
    return false;
  });
  if (relevantComponents.length === 0) {
    // Add components named by any matched compatibility result.
    for (const result of relevantResults) {
      for (const ref of result.components) {
        const component = components.find((item) => item.id === ref.id);
        if (component && !relevantIds.has(component.id)) {
          relevantIds.add(component.id);
          relevantComponents.push(component);
        }
      }
    }
  }

  // Relevant build tasks.
  const tasks = project.buildBlueprint?.tasks ?? [];
  const systemWide = /\b(system|final|overall|integration|everything|nothing|test)\b/i.test(trimmed);
  const taskMatches = tasks.filter((task) => {
    if (task.subsystemId && affectedSubsystem && task.subsystemId === affectedSubsystem.id) return true;
    if (task.primaryComponentId && relevantIds.has(task.primaryComponentId)) return true;
    if (task.requiredComponents.some((id) => relevantIds.has(id))) return true;
    if (systemWide && (task.scope === "integration" || task.scope === "final-test")) return true;
    if (relevantComponents.length === 0) {
      const taskTokens = tokenize(`${task.title} ${task.description}`);
      if (taskTokens.some((token) => problemTokens.includes(token))) return true;
    }
    return false;
  });

  return {
    affectedSubsystem,
    relevantComponents: relevantComponents.slice(0, 12),
    relevantResults,
    relevantTasks: taskMatches.slice(0, 16),
    hintGroups: hintGroups.map((group) => group.id),
    compatibility,
  };
}

/* -------------------------------------------------------------------------- */
/* Safety helpers                                                             */
/* -------------------------------------------------------------------------- */

const UNSAFE_STEP_PATTERNS: RegExp[] = [
  /\bbypass\s+(the\s+)?(fuse|protection|safety|interlock|switch)\b/i,
  /\boverride\s+(the\s+)?(safety|protection|limit|interlock)\b/i,
  /\bshort\s+(the\s+|out\s+the\s+)?(battery|terminals?|supply|pins?|rails?)\b/i,
  /\bopen\s+(the\s+)?(power\s+supply|psu|charger|battery|enclosure)\b/i,
  /\b(probe|touch|measure)\s+(the\s+)?(mains|wall\s+(outlet|socket)|ac\s+(line|mains))\b/i,
  /\bconnect\b[^.!?]{0,60}\b(mains|wall\s+(outlet|socket)|ac\s+line)\b/i,
  /\b(discharge|puncture|crush|cut|open)\s+(the\s+|a\s+)?(battery|cell|lipo)\b/i,
  /\bcharge\b[^.!?]{0,40}\bunattended\b/i,
  /\bstall\s+(the\s+)?motor\b/i,
  /\bhold\s+(the\s+)?(motor|wheel|gear|blade|propeller)\b[^.!?]{0,30}\bwhile\b/i,
  /\bdisable\s+(the\s+)?(safety|protection|limit|thermal)\b/i,
  /\b(remove|disable|disconnect)\b[^.!?]{0,40}\b(battery\s+protection|thermal\s+protection|bms|fuse)\b/i,
  /\brun\b[^.!?]{0,40}\bwithout\s+(the\s+)?(enclosure|guard|shield|cooling|protection)\b/i,
  /\b(lift|raise|remove)\b[^.!?]{0,30}\bwhile\s+(it\s+is\s+)?(running|spinning|powered)\b/i,
  /\bconnect\b[^.!?]{0,50}\b(motor|servo)\b[^.!?]{0,30}\bdirectly\s+to\b[^.!?]{0,40}\b(controller|pin|gpio|board)\b/i,
];

const NEGATION_PREFIX = /^(do not|don't|never|avoid|without|ensure you do not)\b/i;

/**
 * Detect a sentence that instructs a dangerous action. Negated safety warnings
 * such as "Never short the battery" are treated as safe.
 */
export function isUnsafeDiagnosticStep(text: string): boolean {
  const sentences = text
    .split(/(?<=[.!?])\s+/)
    .map((sentence) => sentence.trim())
    .filter(Boolean);
  for (const sentence of sentences) {
    if (NEGATION_PREFIX.test(sentence)) continue;
    if (UNSAFE_STEP_PATTERNS.some((pattern) => pattern.test(sentence))) return true;
  }
  return false;
}

const HAZARD_TERMS =
  /\b(battery|batteries|lipo|li-ion|cell|mains|wall\s+(outlet|socket)|high[- ]voltage|smoke|smoking|burn\w*|swell\w*|hot|overheat\w*|spark\w*|shock|fire|propeller|rotor|blade|rocket|pressure|chemical|laser|acid)\b/i;

function supervisionForProblem(project: EngineeringProject, problem: string): boolean {
  const blueprint = project.blueprint;
  const safety: SafetyStatus = blueprint?.safetyStatus ?? "standard";
  if (safety === "supervision-advised" || safety === "restricted") return true;
  if (project.discipline === "aerospace") return true;
  if (HAZARD_TERMS.test(problem)) return true;
  const components = blueprint?.components ?? [];
  const hasPowerSupply = components.some((component) => {
    const catalog = getCatalogComponent(component.catalogComponentId);
    return catalog?.category === "power-supply";
  });
  if (hasPowerSupply) return true;
  return false;
}

function safetyNotesFor(
  project: EngineeringProject,
  problem: string,
  supervision: boolean,
  ctx: TroubleshootingContextSummary,
): string[] {
  const notes: string[] = [];
  if (supervision) {
    notes.push(
      "Qualified supervision is recommended for this diagnosis. Do not attempt steps that require tools, training, or access you do not have.",
    );
  }
  const blueprint = project.blueprint;
  for (const note of blueprint?.safetyNotes ?? []) notes.push(note);
  if (HAZARD_TERMS.test(problem) || problem.toLowerCase().includes("hot")) {
    notes.push(
      "Stop immediately if you see smoke, smell burning, feel unusual heat, or a battery swells: disconnect power only if it is safe to do so, keep the area clear, and get qualified help.",
    );
  }
  const roles = new Set(ctx.relevantComponents.map((component) => roleFor(project, component)));
  const hasBattery =
    roles.has("power-source") ||
    ctx.relevantComponents.some((component) => {
      const catalog = getCatalogComponent(component.catalogComponentId);
      return catalog?.category === "battery";
    });
  if (hasBattery || /battery|lipo|cell|charg/i.test(problem)) {
    notes.push(
      "Never short, crush, puncture, or modify a rechargeable battery. Use only a compatible charger under supervision, and stop charging if the cell becomes hot or swollen.",
    );
  }
  if (roles.has("motor") || roles.has("servo") || roles.has("wheel") || /motor|servo|wheel/i.test(problem)) {
    notes.push(
      "Keep fingers, hair, and loose clothing clear of motors, wheels, and linkages. Test with the load lifted or removed where possible.",
    );
  }
  if (roles.has("power-source") || roles.has("controller") || roles.has("sensor")) {
    notes.push("Disconnect power before changing any wiring. Check polarity before reconnecting.");
  }
  if (project.blueprint?.safetyStatus === "restricted") {
    notes.push("This project is marked restricted: work only under qualified supervision.");
  }
  return uniqueStrings(notes).slice(0, 7);
}

/* -------------------------------------------------------------------------- */
/* Record builder                                                             */
/* -------------------------------------------------------------------------- */

function stageTitleFor(project: EngineeringProject, task: BuildTask): string {
  return (
    project.buildBlueprint?.stages.find((stage) => stage.id === task.stageId)?.title ??
    task.stageId
  );
}

function makeCause(input: {
  id: string;
  title: string;
  certainty: TroubleshootingCertainty;
  explanation: string;
  evidence: string[];
  relatedResultIds?: string[];
  relatedComponentIds?: string[];
  relatedTaskIds?: string[];
}): TroubleshootingCause {
  return {
    id: input.id,
    title: input.title,
    certainty: input.certainty,
    explanation: input.explanation,
    evidence: uniqueStrings(input.evidence),
    relatedResultIds: input.relatedResultIds ?? [],
    relatedComponentIds: input.relatedComponentIds ?? [],
    relatedTaskIds: input.relatedTaskIds ?? [],
  };
}

function compatibilityCauses(
  ctx: TroubleshootingContextSummary,
  project: EngineeringProject,
): TroubleshootingCause[] {
  const causes: TroubleshootingCause[] = [];
  let counter = 0;
  const nextId = () => {
    counter += 1;
    return `cause-compat-${counter}`;
  };
  const issues = ctx.relevantResults.filter((result) => result.status !== "compatible");
  for (const result of issues) {
    const evidence = [
      result.summary,
      ...result.relevantSpecs.map(
        (spec) =>
          `${spec.componentName} — ${spec.label}: ${spec.value} (${spec.verification === "unknown" ? "unverified" : spec.verification})`,
      ),
    ];
    const componentIds = result.components
      .map((component) => component.id)
      .filter((id) => project.blueprint?.components.some((component) => component.id === id));
    if (result.status === "incompatible") {
      causes.push(
        makeCause({
          id: nextId(),
          title: `Confirmed incompatibility: ${result.title}`,
          certainty: "confirmed",
          explanation: `${result.summary} ${result.explanation}${result.nextSteps[0] ? ` Suggested next step: ${result.nextSteps[0]}` : ""} The incompatibility is confirmed by the deterministic compatibility check; whether it is the only cause of your symptom still needs testing.`,
          evidence,
          relatedResultIds: [result.id],
          relatedComponentIds: componentIds,
        }),
      );
    } else if (result.status === "compatible-with-conditions") {
      causes.push(
        makeCause({
          id: nextId(),
          title: `Condition may not be met: ${result.title}`,
          certainty: "plausible",
          explanation: `${result.summary} This is a condition to confirm, not proof that it failed. ${result.nextSteps[0] ?? "Check the stated condition before continuing."}`,
          evidence,
          relatedResultIds: [result.id],
          relatedComponentIds: componentIds,
        }),
      );
    } else {
      const relatedMissing = (ctx.compatibility?.missingSpecifications ?? [])
        .filter((item) => componentIds.includes(item.componentId))
        .flatMap((item) => item.missing);
      causes.push(
        makeCause({
          id: nextId(),
          title: `Unverified compatibility: ${result.title}`,
          certainty: "unverified",
          explanation: `${result.summary} FORGE cannot confirm this relationship because the needed specification data is missing${relatedMissing.length > 0 ? ` (${uniqueStrings(relatedMissing).slice(0, 4).join(", ")})` : ""}. Look up the missing values in the manufacturer documentation before treating this as the cause.`,
          evidence: [...evidence, ...relatedMissing.map((field) => `Missing specification: ${field}`)],
          relatedResultIds: [result.id],
          relatedComponentIds: componentIds,
        }),
      );
    }
  }
  return causes;
}

function roleCauses(
  project: EngineeringProject,
  problem: string,
  ctx: TroubleshootingContextSummary,
): TroubleshootingCause[] {
  const causes: TroubleshootingCause[] = [];
  let counter = 0;
  const nextId = () => {
    counter += 1;
    return `cause-role-${counter}`;
  };
  const componentNames = ctx.relevantComponents.map((component) => component.name);
  const componentIds = ctx.relevantComponents.map((component) => component.id);
  const componentText =
    componentNames.length > 0 ? `Relevant parts: ${componentNames.join(", ")}.` : "No specific component was matched.";
  const taskIds = ctx.relevantTasks
    .filter((task) => task.scope === "component" || task.scope === "verify")
    .map((task) => task.id)
    .slice(0, 4);
  const groups = new Set(ctx.hintGroups);
  const roles = new Set(ctx.relevantComponents.map((component) => roleFor(project, component)));
  const lower = problem.toLowerCase();
  const add = (cause: Omit<Parameters<typeof makeCause>[0], "id">) => {
    causes.push(makeCause({ ...cause, id: nextId() }));
  };

  if (
    groups.has("motion") ||
    roles.has("motor") ||
    roles.has("motor-driver") ||
    roles.has("servo")
  ) {
    if (/\b(motor|motors|servo|servos|wheel|wheels|drive|move|turn|motion|stuck|vibrat\w*)\b/i.test(problem)) {
      add({
        title: "Motor power, driver enable, or control signal may be missing",
        certainty: "plausible",
        explanation:
          "A motor needs the correct motor supply, a driver enable/standby state, a common ground with the controller, and a valid control signal. Any one of these missing can stop motion without damaging the motor. Check them in that order using the driver documentation.",
        evidence: [componentText, "Symptom mentions motion or motor behavior."],
        relatedComponentIds: componentIds,
        relatedTaskIds: taskIds,
      });
      if (roles.has("wheel") || /\b(wheel|slip|bind|rubbing|stuck|stuck|load|heavy)\b/i.test(problem)) {
        add({
          title: "Mechanical binding, slipping, or excessive load",
          certainty: "plausible",
          explanation:
            "A wheel or mechanism that rubs, binds, or slips can stop motion even when the electronics work. Lift the load and check that the shaft turns freely and the hub is tight on the shaft.",
          evidence: [componentText, "Symptom may involve the driven mechanism."],
          relatedComponentIds: componentIds,
          relatedTaskIds: taskIds,
        });
      }
      if (roles.has("power-source") || /\b(reset|resets|restart|brown|power|battery)\b/i.test(problem)) {
        add({
          title: "Supply voltage sag or insufficient current during motor start",
          certainty: "plausible",
          explanation:
            "Motors draw a current burst at start-up or when stalled. A battery or supply that is too weak can sag, making the controller reset or the motor stall. Compare the supply rating and state of charge with the motor's peak current.",
          evidence: [componentText, "Power or motor behavior is part of the symptom."],
          relatedComponentIds: componentIds,
          relatedTaskIds: taskIds,
        });
      }
    }
  }

  if (groups.has("sensor") || roles.has("sensor")) {
    if (/\b(sensor|reading|readings|value|values|measure|distance|temperature|light|detect\w*|noise|noisy|wrong|inaccurate)\b/i.test(problem)) {
      add({
        title: "Sensor wiring, supply, or interface configuration",
        certainty: "plausible",
        explanation:
          "A sensor must receive the documented supply voltage, share ground with the controller, and use a supported interface and address. Confirm the wiring and interface settings from the datasheet before changing the code.",
        evidence: [componentText, "Symptom mentions sensor readings or measurement."],
        relatedComponentIds: componentIds,
        relatedTaskIds: taskIds,
      });
      add({
        title: "Calibration, threshold, or test condition",
        certainty: "plausible",
        explanation:
          "Readings can look wrong if the sensor is tested outside its useful range, not calibrated against a known reference, or compared with a threshold that does not match the physical condition. Compare raw readings at two known conditions.",
        evidence: [componentText, "Check the physical condition and any thresholds in the program."],
        relatedComponentIds: componentIds,
        relatedTaskIds: taskIds,
      });
    }
  }

  if (groups.has("power") || roles.has("power-source") || roles.has("regulator") || roles.has("charger")) {
    if (/\b(power|battery|charge|charging|charger|reset|restart|brownout|shut|dead|voltage|current)\b/i.test(problem)) {
      add({
        title: "Supply or regulator voltage is outside the required range",
        certainty: "plausible",
        explanation:
          "A discharged battery, a regulator without enough input headroom, or a supply rated for too little current can cause resets, weak motors, or no power. Measure voltage at the supply and at the load under normal use and compare with the documented ranges.",
        evidence: [componentText, "Symptom mentions power, charging, or resets."],
        relatedComponentIds: componentIds,
        relatedTaskIds: taskIds,
      });
      if (/\b(battery|batteries|cell|charge|charging|charger|swell|hot)\b/i.test(problem)) {
        add({
          title: "Battery condition, charge state, or charger mismatch",
          certainty: "plausible",
          explanation:
            "A low, damaged, unsuitable, or incorrectly charged cell can fail to hold voltage. A charger for the wrong chemistry or cell count can also leave the pack undercharged or overcharged. Inspect the cell and verify the charger model against the battery documentation.",
          evidence: [componentText, "Symptom mentions the battery or charging."],
          relatedComponentIds: componentIds,
          relatedTaskIds: taskIds,
        });
      }
    }
  }

  if (groups.has("controller") || roles.has("controller")) {
    if (/\b(program|code|upload|compile|serial|board|controller|port|detect|computer|firmware|boot)\b/i.test(problem)) {
      add({
        title: "Program not uploading, not running, or board not detected",
        certainty: "plausible",
        explanation:
          "A missing board driver, wrong port, charge-only USB cable, or unsafe pin setting can stop the program from running. Confirm the board is detected, upload the smallest test program, and check serial output with peripherals disconnected.",
        evidence: [componentText, "Symptom mentions programming or the controller."],
        relatedComponentIds: componentIds,
        relatedTaskIds: taskIds,
      });
      if (/\b(reset|restart|brown|power|peripheral|sensor|motor)\b/i.test(problem)) {
        add({
          title: "Controller resets because of supply sag or an overloaded pin",
          certainty: "plausible",
          explanation:
            "A controller can reset when a motor or peripheral draws too much current, when a pin drives a load directly, or when the supply voltage drops. Test with peripherals disconnected and check each load against the board's documented limits.",
          evidence: [componentText, "Symptom mentions resets or connected peripherals."],
          relatedComponentIds: componentIds,
          relatedTaskIds: taskIds,
        });
      }
    }
  }

  if (groups.has("communication") || roles.has("communication")) {
    if (/\b(wifi|wi-fi|bluetooth|wireless|network|connect|connection|signal|data|i2c|spi|uart|communication|pair|transmit|receive)\b/i.test(problem)) {
      add({
        title: "Communication wiring, address, or protocol settings",
        certainty: "plausible",
        explanation:
          "A communication failure usually comes from a mismatched interface, missing common ground, wrong address or baud rate, wrong logic voltage, or missing pull-up/level-shifting components. Check these against the module and controller documentation before changing application logic.",
        evidence: [componentText, "Symptom mentions connection or communication."],
        relatedComponentIds: componentIds,
        relatedTaskIds: taskIds,
      });
      if (/\b(reset|restart|power|drop|disconnect|weak|range)\b/i.test(problem)) {
        add({
          title: "Power dip during radio transmission or weak signal",
          certainty: "plausible",
          explanation:
            "Wireless modules draw short current peaks while transmitting. A weak supply or poor antenna placement can cause drops or resets. Check supply voltage, antenna clearance, and distance.",
          evidence: [componentText, "Symptom mentions drops, resets, or range."],
          relatedComponentIds: componentIds,
          relatedTaskIds: taskIds,
        });
      }
    }
  }

  if (
    groups.has("mechanical") ||
    roles.has("mechanical") ||
    roles.has("wheel") ||
    /\b(slip|slipping|wobble|wobbles|bind|binding|rubbing|loose|warped|rattle|vibrat\w*)\b/i.test(lower)
  ) {
    add({
      title: "Mechanical fit, fastening, or clearance problem",
      certainty: "plausible",
      explanation:
        "A loose fastener, mismatched shaft/hub fit, or part rubbing against the chassis or wiring can cause wobble, binding, or slipping. With power off, move the mechanism by hand through its full range and check every joint and coupling.",
      evidence: [componentText, "Symptom may involve mechanical motion or vibration."],
      relatedComponentIds: componentIds,
      relatedTaskIds: taskIds,
    });
  }

  return causes;
}

function taskCauses(
  project: EngineeringProject,
  ctx: TroubleshootingContextSummary,
): TroubleshootingCause[] {
  const causes: TroubleshootingCause[] = [];
  let counter = 0;
  const nextId = () => {
    counter += 1;
    return `cause-task-${counter}`;
  };
  const relevantTasks = ctx.relevantTasks;
  const unfinished = relevantTasks.filter(
    (task) =>
      task.scope === "component" ||
      task.scope === "stage" ||
      task.scope === "verify" ||
      task.scope === "integration" ||
      task.scope === "final-test",
  );
  let addedUnfinished = 0;
  for (const task of unfinished) {
    if (addedUnfinished >= 3) break;
    if (task.status === "completed") continue;
    addedUnfinished += 1;
    causes.push(
      makeCause({
        id: nextId(),
        title: `Unfinished build task: ${task.title}`,
        certainty: "plausible",
        explanation: `The task "${task.title}" is currently ${task.status.replace(/-/g, " ")}. Incomplete assembly or verification can explain the symptom; complete or verify this task before assuming a part has failed.`,
        evidence: [
          `Task status: ${task.status.replace(/-/g, " ")}`,
          `Stage: ${stageTitleFor(project, task)}`,
        ],
        relatedTaskIds: [task.id],
        relatedComponentIds: task.requiredComponents,
      }),
    );
  }
  for (const task of unfinished) {
    if (task.status !== "completed") continue;
    if (
      task.completedValidity === "requires-verification" ||
      task.completedValidity === "must-be-repeated" ||
      task.completedValidity === "no-longer-relevant"
    ) {
      const validity = task.completedValidity.replace(/-/g, " ");
      causes.push(
        makeCause({
          id: nextId(),
          title:
            task.completedValidity === "requires-verification"
              ? `Completed work still needs verification: ${task.title}`
              : `Invalidated completed work: ${task.title}`,
          certainty: "plausible",
          explanation: `This completed task is marked "${validity}"${task.validityReason ? ` because: ${task.validityReason}` : "."} The work may still be usable or may need to be redone; verify it before ruling it out.`,
          evidence: [
            `Completed task validity: ${validity}`,
            ...(task.validityReason ? [task.validityReason] : []),
          ],
          relatedTaskIds: [task.id],
          relatedComponentIds: task.requiredComponents,
        }),
      );
    }
  }
  // Recorded issues on relevant tasks.
  for (const task of relevantTasks) {
    for (const note of task.notes) {
      if (note.kind !== "issue") continue;
      causes.push(
        makeCause({
          id: nextId(),
          title: `Issue recorded on task: ${task.title}`,
          certainty: "plausible",
          explanation: `You recorded this issue: "${note.text}". A recorded issue is evidence to investigate, not a confirmed root cause; verify whether it still applies.`,
          evidence: [`Issue noted ${note.createdAt}: ${note.text}`],
          relatedTaskIds: [task.id],
        }),
      );
      if (causes.length > 12) break;
    }
  }
  return causes;
}

function missingInfoCause(
  project: EngineeringProject,
  ctx: TroubleshootingContextSummary,
): TroubleshootingCause | null {
  const report = ctx.compatibility;
  const relevantIds = new Set(ctx.relevantComponents.map((component) => component.id));
  const missingSpecs = (report?.missingSpecifications ?? []).filter((item) =>
    relevantIds.has(item.componentId),
  );
  const noCatalog = ctx.relevantComponents.filter((component) => !component.catalogComponentId);
  if (missingSpecs.length === 0 && noCatalog.length === 0) return null;
  const lines = [
    ...missingSpecs.map(
      (item) => `${item.componentName}: missing ${item.missing.join(", ")} (${item.reason}).`,
    ),
    ...noCatalog.map(
      (component) =>
        `${component.name} is not linked to catalog documentation; its specifications are unverified.`,
    ),
  ];
  return makeCause({
    id: "cause-missing-info",
    title: "Missing technical information limits what can be confirmed",
    certainty: "unverified",
    explanation:
      "FORGE cannot confirm compatibility or correct behavior for every relevant part because some specifications are missing or unverified. Find the exact manufacturer documentation before relying on a guess.",
    evidence: uniqueStrings(lines).slice(0, 6),
    relatedComponentIds: ctx.relevantComponents.map((component) => component.id),
  });
}

/* -------------------------------------------------------------------------- */
/* Diagnostic questions and steps                                             */
/* -------------------------------------------------------------------------- */

function addQuestion(
  list: TroubleshootingDiagnostic[],
  prompt: string,
  whyItMatters: string,
  whatItTests: string,
  safetyNote?: string | null,
): void {
  if (list.length >= 9) return;
  const trimmed = normalizeText(prompt);
  if (!trimmed || list.some((item) => item.prompt.toLowerCase() === trimmed.toLowerCase())) return;
  list.push({
    id: `q-${list.length + 1}`,
    kind: "question",
    prompt: trimmed,
    whyItMatters,
    whatItTests,
    safetyNote: safetyNote ?? null,
  });
}

function addStep(
  list: TroubleshootingDiagnostic[],
  prompt: string,
  whyItMatters: string,
  whatItTests: string,
  safetyNote?: string | null,
): void {
  if (list.length >= 9) return;
  const trimmed = normalizeText(prompt);
  if (!trimmed || list.some((item) => item.prompt.toLowerCase() === trimmed.toLowerCase())) return;
  if (isUnsafeDiagnosticStep(trimmed)) return;
  list.push({
    id: `s-${list.length + 1}`,
    kind: "step",
    prompt: trimmed,
    whyItMatters,
    whatItTests,
    safetyNote: safetyNote ?? null,
  });
}

function buildQuestionsAndSteps(
  project: EngineeringProject,
  problem: string,
  ctx: TroubleshootingContextSummary,
  supervision: boolean,
): { questions: TroubleshootingDiagnostic[]; steps: TroubleshootingDiagnostic[] } {
  const questions: TroubleshootingDiagnostic[] = [];
  const steps: TroubleshootingDiagnostic[] = [];
  const groups = new Set(ctx.hintGroups);
  const roles = new Set(ctx.relevantComponents.map((component) => roleFor(project, component)));
  const supervisorNote = supervision
    ? "Ask a teacher, mentor, or qualified adult to supervise this step."
    : null;

  if (!ctx.affectedSubsystem && ctx.relevantComponents.length === 0) {
    addQuestion(
      questions,
      "Which subsystem or part is failing (for example power, motion, sensing, or control)?",
      "The affected subsystem narrows the possible causes and selects relevant tests.",
      "Tests whether the description can be tied to a part of the project.",
    );
  }
  addQuestion(
    questions,
    "When did the problem start, and did it work before? What changed just before it failed (new part, wiring change, code change, or project change)?",
    "Linking the symptom to a recent change separates design/compatibility problems from hardware faults.",
    "Tests the timeline and whether a recent change triggered the problem.",
  );
  addQuestion(
    questions,
    "Does the problem happen every time or only sometimes?",
    "Consistent failures usually point to wiring, power, or configuration; intermittent failures often point to loose connections, noise, or supply dips.",
    "Separates repeatable faults from intermittent faults.",
  );

  // Compatibility questions first when there are issues.
  for (const result of ctx.relevantResults.filter((item) => item.status !== "compatible").slice(0, 2)) {
    if (result.status === "incompatible") {
      addQuestion(
        questions,
        `Has the confirmed incompatibility "${result.title}" been resolved before this test?`,
        "A known incompatible combination will keep causing failures until the design is changed.",
        "Tests whether a confirmed design problem is still present.",
      );
    } else if (result.status === "compatible-with-conditions") {
      addQuestion(
        questions,
        `Has the condition for "${result.title}" been checked? ${result.nextSteps[0] ?? ""}`.trim(),
        "Conditional results are not confirmed failures, but an unchecked condition can explain the symptom.",
        "Tests whether the stated compatibility condition is met.",
      );
    } else {
      addQuestion(
        questions,
        `Can you look up the missing specification for "${result.title}"?`,
        "An unknown compatibility result leaves the cause unverified.",
        "Tests whether missing documentation can confirm or eliminate this cause.",
      );
    }
  }

  if (groups.has("motion") || roles.has("motor") || roles.has("servo") || roles.has("motor-driver")) {
    addQuestion(
      questions,
      "Does the motor make any sound or twitch when commanded, and does the controller stay powered?",
      "Sound or twitching suggests power reaches the motor but the control signal, current limit, or mechanism is the problem.",
      "Tests whether the motor gets power and whether the controller resets.",
    );
    addQuestion(
      questions,
      "If you lift the wheels or remove the mechanical load, does the motor turn normally?",
      "If it turns unloaded but not loaded, mechanical binding or insufficient torque/current is more likely.",
      "Separates electrical/control faults from mechanical load faults.",
    );
    addQuestion(
      questions,
      "What is the measured voltage at the motor driver's motor supply while the motor is commanded?",
      "A motor supply that collapses under load points to battery or supply current problems.",
      "Tests supply voltage under real motor load.",
      supervisorNote,
    );
  }
  if (groups.has("sensor") || roles.has("sensor")) {
    addQuestion(
      questions,
      "What raw readings do you get at a known condition, and how do they change when you move or cover the target?",
      "Raw values at a known reference show whether the sensor responds at all or is noisy/offset.",
      "Tests the sensor's basic response and calibration.",
    );
  }
  if (groups.has("power") || roles.has("power-source") || roles.has("regulator")) {
    addQuestion(
      questions,
      "What voltage do you measure at the supply and at the load while the system is on?",
      "A large difference between supply and load voltage points to sag, resistance, or an overloaded supply.",
      "Tests whether power reaches the load at the required voltage.",
      supervisorNote,
    );
    addQuestion(
      questions,
      "Does the project reset or restart when a motor or other high-current part starts?",
      "Resets during high-current events point to supply sag or shared power wiring.",
      "Tests whether high-current loads disturb the controller supply.",
    );
  }
  if (groups.has("controller") || roles.has("controller")) {
    addQuestion(
      questions,
      "Is the board detected by the computer, and does it print any diagnostics over serial?",
      "Detection and serial output show whether the program is running and how far it gets.",
      "Tests controller power, connection, and program execution.",
    );
  }
  if (groups.has("communication") || roles.has("communication")) {
    addQuestion(
      questions,
      "Does the communication test run alone (device scan, address/baud check, or fixed test message) and what does it log?",
      "Testing the link in isolation separates wiring/protocol issues from application logic.",
      "Tests the communication link with the fewest variables.",
    );
  }
  if (groups.has("mechanical") || roles.has("mechanical") || roles.has("wheel")) {
    addQuestion(
      questions,
      "With power off, does the mechanism move freely by hand through its full range?",
      "Binding or rubbing shows up immediately when the mechanism is moved by hand.",
      "Tests mechanical freedom and clearance.",
    );
  }

  // Diagnostic steps.
  addStep(
    steps,
    "Disconnect power before inspecting any wiring. Check power, ground, polarity, and that every connector is fully seated.",
    "Many failures come from a loose or reversed connection; inspecting with power off avoids short circuits.",
    "Tests the physical wiring and power connections for obvious faults.",
    "Disconnect power before changing any wiring.",
  );
  if (
    ctx.relevantComponents.length > 0 &&
    (roles.has("power-source") || roles.has("controller") || roles.has("motor-driver") || groups.has("power"))
  ) {
    addStep(
      steps,
      "With the meter on the correct DC voltage range, measure the supply and the load voltage while the system is on. Record both values and compare them with the documented ranges.",
      "This shows whether the supply holds its voltage under load or sags.",
      "Tests supply voltage and voltage drop under operating load.",
      supervision ? "Use a meter rated for the voltage you are measuring. Do not probe any mains side." : "Do not probe any mains side.",
    );
  }
  for (const result of ctx.relevantResults.filter((item) => item.status === "incompatible").slice(0, 1)) {
    addStep(
      steps,
      `Do not power the affected parts until "${result.title}" is resolved. Review the Compatibility tab and apply an approved change before continuing.`,
      "Continuing with a known incompatibility can damage parts and makes other diagnostics unreliable.",
      "Tests the design compatibility condition before hardware testing.",
      supervisorNote,
    );
  }
  if (groups.has("motion") || roles.has("motor") || roles.has("servo") || roles.has("motor-driver")) {
    addStep(
      steps,
      "Lift the wheels or remove the mechanical load, then command a slow forward test and observe whether the motor turns, what current it draws, and whether the controller resets.",
      "Testing unloaded separates a mechanical load problem from a power, driver, or control problem.",
      "Tests motor motion without the mechanical load and checks whether the controller stays powered.",
      "Keep fingers, hair, and clothing clear of rotating parts. Do not stall the motor.",
    );
  }
  if (groups.has("sensor") || roles.has("sensor")) {
    addStep(
      steps,
      "Record ten raw readings at a known condition, then change the condition (distance, cover, light, or temperature) and record ten more. Compare the median and the range.",
      "Comparing raw readings at two conditions shows whether the sensor responds or is noisy/stuck.",
      "Tests sensor responsiveness, noise, and basic calibration against a reference.",
      supervisorNote,
    );
  }
  if (roles.has("controller") || groups.has("controller")) {
    addStep(
      steps,
      "Disconnect peripherals, upload the smallest test program that prints over serial and toggles an output, and observe whether the board runs reliably.",
      "Testing the controller alone shows whether the fault is in the controller/program or in connected hardware.",
      "Tests controller power, programming, and basic execution in isolation.",
    );
  }
  if (groups.has("communication") || roles.has("communication") || roles.has("controller")) {
    addStep(
      steps,
      "Run the smallest communication test (scan the bus or send one fixed test message), log the result, and check common ground, logic level, address, and protocol settings.",
      "A minimal link test separates wiring/protocol configuration from application logic.",
      "Tests whether the devices can exchange any message at all.",
    );
  }
  if (groups.has("mechanical") || roles.has("mechanical") || roles.has("wheel") || groups.has("motion")) {
    addStep(
      steps,
      "With power off, move the mechanism by hand through its full range and inspect shaft couplings, fasteners, and clearance for slipping, wobble, or rubbing.",
      "Mechanical resistance or slip found by hand explains weak or failed motion without risk.",
      "Tests mechanical freedom, coupling tightness, and clearance.",
      "Wear eye protection when working near cutting or drilling hazards.",
    );
  }
  addStep(
    steps,
    "Measure the supply with a multimeter under normal operation and compare it with the documented minimum. If a battery is below its minimum voltage or swollen, stop and use a compatible charger under supervision.",
    "A weak or damaged supply can cause resets, weak motors, or sensor errors.",
    "Tests whether the power source holds a usable voltage under load.",
    supervision
      ? "Ask a qualified supervisor to check the battery and charger. Never short, crush, or modify the battery."
      : "Never short, crush, or modify the battery. Charge only with a matching charger under supervision.",
  );

  return { questions: questions.slice(0, 8), steps: steps.slice(0, 8) };
}

function conflictingEvidenceFor(
  project: EngineeringProject,
  problem: string,
  ctx: TroubleshootingContextSummary,
): string[] {
  const conflicts: string[] = [];
  const relevantIds = new Set(ctx.relevantComponents.map((component) => component.id));
  const relevantResults = ctx.relevantResults;
  const incompatible = relevantResults.filter((result) => result.status === "incompatible");
  const unknown = relevantResults.filter((result) => result.status === "unknown");
  const completedRelevant = ctx.relevantTasks.filter((task) => task.status === "completed");
  if (incompatible.length > 0 && completedRelevant.length > 0) {
    conflicts.push(
      `Compatibility results confirm an incompatible combination, but related task(s) ${completedRelevant
        .slice(0, 3)
        .map((task) => `"${task.title}"`)
        .join(", ")} are marked completed. The completed work may need to be redone, or compatibility may need to be re-run.`,
    );
  }
  if (incompatible.length > 0 && (unknown.length > 0 || (ctx.compatibility?.summary.unknown ?? 0) > 0)) {
    conflicts.push(
      "Some compatibility results are confirmed incompatible while others are unknown because specifications are missing. Confirm the missing values before assuming the confirmed conflict is the only problem.",
    );
  }
  const missingSpecs = (ctx.compatibility?.missingSpecifications ?? []).filter((item) =>
    relevantIds.has(item.componentId),
  );
  if (missingSpecs.length > 0 && completedRelevant.length > 0) {
    conflicts.push(
      "Work is marked completed for this subsystem, yet some relevant component specifications are missing or unverified. Completed status is not proof that the specifications were confirmed.",
    );
  }
  const hasIssueNotes = ctx.relevantTasks.some((task) =>
    task.notes.some((note) => note.kind === "issue"),
  );
  if (hasIssueNotes && completedRelevant.length > 0) {
    conflicts.push(
      "There are both recorded issues and completed tasks for this subsystem. Check whether the recorded issue was resolved before the task was completed.",
    );
  }
  if (
    /\b(sometimes|intermittent\w*)\b/i.test(problem) &&
    /\b(always|never|every\s+time|constantly)\b/i.test(problem)
  ) {
    conflicts.push(
      "The description includes conflicting frequency words (for example \"sometimes\" and \"always/never\"). Clarify whether the problem is repeatable or intermittent.",
    );
  }
  if (
    /\bworked\b[^.!?]{0,40}\b(but|however)\b[^.!?]{0,40}\b(never|not)\b/i.test(problem) ||
    /\bnever\b[^.!?]{0,40}\b(worked|working)\b[^.!?]{0,40}\b(but|however|now)\b[^.!?]{0,40}\b(worked|working)\b/i.test(problem)
  ) {
    conflicts.push(
      "Parts of the description suggest the project both worked and never worked. Clarify the timeline before diagnosing.",
    );
  }
  if (project.blueprint?.safetyStatus === "restricted" && !/supervis/i.test(problem)) {
    conflicts.push(
      "This project is marked restricted, but the description does not mention qualified supervision. Do not run powered tests without supervision.",
    );
  }
  return uniqueStrings(conflicts).slice(0, 5);
}

/* -------------------------------------------------------------------------- */
/* Public record builder                                                      */
/* -------------------------------------------------------------------------- */

export function buildTroubleshootingRecord(
  project: EngineeringProject,
  problem: string,
  now?: string,
): TroubleshootingRecord {
  if (!project.blueprint) {
    throw new Error("Generate the project blueprint before using troubleshooting.");
  }
  const trimmed = normalizeText(problem).slice(0, 1200);
  if (trimmed.length < 6) {
    throw new Error("Describe the problem in a few words, including which part or behavior is failing.");
  }
  const timestamp = now ?? new Date().toISOString();
  const ctx = collectTroubleshootingContext(project, trimmed);
  const supervision = supervisionForProblem(project, trimmed);

  const causes: TroubleshootingCause[] = [];
  causes.push(...compatibilityCauses(ctx, project));
  causes.push(...taskCauses(project, ctx));
  const missing = missingInfoCause(project, ctx);
  if (missing) causes.push(missing);
  causes.push(...roleCauses(project, trimmed, ctx));

  // Deduplicate causes by title, keeping the first with the strongest certainty.
  const certaintyRank: Record<TroubleshootingCertainty, number> = {
    confirmed: 3,
    plausible: 2,
    unverified: 1,
  };
  const byTitle = new Map<string, TroubleshootingCause>();
  for (const cause of causes) {
    const key = cause.title.toLowerCase();
    const existing = byTitle.get(key);
    if (!existing || certaintyRank[cause.certainty] > certaintyRank[existing.certainty]) {
      byTitle.set(key, cause);
    }
  }
  const finalCauses = [...byTitle.values()].slice(0, 10);

  const hasConfirmed = finalCauses.some((cause) => cause.certainty === "confirmed");
  const hasPlausible = finalCauses.some((cause) => cause.certainty === "plausible");
  const relevantIssueResults = ctx.relevantResults.filter((result) => result.status !== "compatible");
  if (
    relevantIssueResults.length === 0 &&
    ctx.relevantComponents.length > 0 &&
    ctx.relevantTasks.every((task) => task.status === "completed")
  ) {
    finalCauses.push(
      makeCause({
        id: "cause-no-conflict",
        title: "No compatibility conflict or unfinished task is flagged for the relevant parts",
        certainty: "unverified",
        explanation:
          "FORGE's compatibility checks list no conflict involving the relevant components, and the related build tasks are marked complete. That does not prove the parts are working — use the diagnostic questions and steps to narrow the cause.",
        evidence: [
          `Relevant components: ${ctx.relevantComponents.map((component) => component.name).join(", ")}`,
          `Compatibility summary: ${ctx.compatibility ? `${ctx.compatibility.summary.compatible} compatible, ${ctx.compatibility.summary.conditional} conditional, ${ctx.compatibility.summary.incompatible} incompatible, ${ctx.compatibility.summary.unknown} unknown` : "not available"}`,
        ],
        relatedComponentIds: ctx.relevantComponents.map((component) => component.id),
        relatedTaskIds: ctx.relevantTasks.map((task) => task.id),
      }),
    );
  }
  if (finalCauses.length === 0) {
    finalCauses.push(
      makeCause({
        id: "cause-insufficient-evidence",
        title: "Not enough project evidence to identify a specific cause",
        certainty: "unverified",
        explanation:
          "The problem description did not match a subsystem, component, compatibility result, or build task closely enough to propose a project-specific cause. Answer the diagnostic questions or name the part that fails to get more targeted help.",
        evidence: [`Problem description: "${trimmed}"`],
      }),
    );
  } else if (!hasConfirmed && !hasPlausible && finalCauses.every((cause) => cause.certainty === "unverified")) {
    // All causes remain unverified; keep them, but make the uncertainty explicit.
    finalCauses.push(
      makeCause({
        id: "cause-unverified-note",
        title: "No cause is confirmed yet",
        certainty: "unverified",
        explanation:
          "Every cause below is an unverified hypothesis based on incomplete data. Use the diagnostic questions and safe steps to gather evidence before changing parts.",
        evidence: ["No confirmed compatibility conflict or completed/invalidated work evidence matched this problem."],
      }),
    );
  }

  const { questions, steps } = buildQuestionsAndSteps(project, trimmed, ctx, supervision);
  const conflicts = conflictingEvidenceFor(project, trimmed, ctx);

  const record: TroubleshootingRecord = {
    id: createId("ts"),
    createdAt: timestamp,
    updatedAt: timestamp,
    problem: trimmed,
    subsystemId: ctx.affectedSubsystem?.id ?? null,
    subsystemName: ctx.affectedSubsystem?.name ?? null,
    componentIds: ctx.relevantComponents.map((component) => component.id),
    relatedTaskIds: ctx.relevantTasks.map((task) => task.id),
    causes: finalCauses,
    questions,
    steps,
    safetyNotes: safetyNotesFor(project, trimmed, supervision, ctx),
    supervisionRecommended: supervision,
    status: "open",
    resolutionNotes: null,
    conflictingEvidence: conflicts,
    source: "deterministic",
    ai: null,
  };
  return record;
}

/* -------------------------------------------------------------------------- */
/* AI context and merging                                                     */
/* -------------------------------------------------------------------------- */

export function buildTroubleshootingAiContext(
  project: EngineeringProject,
  record: TroubleshootingRecord,
): TroubleshootingAiContext {
  const blueprint = project.blueprint;
  const report =
    project.compatibility ??
    (blueprint
      ? evaluateProjectCompatibility({
          projectId: project.id,
          title: project.title,
          components: blueprint.components ?? [],
          subsystems: blueprint.subsystems ?? [],
          availableSoftware: project.availableSoftware ?? [],
          availableTools: project.availableTools,
          availableMaterials: project.availableMaterials,
          budget: project.budget,
          generatedAt: record.updatedAt,
        })
      : null);
  const tasks = project.buildBlueprint?.tasks ?? [];
  const components = blueprint?.components ?? [];
  const subsystems = blueprint?.subsystems ?? [];
  return {
    projectTitle: project.title,
    experienceLevel: project.experienceLevel,
    discipline: project.discipline,
    safetyStatus: blueprint?.safetyStatus ?? "standard",
    safetyNotes: [...(blueprint?.safetyNotes ?? [])],
    budget: project.budget,
    availableTools: [...project.availableTools],
    availableMaterials: [...project.availableMaterials],
    subsystems: subsystems.slice(0, 12).map((subsystem) => ({
      name: subsystem.name,
      function: subsystem.function,
      componentNames: (subsystem.componentIds ?? [])
        .map((id) => components.find((component) => component.id === id)?.name)
        .filter((name): name is string => Boolean(name)),
      completionCriteria: [...(subsystem.completionCriteria ?? [])].slice(0, 5),
    })),
    components: components.slice(0, 40).map((component) => {
      const catalog = getCatalogComponent(component.catalogComponentId);
      const missing = catalog
        ? (report?.missingSpecifications ?? [])
            .filter((item) => item.componentId === component.id)
            .flatMap((item) => item.missing)
        : ["catalog documentation"];
      return {
        name: component.name,
        catalogComponentId: component.catalogComponentId ?? null,
        verificationStatus: component.verificationStatus,
        category: component.category,
        purpose: component.purpose,
        subsystemName: subsystems.find((subsystem) => subsystem.id === component.subsystemId)?.name ?? null,
        specificationNotes: component.specifications.slice(0, 6),
        missingInformation: uniqueStrings(missing).slice(0, 4),
      };
    }),
    compatibility: report
      ? {
          status: report.summary.incompatible > 0 ? "conflict" : report.summary.conditional > 0 || report.summary.unknown > 0 ? "conditional" : "pass",
          summary: report.summary,
          summaryText: `${report.summary.compatible} compatible, ${report.summary.conditional} conditional, ${report.summary.incompatible} incompatible, ${report.summary.unknown} unknown`,
          results: report.results.slice(0, 50).map((result) => ({
            title: result.title,
            status: result.status,
            dimension: result.dimension,
            summary: result.summary,
            nextSteps: result.nextSteps.slice(0, 3),
          })),
        }
      : null,
    tasks: tasks.slice(0, 60).map((task) => ({
      id: task.id,
      title: task.title,
      status: task.status,
      scope: task.scope,
      subsystemName: task.subsystemName,
      requiredComponentNames: task.requiredComponents
        .map((id) => components.find((component) => component.id === id)?.name)
        .filter((name): name is string => Boolean(name)),
      prerequisiteTitles: task.prerequisiteTaskIds
        .map((id) => tasks.find((item) => item.id === id)?.title)
        .filter((title): title is string => Boolean(title)),
      completionCriteria: task.completionCriteria.slice(0, 4),
      missingInformation: task.missingInformation.slice(0, 3),
      completedValidity: task.status === "completed" ? (task.completedValidity ?? null) : null,
    })),
    feasibility: project.feasibility
      ? {
          overallStatus: project.feasibility.overallAssessment.status,
          summary: project.feasibility.overallAssessment.summary,
          missingTools: project.feasibility.resourceAssessment.missingTools,
          missingMaterials: project.feasibility.resourceAssessment.missingMaterials,
          missingSoftware: project.feasibility.resourceAnalysis?.missingSoftware ?? [],
        }
      : null,
  };
}

export function summarizeTroubleshootingForAi(
  record: TroubleshootingRecord,
): TroubleshootingDeterministicSummary {
  return {
    problem: record.problem,
    affectedSubsystem: record.subsystemName,
    causes: record.causes.map((cause) => ({
      title: cause.title,
      certainty: cause.certainty,
      explanation: cause.explanation,
    })),
    diagnosticQuestions: record.questions.map((question) => question.prompt),
    diagnosticSteps: record.steps.map((step) => step.prompt),
    conflictingEvidence: [...record.conflictingEvidence],
    supervisionRecommended: record.supervisionRecommended,
  };
}

function dedupeTextKey(text: string): string {
  return normalizeText(text).toLowerCase();
}

export const AI_STEP_FALLBACK_NOTE =
  "An AI-suggested diagnostic step was removed because it could be unsafe. Use qualified supervision and the manufacturer documentation for any powered test.";

/**
 * Merge validated AI suggestions into a deterministic troubleshooting record.
 * AI hypotheses are always "plausible" or "unverified" — never "confirmed".
 * Unsafe AI diagnostic steps are discarded.
 */
export function applyAiTroubleshootingSuggestions(
  record: TroubleshootingRecord,
  suggestions: TroubleshootingSuggestionResponse,
  now?: string,
): TroubleshootingRecord {
  const timestamp = now ?? new Date().toISOString();
  const summary = normalizeText(suggestions.summary).slice(0, 1200);
  const existingStepKeys = new Set(record.steps.map((step) => dedupeTextKey(step.prompt)));
  const existingQuestionKeys = new Set(record.questions.map((question) => dedupeTextKey(question.prompt)));
  const existingCauseTitles = new Set(record.causes.map((cause) => cause.title.toLowerCase()));

  const hypotheses = suggestions.hypotheses
    .map((hypothesis, index) => {
      const title = normalizeText(hypothesis.title).slice(0, 180);
      const explanation = normalizeText(hypothesis.explanation).slice(0, 900);
      const rationale = normalizeText(hypothesis.rationale).slice(0, 600);
      if (!title || !explanation) return null;
      // AI can never return "confirmed". Downgrade any other value to unverified.
      const certainty: "plausible" | "unverified" =
        hypothesis.certainty === "plausible" ? "plausible" : "unverified";
      const safetyNote = hypothesis.safetyNote
        ? normalizeText(hypothesis.safetyNote).slice(0, 400)
        : null;
      return {
        id: `ai-hyp-${index + 1}`,
        title,
        explanation,
        certainty,
        rationale: rationale || "Suggested from the provided project context; not confirmed by project data.",
        safetyNote,
      };
    })
    .filter((item): item is NonNullable<typeof item> => item != null)
    .slice(0, 5);

  const aiCauses: TroubleshootingCause[] = hypotheses.map((hypothesis) => ({
    id: `cause-${hypothesis.id}`,
    title: `AI hypothesis: ${hypothesis.title}`,
    certainty: hypothesis.certainty,
    explanation: `${hypothesis.explanation} Why it is suggested: ${hypothesis.rationale} This is an AI-generated hypothesis and is not confirmed by the deterministic project checks.`,
    evidence: [`AI hypothesis (${hypothesis.certainty}); rationale: ${hypothesis.rationale}`],
    relatedResultIds: [],
    relatedComponentIds: [...record.componentIds],
    relatedTaskIds: [...record.relatedTaskIds],
  }));

  const mergedCauses = [
    ...record.causes,
    ...aiCauses.filter((cause) => !existingCauseTitles.has(cause.title.toLowerCase())),
  ]
    .slice(0, 12)
    .map((cause) => (cause.certainty === "confirmed" && cause.id.startsWith("cause-ai-hyp-") ? { ...cause, certainty: "plausible" as const } : cause));

  const newQuestions: TroubleshootingDiagnostic[] = [];
  for (const raw of suggestions.diagnosticQuestions.slice(0, 4)) {
    const prompt = normalizeText(raw).slice(0, 400);
    if (!prompt) continue;
    const key = dedupeTextKey(prompt);
    if (existingQuestionKeys.has(key)) continue;
    existingQuestionKeys.add(key);
    newQuestions.push({
      id: `ai-q-${newQuestions.length + 1}`,
      kind: "question",
      prompt,
      whyItMatters: "An AI-generated question that may help narrow the listed causes.",
      whatItTests: "Gathers evidence about the symptom; the answer is not confirmed until you observe it.",
      safetyNote: null,
    });
  }

  const newSteps: TroubleshootingDiagnostic[] = [];
  let removedUnsafeStep = false;
  for (const raw of suggestions.diagnosticSteps.slice(0, 4)) {
    const prompt = normalizeText(raw).slice(0, 500);
    if (!prompt) continue;
    if (isUnsafeDiagnosticStep(prompt)) {
      removedUnsafeStep = true;
      continue;
    }
    const key = dedupeTextKey(prompt);
    if (existingStepKeys.has(key)) continue;
    existingStepKeys.add(key);
    newSteps.push({
      id: `ai-s-${newSteps.length + 1}`,
      kind: "step",
      prompt,
      whyItMatters: "An AI-generated diagnostic step. Check that it is safe for your setup before doing it.",
      whatItTests: "Proposed by AI to help separate the listed causes; not a confirmed test result.",
      safetyNote: record.supervisionRecommended
        ? "Qualified supervision is recommended for powered tests in this project."
        : null,
    });
  }

  const aiSafety = uniqueStrings(
    suggestions.safetyNotes.map((note) => note.slice(0, 400)),
  ).slice(0, 4);
  const safetyNotes = uniqueStrings([
    ...record.safetyNotes,
    ...aiSafety,
    ...(removedUnsafeStep ? [AI_STEP_FALLBACK_NOTE] : []),
  ]).slice(0, 9);

  const aiRecord: TroubleshootingAiRecord = {
    summary: summary || "The AI returned no summary for these suggestions.",
    hypotheses,
    generatedAt: timestamp,
  };

  return {
    ...record,
    causes: mergedCauses,
    questions: [...record.questions, ...newQuestions].slice(0, 12),
    steps: [...record.steps, ...newSteps].slice(0, 12),
    safetyNotes,
    conflictingEvidence: [...record.conflictingEvidence],
    ai: aiRecord,
    source: "deterministic-and-ai",
    updatedAt: timestamp,
  };
}

/* -------------------------------------------------------------------------- */
/* Convenience helpers for the UI                                             */
/* -------------------------------------------------------------------------- */

export function countCausesByCertainty(
  causes: ReadonlyArray<TroubleshootingCause>,
): Record<TroubleshootingCertainty, number> {
  return {
    confirmed: causes.filter((cause) => cause.certainty === "confirmed").length,
    plausible: causes.filter((cause) => cause.certainty === "plausible").length,
    unverified: causes.filter((cause) => cause.certainty === "unverified").length,
  };
}

