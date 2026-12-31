/**
 * Controlled, deterministic tools available to the Studio AI assistant.
 * Every tool reuses FORGE engineering services and never mutates the design.
 */

import type { AiFunctionTool } from "@/lib/ai/client";
import type { StudioAiDesignContext, StudioAiProjectContext } from "@/types/studio-ai";
import { STUDIO_AI_TOOL_NAMES, type StudioAiToolName } from "@/types/studio-ai";
import { STUDIO_SIMULATION_TYPES, type StudioSimulationOutcome } from "@/types/studio-simulation";
import type { StudioDocument } from "@/lib/studio/design";
import { summarizeStudioDesign } from "@/lib/studio/design";
import { analyzeStudioDesign } from "@/lib/studio/analysis";
import {
  componentCostUsd,
  componentMassG,
  getStudioCatalogComponent,
} from "@/lib/studio/library";
import { describeStudioGeometry } from "@/lib/studio/geometry";
import { designInputFromContext } from "@/lib/studio/ai-context";
import { runStudioSimulation } from "@/lib/studio/simulation";
import {
  CATALOG_COMPONENTS,
  buildSpecRows,
  filterCatalog,
  getCategoryLabel,
  getComponentGroup,
  getComponentSubcategory,
  getCatalogComponent,
  sortCatalog,
  summarizeCatalogSpecs,
} from "@/lib/catalog";
import { CATALOG_GROUPS } from "@/types/catalog";
import {
  normalizeStudioProposal,
  StudioProposalError,
  buildProposalPreview,
} from "@/lib/studio/proposal";
import { toGeminiJsonSchema } from "@/lib/ai/schemas/json-schema";
import { studioProposalDraftSchema } from "@/lib/ai/schemas/studio-assistant-schema";
import type { StudioAiProposalDraft } from "@/types/studio-ai";

function compactCatalogComponent(componentId: string) {
  const component = getCatalogComponent(componentId);
  if (!component) return null;
  const geometry = describeStudioGeometry(component);
  return {
    id: component.id,
    name: component.name,
    manufacturer: component.manufacturer,
    model: component.model,
    category: component.category,
    categoryLabel: getCategoryLabel(component.category),
    subcategory: getComponentSubcategory(component),
    group: getComponentGroup(component),
    description: component.description,
    primaryFunction: component.primaryFunction,
    verificationStatus: component.verificationStatus,
    estimatedCostUsd: component.estimatedCostUsd,
    massG: componentMassG(component),
    dimensions: geometry.dimensionsLabel,
    keySpecs: summarizeCatalogSpecs(component, 6),
    specifications: buildSpecRows(component)
      .filter((row) => row.value && row.value !== "Unavailable")
      .slice(0, 18)
      .map((row) => ({ label: row.label, value: row.value })),
    operatingRequirements: component.operatingRequirements.slice(0, 8),
    compatibilityConstraints: component.compatibilityConstraints.slice(0, 8),
    interfaces: (component.interfaces ?? []).slice(0, 8).map((item) => ({
      id: item.id,
      kind: item.kind,
      type: item.type,
    })),
    sources: component.sources.slice(0, 4).map((source) => ({
      title: source.title,
      publisher: source.publisher,
      type: source.type,
      url: source.url,
    })),
    geometryNote:
      geometry.dimensionsSource === "placeholder"
        ? "Placeholder dimensions; catalog dimensions are not listed."
        : "Model uses listed catalog dimensions where available.",
  };
}

function compactSimulationOutcome(outcome: StudioSimulationOutcome) {
  const run = outcome.run;
  if (!run) {
    return {
      available: false,
      requirements: outcome.requirements.slice(0, 8).map((requirement) => ({
        label: requirement.label,
        detail: requirement.detail,
        instanceIds: requirement.instanceIds,
      })),
      run: null,
      note: "The deterministic engine could not run this simulation with the available information.",
    };
  }
  return {
    available: true,
    requirements: outcome.requirements.slice(0, 6).map((requirement) => ({
      label: requirement.label,
      detail: requirement.detail,
    })),
    run: {
      simulationType: run.simulationType,
      status: run.status,
      approximate: run.approximate,
      designRevision: run.designRevision,
      scenarioName: run.scenarioName,
      outputs: run.outputs.slice(0, 14).map((output) => ({
        label: output.label,
        value: output.value,
        unit: output.unit,
        source: output.source,
      })),
      warnings: run.warnings.slice(0, 8),
      missingInputs: run.missingInputs.slice(0, 8),
      assumptions: run.assumptions.slice(0, 6),
      limitations: run.limitations.slice(0, 4),
    },
    note: "Deterministic educational estimate calculated with default simulation settings. It is not a physical test.",
  };
}

function toolDefinitions(): Record<StudioAiToolName, AiFunctionTool> {
  const proposalParameters = toGeminiJsonSchema(studioProposalDraftSchema);
  return {
    get_current_design: {
      name: "get_current_design",
      description:
        "Read the current authoritative Studio design: component instances, positions, rotations, totals, and warnings. Use this when you need the exact current state.",
      parameters: {
        type: "object",
        properties: {},
      },
    },
    search_component_catalog: {
      name: "search_component_catalog",
      description:
        "Search the real FORGE component catalog by keyword, group, or category. Returns exact component ids and key specs. Always use ids from this result for proposals. Never invent catalog ids.",
      parameters: {
        type: "object",
        properties: {
          query: {
            type: "string",
            description: "Search text such as 'dc motor', 'LiPo battery', 'wheel', 'temperature sensor', or '5V regulator'.",
          },
          group: {
            type: "string",
            description: `Optional catalog group filter: ${CATALOG_GROUPS.join(", ")}.`,
          },
          category: {
            type: "string",
            description: "Optional catalog category id filter.",
          },
          limit: {
            type: "number",
            description: "Number of results, 1 to 20. Default 8.",
          },
        },
      },
    },
    get_component_details: {
      name: "get_component_details",
      description:
        "Get verified catalog fields for one exact component id: description, specs, mass, price, verification status, and sources.",
      parameters: {
        type: "object",
        properties: {
          catalogComponentId: {
            type: "string",
            description: "Exact catalog component id.",
          },
        },
        required: ["catalogComponentId"],
      },
    },
    calculate_total_mass: {
      name: "calculate_total_mass",
      description:
        "Calculate the known assembly mass from catalog mass data and list components with unknown mass. Deterministic.",
      parameters: { type: "object", properties: {} },
    },
    calculate_total_cost: {
      name: "calculate_total_cost",
      description:
        "Calculate the known estimated component cost from catalog price data, list components with unknown price, and compare with the project budget. Deterministic.",
      parameters: { type: "object", properties: {} },
    },
    check_component_compatibility: {
      name: "check_component_compatibility",
      description:
        "Run FORGE's deterministic compatibility, connection, and spatial checks on the current assembly. Returns pass/warning/fail/unknown findings and missing specifications.",
      parameters: { type: "object", properties: {} },
    },
    calculate_electrical_requirements: {
      name: "calculate_electrical_requirements",
      description:
        "Run FORGE's deterministic electrical power and battery simulation on the current design with default settings. Returns current, power, battery capacity, runtime, and warnings.",
      parameters: { type: "object", properties: {} },
    },
    calculate_mechanical_performance: {
      name: "calculate_mechanical_performance",
      description:
        "Run FORGE's deterministic mechanical performance simulation on the current design with default settings. Returns torque, wheel speed, force, incline load, and warnings.",
      parameters: { type: "object", properties: {} },
    },
    run_design_simulation: {
      name: "run_design_simulation",
      description:
        "Run one FORGE deterministic simulation type on the current design with default settings: mechanical, electrical, or structural.",
      parameters: {
        type: "object",
        properties: {
          type: {
            type: "string",
            enum: [...STUDIO_SIMULATION_TYPES],
            description: "Simulation type.",
          },
        },
        required: ["type"],
      },
    },
    inspect_design_constraints: {
      name: "inspect_design_constraints",
      description:
        "Read the project objectives, user constraints, budget, unresolved requirements, missing specifications, and saved simulation staleness.",
      parameters: { type: "object", properties: {} },
    },
    generate_design_proposal: {
      name: "generate_design_proposal",
      description:
        "Validate a complete replacement design draft (mode 'replace') against the real catalog and calculate preview mass, cost, compatibility warnings, and connection resolution. It does not change the design. Use it to check your draft before the final answer.",
      parameters: proposalParameters,
    },
    propose_design_modification: {
      name: "propose_design_modification",
      description:
        "Validate a modification draft (mode 'modify') with ordered operations against the current design, real catalog, and supported connection points. Returns preview mass, cost, and warnings. It does not change the design.",
      parameters: proposalParameters,
    },
  };
}

export interface StudioAssistantToolset {
  definitions: AiFunctionTool[];
  execute: (call: { name: string; arguments: Record<string, unknown> }) => Promise<string>;
}

export interface StudioAssistantToolsetInput {
  context: StudioAiDesignContext;
  projectContext: StudioAiProjectContext;
  document: StudioDocument;
  availableTools?: ReadonlyArray<string>;
  now?: string;
}

/**
 * Build the controlled tool interface. Tools only read the live document and
 * run deterministic engines; they cannot mutate the authoritative design.
 */
export function createStudioAssistantToolset(
  input: StudioAssistantToolsetInput,
): StudioAssistantToolset {
  const { context, projectContext, document } = input;
  const allDefinitions = toolDefinitions();
  const allowed = new Set<string>(
    input.availableTools && input.availableTools.length > 0
      ? input.availableTools.filter((name) =>
          (STUDIO_AI_TOOL_NAMES as readonly string[]).includes(name),
        )
      : STUDIO_AI_TOOL_NAMES,
  );
  const definitions = (Object.keys(allDefinitions) as StudioAiToolName[])
    .filter((name) => allowed.has(name))
    .map((name) => allDefinitions[name]);

  const now = input.now ?? new Date().toISOString();
  let cachedAnalysis: ReturnType<typeof analyzeStudioDesign> | null = null;
  const analysis = () => {
    if (!cachedAnalysis) cachedAnalysis = analyzeStudioDesign(document, { now });
    return cachedAnalysis;
  };

  async function executeTool(name: string, args: Record<string, unknown>): Promise<string> {
    const json = (value: unknown) => JSON.stringify(value);
    if (!allowed.has(name)) {
      return json({ error: `Tool “${name}” is not available in this session.` });
    }
    switch (name as StudioAiToolName) {
      case "get_current_design": {
        const summary = summarizeStudioDesign(document);
        return json({
          design: {
            designId: context.design.designId,
            name: context.design.name,
            description: context.design.description,
            discipline: context.design.discipline,
            revision: context.design.revision,
          },
          totals: {
            componentCount: summary.componentCount,
            knownMassG: summary.knownMassG,
            unknownMassCount: summary.unknownMassCount,
            knownCostUsd: summary.knownCostUsd,
            unknownCostCount: summary.unknownCostCount,
            dimensionsCm: summary.boundingBoxCm,
          },
          components: document.components.map((instance) => {
            const catalog = getStudioCatalogComponent(instance.catalogComponentId);
            return {
              instanceId: instance.id,
              catalogComponentId: instance.catalogComponentId,
              name: catalog?.name ?? instance.catalogComponentId,
              position: instance.position,
              rotation: instance.rotation,
              scale: instance.scale,
              massG: componentMassG(catalog),
              priceUsd: componentCostUsd(catalog),
              connectedTo: document.connections
                .filter(
                  (connection) =>
                    connection.sourceInstanceId === instance.id ||
                    connection.targetInstanceId === instance.id,
                )
                .map((connection) => ({
                  connectionId: connection.id,
                  withInstanceId:
                    connection.sourceInstanceId === instance.id
                      ? connection.targetInstanceId
                      : connection.sourceInstanceId,
                  connectionType: connection.connectionType,
                })),
            };
          }),
          groups: document.groups ?? [],
          connections: document.connections,
        });
      }
      case "search_component_catalog": {
        const query = typeof args.query === "string" ? args.query.trim() : "";
        const group =
          typeof args.group === "string" &&
          (CATALOG_GROUPS as readonly string[]).includes(args.group)
            ? (args.group as (typeof CATALOG_GROUPS)[number])
            : "all";
        const category = typeof args.category === "string" && args.category.trim() ? args.category.trim() : "all";
        const requestedLimit = typeof args.limit === "number" && Number.isFinite(args.limit) ? args.limit : 8;
        const limit = Math.min(Math.max(Math.round(requestedLimit), 1), 20);
        const filtered = filterCatalog(CATALOG_COMPONENTS, {
          query,
          group,
          category,
        });
        const sorted = sortCatalog(filtered, query ? "relevance" : "name", { query });
        return json({
          query,
          group,
          category,
          totalMatches: filtered.length,
          returned: Math.min(limit, sorted.length),
          results: sorted.slice(0, limit).map((component) => {
            const geometry = describeStudioGeometry(component);
            return {
              id: component.id,
              name: component.name,
              manufacturer: component.manufacturer,
              model: component.model,
              category: component.category,
              categoryLabel: getCategoryLabel(component.category),
              subcategory: getComponentSubcategory(component),
              group: getComponentGroup(component),
              massG: componentMassG(component),
              priceUsd: component.estimatedCostUsd,
              verificationStatus: component.verificationStatus,
              dimensions: geometry.dimensionsLabel,
              keySpecs: summarizeCatalogSpecs(component, 4),
            };
          }),
          note:
            filtered.length > limit
              ? "Only the top matches are shown. Narrow the query or request another subsystem."
              : undefined,
        });
      }
      case "get_component_details": {
        const id = typeof args.catalogComponentId === "string" ? args.catalogComponentId.trim() : "";
        const details = compactCatalogComponent(id);
        if (!details) {
          return json({
            error: `Catalog component “${id}” does not exist. Search the catalog for a real part.`,
          });
        }
        return json(details);
      }
      case "calculate_total_mass": {
        const summary = summarizeStudioDesign(document);
        const unknownItems = document.components
          .filter(
            (instance) =>
              componentMassG(getStudioCatalogComponent(instance.catalogComponentId)) == null,
          )
          .map((instance) => ({
            instanceId: instance.id,
            name:
              getStudioCatalogComponent(instance.catalogComponentId)?.name ??
              instance.catalogComponentId,
          }));
        return json({
          knownMassG: summary.knownMassG,
          knownMassKg: Math.round((summary.knownMassG / 1000) * 1000) / 1000,
          unknownMassCount: summary.unknownMassCount,
          unknownMassItems: unknownItems.slice(0, 30),
          complete: summary.unknownMassCount === 0,
          components: document.components.map((instance) => {
            const catalog = getStudioCatalogComponent(instance.catalogComponentId);
            return {
              instanceId: instance.id,
              name: catalog?.name ?? instance.catalogComponentId,
              massG: componentMassG(catalog),
            };
          }),
          note:
            summary.unknownMassCount > 0
              ? "Mass is incomplete: unknown component masses are never counted as zero."
              : "All placed components have catalog mass values.",
        });
      }
      case "calculate_total_cost": {
        const summary = summarizeStudioDesign(document);
        const budget = projectContext.budgetUsd ?? context.design.constraints.budgetUsd;
        const unknownItems = document.components
          .filter(
            (instance) =>
              componentCostUsd(getStudioCatalogComponent(instance.catalogComponentId)) == null,
          )
          .map((instance) => ({
            instanceId: instance.id,
            name:
              getStudioCatalogComponent(instance.catalogComponentId)?.name ??
              instance.catalogComponentId,
          }));
        const overBudget = budget != null && summary.knownCostUsd > budget;
        return json({
          knownCostUsd: summary.knownCostUsd,
          unknownCostCount: summary.unknownCostCount,
          unknownCostItems: unknownItems.slice(0, 30),
          budgetUsd: budget,
          remainingUsd: budget != null ? Math.round((budget - summary.knownCostUsd) * 100) / 100 : null,
          status:
            budget == null
              ? "no-budget"
              : overBudget
                ? "over-budget"
                : summary.unknownCostCount > 0
                  ? "within-known-budget-incomplete"
                  : "within-budget",
          components: document.components.map((instance) => {
            const catalog = getStudioCatalogComponent(instance.catalogComponentId);
            return {
              instanceId: instance.id,
              name: catalog?.name ?? instance.catalogComponentId,
              priceUsd: componentCostUsd(catalog),
            };
          }),
          note:
            summary.unknownCostCount > 0
              ? "Cost is incomplete: components without catalog pricing are not counted as free."
              : "All placed components have catalog price data.",
        });
      }
      case "check_component_compatibility": {
        const result = analysis();
        const findings = result.issues
          .filter((issue) => issue.status !== "pass")
          .slice(0, 25)
          .map((issue) => ({
            status: issue.status,
            category: issue.category,
            ruleId: issue.ruleId ?? null,
            title: issue.title,
            explanation: issue.explanation,
            suggestedAction: issue.suggestedAction,
            affectedInstanceIds: issue.affectedInstanceIds,
          }));
        return json({
          status: result.status,
          checkCounts: result.overview.checkCounts,
          connections: result.overview.connections,
          unconnectedInstanceIds: result.overview.connections.unconnectedComponents,
          findings,
          missingSpecifications: result.compatibilityReport.missingSpecifications
            .slice(0, 20)
            .map((missing) => ({
              componentName: missing.componentName,
              missing: missing.missing,
            })),
          note: "Findings are deterministic checks of the catalog data. Unknown specifications are not treated as compatible.",
        });
      }
      case "calculate_electrical_requirements": {
        const outcome = runStudioSimulation({
          type: "electrical",
          input: {
            projectId: projectContext.projectId,
            design: designInputFromContext(context),
          },
        });
        return json(compactSimulationOutcome(outcome));
      }
      case "calculate_mechanical_performance": {
        const outcome = runStudioSimulation({
          type: "mechanical",
          input: {
            projectId: projectContext.projectId,
            design: designInputFromContext(context),
          },
        });
        return json(compactSimulationOutcome(outcome));
      }
      case "run_design_simulation": {
        const type =
          typeof args.type === "string" &&
          (STUDIO_SIMULATION_TYPES as readonly string[]).includes(args.type)
            ? (args.type as (typeof STUDIO_SIMULATION_TYPES)[number])
            : null;
        if (!type) {
          return json({
            error: "Choose a simulation type: mechanical, electrical, or structural.",
          });
        }
        const outcome = runStudioSimulation({
          type,
          input: {
            projectId: projectContext.projectId,
            design: designInputFromContext(context),
          },
        });
        return json(compactSimulationOutcome(outcome));
      }
      case "inspect_design_constraints": {
        const summary = summarizeStudioDesign(document);
        const budget = projectContext.budgetUsd ?? context.design.constraints.budgetUsd;
        return json({
          project: {
            title: projectContext.title,
            objective: projectContext.objective,
            originalIdea: projectContext.originalIdea,
            desiredOutcome: projectContext.desiredOutcome,
            discipline: projectContext.discipline,
            experienceLevel: projectContext.experienceLevel,
          },
          design: {
            name: context.design.name,
            revision: context.design.revision,
            objectives: context.design.objectives,
          },
          constraints: {
            budgetUsd: budget,
            availableTools: context.design.constraints.availableTools,
            availableMaterials: context.design.constraints.availableMaterials,
            availableTimeHours: projectContext.availableTimeHours,
          },
          cost: {
            knownCostUsd: summary.knownCostUsd,
            unknownCostCount: summary.unknownCostCount,
            remainingBudgetUsd:
              budget != null ? Math.round((budget - summary.knownCostUsd) * 100) / 100 : null,
            withinBudget: budget != null ? summary.knownCostUsd <= budget : null,
          },
          unresolvedRequirements: context.assembly.unresolvedRequirements,
          missingSpecifications: context.engineering.missingSpecifications,
          savedSimulations: context.engineering.simulationRuns.map((run) => ({
            simulationType: run.simulationType,
            designRevision: run.designRevision,
            outdated: run.outdated,
            status: run.status,
          })),
          note: "Budget comparisons are incomplete when components lack catalog prices.",
        });
      }
      case "generate_design_proposal":
      case "propose_design_modification": {
        const parsed = studioProposalDraftSchema.safeParse(args);
        if (!parsed.success) {
          return json({
            valid: false,
            errors: parsed.error.issues
              .slice(0, 8)
              .map((issue) => `${issue.path.join(".") || "(root)"}: ${issue.message}`),
          });
        }
        const expectedMode = name === "generate_design_proposal" ? "replace" : "modify";
        if (parsed.data.mode !== expectedMode) {
          return json({
            valid: false,
            errors: [
              `Use mode "${expectedMode}" for ${name}. Use the other proposal tool for the other mode.`,
            ],
          });
        }
        try {
          const draft = {
            ...parsed.data,
            mode: expectedMode,
          } as StudioAiProposalDraft;
          const proposal = normalizeStudioProposal(draft, { context, now });
          const typedProposal = proposal;
          const preview = buildProposalPreview(typedProposal, document, { now });
          const previewAnalysis = analyzeStudioDesign(preview.document, { now });
          const previewSummary = summarizeStudioDesign(preview.document);
          return json({
            valid: true,
            preview: {
              title: typedProposal.title,
              mode: typedProposal.mode,
              componentCount: previewSummary.componentCount,
              knownMassG: previewSummary.knownMassG,
              unknownMassCount: previewSummary.unknownMassCount,
              knownCostUsd: previewSummary.knownCostUsd,
              unknownCostCount: previewSummary.unknownCostCount,
              dimensionsCm: previewSummary.boundingBoxCm,
              connectionsResolved: preview.document.connections.length,
              appliedOperationIds: preview.appliedOperationIds,
              skippedOperationIds: preview.skippedOperationIds,
              warnings: [...typedProposal.warnings, ...preview.warnings].slice(0, 15),
              compatibility: {
                status: previewAnalysis.status,
                checkCounts: previewAnalysis.overview.checkCounts,
                issues: previewAnalysis.issues
                  .filter((issue) => issue.status !== "pass")
                  .slice(0, 10)
                  .map((issue) => ({
                    status: issue.status,
                    title: issue.title,
                    affectedInstanceIds: issue.affectedInstanceIds,
                  })),
              },
            },
            note: "The design was NOT changed. Return the proposal in the final response for the student to review.",
          });
        } catch (error) {
          if (error instanceof StudioProposalError) {
            return json({ valid: false, errors: error.issues.slice(0, 10) });
          }
          return json({
            valid: false,
            errors: ["The proposal could not be validated against the current design."],
          });
        }
      }
      default:
        return json({ error: `Unknown tool: ${name}` });
    }
  }

  return {
    definitions,
    execute: async ({ name, arguments: args }) => executeTool(name, isRecord(args) ? args : {}),
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}
