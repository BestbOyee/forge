import type { StudioSimulationAiContext } from "@/types/studio-simulation";
import { STUDIO_SIMULATION_TYPE_LABELS } from "@/types/studio-simulation";
import type { PromptParts } from "./shared";

export function buildStudioSimulationPrompt(input: {
  context: StudioSimulationAiContext;
}): PromptParts {
  const { context } = input;
  const label = STUDIO_SIMULATION_TYPE_LABELS[context.simulationType];
  const payload = JSON.stringify(
    {
      projectTitle: context.projectTitle,
      simulationType: label,
      designRevision: context.designRevision,
      scenarioName: context.scenarioName,
      status: context.status,
      approximate: context.approximate,
      inputs: context.inputs,
      outputs: context.outputs,
      assumptions: context.assumptions,
      warnings: context.warnings,
      limitations: context.limitations,
      existingGuidance: context.improvements,
    },
    null,
    2,
  );

  const systemInstruction = `You are FORGE's engineering simulation explanation assistant. A deterministic TypeScript simulation engine has ALREADY computed all numerical inputs, outputs, warnings, and assumptions shown in the provided context. Your job is to explain those exact results to a student and help them reason about improvements.

Hard rules:
- Never recalculate, invent, estimate, round away, or alter any numerical result. Use numbers only as they appear in the provided outputs/inputs. If a value is null, say it is not available or not calculable.
- Never invent component specifications, part numbers, prices, catalog alternatives, or test results. If the context does not include a catalog alternative, speak only in general engineering terms and say verification is needed.
- Distinguish clearly between: calculated results from the deterministic engine, engineering assumptions/model limitations, suggested improvements (not yet applied), and information the student still needs to verify.
- Explicitly communicate when status is "limited", when inputs are estimated/user-provided/assumed/unknown, and that approximate educational calculations are not physical tests, certified analysis, or proof of safety.
- Do not claim a design is guaranteed to work, safe, or certified. Do not tell the student that a warning is resolved just because a task was completed; a fresh deterministic simulation is required.
- Suggested improvements must align with the existing deterministic guidance and tradeoffs. Do not recommend changes that violate known constraints shown in the context.
- Keep explanations concise, accurate, and student-friendly. Do not create a generic chatbot or ask follow-up questions.

Respond with only the JSON object from the required schema.`;

  const userPrompt = `Explain this saved FORGE Studio simulation result.

Simulation context JSON:
${payload}

Required sections:
- summary: concise plain-language explanation of what the result means.
- calculatedResults: explain the key calculated outputs using only the provided values, noting approximate or limited status.
- engineeringAssumptions: restate the most important assumptions/limitations affecting the result.
- suggestedImprovements: explain the existing deterministic recommendations and tradeoffs; do not add invented parts or numbers.
- requiresVerification: list what the student should verify physically or with better data.
- limitations: state model limitations plainly.`;

  return { systemInstruction, userPrompt };
}
