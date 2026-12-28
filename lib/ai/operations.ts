import "server-only";

import type {
  AssistantMessage,
  AssistantProjectContext,
  AssistantResponse,
  ClarificationAnswer,
  ClarifyingQuestionsResult,
  IdeaInterpretation,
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
import { clarifyingQuestionsSchema } from "@/lib/ai/schemas/clarify-schema";
import { engineeringAnalysisSchema } from "@/lib/ai/schemas/analysis-schema";
import { alternativesDraftSchema } from "@/lib/ai/schemas/alternatives-schema";
import { buildIdeaInterpretationPrompt } from "@/lib/ai/prompts/idea-interpretation";
import { buildClarifyingQuestionsPrompt } from "@/lib/ai/prompts/clarifying-questions";
import { buildEngineeringAnalysisPrompt } from "@/lib/ai/prompts/engineering-analysis";
import { buildBlueprintPrompt } from "@/lib/ai/prompts/blueprint-generation";
import { buildAlternativesPrompt } from "@/lib/ai/prompts/alternatives";
import { buildAssistantPrompt } from "@/lib/ai/prompts/engineering-assistant";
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
