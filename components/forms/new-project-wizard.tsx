"use client";

import { useState } from "react";
import type { ComponentType } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronRight,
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
  type EngineeringDiscipline,
  type ExperienceLevel,
} from "@/types/engineering";
import type { IdeaInterpretation } from "@/types/ai";
import type {
  EngineeringProject,
  ProjectConstraints,
  ProjectIdeaRequest,
} from "@/types/project";
import { DISCIPLINE_INFO, EXPERIENCE_LEVEL_INFO } from "@/lib/engineering/disciplines";
import { computeTotalHours } from "@/lib/engineering/calculations/time";
import {
  applyBlueprintToProject,
  createProjectFromInterpretation,
} from "@/lib/projects/workflow";
import {
  getProjectRepository,
  ProjectStorageError,
} from "@/lib/storage/project-repository";
import { postJson } from "@/lib/utils/client-api";
import { parseListInput } from "@/lib/utils/format";
import { cn, formatHours, formatUsd } from "@/lib/utils/format";
import { createId } from "@/lib/utils/id";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, SectionLabel } from "@/components/ui/card";
import { Field, Input, Textarea } from "@/components/ui/form";
import { InterpretationReview } from "@/components/engineering/interpretation-review";
import type { EngineeringBlueprint } from "@/types/engineering";

type StepId = "idea" | "constraints" | "resources" | "review";

const STEPS: { id: StepId; label: string }[] = [
  { id: "idea", label: "Idea" },
  { id: "constraints", label: "Constraints" },
  { id: "resources", label: "Equipment" },
  { id: "review", label: "Review" },
];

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

function initialBudget(value: string | null): string {
  if (!value) return "";
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? String(parsed) : "";
}

interface ValidationResult {
  request: ProjectIdeaRequest | null;
  errors: Record<string, string>;
}

export function NewProjectWizard() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const [step, setStep] = useState<StepId>("idea");
  const [idea, setIdea] = useState(() => searchParams.get("idea") ?? "");
  const [discipline, setDiscipline] = useState<EngineeringDiscipline | null>(() =>
    initialDiscipline(searchParams.get("discipline")),
  );
  const [desiredOutcome, setDesiredOutcome] = useState(() => searchParams.get("outcome") ?? "");
  const [experienceLevel, setExperienceLevel] = useState<ExperienceLevel>("beginner");
  const [budgetInput, setBudgetInput] = useState(() => initialBudget(searchParams.get("budget")));
  const [hoursPerWeekInput, setHoursPerWeekInput] = useState("");
  const [weeksInput, setWeeksInput] = useState("");
  const [toolsInput, setToolsInput] = useState(() => searchParams.get("tools") ?? "");
  const [materialsInput, setMaterialsInput] = useState(() => searchParams.get("materials") ?? "");

  const [errors, setErrors] = useState<Record<string, string>>({});
  const [apiError, setApiError] = useState<string | null>(null);
  const [storageWarning, setStorageWarning] = useState<string | null>(null);
  const [draftSaved, setDraftSaved] = useState(false);
  const [pending, setPending] = useState<"interpret" | "blueprint" | null>(null);

  const [interpretation, setInterpretation] = useState<IdeaInterpretation | null>(null);
  const [project, setProject] = useState<EngineeringProject | null>(null);
  const [editedTitle, setEditedTitle] = useState("");
  const [editedObjective, setEditedObjective] = useState("");
  const [supervisionAcknowledged, setSupervisionAcknowledged] = useState(false);

  const currentIndex = STEPS.findIndex((item) => item.id === step);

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

  function parseResources(): { tools: string[]; materials: string[]; errors: Record<string, string> } {
    const next: Record<string, string> = {};
    const tools = parseListInput(toolsInput);
    const materials = parseListInput(materialsInput);
    if (tools.length > 40) next.tools = "List at most 40 tools.";
    else if (tools.some((tool) => tool.length > 80)) {
      next.tools = "Keep each tool name under 80 characters.";
    }
    if (materials.length > 40) next.materials = "List at most 40 materials.";
    else if (materials.some((material) => material.length > 80)) {
      next.materials = "Keep each material name under 80 characters.";
    }
    return { tools, materials, errors: next };
  }

  function validateIdeaStep(): boolean {
    const next: Record<string, string> = {};
    if (idea.trim().length < 15) next.idea = "Describe your idea in at least 15 characters.";
    if (!discipline) next.discipline = "Choose the engineering discipline that fits best.";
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
        discipline,
        experienceLevel,
        budget: budget.value,
        availableTools: resources.tools,
        availableMaterials: resources.materials,
        availableTime: {
          hoursPerWeek: time.hoursPerWeek,
          weeks: time.weeks,
          totalHours: computeTotalHours(time.hoursPerWeek, time.weeks),
        },
        desiredOutcome: desiredOutcome.trim(),
      },
    };
  }

  /* ---------------------------------------------------------------------- */
  /* Navigation                                                             */
  /* ---------------------------------------------------------------------- */

  function handleContinue() {
    setApiError(null);
    if (step === "idea" && validateIdeaStep()) setStep("constraints");
    else if (step === "constraints" && validateConstraintsStep()) setStep("resources");
    else if (step === "resources" && validateResourcesStep()) setStep("review");
  }

  function handleBack() {
    setErrors({});
    setApiError(null);
    if (step === "constraints") setStep("idea");
    else if (step === "resources") setStep("constraints");
    else if (step === "review" && !interpretation) setStep("resources");
  }

  function handleStepClick(target: StepId) {
    if (pending) return;
    const targetIndex = STEPS.findIndex((item) => item.id === target);
    if (targetIndex >= currentIndex) return;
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
    setStep("idea");
  }

  function handleStartOver() {
    if (pending) return;
    setStep("idea");
    setIdea("");
    setDiscipline(null);
    setDesiredOutcome("");
    setExperienceLevel("beginner");
    setBudgetInput("");
    setHoursPerWeekInput("");
    setWeeksInput("");
    setToolsInput("");
    setMaterialsInput("");
    setErrors({});
    setApiError(null);
    setStorageWarning(null);
    setDraftSaved(false);
    setInterpretation(null);
    setProject(null);
    setEditedTitle("");
    setEditedObjective("");
    setSupervisionAcknowledged(false);
  }

  /* ---------------------------------------------------------------------- */
  /* AI operations                                                          */
  /* ---------------------------------------------------------------------- */

  async function handleInterpret() {
    setApiError(null);
    const { request, errors: validationErrors } = buildRequestFromState();
    if (!request) {
      setErrors(validationErrors);
      if (validationErrors.idea || validationErrors.discipline) setStep("idea");
      else if (validationErrors.budget || validationErrors.time) setStep("constraints");
      else if (validationErrors.tools || validationErrors.materials) setStep("resources");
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
      setEditedTitle(data.interpretation.title);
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
            : "FORGE could not save the draft in this browser. You can still generate the blueprint, but it may not persist.",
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
    const constraints: ProjectConstraints = {
      discipline: project.discipline,
      experienceLevel: project.experienceLevel,
      budget: project.budget,
      availableTools: project.availableTools,
      availableMaterials: project.availableMaterials,
      availableTime: project.availableTime,
      desiredOutcome: project.desiredOutcome,
    };

    setErrors({});
    setApiError(null);
    setPending("blueprint");

    try {
      const data = await postJson<{ blueprint: EngineeringBlueprint }>(
        "/api/ai/generate-blueprint",
        { interpretation: reviewed, constraints },
      );
      const withBlueprint = applyBlueprintToProject(project, data.blueprint, {
        interpretation: reviewed,
      });
      setProject(withBlueprint);

      try {
        await getProjectRepository().save(withBlueprint);
        router.push(`/projects/${withBlueprint.id}`);
      } catch (caught) {
        setApiError(
          caught instanceof ProjectStorageError
            ? caught.message
            : "The blueprint was generated, but FORGE could not save it. Turn on browser storage and try again.",
        );
        setPending(null);
      }
    } catch (caught) {
      setApiError(
        caught instanceof Error && caught.message
          ? caught.message
          : "FORGE could not generate the blueprint. Please try again.",
      );
      setPending(null);
    }
  }

  /* ---------------------------------------------------------------------- */
  /* Render                                                                 */
  /* ---------------------------------------------------------------------- */

  const reviewRequest = buildRequestFromState().request;
  const previewTime = parseTime();
  const previewBudget = parseBudget();
  const busy = pending !== null;
  const restricted = interpretation?.safetyAssessment.status === "restricted";
  const supervisionAdvised = interpretation?.safetyAssessment.status === "supervision-advised";

  return (
    <div className="mx-auto max-w-4xl">
      <ol className="mb-5 flex flex-wrap items-center gap-2" aria-label="Project creation steps">
        {STEPS.map((item, index) => {
          const state = index < currentIndex ? "done" : index === currentIndex ? "current" : "todo";
          return (
            <li key={item.id} className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => handleStepClick(item.id)}
                disabled={index >= currentIndex || busy}
                aria-current={state === "current" ? "step" : undefined}
                className={cn(
                  "flex items-center gap-2 rounded-md border px-3 py-1.5 text-xs font-medium transition-colors",
                  state === "current"
                    ? "border-accent/50 bg-accent/10 text-ink"
                    : state === "done"
                      ? "border-line bg-surface text-ink-muted hover:border-line-strong hover:text-ink"
                      : "border-line/70 bg-transparent text-ink-faint",
                  index >= currentIndex && "cursor-default",
                )}
              >
                <span
                  className={cn(
                    "flex h-5 w-5 items-center justify-center rounded-sm font-mono text-[10px]",
                    state === "current"
                      ? "bg-accent text-accent-ink"
                      : state === "done"
                        ? "bg-ok-soft text-ok"
                        : "bg-surface-raised text-ink-faint",
                  )}
                  aria-hidden
                >
                  {state === "done" ? <Check className="h-3 w-3" /> : index + 1}
                </span>
                {item.label}
              </button>
              {index < STEPS.length - 1 ? (
                <ChevronRight className="h-3.5 w-3.5 text-ink-faint" aria-hidden />
              ) : null}
            </li>
          );
        })}
      </ol>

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

      <Card>
        <div className="p-5 sm:p-6">
          {/* ------------------------------ Step 1 ------------------------------ */}
          {step === "idea" ? (
            <div className="space-y-5">
              <div>
                <SectionLabel>Step 1 of 4</SectionLabel>
                <h2 className="mt-1 text-lg font-semibold tracking-tight text-ink">
                  What do you want to build?
                </h2>
                <p className="mt-1 text-sm leading-relaxed text-ink-muted">
                  Write your idea the way you would explain it to a friend or a teacher. Keep it
                  ambitious. FORGE will keep your intention and show you what is realistic.
                </p>
              </div>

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
                  placeholder="For example: I want to build a small two-wheeled robot that follows a black line. I want to tune its sensors and measure how reliably it completes a curved track."
                  aria-invalid={errors.idea ? true : undefined}
                  aria-describedby={errors.idea ? "idea-error" : "idea-hint"}
                />
              </Field>

              <fieldset aria-describedby={errors.discipline ? "discipline-error" : undefined}>
                <legend className="text-sm font-medium text-ink">Engineering discipline</legend>
                <p id="discipline-hint" className="mt-1 text-xs leading-relaxed text-ink-faint">
                  Pick the closest area. You do not need to be sure. The AI will suggest a change
                  only if the idea clearly fits another discipline.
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
                  placeholder="For example: A robot that completes a curved track and a table of sensor readings."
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

          {/* ------------------------------ Step 2 ------------------------------ */}
          {step === "constraints" ? (
            <div className="space-y-5">
              <div>
                <SectionLabel>Step 2 of 4</SectionLabel>
                <h2 className="mt-1 text-lg font-semibold tracking-tight text-ink">
                  Your constraints
                </h2>
                <p className="mt-1 text-sm leading-relaxed text-ink-muted">
                  These limits shape the blueprint. It is fine to leave budget or time blank if
                  you are not sure yet. FORGE will mark those checks as unknown.
                </p>
              </div>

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
                  <ArrowLeft className="h-4 w-4" aria-hidden />
                  Back
                </Button>
                <Button variant="primary" onClick={handleContinue}>
                  Continue
                  <ArrowRight className="h-4 w-4" aria-hidden />
                </Button>
              </div>
            </div>
          ) : null}

          {/* ------------------------------ Step 3 ------------------------------ */}
          {step === "resources" ? (
            <div className="space-y-5">
              <div>
                <SectionLabel>Step 3 of 4</SectionLabel>
                <h2 className="mt-1 text-lg font-semibold tracking-tight text-ink">
                  What do you already have?
                </h2>
                <p className="mt-1 text-sm leading-relaxed text-ink-muted">
                  List the tools and materials you can use. FORGE will flag anything the blueprint
                  needs that is missing from your list. Limited equipment is normal. Many good
                  projects start with very little.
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

              <p className="rounded-md border border-line bg-surface-subtle px-3.5 py-2.5 text-xs leading-relaxed text-ink-faint">
                Equipment is matched by name only. FORGE does not check condition, quality, or
                quantity of consumables.
              </p>

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-4">
                <Button variant="secondary" onClick={handleBack}>
                  <ArrowLeft className="h-4 w-4" aria-hidden />
                  Back
                </Button>
                <Button variant="primary" onClick={handleContinue}>
                  Review
                  <ArrowRight className="h-4 w-4" aria-hidden />
                </Button>
              </div>
            </div>
          ) : null}

          {/* ------------------------------ Step 4 ------------------------------ */}
          {step === "review" && !interpretation ? (
            <div className="space-y-5">
              <div>
                <SectionLabel>Step 4 of 4</SectionLabel>
                <h2 className="mt-1 text-lg font-semibold tracking-tight text-ink">
                  Review your project brief
                </h2>
                <p className="mt-1 text-sm leading-relaxed text-ink-muted">
                  Next, FORGE sends this brief to the AI service to interpret your idea. You will
                  review the proposed objective before any blueprint is generated.
                </p>
              </div>

              {reviewRequest ? (
                <dl className="space-y-3 rounded-md border border-line bg-surface-subtle p-4 text-sm">
                  <div>
                    <dt className="font-mono text-[10px] uppercase tracking-[0.12em] text-ink-faint">
                      Your idea
                    </dt>
                    <dd className="mt-1 whitespace-pre-wrap leading-relaxed text-ink">
                      {reviewRequest.idea}
                    </dd>
                  </div>
                  <div className="grid gap-3 border-t border-line pt-3 sm:grid-cols-2">
                    <div>
                      <dt className="font-mono text-[10px] uppercase tracking-[0.12em] text-ink-faint">
                        Discipline
                      </dt>
                      <dd className="mt-1 text-ink">
                        {DISCIPLINE_INFO[reviewRequest.discipline].label}
                      </dd>
                    </div>
                    <div>
                      <dt className="font-mono text-[10px] uppercase tracking-[0.12em] text-ink-faint">
                        Experience level
                      </dt>
                      <dd className="mt-1 text-ink">
                        {EXPERIENCE_LEVEL_INFO[reviewRequest.experienceLevel].label}
                      </dd>
                    </div>
                    <div>
                      <dt className="font-mono text-[10px] uppercase tracking-[0.12em] text-ink-faint">
                        Budget
                      </dt>
                      <dd className="mt-1 text-ink">
                        {reviewRequest.budget != null ? formatUsd(reviewRequest.budget) : "Not provided"}
                      </dd>
                    </div>
                    <div>
                      <dt className="font-mono text-[10px] uppercase tracking-[0.12em] text-ink-faint">
                        Time available
                      </dt>
                      <dd className="mt-1 text-ink">
                        {reviewRequest.availableTime.totalHours != null
                          ? `${formatHours(reviewRequest.availableTime.hoursPerWeek)} per week for ${reviewRequest.availableTime.weeks} weeks (${formatHours(reviewRequest.availableTime.totalHours)} total)`
                          : "Not provided"}
                      </dd>
                    </div>
                    <div>
                      <dt className="font-mono text-[10px] uppercase tracking-[0.12em] text-ink-faint">
                        Tools
                      </dt>
                      <dd className="mt-1 leading-relaxed text-ink-muted">
                        {reviewRequest.availableTools.length > 0
                          ? reviewRequest.availableTools.join(", ")
                          : "None listed"}
                      </dd>
                    </div>
                    <div>
                      <dt className="font-mono text-[10px] uppercase tracking-[0.12em] text-ink-faint">
                        Materials
                      </dt>
                      <dd className="mt-1 leading-relaxed text-ink-muted">
                        {reviewRequest.availableMaterials.length > 0
                          ? reviewRequest.availableMaterials.join(", ")
                          : "None listed"}
                      </dd>
                    </div>
                  </div>
                  {reviewRequest.desiredOutcome ? (
                    <div className="border-t border-line pt-3">
                      <dt className="font-mono text-[10px] uppercase tracking-[0.12em] text-ink-faint">
                        Desired outcome
                      </dt>
                      <dd className="mt-1 leading-relaxed text-ink-muted">
                        {reviewRequest.desiredOutcome}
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
                  <ArrowLeft className="h-4 w-4" aria-hidden />
                  Back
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
                  <h2 className="mt-1 text-lg font-semibold tracking-tight text-ink">
                    Check the objective before generating a blueprint
                  </h2>
                </div>
                {draftSaved ? (
                  <span className="rounded-sm border border-ok/30 bg-ok-soft px-2 py-1 font-mono text-[10px] uppercase tracking-[0.08em] text-ok">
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
                  <p className="text-sm font-semibold text-ink">Before generating the blueprint</p>
                  <p className="mt-1 text-xs leading-relaxed text-ink-muted">
                    You can adjust the title and objective. The blueprint and build stages will
                    follow your reviewed objective.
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
                        "Generating blueprint…"
                      ) : (
                        <>
                          <Sparkles className="h-4 w-4" aria-hidden />
                          Generate blueprint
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
                      Building components, stages, and risks. Then FORGE runs the deterministic
                      feasibility check.
                    </p>
                  ) : (
                    <p className="text-right text-xs leading-relaxed text-ink-faint">
                      The blueprint is a preliminary AI proposal. Component prices, specs, and
                      time estimates stay marked as unverified until you check them.
                    </p>
                  )}
                </>
              )}
            </div>
          ) : null}
        </div>
      </Card>
    </div>
  );
}
