"use client";

import { useState } from "react";
import type { ComponentType } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CircleHelp,
  Cog,
  Cpu,
  Leaf,
  LoaderCircle,
  Rocket,
  Sparkles,
} from "lucide-react";
import {
  ENGINEERING_DISCIPLINES,
  EXPERIENCE_LEVELS,
  type EngineeringAnalysis,
  type EngineeringBlueprint,
  type EngineeringDiscipline,
  type ExperienceLevel,
  type ProjectMode,
} from "@/types/engineering";
import type {
  ClarificationAnswer,
  ClarifyingQuestionsResult,
  IdeaInterpretation,
} from "@/types/ai";
import type {
  EngineeringProject,
  ProjectConstraints,
  ProjectIdeaRequest,
} from "@/types/project";
import { DISCIPLINE_INFO, EXPERIENCE_LEVEL_INFO } from "@/lib/engineering/disciplines";
import { getSuggestedIdea } from "@/lib/projects/suggested-ideas";
import { computeTotalHours } from "@/lib/engineering/calculations/time";
import {
  createProjectFromInterpretation,
} from "@/lib/projects/workflow";
import {
  getProjectRepository,
  ProjectStorageError,
} from "@/lib/storage/project-repository";
import { postJson } from "@/lib/utils/client-api";
import { applyGeneratedProjectPackage } from "@/lib/projects/package";
import { cn, formatHours, formatUsd, parseListInput } from "@/lib/utils/format";
import { createId } from "@/lib/utils/id";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, SectionLabel } from "@/components/ui/card";
import { Field, Input, Textarea } from "@/components/ui/form";
import { InterpretationReview } from "@/components/engineering/interpretation-review";

type StepId = "idea" | "constraints" | "equipment" | "clarify" | "review";

const STEPS: { id: StepId; label: string }[] = [
  { id: "idea", label: "Idea" },
  { id: "constraints", label: "Constraints" },
  { id: "equipment", label: "Equipment" },
  { id: "clarify", label: "Clarify" },
  { id: "review", label: "Review" },
];

const PROJECT_MODES: ProjectMode[] = ["individual", "team"];

const PROJECT_MODE_INFO: Record<ProjectMode, { label: string; description: string }> = {
  individual: {
    label: "Individual project",
    description: "You plan, build, and document it yourself.",
  },
  team: {
    label: "Team project",
    description: "Two or more students share tasks and skills.",
  },
};

const DISCIPLINE_ICONS: Record<EngineeringDiscipline, ComponentType<{ className?: string }>> = {
  "robotics-electronics": Cpu,
  aerospace: Rocket,
  mechanical: Cog,
  environmental: Leaf,
};

function initialDiscipline(value: string | null): EngineeringDiscipline | null {
  return value && (ENGINEERING_DISCIPLINES as ReadonlyArray<string>).includes(value)
    ? (value as EngineeringDiscipline)
    : null;
}

function initialProjectMode(value: string | null): ProjectMode {
  return value === "team" ? "team" : "individual";
}

function initialExperienceLevel(value: string | null): ExperienceLevel {
  return value && (EXPERIENCE_LEVELS as ReadonlyArray<string>).includes(value)
    ? (value as ExperienceLevel)
    : "beginner";
}

function initialBudget(value: string | null): string {
  if (!value) return "";
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? String(parsed) : "";
}

function initialHoursPerWeek(value: string | null): string {
  if (!value) return "";
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 && parsed <= 168 ? String(parsed) : "";
}

function initialWeeks(value: string | null): string {
  if (!value) return "";
  const parsed = Number(value);
  return Number.isFinite(parsed) && Number.isInteger(parsed) && parsed > 0 && parsed <= 520
    ? String(parsed)
    : "";
}

interface ValidationResult {
  request: ProjectIdeaRequest | null;
  errors: Record<string, string>;
}

export function NewProjectWizard() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const fromPreset = getSuggestedIdea(searchParams.get("preset") ?? "") != null;
  const [step, setStep] = useState<StepId>("idea");
  const [projectName, setProjectName] = useState(() => searchParams.get("name") ?? "");
  const [idea, setIdea] = useState(() => searchParams.get("idea") ?? "");
  const [discipline, setDiscipline] = useState<EngineeringDiscipline | null>(() =>
    initialDiscipline(searchParams.get("discipline")),
  );
  const [desiredOutcome, setDesiredOutcome] = useState(() => searchParams.get("outcome") ?? "");
  const [projectMode, setProjectMode] = useState<ProjectMode>(() =>
    initialProjectMode(searchParams.get("mode")),
  );
  const [experienceLevel, setExperienceLevel] = useState<ExperienceLevel>(() =>
    initialExperienceLevel(searchParams.get("experience")),
  );
  const [budgetInput, setBudgetInput] = useState(() => initialBudget(searchParams.get("budget")));
  const [hoursPerWeekInput, setHoursPerWeekInput] = useState(() =>
    initialHoursPerWeek(searchParams.get("hours")),
  );
  const [weeksInput, setWeeksInput] = useState(() => initialWeeks(searchParams.get("weeks")));
  const [toolsInput, setToolsInput] = useState(() => searchParams.get("tools") ?? "");
  const [materialsInput, setMaterialsInput] = useState(() => searchParams.get("materials") ?? "");
  const [softwareInput, setSoftwareInput] = useState(() => searchParams.get("software") ?? "");
  const [skillsInput, setSkillsInput] = useState(() => searchParams.get("skills") ?? "");

  const [errors, setErrors] = useState<Record<string, string>>({});
  const [apiError, setApiError] = useState<string | null>(null);
  const [storageWarning, setStorageWarning] = useState<string | null>(null);
  const [draftSaved, setDraftSaved] = useState(false);
  const [pending, setPending] = useState<"interpret" | "blueprint" | null>(null);
  const [blueprintPhase, setBlueprintPhase] = useState<"analysis" | "blueprint" | null>(null);

  // Clarifying questions state
  const [clarification, setClarification] = useState<ClarifyingQuestionsResult | null>(null);
  const [clarifyAnswers, setClarifyAnswers] = useState<Record<string, string>>({});
  const [clarifyLoading, setClarifyLoading] = useState(false);
  const [clarifyError, setClarifyError] = useState<string | null>(null);

  const [interpretation, setInterpretation] = useState<IdeaInterpretation | null>(null);
  const [project, setProject] = useState<EngineeringProject | null>(null);
  const [editedTitle, setEditedTitle] = useState("");
  const [editedObjective, setEditedObjective] = useState("");
  const [supervisionAcknowledged, setSupervisionAcknowledged] = useState(false);

  const wizardSteps = fromPreset ? STEPS.filter((item) => item.id !== "clarify") : STEPS;
  const currentIndex = Math.max(
    0,
    wizardSteps.findIndex((item) => item.id === step),
  );

  function clearError(key: string) {
    setErrors((previous) => {
      if (!(key in previous)) return previous;
      const next = { ...previous };
      delete next[key];
      return next;
    });
  }

  /* ---------------------------------------------------------------------- */
  /* Validation                                                             */
  /* ---------------------------------------------------------------------- */

  function parseBudget(): { value: number | null; error: string | null } {
    const trimmed = budgetInput.trim();
    if (!trimmed) return { value: null, error: null };
    const value = Number(trimmed);
    if (!Number.isFinite(value) || value < 0) {
      return { value: null, error: "Enter a budget of 0 or more, or leave it blank." };
    }
    if (value > 10_000_000) return { value: null, error: "Budget is too large." };
    return { value: Math.round(value * 100) / 100, error: null };
  }

  function parseTime(): { hoursPerWeek: number | null; weeks: number | null; error: string | null } {
    const hoursText = hoursPerWeekInput.trim();
    const weeksText = weeksInput.trim();
    if (!hoursText && !weeksText) return { hoursPerWeek: null, weeks: null, error: null };
    if (!hoursText || !weeksText) {
      return {
        hoursPerWeek: null,
        weeks: null,
        error: "Add both hours per week and number of weeks, or leave both blank.",
      };
    }
    const hoursPerWeek = Number(hoursText);
    const weeks = Number(weeksText);
    if (!Number.isFinite(hoursPerWeek) || hoursPerWeek <= 0 || hoursPerWeek > 168) {
      return { hoursPerWeek: null, weeks: null, error: "Enter 1 to 168 hours per week." };
    }
    if (!Number.isFinite(weeks) || !Number.isInteger(weeks) || weeks <= 0 || weeks > 520) {
      return { hoursPerWeek: null, weeks: null, error: "Enter a whole number of weeks between 1 and 520." };
    }
    return { hoursPerWeek, weeks, error: null };
  }

  function parseResourceList(input: string, label: string): { items: string[]; error: string | null } {
    const items = parseListInput(input);
    if (items.length > 40) return { items, error: `List at most 40 ${label}.` };
    if (items.some((item) => item.length > 80)) {
      return { items, error: `Keep each ${label} name under 80 characters.` };
    }
    return { items, error: null };
  }

  function parseResources(): {
    tools: string[];
    materials: string[];
    software: string[];
    skills: string[];
    errors: Record<string, string>;
  } {
    const next: Record<string, string> = {};
    const tools = parseResourceList(toolsInput, "tools");
    const materials = parseResourceList(materialsInput, "materials");
    const software = parseResourceList(softwareInput, "software items");
    const skills = parseResourceList(skillsInput, "skills");
    if (tools.error) next.tools = tools.error;
    if (materials.error) next.materials = materials.error;
    if (software.error) next.software = software.error;
    if (skills.error) next.skills = skills.error;
    return {
      tools: tools.items,
      materials: materials.items,
      software: software.items,
      skills: skills.items,
      errors: next,
    };
  }

  function validateIdeaStep(): boolean {
    const next: Record<string, string> = {};
    if (idea.trim().length < 15) next.idea = "Describe your idea in at least 15 characters.";
    if (!discipline) next.discipline = "Choose the engineering discipline that fits best.";
    if (projectName.trim().length > 0 && projectName.trim().length < 3) {
      next.projectName = "Use at least 3 characters, or leave the project name blank.";
    }
    setErrors(next);
    return Object.keys(next).length === 0;
  }

  function validateConstraintsStep(): boolean {
    const next: Record<string, string> = {};
    const budget = parseBudget();
    if (budget.error) next.budget = budget.error;
    const time = parseTime();
    if (time.error) next.time = time.error;
    setErrors(next);
    return Object.keys(next).length === 0;
  }

  function validateResourcesStep(): boolean {
    const { errors: resourceErrors } = parseResources();
    setErrors(resourceErrors);
    return Object.keys(resourceErrors).length === 0;
  }

  function buildRequestFromState(): ValidationResult {
    const next: Record<string, string> = {};
    if (idea.trim().length < 15) next.idea = "Describe your idea in at least 15 characters.";
    if (!discipline) next.discipline = "Choose the engineering discipline that fits best.";
    if (projectName.trim().length > 0 && projectName.trim().length < 3) {
      next.projectName = "Use at least 3 characters, or leave the project name blank.";
    }
    const budget = parseBudget();
    if (budget.error) next.budget = budget.error;
    const time = parseTime();
    if (time.error) next.time = time.error;
    const resources = parseResources();
    Object.assign(next, resources.errors);

    if (Object.keys(next).length > 0 || !discipline) {
      return { request: null, errors: next };
    }

    return {
      errors: {},
      request: {
        idea: idea.trim(),
        projectName: projectName.trim(),
        projectMode,
        discipline,
        experienceLevel,
        budget: budget.value,
        availableTools: resources.tools,
        availableMaterials: resources.materials,
        availableSoftware: resources.software,
        possessedSkills: resources.skills,
        availableTime: {
          hoursPerWeek: time.hoursPerWeek,
          weeks: time.weeks,
          totalHours: computeTotalHours(time.hoursPerWeek, time.weeks),
        },
        desiredOutcome: desiredOutcome.trim(),
        clarifications: [],
      },
    };
  }

  function collectClarificationAnswers(): ClarificationAnswer[] {
    if (!clarification) return [];
    return clarification.questions
      .map((question) => ({
        questionId: question.id,
        question: question.question,
        answer: (clarifyAnswers[question.id] ?? "").trim(),
      }))
      .filter((item) => item.answer.length > 0);
  }

  function validateClarifyStep(): boolean {
    if (!clarification) return true;
    const next: Record<string, string> = {};
    for (const question of clarification.questions) {
      if (question.required && !(clarifyAnswers[question.id] ?? "").trim()) {
        next[`clarify-${question.id}`] =
          'Answer this essential question, or write "Not sure yet" if you do not know.';
      }
    }
    setErrors(next);
    return Object.keys(next).length === 0;
  }

  /* ---------------------------------------------------------------------- */
  /* Navigation                                                             */
  /* ---------------------------------------------------------------------- */

  function handleContinue() {
    setApiError(null);
    if (step === "idea") {
      if (validateIdeaStep()) {
        setStep("constraints");
        setErrors({});
      }
    } else if (step === "constraints") {
      if (validateConstraintsStep()) {
        setStep("equipment");
        setErrors({});
      }
    } else if (step === "equipment") {
      if (validateResourcesStep()) {
        const { request, errors: validationErrors } = buildRequestFromState();
        if (!request) {
          setErrors(validationErrors);
          return;
        }
        setErrors({});
        setClarification(null);
        setClarifyError(null);
        if (fromPreset) {
          // A starter idea already supplies the details clarifications would ask for.
          setStep("review");
          return;
        }
        setStep("clarify");
        void requestClarifications(request);
      }
    } else if (step === "clarify") {
      if (validateClarifyStep()) {
        setErrors({});
        setStep("review");
      }
    }
  }

  function handleBack() {
    setErrors({});
    setApiError(null);
    if (step === "constraints") setStep("idea");
    else if (step === "equipment") setStep("constraints");
    else if (step === "clarify") setStep("equipment");
    else if (step === "review" && !interpretation) setStep(fromPreset ? "equipment" : "clarify");
  }

  function handleStepClick(target: StepId) {
    if (pending || clarifyLoading) return;
    const targetIndex = wizardSteps.findIndex((item) => item.id === target);
    if (targetIndex < 0 || targetIndex >= currentIndex) return;
    setErrors({});
    setApiError(null);
    if (interpretation) {
      // Going back to edit details invalidates the review.
      setInterpretation(null);
      setSupervisionAcknowledged(false);
      setDraftSaved(false);
    }
    setStep(target);
  }

  function handleEditDetails() {
    if (pending) return;
    setErrors({});
    setApiError(null);
    setInterpretation(null);
    setSupervisionAcknowledged(false);
    setDraftSaved(false);
    setClarification(null);
    setClarifyAnswers({});
    setClarifyError(null);
    setStep("idea");
  }

  function handleStartOver() {
    if (pending) return;
    setStep("idea");
    setProjectName("");
    setIdea("");
    setDiscipline(null);
    setDesiredOutcome("");
    setProjectMode("individual");
    setExperienceLevel("beginner");
    setBudgetInput("");
    setHoursPerWeekInput("");
    setWeeksInput("");
    setToolsInput("");
    setMaterialsInput("");
    setSoftwareInput("");
    setSkillsInput("");
    setErrors({});
    setApiError(null);
    setStorageWarning(null);
    setDraftSaved(false);
    setClarification(null);
    setClarifyAnswers({});
    setClarifyError(null);
    setInterpretation(null);
    setProject(null);
    setEditedTitle("");
    setEditedObjective("");
    setSupervisionAcknowledged(false);
  }

  /* ---------------------------------------------------------------------- */
  /* AI operations                                                          */
  /* ---------------------------------------------------------------------- */

  async function requestClarifications(request: ProjectIdeaRequest) {
    setClarifyLoading(true);
    setClarifyError(null);
    try {
      const data = await postJson<{ clarification: ClarifyingQuestionsResult }>(
        "/api/ai/clarify-idea",
        request,
      );
      setClarification(data.clarification);
      setClarifyAnswers((previous) => {
        const next: Record<string, string> = {};
        for (const question of data.clarification.questions) {
          next[question.id] = previous[question.id] ?? "";
        }
        return next;
      });
    } catch (caught) {
      setClarification(null);
      setClarifyError(
        caught instanceof Error && caught.message
          ? caught.message
          : "FORGE could not check your idea for missing details. You can retry or continue without clarifications.",
      );
    } finally {
      setClarifyLoading(false);
    }
  }

  function retryClarifications() {
    const { request, errors: validationErrors } = buildRequestFromState();
    if (!request) {
      setErrors(validationErrors);
      return;
    }
    setErrors({});
    void requestClarifications(request);
  }

  function skipClarifications() {
    setClarification(null);
    setClarifyError(null);
    setErrors({});
    setStep("review");
  }

  async function handleInterpret() {
    setApiError(null);
    const { request: baseRequest, errors: validationErrors } = buildRequestFromState();
    if (!baseRequest) {
      setErrors(validationErrors);
      if (validationErrors.idea || validationErrors.discipline || validationErrors.projectName) {
        setStep("idea");
      } else if (validationErrors.budget || validationErrors.time) setStep("constraints");
      else if (
        validationErrors.tools ||
        validationErrors.materials ||
        validationErrors.software ||
        validationErrors.skills
      ) {
        setStep("equipment");
      }
      return;
    }
    const clarifications = collectClarificationAnswers();
    const request: ProjectIdeaRequest = { ...baseRequest, clarifications };
    if (!validateClarifyStep()) {
      setStep("clarify");
      return;
    }

    setPending("interpret");
    try {
      const data = await postJson<{ interpretation: IdeaInterpretation }>(
        "/api/ai/interpret-idea",
        request,
      );
      const created = createProjectFromInterpretation({
        id: project?.id ?? createId("proj"),
        request,
        interpretation: data.interpretation,
      });
      const candidate: EngineeringProject = project
        ? { ...created, createdAt: project.createdAt }
        : created;

      setInterpretation(data.interpretation);
      setEditedTitle(
        request.projectName && request.projectName.trim().length > 0
          ? request.projectName.trim()
          : data.interpretation.title,
      );
      setEditedObjective(data.interpretation.primaryObjective);
      setSupervisionAcknowledged(false);
      setProject(candidate);

      try {
        await getProjectRepository().save(candidate);
        setStorageWarning(null);
        setDraftSaved(true);
      } catch (caught) {
        setDraftSaved(false);
        setStorageWarning(
          caught instanceof ProjectStorageError
            ? caught.message
            : "FORGE could not save the draft. You can still generate the blueprint, but it may not persist.",
        );
      }
    } catch (caught) {
      setApiError(
        caught instanceof Error && caught.message
          ? caught.message
          : "FORGE could not interpret the idea. Please try again.",
      );
    } finally {
      setPending(null);
    }
  }

  async function handleGenerateBlueprint() {
    if (!interpretation || !project) return;

    const nextErrors: Record<string, string> = {};
    const title = editedTitle.trim();
    const objective = editedObjective.trim();
    if (title.length < 3) nextErrors.title = "Give the project a title of at least 3 characters.";
    if (objective.length < 10) {
      nextErrors.objective = "Describe the objective in at least 10 characters.";
    }
    if (
      interpretation.safetyAssessment.status === "supervision-advised" &&
      !supervisionAcknowledged
    ) {
      nextErrors.supervision = "Confirm that you will work with qualified supervision.";
    }
    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    const reviewed: IdeaInterpretation = { ...interpretation, title, primaryObjective: objective };
    const clarifications = project.clarifications ?? [];
    const constraints: ProjectConstraints = {
      discipline: project.discipline,
      experienceLevel: project.experienceLevel,
      budget: project.budget,
      availableTools: project.availableTools,
      availableMaterials: project.availableMaterials,
      availableTime: project.availableTime,
      desiredOutcome: project.desiredOutcome,
      projectName: title,
      projectMode: project.projectMode ?? "individual",
      availableSoftware: project.availableSoftware ?? [],
      possessedSkills: project.possessedSkills ?? [],
      clarifications,
    };

    setErrors({});
    setApiError(null);
    setPending("blueprint");
    setBlueprintPhase("analysis");

    try {
      const analyzed = await postJson<{ analysis: EngineeringAnalysis }>("/api/ai/analyze-idea", {
        interpretation: reviewed,
        constraints,
        clarifications,
      });
      if (!analyzed?.analysis || typeof analyzed.analysis !== "object") {
        throw new Error("FORGE received an incomplete engineering analysis. Your original brief is preserved; please try again.");
      }
      setBlueprintPhase("blueprint");
      const data = await postJson<{ blueprint: EngineeringBlueprint }>(
        "/api/ai/generate-blueprint",
        {
          interpretation: reviewed,
          constraints,
          analysis: analyzed.analysis,
          clarifications,
        },
      );
      const withBlueprint = applyGeneratedProjectPackage(project, data.blueprint, {
        interpretation: reviewed,
        analysis: analyzed.analysis,
      });
      setProject(withBlueprint);

      try {
        await getProjectRepository().save(withBlueprint);
        router.push(`/projects/${withBlueprint.id}`);
      } catch (caught) {
        setApiError(
          caught instanceof ProjectStorageError
            ? caught.message
            : "The blueprint was generated, but FORGE could not save it. Check your connection or browser storage and try again.",
        );
      }
    } catch (caught) {
      setApiError(
        caught instanceof Error && caught.message
          ? caught.message
          : "FORGE could not generate the blueprint. Please try again.",
      );
    } finally {
      // Always clear the loading state: the student must never be left on a spinner.
      setPending(null);
      setBlueprintPhase(null);
    }
  }

  /* ---------------------------------------------------------------------- */
  /* Render                                                                 */
  /* ---------------------------------------------------------------------- */

  const baseRequestResult = buildRequestFromState();
  const reviewRequest = baseRequestResult.request;
  const reviewClarifications = collectClarificationAnswers();
  const previewTime = parseTime();
  const previewBudget = parseBudget();
  const busy = pending !== null;
  const restricted = interpretation?.safetyAssessment.status === "restricted";
  const supervisionAdvised = interpretation?.safetyAssessment.status === "supervision-advised";
  const stepNumber = currentIndex + 1;
  const totalSteps = wizardSteps.length;

  return (
    <div className="grid items-start gap-5 lg:grid-cols-[224px_minmax(0,1fr)]">
      <aside className="rounded-xl border border-line bg-surface p-2.5 shadow-[var(--shadow-panel)] lg:sticky lg:top-[72px]">
        <div className="flex items-center justify-between px-1.5 pb-2 pt-1.5">
          <SectionLabel>Project setup</SectionLabel>
          <span className="font-mono text-[10px] text-ink-faint">
            {stepNumber}/{totalSteps}
          </span>
        </div>
        <ol className="flex flex-wrap gap-1 lg:block lg:space-y-0.5" aria-label="Project creation steps">
          {wizardSteps.map((item, index) => {
            const state = index < currentIndex ? "done" : index === currentIndex ? "current" : "todo";
            return (
              <li key={item.id} className="min-w-0">
                <button
                  type="button"
                  onClick={() => handleStepClick(item.id)}
                  disabled={index >= currentIndex || busy || clarifyLoading}
                  aria-current={state === "current" ? "step" : undefined}
                  className={cn(
                    "relative flex w-full items-center gap-2 rounded-md border px-2 py-1.5 text-left text-xs font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45 lg:px-2.5 lg:py-2",
                    state === "current"
                      ? "border-line bg-surface-raised text-ink shadow-[0_1px_0_0_rgb(255_255_255/0.04)_inset]"
                      : state === "done"
                        ? "border-transparent text-ink-muted hover:bg-surface-raised/60 hover:text-ink"
                        : "border-transparent text-ink-faint",
                    index >= currentIndex && "cursor-default",
                  )}
                >
                  {state === "current" ? (
                    <span
                      aria-hidden
                      className="absolute inset-y-1.5 left-0 hidden w-[2px] rounded-full bg-accent lg:block"
                    />
                  ) : null}
                  <span
                    className={cn(
                      "flex h-5 w-5 shrink-0 items-center justify-center rounded-[4px] border font-mono text-[10px]",
                      state === "current"
                        ? "border-accent/50 bg-accent/10 text-accent"
                        : state === "done"
                          ? "border-ok/30 bg-ok-soft text-ok"
                          : "border-line bg-surface-subtle text-ink-faint",
                    )}
                    aria-hidden
                  >
                    {state === "done" ? <Check className="h-3 w-3" /> : index + 1}
                  </span>
                  <span className="min-w-0 flex-1 truncate">{item.label}</span>
                  {state === "current" ? (
                    <span className="hidden font-mono text-[9px] uppercase tracking-[0.1em] text-accent lg:inline">
                      Now
                    </span>
                  ) : null}
                </button>
              </li>
            );
          })}
        </ol>
        <p className="mt-2 hidden border-t border-line px-1.5 pb-1 pt-2.5 text-[11px] leading-relaxed text-ink-faint lg:block">
          Your draft saves in this browser as you work through each step.
        </p>
      </aside>

      <div className="min-w-0">
      {apiError ? (
        <Alert tone="danger" title="The AI request failed" className="mb-4" role="alert">
          {apiError}
        </Alert>
      ) : null}
      {storageWarning ? (
        <Alert tone="warn" title="Draft not saved" className="mb-4">
          {storageWarning}
        </Alert>
      ) : null}

      <Card className="animate-pop-in rounded-xl">
        <div className="p-5 sm:p-6">
          {/* ------------------------------ Step 1: Idea ------------------------------ */}
          {step === "idea" ? (
            <div className="space-y-5">
              <div>
                <SectionLabel>
                  Step {stepNumber} of {totalSteps}
                </SectionLabel>
                <h2 className="mt-1 text-lg font-semibold tracking-[-0.01em] text-ink">
                  What do you want to build?
                </h2>
                <p className="mt-1 text-sm leading-relaxed text-ink-muted">
                  Write your idea the way you would explain it to a friend or a teacher. No
                  engineering words are required. FORGE will turn it into an engineering problem
                  and show you what is realistic.
                </p>
              </div>

              <Field
                label="Project name"
                htmlFor="projectName"
                optional
                error={errors.projectName}
                hint="Leave blank and FORGE will suggest a name after reading your idea."
              >
                <Input
                  id="projectName"
                  maxLength={90}
                  value={projectName}
                  onChange={(event) => {
                    setProjectName(event.target.value);
                    clearError("projectName");
                  }}
                  placeholder="e.g. Obstacle-Avoiding Rover"
                  aria-invalid={errors.projectName ? true : undefined}
                />
              </Field>

              <Field
                label="Your engineering idea"
                htmlFor="idea"
                error={errors.idea}
                hint="Describe what it should do and what you want to learn or test. Minimum 15 characters."
              >
                <Textarea
                  id="idea"
                  rows={5}
                  maxLength={4000}
                  value={idea}
                  onChange={(event) => {
                    setIdea(event.target.value);
                    clearError("idea");
                  }}
                  placeholder="For example: I want to build a small rover that can navigate around obstacles without someone controlling it."
                  aria-invalid={errors.idea ? true : undefined}
                  aria-describedby={errors.idea ? "idea-error" : "idea-hint"}
                />
              </Field>

              <fieldset aria-describedby={errors.discipline ? "discipline-error" : undefined}>
                <legend className="text-sm font-medium text-ink">Primary discipline</legend>
                <p id="discipline-hint" className="mt-1 text-xs leading-relaxed text-ink-faint">
                  Pick the closest area. You do not need to be sure. A project can involve more
                  than one discipline, and FORGE will explain which ones apply.
                </p>
                <div className="mt-2 grid gap-2 sm:grid-cols-2">
                  {ENGINEERING_DISCIPLINES.map((item) => {
                    const info = DISCIPLINE_INFO[item];
                    const Icon = DISCIPLINE_ICONS[item];
                    const selected = discipline === item;
                    return (
                      <label
                        key={item}
                        className={cn(
                          "flex cursor-pointer gap-3 rounded-md border p-3 transition-colors focus-within:ring-2 focus-within:ring-accent/40",
                          selected
                            ? "border-accent/60 bg-accent/5"
                            : "border-line bg-surface-subtle hover:border-line-strong",
                        )}
                      >
                        <input
                          type="radio"
                          name="discipline"
                          value={item}
                          checked={selected}
                          onChange={() => {
                            setDiscipline(item);
                            clearError("discipline");
                          }}
                          className="sr-only"
                        />
                        <span
                          className={cn(
                            "mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-md border",
                            selected
                              ? "border-accent/50 bg-accent/10 text-accent"
                              : "border-line bg-surface text-ink-muted",
                          )}
                          aria-hidden
                        >
                          <Icon className="h-4 w-4" />
                        </span>
                        <span className="min-w-0">
                          <span className="block text-sm font-medium text-ink">{info.label}</span>
                          <span className="mt-0.5 block text-xs leading-relaxed text-ink-muted">
                            {info.description}
                          </span>
                          <span className="mt-1 block text-[11px] leading-relaxed text-ink-faint">
                            Example: {info.example}
                          </span>
                        </span>
                      </label>
                    );
                  })}
                </div>
                {errors.discipline ? (
                  <p id="discipline-error" className="mt-1.5 text-xs text-danger" role="alert">
                    {errors.discipline}
                  </p>
                ) : null}
              </fieldset>

              <Field
                label="Desired outcome"
                htmlFor="desiredOutcome"
                optional
                hint="What should exist or work when the project is finished?"
              >
                <Input
                  id="desiredOutcome"
                  maxLength={600}
                  value={desiredOutcome}
                  onChange={(event) => setDesiredOutcome(event.target.value)}
                  placeholder="For example: A rover that steers around obstacles on its own and a short test log."
                />
              </Field>

              <div className="flex justify-end border-t border-line pt-4">
                <Button variant="primary" onClick={handleContinue}>
                  Continue
                  <ArrowRight className="h-4 w-4" aria-hidden />
                </Button>
              </div>
            </div>
          ) : null}

          {/* --------------------------- Step 2: Constraints --------------------------- */}
          {step === "constraints" ? (
            <div className="space-y-5">
              <div>
                <SectionLabel>
                  Step {stepNumber} of {totalSteps}
                </SectionLabel>
                <h2 className="mt-1 text-lg font-semibold tracking-[-0.01em] text-ink">
                  Your constraints
                </h2>
                <p className="mt-1 text-sm leading-relaxed text-ink-muted">
                  These limits shape the blueprint and the feasibility check. It is fine to leave
                  budget or time blank if you are not sure yet. FORGE will mark those checks as
                  unknown instead of guessing.
                </p>
              </div>

              <fieldset>
                <legend className="text-sm font-medium text-ink">Project type</legend>
                <div className="mt-2 grid gap-2 sm:grid-cols-2">
                  {PROJECT_MODES.map((mode) => {
                    const info = PROJECT_MODE_INFO[mode];
                    const selected = projectMode === mode;
                    return (
                      <label
                        key={mode}
                        className={cn(
                          "flex cursor-pointer flex-col gap-1 rounded-md border p-3 transition-colors focus-within:ring-2 focus-within:ring-accent/40",
                          selected
                            ? "border-accent/60 bg-accent/5"
                            : "border-line bg-surface-subtle hover:border-line-strong",
                        )}
                      >
                        <input
                          type="radio"
                          name="projectMode"
                          value={mode}
                          checked={selected}
                          onChange={() => setProjectMode(mode)}
                          className="sr-only"
                        />
                        <span className="text-sm font-medium text-ink">{info.label}</span>
                        <span className="text-xs leading-relaxed text-ink-muted">
                          {info.description}
                        </span>
                      </label>
                    );
                  })}
                </div>
              </fieldset>

              <fieldset>
                <legend className="text-sm font-medium text-ink">Your experience level</legend>
                <div className="mt-2 grid gap-2 sm:grid-cols-3">
                  {EXPERIENCE_LEVELS.map((level) => {
                    const info = EXPERIENCE_LEVEL_INFO[level];
                    const selected = experienceLevel === level;
                    return (
                      <label
                        key={level}
                        className={cn(
                          "flex cursor-pointer flex-col gap-1 rounded-md border p-3 transition-colors focus-within:ring-2 focus-within:ring-accent/40",
                          selected
                            ? "border-accent/60 bg-accent/5"
                            : "border-line bg-surface-subtle hover:border-line-strong",
                        )}
                      >
                        <input
                          type="radio"
                          name="experience"
                          value={level}
                          checked={selected}
                          onChange={() => setExperienceLevel(level)}
                          className="sr-only"
                        />
                        <span className="text-sm font-medium text-ink">{info.label}</span>
                        <span className="text-xs leading-relaxed text-ink-muted">
                          {info.description}
                        </span>
                      </label>
                    );
                  })}
                </div>
              </fieldset>

              <div className="grid gap-4 sm:grid-cols-2">
                <Field
                  label="Available budget (USD)"
                  htmlFor="budget"
                  optional
                  error={errors.budget}
                  hint={
                    previewBudget.value != null
                      ? `FORGE will check estimated component costs against ${formatUsd(previewBudget.value)}.`
                      : "A rough maximum is enough. Leave blank if you do not know yet."
                  }
                >
                  <Input
                    id="budget"
                    type="number"
                    inputMode="decimal"
                    min={0}
                    step="any"
                    value={budgetInput}
                    onChange={(event) => {
                      setBudgetInput(event.target.value);
                      clearError("budget");
                    }}
                    placeholder="e.g. 50"
                    aria-invalid={errors.budget ? true : undefined}
                  />
                </Field>

                <div className="space-y-1.5">
                  <p className="text-sm font-medium text-ink">
                    Time available
                    <span className="ml-1.5 text-xs font-normal text-ink-faint">optional</span>
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label htmlFor="hoursPerWeek" className="sr-only">
                        Hours per week
                      </label>
                      <Input
                        id="hoursPerWeek"
                        type="number"
                        inputMode="decimal"
                        min={1}
                        max={168}
                        step="any"
                        value={hoursPerWeekInput}
                        onChange={(event) => {
                          setHoursPerWeekInput(event.target.value);
                          clearError("time");
                        }}
                        placeholder="Hours / week"
                        aria-label="Hours per week"
                        aria-invalid={errors.time ? true : undefined}
                      />
                    </div>
                    <div>
                      <label htmlFor="weeks" className="sr-only">
                        Number of weeks
                      </label>
                      <Input
                        id="weeks"
                        type="number"
                        inputMode="numeric"
                        min={1}
                        max={520}
                        step={1}
                        value={weeksInput}
                        onChange={(event) => {
                          setWeeksInput(event.target.value);
                          clearError("time");
                        }}
                        placeholder="Weeks"
                        aria-label="Number of weeks"
                        aria-invalid={errors.time ? true : undefined}
                      />
                    </div>
                  </div>
                  {errors.time ? (
                    <p className="text-xs leading-relaxed text-danger" role="alert">
                      {errors.time}
                    </p>
                  ) : previewTime.hoursPerWeek != null && previewTime.weeks != null ? (
                    <p className="text-xs leading-relaxed text-ink-faint">
                      Total available time:{" "}
                      {formatHours(computeTotalHours(previewTime.hoursPerWeek, previewTime.weeks))}.
                    </p>
                  ) : (
                    <p className="text-xs leading-relaxed text-ink-faint">
                      Enter hours per week and total weeks, or leave both blank.
                    </p>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-4">
                <Button variant="secondary" onClick={handleBack}>
                  <ArrowLeft className="h-4 w-4" aria-hidden /> Back
                </Button>
                <Button variant="primary" onClick={handleContinue}>
                  Continue
                  <ArrowRight className="h-4 w-4" aria-hidden />
                </Button>
              </div>
            </div>
          ) : null}

          {/* ---------------------------- Step 3: Equipment ---------------------------- */}
          {step === "equipment" ? (
            <div className="space-y-5">
              <div>
                <SectionLabel>
                  Step {stepNumber} of {totalSteps}
                </SectionLabel>
                <h2 className="mt-1 text-lg font-semibold tracking-[-0.01em] text-ink">
                  What do you already have?
                </h2>
                <p className="mt-1 text-sm leading-relaxed text-ink-muted">
                  List what you can use and what you can already do. These fields are optional.
                  FORGE will flag anything the project needs that is missing from your list.
                  Limited equipment is normal — many good projects start with very little.
                </p>
              </div>

              <Field
                label="Tools you can use"
                htmlFor="tools"
                optional
                error={errors.tools}
                hint="Separate items with commas. For example: Multimeter, Soldering iron, Screwdriver set."
              >
                <Textarea
                  id="tools"
                  rows={3}
                  value={toolsInput}
                  onChange={(event) => {
                    setToolsInput(event.target.value);
                    clearError("tools");
                  }}
                  placeholder="Multimeter, Hot glue gun, Ruler"
                  aria-invalid={errors.tools ? true : undefined}
                />
              </Field>

              <Field
                label="Materials you already have"
                htmlFor="materials"
                optional
                error={errors.materials}
                hint="Separate items with commas. For example: Electrical tape, Cardboard, Jumper wires."
              >
                <Textarea
                  id="materials"
                  rows={3}
                  value={materialsInput}
                  onChange={(event) => {
                    setMaterialsInput(event.target.value);
                    clearError("materials");
                  }}
                  placeholder="Electrical tape, Cardboard, Plastic bottle"
                  aria-invalid={errors.materials ? true : undefined}
                />
              </Field>

              <Field
                label="Software or development environments you can use"
                htmlFor="software"
                optional
                error={errors.software}
                hint="Separate items with commas. For example: Arduino IDE, Python, Fusion 360. Leave blank if you are not sure."
              >
                <Textarea
                  id="software"
                  rows={3}
                  value={softwareInput}
                  onChange={(event) => {
                    setSoftwareInput(event.target.value);
                    clearError("software");
                  }}
                  placeholder="Arduino IDE, Python, Tinkercad"
                  aria-invalid={errors.software ? true : undefined}
                />
              </Field>

              <Field
                label="Skills you already have"
                htmlFor="skills"
                optional
                error={errors.skills}
                hint="Separate skills with commas. For example: Basic Python, Soldering, CAD sketching. Used to show what you still need to learn."
              >
                <Textarea
                  id="skills"
                  rows={3}
                  value={skillsInput}
                  onChange={(event) => {
                    setSkillsInput(event.target.value);
                    clearError("skills");
                  }}
                  placeholder="Basic Python, Soldering, Using a multimeter"
                  aria-invalid={errors.skills ? true : undefined}
                />
              </Field>

              <p className="rounded-md border border-line bg-surface-subtle px-3.5 py-2.5 text-xs leading-relaxed text-ink-faint">
                Equipment and software are matched by name only. FORGE does not check condition,
                licenses, quality, or quantity of consumables.
              </p>

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-4">
                <Button variant="secondary" onClick={handleBack}>
                  <ArrowLeft className="h-4 w-4" aria-hidden /> Back
                </Button>
                <Button variant="primary" onClick={handleContinue} disabled={clarifyLoading}>
                  Continue
                  <ArrowRight className="h-4 w-4" aria-hidden />
                </Button>
              </div>
            </div>
          ) : null}

          {/* ----------------------------- Step 4: Clarify ----------------------------- */}
          {step === "clarify" ? (
            <div className="space-y-5">
              <div>
                <SectionLabel>
                  Step {stepNumber} of {totalSteps}
                </SectionLabel>
                <h2 className="mt-1 text-lg font-semibold tracking-[-0.01em] text-ink">
                  Clarify your idea
                </h2>
                <p className="mt-1 text-sm leading-relaxed text-ink-muted">
                  FORGE checks whether your idea has enough detail to become a clear engineering
                  problem. It will not ask about details you already provided. Required questions
                  are essential; optional questions can be left blank.
                </p>
              </div>

              {clarifyLoading ? (
                <div
                  className="rounded-md border border-line bg-surface-subtle p-5"
                  role="status"
                  aria-live="polite"
                >
                  <p className="flex items-center gap-2 text-sm font-medium text-ink">
                    <LoaderCircle className="h-4 w-4 animate-spin text-accent" aria-hidden />
                    Checking your idea for missing essential details…
                  </p>
                  <p className="mt-1.5 text-xs leading-relaxed text-ink-muted">
                    Up to a few targeted questions can follow, or none if your idea is already
                    clear enough.
                  </p>
                </div>
              ) : null}

              {!clarifyLoading && clarifyError ? (
                <div className="space-y-3">
                  <Alert tone="danger" title="Could not check the idea for gaps">
                    {clarifyError}
                  </Alert>
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={retryClarifications}
                      disabled={!reviewRequest}
                    >
                      Retry clarification check
                    </Button>
                    <Button variant="ghost" size="sm" onClick={skipClarifications}>
                      Skip clarifications and continue
                    </Button>
                  </div>
                </div>
              ) : null}

              {!clarifyLoading && !clarifyError && clarification ? (
                clarification.questions.length === 0 ? (
                  <div className="rounded-md border border-ok/30 bg-ok-soft/40 p-4">
                    <p className="flex items-center gap-2 text-sm font-semibold text-ink">
                      <Check className="h-4 w-4 text-ok" aria-hidden />
                      Your idea is clear enough to interpret
                    </p>
                    <p className="mt-1.5 text-sm leading-relaxed text-ink-muted">
                      {clarification.summary ||
                        "FORGE does not need more information before interpreting your idea."}
                    </p>
                  </div>
                ) : (
                  <div className="space-y-4">
                    <Alert tone="info" title="A few details will make the design stronger">
                      {clarification.summary ||
                        "Answer the essential questions below. Leave optional questions blank if you are not sure yet."}
                    </Alert>
                    <ol className="space-y-4">
                      {clarification.questions.map((question, index) => {
                        const inputId = `clarify-${question.id}`;
                        const errorKey = inputId;
                        const error = errors[errorKey];
                        const answer = clarifyAnswers[question.id] ?? "";
                        return (
                          <li
                            key={question.id}
                            className="rounded-md border border-line bg-surface-subtle p-4"
                          >
                            <div className="flex flex-wrap items-start justify-between gap-2">
                              <label htmlFor={inputId} className="min-w-0 flex-1 text-sm font-medium text-ink">
                                <span className="mr-1.5 font-mono text-xs text-accent">
                                  {String(index + 1).padStart(2, "0")}
                                </span>
                                {question.question}
                              </label>
                              <Badge tone={question.required ? "warn" : "neutral"}>
                                {question.required ? "Required" : "Optional"}
                              </Badge>
                            </div>
                            <p className="mt-1 text-xs leading-relaxed text-ink-faint">
                              {question.whyItMatters}
                            </p>
                            {question.hint ? (
                              <p className="mt-1 text-xs leading-relaxed text-ink-faint">
                                Example: {question.hint}
                              </p>
                            ) : null}
                            <Textarea
                              id={inputId}
                              rows={2}
                              maxLength={1000}
                              value={answer}
                              onChange={(event) => {
                                const value = event.target.value;
                                setClarifyAnswers((previous) => ({
                                  ...previous,
                                  [question.id]: value,
                                }));
                                clearError(errorKey);
                              }}
                              className="mt-2"
                              placeholder={
                                question.required
                                  ? "Your answer (or write “Not sure yet”)"
                                  : "Optional — leave blank to skip"
                              }
                              aria-invalid={error ? true : undefined}
                            />
                            {!question.required && answer.trim().length === 0 ? (
                              <p className="mt-1 text-[11px] leading-relaxed text-ink-faint">
                                Optional — you can skip this question by leaving it blank.
                              </p>
                            ) : null}
                            {error ? (
                              <p className="mt-1.5 text-xs text-danger" role="alert">
                                {error}
                              </p>
                            ) : null}
                          </li>
                        );
                      })}
                    </ol>
                  </div>
                )
              ) : null}

              {!clarifyLoading && !clarifyError && !clarification ? (
                <div className="rounded-md border border-line bg-surface-subtle p-4">
                  <p className="flex items-center gap-2 text-sm font-medium text-ink">
                    <CircleHelp className="h-4 w-4 text-info" aria-hidden />
                    Clarification check was skipped
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-ink-muted">
                    You can continue without clarifications, or run the check again.
                  </p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={retryClarifications}
                      disabled={!reviewRequest}
                    >
                      Check again
                    </Button>
                  </div>
                </div>
              ) : null}

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-4">
                <Button variant="secondary" onClick={handleBack} disabled={clarifyLoading}>
                  <ArrowLeft className="h-4 w-4" aria-hidden /> Back
                </Button>
                <Button
                  variant="primary"
                  onClick={handleContinue}
                  disabled={clarifyLoading || busy}
                >
                  Continue to review
                  <ArrowRight className="h-4 w-4" aria-hidden />
                </Button>
              </div>
            </div>
          ) : null}

          {/* ------------------------------ Step 5: Review ------------------------------ */}
          {step === "review" && !interpretation ? (
            <div className="space-y-5">
              <div>
                <SectionLabel>
                  Step {stepNumber} of {totalSteps}
                </SectionLabel>
                <h2 className="mt-1 text-lg font-semibold tracking-[-0.01em] text-ink">
                  Review your project brief
                </h2>
                <p className="mt-1 text-sm leading-relaxed text-ink-muted">
                  Next, FORGE sends this brief to the AI service to interpret your idea. You will
                  review the proposed objective before the engineering analysis and blueprint are
                  generated.
                </p>
              </div>

              {reviewRequest ? (
                <dl className="space-y-3 rounded-md border border-line bg-surface-subtle p-4 text-sm">
                  <div>
                    <dt className="font-mono text-[11px] tracking-[0.01em] text-ink-faint">
                      Project name
                    </dt>
                    <dd className="mt-1 leading-relaxed text-ink">
                      {reviewRequest.projectName && reviewRequest.projectName.length > 0
                        ? reviewRequest.projectName
                        : "Let FORGE suggest a name from the idea"}
                    </dd>
                  </div>
                  <div>
                    <dt className="font-mono text-[11px] tracking-[0.01em] text-ink-faint">
                      Your idea
                    </dt>
                    <dd className="mt-1 whitespace-pre-wrap leading-relaxed text-ink">
                      {reviewRequest.idea}
                    </dd>
                  </div>
                  <div className="grid gap-3 border-t border-line pt-3 sm:grid-cols-2">
                    <div>
                      <dt className="font-mono text-[11px] tracking-[0.01em] text-ink-faint">
                        Primary discipline
                      </dt>
                      <dd className="mt-1 text-ink">
                        {DISCIPLINE_INFO[reviewRequest.discipline].label}
                      </dd>
                    </div>
                    <div>
                      <dt className="font-mono text-[11px] tracking-[0.01em] text-ink-faint">
                        Project type
                      </dt>
                      <dd className="mt-1 text-ink">
                        {PROJECT_MODE_INFO[reviewRequest.projectMode ?? "individual"].label}
                      </dd>
                    </div>
                    <div>
                      <dt className="font-mono text-[11px] tracking-[0.01em] text-ink-faint">
                        Experience level
                      </dt>
                      <dd className="mt-1 text-ink">
                        {EXPERIENCE_LEVEL_INFO[reviewRequest.experienceLevel].label}
                      </dd>
                    </div>
                    <div>
                      <dt className="font-mono text-[11px] tracking-[0.01em] text-ink-faint">
                        Budget
                      </dt>
                      <dd className="mt-1 text-ink">
                        {reviewRequest.budget != null ? formatUsd(reviewRequest.budget) : "Not provided"}
                      </dd>
                    </div>
                    <div>
                      <dt className="font-mono text-[11px] tracking-[0.01em] text-ink-faint">
                        Time available
                      </dt>
                      <dd className="mt-1 text-ink">
                        {reviewRequest.availableTime.totalHours != null
                          ? `${formatHours(reviewRequest.availableTime.hoursPerWeek)} per week for ${reviewRequest.availableTime.weeks} weeks (${formatHours(reviewRequest.availableTime.totalHours)} total)`
                          : "Not provided"}
                      </dd>
                    </div>
                    <div>
                      <dt className="font-mono text-[11px] tracking-[0.01em] text-ink-faint">
                        Tools
                      </dt>
                      <dd className="mt-1 leading-relaxed text-ink-muted">
                        {reviewRequest.availableTools.length > 0
                          ? reviewRequest.availableTools.join(", ")
                          : "None listed"}
                      </dd>
                    </div>
                    <div>
                      <dt className="font-mono text-[11px] tracking-[0.01em] text-ink-faint">
                        Materials
                      </dt>
                      <dd className="mt-1 leading-relaxed text-ink-muted">
                        {reviewRequest.availableMaterials.length > 0
                          ? reviewRequest.availableMaterials.join(", ")
                          : "None listed"}
                      </dd>
                    </div>
                    <div>
                      <dt className="font-mono text-[11px] tracking-[0.01em] text-ink-faint">
                        Software
                      </dt>
                      <dd className="mt-1 leading-relaxed text-ink-muted">
                        {reviewRequest.availableSoftware && reviewRequest.availableSoftware.length > 0
                          ? reviewRequest.availableSoftware.join(", ")
                          : "None listed"}
                      </dd>
                    </div>
                    <div>
                      <dt className="font-mono text-[11px] tracking-[0.01em] text-ink-faint">
                        Skills
                      </dt>
                      <dd className="mt-1 leading-relaxed text-ink-muted">
                        {reviewRequest.possessedSkills && reviewRequest.possessedSkills.length > 0
                          ? reviewRequest.possessedSkills.join(", ")
                          : "None listed"}
                      </dd>
                    </div>
                  </div>
                  {reviewRequest.desiredOutcome ? (
                    <div className="border-t border-line pt-3">
                      <dt className="font-mono text-[11px] tracking-[0.01em] text-ink-faint">
                        Desired outcome
                      </dt>
                      <dd className="mt-1 leading-relaxed text-ink-muted">
                        {reviewRequest.desiredOutcome}
                      </dd>
                    </div>
                  ) : null}
                  {reviewClarifications.length > 0 ? (
                    <div className="border-t border-line pt-3">
                      <dt className="font-mono text-[11px] tracking-[0.01em] text-ink-faint">
                        Your clarification answers
                      </dt>
                      <dd className="mt-2 space-y-2">
                        {reviewClarifications.map((item) => (
                          <div key={`${item.questionId}-${item.question}`} className="text-xs leading-relaxed">
                            <p className="font-medium text-ink">{item.question}</p>
                            <p className="mt-0.5 text-ink-muted">{item.answer}</p>
                          </div>
                        ))}
                      </dd>
                    </div>
                  ) : null}
                </dl>
              ) : (
                <Alert tone="warn" title="Some answers need attention">
                  Go back and complete the highlighted fields before interpreting your idea.
                </Alert>
              )}

              {Object.keys(errors).length > 0 ? (
                <Alert tone="warn" title="Check these fields">
                  {Object.values(errors).join(" ")}
                </Alert>
              ) : null}

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-4">
                <Button variant="secondary" onClick={handleBack} disabled={busy}>
                  <ArrowLeft className="h-4 w-4" aria-hidden /> Back
                </Button>
                <Button
                  variant="primary"
                  onClick={() => void handleInterpret()}
                  loading={pending === "interpret"}
                  disabled={busy || !reviewRequest}
                >
                  {pending === "interpret" ? (
                    "Interpreting idea…"
                  ) : (
                    <>
                      <Sparkles className="h-4 w-4" aria-hidden />
                      Interpret my idea
                    </>
                  )}
                </Button>
              </div>
              {pending === "interpret" ? (
                <p className="flex items-center justify-end gap-2 text-xs text-ink-muted" role="status">
                  <LoaderCircle className="h-3.5 w-3.5 animate-spin" aria-hidden />
                  The AI is reading your idea and checking it against your constraints.
                </p>
              ) : null}
            </div>
          ) : null}

          {step === "review" && interpretation ? (
            <div className="space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <SectionLabel>Review the interpretation</SectionLabel>
                  <h2 className="mt-1 text-lg font-semibold tracking-[-0.01em] text-ink">
                    Check the objective before generating the design
                  </h2>
                </div>
                {draftSaved ? (
                  <span className="rounded-sm border border-ok/30 bg-ok-soft px-2 py-1 font-mono text-[11px] tracking-[0.01em] text-ok">
                    Draft saved
                  </span>
                ) : null}
              </div>

              <InterpretationReview
                interpretation={interpretation}
                selectedDiscipline={discipline ?? undefined}
              />

              <div className="space-y-4 rounded-md border border-line bg-surface-subtle p-4">
                <div>
                  <p className="text-sm font-semibold text-ink">Before generating the design</p>
                  <p className="mt-1 text-xs leading-relaxed text-ink-muted">
                    You can adjust the title and objective. FORGE will then define the engineering
                    problem, disciplines, and challenges, followed by subsystems, components, and
                    build stages that follow your reviewed objective.
                  </p>
                </div>
                <Field label="Project title" htmlFor="reviewTitle" error={errors.title}>
                  <Input
                    id="reviewTitle"
                    maxLength={90}
                    value={editedTitle}
                    onChange={(event) => {
                      setEditedTitle(event.target.value);
                      clearError("title");
                    }}
                    aria-invalid={errors.title ? true : undefined}
                  />
                </Field>
                <Field
                  label="Primary engineering objective"
                  htmlFor="reviewObjective"
                  error={errors.objective}
                  hint="Keep it testable: what will you build, and how will you know it works?"
                >
                  <Textarea
                    id="reviewObjective"
                    rows={3}
                    maxLength={400}
                    value={editedObjective}
                    onChange={(event) => {
                      setEditedObjective(event.target.value);
                      clearError("objective");
                    }}
                    aria-invalid={errors.objective ? true : undefined}
                  />
                </Field>
              </div>

              {restricted ? (
                <div className="space-y-3">
                  <Alert tone="danger" title="FORGE cannot generate build steps for this idea">
                    {interpretation.safetyAssessment.guidance} You can start again with a
                    different educational engineering idea.
                  </Alert>
                  <Button variant="secondary" onClick={handleStartOver}>
                    Start over
                  </Button>
                </div>
              ) : (
                <>
                  {supervisionAdvised ? (
                    <div className="rounded-md border border-warn/35 bg-warn-soft p-3.5">
                      <label className="flex cursor-pointer items-start gap-2.5 text-sm leading-relaxed text-ink">
                        <input
                          type="checkbox"
                          checked={supervisionAcknowledged}
                          onChange={(event) => {
                            setSupervisionAcknowledged(event.target.checked);
                            clearError("supervision");
                          }}
                          className="mt-0.5 h-4 w-4 accent-[var(--color-accent)]"
                        />
                        <span>
                          I will work with a qualified teacher, parent, or supervisor, and follow
                          local safety rules and established standards.
                        </span>
                      </label>
                      {errors.supervision ? (
                        <p className="mt-2 text-xs text-danger" role="alert">
                          {errors.supervision}
                        </p>
                      ) : null}
                    </div>
                  ) : null}

                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-4">
                    <Button variant="secondary" onClick={handleEditDetails} disabled={busy}>
                      <ArrowLeft className="h-4 w-4" aria-hidden />
                      Edit idea or constraints
                    </Button>
                    <Button
                      variant="primary"
                      onClick={() => void handleGenerateBlueprint()}
                      loading={pending === "blueprint"}
                      disabled={busy || (supervisionAdvised && !supervisionAcknowledged)}
                    >
                      {pending === "blueprint" ? (
                        "Generating project…"
                      ) : (
                        <>
                          <Sparkles className="h-4 w-4" aria-hidden />
                          Send brief to AI
                        </>
                      )}
                    </Button>
                  </div>
                  {pending === "blueprint" ? (
                    <p
                      className="flex items-center justify-end gap-2 text-xs text-ink-muted"
                      role="status"
                    >
                      <LoaderCircle className="h-3.5 w-3.5 animate-spin" aria-hidden />
                      {blueprintPhase === "analysis"
                        ? "Step 1 of 2: defining the engineering problem and challenges. This can take about a minute."
                        : "Step 2 of 2: building subsystems, components, stages, and your project-specific build plan. FORGE then runs deterministic checks."}
                    </p>
                  ) : (
                    <p className="text-right text-xs leading-relaxed text-ink-faint">
                      The analysis and blueprint are preliminary AI proposals. Component prices,
                      specs, skills, and time estimates stay marked as unverified or estimates until
                      you check them.
                    </p>
                  )}
                </>
              )}
            </div>
          ) : null}
        </div>
      </Card>
      </div>
    </div>
  );
}
