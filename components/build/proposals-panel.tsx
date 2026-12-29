"use client";

import { useMemo, useState } from "react";
import { GitBranch, ShieldExclamationPoint } from "lucide-react";
import type { EngineeringProject } from "@/types/project";
import type { DesignImprovementProposal } from "@/types/build";
import type { ProposedChange } from "@/types/blueprint";
import type { ProjectChangePreview } from "@/lib/blueprint/workflow";
import {
  approveDesignImprovement,
  createDesignImprovementProposal,
  previewImprovementImpact,
  rejectDesignImprovement,
} from "@/lib/build/proposals";
import { CATALOG_COMPONENTS, getCatalogComponent } from "@/lib/catalog/data";
import { uniqueStrings } from "@/lib/build/shared";
import { nowIso } from "@/lib/utils/id";
import { commitProjectChange, type ProjectChangeHandler } from "@/lib/utils/project-change";
import { Alert } from "@/components/ui/alert";
import { Badge, type BadgeTone } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Field, Input, Select, Textarea } from "@/components/ui/form";
import { ChangeImpactPanel } from "@/components/blueprint/change-impact-panel";
import { InlineError, formatDateTime } from "./shared-ui";

const PROPOSAL_TONES: Record<DesignImprovementProposal["status"], BadgeTone> = {
  proposed: "warn",
  approved: "ok",
  rejected: "neutral",
};

export function ProposalStatusBadge({ status }: { status: DesignImprovementProposal["status"] }) {
  return <Badge tone={PROPOSAL_TONES[status]}>{status}</Badge>;
}

export interface ProposalFormProps {
  project: EngineeringProject;
  source?: { testId?: string | null; issueId?: string | null; comparisonId?: string | null };
  onProjectChange: ProjectChangeHandler;
  onNotice?: (message: string) => void;
  defaultTitle?: string;
  defaultProblem?: string;
  defaultCauses?: string;
  heading?: string;
}

export function ProposalForm({
  project,
  source = {},
  onProjectChange,
  onNotice,
  defaultTitle = "",
  defaultProblem = "",
  defaultCauses = "",
  heading = "Propose a design improvement",
}: ProposalFormProps) {
  const components = project.blueprint?.components ?? [];
  const firstCatalogComponent = components.find((component) => component.catalogComponentId);
  const [title, setTitle] = useState(defaultTitle);
  const [problemSummary, setProblemSummary] = useState(defaultProblem);
  const [possibleCauses, setPossibleCauses] = useState(defaultCauses);
  const [changeMode, setChangeMode] = useState<"none" | "replace-component" | "material" | "tool">("none");
  const [componentId, setComponentId] = useState(firstCatalogComponent?.id ?? components[0]?.id ?? "");
  const [catalogComponentId, setCatalogComponentId] = useState("");
  const [resourceName, setResourceName] = useState("");
  const [description, setDescription] = useState("");
  const [benefit, setBenefit] = useState("");
  const [tradeOffs, setTradeOffs] = useState("");
  const [error, setError] = useState<string | null>(null);

  const selectedComponent = components.find((component) => component.id === componentId) ?? null;
  const selectedCatalog = getCatalogComponent(selectedComponent?.catalogComponentId);
  const catalogOptions = useMemo(() => {
    if (!selectedComponent) return [];
    return CATALOG_COMPONENTS.filter(
      (catalog) => catalog.category === selectedComponent.category && catalog.id !== selectedComponent.catalogComponentId,
    ).slice(0, 40);
  }, [selectedComponent]);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    let proposedChange: ProposedChange | null = null;
    try {
      if (changeMode === "replace-component") {
        if (!componentId) throw new Error("Choose the component to replace.");
        if (!catalogComponentId) throw new Error("Choose a replacement component from the catalog.");
        proposedChange = { kind: "replace-component", componentId, catalogComponentId };
      } else if (changeMode === "material") {
        const name = resourceName.trim();
        if (name.length < 2) throw new Error("Enter the substitute material name.");
        proposedChange = {
          kind: "materials",
          availableMaterials: uniqueStrings([
            ...project.availableMaterials.filter((item) => item.toLowerCase() !== name.toLowerCase()),
            name,
          ]),
        };
      } else if (changeMode === "tool") {
        const name = resourceName.trim();
        if (name.length < 2) throw new Error("Enter the substitute tool name.");
        proposedChange = {
          kind: "tools",
          availableTools: uniqueStrings([
            ...project.availableTools.filter((item) => item.toLowerCase() !== name.toLowerCase()),
            name,
          ]),
        };
      }
      const result = createDesignImprovementProposal(
        project,
        {
          sourceTestId: source.testId ?? null,
          sourceIssueId: source.issueId ?? null,
          sourceComparisonId: source.comparisonId ?? null,
          title,
          problemSummary,
          possibleCauses,
          proposedChange,
          proposedChangeDescription: description,
          expectedBenefit: benefit,
          tradeOffs,
        },
        nowIso(),
      );
      const saved = await commitProjectChange(onProjectChange, result.project);
      if (!saved) {
        setError("FORGE could not save the proposal in your browser. Nothing was changed.");
        return;
      }
      onNotice?.("Design improvement proposal created. Preview its impact and approve it before anything changes in the project.");
      setTitle("");
      setProblemSummary("");
      setPossibleCauses("");
      setDescription("");
      setBenefit("");
      setTradeOffs("");
      setResourceName("");
      setCatalogComponentId("");
      setChangeMode("none");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "FORGE could not create the proposal.");
    }
  }

  return (
    <Card>
      <CardHeader>
        <div>
          <CardTitle>{heading}</CardTitle>
          <CardDescription>
            A proposal does not change the design. You review the impact and approve it before the Adaptive Engineering
            system updates the blueprint.
          </CardDescription>
        </div>
      </CardHeader>
      <CardContent>
        <form onSubmit={(event) => void handleSubmit(event)} className="space-y-4">
          <Field label="Proposal title" htmlFor="proposal-title">
            <Input id="proposal-title" value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Improve motor coupling and repeat test" />
          </Field>
          <Field label="What failed or underperformed?" htmlFor="proposal-problem">
            <Textarea id="proposal-problem" value={problemSummary} onChange={(event) => setProblemSummary(event.target.value)} />
          </Field>
          <Field label="Possible causes" htmlFor="proposal-causes" optional hint="One per line. Leave blank to use causes from the linked record.">
            <Textarea id="proposal-causes" value={possibleCauses} onChange={(event) => setPossibleCauses(event.target.value)} className="min-h-16" />
          </Field>
          <Field label="Type of change" htmlFor="proposal-change-mode">
            <Select id="proposal-change-mode" value={changeMode} onChange={(event) => setChangeMode(event.target.value as typeof changeMode)}>
              <option value="none">Advisory proposal (no project data change)</option>
              <option value="replace-component">Replace a project component with a catalog alternative</option>
              <option value="material">Add a substitute material to available resources</option>
              <option value="tool">Add a substitute tool to available tools</option>
            </Select>
          </Field>
          {changeMode === "replace-component" ? (
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Component to replace" htmlFor="proposal-component">
                <Select
                  id="proposal-component"
                  value={componentId}
                  onChange={(event) => {
                    setComponentId(event.target.value);
                    setCatalogComponentId("");
                  }}
                >
                  <option value="">Choose component</option>
                  {components.map((component) => (
                    <option key={component.id} value={component.id}>
                      {component.name}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field
                label="Replacement from catalog"
                htmlFor="proposal-catalog"
                hint={selectedCatalog ? `Current: ${selectedCatalog.name}. Same category alternatives only.` : "Choose a component linked to the catalog to see alternatives."}
              >
                <Select id="proposal-catalog" value={catalogComponentId} onChange={(event) => setCatalogComponentId(event.target.value)}>
                  <option value="">Choose replacement</option>
                  {catalogOptions.map((catalog) => (
                    <option key={catalog.id} value={catalog.id}>
                      {catalog.name}
                    </option>
                  ))}
                </Select>
              </Field>
              {selectedComponent && catalogOptions.length === 0 ? (
                <p className="text-xs text-ink-muted sm:col-span-2">
                  No other catalog component in this category is available. You can still record an advisory proposal.
                </p>
              ) : null}
            </div>
          ) : null}
          {changeMode === "material" || changeMode === "tool" ? (
            <Field label={changeMode === "material" ? "Substitute material name" : "Substitute tool name"} htmlFor="proposal-resource">
              <Input id="proposal-resource" value={resourceName} onChange={(event) => setResourceName(event.target.value)} placeholder={changeMode === "material" ? "e.g. Double-sided foam tape" : "e.g. Digital multimeter"} />
            </Field>
          ) : null}
          <Field label="Proposed change" htmlFor="proposal-description">
            <Textarea id="proposal-description" value={description} onChange={(event) => setDescription(event.target.value)} />
          </Field>
          <Field label="Expected benefit" htmlFor="proposal-benefit">
            <Textarea id="proposal-benefit" value={benefit} onChange={(event) => setBenefit(event.target.value)} className="min-h-16" />
          </Field>
          <Field label="Possible trade-offs" htmlFor="proposal-tradeoffs" optional hint="One per line.">
            <Textarea id="proposal-tradeoffs" value={tradeOffs} onChange={(event) => setTradeOffs(event.target.value)} className="min-h-16" />
          </Field>
          <InlineError message={error} />
          <Alert tone="info">
            Approving a change creates a new blueprint revision and recalculates the affected tasks, compatibility, and
            feasibility. Completed work is preserved and classified, never silently erased.
          </Alert>
          <Button type="submit">Create proposal for review</Button>
        </form>
      </CardContent>
    </Card>
  );
}

function ProposalCard({
  project,
  proposal,
  onProjectChange,
  onNotice,
}: {
  project: EngineeringProject;
  proposal: DesignImprovementProposal;
  onProjectChange: ProjectChangeHandler;
  onNotice?: (message: string) => void;
}) {
  const [preview, setPreview] = useState<ProjectChangePreview | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function handlePreview() {
    setError(null);
    try {
      setPreview(previewImprovementImpact(project, proposal.id, nowIso()));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "FORGE could not preview this proposal.");
    }
  }

  async function handleApprove() {
    setBusy(true);
    setError(null);
    try {
      const result = approveDesignImprovement(project, proposal.id, {}, nowIso());
      const saved = await commitProjectChange(onProjectChange, result.project);
      if (!saved) {
        setError("FORGE could not save the approved change in your browser. The proposal and project are unchanged.");
        return;
      }
      setPreview(null);
      const affected = result.applied?.report.affected.tasks.length ?? proposal.affectedTaskIds.length;
      onNotice?.(
        `Approved "${proposal.title}". Blueprint revision ${result.proposal.blueprintRevision ?? "unchanged"} created; ${affected} build task${affected === 1 ? "" : "s"} affected; ${proposal.simulationsToRerun.length} simulation${proposal.simulationsToRerun.length === 1 ? "" : "s"} may need a rerun.`,
      );
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "FORGE could not approve this proposal.");
    } finally {
      setBusy(false);
    }
  }

  async function handleReject() {
    setBusy(true);
    setError(null);
    try {
      const saved = await commitProjectChange(
        onProjectChange,
        rejectDesignImprovement(project, proposal.id, "Rejected by student", nowIso()),
      );
      if (!saved) {
        setError("FORGE could not save the rejection in your browser. The proposal is still awaiting a decision.");
        return;
      }
      setPreview(null);
      onNotice?.(`Rejected "${proposal.title}". The project design was not changed.`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "FORGE could not reject this proposal.");
    } finally {
      setBusy(false);
    }
  }

  const status = proposal.status;
  return (
    <div className="space-y-3">
      <article className="rounded-md border border-line bg-surface-subtle p-3.5">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <h4 className="text-sm font-semibold text-ink">{proposal.title}</h4>
            <p className="mt-1 text-xs text-ink-faint">Created {formatDateTime(proposal.createdAt)}</p>
          </div>
          <ProposalStatusBadge status={status} />
        </div>
        <p className="mt-2 text-sm leading-relaxed text-ink-muted">{proposal.problemSummary}</p>
        {proposal.evidence.length > 0 ? (
          <dl className="mt-3 space-y-1 rounded-md border border-line bg-surface px-3 py-2 text-xs">
            {proposal.evidence.map((item, index) => (
              <div key={`${item.label}-${index}`} className="grid gap-1 sm:grid-cols-[170px_1fr]">
                <dt className="font-medium text-ink-muted">{item.label}</dt>
                <dd className="text-ink-faint">{item.value}</dd>
              </div>
            ))}
          </dl>
        ) : null}
        <div className="mt-3 grid gap-3 text-sm sm:grid-cols-2">
          <div>
            <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-ink-faint">Possible causes</p>
            <ul className="mt-1 list-disc space-y-1 pl-4 text-xs leading-relaxed text-ink-muted">
              {proposal.possibleCauses.map((cause) => (
                <li key={cause}>{cause}</li>
              ))}
            </ul>
          </div>
          <div>
            <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-ink-faint">Possible trade-offs</p>
            <ul className="mt-1 list-disc space-y-1 pl-4 text-xs leading-relaxed text-ink-muted">
              {proposal.tradeOffs.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </div>
        </div>
        <div className="mt-3 space-y-1 text-sm">
          <p>
            <span className="font-medium text-ink">Proposed change:</span>{" "}
            <span className="text-ink-muted">{proposal.proposedChangeDescription}</span>
          </p>
          <p>
            <span className="font-medium text-ink">Expected benefit:</span>{" "}
            <span className="text-ink-muted">{proposal.expectedBenefit}</span>
          </p>
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs text-ink-faint">
          <span>Affects {proposal.affectedTaskIds.length} task{proposal.affectedTaskIds.length === 1 ? "" : "s"}</span>
          <span>·</span>
          <span>{proposal.affectedComponentIds.length} component{proposal.affectedComponentIds.length === 1 ? "" : "s"}</span>
          {proposal.simulationsToRerun.length > 0 ? (
            <>
              <span>·</span>
              <span>Simulations to rerun: {proposal.simulationsToRerun.join(", ")}</span>
            </>
          ) : null}
        </div>
        {proposal.decisionNote ? <p className="mt-2 text-xs text-ink-faint">Decision note: {proposal.decisionNote}</p> : null}
        {status === "proposed" ? (
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {proposal.proposedChange ? (
              <Button size="sm" variant="outline" onClick={handlePreview} disabled={busy}>
                <GitBranch className="h-3.5 w-3.5" aria-hidden />
                Preview impact & approve
              </Button>
            ) : (
              <Button size="sm" onClick={() => void handleApprove()} loading={busy}>
                Approve advisory improvement
              </Button>
            )}
            <Button size="sm" variant="ghost" onClick={() => void handleReject()} disabled={busy}>
              Reject
            </Button>
          </div>
        ) : null}
        {status === "approved" && proposal.blueprintRevision != null ? (
          <p className="mt-2 flex items-center gap-1.5 text-xs text-ok">
            <ShieldExclamationPoint className="h-3.5 w-3.5" aria-hidden />
            Approved and applied at blueprint revision {proposal.blueprintRevision}. Previous state is preserved in blueprint versions.
          </p>
        ) : null}
        <InlineError message={error} />
      </article>
      {preview ? (
        <ChangeImpactPanel
          preview={preview}
          busy={busy}
          onApprove={handleApprove}
          onCancel={() => setPreview(null)}
        />
      ) : null}
    </div>
  );
}

export function ProposalList({
  project,
  proposals,
  onProjectChange,
  onNotice,
  emptyText = "No design-improvement proposals yet.",
}: {
  project: EngineeringProject;
  proposals: DesignImprovementProposal[];
  onProjectChange: ProjectChangeHandler;
  onNotice?: (message: string) => void;
  emptyText?: string;
}) {
  if (proposals.length === 0) {
    return <p className="rounded-md border border-dashed border-line px-3 py-3 text-sm text-ink-muted">{emptyText}</p>;
  }
  return (
    <div className="space-y-3">
      {[...proposals].reverse().map((proposal) => (
        <ProposalCard key={proposal.id} project={project} proposal={proposal} onProjectChange={onProjectChange} onNotice={onNotice} />
      ))}
    </div>
  );
}
