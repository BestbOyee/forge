"use client";

import { useMemo, useState } from "react";
import dynamic from "next/dynamic";
import {
  Activity,
  BookOpen,
  Box,
  CircleAlert,
  CircleCheck,
  Cpu,
  FlaskConical,
  GitCompareArrows,
  History,
  ListChecks,
  Network,
  ShieldExclamationPoint,
  Wrench,
} from "lucide-react";
import type { EngineeringProject } from "@/types/project";
import type { StudioSimulationType } from "@/types/studio-simulation";
import { STUDIO_SIMULATION_TYPE_LABELS } from "@/types/studio-simulation";
import { cn, formatDate, formatHours, formatUsd } from "@/lib/utils/format";
import { analyzeStudioDesign } from "@/lib/studio/analysis";
import {
  buildDesignSnapshotBom,
  buildProjectBom,
  deriveDesignSpecs,
  type DesignSpecGroup,
} from "@/lib/studio/bom";
import { normalizeStudioDesign, studioDocumentOf } from "@/lib/studio/design";
import { getStudioCatalogComponent } from "@/lib/studio/library";
import { getCatalogComponent } from "@/lib/catalog/data";
import { formatSourceLine } from "@/lib/catalog/format";
import { catalogEvidenceConfidence } from "@/lib/engineering/labels";
import {
  compareDesignRevisions,
  normalizeDesignChangeHistory,
  normalizeDesignRevisions,
} from "@/lib/studio/revisions";
import {
  isRunOutdated,
  latestRunPerType,
  normalizeStudioSimulationRuns,
} from "@/lib/studio/simulation/history";
import { simulationKeyResult } from "@/lib/studio/simulation/format";
import { BlueprintBomPanel } from "@/components/studio/blueprint-bom-panel";
import { ArchitectureMap } from "@/components/engineering/architecture-map";
import {
  EvidenceLabelBadge,
  EvidenceLegend,
} from "@/components/engineering/badges";
import { CompatibilityStatusBadge } from "@/components/catalog/catalog-badges";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, SectionLabel } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";

const StudioBlueprintPreview = dynamic(
  () =>
    import("@/components/studio/studio-blueprint-preview").then(
      (module) => module.StudioBlueprintPreview,
    ),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-[330px] items-center justify-center rounded-md border border-line bg-[#0b0d10] text-xs text-ink-muted sm:h-[380px]">
        Loading assembly preview…
      </div>
    ),
  },
);

function Stat({
  label,
  value,
  hint,
  tone = "text-ink",
}: {
  label: string;
  value: string;
  hint?: string;
  tone?: string;
}) {
  return (
    <div className="min-w-0 rounded-lg border border-line/80 bg-surface-subtle/60 px-3 py-3 shadow-[0_1px_0_0_rgb(255_255_255/0.02)_inset]">
      <p className="truncate font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-ink-faint">{label}</p>
      <p className={cn("mt-1.5 truncate font-mono text-[15px] font-semibold leading-tight", tone)}>
        {value}
      </p>
      {hint ? <p className="mt-1 truncate text-[11px] text-ink-faint">{hint}</p> : null}
    </div>
  );
}

function ChipGroup({
  items,
  empty,
  missing = [],
}: {
  items: string[];
  empty: string;
  missing?: string[];
}) {
  if (items.length === 0) return <p className="text-xs leading-relaxed text-ink-faint">{empty}</p>;
  const missingKeys = new Set(missing.map((item) => item.trim().toLowerCase()));
  return (
    <div className="flex flex-wrap gap-1.5">
      {items.map((item) => {
        const isMissing = missingKeys.has(item.trim().toLowerCase());
        return (
          <span
            key={item}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs",
              isMissing
                ? "border-warn/35 bg-warn-soft/35 text-warn"
                : "border-line bg-surface text-ink-muted",
            )}
          >
            <span
              className={cn("h-1.5 w-1.5 rounded-full", isMissing ? "bg-warn" : "bg-ok/70")}
              aria-hidden
            />
            {item}
            {isMissing ? <span className="font-mono text-[11px]">missing</span> : null}
          </span>
        );
      })}
    </div>
  );
}

function unique(items: ReadonlyArray<string>): string[] {
  return Array.from(new Set(items.map((item) => item.trim()).filter((item) => item.length > 0)));
}

function formatMassG(value: number | null | undefined): string {
  if (value == null) return "Unknown";
  if (value >= 1000) {
    const kg = value / 500;
    return `${Number.isInteger(kg) ? kg / 2 : (value / 1000).toFixed(2)} kg`;
  }
  return `${Math.round(value * 10) / 10} g`;
}

function totalStatusLabel(status: "complete" | "estimated" | "incomplete" | "unknown"): string {
  if (status === "complete") return "Complete known total";
  if (status === "estimated") return "Estimated total";
  if (status === "incomplete") return "Incomplete total";
  return "Unknown total";
}

export interface ProjectBlueprintViewProps {
  project: EngineeringProject;
  onOpenStudio?: (focus?: { instanceIds?: string[]; issueId?: string | null }) => void;
  onOpenSimulation?: (type?: StudioSimulationType, runId?: string) => void;
  onSaveDesignRevision?: (label: string) => Promise<{ saved: boolean; error?: string }>;
}

export function ProjectBlueprintView({
  project,
  onOpenStudio,
  onOpenSimulation,
  onSaveDesignRevision,
}: ProjectBlueprintViewProps) {
  const [selectedInstanceId, setSelectedInstanceId] = useState<string | null>(null);
  const [revisionLabel, setRevisionLabel] = useState("");
  const [savingRevision, setSavingRevision] = useState(false);
  const [revisionError, setRevisionError] = useState<string | null>(null);
  const [revisionNotice, setRevisionNotice] = useState<string | null>(null);
  const [compareFromId, setCompareFromId] = useState("");
  const [compareToId, setCompareToId] = useState("");
  const [inspectedRevisionId, setInspectedRevisionId] = useState<string | null>(null);

  const studioDesign = useMemo(
    () => normalizeStudioDesign(project.studioDesign, project.id),
    [project.studioDesign, project.id],
  );
  const bom = useMemo(() => buildProjectBom(project), [project]);
  const specs = useMemo(() => deriveDesignSpecs(project), [project]);
  const revisions = useMemo(
    () => normalizeDesignRevisions(project.designRevisions, project.id),
    [project.designRevisions, project.id],
  );
  const changeHistory = useMemo(
    () => normalizeDesignChangeHistory(project.designChangeHistory),
    [project.designChangeHistory],
  );
  const simulationRuns = useMemo(
    () => normalizeStudioSimulationRuns(project.studioSimulationRuns),
    [project.studioSimulationRuns],
  );
  const latestSimulationRuns = useMemo(
    () =>
      latestRunPerType(simulationRuns)
        .filter((entry): entry is { type: StudioSimulationType; run: NonNullable<typeof entry.run> } => entry.run != null)
        .sort((a, b) => b.run.createdAt.localeCompare(a.run.createdAt)),
    [simulationRuns],
  );
  const blueprintSimulationDesign = useMemo(
    () =>
      studioDesign
        ? {
            id: studioDesign.id,
            revision: studioDesign.revision,
            updatedAt: studioDesign.updatedAt,
            components: studioDesign.components,
            connections: studioDesign.connections ?? [],
          }
        : null,
    [studioDesign],
  );
  const studioAnalysis = useMemo(() => {
    if (!studioDesign) return null;
    try {
      return analyzeStudioDesign(studioDocumentOf(studioDesign));
    } catch {
      return null;
    }
  }, [studioDesign]);

  const blueprint = project.blueprint;
  if (!blueprint) return null;

  const feasibility = project.feasibility;
  const compatibility = project.compatibility;
  const buildBlueprint = project.buildBlueprint;
  const components = blueprint.components;
  const subsystems = blueprint.subsystems;
  const connections = compatibility?.connections ?? [];
  const missingTools = feasibility?.resourceAssessment.missingTools ?? [];
  const missingMaterials = feasibility?.resourceAssessment.missingMaterials ?? [];
  const missingSoftware = feasibility?.resourceAnalysis?.missingSoftware ?? [];
  const knownCost = bom.knownCostUsd;
  const availableBudget = bom.budget.limitUsd;
  const remainingBudget = bom.budget.remainingUsd;
  const overrunAmount = bom.budget.overBudgetUsd ?? 0;
  const unknownCosts = bom.unknownCostItemNames;
  let sourcedCatalogCost = 0;
  let aiEstimatedCost = 0;
  for (const line of bom.lines) {
    if (line.totalCostUsd == null) continue;
    if (line.costStatus === "known") sourcedCatalogCost += line.totalCostUsd;
    else aiEstimatedCost += line.totalCostUsd;
  }
  const componentCount = studioDesign ? studioDesign.components.length : components.length;
  const designName = studioDesign?.name ?? `${project.title} — blueprint assembly`;
  const designDescription = project.description || blueprint.objective;
  const dimensionsLabel = bom.dimensionsCm
    ? `${bom.dimensionsCm.x} × ${bom.dimensionsCm.y} × ${bom.dimensionsCm.z} cm`
    : studioDesign
      ? "Unknown"
      : "Not calculated";
  const validationLabel = studioAnalysis
    ? studioAnalysis.status === "pass"
      ? "Passed"
      : studioAnalysis.status === "warning"
        ? "Warnings"
        : studioAnalysis.status === "fail"
          ? "Failed checks"
          : "Unknown checks"
    : compatibility
      ? compatibility.summary.incompatible > 0
        ? "Failed checks"
        : compatibility.summary.unknown > 0
          ? "Unknown checks"
          : compatibility.summary.conditional > 0
            ? "Warnings"
            : "Passed"
      : "Not run";
  const validationTone =
    validationLabel === "Passed"
      ? "text-ok"
      : validationLabel === "Failed checks"
        ? "text-danger"
        : validationLabel === "Warnings" || validationLabel === "Unknown checks"
          ? "text-warn"
          : "text-ink";
  const lastChange = changeHistory[changeHistory.length - 1] ?? null;
  const safetyKeys = new Set(blueprint.safetyNotes.map((note) => note.trim().toLowerCase()));
  const constraints = unique([
    ...(buildBlueprint?.overview.keyConstraints ?? []),
    ...(project.engineeringAnalysis?.requirements.knownConstraints ?? []),
  ]).filter((constraint) => !safetyKeys.has(constraint.toLowerCase()));
  const safetyBadge =
    blueprint.safetyStatus === "supervision-advised"
      ? { label: "Qualified supervision advised", tone: "warn" as const }
      : blueprint.safetyStatus === "restricted"
        ? { label: "Restricted", tone: "danger" as const }
        : { label: "Standard safety review", tone: "ok" as const };
  const totalTasks = buildBlueprint?.tasks.length ?? 0;
  const completedTasks =
    buildBlueprint?.tasks.filter((task) => task.status === "completed").length ?? 0;
  const unresolvedIssues: Array<{
    id: string;
    status: "fail" | "warning" | "unknown";
    title: string;
    detail: string;
    category: string;
    affectedInstanceIds: string[];
    studioIssueId: string | null;
  }> = studioAnalysis
    ? studioAnalysis.issues
        .filter((issue) => issue.status !== "pass")
        .map((issue) => ({
          id: issue.id,
          status:
            issue.status === "fail"
              ? "fail"
              : issue.status === "warning"
                ? "warning"
                : "unknown",
          title: issue.title,
          detail: issue.suggestedAction || issue.explanation,
          category: issue.category,
          affectedInstanceIds: issue.affectedInstanceIds,
          studioIssueId: issue.id,
        }))
    : (compatibility?.results ?? [])
        .filter((result) => result.status !== "compatible")
        .map((result) => ({
          id: result.id,
          status:
            result.status === "incompatible"
              ? "fail"
              : result.status === "unknown"
                ? "unknown"
                : "warning",
          title: result.title,
          detail: result.summary,
          category: result.dimension,
          affectedInstanceIds: result.components.map((component) => component.id),
          studioIssueId: null,
        }));

  const compareFromRevision =
    revisions.find((revision) => revision.id === compareFromId) ?? revisions[0] ?? null;
  const compareToRevision =
    revisions.find((revision) => revision.id === compareToId) ??
    revisions[revisions.length - 1] ??
    null;
  const comparison =
    compareFromRevision &&
    compareToRevision &&
    compareFromRevision.id !== compareToRevision.id
      ? compareDesignRevisions(compareFromRevision, compareToRevision)
      : null;
  const inspectedRevision =
    revisions.find((revision) => revision.id === inspectedRevisionId) ?? null;
  const inspectedBom = inspectedRevision
    ? buildDesignSnapshotBom(inspectedRevision.snapshot)
    : null;
  const instanceNamesById = Object.fromEntries(
    (studioDesign?.components ?? []).map((instance) => [
      instance.id,
      getStudioCatalogComponent(instance.catalogComponentId)?.name ??
        instance.catalogComponentId,
    ]),
  );

  async function submitRevision() {
    if (!onSaveDesignRevision || !studioDesign) return;
    setSavingRevision(true);
    setRevisionError(null);
    setRevisionNotice(null);
    const result = await onSaveDesignRevision(revisionLabel);
    setSavingRevision(false);
    if (result.saved) {
      setRevisionLabel("");
      setRevisionNotice("Design revision saved.");
    } else {
      setRevisionError(result.error ?? "FORGE could not save that design revision.");
    }
  }

  function renderSpecGroup(group: DesignSpecGroup) {
    return (
      <div key={group.id} className="rounded-lg border border-line/80 bg-surface-subtle/50 p-3.5">
        <SectionLabel>{group.title}</SectionLabel>
        <dl className="mt-2 divide-y divide-line/70">
          {group.rows.map((row) => (
            <div key={row.label} className="flex flex-wrap items-start justify-between gap-2 py-1.5">
              <dt className="text-[11px] text-ink-faint">{row.label}</dt>
              <dd
                className={cn(
                  "max-w-[70%] text-right text-[11px] leading-relaxed",
                  row.known ? "text-ink" : "text-warn",
                )}
              >
                {row.value}
                {!row.known && row.value !== "Unknown" ? (
                  <span className="ml-1.5 font-mono text-[10px] text-warn">(unknown/incomplete)</span>
                ) : null}
              </dd>
            </div>
          ))}
        </dl>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <Card className="overflow-hidden rounded-xl">
        <div className="relative border-b border-line bg-[linear-gradient(180deg,rgb(232_121_50/0.045),transparent_160px)] bg-shell/30 p-5 sm:p-6">
          <span aria-hidden className="absolute inset-y-0 left-0 w-[2px] bg-accent" />
          <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
            <div className="max-w-3xl">
              <div className="flex flex-wrap items-center gap-2">
                <SectionLabel className="text-accent">Complete project reference</SectionLabel>
                <span aria-hidden className="text-line-strong">/</span>
                <span className="font-mono text-[10px] text-ink-faint">
                  SPECIFICATION{blueprint ? ` · REV ${buildBlueprint?.revision ?? 1}` : ""}
                </span>
              </div>
              <h2 className="mt-2.5 text-2xl font-semibold tracking-[-0.03em] text-ink sm:text-[28px]">
                Project blueprint
              </h2>
              <p className="mt-1.5 text-sm leading-relaxed text-ink-muted">
                Specifications and design for <span className="text-ink">{project.title}</span>.
              </p>
            </div>
            <div className="flex flex-wrap gap-1.5">
              <Badge tone={safetyBadge.tone}>{safetyBadge.label}</Badge>
            </div>
          </div>

          <div className="mt-4 rounded-lg border border-line/80 bg-surface-subtle/60 px-3 py-2.5">
            <p className="mb-1.5 font-mono text-[10px] font-medium uppercase tracking-[0.1em] text-ink-faint">
              Evidence and confidence labels
            </p>
            <EvidenceLegend />
          </div>

          <nav aria-label="Blueprint sections" className="mt-4 flex flex-wrap gap-1">
            {[
              ["blueprint-overview", "Overview"],
              ["blueprint-materials", "Components & BOM"],
              ["blueprint-budget", "Budget"],
              ["blueprint-specs", "Specifications"],
              ["blueprint-simulations", "Simulations"],
              ["blueprint-issues", "Issues"],
              ["blueprint-revisions", "Revisions"],
              ["blueprint-tools", "Tools"],
              ["blueprint-constraints", "Constraints"],
              ["blueprint-architecture", "Architecture"],
              ["blueprint-assumptions", "Assumptions"],
            ].map(([id, label], index) => (
              <a
                key={id}
                href={`#${id}`}
                className="rounded-md border border-transparent px-2 py-1 font-mono text-[10.5px] text-ink-faint transition-colors hover:border-line hover:bg-surface-raised/60 hover:text-ink"
              >
                {String(index + 1).padStart(2, "0")} {label}
              </a>
            ))}
          </nav>

          <div className="mt-5 grid gap-3 lg:grid-cols-3">
            <div className="rounded-lg border border-line/80 bg-surface/85 p-4 lg:col-span-2">
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <SectionLabel>Objective</SectionLabel>
                  <p className="mt-1.5 text-sm leading-relaxed text-ink">
                    {project.objective || blueprint.objective}
                  </p>
                </div>
                <div>
                  <SectionLabel>Desired outcome</SectionLabel>
                  <p className="mt-1.5 text-sm leading-relaxed text-ink">
                    {project.desiredOutcome || buildBlueprint?.overview.expectedFinalOutcome || "Not set."}
                  </p>
                </div>
              </div>
              <div className="mt-4 border-t border-line pt-3">
                <SectionLabel>System overview</SectionLabel>
                <p className="mt-1.5 text-xs leading-relaxed text-ink-muted">
                  {blueprint.systemOverview}
                </p>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <Stat
                label="Known cost"
                value={formatUsd(knownCost)}
                hint={
                  unknownCosts.length > 0
                    ? `${unknownCosts.length} cost unknown`
                    : sourcedCatalogCost > 0
                      ? "Catalog prices + estimates"
                      : "AI estimates only"
                }
              />
              <Stat
                label="Budget"
                value={availableBudget != null ? formatUsd(availableBudget) : "Not set"}
                tone={
                  availableBudget == null
                    ? "text-ink"
                    : overrunAmount > 0
                      ? "text-danger"
                      : "text-ok"
                }
                hint={
                  overrunAmount > 0
                    ? `${formatUsd(overrunAmount)} over`
                    : remainingBudget != null
                      ? `${formatUsd(remainingBudget)} left`
                      : undefined
                }
              />
              <Stat
                label="Build tasks"
                value={totalTasks > 0 ? `${completedTasks}/${totalTasks}` : "No plan"}
                hint={buildBlueprint ? `Revision ${buildBlueprint.revision}` : "Generate build plan"}
              />
              <Stat
                label="Time estimate"
                value={
                  blueprint.estimatedTotalHours != null
                    ? formatHours(blueprint.estimatedTotalHours)
                    : "Not set"
                }
                hint={
                  project.availableTime.totalHours != null
                    ? `${formatHours(project.availableTime.totalHours)} available`
                    : undefined
                }
              />
            </div>
          </div>
        </div>
      </Card>

      <Card id="blueprint-overview" className="scroll-mt-24">
        <CardHeader className="pb-3 sm:pb-3">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-accent/30 bg-accent/10 text-accent">
                <Box className="h-4 w-4" aria-hidden />
              </span>
              <div>
                <CardTitle>Design overview</CardTitle>
                <p className="mt-1 text-xs leading-relaxed text-ink-muted">
                  {designDescription}
                </p>
              </div>
            </div>
            {onOpenStudio ? (
              <Button size="sm" variant="primary" onClick={() => onOpenStudio()}>
                Edit in 3D Studio
              </Button>
            ) : null}
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            <Stat label="Project" value={project.title} />
            <Stat label="Design" value={designName} />
            <Stat label="Placed components" value={String(componentCount)} />
            <Stat
              label="Known mass"
              value={formatMassG(bom.knownMassG)}
              tone={bom.unknownMassCount > 0 ? "text-warn" : "text-ink"}
              hint={
                bom.unknownMassCount > 0
                  ? `Incomplete: ${bom.unknownMassCount} item${bom.unknownMassCount === 1 ? "" : "s"} without mass`
                  : bom.componentCount === 0
                    ? "No components placed"
                    : "All placed components have mass data"
              }
            />
            <Stat
              label="Known cost"
              value={formatUsd(bom.knownCostUsd)}
              tone={bom.unknownCostCount > 0 ? "text-warn" : "text-ink"}
              hint={
                bom.unknownCostCount > 0
                  ? `Incomplete: ${bom.unknownCostCount} item${bom.unknownCostCount === 1 ? "" : "s"} without price`
                  : totalStatusLabel(bom.totalCostStatus)
              }
            />
            <Stat label="Overall dimensions" value={dimensionsLabel} />
            <Stat label="Validation" value={validationLabel} tone={validationTone} />
            <Stat
              label="Last design change"
              value={lastChange ? `Revision ${lastChange.revision}` : "No changes yet"}
              hint={lastChange ? lastChange.title : undefined}
            />
          </div>
          {bom.budget.overBudget ? (
            <Alert tone="warn" role="alert" title="Assembly exceeds the project budget">
              {bom.budget.message}
            </Alert>
          ) : null}

          <div className="border-t border-line pt-3.5">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <SectionLabel>Assembly preview</SectionLabel>
              {studioDesign && studioDesign.components.length > 0 ? (
                <span className="text-[11px] text-ink-faint">
                  Read-only view of the saved 3D Studio assembly. Select a part to inspect it.
                </span>
              ) : null}
            </div>
            {studioDesign && studioDesign.components.length > 0 ? (
              <StudioBlueprintPreview
                design={studioDesign}
                selectedInstanceId={selectedInstanceId}
                onSelectInstance={setSelectedInstanceId}
              />
            ) : (
              <div className="rounded-md border border-dashed border-line bg-surface-subtle/60 px-3 py-4 text-xs leading-relaxed text-ink-muted">
                {studioDesign
                  ? "The saved 3D Studio assembly is empty. Add components in Studio to populate the preview, BOM, and tasks."
                  : "This project has no saved 3D Studio assembly yet. The components below come from the earlier blueprint list until you save an assembly in Studio."}
                {onOpenStudio ? (
                  <div className="mt-2.5">
                    <Button size="sm" variant="secondary" onClick={() => onOpenStudio()}>
                      Open 3D Studio
                    </Button>
                  </div>
                ) : null}
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-4 lg:grid-cols-12">
        <Card id="blueprint-materials" className="min-w-0 scroll-mt-24 lg:col-span-7">
          <CardHeader className="pb-3 sm:pb-3">
            <div className="flex items-start gap-2.5">
              <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-accent/30 bg-accent/10 text-accent">
                <Cpu className="h-4 w-4" aria-hidden />
              </span>
              <div>
                <CardTitle>Components &amp; materials</CardTitle>
                <p className="mt-1 text-xs leading-relaxed text-ink-muted">
                  Bill of Materials derived from the assembly, with quantities, cost sources, and confidence labels.
                </p>
              </div>
            </div>
            <Badge tone="outline">
              {bom.lines.length} types · {componentCount} placed
            </Badge>
          </CardHeader>
          <CardContent className="space-y-4">
            <BlueprintBomPanel
              bom={bom}
              design={studioDesign}
              selectedInstanceId={selectedInstanceId}
              onSelectInstance={setSelectedInstanceId}
              onLocateInStudio={
                onOpenStudio
                  ? (instanceIds, issueId) => onOpenStudio({ instanceIds, issueId })
                  : undefined
              }
            />

            <div className="border-t border-line pt-3.5">
              <SectionLabel>Component evidence &amp; sources</SectionLabel>
              <ul className="mt-2 space-y-2">
                {bom.lines.map((line) => {
                  const catalog = getCatalogComponent(line.catalogComponentId);
                  const evidence = catalog
                    ? catalogEvidenceConfidence(
                        catalog.verificationStatus,
                        catalog.sources.length > 0,
                      )
                    : "unknown";
                  const primarySource = catalog?.sources[0] ?? null;
                  const sourceCount = catalog?.sources.length ?? 0;
                  return (
                    <li
                      key={line.catalogComponentId ?? line.name}
                      className="rounded-md border border-line bg-surface-subtle/60 px-3 py-2.5 text-[11px] leading-relaxed text-ink-muted"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-xs font-medium text-ink">
                          {line.name}
                          {line.quantity > 1 ? (
                            <span className="ml-1.5 font-mono text-[10px] font-normal text-ink-faint">
                              ×{line.quantity}
                            </span>
                          ) : null}
                        </p>
                        <EvidenceLabelBadge
                          label={evidence}
                          detail={
                            catalog
                              ? catalog.verificationNotes[0] ??
                                `${sourceCount} recorded catalog source${sourceCount === 1 ? "" : "s"}.`
                              : "No catalog link; details come from blueprint data."
                          }
                        />
                      </div>
                      {catalog ? (
                        <div className="mt-1.5 space-y-1">
                          <p>
                            <span className="font-medium text-ink">Price source:</span>{" "}
                            {catalog.estimatedCostUsd != null
                              ? `${formatUsd(catalog.estimatedCostUsd)} catalog reference${catalog.costNote ? ` — ${catalog.costNote}` : ""}`
                              : "No verified catalog price recorded; no price is invented."}
                          </p>
                          {primarySource ? (
                            <p>
                              <span className="font-medium text-ink">Specification source:</span>{" "}
                              {primarySource.url ? (
                                <a
                                  href={primarySource.url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="text-info underline decoration-info/40 underline-offset-2 hover:text-ink"
                                >
                                  {formatSourceLine(primarySource)}
                                </a>
                              ) : (
                                formatSourceLine(primarySource)
                              )}
                              {sourceCount > 1 ? ` · +${sourceCount - 1} more in catalog` : ""}
                            </p>
                          ) : (
                            <p className="text-warn">
                              No verifiable source recorded for this catalog part. Treat its specifications as unknown.
                            </p>
                          )}
                        </div>
                      ) : (
                        <p className="mt-1.5 text-warn">
                          Price source: No verifiable source recorded. Specification source: No
                          verifiable source recorded. Specifications and cost come from
                          AI-generated blueprint data; treat them as unverified until you link a
                          catalog part or check the datasheet.
                          {line.costNote ? ` Cost basis: ${line.costNote}` : ""}
                        </p>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>

            <div className="border-t border-line pt-3.5">
              <SectionLabel>Materials</SectionLabel>
              <div className="mt-2">
                <ChipGroup
                  items={blueprint.requiredMaterials}
                  empty="No materials listed for this project."
                  missing={missingMaterials}
                />
              </div>
            </div>
          </CardContent>
        </Card>

        <Card id="blueprint-budget" className="min-w-0 scroll-mt-24 lg:col-span-5">
          <CardHeader className="pb-3 sm:pb-3">
            <div className="flex items-start gap-2.5">
              <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-info/30 bg-info-soft/50 text-info">
                <ListChecks className="h-4 w-4" aria-hidden />
              </span>
              <div>
                <CardTitle>Budget &amp; estimated costs</CardTitle>
                <p className="mt-1 text-xs leading-relaxed text-ink-muted">
                  Catalog reference prices where sourced, AI estimates where unlinked. Not live supplier quotes.
                </p>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  <EvidenceLabelBadge label="estimated" detail="Totals combine sourced catalog reference prices and AI cost estimates." />
                  <EvidenceLabelBadge label="verified" detail="Sourced catalog reference prices used in the total." />
                  <EvidenceLabelBadge label="unknown" detail="Components without a recorded price are excluded from the total." />
                </div>
              </div>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-2 gap-2">
              <Stat
                label="Known assembly cost"
                value={formatUsd(knownCost)}
                tone={bom.unknownCostCount > 0 ? "text-warn" : "text-ink"}
                hint={totalStatusLabel(bom.totalCostStatus)}
              />
              <Stat
                label="Project budget"
                value={availableBudget != null ? formatUsd(availableBudget) : "Not set"}
              />
              <Stat
                label={overrunAmount > 0 ? "Over budget" : "Remaining budget"}
                value={
                  overrunAmount > 0
                    ? formatUsd(overrunAmount)
                    : remainingBudget != null
                      ? formatUsd(remainingBudget)
                      : "—"
                }
                tone={overrunAmount > 0 ? "text-danger" : remainingBudget != null ? "text-ok" : "text-ink"}
              />
              <Stat
                label="Unknown cost items"
                value={String(unknownCosts.length)}
                tone={unknownCosts.length > 0 ? "text-warn" : "text-ok"}
              />
            </div>
            {bom.budget.overBudget ? (
              <Alert tone="warn" role="alert" title="Assembly exceeds the project budget">
                {bom.budget.message} The budget limit and placed components were not changed.
              </Alert>
            ) : availableBudget != null ? (
              <p className="text-xs leading-relaxed text-ink-muted">{bom.budget.message}</p>
            ) : (
              <p className="text-xs leading-relaxed text-ink-muted">{bom.budget.message}</p>
            )}
            {availableBudget != null && availableBudget > 0 ? (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px] text-ink-muted">
                  <span>
                    {overrunAmount > 0
                      ? "Budget used by known assembly cost (over 100%)"
                      : "Budget used by known assembly cost"}
                  </span>
                  <span className="font-mono text-ink-faint">
                    {Math.round((knownCost / availableBudget) * 100)}%
                  </span>
                </div>
                <Progress
                  value={Math.min(100, Math.round((knownCost / availableBudget) * 100))}
                  label="Assembly budget used"
                  className="h-1.5"
                />
              </div>
            ) : null}
            {knownCost > 0 ? (
              <div className="grid grid-cols-2 gap-2 rounded-md border border-line bg-surface/70 px-3 py-2 text-[11px]">
                <div>
                  <p className="flex items-center gap-1.5 text-ink-faint">
                    Verified catalog prices <EvidenceLabelBadge label="verified" />
                  </p>
                  <p className="mt-0.5 font-mono text-ink">{formatUsd(sourcedCatalogCost)}</p>
                </div>
                <div>
                  <p className="flex items-center gap-1.5 text-ink-faint">
                    Estimated / unverified prices <EvidenceLabelBadge label="estimated" />
                  </p>
                  <p className="mt-0.5 font-mono text-ink">{formatUsd(aiEstimatedCost)}</p>
                </div>
              </div>
            ) : null}
            {unknownCosts.length > 0 ? (
              <p className="flex items-start gap-2 rounded-md border border-warn/25 bg-warn-soft/25 px-3 py-2 text-[11px] leading-relaxed text-ink-muted">
                <CircleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warn" aria-hidden />
                <span>
                  No catalog price is recorded for {unknownCosts.join(", ")}. The known total leaves
                  these items out and is marked incomplete.
                </span>
              </p>
            ) : null}
            <p className="text-[11px] leading-relaxed text-ink-faint">
              The budget limit is a project constraint. The assembly cost is derived from the saved
              design; adding parts never changes the limit or automatically removes components.
            </p>
          </CardContent>
        </Card>

        <Card id="blueprint-tools" className="min-w-0 scroll-mt-24 lg:col-span-5">
          <CardHeader className="pb-3 sm:pb-3">
            <div className="flex items-start gap-2.5">
              <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-line-strong bg-surface-raised text-ink-muted">
                <Wrench className="h-4 w-4" aria-hidden />
              </span>
              <div>
                <CardTitle>Tools &amp; equipment</CardTitle>
                <p className="mt-1 text-xs leading-relaxed text-ink-muted">
                  Tools, software, and skills needed to build and test the project.
                </p>
              </div>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <div>
              <SectionLabel>Required tools</SectionLabel>
              <div className="mt-2">
                <ChipGroup
                  items={blueprint.requiredTools}
                  empty="No special tools required."
                  missing={missingTools}
                />
              </div>
            </div>
            <div className="grid gap-3 border-t border-line pt-3.5 sm:grid-cols-2">
              <div>
                <SectionLabel>Software</SectionLabel>
                <div className="mt-2">
                  <ChipGroup
                    items={blueprint.requiredSoftware ?? []}
                    empty="None listed."
                    missing={missingSoftware}
                  />
                </div>
              </div>
              <div>
                <SectionLabel>Skills</SectionLabel>
                <div className="mt-2">
                  <ChipGroup items={blueprint.requiredSkills} empty="None listed." />
                </div>
              </div>
            </div>
            {feasibility?.resourceAssessment.summary ? (
              <p className="border-t border-line pt-3 text-xs leading-relaxed text-ink-muted">
                {feasibility.resourceAssessment.summary}
              </p>
            ) : null}
          </CardContent>
        </Card>

        <Card id="blueprint-constraints" className="min-w-0 scroll-mt-24 lg:col-span-7">
          <CardHeader className="pb-3 sm:pb-3">
            <div className="flex items-start gap-2.5">
              <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-danger/25 bg-danger-soft/40 text-danger">
                <ShieldExclamationPoint className="h-4 w-4" aria-hidden />
              </span>
              <div>
                <CardTitle>Constraints &amp; safety</CardTitle>
                <p className="mt-1 text-xs leading-relaxed text-ink-muted">
                  Limits, safety notes, and known risks to check before building.
                </p>
              </div>
            </div>
            <Badge tone={safetyBadge.tone}>{safetyBadge.label}</Badge>
          </CardHeader>
          <CardContent className="space-y-4">
            <div>
              <SectionLabel>Engineering constraints</SectionLabel>
              {constraints.length > 0 ? (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {constraints.map((constraint) => (
                    <Badge key={constraint} tone="neutral" className="normal-case tracking-normal">
                      {constraint}
                    </Badge>
                  ))}
                </div>
              ) : (
                <p className="mt-1.5 text-xs text-ink-faint">No extra constraints recorded.</p>
              )}
            </div>
            <div className="grid gap-3 border-t border-line pt-3.5 sm:grid-cols-2">
              <div>
                <SectionLabel>Safety notes</SectionLabel>
                {blueprint.safetyNotes.length > 0 ? (
                  <ul className="mt-2 space-y-1.5">
                    {blueprint.safetyNotes.slice(0, 5).map((note) => (
                      <li key={note} className="flex items-start gap-2 text-xs leading-relaxed text-ink-muted">
                        <ShieldExclamationPoint className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warn" aria-hidden />
                        <span>{note}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-1.5 text-xs text-ink-faint">No safety notes recorded.</p>
                )}
              </div>
              <div>
                <SectionLabel>Technical risks</SectionLabel>
                {blueprint.technicalRisks.length > 0 ? (
                  <ul className="mt-2 space-y-2">
                    {blueprint.technicalRisks.slice(0, 3).map((risk) => (
                      <li key={risk.title} className="text-xs leading-relaxed text-ink-muted">
                        <span className="font-medium text-ink">{risk.title}</span>
                        <span className="text-ink-faint"> · {risk.severity}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-1.5 text-xs text-ink-faint">No technical risks listed.</p>
                )}
              </div>
            </div>
            {buildBlueprint?.overview.intendedCapabilities.length ? (
              <div className="border-t border-line pt-3.5">
                <SectionLabel>Intended capabilities</SectionLabel>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {buildBlueprint.overview.intendedCapabilities.slice(0, 6).map((capability) => (
                    <Badge key={capability} tone="outline" className="normal-case tracking-normal">
                      {capability}
                    </Badge>
                  ))}
                </div>
              </div>
            ) : null}
          </CardContent>
        </Card>
      </div>

      <Card id="blueprint-specs" className="scroll-mt-24">
        <CardHeader className="pb-3 sm:pb-3">
          <div className="flex items-start gap-2.5">
            <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-info/30 bg-info-soft/40 text-info">
              <Activity className="h-4 w-4" aria-hidden />
            </span>
            <div>
              <CardTitle>Engineering specifications</CardTitle>
              <p className="mt-1 text-xs leading-relaxed text-ink-muted">
                Derived from the current assembly and linked catalog specifications. Only groups
                relevant to this project are shown; missing values stay labeled unknown.
              </p>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <div className="grid gap-3 md:grid-cols-2">
            {specs.map((group) => renderSpecGroup(group))}
          </div>
        </CardContent>
      </Card>

      <Card id="blueprint-simulations" className="scroll-mt-24">
        <CardHeader className="pb-3 sm:pb-3">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-accent/30 bg-accent/10 text-accent">
                <FlaskConical className="h-4 w-4" aria-hidden />
              </span>
              <div>
                <CardTitle>Simulation summary</CardTitle>
                <p className="mt-1 text-xs leading-relaxed text-ink-muted">
                  Latest saved deterministic Studio simulations by type. Results stay linked to the
                  design revision tested; design changes mark older results outdated instead of
                  overwriting them.
                </p>
              </div>
            </div>
            <Badge tone={latestSimulationRuns.some((entry) => isRunOutdated(entry.run, blueprintSimulationDesign)) ? "warn" : "outline"}>
              {simulationRuns.length} saved
            </Badge>
          </div>
        </CardHeader>
        <CardContent className="space-y-2.5">
          {latestSimulationRuns.length === 0 ? (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-dashed border-line-strong bg-surface-subtle/50 px-3 py-2.5">
              <p className="text-xs leading-relaxed text-ink-muted">
                No saved simulations yet. Open Studio → Simulate to test the current assembly.
              </p>
              {onOpenSimulation || onOpenStudio ? (
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() =>
                    onOpenSimulation
                      ? onOpenSimulation()
                      : onOpenStudio?.({ instanceIds: [], issueId: null })
                  }
                >
                  Open Studio Simulate
                </Button>
              ) : null}
            </div>
          ) : (
            <ul className="space-y-2">
              {latestSimulationRuns.map(({ type, run }) => {
                const outdated = isRunOutdated(run, blueprintSimulationDesign);
                return (
                  <li
                    key={type}
                    data-testid={`blueprint-simulation-${type}`}
                    data-simulation-outdated={outdated ? "true" : "false"}
                    className={cn(
                      "rounded-md border px-3 py-2.5",
                      outdated
                        ? "border-warn/35 bg-warn-soft/20"
                        : "border-line bg-surface-subtle/55",
                    )}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-xs font-semibold text-ink">
                            {STUDIO_SIMULATION_TYPE_LABELS[type]}
                          </span>
                          <span className="font-mono text-[10px] text-ink-faint">
                            Rev {run.designRevision} tested
                          </span>
                          <Badge tone={run.status === "limited" ? "warn" : "outline"}>
                            {run.status === "limited" ? "Limited" : "Completed"}
                          </Badge>
                          {outdated ? <Badge tone="warn">Outdated</Badge> : <Badge tone="ok">Current</Badge>}
                        </div>
                        <p className="mt-1 text-xs text-ink">{simulationKeyResult(run)}</p>
                        <p className="mt-0.5 text-[11px] text-ink-muted">
                          {run.scenarioName ?? "Custom scenario"} · {formatDate(run.createdAt)}
                        </p>
                        {outdated ? (
                          <p className="mt-1 text-[11px] font-medium text-warn">
                            Design changed since this simulation. These results describe design
                            revision {run.designRevision} and are not current.
                          </p>
                        ) : null}
                        {run.warnings.length > 0 ? (
                          <ul className="mt-1 space-y-0.5 text-[11px] leading-relaxed text-ink-muted">
                            {run.warnings.slice(0, 2).map((warning) => (
                              <li key={warning}>· {warning}</li>
                            ))}
                            {run.warnings.length > 2 ? (
                              <li>· +{run.warnings.length - 2} more warning(s) in the result.</li>
                            ) : null}
                          </ul>
                        ) : (
                          <p className="mt-1 text-[11px] text-ink-faint">No warnings reported.</p>
                        )}
                      </div>
                      {onOpenSimulation || onOpenStudio ? (
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() =>
                            onOpenSimulation
                              ? onOpenSimulation(type, run.id)
                              : onOpenStudio?.({ instanceIds: [], issueId: null })
                          }
                        >
                          Open simulation results
                        </Button>
                      ) : null}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card id="blueprint-issues" className="scroll-mt-24">
        <CardHeader className="pb-3 sm:pb-3">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-warn/30 bg-warn-soft/40 text-warn">
                <CircleAlert className="h-4 w-4" aria-hidden />
              </span>
              <div>
                <CardTitle>Design issues</CardTitle>
                <p className="mt-1 text-xs leading-relaxed text-ink-muted">
                  {studioAnalysis
                    ? "Unresolved Studio validation findings. Open an issue to locate its components in Studio."
                    : "Compatibility findings for the earlier component list. Save a Studio assembly for full spatial and connection validation."}
                </p>
              </div>
            </div>
            <Badge tone={unresolvedIssues.some((issue) => issue.status === "fail") ? "danger" : unresolvedIssues.length > 0 ? "warn" : "ok"}>
              {unresolvedIssues.length} unresolved
            </Badge>
          </div>
        </CardHeader>
        <CardContent className="space-y-2.5">
          {unresolvedIssues.length === 0 ? (
            <p className="flex items-center gap-1.5 rounded-md border border-ok/25 bg-ok-soft/25 px-3 py-2.5 text-xs text-ink-muted">
              <CircleCheck className="h-3.5 w-3.5 text-ok" aria-hidden />
              No unresolved design issues in the current validation.
            </p>
          ) : (
            <ul className="space-y-2">
              {unresolvedIssues.slice(0, 12).map((issue) => {
                const statusLabel =
                  issue.status === "fail"
                    ? "Failure"
                    : issue.status === "warning"
                      ? "Warning"
                      : "Unknown";
                return (
                  <li
                    key={issue.id}
                    className="flex flex-wrap items-start justify-between gap-2 rounded-md border border-line bg-surface-subtle/60 px-3 py-2.5"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge tone={issue.status === "fail" ? "danger" : issue.status === "warning" ? "warn" : "neutral"}>
                          {statusLabel}
                        </Badge>
                        <span className="text-xs font-medium text-ink">{issue.title}</span>
                        <span className="font-mono text-[10px] text-ink-faint">{issue.category}</span>
                      </div>
                      <p className="mt-1 text-[11px] leading-relaxed text-ink-muted">{issue.detail}</p>
                      {issue.affectedInstanceIds.length > 0 ? (
                        <p className="mt-1 text-[10px] text-ink-faint">
                          Affected components:{" "}
                          {issue.affectedInstanceIds
                            .map((id) => instanceNamesById[id] ?? id)
                            .join(", ")}
                        </p>
                      ) : null}
                    </div>
                    {onOpenStudio && issue.affectedInstanceIds.length > 0 ? (
                      <Button
                        size="sm"
                        variant="secondary"
                        className="min-h-8"
                        onClick={() =>
                          onOpenStudio({
                            instanceIds: issue.affectedInstanceIds,
                            issueId: issue.studioIssueId,
                          })
                        }
                      >
                        Locate in Studio
                      </Button>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card id="blueprint-revisions" className="scroll-mt-24">
        <CardHeader className="pb-3 sm:pb-3">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-line-strong bg-surface-raised text-ink-muted">
                <History className="h-4 w-4" aria-hidden />
              </span>
              <div>
                <CardTitle>Design revisions</CardTitle>
                <p className="mt-1 text-xs leading-relaxed text-ink-muted">
                  Meaningful assembly changes create snapshots. Minor position drags do not create
                  new revisions. Save a named revision whenever you want a checkpoint.
                </p>
              </div>
            </div>
            <Badge tone="outline">{revisions.length} saved</Badge>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          {studioDesign ? (
            <form
              className="flex flex-wrap items-end gap-2 rounded-md border border-line bg-surface-subtle/60 p-3"
              onSubmit={(event) => {
                event.preventDefault();
                void submitRevision();
              }}
            >
              <div className="min-w-[200px] flex-1">
                <label htmlFor="blueprint-revision-label" className="block text-[11px] font-medium text-ink-muted">
                  Revision label (optional)
                </label>
                <input
                  id="blueprint-revision-label"
                  value={revisionLabel}
                  maxLength={120}
                  onChange={(event) => setRevisionLabel(event.target.value)}
                  placeholder="For example: Motor replacement"
                  className="mt-1 min-h-9 w-full rounded-md border border-line bg-surface px-2.5 text-xs text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
                />
              </div>
              <Button
                type="submit"
                size="sm"
                loading={savingRevision}
                disabled={!onSaveDesignRevision || savingRevision}
              >
                Save revision
              </Button>
              {revisionError ? (
                <p role="alert" className="basis-full text-[11px] text-danger">
                  {revisionError}
                </p>
              ) : null}
              {revisionNotice ? (
                <p role="status" className="basis-full text-[11px] text-ok">
                  {revisionNotice}
                </p>
              ) : null}
            </form>
          ) : (
            <p className="rounded-md border border-dashed border-line px-3 py-2.5 text-xs text-ink-faint">
              Open 3D Studio and save an assembly to start design revisions.
            </p>
          )}

          {revisions.length === 0 ? (
            <p className="text-xs leading-relaxed text-ink-faint">
              No design revisions saved yet. The first meaningful Studio save creates one.
            </p>
          ) : (
            <>
              <ul className="space-y-2">
                {[...revisions].reverse().map((revision) => (
                  <li
                    key={revision.id}
                    className="flex flex-wrap items-start justify-between gap-2 rounded-md border border-line bg-surface-subtle/60 px-3 py-2.5"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-medium text-ink">
                        Version {revision.revision} — {revision.label}
                      </p>
                      <p className="mt-0.5 text-[11px] leading-relaxed text-ink-muted">
                        {revision.description || "Design update."}
                      </p>
                      <p className="mt-1 font-mono text-[10px] text-ink-faint">
                        {formatDate(revision.createdAt)} · {revision.summary.componentCount} components ·{" "}
                        {formatMassG(revision.summary.knownMassG)}
                        {revision.summary.unknownMassCount > 0 ? " known (incomplete)" : ""} ·{" "}
                        {formatUsd(revision.summary.knownCostUsd)}
                        {revision.summary.unknownCostCount > 0 ? " known (incomplete)" : ""}
                      </p>
                    </div>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="min-h-8"
                      onClick={() =>
                        setInspectedRevisionId((current) =>
                          current === revision.id ? null : revision.id,
                        )
                      }
                    >
                      {inspectedRevisionId === revision.id ? "Hide" : "Inspect"}
                    </Button>
                  </li>
                ))}
              </ul>

              {inspectedRevision && inspectedBom ? (
                <div className="rounded-md border border-line bg-surface-subtle/50 p-3">
                  <p className="text-xs font-medium text-ink">
                    Version {inspectedRevision.revision} snapshot — {inspectedRevision.label}
                  </p>
                  <ul className="mt-2 grid gap-1 sm:grid-cols-2">
                    {inspectedBom.lines.map((line) => (
                      <li key={line.catalogComponentId ?? line.name} className="text-[11px] text-ink-muted">
                        {line.quantity} × {line.name}
                      </li>
                    ))}
                  </ul>
                  <p className="mt-2 text-[11px] text-ink-faint">
                    Connections: {inspectedRevision.snapshot.connections.length} · Mass:{" "}
                    {formatMassG(inspectedBom.knownMassG)} · Cost: {formatUsd(inspectedBom.knownCostUsd)}
                  </p>
                </div>
              ) : null}

              {revisions.length >= 2 ? (
                <div className="rounded-md border border-line bg-surface-subtle/60 p-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <GitCompareArrows className="h-4 w-4 text-ink-faint" aria-hidden />
                    <p className="text-xs font-medium text-ink">Compare revisions</p>
                    <label className="ml-auto flex items-center gap-1.5 text-[11px] text-ink-muted">
                      From
                      <select
                        aria-label="Compare from revision"
                        value={compareFromRevision?.id ?? ""}
                        onChange={(event) => setCompareFromId(event.target.value)}
                        className="min-h-8 rounded border border-line bg-surface px-1.5 text-[11px] text-ink"
                      >
                        {revisions.map((revision) => (
                          <option key={revision.id} value={revision.id}>
                            Version {revision.revision}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="flex items-center gap-1.5 text-[11px] text-ink-muted">
                      To
                      <select
                        aria-label="Compare to revision"
                        value={compareToRevision?.id ?? ""}
                        onChange={(event) => setCompareToId(event.target.value)}
                        className="min-h-8 rounded border border-line bg-surface px-1.5 text-[11px] text-ink"
                      >
                        {revisions.map((revision) => (
                          <option key={revision.id} value={revision.id}>
                            Version {revision.revision}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                  {comparison ? (
                    <div className="mt-3 grid gap-2 text-[11px] sm:grid-cols-2">
                      <div>
                        <p className="font-mono text-[10px] text-ink-faint">Components added</p>
                        {comparison.added.length > 0 ? (
                          <ul className="mt-0.5 space-y-0.5 text-ink">
                            {comparison.added.map((line) => (
                              <li key={line.catalogComponentId ?? line.name}>
                                + {line.quantity} × {line.name}
                              </li>
                            ))}
                          </ul>
                        ) : (
                          <p className="text-ink-faint">None</p>
                        )}
                      </div>
                      <div>
                        <p className="font-mono text-[10px] text-ink-faint">Components removed</p>
                        {comparison.removed.length > 0 ? (
                          <ul className="mt-0.5 space-y-0.5 text-ink">
                            {comparison.removed.map((line) => (
                              <li key={line.catalogComponentId ?? line.name}>
                                − {line.quantity} × {line.name}
                              </li>
                            ))}
                          </ul>
                        ) : (
                          <p className="text-ink-faint">None</p>
                        )}
                      </div>
                      <div>
                        <p className="font-mono text-[10px] text-ink-faint">Components replaced</p>
                        {comparison.replaced.length > 0 ? (
                          <ul className="mt-0.5 space-y-0.5 text-ink">
                            {comparison.replaced.map((item) => (
                              <li key={item.instanceId}>
                                {item.beforeName} → {item.afterName}
                              </li>
                            ))}
                          </ul>
                        ) : (
                          <p className="text-ink-faint">None</p>
                        )}
                      </div>
                      <div>
                        <p className="font-mono text-[10px] text-ink-faint">Quantity changes</p>
                        {comparison.quantityChanges.length > 0 ? (
                          <ul className="mt-0.5 space-y-0.5 text-ink">
                            {comparison.quantityChanges.map((item) => (
                              <li key={item.catalogComponentId ?? item.name}>
                                {item.name}: {item.before} → {item.after} (
                                {item.delta > 0 ? `+${item.delta}` : item.delta})
                              </li>
                            ))}
                          </ul>
                        ) : (
                          <p className="text-ink-faint">None</p>
                        )}
                      </div>
                      <div className="sm:col-span-2 rounded border border-line bg-surface px-2.5 py-2 font-mono text-[11px] text-ink-muted">
                        Known mass: {formatMassG(comparison.knownMassBeforeG)} →{" "}
                        {formatMassG(comparison.knownMassAfterG)} (
                        {comparison.massDeltaG === 0
                          ? "no change"
                          : `${comparison.massDeltaG > 0 ? "+" : "−"}${Math.abs(Math.round(comparison.massDeltaG * 10) / 10)} g`}
                        )
                        {comparison.massIncompleteAfter ? " · mass incomplete" : ""}
                        <br />
                        Known cost: {formatUsd(comparison.knownCostBeforeUsd)} →{" "}
                        {formatUsd(comparison.knownCostAfterUsd)} (
                        {comparison.costDeltaUsd === 0
                          ? "no change"
                          : `${comparison.costDeltaUsd > 0 ? "+" : "−"}${formatUsd(Math.abs(comparison.costDeltaUsd))}`}
                        )
                        {comparison.costIncompleteAfter ? " · cost incomplete" : ""}
                      </div>
                    </div>
                  ) : (
                    <p className="mt-2 text-[11px] text-ink-faint">
                      Select two different revisions to compare.
                    </p>
                  )}
                </div>
              ) : (
                <p className="text-[11px] text-ink-faint">
                  Save at least two revisions to compare changes.
                </p>
              )}
            </>
          )}

          {changeHistory.length > 0 ? (
            <div className="border-t border-line pt-3">
              <SectionLabel>Recent design changes</SectionLabel>
              <ul className="mt-1.5 space-y-1">
                {changeHistory.slice(-3).reverse().map((change) => (
                  <li key={change.id} className="text-[11px] leading-relaxed text-ink-muted">
                    <span className="font-medium text-ink">Revision {change.revision}:</span>{" "}
                    {change.summary}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </CardContent>
      </Card>

      <Card id="blueprint-architecture" className="scroll-mt-24">
        <CardHeader className="pb-3 sm:pb-3">
          <div className="flex items-start gap-2.5">
            <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-[4px] border border-info/30 bg-info-soft/40 text-info">
              <Network className="h-4 w-4" aria-hidden />
            </span>
            <div>
              <CardTitle>System architecture &amp; relationships</CardTitle>
              <p className="mt-1 text-xs leading-relaxed text-ink-muted">
                How subsystems depend on each other and how the selected components connect.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-1.5">
            <Badge tone="outline">{subsystems.length} subsystems</Badge>
            <Badge tone="outline">{connections.length} relationships</Badge>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          {subsystems.length > 0 ? (
            <ArchitectureMap
              title={project.title}
              subsystems={subsystems}
              dependencies={blueprint.dependencyDetails ?? []}
              components={components}
            />
          ) : (
            <p className="rounded-md border border-dashed border-line px-3 py-3 text-xs text-ink-faint">
              No subsystems recorded yet.
            </p>
          )}

          {connections.length > 0 ? (
            <div className="border-t border-line pt-4">
              <SectionLabel>Component relationships</SectionLabel>
              <div className="mt-2 grid gap-2 md:grid-cols-2">
                {connections.map((connection) => {
                  const fromName =
                    components.find((component) => component.id === connection.fromComponentId)?.name ??
                    "Unknown component";
                  const toName =
                    components.find((component) => component.id === connection.toComponentId)?.name ??
                    "Unknown component";
                  return (
                    <div
                      key={connection.id}
                      className="rounded-md border border-line bg-surface-subtle/70 px-3 py-2.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-xs font-medium text-ink">
                          {fromName} <span className="text-ink-faint">→</span> {toName}
                        </p>
                        {connection.status ? (
                          <CompatibilityStatusBadge status={connection.status} />
                        ) : (
                          <Badge tone="outline">Relationship</Badge>
                        )}
                      </div>
                      <p className="mt-1 text-[11px] leading-relaxed text-ink-muted">
                        <span className="text-ink-faint">{connection.label}: </span>
                        {connection.explanation}
                      </p>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : null}
        </CardContent>
      </Card>

      {blueprint.unverifiedItems.length > 0 || blueprint.assumptions.length > 0 ? (
        <Card id="blueprint-assumptions" className="scroll-mt-24">
          <CardContent className="grid gap-4 p-4 sm:grid-cols-2 sm:p-5">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <BookOpen className="h-4 w-4 text-info" aria-hidden />
                <CardTitle as="h3">Assumptions</CardTitle>
                <EvidenceLabelBadge label="assumed" detail="Used because specific project information is missing." />
              </div>
              {blueprint.assumptions.length > 0 ? (
                <ul className="mt-2 space-y-1.5">
                  {blueprint.assumptions.slice(0, 5).map((assumption) => (
                    <li key={assumption} className="text-xs leading-relaxed text-ink-muted">
                      {assumption}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-1.5 text-xs text-ink-faint">No assumptions listed.</p>
              )}
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <FlaskConical className="h-4 w-4 text-warn" aria-hidden />
                <CardTitle as="h3">Unverified information</CardTitle>
                <EvidenceLabelBadge label="unknown" detail="No reliable source or measurement backs these items yet." />
              </div>
              {blueprint.unverifiedItems.length > 0 ? (
                <ul className="mt-2 space-y-1.5">
                  {blueprint.unverifiedItems.slice(0, 5).map((item) => (
                    <li key={item} className="flex items-start gap-2 text-xs leading-relaxed text-ink-muted">
                      <CircleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warn" aria-hidden />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-1.5 flex items-center gap-1.5 text-xs text-ok">
                  <CircleCheck className="h-3.5 w-3.5" aria-hidden />
                  No unverified items listed.
                </p>
              )}
            </div>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
