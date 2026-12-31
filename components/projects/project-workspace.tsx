"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { KeyboardEvent as ReactKeyboardEvent, ReactNode } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Box,
  ChevronRight,
  CircleCheck,
  Cpu,
  ExternalLink,
  FlaskConical,
  FolderKanban,
  Gauge,
  GitBranch,
  GraduationCap,
  Hammer,
  LayoutDashboard,
  LifeBuoy,
  ListChecks,
  ListTree,
  Network,
  Plus,
  RefreshCw,
  Route,
  Sparkles,
  Wrench,
} from "lucide-react";
import type {
  BlueprintGuidanceResponse,
  TroubleshootingSuggestionResponse,
} from "@/types/ai";
import type { ProposedChange, TaskNoteKind } from "@/types/blueprint";
import type { BuildSectionId } from "@/types/build";
import type {
  EngineeringAnalysis,
  EngineeringBlueprint,
  ProjectAlternative,
  StageStatus,
} from "@/types/engineering";
import type { EngineeringProject, ProjectConstraints } from "@/types/project";
import type { StudioDesign, StudioSaveResult } from "@/types/studio";
import type {
  StudioSimulationRun,
  StudioSimulationType,
} from "@/types/studio-simulation";
import { WORKFLOW_TOOL_IDS } from "@/types/workflow";
import type {
  WorkflowAction,
  WorkflowActivityItem,
  WorkflowStageId,
  WorkflowStageStep,
  WorkflowToolId,
} from "@/types/workflow";
import {
  addCatalogComponentToProject,
  applyComponentAlternative,
  assertNoIntroducedIncompatibility,
  assignComponentToSubsystem,
  getComponentDependents,
  getProjectProgress,
  removeProjectComponent,
  rerunProjectCompatibility,
  restoreComponentHistory,
  restoreOriginalProjectDesign,
  selectCatalogComponentForProject,
  selectProjectAlternative,
  setProjectAlternatives,
  shouldSuggestAlternatives,
  updateStageStatus,
} from "@/lib/projects/workflow";
import { EXPERIENCE_LEVEL_INFO } from "@/lib/engineering/disciplines";
import {
  getProjectRepository,
  ProjectConflictError,
  ProjectStorageError,
} from "@/lib/storage/project-repository";
import { buildProjectRoadmap, isWorkflowStageId } from "@/lib/workflow/roadmap";
import {
  clearRoadmapStepSubtasks,
  getRoadmapSubtaskRecords,
  getRoadmapTaskRecords,
  roadmapTaskKey,
  setRoadmapSubtaskCompletion,
  setRoadmapTaskCompletion,
} from "@/lib/workflow/tasks";
import {
  findBuildStepForTask,
  findStepForAction,
  findStepInStage,
} from "@/lib/workflow/task-state";
import { buildBlueprintGuidanceContext } from "@/lib/blueprint/ai-payload";
import {
  applyAiTroubleshootingSuggestions,
  buildTroubleshootingAiContext,
  buildTroubleshootingRecord,
  summarizeTroubleshootingForAi,
} from "@/lib/blueprint/troubleshooting";
import {
  addBuildTaskNote,
  applyApprovedProjectChange,
  applyTaskAiGuidance,
  completeBuildTask,
  generateProjectBuildBlueprint,
  previewProjectChange,
  reopenBuildTask,
  resolveTroubleshootingRecord,
  startBuildTask,
  unblockBuildTask,
  upsertTroubleshootingRecord,
} from "@/lib/blueprint/workflow";
import type { ProjectChangePreview } from "@/lib/blueprint/workflow";
import { applyGeneratedProjectPackage } from "@/lib/projects/package";
import { recommendSimulationId } from "@/lib/simulation/recommendation";
import { postJson } from "@/lib/utils/client-api";
import { nowIso } from "@/lib/utils/id";
import { synchronizeStudioDesign } from "@/lib/studio/sync";
import { normalizeStudioSimulationRuns } from "@/lib/studio/simulation/history";
import { syncSimulationReviewTask } from "@/lib/studio/simulation/roadmap";
import { cn, formatDate } from "@/lib/utils/format";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button, buttonClasses } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  SectionLabel,
} from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Progress } from "@/components/ui/progress";
import {
  AiProvenanceBadge,
  ComplexityBadge,
  DisciplineBadge,
  EngineProvenanceBadge,
  ProjectStatusBadge,
} from "@/components/engineering/badges";
import { AlternativesPanel } from "@/components/engineering/alternatives-panel";
import { ArchitectureMap } from "@/components/engineering/architecture-map";
import { CompatibilityPanel } from "@/components/engineering/compatibility-panel";
import { ComponentManager } from "@/components/engineering/component-manager";
import { FeasibilitySummary } from "@/components/engineering/feasibility-summary";
import { RelationshipMap } from "@/components/engineering/relationship-map";
import { InterpretationReview } from "@/components/engineering/interpretation-review";
import { RequirementsPanel } from "@/components/engineering/requirements-panel";
import { StageList } from "@/components/engineering/stage-list";
import { SubsystemList } from "@/components/engineering/subsystem-list";
import { AdaptiveControls } from "@/components/blueprint/adaptive-controls";
import { BuildPlanEmptyState, BuildPlanPanel } from "@/components/blueprint/build-plan-panel";
import { ChangeImpactPanel } from "@/components/blueprint/change-impact-panel";
import { LearningPathwayPanel } from "@/components/blueprint/learning-pathway-panel";
import { TroubleshootingPanel } from "@/components/blueprint/troubleshooting-panel";
import { WorkspaceSkeleton } from "@/components/projects/workspace-skeleton";
import { SimulationLab } from "@/components/simulation/simulation-lab";
import { BuildWorkspace } from "@/components/build/build-workspace";
import { ProposalList } from "@/components/build/proposals-panel";
import { ActivityPanel } from "@/components/workflow/activity-panel";
import { ProjectBlueprintView } from "@/components/workflow/project-blueprint-view";
import { ProjectSettings } from "@/components/workflow/project-settings";
import type {
  ProjectSettingsPatch,
  ProjectSettingsSaveOutcome,
} from "@/components/workflow/project-settings";
import { RoadmapView } from "@/components/workflow/roadmap-view";
import type { StageToolRenderOptions } from "@/components/workflow/stage-workspace";
import { useAuth, useAuthRevision, type AccountMode } from "@/components/auth/auth-context";

const StudioWorkspace = dynamic(
  () => import("@/components/studio/studio-workspace").then((module) => module.StudioWorkspace),
  {
    ssr: false,
    loading: () => (
      <div
        role="status"
        className="flex min-h-[320px] items-center justify-center rounded-md border border-line bg-surface text-xs text-ink-muted"
      >
        Loading 3D Studio…
      </div>
    ),
  },
);

type PrimaryTabId = "blueprint" | "roadmap" | "studio" | "resources";
type LegacyTabId = Exclude<WorkflowToolId, "report">;
type ResourceTabId = LegacyTabId | "activity" | "settings";
type TabId = PrimaryTabId | ResourceTabId;

const PRIMARY_TABS: {
  id: PrimaryTabId;
  label: string;
  icon: typeof LayoutDashboard;
}[] = [
  { id: "roadmap", label: "Roadmap", icon: Route },
  { id: "blueprint", label: "Blueprint", icon: BookOpen },
  { id: "studio", label: "3D Studio", icon: Box },
  { id: "resources", label: "Resources", icon: Wrench },
];

interface ResourceTool {
  id: ResourceTabId;
  label: string;
  icon: typeof LayoutDashboard;
}

const RESOURCE_GROUPS: { id: string; label: string; tools: ResourceTool[] }[] = [
  {
    id: "design",
    label: "Design & analysis",
    tools: [
      { id: "requirements", label: "Engineering Requirements", icon: ListChecks },
      { id: "architecture", label: "System Architecture", icon: Network },
      { id: "subsystems", label: "Subsystems", icon: ListTree },
      { id: "components", label: "Components", icon: Cpu },
      { id: "compatibility", label: "Compatibility", icon: CircleCheck },
      { id: "feasibility", label: "Feasibility", icon: Gauge },
      { id: "alternatives", label: "Alternatives", icon: GitBranch },
    ],
  },
  {
    id: "build",
    label: "Build & test",
    tools: [
      { id: "build-plan", label: "Build Plan", icon: Hammer },
      { id: "build-workspace", label: "Build Workspace", icon: Wrench },
      { id: "learning", label: "Learning", icon: GraduationCap },
      { id: "troubleshooting", label: "Troubleshooting", icon: LifeBuoy },
      { id: "simulation", label: "Simulation Lab", icon: FlaskConical },
    ],
  },
  {
    id: "records",
    label: "Project records",
    tools: [
      { id: "development-roadmap", label: "Development Roadmap", icon: Route },
      { id: "activity", label: "Activity history", icon: ListTree },
      { id: "settings", label: "Project Settings", icon: Wrench },
    ],
  },
];

const ALL_RESOURCE_TOOLS: ResourceTool[] = RESOURCE_GROUPS.flatMap((group) => group.tools);

function isResourceTab(tab: TabId): tab is ResourceTabId {
  return tab !== "roadmap" && tab !== "blueprint" && tab !== "studio" && tab !== "resources";
}

function isResourceTabId(value: string | null): value is ResourceTabId {
  return value != null && ALL_RESOURCE_TOOLS.some((tool) => tool.id === value);
}

const BUILD_SECTION_IDS = new Set<BuildSectionId>([
  "overview",
  "stages",
  "instructions",
  "resources",
  "measurements",
  "log",
  "tests",
  "comparisons",
  "issues",
  "history",
]);

interface LocationFocus {
  tab: "blueprint" | "studio" | "resources" | null;
  resource: ResourceTabId | null;
  stageId: WorkflowStageId | null;
  tool: WorkflowToolId | null;
  buildSection: BuildSectionId | null;
  taskId: string | null;
  returnStageId: WorkflowStageId | null;
  returnTaskId: string | null;
}

function readLocationFocus(): LocationFocus {
  const empty: LocationFocus = {
    tab: null,
    resource: null,
    stageId: null,
    tool: null,
    buildSection: null,
    taskId: null,
    returnStageId: null,
    returnTaskId: null,
  };
  if (typeof window === "undefined") return empty;
  const params = new URLSearchParams(window.location.search);
  const tabParam = params.get("tab");
  const resourceParam = params.get("resource");
  const stage = params.get("stage");
  const tool = params.get("tool");
  const section = params.get("section");
  const returnStage = params.get("fromStage");
  const resource = isResourceTabId(resourceParam) ? resourceParam : null;
  return {
    tab:
      resource != null
        ? "resources"
        : tabParam === "blueprint" || tabParam === "studio" || tabParam === "resources"
          ? tabParam
          : null,
    resource,
    stageId: stage && isWorkflowStageId(stage) ? stage : null,
    tool:
      tool && (WORKFLOW_TOOL_IDS as readonly string[]).includes(tool)
        ? (tool as WorkflowToolId)
        : null,
    buildSection:
      section && BUILD_SECTION_IDS.has(section as BuildSectionId)
        ? (section as BuildSectionId)
        : null,
    taskId: params.get("task") || null,
    returnStageId: returnStage && isWorkflowStageId(returnStage) ? returnStage : null,
    returnTaskId: params.get("fromTask") || null,
  };
}

/** Snapshot of the student's constraints used for AI and analysis requests. */
function saveErrorFallback(mode: AccountMode): string {
  return mode === "registered"
    ? "FORGE could not save this change to your account. Your previous saved version is unchanged."
    : "FORGE could not save this change in this browser. Your previous saved version is unchanged.";
}

function constraintsFromProject(project: EngineeringProject, titleOverride?: string): ProjectConstraints {
  return {
    discipline: project.discipline,
    experienceLevel: project.experienceLevel,
    budget: project.budget,
    availableTools: project.availableTools,
    availableMaterials: project.availableMaterials,
    availableTime: project.availableTime,
    desiredOutcome: project.desiredOutcome,
    projectName: titleOverride ?? project.title,
    projectMode: project.projectMode ?? "individual",
    availableSoftware: project.availableSoftware ?? [],
    possessedSkills: project.possessedSkills ?? [],
    clarifications: project.clarifications ?? [],
  };
}

export function ProjectWorkspace({ projectId }: { projectId: string }) {
  const authRevision = useAuthRevision();
  return <ProjectWorkspaceContent key={authRevision} projectId={projectId} />;
}

function ProjectWorkspaceContent({ projectId }: { projectId: string }) {
  const { mode } = useAuth();
  const [initialFocus] = useState<LocationFocus>(() => readLocationFocus());
  const initialTab: TabId =
    initialFocus.resource ??
    (initialFocus.tab === "blueprint"
      ? "blueprint"
      : initialFocus.tab === "studio"
        ? "studio"
        : initialFocus.tab === "resources"
          ? "resources"
          : "roadmap");
  const [project, setProject] = useState<EngineeringProject | null>(null);
  const [loadState, setLoadState] = useState<"loading" | "ready" | "missing" | "error">("loading");
  const [activeTab, setActiveTab] = useState<TabId>(initialTab);
  const [activeTask, setActiveTask] = useState<{ stageId: WorkflowStageId; stepId: string } | null>(
    null,
  );
  const [returnTask, setReturnTask] = useState<{
    stageId: WorkflowStageId;
    stepId: string;
    label: string;
  } | null>(null);
  const [expandedStageOverride, setExpandedStageOverride] = useState<
    WorkflowStageId | null | "default"
  >(initialFocus.stageId ?? "default");
  const expandedStageOverrideRef = useRef<WorkflowStageId | null | "default">(
    initialFocus.stageId ?? "default",
  );
  // Phase 7: the selected roadmap stage and optional tool/section focus inside it.
  const [selectedStageId, setSelectedStageId] = useState<WorkflowStageId | null>(
    initialFocus.stageId,
  );
  const [stageToolFocus, setStageToolFocus] = useState<WorkflowToolId | null>(
    initialFocus.tool,
  );
  const [stageBuildSection, setStageBuildSection] = useState<BuildSectionId | null>(
    initialFocus.buildSection,
  );
  const [stageTaskId, setStageTaskId] = useState<string | null>(null);
  const [stageNonce, setStageNonce] = useState(initialFocus.stageId ? 1 : 0);
  const [storageError, setStorageError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [analysisError, setAnalysisError] = useState<string | null>(null);
  const [alternativesError, setAlternativesError] = useState<string | null>(null);
  const [busyStageId, setBusyStageId] = useState<string | null>(null);
  const [generating, setGenerating] = useState(false);
  const [blueprintPhase, setBlueprintPhase] = useState<"analysis" | "blueprint" | null>(null);
  const [rechecking, setRechecking] = useState(false);
  const [rerunningCompatibility, setRerunningCompatibility] = useState(false);
  const [componentBusyKey, setComponentBusyKey] = useState<string | null>(null);
  const [applyingCompatibilityAlternative, setApplyingCompatibilityAlternative] = useState<
    string | null
  >(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [generatingAlternatives, setGeneratingAlternatives] = useState(false);
  const [applyingAlternative, setApplyingAlternative] = useState(false);
  const [supervisionAcknowledged, setSupervisionAcknowledged] = useState(false);

  // Phase 4: adaptive build plan state.
  const projectRef = useRef<EngineeringProject | null>(null);
  const [generatingBuildPlan, setGeneratingBuildPlan] = useState(false);
  const [buildPlanError, setBuildPlanError] = useState<string | null>(null);
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [pendingChange, setPendingChange] = useState<{
    proposed: ProposedChange;
    preview: ProjectChangePreview;
  } | null>(null);
  const [pendingChangeError, setPendingChangeError] = useState<string | null>(null);
  const [applyingChange, setApplyingChange] = useState(false);
  const [changeNotice, setChangeNotice] = useState<string | null>(null);
  const [guidanceBusyTaskId, setGuidanceBusyTaskId] = useState<string | null>(null);
  const [guidanceError, setGuidanceError] = useState<string | null>(null);
  const [troubleshootingActiveRecordId, setTroubleshootingActiveRecordId] = useState<
    string | null
  >(null);
  const [troubleshootingAiBusyRecordId, setTroubleshootingAiBusyRecordId] = useState<
    string | null
  >(null);
  const [troubleshootingError, setTroubleshootingError] = useState<string | null>(null);
  const [settingsDirty, setSettingsDirty] = useState(false);
  const [taskAnnouncement, setTaskAnnouncement] = useState("");
  const [pendingLeave, setPendingLeave] = useState<{ label: string; run: () => void } | null>(
    null,
  );
  const [studioFocusRequest, setStudioFocusRequest] = useState<{
    instanceIds: string[];
    issueId: string | null;
    nonce: number;
  } | null>(null);
  const studioFocusNonceRef = useRef(0);
  const studioSimulationNonceRef = useRef(0);
  const [studioSimulationRequest, setStudioSimulationRequest] = useState<{
    type?: StudioSimulationType;
    runId?: string;
    nonce: number;
  } | null>(null);
  const studioFlushRef = useRef<(() => Promise<boolean>) | null>(null);
  const registerStudioFlush = useCallback((flush: (() => Promise<boolean>) | null) => {
    studioFlushRef.current = flush;
  }, []);
  const storageAlertRef = useRef<HTMLDivElement>(null);

  function resolveReturnTask(
    focus: LocationFocus,
    currentRoadmap: ReturnType<typeof buildProjectRoadmap>,
  ) {
    if (!focus.returnStageId || !focus.returnTaskId) return null;
    const stage = currentRoadmap.stages.find((item) => item.id === focus.returnStageId);
    const step = stage?.steps.find(
      (item) => item.id === focus.returnTaskId || item.taskId === focus.returnTaskId,
    );
    return stage && step ? { stageId: stage.id, stepId: step.id, label: step.label } : null;
  }

  function applyLocationFocus(
    focus: LocationFocus,
    currentRoadmap: ReturnType<typeof buildProjectRoadmap>,
  ) {
    if (focus.resource) {
      setActiveTab(focus.resource);
      setReturnTask(resolveReturnTask(focus, currentRoadmap));
      setActiveTask(null);
      setStageToolFocus(null);
      setStageBuildSection(null);
      setStageTaskId(null);
      return;
    }
    if (focus.tab === "blueprint") {
      setActiveTab("blueprint");
      setActiveTask(null);
      setReturnTask(null);
      return;
    }
    if (focus.tab === "studio") {
      setActiveTab("studio");
      setActiveTask(null);
      setStageToolFocus(null);
      setStageBuildSection(null);
      setStageTaskId(null);
      setReturnTask(resolveReturnTask(focus, currentRoadmap));
      return;
    }
    if (focus.tab === "resources") {
      setActiveTab("resources");
      setActiveTask(null);
      setReturnTask(null);
      return;
    }
    setActiveTab("roadmap");
    setReturnTask(null);
    setSelectedStageId(focus.stageId);
    expandedStageOverrideRef.current = focus.stageId ?? "default";
    setExpandedStageOverride(focus.stageId ?? "default");
    let resolved: { stageId: WorkflowStageId; stepId: string } | null = null;
    if (focus.stageId && (focus.taskId || focus.tool)) {
      const stage = currentRoadmap.stages.find((item) => item.id === focus.stageId);
      const step = stage
        ? findStepInStage(stage, {
            taskId: focus.taskId,
            tool: focus.tool,
            buildSection: focus.buildSection,
          })
        : null;
      if (stage && step) resolved = { stageId: stage.id, stepId: step.id };
    }
    setActiveTask(resolved);
    const resolvedStage = resolved
      ? currentRoadmap.stages.find((item) => item.id === resolved!.stageId)
      : null;
    const resolvedStep = resolvedStage && resolved
      ? resolvedStage.steps.find((item) => item.id === resolved!.stepId) ?? null
      : null;
    setStageToolFocus(resolvedStep ? (focus.tool ?? resolvedStep.tool) : null);
    setStageBuildSection(resolved ? focus.buildSection : null);
    setStageTaskId(null);
    setStageNonce((value) => value + 1);
  }

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const loaded = await getProjectRepository().get(projectId);
        if (cancelled) return;
        if (loaded) {
          projectRef.current = loaded;
          setProject(loaded);
          setLoadState("ready");
          applyLocationFocus(initialFocus, buildProjectRoadmap(loaded));
        } else {
          setLoadState("missing");
        }
      } catch {
        if (!cancelled) setLoadState("error");
      }
    })();
    return () => {
      cancelled = true;
    };
    // The initial URL focus is resolved once per project load.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectId]);

  useEffect(() => {
    function handlePopState() {
      const base = projectRef.current;
      if (!base) return;
      applyLocationFocus(readLocationFocus(), buildProjectRoadmap(base));
    }
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
    // Navigation handlers read the latest project through refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!pendingChange) return;
    const panel = document.getElementById("change-impact-panel");
    if (panel && typeof panel.scrollIntoView === "function") {
      panel.scrollIntoView({ block: "start" });
    }
  }, [pendingChange]);

  useEffect(() => {
    if (!storageError) return;
    const node = storageAlertRef.current;
    if (!node) return;
    if (typeof node.scrollIntoView === "function") {
      node.scrollIntoView({ block: "center" });
    }
    node.focus({ preventScroll: true });
  }, [storageError]);

  useEffect(() => {
    if (!settingsDirty) return;
    function handleBeforeUnload(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = "";
    }
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [settingsDirty]);

  useEffect(() => {
    if (!pendingLeave) return;
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setPendingLeave(null);
    }
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [pendingLeave]);

  async function persistDetailed(
    next: EngineeringProject,
  ): Promise<{ saved: boolean; error: string | null }> {
    const previous = projectRef.current;
    const expectedUpdatedAt = previous?.updatedAt;
    try {
      await getProjectRepository().save(
        next,
        expectedUpdatedAt ? { expectedUpdatedAt } : undefined,
      );
      projectRef.current = next;
      setProject(next);
      setStorageError(null);
      return { saved: true, error: null };
    } catch (caught) {
      if (caught instanceof ProjectConflictError) {
        try {
          const latest = await getProjectRepository().get(next.id);
          if (latest) {
            projectRef.current = latest;
            setProject(latest);
          }
        } catch {
          // Keep the last loaded project in memory when storage cannot be read.
        }
      }
      const message =
        caught instanceof ProjectStorageError ? caught.message : saveErrorFallback(mode);
      setStorageError(message);
      return { saved: false, error: message };
    }
  }

  async function persist(next: EngineeringProject): Promise<boolean> {
    // Save derived task completions when criteria become true from real project
    // work. Reopened/student decisions stay untouched.
    const roadmapForSave = buildProjectRoadmap(next);
    const records = { ...getRoadmapTaskRecords(next) };
    let changed = false;
    for (const stage of roadmapForSave.stages) {
      for (const step of stage.steps) {
        if (!step.required || !step.criteriaMet || step.completionStatus !== "none") continue;
        records[roadmapTaskKey(stage.id, step.id)] = {
          stageId: stage.id,
          stepId: step.id,
          status: "completed",
          updatedAt: next.updatedAt,
          completedAt: next.updatedAt,
          reopenedAt: null,
        };
        changed = true;
      }
    }
    const subtaskRecords = getRoadmapSubtaskRecords(next);
    const prepared: EngineeringProject = changed
      ? {
          ...next,
          roadmapTasks: {
            version: 1 as const,
            records,
            ...(Object.keys(subtaskRecords).length > 0 ? { subtasks: subtaskRecords } : {}),
          },
        }
      : next;
    return (await persistDetailed(prepared)).saved;
  }

  async function handleSaveStudioDesign(design: StudioDesign): Promise<StudioSaveResult> {
    const base = projectRef.current ?? project;
    if (!base) {
      return {
        saved: false,
        error: "The project is not loaded yet. Reload and try again.",
      };
    }
    const now = nowIso();
    let synced: ReturnType<typeof synchronizeStudioDesign>;
    try {
      synced = synchronizeStudioDesign(base, design, { now });
    } catch (caught) {
      return {
        saved: false,
        error:
          caught instanceof Error && caught.message
            ? caught.message
            : "FORGE could not synchronize that Studio design.",
      };
    }
    const result = await persistDetailed(synced.project);
    if (!result.saved) {
      return { saved: false, error: result.error ?? undefined };
    }
    return {
      saved: true,
      design: projectRef.current?.studioDesign ?? synced.design,
      change: synced.change,
    };
  }

  async function handleSaveSimulationRun(
    run: StudioSimulationRun,
  ): Promise<{ saved: boolean; error?: string }> {
    const base = projectRef.current ?? project;
    if (!base) {
      return { saved: false, error: "The project is not loaded yet. Reload and try again." };
    }
    const now = nowIso();
    const existingRuns = normalizeStudioSimulationRuns(base.studioSimulationRuns);
    const runs = existingRuns.some((item) => item.id === run.id)
      ? existingRuns
      : [...existingRuns, run];
    let next: EngineeringProject = {
      ...base,
      studioSimulationRuns: runs,
      updatedAt: now,
    };
    next = syncSimulationReviewTask(next, run, now);
    const result = await persistDetailed(next);
    if (!result.saved) {
      return {
        saved: false,
        error: result.error ?? "FORGE could not save that simulation result.",
      };
    }
    return { saved: true };
  }

  function handleOpenStudioSimulation(
    type?: StudioSimulationType,
    runId?: string,
  ) {
    studioSimulationNonceRef.current += 1;
    setStudioSimulationRequest({
      type,
      runId,
      nonce: studioSimulationNonceRef.current,
    });
    applyPrimaryTab("studio");
  }

  async function handleSaveDesignRevision(
    label: string,
  ): Promise<{ saved: boolean; error?: string }> {
    const base = projectRef.current ?? project;
    if (!base?.studioDesign) {
      return {
        saved: false,
        error: "Save a 3D Studio assembly before saving a design revision.",
      };
    }
    const now = nowIso();
    try {
      const synced = synchronizeStudioDesign(base, base.studioDesign, {
        now,
        explicitRevision: true,
        revisionLabel: label.trim() || undefined,
      });
      const result = await persistDetailed(synced.project);
      return result.saved
        ? { saved: true }
        : { saved: false, error: result.error ?? "FORGE could not save that design revision." };
    } catch (caught) {
      return {
        saved: false,
        error:
          caught instanceof Error && caught.message
            ? caught.message
            : "FORGE could not save that design revision.",
      };
    }
  }

  async function leaveStudio(run: () => void) {
    if (activeTab !== "studio") {
      run();
      return;
    }
    const flush = studioFlushRef.current;
    if (!flush) {
      run();
      return;
    }
    try {
      const saved = await flush();
      if (!saved) return;
    } catch {
      return;
    }
    run();
  }

  async function handleSaveSettings(
    patch: ProjectSettingsPatch,
  ): Promise<ProjectSettingsSaveOutcome> {
    const base = projectRef.current ?? project;
    if (!base) return { status: "error", error: "The project is not loaded yet. Reload and try again." };
    if (base.buildBlueprint) {
      const proposed: ProposedChange = {
        kind: "settings",
        title: patch.title,
        objective: patch.objective,
        desiredOutcome: patch.desiredOutcome,
        budget: patch.budget,
        availableTools: patch.availableTools,
        availableMaterials: patch.availableMaterials,
      };
      try {
        const preview = previewProjectChange(base, proposed, nowIso());
        setPendingChange({ proposed, preview });
        setPendingChangeError(null);
        setChangeNotice(null);
        return { status: "pending-approval" };
      } catch (caught) {
        return {
          status: "error",
          error:
            caught instanceof Error && caught.message
              ? caught.message
              : "FORGE could not prepare the settings change for review.",
        };
      }
    }
    const updated: EngineeringProject = {
      ...base,
      title: patch.title,
      objective: patch.objective,
      desiredOutcome: patch.desiredOutcome,
      budget: patch.budget,
      availableTools: patch.availableTools,
      availableMaterials: patch.availableMaterials,
      updatedAt: nowIso(),
    };
    const next = updated.blueprint ? rerunProjectCompatibility(updated, nowIso()) : updated;
    const result = await persistDetailed(next);
    return result.saved
      ? { status: "saved" }
      : { status: "error", error: result.error ?? "FORGE could not save the project settings." };
  }

  async function handleStageStatus(stageId: string, nextStatus: StageStatus) {
    const base = projectRef.current ?? project;
    if (!base?.blueprint) return;
    setBusyStageId(stageId);
    setActionError(null);
    const next = updateStageStatus(base, stageId, nextStatus, nowIso());
    await persist(next);
    setBusyStageId(null);
  }

  async function handleRecheck() {
    const base = projectRef.current ?? project;
    if (!base?.blueprint) return;
    setRechecking(true);
    setActionError(null);
    const next = rerunProjectCompatibility(base, nowIso());
    await persist(next);
    setRechecking(false);
  }

  async function handleRerunCompatibility() {
    const base = projectRef.current ?? project;
    if (!base?.blueprint) return;
    setRerunningCompatibility(true);
    setActionError(null);
    try {
      const next = rerunProjectCompatibility(base, nowIso());
      await persist(next);
    } catch (caught) {
      setActionError(
        caught instanceof Error && caught.message
          ? caught.message
          : "FORGE could not re-run the compatibility checks.",
      );
    } finally {
      setRerunningCompatibility(false);
    }
  }

  async function handleComponentOperation(
    busyKey: string,
    proposed: ProposedChange,
    legacyOperation: (base: EngineeringProject) => EngineeringProject,
    fallbackMessage: string,
  ) {
    const base = projectRef.current ?? project;
    if (!base?.blueprint) return;
    setComponentBusyKey(busyKey);
    setActionError(null);
    try {
      if (base.buildBlueprint) {
        // Adaptive workflow: show the deterministic impact report first.
        const preview = previewProjectChange(base, proposed, nowIso());
        setPendingChange({ proposed, preview });
        setPendingChangeError(null);
        setChangeNotice(null);
      } else {
        const next = legacyOperation(base);
        if (next !== base) {
          // Restoring an earlier configuration is an explicit rollback, not a
          // new incompatible design choice. Other edits must not silently add
          // a known incompatibility.
          if (proposed.kind !== "restore-component-history") {
            assertNoIntroducedIncompatibility(base, next, "change");
          }
          await persist(next);
        }
      }
    } catch (caught) {
      setActionError(
        caught instanceof Error && caught.message ? caught.message : fallbackMessage,
      );
    } finally {
      setComponentBusyKey(null);
    }
  }

  async function handleApplyCompatibilityAlternative(alternativeId: string) {
    const base = projectRef.current ?? project;
    if (!base?.blueprint) return;
    setApplyingCompatibilityAlternative(alternativeId);
    setActionError(null);
    try {
      if (base.buildBlueprint) {
        const proposed: ProposedChange = {
          kind: "apply-compatibility-alternative",
          alternativeId,
        };
        const preview = previewProjectChange(base, proposed, nowIso());
        setPendingChange({ proposed, preview });
        setPendingChangeError(null);
        setChangeNotice(null);
      } else {
        const next = applyComponentAlternative(base, alternativeId, nowIso());
        assertNoIntroducedIncompatibility(base, next, "compatibility change");
        await persist(next);
      }
    } catch (caught) {
      setActionError(
        caught instanceof Error && caught.message
          ? caught.message
          : "FORGE could not apply that compatibility change.",
      );
    } finally {
      setApplyingCompatibilityAlternative(null);
    }
  }

  async function handleGenerateBlueprint() {
    if (!project?.interpretation) return;
    const interpretation = project.interpretation;
    if (interpretation.safetyAssessment.status === "restricted") return;
    if (
      interpretation.safetyAssessment.status === "supervision-advised" &&
      !supervisionAcknowledged
    ) {
      setActionError("Confirm that you will work with qualified supervision before generating the blueprint.");
      return;
    }

    setGenerating(true);
    setActionError(null);
    const base = projectRef.current ?? project;
    const constraints = constraintsFromProject(base);

    try {
      let analysis: EngineeringAnalysis | null = base.engineeringAnalysis ?? null;
      if (!analysis) {
        setBlueprintPhase("analysis");
        const analyzed = await postJson<{ analysis: EngineeringAnalysis }>("/api/ai/analyze-idea", {
          interpretation,
          constraints,
          clarifications: base.clarifications ?? [],
        });
        if (!analyzed?.analysis || typeof analyzed.analysis !== "object") {
          throw new Error("FORGE received an incomplete engineering analysis. Please try again.");
        }
        analysis = analyzed.analysis;
      }
      setBlueprintPhase("blueprint");
      const data = await postJson<{ blueprint: EngineeringBlueprint }>(
        "/api/ai/generate-blueprint",
        {
          interpretation,
          constraints,
          analysis,
          clarifications: base.clarifications ?? [],
        },
      );
      const latest = projectRef.current ?? base;
      if (latest.blueprint) {
        throw new Error("This project already has an engineering design. Reload to continue from it.");
      }
      const next = applyGeneratedProjectPackage(latest, data.blueprint, {
        now: nowIso(),
        interpretation: latest.interpretation,
        analysis,
      });
      await persist(next);
    } catch (caught) {
      setActionError(
        caught instanceof Error && caught.message
          ? caught.message
          : "FORGE could not generate the blueprint. Please try again.",
      );
    } finally {
      setGenerating(false);
      setBlueprintPhase(null);
    }
  }

  async function handleAnalyzeIdea() {
    const base = projectRef.current ?? project;
    if (!base?.interpretation) return;
    if (base.interpretation.safetyAssessment.status === "restricted") return;
    setAnalyzing(true);
    setAnalysisError(null);
    try {
      const data = await postJson<{ analysis: EngineeringAnalysis }>("/api/ai/analyze-idea", {
        interpretation: base.interpretation,
        constraints: constraintsFromProject(base),
        clarifications: base.clarifications ?? [],
      });
      if (!data?.analysis || typeof data.analysis !== "object") {
        throw new Error("FORGE received an incomplete engineering analysis. Please try again.");
      }
      const latest = projectRef.current ?? base;
      const next: EngineeringProject = {
        ...latest,
        engineeringAnalysis: data.analysis,
        updatedAt: nowIso(),
      };
      await persist(next);
    } catch (caught) {
      setAnalysisError(
        caught instanceof Error && caught.message
          ? caught.message
          : "FORGE could not analyze this idea. Please try again.",
      );
    } finally {
      setAnalyzing(false);
    }
  }

  async function handleGenerateAlternatives() {
    const base = projectRef.current ?? project;
    if (!base?.interpretation || !base.blueprint) return;
    setGeneratingAlternatives(true);
    setAlternativesError(null);
    try {
      const data = await postJson<{ alternatives: ProjectAlternative[] }>(
        "/api/ai/generate-alternatives",
        {
          interpretation: base.interpretation,
          constraints: constraintsFromProject(base),
          blueprint: base.blueprint,
        },
      );
      if (!Array.isArray(data?.alternatives) || data.alternatives.length === 0) {
        throw new Error("The AI returned no usable alternatives. Please try again.");
      }
      const latest = projectRef.current ?? base;
      const next = setProjectAlternatives(latest, data.alternatives, nowIso());
      await persist(next);
    } catch (caught) {
      setAlternativesError(
        caught instanceof Error && caught.message
          ? caught.message
          : "FORGE could not propose alternatives. Please try again.",
      );
    } finally {
      setGeneratingAlternatives(false);
    }
  }

  async function handleSelectAlternative(alternativeId: string, reason: string) {
    const base = projectRef.current ?? project;
    if (!base?.blueprint) return;
    setApplyingAlternative(true);
    setAlternativesError(null);
    try {
      if (base.buildBlueprint) {
        const proposed: ProposedChange = { kind: "alternative", alternativeId, reason };
        const preview = previewProjectChange(base, proposed, nowIso());
        setPendingChange({ proposed, preview });
        setPendingChangeError(null);
        setChangeNotice(null);
      } else {
        const next = selectProjectAlternative(base, alternativeId, reason, nowIso());
        if (next !== base) {
          await persist(next);
        } else {
          setAlternativesError("That alternative is no longer available. Generate alternatives again.");
        }
      }
    } catch (caught) {
      setAlternativesError(
        caught instanceof Error && caught.message
          ? caught.message
          : "FORGE could not apply this alternative. Please try again.",
      );
    } finally {
      setApplyingAlternative(false);
    }
  }

  async function handleRestoreOriginal() {
    const base = projectRef.current ?? project;
    if (!base?.originalBlueprint) return;
    setApplyingAlternative(true);
    setAlternativesError(null);
    try {
      if (base.buildBlueprint) {
        const proposed: ProposedChange = { kind: "restore-original" };
        const preview = previewProjectChange(base, proposed, nowIso());
        setPendingChange({ proposed, preview });
        setPendingChangeError(null);
        setChangeNotice(null);
      } else {
        const next = restoreOriginalProjectDesign(base, nowIso());
        await persist(next);
      }
    } catch (caught) {
      setAlternativesError(
        caught instanceof Error && caught.message
          ? caught.message
          : "FORGE could not restore the original design. Please try again.",
      );
    } finally {
      setApplyingAlternative(false);
    }
  }

  /* ---------------------------------------------------------------------- */
  /* Phase 4: adaptive blueprint handlers                                   */
  /* ---------------------------------------------------------------------- */

  async function handleGenerateBuildPlan(stayInStage = false) {
    const base = projectRef.current ?? project;
    if (!base?.blueprint) return;
    if (base.buildBlueprint) {
      if (!stayInStage) openLegacyTool("build-plan");
      return;
    }
    setGeneratingBuildPlan(true);
    setBuildPlanError(null);
    setActionError(null);
    try {
      const next = generateProjectBuildBlueprint(base, nowIso());
      if (next === base) {
        throw new Error(
          "FORGE could not generate a build plan because the engineering blueprint is missing or a plan already exists.",
        );
      }
      const saved = await persist(next);
      if (saved && !stayInStage) openLegacyTool("build-plan");
    } catch (caught) {
      setBuildPlanError(
        caught instanceof Error && caught.message
          ? caught.message
          : "FORGE could not generate the build plan.",
      );
    } finally {
      setGeneratingBuildPlan(false);
    }
  }

  function handleSelectTask(taskId: string | null) {
    setGuidanceError(null);
    setSelectedTaskId(taskId);
  }

  function handleOpenTask(taskId: string) {
    handleSelectTask(taskId);
    const base = projectRef.current ?? project;
    if (!base) return;
    const currentRoadmap = buildProjectRoadmap(base);
    const buildTarget = findBuildStepForTask(currentRoadmap, taskId);
    if (buildTarget) {
      openTaskFocus(buildTarget.stage.id, buildTarget.step.id);
      return;
    }
    for (const stage of currentRoadmap.stages) {
      const step = stage.steps.find((item) => item.id === taskId || item.taskId === taskId);
      if (step) {
        openTaskFocus(stage.id, step.id);
        return;
      }
    }
    if (activeTab !== "roadmap") openLegacyTool("build-plan");
  }

  async function handleStartTask(taskId: string): Promise<boolean> {
    const base = projectRef.current ?? project;
    if (!base?.buildBlueprint) return false;
    setActionError(null);
    try {
      const saved = await persist(startBuildTask(base, taskId, nowIso()));
      if (!saved) return false;
      setTaskAnnouncement("Task started.");
      return true;
    } catch (caught) {
      setActionError(
        caught instanceof Error && caught.message
          ? caught.message
          : "FORGE could not start that build task.",
      );
      return false;
    }
  }

  async function handleCompleteTask(taskId: string, note?: string): Promise<boolean> {
    const base = projectRef.current ?? project;
    if (!base?.buildBlueprint) return false;
    setActionError(null);
    try {
      // Explicit confirmation is always required; tasks never complete automatically.
      const saved = await persist(
        completeBuildTask(base, taskId, { confirm: true, note }, nowIso()),
      );
      if (!saved) return false;
      setTaskAnnouncement("Task completed.");
      return true;
    } catch (caught) {
      setActionError(
        caught instanceof Error && caught.message
          ? caught.message
          : "FORGE could not mark that build task complete.",
      );
      return false;
    }
  }

  async function handleReopenTask(taskId: string): Promise<boolean> {
    const base = projectRef.current ?? project;
    if (!base?.buildBlueprint) return false;
    setActionError(null);
    try {
      const reopened = clearRoadmapStepSubtasks(
        reopenBuildTask(base, taskId, undefined, nowIso()),
        "build",
        `build-task-${taskId}`,
      );
      const saved = await persist(reopened);
      if (!saved) return false;
      setTaskAnnouncement("Task reopened.");
      return true;
    } catch (caught) {
      setActionError(
        caught instanceof Error && caught.message
          ? caught.message
          : "FORGE could not reopen that build task.",
      );
      return false;
    }
  }

  async function handleUnblockTask(taskId: string): Promise<boolean> {
    const base = projectRef.current ?? project;
    if (!base?.buildBlueprint) return false;
    setActionError(null);
    try {
      const saved = await persist(unblockBuildTask(base, taskId, nowIso()));
      if (!saved) return false;
      setTaskAnnouncement("Blocker cleared.");
      return true;
    } catch (caught) {
      setActionError(
        caught instanceof Error && caught.message
          ? caught.message
          : "FORGE could not clear that blocker.",
      );
      return false;
    }
  }

  async function handleAddTaskNote(taskId: string, kind: TaskNoteKind, text: string) {
    const base = projectRef.current ?? project;
    if (!base?.buildBlueprint) return;
    setActionError(null);
    try {
      await persist(addBuildTaskNote(base, taskId, { kind, text }, nowIso()));
    } catch (caught) {
      setActionError(
        caught instanceof Error && caught.message
          ? caught.message
          : "FORGE could not save that task note.",
      );
    }
  }

  async function handleRequestGuidance(taskId: string) {
    const base = projectRef.current ?? project;
    if (!base?.buildBlueprint) return;
    setGuidanceBusyTaskId(taskId);
    setGuidanceError(null);
    try {
      const context = buildBlueprintGuidanceContext(base, [taskId]);
      if (!context) {
        throw new Error("That build task is no longer in the current build plan.");
      }
      const data = await postJson<{ guidance: BlueprintGuidanceResponse }>(
        "/api/ai/blueprint-guidance",
        context,
      );
      const entry = data.guidance?.taskGuidance?.find((item) => item.taskId === taskId);
      if (
        !entry ||
        typeof entry.summary !== "string" ||
        entry.summary.trim().length === 0 ||
        typeof entry.whyItMatters !== "string" ||
        entry.whyItMatters.trim().length === 0 ||
        !Array.isArray(entry.procedure) ||
        entry.procedure.length === 0
      ) {
        throw new Error("The AI returned incomplete guidance for this task. Please try again.");
      }
      const latest = projectRef.current ?? base;
      const next = applyTaskAiGuidance(
        latest,
        taskId,
        {
          summary: entry.summary,
          whyItMatters: entry.whyItMatters,
          procedure: entry.procedure,
          verificationSteps: Array.isArray(entry.verificationSteps)
            ? entry.verificationSteps
            : [],
          commonProblems: Array.isArray(entry.commonProblems) ? entry.commonProblems : [],
          safetyNotes: Array.isArray(entry.safetyNotes) ? entry.safetyNotes : [],
        },
        nowIso(),
      );
      await persist(next);
    } catch (caught) {
      setGuidanceError(
        caught instanceof Error && caught.message
          ? caught.message
          : "FORGE could not get AI guidance for this task. Please try again.",
      );
    } finally {
      setGuidanceBusyTaskId(null);
    }
  }

  async function handleCreateTroubleshooting(problem: string) {
    const base = projectRef.current ?? project;
    if (!base?.blueprint) return;
    setTroubleshootingError(null);
    try {
      const record = buildTroubleshootingRecord(base, problem, nowIso());
      const saved = await persist(upsertTroubleshootingRecord(base, record));
      if (saved) setTroubleshootingActiveRecordId(record.id);
    } catch (caught) {
      setTroubleshootingError(
        caught instanceof Error && caught.message
          ? caught.message
          : "FORGE could not analyze that problem.",
      );
    }
  }

  async function handleSuggestTroubleshooting(recordId: string) {
    const base = projectRef.current ?? project;
    if (!base?.blueprint) return;
    setTroubleshootingAiBusyRecordId(recordId);
    setTroubleshootingError(null);
    try {
      const record = (base.troubleshootingHistory ?? []).find((item) => item.id === recordId);
      if (!record) throw new Error("That troubleshooting record is no longer available.");
      const context = buildTroubleshootingAiContext(base, record);
      const deterministic = summarizeTroubleshootingForAi(record);
      const data = await postJson<{ suggestions: TroubleshootingSuggestionResponse }>(
        "/api/ai/troubleshooting",
        { context, deterministic },
      );
      if (!data.suggestions || !Array.isArray(data.suggestions.hypotheses)) {
        throw new Error("The AI returned an unreadable troubleshooting response. Please try again.");
      }
      const latest = projectRef.current ?? base;
      const latestRecord = (latest.troubleshootingHistory ?? []).find(
        (item) => item.id === recordId,
      );
      if (!latestRecord) throw new Error("That troubleshooting record is no longer available.");
      const merged = applyAiTroubleshootingSuggestions(latestRecord, data.suggestions, nowIso());
      await persist(upsertTroubleshootingRecord(latest, merged));
    } catch (caught) {
      setTroubleshootingError(
        caught instanceof Error && caught.message
          ? caught.message
          : "FORGE could not get AI troubleshooting suggestions. Please try again.",
      );
    } finally {
      setTroubleshootingAiBusyRecordId(null);
    }
  }

  async function handleResolveTroubleshooting(recordId: string, notes: string) {
    const base = projectRef.current ?? project;
    if (!base) return;
    setTroubleshootingError(null);
    try {
      const next = resolveTroubleshootingRecord(base, recordId, notes, nowIso());
      await persist(next);
    } catch (caught) {
      setTroubleshootingError(
        caught instanceof Error && caught.message
          ? caught.message
          : "FORGE could not resolve that troubleshooting record.",
      );
    }
  }

  function handleRequestProjectChange(proposed: ProposedChange) {
    const base = projectRef.current ?? project;
    if (!base?.blueprint) return;
    if (!base.buildBlueprint) {
      setPendingChangeError("Generate the build plan before proposing adaptive changes.");
      return;
    }
    setPendingChangeError(null);
    setActionError(null);
    setChangeNotice(null);
    try {
      const preview = previewProjectChange(base, proposed, nowIso());
      setPendingChange({ proposed, preview });
    } catch (caught) {
      setPendingChangeError(
        caught instanceof Error && caught.message
          ? caught.message
          : "FORGE could not prepare the change preview.",
      );
    }
  }

  async function handleApproveChange() {
    const base = projectRef.current ?? project;
    if (!base || !pendingChange) return;
    setApplyingChange(true);
    setActionError(null);
    try {
      const result = applyApprovedProjectChange(base, pendingChange.proposed, nowIso());
      const saved = await persist(result.project);
      if (saved) {
        setPendingChange(null);
        setPendingChangeError(null);
        setSelectedTaskId((current) =>
          current && result.project.buildBlueprint?.tasks.some((task) => task.id === current)
            ? current
            : null,
        );
        setChangeNotice(
          `Approved and applied "${result.change.title}". Build plan revised to revision ${result.change.nextRevision ?? result.project.buildBlueprint?.revision ?? "?"}; ${result.change.affectedTaskIds.length} affected task${result.change.affectedTaskIds.length === 1 ? "" : "s"} updated, ${result.change.unaffectedTaskIds.length} preserved, and completed-task history kept.`,
        );
      }
    } catch (caught) {
      setActionError(
        caught instanceof Error && caught.message
          ? caught.message
          : "FORGE could not apply the approved change.",
      );
    } finally {
      setApplyingChange(false);
    }
  }

  function handleCancelChange() {
    setPendingChange(null);
    setPendingChangeError(null);
  }

  function syncUrl(
    state: {
      tab: PrimaryTabId;
      stageId?: WorkflowStageId | null;
      stepId?: string | null;
      tool?: WorkflowToolId | null;
      buildSection?: BuildSectionId | null;
      resource?: ResourceTabId | null;
      returnTask?: { stageId: WorkflowStageId; stepId: string } | null;
    },
    mode: "push" | "replace" = "push",
  ) {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams();
    if (state.tab === "blueprint") params.set("tab", "blueprint");
    if (state.tab === "studio") params.set("tab", "studio");
    if (state.tab === "resources") {
      params.set("tab", "resources");
      if (state.resource) params.set("resource", state.resource);
    }
    if (state.tab === "roadmap") {
      if (state.stageId) params.set("stage", state.stageId);
      if (state.stepId) params.set("task", state.stepId);
      if (state.tool) params.set("tool", state.tool);
      if (state.buildSection) params.set("section", state.buildSection);
    }
    if (state.returnTask) {
      params.set("fromStage", state.returnTask.stageId);
      params.set("fromTask", state.returnTask.stepId);
    }
    const query = params.toString();
    const nextUrl = `${window.location.pathname}${query ? `?${query}` : ""}`;
    const currentUrl = `${window.location.pathname}${window.location.search}`;
    if (nextUrl === currentUrl) return;
    if (mode === "replace") window.history.replaceState(null, "", nextUrl);
    else window.history.pushState(null, "", nextUrl);
  }

  function openTaskFocus(
    stageId: WorkflowStageId,
    stepId: string,
    options: { tool?: WorkflowToolId | null; buildSection?: BuildSectionId | null } = {},
  ) {
    const base = projectRef.current ?? project;
    if (!base) return;
    const currentRoadmap = buildProjectRoadmap(base);
    const stage = currentRoadmap.stages.find((item) => item.id === stageId);
    const step = stage?.steps.find((item) => item.id === stepId || item.taskId === stepId);
    if (!stage || !step) return;
    const nextTool = options.tool ?? step.tool;
    const nextSection = options.buildSection ?? step.buildSection;
    setSelectedStageId(stage.id);
    expandedStageOverrideRef.current = stage.id;
    setExpandedStageOverride(stage.id);
    setActiveTask({ stageId: stage.id, stepId: step.id });
    setStageToolFocus(nextTool);
    setStageBuildSection(nextSection);
    setStageTaskId(null);
    setStageNonce((value) => value + 1);
    setActiveTab("roadmap");
    setReturnTask(null);
    syncUrl({
      tab: "roadmap",
      stageId: stage.id,
      stepId: step.id,
      tool: nextTool,
      buildSection: nextSection,
    });
  }

  function handleToggleStage(stageId: WorkflowStageId) {
    const currentExpanded =
      expandedStageOverride === "default" ? roadmap.currentStageId : expandedStageOverride;
    const next = currentExpanded === stageId ? null : stageId;
    expandedStageOverrideRef.current = next;
    setExpandedStageOverride(next);
    setSelectedStageId(next);
    setActiveTask(null);
    setStageToolFocus(null);
    setStageBuildSection(null);
    setStageTaskId(null);
    syncUrl({ tab: "roadmap", stageId: next });
  }

  function handleSelectStage(stageId: WorkflowStageId) {
    expandedStageOverrideRef.current = stageId;
    setExpandedStageOverride(stageId);
    setSelectedStageId(stageId);
    setActiveTask(null);
    setStageToolFocus(null);
    setStageBuildSection(null);
    setStageTaskId(null);
    syncUrl({ tab: "roadmap", stageId });
  }

  function applyPrimaryTab(tab: PrimaryTabId) {
    if (activeTab === "studio" && tab !== "studio") {
      void leaveStudio(() => applyPrimaryTabNow(tab));
      return;
    }
    applyPrimaryTabNow(tab);
  }

  function applyPrimaryTabNow(tab: PrimaryTabId) {
    setActiveTab(tab);
    if (tab === "roadmap") {
      setActiveTask(null);
      setReturnTask(null);
      setStageToolFocus(null);
      setStageBuildSection(null);
      setStageTaskId(null);
      const base = projectRef.current;
      const currentRoadmap = base ? buildProjectRoadmap(base) : null;
      const nextStageId =
        expandedStageOverride !== "default"
          ? expandedStageOverride
          : currentRoadmap?.currentStageId ?? null;
      setSelectedStageId(nextStageId);
      setExpandedStageOverride(expandedStageOverride);
      syncUrl({ tab: "roadmap", stageId: nextStageId });
      return;
    }
    setActiveTask(null);
    if (tab === "blueprint") {
      setReturnTask(null);
      syncUrl({ tab: "blueprint" });
      return;
    }
    if (tab === "studio") {
      setReturnTask(null);
      setStageToolFocus(null);
      setStageBuildSection(null);
      setStageTaskId(null);
      syncUrl({ tab: "studio" });
      return;
    }
    setReturnTask(null);
    syncUrl({ tab: "resources" });
  }

  function openPrimaryTab(tab: PrimaryTabId) {
    if (tab !== activeTab && activeTab === "settings" && settingsDirty) {
      const label = PRIMARY_TABS.find((item) => item.id === tab)?.label ?? "another tab";
      setPendingLeave({ label, run: () => applyPrimaryTab(tab) });
      return;
    }
    applyPrimaryTab(tab);
  }

  function applyLegacyTool(tool: ResourceTabId) {
    if (activeTab === "studio") {
      void leaveStudio(() => applyLegacyToolNow(tool));
      return;
    }
    applyLegacyToolNow(tool);
  }

  function applyLegacyToolNow(tool: ResourceTabId) {
    let nextReturn = returnTask;
    const base = projectRef.current;
    if (activeTask && base) {
      const currentRoadmap = buildProjectRoadmap(base);
      const stage = currentRoadmap.stages.find((item) => item.id === activeTask.stageId);
      const step = stage?.steps.find((item) => item.id === activeTask.stepId);
      if (stage && step) {
        nextReturn = { stageId: stage.id, stepId: step.id, label: step.label };
        setReturnTask(nextReturn);
        setActiveTask(null);
      }
    }
    setActiveTab(tool);
    syncUrl({ tab: "resources", resource: tool, returnTask: nextReturn });
  }

  function openLegacyTool(tool: ResourceTabId) {
    if (tool !== activeTab && activeTab === "settings" && settingsDirty) {
      const label =
        ALL_RESOURCE_TOOLS.find((item) => item.id === tool)?.label ?? "another resource";
      setPendingLeave({ label, run: () => applyLegacyTool(tool) });
      return;
    }
    applyLegacyTool(tool);
  }

  function handleReturnToTask() {
    if (!returnTask) return;
    const target = returnTask;
    const run = () => {
      setReturnTask(null);
      openTaskFocus(target.stageId, target.stepId, { tool: null, buildSection: null });
    };
    if (activeTab === "studio") {
      void leaveStudio(run);
      return;
    }
    if (activeTab === "settings" && settingsDirty) {
      setPendingLeave({ label: `the task "${target.label}"`, run });
      return;
    }
    run();
  }

  function handleOpenStudio(focus?: { instanceIds?: string[]; issueId?: string | null }) {
    studioFocusNonceRef.current += 1;
    setStudioFocusRequest({
      instanceIds: focus?.instanceIds ?? [],
      issueId: focus?.issueId ?? null,
      nonce: studioFocusNonceRef.current,
    });
    setReturnTask(null);
    setActiveTab("studio");
    syncUrl({ tab: "studio" });
  }

  function handleTabKeyDown(event: ReactKeyboardEvent<HTMLButtonElement>, index: number) {
    if (!["ArrowRight", "ArrowLeft", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    let nextIndex = index;
    if (event.key === "ArrowRight") nextIndex = (index + 1) % PRIMARY_TABS.length;
    else if (event.key === "ArrowLeft") nextIndex = (index - 1 + PRIMARY_TABS.length) % PRIMARY_TABS.length;
    else if (event.key === "Home") nextIndex = 0;
    else if (event.key === "End") nextIndex = PRIMARY_TABS.length - 1;
    const nextTab = PRIMARY_TABS[nextIndex];
    openPrimaryTab(nextTab.id);
    document.getElementById(`workspace-tab-${nextTab.id}`)?.focus();
  }

  function handleWorkflowAction(action: WorkflowAction) {
    if (action.kind === "define" && action.id === "define-requirements" && !project?.engineeringAnalysis && project?.interpretation) {
      void handleAnalyzeIdea();
    }
    if (action.kind === "compatibility" && action.id === "design-run-compatibility" && project?.blueprint) {
      void handleRerunCompatibility();
    }
    if (action.kind === "feasibility" && action.id === "validate-run-feasibility" && project?.blueprint) {
      void handleRecheck();
    }
    if (action.kind === "plan" && !project?.buildBlueprint) {
      void handleGenerateBuildPlan(true);
    }
    const base = projectRef.current ?? project;
    if (!base) return;
    const currentRoadmap = buildProjectRoadmap(base);
    const target = findStepForAction(currentRoadmap, action);
    if (target) {
      openTaskFocus(target.stage.id, target.step.id, {
        tool: action.tool,
        buildSection: action.buildSection,
      });
      return;
    }
    if (activeTab === "settings" && settingsDirty) {
      setPendingLeave({
        label: "the roadmap",
        run: () => handleSelectStage(action.targetStageId),
      });
      return;
    }
    handleSelectStage(action.targetStageId);
  }

  async function handleRoadmapTaskCompletion(
    stageId: WorkflowStageId,
    stepId: string,
    completed: boolean,
  ): Promise<boolean> {
    const base = projectRef.current ?? project;
    if (!base) return false;
    const currentRoadmap = buildProjectRoadmap(base);
    const stageIndex = currentRoadmap.stages.findIndex((stage) => stage.id === stageId);
    const currentStage = stageIndex >= 0 ? currentRoadmap.stages[stageIndex] : null;
    const step = currentStage?.steps.find((item) => item.id === stepId);
    if (!step) return false;
    if (completed && currentStage?.status === "upcoming") {
      const previousTitle =
        stageIndex > 0 ? currentRoadmap.stages[stageIndex - 1].title : "the previous phase";
      setActionError(`Complete ${previousTitle} before completing tasks in ${currentStage.title}.`);
      return false;
    }
    if (completed && !step.criteriaMet) {
      setActionError("Complete the task criteria before marking this task complete.");
      return false;
    }
    setActionError(null);
    const next = setRoadmapTaskCompletion(base, stageId, stepId, completed, nowIso());
    const saved = await persist(next);
    if (!saved) return false;
    setTaskAnnouncement(
      completed ? `Task completed: ${step.label}` : `Task reopened: ${step.label}`,
    );
    return true;
  }

  async function handleToggleSubtask(
    stageId: WorkflowStageId,
    stepId: string,
    subtaskId: string,
    completed: boolean,
  ): Promise<boolean> {
    const base = projectRef.current ?? project;
    if (!base) return false;
    setActionError(null);
    const next = setRoadmapSubtaskCompletion(base, stageId, stepId, subtaskId, completed, nowIso());
    const saved = await persist(next);
    if (!saved) return false;
    setTaskAnnouncement(completed ? "Subtask completed." : "Subtask reopened.");
    return true;
  }

  function handleOpenRoadmapTask(stageId: WorkflowStageId, step: WorkflowStageStep) {
    openTaskFocus(stageId, step.id);
  }

  function handleOpenStudioFromTask(
    stageId: WorkflowStageId,
    stepId: string,
    componentInstanceIds?: string[],
  ) {
    const base = projectRef.current ?? project;
    if (!base) return;
    const currentRoadmap = buildProjectRoadmap(base);
    const stage = currentRoadmap.stages.find((item) => item.id === stageId);
    const step = stage?.steps.find((item) => item.id === stepId || item.taskId === stepId);
    const nextReturn = {
      stageId,
      stepId: step?.id ?? stepId,
      label: step?.label ?? "Roadmap task",
    };
    studioFocusNonceRef.current += 1;
    setStudioFocusRequest({
      instanceIds: componentInstanceIds ?? [],
      issueId: null,
      nonce: studioFocusNonceRef.current,
    });
    setActiveTask(null);
    setSelectedStageId(stageId);
    expandedStageOverrideRef.current = stageId;
    setExpandedStageOverride(stageId);
    setStageToolFocus(null);
    setStageBuildSection(null);
    setStageTaskId(null);
    setReturnTask(nextReturn);
    setActiveTab("studio");
    syncUrl({ tab: "studio", returnTask: nextReturn });
  }

  function handleActivityItem(item: WorkflowActivityItem) {
    const base = projectRef.current ?? project;
    if (!base) return;
    const currentRoadmap = buildProjectRoadmap(base);
    const stageId = item.targetStageId ?? item.stageId;
    const stage = currentRoadmap.stages.find((entry) => entry.id === stageId);
    const step = stage
      ? findStepInStage(stage, {
          taskId: null,
          tool: item.tool,
          buildSection: item.buildSection,
        })
      : null;
    if (stage && step) {
      openTaskFocus(stage.id, step.id, { tool: item.tool, buildSection: item.buildSection });
      return;
    }
    openLegacyTool("activity");
  }

  if (loadState === "loading") return <WorkspaceSkeleton />;

  if (loadState === "error") {
    return (
      <Alert tone="danger" title="Project could not be loaded">
        {mode === "registered"
          ? "FORGE could not load this project from your account. Check your connection and reload the page, or return to My Projects."
          : "FORGE could not read this project from browser storage. Reload the page or return to My Projects."}
      </Alert>
    );
  }

  if (loadState === "missing" || !project) {
    return (
      <EmptyState
        icon={FolderKanban}
        title="Project not found"
        description={
          mode === "registered"
            ? "This project was not found in your account. It may have been deleted, or it belongs to another account."
            : "This project is not in this browser's saved projects. It may have been deleted, or it was created in another browser."
        }
        action={
          <div className="flex flex-wrap items-center justify-center gap-2">
            <Link href="/projects" className={buttonClasses({ variant: "primary" })}>
              Go to My Projects
            </Link>
            <Link href="/projects/new" className={buttonClasses({ variant: "secondary" })}>
              <Plus className="h-4 w-4" aria-hidden />
              New project
            </Link>
          </div>
        }
      />
    );
  }

  const blueprint = project.blueprint;
  const interpretation = project.interpretation;

  /* ---------------------------------------------------------------------- */
  /* Interpreted-only project: review and generate blueprint                */
  /* ---------------------------------------------------------------------- */
  if (!blueprint) {
    const restricted = interpretation?.safetyAssessment.status === "restricted";
    const supervisionAdvised = interpretation?.safetyAssessment.status === "supervision-advised";

    return (
      <div className="mx-auto max-w-4xl space-y-5">
        <div>
          <Link
            href="/projects"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-muted hover:text-ink"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden />
            My Projects
          </Link>
          <div className="mt-3 flex flex-wrap items-center gap-1.5">
            <ProjectStatusBadge status={project.status} />
            <DisciplineBadge discipline={project.discipline} />
            <ComplexityBadge complexity={project.complexity} />
          </div>
          <h1 className="mt-2 text-2xl font-semibold tracking-[-0.01em] text-ink sm:text-[28px]">
            {project.title}
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-ink-muted">{project.description}</p>
          <p className="mt-2 font-mono text-[11px] tracking-[0.01em] text-ink-faint">
            Created {formatDate(project.createdAt)} · Updated {formatDate(project.updatedAt)} ·{" "}
            {EXPERIENCE_LEVEL_INFO[project.experienceLevel].label}
          </p>
        </div>

        {storageError ? (
          <Alert tone="warn" title="Changes not saved">
            {storageError}
          </Alert>
        ) : null}

        {interpretation ? (
          <Card>
            <CardHeader>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <CardTitle>AI interpretation</CardTitle>
                  <AiProvenanceBadge />
                </div>
                <CardDescription>
                  Your idea has been interpreted. No blueprint exists for this project yet.
                </CardDescription>
              </div>
            </CardHeader>
            <CardContent>
              <InterpretationReview
                interpretation={interpretation}
                selectedDiscipline={project.discipline}
              />
            </CardContent>
          </Card>
        ) : (
          <Alert tone="warn" title="No interpretation stored">
            This project does not have an interpretation. Create a new project to try again.
          </Alert>
        )}

        <Card>
          <CardHeader>
            <div>
              <CardTitle>Generate your blueprint</CardTitle>
              <CardDescription>
                The AI first defines the engineering problem, disciplines, and technical challenges.
                Then it proposes subsystems, components, tools, materials, risks, and build stages.
                FORGE&apos;s deterministic engine checks the plan against your budget, tools,
                materials, skills, software, and time.
              </CardDescription>
            </div>
            <AiProvenanceBadge />
          </CardHeader>
          <CardContent className="space-y-4">
            {actionError ? (
              <Alert tone="danger" role="alert" title="Blueprint generation failed">
                {actionError}
              </Alert>
            ) : null}

            {restricted && interpretation ? (
              <Alert tone="danger" title="Blueprint generation is blocked">
                {interpretation.safetyAssessment.guidance}
              </Alert>
            ) : (
              <>
                {supervisionAdvised && interpretation ? (
                  <div className="rounded-md border border-warn/35 bg-warn-soft p-3.5">
                    <p className="mb-2 text-sm font-semibold text-ink">
                      This project needs qualified supervision
                    </p>
                    <p className="mb-2.5 text-xs leading-relaxed text-ink-muted">
                      {interpretation.safetyAssessment.guidance}
                    </p>
                    <label className="flex cursor-pointer items-start gap-2.5 text-sm leading-relaxed text-ink">
                      <input
                        type="checkbox"
                        checked={supervisionAcknowledged}
                        onChange={(event) => setSupervisionAcknowledged(event.target.checked)}
                        className="mt-0.5 h-4 w-4 accent-[var(--color-accent)]"
                      />
                      <span>
                        I will work with a qualified teacher, parent, or supervisor, and follow
                        local safety rules and established standards.
                      </span>
                    </label>
                  </div>
                ) : null}

                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    onClick={() => void handleGenerateBlueprint()}
                    loading={generating}
                    disabled={
                      !interpretation ||
                      generating ||
                      (supervisionAdvised && !supervisionAcknowledged)
                    }
                  >
                    {generating ? null : <Sparkles className="h-4 w-4" aria-hidden />}
                    {generating ? "Analyzing and generating blueprint…" : "Generate blueprint"}
                  </Button>
                  <Link href="/projects" className={buttonClasses({ variant: "secondary" })}>
                    Back to projects
                  </Link>
                </div>
                {generating ? (
                  <p className="text-xs text-ink-muted" role="status">
                    {blueprintPhase === "analysis"
                      ? "Step 1 of 2: the AI is defining the engineering problem. This can take about a minute."
                      : "Step 2 of 2: the AI is drafting the blueprint. FORGE then runs the compatibility and feasibility checks."}
                  </p>
                ) : null}
              </>
            )}

            <p className="text-xs leading-relaxed text-ink-faint">
              If generation fails, your interpretation stays saved. You can retry at any time.
            </p>
          </CardContent>
        </Card>
      </div>
    );
  }

  /* ---------------------------------------------------------------------- */
  /* Full workspace with blueprint                                          */
  /* ---------------------------------------------------------------------- */
  const analysis = project.engineeringAnalysis ?? null;
  const selectedAlternative = project.selectedAlternative ?? null;
  const alternatives = project.alternatives ?? [];
  const progress = getProjectProgress(project);
  const suggestAlternatives = shouldSuggestAlternatives(project.feasibility);
  const softwareNeeded = blueprint.requiredSoftware ?? [];
  const buildBlueprint = project.buildBlueprint ?? null;

  /* ---------------------------------------------------------------------- */
  /* Phase 7: unified roadmap and phase-embedded tools                      */
  /* ---------------------------------------------------------------------- */
  const roadmap = buildProjectRoadmap(project);
  const componentNamesById = Object.fromEntries(
    (blueprint.components ?? []).map((component) => [component.id, component.name]),
  );
  const expandedStageId =
    expandedStageOverride === "default"
      ? (roadmap.currentStageId ?? roadmap.stages[0]?.id ?? null)
      : expandedStageOverride;
  const stageForWorkspace =
    (selectedStageId ? roadmap.stages.find((stage) => stage.id === selectedStageId) : null) ??
    roadmap.currentStage ??
    roadmap.stages[0];


  function openLearningTool() {
    openLegacyTool("learning");
  }

  function openTroubleshootingTool(taskId?: string | null) {
    if (activeTab === "roadmap" && taskId) {
      handleOpenTask(taskId);
      return;
    }
    if (taskId) handleSelectTask(taskId);
    openLegacyTool("troubleshooting");
  }

  const renderComponentManager = () => {
    return (
      <ComponentManager
        projectId={project.id}
        components={blueprint.components}
        subsystems={blueprint.subsystems}
        compatibility={project.compatibility ?? null}
        history={project.componentHistory ?? []}
        busyKey={componentBusyKey}
        getDependents={(componentId) => getComponentDependents(project, componentId)}
        readOnlyInventory={Boolean(project.studioDesign)}
        onOpenStudio={() => handleOpenStudio({})}
        onAddCatalog={(catalogId, subsystemId) =>
          void handleComponentOperation(
            "add",
            {
              kind: "add-component",
              catalogComponentId: catalogId,
              subsystemId: subsystemId ?? null,
            },
            (base) =>
              addCatalogComponentToProject(base, catalogId, {
                subsystemId,
                now: nowIso(),
              }),
            "FORGE could not add that catalog component.",
          )
        }
        onRemove={(componentId, force) =>
          void handleComponentOperation(
            `component-${componentId}`,
            { kind: "remove-component", componentId },
            (base) =>
              removeProjectComponent(base, componentId, {
                force,
                now: nowIso(),
              }),
            "FORGE could not remove that component.",
          )
        }
        onAssign={(componentId, subsystemId) =>
          void handleComponentOperation(
            `component-${componentId}`,
            { kind: "assign-subsystem", componentId, subsystemId },
            (base) => assignComponentToSubsystem(base, componentId, subsystemId, nowIso()),
            "FORGE could not update that subsystem assignment.",
          )
        }
        onLinkCatalog={(componentId, catalogId) =>
          void handleComponentOperation(
            `component-${componentId}`,
            { kind: "replace-component", componentId, catalogComponentId: catalogId },
            (base) => selectCatalogComponentForProject(base, componentId, catalogId, nowIso()),
            "FORGE could not link that catalog part.",
          )
        }
        onRestoreHistory={(historyId) =>
          void handleComponentOperation(
            `restore-${historyId}`,
            { kind: "restore-component-history", historyId },
            (base) => restoreComponentHistory(base, historyId, nowIso()),
            "FORGE could not restore that configuration.",
          )
        }
        onRerun={() => void handleRerunCompatibility()}
        rerunning={rerunningCompatibility}
      />
    );
  }

  const renderCompatibilityPanel = () => {
    return (
      <CompatibilityPanel
        report={project.compatibility ?? null}
        components={blueprint.components}
        subsystems={blueprint.subsystems}
        onApplyAlternative={(alternativeId) =>
          void handleApplyCompatibilityAlternative(alternativeId)
        }
        applyingAlternativeId={applyingCompatibilityAlternative}
        onRerun={() => void handleRerunCompatibility()}
        rerunning={rerunningCompatibility}
      />
    );
  }

  const renderBuildPlanPanel = (selectedOverride?: string | null) => {
    if (!buildBlueprint) {
      return (
        <BuildPlanEmptyState
          generating={generatingBuildPlan}
          error={buildPlanError}
          onGenerate={() => void handleGenerateBuildPlan(activeTab === "roadmap")}
        />
      );
    }
    return (
      <div className="space-y-5">
        <BuildPlanPanel
          project={project}
          blueprint={buildBlueprint}
          selectedTaskId={selectedOverride ?? selectedTaskId}
          onSelectTask={handleSelectTask}
          onStartTask={(taskId) => void handleStartTask(taskId)}
          onCompleteTask={(taskId, note) => void handleCompleteTask(taskId, note)}
          onReopenTask={(taskId) => void handleReopenTask(taskId)}
          onAddNote={(taskId, kind, text) => void handleAddTaskNote(taskId, kind, text)}
          onRequestGuidance={(taskId) => void handleRequestGuidance(taskId)}
          onOpenLearning={openLearningTool}
          onOpenTroubleshooting={(taskId) => openTroubleshootingTool(taskId)}
          guidanceBusyTaskId={guidanceBusyTaskId}
          guidanceError={guidanceError}
        />
        <AdaptiveControls
          key={[
            project.id,
            project.budget ?? "none",
            project.objective,
            project.desiredOutcome,
            project.availableTools.join("|"),
            project.availableMaterials.join("|"),
          ].join("::")}
          project={project}
          disabled={pendingChange != null}
          error={pendingChangeError}
          onPropose={handleRequestProjectChange}
        />
      </div>
    );
  }

  const renderStageTool = (
    tool: WorkflowToolId,
    options: StageToolRenderOptions,
    stageId: WorkflowStageId,
  ): ReactNode => {
    switch (tool) {
      case "requirements":
        return (
          <div className="space-y-3">
            {analysisError ? (
              <Alert tone="danger" role="alert" title="Analysis failed">
                {analysisError}
              </Alert>
            ) : null}
            {interpretation?.safetyAssessment.status === "restricted" && !analysis ? (
              <Alert tone="danger" title="Analysis is blocked">
                {interpretation.safetyAssessment.guidance}
              </Alert>
            ) : null}
            {!analysis &&
            interpretation &&
            interpretation.safetyAssessment.status !== "restricted" ? (
              <Button
                size="sm"
                variant="secondary"
                loading={analyzing}
                onClick={() => void handleAnalyzeIdea()}
              >
                {analyzing ? null : <Sparkles className="h-3.5 w-3.5" aria-hidden />}
                {analyzing ? "Analyzing idea…" : "Analyze idea"}
              </Button>
            ) : null}
            {analyzing ? (
              <p className="text-xs text-ink-muted" role="status">
                FORGE is defining the engineering problem, disciplines, and challenges. The current
                blueprint stays unchanged.
              </p>
            ) : null}
            <RequirementsPanel analysis={analysis} interpretation={interpretation} />
          </div>
        );
      case "architecture":
        return (
          <div className="space-y-4">
            {selectedAlternative ? (
              <Alert tone="info" title={`Showing: ${selectedAlternative.alternativeName}`}>
                This architecture comes from the selected alternative. Your original blueprint is
                saved in the Alternatives tool.
              </Alert>
            ) : null}
            <ArchitectureMap
              key={selectedAlternative?.alternativeId ?? "original"}
              title={project.title}
              subsystems={blueprint.subsystems}
              dependencies={blueprint.dependencyDetails ?? []}
              components={blueprint.components}
            />
            <div className="border-t border-line pt-4">
              <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                <SectionLabel>Component relationship map</SectionLabel>
                <Badge tone="info" dot>
                  Deterministic
                </Badge>
              </div>
              <p className="mb-3 text-xs leading-relaxed text-ink-muted">
                How selected components connect across subsystem boundaries for power, control,
                communication, charging, drive, and mounting. Only evaluated or required
                relationships are drawn.
              </p>
              <RelationshipMap
                components={blueprint.components}
                subsystems={blueprint.subsystems}
                report={project.compatibility ?? null}
              />
            </div>
            {softwareNeeded.length > 0 ? (
              <div className="rounded-md border border-line bg-surface-subtle p-3.5">
                <p className="font-mono text-[11px] tracking-[0.01em] text-ink-faint">
                  Software and environments needed
                </p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {softwareNeeded.map((item) => (
                    <Badge key={item} tone="neutral" className="normal-case tracking-normal">
                      {item}
                    </Badge>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        );
      case "subsystems":
        return (
          <SubsystemList
            subsystems={blueprint.subsystems}
            components={blueprint.components}
            dependencies={blueprint.dependencyDetails ?? []}
          />
        );
      case "components":
        return renderComponentManager();
      case "compatibility":
        return (
          <div className="space-y-3">
            <div className="flex justify-end">
              <Button
                size="sm"
                variant="secondary"
                loading={rerunningCompatibility}
                onClick={() => void handleRerunCompatibility()}
              >
                {rerunningCompatibility ? null : <RefreshCw className="h-3.5 w-3.5" aria-hidden />}
                {rerunningCompatibility ? "Re-running checks…" : "Re-run checks"}
              </Button>
            </div>
            {renderCompatibilityPanel()}
          </div>
        );
      case "feasibility":
        return (
          <div className="space-y-3">
            <div className="flex justify-end">
              <Button
                size="sm"
                variant="secondary"
                loading={rechecking}
                onClick={() => void handleRecheck()}
              >
                {rechecking ? null : <RefreshCw className="h-3.5 w-3.5" aria-hidden />}
                Re-check
              </Button>
            </div>
            {project.feasibility ? (
              <FeasibilitySummary
                report={project.feasibility}
                components={blueprint.components}
              />
            ) : (
              <div className="space-y-3">
                <p className="text-sm text-ink-muted">
                  No feasibility report is stored for this project yet. Run the deterministic check
                  to create one.
                </p>
                <Button onClick={() => void handleRecheck()} loading={rechecking}>
                  Run feasibility check
                </Button>
              </div>
            )}
          </div>
        );
      case "alternatives":
        return (
          <AlternativesPanel
            alternatives={alternatives}
            selectedAlternative={selectedAlternative}
            originalBlueprintAvailable={Boolean(project.originalBlueprint)}
            shouldSuggest={suggestAlternatives}
            generating={generatingAlternatives}
            applying={applyingAlternative}
            error={alternativesError}
            onGenerate={() => void handleGenerateAlternatives()}
            onSelect={(alternativeId, reason) => void handleSelectAlternative(alternativeId, reason)}
            onRestore={() => void handleRestoreOriginal()}
          />
        );
      case "simulation":
        return (
          <SimulationLab
            projects={[project]}
            lockedProject
            initialSimulationId={project.recommendedSimulationId ?? recommendSimulationId(project)}
            onSaveProject={persist}
          />
        );
      case "build-plan":
        return renderBuildPlanPanel(options.taskId);
      case "build-workspace": {
        const defaultSection: BuildSectionId =
          options.buildSection ??
          (stageId === "test" ? "measurements" : stageId === "improve" ? "issues" : "instructions");
        return (
          <BuildWorkspace
            key={`${stageId}:${defaultSection}:${options.taskId ?? ""}`}
            project={project}
            onProjectChange={persist}
            initialSection={defaultSection}
            initialTaskId={options.taskId}
            embedded
            externalCompletion
          />
        );
      }
      case "troubleshooting":
        return (
          <TroubleshootingPanel
            project={project}
            records={project.troubleshootingHistory ?? []}
            activeRecordId={troubleshootingActiveRecordId}
            aiBusyRecordId={troubleshootingAiBusyRecordId}
            error={troubleshootingError}
            onCreateRecord={(problem) => void handleCreateTroubleshooting(problem)}
            onSelectRecord={(recordId) => setTroubleshootingActiveRecordId(recordId)}
            onSuggestWithAi={(recordId) => void handleSuggestTroubleshooting(recordId)}
            onResolve={(recordId, notes) => void handleResolveTroubleshooting(recordId, notes)}
            onOpenTask={handleOpenTask}
          />
        );
      case "learning":
        return buildBlueprint ? (
          <LearningPathwayPanel
            blueprint={buildBlueprint}
            experienceLevel={project.experienceLevel}
            onOpenTask={handleOpenTask}
          />
        ) : (
          <div className="space-y-3">
            {buildPlanError ? (
              <Alert tone="danger" title="Build plan generation failed">
                {buildPlanError}
              </Alert>
            ) : null}
            <EmptyState
              icon={GraduationCap}
              title="Learning pathway needs a build plan"
              description="The learning pathway is generated from this project's actual build tasks, architecture, and challenges. Generate the adaptive build plan first, then return here to study the concepts tied to each task."
              action={
                <Button
                  onClick={() => void handleGenerateBuildPlan(activeTab === "roadmap")}
                  loading={generatingBuildPlan}
                >
                  {generatingBuildPlan ? "Building your plan…" : "Generate build plan"}
                </Button>
              }
            />
          </div>
        );
      case "development-roadmap":
        return (
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-3">
              <p className="text-xs leading-relaxed text-ink-muted">
                Work in order. Mark stages as you go to update progress. Progress is saved in this
                browser.
              </p>
              <span className="shrink-0 font-mono text-[11px] text-ink-faint">
                {progress.completedStages}/{progress.totalStages} · {progress.percent}%
              </span>
            </div>
            <Progress value={progress.percent} label="Build stage progress" />
            <StageList
              stages={blueprint.stages}
              components={blueprint.components}
              onStatusChange={(stageId, nextStatus) =>
                void handleStageStatus(stageId, nextStatus)
              }
              busyStageId={busyStageId}
            />
          </div>
        );
      case "proposals":
        return (
          <ProposalList
            project={project}
            proposals={project.buildWorkspace?.proposals ?? []}
            onProjectChange={persist}
            emptyText="No design-improvement proposals yet. Record a measurement, test, or issue and FORGE can connect the evidence to an improvement decision."
          />
        );
      case "studio":
        return (
          <div className="space-y-3">
            <p className="text-sm leading-relaxed text-ink-muted">
              Arrange this project&apos;s physical components in FORGE Studio. The assembly is
              saved with the project so it can inform later build and analysis steps.
            </p>
            <Button
              size="sm"
              onClick={() =>
                resolvedActiveTask
                  ? handleOpenStudioFromTask(resolvedActiveTask.stageId, resolvedActiveTask.stepId)
                  : handleOpenStudioFromTask(stageId, options.taskId ?? "design-studio")
              }
            >
              <Box className="h-3.5 w-3.5" aria-hidden />
              Open 3D Studio
              <ArrowRight className="h-3.5 w-3.5" aria-hidden />
            </Button>
          </div>
        );
      case "report":
        return (
          <div className="space-y-3">
            <p className="text-sm leading-relaxed text-ink-muted">
              The printable project report is generated from your saved records. It separates
              predictions, measurements, tests, estimates, and unresolved issues.
            </p>
            <Link
              href={`/projects/${project.id}/report`}
              className={buttonClasses({ variant: "primary", size: "sm" })}
            >
              Open report
              <ExternalLink className="h-3.5 w-3.5" aria-hidden />
            </Link>
          </div>
        );
      default:
        return null;
    }
  };

  const selectedPrimaryTab: PrimaryTabId =
    activeTab === "blueprint" || activeTab === "roadmap" || activeTab === "studio"
      ? activeTab
      : "resources";
  const activeResource: ResourceTabId | null = isResourceTab(activeTab) ? activeTab : null;
  const showPrimaryPanel =
    activeTab === "blueprint" || activeTab === "roadmap" || activeTab === "studio";
  const showResourcesPanel = selectedPrimaryTab === "resources";
  const resolvedActiveTask =
    activeTask &&
    roadmap.stages.some(
      (stage) =>
        stage.id === activeTask.stageId && stage.steps.some((step) => step.id === activeTask.stepId),
    )
      ? activeTask
      : null;
  const breadcrumbStage = resolvedActiveTask
    ? roadmap.stages.find((stage) => stage.id === resolvedActiveTask.stageId) ?? null
    : expandedStageId
      ? roadmap.stages.find((stage) => stage.id === expandedStageId) ?? null
      : null;
  const breadcrumbStep =
    resolvedActiveTask && breadcrumbStage
      ? breadcrumbStage.steps.find((step) => step.id === resolvedActiveTask.stepId) ?? null
      : null;
  const activeResourceLabel = activeResource
    ? ALL_RESOURCE_TOOLS.find((tool) => tool.id === activeResource)?.label ?? null
    : null;

  return (
    <div className="space-y-4">
      <p className="sr-only" role="status" aria-live="polite">
        {taskAnnouncement}
      </p>
      {/* Project header: identity, state, and progress in one block */}
      {activeTab !== "studio" ? (
      <div className="overflow-hidden rounded-xl border border-line bg-surface bg-forge-panel shadow-[var(--shadow-panel)]">
        <div className="grid lg:grid-cols-[minmax(0,1fr)_280px]">
          <div className="min-w-0 p-4 sm:p-6">
            <nav aria-label="Breadcrumb">
              <ol className="flex flex-wrap items-center gap-x-1 gap-y-0.5 text-[11px] text-ink-muted">
                <li>
                  <Link href="/dashboard" className="rounded px-0.5 hover:text-ink hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45">
                    Dashboard
                  </Link>
                </li>
                <li aria-hidden>
                  <ChevronRight className="h-3 w-3 text-ink-faint" />
                </li>
                <li>
                  <Link href="/projects" className="rounded px-0.5 hover:text-ink hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45">
                    My Projects
                  </Link>
                </li>
                <li aria-hidden>
                  <ChevronRight className="h-3 w-3 text-ink-faint" />
                </li>
                <li className="min-w-0">
                  <Link
                    href={`/projects/${project.id}`}
                    onClick={(event) => {
                      event.preventDefault();
                      applyPrimaryTab("roadmap");
                    }}
                    className="block max-w-[180px] truncate rounded px-0.5 hover:text-ink hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45 sm:max-w-[260px]"
                  >
                    {project.title}
                  </Link>
                </li>
                {activeTab === "roadmap" && breadcrumbStage ? (
                  <>
                    <li aria-hidden>
                      <ChevronRight className="h-3 w-3 text-ink-faint" />
                    </li>
                    <li>
                      {breadcrumbStep ? (
                        <button
                          type="button"
                          onClick={() => handleSelectStage(breadcrumbStage.id)}
                          className="rounded px-0.5 hover:text-ink hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45"
                        >
                          {breadcrumbStage.title}
                        </button>
                      ) : (
                        <span aria-current="page" className="font-medium text-ink">
                          {breadcrumbStage.title}
                        </span>
                      )}
                    </li>
                  </>
                ) : null}
                {activeTab === "roadmap" && breadcrumbStep ? (
                  <>
                    <li aria-hidden>
                      <ChevronRight className="h-3 w-3 text-ink-faint" />
                    </li>
                    <li className="min-w-0">
                      <span
                        aria-current="page"
                        className="block max-w-[200px] truncate font-medium text-ink sm:max-w-[320px]"
                      >
                        {breadcrumbStep.label}
                      </span>
                    </li>
                  </>
                ) : null}
                {activeTab === "blueprint" ? (
                  <>
                    <li aria-hidden>
                      <ChevronRight className="h-3 w-3 text-ink-faint" />
                    </li>
                    <li>
                      <span aria-current="page" className="font-medium text-ink">
                        Blueprint
                      </span>
                    </li>
                  </>
                ) : null}
                {selectedPrimaryTab === "resources" ? (
                  <>
                    <li aria-hidden>
                      <ChevronRight className="h-3 w-3 text-ink-faint" />
                    </li>
                    <li>
                      {activeResource ? (
                        <button
                          type="button"
                          onClick={() => openPrimaryTab("resources")}
                          className="rounded px-0.5 hover:text-ink hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45"
                        >
                          Resources
                        </button>
                      ) : (
                        <span aria-current="page" className="font-medium text-ink">
                          Resources
                        </span>
                      )}
                    </li>
                    {activeResourceLabel ? (
                      <>
                        <li aria-hidden>
                          <ChevronRight className="h-3 w-3 text-ink-faint" />
                        </li>
                        <li>
                          <span aria-current="page" className="font-medium text-ink">
                            {activeResourceLabel}
                          </span>
                        </li>
                      </>
                    ) : null}
                  </>
                ) : null}
              </ol>
            </nav>

            <div className="mt-3 flex flex-wrap items-center gap-1.5">
              <ProjectStatusBadge status={project.status} />
              <DisciplineBadge discipline={project.discipline} />
            </div>
            <h1 className="mt-2.5 text-2xl font-semibold leading-tight tracking-[-0.03em] text-ink sm:text-[28px]">
              {project.title}
            </h1>
            <p className="mt-1.5 max-w-3xl text-[13px] leading-relaxed text-ink-muted sm:text-sm">
              {project.objective || project.description}
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              <Button size="sm" variant="secondary" onClick={() => openLegacyTool("settings")}>
                Project settings
              </Button>
              <Link
                href={`/projects/${project.id}/report`}
                className={buttonClasses({ variant: "ghost", size: "sm" })}
              >
                Open report
              </Link>
            </div>
          </div>

          <div className="flex flex-col justify-between gap-4 border-t border-line bg-shell/40 p-4 sm:p-5 lg:border-l lg:border-t-0 lg:border-l-line">
            <div>
              <div className="flex items-center justify-between gap-2">
                <SectionLabel>Project progress</SectionLabel>
                <span className="font-mono text-[11px] text-ink-muted">
                  {roadmap.overallProgressPercent}%
                </span>
              </div>
              <Progress
                value={roadmap.overallProgressPercent}
                label="Overall project progress"
                className="mt-2.5 h-1.5"
              />
            </div>
            <div className="border-t border-line pt-3">
              <SectionLabel>Current phase</SectionLabel>
              {roadmap.currentStage ? (
                <div className="mt-1 flex items-center gap-2">
                  <span
                    aria-hidden
                    className={cn(
                      "h-1.5 w-1.5 shrink-0 rounded-full",
                      roadmap.currentStage.status === "blocked" ? "bg-danger" : "bg-accent",
                    )}
                  />
                  <span className="truncate text-[13px] font-medium text-ink">
                    {String(roadmap.currentStage.number).padStart(2, "0")} ·{" "}
                    {roadmap.currentStage.title}
                  </span>
                </div>
              ) : (
                <p className="mt-1 flex items-center gap-2 text-[13px] font-medium text-ok">
                  <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-ok" />
                  Roadmap complete
                </p>
              )}
            </div>
          </div>
        </div>
      </div>

      ) : null}

      {/* Project navigation: four primary destinations */}
      <div
        role="tablist"
        aria-label="Project sections"
        className="inline-flex max-w-full gap-0.5 overflow-x-auto rounded-lg border border-line bg-surface-subtle p-1 shadow-[0_1px_0_0_rgb(255_255_255/0.025)_inset]"
      >
        {PRIMARY_TABS.map((tab, index) => {
          const isActive = selectedPrimaryTab === tab.id;
          const Icon = tab.icon;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              id={`workspace-tab-${tab.id}`}
              aria-selected={isActive}
              aria-controls={`workspace-panel-${tab.id}`}
              tabIndex={isActive ? 0 : -1}
              onClick={() => openPrimaryTab(tab.id)}
              onKeyDown={(event) => handleTabKeyDown(event, index)}
              className={cn(
                "inline-flex items-center gap-1.5 whitespace-nowrap rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45",
                isActive
                  ? "border-line bg-surface-raised text-ink shadow-[0_1px_0_0_rgb(255_255_255/0.04)_inset]"
                  : "border-transparent text-ink-muted hover:bg-surface-raised/50 hover:text-ink",
              )}
            >
              <Icon
                className={cn("h-3.5 w-3.5", isActive ? "text-accent" : "text-ink-faint")}
                aria-hidden
              />
              {tab.label}
            </button>
          );
        })}
      </div>

      {showResourcesPanel ? (
        <section
          aria-labelledby="resources-heading"
          className="rounded-md border border-line bg-surface p-3 sm:p-4"
        >
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 id="resources-heading" className="text-sm font-semibold text-ink">
                Resources
              </h2>
              <p className="mt-0.5 text-xs text-ink-muted">
                Supporting engineering tools and project records.
              </p>
            </div>
            <Link
              href={`/projects/${project.id}/report`}
              className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:text-accent-strong"
            >
              Open report
              <ExternalLink className="h-3.5 w-3.5" aria-hidden />
            </Link>
          </div>
          {returnTask ? (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-md border border-accent/30 bg-accent/[0.06] px-3 py-2">
              <p className="min-w-0 flex-1 text-xs text-ink-muted">
                Opened from task: <span className="font-medium text-ink">{returnTask.label}</span>
              </p>
              <Button size="sm" variant="secondary" onClick={handleReturnToTask}>
                <ArrowLeft className="h-3.5 w-3.5" aria-hidden />
                Back to task
              </Button>
            </div>
          ) : null}
          <div className="mt-3 space-y-3" role="group" aria-label="Engineering tools">
            {RESOURCE_GROUPS.map((group) => (
              <div key={group.id}>
                <p className="font-mono text-[10px] font-medium uppercase tracking-[0.1em] text-ink-faint">
                  {group.label}
                </p>
                <div
                  className="mt-1.5 flex flex-wrap gap-1.5"
                  role="group"
                  aria-label={group.id === "records" ? "Project records" : group.label}
                >
                  {group.tools.map((tab) => {
                    const isActive = activeResource === tab.id;
                    const Icon = tab.icon;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        id={`workspace-resource-${tab.id}`}
                        aria-pressed={isActive}
                        onClick={() => openLegacyTool(tab.id)}
                        className={cn(
                          "inline-flex min-h-8 items-center gap-1.5 whitespace-nowrap rounded-[4px] border px-2 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45",
                          isActive
                            ? "border-accent/35 bg-accent/10 text-ink"
                            : "border-line bg-surface-subtle text-ink-muted hover:border-line-strong hover:text-ink",
                        )}
                      >
                        <Icon
                          className={cn("h-3.5 w-3.5", isActive ? "text-accent" : "text-ink-faint")}
                          aria-hidden
                        />
                        {tab.label}
                        {tab.id === "alternatives" && selectedAlternative ? (
                          <span className="ml-0.5 h-1.5 w-1.5 rounded-full bg-accent" aria-hidden />
                        ) : null}
                        {tab.id === "alternatives" && suggestAlternatives && !selectedAlternative ? (
                          <span
                            className="ml-0.5 h-1.5 w-1.5 rounded-full bg-warn"
                            aria-label="Constraint conflict"
                          />
                        ) : null}
                        {tab.id === "compatibility" &&
                        (project.compatibility?.summary.incompatible ?? 0) > 0 ? (
                          <span
                            className="ml-0.5 h-1.5 w-1.5 rounded-full bg-danger"
                            aria-label="Known incompatibility"
                          />
                        ) : null}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      {storageError ? (
        <div
          ref={storageAlertRef}
          id="workspace-storage-error"
          tabIndex={-1}
          className="scroll-mt-24 focus:outline-none"
        >
          <Alert tone="warn" title="Changes not saved" role="status">
            {storageError}
          </Alert>
        </div>
      ) : null}
      {actionError ? (
        <Alert tone="danger" role="alert">
          {actionError}
        </Alert>
      ) : null}
      {blueprint.safetyStatus === "supervision-advised" ? (
        <Alert tone="warn" title="Qualified supervision needed">
          This project involves safety-critical or regulated work. Work with a qualified teacher or
          supervisor and follow local safety rules and established standards. FORGE does not
          validate safety.
        </Alert>
      ) : null}
      {changeNotice ? (
        <Alert tone="ok" role="status" title="Change approved and applied">
          {changeNotice}
        </Alert>
      ) : null}

      {pendingChange ? (
        <div id="change-impact-panel" className="scroll-mt-24">
          <ChangeImpactPanel
            preview={pendingChange.preview}
            busy={applyingChange}
            onApprove={() => void handleApproveChange()}
            onCancel={handleCancelChange}
          />
        </div>
      ) : null}

      {showPrimaryPanel ? (
        <div
          role="tabpanel"
          id={`workspace-panel-${activeTab}`}
          aria-labelledby={`workspace-tab-${activeTab}`}
          tabIndex={0}
          className="animate-pop-in space-y-5 focus-visible:outline-none"
        >
          {activeTab === "blueprint" ? (
            <ProjectBlueprintView
              project={project}
              onOpenStudio={handleOpenStudio}
              onOpenSimulation={handleOpenStudioSimulation}
              onSaveDesignRevision={handleSaveDesignRevision}
            />
          ) : null}

          {activeTab === "roadmap" ? (
            <RoadmapView
              projectId={project.id}
              projectTitle={project.title}
              roadmap={roadmap}
              expandedStageId={expandedStageId}
              activeTask={resolvedActiveTask}
              buildTasks={buildBlueprint?.tasks ?? []}
              componentNames={componentNamesById}
              focusTool={stageToolFocus}
              focusBuildSection={stageBuildSection}
              focusTaskId={stageTaskId}
              focusNonce={stageNonce}
              onToggleStage={handleToggleStage}
              onSelectStage={handleSelectStage}
              onOpenTask={handleOpenRoadmapTask}
              onOpenAction={handleWorkflowAction}
              onStartBuildTask={handleStartTask}
              onCompleteBuildTask={handleCompleteTask}
              onReopenBuildTask={handleReopenTask}
              onUnblockBuildTask={handleUnblockTask}
              onCompleteStep={(stageId, stepId) =>
                handleRoadmapTaskCompletion(stageId, stepId, true)
              }
              onReopenStep={(stageId, stepId) =>
                handleRoadmapTaskCompletion(stageId, stepId, false)
              }
              onToggleSubtask={handleToggleSubtask}
              onOpenSettings={() => openLegacyTool("settings")}
              onOpenStudio={handleOpenStudioFromTask}
              renderTool={(tool, options) =>
                renderStageTool(
                  tool,
                  options,
                  resolvedActiveTask?.stageId ?? expandedStageId ?? stageForWorkspace.id,
                )
              }
            />
          ) : null}

          {activeTab === "studio" ? (
            <StudioWorkspace
              projectId={project.id}
              projectTitle={project.title}
              initialDesign={project.studioDesign ?? null}
              returnTask={returnTask}
              focusRequest={studioFocusRequest}
              onFocusRequestHandled={() => setStudioFocusRequest(null)}
              registerFlush={registerStudioFlush}
              onReturnToTask={handleReturnToTask}
              onViewBlueprint={() => applyPrimaryTab("blueprint")}
              onBackToProject={() => applyPrimaryTab("roadmap")}
              onSaveDesign={handleSaveStudioDesign}
              simulationRuns={project.studioSimulationRuns ?? []}
              onSaveSimulationRun={handleSaveSimulationRun}
              simulationRequest={studioSimulationRequest}
              onSimulationRequestHandled={() => setStudioSimulationRequest(null)}
              aiProjectInput={{
                id: project.id,
                title: project.title,
                description: project.description,
                originalIdea: project.originalIdea,
                objective: project.objective,
                discipline: project.discipline,
                experienceLevel: project.experienceLevel,
                budget: project.budget,
                desiredOutcome: project.desiredOutcome,
                availableTools: project.availableTools,
                availableMaterials: project.availableMaterials,
                availableTime: { totalHours: project.availableTime?.totalHours ?? null },
              }}
            />
          ) : null}
        </div>
      ) : null}

      {activeResource === "activity" ? (
        <div
          role="tabpanel"
          id="workspace-panel-resources"
          aria-labelledby="workspace-tab-resources"
          tabIndex={0}
          className="space-y-5 focus-visible:outline-none"
        >
          <ActivityPanel project={project} roadmap={roadmap} onOpenItem={handleActivityItem} />
        </div>
      ) : null}

      {activeResource === "settings" ? (
        <div
          role="tabpanel"
          id="workspace-panel-resources"
          aria-labelledby="workspace-tab-resources"
          tabIndex={0}
          className="space-y-5 focus-visible:outline-none"
        >
          <ProjectSettings
            key={project.id}
            project={project}
            onSave={handleSaveSettings}
            onDirtyChange={setSettingsDirty}
          />
        </div>
      ) : null}

      {activeResource && activeResource !== "activity" && activeResource !== "settings" ? (
        <div
          role="tabpanel"
          id="workspace-panel-resources"
          aria-labelledby="workspace-tab-resources"
          tabIndex={0}
          className="space-y-5 focus-visible:outline-none"
        >
            {/* ------------------------------ Build Plan ---------------------------- */}
            {activeTab === "build-plan" ? (
              buildBlueprint ? (
                <div className="space-y-5">
                  <BuildPlanPanel
                    project={project}
                    blueprint={buildBlueprint}
                    selectedTaskId={selectedTaskId}
                    onSelectTask={handleSelectTask}
                    onStartTask={(taskId) => void handleStartTask(taskId)}
                    onCompleteTask={(taskId, note) => void handleCompleteTask(taskId, note)}
                    onReopenTask={(taskId) => void handleReopenTask(taskId)}
                    onAddNote={(taskId, kind, text) => void handleAddTaskNote(taskId, kind, text)}
                    onRequestGuidance={(taskId) => void handleRequestGuidance(taskId)}
                    onOpenLearning={() => setActiveTab("learning")}
                    onOpenTroubleshooting={(taskId) => {
                      if (taskId) setSelectedTaskId(taskId);
                      setActiveTab("troubleshooting");
                    }}
                    guidanceBusyTaskId={guidanceBusyTaskId}
                    guidanceError={guidanceError}
                  />
                  <AdaptiveControls
                    key={[
                      project.id,
                      project.budget ?? "none",
                      project.objective,
                      project.desiredOutcome,
                      project.availableTools.join("|"),
                      project.availableMaterials.join("|"),
                    ].join("::")}
                    project={project}
                    disabled={pendingChange != null}
                    error={pendingChangeError}
                    onPropose={handleRequestProjectChange}
                  />
                </div>
              ) : (
                <BuildPlanEmptyState
                  generating={generatingBuildPlan}
                  error={buildPlanError}
                  onGenerate={() => void handleGenerateBuildPlan()}
                />
              )
            ) : null}

            {/* ------------------------------- Learning ----------------------------- */}
            {/* --------------------------- Build Workspace -------------------------- */}
            {activeTab === "build-workspace" ? (
              <BuildWorkspace
                project={project}
                onProjectChange={persist}
              />
            ) : null}

            {activeTab === "learning" ? (
              buildBlueprint ? (
                <LearningPathwayPanel
                  blueprint={buildBlueprint}
                  experienceLevel={project.experienceLevel}
                  onOpenTask={handleOpenTask}
                />
              ) : (
                <Card>
                  <CardContent className="pt-4 sm:pt-5">
                    {buildPlanError ? (
                      <Alert tone="danger" className="mb-4" title="Build plan generation failed">
                        {buildPlanError}
                      </Alert>
                    ) : null}
                    <EmptyState
                      icon={GraduationCap}
                      title="Learning pathway needs a build plan"
                      description="The learning pathway is generated from this project's actual build tasks, architecture, and challenges. Generate the adaptive build plan first, then return here to study the concepts tied to each task."
                      action={
                        <Button
                          onClick={() => void handleGenerateBuildPlan()}
                          loading={generatingBuildPlan}
                        >
                          {generatingBuildPlan ? "Building your plan…" : "Generate build plan"}
                        </Button>
                      }
                    />
                  </CardContent>
                </Card>
              )
            ) : null}

            {/* ---------------------------- Requirements ---------------------------- */}
            {activeTab === "requirements" ? (
              <Card>
                <CardHeader>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <CardTitle>Engineering requirements</CardTitle>
                      {analysis ? <AiProvenanceBadge /> : null}
                    </div>
                    <CardDescription>
                      What problem this project solves, which disciplines are involved, what is
                      known or assumed, and the technical challenges to solve.
                    </CardDescription>
                  </div>
                  {!analysis && interpretation && interpretation.safetyAssessment.status !== "restricted" ? (
                    <Button
                      size="sm"
                      variant="secondary"
                      loading={analyzing}
                      onClick={() => void handleAnalyzeIdea()}
                    >
                      {analyzing ? null : <Sparkles className="h-3.5 w-3.5" aria-hidden />}
                      {analyzing ? "Analyzing idea…" : "Analyze idea"}
                    </Button>
                  ) : null}
                </CardHeader>
                <CardContent className="space-y-4">
                  {analysisError ? (
                    <Alert tone="danger" role="alert" title="Analysis failed">
                      {analysisError}
                    </Alert>
                  ) : null}
                  {interpretation?.safetyAssessment.status === "restricted" && !analysis ? (
                    <Alert tone="danger" title="Analysis is blocked">
                      {interpretation.safetyAssessment.guidance}
                    </Alert>
                  ) : null}
                  {analyzing ? (
                    <p className="text-xs text-ink-muted" role="status">
                      FORGE is defining the engineering problem, disciplines, and challenges. The
                      current blueprint stays unchanged.
                    </p>
                  ) : null}
                  <RequirementsPanel analysis={analysis} interpretation={interpretation} />
                </CardContent>
              </Card>
            ) : null}

            {/* ---------------------------- Architecture ---------------------------- */}
            {activeTab === "architecture" ? (
              <Card>
                <CardHeader>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <CardTitle>System architecture</CardTitle>
                      <AiProvenanceBadge />
                    </div>
                    <CardDescription>
                      A hierarchical map of the project and its subsystems. Columns follow
                      dependency order: providers on the left, dependents on the right.
                    </CardDescription>
                  </div>
                </CardHeader>
                <CardContent className="space-y-4">
                  {selectedAlternative ? (
                    <Alert tone="info" title={`Showing: ${selectedAlternative.alternativeName}`}>
                      This architecture comes from the selected alternative. Your original blueprint
                      is saved in the Alternatives tab.
                    </Alert>
                  ) : null}
                  <ArchitectureMap
                    key={selectedAlternative?.alternativeId ?? "original"}
                    title={project.title}
                    subsystems={blueprint.subsystems}
                    dependencies={blueprint.dependencyDetails ?? []}
                    components={blueprint.components}
                  />
                  <div className="border-t border-line pt-4">
                    <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                      <SectionLabel>Component relationship map</SectionLabel>
                      <Badge tone="info" dot>
                        Deterministic
                      </Badge>
                    </div>
                    <p className="mb-3 text-xs leading-relaxed text-ink-muted">
                      How selected components connect across subsystem boundaries for power,
                      control, communication, charging, drive, and mounting. Only evaluated or
                      required relationships are drawn.
                    </p>
                    <RelationshipMap
                      components={blueprint.components}
                      subsystems={blueprint.subsystems}
                      report={project.compatibility ?? null}
                    />
                  </div>
                  {softwareNeeded.length > 0 ? (
                    <div className="rounded-md border border-line bg-surface-subtle p-3.5">
                      <p className="font-mono text-[11px] tracking-[0.01em] text-ink-faint">
                        Software and environments needed
                      </p>
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {softwareNeeded.map((item) => (
                          <Badge key={item} tone="neutral" className="normal-case tracking-normal">
                            {item}
                          </Badge>
                        ))}
                      </div>
                    </div>
                  ) : null}
                </CardContent>
              </Card>
            ) : null}

            {/* ----------------------------- Subsystems ----------------------------- */}
            {activeTab === "subsystems" ? (
              <Card>
                <CardHeader>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <CardTitle>Subsystems</CardTitle>
                      <Badge tone="neutral">{blueprint.subsystems.length} subsystems</Badge>
                    </div>
                    <CardDescription>
                      Each subsystem&apos;s purpose, required functions, components, dependencies,
                      challenges, and completion criteria.
                    </CardDescription>
                  </div>
                  <AiProvenanceBadge />
                </CardHeader>
                <CardContent>
                  <SubsystemList
                    subsystems={blueprint.subsystems}
                    components={blueprint.components}
                    dependencies={blueprint.dependencyDetails ?? []}
                  />
                </CardContent>
              </Card>
            ) : null}

            {/* ----------------------------- Components ----------------------------- */}
            {activeTab === "components" ? (
              <Card>
                <CardHeader>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <CardTitle>Preliminary component list</CardTitle>
                      <Badge tone="neutral">{blueprint.components.length} items</Badge>
                    </div>
                    <CardDescription>
                      AI-proposed parts start unverified. Link each part to the structured catalog,
                      inspect specifications and sources, assign subsystems, and add or replace
                      parts. Catalog records are read-only; only this project changes.
                    </CardDescription>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <AiProvenanceBadge />
                    <EngineProvenanceBadge />
                  </div>
                </CardHeader>
                <CardContent>
                  <ComponentManager
                    projectId={project.id}
                    components={blueprint.components}
                    subsystems={blueprint.subsystems}
                    compatibility={project.compatibility ?? null}
                    history={project.componentHistory ?? []}
                    busyKey={componentBusyKey}
                    getDependents={(componentId) => getComponentDependents(project, componentId)}
                    readOnlyInventory={Boolean(project.studioDesign)}
                    onOpenStudio={() => handleOpenStudio({})}
                    onAddCatalog={(catalogId, subsystemId) =>
                      void handleComponentOperation(
                        "add",
                        {
                          kind: "add-component",
                          catalogComponentId: catalogId,
                          subsystemId: subsystemId ?? null,
                        },
                        () =>
                          addCatalogComponentToProject(project, catalogId, {
                            subsystemId,
                            now: nowIso(),
                          }),
                        "FORGE could not add that catalog component.",
                      )
                    }
                    onRemove={(componentId, force) =>
                      void handleComponentOperation(
                        `component-${componentId}`,
                        { kind: "remove-component", componentId },
                        () =>
                          removeProjectComponent(project, componentId, {
                            force,
                            now: nowIso(),
                          }),
                        "FORGE could not remove that component.",
                      )
                    }
                    onAssign={(componentId, subsystemId) =>
                      void handleComponentOperation(
                        `component-${componentId}`,
                        { kind: "assign-subsystem", componentId, subsystemId },
                        () => assignComponentToSubsystem(project, componentId, subsystemId, nowIso()),
                        "FORGE could not update that subsystem assignment.",
                      )
                    }
                    onLinkCatalog={(componentId, catalogId) =>
                      void handleComponentOperation(
                        `component-${componentId}`,
                        { kind: "replace-component", componentId, catalogComponentId: catalogId },
                        () =>
                          selectCatalogComponentForProject(
                            project,
                            componentId,
                            catalogId,
                            nowIso(),
                          ),
                        "FORGE could not link that catalog part.",
                      )
                    }
                    onRestoreHistory={(historyId) =>
                      void handleComponentOperation(
                        `restore-${historyId}`,
                        { kind: "restore-component-history", historyId },
                        () => restoreComponentHistory(project, historyId, nowIso()),
                        "FORGE could not restore that configuration.",
                      )
                    }
                    onRerun={() => void handleRerunCompatibility()}
                    rerunning={rerunningCompatibility}
                  />
                </CardContent>
              </Card>
            ) : null}

            {/* ---------------------------- Compatibility --------------------------- */}
            {activeTab === "compatibility" ? (
              <Card>
                <CardHeader>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <CardTitle>Component compatibility</CardTitle>
                      <EngineProvenanceBadge />
                    </div>
                    <CardDescription>
                      Deterministic validation of the selected components against structured catalog
                      specifications: electrical, power, mechanical, communication, and resource
                      checks. Unknown data is never treated as compatible.
                    </CardDescription>
                  </div>
                  <Button
                    size="sm"
                    variant="secondary"
                    loading={rerunningCompatibility}
                    onClick={() => void handleRerunCompatibility()}
                  >
                    {rerunningCompatibility ? null : (
                      <RefreshCw className="h-3.5 w-3.5" aria-hidden />
                    )}
                    {rerunningCompatibility ? "Re-running checks…" : "Re-run checks"}
                  </Button>
                </CardHeader>
                <CardContent>
                  <CompatibilityPanel
                    report={project.compatibility ?? null}
                    components={blueprint.components}
                    subsystems={blueprint.subsystems}
                    onApplyAlternative={(alternativeId) =>
                      void handleApplyCompatibilityAlternative(alternativeId)
                    }
                    applyingAlternativeId={applyingCompatibilityAlternative}
                    onRerun={() => void handleRerunCompatibility()}
                    rerunning={rerunningCompatibility}
                  />
                </CardContent>
              </Card>
            ) : null}

            {/* ----------------------------- Feasibility ---------------------------- */}
            {activeTab === "feasibility" ? (
              <Card>
                <CardHeader>
                  <div>
                    <CardTitle>Feasibility report</CardTitle>
                    <CardDescription>
                      Deterministic checks of your budget, tools, materials, software, skills, time,
                      and data gaps. No AI is used for these numbers.
                    </CardDescription>
                  </div>
                  <Button
                    size="sm"
                    variant="secondary"
                    loading={rechecking}
                    onClick={() => void handleRecheck()}
                  >
                    {rechecking ? null : <RefreshCw className="h-3.5 w-3.5" aria-hidden />}
                    Re-check
                  </Button>
                </CardHeader>
                <CardContent>
                  {project.feasibility ? (
                    <FeasibilitySummary
                      report={project.feasibility}
                      components={blueprint.components}
                    />
                  ) : (
                    <div className="space-y-3">
                      <p className="text-sm text-ink-muted">
                        No feasibility report is stored for this project yet. Run the deterministic
                        check to create one.
                      </p>
                      <Button onClick={() => void handleRecheck()} loading={rechecking}>
                        Run feasibility check
                      </Button>
                    </div>
                  )}
                </CardContent>
              </Card>
            ) : null}

            {/* ----------------------------- Alternatives --------------------------- */}
            {activeTab === "alternatives" ? (
              <Card>
                <CardHeader>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <CardTitle>Project alternatives</CardTitle>
                      <AiProvenanceBadge />
                    </div>
                    <CardDescription>
                      Compare realistic alternative approaches when the current plan conflicts with
                      your constraints. Selecting one updates this workspace without erasing your
                      original idea.
                    </CardDescription>
                  </div>
                </CardHeader>
                <CardContent>
                  <AlternativesPanel
                    alternatives={alternatives}
                    selectedAlternative={selectedAlternative}
                    originalBlueprintAvailable={Boolean(project.originalBlueprint)}
                    shouldSuggest={suggestAlternatives}
                    generating={generatingAlternatives}
                    applying={applyingAlternative}
                    error={alternativesError}
                    onGenerate={() => void handleGenerateAlternatives()}
                    onSelect={(alternativeId, reason) =>
                      void handleSelectAlternative(alternativeId, reason)
                    }
                    onRestore={() => void handleRestoreOriginal()}
                  />
                </CardContent>
              </Card>
            ) : null}

            {/* ---------------------------- Troubleshooting ------------------------- */}
            {activeTab === "troubleshooting" ? (
              <TroubleshootingPanel
                project={project}
                records={project.troubleshootingHistory ?? []}
                activeRecordId={troubleshootingActiveRecordId}
                aiBusyRecordId={troubleshootingAiBusyRecordId}
                error={troubleshootingError}
                onCreateRecord={(problem) => void handleCreateTroubleshooting(problem)}
                onSelectRecord={(recordId) => setTroubleshootingActiveRecordId(recordId)}
                onSuggestWithAi={(recordId) => void handleSuggestTroubleshooting(recordId)}
                onResolve={(recordId, notes) => void handleResolveTroubleshooting(recordId, notes)}
                onOpenTask={handleOpenTask}
              />
            ) : null}

            {/* ----------------------------- Simulation Lab ------------------------- */}
            {activeTab === "simulation" ? (
              <SimulationLab
                projects={[project]}
                lockedProject
                initialSimulationId={project.recommendedSimulationId ?? recommendSimulationId(project)}
                onSaveProject={persist}
              />
            ) : null}

            {/* ------------------------ Legacy Development Roadmap ----------------- */}
            {activeTab === "development-roadmap" ? (
              <Card>
                <CardHeader>
                  <div>
                    <CardTitle>Development roadmap</CardTitle>
                    <CardDescription>
                      Work in order. Mark stages as you go to update progress. Progress is saved{" "}
                      {mode === "registered" ? "to your account." : "in this browser."}
                    </CardDescription>
                  </div>
                  <div className="w-full max-w-[180px] space-y-1.5">
                    <div className="flex items-center justify-between text-xs text-ink-muted">
                      <span>
                        {progress.completedStages} of {progress.totalStages} stages complete
                      </span>
                      <span className="font-mono text-ink-faint">{progress.percent}%</span>
                    </div>
                    <Progress value={progress.percent} label="Build stage progress" />
                  </div>
                </CardHeader>
                <div className="px-4 pb-4 sm:px-5 sm:pb-5">
                  <StageList
                    stages={blueprint.stages}
                    components={blueprint.components}
                    onStatusChange={(stageId, nextStatus) =>
                      void handleStageStatus(stageId, nextStatus)
                    }
                    busyStageId={busyStageId}
                  />
                </div>
              </Card>
            ) : null}
        </div>
      ) : null}

      {pendingLeave ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-canvas/80 p-4 backdrop-blur-sm"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setPendingLeave(null);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="unsaved-settings-title"
            aria-describedby="unsaved-settings-description"
            className="w-full max-w-md rounded-md border border-line bg-surface p-5 shadow-popover"
          >
            <h2 id="unsaved-settings-title" className="text-base font-semibold text-ink">
              Discard unsaved settings changes?
            </h2>
            <p
              id="unsaved-settings-description"
              className="mt-2 text-sm leading-relaxed text-ink-muted"
            >
              You have unsaved edits in Project Settings. Leaving for {pendingLeave.label} will
              discard them.
            </p>
            <div className="mt-4 flex flex-wrap justify-end gap-2">
              <Button autoFocus onClick={() => setPendingLeave(null)}>
                Keep editing
              </Button>
              <Button
                variant="danger"
                onClick={() => {
                  const next = pendingLeave;
                  setPendingLeave(null);
                  setSettingsDirty(false);
                  next.run();
                }}
              >
                Discard and leave
              </Button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
