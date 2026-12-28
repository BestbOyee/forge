import type {
  BudgetAnalysis,
  BuildPhase,
  ClassifiedMissingResource,
  ExperienceLevel,
  FeasibilityInput,
  FeasibilityStageInput,
  LearningRequirement,
  PotentiallyUnnecessaryExpense,
  ProjectComponent,
  ResourceAnalysis,
  SkillAssessment,
  TimeAnalysis,
  TimePhaseBreakdown,
} from "@/types/engineering";
import { BUILD_PHASES } from "@/types/engineering";
import type { CostSummary } from "@/lib/engineering/calculations/money";
import { calculateLineTotal, roundCurrency } from "@/lib/engineering/calculations/money";
import { roundHours } from "@/lib/engineering/calculations/time";
import {
  cleanResourceList,
  findMissingResources,
  normalizeResourceName,
  resourceMatches,
} from "@/lib/engineering/components/matching";

/* -------------------------------------------------------------------------- */
/* Small shared helpers                                                       */
/* -------------------------------------------------------------------------- */

function dedupeText(items: ReadonlyArray<string>): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of items) {
    const cleaned = item.trim().replace(/\s+/g, " ");
    if (!cleaned) continue;
    const key = cleaned.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(cleaned);
  }
  return result;
}

/* -------------------------------------------------------------------------- */
/* Stage phases                                                               */
/* -------------------------------------------------------------------------- */

const PHASE_PATTERNS: Array<{ phase: BuildPhase; pattern: RegExp }> = [
  {
    phase: "iteration",
    pattern: /\b(iterat\w*|refin\w*|tun\w*|improv\w*|optimi[sz]\w*|retest\w*|re-test\w*|adjust\w*)\b/i,
  },
  {
    phase: "acquisition",
    pattern: /\b(buy|purchas\w*|order\w*|sourc\w*|acquir\w*|shop\w*|gather\w*|obtain\w*|collect|supplier\w*)\b/i,
  },
  {
    phase: "design",
    pattern: /\b(design\w*|plan\w*|sketch\w*|layout\w*|draft\w*|research\w*|calculat\w*|model\w*|specif\w*)\b/i,
  },
  {
    phase: "programming",
    pattern: /\b(program\w*|cod\w*|software|firmware|script\w*|algorithm\w*)\b/i,
  },
  {
    phase: "testing",
    pattern: /\b(test\w*|measur\w*|calibrat\w*|verif\w*|validat\w*|debug\w*|experiment\w*)\b/i,
  },
  {
    phase: "integration",
    pattern: /\b(integrat\w*|assembl\w*|connect\w*|wir\w*|combin\w*|mount\w*|install\w*|solder\w*|put together)\b/i,
  },
];

/** Deterministically assign a build phase from an explicit value or title keywords. */
export function inferStagePhase(stage: {
  title: string;
  description?: string;
  phase?: BuildPhase;
}): BuildPhase {
  if (stage.phase && (BUILD_PHASES as ReadonlyArray<string>).includes(stage.phase)) {
    return stage.phase;
  }
  const text = `${stage.title} ${stage.description ?? ""}`;
  for (const { phase, pattern } of PHASE_PATTERNS) {
    if (pattern.test(text)) return phase;
  }
  return "construction";
}

/* -------------------------------------------------------------------------- */
/* Budget details                                                             */
/* -------------------------------------------------------------------------- */

export function assessBudgetDetails(input: {
  cost: CostSummary;
  components: ReadonlyArray<ProjectComponent>;
  availableBudget: number | null;
  budget: {
    remainingBudget: number | null;
    overrunAmount: number;
  };
  stages: ReadonlyArray<FeasibilityStageInput> | undefined;
}): BudgetAnalysis {
  let estimatedCostTotal = 0;
  let confirmedCostTotal = 0;

  for (const line of input.cost.lineItems) {
    if (line.lineTotal == null) continue;
    const component = input.components.find((item) => item.id === line.id);
    if (component?.verificationStatus === "verified") {
      confirmedCostTotal += line.lineTotal;
    } else {
      estimatedCostTotal += line.lineTotal;
    }
  }

  estimatedCostTotal = roundCurrency(estimatedCostTotal);
  confirmedCostTotal = roundCurrency(confirmedCostTotal);

  const potentiallyUnnecessary: PotentiallyUnnecessaryExpense[] = [];
  if (input.stages && input.stages.length > 0) {
    const referenced = new Set<string>();
    for (const stage of input.stages) {
      for (const componentId of stage.requiredComponents ?? []) {
        referenced.add(componentId);
      }
    }
    for (const component of input.components) {
      if (referenced.has(component.id)) continue;
      potentiallyUnnecessary.push({
        name: component.name,
        lineTotal: calculateLineTotal(component),
        reason: "No build stage in the current plan uses this component.",
      });
    }
  }

  return {
    knownEstimatedCost: input.cost.knownTotal,
    availableBudget: input.availableBudget,
    remainingBudget: input.budget.remainingBudget,
    overrunAmount: input.budget.overrunAmount,
    unknownCostComponents: [...input.cost.unknownCostComponents],
    estimatedCostTotal,
    confirmedCostTotal,
    costsAreEstimatesOnly: input.cost.knownTotal > 0 && confirmedCostTotal === 0,
    potentiallyUnnecessary,
  };
}

/* -------------------------------------------------------------------------- */
/* Resource details (software, blocking vs substitutable missing items)       */
/* -------------------------------------------------------------------------- */

interface SubstitutionRule {
  pattern: RegExp;
  note: string;
}

const TOOL_SUBSTITUTIONS: SubstitutionRule[] = [
  {
    pattern: /solder/i,
    note: "Borrow a soldering iron from a school lab, or use pre-soldered headers and a breadboard where the design allows.",
  },
  {
    pattern: /hot glue|glue gun/i,
    note: "Tape or craft glue can join light parts. Borrow a glue gun for joints that carry load.",
  },
  {
    pattern: /multimeter/i,
    note: "Borrow a multimeter from a school lab, or use a power supply with a voltage and current readout for basic checks.",
  },
  {
    pattern: /3d printer/i,
    note: "Use hand tools, cardboard, or a local makerspace printing service for simple brackets.",
  },
  {
    pattern: /laser cutter|cnc/i,
    note: "Cut simple parts with hand tools or use a school makerspace.",
  },
  {
    pattern: /\bdrill\b/i,
    note: "An awl or hand drill can make small holes; borrow a power drill for larger ones.",
  },
  {
    pattern: /sewing machine/i,
    note: "Hand sewing can join light fabric; borrow a machine for heavy material.",
  },
  {
    pattern: /oscilloscope|logic analyzer|bench power supply/i,
    note: "Borrow this instrument from a school lab, and test with simple multimeter measurements in the meantime.",
  },
  {
    pattern: /\bcomputer\b|laptop/i,
    note: "Use a school or library computer for programming and documentation.",
  },
];

const FREE_SOFTWARE_PATTERN =
  /\b(arduino ide|python|vs code|visual studio code|tinkercad|scratch|fritzing|platformio|wokwi|freecad|openscad|spreadsheet|google sheets|libreoffice|processing|notepad|browser|web browser)\b/i;

const BLOCKING_TOOL_NOTE =
  "You need access to this tool before the related build step. Borrow, rent, or use a school or makerspace.";
const MATERIAL_NOTE =
  "Check for a safe household substitute, or borrow or buy it before the related build step.";
const BLOCKING_SOFTWARE_NOTE =
  "You need access to this software or an equivalent. Check for a free student or school-licensed option.";
const FREE_SOFTWARE_NOTE = "This software is free to install, or you can use a school computer.";

export function assessResourceDetails(input: FeasibilityInput): ResourceAnalysis {
  const requiredSoftware = cleanResourceList(input.requiredSoftware ?? []);
  const availableSoftware = cleanResourceList(input.availableSoftware ?? []);
  const missingSoftware = findMissingResources(requiredSoftware, availableSoftware);
  const requiredTools = cleanResourceList(input.requiredTools);
  const availableTools = cleanResourceList(input.availableTools);
  const missingTools = findMissingResources(requiredTools, availableTools);
  const requiredMaterials = cleanResourceList(input.requiredMaterials);
  const availableMaterials = cleanResourceList(input.availableMaterials);
  const missingMaterials = findMissingResources(requiredMaterials, availableMaterials);

  const classifiedMissing: ClassifiedMissingResource[] = [];

  for (const tool of missingTools) {
    const rule = TOOL_SUBSTITUTIONS.find((item) => item.pattern.test(tool));
    classifiedMissing.push({
      name: tool,
      kind: "tool",
      priority: rule ? "substitutable" : "blocking",
      note: rule ? rule.note : BLOCKING_TOOL_NOTE,
    });
  }

  for (const material of missingMaterials) {
    classifiedMissing.push({
      name: material,
      kind: "material",
      priority: "substitutable",
      note: MATERIAL_NOTE,
    });
  }

  for (const software of missingSoftware) {
    const free = FREE_SOFTWARE_PATTERN.test(software);
    classifiedMissing.push({
      name: software,
      kind: "software",
      priority: free ? "substitutable" : "blocking",
      note: free ? FREE_SOFTWARE_NOTE : BLOCKING_SOFTWARE_NOTE,
    });
  }

  const blockingResources = dedupeText(
    classifiedMissing.filter((item) => item.priority === "blocking").map((item) => item.name),
  );
  const substitutableResources = dedupeText(
    classifiedMissing.filter((item) => item.priority === "substitutable").map((item) => item.name),
  );
  const notes = dedupeText(classifiedMissing.map((item) => item.note));

  return {
    requiredSoftware,
    availableSoftware,
    missingSoftware,
    classifiedMissing,
    blockingResources,
    substitutableResources,
    notes,
  };
}

/* -------------------------------------------------------------------------- */
/* Skill analysis                                                             */
/* -------------------------------------------------------------------------- */

const EXPERTISE_BASELINE: Record<ExperienceLevel, string[]> = {
  beginner: ["Basic measuring", "Following step-by-step instructions"],
  intermediate: ["Basic hand tools", "Reading a simple wiring diagram", "Basic programming"],
  advanced: [
    "Hand tools and assembly",
    "Circuit prototyping",
    "Programming and debugging",
    "Independent testing",
  ],
};

const DIFFICULT_CONCEPT_PATTERN =
  /\b(pid|kalman|control|calibrat\w*|solder\w*|circuit|program\w*|cod\w*|microcontroller|wireless|\brf\b|radio|power|pcb|cad|weld\w*|machin\w*|composite|aerodynam\w*|sensor fusion|motor driver|debug\w*)\b/i;

export function assessSkills(input: FeasibilityInput): SkillAssessment {
  const requiredSkills = dedupeText(input.requiredSkills ?? []);
  const experience = input.experienceLevel;
  const statedSkills = dedupeText(input.possessedSkills ?? []);
  const baseline = experience ? EXPERTISE_BASELINE[experience] : [];
  const possessedSkills = cleanResourceList([...statedSkills, ...baseline]);

  const skillsToLearn = requiredSkills.filter(
    (skill) => !possessedSkills.some((possessed) => resourceMatches(skill, possessed)),
  );

  const difficultConcepts = skillsToLearn.filter((skill) =>
    DIFFICULT_CONCEPT_PATTERN.test(skill),
  );

  const stages = input.stages ?? [];
  const prerequisites = dedupeText(stages.flatMap((stage) => stage.prerequisites ?? []));

  const learningSequence: LearningRequirement[] = [];
  const remaining = [...skillsToLearn];
  for (const stage of stages) {
    if (remaining.length === 0) break;
    const haystack = normalizeResourceName(
      `${stage.title} ${stage.description ?? ""} ${(stage.prerequisites ?? []).join(" ")}`,
    );
    for (let index = remaining.length - 1; index >= 0; index -= 1) {
      const skill = remaining[index];
      const needle = normalizeResourceName(skill);
      if (needle && haystack.includes(needle)) {
        learningSequence.push({
          id: `learn-${learningSequence.length + 1}`,
          order: 0,
          skill,
          whyNeeded: `Needed for stage: ${stage.title}.`,
          relatedStageId: stage.id ?? null,
          relatedStageTitle: stage.title,
        });
        remaining.splice(index, 1);
      }
    }
  }
  for (const skill of remaining) {
    learningSequence.push({
      id: `learn-${learningSequence.length + 1}`,
      order: 0,
      skill,
      whyNeeded: "Supports the overall build. Practice it before the stage that needs it.",
      relatedStageId: stages[0]?.id ?? null,
      relatedStageTitle: stages[0]?.title ?? null,
    });
  }
  const orderedSequence = learningSequence
    .sort((a, b) => {
      const aIndex = a.relatedStageId
        ? stages.findIndex((stage) => stage.id === a.relatedStageId)
        : stages.length;
      const bIndex = b.relatedStageId
        ? stages.findIndex((stage) => stage.id === b.relatedStageId)
        : stages.length;
      return aIndex - bIndex;
    })
    .map((item, index) => ({ ...item, id: `learn-${index + 1}`, order: index + 1 }));

  const guidance =
    skillsToLearn.length === 0
      ? "Use the build stages to practice and verify these skills. Ask the assistant when a step is unclear."
      : experience === "beginner"
        ? "It is fine to start as a beginner. Learn one skill at a time, follow the first build stages, and ask the assistant to explain anything that is unclear. The project can be built incrementally."
        : experience === "intermediate"
          ? "You already have a useful foundation. Plan short practice sessions for the new skills before the stages that need them."
          : "You can likely learn the new skills while building. Verify the unfamiliar concepts with a small test before relying on them in the full system.";

  let summary: string;
  let status: SkillAssessment["status"];
  if (requiredSkills.length === 0) {
    status = "unknown";
    summary = "The blueprint does not list required skills yet, so skill fit cannot be checked.";
  } else if (skillsToLearn.length === 0) {
    status = "skills-available";
    summary = `Your listed foundation covers all ${requiredSkills.length} required skill(s).`;
  } else {
    status = "skills-to-learn";
    summary = `You will need to learn ${skillsToLearn.length} of ${requiredSkills.length} required skill(s): ${skillsToLearn.join(", ")}. The learning sequence below orders them by build stage.`;
  }

  return {
    status,
    requiredSkills,
    possessedSkills,
    skillsToLearn,
    difficultConcepts,
    prerequisites,
    learningSequence: orderedSequence,
    summary,
    guidance,
  };
}

/* -------------------------------------------------------------------------- */
/* Time details (phase breakdown)                                             */
/* -------------------------------------------------------------------------- */

const TIME_NOTE =
  "Phase hours are rough estimates of hands-on time from the AI blueprint. They are not a completion date; beginners often need longer.";

export function assessTimeDetails(input: FeasibilityInput): TimeAnalysis {
  const stages = input.stages ?? [];
  const stagesWithoutEstimates: string[] = [];
  const byPhase = new Map<BuildPhase, { totalTenths: number; hasKnown: boolean; stages: string[] }>();

  stages.forEach((stage, index) => {
    const phase = inferStagePhase(stage);
    const entry = byPhase.get(phase) ?? { totalTenths: 0, hasKnown: false, stages: [] };
    entry.stages.push(stage.title || `Stage ${index + 1}`);
    const hours = stage.estimatedDurationHours;
    if (typeof hours === "number" && Number.isFinite(hours) && hours > 0) {
      entry.totalTenths += Math.round(hours * 10);
      entry.hasKnown = true;
    } else {
      stagesWithoutEstimates.push(stage.title || `Stage ${index + 1}`);
    }
    byPhase.set(phase, entry);
  });

  const phases: TimePhaseBreakdown[] = BUILD_PHASES.filter((phase) => byPhase.has(phase)).map(
    (phase) => {
      const entry = byPhase.get(phase)!;
      return {
        phase,
        estimatedHours: entry.hasKnown ? roundHours(entry.totalTenths / 10) : null,
        stages: entry.stages,
      };
    },
  );

  return {
    phases,
    stagesWithoutEstimates,
    isEstimate: true,
    note: TIME_NOTE,
  };
}
