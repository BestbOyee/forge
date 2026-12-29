"use client";

import { Fragment, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowLeft, GitCompareArrows, Info } from "lucide-react";
import type { CatalogComponent, ComponentRole } from "@/types/catalog";
import type { CompatibilityStatus } from "@/types/compatibility";
import type { EngineeringProject } from "@/types/project";
import { CATALOG_COMPONENTS } from "@/lib/catalog/data";
import { getCategoryLabel, getComponentRole } from "@/lib/catalog/categories";
import { buildSpecRows, CATALOG_VERIFICATION_LABELS } from "@/lib/catalog/format";
import { computeProjectCompatibility } from "@/lib/projects/workflow";
import { applyAlternativeOperations, evaluateCompatibilityCore } from "@/lib/engineering/compatibility";
import { getProjectRepository } from "@/lib/storage/project-repository";
import { useAuthRevision } from "@/components/auth/auth-context";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { buttonClasses } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Select } from "@/components/ui/form";
import {
  CatalogVerificationBadge,
  CompatibilityStatusBadge,
  COMPATIBILITY_STATUS_LABELS,
} from "@/components/catalog/catalog-badges";
import { cn, formatUsd } from "@/lib/utils/format";

const MAX_COMPARE = 4;

const ROLE_GROUP_LABELS: Record<ComponentRole, string> = {
  controller: "Controllers and development boards",
  sensor: "Sensors",
  "power-source": "Power sources and supplies",
  regulator: "Voltage regulators",
  charger: "Charging modules",
  "motor-driver": "Motor drivers",
  motor: "Motors",
  servo: "Servo motors",
  wheel: "Wheels",
  communication: "Communication modules",
  mechanical: "Mechanical parts",
  passive: "Passive electronics and wiring",
  other: "Other parts",
};

const ROLE_ORDER: ComponentRole[] = [
  "controller",
  "sensor",
  "power-source",
  "regulator",
  "motor-driver",
  "motor",
  "servo",
  "wheel",
  "communication",
  "mechanical",
  "charger",
  "passive",
  "other",
];

interface FitRow {
  status: CompatibilityStatus;
  title: string;
  summary: string;
}

interface ProjectFit {
  counts: { compatible: number; conditional: number; incompatible: number; unknown: number; total: number };
  rows: FitRow[];
  summary: string;
  unavailableReason: string | null;
  better: boolean;
  missingChecks: boolean;
}

const STATUS_RANK: Record<CompatibilityStatus, number> = {
  incompatible: 0,
  "compatible-with-conditions": 1,
  unknown: 2,
  compatible: 3,
};

function fitProject(
  project: EngineeringProject,
  candidate: CatalogComponent,
  role: ComponentRole,
  catalog: CatalogComponent[],
  catalogMap: Map<string, CatalogComponent>,
): Omit<ProjectFit, "better"> {
  const blueprint = project.blueprint;
  const emptyCounts = { compatible: 0, conditional: 0, incompatible: 0, unknown: 0, total: 0 };
  if (!blueprint) {
    return {
      counts: emptyCounts,
      rows: [],
      summary: "",
      unavailableReason: "This project has no blueprint yet. Generate one in the workspace to check project fit.",
      missingChecks: true,
    };
  }
  const sameRole = blueprint.components.filter((component) => {
    if (!component.catalogComponentId) return false;
    const record = catalogMap.get(component.catalogComponentId);
    return record != null && getComponentRole(record.category) === role;
  });
  if (sameRole.length === 0) {
    return {
      counts: emptyCounts,
      rows: [],
      summary: "",
      unavailableReason: `Your project does not currently select a part from "${ROLE_GROUP_LABELS[role]}". Add one in the workspace to check project-specific fit.`,
      missingChecks: true,
    };
  }
  const existing = sameRole[0];
  const baseInput = {
    projectId: project.id,
    title: project.title,
    subsystems: blueprint.subsystems ?? [],
    catalog,
    availableSoftware: project.availableSoftware ?? [],
    availableTools: project.availableTools ?? [],
    availableMaterials: project.availableMaterials ?? [],
    budget: project.budget,
    generatedAt: project.compatibility?.generatedAt ?? "2026-12-28T00:00:00.000Z",
  };
  const isCurrent = existing.catalogComponentId === candidate.id;
  const simulatedComponents = isCurrent
    ? blueprint.components
    : applyAlternativeOperations(
        blueprint.components,
        [
          {
            type: "replace-component",
            componentId: existing.id,
            catalogComponentId: candidate.id,
          },
        ],
        catalogMap,
        (catalogId) => `compare-${catalogId}`,
      );
  const report = evaluateCompatibilityCore({ ...baseInput, components: simulatedComponents });
  const counts = {
    compatible: report.summary.compatible,
    conditional: report.summary.conditional,
    incompatible: report.summary.incompatible,
    unknown: report.summary.unknown,
    total: report.summary.total,
  };
  const rows = report.results
    .filter((result) => result.status !== "compatible")
    .sort((a, b) => STATUS_RANK[a.status] - STATUS_RANK[b.status] || a.id.localeCompare(b.id))
    .slice(0, 4)
    .map((result) => ({ status: result.status, title: result.title, summary: result.summary }));
  return {
    counts,
    rows,
    summary: isCurrent
      ? `Currently selected as ${existing.name}: ${counts.incompatible} incompatible, ${counts.conditional} with conditions, ${counts.unknown} unknown, ${counts.compatible} compatible.`
      : `Simulated in place of ${existing.name}: ${counts.incompatible} incompatible, ${counts.conditional} with conditions, ${counts.unknown} unknown, ${counts.compatible} compatible. This simulation does not change your project.`,
    unavailableReason: null,
    missingChecks: false,
  };
}

function fitTuple(fit: { counts: ProjectFit["counts"] }): number[] {
  return [fit.counts.incompatible, fit.counts.conditional, fit.counts.unknown, -fit.counts.compatible];
}

function compareTuples(a: number[], b: number[]): number {
  for (let index = 0; index < Math.max(a.length, b.length); index += 1) {
    const diff = (a[index] ?? 0) - (b[index] ?? 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

export function ComponentComparison({ catalog = CATALOG_COMPONENTS }: { catalog?: CatalogComponent[] }) {
  const authRevision = useAuthRevision();
  return <ComponentComparisonContent key={authRevision} catalog={catalog} />;
}

function ComponentComparisonContent({
  catalog = CATALOG_COMPONENTS,
}: {
  catalog?: CatalogComponent[];
}) {
  const searchParams = useSearchParams();
  const catalogMap = useMemo(() => new Map(catalog.map((component) => [component.id, component])), [catalog]);
  const initialIds = useMemo(() => {
    const raw = searchParams.get("ids") ?? "";
    const ids = raw.split(",").map((id) => id.trim()).filter((id) => catalogMap.has(id));
    return Array.from(new Set(ids));
  }, [catalogMap, searchParams]);

  const initialRole = useMemo<ComponentRole>(() => {
    const first = initialIds[0] ? catalogMap.get(initialIds[0]) : null;
    if (first) return getComponentRole(first.category);
    const requested = searchParams.get("role") as ComponentRole | null;
    if (requested && ROLE_ORDER.includes(requested)) return requested;
    return "controller";
  }, [catalogMap, initialIds, searchParams]);

  const [role, setRole] = useState<ComponentRole>(initialRole);
  const [selectedIds, setSelectedIds] = useState<string[]>(initialIds.slice(0, MAX_COMPARE));
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [projects, setProjects] = useState<EngineeringProject[]>([]);
  const [projectsLoaded, setProjectsLoaded] = useState(false);
  const [selectedProjectId, setSelectedProjectId] = useState(searchParams.get("project") ?? "");

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const loaded = await getProjectRepository().list();
        if (!cancelled) setProjects(loaded);
      } catch {
        if (!cancelled) setProjects([]);
      } finally {
        if (!cancelled) setProjectsLoaded(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const selectedProject = projects.find((project) => project.id === selectedProjectId) ?? null;
  const availableRoles = useMemo(
    () =>
      ROLE_ORDER.filter((item) => catalog.some((component) => getComponentRole(component.category) === item)),
    [catalog],
  );
  const candidates = useMemo(
    () => catalog.filter((component) => getComponentRole(component.category) === role),
    [catalog, role],
  );

  const selectedComponents = selectedIds
    .map((id) => catalogMap.get(id))
    .filter((component): component is CatalogComponent => component != null);
  const sameRoleComponents = selectedComponents.filter(
    (component) => getComponentRole(component.category) === role,
  );
  const mixedRoles = sameRoleComponents.length !== selectedComponents.length;

  const report = useMemo(() => {
    if (!selectedProject) return null;
    return selectedProject.compatibility ?? computeProjectCompatibility(selectedProject);
  }, [selectedProject]);

  const fits = useMemo(() => {
    const map = new Map<string, ProjectFit>();
    if (!selectedProject || sameRoleComponents.length === 0) return map;
    const evaluated = sameRoleComponents.map((component) => ({
      id: component.id,
      fit: fitProject(selectedProject, component, role, catalog, catalogMap),
    }));
    const available = evaluated.filter((item) => !item.fit.missingChecks);
    let bestId: string | null = null;
    if (available.length >= 2) {
      const sorted = [...available].sort((a, b) => compareTuples(fitTuple(a.fit), fitTuple(b.fit)));
      const best = sorted[0];
      const second = sorted[1];
      if (compareTuples(fitTuple(best.fit), fitTuple(second.fit)) < 0) {
        bestId = best.id;
      }
    }
    for (const item of evaluated) {
      map.set(item.id, { ...item.fit, better: item.id === bestId });
    }
    return map;
  }, [catalog, catalogMap, role, sameRoleComponents, selectedProject]);

  const allFitsAvailable = fits.size >= 2 && Array.from(fits.values()).every((fit) => !fit.missingChecks);
  const betterComponents = sameRoleComponents.filter((component) => fits.get(component.id)?.better);

  const specRowsByCandidate = useMemo(
    () =>
      sameRoleComponents.map((component) => ({
        component,
        rows: buildSpecRows(component),
      })),
    [sameRoleComponents],
  );

  const unionSpecRows = useMemo(() => {
    const rows: { id: string; label: string; section: string; explanation: string; advanced: boolean }[] = [];
    const seen = new Set<string>();
    for (const entry of specRowsByCandidate) {
      for (const row of entry.rows) {
        if (!showAdvanced && row.advanced) continue;
        if (seen.has(row.id)) continue;
        seen.add(row.id);
        rows.push({
          id: row.id,
          label: row.label,
          section: row.section,
          explanation: row.explanation,
          advanced: row.advanced,
        });
      }
    }
    return rows;
  }, [showAdvanced, specRowsByCandidate]);

  const groupedSpecRows = useMemo(() => {
    const groups: { section: string; rows: typeof unionSpecRows }[] = [];
    for (const row of unionSpecRows) {
      const existing = groups.find((group) => group.section === row.section);
      if (existing) existing.rows.push(row);
      else groups.push({ section: row.section, rows: [row] });
    }
    return groups;
  }, [unionSpecRows]);

  function changeRole(next: ComponentRole) {
    setRole(next);
    setSelectedIds([]);
  }

  function toggleId(id: string) {
    setSelectedIds((previous) => {
      if (previous.includes(id)) return previous.filter((item) => item !== id);
      if (previous.length >= MAX_COMPARE) return previous;
      return [...previous, id];
    });
  }

  function keepOnlySamePurpose() {
    setSelectedIds(sameRoleComponents.map((component) => component.id));
  }

  const hasAnyAdvanced = specRowsByCandidate.some((entry) => entry.rows.some((row) => row.advanced));

  return (
    <div className="space-y-5">
      <div>
        <Link
          href="/components"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-muted hover:text-ink"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden />
          Component explorer
        </Link>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <h1 className="text-2xl font-semibold tracking-tight text-ink sm:text-[28px]">
            Compare components
          </h1>
          <Badge tone="info" dot>
            Deterministic project fit
          </Badge>
        </div>
        <p className="mt-2 max-w-3xl text-sm leading-relaxed text-ink-muted">
          Compare two or more parts with the same general purpose side by side. There is no universal
          winner: the better choice depends on your project&apos;s power system, interfaces, skills,
          and budget. Missing specifications are shown as unavailable, never guessed.
        </p>
      </div>

      <Card>
        <CardHeader>
          <div>
            <CardTitle>Choose parts to compare</CardTitle>
            <CardDescription>
              Pick a purpose group, then select 2 to {MAX_COMPARE} components. Optionally choose one
              of your local projects to see project-specific fit.
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="compare-purpose" className="text-sm font-medium text-ink">
                Purpose group
              </label>
              <Select
                id="compare-purpose"
                className="mt-1.5"
                value={role}
                onChange={(event) => changeRole(event.target.value as ComponentRole)}
              >
                {availableRoles.map((item) => (
                  <option key={item} value={item}>
                    {ROLE_GROUP_LABELS[item]} ({catalog.filter((c) => getComponentRole(c.category) === item).length})
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <label htmlFor="compare-project" className="text-sm font-medium text-ink">
                Check fit with a project (optional)
              </label>
              <Select
                id="compare-project"
                className="mt-1.5"
                value={selectedProjectId}
                onChange={(event) => setSelectedProjectId(event.target.value)}
              >
                <option value="">No project — general comparison only</option>
                {projects.map((project) => (
                  <option key={project.id} value={project.id}>
                    {project.title}
                  </option>
                ))}
              </Select>
              {!projectsLoaded ? (
                <p className="mt-1 text-xs text-ink-faint">Loading your saved projects…</p>
              ) : projects.length === 0 ? (
                <p className="mt-1 text-xs text-ink-faint">
                  No saved projects in this browser yet. Create one to see project-dependent fit.
                </p>
              ) : selectedProjectId && !selectedProject ? (
                <p className="mt-1 text-xs text-warn">
                  That project is not saved in this browser. Showing general comparison only.
                </p>
              ) : (
                <p className="mt-1 text-xs text-ink-faint">
                  Project fit uses the deterministic compatibility engine. Nothing is changed.
                </p>
              )}
            </div>
          </div>

          <div>
            <p className="text-sm font-medium text-ink">
              Select from {ROLE_GROUP_LABELS[role].toLowerCase()}{" "}
              <span className="font-normal text-ink-faint">
                ({sameRoleComponents.length} selected, {selectedIds.length}/{MAX_COMPARE} total)
              </span>
            </p>
            <div className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {candidates.map((component) => {
                const checked = selectedIds.includes(component.id);
                const disabled = !checked && selectedIds.length >= MAX_COMPARE;
                return (
                  <label
                    key={component.id}
                    className={cn(
                      "flex cursor-pointer items-start gap-2 rounded-md border px-3 py-2 text-sm transition-colors",
                      checked
                        ? "border-accent/50 bg-accent/10 text-ink"
                        : "border-line bg-surface-subtle text-ink-muted hover:border-line-strong",
                      disabled && "cursor-not-allowed opacity-50",
                    )}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={disabled}
                      onChange={() => toggleId(component.id)}
                      className="mt-0.5 h-3.5 w-3.5 accent-[var(--color-accent)]"
                    />
                    <span className="min-w-0">
                      <span className="block font-medium text-ink">{component.name}</span>
                      <span className="mt-0.5 flex flex-wrap items-center gap-1.5">
                        <span className="text-[11px] text-ink-faint">
                          {getCategoryLabel(component.category)}
                        </span>
                        <CatalogVerificationBadge status={component.verificationStatus} />
                      </span>
                    </span>
                  </label>
                );
              })}
            </div>
          </div>

          {selectedIds.length > MAX_COMPARE ? (
            <Alert tone="warn" title="Too many components selected">
              Compare at most {MAX_COMPARE} components at a time. Clear one to continue.
            </Alert>
          ) : null}
          {mixedRoles ? (
            <Alert tone="warn" title="Selected parts have different purposes">
              Comparison works for parts with the same general purpose. Some selected parts belong to
              another purpose group and are excluded.{" "}
              <button
                type="button"
                onClick={keepOnlySamePurpose}
                className="font-medium underline decoration-warn/50 underline-offset-2"
              >
                Keep only the same-purpose parts
              </button>
            </Alert>
          ) : null}
          {selectedIds.length > 0 && sameRoleComponents.length < 2 ? (
            <p className="text-xs text-ink-muted" role="status">
              Select at least one more part from this purpose group to compare.
            </p>
          ) : null}
        </CardContent>
      </Card>

      {sameRoleComponents.length < 2 ? (
        <EmptyState
          icon={GitCompareArrows}
          title="Pick at least two components"
          description="Choose two or more parts from the same purpose group above. You can also tick parts in the Component Explorer and follow the Compare selected link."
          action={
            <Link href="/components" className={buttonClasses({ variant: "secondary", size: "sm" })}>
              Open Component Explorer
            </Link>
          }
        />
      ) : (
        <>
          {/* Identity and project fit cards */}
          <div
            className={cn(
              "grid gap-4",
              sameRoleComponents.length === 2
                ? "md:grid-cols-2"
                : sameRoleComponents.length === 3
                  ? "md:grid-cols-3"
                  : "md:grid-cols-2 xl:grid-cols-4",
            )}
          >
            {sameRoleComponents.map((component) => {
              const fit = fits.get(component.id);
              return (
                <article
                  key={component.id}
                  className={cn(
                    "flex flex-col rounded-lg border bg-surface p-4",
                    fit?.better ? "border-ok/50" : "border-line",
                  )}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-ink-faint">
                      {getCategoryLabel(component.category)}
                    </p>
                    <CatalogVerificationBadge status={component.verificationStatus} />
                  </div>
                  <h2 className="mt-1 text-base font-semibold leading-snug text-ink">
                    <Link href={`/components/${component.id}`} className="hover:text-accent-strong">
                      {component.name}
                    </Link>
                  </h2>
                  <p className="mt-0.5 text-xs text-ink-faint">
                    {[component.manufacturer, component.model].filter(Boolean).join(" · ") ||
                      "Manufacturer not specified"}
                  </p>
                  <p className="mt-2 text-xs leading-relaxed text-ink-muted">{component.primaryFunction}</p>

                  <dl className="mt-3 grid grid-cols-2 gap-2 border-t border-line pt-3 text-xs">
                    <div>
                      <dt className="font-mono text-[10px] uppercase tracking-[0.1em] text-ink-faint">
                        Interfaces
                      </dt>
                      <dd className="mt-0.5 text-ink-muted">
                        {component.specs.communication?.protocols?.join(", ") ?? "Unavailable"}
                      </dd>
                    </div>
                    <div>
                      <dt className="font-mono text-[10px] uppercase tracking-[0.1em] text-ink-faint">
                        Programming
                      </dt>
                      <dd className="mt-0.5 text-ink-muted">
                        {(component.resourceRequirements.software ?? []).join(", ") || "Unavailable"}
                      </dd>
                    </div>
                    <div>
                      <dt className="font-mono text-[10px] uppercase tracking-[0.1em] text-ink-faint">
                        Reference price
                      </dt>
                      <dd className="mt-0.5 text-ink-muted">
                        {component.estimatedCostUsd != null
                          ? formatUsd(component.estimatedCostUsd)
                          : "Price not verified"}
                      </dd>
                    </div>
                    <div>
                      <dt className="font-mono text-[10px] uppercase tracking-[0.1em] text-ink-faint">
                        Verification
                      </dt>
                      <dd className="mt-0.5 text-ink-muted">
                        {CATALOG_VERIFICATION_LABELS[component.verificationStatus]}
                      </dd>
                    </div>
                  </dl>

                  {fit?.better ? (
                    <p className="mt-3 rounded-md border border-ok/35 bg-ok-soft px-2.5 py-2 text-xs leading-relaxed text-ink">
                      <span className="font-semibold text-ok">Best fit for this project:</span> it has
                      the strongest deterministic compatibility result among the compared parts for
                      your current design. This is not a universal winner.
                    </p>
                  ) : null}
                  {fit ? (
                    fit.missingChecks ? (
                      <p className="mt-3 rounded-md border border-line bg-surface-subtle px-2.5 py-2 text-xs leading-relaxed text-ink-muted">
                        {fit.unavailableReason}
                      </p>
                    ) : (
                      <div className="mt-3 space-y-1.5 rounded-md border border-line bg-surface-subtle px-2.5 py-2">
                        <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-ink-faint">
                          Fit with this project
                        </p>
                        <p className="text-xs leading-relaxed text-ink-muted">{fit.summary}</p>
                        {fit.rows.length > 0 ? (
                          <ul className="space-y-1.5 pt-1">
                            {fit.rows.map((row) => (
                              <li key={`${component.id}-${row.title}`} className="text-xs leading-relaxed">
                                <span className="inline-flex flex-wrap items-center gap-1.5">
                                  <CompatibilityStatusBadge status={row.status} />
                                  <span className="font-medium text-ink">{row.title}</span>
                                </span>
                                <span className="mt-0.5 block text-ink-faint">{row.summary}</span>
                              </li>
                            ))}
                          </ul>
                        ) : (
                          <p className="text-xs text-ok">No non-compatible checks in the simulation.</p>
                        )}
                      </div>
                    )
                  ) : null}

                  {component.compatibilityConstraints.length > 0 ? (
                    <div className="mt-3">
                      <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-ink-faint">
                        Known compatibility considerations
                      </p>
                      <ul className="mt-1 space-y-1">
                        {component.compatibilityConstraints.slice(0, 3).map((item) => (
                          <li key={item} className="text-xs leading-relaxed text-ink-muted">
                            {item}
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : null}

                  <Link
                    href={`/components/${component.id}`}
                    className="mt-3 inline-flex text-xs font-medium text-accent hover:text-accent-strong"
                  >
                    Inspect full details and sources →
                  </Link>
                </article>
              );
            })}
          </div>

          {selectedProject && report ? (
            <Alert
              tone={betterComponents.length > 0 ? "info" : "warn"}
              title={
                betterComponents.length > 0
                  ? `For "${selectedProject.title}", ${betterComponents[0].name} fits best on the deterministic checks`
                  : `For "${selectedProject.title}", no single compared part has a clearly better compatibility result`
              }
            >
              {betterComponents.length > 0
                ? `${betterComponents[0].name} produces the lowest deterministic conflict count when simulated in your current design. This depends on your project's selected parts; it is not a universal winner. Review the fit details and trade-offs above.`
                : allFitsAvailable
                  ? "The compared parts have the same compatibility counts in your current design. Choose based on your requirements, budget, and skills."
                  : "Some compared parts could not be simulated in this project (see each card). Compare the general specifications below."}
              {betterComponents.length > 0 ? (
                <span className="mt-1 block text-xs text-ink-faint">
                  The simulation is advisory context from FORGE&apos;s deterministic engine; it does
                  not change your saved project.
                </span>
              ) : null}
            </Alert>
          ) : null}

          <Card>
            <CardHeader>
              <div>
                <CardTitle>Side-by-side technical comparison</CardTitle>
                <CardDescription>
                  Specifications use explicit values and units from the catalog. &ldquo;Unavailable&rdquo;
                  means the catalog does not hold that value for that part; it is never estimated here.
                </CardDescription>
              </div>
              {hasAnyAdvanced ? (
                <button
                  type="button"
                  onClick={() => setShowAdvanced((value) => !value)}
                  className={buttonClasses({ variant: "secondary", size: "sm" })}
                >
                  {showAdvanced ? "Hide advanced specifications" : "Show advanced specifications"}
                </button>
              ) : null}
            </CardHeader>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] border-collapse text-left">
                <thead>
                  <tr className="border-y border-line bg-surface-subtle">
                    <th
                      scope="col"
                      className="w-56 px-4 py-2.5 font-mono text-[10px] font-medium uppercase tracking-[0.12em] text-ink-faint"
                    >
                      Property
                    </th>
                    {sameRoleComponents.map((component) => (
                      <th
                        key={component.id}
                        scope="col"
                        className="min-w-[190px] px-4 py-2.5 text-sm font-semibold text-ink"
                      >
                        {component.name}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  <tr>
                    <th scope="row" className="px-4 py-2.5 align-top text-xs font-medium text-ink">
                      Verification status
                    </th>
                    {sameRoleComponents.map((component) => (
                      <td key={component.id} className="px-4 py-2.5 align-top">
                        <CatalogVerificationBadge status={component.verificationStatus} />
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <th scope="row" className="px-4 py-2.5 align-top text-xs font-medium text-ink">
                      Reference price
                    </th>
                    {sameRoleComponents.map((component) => (
                      <td key={component.id} className="px-4 py-2.5 align-top text-xs text-ink-muted">
                        {component.estimatedCostUsd != null ? (
                          <>
                            {formatUsd(component.estimatedCostUsd)}
                            {component.costNote ? (
                              <span className="mt-0.5 block text-[11px] text-ink-faint">
                                {component.costNote}
                              </span>
                            ) : null}
                          </>
                        ) : (
                          "Price not verified"
                        )}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <th scope="row" className="px-4 py-2.5 align-top text-xs font-medium text-ink">
                      Programming environment
                    </th>
                    {sameRoleComponents.map((component) => (
                      <td key={component.id} className="px-4 py-2.5 align-top text-xs text-ink-muted">
                        {(component.resourceRequirements.software ?? []).join(", ") || "Unavailable"}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <th scope="row" className="px-4 py-2.5 align-top text-xs font-medium text-ink">
                      Required supporting parts
                    </th>
                    {sameRoleComponents.map((component) => (
                      <td key={component.id} className="px-4 py-2.5 align-top text-xs text-ink-muted">
                        {component.requiredSupportingComponents.join(", ") || "None recorded"}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <th scope="row" className="px-4 py-2.5 align-top text-xs font-medium text-ink">
                      Documentation sources
                    </th>
                    {sameRoleComponents.map((component) => (
                      <td key={component.id} className="px-4 py-2.5 align-top text-xs text-ink-muted">
                        {component.sources.length > 0
                          ? `${component.sources.length} source${component.sources.length === 1 ? "" : "s"} recorded`
                          : "No sources recorded"}
                      </td>
                    ))}
                  </tr>

                  {groupedSpecRows.map((group) => (
                    <Fragment key={`section-${group.section}`}>
                      <tr className="bg-surface-subtle">
                        <th
                          scope="colgroup"
                          colSpan={sameRoleComponents.length + 1}
                          className="px-4 py-2 font-mono text-[10px] uppercase tracking-[0.14em] text-ink-faint"
                        >
                          {group.section}
                        </th>
                      </tr>
                      {group.rows.map((row) => (
                        <tr key={row.id}>
                          <th scope="row" className="px-4 py-2.5 align-top">
                            <span className="block text-xs font-medium text-ink">{row.label}</span>
                            <span className="mt-0.5 block text-[11px] font-normal leading-relaxed text-ink-faint">
                              {row.explanation}
                            </span>
                          </th>
                          {sameRoleComponents.map((component) => {
                            const specRow = specRowsByCandidate
                              .find((entry) => entry.component.id === component.id)
                              ?.rows.find((item) => item.id === row.id);
                            if (!specRow) {
                              return (
                                <td
                                  key={component.id}
                                  className="px-4 py-2.5 align-top text-xs italic text-ink-faint"
                                >
                                  Unavailable
                                </td>
                              );
                            }
                            return (
                              <td key={component.id} className="px-4 py-2.5 align-top">
                                <span className="font-mono text-xs font-medium text-ink">
                                  {specRow.value}
                                </span>
                                <span className="mt-0.5 block">
                                  <CatalogVerificationBadge status={specRow.verification} />
                                </span>
                                {specRow.sourceLabel ? (
                                  <span className="mt-0.5 block text-[11px] text-ink-faint">
                                    {specRow.sourceUrl ? (
                                      <a
                                        href={specRow.sourceUrl}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="text-info underline decoration-info/40 underline-offset-2 hover:text-ink"
                                      >
                                        {specRow.sourceLabel}
                                      </a>
                                    ) : (
                                      specRow.sourceLabel
                                    )}
                                  </span>
                                ) : null}
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </Fragment>
                  ))}
                </tbody>
              </table>
            </div>
            {unionSpecRows.length === 0 ? (
              <CardContent className="pt-4">
                <p className="text-sm text-ink-muted">
                  None of these parts have structured specifications recorded. They remain unknown
                  and cannot be compared technically.
                </p>
              </CardContent>
            ) : null}
          </Card>

          <div className="flex items-start gap-2.5 rounded-lg border border-line bg-surface-subtle p-4">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-ink-faint" aria-hidden />
            <p className="text-xs leading-relaxed text-ink-faint">
              <span className="font-medium text-ink-muted">How to read this comparison.</span>{" "}
              Statuses: {Object.values(COMPATIBILITY_STATUS_LABELS).join(", ")}. A compatible result
              needs verified specifications; partially verified parts downgrade passing checks to
              &ldquo;compatible with conditions.&rdquo; Unknown results mean the catalog lacks data,
              not that the design is safe. FORGE does not declare a universal winner or replace your
              engineering judgment.
            </p>
          </div>
        </>
      )}
    </div>
  );
}
