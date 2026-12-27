"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Bot,
  Check,
  ExternalLink,
  FolderKanban,
  Gauge,
  ListChecks,
  Play,
  Plus,
  RefreshCw,
  ShieldExclamationPoint,
  Sparkles,
  Target,
} from "lucide-react";
import type { AssistantMessage } from "@/types/ai";
import type { EngineeringBlueprint, StageStatus } from "@/types/engineering";
import type { EngineeringProject, ProjectConstraints } from "@/types/project";
import {
  applyBlueprintToProject,
  computeProjectFeasibility,
  getNextRecommendedAction,
  getProjectProgress,
  updateStageStatus,
} from "@/lib/projects/workflow";
import { EXPERIENCE_LEVEL_INFO } from "@/lib/engineering/disciplines";
import {
  getProjectRepository,
  ProjectStorageError,
} from "@/lib/storage/project-repository";
import { postJson } from "@/lib/utils/client-api";
import { nowIso } from "@/lib/utils/id";
import { formatDate, formatHours, formatUsd } from "@/lib/utils/format";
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
  ProjectStatusBadge,
} from "@/components/engineering/badges";
import { ComponentList } from "@/components/engineering/component-list";
import { FeasibilitySummary } from "@/components/engineering/feasibility-summary";
import { InterpretationReview } from "@/components/engineering/interpretation-review";
import { StageList } from "@/components/engineering/stage-list";
import { SubsystemList } from "@/components/engineering/subsystem-list";
import { AssistantPanel } from "@/components/assistant/assistant-panel";
import { WorkspaceSkeleton } from "@/components/projects/workspace-skeleton";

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

export function ProjectWorkspace({ projectId }: { projectId: string }) {
  const [project, setProject] = useState<EngineeringProject | null>(null);
  const [loadState, setLoadState] = useState<"loading" | "ready" | "missing" | "error">("loading");
  const [storageError, setStorageError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busyStageId, setBusyStageId] = useState<string | null>(null);
  const [generating, setGenerating] = useState(false);
  const [rechecking, setRechecking] = useState(false);
  const [supervisionAcknowledged, setSupervisionAcknowledged] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const loaded = await getProjectRepository().get(projectId);
        if (cancelled) return;
        if (loaded) {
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
    const timestamp = nowIso();
    const next: EngineeringProject = {
      ...project,
      feasibility: computeProjectFeasibility(project, timestamp),
      updatedAt: timestamp,
    };
    await persist(next);
    setRechecking(false);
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
    const constraints: ProjectConstraints = {
      discipline: project.discipline,
      experienceLevel: project.experienceLevel,
      budget: project.budget,
      availableTools: project.availableTools,
      availableMaterials: project.availableMaterials,
      availableTime: project.availableTime,
      desiredOutcome: project.desiredOutcome,
    };

    try {
      const data = await postJson<{ blueprint: EngineeringBlueprint }>(
        "/api/ai/generate-blueprint",
        { interpretation, constraints },
      );
      const next = applyBlueprintToProject(project, data.blueprint, { now: nowIso() });
      await persist(next);
    } catch (caught) {
      setActionError(
        caught instanceof Error && caught.message
          ? caught.message
          : "FORGE could not generate the blueprint. Please try again.",
      );
    } finally {
      setGenerating(false);
    }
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
                The AI will propose a component list, subsystems, tools, materials, risks, and
                build stages. FORGE&apos;s deterministic engine then checks the plan against your
                budget, tools, materials, and time.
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
                    {generating ? "Generating blueprint…" : "Generate blueprint"}
                  </Button>
                  <Link href="/projects" className={buttonClasses({ variant: "secondary" })}>
                    Back to projects
                  </Link>
                </div>
                {generating ? (
                  <p className="text-xs text-ink-muted" role="status">
                    The AI is drafting the blueprint. This can take up to a minute.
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
  const progress = getProjectProgress(project);
  const nextAction = getNextRecommendedAction(project);
  const suggestions: string[] = ["What should I do first?"];
  const firstComponent = blueprint.components[0];
  if (firstComponent) suggestions.push(`Why do I need a ${firstComponent.name.toLowerCase()}?`);
  if (project.feasibility) suggestions.push("What is limiting this project?");
  if (project.budget != null) suggestions.push("What if my budget was lower?");

  const anchorLinks = [
    { href: "#overview", label: "Overview" },
    { href: "#subsystems", label: "Subsystems" },
    { href: "#components", label: `Components (${blueprint.components.length})` },
    { href: "#stages", label: `Stages (${progress.completedStages}/${progress.totalStages})` },
    { href: "#feasibility", label: "Feasibility" },
    { href: "#assistant", label: "Assistant" },
  ];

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
        </div>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight text-ink sm:text-[28px]">
          {project.title}
        </h1>
        <p className="mt-2 max-w-3xl text-sm leading-relaxed text-ink-muted">
          {project.description}
        </p>
      </div>

      <nav aria-label="Workspace sections" className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1">
        {anchorLinks.map((link) => (
          <a
            key={link.href}
            href={link.href}
            className="whitespace-nowrap rounded-md border border-line bg-surface px-3 py-1.5 text-xs font-medium text-ink-muted transition-colors hover:border-accent/40 hover:text-ink"
          >
            {link.label}
          </a>
        ))}
      </nav>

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

      <div className="grid gap-5 lg:grid-cols-12">
        <div className="space-y-5 lg:col-span-8">
          {/* Overview */}
          <Card id="overview" className="scroll-mt-24">
            <CardHeader>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <CardTitle>Project overview</CardTitle>
                  <AiProvenanceBadge />
                </div>
                <CardDescription>
                  Your reviewed objective and the AI system overview. Verify details as you build.
                </CardDescription>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="rounded-md border border-accent/30 bg-accent/5 p-4">
                <div className="flex items-center gap-2">
                  <Target className="h-4 w-4 text-accent" aria-hidden />
                  <SectionLabel className="text-accent">Engineering objective</SectionLabel>
                </div>
                <p className="mt-2 text-[15px] font-medium leading-relaxed text-ink">
                  {project.objective}
                </p>
              </div>

              <div>
                <SectionLabel>System overview</SectionLabel>
                <p className="mt-1.5 text-sm leading-relaxed text-ink-muted">
                  {blueprint.systemOverview}
                </p>
              </div>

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

          {/* Subsystems */}
          <Card id="subsystems" className="scroll-mt-24">
            <CardHeader>
              <div>
                <CardTitle>Subsystems</CardTitle>
                <CardDescription>
                  How the system is divided into parts and how those parts depend on each other.
                </CardDescription>
              </div>
              <AiProvenanceBadge />
            </CardHeader>
            <CardContent>
              <SubsystemList subsystems={blueprint.subsystems} />
            </CardContent>
          </Card>

          {/* Components */}
          <Card id="components" className="scroll-mt-24">
            <CardHeader>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <CardTitle>Component list</CardTitle>
                  <Badge tone="neutral">{blueprint.components.length} items</Badge>
                </div>
                <CardDescription>
                  Preliminary parts proposed by AI. Prices and specifications are estimates and
                  are not verified against supplier data.
                </CardDescription>
              </div>
              <AiProvenanceBadge />
            </CardHeader>
            <ComponentList components={blueprint.components} />
          </Card>

          {/* Stages */}
          <Card id="stages" className="scroll-mt-24">
            <CardHeader>
              <div>
                <CardTitle>Build stages</CardTitle>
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

          {/* Feasibility */}
          <Card id="feasibility" className="scroll-mt-24">
            <CardHeader>
              <div>
                <CardTitle>Feasibility report</CardTitle>
                <CardDescription>
                  Deterministic checks of your budget, time, tools, materials, and data gaps. No
                  AI is used for these numbers.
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
                <FeasibilitySummary report={project.feasibility} components={blueprint.components} />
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
        </div>

        {/* Aside */}
        <aside className="space-y-5 lg:col-span-4">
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
                  <a
                    href={`#stage-${nextAction.stageId}`}
                    className={buttonClasses({ variant: "secondary", size: "sm" })}
                  >
                    View stage
                  </a>
                ) : null}
                {nextAction.kind === "complete" ? (
                  <a href="#feasibility" className={buttonClasses({ variant: "secondary", size: "sm" })}>
                    Review results
                  </a>
                ) : null}
              </div>
            </div>
          </Card>

          <Card id="assistant" className="scroll-mt-24">
            <CardHeader className="pb-3 sm:pb-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <CardTitle>Project assistant</CardTitle>
                  <AiProvenanceBadge />
                </div>
                <CardDescription>
                  Answers use this project&apos;s data and deterministic feasibility report.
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
                suggestions={suggestions}
                className="h-[520px]"
              />
            </div>
          </Card>

          <Card>
            <div className="flex items-start gap-2.5 p-4 sm:p-5">
              <Bot className="mt-0.5 h-4 w-4 shrink-0 text-ink-faint" aria-hidden />
              <p className="text-xs leading-relaxed text-ink-faint">
                <span className="font-medium text-ink-muted">AI and engine stay separate.</span>{" "}
                Blueprint details are AI preliminary. The feasibility report is computed by
                FORGE&apos;s deterministic engine. If you change the plan, re-check it.
              </p>
            </div>
          </Card>
        </aside>
      </div>
    </div>
  );
}
