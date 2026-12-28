import "server-only";

import type {
  AssistantMessage,
  AssistantProjectContext,
  AssistantResponse,
  BlueprintGuidanceContext,
  BlueprintGuidanceResponse,
  ClarificationAnswer,
  ClarifyingQuestionsResult,
  IdeaInterpretation,
  SimulationAnalysisContext,
  SimulationAnalysisResponse,
  TroubleshootingAiContext,
  TroubleshootingDeterministicSummary,
  TroubleshootingSuggestionResponse,
} from "@/types/ai";
import type {
  EngineeringAnalysis,
  EngineeringBlueprint,
  EngineeringDiscipline,
  ProjectAlternative,
} from "@/types/engineering";
import type { ProjectConstraints, ProjectIdeaRequest } from "@/types/project";
import { AiError, logAiError } from "@/lib/ai/errors";
import { generateStructured } from "@/lib/ai/client";
import { ideaInterpretationSchema } from "@/lib/ai/schemas/idea-schema";
import { blueprintDraftSchema } from "@/lib/ai/schemas/blueprint-schema";
import { assistantResponseSchema } from "@/lib/ai/schemas/assistant-schema";
import {
  blueprintGuidanceSchema,
  type BlueprintGuidanceSchemaOutput,
} from "@/lib/ai/schemas/blueprint-guidance-schema";
import {
  troubleshootingResponseSchema,
  type TroubleshootingResponseSchemaOutput,
} from "@/lib/ai/schemas/troubleshooting-schema";
import { clarifyingQuestionsSchema } from "@/lib/ai/schemas/clarify-schema";
import { engineeringAnalysisSchema } from "@/lib/ai/schemas/analysis-schema";
import { alternativesDraftSchema } from "@/lib/ai/schemas/alternatives-schema";
import { buildIdeaInterpretationPrompt } from "@/lib/ai/prompts/idea-interpretation";
import { buildClarifyingQuestionsPrompt } from "@/lib/ai/prompts/clarifying-questions";
import { buildEngineeringAnalysisPrompt } from "@/lib/ai/prompts/engineering-analysis";
import { buildBlueprintPrompt } from "@/lib/ai/prompts/blueprint-generation";
import { buildAlternativesPrompt } from "@/lib/ai/prompts/alternatives";
import { buildAssistantPrompt } from "@/lib/ai/prompts/engineering-assistant";
import { buildBlueprintGuidancePrompt } from "@/lib/ai/prompts/blueprint-guidance";
import { buildTroubleshootingPrompt } from "@/lib/ai/prompts/troubleshooting";
import { buildSimulationAnalysisPrompt } from "@/lib/ai/prompts/simulation-analysis";
import {
  simulationAnalysisSchema,
  type SimulationAnalysisSchemaOutput,
} from "@/lib/ai/schemas/simulation-analysis-schema";
import {
  AI_STEP_FALLBACK_NOTE,
  isUnsafeDiagnosticStep,
} from "@/lib/blueprint/troubleshooting";
import { normalizeBlueprintDraft } from "@/lib/engineering/components/normalize";
import { normalizeAlternativesDraft } from "@/lib/engineering/alternatives/normalize";
import { validateBlueprintIntegrity } from "@/lib/engineering/validation/blueprint";
import { evaluateFeasibility } from "@/lib/engineering/feasibility/evaluate";
import { buildFeasibilityInputFromBlueprint } from "@/lib/engineering/feasibility/inputs";
import {
  FEASIBILITY_SCENARIO_PARAMETERS,
  runFeasibilityScenario,
  summarizeReportForTool,
} from "@/lib/engineering/feasibility/scenario";

/* -------------------------------------------------------------------------- */
/* Small deterministic normalization helpers for AI output                    */
/* -------------------------------------------------------------------------- */

function slugId(value: string, prefix: string, index: number, used: Set<string>): string {
  const base =
    value
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 40) || `${prefix}-${index + 1}`;
  let candidate = base;
  let suffix = 2;
  while (used.has(candidate)) {
    candidate = `${base}-${suffix}`;
    suffix += 1;
  }
  used.add(candidate);
  return candidate;
}

function dedupeStrings(items: ReadonlyArray<string>): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of items) {
    const trimmed = item.trim().replace(/\s+/g, " ");
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(trimmed);
  }
  return result;
}

export function normalizeClarifyingResult(
  result: ClarifyingQuestionsResult,
): ClarifyingQuestionsResult {
  const used = new Set<string>();
  const questions = result.questions
    .filter((question) => question.question.trim().length > 0)
    .slice(0, 4)
    .map((question, index) => ({
      id: slugId(question.id, "question", index, used),
      question: question.question.trim(),
      whyItMatters: question.whyItMatters.trim(),
      required: Boolean(question.required),
      hint: question.hint.trim(),
    }));
  const needsClarification = Boolean(result.needsClarification) && questions.length > 0;
  return {
    needsClarification,
    summary: result.summary.trim(),
    questions: needsClarification ? questions : [],
  };
}

export function normalizeEngineeringAnalysis(
  analysis: EngineeringAnalysis,
  primaryDiscipline: EngineeringDiscipline,
): EngineeringAnalysis {
  const usedItemIds = new Set<string>();
  const items = analysis.requirements.items.map((item, index) => ({
    id: slugId(item.id, "req", index, usedItemIds),
    text: item.text.trim(),
    source: item.source,
  }));

  const disciplines = analysis.disciplines
    .map((item) => ({
      discipline: item.discipline,
      role: item.role.trim(),
      whyRelevant: item.whyRelevant.trim(),
    }))
    .filter(
      (item, index, all) => all.findIndex((other) => other.discipline === item.discipline) === index,
    );
  if (!disciplines.some((item) => item.discipline === primaryDiscipline)) {
    disciplines.unshift({
      discipline: primaryDiscipline,
      role: "Primary engineering discipline",
      whyRelevant:
        "The student selected this as the main discipline for the project. Other disciplines are included where the system needs them.",
    });
  }

  const usedChallengeIds = new Set<string>();
  const challenges = analysis.challenges.map((challenge, index) => ({
    id: slugId(challenge.id, "challenge", index, usedChallengeIds),
    title: challenge.title.trim(),
    description: challenge.description.trim(),
    whyItMatters: challenge.whyItMatters.trim(),
    subsystem: challenge.subsystem.trim(),
    whatToLearn: dedupeStrings(challenge.whatToLearn),
    approaches: dedupeStrings(challenge.approaches),
  }));

  return {
    requirements: {
      problemStatement: analysis.requirements.problemStatement.trim(),
      objective: analysis.requirements.objective.trim(),
      expectedCapabilities: dedupeStrings(analysis.requirements.expectedCapabilities),
      operatingEnvironment: analysis.requirements.operatingEnvironment.trim(),
      performanceRequirements: dedupeStrings(analysis.requirements.performanceRequirements),
      knownConstraints: dedupeStrings(analysis.requirements.knownConstraints),
      technicalUncertainties: dedupeStrings(analysis.requirements.technicalUncertainties),
      items,
    },
    disciplines: disciplines.slice(0, 6),
    challenges: challenges.slice(0, 8),
    assumptions: dedupeStrings(analysis.assumptions),
    missingInformation: dedupeStrings(analysis.missingInformation),
  };
}

/* -------------------------------------------------------------------------- */
/* A. Clarifying questions                                                    */
/* -------------------------------------------------------------------------- */

export async function clarifyIdea(
  request: ProjectIdeaRequest,
): Promise<ClarifyingQuestionsResult> {
  const prompt = buildClarifyingQuestionsPrompt(request);
  const result = await generateStructured({
    operation: "clarify-idea",
    systemInstruction: prompt.systemInstruction,
    userPrompt: prompt.userPrompt,
    schema: clarifyingQuestionsSchema,
    temperature: 0.25,
    maxOutputTokens: 2048,
  });
  return normalizeClarifyingResult(result);
}

/* -------------------------------------------------------------------------- */
/* B. Idea interpretation                                                     */
/* -------------------------------------------------------------------------- */

export async function interpretIdea(request: ProjectIdeaRequest): Promise<IdeaInterpretation> {
  const prompt = buildIdeaInterpretationPrompt(request);
  return generateStructured({
    operation: "interpret-idea",
    systemInstruction: prompt.systemInstruction,
    userPrompt: prompt.userPrompt,
    schema: ideaInterpretationSchema,
    temperature: 0.35,
    maxOutputTokens: 4096,
  });
}

/* -------------------------------------------------------------------------- */
/* C. Engineering analysis                                                    */
/* -------------------------------------------------------------------------- */

export interface AnalysisOperationInput {
  interpretation: IdeaInterpretation;
  constraints: ProjectConstraints;
  clarifications?: ClarificationAnswer[];
}

export async function analyzeIdea(input: AnalysisOperationInput): Promise<EngineeringAnalysis> {
  if (input.interpretation.safetyAssessment.status === "restricted") {
    throw new AiError(
      "AI_SAFETY_BLOCKED",
      "FORGE cannot analyze this idea because it involves weapons, harmful devices, or dangerous construction. Read the safety guidance in the interpretation.",
    );
  }
  const prompt = buildEngineeringAnalysisPrompt({
    interpretation: input.interpretation,
    constraints: input.constraints,
    clarifications: input.clarifications ?? input.constraints.clarifications,
  });
  const analysis = await generateStructured({
    operation: "analyze-idea",
    systemInstruction: prompt.systemInstruction,
    userPrompt: prompt.userPrompt,
    schema: engineeringAnalysisSchema,
    temperature: 0.3,
    maxOutputTokens: 4096,
  });
  return normalizeEngineeringAnalysis(analysis, input.interpretation.discipline);
}

/* -------------------------------------------------------------------------- */
/* D. Blueprint generation                                                    */
/* -------------------------------------------------------------------------- */

export interface BlueprintOperationInput {
  interpretation: IdeaInterpretation;
  constraints: ProjectConstraints;
  analysis?: EngineeringAnalysis;
  clarifications?: ClarificationAnswer[];
}

export async function generateBlueprint(
  input: BlueprintOperationInput,
): Promise<EngineeringBlueprint> {
  if (input.interpretation.safetyAssessment.status === "restricted") {
    throw new AiError(
      "AI_SAFETY_BLOCKED",
      "FORGE cannot generate build steps for this idea. It involves weapons, harmful devices, or dangerous construction. Read the safety guidance in the interpretation.",
    );
  }

  const prompt = buildBlueprintPrompt({
    interpretation: input.interpretation,
    constraints: input.constraints,
    analysis: input.analysis,
    clarifications: input.clarifications ?? input.constraints.clarifications,
  });
  const draft = await generateStructured({
    operation: "generate-blueprint",
    systemInstruction: prompt.systemInstruction,
    userPrompt: prompt.userPrompt,
    schema: blueprintDraftSchema,
    temperature: 0.3,
    maxOutputTokens: 8192,
  });

  if (draft.safetyStatus === "restricted") {
    throw new AiError(
      "AI_SAFETY_BLOCKED",
      "FORGE cannot generate build steps for this idea. It involves weapons, harmful devices, or dangerous construction.",
    );
  }

  const blueprint = normalizeBlueprintDraft(draft);
  const issues = validateBlueprintIntegrity(blueprint);
  if (issues.length > 0) {
    const error = new AiError(
      "AI_INVALID_RESPONSE",
      "The AI returned a blueprint with missing or broken data. Please try again.",
      { cause: new Error(`Blueprint integrity issues: ${issues.map((issue) => issue.code).join(", ")}`) },
    );
    logAiError(error, "generate-blueprint");
    throw error;
  }

  return blueprint;
}

/* -------------------------------------------------------------------------- */
/* E. Adaptive project alternatives                                           */
/* -------------------------------------------------------------------------- */

export interface AlternativesOperationInput {
  interpretation: IdeaInterpretation;
  constraints: ProjectConstraints;
  blueprint: EngineeringBlueprint;
}

export async function generateAlternatives(
  input: AlternativesOperationInput,
): Promise<ProjectAlternative[]> {
  if (input.interpretation.safetyAssessment.status === "restricted") {
    throw new AiError(
      "AI_SAFETY_BLOCKED",
      "FORGE cannot propose build alternatives for this idea because it involves weapons, harmful devices, or dangerous construction.",
    );
  }
  if (input.blueprint.safetyStatus === "restricted") {
    throw new AiError(
      "AI_SAFETY_BLOCKED",
      "FORGE cannot propose build alternatives for a restricted design.",
    );
  }

  // The deterministic engine recomputes the current findings instead of trusting
  // any feasibility numbers sent by the browser.
  const feasibility = evaluateFeasibility(
    buildFeasibilityInputFromBlueprint(input.blueprint, input.constraints),
  );
  const prompt = buildAlternativesPrompt({
    interpretation: input.interpretation,
    constraints: input.constraints,
    blueprint: input.blueprint,
    feasibility,
  });

  const draft = await generateStructured({
    operation: "generate-alternatives",
    systemInstruction: prompt.systemInstruction,
    userPrompt: prompt.userPrompt,
    schema: alternativesDraftSchema,
    temperature: 0.45,
    maxOutputTokens: 12288,
  });

  const alternatives = normalizeAlternativesDraft(draft, input.constraints);
  if (alternatives.length === 0) {
    const error = new AiError(
      "AI_INVALID_RESPONSE",
      "The AI returned alternatives with broken or incomplete data. Please try again.",
      { cause: new Error("No alternative passed deterministic normalization and integrity checks.") },
    );
    logAiError(error, "generate-alternatives");
    throw error;
  }
  return alternatives;
}

/* -------------------------------------------------------------------------- */
/* F. Contextual engineering assistant                                        */
/* -------------------------------------------------------------------------- */

export interface AssistantOperationInput {
  message: string;
  history: Pick<AssistantMessage, "role" | "content">[];
  projectContext: AssistantProjectContext;
}

export async function askEngineeringAssistant(
  input: AssistantOperationInput,
): Promise<AssistantResponse> {
  const prompt = buildAssistantPrompt(input);

  return generateStructured({
    operation: "engineering-assistant",
    systemInstruction: prompt.systemInstruction,
    userPrompt: prompt.userPrompt,
    schema: assistantResponseSchema,
    temperature: 0.45,
    maxOutputTokens: 3072,
    tools: [
      {
        name: "run_feasibility_check",
        description:
          "Run FORGE's deterministic feasibility engine on the current project with optional what-if changes. Use this for any question about budget, cost, time, missing tools, materials, or software, or removing components. Returns JSON with budget, resources, time, skills, overall status, and recommendations.",
        parameters: FEASIBILITY_SCENARIO_PARAMETERS as unknown as Record<string, unknown>,
      },
    ],
    executeTool: ({ name, arguments: args }) => {
      if (name !== "run_feasibility_check") {
        return JSON.stringify({ error: `Unknown tool: ${name}` });
      }
      const report = runFeasibilityScenario(input.projectContext.feasibilityInput, args);
      return summarizeReportForTool(report);
    },
  });
}

/* -------------------------------------------------------------------------- */
/* G. Phase 4: task guidance (additive, never overrides deterministic data)   */
/* -------------------------------------------------------------------------- */

export interface BlueprintGuidanceOperationInput {
  context: BlueprintGuidanceContext;
}

const GUIDANCE_CONTRADICTION_PATTERNS: RegExp[] = [
  /\bmark (this|the) task (as )?complete\b/i,
  /\btask is (already )?complete\b/i,
  /\byou (can|may) skip (this task|verification|testing)\b/i,
  /\bno need to (verify|test|check)\b/i,
  /\bautomatically complete\b/i,
  /\boverride (the )?(status|compatibility|result)\b/i,
  /\bignore (the )?(incompatibility|compatibility (issue|warning)|safety)\b/i,
  /\b(bypass|disable) (the )?safety\b/i,
];

function guidanceError(message: string, detail: string): AiError {
  const error = new AiError("AI_INVALID_RESPONSE", message, { cause: new Error(detail) });
  logAiError(error, "blueprint-guidance");
  return error;
}

function guidanceEntriesFromRaw(
  raw: BlueprintGuidanceSchemaOutput,
  context: BlueprintGuidanceContext,
): BlueprintGuidanceResponse {
  const expectedIds = context.tasks.map((task) => task.id);
  const allowed = new Set(expectedIds);
  const seen = new Set<string>();
  const byId = new Map<string, BlueprintGuidanceResponse["taskGuidance"][number]>();

  for (const entry of raw.taskGuidance) {
    const id = entry.taskId.trim();
    if (!allowed.has(id)) {
      throw guidanceError(
        "The AI returned guidance for a task that is not in the current build plan. Please try again.",
        `Unknown task id in AI guidance: ${id}`,
      );
    }
    if (seen.has(id)) {
      throw guidanceError(
        "The AI returned duplicate guidance for the same task. Please try again.",
        `Duplicate task id in AI guidance: ${id}`,
      );
    }
    seen.add(id);
    const procedure = dedupeStrings(entry.procedure);
    if (procedure.length === 0) {
      throw guidanceError(
        "The AI returned a task with an empty procedure. Please try again.",
        `Empty procedure for task ${id}`,
      );
    }
    const summary = entry.summary.trim();
    const whyItMatters = entry.whyItMatters.trim();
    if (summary.length < 5 || whyItMatters.length < 5) {
      throw guidanceError(
        "The AI returned incomplete task guidance. Please try again.",
        `Missing summary or rationale for task ${id}`,
      );
    }
    const verificationSteps = dedupeStrings(entry.verificationSteps);
    const commonProblems = dedupeStrings(entry.commonProblems);
    const safetyNotes = dedupeStrings(entry.safetyNotes);
    const allText = [
      summary,
      whyItMatters,
      ...procedure,
      ...verificationSteps,
      ...commonProblems,
      ...safetyNotes,
    ].join("\n");
    if (GUIDANCE_CONTRADICTION_PATTERNS.some((pattern) => pattern.test(allText))) {
      throw guidanceError(
        "The AI returned guidance that contradicts the deterministic build plan. Please try again.",
        `Contradictory guidance for task ${id}`,
      );
    }
    const instructionLines = [procedure, verificationSteps, commonProblems, safetyNotes].flat();
    if (instructionLines.some((line) => isUnsafeDiagnosticStep(line))) {
      throw guidanceError(
        "The AI returned guidance with an unsafe instruction. Please try again.",
        `Unsafe instruction in guidance for task ${id}`,
      );
    }
    byId.set(id, {
      taskId: id,
      summary,
      whyItMatters,
      procedure: procedure.slice(0, 10),
      verificationSteps: verificationSteps.slice(0, 8),
      commonProblems: commonProblems.slice(0, 8),
      safetyNotes: safetyNotes.slice(0, 6),
    });
  }

  const missingIds = expectedIds.filter((id) => !byId.has(id));
  if (missingIds.length > 0) {
    throw guidanceError(
      "The AI returned incomplete guidance for the requested tasks. Please try again.",
      `Missing guidance for task ids: ${missingIds.join(", ")}`,
    );
  }

  return {
    taskGuidance: expectedIds.map((id) => byId.get(id)!),
    notes: dedupeStrings(raw.notes).slice(0, 5),
  };
}

export async function generateBlueprintGuidance(
  input: BlueprintGuidanceOperationInput,
): Promise<BlueprintGuidanceResponse> {
  if (input.context.tasks.length === 0) {
    throw guidanceError(
      "There are no build tasks to explain yet. Generate the build blueprint first.",
      "Empty task list for blueprint guidance",
    );
  }
  const prompt = buildBlueprintGuidancePrompt({ context: input.context });
  const raw = await generateStructured({
    operation: "blueprint-guidance",
    systemInstruction: prompt.systemInstruction,
    userPrompt: prompt.userPrompt,
    schema: blueprintGuidanceSchema,
    temperature: 0.25,
    maxOutputTokens: 6144,
  });
  return guidanceEntriesFromRaw(raw, input.context);
}

/* -------------------------------------------------------------------------- */
/* H. Phase 4: troubleshooting suggestions (never confirmed causes)           */
/* -------------------------------------------------------------------------- */

export interface TroubleshootingOperationInput {
  context: TroubleshootingAiContext;
  deterministic: TroubleshootingDeterministicSummary;
}

function troubleshootingError(message: string, detail: string): AiError {
  const error = new AiError("AI_INVALID_RESPONSE", message, { cause: new Error(detail) });
  logAiError(error, "troubleshooting");
  return error;
}

export function normalizeTroubleshootingSuggestions(
  raw: TroubleshootingResponseSchemaOutput,
  input: Pick<TroubleshootingOperationInput, "deterministic">,
): TroubleshootingSuggestionResponse {
  const summary = raw.summary.trim().replace(/\s+/g, " ");
  if (summary.length < 5) {
    throw troubleshootingError(
      "The AI returned incomplete troubleshooting suggestions. Please try again.",
      "Missing troubleshooting summary",
    );
  }
  let removedUnsafe = false;
  const hypotheses: TroubleshootingSuggestionResponse["hypotheses"] = [];
  const seenTitles = new Set<string>();
  for (const hypothesis of raw.hypotheses) {
    const title = hypothesis.title.trim();
    const explanation = hypothesis.explanation.trim();
    const rationale = hypothesis.rationale.trim();
    if (title.length < 3 || explanation.length < 8) continue;
    if (seenTitles.has(title.toLowerCase())) continue;
    if (isUnsafeDiagnosticStep(`${title}. ${explanation} ${rationale}`)) {
      removedUnsafe = true;
      continue;
    }
    // AI hypotheses are never confirmed. A claimed confirmation is downgraded
    // to the least certain category; plausible stays plausible.
    const certainty: "plausible" | "unverified" =
      hypothesis.certainty === "plausible" ? "plausible" : "unverified";
    const safetyNote = hypothesis.safetyNote?.trim() ? hypothesis.safetyNote.trim() : null;
    if (safetyNote && isUnsafeDiagnosticStep(safetyNote)) {
      removedUnsafe = true;
    }
    seenTitles.add(title.toLowerCase());
    hypotheses.push({
      title,
      explanation,
      certainty,
      rationale:
        rationale || "Suggested from the project context; not confirmed by deterministic checks.",
      safetyNote: safetyNote && !isUnsafeDiagnosticStep(safetyNote) ? safetyNote : null,
    });
    if (hypotheses.length >= 5) break;
  }
  if (hypotheses.length === 0) {
    throw troubleshootingError(
      "The AI returned no usable troubleshooting hypotheses. Please try again.",
      "No valid hypotheses after normalization",
    );
  }

  const questions: string[] = [];
  for (const rawQuestion of raw.diagnosticQuestions) {
    const question = rawQuestion.trim().replace(/\s+/g, " ");
    if (!question) continue;
    if (isUnsafeDiagnosticStep(question)) {
      removedUnsafe = true;
      continue;
    }
    if (questions.some((item) => item.toLowerCase() === question.toLowerCase())) continue;
    questions.push(question);
    if (questions.length >= 4) break;
  }

  const steps: string[] = [];
  for (const rawStep of raw.diagnosticSteps) {
    const step = rawStep.trim().replace(/\s+/g, " ");
    if (!step) continue;
    if (isUnsafeDiagnosticStep(step)) {
      removedUnsafe = true;
      continue;
    }
    if (steps.some((item) => item.toLowerCase() === step.toLowerCase())) continue;
    steps.push(step);
    if (steps.length >= 4) break;
  }

  const safetyNotes = dedupeStrings(
    raw.safetyNotes.map((note) => note.trim()).filter((note) => note.length > 0),
  ).slice(0, 5);
  if (input.deterministic.supervisionRecommended) {
    safetyNotes.unshift(
      "Qualified supervision is recommended for powered or hazardous tests in this project.",
    );
  }
  if (removedUnsafe) {
    safetyNotes.push(AI_STEP_FALLBACK_NOTE);
  }

  return {
    summary,
    hypotheses,
    diagnosticQuestions: questions,
    diagnosticSteps: steps,
    safetyNotes: dedupeStrings(safetyNotes).slice(0, 6),
  };
}

export async function suggestTroubleshooting(
  input: TroubleshootingOperationInput,
): Promise<TroubleshootingSuggestionResponse> {
  const prompt = buildTroubleshootingPrompt({
    context: input.context,
    deterministic: input.deterministic,
  });
  const raw = await generateStructured({
    operation: "troubleshooting",
    systemInstruction: prompt.systemInstruction,
    userPrompt: prompt.userPrompt,
    schema: troubleshootingResponseSchema,
    temperature: 0.35,
    maxOutputTokens: 4096,
  });
  return normalizeTroubleshootingSuggestions(raw, input);
}

/* -------------------------------------------------------------------------- */
/* I. Phase 5: simulation result explanation (never alters calculated data)   */
/* -------------------------------------------------------------------------- */

export interface SimulationAnalysisOperationInput {
  context: SimulationAnalysisContext;
}

function simulationAnalysisError(message: string, detail: string): AiError {
  const error = new AiError("AI_INVALID_RESPONSE", message, { cause: new Error(detail) });
  logAiError(error, "simulation-analysis");
  return error;
}

/** Detect affirmative claims that a simulation proves real-world safety. */
export function containsSimulationSafetyOverclaim(text: string): boolean {
  const sentences = text.split(/(?<=[.!?])\s+|\n+/).map((sentence) => sentence.trim());
  for (const sentence of sentences) {
    if (!sentence) continue;
    const negated = /\b(not|never|cannot|can't|doesn't|isn't|no|without|nor)\b[^.]{0,25}\b(prove|proves|proven|guarantee|guarantees|confirm|confirms|show|shows)\b/i.test(
      sentence,
    );
    if (negated) continue;
    if (
      /\b(prove|proves|proven|guarantee|guarantees|confirm|confirms)\b[^.]{0,70}\b(safety|safe|safe to build|will not fail|collision[- ]free|reliable)\b/i.test(
        sentence,
      )
    ) {
      return true;
    }
    if (
      /\b(simulation|model|result|analysis)\b[^.]{0,30}\b(proves|shows|demonstrates|confirms)\b[^.]{0,40}\b(design|system|project|robot|robot|circuit|motor)\b[^.]{0,20}\b(is|will be|is going to be) safe\b/i.test(
        sentence,
      )
    ) {
      return true;
    }
    if (
      /\b(proves|guarantees)\b[^.]{0,40}\b(will work|works perfectly|no failures|will not fail|safe to use|safe to build)\b/i.test(
        sentence,
      )
    ) {
      return true;
    }
  }
  return false;
}

function canonicalParameter(
  context: SimulationAnalysisContext,
  rawName: string,
): SimulationAnalysisContext["simulation"]["parameters"][number] | null {
  const needle = rawName.trim().toLowerCase();
  if (!needle) return null;
  return (
    context.simulation.parameters.find((parameter) => parameter.id.toLowerCase() === needle) ??
    context.simulation.parameters.find((parameter) => parameter.label.toLowerCase() === needle) ??
    null
  );
}

/**
 * Validate and normalize an AI simulation explanation. Calculated outputs are
 * never modified. Parameter references and suggested follow-up values are
 * checked against the simulation's real parameter definitions; anything
 * invalid is dropped or rejected, and safety overclaims are rejected.
 */
export function normalizeSimulationAnalysis(
  raw: SimulationAnalysisSchemaOutput,
  context: SimulationAnalysisContext,
): SimulationAnalysisResponse {
  const summary = raw.summary.trim().replace(/\s+/g, " ");
  const explanation = raw.explanation.trim();
  if (summary.length < 5 || explanation.length < 10) {
    throw simulationAnalysisError(
      "The AI returned an incomplete simulation explanation. Please try again.",
      "Missing summary or explanation",
    );
  }
  if (containsSimulationSafetyOverclaim(`${summary} ${explanation}`)) {
    throw simulationAnalysisError(
      "The AI response claimed the simulation proves real-world safety, which FORGE does not allow. Please try again.",
      "Safety overclaim in simulation explanation",
    );
  }

  const currentInputs = new Map(context.inputs.map((item) => [item.id, item.value]));
  const parameterInsights: SimulationAnalysisResponse["parameterInsights"] = [];
  const seenInsightParameters = new Set<string>();
  for (const insight of raw.parameterInsights) {
    const parameter = canonicalParameter(context, insight.parameter);
    if (!parameter) continue;
    const text = insight.explanation.trim();
    if (text.length < 5) continue;
    if (containsSimulationSafetyOverclaim(text)) continue;
    if (seenInsightParameters.has(parameter.id)) continue;
    seenInsightParameters.add(parameter.id);
    parameterInsights.push({ parameter: parameter.label, explanation: text });
    if (parameterInsights.length >= 6) break;
  }

  const followUpExperiments: SimulationAnalysisResponse["followUpExperiments"] = [];
  for (const experiment of raw.followUpExperiments) {
    const title = experiment.title.trim().replace(/\s+/g, " ");
    const reason = experiment.reason.trim();
    if (title.length < 4 || reason.length < 8) continue;
    if (containsSimulationSafetyOverclaim(`${title} ${reason}`)) continue;
    const suggestedChanges: SimulationAnalysisResponse["followUpExperiments"][number]["suggestedChanges"] = [];
    for (const change of experiment.suggestedChanges) {
      const parameter = canonicalParameter(context, change.parameter);
      if (!parameter) continue;
      if (parameter.options && parameter.options.length > 0) {
        const rawValue = change.value;
        if (typeof rawValue !== "string") continue;
        const match = parameter.options.find(
          (option) => option.toLowerCase() === rawValue.trim().toLowerCase(),
        );
        if (!match) continue;
        if (currentInputs.get(parameter.id) === match) continue;
        suggestedChanges.push({ parameter: parameter.id, value: match, unit: parameter.unit });
      } else {
        if (typeof change.value !== "number" || !Number.isFinite(change.value)) continue;
        const min = parameter.min ?? Number.NEGATIVE_INFINITY;
        const max = parameter.max ?? Number.POSITIVE_INFINITY;
        if (change.value < min || change.value > max) continue;
        if (currentInputs.get(parameter.id) === change.value) continue;
        suggestedChanges.push({ parameter: parameter.id, value: change.value, unit: parameter.unit });
      }
      if (suggestedChanges.length >= 4) break;
    }
    followUpExperiments.push({ title, reason, suggestedChanges });
    if (followUpExperiments.length >= 4) break;
  }

  const designConsiderations: SimulationAnalysisResponse["designConsiderations"] = [];
  for (const item of raw.designConsiderations) {
    const title = item.title.trim().replace(/\s+/g, " ");
    const itemExplanation = item.explanation.trim();
    if (title.length < 4 || itemExplanation.length < 10) continue;
    if (containsSimulationSafetyOverclaim(`${title} ${itemExplanation}`)) continue;
    const tradeoffs = dedupeStrings(item.tradeoffs).filter(
      (tradeoff) => tradeoff.length >= 5 && !isUnsafeDiagnosticStep(tradeoff),
    );
    if (
      isUnsafeDiagnosticStep(itemExplanation) ||
      tradeoffs.length !== item.tradeoffs.length
    ) {
      continue;
    }
    const subsystems = dedupeStrings(item.subsystems).slice(0, 5);
    designConsiderations.push({
      title,
      explanation: itemExplanation,
      tradeoffs: tradeoffs.slice(0, 5),
      subsystems,
    });
    if (designConsiderations.length >= 4) break;
  }

  const safetyNotes = dedupeStrings(raw.safetyNotes).slice(0, 5);
  if (context.comparison?.multipleVariablesChanged) {
    safetyNotes.unshift(
      "Multiple parameters changed between the compared experiments. Treat this AI interpretation as a guide, not proof of a single cause.",
    );
  }
  safetyNotes.push(
    "This interpretation is AI-generated from the calculated outputs. It does not change the model results and is not a substitute for physical testing.",
  );

  return {
    source: "ai-interpretation",
    summary,
    explanation,
    parameterInsights,
    hypothesisSuggestion: raw.hypothesisSuggestion?.trim() ? raw.hypothesisSuggestion.trim() : null,
    followUpExperiments,
    designConsiderations,
    safetyNotes: dedupeStrings(safetyNotes).slice(0, 6),
  };
}

export async function explainSimulation(
  input: SimulationAnalysisOperationInput,
): Promise<SimulationAnalysisResponse> {
  const prompt = buildSimulationAnalysisPrompt({ context: input.context });
  const raw = await generateStructured({
    operation: "simulation-analysis",
    systemInstruction: prompt.systemInstruction,
    userPrompt: prompt.userPrompt,
    schema: simulationAnalysisSchema,
    temperature: 0.3,
    maxOutputTokens: 4096,
  });
  return normalizeSimulationAnalysis(raw, input.context);
}
