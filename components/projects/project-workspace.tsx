"use client";

import { useEffect, useRef, useState } from "react";
import type { KeyboardEvent as ReactKeyboardEvent } from "react";
import Link from "next/link";
import {
  ArrowLeft,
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
  ShieldExclamationPoint,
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
import type {
  EngineeringAnalysis,
  EngineeringBlueprint,
  ProjectAlternative,
  StageStatus,
} from "@/types/engineering";
import type { EngineeringProject, ProjectConstraints } from "@/types/project";
import {
  addCatalogComponentToProject,
  applyBlueprintToProject,
  applyComponentAlternative,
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
import { DISCIPLINE_INFO, EXPERIENCE_LEVEL_INFO } from "@/lib/engineering/disciplines";
import { getProjectRepository, ProjectStorageError } from "@/lib/storage/project-repository";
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
import { postJson } from "@/lib/utils/client-api";
import { nowIso } from "@/lib/utils/id";
import { cn, formatDate, formatHours, formatUsd } from "@/lib/utils/format";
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
  BudgetStatusBadge,
  ComplexityBadge,
  DisciplineBadge,
  EngineProvenanceBadge,
  OverallStatusBadge,
  ProjectStatusBadge,
  ResourceStatusBadge,
  TimeStatusBadge,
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

type TabId =
  | "overview"
  | "build-plan"
  | "build-workspace"
  | "learning"
  | "requirements"
  | "architecture"
  | "subsystems"
  | "components"
  | "compatibility"
  | "feasibility"
  | "alternatives"
  | "troubleshooting"
  | "roadmap"
  | "simulation";

const TABS: {
  id: TabId;
  label: string;
  icon: typeof LayoutDashboard;
}[] = [
  { id: "overview", label: "Overview", icon: LayoutDashboard },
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
  { id: "roadmap", label: "Development Roadmap", icon: Route },
];

function MetaItem({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="font-mono text-[10px] uppercase tracking-[0.12em] text-ink-faint">{label}</dt>
      <dd className="mt-1 text-sm font-medium text-ink">{value}</dd>
    </div>
  );
}

function BulletItems({ items }: { items: string[] }) {
  return (
    <ul className="space-y-1.5">
      {items.map((item) => (
        <li key={item} className="flex gap-2 text-sm leading-relaxed text-ink-muted">
          <span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-ink-faint" aria-hidden />
          <span>{item}</span>
        </li>
      ))}
    </ul>
  );
}

/** Snapshot of the student's constraints used for AI and analysis requests. */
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
  const [project, setProject] = useState<EngineeringProject | null>(null);
  const [loadState, setLoadState] = useState<"loading" | "ready" | "missing" | "error">("loading");
  const [activeTab, setActiveTab] = useState<TabId>("overview");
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

  async function persist(next: EngineeringProject): Promise<boolean> {
    projectRef.current = next;
    setProject(next);
    try {
      await getProjectRepository().save(next);
      setStorageError(null);
      return true;
    } catch (caught) {
      setStorageError(
        caught instanceof ProjectStorageError
          ? caught.message
          : "FORGE could not save this change in your browser.",
      );
      return false;
    }
  }

  async function handleStageStatus(stageId: string, nextStatus: StageStatus) {
    if (!project?.blueprint) return;
    setBusyStageId(stageId);
    setActionError(null);
    const next = updateStageStatus(project, stageId, nextStatus, nowIso());
    await persist(next);
    setBusyStageId(null);
  }

  async function handleRecheck() {
    if (!project?.blueprint) return;
    setRechecking(true);
    setActionError(null);
    const next = rerunProjectCompatibility(project, nowIso());
    await persist(next);
    setRechecking(false);
  }

  async function handleRerunCompatibility() {
    if (!project?.blueprint) return;
    setRerunningCompatibility(true);
    setActionError(null);
    try {
      const next = rerunProjectCompatibility(project, nowIso());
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
    legacyOperation: () => EngineeringProject,
    fallbackMessage: string,
  ) {
    if (!project?.blueprint) return;
    setComponentBusyKey(busyKey);
    setActionError(null);
    try {
      if (project.buildBlueprint) {
        // Adaptive workflow: show the deterministic impact report first.
        const preview = previewProjectChange(project, proposed, nowIso());
        setPendingChange({ proposed, preview });
        setPendingChangeError(null);
        setChangeNotice(null);
      } else {
        const next = legacyOperation();
        if (next !== project) await persist(next);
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
    if (!project?.blueprint) return;
    setApplyingCompatibilityAlternative(alternativeId);
    setActionError(null);
    try {
      if (project.buildBlueprint) {
        const proposed: ProposedChange = {
          kind: "apply-compatibility-alternative",
          alternativeId,
        };
        const preview = previewProjectChange(project, proposed, nowIso());
        setPendingChange({ proposed, preview });
        setPendingChangeError(null);
        setChangeNotice(null);
      } else {
        const next = applyComponentAlternative(project, alternativeId, nowIso());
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
    const constraints = constraintsFromProject(project);

    try {
      let analysis: EngineeringAnalysis | null = project.engineeringAnalysis ?? null;
      if (!analysis) {
        setBlueprintPhase("analysis");
        const analyzed = await postJson<{ analysis: EngineeringAnalysis }>("/api/ai/analyze-idea", {
          interpretation,
          constraints,
          clarifications: project.clarifications ?? [],
        });
        analysis = analyzed.analysis;
      }
      setBlueprintPhase("blueprint");
      const data = await postJson<{ blueprint: EngineeringBlueprint }>(
        "/api/ai/generate-blueprint",
        {
          interpretation,
          constraints,
          analysis,
          clarifications: project.clarifications ?? [],
        },
      );
      const next = applyBlueprintToProject(project, data.blueprint, {
        now: nowIso(),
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
    if (!project?.interpretation) return;
    if (project.interpretation.safetyAssessment.status === "restricted") return;
    setAnalyzing(true);
    setAnalysisError(null);
    try {
      const data = await postJson<{ analysis: EngineeringAnalysis }>("/api/ai/analyze-idea", {
        interpretation: project.interpretation,
        constraints: constraintsFromProject(project),
        clarifications: project.clarifications ?? [],
      });
      const next: EngineeringProject = {
        ...project,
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
    if (!project?.interpretation || !project.blueprint) return;
    setGeneratingAlternatives(true);
    setAlternativesError(null);
    try {
      const data = await postJson<{ alternatives: ProjectAlternative[] }>(
        "/api/ai/generate-alternatives",
        {
          interpretation: project.interpretation,
          constraints: constraintsFromProject(project),
          blueprint: project.blueprint,
        },
      );
      const next = setProjectAlternatives(project, data.alternatives ?? [], nowIso());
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
    if (!project?.blueprint) return;
    setApplyingAlternative(true);
    setAlternativesError(null);
    try {
      if (project.buildBlueprint) {
        const proposed: ProposedChange = { kind: "alternative", alternativeId, reason };
        const preview = previewProjectChange(project, proposed, nowIso());
        setPendingChange({ proposed, preview });
        setPendingChangeError(null);
        setChangeNotice(null);
      } else {
        const next = selectProjectAlternative(project, alternativeId, reason, nowIso());
        if (next !== project) {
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
    if (!project?.originalBlueprint) return;
    setApplyingAlternative(true);
    setAlternativesError(null);
    try {
      if (project.buildBlueprint) {
        const proposed: ProposedChange = { kind: "restore-original" };
        const preview = previewProjectChange(project, proposed, nowIso());
        setPendingChange({ proposed, preview });
        setPendingChangeError(null);
        setChangeNotice(null);
      } else {
        const next = restoreOriginalProjectDesign(project, nowIso());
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

  async function handleGenerateBuildPlan() {
    const base = projectRef.current ?? project;
    if (!base?.blueprint) return;
    if (base.buildBlueprint) {
      setActiveTab("build-plan");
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
      if (saved) setActiveTab("build-plan");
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
    setActiveTab("build-plan");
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
    if (!project) return;
    const next: EngineeringProject = {
      ...project,
      assistantHistory: messages,
      updatedAt: nowIso(),
    };
    await persist(next);
  }

  function handleTabKeyDown(event: ReactKeyboardEvent<HTMLButtonElement>, index: number) {
    if (!["ArrowRight", "ArrowLeft", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    let nextIndex = index;
    if (event.key === "ArrowRight") nextIndex = (index + 1) % TABS.length;
    else if (event.key === "ArrowLeft") nextIndex = (index - 1 + TABS.length) % TABS.length;
    else if (event.key === "Home") nextIndex = 0;
    else if (event.key === "End") nextIndex = TABS.length - 1;
    const nextTab = TABS[nextIndex];
    setActiveTab(nextTab.id);
    document.getElementById(`workspace-tab-${nextTab.id}`)?.focus();
  }

  if (loadState === "loading") return <WorkspaceSkeleton />;

  if (loadState === "error") {
    return (
      <Alert tone="danger" title="Project could not be loaded">
        FORGE could not read this project from browser storage. Reload the page or return to My
        Projects.
      </Alert>
    );
  }

  if (loadState === "missing" || !project) {
    return (
      <EmptyState
        icon={FolderKanban}
        title="Project not found"
        description="This project is not in this browser's saved projects. It may have been deleted, or it was created in another browser."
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
          <h1 className="mt-2 text-2xl font-semibold tracking-tight text-ink sm:text-[28px]">
            {project.title}
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-ink-muted">{project.description}</p>
          <p className="mt-2 font-mono text-[10px] uppercase tracking-[0.12em] text-ink-faint">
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
    if (id === "roadmap") return `${progress.completedStages}/${progress.totalStages}`;
    if (id === "subsystems") return String(blueprint.subsystems.length);
    return null;
  };

  return (
    <div className="space-y-5">
      <div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Link
            href="/projects"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-muted hover:text-ink"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden />
            My Projects
          </Link>
          <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-ink-faint">
            Created {formatDate(project.createdAt)} · Updated {formatDate(project.updatedAt)}
          </span>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-1.5">
          <ProjectStatusBadge status={project.status} />
          <DisciplineBadge discipline={project.discipline} />
          <ComplexityBadge complexity={project.complexity} />
          <Badge tone="outline">
            Experience: {EXPERIENCE_LEVEL_INFO[project.experienceLevel].label}
          </Badge>
          <Badge tone="outline">
            {project.projectMode === "team" ? "Team project" : "Individual project"}
          </Badge>
        </div>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight text-ink sm:text-[28px]">
          {project.title}
        </h1>
        <p className="mt-2 max-w-3xl text-sm leading-relaxed text-ink-muted">
          {project.description}
        </p>
      </div>

      {/* Workspace tabs */}
      <div className="-mx-1 overflow-x-auto px-1 pb-1">
        <div
          role="tablist"
          aria-label="Workspace sections"
          className="inline-flex min-w-full gap-0.5 border-b border-line"
        >
          {TABS.map((tab, index) => {
            const isActive = activeTab === tab.id;
            const Icon = tab.icon;
            const count = tabCounts(tab.id);
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                id={`workspace-tab-${tab.id}`}
                aria-selected={isActive}
                aria-controls={`workspace-panel-${tab.id}`}
                tabIndex={isActive ? 0 : -1}
                onClick={() => setActiveTab(tab.id)}
                onKeyDown={(event) => handleTabKeyDown(event, index)}
                className={cn(
                  "-mb-px inline-flex items-center gap-1.5 whitespace-nowrap rounded-t-md border-b-2 px-3 py-2.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50",
                  isActive
                    ? "border-accent bg-surface-subtle/60 text-ink"
                    : "border-transparent text-ink-muted hover:bg-surface-subtle hover:text-ink",
                )}
              >
                <Icon
                  className={cn("h-3.5 w-3.5", isActive ? "text-accent" : "text-ink-faint")}
                  aria-hidden
                />
                {tab.label}
                {count ? (
                  <span className="font-mono text-[10px] font-normal text-ink-faint">{count}</span>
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
        </div>
      </div>

      {storageError ? (
        <Alert tone="warn" title="Changes not saved" role="status">
          {storageError} Your changes stay visible on this page but may be lost on refresh.
        </Alert>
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
        <ChangeImpactPanel
          preview={pendingChange.preview}
          busy={applyingChange}
          onApprove={() => void handleApproveChange()}
          onCancel={handleCancelChange}
        />
      ) : null}

      <div className="grid gap-5 lg:grid-cols-12">
        <div className="min-w-0 lg:col-span-8">
          <div
            role="tabpanel"
            id={`workspace-panel-${activeTab}`}
            aria-labelledby={`workspace-tab-${activeTab}`}
            tabIndex={0}
            className="space-y-5 focus-visible:outline-none"
          >
            {/* ------------------------------ Overview ------------------------------ */}
            {activeTab === "overview" ? (
              <Card>
                <CardHeader>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <CardTitle>Project overview</CardTitle>
                      <AiProvenanceBadge />
                    </div>
                    <CardDescription>
                      What you are building, what FORGE found, and the current constraint picture.
                    </CardDescription>
                  </div>
                </CardHeader>
                <CardContent className="space-y-4">
                  {selectedAlternative ? (
                    <div className="flex flex-wrap items-start justify-between gap-3 rounded-md border border-accent/40 bg-accent/[0.06] p-3.5">
                      <div className="min-w-0">
                        <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-accent">
                          Active alternative design
                        </p>
                        <p className="mt-1 text-sm font-semibold text-ink">
                          {selectedAlternative.alternativeName}
                        </p>
                        <p className="mt-1 text-xs leading-relaxed text-ink-muted">
                          {selectedAlternative.reason}
                        </p>
                      </div>
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => setActiveTab("alternatives")}
                        className="shrink-0"
                      >
                        View alternatives
                      </Button>
                    </div>
                  ) : null}

                  <div className="rounded-md border border-accent/30 bg-accent/5 p-4">
                    <div className="flex items-center gap-2">
                      <Target className="h-4 w-4 text-accent" aria-hidden />
                      <SectionLabel className="text-accent">Engineering objective</SectionLabel>
                    </div>
                    <p className="mt-2 text-[15px] font-medium leading-relaxed text-ink">
                      {project.objective}
                    </p>
                  </div>

                  {project.feasibility ? (
                    <div className="rounded-md border border-line bg-surface-subtle p-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <OverallStatusBadge status={project.feasibility.overallAssessment.status} />
                          <BudgetStatusBadge status={project.feasibility.budgetAssessment.status} />
                          <ResourceStatusBadge
                            status={project.feasibility.resourceAssessment.status}
                          />
                          <TimeStatusBadge status={project.feasibility.timeAssessment.status} />
                        </div>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => setActiveTab("feasibility")}
                        >
                          Open feasibility
                        </Button>
                      </div>
                      <p className="mt-2 text-sm leading-relaxed text-ink-muted">
                        {project.feasibility.overallAssessment.summary}
                      </p>
                      {project.feasibility.compatibilityAssessment &&
                      project.feasibility.compatibilityAssessment.summary.total > 0 ? (
                        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded border border-line bg-surface px-3 py-2">
                          <p className="text-xs leading-relaxed text-ink-muted">
                            <span className="font-medium text-ink">Component compatibility:</span>{" "}
                            {project.feasibility.compatibilityAssessment.summaryText}
                          </p>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => setActiveTab("compatibility")}
                          >
                            Open compatibility
                          </Button>
                        </div>
                      ) : null}
                      {suggestAlternatives && !selectedAlternative ? (
                        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded border border-warn/30 bg-warn-soft/50 px-3 py-2">
                          <p className="text-xs leading-relaxed text-warn">
                            Your plan has constraint conflicts. FORGE can propose realistic
                            alternatives that keep your objective.
                          </p>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => setActiveTab("alternatives")}
                          >
                            View alternatives
                          </Button>
                        </div>
                      ) : null}
                    </div>
                  ) : null}

                  <div>
                    <SectionLabel>System overview</SectionLabel>
                    <p className="mt-1.5 text-sm leading-relaxed text-ink-muted">
                      {blueprint.systemOverview}
                    </p>
                  </div>

                  {analysis ? (
                    <div className="rounded-md border border-line bg-surface-subtle p-4">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0">
                          <SectionLabel>Engineering problem definition</SectionLabel>
                          <p className="mt-1.5 text-sm leading-relaxed text-ink">
                            {analysis.requirements.problemStatement}
                          </p>
                        </div>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => setActiveTab("requirements")}
                          className="shrink-0"
                        >
                          Open requirements
                        </Button>
                      </div>
                      <div className="mt-3 flex flex-wrap gap-1.5 border-t border-line pt-3">
                        {analysis.disciplines.map((entry) => (
                          <Badge key={entry.discipline} tone="neutral">
                            {DISCIPLINE_INFO[entry.discipline].label}
                          </Badge>
                        ))}
                        <Badge tone="outline">
                          {analysis.challenges.length} technical challenges
                        </Badge>
                      </div>
                    </div>
                  ) : null}

                  <dl className="grid gap-3 border-t border-line pt-4 sm:grid-cols-2 lg:grid-cols-4">
                    <MetaItem
                      label="Budget"
                      value={project.budget != null ? formatUsd(project.budget) : "Not provided"}
                    />
                    <MetaItem
                      label="Time available"
                      value={
                        project.availableTime.totalHours != null
                          ? formatHours(project.availableTime.totalHours)
                          : "Not provided"
                      }
                    />
                    <MetaItem
                      label="Build estimate"
                      value={
                        blueprint.estimatedTotalHours != null
                          ? formatHours(blueprint.estimatedTotalHours)
                          : "Not estimated"
                      }
                    />
                    <MetaItem
                      label="Experience level"
                      value={EXPERIENCE_LEVEL_INFO[project.experienceLevel].label}
                    />
                  </dl>

                  {project.availableSoftware && project.availableSoftware.length > 0 ? (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-ink-faint">
                        Software available:
                      </span>
                      {project.availableSoftware.map((item) => (
                        <Badge key={item} tone="neutral" className="normal-case tracking-normal">
                          {item}
                        </Badge>
                      ))}
                    </div>
                  ) : null}

                  {blueprint.testingObjectives.length > 0 || blueprint.safetyNotes.length > 0 ? (
                    <div className="grid gap-4 border-t border-line pt-4 md:grid-cols-2">
                      {blueprint.testingObjectives.length > 0 ? (
                        <div>
                          <h3 className="flex items-center gap-2 text-sm font-semibold text-ink">
                            <ListChecks className="h-4 w-4 text-info" aria-hidden />
                            Testing objectives
                          </h3>
                          <div className="mt-2">
                            <BulletItems items={blueprint.testingObjectives} />
                          </div>
                        </div>
                      ) : null}
                      {blueprint.safetyNotes.length > 0 ? (
                        <div>
                          <h3 className="flex items-center gap-2 text-sm font-semibold text-ink">
                            <ShieldExclamationPoint className="h-4 w-4 text-warn" aria-hidden />
                            Safety notes
                          </h3>
                          <div className="mt-2">
                            <BulletItems items={blueprint.safetyNotes} />
                          </div>
                        </div>
                      ) : null}
                    </div>
                  ) : null}

                  <details className="rounded-md border border-line bg-surface-subtle px-3.5 py-3">
                    <summary className="cursor-pointer text-xs font-medium text-ink-muted hover:text-ink">
                      Original idea, assumptions, and unverified items
                    </summary>
                    <div className="mt-3 space-y-3">
                      <div>
                        <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-ink-faint">
                          Your original idea
                        </p>
                        <p className="mt-1 whitespace-pre-wrap text-sm leading-relaxed text-ink-muted">
                          {project.originalIdea}
                        </p>
                      </div>
                      {blueprint.assumptions.length > 0 ? (
                        <div>
                          <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-ink-faint">
                            Blueprint assumptions
                          </p>
                          <div className="mt-1">
                            <BulletItems items={blueprint.assumptions} />
                          </div>
                        </div>
                      ) : null}
                      {blueprint.unverifiedItems.length > 0 ? (
                        <div>
                          <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-ink-faint">
                            Unverified items
                          </p>
                          <div className="mt-1">
                            <BulletItems items={blueprint.unverifiedItems} />
                          </div>
                        </div>
                      ) : null}
                    </div>
                  </details>
                </CardContent>
              </Card>
            ) : null}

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
                onProjectChange={(next) => {
                  void persist(next);
                }}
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
                      <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-ink-faint">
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
                onSaveProject={(next) => {
                  void persist(next);
                }}
              />
            ) : null}

            {/* ------------------------------- Roadmap ------------------------------ */}
            {activeTab === "roadmap" ? (
              <Card>
                <CardHeader>
                  <div>
                    <CardTitle>Development roadmap</CardTitle>
                    <CardDescription>
                      Work in order. Mark stages as you go to update progress. Progress is saved in
                      this browser.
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
              onOpenBuildPlan={() => setActiveTab("build-plan")}
            />
          ) : (
            <Card className="border-accent/35">
              <div className="p-4 sm:p-5">
                <div className="flex items-center gap-2">
                  <Gauge className="h-4 w-4 text-accent" aria-hidden />
                  <SectionLabel className="text-accent">What to do next</SectionLabel>
                </div>
                <h2 className="mt-2 text-base font-semibold tracking-tight text-ink">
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
                      onClick={() => setActiveTab("roadmap")}
                    >
                      View stage
                    </Button>
                  ) : null}
                  {nextAction.kind === "complete" ? (
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => setActiveTab("feasibility")}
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
                      onClick={() => setActiveTab("alternatives")}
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
    </div>
  );
}
