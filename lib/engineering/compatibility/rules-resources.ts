import type {
  RelevantSpecValue,
  SupportingComponentStatus,
} from "@/types/compatibility";
import {
  componentEvidence,
  finalizeResult,
  specRef,
} from "./context";
import type { EngineState } from "./state";
import { normalizeResourceName } from "@/lib/engineering/components/matching";

function normalizedTokens(value: string): string[] {
  return normalizeResourceName(value).split(" ").filter(Boolean);
}

function looseMatch(required: string, available: string): boolean {
  const req = normalizeResourceName(required);
  const avail = normalizeResourceName(available);
  if (!req || !avail) return false;
  if (req === avail) return true;
  if (` ${req} `.includes(` ${avail} `) || ` ${avail} `.includes(` ${req} `)) return true;
  const reqTokens = new Set(normalizedTokens(required));
  const availTokens = normalizedTokens(available);
  if (availTokens.length >= 2 && availTokens.every((token) => reqTokens.has(token))) return true;
  return false;
}

function hasPowerProvision(state: EngineState): boolean {
  return state.providers.some(
    (provider) => provider.kind === "source" || provider.kind === "regulator" || provider.kind === "regulated-output",
  );
}

function supportingPresence(
  item: string,
  state: EngineState,
): { inProject: boolean; inMaterials: boolean } {
  const req = normalizeResourceName(item);
  let inProject = false;
  for (const component of state.resolved) {
    const candidates = [
      component.project.name,
      component.catalog?.name ?? "",
      ...(component.catalog?.aliases ?? []),
    ];
    if (candidates.some((candidate) => candidate && looseMatch(item, candidate))) {
      inProject = true;
      break;
    }
  }
  if (!inProject && (req.includes("power source") || req.includes("power supply"))) {
    // A supporting item that asks for a power source is satisfied by any
    // selected power source, regulator, or onboard regulated output.
    inProject = hasPowerProvision(state);
  }
  if (!inProject && req.includes("microcontroller") && state.resolved.some((component) => component.role === "controller")) {
    inProject = true;
  }
  const available = [...(state.input.availableMaterials ?? []), ...(state.input.availableTools ?? [])];
  const inMaterials = available.some((entry) => looseMatch(item, entry));
  return { inProject, inMaterials };
}

function softwareMatches(required: string, available: string[]): boolean {
  return available.some((entry) => {
    const req = normalizeResourceName(required);
    const avail = normalizeResourceName(entry);
    if (!req || !avail) return false;
    if (req === avail) return true;
    if (` ${req} `.includes(` ${avail} `) || ` ${avail} `.includes(` ${req} `)) return true;
    const reqTokens = new Set(req.split(" ").filter(Boolean));
    const availTokens = avail.split(" ").filter(Boolean);
    return availTokens.length >= 1 && availTokens.every((token) => reqTokens.has(token));
  });
}

export function evaluateResourceRules(state: EngineState): {
  supportingComponents: SupportingComponentStatus[];
} {
  const supportingMap = new Map<
    string,
    {
      name: string;
      neededBy: Set<string>;
      presentInProject: boolean;
      presentInAvailableMaterials: boolean;
    }
  >();

  for (const component of state.resolved) {
    const catalog = component.catalog;

    if (!catalog) {
      state.addResult(
        finalizeResult({
          id: `catalog-data-${component.project.id}`,
          dimension: "resources",
          ruleId: "resources.catalog-data",
          title: `Catalog data for ${component.project.name}`,
          rawStatus: "unknown",
          summary: `${component.project.name} is not linked to a structured catalog component.`,
          explanation:
            "FORGE cannot check the electrical, power, mechanical, or communication compatibility of this part without structured specifications. Missing data is reported as unknown, not compatible.",
          nextSteps: [
            "Find a matching component in the Component Explorer and select it for this project component.",
            "If the catalog has no matching part, verify its datasheet manually before building.",
          ],
          components: [component],
          relevantSpecs: [],
          evidenceStatus: "unknown",
        }),
      );
      continue;
    }

    const legacySpecs = catalog.specs;
    const hasAnySpecs =
      Boolean(legacySpecs.electrical) ||
      Boolean(legacySpecs.power) ||
      Boolean(legacySpecs.mechanical) ||
      Boolean(legacySpecs.communication) ||
      Boolean(legacySpecs.environmental) ||
      Boolean(legacySpecs.compute);
    if (catalog.verificationStatus === "unverified" && !hasAnySpecs) {
      state.addResult(
        finalizeResult({
          id: `catalog-data-${component.project.id}`,
          dimension: "resources",
          ruleId: "resources.catalog-data",
          title: `Catalog data for ${component.project.name}`,
          rawStatus: "unknown",
          summary: `${component.project.name} is linked to an unverified generic catalog record with no specifications.`,
          explanation:
            "Generic records identify a part category but carry no verified voltage, current, pin, or dimension data. FORGE cannot confirm compatibility from them. Unknown is not treated as compatible.",
          nextSteps: [
            "Identify the exact part number and datasheet, then check its specifications manually.",
            "Replace the generic part with a verified catalog component when one is available.",
          ],
          components: [component],
          relevantSpecs: [],
          evidenceStatus: "unverified",
        }),
      );
    }

    /* ----------------------------- Software ------------------------------- */
    const requiredSoftware = catalog.resourceRequirements.software ?? [];
    if (requiredSoftware.length > 0) {
      const available = state.input.availableSoftware ?? [];
      const missing = requiredSoftware.filter((item) => !softwareMatches(item, available));
      const ok = missing.length === 0;
      state.addResult(
        finalizeResult({
          id: `resources-software-${component.project.id}`,
          dimension: "resources",
          ruleId: "resources.software",
          title: `Software for ${component.project.name}`,
          rawStatus: ok ? "compatible" : "compatible-with-conditions",
          summary: ok
            ? `Required software for ${component.project.name} is available: ${requiredSoftware.join(", ")}.`
            : `${component.project.name} uses ${missing.join(", ")}, which is not in your available software list.`,
          explanation: ok
            ? "The programming environment named in the catalog is listed in your available software."
            : "Software is a student resource requirement, not a hardware conflict. You can still use this component if you install the software or use a school computer that has it.",
          nextSteps: ok
            ? ["Confirm the board package or toolchain version supports your board."]
            : [
                `Install or get access to: ${missing.join(", ")}.`,
                "Check for a free or school-licensed option before buying anything.",
              ],
          components: [component],
          relevantSpecs: [
            specRef(
              component.project.name,
              "Required software",
              requiredSoftware.join(", "),
              componentEvidence(component),
            ),
          ],
          evidenceStatus: componentEvidence(component),
        }),
      );
    }

    /* ------------------------- Supporting hardware ------------------------ */
    const requiredSupport = catalog.requiredSupportingComponents ?? [];
    if (requiredSupport.length > 0) {
      const missing: string[] = [];
      const present: string[] = [];
      const specs: RelevantSpecValue[] = [];

      for (const item of requiredSupport) {
        const presence = supportingPresence(item, state);
        const isPresent = presence.inProject || presence.inMaterials;
        if (isPresent) present.push(item);
        else missing.push(item);

        const key = normalizeResourceName(item) || item.toLowerCase();
        const aggregate = supportingMap.get(key) ?? {
          name: item,
          neededBy: new Set<string>(),
          presentInProject: false,
          presentInAvailableMaterials: false,
        };
        aggregate.neededBy.add(component.project.name);
        aggregate.presentInProject = aggregate.presentInProject || presence.inProject;
        aggregate.presentInAvailableMaterials =
          aggregate.presentInAvailableMaterials || presence.inMaterials;
        supportingMap.set(key, aggregate);

        specs.push(
          specRef(
            component.project.name,
            "Required supporting component",
            isPresent ? item : `${item} (not found)`,
            componentEvidence(component),
          ),
        );
      }

      const ok = missing.length === 0;
      state.addResult(
        finalizeResult({
          id: `resources-support-${component.project.id}`,
          dimension: "resources",
          ruleId: "resources.supporting-hardware",
          title: `Supporting components for ${component.project.name}`,
          rawStatus: ok ? "compatible" : "compatible-with-conditions",
          summary: ok
            ? `Supporting parts for ${component.project.name} are present in the project or your materials.`
            : `${component.project.name} needs supporting parts not yet found in the project or your available materials: ${missing.join(", ")}.`,
          explanation: ok
            ? "All listed supporting parts were matched by name against the project components and your available materials/tools. Quantities and condition are not checked."
            : "Supporting parts are needed to wire, mount, or use this component reliably. They are conditions for this component to work, so the result is compatible with conditions rather than fully compatible.",
          nextSteps: ok
            ? ["Check you have enough quantity and that the parts are in good condition."]
            : [
                `Add or confirm these supporting parts: ${missing.join(", ")}.`,
                "Then re-run the compatibility check.",
              ],
          components: [component],
          relevantSpecs: specs,
          evidenceStatus: componentEvidence(component),
        }),
      );
    }
  }

  const supportingComponents: SupportingComponentStatus[] = Array.from(supportingMap.values()).map(
    (entry) => {
      const present = entry.presentInProject || entry.presentInAvailableMaterials;
      return {
        name: entry.name,
        neededBy: Array.from(entry.neededBy),
        presentInProject: entry.presentInProject,
        presentInAvailableMaterials: entry.presentInAvailableMaterials,
        note: present
          ? entry.presentInProject
            ? "Found in the project components (name match)."
            : "Found in your available materials or tools (name match)."
          : "Not found in project components or available materials/tools.",
      };
    },
  );

  return { supportingComponents };
}
