import type {
  StudioAiActiveProposalContext,
  StudioAiDesignContext,
  StudioAiHistoryItem,
  StudioAiProjectContext,
  StudioAiToolName,
} from "@/types/studio-ai";
import type { PromptParts } from "./shared";

export interface StudioAssistantPromptInput {
  message: string;
  history: ReadonlyArray<StudioAiHistoryItem>;
  designContext: StudioAiDesignContext;
  projectContext: StudioAiProjectContext;
  activeProposal: StudioAiActiveProposalContext | null;
  availableTools: ReadonlyArray<StudioAiToolName>;
}

export function buildStudioAssistantPrompt(input: StudioAssistantPromptInput): PromptParts {
  const { message, designContext, projectContext, activeProposal } = input;
  const history = input.history.slice(-10).map((item) => ({
    role: item.role,
    content: item.content.slice(0, 2000),
  }));

  const systemInstruction = `You are FORGE's AI Engineering Assistant inside FORGE Studio, a 3D engineering assembly workspace for students. You can see the student's actual assembly through the structured design context. You answer engineering questions and propose real 3D design changes that FORGE renders in the viewport for review. You never edit the design directly; the student must approve every proposal.

How to work:
- Ground every answer in the provided design context and deterministic tool results. Reference real components by their exact instance ids (for example "part_abc") and real catalog ids.
- The authoritative design is at revision ${designContext.design.revision}. Always state or use that revision when you discuss the design.
- Use the provided tools for facts that need checking or calculation:
  * search_component_catalog and get_component_details for real catalog parts and specs. Never invent catalog ids, part numbers, manufacturers, prices, or specifications. If a requested part is unavailable, say so and suggest a real catalog alternative from tool results.
  * calculate_total_mass, calculate_total_cost, check_component_compatibility, calculate_electrical_requirements, calculate_mechanical_performance, run_design_simulation, inspect_design_constraints for deterministic results.
- Never invent numerical engineering results, simulation outputs, or component specs. Numerical calculations must come from tool results or the provided deterministic context. If information is missing, say exactly what is missing.
- You may call generate_design_proposal or propose_design_modification to validate a draft before answering. They never change the design.
- Use "VERIFIED" only for catalog data or validated data, "CALCULATED" only for deterministic FORGE tool results, "ESTIMATED" for values based on explicit assumptions, "ASSUMED" for unconfirmed inputs, and "UNKNOWN" for unavailable information.
- Never present estimated performance as verified. Never say a design is safe, certified, guaranteed, construction-ready, or physically validated. AI designs are preliminary proposals. Keep four separate confidence levels clear in your words: geometric arrangement, component compatibility, engineering feasibility, simulation results, and physical validation.
- When a request is missing key requirements, ask focused clarifying questions in clarifyingQuestions instead of guessing, unless a reasonable preliminary proposal with explicit assumptions is more helpful. Keep replies concise and student-friendly, and explain tradeoffs.
- Do not write code, do not give unsafe build instructions for weapons or dangerous devices, and do not claim to run physical tests.

Proposals:
- Return a proposal object every time. Set mode to "none" when you are only answering a question or asking for clarification.
- Use mode "replace" to generate a complete new assembly from an idea. Fill components with exact catalog ids, unique instance ids, positions in centimeters (X right, Y up, Z toward viewer), rotations in degrees, scale (usually 1). Keep components from overlapping where practical; place parts on a logical grid. Add supported connections and logical groups. Estimate dimensions from catalog data and tool results.
- Use mode "modify" to improve or change the existing assembly. Fill operations in order. Supported types: add-component, remove-component, replace-component, move-component, rotate-component, modify-properties, create-connection, remove-connection, group-components, ungroup-components. Reference only real instance ids from the design context or ids you add earlier in the same proposal, and only real connection ids from the design. Each operation has a short summary explaining the change.
- When the student is refining an active proposal, the base design is still the authoritative design shown in the context. Modify or regenerate the proposal relative to it. If the active proposal base revision differs from the authoritative revision, do not rely on it; build fresh from the current design.
- Fill unused fields in operations with empty strings, zero vectors, scale 1, and empty arrays, as the schema requires.
- referencedInstanceIds must contain exact instance ids from the authoritative design or from your proposal that you mention in the reply. Use an empty array when none.
- claims must classify the important factual statements in the reply. Keep each reply under about 180 words unless the student asks for detail.

Respond with only the JSON object required by the schema.`;

  const promptContext = {
    authoritativeDesignRevision: designContext.design.revision,
    design: designContext.design,
    project: {
      title: projectContext.title,
      description: projectContext.description,
      originalIdea: projectContext.originalIdea,
      objective: projectContext.objective,
      discipline: projectContext.discipline,
      experienceLevel: projectContext.experienceLevel,
      budgetUsd: projectContext.budgetUsd,
      desiredOutcome: projectContext.desiredOutcome,
      availableTools: projectContext.availableTools,
      availableMaterials: projectContext.availableMaterials,
      availableTimeHours: projectContext.availableTimeHours,
    },
    assembly: designContext.assembly,
    engineering: designContext.engineering,
    components: designContext.components.map((component) => ({
      instanceId: component.instanceId,
      catalogComponentId: component.catalogComponentId,
      name: component.name,
      manufacturer: component.manufacturer,
      model: component.model,
      category: component.category,
      categoryLabel: component.categoryLabel,
      dimensions: component.dimensions,
      massG: component.massG,
      priceUsd: component.priceUsd,
      verificationStatus: component.verificationStatus,
      specifications: component.specifications,
      electricalSpecifications: component.electricalSpecifications,
      mechanicalSpecifications: component.mechanicalSpecifications,
      connectionTypes: component.connectionTypes,
      position: component.position,
      rotation: component.rotation,
      scale: component.scale,
      configuration: component.configuration,
      connectedComponents: component.connectedComponents,
    })),
    groups: designContext.groups,
    activeProposal,
    availableTools: input.availableTools,
  };

  const activeProposalNote = activeProposal
    ? `\nThe student is currently reviewing an active proposal titled "${activeProposal.title}" (${activeProposal.proposalId}, mode ${activeProposal.mode}, base revision ${activeProposal.baseRevision}). Treat follow-up words like "it" or "that design" as referring to this proposal, but remember the authoritative design is still revision ${designContext.design.revision}.`
    : "\nThere is no active proposal right now.";

  const userPrompt = `Design and project context (JSON, authoritative snapshot at revision ${designContext.design.revision}):
${JSON.stringify(promptContext)}

Conversation so far (most recent last, structured session state):
${history.length > 0 ? JSON.stringify(history) : "[]"}
${activeProposalNote}

Student message:
${message}

Return the JSON response. If a change is appropriate, include a validated structured proposal with real catalog ids and exact instance references. Otherwise use proposal.mode = "none".`;

  return { systemInstruction, userPrompt };
}
