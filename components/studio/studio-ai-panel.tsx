"use client";

import { useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import {
  Bot,
  Check,
  ChevronRight,
  LoaderCircle,
  Send,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import type { StudioAnalysis } from "@/lib/studio/analysis";
import type { StudioDesignSummary } from "@/lib/studio/design";
import {
  componentSpecLines,
  formatStudioCost,
  formatStudioMass,
  getStudioCatalogComponent,
} from "@/lib/studio/library";
import { postJson, ClientApiError } from "@/lib/utils/client-api";
import { cn } from "@/lib/utils/format";
import { createId, nowIso } from "@/lib/utils/id";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  STUDIO_AI_SUGGESTED_PROMPTS,
  type StudioAiActiveProposalContext,
  type StudioAiChatMessage,
  type StudioAiClaim,
  type StudioAiDesignContext,
  type StudioAiProjectContext,
  type StudioAiProposalPreview,
  type StudioAiResponse,
  type StudioAiTrustLevel,
  type StudioDesignProposal,
  type StudioProposalOperation,
} from "@/types/studio-ai";

export interface StudioAiRequestContexts {
  designContext: StudioAiDesignContext;
  projectContext: StudioAiProjectContext;
}

export interface StudioAiApplyOutcome {
  ok: boolean;
  error?: string;
}

export interface StudioAiPanelProps {
  projectId: string;
  designId: string;
  designName: string;
  designRevision: number;
  componentCount: number;
  activeProposal: StudioDesignProposal | null;
  activeProposalContext: StudioAiActiveProposalContext | null;
  preview: StudioAiProposalPreview | null;
  previewSummary: StudioDesignSummary | null;
  previewAnalysis: StudioAnalysis | null;
  /** Maps instance id to catalog component id for both the design and active preview. */
  instanceCatalog: Record<string, string>;
  proposalConflict: string | null;
  highlightedInstanceIds: string[];
  buildRequestContexts: () => StudioAiRequestContexts;
  onProposalReceived: (proposal: StudioDesignProposal) => void;
  onApplyProposal: (selectedOperationIds?: string[]) => Promise<StudioAiApplyOutcome>;
  onRejectProposal: () => void;
  onInspectInstance: (instanceId: string) => void;
  onHighlightInstances: (instanceIds: string[]) => void;
  onClearHighlight: () => void;
  onCollapse: () => void;
}

const TRUST_STYLES: Record<StudioAiTrustLevel, string> = {
  VERIFIED: "border-emerald-400/40 bg-emerald-400/10 text-emerald-200",
  CALCULATED: "border-sky-400/40 bg-sky-400/10 text-sky-200",
  ESTIMATED: "border-amber-400/40 bg-amber-400/10 text-amber-200",
  ASSUMED: "border-violet-400/40 bg-violet-400/10 text-violet-200",
  UNKNOWN: "border-slate-400/40 bg-slate-400/10 text-slate-300",
};

const OPERATION_LABELS: Record<StudioProposalOperation["type"], string> = {
  "add-component": "Add component",
  "remove-component": "Remove component",
  "replace-component": "Replace component",
  "move-component": "Move component",
  "rotate-component": "Rotate component",
  "modify-properties": "Modify properties",
  "create-connection": "Create connection",
  "remove-connection": "Remove connection",
  "group-components": "Group components",
  "ungroup-components": "Ungroup components",
};

function errorMessage(caught: unknown): string {
  if (caught instanceof ClientApiError) return caught.message;
  if (caught instanceof Error && caught.message) return caught.message;
  return "The AI assistant could not finish that request. The design was not changed.";
}

function componentName(catalogComponentId: string): string {
  return getStudioCatalogComponent(catalogComponentId)?.name ?? catalogComponentId;
}

function ProposalClaims({ claims }: { claims: StudioAiClaim[] }) {
  if (claims.length === 0) return null;
  return (
    <ul className="mt-2 space-y-1" aria-label="Claim confidence">
      {claims.slice(0, 5).map((claim, index) => (
        <li key={`${claim.level}-${index}`} className="flex items-start gap-1.5 text-[11px] leading-snug text-ink-3">
          <span
            className={cn(
              "mt-px shrink-0 rounded border px-1 py-px font-mono text-[9px] font-semibold tracking-wide",
              TRUST_STYLES[claim.level],
            )}
          >
            {claim.level}
          </span>
          <span>
            {claim.statement}
            {claim.basis ? <span className="text-ink-4"> — {claim.basis}</span> : null}
          </span>
        </li>
      ))}
    </ul>
  );
}

export function StudioAiPanel({
  projectId,
  designId,
  designName,
  designRevision,
  componentCount,
  activeProposal,
  activeProposalContext,
  preview,
  previewSummary,
  previewAnalysis,
  instanceCatalog,
  proposalConflict,
  highlightedInstanceIds,
  buildRequestContexts,
  onProposalReceived,
  onApplyProposal,
  onRejectProposal,
  onInspectInstance,
  onHighlightInstances,
  onClearHighlight,
  onCollapse,
}: StudioAiPanelProps) {
  const [messages, setMessages] = useState<StudioAiChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [applying, setApplying] = useState(false);
  const [refineHint, setRefineHint] = useState(false);
  const [operationSelection, setOperationSelection] = useState<{
    proposalId: string;
    ids: string[];
  } | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);

  const operations = useMemo(
    () => (activeProposal?.mode === "modify" ? activeProposal.operations : []),
    [activeProposal],
  );
  const allOperationIds = useMemo(() => operations.map((operation) => operation.id), [operations]);
  const selectedOperationIds = useMemo(
    () =>
      activeProposal && operationSelection?.proposalId === activeProposal.id
        ? operationSelection.ids.filter((id) => allOperationIds.includes(id))
        : allOperationIds,
    [activeProposal, operationSelection, allOperationIds],
  );

  const aggregatedComponents = useMemo(() => {
    if (!preview) return [];
    const counts = new Map<string, { catalogComponentId: string; count: number }>();
    for (const component of preview.document.components) {
      const current = counts.get(component.catalogComponentId);
      if (current) current.count += 1;
      else counts.set(component.catalogComponentId, { catalogComponentId: component.catalogComponentId, count: 1 });
    }
    return Array.from(counts.values());
  }, [preview]);

  const warnings = useMemo(() => {
    if (!activeProposal) return [];
    const list: string[] = [];
    const seen = new Set<string>();
    const add = (value: string) => {
      const trimmed = value.trim();
      if (!trimmed || seen.has(trimmed)) return;
      seen.add(trimmed);
      list.push(trimmed);
    };
    activeProposal.warnings.forEach(add);
    preview?.warnings.forEach(add);
    for (const issue of previewAnalysis?.issues ?? []) {
      if (issue.status === "pass") continue;
      add(`${issue.status === "fail" ? "Issue" : issue.status === "warning" ? "Warning" : "Check"}: ${issue.title}`);
      if (list.length >= 8) break;
    }
    return list.slice(0, 8);
  }, [activeProposal, preview, previewAnalysis]);

  const missingSpecs = useMemo(() => {
    const rows = (previewAnalysis?.compatibilityReport.missingSpecifications ?? []).map(
      (item) => `${item.componentName}: ${item.missing.join(", ") || item.reason}`,
    );
    return Array.from(new Set(rows)).slice(0, 5);
  }, [previewAnalysis]);

  const isRefining = refineHint || activeProposal != null;

  function toggleOperation(id: string) {
    if (!activeProposal) return;
    setOperationSelection((current) => {
      const base =
        current?.proposalId === activeProposal.id ? current.ids : allOperationIds;
      return {
        proposalId: activeProposal.id,
        ids: base.includes(id) ? base.filter((item) => item !== id) : [...base, id],
      };
    });
  }

  async function sendMessage(raw: string) {
    const content = raw.trim();
    if (!content || loading) return;
    setInput("");
    setError(null);
    setNotice(null);
    setRefineHint(false);
    const userMessage: StudioAiChatMessage = {
      id: createId("aimsg"),
      role: "user",
      content,
      createdAt: nowIso(),
    };
    setMessages((previous) => [...previous, userMessage]);
    setLoading(true);
    try {
      const { designContext, projectContext } = buildRequestContexts();
      const history = messages.slice(-12).map((message) => ({
        role: message.role,
        content: message.content,
      }));
      const response = await postJson<StudioAiResponse>(
        "/api/ai/studio-assistant",
        {
          message: content,
          history,
          designContext,
          projectContext,
          activeProposal: activeProposalContext,
        },
        { timeoutMs: 70_000 },
      );
      const reply = response.reply;
      const assistantMessage: StudioAiChatMessage = {
        id: createId("aimsg"),
        role: "assistant",
        content: reply.content,
        createdAt: nowIso(),
        claims: reply.claims,
        referencedInstanceIds: reply.referencedInstanceIds,
        clarifyingQuestions: reply.clarifyingQuestions,
        proposalId: reply.proposal?.id ?? null,
        proposalTitle: reply.proposal?.title ?? null,
        hasProposal: reply.proposal != null,
      };
      setMessages((previous) => [...previous, assistantMessage]);
      setLoading(false);
      if (reply.referencedInstanceIds.length > 0) onHighlightInstances(reply.referencedInstanceIds);
      if (reply.proposal) onProposalReceived(reply.proposal);
      requestAnimationFrame(() => endRef.current?.scrollIntoView({ block: "end" }));
    } catch (caught) {
      setMessages((previous) => previous.filter((message) => message.id !== userMessage.id));
      setInput(content);
      setError(errorMessage(caught));
      setLoading(false);
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void sendMessage(input);
  }

  function handleComposerKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      void sendMessage(input);
    }
  }

  function handleClearConversation() {
    if (loading) return;
    setMessages([]);
    setInput("");
    setError(null);
    setRefineHint(false);
    if (activeProposal) onRejectProposal();
    setNotice("Conversation cleared. The design was not changed.");
  }

  async function handleApply() {
    if (!activeProposal || applying) return;
    setApplying(true);
    setError(null);
    setNotice(null);
    try {
      const selected =
        activeProposal.mode === "modify" ? selectedOperationIds : undefined;
      const outcome = await onApplyProposal(selected);
      if (outcome.ok) {
        onClearHighlight();
        setOperationSelection(null);
        setNotice("Proposal applied. The design was updated, saved as a new revision, and calculations were refreshed.");
      } else {
        setError(outcome.error ?? "The proposal could not be applied. The design was not changed.");
      }
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setApplying(false);
    }
  }

  function handleReject() {
    if (applying) return;
    onRejectProposal();
    setOperationSelection(null);
    setError(null);
    setNotice("Proposal rejected. Your design was not changed.");
  }

  function handleRefine() {
    setRefineHint(true);
    setNotice(null);
    inputRef.current?.focus();
  }

  const hasActivePreview = activeProposal != null && preview != null && previewSummary != null;
  const canApply =
    hasActivePreview &&
    !applying &&
    !loading &&
    proposalConflict == null &&
    (activeProposal?.mode !== "modify" || selectedOperationIds.length > 0);

  return (
    <div className="flex min-h-0 flex-1 flex-col" data-testid="studio-ai-panel">
      <div className="border-b border-line bg-shell/35 px-3 py-2.5">
        <div className="flex items-center gap-2">
          <span className="flex h-6 w-6 items-center justify-center rounded-md border border-accent/25 bg-accent/10">
            <Bot className="h-3.5 w-3.5 text-accent" aria-hidden />
          </span>
          <h2 className="flex-1 text-[10.5px] font-semibold uppercase tracking-[0.13em] text-ink">
            AI Engineering Assistant
          </h2>
          <button
            type="button"
            onClick={handleClearConversation}
            disabled={loading || (messages.length === 0 && !activeProposal)}
            aria-label="Clear conversation"
            title="Clear conversation"
            className="inline-flex h-7 w-7 items-center justify-center rounded-md text-ink-3 transition-colors hover:bg-surface-raised hover:text-ink disabled:opacity-40"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden />
          </button>
          <button
            type="button"
            onClick={onCollapse}
            aria-label="Collapse AI assistant"
            title="Collapse AI assistant"
            className="inline-flex h-7 w-7 items-center justify-center rounded-md text-ink-3 transition-colors hover:bg-surface-raised hover:text-ink"
          >
            <ChevronRight className="h-4 w-4" aria-hidden />
          </button>
        </div>
        <p
          data-testid="studio-ai-context-indicator"
          className="mt-2 flex items-center gap-1.5 rounded-md border border-line/80 bg-surface-subtle/70 px-2 py-1.5 font-mono text-[10px] leading-relaxed text-ink-3"
        >
          <span aria-hidden className="h-1.5 w-1.5 shrink-0 rounded-full bg-ok" />
          {designName} · Rev {designRevision} · {componentCount} {componentCount === 1 ? "component" : "components"}
          {activeProposal ? ` · Previewing: ${activeProposal.title}` : ""}
        </p>
      </div>

      <ScrollArea className="min-h-0 flex-1">
      <div className="space-y-3 px-3 py-3 pr-4" aria-live="polite">
        {messages.length === 0 && !loading ? (
          <div>
            <p className="text-[11px] leading-relaxed text-ink-3">
              FORGE AI reads this assembly and its catalog components. It can explain the design or propose a 3D
              change for your review.
            </p>
            <div className="mt-3 flex flex-col gap-1.5" aria-label="Suggested prompts">
              {STUDIO_AI_SUGGESTED_PROMPTS.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => void sendMessage(prompt)}
                  disabled={loading}
                  className="flex items-center gap-2 rounded-lg border border-line bg-surface-raised/60 px-2.5 py-2 text-left text-[11px] text-ink-2 transition-colors hover:border-accent/45 hover:bg-surface-raised hover:text-ink disabled:opacity-50"
                >
                  <Sparkles className="h-3 w-3 shrink-0 text-accent" aria-hidden />
                  {prompt}
                </button>
              ))}
            </div>
          </div>
        ) : null}

        {messages.map((message) => {
          const referenced = (message.referencedInstanceIds ?? []).filter(
            (id) => instanceCatalog[id] != null || id,
          );
          const referencedHighlighted = referenced.some((id) => highlightedInstanceIds.includes(id));
          return (
            <div
              key={message.id}
              data-testid={`studio-ai-message-${message.role}`}
              className={cn(
                "rounded-lg border px-2.5 py-2 text-xs leading-relaxed shadow-[0_1px_0_0_rgb(255_255_255/0.02)_inset]",
                message.role === "user"
                  ? "ml-5 border-accent/35 bg-accent/[0.09] text-ink"
                  : "mr-1 border-line bg-surface-raised/70 text-ink-2",
              )}
            >
              <p className="whitespace-pre-wrap break-words">{message.content}</p>
              {message.role === "assistant" ? <ProposalClaims claims={message.claims ?? []} /> : null}
              {message.role === "assistant" && referenced.length > 0 ? (
                <div className="mt-2 flex flex-wrap gap-1" aria-label="Referenced components">
                  {referenced.slice(0, 8).map((instanceId) => {
                    const catalogId = instanceCatalog[instanceId];
                    const catalogComponent = catalogId ? getStudioCatalogComponent(catalogId) : null;
                    const name = catalogComponent?.name ?? instanceId;
                    const specs = catalogComponent ? componentSpecLines(catalogComponent, 2) : [];
                    return (
                      <button
                        key={instanceId}
                        type="button"
                        data-testid="studio-ai-referenced-component"
                        onClick={() => onInspectInstance(instanceId)}
                        aria-label={
                          specs.length > 0
                            ? `${name} (${instanceId}) — ${specs.map((spec) => `${spec.label}: ${spec.value}`).join(", ")}`
                            : `${name} (${instanceId})`
                        }
                        title={
                          specs.length > 0
                            ? specs.map((spec) => `${spec.label}: ${spec.value}`).join("\n")
                            : instanceId
                        }
                        className="inline-flex max-w-full items-center gap-1 rounded border border-sky-400/30 bg-sky-400/10 px-1.5 py-1 text-left text-[10px] text-sky-100 transition hover:border-sky-300/60"
                      >
                        <span className="truncate font-medium">{name}</span>
                        <span className="shrink-0 font-mono text-[9px] text-sky-200/70">{instanceId}</span>
                      </button>
                    );
                  })}
                  {referencedHighlighted ? (
                    <button
                      type="button"
                      onClick={onClearHighlight}
                      className="inline-flex items-center gap-1 rounded px-1.5 py-1 text-[10px] text-ink-3 underline decoration-dotted hover:text-ink"
                    >
                      <X className="h-3 w-3" aria-hidden /> Clear highlight
                    </button>
                  ) : null}
                </div>
              ) : null}
              {message.role === "assistant" && (message.clarifyingQuestions ?? []).length > 0 ? (
                <div className="mt-2 space-y-1" aria-label="Clarifying questions">
                  {(message.clarifyingQuestions ?? []).slice(0, 3).map((question) => (
                    <button
                      key={question}
                      type="button"
                      onClick={() => void sendMessage(question)}
                      disabled={loading}
                      className="block w-full rounded border border-line px-2 py-1 text-left text-[10px] text-ink-2 transition hover:border-accent/50 disabled:opacity-50"
                    >
                      {question}
                    </button>
                  ))}
                </div>
              ) : null}
            </div>
          );
        })}

        {hasActivePreview && activeProposal && preview && previewSummary ? (
          <section
            data-testid="studio-ai-proposal"
            aria-label="Design proposal preview"
            className="animate-pop-in overflow-hidden rounded-lg border border-accent/35 bg-surface-raised/60 shadow-[var(--shadow-panel)]"
          >
            <span aria-hidden className="block h-[2px] w-full bg-gradient-to-r from-accent via-accent-strong to-transparent" />
            <div className="p-2.5">
            <div className="flex items-start gap-2">
              <h3 className="flex-1 text-xs font-semibold leading-snug text-ink">{activeProposal.title}</h3>
              <span className="shrink-0 rounded border border-accent/40 bg-accent/10 px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-wide text-accent">
                {activeProposal.mode === "replace" ? "New design" : "Modification"}
              </span>
            </div>
            <p className="mt-1 font-mono text-[9px] uppercase tracking-wide text-ink-4">
              Preview · base revision {activeProposal.baseRevision}
            </p>
            {activeProposal.description ? (
              <p className="mt-1.5 text-[11px] leading-relaxed text-ink-2">{activeProposal.description}</p>
            ) : null}
            {activeProposal.rationale ? (
              <p className="mt-1 text-[11px] leading-relaxed text-ink-3">{activeProposal.rationale}</p>
            ) : null}

            {proposalConflict ? (
              <p
                role="alert"
                className="mt-2 rounded border border-amber-400/40 bg-amber-400/10 px-2 py-1.5 text-[11px] leading-snug text-amber-100"
              >
                {proposalConflict}
              </p>
            ) : null}

            {activeProposal.mode === "modify" && operations.length > 0 ? (
              <div className="mt-2.5">
                <div className="flex items-center justify-between">
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-ink-3">
                    Operations ({selectedOperationIds.length}/{operations.length})
                  </p>
                  <button
                    type="button"
                    onClick={() =>
                      setOperationSelection({
                        proposalId: activeProposal.id,
                        ids:
                          selectedOperationIds.length === allOperationIds.length ? [] : allOperationIds,
                      })
                    }
                    className="text-[10px] text-ink-3 underline decoration-dotted hover:text-ink"
                  >
                    {selectedOperationIds.length === allOperationIds.length ? "Clear all" : "Select all"}
                  </button>
                </div>
                <div className="mt-1 space-y-1" role="group" aria-label="Proposal operations">
                  {operations.map((operation) => {
                    const checked = selectedOperationIds.includes(operation.id);
                    return (
                      <label
                        key={operation.id}
                        className="flex cursor-pointer items-start gap-1.5 rounded border border-line bg-surface px-1.5 py-1 text-[10px] leading-snug text-ink-2"
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleOperation(operation.id)}
                          aria-label={`${OPERATION_LABELS[operation.type]}: ${operation.summary}`}
                          className="mt-0.5 h-3 w-3 accent-[var(--accent)]"
                        />
                        <span>
                          <span className="font-medium text-ink">{OPERATION_LABELS[operation.type]}</span>
                          {" — "}
                          {operation.summary}
                        </span>
                      </label>
                    );
                  })}
                </div>
                <p className="mt-1 text-[10px] text-ink-4">
                  Unchecked operations are left out when you apply.
                </p>
              </div>
            ) : null}

            <div className="mt-2.5">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-ink-3">
                Proposed components ({preview.document.components.length})
              </p>
              <ul className="mt-1 max-h-32 space-y-0.5 overflow-y-auto pr-1 text-[10px] text-ink-2" aria-label="Proposed components">
                {aggregatedComponents.map((item) => (
                  <li key={item.catalogComponentId} className="flex justify-between gap-2">
                    <span className="truncate">{componentName(item.catalogComponentId)}</span>
                    <span className="shrink-0 font-mono text-ink-4">×{item.count}</span>
                  </li>
                ))}
              </ul>
            </div>

            <dl className="mt-2.5 grid grid-cols-2 gap-1.5 text-[10px]">
              <div className="rounded border border-line bg-surface px-1.5 py-1">
                <dt className="text-ink-4">Estimated mass</dt>
                <dd className="font-medium text-ink">
                  {formatStudioMass(previewSummary.knownMassG)}
                  {previewSummary.unknownMassCount > 0 ? (
                    <span className="text-ink-4"> + {previewSummary.unknownMassCount} unknown</span>
                  ) : null}
                </dd>
              </div>
              <div className="rounded border border-line bg-surface px-1.5 py-1">
                <dt className="text-ink-4">Estimated cost</dt>
                <dd className="font-medium text-ink">
                  {formatStudioCost(previewSummary.knownCostUsd)}
                  {previewSummary.unknownCostCount > 0 ? (
                    <span className="text-ink-4"> + {previewSummary.unknownCostCount} unknown</span>
                  ) : null}
                </dd>
              </div>
              {previewSummary.boundingBoxCm ? (
                <div className="col-span-2 rounded border border-line bg-surface px-1.5 py-1">
                  <dt className="text-ink-4">Assembly envelope</dt>
                  <dd className="font-mono text-ink">
                    {previewSummary.boundingBoxCm.x.toFixed(1)} × {previewSummary.boundingBoxCm.y.toFixed(1)} ×{" "}
                    {previewSummary.boundingBoxCm.z.toFixed(1)} cm
                  </dd>
                </div>
              ) : null}
            </dl>

            {warnings.length > 0 ? (
              <div className="mt-2">
                <p className="text-[10px] font-semibold uppercase tracking-wide text-amber-200/90">Warnings</p>
                <ul className="mt-1 list-disc space-y-0.5 pl-4 text-[10px] leading-snug text-ink-2">
                  {warnings.map((warning) => (
                    <li key={warning}>{warning}</li>
                  ))}
                </ul>
              </div>
            ) : null}

            {activeProposal.assumptions.length > 0 ? (
              <div className="mt-2">
                <p className="text-[10px] font-semibold uppercase tracking-wide text-ink-3">Assumptions</p>
                <ul className="mt-1 list-disc space-y-0.5 pl-4 text-[10px] leading-snug text-ink-2">
                  {activeProposal.assumptions.slice(0, 5).map((assumption) => (
                    <li key={assumption}>{assumption}</li>
                  ))}
                </ul>
              </div>
            ) : null}

            {(activeProposal.unresolvedRequirements.length > 0 || missingSpecs.length > 0) ? (
              <div className="mt-2">
                <p className="text-[10px] font-semibold uppercase tracking-wide text-ink-3">
                  Missing specifications / unresolved
                </p>
                <ul className="mt-1 list-disc space-y-0.5 pl-4 text-[10px] leading-snug text-ink-2">
                  {activeProposal.unresolvedRequirements.slice(0, 5).map((requirement) => (
                    <li key={requirement}>{requirement}</li>
                  ))}
                  {activeProposal.unresolvedRequirements.length === 0
                    ? missingSpecs.map((item) => <li key={item}>{item}</li>)
                    : null}
                </ul>
              </div>
            ) : null}

            <p className="mt-2 text-[10px] leading-snug text-ink-4">
              Preview only. This is a preliminary proposal, not a physically validated or certified design. Mass and
              cost come from catalog data where available.
            </p>

            <div className="mt-3 flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => void handleApply()}
                disabled={!canApply}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-md border border-accent bg-accent px-2.5 py-1.5 text-[11px] font-semibold text-accent-ink shadow-[0_1px_0_0_rgb(255_255_255/0.18)_inset] transition hover:border-accent-strong hover:bg-accent-strong disabled:cursor-not-allowed disabled:opacity-45"
              >
                {applying ? (
                  <LoaderCircle className="h-3.5 w-3.5 animate-spin" aria-hidden />
                ) : (
                  <Check className="h-3.5 w-3.5" aria-hidden />
                )}
                Apply design
              </button>
              <button
                type="button"
                onClick={handleReject}
                disabled={applying}
                className="inline-flex items-center justify-center gap-1.5 rounded-md border border-line px-2.5 py-1.5 text-[11px] text-ink-2 transition hover:border-danger/50 hover:bg-danger-soft hover:text-danger disabled:opacity-45"
              >
                <X className="h-3.5 w-3.5" aria-hidden />
                Reject proposal
              </button>
              <button
                type="button"
                onClick={handleRefine}
                disabled={applying}
                title={proposalConflict ?? "Ask the AI to change this proposal"}
                className="inline-flex items-center justify-center gap-1.5 rounded-md border border-line px-2.5 py-1.5 text-[11px] text-ink-2 transition hover:border-accent/60 hover:text-ink disabled:opacity-45"
              >
                <Sparkles className="h-3.5 w-3.5" aria-hidden />
                Refine with AI
              </button>
            </div>
            </div>
          </section>
        ) : null}

        {loading ? (
          <p role="status" className="flex items-center gap-2 text-[11px] text-ink-3">
            <LoaderCircle className="h-3.5 w-3.5 animate-spin" aria-hidden />
            Inspecting the design, checking the catalog, and preparing a grounded answer…
          </p>
        ) : null}

        {error ? (
          <p
            role="alert"
            className="rounded border border-red-400/40 bg-red-400/10 px-2 py-1.5 text-[11px] leading-snug text-red-100"
          >
            {error} Your current design is unchanged.
          </p>
        ) : null}

        {notice ? (
          <p
            role="status"
            data-testid="studio-ai-notice"
            className="rounded border border-line bg-surface-2 px-2 py-1.5 text-[11px] leading-snug text-ink-2"
          >
            {notice}
          </p>
        ) : null}

        <div ref={endRef} />
      </div>
      </ScrollArea>

      <form onSubmit={handleSubmit} className="border-t border-line bg-shell/30 p-2.5">
        <label htmlFor="studio-ai-input" className="sr-only">
          Message FORGE AI
        </label>
        <div className="rounded-lg border border-line bg-surface-subtle p-1.5 transition-[border-color,box-shadow] focus-within:border-accent/55 focus-within:ring-2 focus-within:ring-accent/15">
          <textarea
            id="studio-ai-input"
            ref={inputRef}
            value={input}
            onChange={(event) => setInput(event.target.value)}
            onKeyDown={handleComposerKeyDown}
            rows={2}
            maxLength={6000}
            disabled={loading}
            placeholder={
              isRefining
                ? "Describe a refinement for this proposal…"
                : "Ask about your design or describe an engineering idea…"
            }
            className="w-full resize-none bg-transparent px-1.5 py-1 text-xs leading-relaxed text-ink placeholder:text-ink-4 focus:outline-none disabled:opacity-60"
          />
        </div>
        <div className="mt-1.5 flex items-center gap-2">
          <p className="flex-1 text-[10px] leading-snug text-ink-4">
            {projectId ? `Project ${projectId.slice(0, 8)} · ` : ""}
            Design {designId.slice(0, 8)} · AI proposals need your approval.
          </p>
          <button
            type="submit"
            disabled={loading || input.trim().length === 0}
            className="inline-flex items-center gap-1 rounded-md border border-accent bg-accent px-2.5 py-1.5 text-[11px] font-semibold text-accent-ink shadow-[0_1px_0_0_rgb(255_255_255/0.18)_inset] transition hover:border-accent-strong hover:bg-accent-strong disabled:cursor-not-allowed disabled:opacity-45"
          >
            {loading ? (
              <LoaderCircle className="h-3.5 w-3.5 animate-spin" aria-hidden />
            ) : (
              <Send className="h-3.5 w-3.5" aria-hidden />
            )}
            Send
          </button>
        </div>
      </form>
    </div>
  );
}
