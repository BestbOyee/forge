"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent,
} from "react";
import dynamic from "next/dynamic";
import {
  Activity,
  ArrowLeft,
  ArrowRight,
  Bot,
  Box,
  CircleAlert,
  CircleDot,
  Copy,
  Eye,
  LoaderCircle,
  Magnet,
  Move3D,
  MousePointer2,
  PanelLeft,
  Plug,
  Redo2,
  Rotate3D,
  RotateCcw,
  Save,
  SlidersHorizontal,
  Trash2,
  Undo2,
} from "lucide-react";
import type {
  StudioConnectionStatus,
  StudioDesign,
  StudioDesignChangeRecord,
  StudioSaveResult,
  StudioSaveStatus,
  StudioToolMode,
  StudioValidationIssue,
  StudioVector3,
  StudioViewPreset,
} from "@/types/studio";
import type {
  StudioProposedDesignChange,
  StudioSimulationEvaluationInput,
  StudioSimulationRun,
} from "@/types/studio-simulation";
import type { WorkflowStageId } from "@/types/workflow";
import {
  addComponentToDocument,
  createEmptyStudioDesign,
  deleteComponentFromDocument,
  duplicateComponentInDocument,
  normalizeStudioDesign,
  renameDocument,
  replaceCatalogInDocument,
  serializeStudioDocument,
  studioDocumentOf,
  summarizeStudioDesign,
  updateInstanceConfigurationInDocument,
  updateInstanceInDocument,
  type StudioDocument,
} from "@/lib/studio/design";
import {
  addConnectionToDocument,
  findConnectionPoint,
  findConnectionSnapCandidate,
  removeConnectionFromDocument,
  validateStudioConnection,
  type StudioConnectionSnapCandidate,
} from "@/lib/studio/connections";
import { analyzeStudioDesign, type StudioAnalysis } from "@/lib/studio/analysis";
import { focusBoundsForInstanceIds, quickSpatialFeedback } from "@/lib/studio/spatial";
import {
  commitStudioDocument,
  commitStudioSnapshot,
  createStudioHistory,
  redoStudioHistory,
  replaceStudioDocument,
  undoStudioHistory,
  type StudioHistory,
} from "@/lib/studio/history";
import {
  filterStudioComponents,
  getStudioCatalogComponent,
  type StudioLibraryFilterState,
  type StudioLibrarySort,
} from "@/lib/studio/library";
import { nowIso } from "@/lib/utils/id";
import { cn } from "@/lib/utils/format";
import { Button } from "@/components/ui/button";
import {
  PropertiesPanel,
  STUDIO_COMPONENT_MIME,
  StudioSaveStatusLabel,
  StudioSnapControls,
  StudioStatusBar,
  StudioSummaryMetrics,
} from "./studio-panels";
import { StudioLibraryPanel } from "./studio-library-panel";
import {
  StudioAnalysisPanel,
  StudioConnectionProposalBar,
  type StudioAnalysisTab,
  type StudioConnectionProposalView,
} from "./studio-engineering";
import type { StudioHighlightTone } from "./studio-models";
import type {
  StudioAiActiveProposalContext,
  StudioAiProposalPreview,
  StudioDesignProposal,
} from "@/types/studio-ai";
import {
  buildStudioDesignContext,
  projectContextFromProject,
  summarizeActiveProposalContext,
  type StudioAiProjectInput,
} from "@/lib/studio/ai-context";
import { applyProposalToDocument, buildProposalPreview } from "@/lib/studio/proposal";
import { StudioAiPanel } from "./studio-ai-panel";
import { StudioShortcutsDialog } from "./studio-shortcuts-dialog";
import { StudioViewportBoundary } from "./studio-viewport-boundary";
import {
  StudioSimulationEnvironment,
  type StudioSimulationRequest,
} from "./studio-simulation-environment";

const StudioScene = dynamic(
  () => import("./studio-scene").then((module) => module.StudioScene),
  {
    ssr: false,
    loading: () => <ViewportLoading />,
  },
);

export interface StudioReturnTask {
  stageId: WorkflowStageId;
  stepId: string;
  label: string;
}

export interface StudioWorkspaceProps {
  projectId: string;
  projectTitle: string;
  /** Raw saved design for this project, or null when none exists yet. */
  initialDesign: StudioDesign | null;
  returnTask: StudioReturnTask | null;
  /** Optional focus request from Blueprint or a Roadmap task. */
  focusRequest?: {
    instanceIds: string[];
    issueId: string | null;
    nonce: number;
  } | null;
  onFocusRequestHandled?: () => void;
  /** Parent registers this flush so tab changes wait for the latest save. */
  registerFlush?: (flush: (() => Promise<boolean>) | null) => void;
  onReturnToTask: () => void;
  onViewBlueprint?: () => void;
  onBackToProject: () => void;
  onSaveDesign: (design: StudioDesign) => Promise<StudioSaveResult>;
  /** Saved deterministic simulation history for this project (oldest first). */
  simulationRuns?: StudioSimulationRun[];
  onSaveSimulationRun?: (
    run: StudioSimulationRun,
  ) => Promise<{ saved: boolean; error?: string }>;
  /** External request from Blueprint to open saved simulation results. */
  simulationRequest?: StudioSimulationRequest | null;
  onSimulationRequestHandled?: () => void;
  /** Structured project details for the AI Engineering Assistant context. */
  aiProjectInput?: StudioAiProjectInput | null;
}

type PanelId = "library" | "properties" | "assistant";
type RightPanelId = "properties" | "assistant";
type WebglState = "checking" | "ok" | "unavailable";
type QuickSpatial = { overlaps: number; failures: number; warnings: number; unknown: number };
interface ConnectionDraft {
  sourceInstanceId: string;
  sourcePointId: string;
  targetInstanceId?: string;
  targetPointId?: string;
}
interface FocusRequest {
  center: StudioVector3;
  radiusCm: number;
  nonce: number;
}

const VIEW_PRESETS: { id: StudioViewPreset; label: string }[] = [
  { id: "perspective", label: "Perspective" },
  { id: "top", label: "Top" },
  { id: "front", label: "Front" },
  { id: "right", label: "Right" },
  { id: "left", label: "Left" },
];

const TOOL_MODES: {
  id: StudioToolMode;
  label: string;
  icon: typeof MousePointer2;
}[] = [
  { id: "select", label: "Select", icon: MousePointer2 },
  { id: "move", label: "Move", icon: Move3D },
  { id: "rotate", label: "Rotate", icon: Rotate3D },
];

function ViewportLoading() {
  return (
    <div
      role="status"
      aria-live="polite"
      className="flex h-full min-h-[240px] w-full flex-col items-center justify-center gap-2 bg-[#0b0d10] p-6 text-center"
    >
      <LoaderCircle className="h-5 w-5 animate-spin text-accent" aria-hidden />
      <p className="text-xs font-medium text-ink">Loading 3D viewport…</p>
      <p className="max-w-xs text-[11px] leading-relaxed text-ink-faint">
        Preparing the engineering scene and component models.
      </p>
    </div>
  );
}

function ViewportFallback() {
  return (
    <div
      role="alert"
      className="flex h-full min-h-[280px] w-full flex-col items-center justify-center gap-2 bg-[#0b0d10] p-6 text-center"
    >
      <CircleAlert className="h-5 w-5 text-warn" aria-hidden />
      <p className="text-sm font-medium text-ink">3D viewport unavailable</p>
      <p className="max-w-sm text-xs leading-relaxed text-ink-muted">
        WebGL could not start in this browser. Your saved design is unchanged. You can still add
        components and edit transforms with the numeric controls, or open FORGE in a browser with
        WebGL enabled.
      </p>
    </div>
  );
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target.isContentEditable;
}

export function StudioWorkspace({
  projectId,
  projectTitle,
  initialDesign,
  returnTask,
  focusRequest: externalFocusRequest,
  onFocusRequestHandled,
  registerFlush,
  onReturnToTask,
  onViewBlueprint,
  onBackToProject,
  onSaveDesign,
  simulationRuns,
  onSaveSimulationRun,
  simulationRequest,
  onSimulationRequestHandled,
  aiProjectInput,
}: StudioWorkspaceProps) {
  const initial = useMemo(() => {
    const normalized = normalizeStudioDesign(initialDesign, projectId);
    const design = normalized ?? createEmptyStudioDesign(projectId, projectTitle);
    return { design, saved: normalized != null };
  }, [initialDesign, projectId, projectTitle]);

  const initialDocument = useMemo(() => studioDocumentOf(initial.design), [initial.design]);
  const [history, setHistory] = useState<StudioHistory>(() =>
    createStudioHistory(initialDocument),
  );
  const historyRef = useRef(history);
  historyRef.current = history;
  const document = history.present;

  const [meta, setMeta] = useState(() => ({
    id: initial.design.id,
    version: initial.design.version,
    createdAt: initial.design.createdAt,
    revision: initial.design.revision ?? 1,
    updatedAt: initial.design.updatedAt,
  }));
  const metaRef = useRef(meta);
  metaRef.current = meta;

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [toolMode, setToolMode] = useState<StudioToolMode>("select");
  const [snapEnabled, setSnapEnabled] = useState(false);
  const [snapIncrement, setSnapIncrement] = useState(1);
  const [viewRequest, setViewRequest] = useState<{ preset: StudioViewPreset; nonce: number }>({
    preset: "perspective",
    nonce: 0,
  });
  const [previewMode, setPreviewMode] = useState(false);
  const [simulationOpen, setSimulationOpen] = useState(() => simulationRequest != null);
  const [openPanel, setOpenPanel] = useState<PanelId | null>(null);
  const [rightPanel, setRightPanel] = useState<RightPanelId>("properties");
  const [activeProposal, setActiveProposal] = useState<StudioDesignProposal | null>(null);
  const [assistantHighlightIds, setAssistantHighlightIds] = useState<string[]>([]);
  const aiPreviewActiveRef = useRef(false);
  const [webglState, setWebglState] = useState<WebglState>("checking");

  const [libraryQuery, setLibraryQuery] = useState("");
  const [libraryGroup, setLibraryGroup] = useState("all");
  const [libraryCategory, setLibraryCategory] = useState("all");
  const [libraryFilters, setLibraryFilters] = useState<StudioLibraryFilterState>({});
  const [librarySort, setLibrarySort] = useState<StudioLibrarySort>("relevance");
  const [previewComponentId, setPreviewComponentId] = useState<string | null>(null);

  const [connectionMode, setConnectionMode] = useState(false);
  const [showConnectionPoints, setShowConnectionPoints] = useState(false);
  const [connectionSnapEnabled, setConnectionSnapEnabled] = useState(true);
  const [draft, setDraft] = useState<ConnectionDraft | null>(null);
  const [selectedConnectionId, setSelectedConnectionId] = useState<string | null>(null);
  const [snapPreview, setSnapPreview] = useState<StudioConnectionSnapCandidate | null>(null);
  const snapPreviewRef = useRef<StudioConnectionSnapCandidate | null>(null);
  const [analysisOpen, setAnalysisOpen] = useState(false);
  const [analysisTab, setAnalysisTab] = useState<StudioAnalysisTab>("overview");
  const [analysis, setAnalysis] = useState<StudioAnalysis | null>(null);
  const [analysisUpdating, setAnalysisUpdating] = useState(true);
  const [analysisError, setAnalysisError] = useState<string | null>(null);
  const [quickSpatial, setQuickSpatial] = useState<QuickSpatial | null>(null);
  const [focusedIssueId, setFocusedIssueId] = useState<string | null>(null);
  const [highlightedInstanceIds, setHighlightedInstanceIds] = useState<string[]>([]);
  const [highlightTone, setHighlightTone] = useState<StudioHighlightTone | null>(null);
  const [focusRequest, setFocusRequest] = useState<FocusRequest | null>(null);
  const [adjustmentNotice, setAdjustmentNotice] = useState<string | null>(null);
  const draggingRef = useRef(false);
  const analysisRunIdRef = useRef(0);
  const analysisTimerRef = useRef<number | null>(null);

  const [savedSnapshot, setSavedSnapshot] = useState(
    initial.saved ? serializeStudioDocument(initialDocument) : "",
  );
  const [failedSnapshot, setFailedSnapshot] = useState<string | null>(null);
  const [saveState, setSaveState] = useState<"idle" | "saving" | "error">("idle");
  const [saveError, setSaveError] = useState<string | null>(null);
  const [changeSummary, setChangeSummary] = useState<StudioDesignChangeRecord | null>(null);
  const saveInFlightRef = useRef<Promise<boolean> | null>(null);
  const saveQueuedRef = useRef<Promise<boolean> | null>(null);
  const savedSnapshotRef = useRef(savedSnapshot);
  savedSnapshotRef.current = savedSnapshot;
  const touchedRef = useRef(false);
  const transformStartRef = useRef<StudioDocument | null>(null);

  const onSaveDesignRef = useRef(onSaveDesign);
  onSaveDesignRef.current = onSaveDesign;

  const currentSerialized = serializeStudioDocument(document);
  const dirty = currentSerialized !== savedSnapshot;
  const saveStatus: StudioSaveStatus =
    saveState === "saving"
      ? "saving"
      : saveState === "error"
        ? "error"
        : dirty
          ? "dirty"
          : "saved";

  const summary = useMemo(() => summarizeStudioDesign(document), [document]);
  const analysisKey = useMemo(
    () => JSON.stringify({ components: document.components, connections: document.connections }),
    [document.components, document.connections],
  );
  const results = useMemo(
    () =>
      filterStudioComponents({
        query: libraryQuery,
        groupId: libraryGroup,
        categoryId: libraryCategory,
        filters: libraryFilters,
        sort: libraryQuery.trim() ? librarySort : librarySort === "relevance" ? "name" : librarySort,
      }),
    [libraryQuery, libraryGroup, libraryCategory, libraryFilters, librarySort],
  );
  const previewComponent = previewComponentId
    ? getStudioCatalogComponent(previewComponentId)
    : null;
  const selectedInstance =
    selectedId != null
      ? document.components.find((instance) => instance.id === selectedId) ?? null
      : null;

  const aiPreviewActive = activeProposal != null;
  aiPreviewActiveRef.current = aiPreviewActive;
  const aiPreview = useMemo<StudioAiProposalPreview | null>(() => {
    if (!activeProposal) return null;
    return buildProposalPreview(activeProposal, document);
  }, [activeProposal, document]);
  const aiPreviewAnalysis = useMemo(
    () => (aiPreview ? analyzeStudioDesign(aiPreview.document) : null),
    [aiPreview],
  );
  const aiPreviewSummary = useMemo(
    () => (aiPreview ? summarizeStudioDesign(aiPreview.document) : null),
    [aiPreview],
  );
  const aiActiveProposalContext = useMemo<StudioAiActiveProposalContext | null>(() => {
    if (!activeProposal) return null;
    return summarizeActiveProposalContext(activeProposal, aiPreview?.document.components);
  }, [activeProposal, aiPreview]);
  const aiInstanceCatalog = useMemo(() => {
    const map: Record<string, string> = {};
    for (const component of document.components) map[component.id] = component.catalogComponentId;
    for (const component of aiPreview?.document.components ?? []) {
      map[component.id] = component.catalogComponentId;
    }
    return map;
  }, [document.components, aiPreview]);
  const aiProposalConflict =
    activeProposal && meta.revision !== activeProposal.baseRevision
      ? `The design changed to revision ${meta.revision} after this proposal was created for revision ${activeProposal.baseRevision}. Reject it or ask the assistant to refine the proposal before applying.`
      : null;

  useEffect(() => {
    let cancelled = false;
    const frame = window.requestAnimationFrame(() => {
      if (cancelled) return;
      try {
        const canvas = window.document.createElement("canvas");
        const gl =
          canvas.getContext("webgl2") ??
          canvas.getContext("webgl") ??
          canvas.getContext("experimental-webgl");
        if (gl) {
          const context = gl as WebGLRenderingContext;
          const extension = context.getExtension("WEBGL_lose_context");
          extension?.loseContext();
          setWebglState("ok");
        } else {
          setWebglState("unavailable");
        }
      } catch {
        setWebglState("unavailable");
      }
    });
    return () => {
      cancelled = true;
      window.cancelAnimationFrame(frame);
    };
  }, []);

  function applyHistory(next: StudioHistory) {
    historyRef.current = next;
    setHistory(next);
  }

  const cancelPendingAnalysis = useCallback(() => {
    if (analysisTimerRef.current != null) {
      window.clearTimeout(analysisTimerRef.current);
      analysisTimerRef.current = null;
    }
    analysisRunIdRef.current += 1;
    setAnalysisUpdating(true);
  }, []);

  const scheduleAnalysis = useCallback((delayMs: number) => {
    if (analysisTimerRef.current != null) {
      window.clearTimeout(analysisTimerRef.current);
      analysisTimerRef.current = null;
    }
    const runId = analysisRunIdRef.current + 1;
    analysisRunIdRef.current = runId;
    setAnalysisUpdating(true);
    setAnalysisError(null);
    analysisTimerRef.current = window.setTimeout(() => {
      analysisTimerRef.current = null;
      if (runId !== analysisRunIdRef.current) return;
      if (draggingRef.current) return;
      const target = historyRef.current.present;
      try {
        const result = analyzeStudioDesign(target);
        if (runId !== analysisRunIdRef.current) return;
        setAnalysis(result);
        setAnalysisError(null);
        setAnalysisUpdating(false);
        setQuickSpatial(null);
      } catch (caught) {
        if (runId !== analysisRunIdRef.current) return;
        const message =
          caught instanceof Error && caught.message
            ? caught.message
            : "FORGE could not evaluate this design.";
        setAnalysisError(message);
        setAnalysisUpdating(false);
        setQuickSpatial(null);
      }
    }, Math.max(0, delayMs));
  }, []);

  // Re-run full engineering analysis after design changes, debounced. While a
  // drag is active only lightweight spatial feedback runs; the drag end
  // handler schedules the complete validation.
  useEffect(() => {
    if (draggingRef.current) {
      cancelPendingAnalysis();
      return;
    }
    scheduleAnalysis(140);
  }, [analysisKey, cancelPendingAnalysis, scheduleAnalysis]);

  useEffect(() => {
    return () => {
      if (analysisTimerRef.current != null) {
        window.clearTimeout(analysisTimerRef.current);
        analysisTimerRef.current = null;
      }
      analysisRunIdRef.current += 1;
    };
  }, []);

  function updatePresent(updater: (current: typeof document) => typeof document) {
    const current = historyRef.current;
    const nextDocument = updater(current.present);
    if (nextDocument === current.present) return;
    applyHistory(replaceStudioDocument(current, nextDocument));
    touchedRef.current = true;
  }

  const saveNowRef = useRef<() => Promise<boolean>>(() => Promise.resolve(true));

  async function performSave(): Promise<boolean> {
    const doc = historyRef.current.present;
    const snapshotSerialized = serializeStudioDocument(doc);
    if (!touchedRef.current && snapshotSerialized === savedSnapshotRef.current) {
      return true;
    }
    const currentMeta = metaRef.current;
    let lastAnalysis: StudioAnalysis["snapshot"] | undefined;
    try {
      lastAnalysis = analyzeStudioDesign(doc).snapshot;
    } catch {
      lastAnalysis = undefined;
    }
    const design: StudioDesign = {
      id: currentMeta.id,
      projectId,
      name: doc.name.trim() || "Untitled assembly",
      version: currentMeta.version,
      createdAt: currentMeta.createdAt,
      updatedAt: nowIso(),
      components: doc.components,
      connections: doc.connections,
      ...(doc.description?.trim() ? { description: doc.description } : {}),
      ...(doc.groups && doc.groups.length > 0 ? { groups: doc.groups } : {}),
      ...(lastAnalysis ? { lastAnalysis } : {}),
    };
    setSaveState("saving");
    setSaveError(null);
    try {
      const result = await onSaveDesignRef.current(design);
      if (result.saved) {
        if (result.design) {
          const nextMeta = {
            id: result.design.id,
            version: result.design.version,
            createdAt: result.design.createdAt,
            revision: result.design.revision ?? currentMeta.revision,
            updatedAt: result.design.updatedAt,
          };
          metaRef.current = nextMeta;
          setMeta(nextMeta);
        }
        savedSnapshotRef.current = snapshotSerialized;
        setSavedSnapshot(snapshotSerialized);
        setFailedSnapshot(null);
        setSaveError(null);
        setSaveState("idle");
        if (result.change !== undefined) setChangeSummary(result.change);
        if (serializeStudioDocument(historyRef.current.present) === snapshotSerialized) {
          touchedRef.current = false;
        }
        return true;
      }
      const message =
        result.error ??
        "FORGE could not save this design. Your previous saved version is unchanged.";
      setSaveError(message);
      setFailedSnapshot(snapshotSerialized);
      setSaveState("error");
      return false;
    } catch (caught) {
      const message =
        caught instanceof Error && caught.message
          ? caught.message
          : "FORGE could not save this design. Your previous saved version is unchanged.";
      setSaveError(message);
      setFailedSnapshot(snapshotSerialized);
      setSaveState("error");
      return false;
    }
  }

  /** Serialize saves so autosave and an immediate tab-change flush cannot race. */
  async function saveNow(): Promise<boolean> {
    if (saveInFlightRef.current) {
      if (saveQueuedRef.current) return saveQueuedRef.current;
      const queued = saveInFlightRef.current.then(() => saveNow());
      saveQueuedRef.current = queued;
      try {
        return await queued;
      } finally {
        if (saveQueuedRef.current === queued) saveQueuedRef.current = null;
      }
    }
    const promise = performSave();
    saveInFlightRef.current = promise;
    try {
      return await promise;
    } finally {
      if (saveInFlightRef.current === promise) saveInFlightRef.current = null;
    }
  }
  saveNowRef.current = saveNow;

  const simulationDesign = useMemo<StudioSimulationEvaluationInput["design"]>(
    () => ({
      id: meta.id,
      revision: meta.revision,
      updatedAt: meta.updatedAt,
      components: document.components,
      connections: document.connections,
    }),
    [meta.id, meta.revision, meta.updatedAt, document.components, document.connections],
  );

  async function resolveDesignForSimulation(): Promise<
    StudioSimulationEvaluationInput["design"] | null
  > {
    if (dirty || touchedRef.current) {
      const saved = await saveNow();
      if (!saved) return null;
    }
    const currentMeta = metaRef.current;
    const currentDoc = historyRef.current.present;
    return {
      id: currentMeta.id,
      revision: currentMeta.revision,
      updatedAt: currentMeta.updatedAt,
      components: currentDoc.components,
      connections: currentDoc.connections,
    };
  }

  function handleInspectFromSimulation(instanceId: string) {
    setSimulationOpen(false);
    setToolMode("select");
    setSelectedId(instanceId);
    scheduleAnalysis(0);
  }

  async function handleApplySimulationChange(
    change: StudioProposedDesignChange,
  ): Promise<{ applied: boolean; error?: string }> {
    if (!change.apply) {
      return { applied: false, error: "This guidance has no automatic design change to apply." };
    }
    const current = historyRef.current;
    const next = replaceCatalogInDocument(
      current.present,
      change.apply.instanceId,
      change.apply.catalogComponentId,
    );
    if (!next) {
      return {
        applied: false,
        error: "FORGE could not apply this component replacement to the current assembly.",
      };
    }
    applyHistory(commitStudioDocument(current, next));
    touchedRef.current = true;
    setSelectedId(change.apply.instanceId);
    setSelectedConnectionId(null);
    setConnectionMode(false);
    setDraft(null);
    setAdjustmentNotice(
      "Simulation proposal applied after confirmation. BOM, budget, checks, and build tasks update on save.",
    );
    clearEngineeringSelection();
    setSimulationOpen(false);
    const saved = await saveNow();
    if (!saved) {
      return {
        applied: false,
        error: "The replacement is in the editor, but saving failed. Retry Save design.",
      };
    }
    return { applied: true };
  }

  // Debounced autosave after the student stops making changes.
  useEffect(() => {
    if (!dirty || saveState === "saving" || !touchedRef.current) return;
    if (failedSnapshot !== null && failedSnapshot === currentSerialized) return;
    const timer = window.setTimeout(() => {
      void saveNowRef.current();
    }, 650);
    return () => window.clearTimeout(timer);
    // saveNow reads the latest state through refs; the serialized document drives scheduling.
  }, [dirty, currentSerialized, failedSnapshot, saveState]);

  // Warn before closing the tab when changes are not saved yet.
  const shouldWarnUnload = dirty && touchedRef.current;
  useEffect(() => {
    if (!shouldWarnUnload) return;
    function handleBeforeUnload(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = "";
    }
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [shouldWarnUnload, currentSerialized]);

  // Flush a pending edit when the student switches project sections.
  const latestRef = useRef({
    dirty,
    saveState,
    touched: touchedRef.current,
    document,
    meta,
  });
  latestRef.current = {
    dirty,
    saveState,
    touched: touchedRef.current,
    document,
    meta,
  };
  useEffect(() => {
    if (!registerFlush) return;
    registerFlush(() => saveNowRef.current());
    return () => registerFlush(null);
  }, [registerFlush]);

  // Flush a pending edit when the Studio unmounts without a registered parent flush.
  useEffect(() => {
    return () => {
      const latest = latestRef.current;
      if (!latest.touched || !latest.dirty) return;
      void saveNowRef.current();
    };
    // Flush only when leaving the Studio; the latest values come from refs.
  }, []);

  // Locate components requested by Blueprint or a Roadmap task.
  useEffect(() => {
    if (!externalFocusRequest) return;
    const validIds = externalFocusRequest.instanceIds.filter((id) =>
      historyRef.current.present.components.some((component) => component.id === id),
    );
    if (validIds.length > 0) {
      setSelectedId(validIds[0]);
      setSelectedConnectionId(null);
      setFocusedIssueId(null);
      setDraft(null);
      setConnectionMode(false);
      setSnapPreview(null);
      snapPreviewRef.current = null;
      setToolMode("select");
      setOpenPanel("properties");
      focusInstances(validIds, "warning");
    }
    onFocusRequestHandled?.();
    // Only a new external request should move the camera.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [externalFocusRequest?.nonce]);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (isEditableTarget(event.target)) return;
      if (aiPreviewActiveRef.current) return;
      if (!(event.metaKey || event.ctrlKey)) return;
      const key = event.key.toLowerCase();
      if (key === "z" && !event.shiftKey) {
        event.preventDefault();
        handleUndo();
      } else if ((key === "z" && event.shiftKey) || key === "y") {
        event.preventDefault();
        handleRedo();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
    // Handlers read the latest history through the ref.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function handleUndo() {
    if (aiPreviewActiveRef.current) return;
    const current = historyRef.current;
    const next = undoStudioHistory(current);
    if (next === current) return;
    applyHistory(next);
    touchedRef.current = true;
    setAdjustmentNotice(null);
  }

  function handleRedo() {
    if (aiPreviewActiveRef.current) return;
    const current = historyRef.current;
    const next = redoStudioHistory(current);
    if (next === current) return;
    applyHistory(next);
    touchedRef.current = true;
    setAdjustmentNotice(null);
  }

  function clearEngineeringSelection() {
    setSelectedConnectionId(null);
    setFocusedIssueId(null);
    setHighlightedInstanceIds([]);
    setHighlightTone(null);
    setSnapPreview(null);
    snapPreviewRef.current = null;
  }

  function handleAddComponent(catalogComponentId: string) {
    if (aiPreviewActiveRef.current) return;
    if (!getStudioCatalogComponent(catalogComponentId)) return;
    const current = historyRef.current;
    const result = addComponentToDocument(current.present, catalogComponentId);
    if (!result) return;
    applyHistory(commitStudioDocument(current, result.document));
    touchedRef.current = true;
    setSelectedId(result.instanceId);
    if (!connectionMode) setDraft(null);
    setAdjustmentNotice(null);
    clearEngineeringSelection();
    if (
      typeof window !== "undefined" &&
      window.matchMedia("(max-width: 1023px)").matches
    ) {
      setRightPanel("properties");
      setOpenPanel("properties");
    }
  }

  function handleDuplicate() {
    if (aiPreviewActiveRef.current) return;
    if (!selectedId) return;
    const current = historyRef.current;
    const result = duplicateComponentInDocument(current.present, selectedId);
    if (!result) return;
    applyHistory(commitStudioDocument(current, result.document));
    touchedRef.current = true;
    setSelectedId(result.instanceId);
    setConnectionMode(false);
    setDraft(null);
    setAdjustmentNotice(null);
    clearEngineeringSelection();
  }

  function handleDelete() {
    if (aiPreviewActiveRef.current) return;
    if (!selectedId) return;
    const current = historyRef.current;
    const next = deleteComponentFromDocument(current.present, selectedId);
    if (!next) return;
    applyHistory(commitStudioDocument(current, next));
    touchedRef.current = true;
    setSelectedId(null);
    setConnectionMode(false);
    setDraft(null);
    setAdjustmentNotice(null);
    clearEngineeringSelection();
  }

  function handleReplaceComponent(instanceId: string, catalogComponentId: string) {
    if (aiPreviewActiveRef.current) return;
    const current = historyRef.current;
    const next = replaceCatalogInDocument(current.present, instanceId, catalogComponentId);
    if (!next) return;
    applyHistory(commitStudioDocument(current, next));
    touchedRef.current = true;
    setSelectedId(instanceId);
    setSelectedConnectionId(null);
    setConnectionMode(false);
    setDraft(null);
    setAdjustmentNotice("Component replaced. BOM, budget, checks, and build tasks update on save.");
    clearEngineeringSelection();
  }

  function handleTransformStart() {
    if (aiPreviewActiveRef.current) return;
    transformStartRef.current = historyRef.current.present;
    draggingRef.current = true;
    cancelPendingAnalysis();
    setQuickSpatial(null);
    setSnapPreview(null);
    snapPreviewRef.current = null;
    setFocusedIssueId(null);
    setHighlightedInstanceIds([]);
    setHighlightTone(null);
    setAdjustmentNotice(null);
  }

  function handleTransformLive(
    instanceId: string,
    patch: { position?: StudioVector3; rotation?: StudioVector3 },
  ) {
    if (aiPreviewActiveRef.current) return;
    updatePresent((current) => updateInstanceInDocument(current, instanceId, patch) ?? current);
    if (!draggingRef.current) return;
    const latest = historyRef.current.present;
    const quick = quickSpatialFeedback(latest);
    setQuickSpatial({
      overlaps: quick.overlaps,
      failures: quick.failures,
      warnings: quick.warnings,
      unknown: quick.unknown,
    });
    if (connectionSnapEnabled) {
      const candidate = findConnectionSnapCandidate(latest, instanceId, patch, {
        thresholdCm: 10,
        allowUnknown: true,
      });
      snapPreviewRef.current = candidate;
      setSnapPreview(candidate);
    } else {
      snapPreviewRef.current = null;
      setSnapPreview(null);
    }
  }

  function handleTransformEnd(
    instanceId: string,
    patch?: { position: StudioVector3; rotation: StudioVector3 },
  ) {
    if (aiPreviewActiveRef.current) return;
    const start = transformStartRef.current;
    transformStartRef.current = null;
    if (instanceId && patch) {
      updatePresent(
        (current) => updateInstanceInDocument(current, instanceId, patch) ?? current,
      );
      const candidate = snapPreviewRef.current;
      if (
        connectionSnapEnabled &&
        candidate &&
        candidate.movingInstanceId === instanceId &&
        candidate.validation.status !== "incompatible"
      ) {
        updatePresent(
          (current) =>
            updateInstanceInDocument(current, instanceId, candidate.snappedPose) ?? current,
        );
      }
    }
    setSnapPreview(null);
    snapPreviewRef.current = null;
    draggingRef.current = false;
    setQuickSpatial(null);
    if (start) {
      const current = historyRef.current;
      const next = commitStudioSnapshot(current, start);
      if (next !== current) applyHistory(next);
    }
    // Run the complete validation immediately after a transform completes.
    scheduleAnalysis(0);
  }

  function handleDesignNameChange(name: string) {
    if (aiPreviewActiveRef.current) return;
    updatePresent((current) => renameDocument(current, name));
  }

  function cancelConnectionMode() {
    setConnectionMode(false);
    setDraft(null);
    setSnapPreview(null);
    snapPreviewRef.current = null;
  }

  function handleToggleConnectionMode() {
    if (connectionMode) {
      cancelConnectionMode();
      return;
    }
    setConnectionMode(true);
    setSelectedConnectionId(null);
    setFocusedIssueId(null);
    setHighlightedInstanceIds([]);
    setHighlightTone(null);
    setDraft(null);
    setSnapPreview(null);
    snapPreviewRef.current = null;
  }

  function handleStartConnectionFromPoint(instanceId: string, pointId: string) {
    const doc = historyRef.current.present;
    const instance = doc.components.find((item) => item.id === instanceId);
    if (!instance || !findConnectionPoint(instance, pointId)) return;
    setConnectionMode(true);
    setSelectedConnectionId(null);
    setFocusedIssueId(null);
    setHighlightedInstanceIds([]);
    setHighlightTone(null);
    setSelectedId(instanceId);
    setDraft({ sourceInstanceId: instanceId, sourcePointId: pointId });
    setSnapPreview(null);
    snapPreviewRef.current = null;
    setToolMode("select");
  }

  function handleConnectionPointClick(instanceId: string, pointId: string) {
    if (previewMode) return;
    const doc = historyRef.current.present;
    const instance = doc.components.find((item) => item.id === instanceId);
    if (!instance || !findConnectionPoint(instance, pointId)) return;
    if (!connectionMode || !draft) {
      handleStartConnectionFromPoint(instanceId, pointId);
      return;
    }
    const draftSource = doc.components.find((item) => item.id === draft.sourceInstanceId);
    if (!draftSource || !findConnectionPoint(draftSource, draft.sourcePointId)) {
      handleStartConnectionFromPoint(instanceId, pointId);
      return;
    }
    if (instanceId === draft.sourceInstanceId) {
      setDraft({ sourceInstanceId: instanceId, sourcePointId: pointId });
      setSelectedId(instanceId);
      return;
    }
    setDraft({
      ...draft,
      targetInstanceId: instanceId,
      targetPointId: pointId,
    });
  }

  function handleChooseAnotherPoint() {
    if (!draft) return;
    setDraft({ sourceInstanceId: draft.sourceInstanceId, sourcePointId: draft.sourcePointId });
    setSelectedId(draft.sourceInstanceId);
  }

  function handleConfirmConnection() {
    if (aiPreviewActiveRef.current) return;
    if (!draft || !draft.targetInstanceId || !draft.targetPointId) return;
    const current = historyRef.current;
    const result = addConnectionToDocument(current.present, {
      sourceInstanceId: draft.sourceInstanceId,
      sourcePointId: draft.sourcePointId,
      targetInstanceId: draft.targetInstanceId,
      targetPointId: draft.targetPointId,
    });
    if (!result.ok || !result.connection) return;
    applyHistory(commitStudioDocument(current, result.document));
    touchedRef.current = true;
    setDraft(null);
    setConnectionMode(false);
    setSnapPreview(null);
    snapPreviewRef.current = null;
    setSelectedId(null);
    setSelectedConnectionId(result.connection.id);
    setFocusedIssueId(null);
    setHighlightedInstanceIds([]);
    setHighlightTone(null);
    setAdjustmentNotice(null);
  }

  function focusInstances(instanceIds: ReadonlyArray<string>, tone: StudioHighlightTone) {
    const bounds = focusBoundsForInstanceIds(historyRef.current.present.components, instanceIds);
    setHighlightedInstanceIds([...instanceIds]);
    setHighlightTone(tone);
    if (bounds) {
      setFocusRequest((current) => ({
        center: bounds.center,
        radiusCm: bounds.radiusCm,
        nonce: (current?.nonce ?? 0) + 1,
      }));
    }
  }

  function handleSelectConnection(connectionId: string, focus = false) {
    const doc = historyRef.current.present;
    const connection = doc.connections.find((item) => item.id === connectionId);
    if (!connection) return;
    setSelectedConnectionId(connection.id);
    setSelectedId(null);
    setDraft(null);
    setConnectionMode(false);
    setSnapPreview(null);
    snapPreviewRef.current = null;
    setFocusedIssueId(null);
    if (focus) {
      focusInstances([connection.sourceInstanceId, connection.targetInstanceId], "connection");
    } else {
      setHighlightedInstanceIds([]);
      setHighlightTone(null);
    }
  }

  function handleSelectInstanceFromConnection(instanceId: string) {
    setSelectedId(instanceId);
    setSelectedConnectionId(null);
    setFocusedIssueId(null);
    setHighlightedInstanceIds([]);
    setHighlightTone(null);
  }

  function handleCloseConnectionSelection() {
    setSelectedConnectionId(null);
    setFocusedIssueId(null);
    setHighlightedInstanceIds([]);
    setHighlightTone(null);
    setOpenPanel(null);
  }

  function handleRemoveConnection(connectionId: string) {
    if (aiPreviewActiveRef.current) return;
    const current = historyRef.current;
    const next = removeConnectionFromDocument(current.present, connectionId);
    if (!next) return;
    const committed = commitStudioDocument(current, next);
    if (committed === current) return;
    applyHistory(committed);
    touchedRef.current = true;
    setSelectedConnectionId(null);
    setFocusedIssueId(null);
    setHighlightedInstanceIds([]);
    setHighlightTone(null);
    setDraft(null);
    setConnectionMode(false);
    setSnapPreview(null);
    snapPreviewRef.current = null;
    setAdjustmentNotice(null);
  }

  function handleClearanceCommit(instanceId: string, value: number | null) {
    if (aiPreviewActiveRef.current) return;
    const current = historyRef.current;
    const next = updateInstanceConfigurationInDocument(
      current.present,
      instanceId,
      "requiredClearanceCm",
      value,
    );
    if (!next) return;
    const committed = commitStudioDocument(current, next);
    if (committed === current) return;
    applyHistory(committed);
    touchedRef.current = true;
    setAdjustmentNotice(null);
    setFocusedIssueId(null);
    setHighlightedInstanceIds([]);
    setHighlightTone(null);
  }

  function handleFocusIssue(issue: StudioValidationIssue) {
    setAnalysisOpen(true);
    setAnalysisTab("issues");
    setFocusedIssueId(issue.id);
    setSelectedConnectionId(null);
    setDraft(null);
    setConnectionMode(false);
    setSnapPreview(null);
    snapPreviewRef.current = null;
    setToolMode("select");
    setSelectedId(issue.affectedInstanceIds[0] ?? null);
    const tone: StudioHighlightTone =
      issue.status === "fail" ? "fail" : issue.status === "warning" ? "warning" : "unknown";
    focusInstances(issue.affectedInstanceIds, tone);
  }

  function handleReturnToSelection() {
    setFocusedIssueId(null);
    setHighlightedInstanceIds([]);
    setHighlightTone(null);
    setAssistantHighlightIds([]);
  }

  function handleApplyAdjustment(issue: StudioValidationIssue) {
    if (aiPreviewActiveRef.current) return;
    const adjustment = issue.proposedAdjustment;
    if (!adjustment) return;
    const current = historyRef.current;
    const next = updateInstanceInDocument(current.present, adjustment.instanceId, {
      ...(adjustment.position ? { position: adjustment.position } : {}),
      ...(adjustment.rotation ? { rotation: adjustment.rotation } : {}),
    });
    if (!next) return;
    const committed = commitStudioDocument(current, next);
    if (committed === current) return;
    applyHistory(committed);
    touchedRef.current = true;
    setSelectedId(adjustment.instanceId);
    setSelectedConnectionId(null);
    setFocusedIssueId(null);
    setHighlightedInstanceIds([]);
    setHighlightTone(null);
    setAdjustmentNotice(`Applied suggested adjustment: ${adjustment.label}.`);
  }

  const buildAiRequestContexts = useCallback(() => {
    const doc = historyRef.current.present;
    const currentMeta = metaRef.current;
    const currentAnalysis = analyzeStudioDesign(doc);
    const project = aiProjectInput ?? {
      id: projectId,
      title: projectTitle,
      description: "",
      originalIdea: "",
      objective: "",
      discipline: "robotics-electronics" as const,
      experienceLevel: "beginner",
      budget: null,
      desiredOutcome: "",
      availableTools: [],
      availableMaterials: [],
      availableTime: null,
    };
    const designContext = buildStudioDesignContext({
      design: {
        id: currentMeta.id,
        projectId,
        name: doc.name.trim() || "Untitled assembly",
        description: doc.description,
        revision: currentMeta.revision,
        updatedAt: currentMeta.updatedAt,
      },
      document: doc,
      project,
      analysis: currentAnalysis,
      simulationRuns: simulationRuns ?? [],
    });
    return {
      designContext,
      projectContext: projectContextFromProject(project),
    };
  }, [aiProjectInput, projectId, projectTitle, simulationRuns]);

  function handleToggleAssistant() {
    if (rightPanel === "assistant") {
      setRightPanel("properties");
      setOpenPanel((current) => (current === "assistant" ? null : current));
      return;
    }
    setPreviewMode(false);
    setSimulationOpen(false);
    setRightPanel("assistant");
    if (
      typeof window !== "undefined" &&
      window.matchMedia("(max-width: 1023px)").matches
    ) {
      setOpenPanel("assistant");
    }
  }

  function handleReceiveAiProposal(proposal: StudioDesignProposal) {
    if (proposal.mode !== "replace" && proposal.mode !== "modify") return;
    const preview = buildProposalPreview(proposal, historyRef.current.present);
    setPreviewMode(false);
    setSimulationOpen(false);
    setActiveProposal(proposal);
    setAssistantHighlightIds([]);
    setSelectedId(null);
    setSelectedConnectionId(null);
    setFocusedIssueId(null);
    setHighlightedInstanceIds([]);
    setHighlightTone(null);
    setDraft(null);
    setConnectionMode(false);
    setSnapPreview(null);
    snapPreviewRef.current = null;
    setToolMode("select");
    setAdjustmentNotice(null);
    setAnalysisOpen(false);
    const focusIds =
      preview.changedInstanceIds.length > 0
        ? preview.changedInstanceIds
        : preview.document.components.map((component) => component.id);
    const bounds = focusBoundsForInstanceIds(preview.document.components, focusIds);
    if (bounds) {
      setFocusRequest((current) => ({
        center: bounds.center,
        radiusCm: bounds.radiusCm,
        nonce: (current?.nonce ?? 0) + 1,
      }));
    }
  }

  async function handleAiApplyProposal(
    selectedOperationIds?: string[],
  ): Promise<{ ok: boolean; error?: string }> {
    const proposal = activeProposal;
    if (!proposal) {
      return { ok: false, error: "There is no active AI proposal to apply." };
    }
    const currentMeta = metaRef.current;
    if (currentMeta.revision !== proposal.baseRevision) {
      return {
        ok: false,
        error: `The design changed to revision ${currentMeta.revision} after this proposal was created for revision ${proposal.baseRevision}. Ask the assistant to refine the proposal before applying it.`,
      };
    }
    const current = historyRef.current;
    const applied = applyProposalToDocument(current.present, proposal, selectedOperationIds);
    if (!applied.ok || !applied.document) {
      return {
        ok: false,
        error:
          applied.errors.join(" ") ||
          "The proposal could not be applied. The design was not changed.",
      };
    }
    applyHistory(commitStudioDocument(current, applied.document));
    touchedRef.current = true;
    setActiveProposal(null);
    setAssistantHighlightIds([]);
    setSelectedId(null);
    setSelectedConnectionId(null);
    setFocusedIssueId(null);
    setHighlightedInstanceIds([]);
    setHighlightTone(null);
    setDraft(null);
    setConnectionMode(false);
    setSnapPreview(null);
    snapPreviewRef.current = null;
    setToolMode("select");
    setAdjustmentNotice(null);
    setOpenPanel((currentPanel) => (currentPanel === "assistant" ? null : currentPanel));
    scheduleAnalysis(0);
    const saved = await saveNow();
    if (!saved) {
      return {
        ok: false,
        error: "The proposal is applied in the editor, but saving failed. Retry Save design.",
      };
    }
    return { ok: true };
  }

  function handleAiRejectProposal() {
    setActiveProposal(null);
    setAssistantHighlightIds([]);
    setSelectedId((current) =>
      current && historyRef.current.present.components.some((component) => component.id === current)
        ? current
        : null,
    );
    setSelectedConnectionId(null);
    setDraft(null);
    setConnectionMode(false);
    setSnapPreview(null);
    snapPreviewRef.current = null;
  }

  function handleAiInspectInstance(instanceId: string) {
    const sourceComponents = aiPreview
      ? aiPreview.document.components
      : historyRef.current.present.components;
    if (!sourceComponents.some((component) => component.id === instanceId)) return;
    setSelectedId(instanceId);
    setSelectedConnectionId(null);
    setFocusedIssueId(null);
    setDraft(null);
    setConnectionMode(false);
    setSnapPreview(null);
    snapPreviewRef.current = null;
    setToolMode("select");
    setHighlightedInstanceIds([]);
    setHighlightTone(null);
    setAssistantHighlightIds([instanceId]);
    const bounds = focusBoundsForInstanceIds(sourceComponents, [instanceId]);
    if (bounds) {
      setFocusRequest((current) => ({
        center: bounds.center,
        radiusCm: bounds.radiusCm,
        nonce: (current?.nonce ?? 0) + 1,
      }));
    }
  }

  function handleAiHighlightInstances(instanceIds: string[]) {
    const unique = Array.from(new Set(instanceIds)).slice(0, 20);
    setAssistantHighlightIds(unique);
    if (unique.length > 0) {
      setFocusedIssueId(null);
      setHighlightedInstanceIds([]);
      setHighlightTone(null);
    }
  }

  function handleClearAiHighlight() {
    setAssistantHighlightIds([]);
  }

  function handleDragStart(event: DragEvent<HTMLElement>, componentId: string) {
    event.dataTransfer.setData(STUDIO_COMPONENT_MIME, componentId);
    event.dataTransfer.setData("text/plain", componentId);
    event.dataTransfer.effectAllowed = "copy";
  }

  function handleDragOver(event: DragEvent<HTMLDivElement>) {
    if (previewMode || aiPreviewActiveRef.current) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "copy";
  }

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    if (previewMode || aiPreviewActiveRef.current) return;
    const componentId =
      event.dataTransfer.getData(STUDIO_COMPONENT_MIME) ||
      event.dataTransfer.getData("text/plain");
    if (componentId) handleAddComponent(componentId);
  }

  function setViewPreset(preset: StudioViewPreset) {
    setViewRequest((current) => ({ preset, nonce: current.nonce + 1 }));
  }

  const handleSceneSelect = useCallback(
    (id: string | null) => {
      if (previewMode) return;
      if (id === null) {
        setSelectedId(null);
        setSelectedConnectionId(null);
        setFocusedIssueId(null);
        setHighlightedInstanceIds([]);
        setHighlightTone(null);
        return;
      }
      setSelectedId(id);
      if (!connectionMode) {
        setSelectedConnectionId(null);
        setFocusedIssueId(null);
        setHighlightedInstanceIds([]);
        setHighlightTone(null);
      }
    },
    [previewMode, connectionMode],
  );

  function togglePreviewMode() {
    if (aiPreviewActiveRef.current) return;
    setPreviewMode((current) => {
      const next = !current;
      if (next) {
        setOpenPanel(null);
        setAnalysisOpen(false);
        setConnectionMode(false);
        setDraft(null);
        setSnapPreview(null);
        snapPreviewRef.current = null;
      }
      return next;
    });
  }

  useEffect(() => {
    function handleEscape(event: KeyboardEvent) {
      if (event.key !== "Escape" || isEditableTarget(event.target)) return;
      if (draft || connectionMode) {
        setConnectionMode(false);
        setDraft(null);
        setSnapPreview(null);
        snapPreviewRef.current = null;
        return;
      }
      if (
        focusedIssueId ||
        highlightedInstanceIds.length > 0 ||
        assistantHighlightIds.length > 0
      ) {
        setFocusedIssueId(null);
        setHighlightedInstanceIds([]);
        setHighlightTone(null);
        setAssistantHighlightIds([]);
        return;
      }
      if (selectedConnectionId) {
        setSelectedConnectionId(null);
      }
    }
    window.addEventListener("keydown", handleEscape);
    return () => window.removeEventListener("keydown", handleEscape);
  }, [
    draft,
    connectionMode,
    focusedIssueId,
    highlightedInstanceIds.length,
    assistantHighlightIds.length,
    selectedConnectionId,
  ]);

  const canUndo = history.past.length > 0;
  const canRedo = history.future.length > 0;
  const designName = document.name.trim() || "Untitled assembly";

  const selectedConnection = selectedConnectionId
    ? document.connections.find((connection) => connection.id === selectedConnectionId) ?? null
    : null;
  const currentAnalysis = analysis && !analysisUpdating && !analysisError ? analysis : null;
  const componentNames = useMemo(() => {
    const names: Record<string, string> = {};
    for (const instance of document.components) {
      const catalog = getStudioCatalogComponent(instance.catalogComponentId);
      names[instance.id] = catalog?.name ?? instance.id;
    }
    return names;
  }, [document.components]);
  const selectedConnectionAnalysis =
    selectedConnection && currentAnalysis
      ? currentAnalysis.connections.find(
          (item) => item.connectionId === selectedConnection.id,
        ) ?? null
      : null;
  const componentIssues = useMemo(
    () =>
      selectedInstance && currentAnalysis
        ? currentAnalysis.issues.filter((issue) =>
            issue.affectedInstanceIds.includes(selectedInstance.id),
          )
        : [],
    [selectedInstance, currentAnalysis],
  );
  const connectionStatuses = useMemo(() => {
    const statuses: Record<string, StudioConnectionStatus | "invalid"> = {};
    if (currentAnalysis) {
      for (const item of currentAnalysis.connections) {
        statuses[item.connectionId] = item.status;
      }
    }
    return statuses;
  }, [currentAnalysis]);
  const draftSourceInstance =
    draft != null
      ? document.components.find((item) => item.id === draft.sourceInstanceId) ?? null
      : null;
  const draftSourcePoint =
    draft && draftSourceInstance
      ? findConnectionPoint(draftSourceInstance, draft.sourcePointId) ?? null
      : null;
  const draftTargetInstance =
    draft?.targetInstanceId != null
      ? document.components.find((item) => item.id === draft.targetInstanceId) ?? null
      : null;
  const draftTargetPoint =
    draft && draftTargetInstance && draft.targetPointId
      ? findConnectionPoint(draftTargetInstance, draft.targetPointId) ?? null
      : null;
  const draftValidation = useMemo(() => {
    if (!draftSourceInstance || !draftSourcePoint || !draftTargetInstance || !draftTargetPoint) {
      return null;
    }
    return validateStudioConnection({
      sourceInstance: draftSourceInstance,
      targetInstance: draftTargetInstance,
      sourcePoint: draftSourcePoint,
      targetPoint: draftTargetPoint,
      existingConnections: document.connections,
    });
  }, [draftSourceInstance, draftSourcePoint, draftTargetInstance, draftTargetPoint, document.connections]);
  const draftProposal: StudioConnectionProposalView | null =
    draft && draftSourceInstance && draftSourcePoint
      ? {
          sourceInstanceName: componentNames[draftSourceInstance.id] ?? draftSourceInstance.id,
          sourcePointName: draftSourcePoint.name,
          sourcePointType: draftSourcePoint.type,
          ...(draftTargetInstance && draftTargetPoint
            ? {
                targetInstanceName: componentNames[draftTargetInstance.id] ?? draftTargetInstance.id,
                targetPointName: draftTargetPoint.name,
              }
            : {}),
          validation: draftValidation,
        }
      : null;
  const visiblePointInstanceIds = useMemo(() => {
    if (previewMode) return [];
    const ids = new Set<string>();
    if (connectionMode || showConnectionPoints) {
      for (const component of document.components) ids.add(component.id);
    } else {
      if (selectedInstance) ids.add(selectedInstance.id);
    }
    if (draft) {
      ids.add(draft.sourceInstanceId);
      if (draft.targetInstanceId) ids.add(draft.targetInstanceId);
    }
    if (selectedConnection) {
      ids.add(selectedConnection.sourceInstanceId);
      ids.add(selectedConnection.targetInstanceId);
    }
    if (snapPreview) {
      ids.add(snapPreview.fixedInstanceId);
      ids.add(snapPreview.movingInstanceId);
    }
    return [...ids];
  }, [
    previewMode,
    connectionMode,
    showConnectionPoints,
    document.components,
    selectedInstance,
    draft,
    selectedConnection,
    snapPreview,
  ]);
  const effectiveFocusedIssueId =
    focusedIssueId && currentAnalysis?.issues.some((issue) => issue.id === focusedIssueId)
      ? focusedIssueId
      : null;
  const toolbarIssueCount = currentAnalysis
    ? currentAnalysis.overview.checkCounts.fail + currentAnalysis.overview.checkCounts.warning
    : 0;

  const aiPreviewConnectionStatuses = useMemo(() => {
    const statuses: Record<string, StudioConnectionStatus | "invalid"> = {};
    if (aiPreviewAnalysis) {
      for (const item of aiPreviewAnalysis.connections) {
        statuses[item.connectionId] = item.status;
      }
    }
    return statuses;
  }, [aiPreviewAnalysis]);
  const sceneComponents = aiPreview ? aiPreview.document.components : document.components;
  const sceneConnections = aiPreview ? aiPreview.document.connections : document.connections;
  const sceneConnectionStatuses = aiPreview ? aiPreviewConnectionStatuses : connectionStatuses;
  const sceneSelectedConnectionId = aiPreview ? null : selectedConnection?.id ?? null;
  const sceneVisiblePointIds = aiPreview ? [] : visiblePointInstanceIds;
  const sceneSnapPreview = aiPreview ? null : snapPreview;
  const sceneSelectedId = aiPreview
    ? selectedId != null && aiPreview.document.components.some((component) => component.id === selectedId)
      ? selectedId
      : null
    : selectedInstance
      ? selectedInstance.id
      : null;
  const sceneHighlightedIds = aiPreview
    ? Array.from(new Set([...aiPreview.changedInstanceIds, ...assistantHighlightIds]))
    : Array.from(new Set([...highlightedInstanceIds, ...assistantHighlightIds]));
  const sceneHighlightTone: StudioHighlightTone | null = aiPreview
    ? "proposal"
    : highlightedInstanceIds.length > 0
      ? highlightTone
      : assistantHighlightIds.length > 0
        ? "connection"
        : highlightTone;

  const libraryPanel = (
    <StudioLibraryPanel
      query={libraryQuery}
      onQueryChange={setLibraryQuery}
      groupId={libraryGroup}
      onGroupChange={(value) => {
        setLibraryGroup(value);
        setLibraryCategory("all");
        setLibraryFilters({});
      }}
      categoryId={libraryCategory}
      onCategoryChange={setLibraryCategory}
      filters={libraryFilters}
      onFiltersChange={setLibraryFilters}
      sort={librarySort}
      onSortChange={setLibrarySort}
      results={results}
      previewComponent={previewComponent}
      onPreview={(componentId) =>
        setPreviewComponentId((current) => (current === componentId ? null : componentId))
      }
      onClosePreview={() => setPreviewComponentId(null)}
      onAdd={handleAddComponent}
      onDragStart={handleDragStart}
      onClosePanel={() => setOpenPanel(null)}
    />
  );

  const propertiesPanel = (
    <PropertiesPanel
      document={document}
      summary={summary}
      selectedInstance={selectedInstance}
      snapIncrement={snapIncrement}
      engineering={{
        selectedConnection,
        selectedConnectionAnalysis,
        connectionAnalyses: analysisError ? [] : analysis?.connections ?? [],
        componentIssues,
        componentNames,
        draftSourcePointId: draft?.sourcePointId ?? null,
        analysis: currentAnalysis,
        analysisUpdating,
        analysisError,
        onOpenAnalysis: () => setAnalysisOpen(true),
        onStartConnectionFromPoint: handleConnectionPointClick,
        onSelectConnection: (connectionId) => handleSelectConnection(connectionId),
        onFocusIssue: handleFocusIssue,
        onClearanceCommit: handleClearanceCommit,
        onRemoveConnection: handleRemoveConnection,
        onCloseConnectionSelection: handleCloseConnectionSelection,
        onSelectInstance: handleSelectInstanceFromConnection,
      }}
      onDesignNameChange={handleDesignNameChange}
      onDuplicate={handleDuplicate}
      onDelete={handleDelete}
      onReplaceComponent={handleReplaceComponent}
      onTransformStart={handleTransformStart}
      onTransformChange={handleTransformLive}
      onTransformEnd={() => handleTransformEnd("")}
      onClosePanel={() => setOpenPanel(null)}
    />
  );

  return (
    <section
      aria-label="FORGE Studio 3D workspace"
      data-studio-workspace="true"
      className="flex min-w-0 flex-col overflow-hidden rounded-xl border border-line bg-surface shadow-[var(--shadow-panel)] max-lg:h-auto lg:h-[calc(100dvh-10rem)] lg:min-h-[620px]"
    >
      <header className="shrink-0 border-b border-line bg-[linear-gradient(180deg,rgb(255_255_255/0.025),transparent)] bg-shell/40">
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 px-3 py-2.5">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-accent/25 bg-accent/10 px-1.5 py-1 font-mono text-[10.5px] font-semibold tracking-[0.09em] text-ink">
              <Box className="h-3.5 w-3.5 text-accent" aria-hidden />
              FORGE STUDIO
            </span>
            <span aria-hidden className="hidden h-4 w-px bg-line sm:block" />
            <div className="min-w-0">
              <h1 className="truncate text-xs font-medium text-ink" title={projectTitle}>
                {projectTitle}
              </h1>
              <p className="flex items-center gap-1 font-mono text-[10px] text-ink-faint">
                <button
                  type="button"
                  onClick={onBackToProject}
                  className="rounded px-0.5 hover:text-ink hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45"
                >
                  Project
                </button>
                <span aria-hidden>/</span>
                <span>3D Studio</span>
              </p>
            </div>
          </div>

          <div className="flex min-w-0 flex-wrap items-center justify-end gap-1.5">
            <span
              data-testid="studio-design-name"
              title={designName}
              className="hidden max-w-[170px] truncate text-[11px] text-ink-muted 2xl:inline"
            >
              {designName}
            </span>
            <StudioSaveStatusLabel status={saveStatus} />
            <button
              type="button"
              onClick={handleUndo}
              disabled={!canUndo || aiPreviewActive}
              aria-label="Undo"
              title="Undo"
              className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-line bg-surface-raised text-ink-muted transition-colors hover:text-ink disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45"
            >
              <Undo2 className="h-4 w-4" aria-hidden />
            </button>
            <button
              type="button"
              onClick={handleRedo}
              disabled={!canRedo || aiPreviewActive}
              aria-label="Redo"
              title="Redo"
              className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-line bg-surface-raised text-ink-muted transition-colors hover:text-ink disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45"
            >
              <Redo2 className="h-4 w-4" aria-hidden />
            </button>
            <button
              type="button"
              data-testid="studio-ai-toggle"
              aria-pressed={rightPanel === "assistant"}
              aria-label="AI Assistant"
              onClick={handleToggleAssistant}
              className={cn(
                "inline-flex min-h-9 items-center gap-1.5 rounded-md border px-2.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45",
                rightPanel === "assistant"
                  ? "border-accent/50 bg-accent/10 text-accent"
                  : "border-line bg-surface-raised text-ink-muted hover:text-ink",
              )}
              title="Open or collapse the AI Engineering Assistant"
            >
              <Bot className="h-3.5 w-3.5" aria-hidden />
              AI Assistant
            </button>
            <button
              type="button"
              data-testid="studio-simulate-button"
              aria-pressed={simulationOpen}
              onClick={() => {
                setPreviewMode(false);
                setSimulationOpen(true);
              }}
              className={cn(
                "inline-flex min-h-9 items-center gap-1.5 rounded-md border px-2.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45",
                simulationOpen
                  ? "border-accent/50 bg-accent/10 text-accent"
                  : "border-line bg-surface-raised text-ink-muted hover:text-ink",
              )}
            >
              <Activity className="h-3.5 w-3.5" aria-hidden />
              Simulate
            </button>
            {onViewBlueprint ? (
              <button
                type="button"
                onClick={onViewBlueprint}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-md border border-line bg-surface-raised px-2.5 text-xs font-medium text-ink-muted transition-colors hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45"
              >
                View Blueprint
                <ArrowRight className="h-3.5 w-3.5" aria-hidden />
              </button>
            ) : null}
            <button
              type="button"
              aria-pressed={previewMode}
              onClick={togglePreviewMode}
              disabled={aiPreviewActive}
              className={cn(
                "inline-flex min-h-9 items-center gap-1.5 rounded-md border px-2.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45 disabled:cursor-not-allowed disabled:opacity-45",
                previewMode
                  ? "border-accent/50 bg-accent/10 text-accent"
                  : "border-line bg-surface-raised text-ink-muted hover:text-ink",
              )}
              title={
                aiPreviewActive
                  ? "Apply or reject the AI proposal before entering preview mode"
                  : "Toggle clean preview mode"
              }
            >
              <Eye className="h-3.5 w-3.5" aria-hidden />
              {previewMode ? "Exit preview" : "Preview mode"}
            </button>
            <Button
              size="sm"
              className="min-h-9"
              loading={saveState === "saving"}
              disabled={saveState === "saving"}
              onClick={() => void saveNow()}
            >
              {saveState === "saving" ? null : <Save className="h-3.5 w-3.5" aria-hidden />}
              Save design
            </Button>
          </div>
        </div>

        <div
          data-testid="studio-header-design-summary"
          className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-line px-3 py-1.5 font-mono text-[10px] text-ink-muted"
        >
          <span className="text-ink">{summary.componentCount} placed</span>
          <StudioSummaryMetrics summary={summary} />
          <span>
            {summary.boundingBoxCm
              ? `${summary.boundingBoxCm.x} × ${summary.boundingBoxCm.y} × ${summary.boundingBoxCm.z} cm`
              : "Dimensions unknown"}
          </span>
          <span>
            Validation:{" "}
            {!analysis
              ? "checking"
              : analysis.snapshot.status === "pass"
                ? "passed"
                : analysis.snapshot.status === "warning"
                  ? "warnings"
                  : analysis.snapshot.status === "fail"
                    ? "failed"
                    : "unknown"}
          </span>
        </div>

        {!previewMode ? (
          <div className="flex items-center gap-1.5 border-t border-line px-3 py-1.5 lg:hidden">
            <button
              type="button"
              aria-expanded={openPanel === "library"}
              aria-controls="studio-library-panel"
              onClick={() => setOpenPanel((current) => (current === "library" ? null : "library"))}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-md border border-line bg-surface-raised px-2.5 text-xs font-medium text-ink-muted hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45"
            >
              <PanelLeft className="h-3.5 w-3.5" aria-hidden />
              Components
            </button>
            <button
              type="button"
              aria-expanded={openPanel === "properties"}
              aria-controls="studio-properties-panel"
              onClick={() => {
                setRightPanel("properties");
                setOpenPanel((current) => (current === "properties" ? null : "properties"));
              }}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-md border border-line bg-surface-raised px-2.5 text-xs font-medium text-ink-muted hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden />
              Properties
            </button>
            <span className="min-w-0 flex-1 truncate text-right text-[10px] text-ink-faint sm:hidden">
              {designName}
            </span>
          </div>
        ) : null}

        {returnTask ? (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-accent/25 bg-accent/[0.06] px-3 py-1.5">
            <p className="min-w-0 flex-1 truncate text-[11px] text-ink-muted">
              Opened from task: <span className="font-medium text-ink">{returnTask.label}</span>
            </p>
            <button
              type="button"
              onClick={onReturnToTask}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-md border border-accent/35 bg-accent/10 px-2.5 text-[11px] font-medium text-accent hover:bg-accent/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden />
              Back to task
            </button>
          </div>
        ) : null}
      </header>

      {!previewMode && !aiPreviewActive && changeSummary ? (
        <div
          role="status"
          data-testid="studio-change-summary"
          className="flex shrink-0 flex-wrap items-start justify-between gap-2 border-b border-accent/30 bg-accent/[0.06] px-3 py-2"
        >
          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-medium text-ink">
              {changeSummary.title} · Revision {changeSummary.revision}
            </p>
            <p className="mt-0.5 text-[11px] leading-relaxed text-ink-muted">{changeSummary.summary}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {onViewBlueprint ? (
              <button
                type="button"
                onClick={onViewBlueprint}
                className="min-h-8 rounded border border-accent/45 bg-accent/10 px-2 text-[11px] font-medium text-accent hover:bg-accent/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45"
              >
                Review affected systems
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => setChangeSummary(null)}
              className="min-h-8 rounded px-1.5 text-[11px] text-ink-faint hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45"
            >
              Dismiss
            </button>
          </div>
        </div>
      ) : null}

      {saveError ? (
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-danger/25 bg-danger-soft/40 px-3 py-2" role="alert">
          <p className="min-w-0 flex-1 text-xs leading-relaxed text-ink">
            <span className="font-medium text-danger">Save failed.</span> {saveError} Your current
            design is still here in memory. Retry when storage is available.
          </p>
          <Button
            size="sm"
            variant="secondary"
            className="min-h-9"
            onClick={() => {
              setFailedSnapshot(null);
              setSaveError(null);
              setSaveState("idle");
              void saveNow();
            }}
          >
            Retry save
          </Button>
        </div>
      ) : null}

      {!previewMode && openPanel ? (
        <button
          type="button"
          aria-label="Close side panel"
          onClick={() => setOpenPanel(null)}
          className="fixed inset-0 z-40 bg-black/55 lg:hidden"
        />
      ) : null}

      {simulationOpen ? (
        <StudioSimulationEnvironment
          projectId={projectId}
          projectTitle={projectTitle}
          designName={designName}
          design={simulationDesign}
          studioComponents={document.components}
          studioConnections={document.connections}
          savedRuns={simulationRuns ?? []}
          initialRequest={simulationRequest ?? null}
          onRequestHandled={onSimulationRequestHandled}
          onResolveDesignForSimulation={resolveDesignForSimulation}
          onSaveSimulationRun={
            onSaveSimulationRun ??
            (async () => ({
              saved: false,
              error: "Saving simulation results is unavailable for this project.",
            }))
          }
          onApplyProposedChange={handleApplySimulationChange}
          onInspectComponent={handleInspectFromSimulation}
          onReturnToAssembly={() => setSimulationOpen(false)}
        />
      ) : null}

      <div
        className={cn(
          "min-h-0 flex-1",
          simulationOpen
            ? "hidden"
            : cn(
                "flex",
                previewMode
                  ? "lg:grid lg:grid-cols-1"
                  : rightPanel === "assistant"
                    ? "lg:grid lg:grid-cols-[250px_minmax(0,1fr)_360px] xl:grid-cols-[272px_minmax(0,1fr)_380px]"
                    : "lg:grid lg:grid-cols-[250px_minmax(0,1fr)_272px] xl:grid-cols-[272px_minmax(0,1fr)_292px]",
              ),
        )}
      >
        {!previewMode ? (
          <aside
            id="studio-library-panel"
            aria-label="Component library"
            className={cn(
              "min-h-0 flex-col overflow-hidden bg-surface",
              openPanel === "library"
                ? "fixed inset-x-0 bottom-0 z-50 flex h-[72dvh] flex-col rounded-t-lg border-t border-line shadow-popover md:inset-x-auto md:inset-y-0 md:bottom-auto md:left-0 md:h-full md:w-[310px] md:rounded-none md:border-r md:border-t-0"
                : "hidden lg:flex",
              "lg:static lg:inset-auto lg:z-auto lg:h-auto lg:max-h-none lg:w-auto lg:flex-col lg:rounded-none lg:border-0 lg:border-r lg:border-line",
            )}
          >
            {libraryPanel}
          </aside>
        ) : null}

        <main className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
          {!previewMode && !aiPreviewActive ? (
            <div
              role="toolbar"
              aria-label="Viewport tools"
              className="flex shrink-0 flex-wrap items-center gap-1 border-b border-line bg-surface-raised/30 px-2 py-2"
            >
              <div className="flex items-center gap-0.5 rounded-lg border border-line/80 bg-surface-subtle p-0.5 shadow-[0_1px_0_0_rgb(255_255_255/0.03)_inset]" role="group" aria-label="Transform mode">
                {TOOL_MODES.map((tool) => {
                  const Icon = tool.icon;
                  const active = toolMode === tool.id;
                  return (
                    <button
                      key={tool.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setToolMode(tool.id)}
                      className={cn(
                        "inline-flex min-h-9 items-center gap-1 rounded-[4px] border px-2 text-[11px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45",
                        active
                          ? "border-accent/50 bg-accent/15 text-ink shadow-[0_1px_0_0_rgb(255_255_255/0.04)_inset]"
                          : "border-transparent text-ink-muted hover:bg-surface-raised hover:text-ink",
                      )}
                    >
                      <Icon className={cn("h-3.5 w-3.5", active ? "text-accent" : "text-ink-faint")} aria-hidden />
                      {tool.label}
                    </button>
                  );
                })}
              </div>

              <span aria-hidden className="mx-0.5 h-5 w-px bg-line" />

              <div className="flex items-center gap-0.5" role="group" aria-label="History">
                <button
                  type="button"
                  onClick={handleUndo}
                  disabled={!canUndo || aiPreviewActive}
                  aria-label="Undo"
                  title="Undo"
                  className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-line bg-surface-subtle text-ink-muted hover:text-ink disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45"
                >
                  <Undo2 className="h-3.5 w-3.5" aria-hidden />
                </button>
                <button
                  type="button"
                  onClick={handleRedo}
                  disabled={!canRedo || aiPreviewActive}
                  aria-label="Redo"
                  title="Redo"
                  className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-line bg-surface-subtle text-ink-muted hover:text-ink disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45"
                >
                  <Redo2 className="h-3.5 w-3.5" aria-hidden />
                </button>
              </div>

              <span aria-hidden className="mx-0.5 h-5 w-px bg-line" />

              <div className="flex items-center gap-0.5" role="group" aria-label="Component actions">
                <button
                  type="button"
                  onClick={handleDuplicate}
                  disabled={!selectedInstance}
                  aria-label="Duplicate component"
                  title="Duplicate selected component"
                  className="inline-flex h-9 items-center gap-1 rounded-md border border-line bg-surface-subtle px-2 text-[11px] font-medium text-ink-muted hover:text-ink disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45"
                >
                  <Copy className="h-3.5 w-3.5" aria-hidden />
                  <span className="hidden sm:inline">Duplicate</span>
                </button>
                <button
                  type="button"
                  onClick={handleDelete}
                  disabled={!selectedInstance}
                  aria-label="Delete component"
                  title="Delete selected component"
                  className="inline-flex h-9 items-center gap-1 rounded-md border border-line bg-surface-subtle px-2 text-[11px] font-medium text-ink-muted hover:text-danger disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden />
                  <span className="hidden sm:inline">Delete</span>
                </button>
              </div>

              <span aria-hidden className="mx-0.5 h-5 w-px bg-line" />

              <StudioSnapControls
                snapEnabled={snapEnabled}
                snapIncrement={snapIncrement}
                onToggle={() => setSnapEnabled((current) => !current)}
                onIncrementChange={setSnapIncrement}
              />

              <span aria-hidden className="mx-0.5 h-5 w-px bg-line" />

              <div
                className="flex flex-wrap items-center gap-0.5"
                role="group"
                aria-label="Engineering tools"
              >
                <button
                  type="button"
                  aria-pressed={connectionMode}
                  aria-label="Connection mode"
                  data-testid="studio-connection-mode"
                  onClick={handleToggleConnectionMode}
                  title="Connection mode: select a point on one component, then a compatible point on another"
                  className={cn(
                    "inline-flex min-h-9 items-center gap-1 rounded-md border px-2 text-[11px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45",
                    connectionMode
                      ? "border-accent/50 bg-accent/15 text-ink"
                      : "border-line bg-surface-subtle text-ink-muted hover:text-ink",
                  )}
                >
                  <Plug className={cn("h-3.5 w-3.5", connectionMode ? "text-accent" : "text-ink-faint")} aria-hidden />
                  <span className="hidden 2xl:inline">Connect</span>
                </button>
                <button
                  type="button"
                  aria-pressed={showConnectionPoints}
                  aria-label="Toggle connection point visibility"
                  data-testid="studio-points-toggle"
                  onClick={() => setShowConnectionPoints((current) => !current)}
                  title="Show connection points on all components"
                  className={cn(
                    "inline-flex min-h-9 items-center gap-1 rounded-md border px-2 text-[11px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45",
                    showConnectionPoints
                      ? "border-accent/50 bg-accent/15 text-ink"
                      : "border-line bg-surface-subtle text-ink-muted hover:text-ink",
                  )}
                >
                  <CircleDot
                    className={cn("h-3.5 w-3.5", showConnectionPoints ? "text-accent" : "text-ink-faint")}
                    aria-hidden
                  />
                  <span className="hidden 2xl:inline">Points</span>
                </button>
                <button
                  type="button"
                  aria-pressed={connectionSnapEnabled}
                  aria-label="Toggle connection snapping"
                  data-testid="studio-connection-snap-toggle"
                  onClick={() => {
                    const next = !connectionSnapEnabled;
                    setConnectionSnapEnabled(next);
                    if (!next) {
                      setSnapPreview(null);
                      snapPreviewRef.current = null;
                    }
                  }}
                  title="Snap a moved component to a nearby compatible connection point on release"
                  className={cn(
                    "inline-flex min-h-9 items-center gap-1 rounded-md border px-2 text-[11px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45",
                    connectionSnapEnabled
                      ? "border-accent/50 bg-accent/15 text-ink"
                      : "border-line bg-surface-subtle text-ink-muted hover:text-ink",
                  )}
                >
                  <Magnet
                    className={cn("h-3.5 w-3.5", connectionSnapEnabled ? "text-accent" : "text-ink-faint")}
                    aria-hidden
                  />
                  <span className="hidden 2xl:inline">Conn snap</span>
                </button>
                <button
                  type="button"
                  aria-pressed={analysisOpen}
                  aria-label="Engineering analysis"
                  data-testid="studio-analysis-toggle"
                  onClick={() => setAnalysisOpen((current) => !current)}
                  title="Open or close the engineering analysis panel"
                  className={cn(
                    "relative inline-flex min-h-9 items-center gap-1 rounded-md border px-2 text-[11px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45",
                    analysisOpen
                      ? "border-accent/50 bg-accent/15 text-ink"
                      : "border-line bg-surface-subtle text-ink-muted hover:text-ink",
                    analysisError && "border-danger/45 text-danger",
                  )}
                >
                  <Activity
                    className={cn("h-3.5 w-3.5", analysisOpen ? "text-accent" : "text-ink-faint")}
                    aria-hidden
                  />
                  <span className="hidden 2xl:inline">Analysis</span>
                  {analysisUpdating ? (
                    <LoaderCircle
                      className="absolute -right-1 -top-1 h-3 w-3 animate-spin text-accent"
                      aria-hidden
                    />
                  ) : toolbarIssueCount > 0 ? (
                    <span
                      className="absolute -right-1.5 -top-1.5 rounded-full border border-warn/40 bg-surface px-1 font-mono text-[9px] leading-tight text-warn"
                      aria-hidden
                    >
                      {toolbarIssueCount}
                    </span>
                  ) : null}
                </button>
              </div>

              <span aria-hidden className="mx-0.5 h-5 w-px bg-line" />

              <button
                type="button"
                onClick={() => setViewPreset("perspective")}
                className="inline-flex h-9 items-center gap-1 rounded-md border border-line bg-surface-subtle px-2 text-[11px] font-medium text-ink-muted transition-colors hover:border-line-strong hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden />
                Reset camera
              </button>
              <StudioShortcutsDialog />

              <div className="ml-auto hidden items-center pl-2 2xl:flex">
                <StudioSummaryMetrics summary={summary} />
              </div>
            </div>
          ) : null}

          {!previewMode && !aiPreviewActive && connectionMode ? (
            <StudioConnectionProposalBar
              proposal={draftProposal}
              onConfirm={handleConfirmConnection}
              onCancel={cancelConnectionMode}
              onChooseAnotherPoint={handleChooseAnotherPoint}
            />
          ) : null}

          <div
            data-studio-viewport="true"
            onDragOver={handleDragOver}
            onDrop={handleDrop}
            className={cn(
              "relative min-h-0 min-w-0 flex-1 overflow-hidden bg-[#0a0c0f] max-lg:h-[56dvh] max-lg:min-h-[360px]",
              analysisOpen ? "max-lg:flex-none lg:min-h-[200px]" : "lg:min-h-[420px]",
            )}
          >
            {webglState === "checking" ? <ViewportLoading /> : null}
            {webglState === "unavailable" ? <ViewportFallback /> : null}
            {webglState === "ok" ? (
              <StudioViewportBoundary fallback={<ViewportFallback />}>
                <div className="absolute inset-0">
                  <StudioScene
                    components={sceneComponents}
                    connections={sceneConnections}
                    connectionStatuses={sceneConnectionStatuses}
                    selectedConnectionId={sceneSelectedConnectionId}
                    selectedPointId={aiPreview ? null : draft?.targetPointId ?? draft?.sourcePointId ?? null}
                    visiblePointInstanceIds={sceneVisiblePointIds}
                    snapTargetPointId={sceneSnapPreview?.fixedPointId ?? null}
                    snapPreview={sceneSnapPreview}
                    highlightedInstanceIds={sceneHighlightedIds}
                    highlightTone={sceneHighlightTone}
                    focusRequest={focusRequest}
                    toolMode={aiPreview ? "select" : toolMode}
                    previewMode={previewMode || aiPreviewActive}
                    inspectable={aiPreviewActive}
                    snapEnabled={!aiPreviewActive && snapEnabled}
                    snapIncrement={snapIncrement}
                    connectionMode={!aiPreviewActive && connectionMode}
                    viewRequest={viewRequest}
                    selectedId={sceneSelectedId}
                    onSelect={handleSceneSelect}
                    onSelectConnection={(connectionId) => handleSelectConnection(connectionId)}
                    onConnectionPointClick={handleConnectionPointClick}
                    onTransformStart={handleTransformStart}
                    onTransformLive={handleTransformLive}
                    onTransformEnd={handleTransformEnd}
                  />
                </div>
              </StudioViewportBoundary>
            ) : null}

            <div className="pointer-events-none absolute inset-0 z-[1] bg-[radial-gradient(ellipse_at_center,transparent_52%,rgb(0_0_0/0.38))]" aria-hidden />

            <div className="pointer-events-none absolute left-2 top-2 z-10 flex max-w-[calc(100%-1rem)] flex-wrap items-center gap-1 rounded-lg border border-line/80 bg-shell/80 p-1 shadow-popover backdrop-blur-md">
              <div className="pointer-events-auto flex flex-wrap items-center gap-0.5" role="group" aria-label="Camera views">
                {VIEW_PRESETS.map((preset) => {
                  const active = viewRequest.preset === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setViewPreset(preset.id)}
                      className={cn(
                        "inline-flex min-h-8 items-center rounded-[4px] border px-2 font-mono text-[10px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45",
                        active
                          ? "border-accent/50 bg-accent/15 text-ink shadow-[0_1px_0_0_rgb(255_255_255/0.04)_inset]"
                          : "border-transparent text-ink-muted hover:bg-surface-raised hover:text-ink",
                      )}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {previewMode ? (
              <div className="pointer-events-none absolute right-2 top-2 z-10 rounded-md border border-accent/35 bg-shell/85 px-2 py-1 font-mono text-[10px] text-accent backdrop-blur">
                Preview mode — editing controls hidden
              </div>
            ) : null}

            {aiPreviewActive && activeProposal && aiPreview ? (
              <div
                data-testid="studio-ai-preview-banner"
                className="pointer-events-none absolute right-2 top-2 z-10 max-w-[calc(100%-1rem)] rounded-md border border-[#c39bff]/50 bg-shell/90 px-2 py-1 font-mono text-[10px] text-[#d9c2ff] shadow-popover backdrop-blur"
              >
                AI proposal preview · {aiPreview.document.components.length}{" "}
                {aiPreview.document.components.length === 1 ? "component" : "components"} · apply or reject in AI Assistant
              </div>
            ) : null}

            {assistantHighlightIds.length > 0 && !previewMode ? (
              <div
                data-testid="studio-ai-highlight-indicator"
                className="absolute right-2 top-12 z-10 flex max-w-[calc(100%-1rem)] flex-wrap items-center justify-end gap-2 rounded-md border border-sky-400/40 bg-shell/90 px-2.5 py-1.5 text-[11px] text-ink shadow-popover backdrop-blur"
              >
                <span>
                  AI highlighted {assistantHighlightIds.length}{" "}
                  {assistantHighlightIds.length === 1 ? "component" : "components"}
                </span>
                <button
                  type="button"
                  onClick={handleClearAiHighlight}
                  className="min-h-8 rounded border border-line bg-surface-raised px-2 font-medium text-ink hover:border-line-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45"
                >
                  Clear highlight
                </button>
              </div>
            ) : null}

            {!previewMode && !aiPreviewActive && adjustmentNotice ? (
              <div
                role="status"
                data-testid="studio-adjustment-notice"
                className="absolute left-1/2 top-14 z-10 flex max-w-[calc(100%-1rem)] -translate-x-1/2 flex-wrap items-center justify-center gap-2 rounded-md border border-accent/40 bg-shell/90 px-2.5 py-1.5 text-[11px] text-ink shadow-popover backdrop-blur"
              >
                <span>{adjustmentNotice}</span>
                <button
                  type="button"
                  onClick={() => {
                    handleUndo();
                    setAdjustmentNotice(null);
                  }}
                  className="min-h-8 rounded border border-accent/40 bg-accent/10 px-2 font-medium text-accent hover:bg-accent/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45"
                >
                  Undo
                </button>
              </div>
            ) : null}

            {!previewMode &&
            !aiPreviewActive &&
            (effectiveFocusedIssueId ||
              (highlightedInstanceIds.length > 0 && highlightTone !== "connection")) ? (
              <div
                data-testid="studio-focus-indicator"
                className="absolute right-2 top-12 z-10 flex max-w-[calc(100%-1rem)] flex-wrap items-center justify-end gap-2 rounded-md border border-accent/40 bg-shell/90 px-2.5 py-1.5 text-[11px] text-ink shadow-popover backdrop-blur"
              >
                <span>
                  Focused on {highlightedInstanceIds.length || 1}{" "}
                  {highlightedInstanceIds.length === 1 ? "component" : "components"}
                </span>
                <button
                  type="button"
                  data-testid="studio-return-to-selection"
                  onClick={handleReturnToSelection}
                  className="min-h-8 rounded border border-line bg-surface-raised px-2 font-medium text-ink hover:border-line-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45"
                >
                  Return to selection
                </button>
              </div>
            ) : null}

            {!previewMode && !aiPreviewActive && quickSpatial && analysisUpdating ? (
              <div
                data-testid="studio-live-spatial"
                className="pointer-events-none absolute bottom-14 left-2 z-10 rounded border border-accent/35 bg-shell/90 px-2 py-1 font-mono text-[10px] text-ink-muted backdrop-blur"
              >
                Live spatial check: {quickSpatial.overlaps} overlap
                {quickSpatial.overlaps === 1 ? "" : "s"} · {quickSpatial.failures} failure
                {quickSpatial.failures === 1 ? "" : "s"} · {quickSpatial.warnings} warning
                {quickSpatial.warnings === 1 ? "" : "s"} · {quickSpatial.unknown} unknown
              </div>
            ) : null}

            {document.components.length === 0 && !aiPreviewActive && webglState === "ok" ? (
              <div className="pointer-events-none absolute inset-0 z-[5] flex items-center justify-center p-6">
                <div className="rounded-xl border border-dashed border-line-strong bg-shell/80 px-5 py-4 text-center shadow-popover backdrop-blur-md">
                  <span className="mx-auto flex h-9 w-9 items-center justify-center rounded-lg border border-accent/25 bg-accent/10">
                    <Box className="h-4 w-4 text-accent" aria-hidden />
                  </span>
                  <p className="mt-2.5 text-sm font-medium text-ink">
                    Add a component from the library to begin.
                  </p>
                  <p className="mt-1 text-[11px] leading-relaxed text-ink-faint">
                    Drag a part here or use “Add to workspace”.
                  </p>
                </div>
              </div>
            ) : null}

            <div className="pointer-events-none absolute bottom-2 left-2 z-10 flex flex-wrap items-center gap-x-2 gap-y-0.5 rounded-md border border-line/80 bg-shell/80 px-2 py-1 font-mono text-[10px] backdrop-blur-md">
              <span className="font-medium text-[#e06c75]">X right</span>
              <span className="font-medium text-[#7fbf7f]">Y up</span>
              <span className="font-medium text-[#6b9bd1]">Z toward viewer</span>
              <span className="text-ink-faint">· drag to orbit, right-drag to pan, wheel to zoom</span>
            </div>
          </div>

          {!previewMode && !aiPreviewActive && analysisOpen ? (
            <StudioAnalysisPanel
              analysis={analysis}
              updating={analysisUpdating}
              quickSpatial={quickSpatial}
              error={analysisError}
              activeTab={analysisTab}
              focusedIssueId={effectiveFocusedIssueId}
              componentNames={componentNames}
              onTabChange={setAnalysisTab}
              onClose={() => setAnalysisOpen(false)}
              onRetry={() => scheduleAnalysis(0)}
              onFocusIssue={handleFocusIssue}
              onApplyAdjustment={handleApplyAdjustment}
              onFocusConnection={(connectionId) => handleSelectConnection(connectionId, true)}
            />
          ) : null}
        </main>

        {!previewMode ? (
          <aside
            id="studio-properties-panel"
            aria-label="Design and component properties"
            className={cn(
              "min-h-0 flex-col overflow-hidden bg-surface",
              rightPanel === "properties"
                ? openPanel === "properties"
                  ? "fixed inset-x-0 bottom-0 z-50 flex h-[72dvh] flex-col rounded-t-lg border-t border-line shadow-popover md:inset-x-auto md:inset-y-0 md:bottom-auto md:right-0 md:h-full md:w-[310px] md:rounded-none md:border-l md:border-t-0"
                  : "hidden lg:flex"
                : "hidden",
              "lg:static lg:inset-auto lg:z-auto lg:h-auto lg:max-h-none lg:w-auto lg:flex-col lg:rounded-none lg:border-0 lg:border-l lg:border-line",
            )}
          >
            {propertiesPanel}
          </aside>
        ) : null}

        <aside
          id="studio-ai-panel"
          data-testid="studio-ai-aside"
          aria-label="AI Engineering Assistant"
          className={cn(
            "min-h-0 flex-col overflow-hidden bg-surface",
            !previewMode && rightPanel === "assistant" && openPanel === "assistant"
              ? "fixed inset-x-0 bottom-0 z-50 flex h-[72dvh] flex-col rounded-t-lg border-t border-line shadow-popover md:inset-x-auto md:inset-y-0 md:bottom-auto md:right-0 md:h-full md:w-[380px] md:rounded-none md:border-l md:border-t-0"
              : "hidden",
            !previewMode && rightPanel === "assistant"
              ? "lg:static lg:inset-auto lg:z-auto lg:flex lg:h-auto lg:max-h-none lg:w-auto lg:flex-col lg:rounded-none lg:border-0 lg:border-l lg:border-line"
              : "",
          )}
        >
          <StudioAiPanel
            key={`${projectId}:${meta.id}`}
            projectId={projectId}
            designId={meta.id}
            designName={designName}
            designRevision={meta.revision}
            componentCount={document.components.length}
            activeProposal={activeProposal}
            activeProposalContext={aiActiveProposalContext}
            preview={aiPreview}
            previewSummary={aiPreviewSummary}
            previewAnalysis={aiPreviewAnalysis}
            instanceCatalog={aiInstanceCatalog}
            proposalConflict={aiProposalConflict}
            highlightedInstanceIds={assistantHighlightIds}
            buildRequestContexts={buildAiRequestContexts}
            onProposalReceived={handleReceiveAiProposal}
            onApplyProposal={handleAiApplyProposal}
            onRejectProposal={handleAiRejectProposal}
            onInspectInstance={handleAiInspectInstance}
            onHighlightInstances={handleAiHighlightInstances}
            onClearHighlight={handleClearAiHighlight}
            onCollapse={handleToggleAssistant}
          />
        </aside>
      </div>

      {!simulationOpen ? (
        <StudioStatusBar summary={summary} saveStatusLabel={saveStatus === "saved" ? "SAVED." : saveStatus === "saving" ? "SAVING..." : saveStatus === "error" ? "SAVE FAILED" : "UNSAVED CHANGES"} />
      ) : null}
    </section>
  );
}
