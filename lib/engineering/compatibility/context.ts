import type {
  CatalogComponent,
  CatalogVerificationStatus,
  ComponentRole,
  SpecNumber,
} from "@/types/catalog";
import type {
  CompatibilityComponentRef,
  CompatibilityDimension,
  CompatibilityResult,
  CompatibilityStatus,
  RelevantSpecValue,
} from "@/types/compatibility";
import type { ProjectComponent, ProjectSubsystem } from "@/types/engineering";
import { formatSpecNumber, specBounds } from "@/lib/catalog/format";
import { getComponentRole } from "@/lib/catalog/categories";

export interface ResolvedComponent {
  project: ProjectComponent;
  catalog: CatalogComponent | null;
  role: ComponentRole;
  subsystemId: string | null;
  quantity: number;
}

export function resolveSubsystemMap(
  components: ReadonlyArray<ProjectComponent>,
  subsystems: ReadonlyArray<ProjectSubsystem>,
): Map<string, string | null> {
  const subsystemIds = new Set(subsystems.map((subsystem) => subsystem.id));
  const map = new Map<string, string | null>();
  for (const component of components) {
    let resolved: string | null = null;
    if (component.subsystemId && subsystemIds.has(component.subsystemId)) {
      resolved = component.subsystemId;
    } else {
      const matching = subsystems.find((subsystem) =>
        (subsystem.componentIds ?? []).includes(component.id),
      );
      resolved = matching?.id ?? null;
    }
    map.set(component.id, resolved);
  }
  return map;
}

export function resolveComponents(
  components: ReadonlyArray<ProjectComponent>,
  catalogMap: ReadonlyMap<string, CatalogComponent>,
  subsystems: ReadonlyArray<ProjectSubsystem>,
): ResolvedComponent[] {
  const subsystemMap = resolveSubsystemMap(components, subsystems);
  return components.map((project) => {
    const catalog = project.catalogComponentId
      ? (catalogMap.get(project.catalogComponentId) ?? null)
      : null;
    const role: ComponentRole = catalog
      ? getComponentRole(catalog.category)
      : project.category === "sensors"
        ? "sensor"
        : "other";
    return {
      project,
      catalog,
      role,
      subsystemId: subsystemMap.get(project.id) ?? null,
      quantity: Number.isFinite(project.quantity) && project.quantity >= 1 ? Math.round(project.quantity) : 1,
    };
  });
}

export function componentRef(component: ResolvedComponent): CompatibilityComponentRef {
  return {
    id: component.project.id,
    name: component.project.name,
    catalogComponentId: component.catalog?.id ?? null,
  };
}

export function specRef(
  componentName: string,
  label: string,
  value: string,
  verification: CatalogVerificationStatus | "unknown" = "unknown",
): RelevantSpecValue {
  return { componentName, label, value, verification };
}

export function missingSpecRef(componentName: string, label: string): RelevantSpecValue {
  return { componentName, label, value: "Not specified", verification: "unknown" };
}

/** Convert a current spec to milliamps. Returns null when unknown. */
export function toMilliamps(spec: SpecNumber | undefined | null): number | null {
  if (!spec) return null;
  const { min, max, nominal } = specBounds(spec);
  const value = spec.value ?? (min != null && max != null ? (min + max) / 2 : (nominal ?? min ?? max));
  if (value == null) return null;
  if (spec.unit === "A") return value * 1000;
  if (spec.unit === "µA") return value / 1000;
  if (spec.unit === "mA") return value;
  return null;
}

export function currentSpecBoundsMa(spec: SpecNumber | undefined | null): {
  min: number | null;
  max: number | null;
} {
  if (!spec) return { min: null, max: null };
  const factor = spec.unit === "A" ? 1000 : spec.unit === "µA" ? 0.001 : 1;
  if (spec.unit !== "A" && spec.unit !== "mA" && spec.unit !== "µA") {
    return { min: null, max: null };
  }
  const min = spec.min ?? spec.value ?? null;
  const max = spec.max ?? spec.value ?? null;
  return {
    min: min != null ? min * factor : null,
    max: max != null ? max * factor : null,
  };
}

export type VerificationOrUnknown = CatalogVerificationStatus | "unknown";

const VERIFICATION_BADNESS: Record<VerificationOrUnknown, number> = {
  verified: 0,
  "partially-verified": 1,
  estimated: 2,
  unverified: 3,
  unknown: 4,
};

export const VERIFICATION_QUALITY_LABELS: Record<VerificationOrUnknown, string> = {
  verified: "verified",
  "partially-verified": "partially verified",
  estimated: "estimated",
  unverified: "unverified",
  unknown: "unknown",
};

export function worstEvidence(statuses: ReadonlyArray<VerificationOrUnknown>): VerificationOrUnknown {
  let worst: VerificationOrUnknown = "verified";
  for (const status of statuses) {
    if (VERIFICATION_BADNESS[status] > VERIFICATION_BADNESS[worst]) worst = status;
  }
  return worst;
}

export function componentEvidence(component: ResolvedComponent): VerificationOrUnknown {
  if (!component.catalog) return "unknown";
  return component.catalog.verificationStatus;
}

export interface FinalizeResultInput {
  id: string;
  dimension: CompatibilityDimension;
  ruleId: string;
  title: string;
  rawStatus: CompatibilityStatus;
  summary: string;
  explanation: string;
  nextSteps: string[];
  components: ResolvedComponent[];
  relevantSpecs: RelevantSpecValue[];
  evidenceStatus: VerificationOrUnknown;
  subsystemIds?: string[];
}

/**
 * Build a final compatibility result. A passing ("compatible") result is
 * downgraded to "compatible with conditions" when any supporting value is not
 * verified, so an estimate never looks like a proven safe combination.
 */
export function finalizeResult(input: FinalizeResultInput): CompatibilityResult {
  let status = input.rawStatus;
  let explanation = input.explanation;
  const nextSteps = [...input.nextSteps];

  if (status === "compatible" && input.evidenceStatus !== "verified") {
    status = "compatible-with-conditions";
    explanation += ` Some supporting values are ${VERIFICATION_QUALITY_LABELS[input.evidenceStatus]}; confirm them on the actual parts before relying on this combination.`;
    nextSteps.push("Verify the marked specifications against the manufacturer datasheet or by measurement.");
  }

  const subsystemIds = Array.from(
    new Set(
      (input.subsystemIds ?? input.components.map((component) => component.subsystemId)).filter(
        (value): value is string => Boolean(value),
      ),
    ),
  );

  const severity: CompatibilityResult["severity"] =
    status === "incompatible"
      ? "critical"
      : status === "compatible-with-conditions" || status === "unknown"
        ? "warning"
        : "info";

  return {
    id: input.id,
    dimension: input.dimension,
    status,
    ruleId: input.ruleId,
    title: input.title,
    summary: input.summary,
    explanation,
    nextSteps: Array.from(new Set(nextSteps.filter((step) => step.trim().length > 0))),
    components: input.components.map(componentRef),
    subsystemIds,
    relevantSpecs: input.relevantSpecs,
    evidenceStatus: input.evidenceStatus,
    severity,
  };
}

export type FitResult = "compatible" | "conditional" | "incompatible" | "unknown";

export interface VoltageFit {
  fit: FitResult;
  reason: string;
  providerMin: number | null;
  providerMax: number | null;
  nominal: number | null;
  targetMin: number | null;
  targetMax: number | null;
}

/**
 * Compare a provider's voltage range against a required input range.
 * - Compatible: provider range stays entirely inside the requirement.
 * - Conditional: nominal is inside, but the provider can swing outside.
 * - Incompatible: nominal is outside or no meaningful fit exists.
 */
export function fitVoltage(
  providerMin: number | null,
  providerMax: number | null,
  providerNominal: number | null,
  targetSpec: SpecNumber | undefined,
): VoltageFit {
  const bounds = specBounds(targetSpec);
  const targetMin = bounds.min;
  const targetMax = bounds.max;
  const nominal =
    providerNominal ??
    (providerMin != null && providerMax != null
      ? (providerMin + providerMax) / 2
      : (providerMin ?? providerMax ?? null));

  if (providerMin == null || providerMax == null || targetMin == null || targetMax == null) {
    return {
      fit: "unknown",
      reason: "voltage information is missing",
      providerMin,
      providerMax,
      nominal,
      targetMin,
      targetMax,
    };
  }

  if (providerMin >= targetMin - 0.01 && providerMax <= targetMax + 0.01) {
    return {
      fit: "compatible",
      reason: `the supply stays within ${formatSpecNumber(targetSpec)}`,
      providerMin,
      providerMax,
      nominal,
      targetMin,
      targetMax,
    };
  }

  if (nominal != null && nominal >= targetMin - 0.01 && nominal <= targetMax + 0.01) {
    return {
      fit: "conditional",
      reason: `the nominal voltage is inside ${formatSpecNumber(targetSpec)}, but the supply can swing below or above that range`,
      providerMin,
      providerMax,
      nominal,
      targetMin,
      targetMax,
    };
  }

  const overlaps = providerMin <= targetMax + 0.01 && providerMax >= targetMin - 0.01;
  return {
    fit: "incompatible",
    reason: overlaps
      ? `the supply range includes voltages outside ${formatSpecNumber(targetSpec)} and its nominal voltage is not safe`
      : `the supply range does not meet the required ${formatSpecNumber(targetSpec)}`,
    providerMin,
    providerMax,
    nominal,
    targetMin,
    targetMax,
  };
}

export function formatVoltageRange(min: number | null, max: number | null): string {
  if (min == null && max == null) return "voltage unknown";
  if (min != null && max != null) {
    if (Math.abs(min - max) < 0.001) return `${Math.round(min * 100) / 100} V`;
    return `${Math.round(min * 100) / 100}–${Math.round(max * 100) / 100} V`;
  }
  return min != null ? `from ${min} V` : `up to ${max} V`;
}

export function formatCurrentMa(value: number | null): string {
  if (value == null) return "unknown";
  if (value >= 1000) return `${Math.round(value) / 1000} A`;
  if (value < 1) return `${Math.round(value * 1000) / 1000} mA`;
  return `${Math.round(value * 10) / 10} mA`;
}

export const WIRED_PROTOCOLS = ["I2C", "SPI", "UART", "PWM", "Digital", "Analog"] as const;
