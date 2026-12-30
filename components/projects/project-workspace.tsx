"use client";

import { useEffect, useRef, useState } from "react";
import type { KeyboardEvent as ReactKeyboardEvent, ReactNode } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  BookOpen,
  Bot,
  Check,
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
  Play,
  Plus,
  RefreshCw,
  Route,
  Sparkles,
  Target,
  Wrench,
} from "lucide-react";
import type {
  AssistantMessage,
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
  getNextRecommendedAction,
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
import { buildProjectRoadmap } from "@/lib/workflow/roadmap";
import {
  getRoadmapTaskRecords,
  roadmapTaskKey,
  setRoadmapTaskCompletion,
} from "@/lib/workflow/tasks";
import { buildBlueprintGuidanceContext } from "@/lib/blueprint/ai-payload";
import { getBlueprintProgress } from "@/lib/blueprint/progress";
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
  upsertTroubleshootingRecord,
} from "@/lib/blueprint/workflow";
import type { ProjectChangePreview } from "@/lib/blueprint/workflow";
import { applyGeneratedProjectPackage } from "@/lib/projects/package";
import { recommendSimulationId } from "@/lib/simulation/recommendation";
import { postJson } from "@/lib/utils/client-api";
import { nowIso } from "@/lib/utils/id";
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
import { AssistantPanel } from "@/components/assistant/assistant-panel";
import { AdaptiveControls } from "@/components/blueprint/adaptive-controls";
import { BuildPlanEmptyState, BuildPlanPanel } from "@/components/blueprint/build-plan-panel";
import { ChangeImpactPanel } from "@/components/blueprint/change-impact-panel";
import { LearningPathwayPanel } from "@/components/blueprint/learning-pathway-panel";
import { NextStepsCard } from "@/components/blueprint/next-steps-card";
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
import { StageWorkspace } from "@/components/workflow/stage-workspace";
import type { StageToolRenderOptions } from "@/components/workflow/stage-workspace";
import { useAuth, useAuthRevision, type AccountMode } from "@/components/auth/auth-context";

type PrimaryTabId = "blueprint" | "roadmap" | "current-stage" | "activity" | "settings";
type LegacyTabId = Exclude<WorkflowToolId, "report">;
type TabId = PrimaryTabId | LegacyTabId;

const PRIMARY_TABS: {
  id: PrimaryTabId;
  label: string;
  icon: typeof LayoutDashboard;
}[] = [
  { id: "roadmap", label: "Roadmap", icon: Route },
  { id: "blueprint", label: "Blueprint", icon: BookOpen },
  { id: "current-stage", label: "Current Stage", icon: Target },
  { id: "activity", label: "Activity", icon: ListTree },
  { id: "settings", label: "Project Settings", icon: Wrench },
];

const ADVANCED_TABS: {
  id: LegacyTabId;
  label: string;
  icon: typeof LayoutDashboard;
}[] = [
  { id: "build-plan", label: "Build Plan", icon: Hammer },
  { id: "build-workspace", label: "Build Workspace", icon: Wrench },
  { id: "learning", label: "Learning", icon: GraduationCap },
  { id: "requirements", label: "Engineering Requirements", icon: ListChecks },
  { id: "architecture", label: "System Architecture", icon: Network },
  { id: "subsystems", label: "Subsystems", icon: ListTree },
  { id: "components", label: "Components", icon: Cpu },
  { id: "compatibility", label: "Compatibility", icon: CircleCheck },
  { id: "feasibility", label: "Feasibility", icon: Gauge },
  { id: "alternatives", label: "Alternatives", icon: GitBranch },
  { id: "troubleshooting", label: "Troubleshooting", icon: LifeBuoy },
  { id: "simulation", label: "Simulation Lab", icon: FlaskConical },
  { id: "development-roadmap", label: "Development Roadmap", icon: Route },
];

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
  const [project, setProject] = useState<EngineeringProject | null>(null);
  const [loadState, setLoadState] = useState<"loading" | "ready" | "missing" | "error">("loading");
  const [activeTab, setActiveTab] = useState<TabId>("roadmap");
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [expandedStageOverride, setExpandedStageOverride] = useState<
    WorkflowStageId | null | "default"
  >("default");
  const expandedStageOverrideRef = useRef<WorkflowStageId | null | "default">("default");
  // Phase 7: the selected roadmap stage and optional tool/section focus inside it.
  const [selectedStageId, setSelectedStageId] = useState<WorkflowStageId | null>(null);
  const [stageToolFocus, setStageToolFocus] = useState<WorkflowToolId | null>(null);
  const [stageBuildSection, setStageBuildSection] = useState<BuildSectionId | null>(null);
  const [stageTaskId, setStageTaskId] = useState<string | null>(null);
  const [stageNonce, setStageNonce] = useState(0);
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
  const storageAlertRef = useRef<HTMLDivElement>(null);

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
  }, [projectId]);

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
      const focusedStage = expandedStageOverrideRef.current;
      if (previous && focusedStage !== "default" && focusedStage != null) {
        const previousCurrent = buildProjectRoadmap(previous).currentStageId;
        const nextCurrent = buildProjectRoadmap(next).currentStageId;
        if (previousCurrent === focusedStage && nextCurrent !== previousCurrent) {
          expandedStageOverrideRef.current = "default";
          setExpandedStageOverride("default");
          setStageToolFocus(null);
          setStageBuildSection(null);
          setStageTaskId(null);
        }
      }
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
    const prepared: EngineeringProject = changed
      ? { ...next, roadmapTasks: { version: 1 as const, records } }
      : next;
    return (await persistDetailed(prepared)).saved;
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
      if (stayInStage) {
        setStageToolFocus("build-plan");
        setStageBuildSection(null);
        setStageTaskId(null);
        setStageNonce((value) => value + 1);
      } else {
        openLegacyTool("build-plan");
      }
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
    if (activeTab === "current-stage") {
      setStageToolFocus("build-plan");
      setStageBuildSection(null);
      setStageTaskId(taskId);
      setStageNonce((value) => value + 1);
    } else {
      openLegacyTool("build-plan");
    }
  }

  async function handleStartTask(taskId: string) {
    const base = projectRef.current ?? project;
    if (!base?.buildBlueprint) return;
    setActionError(null);
    try {
      await persist(startBuildTask(base, taskId, nowIso()));
    } catch (caught) {
      setActionError(
        caught instanceof Error && caught.message
          ? caught.message
          : "FORGE could not start that build task.",
      );
    }
  }

  async function handleCompleteTask(taskId: string, note?: string) {
    const base = projectRef.current ?? project;
    if (!base?.buildBlueprint) return;
    setActionError(null);
    try {
      // Explicit confirmation is always required; tasks never complete automatically.
      await persist(completeBuildTask(base, taskId, { confirm: true, note }, nowIso()));
    } catch (caught) {
      setActionError(
        caught instanceof Error && caught.message
          ? caught.message
          : "FORGE could not mark that build task complete.",
      );
    }
  }

  async function handleReopenTask(taskId: string) {
    const base = projectRef.current ?? project;
    if (!base?.buildBlueprint) return;
    setActionError(null);
    try {
      await persist(reopenBuildTask(base, taskId, undefined, nowIso()));
    } catch (caught) {
      setActionError(
        caught instanceof Error && caught.message
          ? caught.message
          : "FORGE could not reopen that build task.",
      );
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

  async function handleMessages(messages: AssistantMessage[]) {
    const latest = projectRef.current ?? project;
    if (!latest) return;
    const next: EngineeringProject = {
      ...latest,
      assistantHistory: messages,
      updatedAt: nowIso(),
    };
    await persist(next);
  }

  function handleToggleStage(stageId: WorkflowStageId) {
    setExpandedStageOverride((current) => {
      const active = current === "default" ? roadmap.currentStageId : current;
      const next = active === stageId ? null : stageId;
      expandedStageOverrideRef.current = next;
      return next;
    });
    setStageToolFocus(null);
    setStageBuildSection(null);
    setStageTaskId(null);
  }

  function applyPrimaryTab(tab: PrimaryTabId) {
    setAdvancedOpen(false);
    if (tab === "current-stage") {
      setSelectedStageId(null);
      setStageToolFocus(null);
      setStageBuildSection(null);
      setStageTaskId(null);
      setStageNonce((value) => value + 1);
    }
    setActiveTab(tab);
  }

  function openPrimaryTab(tab: PrimaryTabId) {
    if (tab !== activeTab && activeTab === "settings" && settingsDirty) {
      const label = PRIMARY_TABS.find((item) => item.id === tab)?.label ?? "another tab";
      setPendingLeave({ label, run: () => applyPrimaryTab(tab) });
      return;
    }
    applyPrimaryTab(tab);
  }

  function applyLegacyTool(tool: LegacyTabId) {
    setActiveTab(tool);
    setAdvancedOpen(true);
  }

  function openLegacyTool(tool: LegacyTabId) {
    if (tool !== activeTab && activeTab === "settings" && settingsDirty) {
      const label = ADVANCED_TABS.find((item) => item.id === tool)?.label ?? "another tool";
      setPendingLeave({ label, run: () => applyLegacyTool(tool) });
      return;
    }
    applyLegacyTool(tool);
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

  function handleAdvancedTabKeyDown(event: ReactKeyboardEvent<HTMLButtonElement>, index: number) {
    if (!["ArrowRight", "ArrowLeft", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    let nextIndex = index;
    if (event.key === "ArrowRight") nextIndex = (index + 1) % ADVANCED_TABS.length;
    else if (event.key === "ArrowLeft") nextIndex = (index - 1 + ADVANCED_TABS.length) % ADVANCED_TABS.length;
    else if (event.key === "Home") nextIndex = 0;
    else if (event.key === "End") nextIndex = ADVANCED_TABS.length - 1;
    const nextTab = ADVANCED_TABS[nextIndex];
    openLegacyTool(nextTab.id);
    document.getElementById(`workspace-tab-${nextTab.id}`)?.focus();
  }

  function applyStageFocus(
    stageId: WorkflowStageId,
    tool: WorkflowToolId | null,
    buildSection: BuildSectionId | null = null,
    taskId: string | null = null,
  ) {
    setSelectedStageId(stageId);
    expandedStageOverrideRef.current = stageId;
    setExpandedStageOverride(stageId);
    setStageToolFocus(tool);
    setStageBuildSection(buildSection);
    setStageTaskId(taskId);
    setStageNonce((value) => value + 1);
    setAdvancedOpen(false);
    setActiveTab("roadmap");
  }

  function openStageFocus(
    stageId: WorkflowStageId,
    tool: WorkflowToolId | null,
    buildSection: BuildSectionId | null = null,
    taskId: string | null = null,
  ) {
    if (activeTab === "settings" && settingsDirty) {
      setPendingLeave({
        label: "the roadmap",
        run: () => applyStageFocus(stageId, tool, buildSection, taskId),
      });
      return;
    }
    applyStageFocus(stageId, tool, buildSection, taskId);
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
    openStageFocus(action.targetStageId, action.tool, action.buildSection, action.taskId);
  }

  async function handleRoadmapTaskCompletion(
    stageId: WorkflowStageId,
    stepId: string,
    completed: boolean,
  ) {
    const base = projectRef.current ?? project;
    if (!base) return;
    const currentRoadmap = buildProjectRoadmap(base);
    const step = currentRoadmap.stages
      .find((stage) => stage.id === stageId)
      ?.steps.find((item) => item.id === stepId);
    if (!step) return;
    if (completed && !step.criteriaMet) {
      setActionError("Complete the task criteria before marking this task complete.");
      return;
    }
    setActionError(null);
    setTaskAnnouncement(
      completed ? `Task marked complete: ${step.label}` : `Task reopened: ${step.label}`,
    );
    const next = setRoadmapTaskCompletion(base, stageId, stepId, completed, nowIso());
    await persist(next);
  }

  function handleOpenRoadmapTask(stageId: WorkflowStageId, step: WorkflowStageStep) {
    const base = projectRef.current ?? project;
    if (!base) return;
    if (activeTab === "current-stage") {
      setStageToolFocus(step.tool);
      setStageBuildSection(step.buildSection);
      setStageTaskId(step.taskId);
      setStageNonce((value) => value + 1);
      return;
    }
    const currentRoadmap = buildProjectRoadmap(base);
    const action = step.actionId
      ? currentRoadmap.nextActions.find((item) => item.id === step.actionId)
      : null;
    if (action) {
      handleWorkflowAction(action);
      return;
    }
    openStageFocus(stageId, step.tool, step.buildSection, step.taskId);
  }

  function handleActivityItem(item: WorkflowActivityItem) {
    openStageFocus(item.targetStageId, item.tool, item.buildSection, null);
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
  const nextAction = getNextRecommendedAction(project);
  const suggestAlternatives = shouldSuggestAlternatives(project.feasibility);
  const softwareNeeded = blueprint.requiredSoftware ?? [];
  const buildBlueprint = project.buildBlueprint ?? null;
  const buildProgress = buildBlueprint
    ? getBlueprintProgress(buildBlueprint.tasks, buildBlueprint.stages)
    : null;
  const openTroubleshootingCount = (project.troubleshootingHistory ?? []).filter(
    (record) => record.status === "open",
  ).length;

  /* ---------------------------------------------------------------------- */
  /* Phase 7: unified roadmap and phase-embedded tools                      */
  /* ---------------------------------------------------------------------- */
  const roadmap = buildProjectRoadmap(project);
  const expandedStageId =
    expandedStageOverride === "default"
      ? (roadmap.currentStageId ?? roadmap.stages[0]?.id ?? null)
      : expandedStageOverride;
  const stageForWorkspace =
    (selectedStageId ? roadmap.stages.find((stage) => stage.id === selectedStageId) : null) ??
    roadmap.currentStage ??
    roadmap.stages[0];
  const stageWorkspaceKey = [
    stageForWorkspace.id,
    stageToolFocus ?? "auto",
    stageBuildSection ?? "",
    stageTaskId ?? "",
    stageNonce,
  ].join(":");

  function openLearningTool() {
    if (activeTab === "current-stage") {
      setStageToolFocus("learning");
      setStageBuildSection(null);
      setStageNonce((value) => value + 1);
    } else if (activeTab === "roadmap") {
      openStageFocus("build", "learning");
    } else {
      openLegacyTool("learning");
    }
  }

  function openTroubleshootingTool(taskId?: string | null) {
    if (activeTab === "current-stage") {
      setStageToolFocus("troubleshooting");
      if (taskId) setStageTaskId(taskId);
      setStageBuildSection(null);
      setStageNonce((value) => value + 1);
    } else if (activeTab === "roadmap") {
      openStageFocus("improve", "troubleshooting", null, taskId ?? null);
    } else {
      if (taskId) handleSelectTask(taskId);
      openLegacyTool("troubleshooting");
    }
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
          onGenerate={() => void handleGenerateBuildPlan(activeTab === "current-stage" || activeTab === "roadmap")}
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
                  onClick={() => void handleGenerateBuildPlan(activeTab === "current-stage" || activeTab === "roadmap")}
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

  const suggestions: string[] = ["What should I do first?"];
  const firstComponent = blueprint.components[0];
  if (firstComponent) suggestions.push(`Why does this project need a ${firstComponent.name.toLowerCase()}?`);
  if (suggestAlternatives) suggestions.push("How could I make the project cheaper or simpler?");
  else if (project.feasibility) suggestions.push("What is limiting this project?");
  const firstSkill = project.feasibility?.skillAssessment?.skillsToLearn[0];
  if (firstSkill) suggestions.push(`What should I learn before ${firstSkill.toLowerCase()}?`);
  else if (selectedAlternative) suggestions.push(`What changed in ${selectedAlternative.alternativeName}?`);

  const tabCounts = (id: TabId): string | null => {
    if (id === "build-plan" && buildProgress) {
      return `${buildProgress.completedTasks}/${buildProgress.totalTasks}`;
    }
    if (id === "build-workspace") {
      const openIssues = (project.buildWorkspace?.issues ?? []).filter(
        (issue) => issue.status === "open" || issue.status === "investigating",
      ).length;
      return openIssues > 0 ? String(openIssues) : null;
    }
    if (id === "learning" && buildBlueprint) return String(buildBlueprint.learningPathway.length);
    if (id === "troubleshooting") {
      return openTroubleshootingCount > 0 ? String(openTroubleshootingCount) : null;
    }
    if (id === "components") return String(blueprint.components.length);
    if (id === "compatibility" && project.compatibility) {
      const attention =
        project.compatibility.summary.incompatible +
        project.compatibility.summary.conditional +
        project.compatibility.summary.unknown;
      return attention > 0 ? String(attention) : null;
    }
    if (id === "development-roadmap") return `${progress.completedStages}/${progress.totalStages}`;
    if (id === "subsystems") return String(blueprint.subsystems.length);
    return null;
  };
  const isPrimaryTab =
    activeTab === "blueprint" ||
    activeTab === "roadmap" ||
    activeTab === "current-stage" ||
    activeTab === "activity" ||
    activeTab === "settings";

  return (
    <div className="space-y-4">
      <p className="sr-only" role="status" aria-live="polite">
        {taskAnnouncement}
      </p>
      {/* Project header: identity, state, and progress in one block */}
      <div className="overflow-hidden rounded-md border border-line bg-surface bg-forge-panel">
        <div className="grid lg:grid-cols-[minmax(0,1fr)_280px]">
          <div className="min-w-0 p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Link
                href="/projects"
                className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-muted transition-colors hover:text-ink"
              >
                <ArrowLeft className="h-3.5 w-3.5" aria-hidden />
                My Projects
              </Link>
              <span className="font-mono text-[10px] tracking-[0.01em] text-ink-faint">
                Created {formatDate(project.createdAt)} · Updated {formatDate(project.updatedAt)}
              </span>
            </div>

            <div className="mt-3 flex flex-wrap items-center gap-1.5">
              <ProjectStatusBadge status={project.status} />
              <DisciplineBadge discipline={project.discipline} />
              <ComplexityBadge complexity={project.complexity} />
              <Badge tone="outline">
                {EXPERIENCE_LEVEL_INFO[project.experienceLevel].label}
              </Badge>
              <Badge tone="outline">
                {project.projectMode === "team" ? "Team project" : "Individual project"}
              </Badge>
            </div>
            <h1 className="mt-2.5 text-2xl font-semibold leading-tight tracking-[-0.025em] text-ink sm:text-[28px]">
              {project.title}
            </h1>
            <p className="mt-1.5 max-w-3xl text-[13px] leading-relaxed text-ink-muted sm:text-sm">
              {project.objective || project.description}
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              <Button size="sm" variant="secondary" onClick={() => openPrimaryTab("settings")}>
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
              <dl className="mt-4 grid grid-cols-2 gap-x-3 gap-y-2.5 font-mono text-[10px]">
                <div>
                  <dt className="text-ink-faint">Stages</dt>
                  <dd className="mt-0.5 text-[13px] text-ink">
                    {roadmap.completedStages}/{roadmap.totalStages}
                  </dd>
                </div>
                <div>
                  <dt className="text-ink-faint">Tasks</dt>
                  <dd className="mt-0.5 text-[13px] text-ink">
                    {roadmap.completedTasks}/{roadmap.totalTasks}
                  </dd>
                </div>
              </dl>
            </div>
            <div className="border-t border-line pt-3">
              <p className="font-mono text-[10px] uppercase tracking-[0.1em] text-ink-faint">
                Current phase
              </p>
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
              {roadmap.currentStage ? (
                <p className="mt-1 text-[11px] leading-relaxed text-ink-faint">
                  {roadmap.completedStages} of {roadmap.totalStages} stages complete
                </p>
              ) : null}
            </div>
          </div>
        </div>
      </div>

      {/* Project navigation: primary sections and optional advanced tools */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div
            role="tablist"
            aria-label="Project sections"
            className="inline-flex max-w-full gap-0.5 overflow-x-auto rounded-md border border-line bg-surface-subtle p-1"
          >
            {PRIMARY_TABS.map((tab, index) => {
              const isActive = activeTab === tab.id;
              const Icon = tab.icon;
              const count =
                tab.id === "current-stage" && roadmap.currentStage
                  ? String(roadmap.currentStage.remainingActions)
                  : tab.id === "activity" && roadmap.activity.length > 0
                    ? String(roadmap.activity.length)
                    : null;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  id={`workspace-tab-${tab.id}`}
                  aria-selected={isActive}
                  aria-controls={isActive ? `workspace-panel-${tab.id}` : undefined}
                  tabIndex={isActive ? 0 : -1}
                  onClick={() => openPrimaryTab(tab.id)}
                  onKeyDown={(event) => handleTabKeyDown(event, index)}
                  className={cn(
                    "inline-flex items-center gap-1.5 whitespace-nowrap rounded-[4px] border px-2.5 py-1.5 text-xs font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45",
                    isActive
                      ? "border-line bg-surface-raised text-ink"
                      : "border-transparent text-ink-muted hover:bg-surface-raised/50 hover:text-ink",
                  )}
                >
                  <Icon
                    className={cn("h-3.5 w-3.5", isActive ? "text-accent" : "text-ink-faint")}
                    aria-hidden
                  />
                  {tab.label}
                  {count && count !== "0" ? (
                    <span className="font-mono text-[10px] font-normal text-ink-faint">{count}</span>
                  ) : null}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            aria-expanded={advancedOpen}
            aria-controls="advanced-tools-panel"
            onClick={() => {
              if (advancedOpen && ADVANCED_TABS.some((tab) => tab.id === activeTab)) {
                setActiveTab("blueprint");
              }
              setAdvancedOpen((value) => !value);
            }}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45",
              advancedOpen
                ? "border-accent/35 bg-accent/10 text-ink"
                : "border-line bg-surface text-ink-muted hover:border-line-strong hover:text-ink",
            )}
          >
            <ListTree
              className={cn("h-3.5 w-3.5", advancedOpen ? "text-accent" : "text-ink-faint")}
              aria-hidden
            />
            Advanced tools
            <span className="font-mono text-[10px] font-normal text-ink-faint">
              {advancedOpen ? "Hide" : ADVANCED_TABS.length}
            </span>
          </button>
        </div>

        {advancedOpen ? (
          <div
            id="advanced-tools-panel"
            className="animate-pop-in rounded-md border border-line bg-surface p-3"
          >
            <p className="mb-2 text-[11px] leading-relaxed text-ink-faint">
              Direct access to the full engineering tools. The roadmap and blueprint organize the same
              saved project record; advanced tools open the detailed editors.
            </p>
            <div
              role="tablist"
              aria-label="Advanced project tools"
              className="flex flex-wrap gap-1"
            >
              {ADVANCED_TABS.map((tab, index) => {
                const isActive = activeTab === tab.id;
                const hasActiveAdvancedTab = ADVANCED_TABS.some((item) => item.id === activeTab);
                const Icon = tab.icon;
                const count = tabCounts(tab.id);
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    id={`workspace-tab-${tab.id}`}
                    aria-selected={isActive}
                    aria-controls={isActive ? `workspace-panel-${tab.id}` : undefined}
                    tabIndex={isActive || (!hasActiveAdvancedTab && index === 0) ? 0 : -1}
                    onClick={() => openLegacyTool(tab.id)}
                    onKeyDown={(event) => handleAdvancedTabKeyDown(event, index)}
                    className={cn(
                      "inline-flex items-center gap-1.5 whitespace-nowrap rounded-[4px] border px-2 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45",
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
                    {count ? (
                      <span className="font-mono text-[10px] font-normal text-ink-faint">
                        {count}
                      </span>
                    ) : null}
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
              <Link
                href={`/projects/${project.id}/report`}
                className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-[4px] border border-line bg-surface-subtle px-2 py-1.5 text-xs font-medium text-ink-muted transition-colors duration-150 hover:border-line-strong hover:text-ink"
              >
                <ExternalLink className="h-3.5 w-3.5 text-ink-faint" aria-hidden />
                Open report
              </Link>
            </div>
          </div>
        ) : null}
      </div>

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

      {isPrimaryTab ? (
        <div
          role="tabpanel"
          id={`workspace-panel-${activeTab}`}
          aria-labelledby={`workspace-tab-${activeTab}`}
          tabIndex={0}
          className="space-y-5 focus-visible:outline-none"
        >
          {activeTab === "blueprint" ? <ProjectBlueprintView project={project} /> : null}

          {activeTab === "roadmap" ? (
            <RoadmapView
              project={project}
              roadmap={roadmap}
              expandedStageId={expandedStageId}
              focusTool={stageToolFocus}
              focusBuildSection={stageBuildSection}
              focusTaskId={stageTaskId}
              focusNonce={stageNonce}
              onToggleStage={handleToggleStage}
              onAction={handleWorkflowAction}
              onOpenTask={handleOpenRoadmapTask}
              onSetTaskCompletion={(stageId, stepId, completed) =>
                void handleRoadmapTaskCompletion(stageId, stepId, completed)
              }
              renderTool={(tool, options) =>
                renderStageTool(tool, options, expandedStageId ?? stageForWorkspace.id)
              }
            />
          ) : null}

          {activeTab === "current-stage" ? (
            <StageWorkspace
              key={stageWorkspaceKey}
              project={project}
              roadmap={roadmap}
              stage={stageForWorkspace}
              initialTool={stageToolFocus}
              initialBuildSection={stageBuildSection}
              initialTaskId={stageTaskId}
              onAction={handleWorkflowAction}
              onOpenStage={(stageId) => openStageFocus(stageId, null)}
              onOpenTask={handleOpenRoadmapTask}
              onSetTaskCompletion={(stageId, stepId, completed) =>
                void handleRoadmapTaskCompletion(stageId, stepId, completed)
              }
              onOpenCurrentStage={() => openPrimaryTab("current-stage")}
              onMessagesChange={handleMessages}
              renderTool={(tool, options) => renderStageTool(tool, options, stageForWorkspace.id)}
            />
          ) : null}

          {activeTab === "activity" ? (
            <ActivityPanel
              project={project}
              roadmap={roadmap}
              onOpenItem={handleActivityItem}
            />
          ) : null}

          {activeTab === "settings" ? (
            <ProjectSettings
              key={project.id}
              project={project}
              onSave={handleSaveSettings}
              onDirtyChange={setSettingsDirty}
            />
          ) : null}
        </div>
      ) : (
        <div className="grid gap-5 lg:grid-cols-12">
          <div className="min-w-0 lg:col-span-8">
            <div
              role="tabpanel"
              id={`workspace-panel-${activeTab}`}
              aria-labelledby={`workspace-tab-${activeTab}`}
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
                        {progress.completedStages} of {progress.totalStages} complete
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
          </div>

          {/* Aside */}
        <aside className="min-w-0 space-y-5 lg:col-span-4">
          {buildBlueprint ? (
            <NextStepsCard
              blueprint={buildBlueprint}
              onOpenTask={handleOpenTask}
              onOpenBuildPlan={() => openLegacyTool("build-plan")}
            />
          ) : (
            <Card>
              <div className="p-4 sm:p-5">
                <div className="flex items-center gap-2">
                  <Gauge className="h-4 w-4 text-accent" aria-hidden />
                  <SectionLabel className="text-accent">What to do next</SectionLabel>
                </div>
                <h2 className="mt-2 text-base font-semibold tracking-[-0.01em] text-ink">
                  {nextAction.title}
                </h2>
                <p className="mt-1.5 text-sm leading-relaxed text-ink-muted">
                  {nextAction.description}
                </p>
                <div className="mt-3 space-y-2">
                  <div className="flex items-center justify-between text-xs text-ink-muted">
                    <span>
                      {progress.completedStages} of {progress.totalStages} stages complete
                    </span>
                    <span className="font-mono text-ink-faint">{progress.percent}%</span>
                  </div>
                  <Progress value={progress.percent} label="Project progress" />
                </div>
                <div className="mt-4 flex flex-wrap gap-2">
                  {nextAction.kind === "start-stage" && nextAction.stageId ? (
                    <Button
                      size="sm"
                      loading={busyStageId === nextAction.stageId}
                      onClick={() => void handleStageStatus(nextAction.stageId!, "in-progress")}
                    >
                      <Play className="h-3.5 w-3.5" aria-hidden />
                      Start stage
                    </Button>
                  ) : null}
                  {nextAction.kind === "continue-stage" && nextAction.stageId ? (
                    <Button
                      size="sm"
                      loading={busyStageId === nextAction.stageId}
                      onClick={() => void handleStageStatus(nextAction.stageId!, "completed")}
                    >
                      <Check className="h-3.5 w-3.5" aria-hidden />
                      Mark stage complete
                    </Button>
                  ) : null}
                  {nextAction.stageId ? (
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => openPrimaryTab("roadmap")}
                    >
                      View stage
                    </Button>
                  ) : null}
                  {nextAction.kind === "complete" ? (
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => openLegacyTool("feasibility")}
                    >
                      Review results
                    </Button>
                  ) : null}
                </div>
                {suggestAlternatives && selectedAlternative == null ? (
                  <div className="mt-4 border-t border-line pt-3">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => openLegacyTool("alternatives")}
                      className="w-full"
                    >
                      View suggested alternatives
                    </Button>
                  </div>
                ) : null}
              </div>
            </Card>
          )}

          <Card>
            <CardHeader className="pb-3 sm:pb-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <CardTitle>Project assistant</CardTitle>
                  <AiProvenanceBadge />
                </div>
                <CardDescription>
                  Answers use this project&apos;s idea, analysis, architecture, constraints,
                  alternatives, deterministic feasibility report, and compatibility results.
                </CardDescription>
              </div>
              <Link
                href={`/assistant?project=${encodeURIComponent(project.id)}`}
                className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:text-accent-strong"
              >
                Full page
                <ExternalLink className="h-3.5 w-3.5" aria-hidden />
              </Link>
            </CardHeader>
            <div className="px-4 pb-4 sm:px-5 sm:pb-5">
              <AssistantPanel
                project={project}
                messages={project.assistantHistory}
                onMessagesChange={handleMessages}
                suggestions={suggestions.slice(0, 4)}
                className="h-[520px]"
              />
            </div>
          </Card>

          <Card>
            <div className="flex items-start gap-2.5 p-4 sm:p-5">
              <Bot className="mt-0.5 h-4 w-4 shrink-0 text-ink-faint" aria-hidden />
              <p className="text-xs leading-relaxed text-ink-faint">
                <span className="font-medium text-ink-muted">AI and engine stay separate.</span>{" "}
                Problem definitions, architecture, components, and alternatives are AI
                preliminary. Budget, resource, skill, time, and feasibility results are computed
                by FORGE&apos;s deterministic engine. If you change the plan, re-check it.
              </p>
            </div>
          </Card>
          </aside>
        </div>
      )}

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
