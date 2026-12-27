import "server-only";

import type {
  AssistantMessage,
  AssistantProjectContext,
  AssistantResponse,
  IdeaInterpretation,
} from "@/types/ai";
import type { EngineeringBlueprint } from "@/types/engineering";
import type { ProjectConstraints, ProjectIdeaRequest } from "@/types/project";
import { AiError, logAiError } from "@/lib/ai/errors";
import { generateStructured } from "@/lib/ai/client";
import { ideaInterpretationSchema } from "@/lib/ai/schemas/idea-schema";
import { blueprintDraftSchema } from "@/lib/ai/schemas/blueprint-schema";
import { assistantResponseSchema } from "@/lib/ai/schemas/assistant-schema";
import { buildIdeaInterpretationPrompt } from "@/lib/ai/prompts/idea-interpretation";
import { buildBlueprintPrompt } from "@/lib/ai/prompts/blueprint-generation";
import { buildAssistantPrompt } from "@/lib/ai/prompts/engineering-assistant";
import { normalizeBlueprintDraft } from "@/lib/engineering/components/normalize";
import { validateBlueprintIntegrity } from "@/lib/engineering/validation/blueprint";
import {
  FEASIBILITY_SCENARIO_PARAMETERS,
  runFeasibilityScenario,
  summarizeReportForTool,
} from "@/lib/engineering/feasibility/scenario";

/* -------------------------------------------------------------------------- */
/* A. Idea interpretation                                                     */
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
/* B. Blueprint generation                                                    */
/* -------------------------------------------------------------------------- */

export interface BlueprintOperationInput {
  interpretation: IdeaInterpretation;
  constraints: ProjectConstraints;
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

  const prompt = buildBlueprintPrompt(input.interpretation, input.constraints);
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
/* C. Contextual engineering assistant                                        */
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
          "Run FORGE's deterministic feasibility engine on the current project with optional what-if changes. Use this for any question about budget, cost, time, missing tools or materials, or removing components. Returns JSON with budget, resources, time, overall status, and recommendations.",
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
