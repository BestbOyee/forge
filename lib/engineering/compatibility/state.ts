import type { CatalogComponent, ComponentRole } from "@/types/catalog";
import type {
  CompatibilityResult,
  CompatibilityStatus,
  ComponentConnection,
  ConnectionRelationship,
  MissingRelationship,
} from "@/types/compatibility";
import type { ProjectComponent, ProjectSubsystem } from "@/types/engineering";
import type { ResolvedComponent, VerificationOrUnknown } from "./context";

export interface PowerProvider {
  key: string;
  component: ResolvedComponent;
  kind: "source" | "regulator" | "regulated-output";
  ownerRole: ComponentRole;
  label: string;
  /** Human-readable description for the provider's electrical role. */
  roleLabel: string;
  min: number | null;
  max: number | null;
  nominal: number | null;
  continuousMa: number | null;
  peakMa: number | null;
  voltageText: string;
  currentText: string;
  evidence: VerificationOrUnknown;
  outputIndex?: number;
}

export interface ProviderAssignment {
  consumerId: string;
  providerKey: string;
  resultId: string;
  status: CompatibilityStatus;
  kind: "supply" | "motor-supply" | "regulator-input" | "charger-input";
}

export interface CompatibilityInput {
  projectId?: string;
  title?: string;
  components: ProjectComponent[];
  subsystems?: ProjectSubsystem[];
  catalog?: CatalogComponent[];
  availableSoftware?: string[];
  availableTools?: string[];
  availableMaterials?: string[];
  budget?: number | null;
  generatedAt?: string;
}

export interface EngineState {
  input: CompatibilityInput;
  resolved: ResolvedComponent[];
  byId: Map<string, ResolvedComponent>;
  catalogMap: Map<string, CatalogComponent>;
  subsystems: ProjectSubsystem[];
  results: CompatibilityResult[];
  resultIds: Set<string>;
  connections: ComponentConnection[];
  connectionKeys: Set<string>;
  missingRelationships: MissingRelationship[];
  providers: PowerProvider[];
  providerByKey: Map<string, PowerProvider>;
  assignments: ProviderAssignment[];
  addResult(result: CompatibilityResult): void;
  addConnection(connection: {
    fromComponentId: string;
    toComponentId: string;
    relationship: ConnectionRelationship;
    label: string;
    explanation: string;
    status?: CompatibilityStatus | null;
    relatedResultIds?: string[];
  }): void;
  addMissingRelationship(relationship: Omit<MissingRelationship, "id" | "subsystemId">): void;
}

export function createEngineState(
  resolved: ResolvedComponent[],
  subsystems: ProjectSubsystem[],
  catalogMap: Map<string, CatalogComponent>,
  input: CompatibilityInput,
): EngineState {
  const byId = new Map(resolved.map((component) => [component.project.id, component]));
  const state: EngineState = {
    input,
    resolved,
    byId,
    catalogMap,
    subsystems,
    results: [],
    resultIds: new Set(),
    connections: [],
    connectionKeys: new Set(),
    missingRelationships: [],
    providers: [],
    providerByKey: new Map(),
    assignments: [],
    addResult(result) {
      if (state.resultIds.has(result.id)) return;
      state.resultIds.add(result.id);
      state.results.push(result);
    },
    addConnection(connection) {
      const key = `${connection.fromComponentId}->${connection.toComponentId}:${connection.relationship}`;
      if (state.connectionKeys.has(key)) {
        const existing = state.connections.find((item) => item.id === key);
        if (existing) {
          existing.relatedResultIds = Array.from(
            new Set([...existing.relatedResultIds, ...(connection.relatedResultIds ?? [])]),
          );
          if (
            connection.status &&
            (existing.status == null ||
              connection.status === "incompatible" ||
              (connection.status === "unknown" && existing.status === "compatible"))
          ) {
            existing.status = connection.status;
          }
        }
        return;
      }
      const from = byId.get(connection.fromComponentId);
      const to = byId.get(connection.toComponentId);
      if (!from || !to) return;
      state.connectionKeys.add(key);
      state.connections.push({
        id: key,
        fromComponentId: from.project.id,
        toComponentId: to.project.id,
        relationship: connection.relationship,
        label: connection.label,
        explanation: connection.explanation,
        crossSubsystem: Boolean(from.subsystemId && to.subsystemId && from.subsystemId !== to.subsystemId),
        fromSubsystemId: from.subsystemId,
        toSubsystemId: to.subsystemId,
        status: connection.status ?? null,
        relatedResultIds: connection.relatedResultIds ?? [],
      });
    },
    addMissingRelationship(relationship) {
      const id = `missing-${relationship.componentId}-${relationship.expectedRole}`;
      if (state.missingRelationships.some((item) => item.id === id)) return;
      const component = byId.get(relationship.componentId);
      state.missingRelationships.push({
        id,
        componentId: relationship.componentId,
        componentName: relationship.componentName,
        expectedRole: relationship.expectedRole,
        description: relationship.description,
        subsystemId: component?.subsystemId ?? null,
      });
    },
  };
  return state;
}

export function addProvider(state: EngineState, provider: PowerProvider): void {
  state.providers.push(provider);
  state.providerByKey.set(provider.key, provider);
}
