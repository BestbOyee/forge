"use client";

import { useState } from "react";
import { Package, Wrench } from "lucide-react";
import type { EngineeringProject } from "@/types/project";
import type { ComponentInventoryItem, MaterialInventoryItem, ResourceSubstitutionReport, ToolInventoryItem } from "@/types/build";
import { ensureBuildWorkspace, saveBuildWorkspace } from "@/lib/build/workspace";
import {
  componentResourceStatus,
  materialResourceStatus,
  toolResourceStatus,
  updateComponentInventory,
  updateMaterialInventory,
  updateToolInventory,
  affectedByResource,
} from "@/lib/build/resources";
import {
  buildMaterialSubstitutionOption,
  buildToolSubstitutionOption,
  createDesignImprovementProposal,
  suggestComponentSubstitutions,
} from "@/lib/build/proposals";
import { formatDateTime, InlineError, InlineNotice, ResourceStatusBadge, SectionIntro } from "./shared-ui";
import { nowIso } from "@/lib/utils/id";
import { formatUsd } from "@/lib/utils/format";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, Input } from "@/components/ui/form";
import { commitProjectChange, type ProjectChangeHandler } from "@/lib/utils/project-change";
import { ProposalList } from "./proposals-panel";

export interface ResourcesSectionProps {
  project: EngineeringProject;
  onProjectChange: ProjectChangeHandler;
  onNotice?: (message: string) => void;
}

function persistInventory(project: EngineeringProject, inventory: ReturnType<typeof ensureBuildWorkspace>["inventory"]): EngineeringProject {
  const timestamp = nowIso();
  const workspace = ensureBuildWorkspace(project, timestamp);
  return saveBuildWorkspace(project, { ...workspace, inventory }, timestamp);
}

function ComponentRow({
  project,
  item,
  onProjectChange,
  onNotice,
}: {
  project: EngineeringProject;
  item: ComponentInventoryItem;
  onProjectChange: ProjectChangeHandler;
  onNotice?: (message: string) => void;
}) {
  const [acquired, setAcquired] = useState(String(item.quantityAcquired));
  const [installed, setInstalled] = useState(String(item.quantityInstalled));
  const [error, setError] = useState<string | null>(null);
  const [report, setReport] = useState<ResourceSubstitutionReport | null>(null);

  async function handleSave() {
    setError(null);
    try {
      const workspace = ensureBuildWorkspace(project);
      const inventory = updateComponentInventory(
        workspace.inventory,
        item.componentId,
        { quantityAcquired: Number(acquired), quantityInstalled: Number(installed) },
        nowIso(),
      );
      const saved = await commitProjectChange(onProjectChange, persistInventory(project, inventory));
      if (!saved) {
        setError("FORGE could not save the inventory update in your browser. Your previous saved version is unchanged.");
        return;
      }
      onNotice?.(`Updated inventory for ${item.name}.`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "FORGE could not update this component.");
    }
  }

  function handleAlternatives() {
    setError(null);
    try {
      setReport(suggestComponentSubstitutions(project, item.componentId));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "FORGE could not find catalog alternatives.");
    }
  }

  async function proposeOption(index: number) {
    if (!report) return;
    const option = report.options[index];
    if (!option) return;
    setError(null);
    try {
      const result = createDesignImprovementProposal(
        project,
        {
          title: option.title,
          problemSummary: `Student reported ${item.name} is unavailable or unsuitable. Affected tasks: ${report.affectedTaskTitles.join(", ") || "none listed"}.`,
          proposedChange: option.proposedChange,
          proposedChangeDescription: option.summary,
          expectedBenefit: `Use a compatible catalog alternative to keep the build moving. ${option.compatibilitySummary ?? ""}`.trim(),
          tradeOffs: option.tradeoffs.join("\n"),
        },
        nowIso(),
      );
      const saved = await commitProjectChange(onProjectChange, result.project);
      if (!saved) {
        setError("FORGE could not save the substitution proposal in your browser. Nothing was changed.");
        return;
      }
      onNotice?.(`Substitution proposal created for ${option.title}. Preview and approve it in the proposals list below. Nothing changed yet.`);
      setReport(null);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "FORGE could not create a substitution proposal.");
    }
  }

  const status = componentResourceStatus(item);
  return (
    <article className="rounded-md border border-line bg-surface-subtle p-3.5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h4 className="text-sm font-semibold text-ink">
            {item.name}
            {item.model ? <span className="ml-1.5 font-normal text-ink-muted">({item.model})</span> : null}
          </h4>
          <p className="mt-0.5 text-xs text-ink-faint">
            {item.category.replace(/-/g, " ")}
            {item.subsystemName ? ` · ${item.subsystemName}` : ""} · Compatibility: {item.compatibilityStatus}
          </p>
        </div>
        <ResourceStatusBadge status={status} />
      </div>
      <div className="mt-3 flex flex-wrap items-end gap-2">
        <Field label="Required" htmlFor={`comp-req-${item.componentId}`}>
          <Input id={`comp-req-${item.componentId}`} value={item.quantityRequired} disabled className="w-20" />
        </Field>
        <Field label="Acquired" htmlFor={`comp-acq-${item.componentId}`}>
          <Input id={`comp-acq-${item.componentId}`} type="number" min={0} max={item.quantityRequired} value={acquired} onChange={(event) => setAcquired(event.target.value)} className="w-20" />
        </Field>
        <Field label="Installed" htmlFor={`comp-inst-${item.componentId}`}>
          <Input id={`comp-inst-${item.componentId}`} type="number" min={0} max={item.quantityRequired} value={installed} onChange={(event) => setInstalled(event.target.value)} className="w-20" />
        </Field>
        <Button size="sm" variant="secondary" onClick={() => void handleSave()}>
          Save quantities
        </Button>
        <Button size="sm" variant="outline" onClick={handleAlternatives}>
          Unavailable? Find alternatives
        </Button>
      </div>
      <InlineError message={error} />
      {item.compatibilityStatus !== "Compatible" ? (
        <p className="mt-2 text-xs text-ink-faint">Verify compatibility findings in the Compatibility tab before installing. Catalog records are not certifications.</p>
      ) : null}
      {report ? (
        <div className="mt-3 space-y-2 rounded-md border border-accent/30 bg-accent/5 p-3">
          <p className="text-sm font-semibold text-ink">Compatible alternatives for {report.resourceName}</p>
          <p className="text-xs leading-relaxed text-ink-muted">
            Affected tasks: {report.affectedTaskTitles.join(", ") || "none"}. Affected subsystems: {report.affectedSubsystemNames.join(", ") || "none"}.
          </p>
          {report.options.length === 0 ? (
            <p className="text-xs text-warn">{report.note}</p>
          ) : (
            <ul className="space-y-2">
              {report.options.map((option, index) => (
                <li key={`${option.title}-${index}`} className="rounded-sm border border-line bg-surface px-3 py-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-sm font-medium text-ink">{option.title}</p>
                    <Badge tone="outline">
                      {option.estimatedCostDeltaUsd == null ? "Cost delta unknown" : `Cost change ${formatUsd(option.estimatedCostDeltaUsd)}`}
                    </Badge>
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-ink-muted">{option.summary}</p>
                  <ul className="mt-1.5 list-disc space-y-0.5 pl-4 text-xs text-ink-muted">
                    {option.tradeoffs.slice(0, 4).map((tradeoff) => (
                      <li key={tradeoff}>{tradeoff}</li>
                    ))}
                  </ul>
                  <Button size="sm" className="mt-2" onClick={() => void proposeOption(index)}>
                    Create proposal for approval
                  </Button>
                </li>
              ))}
            </ul>
          )}
          <p className="text-[11px] text-ink-faint">{report.note}</p>
          <Button size="sm" variant="ghost" onClick={() => setReport(null)}>
            Close alternatives
          </Button>
        </div>
      ) : null}
    </article>
  );
}

function MaterialRow({
  project,
  item,
  onProjectChange,
  onNotice,
}: {
  project: EngineeringProject;
  item: MaterialInventoryItem;
  onProjectChange: ProjectChangeHandler;
  onNotice?: (message: string) => void;
}) {
  const [required, setRequired] = useState(String(item.quantityRequired));
  const [available, setAvailable] = useState(String(item.quantityAvailable));
  const [unit, setUnit] = useState(item.unit);
  const [alternativeAcceptable, setAlternativeAcceptable] = useState(item.alternativeAcceptable);
  const [substitute, setSubstitute] = useState("");
  const [error, setError] = useState<string | null>(null);
  const affected = affectedByResource(project, { kind: "material", name: item.name });

  async function handleSave() {
    setError(null);
    try {
      const workspace = ensureBuildWorkspace(project);
      const inventory = updateMaterialInventory(
        workspace.inventory,
        item.id,
        { quantityRequired: Number(required), quantityAvailable: Number(available), unit, alternativeAcceptable },
        nowIso(),
      );
      const saved = await commitProjectChange(onProjectChange, persistInventory(project, inventory));
      if (!saved) {
        setError("FORGE could not save the material update in your browser. Your previous saved version is unchanged.");
        return;
      }
      onNotice?.(`Updated material ${item.name}.`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "FORGE could not update this material.");
    }
  }

  async function handleProposeSubstitute() {
    setError(null);
    try {
      const option = buildMaterialSubstitutionOption(project, item.id, substitute);
      const result = createDesignImprovementProposal(
        project,
        {
          title: option.title,
          problemSummary: `Student reported ${item.name} is unavailable or insufficient. Affected tasks: ${affected.taskTitles.join(", ") || "none listed"}.`,
          proposedChange: option.proposedChange,
          proposedChangeDescription: option.summary,
          expectedBenefit: "Restore material availability and recalculate feasibility.",
          tradeOffs: option.tradeoffs.join("\n"),
        },
        nowIso(),
      );
      const saved = await commitProjectChange(onProjectChange, result.project);
      if (!saved) {
        setError("FORGE could not save the material substitution proposal in your browser. Nothing was changed.");
        return;
      }
      onNotice?.(`Material substitution proposal created for ${option.title}. Preview and approve it below.`);
      setSubstitute("");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "FORGE could not create a material substitution proposal.");
    }
  }

  return (
    <article className="rounded-md border border-line bg-surface-subtle p-3.5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h4 className="text-sm font-semibold text-ink">{item.name}</h4>
          <p className="mt-0.5 text-xs text-ink-faint">
            Required for {affected.taskTitles.length} task{affected.taskTitles.length === 1 ? "" : "s"}: {affected.taskTitles.join(", ") || "not directly linked to tasks"}
          </p>
        </div>
        <ResourceStatusBadge status={materialResourceStatus(item)} />
      </div>
      <div className="mt-3 flex flex-wrap items-end gap-2">
        <Field label="Required" htmlFor={`mat-req-${item.id}`}>
          <Input id={`mat-req-${item.id}`} type="number" min={0} value={required} onChange={(event) => setRequired(event.target.value)} className="w-20" />
        </Field>
        <Field label="Available" htmlFor={`mat-avail-${item.id}`}>
          <Input id={`mat-avail-${item.id}`} type="number" min={0} value={available} onChange={(event) => setAvailable(event.target.value)} className="w-20" />
        </Field>
        <Field label="Unit" htmlFor={`mat-unit-${item.id}`}>
          <Input id={`mat-unit-${item.id}`} value={unit} onChange={(event) => setUnit(event.target.value)} className="w-24" />
        </Field>
        <label className="flex items-center gap-1.5 pb-2 text-xs text-ink-muted">
          <input type="checkbox" checked={alternativeAcceptable} onChange={(event) => setAlternativeAcceptable(event.target.checked)} className="accent-accent" />
          Alternative acceptable
        </label>
        <Button size="sm" variant="secondary" onClick={() => void handleSave()}>
          Save
        </Button>
        <Button
          size="sm"
          variant="ghost"
          onClick={async () => {
            setError(null);
            try {
              const workspace = ensureBuildWorkspace(project);
              const inventory = updateMaterialInventory(workspace.inventory, item.id, { quantityAvailable: 0 }, nowIso());
              const saved = await commitProjectChange(onProjectChange, persistInventory(project, inventory));
              if (!saved) {
                setError("FORGE could not mark the material unavailable in your browser. Your previous saved version is unchanged.");
                return;
              }
              setAvailable("0");
              onNotice?.(`${item.name} marked unavailable. Review affected tasks and approve a substitute before using one.`);
            } catch (caught) {
              setError(caught instanceof Error ? caught.message : "FORGE could not mark this material unavailable.");
            }
          }}
        >
          Mark unavailable
        </Button>
      </div>
      <div className="mt-2 flex flex-wrap items-end gap-2">
        <Field label="Suggested substitute material" htmlFor={`mat-sub-${item.id}`} optional className="min-w-[220px] flex-1">
          <Input id={`mat-sub-${item.id}`} value={substitute} onChange={(event) => setSubstitute(event.target.value)} placeholder="Enter an alternative material" />
        </Field>
        <Button size="sm" variant="outline" onClick={() => void handleProposeSubstitute()}>
          Propose substitute
        </Button>
      </div>
      <InlineError message={error} />
    </article>
  );
}

function ToolRow({
  project,
  item,
  onProjectChange,
  onNotice,
}: {
  project: EngineeringProject;
  item: ToolInventoryItem;
  onProjectChange: ProjectChangeHandler;
  onNotice?: (message: string) => void;
}) {
  const [available, setAvailable] = useState(item.available);
  const [alternativeToolSuitable, setAlternativeToolSuitable] = useState(item.alternativeToolSuitable);
  const [substitute, setSubstitute] = useState("");
  const [error, setError] = useState<string | null>(null);
  const affected = affectedByResource(project, { kind: "tool", name: item.name });

  async function handleSave() {
    setError(null);
    try {
      const workspace = ensureBuildWorkspace(project);
      const inventory = updateToolInventory(workspace.inventory, item.id, { available, alternativeToolSuitable }, nowIso());
      const saved = await commitProjectChange(onProjectChange, persistInventory(project, inventory));
      if (!saved) {
        setError("FORGE could not save the tool update in your browser. Your previous saved version is unchanged.");
        return;
      }
      onNotice?.(`Updated tool ${item.name}.`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "FORGE could not update this tool.");
    }
  }

  async function handleProposeSubstitute() {
    setError(null);
    try {
      const option = buildToolSubstitutionOption(project, item.id, substitute);
      const result = createDesignImprovementProposal(
        project,
        {
          title: option.title,
          problemSummary: `Student reported ${item.name} is unavailable. Affected tasks: ${affected.taskTitles.join(", ") || "none listed"}.`,
          proposedChange: option.proposedChange,
          proposedChangeDescription: option.summary,
          expectedBenefit: "Restore tool availability and recalculate feasibility.",
          tradeOffs: option.tradeoffs.join("\n"),
        },
        nowIso(),
      );
      const saved = await commitProjectChange(onProjectChange, result.project);
      if (!saved) {
        setError("FORGE could not save the tool substitution proposal in your browser. Nothing was changed.");
        return;
      }
      onNotice?.(`Tool substitution proposal created for ${option.title}. Preview and approve it below.`);
      setSubstitute("");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "FORGE could not create a tool substitution proposal.");
    }
  }

  return (
    <article className="rounded-md border border-line bg-surface-subtle p-3.5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h4 className="text-sm font-semibold text-ink">{item.name}</h4>
          <p className="mt-0.5 text-xs text-ink-faint">
            Required for: {item.requiredForTaskTitles.length > 0 ? item.requiredForTaskTitles.join(", ") : "no specific task listed"}
          </p>
        </div>
        <ResourceStatusBadge status={toolResourceStatus(item)} />
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-1.5 text-xs text-ink-muted">
          <input type="checkbox" checked={available} onChange={(event) => setAvailable(event.target.checked)} className="accent-accent" />
          Available
        </label>
        <label className="flex items-center gap-1.5 text-xs text-ink-muted">
          <input type="checkbox" checked={alternativeToolSuitable} onChange={(event) => setAlternativeToolSuitable(event.target.checked)} className="accent-accent" />
          Alternative tool suitable
        </label>
        <Button size="sm" variant="secondary" onClick={() => void handleSave()}>
          Save
        </Button>
      </div>
      <div className="mt-2 flex flex-wrap items-end gap-2">
        <Field label="Suggested substitute tool" htmlFor={`tool-sub-${item.id}`} optional className="min-w-[220px] flex-1">
          <Input id={`tool-sub-${item.id}`} value={substitute} onChange={(event) => setSubstitute(event.target.value)} placeholder="Enter an alternative tool" />
        </Field>
        <Button size="sm" variant="outline" onClick={() => void handleProposeSubstitute()}>
          Propose substitute
        </Button>
      </div>
      <InlineError message={error} />
    </article>
  );
}

export function ResourcesSection({ project, onProjectChange, onNotice }: ResourcesSectionProps) {
  const workspace = ensureBuildWorkspace(project);
  const inventory = workspace.inventory;
  const [tab, setTab] = useState<"components" | "materials" | "tools">("components");
  const [notice, setNotice] = useState<string | null>(null);
  const proposals = workspace.proposals;

  function handleNotice(message: string) {
    setNotice(message);
    onNotice?.(message);
  }

  const missingCount =
    inventory.components.filter((item) => item.quantityAcquired < item.quantityRequired).length +
    inventory.materials.filter((item) => item.quantityAvailable < item.quantityRequired && !item.consumed).length +
    inventory.tools.filter((item) => !item.available).length;

  return (
    <div className="space-y-4">
      <SectionIntro title="Materials, tools, and components">
        Track what you own, what is installed, and what is missing. When something is unavailable, review affected tasks and
        approve a replacement before the construction plan changes. Inventory updated {formatDateTime(inventory.updatedAt)}.
      </SectionIntro>
      <InlineNotice message={notice} />
      {missingCount > 0 ? (
        <Alert tone="warn" title={`${missingCount} resource${missingCount === 1 ? "" : "s"} need attention`}>
          Missing or partial resources appear in the Build Overview. Available alternatives are suggestions only; nothing is
          substituted automatically.
        </Alert>
      ) : null}
      <div role="tablist" aria-label="Resource categories" className="flex flex-wrap gap-1 border-b border-line pb-1">
        {(
          [
            ["components", "Components", inventory.components.length],
            ["materials", "Materials", inventory.materials.length],
            ["tools", "Tools", inventory.tools.length],
          ] as const
        ).map(([id, label, count]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            onClick={() => setTab(id)}
            className={`inline-flex items-center gap-1.5 rounded-t-md border-b-2 px-3 py-2 text-xs font-medium ${
              tab === id ? "border-accent bg-surface-subtle text-ink" : "border-transparent text-ink-muted hover:text-ink"
            }`}
          >
            {id === "components" ? <Package className="h-3.5 w-3.5" aria-hidden /> : <Wrench className="h-3.5 w-3.5" aria-hidden />}
            {label} <span className="font-mono text-[10px] text-ink-faint">{count}</span>
          </button>
        ))}
      </div>

      {tab === "components" ? (
        <div className="space-y-3">
          {inventory.components.length === 0 ? (
            <p className="rounded-md border border-dashed border-line px-3 py-3 text-sm text-ink-muted">No components in the project blueprint yet.</p>
          ) : (
            inventory.components.map((item) => (
              <ComponentRow key={item.componentId} project={project} item={item} onProjectChange={onProjectChange} onNotice={handleNotice} />
            ))
          )}
        </div>
      ) : null}
      {tab === "materials" ? (
        <div className="space-y-3">
          {inventory.materials.length === 0 ? (
            <p className="rounded-md border border-dashed border-line px-3 py-3 text-sm text-ink-muted">No materials tracked yet.</p>
          ) : (
            inventory.materials.map((item) => (
              <MaterialRow key={item.id} project={project} item={item} onProjectChange={onProjectChange} onNotice={handleNotice} />
            ))
          )}
        </div>
      ) : null}
      {tab === "tools" ? (
        <div className="space-y-3">
          {inventory.tools.length === 0 ? (
            <p className="rounded-md border border-dashed border-line px-3 py-3 text-sm text-ink-muted">No tools tracked yet.</p>
          ) : (
            inventory.tools.map((item) => (
              <ToolRow key={item.id} project={project} item={item} onProjectChange={onProjectChange} onNotice={handleNotice} />
            ))
          )}
        </div>
      ) : null}

      <Card>
        <CardHeader>
          <div>
            <CardTitle>Substitution and resource proposals</CardTitle>
            <CardDescription>
              Approved replacements update the blueprint, compatibility, and feasibility through Adaptive Engineering. Previous
              configurations remain in project history.
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent>
          <ProposalList
            project={project}
            proposals={proposals}
            onProjectChange={async (next) => {
              setNotice(null);
              return onProjectChange(next);
            }}
            onNotice={handleNotice}
            emptyText="No resource or design proposals yet. Use Find alternatives or Propose substitute to create one."
          />
        </CardContent>
      </Card>
    </div>
  );
}
