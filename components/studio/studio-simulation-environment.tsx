"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import {
  Activity,
  ArrowLeft,
  CircleAlert,
  CircleCheck,
  FlaskConical,
  History,
  LoaderCircle,
  Play,
  RotateCcw,
  Save,
  Settings2,
  Sparkles,
  Square,
  Wrench,
} from "lucide-react";
import type { StudioComponentInstance, StudioConnection } from "@/types/studio";
import type {
  StudioElectricalConfig,
  StudioMechanicalConfig,
  StudioProposedDesignChange,
  StudioSimulationAiContext,
  StudioSimulationAiExplanation,
  StudioSimulationConfig,
  StudioSimulationEvaluationInput,
  StudioSimulationOutcome,
  StudioSimulationRecommendation,
  StudioSimulationRun,
  StudioSimulationType,
  StudioStructuralConfig,
} from "@/types/studio-simulation";

import { getStudioCatalogComponent, componentMassG } from "@/lib/studio/library";
import {
  STUDIO_SIMULATION_TYPE_INFO,
  allSimulationTypes,
  getDefaultSimulationConfig,
  isMechanicalConfig,
  isRunOutdated,
  isStructuralConfig,
  listSimulationScenarios,
  normalizeStudioSimulationRuns,
  runStudioSimulation,
} from "@/lib/studio/simulation";
import {
  compareStudioSimulationRuns as compareRuns,
  latestRunForType as latestRunOfType,
  simulationRunConfig,
} from "@/lib/studio/simulation/history";
import {
  deterministicResultExplanation,
  findOutput,
  formatSimulationInput,
  formatSimulationOutput,
  formatSimulationValue,
  simulationKeyResult,
  simulationSourceLabel,
} from "@/lib/studio/simulation/format";
import { buildSimulationRecommendations } from "@/lib/studio/simulation/recommendations";
import {
  MechanicalVisualization,
  ElectricalDiagram,
  StructuralDiagram,
} from "./studio-simulation-visuals";
import { cn } from "@/lib/utils/format";
import { postJson } from "@/lib/utils/client-api";

const StudioScene = dynamic(
  () => import("./studio-scene").then((module) => module.StudioScene),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-full min-h-[220px] items-center justify-center bg-[#0b0d10] text-xs text-ink-faint">
        Loading 3D assembly…
      </div>
    ),
  },
);

export interface StudioSimulationRequest {
  type?: StudioSimulationType;
  runId?: string;
  nonce: number;
}

export interface StudioSimulationEnvironmentProps {
  projectId: string;
  projectTitle: string;
  designName: string;
  design: StudioSimulationEvaluationInput["design"];
  studioComponents: ReadonlyArray<StudioComponentInstance>;
  studioConnections: ReadonlyArray<StudioConnection>;
  savedRuns: StudioSimulationRun[];
  initialRequest?: StudioSimulationRequest | null;
  onRequestHandled?: () => void;
  onResolveDesignForSimulation: () => Promise<StudioSimulationEvaluationInput["design"] | null>;
  onSaveSimulationRun: (run: StudioSimulationRun) => Promise<{ saved: boolean; error?: string }>;
  onApplyProposedChange: (
    change: StudioProposedDesignChange,
  ) => Promise<{ applied: boolean; error?: string }>;
  onInspectComponent: (instanceId: string) => void;
  onReturnToAssembly: () => void;
}

function cloneConfig(config: StudioSimulationConfig): StudioSimulationConfig {
  return JSON.parse(JSON.stringify(config)) as StudioSimulationConfig;
}

function selectedLatestConfig(type: StudioSimulationType, savedRuns: StudioSimulationRun[]) {
  const latest = latestRunOfType(savedRuns, type);
  if (latest) {
    return {
      config: cloneConfig(simulationRunConfig(latest)),
      scenarioName: latest.scenarioName,
      run: latest,
    };
  }
  return {
    config: getDefaultSimulationConfig(type),
    scenarioName: null,
    run: null,
  };
}

function resolveInitialRequest(
  initialRequest: StudioSimulationEnvironmentProps["initialRequest"],
  savedRuns: readonly StudioSimulationRun[],
):
  | {
      type: StudioSimulationType;
      config: StudioSimulationConfig;
      scenarioName: string | null;
      run: StudioSimulationRun | null;
    }
  | null {
  if (!initialRequest) return null;
  const bootRuns = normalizeStudioSimulationRuns(savedRuns);
  const requestedRun = initialRequest.runId
    ? bootRuns.find((run) => run.id === initialRequest.runId) ?? null
    : null;
  const type = requestedRun?.simulationType ?? initialRequest.type ?? "mechanical";
  if (requestedRun) {
    return {
      type,
      config: cloneConfig(simulationRunConfig(requestedRun)),
      scenarioName: requestedRun.scenarioName,
      run: requestedRun,
    };
  }
  const latest = selectedLatestConfig(type, bootRuns);
  return {
    type,
    config: latest.config,
    scenarioName: latest.scenarioName,
    run: latest.run,
  };
}

function SourceBadge({ source }: { source: StudioSimulationRun["outputs"][number]["source"] }) {
  const tone: Record<typeof source, string> = {
    verified: "border-ok/35 bg-ok-soft/30 text-ok",
    catalog: "border-info/35 bg-info-soft/30 text-info",
    user: "border-accent/35 bg-accent/10 text-accent",
    estimated: "border-warn/35 bg-warn-soft/25 text-warn",
    assumed: "border-line-strong bg-surface-subtle text-ink-muted",
    unknown: "border-danger/35 bg-danger-soft/30 text-danger",
  };
  return (
    <span
      className={cn(
        "inline-flex shrink-0 rounded border px-1 py-px font-mono text-[9px] uppercase tracking-wide",
        tone[source],
      )}
    >
      {simulationSourceLabel(source)}
    </span>
  );
}

function formatTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function ConfigField({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <label className="block space-y-1">
      <span className="block text-[11px] font-medium text-ink">{label}</span>
      {children}
      {hint ? <span className="block text-[10px] leading-relaxed text-ink-faint">{hint}</span> : null}
    </label>
  );
}

const inputClass =
  "h-8 w-full rounded border border-line bg-surface-raised px-2 text-xs text-ink outline-none focus-visible:border-accent/60 focus-visible:ring-2 focus-visible:ring-accent/30";

export function StudioSimulationEnvironment({
  projectId,
  projectTitle,
  designName,
  design,
  studioComponents,
  studioConnections,
  savedRuns,
  initialRequest,
  onRequestHandled,
  onResolveDesignForSimulation,
  onSaveSimulationRun,
  onApplyProposedChange,
  onInspectComponent,
  onReturnToAssembly,
}: StudioSimulationEnvironmentProps) {
  const [activeType, setActiveType] = useState<StudioSimulationType | null>(
    () => resolveInitialRequest(initialRequest, savedRuns)?.type ?? null,
  );
  const [config, setConfig] = useState<StudioSimulationConfig>(
    () =>
      resolveInitialRequest(initialRequest, savedRuns)?.config ??
      getDefaultSimulationConfig("mechanical"),
  );
  const [scenarioName, setScenarioName] = useState<string | null>(
    () => resolveInitialRequest(initialRequest, savedRuns)?.scenarioName ?? null,
  );
  const [currentResult, setCurrentResult] = useState<StudioSimulationRun | null>(
    () => resolveInitialRequest(initialRequest, savedRuns)?.run ?? null,
  );
  const [resultSaved, setResultSaved] = useState(
    () => resolveInitialRequest(initialRequest, savedRuns)?.run != null,
  );
  const [outcome, setOutcome] = useState<StudioSimulationOutcome | null>(null);
  const [running, setRunning] = useState(false);
  const [stopped, setStopped] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [configOpen, setConfigOpen] = useState(true);
  const [resultsTab, setResultsTab] = useState<"results" | "history">("results");
  const [compareFromId, setCompareFromId] = useState("");
  const [compareToId, setCompareToId] = useState("");
  const [aiExplanation, setAiExplanation] = useState<StudioSimulationAiExplanation | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [confirmingChangeId, setConfirmingChangeId] = useState<string | null>(null);
  const [applyingChangeId, setApplyingChangeId] = useState<string | null>(null);
  const [applyError, setApplyError] = useState<string | null>(null);
  const configPanelRef = useRef<HTMLElement | null>(null);
  const stopRequestedRef = useRef(false);

  const normalizedSavedRuns = useMemo(
    () => normalizeStudioSimulationRuns(savedRuns),
    [savedRuns],
  );
  const hasComponents = studioComponents.length > 0;

  function resetTransientState() {
    setCurrentResult(null);
    setResultSaved(false);
    setOutcome(null);
    setError(null);
    setNotice(null);
    setStopped(false);
    setAiExplanation(null);
    setAiError(null);
    setAiLoading(false);
    setConfirmingChangeId(null);
    setApplyingChangeId(null);
    setApplyError(null);
  }

  function chooseSimulationType(type: StudioSimulationType) {
    const latest = selectedLatestConfig(type, normalizedSavedRuns);
    setActiveType(type);
    setConfig(latest.config);
    setScenarioName(latest.scenarioName);
    setResultsTab("results");
    setConfigOpen(true);
    setSelectedId(null);
    setCompareFromId("");
    setCompareToId("");
    setConfigChangeReset();
    if (latest.run) {
      setCurrentResult(latest.run);
      setResultSaved(true);
      setOutcome(null);
      setError(null);
      setNotice(null);
      setStopped(false);
      setAiExplanation(null);
      setAiError(null);
    } else {
      resetTransientState();
    }
  }

  function setConfigChangeReset() {
    setAiExplanation(null);
    setAiError(null);
    setConfirmingChangeId(null);
    setApplyError(null);
  }

  // Notify the parent that the mount-time request from the Blueprint was consumed.
  useEffect(() => {
    if (initialRequest) onRequestHandled?.();
    // The initial request is consumed once when the simulation environment mounts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const availability = useMemo<StudioSimulationOutcome | null>(() => {
    if (!activeType) return null;
    return runStudioSimulation({
      type: activeType,
      input: {
        projectId,
        design,
        config,
        scenarioName,
      },
    });
  }, [activeType, projectId, design, config, scenarioName]);

  const currentOutdated = currentResult
    ? isRunOutdated(currentResult, design, design.revision)
    : false;
  const currentResultForDisplay =
    currentResult ?? (outcome?.available ? outcome.run : null);
  const activeOutcome = currentResultForDisplay
    ? { available: true, requirements: [], run: currentResultForDisplay }
    : outcome ?? availability;

  const recommendations = useMemo<StudioSimulationRecommendation[]>(() => {
    if (!currentResultForDisplay) return [];
    return buildSimulationRecommendations({
      run: currentResultForDisplay,
      design,
    });
  }, [currentResultForDisplay, design]);

  const runsForActiveType = useMemo(() => {
    if (!activeType) return [];
    return normalizedSavedRuns
      .filter((run) => run.simulationType === activeType)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [activeType, normalizedSavedRuns]);

  const compareFrom =
    runsForActiveType.find((run) => run.id === compareFromId) ??
    runsForActiveType[1] ??
    runsForActiveType[0] ??
    null;
  const compareTo =
    runsForActiveType.find((run) => run.id === compareToId) ??
    runsForActiveType[0] ??
    null;
  const comparison = useMemo(
    () => (compareFrom && compareTo ? compareRuns(compareFrom, compareTo) : null),
    [compareFrom, compareTo],
  );

  const scenarioPresets = useMemo(
    () => (activeType ? listSimulationScenarios(activeType, design) : []),
    [activeType, design],
  );

  function updateConfig(patch: Partial<StudioSimulationConfig>) {
    setConfig((previous) => ({ ...previous, ...patch }) as StudioSimulationConfig);
    setScenarioName("Custom scenario");
    resetTransientState();
    setConfigChangeReset();
  }

  function updateStructuralConfig(patch: Partial<StudioStructuralConfig>) {
    setConfig(
      (previous) =>
        ({
          ...(previous as StudioStructuralConfig),
          ...patch,
          componentMassOverridesKg: {
            ...((previous as StudioStructuralConfig).componentMassOverridesKg ?? {}),
            ...(patch.componentMassOverridesKg ?? {}),
          },
        }) as StudioSimulationConfig,
    );
    setScenarioName("Custom scenario");
    resetTransientState();
    setConfigChangeReset();
  }

  function applyScenario(preset: (typeof scenarioPresets)[number]) {
    const next = cloneConfig(preset.config);
    // Scenarios change operating conditions only; keep user-provided design data
    // (mass overrides, driven wheels, supports) so the same design is compared.
    if (
      activeType === "mechanical" &&
      isMechanicalConfig("mechanical", config) &&
      isMechanicalConfig("mechanical", next)
    ) {
      next.assemblyMassOverrideKg = config.assemblyMassOverrideKg;
      next.drivenWheelCount = config.drivenWheelCount;
      next.efficiencyFraction = config.efficiencyFraction;
    }
    if (
      activeType === "structural" &&
      isStructuralConfig("structural", config) &&
      isStructuralConfig("structural", next)
    ) {
      next.componentMassOverridesKg = { ...(config.componentMassOverridesKg ?? {}) };
      next.supportLeftXM = config.supportLeftXM;
      next.supportRightXM = config.supportRightXM;
      next.safetyFactorTarget = config.safetyFactorTarget;
    }
    setConfig(next);
    setScenarioName(preset.name);
    resetTransientState();
    setConfigChangeReset();
  }

  function focusConfig() {
    setConfigOpen(true);
    const panel = configPanelRef.current;
    if (panel) {
      panel.scrollIntoView({ block: "nearest" });
      const field = panel.querySelector<HTMLElement>("input, select, button");
      field?.focus({ preventScroll: true });
    }
  }

  async function runSimulation() {
    if (!activeType || running) return;
    stopRequestedRef.current = false;
    setRunning(true);
    setStopped(false);
    setError(null);
    setNotice(null);
    setApplyError(null);
    const resolvedDesign = await onResolveDesignForSimulation();
    if (stopRequestedRef.current) {
      setRunning(false);
      setStopped(true);
      return;
    }
    if (!resolvedDesign) {
      setRunning(false);
      setError(
        "FORGE could not save the current Studio design before simulating. Save the design, then run the simulation again.",
      );
      return;
    }
    const nextOutcome = runStudioSimulation({
      type: activeType,
      input: {
        projectId,
        design: resolvedDesign,
        config,
        scenarioName,
      },
    });
    if (stopRequestedRef.current) {
      setRunning(false);
      setStopped(true);
      return;
    }
    setOutcome(nextOutcome);
    if (nextOutcome.available && nextOutcome.run) {
      setCurrentResult(nextOutcome.run);
      setResultSaved(false);
      setAiExplanation(null);
      setAiError(null);
      setConfirmingChangeId(null);
    } else {
      setCurrentResult(null);
      setResultSaved(false);
    }
    setRunning(false);
  }

  function stopSimulation() {
    if (!running) return;
    stopRequestedRef.current = true;
  }

  function resetSimulation() {
    if (!activeType) return;
    setConfig(getDefaultSimulationConfig(activeType));
    setScenarioName(null);
    resetTransientState();
    setSelectedId(null);
    setCompareFromId("");
    setCompareToId("");
    setConfigChangeReset();
  }

  async function saveResult() {
    if (!currentResult || currentOutdated || running) return;
    setError(null);
    const result = await onSaveSimulationRun(currentResult);
    if (result.saved) {
      setResultSaved(true);
      setNotice(
        `Saved simulation result for design revision ${currentResult.designRevision}. Previous runs were kept.`,
      );
    } else {
      setError(result.error ?? "FORGE could not save this simulation result.");
    }
  }

  async function explainWithAi() {
    if (!currentResultForDisplay || aiLoading) return;
    setAiLoading(true);
    setAiError(null);
    const context: StudioSimulationAiContext = {
      projectTitle,
      simulationType: currentResultForDisplay.simulationType,
      designRevision: currentResultForDisplay.designRevision,
      scenarioName: currentResultForDisplay.scenarioName,
      status: currentResultForDisplay.status,
      approximate: currentResultForDisplay.approximate,
      inputs: currentResultForDisplay.inputs.map((item) => ({
        label: item.label,
        value: item.value,
        unit: item.unit,
        source: item.source,
      })),
      outputs: currentResultForDisplay.outputs.map((item) => ({
        label: item.label,
        value: item.value,
        unit: item.unit,
        source: item.source,
        detail: item.detail ?? null,
      })),
      assumptions: currentResultForDisplay.assumptions,
      warnings: currentResultForDisplay.warnings,
      limitations: currentResultForDisplay.limitations,
      improvements: recommendations.map((recommendation) => ({
        title: recommendation.title,
        detail: recommendation.detail,
        tradeoff: recommendation.tradeoff ?? null,
      })),
    };
    try {
      const response = await postJson<{ explanation: StudioSimulationAiExplanation }>(
        "/api/ai/studio-simulation",
        { context },
      );
      setAiExplanation(response.explanation);
    } catch (caught) {
      setAiError(
        caught instanceof Error
          ? caught.message
          : "AI explanation is unavailable right now. The deterministic results above are still valid.",
      );
    } finally {
      setAiLoading(false);
    }
  }

  async function confirmApplyChange(change: StudioProposedDesignChange) {
    if (!change.apply || applyingChangeId) return;
    setApplyingChangeId(change.id);
    setApplyError(null);
    const result = await onApplyProposedChange(change);
    if (!result.applied) {
      setApplyError(result.error ?? "FORGE could not apply this proposed change.");
      setApplyingChangeId(null);
      setConfirmingChangeId(null);
    } else {
      setApplyingChangeId(null);
      setConfirmingChangeId(null);
    }
  }

  function handleRequirementAction(
    requirement: NonNullable<StudioSimulationOutcome["requirements"]>[number],
  ) {
    if (requirement.action === "enter-mass" || requirement.action === "enter-value") {
      focusConfig();
      return;
    }
    const targetId = requirement.instanceIds[0];
    if (targetId) onInspectComponent(targetId);
    else onReturnToAssembly();
  }

  const statusLabel = running
    ? "Running…"
    : stopped
      ? "Stopped"
      : !activeType
        ? "Select simulation"
        : currentResultForDisplay && currentOutdated
          ? "Outdated"
          : currentResultForDisplay
            ? resultSaved
              ? "Saved"
              : "Completed (unsaved)"
            : activeOutcome && !activeOutcome.available
              ? "Unavailable"
              : "Ready to configure";

  /* ---------------------------------------------------------------------- */
  /* Type selection view                                                     */
  /* ---------------------------------------------------------------------- */

  if (!activeType) {
    return (
      <div
        data-testid="studio-simulation-environment"
        className="flex min-h-0 flex-1 flex-col overflow-y-auto bg-surface"
      >
        <header className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-line bg-[#0d1118] px-3 py-2.5">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-accent/35 bg-accent/10 text-accent">
              <FlaskConical className="h-4 w-4" aria-hidden />
            </span>
            <div className="min-w-0">
              <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.09em] text-ink">
                Simulation environment
              </p>
              <p className="truncate text-[11px] text-ink-muted">
                {projectTitle} · {designName} · Design revision {design.revision ?? 1}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onReturnToAssembly}
            data-testid="simulation-return"
            className="inline-flex min-h-9 items-center gap-1.5 rounded-md border border-line bg-surface-raised px-2.5 text-xs font-medium text-ink-muted hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden />
            Return to assembly
          </button>
        </header>
        <div className="mx-auto w-full max-w-5xl space-y-4 p-4">
          <div>
            <h2 className="text-base font-semibold text-ink">Choose an engineering simulation</h2>
            <p className="mt-1 max-w-3xl text-xs leading-relaxed text-ink-muted">
              Simulations work from the current Studio design. All calculations are deterministic
              educational models; missing data is never fabricated. You can return to the assembly
              editor at any time without losing your design.
            </p>
            {!hasComponents ? (
              <p className="mt-2 rounded-md border border-warn/30 bg-warn-soft/25 px-3 py-2 text-xs text-ink-muted">
                The assembly is empty. Add components in Studio to satisfy simulation input
                requirements.
              </p>
            ) : null}
          </div>
          <div className="grid gap-3 md:grid-cols-3">
            {allSimulationTypes().map((type) => {
              const info = STUDIO_SIMULATION_TYPE_INFO[type];
              const check = runStudioSimulation({
                type,
                input: {
                  projectId,
                  design,
                  config: getDefaultSimulationConfig(type),
                  scenarioName: null,
                },
              });
              const savedCount = normalizedSavedRuns.filter(
                (run) => run.simulationType === type,
              ).length;
              return (
                <button
                  key={type}
                  type="button"
                  data-testid={`simulation-type-${type}`}
                  onClick={() => chooseSimulationType(type)}
                  className="flex flex-col rounded-lg border border-line bg-surface-raised p-3 text-left transition-colors hover:border-accent/50 hover:bg-surface-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45"
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="flex h-8 w-8 items-center justify-center rounded-md border border-line bg-surface text-accent">
                      {type === "mechanical" ? (
                        <Activity className="h-4 w-4" aria-hidden />
                      ) : type === "electrical" ? (
                        <FlaskConical className="h-4 w-4" aria-hidden />
                      ) : (
                        <Wrench className="h-4 w-4" aria-hidden />
                      )}
                    </span>
                    <span
                      className={cn(
                        "rounded border px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-wide",
                        check.available
                          ? "border-ok/35 bg-ok-soft/30 text-ok"
                          : "border-warn/35 bg-warn-soft/25 text-warn",
                      )}
                    >
                      {check.available ? "Available" : "Needs input"}
                    </span>
                  </div>
                  <p className="mt-2 text-sm font-semibold text-ink">{info.label}</p>
                  <p className="mt-1 text-[11px] leading-relaxed text-ink-muted">{info.purpose}</p>
                  <div className="mt-2 space-y-1 text-[10px] leading-relaxed text-ink-faint">
                    {info.requires.map((item) => (
                      <p key={item}>· {item}</p>
                    ))}
                  </div>
                  {!check.available ? (
                    <p className="mt-2 line-clamp-3 rounded border border-warn/25 bg-warn-soft/15 px-2 py-1.5 text-[10px] leading-relaxed text-ink-muted">
                      {check.requirements[0]?.detail ?? "Required design data is missing."}
                    </p>
                  ) : null}
                  <p className="mt-2 font-mono text-[10px] text-ink-faint">
                    {savedCount} saved run{savedCount === 1 ? "" : "s"}
                  </p>
                </button>
              );
            })}
          </div>
          <div className="rounded-md border border-line bg-surface-subtle/40 px-3 py-2 text-[11px] leading-relaxed text-ink-muted">
            <span className="font-medium text-ink">Project design vs scenario:</span> the authoritative
            project design is the Studio assembly. Simulation configurations and scenarios change
            only simulation inputs; they never modify the project design unless you explicitly
            confirm a proposed component change.
          </div>
        </div>
      </div>
    );
  }

  const info = STUDIO_SIMULATION_TYPE_INFO[activeType];
  const mechanicalConfig =
    activeType === "mechanical" ? (config as StudioMechanicalConfig) : null;
  const electricalConfig =
    activeType === "electrical" ? (config as StudioElectricalConfig) : null;
  const structuralConfig =
    activeType === "structural" ? (config as StudioStructuralConfig) : null;
  const missingMassComponents =
    activeType === "structural"
      ? studioComponents
          .map((instance) => {
            const catalog = getStudioCatalogComponent(instance.catalogComponentId);
            const massG = componentMassG(catalog);
            return {
              instance,
              name: catalog?.name ?? instance.catalogComponentId,
              hasCatalogMass: massG != null,
              overrideKg: structuralConfig?.componentMassOverridesKg?.[instance.id] ?? null,
            };
          })
          .filter((entry) => !entry.hasCatalogMass)
      : [];
  const totalKnownMassG = studioComponents.reduce((sum, instance) => {
    const catalog = getStudioCatalogComponent(instance.catalogComponentId);
    return sum + (componentMassG(catalog) ?? 0);
  }, 0);
  const unavailable =
    activeOutcome != null && !activeOutcome.available ? activeOutcome.requirements : [];

  return (
    <div
      data-testid="studio-simulation-environment"
      className="flex min-h-0 flex-1 flex-col overflow-hidden bg-surface"
    >
      {/* Simulation header */}
      <header className="shrink-0 border-b border-line bg-[#0d1118]">
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 px-3 py-2">
          <div className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1">
            <span className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-accent/35 bg-accent/10 text-accent">
              <FlaskConical className="h-3.5 w-3.5" aria-hidden />
            </span>
            <div className="min-w-0">
              <p className="truncate text-xs font-medium text-ink" title={projectTitle}>
                {projectTitle}
              </p>
              <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono text-[10px] text-ink-faint">
                <span className="truncate">{designName}</span>
                <span aria-hidden>·</span>
                <span className="text-accent">{info.label}</span>
                <span aria-hidden>·</span>
                <span data-testid="simulation-revision">Design rev {design.revision ?? 1}</span>
                <span aria-hidden>·</span>
                <button
                  type="button"
                  onClick={() => setActiveType(null)}
                  className="text-ink-faint underline decoration-dotted hover:text-ink"
                >
                  Change simulation
                </button>
              </p>
            </div>
            <span
              data-testid="simulation-status"
              className={cn(
                "rounded border px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-wide",
                statusLabel === "Outdated"
                  ? "border-warn/40 bg-warn-soft/30 text-warn"
                  : statusLabel === "Unavailable"
                    ? "border-danger/35 bg-danger-soft/30 text-danger"
                    : statusLabel === "Saved"
                      ? "border-ok/35 bg-ok-soft/30 text-ok"
                      : "border-line bg-surface-raised text-ink-muted",
              )}
            >
              {statusLabel}
            </span>
          </div>
          <div className="flex flex-wrap items-center justify-end gap-1.5">
            <button
              type="button"
              onClick={focusConfig}
              className="inline-flex min-h-8 items-center gap-1.5 rounded-md border border-line bg-surface-raised px-2 text-[11px] font-medium text-ink-muted hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45"
            >
              <Settings2 className="h-3.5 w-3.5" aria-hidden />
              Configure
            </button>
            <button
              type="button"
              data-testid="simulation-run"
              onClick={() => void runSimulation()}
              disabled={running || unavailable.length > 0}
              className="inline-flex min-h-8 items-center gap-1.5 rounded-md border border-accent/45 bg-accent/15 px-2.5 text-[11px] font-semibold text-ink hover:bg-accent/20 disabled:cursor-not-allowed disabled:opacity-45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45"
            >
              {running ? (
                <LoaderCircle className="h-3.5 w-3.5 animate-spin" aria-hidden />
              ) : (
                <Play className="h-3.5 w-3.5" aria-hidden />
              )}
              Run simulation
            </button>
            {running ? (
              <button
                type="button"
                onClick={stopSimulation}
                className="inline-flex min-h-8 items-center gap-1.5 rounded-md border border-line bg-surface-raised px-2 text-[11px] font-medium text-ink-muted hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45"
              >
                <Square className="h-3.5 w-3.5" aria-hidden />
                Stop
              </button>
            ) : null}
            <button
              type="button"
              data-testid="simulation-reset"
              onClick={resetSimulation}
              disabled={running}
              className="inline-flex min-h-8 items-center gap-1.5 rounded-md border border-line bg-surface-raised px-2 text-[11px] font-medium text-ink-muted hover:text-ink disabled:opacity-45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden />
              Reset
            </button>
            <button
              type="button"
              data-testid="simulation-save"
              onClick={() => void saveResult()}
              disabled={!currentResult || currentOutdated || resultSaved || running}
              className="inline-flex min-h-8 items-center gap-1.5 rounded-md border border-line bg-surface-raised px-2 text-[11px] font-medium text-ink-muted hover:text-ink disabled:cursor-not-allowed disabled:opacity-45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45"
            >
              <Save className="h-3.5 w-3.5" aria-hidden />
              {resultSaved ? "Result saved" : "Save result"}
            </button>
            <button
              type="button"
              data-testid="simulation-return"
              onClick={onReturnToAssembly}
              className="inline-flex min-h-8 items-center gap-1.5 rounded-md border border-line bg-surface-raised px-2 text-[11px] font-medium text-ink-muted hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden />
              Return to assembly
            </button>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-line px-3 py-1 font-mono text-[10px] text-ink-faint">
          <span>Scenario: {scenarioName ?? "Custom / default"}</span>
          <span className="text-ink-muted">Project design is unchanged by scenario settings</span>
        </div>
      </header>

      {currentOutdated && currentResultForDisplay ? (
        <div
          data-testid="simulation-outdated"
          role="status"
          className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-warn/35 bg-warn-soft/30 px-3 py-2"
        >
          <p className="min-w-0 flex-1 text-[11px] leading-relaxed text-ink">
            <span className="font-semibold">Design changed since this simulation.</span> These
            results describe design revision {currentResultForDisplay.designRevision}; the current
            assembly has changed since then. Previous results are kept, not overwritten.
          </p>
          <button
            type="button"
            onClick={() => void runSimulation()}
            disabled={running || unavailable.length > 0}
            className="min-h-8 rounded border border-warn/45 bg-warn-soft/40 px-2 text-[11px] font-medium text-ink hover:bg-warn-soft/60 disabled:opacity-45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45"
          >
            Run again on current design
          </button>
        </div>
      ) : null}

      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto lg:flex-row lg:overflow-hidden">
        {/* Configuration panel */}
        <aside
          ref={configPanelRef}
          aria-label="Simulation configuration"
          className={cn(
            "shrink-0 border-b border-line bg-surface-raised/45 lg:w-[292px] lg:overflow-y-auto lg:border-b-0 lg:border-r",
            configOpen ? "block" : "hidden lg:block",
          )}
        >
          <div className="space-y-3 p-3">
            <div>
              <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-ink-muted">
                Simulation configuration
              </p>
              <p className="mt-1 text-[11px] font-medium text-ink">{info.label}</p>
              <p className="mt-0.5 text-[10px] leading-relaxed text-ink-faint">{info.purpose}</p>
            </div>

            <div className="space-y-1.5">
              <p className="text-[11px] font-medium text-ink">Scenario presets</p>
              <p className="text-[10px] leading-relaxed text-ink-faint">
                A scenario changes simulation inputs only. It does not modify the project design.
              </p>
              <div className="flex flex-wrap gap-1">
                {scenarioPresets.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    title={preset.description}
                    onClick={() => applyScenario(preset)}
                    className={cn(
                      "rounded border px-1.5 py-1 text-[10px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45",
                      scenarioName === preset.name
                        ? "border-accent/50 bg-accent/15 text-ink"
                        : "border-line bg-surface text-ink-muted hover:text-ink",
                    )}
                  >
                    {preset.name}
                  </button>
                ))}
              </div>
            </div>

            {mechanicalConfig ? (
              <div className="space-y-2.5 border-t border-line pt-3">
                <ConfigField
                  label="Surface type"
                  hint="Sets the assumed rolling-resistance coefficient used in required force."
                >
                  <select
                    data-testid="mechanical-surface"
                    className={inputClass}
                    value={mechanicalConfig.surface}
                    onChange={(event) =>
                      updateConfig({
                        surface: event.target.value as StudioMechanicalConfig["surface"],
                      } as Partial<StudioSimulationConfig>)
                    }
                  >
                    <option value="smooth">Smooth tile / hard floor (Crr 0.01)</option>
                    <option value="wood">Wood / laminate (Crr 0.02)</option>
                    <option value="carpet">Low-pile carpet (Crr 0.05)</option>
                    <option value="gravel">Gravel / rough ground (Crr 0.08)</option>
                  </select>
                </ConfigField>
                <ConfigField
                  label="Incline angle (°)"
                  hint="Slope angle above horizontal; gravity along the slope scales with sin θ."
                >
                  <input
                    data-testid="mechanical-incline"
                    type="number"
                    min={0}
                    max={45}
                    step={1}
                    className={inputClass}
                    value={mechanicalConfig.inclineAngleDeg}
                    onChange={(event) =>
                      updateConfig({
                        inclineAngleDeg: Number(event.target.value),
                      } as Partial<StudioSimulationConfig>)
                    }
                  />
                </ConfigField>
                <ConfigField
                  label="Payload mass (kg)"
                  hint="Extra carried mass added to the assembly mass for force and acceleration."
                >
                  <input
                    data-testid="mechanical-payload"
                    type="number"
                    min={0}
                    max={50}
                    step={0.05}
                    className={inputClass}
                    value={mechanicalConfig.payloadMassKg}
                    onChange={(event) =>
                      updateConfig({
                        payloadMassKg: Number(event.target.value),
                      } as Partial<StudioSimulationConfig>)
                    }
                  />
                </ConfigField>
                <ConfigField
                  label="Mechanical efficiency (%) — optional"
                  hint={`Fraction of motor torque delivered to the wheel rims. Leave blank to use the model default ${Math.round(0.7 * 100)}% (assumed).`}
                >
                  <input
                    data-testid="mechanical-efficiency"
                    type="number"
                    min={5}
                    max={100}
                    step={1}
                    placeholder="70"
                    className={inputClass}
                    value={
                      mechanicalConfig.efficiencyFraction != null
                        ? Math.round(mechanicalConfig.efficiencyFraction * 100)
                        : ""
                    }
                    onChange={(event) => {
                      const raw = event.target.value.trim();
                      updateConfig({
                        efficiencyFraction:
                          raw === "" ? null : Number(raw) / 100,
                      } as Partial<StudioSimulationConfig>);
                    }}
                  />
                </ConfigField>
                <ConfigField
                  label="Operating condition"
                  hint="Stall torque is an upper bound. Continuous operation lacks catalog continuous-torque data and adds a limitation warning."
                >
                  <select
                    data-testid="mechanical-condition"
                    className={inputClass}
                    value={mechanicalConfig.operatingCondition}
                    onChange={(event) =>
                      updateConfig({
                        operatingCondition: event.target
                          .value as StudioMechanicalConfig["operatingCondition"],
                      } as Partial<StudioSimulationConfig>)
                    }
                  >
                    <option value="intermittent-start">Intermittent start-up</option>
                    <option value="continuous">Continuous operation</option>
                  </select>
                </ConfigField>
                <ConfigField
                  label="Driven wheels — optional"
                  hint="Number of wheels considered driven by motors. Blank defaults to the number of placed wheels; effective motors are limited by placed motors."
                >
                  <input
                    data-testid="mechanical-driven-wheels"
                    type="number"
                    min={1}
                    step={1}
                    placeholder="Auto"
                    className={inputClass}
                    value={mechanicalConfig.drivenWheelCount ?? ""}
                    onChange={(event) => {
                      const raw = event.target.value.trim();
                      updateConfig({
                        drivenWheelCount: raw === "" ? null : Number(raw),
                      } as Partial<StudioSimulationConfig>);
                    }}
                  />
                </ConfigField>
                <ConfigField
                  label="Total assembly mass override (g) — optional"
                  hint={`Known catalog masses total ${Math.round(
                    totalKnownMassG,
                  )} g, but some components omit mass. Enter a total mass to use your own user-provided value; leave blank to require catalog masses.`}
                >
                  <input
                    data-testid="mechanical-mass-override-g"
                    type="number"
                    min={1}
                    step={1}
                    placeholder="Uses catalog component masses"
                    className={inputClass}
                    value={
                      mechanicalConfig.assemblyMassOverrideKg != null
                        ? Math.round(mechanicalConfig.assemblyMassOverrideKg * 1000)
                        : ""
                    }
                    onChange={(event) => {
                      const raw = event.target.value.trim();
                      updateConfig({
                        assemblyMassOverrideKg:
                          raw === "" ? null : Number(raw) / 1000,
                      } as Partial<StudioSimulationConfig>);
                    }}
                  />
                </ConfigField>
              </div>
            ) : null}

            {electricalConfig ? (
              <div className="space-y-2.5 border-t border-line pt-3">
                <ConfigField
                  label="Requested operating duration (min)"
                  hint="Target run time used to compare against estimated runtime."
                >
                  <input
                    data-testid="electrical-duration"
                    type="number"
                    min={0.5}
                    max={1440}
                    step={1}
                    className={inputClass}
                    value={electricalConfig.operatingDurationMin}
                    onChange={(event) =>
                      updateConfig({
                        operatingDurationMin: Number(event.target.value),
                      } as Partial<StudioSimulationConfig>)
                    }
                  />
                </ConfigField>
                <ConfigField
                  label="Active motors — optional"
                  hint="How many placed DC motors are included in the estimate. Blank includes all placed motors."
                >
                  <input
                    data-testid="electrical-active-motors"
                    type="number"
                    min={0}
                    step={1}
                    placeholder="All placed motors"
                    className={inputClass}
                    value={electricalConfig.activeMotorCount ?? ""}
                    onChange={(event) => {
                      const raw = event.target.value.trim();
                      updateConfig({
                        activeMotorCount: raw === "" ? null : Number(raw),
                      } as Partial<StudioSimulationConfig>);
                    }}
                  />
                </ConfigField>
                <ConfigField
                  label="Estimated motor load (%)"
                  hint="Load assumption used to interpolate linearly between catalog no-load current (0%) and stall current (100%). Motors are not assumed to draw stall current continuously."
                >
                  <input
                    data-testid="electrical-motor-load"
                    type="number"
                    min={0}
                    max={100}
                    step={5}
                    className={inputClass}
                    value={electricalConfig.motorLoadPercent}
                    onChange={(event) =>
                      updateConfig({
                        motorLoadPercent: Number(event.target.value),
                      } as Partial<StudioSimulationConfig>)
                    }
                  />
                </ConfigField>
                <ConfigField
                  label="Sensor activity (%)"
                  hint="Scales catalog sensor current draw to reflect active versus idle time."
                >
                  <input
                    data-testid="electrical-sensor-activity"
                    type="number"
                    min={0}
                    max={100}
                    step={10}
                    className={inputClass}
                    value={electricalConfig.sensorActivityPercent}
                    onChange={(event) =>
                      updateConfig({
                        sensorActivityPercent: Number(event.target.value),
                      } as Partial<StudioSimulationConfig>)
                    }
                  />
                </ConfigField>
                <ConfigField
                  label="Additional electrical load (mA)"
                  hint="User-provided extra average current (for example for a controller whose current draw is not listed). Included at battery voltage."
                >
                  <input
                    data-testid="electrical-additional-load"
                    type="number"
                    min={0}
                    max={20000}
                    step={10}
                    className={inputClass}
                    value={electricalConfig.additionalLoadMa}
                    onChange={(event) =>
                      updateConfig({
                        additionalLoadMa: Number(event.target.value),
                      } as Partial<StudioSimulationConfig>)
                    }
                  />
                </ConfigField>
                <ConfigField
                  label="Usable battery energy (%) — optional"
                  hint="Fraction of nominal battery energy treated as usable. Leave blank for the model default 85% (assumed)."
                >
                  <input
                    data-testid="electrical-usable-fraction"
                    type="number"
                    min={5}
                    max={100}
                    step={5}
                    placeholder="85"
                    className={inputClass}
                    value={
                      electricalConfig.usableBatteryFraction != null
                        ? Math.round(electricalConfig.usableBatteryFraction * 100)
                        : ""
                    }
                    onChange={(event) => {
                      const raw = event.target.value.trim();
                      updateConfig({
                        usableBatteryFraction:
                          raw === "" ? null : Number(raw) / 100,
                      } as Partial<StudioSimulationConfig>);
                    }}
                  />
                </ConfigField>
              </div>
            ) : null}

            {structuralConfig ? (
              <div className="space-y-2.5 border-t border-line pt-3">
                <ConfigField
                  label="Applied load (N)"
                  hint="External force applied at one X position, in addition to component weight."
                >
                  <input
                    data-testid="structural-load"
                    type="number"
                    min={0}
                    max={5000}
                    step={1}
                    className={inputClass}
                    value={structuralConfig.appliedLoadN}
                    onChange={(event) =>
                      updateStructuralConfig({ appliedLoadN: Number(event.target.value) })
                    }
                  />
                </ConfigField>
                <ConfigField
                  label="Load direction"
                  hint="Only vertical loads along Studio Y are supported by this simplified model."
                >
                  <select
                    data-testid="structural-load-direction"
                    className={inputClass}
                    value={structuralConfig.loadDirection}
                    onChange={(event) =>
                      updateStructuralConfig({
                        loadDirection: event.target
                          .value as StudioStructuralConfig["loadDirection"],
                      })
                    }
                  >
                    <option value="down">Downward (−Y)</option>
                    <option value="up">Upward (+Y)</option>
                  </select>
                </ConfigField>
                <ConfigField
                  label="Load position x (cm) — optional"
                  hint="Studio X coordinate of the external load. Leave blank to apply at the calculated center of mass."
                >
                  <input
                    data-testid="structural-load-position"
                    type="number"
                    step={1}
                    placeholder="At center of mass"
                    className={inputClass}
                    value={
                      structuralConfig.loadPositionXM != null
                        ? Math.round(structuralConfig.loadPositionXM * 10000) / 100
                        : ""
                    }
                    onChange={(event) => {
                      const raw = event.target.value.trim();
                      updateStructuralConfig({
                        loadPositionXM: raw === "" ? null : Number(raw) / 100,
                      });
                    }}
                  />
                </ConfigField>
                <ConfigField
                  label="Left support x (cm) — optional"
                  hint="Support point along Studio X. Blank uses the assembly bounding-box minimum X (assumed)."
                >
                  <input
                    data-testid="structural-support-left"
                    type="number"
                    step={1}
                    placeholder="Assembly left bound"
                    className={inputClass}
                    value={
                      structuralConfig.supportLeftXM != null
                        ? Math.round(structuralConfig.supportLeftXM * 10000) / 100
                        : ""
                    }
                    onChange={(event) => {
                      const raw = event.target.value.trim();
                      updateStructuralConfig({
                        supportLeftXM: raw === "" ? null : Number(raw) / 100,
                      });
                    }}
                  />
                </ConfigField>
                <ConfigField
                  label="Right support x (cm) — optional"
                  hint="Support point along Studio X. Blank uses the assembly bounding-box maximum X (assumed)."
                >
                  <input
                    data-testid="structural-support-right"
                    type="number"
                    step={1}
                    placeholder="Assembly right bound"
                    className={inputClass}
                    value={
                      structuralConfig.supportRightXM != null
                        ? Math.round(structuralConfig.supportRightXM * 10000) / 100
                        : ""
                    }
                    onChange={(event) => {
                      const raw = event.target.value.trim();
                      updateStructuralConfig({
                        supportRightXM: raw === "" ? null : Number(raw) / 100,
                      });
                    }}
                  />
                </ConfigField>
                <ConfigField
                  label="Safety factor target"
                  hint="Requested safety factor. It is recorded, but actual stress and safety factor cannot be calculated without material strength and section data."
                >
                  <input
                    data-testid="structural-safety-factor"
                    type="number"
                    min={1}
                    max={10}
                    step={0.1}
                    className={inputClass}
                    value={structuralConfig.safetyFactorTarget}
                    onChange={(event) =>
                      updateStructuralConfig({
                        safetyFactorTarget: Number(event.target.value),
                      })
                    }
                  />
                </ConfigField>
                {structuralConfig && missingMassComponents.length > 0 ? (
                  <div className="space-y-2 rounded-md border border-warn/30 bg-warn-soft/20 p-2">
                    <p className="text-[11px] font-medium text-ink">
                      Missing component masses (user-provided)
                    </p>
                    <p className="text-[10px] leading-relaxed text-ink-faint">
                      These catalog records do not list mass. Enter values in grams to run the
                      structural model; they are labelled user-provided and do not modify the
                      catalog.
                    </p>
                    {missingMassComponents.map((entry) => (
                      <ConfigField
                        key={entry.instance.id}
                        label={`${entry.name} mass (g)`}
                      >
                        <input
                          data-testid={`structural-mass-${entry.instance.id}`}
                          type="number"
                          min={0.1}
                          step={1}
                          placeholder="Enter mass in grams"
                          className={inputClass}
                          value={
                            entry.overrideKg != null
                              ? Math.round(entry.overrideKg * 1_000_000) / 1000
                              : ""
                          }
                          onChange={(event) => {
                            const raw = event.target.value.trim();
                            const nextOverrides = {
                              ...(structuralConfig.componentMassOverridesKg ?? {}),
                            };
                            if (raw === "") {
                              delete nextOverrides[entry.instance.id];
                            } else {
                              const kg = Number(raw) / 1000;
                              if (Number.isFinite(kg) && kg > 0) {
                                nextOverrides[entry.instance.id] = kg;
                              }
                            }
                            updateStructuralConfig({
                              componentMassOverridesKg: nextOverrides,
                            });
                          }}
                        />
                      </ConfigField>
                    ))}
                  </div>
                ) : null}
              </div>
            ) : null}

            <div className="rounded border border-line bg-surface px-2 py-2 text-[10px] leading-relaxed text-ink-faint">
              <span className="font-medium text-ink-muted">Research notes: </span>
              {info.requires.map((requirement, index) => (
                <span key={requirement}>
                  {index + 1}. {requirement}{" "}
                </span>
              ))}
            </div>
          </div>
        </aside>

        {/* Central viewport + visualization */}
        <main className="flex min-h-0 min-w-0 flex-1 flex-col overflow-y-auto lg:overflow-hidden">
          <div
            className="relative min-h-[250px] flex-1 bg-[#0b0d10]"
            data-testid="simulation-viewport"
          >
            {studioComponents.length > 0 ? (
              <StudioScene
                components={studioComponents}
                connections={studioConnections}
                connectionStatuses={{}}
                selectedId={selectedId}
                selectedConnectionId={null}
                selectedPointId={null}
                visiblePointInstanceIds={[]}
                snapTargetPointId={null}
                snapPreview={null}
                highlightedInstanceIds={
                  currentResultForDisplay?.componentIds ?? []
                }
                highlightTone="connection"
                focusRequest={null}
                toolMode="select"
                connectionMode={false}
                previewMode
                inspectable
                snapEnabled={false}
                snapIncrement={1}
                viewRequest={{ preset: "perspective", nonce: 0 }}
                onSelect={setSelectedId}
                onSelectConnection={() => undefined}
                onConnectionPointClick={() => undefined}
                onTransformStart={() => undefined}
                onTransformLive={() => undefined}
                onTransformEnd={() => undefined}
              />
            ) : (
              <div className="flex h-full items-center justify-center p-6 text-center text-xs text-ink-faint">
                No components in the Studio assembly yet.
              </div>
            )}
            <div className="pointer-events-none absolute left-2 top-2 rounded border border-line/80 bg-shell/80 px-2 py-1 font-mono text-[10px] text-ink-muted backdrop-blur">
              Studio assembly · read-only simulation view · rev {design.revision ?? 1}
            </div>
          </div>
          {currentResultForDisplay ? (
            <div className="shrink-0 border-t border-line bg-surface p-2.5 lg:max-h-[255px] lg:overflow-y-auto">
              {currentResultForDisplay.simulationType === "mechanical" ? (
                <MechanicalVisualization run={currentResultForDisplay} />
              ) : currentResultForDisplay.simulationType === "electrical" ? (
                <ElectricalDiagram design={design} run={currentResultForDisplay} />
              ) : (
                <StructuralDiagram run={currentResultForDisplay} />
              )}
            </div>
          ) : (
            <div className="shrink-0 border-t border-line bg-surface px-3 py-2 text-[11px] text-ink-faint">
              Simulation visualizations appear here after a run, using calculated values from the
              current result.
            </div>
          )}
        </main>

        {/* Results and analysis panel */}
        <aside
          aria-label="Simulation results and analysis"
          data-testid="simulation-results"
          className="shrink-0 border-t border-line bg-surface lg:w-[356px] lg:overflow-y-auto lg:border-l lg:border-t-0"
        >
          <div className="sticky top-0 z-10 flex items-center gap-1 border-b border-line bg-surface/95 px-2 py-1.5 backdrop-blur">
            <button
              type="button"
              onClick={() => setResultsTab("results")}
              className={cn(
                "inline-flex min-h-8 items-center gap-1.5 rounded px-2 text-[11px] font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45",
                resultsTab === "results"
                  ? "bg-accent/15 text-ink"
                  : "text-ink-muted hover:text-ink",
              )}
            >
              <Activity className="h-3.5 w-3.5" aria-hidden />
              Results
            </button>
            <button
              type="button"
              data-testid="simulation-history-tab"
              onClick={() => setResultsTab("history")}
              className={cn(
                "inline-flex min-h-8 items-center gap-1.5 rounded px-2 text-[11px] font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45",
                resultsTab === "history"
                  ? "bg-accent/15 text-ink"
                  : "text-ink-muted hover:text-ink",
              )}
            >
              <History className="h-3.5 w-3.5" aria-hidden />
              History &amp; compare
              <span className="font-mono text-[10px] text-ink-faint">
                {runsForActiveType.length}
              </span>
            </button>
          </div>

          <div className="space-y-3 p-3">
            {error ? (
              <p role="alert" className="rounded border border-danger/35 bg-danger-soft/30 px-2.5 py-2 text-[11px] leading-relaxed text-ink">
                {error}
              </p>
            ) : null}
            {notice ? (
              <p role="status" className="rounded border border-ok/30 bg-ok-soft/25 px-2.5 py-2 text-[11px] leading-relaxed text-ink-muted">
                {notice}
              </p>
            ) : null}
            {stopped ? (
              <p className="rounded border border-line bg-surface-subtle px-2.5 py-2 text-[11px] text-ink-muted">
                Simulation run stopped before a new result was produced. Previous saved results
                were not changed.
              </p>
            ) : null}

            {resultsTab === "history" ? (
              <div className="space-y-3" data-testid="simulation-history">
                <div>
                  <p className="text-xs font-semibold text-ink">Simulation history</p>
                  <p className="mt-0.5 text-[11px] leading-relaxed text-ink-muted">
                    Saved {info.label.toLowerCase()} runs. Runs are never overwritten; design changes
                    mark older runs outdated.
                  </p>
                </div>
                {runsForActiveType.length === 0 ? (
                  <p className="rounded border border-dashed border-line-strong bg-surface-subtle/50 px-3 py-3 text-[11px] text-ink-faint">
                    No saved runs for this simulation type yet. Run a simulation, then choose Save
                    result.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {runsForActiveType.map((run) => {
                      const outdated = isRunOutdated(run, design, design.revision);
                      return (
                        <div
                          key={run.id}
                          data-testid={`simulation-history-run-${run.id}`}
                          className="rounded-md border border-line bg-surface-raised/60 px-2.5 py-2"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-1">
                            <span className="font-mono text-[10px] font-semibold text-ink">
                              Revision {run.designRevision}
                            </span>
                            <div className="flex flex-wrap items-center gap-1">
                              {outdated ? (
                                <span className="rounded border border-warn/35 bg-warn-soft/30 px-1 py-px font-mono text-[9px] uppercase text-warn">
                                  Outdated
                                </span>
                              ) : null}
                              <span className="rounded border border-line px-1 py-px font-mono text-[9px] uppercase text-ink-faint">
                                {run.status}
                              </span>
                            </div>
                          </div>
                          <p className="mt-0.5 text-[11px] text-ink-muted">
                            {run.scenarioName ?? "Custom scenario"} · {formatTimestamp(run.createdAt)}
                          </p>
                          <p className="mt-1 text-[11px] text-ink">{simulationKeyResult(run)}</p>
                          {outdated ? (
                            <p className="mt-1 text-[10px] text-warn">
                              Design changed since this run; results describe revision{" "}
                              {run.designRevision}.
                            </p>
                          ) : null}
                        </div>
                      );
                    })}
                  </div>
                )}
                {runsForActiveType.length >= 2 ? (
                  <div className="space-y-2 rounded-md border border-line bg-surface-raised/50 p-2.5" data-testid="simulation-compare">
                    <p className="text-xs font-semibold text-ink">Compare two runs</p>
                    <div className="grid gap-2 sm:grid-cols-2">
                      <label className="block space-y-1">
                        <span className="text-[10px] text-ink-muted">From run</span>
                        <select
                          data-testid="simulation-compare-from"
                          className={inputClass}
                          value={compareFrom?.id ?? ""}
                          onChange={(event) => setCompareFromId(event.target.value)}
                        >
                          {runsForActiveType.map((run) => (
                            <option key={run.id} value={run.id}>
                              Rev {run.designRevision} · {run.scenarioName ?? "Custom"} ·{" "}
                              {formatTimestamp(run.createdAt)}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="block space-y-1">
                        <span className="text-[10px] text-ink-muted">To run</span>
                        <select
                          data-testid="simulation-compare-to"
                          className={inputClass}
                          value={compareTo?.id ?? ""}
                          onChange={(event) => setCompareToId(event.target.value)}
                        >
                          {runsForActiveType.map((run) => (
                            <option key={run.id} value={run.id}>
                              Rev {run.designRevision} · {run.scenarioName ?? "Custom"} ·{" "}
                              {formatTimestamp(run.createdAt)}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>
                    {comparison && compareFrom && compareTo ? (
                      <div className="space-y-2">
                        <p className="text-[11px] leading-relaxed text-ink-muted">
                          {comparison.summary}
                        </p>
                        {comparison.configurationDifferences.length > 0 ? (
                          <div className="rounded border border-warn/30 bg-warn-soft/20 px-2 py-1.5">
                            <p className="text-[10px] font-medium text-ink">
                              Configuration differences
                            </p>
                            <ul className="mt-1 space-y-0.5 text-[10px] text-ink-muted">
                              {comparison.configurationDifferences.map((difference) => (
                                <li key={difference.key}>
                                  {difference.label}: {difference.from} → {difference.to}
                                </li>
                              ))}
                            </ul>
                          </div>
                        ) : null}
                        <div className="space-y-1">
                          {comparison.outputComparisons
                            .filter(
                              (item) =>
                                item.from !== item.to ||
                                (typeof item.delta === "number" && item.delta !== 0),
                            )
                            .slice(0, 12)
                            .map((item) => (
                              <div
                                key={item.id}
                                className="flex items-start justify-between gap-2 rounded border border-line bg-surface px-2 py-1.5 text-[10px]"
                              >
                                <span className="min-w-0 flex-1">
                                  <span className="block font-medium text-ink">{item.label}</span>
                                  <span className="block text-ink-muted">
                                    {formatSimulationValue(item.from, item.unit)} →{" "}
                                    {formatSimulationValue(item.to, item.unit)}
                                  </span>
                                </span>
                                <span
                                  className={cn(
                                    "shrink-0 rounded border px-1 py-px font-mono uppercase",
                                    item.direction === "improved"
                                      ? "border-ok/35 bg-ok-soft/25 text-ok"
                                      : item.direction === "worsened"
                                        ? "border-danger/35 bg-danger-soft/25 text-danger"
                                        : "border-line text-ink-faint",
                                  )}
                                >
                                  {item.direction}
                                </span>
                              </div>
                            ))}
                        </div>
                      </div>
                    ) : null}
                  </div>
                ) : (
                  <p className="text-[10px] text-ink-faint">
                    Save at least two runs to compare outputs and configuration differences.
                  </p>
                )}
              </div>
            ) : null}

            {resultsTab === "results" && activeOutcome && !activeOutcome.available ? (
              <div
                data-testid="simulation-unavailable"
                className="space-y-2.5 rounded-md border border-warn/35 bg-warn-soft/20 p-3"
              >
                <div className="flex items-start gap-2">
                  <CircleAlert className="mt-0.5 h-4 w-4 shrink-0 text-warn" aria-hidden />
                  <div>
                    <p className="text-xs font-semibold text-ink">
                      Why this simulation is unavailable
                    </p>
                    <p className="mt-0.5 text-[11px] leading-relaxed text-ink-muted">
                      FORGE will not invent missing specifications or substitute arbitrary values.
                      Resolve the missing requirements below, then run again.
                    </p>
                  </div>
                </div>
                <ul className="space-y-2">
                  {activeOutcome.requirements.map((requirement) => (
                    <li
                      key={requirement.id}
                      className="rounded border border-line bg-surface/80 px-2.5 py-2"
                    >
                      <p className="text-[11px] font-semibold text-ink">{requirement.label}</p>
                      <p className="mt-0.5 text-[11px] leading-relaxed text-ink-muted">
                        {requirement.detail}
                      </p>
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        {requirement.action === "enter-mass" || requirement.action === "enter-value" ? (
                          <button
                            type="button"
                            onClick={() => handleRequirementAction(requirement)}
                            className="rounded border border-accent/40 bg-accent/10 px-2 py-1 text-[10px] font-medium text-ink hover:bg-accent/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45"
                          >
                            {requirement.action === "enter-mass"
                              ? "Enter supported value"
                              : "Edit configuration"}
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleRequirementAction(requirement)}
                            className="rounded border border-line bg-surface-raised px-2 py-1 text-[10px] font-medium text-ink-muted hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45"
                          >
                            {requirement.instanceIds.length > 0
                              ? "Inspect / replace component"
                              : "Return to assembly"}
                          </button>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}

            {resultsTab === "results" && activeOutcome?.available && !currentResultForDisplay ? (
              <div className="rounded-md border border-ok/30 bg-ok-soft/20 p-3">
                <p className="flex items-center gap-1.5 text-xs font-semibold text-ink">
                  <CircleCheck className="h-4 w-4 text-ok" aria-hidden />
                  Ready to run
                </p>
                <p className="mt-1 text-[11px] leading-relaxed text-ink-muted">
                  Required inputs for this configuration are available. Select{" "}
                  <span className="font-medium text-ink">Run simulation</span> to calculate
                  deterministic results. The current design revision is{" "}
                  {design.revision ?? 1}.
                </p>
              </div>
            ) : null}

            {resultsTab === "results" && currentResultForDisplay ? (
              <SimulationResultDetails
                run={currentResultForDisplay}
                outdated={currentOutdated}
                recommendations={recommendations}
                aiExplanation={aiExplanation}
                aiLoading={aiLoading}
                aiError={aiError}
                onExplainWithAi={() => void explainWithAi()}
                confirmingChangeId={confirmingChangeId}
                applyingChangeId={applyingChangeId}
                applyError={applyError}
                onAskApply={(changeId) => setConfirmingChangeId(changeId)}
                onCancelApply={() => setConfirmingChangeId(null)}
                onConfirmApply={(change) => void confirmApplyChange(change)}
              />
            ) : null}
          </div>
        </aside>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Results details panel                                                      */
/* -------------------------------------------------------------------------- */

function keyOutputIds(type: StudioSimulationType): string[] {
  if (type === "mechanical") {
    return [
      "maxLinearSpeedMps",
      "outputTorquePerMotorNm",
      "availableTractiveForceN",
      "requiredForceN",
      "accelerationMps2",
      "powerRequiredW",
    ];
  }
  if (type === "electrical") {
    return [
      "totalPowerW",
      "estimatedRuntimeS",
      "batteryEnergyWh",
      "totalCurrentA",
      "voltageCompatibility",
      "powerDemandRatio",
    ];
  }
  return [
    "centerOfMassXM",
    "totalWeightN",
    "leftReactionN",
    "rightReactionN",
    "stabilityStatus",
    "momentAboutLeftSupportNm",
  ];
}

function SimulationResultDetails({
  run,
  outdated,
  recommendations,
  aiExplanation,
  aiLoading,
  aiError,
  onExplainWithAi,
  confirmingChangeId,
  applyingChangeId,
  applyError,
  onAskApply,
  onCancelApply,
  onConfirmApply,
}: {
  run: StudioSimulationRun;
  outdated: boolean;
  recommendations: StudioSimulationRecommendation[];
  aiExplanation: StudioSimulationAiExplanation | null;
  aiLoading: boolean;
  aiError: string | null;
  onExplainWithAi: () => void;
  confirmingChangeId: string | null;
  applyingChangeId: string | null;
  applyError: string | null;
  onAskApply: (changeId: string) => void;
  onCancelApply: () => void;
  onConfirmApply: (change: StudioProposedDesignChange) => void;
}) {
  const keyOutputs = keyOutputIds(run.simulationType)
    .map((id) => findOutput(run, id))
    .filter((output): output is NonNullable<typeof output> => output != null);
  const contributionsForChart = run.contributions
    .filter((item) => item.role !== "battery" && (item.powerW != null || item.currentA != null))
    .sort((a, b) => (b.powerW ?? 0) - (a.powerW ?? 0));
  const topContributor = contributionsForChart[0] ?? null;
  const requestedOutput =
    run.simulationType === "electrical" ? findOutput(run, "requestedDurationS") : null;
  const runtimeOutput =
    run.simulationType === "electrical" ? findOutput(run, "estimatedRuntimeS") : null;
  const runtimeBarMax = Math.max(
    typeof requestedOutput?.value === "number" ? requestedOutput.value : 0,
    typeof runtimeOutput?.value === "number" ? runtimeOutput.value : 0,
    1,
  );

  return (
    <div className="space-y-3" data-testid="simulation-result-details">
      <div>
        <div className="flex flex-wrap items-center gap-1.5">
          <p className="text-xs font-semibold text-ink">{simulationKeyResult(run)}</p>
          {run.status === "limited" ? (
            <span className="rounded border border-warn/35 bg-warn-soft/25 px-1 py-px font-mono text-[9px] uppercase text-warn">
              Limited simulation
            </span>
          ) : null}
          {outdated ? (
            <span className="rounded border border-warn/35 bg-warn-soft/25 px-1 py-px font-mono text-[9px] uppercase text-warn">
              Outdated
            </span>
          ) : null}
        </div>
        <p className="mt-1 font-mono text-[10px] text-ink-faint">
          Design rev {run.designRevision} · {run.scenarioName ?? "Custom scenario"} ·{" "}
          {formatTimestamp(run.createdAt)} · {run.modelVersion}
        </p>
      </div>

      {run.warnings.length > 0 ? (
        <div
          data-testid="simulation-warnings"
          className="rounded-md border border-warn/35 bg-warn-soft/20 px-2.5 py-2"
        >
          <p className="flex items-center gap-1.5 text-[11px] font-semibold text-ink">
            <CircleAlert className="h-3.5 w-3.5 text-warn" aria-hidden />
            Warnings and limitations
          </p>
          <ul className="mt-1 space-y-1 text-[10px] leading-relaxed text-ink-muted">
            {run.warnings.map((warning) => (
              <li key={warning}>· {warning}</li>
            ))}
          </ul>
        </div>
      ) : null}

      <div className="grid grid-cols-2 gap-1.5" data-testid="simulation-key-outputs">
        {keyOutputs.map((output) => (
          <div
            key={output.id}
            data-testid={`simulation-output-${output.id}`}
            className="rounded-md border border-line bg-surface-raised/70 px-2.5 py-2"
          >
            <p className="text-[10px] leading-tight text-ink-faint">{output.label}</p>
            <p className="mt-0.5 text-xs font-semibold text-ink">
              {formatSimulationOutput(output)}
            </p>
            <div className="mt-1 flex items-center gap-1">
              <SourceBadge source={output.source} />
            </div>
          </div>
        ))}
      </div>

      {run.simulationType === "electrical" && contributionsForChart.length > 0 ? (
        <div className="rounded-md border border-line bg-surface-raised/50 px-2.5 py-2">
          <p className="text-[11px] font-semibold text-ink">Power demand by component</p>
          <p className="mt-0.5 text-[10px] text-ink-faint">
            Most demand: {topContributor?.name ?? "—"} (
            {formatSimulationValue(topContributor?.powerW ?? null, "W")}). Values from the current
            run only.
          </p>
          <div className="mt-2 space-y-1.5">
            {contributionsForChart.slice(0, 6).map((item) => {
              const maxPower = Math.max(
                ...contributionsForChart.map((entry) => entry.powerW ?? 0),
                1e-9,
              );
              const width = Math.max(2, Math.min(100, ((item.powerW ?? 0) / maxPower) * 100));
              return (
                <div key={`${item.instanceId}-${item.role}`}>
                  <div className="flex items-center justify-between gap-2 text-[10px]">
                    <span className="truncate text-ink-muted">{item.name}</span>
                    <span className="shrink-0 font-mono text-ink">
                      {formatSimulationValue(item.powerW ?? null, "W")}
                    </span>
                  </div>
                  <div className="mt-0.5 h-1.5 overflow-hidden rounded bg-surface-subtle">
                    <div
                      className="h-full rounded bg-accent/70"
                      style={{ width: `${width}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
          {runtimeOutput ? (
            <div className="mt-2 border-t border-line pt-2">
              <div className="flex items-center justify-between gap-2 text-[10px] text-ink-muted">
                <span>Estimated runtime vs requested duration</span>
                <span className="font-mono text-ink">
                  {formatSimulationOutput(runtimeOutput)} /{" "}
                  {formatSimulationOutput(
                    requestedOutput ?? {
                      id: "requestedDurationS",
                      label: "Requested",
                      value: null,
                      unit: "s",
                      source: "unknown",
                    },
                  )}
                </span>
              </div>
              <div className="mt-1 grid grid-cols-2 gap-1">
                <div className="h-1.5 overflow-hidden rounded bg-surface-subtle">
                  <div
                    className="h-full rounded bg-ok/70"
                    style={{
                      width: `${Math.min(
                        100,
                        ((typeof runtimeOutput.value === "number" ? runtimeOutput.value : 0) /
                          runtimeBarMax) *
                          100,
                      )}%`,
                    }}
                  />
                </div>
                <div className="h-1.5 overflow-hidden rounded bg-surface-subtle">
                  <div
                    className="h-full rounded bg-warn/60"
                    style={{
                      width: `${Math.min(
                        100,
                        ((typeof requestedOutput?.value === "number"
                          ? requestedOutput.value
                          : 0) /
                          runtimeBarMax) *
                          100,
                      )}%`,
                    }}
                  />
                </div>
              </div>
            </div>
          ) : null}
        </div>
      ) : null}

      <div
        data-testid="simulation-explanation"
        className="rounded-md border border-info/25 bg-info-soft/15 px-2.5 py-2"
      >
        <p className="text-[11px] font-semibold text-ink">What does this result mean?</p>
        <p className="mt-1 text-[11px] leading-relaxed text-ink-muted">
          {deterministicResultExplanation(run)}
        </p>
      </div>

      <div className="rounded-md border border-line bg-surface-raised/50 px-2.5 py-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-[11px] font-semibold text-ink">AI explanation</p>
          <button
            type="button"
            data-testid="simulation-explain-ai"
            onClick={onExplainWithAi}
            disabled={aiLoading}
            className="inline-flex min-h-8 items-center gap-1.5 rounded border border-accent/35 bg-accent/10 px-2 text-[10px] font-medium text-ink hover:bg-accent/15 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45"
          >
            {aiLoading ? (
              <LoaderCircle className="h-3.5 w-3.5 animate-spin" aria-hidden />
            ) : (
              <Sparkles className="h-3.5 w-3.5" aria-hidden />
            )}
            {aiLoading ? "Explaining…" : "Explain with AI"}
          </button>
        </div>
        <p className="mt-1 text-[10px] leading-relaxed text-ink-faint">
          Gemini explains the deterministic result and existing guidance only. It does not calculate
          or alter numbers, and it does not invent specifications.
        </p>
        {aiError ? (
          <p
            role="alert"
            className="mt-2 rounded border border-warn/30 bg-warn-soft/20 px-2 py-1.5 text-[10px] leading-relaxed text-ink-muted"
          >
            {aiError} Deterministic results above remain valid.
          </p>
        ) : null}
        {aiExplanation ? (
          <div className="mt-2 space-y-2 border-t border-line pt-2 text-[10px] leading-relaxed text-ink-muted">
            <p className="text-[11px] text-ink">{aiExplanation.summary}</p>
            {aiExplanation.calculatedResults.length > 0 ? (
              <div>
                <p className="font-semibold text-ink">Calculated results (from engine)</p>
                <ul className="mt-1 space-y-1">
                  {aiExplanation.calculatedResults.map((item) => (
                    <li key={`${item.label}-${item.statement}`}>
                      <span className="font-medium text-ink">{item.label}:</span> {item.statement}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
            {aiExplanation.engineeringAssumptions.length > 0 ? (
              <div>
                <p className="font-semibold text-ink">Engineering assumptions</p>
                <ul className="mt-1 space-y-1">
                  {aiExplanation.engineeringAssumptions.map((item) => (
                    <li key={item}>· {item}</li>
                  ))}
                </ul>
              </div>
            ) : null}
            {aiExplanation.suggestedImprovements.length > 0 ? (
              <div>
                <p className="font-semibold text-ink">Suggested improvements</p>
                <ul className="mt-1 space-y-1">
                  {aiExplanation.suggestedImprovements.map((item) => (
                    <li key={`${item.title}-${item.rationale}`}>
                      <span className="font-medium text-ink">{item.title}:</span> {item.rationale}
                      {item.tradeoff ? ` Tradeoff: ${item.tradeoff}` : ""}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
            {aiExplanation.requiresVerification.length > 0 ? (
              <div>
                <p className="font-semibold text-ink">Information requiring verification</p>
                <ul className="mt-1 space-y-1">
                  {aiExplanation.requiresVerification.map((item) => (
                    <li key={item}>· {item}</li>
                  ))}
                </ul>
              </div>
            ) : null}
            {aiExplanation.limitations.length > 0 ? (
              <div>
                <p className="font-semibold text-ink">AI limitations reminder</p>
                <ul className="mt-1 space-y-1">
                  {aiExplanation.limitations.map((item) => (
                    <li key={item}>· {item}</li>
                  ))}
                </ul>
              </div>
            ) : null}
          </div>
        ) : null}
      </div>

      <div>
        <p className="text-[11px] font-semibold text-ink">Suggested improvements &amp; alternatives</p>
        {recommendations.length === 0 ? (
          <p className="mt-1 text-[10px] leading-relaxed text-ink-faint">
            No limitation was flagged for this run. Test a different scenario to explore operating
            margins.
          </p>
        ) : (
          <div className="mt-1.5 space-y-2.5" data-testid="simulation-recommendations">
            {recommendations.map((recommendation) => (
              <div
                key={recommendation.id}
                className="rounded-md border border-line bg-surface-raised/50 px-2.5 py-2"
              >
                <p className="text-[11px] font-semibold text-ink">{recommendation.title}</p>
                <p className="mt-1 text-[10px] leading-relaxed text-ink-muted">
                  {recommendation.detail}
                </p>
                {recommendation.tradeoff ? (
                  <p className="mt-1 text-[10px] leading-relaxed text-ink-faint">
                    Tradeoff: {recommendation.tradeoff}
                  </p>
                ) : null}
                <div className="mt-2 space-y-2">
                  {recommendation.proposedChanges.map((change) => {
                    const isGuidance = change.kind === "guidance" || !change.apply;
                    const isConfirming = confirmingChangeId === change.id;
                    const isApplying = applyingChangeId === change.id;
                    return (
                      <div
                        key={change.id}
                        data-testid={`simulation-proposal-${change.id}`}
                        className="rounded border border-line bg-surface px-2 py-2 text-[10px] leading-relaxed text-ink-muted"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-1">
                          <p className="text-[11px] font-medium text-ink">{change.title}</p>
                          <span className="rounded border border-line px-1 py-px font-mono text-[9px] uppercase text-ink-faint">
                            {isGuidance ? "Guidance" : "Catalog alternative"}
                          </span>
                        </div>
                        <p className="mt-1">
                          <span className="font-medium text-ink-muted">Current:</span>{" "}
                          {change.currentConfiguration}
                        </p>
                        <p>
                          <span className="font-medium text-ink-muted">Proposed:</span>{" "}
                          {change.proposedConfiguration}
                        </p>
                        <p className="mt-1">
                          <span className="font-medium text-ink-muted">Expected impact:</span>{" "}
                          {change.expectedImpact}
                        </p>
                        {change.tradeoffs.length > 0 ? (
                          <ul className="mt-1 space-y-0.5">
                            {change.tradeoffs.map((tradeoff) => (
                              <li key={tradeoff}>· Tradeoff: {tradeoff}</li>
                            ))}
                          </ul>
                        ) : null}
                        {change.compatibilityConsequences.length > 0 ? (
                          <ul className="mt-1 space-y-0.5">
                            {change.compatibilityConsequences.map((consequence) => (
                              <li key={consequence}>· Compatibility: {consequence}</li>
                            ))}
                          </ul>
                        ) : null}
                        <p className="mt-1 text-ink-faint">
                          New assembly cost:{" "}
                          {change.newCostUsd != null
                            ? `$${change.newCostUsd.toFixed(2)}`
                            : "Unavailable (catalog data incomplete)"}
                          {change.costDeltaUsd != null
                            ? ` (${change.costDeltaUsd >= 0 ? "+" : ""}$${change.costDeltaUsd.toFixed(2)})`
                            : ""}{" "}
                          · New assembly mass:{" "}
                          {change.newMassG != null
                            ? `${change.newMassG.toFixed(1)} g`
                            : "Unavailable (catalog mass incomplete)"}
                          {change.massDeltaG != null
                            ? ` (${change.massDeltaG >= 0 ? "+" : ""}${change.massDeltaG.toFixed(1)} g)`
                            : ""}
                        </p>
                        {!isGuidance && change.apply ? (
                          <div className="mt-2">
                            {!isConfirming ? (
                              <button
                                type="button"
                                data-testid={`simulation-propose-apply-${change.id}`}
                                onClick={() => onAskApply(change.id)}
                                className="rounded border border-accent/40 bg-accent/10 px-2 py-1 text-[10px] font-medium text-ink hover:bg-accent/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45"
                              >
                                Review &amp; apply proposed change…
                              </button>
                            ) : (
                              <div className="rounded border border-accent/35 bg-accent/[0.06] p-2">
                                <p className="text-[10px] leading-relaxed text-ink">
                                  Apply this proposed replacement to the authoritative project
                                  design? The design will be saved as a new revision and existing
                                  simulation results will be marked outdated. Nothing changes until
                                  you confirm.
                                </p>
                                <div className="mt-1.5 flex flex-wrap gap-1.5">
                                  <button
                                    type="button"
                                    data-testid="simulation-confirm-apply"
                                    disabled={isApplying}
                                    onClick={() => onConfirmApply(change)}
                                    className="rounded border border-accent/50 bg-accent/20 px-2 py-1 text-[10px] font-semibold text-ink hover:bg-accent/25 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45"
                                  >
                                    {isApplying ? "Applying…" : "Confirm apply"}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={onCancelApply}
                                    disabled={isApplying}
                                    className="rounded border border-line bg-surface-raised px-2 py-1 text-[10px] font-medium text-ink-muted hover:text-ink disabled:opacity-50"
                                  >
                                    Cancel
                                  </button>
                                </div>
                              </div>
                            )}
                          </div>
                        ) : null}
                        {applyError ? (
                          <p role="alert" className="mt-1 text-[10px] text-danger">
                            {applyError}
                          </p>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <details className="rounded-md border border-line bg-surface-raised/40 px-2.5 py-2">
        <summary className="cursor-pointer text-[11px] font-semibold text-ink">
          Calculation details, inputs &amp; assumptions
        </summary>
        <div className="mt-2 space-y-2.5 text-[10px] leading-relaxed text-ink-muted">
          <div>
            <p className="font-semibold text-ink">Outputs (SI units)</p>
            <ul className="mt-1 space-y-1">
              {run.outputs.map((output) => (
                <li key={output.id} className="flex items-start justify-between gap-2">
                  <span className="min-w-0">
                    <span className="text-ink">{output.label}:</span>{" "}
                    {formatSimulationOutput(output)}
                    {output.detail ? (
                      <span className="block text-ink-faint">{output.detail}</span>
                    ) : null}
                  </span>
                  <SourceBadge source={output.source} />
                </li>
              ))}
            </ul>
          </div>
          <div>
            <p className="font-semibold text-ink">Inputs &amp; data sources</p>
            <ul className="mt-1 space-y-1">
              {run.inputs.map((input) => (
                <li key={input.id} className="flex items-start justify-between gap-2">
                  <span className="min-w-0">
                    <span className="text-ink">{input.label}:</span>{" "}
                    {formatSimulationInput(input)}
                    {input.detail ? (
                      <span className="block text-ink-faint">{input.detail}</span>
                    ) : null}
                  </span>
                  <SourceBadge source={input.source} />
                </li>
              ))}
            </ul>
          </div>
          <div>
            <p className="font-semibold text-ink">Assumptions</p>
            <ul className="mt-1 space-y-1">
              {run.assumptions.map((assumption) => (
                <li key={assumption}>· {assumption}</li>
              ))}
            </ul>
          </div>
          <div>
            <p className="font-semibold text-ink">Known limitations</p>
            <ul className="mt-1 space-y-1">
              {run.limitations.map((limitation) => (
                <li key={limitation}>· {limitation}</li>
              ))}
            </ul>
          </div>
          {run.missingInputs.length > 0 ? (
            <div>
              <p className="font-semibold text-ink">Missing / limited inputs</p>
              <ul className="mt-1 space-y-1">
                {run.missingInputs.map((item) => (
                  <li key={item}>· {item}</li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      </details>
    </div>
  );
}
