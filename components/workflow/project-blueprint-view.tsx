"use client";

import {
  BookOpen,
  CircleAlert,
  CircleCheck,
  Cpu,
  ExternalLink,
  FlaskConical,
  ListChecks,
  Network,
  ShieldExclamationPoint,
  Wrench,
} from "lucide-react";
import type { EngineeringProject } from "@/types/project";
import { cn, formatHours, formatUsd } from "@/lib/utils/format";
import { getCatalogComponent } from "@/lib/catalog/data";
import { buildSpecRows, formatSourceLine } from "@/lib/catalog/format";
import {
  componentEvidenceConfidence,
  componentPriceConfidence,
} from "@/lib/engineering/labels";
import { ArchitectureMap } from "@/components/engineering/architecture-map";
import {
  EvidenceLabelBadge,
  EvidenceLegend,
} from "@/components/engineering/badges";
import { CompatibilityStatusBadge } from "@/components/catalog/catalog-badges";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle, SectionLabel } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";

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
    <div className="min-w-0 rounded-md border border-line bg-surface/85 px-3 py-2.5">
      <p className="font-mono text-[11px] text-ink-faint">{label}</p>
      <p className={cn("mt-1 truncate font-mono text-base font-medium leading-tight", tone)}>
        {value}
      </p>
      {hint ? <p className="mt-0.5 truncate text-[11px] text-ink-faint">{hint}</p> : null}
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

export function ProjectBlueprintView({ project }: { project: EngineeringProject }) {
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
  const budgetAssessment = feasibility?.budgetAssessment;
  const knownCost =
    budgetAssessment?.knownEstimatedCost ??
    components.reduce(
      (sum, component) =>
        sum + (component.estimatedCost != null ? component.estimatedCost * component.quantity : 0),
      0,
    );
  const availableBudget = project.budget ?? budgetAssessment?.availableBudget ?? null;
  const remainingBudget =
    budgetAssessment?.remainingBudget ??
    (availableBudget != null ? availableBudget - knownCost : null);
  const overrunAmount =
    budgetAssessment?.overrunAmount ??
    (availableBudget != null ? Math.max(0, knownCost - availableBudget) : 0);
  const unknownCosts = components.filter((component) => component.estimatedCost == null);
  let sourcedCatalogCost = 0;
  let aiEstimatedCost = 0;
  for (const component of components) {
    if (component.estimatedCost == null) continue;
    const lineTotal = component.estimatedCost * Math.max(1, component.quantity);
    const catalog = getCatalogComponent(component.catalogComponentId);
    if (componentPriceConfidence(component, catalog) === "verified") {
      sourcedCatalogCost += lineTotal;
    } else {
      aiEstimatedCost += lineTotal;
    }
  }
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

  return (
    <div className="space-y-4">
      <Card className="overflow-hidden">
        <div className="bg-forge-panel border-b border-line p-5 sm:p-6">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
            <div className="max-w-3xl">
              <div className="flex flex-wrap items-center gap-2">
                <SectionLabel className="text-accent">Complete project reference</SectionLabel>
                <span aria-hidden className="text-line-strong">/</span>
                <span className="font-mono text-[10px] text-ink-faint">
                  SPECIFICATION{blueprint ? ` · REV ${buildBlueprint?.revision ?? 1}` : ""}
                </span>
              </div>
              <h2 className="mt-2 text-2xl font-semibold tracking-[-0.025em] text-ink sm:text-[28px]">
                Project blueprint
              </h2>
              <p className="mt-1.5 text-sm leading-relaxed text-ink-muted">
                The complete engineering reference for <span className="text-ink">{project.title}</span>.
                Sections below read directly from one saved project record.
              </p>
            </div>
            <div className="flex flex-wrap gap-1.5">
              <Badge tone="outline">{subsystems.length} subsystems</Badge>
              <Badge tone="outline">{components.length} components</Badge>
              <Badge tone="outline">{blueprint.stages.length} blueprint stages</Badge>
              <Badge tone={safetyBadge.tone}>{safetyBadge.label}</Badge>
            </div>
          </div>

          <div className="mt-4 rounded-md border border-line bg-surface/80 px-3 py-2.5">
            <p className="mb-1.5 font-mono text-[11px] text-ink-faint">
              Evidence and confidence labels
            </p>
            <EvidenceLegend />
          </div>

          <nav aria-label="Blueprint sections" className="mt-3 flex flex-wrap gap-x-4 gap-y-1">
            {[
              ["blueprint-materials", "Materials"],
              ["blueprint-budget", "Budget"],
              ["blueprint-tools", "Tools"],
              ["blueprint-constraints", "Constraints"],
              ["blueprint-architecture", "Architecture"],
              ["blueprint-assumptions", "Assumptions"],
            ].map(([id, label], index) => (
              <a
                key={id}
                href={`#${id}`}
                className="font-mono text-[11px] text-ink-faint transition-colors hover:text-accent"
              >
                {String(index + 1).padStart(2, "0")} {label}
              </a>
            ))}
          </nav>

          <div className="mt-5 grid gap-3 lg:grid-cols-3">
            <div className="rounded-md border border-line bg-surface/85 p-4 lg:col-span-2">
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
                  Complete parts list with quantities, cost sources, and confidence labels.
                </p>
              </div>
            </div>
            <Badge tone="outline">{components.length} parts</Badge>
          </CardHeader>
          <CardContent className="space-y-4">
            {components.length === 0 ? (
              <p className="rounded-md border border-dashed border-line px-3 py-3 text-xs text-ink-faint">
                No components selected yet.
              </p>
            ) : (
              <ul className="space-y-2">
                {components.map((component) => {
                  const catalog = getCatalogComponent(component.catalogComponentId);
                  const evidence = componentEvidenceConfidence(component, catalog);
                  const priceEvidence = componentPriceConfidence(component, catalog);
                  const specRows = catalog ? buildSpecRows(catalog) : [];
                  const primarySource = catalog?.sources[0] ?? null;
                  const sourceCount = catalog?.sources.length ?? 0;
                  return (
                    <li
                      key={component.id}
                      className="rounded-md border border-line bg-surface-subtle/70 px-3 py-2.5"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-sm font-medium leading-snug text-ink">
                            {component.name}
                            {component.quantity > 1 ? (
                              <span className="ml-1.5 font-mono text-[11px] font-normal text-ink-faint">
                                ×{component.quantity}
                              </span>
                            ) : null}
                          </p>
                          <p className="mt-0.5 text-[11px] leading-relaxed text-ink-muted">
                            {component.purpose}
                          </p>
                        </div>
                        <div className="flex min-w-0 max-w-full flex-wrap items-center gap-1.5 sm:ml-auto sm:justify-end">
                          <EvidenceLabelBadge
                            label={evidence}
                            detail={
                              catalog
                                ? catalog.verificationNotes[0] ?? `${sourceCount} recorded source(s).`
                                : "No linked catalog or recorded source for this part."
                            }
                          />
                          <Badge tone={catalog ? "info" : "neutral"}>
                            {catalog ? "Catalog linked" : "Unlinked · AI blueprint"}
                          </Badge>
                          <span className="font-mono text-[11px] text-ink-muted">
                            {component.estimatedCost != null
                              ? formatUsd(component.estimatedCost * component.quantity)
                              : "Cost unknown"}
                          </span>
                          <EvidenceLabelBadge
                            label={priceEvidence}
                            detail={
                              catalog?.costNote ??
                              (catalog ? "Catalog price status." : "AI-generated cost estimate without a supplier source.")
                            }
                          />
                        </div>
                      </div>

                      <div className="mt-1.5 space-y-1 text-[11px] leading-relaxed text-ink-muted">
                        {catalog ? (
                          <>
                            <p>
                              <span className="font-medium text-ink">Price source:</span>{" "}
                              {catalog.estimatedCostUsd != null
                                ? `${formatUsd(catalog.estimatedCostUsd)} catalog reference${catalog.costNote ? ` — ${catalog.costNote}` : ""}`
                                : "No verified catalog price recorded; no price is invented."}
                            </p>
                            <p>
                              <span className="font-medium text-ink">Catalog status:</span>{" "}
                              {catalog.verificationStatus.replace(/-/g, " ")}
                              {catalog.lastVerifiedDate ? ` (last verified ${catalog.lastVerifiedDate})` : ""}.
                              {catalog.verificationNotes[0] ? ` ${catalog.verificationNotes[0]}` : ""}
                            </p>
                            {primarySource ? (
                              <p className="flex flex-wrap items-center gap-1 text-ink-faint">
                                <span className="font-medium text-ink-muted">Specification source:</span>
                                {primarySource.url ? (
                                  <a
                                    href={primarySource.url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1 break-all text-info underline decoration-info/40 underline-offset-2 hover:text-ink"
                                  >
                                    {formatSourceLine(primarySource)}
                                    <ExternalLink className="h-3 w-3 shrink-0" aria-hidden />
                                  </a>
                                ) : (
                                  <span>{formatSourceLine(primarySource)}</span>
                                )}
                                {sourceCount > 1 ? <span>· +{sourceCount - 1} more in catalog</span> : null}
                              </p>
                            ) : (
                              <p className="text-warn">
                                No source is recorded for this catalog part. Treat its specifications as unknown.
                              </p>
                            )}
                          </>
                        ) : (
                          <p className="text-warn">
                            No verifiable source recorded. Specifications and cost come from AI-generated blueprint
                            data; treat them as unverified until you link a catalog part or check the datasheet.
                            {component.costBasis ? ` Cost basis: ${component.costBasis}` : ""}
                          </p>
                        )}
                        {specRows.length > 0 ? (
                          <details className="pt-0.5">
                            <summary className="cursor-pointer text-info hover:text-ink">
                              Specifications and sources ({specRows.length} fields)
                            </summary>
                            <dl className="mt-1.5 grid gap-x-4 gap-y-1.5 sm:grid-cols-2">
                              {specRows.slice(0, 8).map((row) => (
                                <div key={`${row.section}-${row.id}`}>
                                  <dt className="flex flex-wrap items-center gap-1.5 font-medium text-ink">
                                    {row.label}
                                    <EvidenceLabelBadge label={row.evidence} />
                                  </dt>
                                  <dd className="font-mono text-ink-muted">{row.value}</dd>
                                  {row.sourceLabel ? (
                                    <dd className="text-[11px] text-ink-faint">
                                      {row.sourceUrl ? (
                                        <a
                                          href={row.sourceUrl}
                                          target="_blank"
                                          rel="noopener noreferrer"
                                          className="text-info underline decoration-info/40 underline-offset-2 hover:text-ink"
                                        >
                                          {row.sourceLabel}
                                        </a>
                                      ) : (
                                        row.sourceLabel
                                      )}
                                    </dd>
                                  ) : (
                                    <dd className="text-[11px] text-warn">No source recorded for this value.</dd>
                                  )}
                                </div>
                              ))}
                            </dl>
                            {specRows.length > 8 ? (
                              <p className="mt-1.5 text-[11px] text-ink-faint">
                                Showing 8 of {specRows.length} fields. Open the catalog page for all fields.
                              </p>
                            ) : null}
                          </details>
                        ) : null}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}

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
                label="Estimated total"
                value={formatUsd(knownCost)}
                hint={sourcedCatalogCost > 0 ? "Includes sourced catalog prices" : "AI estimates only"}
              />
              <Stat
                label="Available budget"
                value={availableBudget != null ? formatUsd(availableBudget) : "Not set"}
              />
              <Stat
                label={overrunAmount > 0 ? "Over budget" : "Remaining"}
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
                label="Unknown costs"
                value={String(unknownCosts.length)}
                tone={unknownCosts.length > 0 ? "text-warn" : "text-ok"}
              />
            </div>
            {availableBudget != null && availableBudget > 0 ? (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px] text-ink-muted">
                  <span>Budget used by known estimates</span>
                  <span className="font-mono text-ink-faint">
                    {Math.min(100, Math.round((knownCost / availableBudget) * 100))}%
                  </span>
                </div>
                <Progress
                  value={Math.min(100, Math.round((knownCost / availableBudget) * 100))}
                  label="Estimated budget used"
                  className="h-1.5"
                />
              </div>
            ) : null}
            {knownCost > 0 ? (
              <div className="grid grid-cols-2 gap-2 rounded-md border border-line bg-surface/70 px-3 py-2 text-[11px]">
                <div>
                  <p className="flex items-center gap-1.5 text-ink-faint">
                    Sourced catalog prices <EvidenceLabelBadge label="verified" />
                  </p>
                  <p className="mt-0.5 font-mono text-ink">{formatUsd(sourcedCatalogCost)}</p>
                </div>
                <div>
                  <p className="flex items-center gap-1.5 text-ink-faint">
                    AI / unsourced estimates <EvidenceLabelBadge label="estimated" />
                  </p>
                  <p className="mt-0.5 font-mono text-ink">{formatUsd(aiEstimatedCost)}</p>
                </div>
              </div>
            ) : null}
            {budgetAssessment?.summary ? (
              <p className="text-xs leading-relaxed text-ink-muted">{budgetAssessment.summary}</p>
            ) : null}
            {unknownCosts.length > 0 ? (
              <p className="flex items-start gap-2 rounded-md border border-warn/25 bg-warn-soft/25 px-3 py-2 text-[11px] leading-relaxed text-ink-muted">
                <CircleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warn" aria-hidden />
                <span>
                  No cost estimate for {unknownCosts.map((item) => item.name).join(", ")}. The total
                  leaves these items out.
                </span>
              </p>
            ) : null}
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
