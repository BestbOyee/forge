import type { CatalogComponent, ComponentRole } from "@/types/catalog";
import type {
  CompatibilityResult,
  CompatibilityStatus,
  ComponentAlternative,
  ComponentAlternativeKind,
  ComponentAlternativeOperation,
  ProjectCompatibilityReport,
} from "@/types/compatibility";
import type { ProjectComponent } from "@/types/engineering";
import { CATALOG_COMPONENTS } from "@/lib/catalog/data";
import { getCategoryLabel, getComponentRole } from "@/lib/catalog/categories";
import { formatUsd } from "@/lib/utils/format";
import { evaluateCompatibilityCore, type CompatibilityInput } from "./evaluate";
import { resolveComponents, type ResolvedComponent } from "./context";
import { applyAlternativeOperations, simulationIdForCatalog } from "./operations";

const STATUS_LABEL: Record<CompatibilityStatus, string> = {
  compatible: "compatible",
  "compatible-with-conditions": "compatible with conditions",
  incompatible: "incompatible",
  unknown: "unknown",
};
const STATUS_RANK: Record<CompatibilityStatus, number> = {
  incompatible: 0,
  "compatible-with-conditions": 1,
  unknown: 2,
  compatible: 3,
};

function catalogMapOf(catalog: CatalogComponent[]): Map<string, CatalogComponent> {
  return new Map(catalog.map((component) => [component.id, component]));
}

function replacementCandidates(
  current: ResolvedComponent,
  catalog: CatalogComponent[],
): CatalogComponent[] {
  if (!current.catalog) return [];
  const role: ComponentRole = current.role;
  if (role === "other" || role === "passive") return [];
  return catalog
    .filter(
      (candidate) =>
        candidate.id !== current.catalog?.id &&
        getComponentRole(candidate.category) === role &&
        (candidate.verificationStatus === "verified" ||
          candidate.verificationStatus === "partially-verified"),
    )
    .sort((a, b) => {
      const rank = (c: CatalogComponent) => (c.verificationStatus === "verified" ? 0 : 1);
      return rank(a) - rank(b) || a.name.localeCompare(b.name);
    });
}

function computeCostImplication(
  baseComponents: ProjectComponent[],
  operations: ComponentAlternativeOperation[],
  catalogMap: Map<string, CatalogComponent>,
  budget: number | null | undefined,
): { text: string; deltaUsd: number | null } {
  let addedCost = 0;
  let addedKnown = true;
  let removedCost = 0;
  let removedKnown = true;
  let hasReplacement = false;
  let hasAddition = false;

  for (const operation of operations) {
    if (operation.type === "add-component") {
      hasAddition = true;
      const catalog = catalogMap.get(operation.catalogComponentId);
      const price = catalog?.estimatedCostUsd ?? null;
      if (price == null) addedKnown = false;
      else addedCost += price;
    } else if (operation.type === "replace-component") {
      hasReplacement = true;
      const existing = baseComponents.find((component) => component.id === operation.componentId);
      const oldCatalog = existing?.catalogComponentId
        ? catalogMap.get(existing.catalogComponentId)
        : undefined;
      const quantity = Math.max(1, existing?.quantity ?? 1);
      const oldPrice = oldCatalog?.estimatedCostUsd ?? null;
      if (oldPrice == null) removedKnown = false;
      else removedCost += oldPrice * quantity;
      const newCatalog = catalogMap.get(operation.catalogComponentId);
      const newPrice = newCatalog?.estimatedCostUsd ?? null;
      if (newPrice == null) addedKnown = false;
      else addedCost += newPrice * quantity;
    }
  }

  if (!hasReplacement && !hasAddition) {
    return { text: "No component change, so no cost impact.", deltaUsd: 0 };
  }
  if (addedKnown && (!hasReplacement || removedKnown)) {
    const delta = addedCost - removedCost;
    const budgetNote =
      budget != null ? ` Your stated budget is ${formatUsd(budget)}; other project costs are not included.` : "";
    if (hasReplacement) {
      const deltaText =
        delta === 0
          ? "$0"
          : delta > 0
            ? `+${formatUsd(delta)}`
            : `-${formatUsd(Math.abs(delta))}`;
      return {
        text: `Catalog price change: ${deltaText} (catalog list prices, not a quote).${budgetNote}`,
        deltaUsd: delta,
      };
    }
    return {
      text: `Catalog price: ${formatUsd(addedCost)} (catalog list price, not a quote).${budgetNote}`,
      deltaUsd: addedCost,
    };
  }
  return {
    text:
      "Cost impact unknown: the catalog has no verified price for at least one changed part. No price was estimated for it.",
    deltaUsd: null,
  };
}

function buildTradeoffs(
  current: ResolvedComponent,
  candidate: CatalogComponent,
  budget: number | null | undefined,
): string[] {
  const out: string[] = [];
  if (current.catalog && candidate.category !== current.catalog.category) {
    out.push(
      `Changes the part category from ${getCategoryLabel(current.catalog.category)} to ${getCategoryLabel(candidate.category)}; confirm it still provides the function your project needs.`,
    );
  }
  if (candidate.verificationStatus === "partially-verified") {
    out.push(
      `${candidate.name} is only partially verified in the catalog; check its missing details in the datasheet before buying.`,
    );
  }
  const role = getComponentRole(candidate.category);
  if (role === "controller") {
    const software = candidate.resourceRequirements.software ?? [];
    if (software.length > 0) {
      out.push(`Uses ${software.join(" or ")}; expect a different programming setup and learning curve.`);
    }
  }
  if (role === "motor") {
    out.push(
      `Different motor performance: no-load speed ${formatSpec(candidate.specs.mechanical?.noLoadSpeedRpm)} and stall torque ${formatSpec(candidate.specs.mechanical?.stallTorqueKgCm)}. Check your robot's speed and torque needs.`,
    );
  }
  if (role === "power-source" && candidate.category === "power-supply" && budget != null) {
    out.push("A wall supply needs a mains outlet; check that this is acceptable for where the project will run.");
  }
  if (candidate.requiredSupportingComponents.length > 0) {
    out.push(
      `Needs supporting parts: ${candidate.requiredSupportingComponents.slice(0, 3).join(", ")}.`,
    );
  }
  if (candidate.estimatedCostUsd == null) {
    out.push("The catalog has no verified price for this part.");
  } else if (budget != null) {
    out.push(`Catalog list price is ${formatUsd(candidate.estimatedCostUsd)}; compare it with your ${formatUsd(budget)} budget.`);
  }
  return Array.from(new Set(out)).slice(0, 6);
}

function formatSpec(spec: { value?: number; min?: number; max?: number; unit: string } | undefined): string {
  if (!spec) return "unavailable";
  const unit = spec.unit === ":1" ? ":1" : ` ${spec.unit}`;
  if (spec.min != null && spec.max != null) return `${spec.min}–${spec.max}${unit}`;
  if (spec.value != null) return `${spec.value}${unit}`;
  if (spec.min != null) return `≥ ${spec.min}${unit}`;
  if (spec.max != null) return `≤ ${spec.max}${unit}`;
  return "unavailable";
}

function infoHintFor(issue: CompatibilityResult): string {
  switch (issue.ruleId) {
    case "electrical.supply-voltage":
    case "electrical.regulator-input":
    case "electrical.charger-input":
    case "electrical.driver-motor-supply":
      return "A verified catalog power source or regulator whose output matches the required voltage and current (no supported match is in the catalog yet).";
    case "electrical.motor-supply":
      return "A verified power source or regulator near the motor's rated voltage, or a motor rated for an available supply.";
    case "communication.protocol-logic":
      return "A verified catalog controller, peripheral, or level shifter that matches the required protocol and logic levels.";
    case "communication.pin-resources":
      return "A controller with enough pins, or a verified port expander or other alternative.";
    case "electrical.motor-driver":
    case "electrical.motor-driver-channels":
      return "A motor driver whose channel count and per-channel current ratings match the motors, or a motor with lower current draw, with verified specifications.";
    case "power.supply-capacity":
      return "A supply with a verified continuous and peak current rating that covers every load, or measured current draw for each load.";
    case "communication.i2c-address":
      return "An I2C address that can be changed, or a device with a different fixed address.";
    case "mechanical.shaft-fit":
    case "mechanical.shaft-bearing-fit":
    case "mechanical.shaft-hub-fit":
      return "Verified shaft, hub, or bearing dimensions in the catalog that match each other.";
    case "resources.catalog-data":
      return "Structured catalog specifications for this component, or select a matching verified catalog part.";
    default:
      return "Verified specifications for the components in this issue, or a supported catalog alternative.";
  }
}

function buildInformationNeeded(
  issue: CompatibilityResult,
  missingSpecs: ProjectCompatibilityReport["missingSpecifications"],
): string[] {
  const items: string[] = [];
  for (const missing of missingSpecs) {
    if (!issue.components.some((component) => component.id === missing.componentId)) continue;
    if (missing.missing.length > 0) {
      items.push(`Specifications needed for ${missing.componentName}: ${missing.missing.join(", ")}.`);
    }
  }
  items.push(infoHintFor(issue));
  return Array.from(new Set(items)).slice(0, 4);
}

function findIssueResolution(
  baseIssue: CompatibilityResult,
  baseReport: ProjectCompatibilityReport,
  simReport: ProjectCompatibilityReport,
): { resolved: boolean; simIssue: CompatibilityResult | null } {
  const simIssue = simReport.results.find((result) => result.id === baseIssue.id) ?? null;
  const baseIncompatible = new Set(
    baseReport.results
      .filter((result) => result.status === "incompatible")
      .map((result) => result.id),
  );
  const hasNewIncompatible = simReport.results.some(
    (result) => result.status === "incompatible" && !baseIncompatible.has(result.id),
  );
  if (hasNewIncompatible) return { resolved: false, simIssue };
  if (simIssue) {
    const ok =
      simIssue.status === "compatible" || simIssue.status === "compatible-with-conditions";
    return { resolved: ok, simIssue };
  }
  // Result disappeared (for example loads moved to a new supply). Accept only
  // when no incompatibility remains in the simulated design.
  return {
    resolved: simReport.summary.incompatible === 0,
    simIssue: null,
  };
}

function simulatedConcerns(
  simReport: ProjectCompatibilityReport,
  baseIssueId: string,
): string[] {
  return simReport.results
    .filter((result) => result.status !== "compatible" && result.id !== baseIssueId)
    .sort(
      (a, b) =>
        STATUS_RANK[a.status] - STATUS_RANK[b.status] || a.id.localeCompare(b.id),
    )
    .slice(0, 3)
    .map((result) => `${result.title}: ${STATUS_LABEL[result.status]}.`);
}

export function generateComponentAlternatives(
  input: CompatibilityInput,
  baseReport: ProjectCompatibilityReport,
): ComponentAlternative[] {
  const catalog = input.catalog ?? CATALOG_COMPONENTS;
  const catalogMap = catalogMapOf(catalog);
  const simInput: CompatibilityInput = { ...input, catalog };
  const resolved = resolveComponents(input.components, catalogMap, input.subsystems ?? []);
  const resolvedById = new Map(resolved.map((component) => [component.project.id, component]));

  const issues = [...baseReport.results]
    .filter((result) => result.status === "incompatible" || result.status === "unknown")
    .sort(
      (a, b) =>
        (a.status === "incompatible" ? 0 : 1) - (b.status === "incompatible" ? 0 : 1) ||
        a.id.localeCompare(b.id),
    );

  const alternatives: ComponentAlternative[] = [];
  let actionableTotal = 0;
  let infoTotal = 0;
  const MAX_ACTIONABLE = 12;
  const MAX_REPLACEMENTS_PER_ISSUE = 2;
  const MAX_ADDITIONS_PER_ISSUE = 2;
  const MAX_INFO = 8;

  for (const issue of issues) {
    const issueActionables: ComponentAlternative[] = [];
    let replacementsForIssue = 0;
    let additionsForIssue = 0;
    const issueComponents = issue.components
      .map((ref) => resolvedById.get(ref.id))
      .filter((component): component is ResolvedComponent => Boolean(component));

    if (issue.status === "incompatible" && actionableTotal < MAX_ACTIONABLE) {
      /* ------------------- Option A: replace a component ------------------ */
      for (const current of issueComponents) {
        if (replacementsForIssue >= MAX_REPLACEMENTS_PER_ISSUE) break;
        const candidates = replacementCandidates(current, catalog).slice(0, 6);
        let addedForComponent = 0;
        for (const candidate of candidates) {
          if (replacementsForIssue >= MAX_REPLACEMENTS_PER_ISSUE) break;
          if (addedForComponent >= 1) break;
          const operations: ComponentAlternativeOperation[] = [
            {
              type: "replace-component",
              componentId: current.project.id,
              catalogComponentId: candidate.id,
            },
          ];
          const simComponents = applyAlternativeOperations(
            simInput.components,
            operations,
            catalogMap,
            simulationIdForCatalog,
          );
          const simReport = evaluateCompatibilityCore({ ...simInput, components: simComponents });
          const { resolved: ok, simIssue } = findIssueResolution(issue, baseReport, simReport);
          if (!ok) continue;

          const cost = computeCostImplication(simInput.components, operations, catalogMap, simInput.budget);
          const newConcerns = simulatedConcerns(simReport, issue.id);
          const simStatus = simIssue?.status ?? null;
          const alternative: ComponentAlternative = {
            id: `alt-${issue.id}-replace-${candidate.id}`,
            issueResultId: issue.id,
            kind: "replace-component",
            title: `Replace ${current.project.name} with ${candidate.name}`,
            summary: `Replacing ${current.project.name} with ${candidate.name} changes "${issue.title}" to ${simStatus ? STATUS_LABEL[simStatus] : "resolved"} in simulation.`,
            changes: [
              `Replace ${current.project.name} with ${candidate.name}${candidate.manufacturer ? ` (${candidate.manufacturer}${candidate.model ? ` ${candidate.model}` : ""})` : ""}.`,
            ],
            remainsUnchanged: [
              "All other project components and subsystem assignments.",
              "Project constraints, subsystem structure, and build stages.",
            ],
            addedComponents: [],
            costImplication: cost.text,
            costDeltaUsd: cost.deltaUsd,
            newConcerns,
            tradeoffs: buildTradeoffs(current, candidate, simInput.budget),
            informationNeeded: [],
            actionable: true,
            operations,
            simulatedSummary: simReport.summary,
            simulatedIssueStatus: simStatus,
          };
          issueActionables.push(alternative);
          addedForComponent += 1;
          replacementsForIssue += 1;
        }
      }

      /* ---------- Option B/C: add a power component or extra driver ------- */
      if (additionsForIssue < MAX_ADDITIONS_PER_ISSUE) {
        const existingCatalogIds = new Set(
          resolved.map((component) => component.catalog?.id).filter(Boolean) as string[],
        );
        const additionCandidates: Array<{ candidate: CatalogComponent; kind: ComponentAlternativeKind; allowDuplicate: boolean }> = [];

        if (issue.dimension === "electrical" || issue.dimension === "power") {
          for (const candidate of catalog) {
            const role = getComponentRole(candidate.category);
            const verifiedEnough =
              candidate.verificationStatus === "verified" ||
              candidate.verificationStatus === "partially-verified";
            if (!verifiedEnough) continue;
            if (role === "regulator" || (role === "power-source" && candidate.category === "power-supply")) {
              if (!existingCatalogIds.has(candidate.id)) {
                additionCandidates.push({
                  candidate,
                  kind: "modify-power-system",
                  allowDuplicate: false,
                });
              }
            }
          }
        }
        if (
          issue.ruleId === "electrical.motor-driver-channels" ||
          issue.ruleId === "electrical.motor-driver"
        ) {
          for (const candidate of catalog) {
            if (
              getComponentRole(candidate.category) === "motor-driver" &&
              (candidate.verificationStatus === "verified" ||
                candidate.verificationStatus === "partially-verified")
            ) {
              additionCandidates.push({
                candidate,
                kind: "change-design",
                allowDuplicate: true,
              });
            }
          }
        }

        const seenAddKeys = new Set<string>();
        for (const entry of additionCandidates) {
          if (additionsForIssue >= MAX_ADDITIONS_PER_ISSUE) break;
          const addKey = `${entry.kind}:${entry.candidate.id}`;
          if (seenAddKeys.has(addKey)) continue;
          seenAddKeys.add(addKey);
          if (!entry.allowDuplicate && existingCatalogIds.has(entry.candidate.id)) continue;

          const powerSubsystem =
            issueComponents.find(
              (component) =>
                component.role === "power-source" ||
                component.role === "regulator" ||
                component.role === "charger",
            )?.subsystemId ?? null;
          const targetSubsystem =
            (entry.kind === "modify-power-system" ? powerSubsystem : null) ??
            issueComponents.find((component) => component.subsystemId)?.subsystemId ??
            issueComponents[0]?.subsystemId ??
            null;
          const operations: ComponentAlternativeOperation[] = [
            {
              type: "add-component",
              catalogComponentId: entry.candidate.id,
              subsystemId: targetSubsystem,
              purpose: `Added to resolve: ${issue.title}`.slice(0, 300),
            },
          ];
          const simComponents = applyAlternativeOperations(
            simInput.components,
            operations,
            catalogMap,
            simulationIdForCatalog,
          );
          const simReport = evaluateCompatibilityCore({ ...simInput, components: simComponents });
          const { resolved: ok, simIssue } = findIssueResolution(issue, baseReport, simReport);
          if (!ok) continue;

          const cost = computeCostImplication(simInput.components, operations, catalogMap, simInput.budget);
          const newConcerns = simulatedConcerns(simReport, issue.id);
          const simStatus = simIssue?.status ?? null;
          const tradeoffs: string[] = [];
          if (entry.kind === "modify-power-system") {
            if (entry.candidate.category === "power-supply") {
              tradeoffs.push("Adds a mains-powered supply: needs an outlet and changes portability.");
            } else {
              tradeoffs.push(
                `Adds a voltage conversion stage; needs supporting parts: ${entry.candidate.requiredSupportingComponents.slice(0, 3).join(", ") || "none listed"}.`,
              );
              tradeoffs.push("Adds wiring, mounting, and thermal considerations; verify the regulator's current rating and heat.");
            }
          } else {
            tradeoffs.push("Adds another board to wire, power, and control; assign the extra channels to the motors.");
          }
          if (entry.candidate.verificationStatus === "partially-verified") {
            tradeoffs.push(`${entry.candidate.name} is only partially verified in the catalog; check its missing details in the datasheet.`);
          }
          if (entry.candidate.estimatedCostUsd == null) {
            tradeoffs.push("The catalog has no verified price for this part.");
          }
          issueActionables.push({
            id: `alt-${issue.id}-${entry.kind}-${entry.candidate.id}`,
            issueResultId: issue.id,
            kind: entry.kind,
            title:
              entry.kind === "modify-power-system"
                ? `Modify power system: add ${entry.candidate.name}`
                : `Change design: add another ${entry.candidate.name}`,
            summary: `Adding ${entry.candidate.name} changes "${issue.title}" to ${simStatus ? STATUS_LABEL[simStatus] : "resolved"} in simulation.`,
            changes: [`Add ${entry.candidate.name} to the project components.`],
            remainsUnchanged: [
              "Existing components stay selected with the same subsystem assignments.",
              "Project constraints, subsystem structure, and build stages.",
            ],
            addedComponents: [entry.candidate.name],
            costImplication: cost.text,
            costDeltaUsd: cost.deltaUsd,
            newConcerns,
            tradeoffs: Array.from(new Set(tradeoffs)).slice(0, 5),
            informationNeeded: [],
            actionable: true,
            operations,
            simulatedSummary: simReport.summary,
            simulatedIssueStatus: simStatus,
          });
          additionsForIssue += 1;
        }
      }
    }

    for (const alternative of issueActionables) {
      alternatives.push(alternative);
      actionableTotal += 1;
    }

    if (issueActionables.length === 0 && infoTotal < MAX_INFO) {
      const info = buildInformationNeeded(issue, baseReport.missingSpecifications);
      alternatives.push({
        id: `alt-${issue.id}-information-needed`,
        issueResultId: issue.id,
        kind: "information-needed",
        title: `More information needed: ${issue.title}`,
        summary:
          issue.status === "unknown"
            ? "FORGE cannot recommend a specific change because the issue is due to missing or unverified data. No part or specification is invented."
            : "No supported catalog change resolves this issue with enough data. FORGE does not recommend an unsupported part; collect the information below instead.",
        changes: [],
        remainsUnchanged: ["Your current selection stays unchanged until you explicitly apply a change."],
        addedComponents: [],
        costImplication: "No change, so no cost impact.",
        costDeltaUsd: 0,
        newConcerns: [],
        tradeoffs: [],
        informationNeeded: info,
        actionable: false,
        operations: [],
        simulatedSummary: null,
        simulatedIssueStatus: null,
      });
      infoTotal += 1;
    }
  }

  return alternatives;
}
