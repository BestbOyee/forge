import type { BuildAssistantContext } from "@/types/ai";
import { DISCIPLINE_INFO, EXPERIENCE_LEVEL_INFO } from "@/lib/engineering/disciplines";
import { EDUCATIONAL_SAFETY_RULES, type PromptParts } from "@/lib/ai/prompts/shared";

export interface BuildAssistantPromptInput {
  context: BuildAssistantContext;
}

const KIND_INSTRUCTIONS: Record<BuildAssistantContext["kind"], string> = {
  "task-guidance":
    "The student wants project-specific guidance for the current construction task. Explain the task using its actual components, prerequisites, instructions, verification, and safety considerations. Do not invent steps or component specifications.",
  "issue-diagnosis":
    "The student reported a construction problem. Identify what is known from the build context, what information is missing, and a logical diagnostic sequence that explains why each step matters. Present explanations only as possible or unverified causes.",
  discrepancy:
    "The student is comparing physical measurements with simulation predictions. Explain differences using the actual measured values, predicted values, conditions, model assumptions, and limitations. Present possible causes as possibilities, not facts. If conditions are not equivalent or values are not comparable, say so plainly.",
  "test-review":
    "The student wants help interpreting a physical test and deciding next steps. Compare expected results, actual results, measurements, and conditions. Explain whether the evidence supports a conclusion, what remains uncertain, and what to test or improve next.",
};

export function buildBuildAssistantPrompt(input: BuildAssistantPromptInput): PromptParts {
  const { context } = input;
  const experience = EXPERIENCE_LEVEL_INFO[context.project.experienceLevel];
  const discipline = DISCIPLINE_INFO[context.project.discipline];
  const systemInstruction = `You are FORGE's project-aware Build Workspace assistant. You help one student understand and carry out a physical engineering build safely. A deterministic TypeScript layer has already computed all measurements, comparisons, differences, percentages, dependencies, progress, compatibility, feasibility, and test status. You explain, suggest, and guide only.

${EDUCATIONAL_SAFETY_RULES}

Build-specific hard rules:
- Ground every known fact and every step in the provided build context. Never invent component specifications, measurements, observations, test results, wiring, or simulation outputs.
- If essential information is absent, list it in missingInformation instead of guessing. Never claim a connection is safe or verified.
- ${KIND_INSTRUCTIONS[context.kind]}
- Present possibleCauses only as "possible" or "unverified". Never call a cause confirmed.
- Do not tell the student to skip verification or safety, mark a task complete without doing it, or ignore deterministic compatibility or test results.
- Do not provide dangerous high-voltage, explosive, hazardous propulsion, weapon, or harmful-device procedures. Include contextual safety notes and supervision advice when powered, thermal, mechanical, or chemical hazards may be involved.
- Never imply that an AI response or FORGE design is certified or independently validated. Keep the student's own actions and measurements authoritative.
- Write for a ${experience.label.toLowerCase()} student: ${experience.explanationStyle} Use short, clear steps.`;

  const userPrompt = `Build assistant request kind: ${context.kind}
Student's specific question: ${context.question?.trim() || "No specific question was written; use the context to give focused guidance for this kind of request."}
Project: ${context.project.title} (${discipline.label})
Objective: ${context.project.objective}

Complete build context (authoritative data from FORGE records):
${JSON.stringify(context, null, 2)}

Return structured JSON with summary, knownFacts, missingInformation, possibleCauses, diagnosticSteps, recommendations, and safetyNotes. For diagnosticSteps, each step must have title, whyItMatters, whatItTests, and safetyNote (string or null). Include at least one safe inspection, verification, or diagnostic step that fits this request, even for task guidance. Use only the context values above; cite concrete values when relevant.`;

  return { systemInstruction, userPrompt };
}
