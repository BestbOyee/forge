import { describe, expect, it } from "vitest";
import { z } from "zod";
import { ideaInterpretationSchema } from "@/lib/ai/schemas/idea-schema";
import { blueprintDraftSchema } from "@/lib/ai/schemas/blueprint-schema";
import { assistantResponseSchema } from "@/lib/ai/schemas/assistant-schema";
import { clarifyingQuestionsSchema } from "@/lib/ai/schemas/clarify-schema";
import { engineeringAnalysisSchema } from "@/lib/ai/schemas/analysis-schema";
import { alternativesDraftSchema } from "@/lib/ai/schemas/alternatives-schema";
import { toGeminiJsonSchema } from "@/lib/ai/schemas/json-schema";
import {
  analyzeIdeaRequestSchema,
  blueprintRequestSchema,
  generateAlternativesRequestSchema,
  projectIdeaRequestSchema,
} from "@/lib/validation/project-input";
import { assistantRequestSchema, assistantProjectContextSchema } from "@/lib/validation/assistant";
import { normalizeBlueprintDraft } from "@/lib/engineering/components/normalize";
import {
  validAlternativeDraft,
  validAssistantResponse,
  validBlueprintDraft,
  validClarificationResult,
  validConstraints,
  validEngineeringAnalysis,
  validIdeaRequest,
  validInterpretation,
  makeAssistantContext,
} from "./fixtures";

describe("AI response schemas", () => {
  it("accepts a valid idea interpretation", () => {
    const parsed = ideaInterpretationSchema.safeParse(validInterpretation);
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.discipline).toBe("robotics-electronics");
      expect(parsed.data.safetyAssessment.status).toBe("standard");
    }
  });

  it("rejects an interpretation with missing fields", () => {
    const { primaryObjective: _removed, ...incomplete } = validInterpretation;
    void _removed;
    const parsed = ideaInterpretationSchema.safeParse(incomplete);
    expect(parsed.success).toBe(false);
  });

  it("rejects an interpretation with an unknown discipline or empty title", () => {
    expect(
      ideaInterpretationSchema.safeParse({ ...validInterpretation, discipline: "chemical" }).success,
    ).toBe(false);
    expect(ideaInterpretationSchema.safeParse({ ...validInterpretation, title: "" }).success).toBe(
      false,
    );
  });

  it("rejects an interpretation with an unexpected structure", () => {
    expect(ideaInterpretationSchema.safeParse("just text").success).toBe(false);
    expect(
      ideaInterpretationSchema.safeParse({ ...validInterpretation, primaryObjective: 42 }).success,
    ).toBe(false);
  });

  it("accepts a restricted interpretation with no subsystems or system description", () => {
    const restricted = {
      ...validInterpretation,
      proposedSystem: "Not applicable.",
      primaryObjective: "Not applicable due to safety restrictions.",
      mainSubsystems: [],
      initialTechnicalChallenges: [],
      realism: {
        assessment: "unrealistic" as const,
        explanation: "The project is restricted because it asks for a weapon.",
        suggestedModifications: ["Choose an educational project instead."],
      },
      safetyAssessment: {
        status: "restricted" as const,
        guidance: "FORGE does not support the design of weapons or harmful devices.",
      },
    };
    expect(ideaInterpretationSchema.safeParse(restricted).success).toBe(true);
  });

  it("accepts a valid blueprint draft and trims strings", () => {
    const parsed = blueprintDraftSchema.safeParse(validBlueprintDraft);
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.components).toHaveLength(3);
      expect(parsed.data.stages).toHaveLength(2);
    }
  });

  it("accepts null costs and unknown verification status in a blueprint", () => {
    const draft = structuredClone(validBlueprintDraft);
    draft.components[0].estimatedCost = null;
    draft.components[0].verificationStatus = "unverified";
    expect(blueprintDraftSchema.safeParse(draft).success).toBe(true);
  });

  it("rejects a blueprint with invalid quantity, category, cost, or too few stages", () => {
    const invalidQuantity = structuredClone(validBlueprintDraft);
    invalidQuantity.components[0].quantity = 0;
    expect(blueprintDraftSchema.safeParse(invalidQuantity).success).toBe(false);

    const invalidCategory = structuredClone(validBlueprintDraft) as unknown as Record<string, unknown>;
    (invalidCategory.components as Array<Record<string, unknown>>)[0].category = "magic";
    expect(blueprintDraftSchema.safeParse(invalidCategory).success).toBe(false);

    const negativeCost = structuredClone(validBlueprintDraft);
    negativeCost.components[0].estimatedCost = -5;
    expect(blueprintDraftSchema.safeParse(negativeCost).success).toBe(false);

    const tooFewStages = { ...structuredClone(validBlueprintDraft), stages: [{ ...validBlueprintDraft.stages[0] }] };
    expect(blueprintDraftSchema.safeParse(tooFewStages).success).toBe(false);
  });

  it("rejects a blueprint that claims components are verified", () => {
    const draft = structuredClone(validBlueprintDraft) as unknown as {
      components: Array<Record<string, unknown>>;
    };
    draft.components[0].verificationStatus = "verified";
    expect(blueprintDraftSchema.safeParse(draft).success).toBe(false);
  });

  it("accepts a valid assistant response and rejects an empty answer", () => {
    expect(assistantResponseSchema.safeParse(validAssistantResponse).success).toBe(true);
    expect(assistantResponseSchema.safeParse({ ...validAssistantResponse, answer: "" }).success).toBe(
      false,
    );
  });

  it("accepts a valid clarifying-questions result and rejects malformed or oversized sets", () => {
    const parsed = clarifyingQuestionsSchema.safeParse(validClarificationResult);
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.questions).toHaveLength(2);
      expect(parsed.data.questions[0].required).toBe(true);
    }
    expect(clarifyingQuestionsSchema.safeParse("ask a question").success).toBe(false);
    expect(
      clarifyingQuestionsSchema.safeParse({ ...validClarificationResult, questions: "none" }).success,
    ).toBe(false);
    const tooMany = Array.from({ length: 5 }, (_, index) => ({
      ...validClarificationResult.questions[0],
      id: `question-${index}`,
    }));
    expect(
      clarifyingQuestionsSchema.safeParse({ ...validClarificationResult, questions: tooMany }).success,
    ).toBe(false);
  });

  it("accepts a valid engineering analysis with multiple disciplines and labeled sources", () => {
    const parsed = engineeringAnalysisSchema.safeParse(validEngineeringAnalysis);
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.disciplines.length).toBeGreaterThan(1);
      expect(parsed.data.requirements.items.some((item) => item.source === "assumption")).toBe(true);
      expect(
        parsed.data.requirements.items.some((item) => item.source === "needs-clarification"),
      ).toBe(true);
    }
  });

  it("rejects malformed engineering analysis data", () => {
    expect(engineeringAnalysisSchema.safeParse({ requirements: {} }).success).toBe(false);
    expect(
      engineeringAnalysisSchema.safeParse({ ...validEngineeringAnalysis, disciplines: [] }).success,
    ).toBe(false);
    const badSource = structuredClone(validEngineeringAnalysis) as unknown as {
      requirements: { items: Array<Record<string, unknown>> };
    };
    badSource.requirements.items[0].source = "guess";
    expect(engineeringAnalysisSchema.safeParse(badSource).success).toBe(false);
    expect(
      engineeringAnalysisSchema.safeParse({ ...validEngineeringAnalysis, challenges: [] }).success,
    ).toBe(false);
  });

  it("accepts valid alternatives and rejects empty or malformed alternatives", () => {
    const parsed = alternativesDraftSchema.safeParse(validAlternativeDraft);
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.alternatives).toHaveLength(2);
      expect(parsed.data.alternatives[0].blueprint.subsystems.length).toBeGreaterThan(0);
    }
    // A single complete alternative is still useful when the model returns less than requested.
    expect(
      alternativesDraftSchema.safeParse({ alternatives: [validAlternativeDraft.alternatives[0]] })
        .success,
    ).toBe(true);
    // Compact alternative blueprints may contain one stage or more than the usual 3-6.
    const compact = structuredClone(validAlternativeDraft);
    compact.alternatives[0].blueprint.stages = [compact.alternatives[0].blueprint.stages[0]];
    expect(alternativesDraftSchema.safeParse(compact).success).toBe(true);
    expect(alternativesDraftSchema.safeParse({ alternatives: [] }).success).toBe(false);
    const broken = structuredClone(validAlternativeDraft) as unknown as {
      alternatives: Array<{ blueprint: Record<string, unknown> }>;
    };
    broken.alternatives[0].blueprint.subsystems = [];
    expect(alternativesDraftSchema.safeParse(broken).success).toBe(false);
    expect(alternativesDraftSchema.safeParse({ alternatives: "none" }).success).toBe(false);
  });
});

describe("request validation", () => {
  it("accepts a valid project idea request", () => {
    const parsed = projectIdeaRequestSchema.safeParse(validIdeaRequest);
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.idea).toBe(validIdeaRequest.idea);
      expect(parsed.data.availableTime.totalHours).toBe(12);
    }
  });

  it("rejects an idea that is too short or an unknown discipline", () => {
    expect(projectIdeaRequestSchema.safeParse({ ...validIdeaRequest, idea: "robot" }).success).toBe(
      false,
    );
    expect(
      projectIdeaRequestSchema.safeParse({ ...validIdeaRequest, discipline: "chemical" }).success,
    ).toBe(false);
  });

  it("rejects invalid numeric constraints", () => {
    expect(projectIdeaRequestSchema.safeParse({ ...validIdeaRequest, budget: -5 }).success).toBe(false);
    expect(
      projectIdeaRequestSchema.safeParse({
        ...validIdeaRequest,
        availableTime: { hoursPerWeek: 500, weeks: 2, totalHours: 1000 },
      }).success,
    ).toBe(false);
    expect(
      projectIdeaRequestSchema.safeParse({
        ...validIdeaRequest,
        availableTime: { hoursPerWeek: 4, weeks: 1.5, totalHours: 6 },
      }).success,
    ).toBe(false);
  });

  it("recomputes totalHours and removes duplicate tools server-side", () => {
    const parsed = projectIdeaRequestSchema.safeParse({
      ...validIdeaRequest,
      availableTools: ["Multimeter", " multimeter ", "Screwdriver"],
      availableTime: { hoursPerWeek: 5, weeks: 2, totalHours: 999 },
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.availableTime.totalHours).toBe(10);
      expect(parsed.data.availableTools).toEqual(["Multimeter", "Screwdriver"]);
    }
  });

  it("allows missing budget and unknown time by storing them as null", () => {
    const parsed = projectIdeaRequestSchema.safeParse({
      ...validIdeaRequest,
      budget: null,
      availableTime: { hoursPerWeek: null, weeks: null },
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.budget).toBeNull();
      expect(parsed.data.availableTime.totalHours).toBeNull();
    }
  });

  it("validates the blueprint request wrapper", () => {
    const valid = blueprintRequestSchema.safeParse({
      interpretation: validInterpretation,
      constraints: validConstraints,
    });
    expect(valid.success).toBe(true);
    expect(
      blueprintRequestSchema.safeParse({ interpretation: {}, constraints: validConstraints }).success,
    ).toBe(false);
  });

  it("accepts Phase 2 Idea Studio fields and rejects invalid project mode or clarifications", () => {
    const parsed = projectIdeaRequestSchema.safeParse({
      ...validIdeaRequest,
      projectName: "Rover One",
      projectMode: "team",
      availableSoftware: ["Arduino IDE", "python", "Arduino IDE"],
      possessedSkills: ["Soldering"],
      clarifications: [
        { questionId: "autonomy-mode", question: "Should it drive itself?", answer: "Yes, autonomous." },
      ],
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.projectName).toBe("Rover One");
      expect(parsed.data.projectMode).toBe("team");
      expect(parsed.data.availableSoftware).toEqual(["Arduino IDE", "python"]);
      expect(parsed.data.clarifications).toHaveLength(1);
    }
    expect(
      projectIdeaRequestSchema.safeParse({ ...validIdeaRequest, projectMode: "committee" }).success,
    ).toBe(false);
    const tooManyClarifications = Array.from({ length: 7 }, (_, index) => ({
      questionId: `q-${index}`,
      question: "What should it do?",
      answer: "Something useful.",
    }));
    expect(
      projectIdeaRequestSchema.safeParse({
        ...validIdeaRequest,
        clarifications: tooManyClarifications,
      }).success,
    ).toBe(false);
    expect(
      projectIdeaRequestSchema.safeParse({
        ...validIdeaRequest,
        clarifications: [{ questionId: "q", question: "What?", answer: "" }],
      }).success,
    ).toBe(false);
  });

  it("validates analyze-idea and generate-alternatives request wrappers", () => {
    expect(
      analyzeIdeaRequestSchema.safeParse({
        interpretation: validInterpretation,
        constraints: validConstraints,
        clarifications: [],
      }).success,
    ).toBe(true);
    expect(
      analyzeIdeaRequestSchema.safeParse({ interpretation: {}, constraints: validConstraints })
        .success,
    ).toBe(false);
    const blueprint = normalizeBlueprintDraft(validBlueprintDraft);
    expect(
      generateAlternativesRequestSchema.safeParse({
        interpretation: validInterpretation,
        constraints: validConstraints,
        blueprint,
      }).success,
    ).toBe(true);
    expect(
      generateAlternativesRequestSchema.safeParse({
        interpretation: validInterpretation,
        constraints: validConstraints,
        blueprint: { subsystems: [] },
      }).success,
    ).toBe(false);
  });

  it("validates the assistant request and project context", () => {
    const context = makeAssistantContext();
    expect(assistantProjectContextSchema.safeParse(context).success).toBe(true);

    const request = {
      message: "Why do I need the ultrasonic sensor?",
      history: [{ role: "user", content: "Hello" }],
      projectContext: context,
    };
    expect(assistantRequestSchema.safeParse(request).success).toBe(true);
    expect(assistantRequestSchema.safeParse({ ...request, message: "" }).success).toBe(false);
    expect(
      assistantRequestSchema.safeParse({
        ...request,
        projectContext: { ...context, projectId: "" },
      }).success,
    ).toBe(false);
  });
});

describe("toGeminiJsonSchema", () => {
  const schema = z.object({
    name: z.string().min(2).describe("Name"),
    kind: z.enum(["a", "b"]),
    count: z.number().int().min(1).max(10),
    note: z.string().nullable(),
    items: z.array(z.string()).min(1).max(3),
  });

  it("produces a cleaned object schema for Gemini", () => {
    const json = toGeminiJsonSchema(schema) as Record<string, unknown>;
    expect(json.$schema).toBeUndefined();
    expect(json.type).toBe("object");
    const properties = json.properties as Record<string, Record<string, unknown>>;
    expect(properties.name.description).toBe("Name");
    expect(properties.name.minLength).toBeUndefined();
    expect(properties.items.minItems).toBeUndefined();
    expect(properties.items.maxItems).toBeUndefined();
    expect(properties.count.minimum).toBeUndefined();
    expect(properties.count.maximum).toBeUndefined();
    expect(properties.note.type).toEqual(["string", "null"]);
    expect(json.required).toEqual(["name", "kind", "count", "note", "items"]);
  });

  it("merges nullable unions into a type array", () => {
    const nullableSchema = z.object({
      cost: z.number().min(0).max(100).nullable().describe("Estimated cost"),
      kind: z.enum(["a", "b"]).nullable(),
    });
    const json = toGeminiJsonSchema(nullableSchema) as Record<string, unknown>;
    const properties = json.properties as Record<string, Record<string, unknown>>;
    expect(properties.cost.anyOf).toBeUndefined();
    expect(properties.cost.type).toEqual(["number", "null"]);
    expect(properties.cost.description).toBe("Estimated cost");
    expect(properties.cost.minimum).toBeUndefined();
    expect(properties.kind.anyOf).toBeUndefined();
    expect(properties.kind.type).toEqual(["string", "null"]);
    expect(properties.kind.enum).toEqual(["a", "b", null]);
  });

  it("inlines and sanitizes the alternatives schema that embeds the blueprint schema", () => {
    const json = toGeminiJsonSchema(alternativesDraftSchema) as Record<string, unknown>;
    const serialized = JSON.stringify(json);
    expect(serialized).not.toContain("$ref");
    expect(serialized).not.toContain("$defs");
    expect(serialized).not.toContain("anyOf");
    expect(serialized).not.toContain("maxItems");
    expect(serialized).not.toContain("\"minimum\"");
    expect(serialized).not.toContain("\"maximum\"");
    const properties = json.properties as Record<string, Record<string, unknown>>;
    const alternatives = properties.alternatives as Record<string, unknown>;
    const items = alternatives.items as Record<string, unknown>;
    const itemProps = items.properties as Record<string, Record<string, unknown>>;
    expect(itemProps.blueprint.type).toBe("object");
    expect(
      Object.keys((itemProps.blueprint.properties as Record<string, unknown>) ?? {}),
    ).toContain("subsystems");
  });

  it("ensures all AI response schemas serialize to object schemas for Gemini", () => {
    for (const s of [
      ideaInterpretationSchema,
      blueprintDraftSchema,
      assistantResponseSchema,
      clarifyingQuestionsSchema,
      engineeringAnalysisSchema,
      alternativesDraftSchema,
    ]) {
      const json = toGeminiJsonSchema(s) as Record<string, unknown>;
      expect(json.type).toBe("object");
      expect(Array.isArray(json.required)).toBe(true);
    }
  });

  it("simplifies the blueprint schema so Gemini accepts it", () => {
    const json = toGeminiJsonSchema(blueprintDraftSchema) as Record<string, unknown>;
    const serialized = JSON.stringify(json);
    expect(serialized).not.toContain("anyOf");
    expect(serialized).not.toContain("maxItems");
    expect(serialized).not.toContain("\"minimum\"");
    expect(serialized).not.toContain("\"maximum\"");
    const properties = json.properties as Record<string, Record<string, unknown>>;
    const components = properties.components as Record<string, unknown>;
    const componentItems = components.items as Record<string, unknown>;
    const componentProps = componentItems.properties as Record<string, Record<string, unknown>>;
    expect(componentProps.estimatedCost.type).toEqual(["number", "null"]);
  });

  it("converts const keywords into single-value enums", () => {
    const literalSchema = z.object({ mode: z.literal("fast") });
    const json = toGeminiJsonSchema(literalSchema) as Record<string, unknown>;
    const properties = json.properties as Record<string, Record<string, unknown>>;
    expect(properties.mode.const).toBeUndefined();
    expect(properties.mode.enum).toEqual(["fast"]);
  });


});
