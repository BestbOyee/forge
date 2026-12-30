"use client";

import { useEffect, useState } from "react";
import { Bot, Check, FlaskConical, GitCompareArrows, Info, Lightbulb } from "lucide-react";
import type { EngineeringProject } from "@/types/project";
import type {
  DesignChangeParameterRecommendation,
  DesignChangeProposal,
  EngineeringExperiment,
  ExperimentComparison,
  ParameterSourceInfo,
  RoverObstacle,
  SimulationParameter,
  SimulationParameterValues,
  SimulationResult,
} from "@/types/simulation";
import type { ProjectChangePreview } from "@/lib/blueprint/workflow";
import type { SimulationAnalysisResponse } from "@/types/ai";
import { SIMULATION_CATEGORY_LABELS } from "@/types/simulation";
import { applyApprovedProjectChange, previewProjectChange } from "@/lib/blueprint/workflow";
import {
  buildSimulationAiContext,
} from "@/lib/simulation/ai-payload";
import { DEFAULT_ROVER_OBSTACLES } from "@/lib/simulation/constants";
import { buildDesignChangeProposals } from "@/lib/simulation/design-changes";
import { getSimulationDefinition, listSimulationDefinitions, runSimulation } from "@/lib/simulation/engine";
import {
  compareExperiments,
  createExperiment,
  linkExperimentToChange,
  reloadExperiment,
  removeExperimentFromProject,
  saveExperimentToProject,
} from "@/lib/simulation/experiments";
import { loadSimulationParametersFromProject } from "@/lib/simulation/project-context";
import { recommendSimulationId } from "@/lib/simulation/recommendation";
import {
  getResultPlaybackDurationSeconds,
  hasTimeSeries,
} from "@/lib/simulation/visualization";
import { AiProvenanceBadge, EngineProvenanceBadge } from "@/components/engineering/badges";
import { ChangeImpactPanel } from "@/components/blueprint/change-impact-panel";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, SectionLabel } from "@/components/ui/card";
import { postJson } from "@/lib/utils/client-api";
import { cn } from "@/lib/utils/format";
import { nowIso } from "@/lib/utils/id";
import { commitProjectChange, type ProjectChangeHandler } from "@/lib/utils/project-change";
import { SimulationExperimentsPanel } from "./simulation-experiments";
import { SimulationParametersPanel } from "./simulation-parameters";
import { getSimulationPlaceholders } from "./simulation-placeholders";
import { SimulationResultsPanel } from "./simulation-results";

interface WorkbenchState {
  simulationId: string;
  subsystemId: string | null;
  parameters: SimulationParameterValues;
  sources: Record<string, ParameterSourceInfo>;
  drafts: Record<string, string>;
  errors: Record<string, string>;
  loadedNotes: string[];
  missingInformation: string[];
  obstacles: RoverObstacle[] | null;
  result: SimulationResult | null;
  runError: string | null;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "Something went wrong. Please try again.";
}

function resolveSimulationId(simulationId: string | null | undefined): string {
  if (simulationId && getSimulationDefinition(simulationId)) return simulationId;
  return "dc-motor";
}

function attemptRun(state: WorkbenchState): WorkbenchState {
  try {
    const result = runSimulation(state.simulationId, state.parameters, {
      obstacles: state.obstacles ?? undefined,
      parameterSources: state.sources,
    });
    return { ...state, result, runError: null };
  } catch (error) {
    return { ...state, result: null, runError: errorMessage(error) };
  }
}

function createWorkbenchState(
  simulationId: string,
  project: EngineeringProject | null,
  subsystemId: string | null,
): WorkbenchState {
  const safeSimulationId = resolveSimulationId(simulationId);
  const validSubsystemId =
    subsystemId && project?.blueprint?.subsystems.some((subsystem) => subsystem.id === subsystemId)
      ? subsystemId
      : null;
  const loaded = loadSimulationParametersFromProject(safeSimulationId, project, validSubsystemId);
  const obstacles =
    safeSimulationId === "rover-movement"
      ? DEFAULT_ROVER_OBSTACLES.map((obstacle) => ({ ...obstacle }))
      : null;
  return attemptRun({
    simulationId: safeSimulationId,
    subsystemId: validSubsystemId,
    parameters: loaded.parameters,
    sources: loaded.sources,
    drafts: {},
    errors: {},
    loadedNotes: loaded.loadedNotes,
    missingInformation: loaded.missingInformation,
    obstacles,
    result: null,
    runError: null,
  });
}

function omitKey<T>(record: Record<string, T>, key: string): Record<string, T> {
  const next = { ...record };
  delete next[key];
  return next;
}

function numericErrorMessage(parameter: SimulationParameter, parsed: number | null, raw: string): string | null {
  if (raw.trim() === "" || parsed == null || !Number.isFinite(parsed)) {
    return `${parameter.label} must be a number between ${parameter.min} and ${parameter.max} ${parameter.unit}.`;
  }
  if (parsed < (parameter.min ?? Number.NEGATIVE_INFINITY) || parsed > (parameter.max ?? Number.POSITIVE_INFINITY)) {
    return `${parameter.label} must be between ${parameter.min} and ${parameter.max} ${parameter.unit}. The value ${parsed} is outside the validated model range.`;
  }
  return null;
}

function parseSuggestedValue(
  parameter: SimulationParameter,
  suggested: string,
): number | string | null {
  if (parameter.kind === "number") {
    const match = suggested.replace(/,/g, "").trim().match(/^-?\d+(?:\.\d+)?/);
    if (!match) return null;
    const value = Number(match[0]);
    if (!Number.isFinite(value)) return null;
    if (value < (parameter.min ?? Number.NEGATIVE_INFINITY) || value > (parameter.max ?? Number.POSITIVE_INFINITY)) {
      return null;
    }
    return value;
  }
  const options = parameter.options ?? [];
  const needle = suggested.trim().toLowerCase();
  const match = options.find(
    (option) =>
      option.value.toLowerCase() === needle ||
      option.label.toLowerCase() === needle ||
      needle.includes(option.label.toLowerCase()),
  );
  return match?.value ?? null;
}

function parseSelectedValue(parameter: SimulationParameter, value: number | string): number | string | null {
  if (parameter.kind === "number") {
    const numeric = typeof value === "number" ? value : Number(value);
    if (!Number.isFinite(numeric)) return null;
    if (numeric < (parameter.min ?? Number.NEGATIVE_INFINITY) || numeric > (parameter.max ?? Number.POSITIVE_INFINITY)) {
      return null;
    }
    return numeric;
  }
  const options = parameter.options ?? [];
  return options.some((option) => option.value === value) ? value : null;
}

export interface SimulationLabProps {
  projects: EngineeringProject[];
  /** When true, the lab is embedded in a project workspace and uses projects[0]. */
  lockedProject?: boolean;
  initialProjectId?: string | null;
  initialSimulationId?: string | null;
  initialSubsystemId?: string | null;
  onSaveProject?: ProjectChangeHandler;
}

export function SimulationLab({
  projects,
  lockedProject = false,
  initialProjectId = null,
  initialSimulationId = null,
  initialSubsystemId = null,
  onSaveProject,
}: SimulationLabProps) {
  const [projectId, setProjectId] = useState<string>(() =>
    lockedProject ? (projects[0]?.id ?? "") : (initialProjectId ?? projects[0]?.id ?? ""),
  );
  const project = lockedProject ? (projects[0] ?? null) : (projects.find((item) => item.id === projectId) ?? null);

  const [workbench, setWorkbench] = useState<WorkbenchState>(() =>
    createWorkbenchState(initialSimulationId ?? "dc-motor", project, initialSubsystemId),
  );
  const definition = getSimulationDefinition(workbench.simulationId) ?? getSimulationDefinition("dc-motor")!;

  /* ----------------------------- playback state ---------------------------- */
  const [playback, setPlayback] = useState<{ fraction: number; playing: boolean; speed: number }>({
    fraction: 1,
    playing: false,
    speed: 1,
  });
  const result = workbench.result;
  const totalSeconds = result ? getResultPlaybackDurationSeconds(result) : 0;
  const canPlay = result != null && hasTimeSeries(result) && totalSeconds > 0;

  useEffect(() => {
    if (!playback.playing || totalSeconds <= 0) return;
    const intervalMs = 50;
    const durationMs = 8000;
    const stepFraction = (intervalMs / durationMs) * playback.speed;
    const timer = window.setInterval(() => {
      setPlayback((previous) => {
        const next = Math.min(1, previous.fraction + stepFraction);
        return { ...previous, fraction: next, playing: next >= 1 ? false : previous.playing };
      });
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [playback.playing, playback.speed, totalSeconds]);

  /* ------------------------ experiment form / history ---------------------- */
  const [experimentName, setExperimentName] = useState("");
  const [hypothesis, setHypothesis] = useState("");
  const [notes, setNotes] = useState("");
  const [taskId, setTaskId] = useState("");
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [viewedExperimentId, setViewedExperimentId] = useState<string | null>(null);
  const [experimentNotice, setExperimentNotice] = useState<string | null>(null);
  const [experimentError, setExperimentError] = useState<string | null>(null);

  /* ------------------------------- AI state -------------------------------- */
  const [aiQuestion, setAiQuestion] = useState("");
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiState, setAiState] = useState<{ key: string; analysis: SimulationAnalysisResponse } | null>(null);

  /* --------------------------- proposal / apply ---------------------------- */
  const [pendingPreview, setPendingPreview] = useState<{
    proposal: DesignChangeProposal;
    preview: ProjectChangePreview;
  } | null>(null);
  const [approving, setApproving] = useState(false);
  const [proposalError, setProposalError] = useState<string | null>(null);
  const [appliedChange, setAppliedChange] = useState<{
    title: string;
    summary: string;
    compatibility: string | null;
    feasibility: string | null;
    affectedTasks: string[];
    experimentLinked: boolean;
  } | null>(null);

  const experiments = project?.experiments ?? [];
  const tasks = (project?.buildBlueprint?.tasks ?? []).map((task) => ({
    id: task.id,
    title: task.title,
  }));

  const selectedExperiments = compareIds
    .map((id) => experiments.find((experiment) => experiment.id === id))
    .filter((experiment): experiment is EngineeringExperiment => experiment != null);
  let comparison: ExperimentComparison | null = null;
  let comparisonError: string | null = null;
  if (selectedExperiments.length >= 2) {
    try {
      comparison = compareExperiments(selectedExperiments);
    } catch (error) {
      comparisonError = errorMessage(error);
    }
  }

  const aiKey = result
    ? [
        result.simulationId,
        String(result.computedAt),
        JSON.stringify(result.parameters),
        JSON.stringify(result.scenario.obstacles ?? []),
        project?.id ?? "",
        comparison?.experimentIds.join(",") ?? "",
      ].join("|")
    : "";
  const displayedAiAnalysis = aiState && aiState.key === aiKey ? aiState.analysis : null;

  let proposals: DesignChangeProposal[] = [];
  if (project && result && project.blueprint) {
    try {
      proposals = buildDesignChangeProposals({
        project,
        simulationId: workbench.simulationId,
        result,
        experimentId: viewedExperimentId,
        subsystemId: workbench.subsystemId,
        now: result.computedAt,
      });
    } catch {
      proposals = [];
    }
  }

  /* ------------------------------- transient ------------------------------- */
  function clearDerivedState() {
    setAiState(null);
    setAiError(null);
    setPendingPreview(null);
    setProposalError(null);
    setSaveError(null);
    setSaveMessage(null);
    setExperimentNotice(null);
    setExperimentError(null);
    setViewedExperimentId(null);
  }

  function commitWorkbench(next: WorkbenchState) {
    setWorkbench(next);
    setPlayback((previous) => ({ ...previous, fraction: 1, playing: false }));
    clearDerivedState();
  }

  /* ------------------------------ selectors -------------------------------- */
  function handleProjectChange(nextId: string) {
    setProjectId(nextId);
    const nextProject = projects.find((item) => item.id === nextId) ?? null;
    setWorkbench(createWorkbenchState(workbench.simulationId, nextProject, null));
    setPlayback((previous) => ({ ...previous, fraction: 1, playing: false }));
    clearDerivedState();
    setCompareIds([]);
    setTaskId("");
  }

  function handleSubsystemChange(nextSubsystemId: string) {
    const value = nextSubsystemId === "" ? null : nextSubsystemId;
    commitWorkbench(createWorkbenchState(workbench.simulationId, project, value));
  }

  function handleSimulationSelect(simulationId: string) {
    commitWorkbench(createWorkbenchState(simulationId, project, workbench.subsystemId));
  }

  function handleLoadProject() {
    commitWorkbench(createWorkbenchState(workbench.simulationId, project, workbench.subsystemId));
  }

  function handleResetSimulation() {
    commitWorkbench(createWorkbenchState(workbench.simulationId, project, workbench.subsystemId));
  }

  function handleRerun() {
    commitWorkbench(attemptRun(workbench));
  }

  /* ----------------------------- parameters -------------------------------- */
  function handleNumberChange(parameter: SimulationParameter, raw: string) {
    const drafts = { ...workbench.drafts, [parameter.id]: raw };
    const trimmed = raw.trim();
    const parsed = trimmed === "" ? null : Number(trimmed);
    const message = numericErrorMessage(parameter, parsed, raw);
    if (message || parsed == null) {
      setWorkbench({
        ...workbench,
        drafts,
        errors: { ...workbench.errors, [parameter.id]: message ?? "Enter a valid number." },
      });
      return;
    }
    const next = attemptRun({
      ...workbench,
      parameters: { ...workbench.parameters, [parameter.id]: parsed },
      sources: {
        ...workbench.sources,
        [parameter.id]: { source: "student", label: "Your value" },
      },
      drafts,
      errors: omitKey(workbench.errors, parameter.id),
    });
    commitWorkbench(next);
  }

  function handleNumberBlur(parameter: SimulationParameter) {
    if (!workbench.drafts[parameter.id] && !workbench.errors[parameter.id]) return;
    setWorkbench({
      ...workbench,
      drafts: omitKey(workbench.drafts, parameter.id),
      errors: omitKey(workbench.errors, parameter.id),
    });
  }

  function handleValueChange(parameterId: string, value: number | string) {
    const parameter = definition.parameters.find((item) => item.id === parameterId);
    if (!parameter) return;
    const parsed = parseSelectedValue(parameter, value);
    if (parsed == null) {
      setWorkbench({
        ...workbench,
        errors: { ...workbench.errors, [parameterId]: "That value is not valid for this parameter." },
      });
      return;
    }
    const next = attemptRun({
      ...workbench,
      parameters: { ...workbench.parameters, [parameterId]: parsed },
      sources: {
        ...workbench.sources,
        [parameterId]: { source: "student", label: "Your value" },
      },
      drafts: omitKey(workbench.drafts, parameterId),
      errors: omitKey(workbench.errors, parameterId),
    });
    commitWorkbench(next);
  }

  function handleObstaclesChange(obstacles: RoverObstacle[]) {
    commitWorkbench(attemptRun({ ...workbench, obstacles }));
  }

  /* ------------------------------ playback --------------------------------- */
  function handleReplay() {
    if (!canPlay) return;
    setPlayback((previous) => ({
      ...previous,
      fraction: previous.fraction >= 0.9999 ? 0 : previous.fraction,
      playing: true,
    }));
  }

  function handlePausePlayback() {
    setPlayback((previous) => ({ ...previous, playing: false }));
  }

  function handleStepPlayback() {
    if (!canPlay) return;
    setPlayback((previous) => ({
      ...previous,
      fraction: Math.min(1, previous.fraction + 0.05),
      playing: false,
    }));
  }

  function handleResetPlayback() {
    setPlayback((previous) => ({ ...previous, fraction: 0, playing: false }));
  }

  function handleSeekPlayback(fraction: number) {
    const clamped = Math.min(1, Math.max(0, fraction));
    setPlayback((previous) => ({ ...previous, fraction: clamped, playing: false }));
  }

  /* ---------------------------- experiments -------------------------------- */
  async function handleSaveExperiment() {
    if (!project) {
      setSaveError("Select a project before saving an experiment.");
      return;
    }
    if (!onSaveProject) {
      setSaveError("This view cannot write to the project store.");
      return;
    }
    if (!result) {
      setSaveError("The simulation needs a valid result before it can be saved.");
      return;
    }
    setSaveError(null);
    setSaveMessage(null);
    try {
      const task = tasks.find((item) => item.id === taskId) ?? null;
      const subsystem =
        project.blueprint?.subsystems.find((item) => item.id === workbench.subsystemId) ?? null;
      const experiment = createExperiment({
        simulationId: workbench.simulationId,
        name: experimentName,
        hypothesis,
        notes,
        parameters: workbench.parameters,
        obstacles: workbench.obstacles ?? undefined,
        parameterSources: workbench.sources,
        projectId: project.id,
        projectTitle: project.title,
        subsystemId: workbench.subsystemId,
        subsystemName: subsystem?.name ?? null,
        taskId: task?.id ?? null,
        taskTitle: task?.title ?? null,
      });
      const updatedProject = saveExperimentToProject(project, experiment);
      const saved = await commitProjectChange(onSaveProject, updatedProject);
      if (!saved) {
        setSaveError("FORGE could not save the experiment. Your previous saved version is unchanged.");
        return;
      }
      setViewedExperimentId(experiment.id);
      setExperimentNotice(null);
      setExperimentError(null);
      setExperimentName("");
      setHypothesis("");
      setNotes("");
      setTaskId("");
      setSaveMessage(
        `Saved "${experiment.name}" with model version ${experiment.modelVersion}. Use Compare to check it against another run.`,
      );
    } catch (error) {
      setSaveError(errorMessage(error));
    }
  }

  function handleOpenExperiment(experiment: EngineeringExperiment) {
    setSaveError(null);
    setSaveMessage(null);
    setExperimentError(null);
    try {
      const reloaded = reloadExperiment(experiment);
      if (!getSimulationDefinition(experiment.simulationId)) {
        setExperimentNotice(null);
        setExperimentError(reloaded.note);
        return;
      }
      const subsystemId =
        experiment.subsystemId &&
        project?.blueprint?.subsystems.some((item) => item.id === experiment.subsystemId)
          ? experiment.subsystemId
          : null;
      setWorkbench({
        simulationId: experiment.simulationId,
        subsystemId,
        parameters: { ...experiment.configuration.parameters },
        sources: { ...reloaded.experiment.result.parameterSources },
        drafts: {},
        errors: {},
        loadedNotes: [`Loaded saved experiment "${experiment.name}" (${experiment.modelVersion}).`],
        missingInformation: [],
        obstacles: experiment.configuration.obstacles
          ? experiment.configuration.obstacles.map((obstacle) => ({ ...obstacle }))
          : experiment.simulationId === "rover-movement"
            ? null
            : null,
        result: reloaded.experiment.result,
        runError: null,
      });
      setPlayback((previous) => ({ ...previous, fraction: 1, playing: false }));
      setViewedExperimentId(experiment.id);
      setExperimentNotice(
        experiment.invalidatedByChangeId
          ? `${reloaded.note} ${experiment.invalidationReason ?? "This saved experiment is outdated after a design change."}`
          : reloaded.note,
      );
      setAiState(null);
      setAiError(null);
      setPendingPreview(null);
      setProposalError(null);
      setAppliedChange(null);
    } catch (error) {
      setExperimentError(errorMessage(error));
    }
  }

  async function handleDeleteExperiment(experimentId: string) {
    if (!project || !onSaveProject) return;
    setSaveError(null);
    setSaveMessage(null);
    const target = experiments.find((experiment) => experiment.id === experimentId);
    try {
      const updated = removeExperimentFromProject(project, experimentId);
      const saved = await commitProjectChange(onSaveProject, updated);
      if (!saved) {
        setSaveError("FORGE could not save the deletion. The experiment is still saved.");
        return;
      }
      setCompareIds((previous) => previous.filter((id) => id !== experimentId));
      if (viewedExperimentId === experimentId) {
        setViewedExperimentId(null);
        setExperimentNotice(null);
      }
      if (target) {
        setSaveMessage(`Removed experiment "${target.name}" from the project. Its record is no longer stored.`);
      }
    } catch (error) {
      setSaveError(errorMessage(error));
    }
  }

  function handleToggleCompare(experiment: EngineeringExperiment, checked: boolean) {
    setAiError(null);
    setCompareIds((previous) => {
      if (!checked) return previous.filter((id) => id !== experiment.id);
      const existing = previous
        .map((id) => experiments.find((item) => item.id === id))
        .filter((item): item is EngineeringExperiment => item != null);
      if (existing.length > 0 && existing[0].simulationId !== experiment.simulationId) return previous;
      if (previous.includes(experiment.id) || previous.length >= 6) return previous;
      return [...previous, experiment.id];
    });
  }

  /* --------------------------------- AI ------------------------------------ */
  async function handleExplainSimulation() {
    if (!result) return;
    const requestKey = aiKey;
    setAiLoading(true);
    setAiError(null);
    try {
      const context = buildSimulationAiContext({
        result,
        question: aiQuestion || null,
        projectTitle: project?.title ?? null,
        experienceLevel: project?.experienceLevel ?? "beginner",
        comparison,
      });
      const response = await postJson<{ analysis?: SimulationAnalysisResponse }>(
        "/api/ai/simulation-analysis",
        { context },
        { timeoutMs: 60_000 },
      );
      if (!response.analysis || response.analysis.source !== "ai-interpretation") {
        throw new Error("FORGE received an unexpected AI response. Please try again.");
      }
      setAiState({ key: requestKey, analysis: response.analysis });
    } catch (error) {
      setAiError(errorMessage(error));
    } finally {
      setAiLoading(false);
    }
  }

  function handleUseHypothesis(text: string) {
    setHypothesis(text);
    setSaveMessage(null);
  }

  function handleApplySuggestedChanges(changes: Array<{ parameter: string; value: number | string }>) {
    const nextParameters = { ...workbench.parameters };
    const nextSources = { ...workbench.sources };
    let applied = false;
    for (const change of changes) {
      const parameter = definition.parameters.find((item) => item.id === change.parameter);
      if (!parameter) continue;
      const parsed = parseSelectedValue(parameter, change.value);
      if (parsed == null) continue;
      nextParameters[parameter.id] = parsed;
      nextSources[parameter.id] = {
        source: "student",
        label: "AI-suggested follow-up",
        note: "Suggested by the AI explanation, then validated against the model range. Not a verified project change.",
      };
      applied = true;
    }
    if (!applied) {
      setAiError("The suggested values are not valid for this model. No parameters were changed.");
      return;
    }
    commitWorkbench(
      attemptRun({
        ...workbench,
        parameters: nextParameters,
        sources: nextSources,
        drafts: {},
        errors: {},
      }),
    );
  }

  /* ------------------------------- proposals ------------------------------- */
  function handleApplyRecommendation(recommendation: DesignChangeParameterRecommendation) {
    const parameter = definition.parameters.find((item) => item.id === recommendation.parameterId);
    if (!parameter) {
      setProposalError("That parameter is not part of this simulation model.");
      return;
    }
    const value = parseSuggestedValue(parameter, recommendation.suggestedValue);
    if (value == null) {
      setProposalError("The suggested value could not be validated for this parameter. Adjust it manually in the model.");
      return;
    }
    commitWorkbench(
      attemptRun({
        ...workbench,
        parameters: { ...workbench.parameters, [parameter.id]: value },
        sources: {
          ...workbench.sources,
          [parameter.id]: {
            source: "student",
            label: "Projected from a deterministic suggestion",
            note: "Suggestion came from the simulation result comparison. It changes only the model, not the project.",
          },
        },
        drafts: {},
        errors: {},
      }),
    );
  }

  function handlePreviewChange(proposal: DesignChangeProposal) {
    if (!project) return;
    setProposalError(null);
    setAppliedChange(null);
    const proposed = proposal.proposedChanges[0];
    if (!proposed) return;
    try {
      const preview = previewProjectChange(project, proposed, nowIso());
      setPendingPreview({ proposal, preview });
    } catch (error) {
      setProposalError(errorMessage(error));
    }
  }

  async function handleApproveChange() {
    if (!pendingPreview || !project) return;
    if (!onSaveProject) {
      setProposalError("This view cannot write project changes.");
      return;
    }
    setApproving(true);
    setProposalError(null);
    try {
      const applied = applyApprovedProjectChange(
        project,
        pendingPreview.preview.proposed,
        nowIso(),
      );
      let updatedProject = applied.project;
      let experimentLinked = false;
      if (
        viewedExperimentId &&
        (updatedProject.experiments ?? []).some((experiment) => experiment.id === viewedExperimentId)
      ) {
        updatedProject = linkExperimentToChange(updatedProject, viewedExperimentId, applied.change.id);
        experimentLinked = true;
      }
      const saved = await commitProjectChange(onSaveProject, updatedProject);
      if (!saved) {
        setProposalError("FORGE could not save the approved change. Nothing was applied.");
        return;
      }
      const nextSubsystemId =
        workbench.subsystemId &&
        updatedProject.blueprint?.subsystems.some((item) => item.id === workbench.subsystemId)
          ? workbench.subsystemId
          : null;
      setWorkbench(createWorkbenchState(workbench.simulationId, updatedProject, nextSubsystemId));
      setPlayback((previous) => ({ ...previous, fraction: 1, playing: false }));
      setExperimentNotice(
        "Simulation reloaded with the approved project values. Earlier experiments are kept and marked outdated when their inputs changed.",
      );
      setAppliedChange({
        title: applied.change.title,
        summary: applied.change.summary,
        compatibility: applied.change.compatibilitySummary,
        feasibility: applied.change.feasibilitySummary,
        affectedTasks: applied.report.affected.tasks.map((task) => task.title),
        experimentLinked,
      });
      setPendingPreview(null);
      setAiState(null);
      setAiError(null);
    } catch (error) {
      setProposalError(errorMessage(error));
    } finally {
      setApproving(false);
    }
  }

  /* -------------------------------- render --------------------------------- */
  const subsystems = project?.blueprint?.subsystems ?? [];
  const recommendedSimulationId = project
    ? (project.recommendedSimulationId ?? recommendSimulationId(project))
    : null;
  const placeholders = getSimulationPlaceholders(workbench.simulationId);
  const hasResult = result != null;
  const hasSavedRun = viewedExperimentId != null || saveMessage != null;

  return (
    <div className="space-y-4">
      <div className="overflow-hidden rounded-md border border-line bg-surface">
        <div className="bg-forge-panel p-3.5 sm:p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <FlaskConical className="h-4 w-4 text-accent" aria-hidden />
                <SectionLabel className="text-accent">Interactive Engineering Simulation Lab</SectionLabel>
                <span aria-hidden className="text-line-strong">/</span>
                <span className="font-mono text-[10px] text-ink-muted">Deterministic models</span>
              </div>
              <h2 className="mt-1.5 text-base font-semibold tracking-[-0.02em] text-ink sm:text-lg">
                Simulate, experiment, and improve before you build
              </h2>
              <p className="mt-0.5 text-xs leading-relaxed text-ink-muted">
                Configure a validated model and observe deterministic results. AI only explains them.
              </p>
            </div>
            <Badge tone="ok" dot>
              Deterministic engine
            </Badge>
          </div>
        </div>

        <div className="grid gap-3 border-t border-line bg-shell/40 p-3.5 sm:grid-cols-2 sm:p-4">
          {lockedProject ? (
            <div className="min-w-0">
              <p className="text-[11px] font-medium text-ink-muted">Project</p>
              <p className="mt-1.5 break-words text-[13px] font-medium leading-snug text-ink">
                {project?.title ?? "No project open"}
              </p>
            </div>
          ) : (
            <label className="block min-w-0 text-[11px] font-medium text-ink-muted">
              <span className="block">Project</span>
              <select
                aria-label="Project"
                value={projectId}
                title={project?.title}
                onChange={(event) => handleProjectChange(event.target.value)}
                className="mt-1.5 h-9 w-full rounded-md border border-line bg-surface-subtle px-2.5 pr-8 text-[13px] text-ink outline-none transition-colors hover:border-line-strong focus-visible:border-accent/60 focus-visible:ring-2 focus-visible:ring-accent/15"
              >
                <option value="">Standalone (illustrative values)</option>
                {projects.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.title}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label className="block min-w-0 text-[11px] font-medium text-ink-muted">
            <span className="block">Subsystem</span>
            <select
              aria-label="Project subsystem"
              value={workbench.subsystemId ?? ""}
              onChange={(event) => handleSubsystemChange(event.target.value)}
              disabled={!project || subsystems.length === 0}
              className="mt-1.5 h-9 w-full rounded-md border border-line bg-surface-subtle px-2.5 pr-8 text-[13px] text-ink outline-none transition-colors hover:border-line-strong focus-visible:border-accent/60 focus-visible:ring-2 focus-visible:ring-accent/15 disabled:opacity-60"
            >
              <option value="">All project components</option>
              {subsystems.map((subsystem) => (
                <option key={subsystem.id} value={subsystem.id}>
                  {subsystem.name}
                </option>
              ))}
            </select>
          </label>
          <p className="text-[11px] leading-relaxed text-ink-faint sm:col-span-2">
            {project
              ? project.blueprint
                ? "Subsystem only scopes linked values. Missing values stay marked as Assumed or Unknown."
                : "This project has no engineering blueprint yet, so simulation values are illustrative examples."
              : "No project selected. Explore with illustrative values, or select a project to save experiments and apply design changes."}
          </p>
        </div>
      </div>

      {/* Simulation model selector: compact model pill bar */}
      <div>
        <div className="flex items-center justify-between gap-2 pb-1.5">
          <SectionLabel>Simulation models ({listSimulationDefinitions().length})</SectionLabel>
          <span className="font-mono text-[10px] text-ink-muted">Select one model</span>
        </div>
        <div
          role="group"
          aria-label="Simulation models"
          className="flex flex-wrap gap-1.5 rounded-md border border-line bg-shell/40 p-1.5"
        >
          {listSimulationDefinitions().map((item) => {
            const active = item.id === workbench.simulationId;
            const recommended = item.id === recommendedSimulationId;
            return (
              <button
                key={item.id}
                type="button"
                aria-pressed={active}
                aria-label={item.name}
                title={item.summary}
                onClick={() => handleSimulationSelect(item.id)}
                className={cn(
                  "inline-flex min-h-9 items-center gap-2 rounded-[4px] border px-2.5 py-1.5 text-left transition-[background-color,border-color,box-shadow,color] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45",
                  active
                    ? "border-accent/70 border-l-2 border-l-accent bg-accent/10 text-ink shadow-[0_0_16px_-8px_rgba(232,121,50,0.65)]"
                    : "border-transparent text-ink-muted hover:border-line hover:bg-surface-raised/70 hover:text-ink",
                )}
              >
                <span className="text-xs font-medium">{item.name}</span>
                <span className="rounded-[3px] border border-line bg-surface-subtle px-1.5 py-px font-mono text-[10px] text-ink-muted">
                  {SIMULATION_CATEGORY_LABELS[item.category].split(" ")[0]}
                </span>
                {recommended ? (
                  <Badge tone={active ? "accent" : "ok"} className="text-[10px]">
                    Recommended for this project
                  </Badge>
                ) : null}
              </button>
            );
          })}
        </div>
        <p
          className="mt-1.5 truncate text-[11px] leading-relaxed text-ink-muted"
          title={definition.summary}
        >
          {definition.summary}
        </p>
      </div>

      {definition.id === "projectile" ? (
        <div className="flex items-start gap-2.5 rounded-md border border-info/30 bg-info-soft/50 px-3 py-2.5 text-xs leading-relaxed text-ink-muted">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-info" aria-hidden />
          <p>
            <span className="font-medium text-ink">Why this model?</span> This is a point-mass
            trajectory model with no lift, so it shows the ballistic baseline of a glider throw
            from launch speed, angle, and height. It does not predict glide ratio (L/D) or steady
            gliding flight. Compare launch angles first, then turn on quadratic drag to estimate
            air resistance.
          </p>
        </div>
      ) : null}

      <ol
        aria-label="Simulate stage steps"
        className="flex flex-wrap items-center gap-x-2 gap-y-1.5 rounded-md border border-line bg-surface px-3 py-2 text-[11px]"
      >
        {[
          {
            number: 1,
            label: "Configure & Run",
            hint: "Adjust inputs and check results",
            done: hasResult,
            current: !hasResult,
          },
          {
            number: 2,
            label: "Save Experiment",
            hint: "Name and save this run",
            done: hasResult && hasSavedRun,
            current: hasResult && !hasSavedRun,
          },
          {
            number: 3,
            label: "Complete Stage",
            hint: "Finish the phase tasks",
            done: false,
            current: false,
          },
        ].map((step, index) => (
          <li key={step.number} className="flex items-center gap-1.5">
            {index > 0 ? (
              <span aria-hidden className="pr-1 text-ink-faint">
                →
              </span>
            ) : null}
            <span
              className={cn(
                "flex h-5 w-5 shrink-0 items-center justify-center rounded-full border font-mono text-[10px] font-medium",
                step.done
                  ? "border-ok/40 bg-ok-soft text-ok"
                  : step.current
                    ? "border-accent/70 bg-accent/15 text-accent"
                    : "border-line-strong bg-surface-subtle text-ink-faint",
              )}
            >
              {step.done ? <Check className="h-3 w-3" aria-hidden /> : step.number}
            </span>
            <span className={cn("font-medium", step.current ? "text-ink" : "text-ink-muted")}>
              {step.number}. {step.label}
            </span>
            <span className="hidden text-ink-faint xl:inline">— {step.hint}</span>
          </li>
        ))}
      </ol>

      {/* Configure + observe */}
      <div className="grid gap-4 lg:grid-cols-[minmax(0,340px)_minmax(0,1fr)]">
        <SimulationParametersPanel
          definition={definition}
          parameters={workbench.parameters}
          sources={workbench.sources}
          drafts={workbench.drafts}
          errors={workbench.errors}
          onNumberChange={handleNumberChange}
          onNumberBlur={handleNumberBlur}
          onValueChange={handleValueChange}
          loadedNotes={workbench.loadedNotes}
          missingInformation={workbench.missingInformation}
          hasProject={project != null}
          onLoadProject={handleLoadProject}
          obstacles={workbench.obstacles}
          onObstaclesChange={handleObstaclesChange}
        />
        <SimulationResultsPanel
          definition={definition}
          result={result}
          runError={workbench.runError}
          playback={{
            totalSeconds,
            playbackSeconds: playback.fraction * totalSeconds,
            fraction: playback.fraction,
            playing: playback.playing,
            speed: playback.speed,
            onReplay: handleReplay,
            onPause: handlePausePlayback,
            onStep: handleStepPlayback,
            onResetPlayback: handleResetPlayback,
            onSpeedChange: (speed) =>
              setPlayback((previous) => ({ ...previous, speed: speed === 0.5 || speed === 2 ? speed : 1 })),
            onSeek: handleSeekPlayback,
          }}
          onRerun={handleRerun}
          onResetSimulation={handleResetSimulation}
        />
      </div>

      {/* Experiments & comparison */}
      <SimulationExperimentsPanel
        project={project}
        simulationId={workbench.simulationId}
        experiments={experiments}
        tasks={tasks}
        experimentName={experimentName}
        hypothesis={hypothesis}
        notes={notes}
        taskId={taskId}
        onNameChange={setExperimentName}
        onHypothesisChange={setHypothesis}
        onNotesChange={setNotes}
        onTaskChange={setTaskId}
        onSave={handleSaveExperiment}
        canSave={Boolean(project && onSaveProject && result)}
        saveError={saveError}
        saveMessage={saveMessage}
        compareIds={compareIds}
        onToggleCompare={handleToggleCompare}
        onClearCompare={() => setCompareIds([])}
        comparison={comparison}
        comparisonError={comparisonError}
        viewedExperimentId={viewedExperimentId}
        experimentNotice={experimentNotice}
        experimentError={experimentError}
        onOpenExperiment={handleOpenExperiment}
        onDeleteExperiment={handleDeleteExperiment}
      />

      {/* AI explanation */}
      <Card>
        <CardHeader className="border-b border-line pb-3 sm:pb-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <Bot className="h-4 w-4 text-accent" aria-hidden />
              <SectionLabel className="text-accent">AI interpretation layer</SectionLabel>
              <AiProvenanceBadge />
            </div>
            <CardTitle as="h3" className="mt-1 text-base text-ink">
              Explain these calculated results
            </CardTitle>
            <p className="mt-1 text-xs leading-relaxed text-ink-muted">
              Gemini receives the actual inputs, calculated outputs, model assumptions, limitations,
              and warnings. It explains and suggests follow-up experiments, but it never invents,
              changes, or replaces calculated values. AI text is visually separate from engine
              results.
            </p>
          </div>
        </CardHeader>
        <CardContent className="space-y-3 pt-4 sm:pt-4">
          <div className="space-y-1">
            <label htmlFor="simulation-ai-question" className="text-xs font-medium text-ink">
              Ask about this simulation (optional)
            </label>
            <textarea
              id="simulation-ai-question"
              value={aiQuestion}
              onChange={(event) => setAiQuestion(event.target.value)}
              rows={2}
              maxLength={500}
              placeholder={placeholders.aiQuestion}
              className="w-full rounded-md border border-line bg-surface-subtle px-2.5 py-2 text-sm text-ink outline-none focus-visible:border-accent/60 focus-visible:ring-2 focus-visible:ring-accent/15"
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button onClick={() => void handleExplainSimulation()} loading={aiLoading} disabled={!result}>
              {aiLoading ? "Explaining results…" : "Explain results with AI"}
            </Button>
            <span className="text-[11px] text-ink-muted">
              Uses the current run{comparison ? " and the selected experiment comparison" : ""}.
              Deterministic calculations never call Gemini.
            </span>
          </div>
          {aiError ? (
            <Alert tone="danger" role="alert" title="AI explanation unavailable">
              {aiError}
            </Alert>
          ) : null}
          {displayedAiAnalysis ? (
            <div className="space-y-4 rounded-md border border-accent/25 bg-accent/5 p-3.5">
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone="accent" dot>AI interpretation</Badge>
                <span className="text-[11px] text-ink-muted">
                  Based on the calculated result for model version {result?.modelVersion}. Calculated
                  numbers above are unchanged.
                </span>
              </div>
              <div>
                <p className="text-sm font-medium text-ink">{displayedAiAnalysis.summary}</p>
                <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-ink-muted">
                  {displayedAiAnalysis.explanation}
                </p>
              </div>
              {displayedAiAnalysis.parameterInsights.length > 0 ? (
                <section>
                  <h4 className="text-xs font-semibold text-ink">Parameter insights</h4>
                  <ul className="mt-1.5 space-y-2">
                    {displayedAiAnalysis.parameterInsights.map((insight) => (
                      <li key={insight.parameter} className="rounded border border-line bg-surface-subtle px-3 py-2">
                        <p className="text-xs font-medium text-ink">{insight.parameter}</p>
                        <p className="mt-0.5 text-xs leading-relaxed text-ink-muted">{insight.explanation}</p>
                      </li>
                    ))}
                  </ul>
                </section>
              ) : null}
              {displayedAiAnalysis.hypothesisSuggestion ? (
                <div className="flex flex-wrap items-start justify-between gap-2 rounded border border-line bg-surface-subtle px-3 py-2.5">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-ink">Suggested hypothesis</p>
                    <p className="mt-0.5 text-xs leading-relaxed text-ink-muted">
                      {displayedAiAnalysis.hypothesisSuggestion}
                    </p>
                  </div>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => handleUseHypothesis(displayedAiAnalysis.hypothesisSuggestion ?? "")}
                  >
                    Use as hypothesis
                  </Button>
                </div>
              ) : null}
              {displayedAiAnalysis.followUpExperiments.length > 0 ? (
                <section>
                  <h4 className="text-xs font-semibold text-ink">Suggested follow-up experiments</h4>
                  <ul className="mt-1.5 space-y-2">
                    {displayedAiAnalysis.followUpExperiments.map((followUp) => (
                      <li key={`${followUp.title}-${followUp.reason}`} className="rounded border border-line bg-surface-subtle px-3 py-2.5">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-xs font-medium text-ink">{followUp.title}</p>
                            <p className="mt-0.5 text-xs leading-relaxed text-ink-muted">{followUp.reason}</p>
                          </div>
                          {followUp.suggestedChanges.length > 0 ? (
                            <Button
                              variant="secondary"
                              size="sm"
                              onClick={() => handleApplySuggestedChanges(followUp.suggestedChanges)}
                            >
                              Apply suggested values
                            </Button>
                          ) : null}
                        </div>
                        {followUp.suggestedChanges.length > 0 ? (
                          <ul className="mt-1.5 flex flex-wrap gap-1.5">
                            {followUp.suggestedChanges.map((change) => {
                              const parameter = definition.parameters.find(
                                (item) => item.id === change.parameter,
                              );
                              return (
                                <li
                                  key={`${followUp.title}-${change.parameter}`}
                                  className="rounded border border-line bg-canvas px-2 py-1 font-mono text-[11px] text-ink-muted"
                                >
                                  {parameter?.label ?? change.parameter} → {String(change.value)}{" "}
                                  {change.unit}
                                </li>
                              );
                            })}
                          </ul>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                </section>
              ) : null}
              {displayedAiAnalysis.designConsiderations.length > 0 ? (
                <section>
                  <h4 className="flex items-center gap-1.5 text-xs font-semibold text-ink">
                    <Lightbulb className="h-3.5 w-3.5 text-accent" aria-hidden />
                    Design considerations
                  </h4>
                  <ul className="mt-1.5 space-y-2">
                    {displayedAiAnalysis.designConsiderations.map((item) => (
                      <li key={item.title} className="rounded border border-line bg-surface-subtle px-3 py-2.5">
                        <p className="text-xs font-medium text-ink">{item.title}</p>
                        <p className="mt-0.5 text-xs leading-relaxed text-ink-muted">{item.explanation}</p>
                        {item.tradeoffs.length > 0 ? (
                          <ul className="mt-1.5 list-disc space-y-0.5 pl-4 text-[11px] leading-relaxed text-ink-muted">
                            {item.tradeoffs.map((tradeoff) => (
                              <li key={tradeoff}>{tradeoff}</li>
                            ))}
                          </ul>
                        ) : null}
                        {item.subsystems.length > 0 ? (
                          <p className="mt-1.5 flex flex-wrap gap-1">
                            {item.subsystems.map((subsystem) => (
                              <Badge key={subsystem} tone="neutral">{subsystem}</Badge>
                            ))}
                          </p>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                </section>
              ) : null}
              {displayedAiAnalysis.safetyNotes.length > 0 ? (
                <Alert tone="info" title="AI notes and cautions">
                  <ul className="space-y-1">
                    {displayedAiAnalysis.safetyNotes.map((note) => (
                      <li key={note}>• {note}</li>
                    ))}
                  </ul>
                </Alert>
              ) : null}
            </div>
          ) : null}
        </CardContent>
      </Card>

      {/* Design change proposals */}
      <Card>
        <CardHeader className="border-b border-line pb-3 sm:pb-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <SectionLabel>From simulation to design</SectionLabel>
              <EngineProvenanceBadge />
            </div>
            <CardTitle as="h3" className="mt-1 text-base">
              Design change proposals
            </CardTitle>
            <p className="mt-1 text-xs leading-relaxed text-ink-muted">
              Deterministic proposals compare this calculated result with the project&apos;s
              components and catalog specifications. Nothing changes in the project until you
              preview the change-impact report and approve it.
            </p>
          </div>
        </CardHeader>
        <CardContent className="space-y-4 pt-4 sm:pt-4">
          {appliedChange ? (
            <Alert tone="ok" role="status" title="Change approved and applied">
              <p className="font-medium text-ink">{appliedChange.title}</p>
              <p className="mt-1">{appliedChange.summary}</p>
              <ul className="mt-2 space-y-1">
                {appliedChange.compatibility ? <li>• Compatibility: {appliedChange.compatibility}</li> : null}
                {appliedChange.feasibility ? <li>• Feasibility: {appliedChange.feasibility}</li> : null}
                {appliedChange.affectedTasks.length > 0 ? (
                  <li>
                    • Blueprint tasks revised: {appliedChange.affectedTasks.slice(0, 4).join(", ")}
                    {appliedChange.affectedTasks.length > 4 ? ` (+${appliedChange.affectedTasks.length - 4} more)` : ""}
                  </li>
                ) : (
                  <li>• Blueprint checked: no task titles needed revision; compatibility and feasibility were recalculated.</li>
                )}
                <li>
                  • The simulation experiment is preserved as supporting design evidence
                  {appliedChange.experimentLinked ? " and linked to this approved change." : " when it was saved before approval."}
                </li>
              </ul>
            </Alert>
          ) : null}

          {proposalError ? (
            <Alert tone="danger" role="alert" title="Design change could not be prepared">
              {proposalError}
            </Alert>
          ) : null}

          {!project ? (
            <p className="text-xs text-ink-muted">
              Select a project to evaluate design changes against its real components.
            </p>
          ) : !project.blueprint ? (
            <p className="text-xs text-ink-muted">
              This project has no engineering blueprint yet. Generate the blueprint in the project
              workspace before applying design changes.
            </p>
          ) : proposals.length === 0 ? (
            <p className="text-xs leading-relaxed text-ink-muted">
              No deterministic design change is proposed for this result. Try changing a parameter,
              run another experiment, or ask the AI layer for a follow-up experiment idea.{" "}
              {result ? "" : "Run a valid simulation first."}
            </p>
          ) : (
            <ul className="space-y-3">
              {proposals.map((proposal) => (
                <li key={proposal.id} className="rounded-md border border-line bg-surface-subtle p-3.5">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-ink">{proposal.title}</p>
                      <p className="mt-1 text-xs leading-relaxed text-ink-muted">{proposal.summary}</p>
                    </div>
                    <Badge tone={proposal.proposedChanges.length > 0 ? "accent" : "neutral"}>
                      {proposal.proposedChanges.length > 0 ? "Needs approval" : "Model suggestion"}
                    </Badge>
                  </div>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {proposal.affectedSubsystems.map((subsystem) => (
                      <Badge key={subsystem} tone="neutral">{subsystem}</Badge>
                    ))}
                  </div>

                  <div className="mt-3 grid gap-3 lg:grid-cols-2">
                    <section>
                      <h4 className="text-xs font-semibold text-ink">
                        Why this is suggested
                      </h4>
                      <ul className="mt-1 list-disc space-y-1 pl-4 text-[11px] leading-relaxed text-ink-muted">
                        {proposal.reasoning.map((reason) => (
                          <li key={reason}>{reason}</li>
                        ))}
                      </ul>
                    </section>
                    <section>
                      <h4 className="text-xs font-semibold text-ink">
                        Evidence from this run
                      </h4>
                      <dl className="mt-1 grid gap-1">
                        {proposal.evidence.map((item, index) => (
                          <div key={`${item.label}-${index}`} className="flex flex-wrap gap-x-2 text-[11px] leading-relaxed">
                            <dt className="font-medium text-ink">{item.label}:</dt>
                            <dd className="text-ink-muted">{item.value}</dd>
                          </div>
                        ))}
                      </dl>
                    </section>
                  </div>

                  <section className="mt-3">
                    <h4 className="text-xs font-semibold text-ink">
                      Trade-offs
                    </h4>
                    <ul className="mt-1 list-disc space-y-1 pl-4 text-[11px] leading-relaxed text-ink-muted">
                      {proposal.tradeoffs.map((tradeoff) => (
                        <li key={tradeoff}>{tradeoff}</li>
                      ))}
                    </ul>
                  </section>

                  {proposal.parameterRecommendations.length > 0 ? (
                    <section className="mt-3 space-y-1.5">
                      <h4 className="text-xs font-semibold text-ink">
                        Model parameter suggestions (not project changes)
                      </h4>
                      {proposal.parameterRecommendations.map((recommendation) => (
                        <div
                          key={recommendation.parameterId}
                          className="rounded border border-line bg-canvas px-3 py-2"
                        >
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <p className="text-xs font-medium text-ink">
                              {recommendation.label}:{" "}
                              <span className="font-mono text-ink-muted">{recommendation.currentValue}</span>
                              {" → "}
                              <span className="font-mono text-accent">{recommendation.suggestedValue}</span>
                            </p>
                            <Button
                              variant="secondary"
                              size="sm"
                              onClick={() => handleApplyRecommendation(recommendation)}
                              aria-label={`Apply suggested ${recommendation.label} to the model`}
                            >
                              Try in model
                            </Button>
                          </div>
                          <p className="mt-1 text-[11px] leading-relaxed text-ink-muted">{recommendation.reason}</p>
                        </div>
                      ))}
                    </section>
                  ) : null}

                  {proposal.proposedChanges.length > 0 ? (
                    <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-line pt-3">
                      <Button onClick={() => handlePreviewChange(proposal)}>
                        <GitCompareArrows className="h-4 w-4" aria-hidden />
                        Preview change impact
                      </Button>
                      <span className="text-[11px] text-ink-muted">
                        Opens an approval report first. Nothing is applied until you approve.
                      </span>
                    </div>
                  ) : null}
                </li>
              ))}
            </ul>
          )}

          {pendingPreview ? (
            <div className="space-y-2">
              <p className="text-xs font-medium text-ink">
                Previewing: {pendingPreview.proposal.title}
              </p>
              <ChangeImpactPanel
                preview={pendingPreview.preview}
                busy={approving}
                onApprove={handleApproveChange}
                onCancel={() => setPendingPreview(null)}
              />
            </div>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}
