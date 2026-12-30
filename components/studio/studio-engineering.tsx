"use client";

import {
  Activity,
  ArrowRight,
  ChevronDown,
  Lightbulb,
  LoaderCircle,
  Plug,
  Trash2,
  Unplug,
  X,
} from "lucide-react";
import type {
  StudioAnalysis,
  StudioConnectionAnalysis,
} from "@/lib/studio/analysis";
import type {
  StudioComponentInstance,
  StudioConnection,
  StudioConnectionStatus,
  StudioConnectionType,
  StudioConnectionValidation,
  StudioCheckStatus,
  StudioValidationIssue,
} from "@/types/studio";
import {
  STUDIO_CONNECTION_COLORS,
  connectionStatusLabel,
  connectionTypeLabel,
  getConnectionPointsForInstance,
} from "@/lib/studio/connections";
import { isMovingComponent } from "@/lib/studio/spatial";
import {
  formatStudioCost,
  formatStudioMass,
} from "@/lib/studio/library";
import { cn } from "@/lib/utils/format";
import { Button } from "@/components/ui/button";
import { Badge, type BadgeTone } from "@/components/ui/badge";

export type StudioAnalysisTab =
  | "overview"
  | "connections"
  | "spatial"
  | "compatibility"
  | "issues";

const CHECK_TONE: Record<StudioCheckStatus, BadgeTone> = {
  pass: "ok",
  warning: "warn",
  fail: "danger",
  unknown: "info",
};

const CHECK_LABEL: Record<StudioCheckStatus, string> = {
  pass: "Pass",
  warning: "Warning",
  fail: "Fail",
  unknown: "Unknown",
};

function analysisStatusLabel(status: StudioAnalysis["status"]): string {
  if (status === "fail") return "Failures found";
  if (status === "warning") return "Warnings to review";
  if (status === "pass") return "Checks passed";
  return "Needs more information";
}

function analysisStatusTone(status: StudioAnalysis["status"]): BadgeTone {
  if (status === "fail") return "danger";
  if (status === "warning") return "warn";
  if (status === "pass") return "ok";
  return "info";
}

export function StudioCheckBadge({
  status,
  label,
}: {
  status: StudioCheckStatus;
  label?: string;
}) {
  return (
    <Badge tone={CHECK_TONE[status]} data-status={status}>
      {label ?? CHECK_LABEL[status]}
    </Badge>
  );
}

export function StudioConnectionStatusBadge({
  status,
}: {
  status: StudioConnectionStatus | "invalid";
}) {
  const tone: BadgeTone =
    status === "compatible"
      ? "ok"
      : status === "incompatible" || status === "invalid"
        ? "danger"
        : "info";
  return (
    <Badge tone={tone} data-status={status}>
      {connectionStatusLabel(status)}
    </Badge>
  );
}

function formatKnownTotal(
  value: number,
  unknownCount: number,
  formatter: (value: number) => string,
): string {
  if (unknownCount === 0) return formatter(value);
  if (value > 0) return `${formatter(value)} + ${unknownCount} unknown`;
  return `Unknown (${unknownCount})`;
}

function formatDimensions(dimensions: { x: number; y: number; z: number } | null): string {
  if (!dimensions) return "Unavailable";
  return `${dimensions.x.toFixed(1)} × ${dimensions.y.toFixed(1)} × ${dimensions.z.toFixed(1)} cm`;
}

function formatEvaluatedTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "just now";
  return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
}

function componentLabel(id: string, names: Readonly<Record<string, string>>): string {
  return names[id] ?? id;
}

function affectedNames(
  ids: ReadonlyArray<string>,
  names: Readonly<Record<string, string>>,
): string {
  if (ids.length === 0) return "Assembly";
  return ids.map((id) => componentLabel(id, names)).join(" ↔ ");
}

function EvidenceList({ evidence }: { evidence: StudioValidationIssue["evidence"] }) {
  if (evidence.length === 0) return null;
  return (
    <dl className="mt-2 grid gap-x-3 gap-y-1 text-[11px] sm:grid-cols-2">
      {evidence.map((item, index) => (
        <div key={`${item.label}-${item.component ?? ""}-${index}`} className="min-w-0">
          <dt className="font-mono text-[10px] uppercase tracking-[0.06em] text-ink-faint">
            {item.label}
            {item.component ? ` · ${item.component}` : ""}
          </dt>
          <dd className="break-words leading-relaxed text-ink-muted">{item.value}</dd>
        </div>
      ))}
    </dl>
  );
}

function EngineeringSection({
  title,
  children,
  defaultOpen = true,
  testId,
}: {
  title: string;
  children: React.ReactNode;
  defaultOpen?: boolean;
  testId?: string;
}) {
  return (
    <details
      open={defaultOpen}
      data-testid={testId}
      className="group border-b border-line px-3 py-3 last:border-b-0"
    >
      <summary className="flex cursor-pointer list-none items-center justify-between gap-2 font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-ink-faint focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45 [&::-webkit-details-marker]:hidden">
        {title}
        <ChevronDown className="h-3.5 w-3.5 transition-transform group-open:rotate-180" aria-hidden />
      </summary>
      <div className="mt-2.5">{children}</div>
    </details>
  );
}

/* ------------------------------------------------------------------------- */
/* Connection proposal bar                                                    */
/* ------------------------------------------------------------------------- */

export interface StudioConnectionProposalView {
  sourceInstanceName: string;
  sourcePointName: string;
  sourcePointType: StudioConnectionType;
  targetInstanceName?: string;
  targetPointName?: string;
  validation: StudioConnectionValidation | null;
}

export function StudioConnectionProposalBar({
  proposal,
  onConfirm,
  onCancel,
  onChooseAnotherPoint,
}: {
  proposal: StudioConnectionProposalView | null;
  onConfirm: () => void;
  onCancel: () => void;
  onChooseAnotherPoint: () => void;
}) {
  if (!proposal) {
    return (
      <div
        role="region"
        aria-label="Connection proposal"
        data-testid="studio-connection-proposal"
        className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-accent/30 bg-accent/[0.06] px-3 py-2 text-[11px]"
      >
        <div className="flex min-w-0 flex-1 basis-[260px] items-center gap-1.5">
          <Plug className="h-3.5 w-3.5 shrink-0 text-accent" aria-hidden />
          <span className="font-medium text-ink">Connection mode</span>
          <span className="leading-relaxed text-ink-muted">
            Select a connection point on a component to begin. Press Esc to cancel.
          </span>
        </div>
        <Button size="sm" variant="secondary" className="min-h-9" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    );
  }
  const validation = proposal.validation;
  const blocked = validation?.status === "incompatible";
  const hasTarget = Boolean(proposal.targetInstanceName && proposal.targetPointName);
  return (
    <div
      role="region"
      aria-label="Connection proposal"
      data-testid="studio-connection-proposal"
      className={cn(
        "flex shrink-0 flex-wrap items-start justify-between gap-2 border-b px-3 py-2 text-[11px]",
        blocked
          ? "border-danger/30 bg-danger-soft/30"
          : validation?.status === "unknown"
            ? "border-warn/30 bg-warn-soft/30"
            : "border-accent/30 bg-accent/[0.06]",
      )}
    >
      <div className="min-w-0 flex-1 basis-[280px]">
        <div className="flex flex-wrap items-center gap-1.5">
          <Plug className="h-3.5 w-3.5 text-accent" aria-hidden />
          <span className="font-medium text-ink">Connection mode</span>
          <Badge tone="outline" className="gap-1">
            <span
              aria-hidden
              className="h-2 w-2 rounded-full"
              style={{ backgroundColor: STUDIO_CONNECTION_COLORS[proposal.sourcePointType] }}
            />
            {proposal.sourceInstanceName} · {proposal.sourcePointName}
          </Badge>
          {hasTarget ? (
            <>
              <ArrowRight className="h-3 w-3 text-ink-faint" aria-hidden />
              <Badge tone="outline">
                {proposal.targetInstanceName} · {proposal.targetPointName}
              </Badge>
            </>
          ) : null}
          {validation ? <StudioConnectionStatusBadge status={validation.status} /> : null}
        </div>

        {!hasTarget ? (
          <p className="mt-1.5 leading-relaxed text-ink-muted">
            Select a connection point on another component. Compatible points are evaluated before a
            connection can be created. Press Esc to cancel.
          </p>
        ) : validation ? (
          <div className="mt-1.5 space-y-1 leading-relaxed text-ink-muted">
            <p>
              <span className="font-medium text-ink">{validation.title}.</span> {validation.explanation}
            </p>
            <p>
              <span className="font-medium text-ink">Next step:</span> {validation.suggestedAction}
            </p>
            {validation.missingInformation.length > 0 ? (
              <p>
                <span className="font-medium text-ink">Missing:</span>{" "}
                {validation.missingInformation.join("; ")}
              </p>
            ) : null}
            <EvidenceList evidence={validation.evidence} />
            {blocked ? (
              <p className="font-medium text-danger">
                This connection is incompatible and cannot be created.
              </p>
            ) : null}
          </div>
        ) : null}
      </div>

      <div className="flex shrink-0 flex-wrap items-center gap-1.5">
        {hasTarget && validation && !blocked ? (
          <Button size="sm" className="min-h-9" onClick={onConfirm}>
            Confirm connection
          </Button>
        ) : null}
        {hasTarget ? (
          <Button size="sm" variant="secondary" className="min-h-9" onClick={onChooseAnotherPoint}>
            Choose another point
          </Button>
        ) : null}
        <Button size="sm" variant="secondary" className="min-h-9" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------------- */
/* Component properties engineering section                                   */
/* ------------------------------------------------------------------------- */

function ClearanceField({
  instanceId,
  value,
  onCommit,
}: {
  instanceId: string;
  value: number | undefined;
  onCommit: (instanceId: string, value: number | null) => void;
}) {
  return (
    <div className="mt-3">
      <label
        htmlFor="studio-clearance-required"
        className="block font-mono text-[10px] text-ink-faint"
      >
        Required clearance from unrelated parts (cm, optional)
      </label>
      <input
        key={`${instanceId}:${value ?? "unspecified"}`}
        id="studio-clearance-required"
        type="number"
        min={0}
        step={0.5}
        inputMode="decimal"
        defaultValue={value == null ? "" : String(value)}
        placeholder="Not specified"
        onBlur={(event) => {
          const raw = event.currentTarget.value;
          if (raw.trim() === "") {
            onCommit(instanceId, null);
            return;
          }
          const parsed = Number(raw);
          if (Number.isFinite(parsed) && parsed >= 0) {
            onCommit(instanceId, parsed);
          } else {
            event.currentTarget.value = value == null ? "" : String(value);
          }
        }}
        className="mt-1 min-h-10 w-full rounded border border-line bg-surface-subtle px-2 py-1.5 text-xs text-ink placeholder:text-ink-faint focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
      />
      <p className="mt-1 text-[10px] leading-relaxed text-ink-faint">
        This is a student-entered check value, not a catalog clearance requirement. Leave blank to
        report clearance as unknown.
      </p>
    </div>
  );
}

export interface StudioComponentEngineeringSectionProps {
  instance: StudioComponentInstance;
  allConnections: ReadonlyArray<StudioConnection>;
  connectionAnalyses: ReadonlyArray<StudioConnectionAnalysis>;
  componentIssues: ReadonlyArray<StudioValidationIssue>;
  componentNames: Readonly<Record<string, string>>;
  draftSourcePointId: string | null;
  analysisUpdating?: boolean;
  analysisError?: string | null;
  onStartConnectionFromPoint: (instanceId: string, pointId: string) => void;
  onSelectConnection: (connectionId: string) => void;
  onFocusIssue: (issue: StudioValidationIssue) => void;
  onClearanceCommit: (instanceId: string, value: number | null) => void;
}

export function StudioComponentEngineeringSection({
  instance,
  allConnections,
  connectionAnalyses,
  componentIssues,
  componentNames,
  draftSourcePointId,
  analysisUpdating = false,
  analysisError = null,
  onStartConnectionFromPoint,
  onSelectConnection,
  onFocusIssue,
  onClearanceCommit,
}: StudioComponentEngineeringSectionProps) {
  const points = getConnectionPointsForInstance(instance);
  const occupied = new Set<string>();
  for (const connection of allConnections) {
    occupied.add(connection.sourcePointId);
    occupied.add(connection.targetPointId);
  }
  const ownConnections = allConnections.filter(
    (connection) =>
      connection.sourceInstanceId === instance.id || connection.targetInstanceId === instance.id,
  );
  const analysesById = new Map(
    connectionAnalyses.map((analysis) => [analysis.connectionId, analysis]),
  );
  const counts = {
    pass: componentIssues.filter((issue) => issue.status === "pass").length,
    warning: componentIssues.filter((issue) => issue.status === "warning").length,
    fail: componentIssues.filter((issue) => issue.status === "fail").length,
    unknown: componentIssues.filter((issue) => issue.status === "unknown").length,
  };
  const nonPass = componentIssues.filter((issue) => issue.status !== "pass").slice(0, 4);
  const rawClearance = instance.configuration?.requiredClearanceCm;
  const clearanceValue =
    typeof rawClearance === "number"
      ? rawClearance
      : typeof rawClearance === "string" && rawClearance.trim() !== "" && Number.isFinite(Number(rawClearance))
        ? Number(rawClearance)
        : undefined;

  return (
    <>
      <EngineeringSection title="Connection points" testId="studio-points-section">
        {points.length === 0 ? (
          <p className="text-[11px] text-ink-muted">No connection points are available for this component.</p>
        ) : (
          <ul className="space-y-1" aria-label="Available connection points">
            {points.map((point) => {
              const isSource = draftSourcePointId === point.id;
              const inUse = occupied.has(point.id);
              return (
                <li key={point.id}>
                  <button
                    type="button"
                    data-testid={`studio-point-${point.id}`}
                    aria-label={`Use ${point.name} connection point`}
                    aria-pressed={isSource}
                    onClick={() => onStartConnectionFromPoint(instance.id, point.id)}
                    className={cn(
                      "flex min-h-9 w-full items-center gap-2 rounded-md border px-2 py-1.5 text-left text-[11px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45",
                      isSource
                        ? "border-accent/55 bg-accent/10 text-ink"
                        : "border-line bg-surface-subtle text-ink-muted hover:border-line-strong hover:text-ink",
                    )}
                  >
                    <span
                      aria-hidden
                      className="h-2.5 w-2.5 shrink-0 rounded-full border border-shell/60"
                      style={{ backgroundColor: STUDIO_CONNECTION_COLORS[point.type] }}
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium text-ink">{point.name}</span>
                      <span className="block truncate text-[10px] text-ink-faint">
                        {connectionTypeLabel(point.type)}
                      </span>
                    </span>
                    <span className="flex shrink-0 items-center gap-1">
                      {inUse ? (
                        <Badge tone="neutral" className="text-[9px]">
                          In use
                        </Badge>
                      ) : null}
                      {isSource ? (
                        <Badge tone="accent" className="text-[9px]">
                          Source
                        </Badge>
                      ) : null}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        <p className="mt-2 text-[10px] leading-relaxed text-ink-faint">
          Choosing a point starts connection mode. Then select a compatible point on another
          component and confirm the proposal.
        </p>
      </EngineeringSection>

      <EngineeringSection title="Connections" testId="studio-component-connections">
        {ownConnections.length === 0 ? (
          <p className="text-[11px] leading-relaxed text-ink-muted">
            This component is not connected yet.
          </p>
        ) : (
          <ul className="space-y-1" aria-label="Connections for selected component">
            {ownConnections.map((connection) => {
              const analysis = analysesById.get(connection.id);
              const otherId =
                connection.sourceInstanceId === instance.id
                  ? connection.targetInstanceId
                  : connection.sourceInstanceId;
              const otherName = componentLabel(otherId, componentNames);
              const status = analysis?.status ?? "invalid";
              return (
                <li key={connection.id}>
                  <button
                    type="button"
                    onClick={() => onSelectConnection(connection.id)}
                    aria-label={`Inspect connection to ${otherName}`}
                    className="flex min-h-9 w-full items-center gap-2 rounded-md border border-line bg-surface-subtle px-2 py-1.5 text-left text-[11px] text-ink-muted hover:border-line-strong hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45"
                  >
                    <Unplug className="h-3.5 w-3.5 shrink-0 text-ink-faint" aria-hidden />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium text-ink">{otherName}</span>
                      <span className="block truncate text-[10px] text-ink-faint">
                        {connectionTypeLabel(connection.connectionType)}
                      </span>
                    </span>
                    {analysisUpdating ? (
                      <Badge tone="neutral">Checking…</Badge>
                    ) : analysisError ? (
                      <Badge tone="neutral">Unavailable</Badge>
                    ) : (
                      <StudioConnectionStatusBadge status={status} />
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </EngineeringSection>

      <EngineeringSection title="Component validation" testId="studio-component-validation">
        {analysisUpdating ? (
          <p role="status" className="flex items-center gap-1.5 text-[11px] text-ink-muted">
            <LoaderCircle className="h-3.5 w-3.5 animate-spin text-accent" aria-hidden />
            Updating component validation…
          </p>
        ) : analysisError ? (
          <p className="text-[11px] leading-relaxed text-ink-muted">
            Analysis could not run. Your design is unchanged. Retry from Engineering Analysis.
          </p>
        ) : (
          <>
            <div className="flex flex-wrap gap-1.5" aria-label="Component check counts">
              <Badge tone={counts.pass > 0 ? "ok" : "neutral"}>{counts.pass} passed</Badge>
              <Badge tone={counts.warning > 0 ? "warn" : "neutral"}>{counts.warning} warning</Badge>
              <Badge tone={counts.fail > 0 ? "danger" : "neutral"}>{counts.fail} failed</Badge>
              <Badge tone={counts.unknown > 0 ? "info" : "neutral"}>{counts.unknown} unknown</Badge>
            </div>
            {nonPass.length === 0 ? (
              <p className="mt-2 text-[11px] leading-relaxed text-ink-muted">
                No failures, warnings, or unknown checks affect this component in the checks that
                ran.
              </p>
            ) : (
              <ul className="mt-2 space-y-1" aria-label="Findings affecting selected component">
                {nonPass.map((issue) => (
                  <li key={issue.id}>
                    <button
                      type="button"
                      onClick={() => onFocusIssue(issue)}
                      className="flex min-h-9 w-full items-start gap-2 rounded-md border border-line bg-surface-subtle px-2 py-1.5 text-left text-[11px] text-ink-muted hover:border-line-strong hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45"
                    >
                      <StudioCheckBadge status={issue.status} />
                      <span className="min-w-0 flex-1 leading-snug">{issue.title}</span>
                    </button>
                  </li>
                ))}
                {componentIssues.filter((issue) => issue.status !== "pass").length >
                nonPass.length ? (
                  <li className="text-[10px] text-ink-faint">
                    More findings are listed in the Engineering Analysis panel.
                  </li>
                ) : null}
              </ul>
            )}
          </>
        )}
        {isMovingComponent(instance) ? (
          <ClearanceField
            instanceId={instance.id}
            value={clearanceValue}
            onCommit={onClearanceCommit}
          />
        ) : null}
      </EngineeringSection>
    </>
  );
}

/* ------------------------------------------------------------------------- */
/* Selected connection properties                                             */
/* ------------------------------------------------------------------------- */

export function StudioConnectionProperties({
  connection,
  analysis,
  componentNames,
  analysisUpdating = false,
  analysisError = null,
  onRemoveConnection,
  onSelectInstance,
  onClosePanel,
}: {
  connection: StudioConnection;
  analysis: StudioConnectionAnalysis | null;
  componentNames: Readonly<Record<string, string>>;
  analysisUpdating?: boolean;
  analysisError?: string | null;
  onRemoveConnection: (connectionId: string) => void;
  onSelectInstance: (instanceId: string) => void;
  onClosePanel?: () => void;
}) {
  const sourceName = componentLabel(connection.sourceInstanceId, componentNames);
  const targetName = componentLabel(connection.targetInstanceId, componentNames);
  const status = analysis?.status ?? "invalid";
  const validation = analysis?.validation ?? null;
  const analysisUnavailable = !analysisUpdating && Boolean(analysisError) && !analysis;
  const sourcePointName =
    analysis?.sourcePointName ?? connection.sourcePointId.split(":").slice(1).join(":");
  const targetPointName =
    analysis?.targetPointName ?? connection.targetPointId.split(":").slice(1).join(":");

  return (
    <div className="flex min-h-0 flex-1 flex-col" data-testid="studio-connection-properties">
      <div className="flex items-center justify-between gap-2 border-b border-line px-3 py-3">
        <div className="flex items-center gap-2">
          <Plug className="h-4 w-4 text-accent" aria-hidden />
          <span className="font-mono text-[11px] font-medium tracking-[0.08em] text-ink">
            Connection details
          </span>
        </div>
        {onClosePanel ? (
          <button
            type="button"
            onClick={onClosePanel}
            aria-label="Return to normal selection"
            title="Return to normal selection"
            className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-line text-ink-muted hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45"
          >
            <X className="h-4 w-4" aria-hidden />
          </button>
        ) : null}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto p-3 scrollbar-subtle">
        <div className="flex flex-wrap items-center gap-1.5">
          {analysisUpdating ? (
            <Badge tone="neutral">
              <LoaderCircle className="h-3 w-3 animate-spin" aria-hidden />
              Checking…
            </Badge>
          ) : analysisUnavailable ? (
            <Badge tone="neutral">Analysis unavailable</Badge>
          ) : (
            <StudioConnectionStatusBadge status={status} />
          )}
          <Badge tone="outline">{connectionTypeLabel(connection.connectionType)}</Badge>
        </div>

        <dl className="mt-3 divide-y divide-line/70">
          <div className="py-1.5">
            <dt className="font-mono text-[10px] uppercase tracking-[0.06em] text-ink-faint">
              Connected components
            </dt>
            <dd className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-ink">
              <button
                type="button"
                onClick={() => onSelectInstance(connection.sourceInstanceId)}
                className="rounded border border-line bg-surface-subtle px-1.5 py-0.5 text-left hover:border-line-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45"
              >
                {sourceName}
              </button>
              <ArrowRight className="h-3 w-3 text-ink-faint" aria-hidden />
              <button
                type="button"
                onClick={() => onSelectInstance(connection.targetInstanceId)}
                className="rounded border border-line bg-surface-subtle px-1.5 py-0.5 text-left hover:border-line-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45"
              >
                {targetName}
              </button>
            </dd>
          </div>
          <div className="py-1.5">
            <dt className="font-mono text-[10px] uppercase tracking-[0.06em] text-ink-faint">
              Connection points
            </dt>
            <dd className="mt-1 text-[11px] leading-relaxed text-ink">
              {sourcePointName} <span className="text-ink-faint">↔</span> {targetPointName}
            </dd>
          </div>
          <div className="py-1.5">
            <dt className="font-mono text-[10px] uppercase tracking-[0.06em] text-ink-faint">
              Connection type
            </dt>
            <dd className="mt-1 text-[11px] text-ink">
              {connectionTypeLabel(connection.connectionType)}
            </dd>
          </div>
          {analysis?.separationCm != null ? (
            <div className="py-1.5">
              <dt className="font-mono text-[10px] uppercase tracking-[0.06em] text-ink-faint">
                Point separation
              </dt>
              <dd className="mt-1 font-mono text-[11px] text-ink">
                {analysis.separationCm.toFixed(2)} cm · {analysis.aligned ? "aligned" : "not aligned"}
              </dd>
            </div>
          ) : null}
        </dl>

        {analysisUpdating ? (
          <p role="status" className="mt-3 text-[11px] leading-relaxed text-ink-muted">
            Engineering analysis is updating. The previous result is not shown as current.
          </p>
        ) : analysisUnavailable ? (
          <p className="mt-3 rounded-md border border-danger/30 bg-danger-soft/30 px-2.5 py-2 text-[11px] leading-relaxed text-ink">
            Connection analysis could not run. Your design is unchanged. Retry from Engineering
            Analysis.
          </p>
        ) : (
          <>
            {analysis?.message ? (
              <p className="mt-3 rounded-md border border-danger/30 bg-danger-soft/30 px-2.5 py-2 text-[11px] leading-relaxed text-ink">
                {analysis.message}
              </p>
            ) : null}

            {validation ? (
              <div className="mt-3 space-y-2 border-t border-line pt-3">
                <p className="text-[11px] font-medium leading-snug text-ink">{validation.title}</p>
                <p className="text-[11px] leading-relaxed text-ink-muted">{validation.explanation}</p>
                <p className="text-[11px] leading-relaxed text-ink-muted">
                  <span className="font-medium text-ink">Next step:</span>{" "}
                  {validation.suggestedAction}
                </p>
                {validation.missingInformation.length > 0 ? (
                  <div>
                    <p className="font-mono text-[10px] uppercase tracking-[0.06em] text-ink-faint">
                      Missing information
                    </p>
                    <ul className="mt-1 list-disc space-y-0.5 pl-4 text-[11px] leading-relaxed text-ink-muted">
                      {validation.missingInformation.map((item) => (
                        <li key={item}>{item}</li>
                      ))}
                    </ul>
                  </div>
                ) : null}
                <EvidenceList evidence={validation.evidence} />
              </div>
            ) : null}
          </>
        )}

        <div className="mt-4 border-t border-line pt-3">
          <Button
            size="sm"
            variant="danger"
            className="min-h-10 w-full"
            aria-label="Remove connection"
            onClick={() => onRemoveConnection(connection.id)}
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden />
            Remove connection
          </Button>
          <p className="mt-2 text-[10px] leading-relaxed text-ink-faint">
            Removing a connection keeps both components where they are. You can undo the removal.
          </p>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------------- */
/* Engineering analysis panel                                                 */
/* ------------------------------------------------------------------------- */

function IssueButton({
  issue,
  names,
  onClick,
  active = false,
}: {
  issue: StudioValidationIssue;
  names: Readonly<Record<string, string>>;
  onClick: () => void;
  active?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`${CHECK_LABEL[issue.status]}: ${issue.title}`}
      className={cn(
        "flex min-h-9 w-full items-start gap-2 rounded-md border px-2 py-1.5 text-left text-[11px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45",
        active
          ? "border-accent/50 bg-accent/[0.08] text-ink"
          : "border-line bg-surface-subtle text-ink-muted hover:border-line-strong hover:text-ink",
      )}
    >
      <StudioCheckBadge status={issue.status} />
      <span className="min-w-0 flex-1">
        <span className="block font-medium leading-snug text-ink">{issue.title}</span>
        <span className="mt-0.5 block truncate text-[10px] text-ink-faint">
          {issue.category} · {affectedNames(issue.affectedInstanceIds, names)}
        </span>
      </span>
    </button>
  );
}

function OverviewTab({
  analysis,
  names,
}: {
  analysis: StudioAnalysis;
  names: Readonly<Record<string, string>>;
}) {
  const { overview } = analysis;
  const metrics: Array<{ label: string; value: string; tone?: "ok" | "warn" | "danger" | "info" }> = [
    { label: "Placed components", value: String(overview.componentCount) },
    {
      label: "Known mass",
      value: formatKnownTotal(overview.knownMassG, overview.unknownMassCount, formatStudioMass),
    },
    {
      label: "Known cost",
      value: formatKnownTotal(overview.knownCostUsd, overview.unknownCostCount, formatStudioCost),
    },
    { label: "Overall dimensions", value: formatDimensions(overview.assemblyDimensionsCm) },
    { label: "Passed checks", value: String(overview.checkCounts.pass), tone: "ok" },
    { label: "Warnings", value: String(overview.checkCounts.warning), tone: "warn" },
    { label: "Failures", value: String(overview.checkCounts.fail), tone: "danger" },
    { label: "Unknown checks", value: String(overview.checkCounts.unknown), tone: "info" },
  ];
  return (
    <div className="space-y-3">
      <dl className="grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-4">
        {metrics.map((metric) => (
          <div key={metric.label} className="min-w-0">
            <dt className="font-mono text-[10px] uppercase tracking-[0.06em] text-ink-faint">
              {metric.label}
            </dt>
            <dd
              className={cn(
                "mt-0.5 font-mono text-[11px] leading-snug text-ink",
                metric.tone === "ok" && "text-ok",
                metric.tone === "warn" && "text-warn",
                metric.tone === "danger" && "text-danger",
                metric.tone === "info" && "text-info",
              )}
            >
              {metric.value}
            </dd>
          </div>
        ))}
      </dl>

      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-line pt-2 text-[11px] text-ink-muted">
        <span className="inline-flex items-center gap-1.5">
          <Plug className="h-3.5 w-3.5 text-ink-faint" aria-hidden />
          {overview.connections.total} {overview.connections.total === 1 ? "connection" : "connections"}
        </span>
        <span>
          {overview.connections.compatible} compatible · {overview.connections.incompatible} incompatible ·{" "}
          {overview.connections.invalid} invalid · {overview.connections.unknown} unknown
        </span>
        <span>
          {overview.connections.unconnectedComponents.length} unconnected{" "}
          {overview.connections.unconnectedComponents.length === 1 ? "component" : "components"}
        </span>
      </div>

      {overview.connections.unconnectedComponents.length > 0 ? (
        <div>
          <p className="font-mono text-[10px] uppercase tracking-[0.06em] text-ink-faint">
            Unconnected components
          </p>
          <div className="mt-1 flex flex-wrap gap-1">
            {overview.connections.unconnectedComponents.map((id) => (
              <Badge key={id} tone="neutral">
                {componentLabel(id, names)}
              </Badge>
            ))}
          </div>
        </div>
      ) : null}

      <p className="rounded-md border border-line bg-surface-subtle px-2.5 py-2 text-[10px] leading-relaxed text-ink-faint">
        FORGE checks connection rules, approximate component geometry, and the existing catalog
        compatibility engine. It does not certify structural, thermal, electrical, or manufacturing
        safety. Unknown data is never treated as a pass. Model shapes are simplified primitives.
      </p>
    </div>
  );
}

function ConnectionsTab({
  analysis,
  names,
  onFocusConnection,
}: {
  analysis: StudioAnalysis;
  names: Readonly<Record<string, string>>;
  onFocusConnection: (connectionId: string) => void;
}) {
  const connections = analysis.connections;
  return (
    <div className="space-y-2.5">
      <p className="font-mono text-[10px] text-ink-faint">
        {analysis.overview.connections.total} established · {analysis.overview.connections.compatible}{" "}
        compatible · {analysis.overview.connections.incompatible} incompatible ·{" "}
        {analysis.overview.connections.unknown} unknown · {analysis.overview.connections.invalid} invalid
      </p>
      {connections.length === 0 ? (
        <p className="rounded-md border border-dashed border-line px-3 py-3 text-[11px] leading-relaxed text-ink-muted">
          No connections yet. Choose a connection point in the component properties, then choose a
          compatible point on another component.
        </p>
      ) : (
        <ul className="space-y-1" aria-label="Design connections">
          {connections.map((connection) => {
            const sourceName = componentLabel(connection.sourceInstanceId, names);
            const targetName = componentLabel(connection.targetInstanceId, names);
            return (
              <li key={connection.connectionId}>
                <button
                  type="button"
                  onClick={() => onFocusConnection(connection.connectionId)}
                  aria-label={`Focus connection ${sourceName} to ${targetName}`}
                  className="flex min-h-9 w-full items-start gap-2 rounded-md border border-line bg-surface-subtle px-2 py-1.5 text-left text-[11px] text-ink-muted hover:border-line-strong hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45"
                >
                  <Unplug className="mt-0.5 h-3.5 w-3.5 shrink-0 text-ink-faint" aria-hidden />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium text-ink">
                      {sourceName} → {targetName}
                    </span>
                    <span className="mt-0.5 block truncate text-[10px] text-ink-faint">
                      {connectionTypeLabel(connection.connectionType)} ·{" "}
                      {connection.sourcePointName ?? connection.sourcePointId} ↔{" "}
                      {connection.targetPointName ?? connection.targetPointId}
                    </span>
                    {connection.message ? (
                      <span className="mt-0.5 block text-[10px] leading-relaxed text-danger">
                        {connection.message}
                      </span>
                    ) : connection.validation ? (
                      <span className="mt-0.5 block text-[10px] leading-relaxed text-ink-faint">
                        {connection.validation.suggestedAction}
                      </span>
                    ) : null}
                  </span>
                  <StudioConnectionStatusBadge status={connection.status} />
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {analysis.overview.connections.unconnectedComponents.length > 0 ? (
        <div>
          <p className="font-mono text-[10px] uppercase tracking-[0.06em] text-ink-faint">
            Unconnected components
          </p>
          <div className="mt-1 flex flex-wrap gap-1">
            {analysis.overview.connections.unconnectedComponents.map((id) => (
              <Badge key={id} tone="neutral">
                {componentLabel(id, names)}
              </Badge>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}

function SpatialTab({
  analysis,
  names,
  onFocusIssue,
  focusedIssueId,
}: {
  analysis: StudioAnalysis;
  names: Readonly<Record<string, string>>;
  onFocusIssue: (issue: StudioValidationIssue) => void;
  focusedIssueId: string | null;
}) {
  return (
    <div className="space-y-2.5">
      <div className="rounded-md border border-line bg-surface-subtle px-2.5 py-2">
        <p className="font-mono text-[10px] uppercase tracking-[0.06em] text-ink-faint">
          Overall assembly dimensions
        </p>
        <p className="mt-0.5 font-mono text-[11px] text-ink">
          X {analysis.assemblyDimensionsCm ? `${analysis.assemblyDimensionsCm.x.toFixed(1)} cm` : "Unavailable"}{" "}
          · Y {analysis.assemblyDimensionsCm ? `${analysis.assemblyDimensionsCm.y.toFixed(1)} cm` : "Unavailable"}{" "}
          · Z {analysis.assemblyDimensionsCm ? `${analysis.assemblyDimensionsCm.z.toFixed(1)} cm` : "Unavailable"}
        </p>
        <p className="mt-1 text-[10px] leading-relaxed text-ink-faint">
          Rotated bounding boxes from component models. Dimensions are approximate because all
          Studio shapes are simplified primitives.
        </p>
      </div>
      {analysis.spatialIssues.length === 0 ? (
        <p className="rounded-md border border-dashed border-line px-3 py-3 text-[11px] leading-relaxed text-ink-muted">
          No spatial issues were reported in the checks that could run. This is not a full collision
          or clearance certification.
        </p>
      ) : (
        <ul className="space-y-1" aria-label="Spatial checks">
          {analysis.spatialIssues.map((issue) => (
            <li key={issue.id}>
              <IssueButton
                issue={issue}
                names={names}
                onClick={() => onFocusIssue(issue)}
                active={focusedIssueId === issue.id}
              />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function CompatibilityTab({
  analysis,
  names,
  onFocusIssue,
  focusedIssueId,
}: {
  analysis: StudioAnalysis;
  names: Readonly<Record<string, string>>;
  onFocusIssue: (issue: StudioValidationIssue) => void;
  focusedIssueId: string | null;
}) {
  const groups: Array<{ title: string; issues: StudioValidationIssue[] }> = [
    {
      title: "Electrical checks",
      issues: analysis.compatibilityIssues.filter((issue) => issue.category === "electrical"),
    },
    {
      title: "Mechanical checks",
      issues: analysis.compatibilityIssues.filter((issue) => issue.category === "mechanical"),
    },
    {
      title: "Component-role checks",
      issues: analysis.compatibilityIssues.filter((issue) => issue.category === "role"),
    },
    {
      title: "Missing specification information",
      issues: analysis.compatibilityIssues.filter((issue) => issue.category === "information"),
    },
  ];
  return (
    <div className="space-y-3">
      <p className="text-[10px] leading-relaxed text-ink-faint">
        Evaluated by the existing FORGE deterministic compatibility engine using catalog
        specifications. Conditions and unknown values are not shown as passes.
      </p>
      {groups.map((group) => (
        <section key={group.title} aria-label={group.title}>
          <h3 className="font-mono text-[10px] font-medium uppercase tracking-[0.06em] text-ink-faint">
            {group.title} ({group.issues.length})
          </h3>
          {group.issues.length === 0 ? (
            <p className="mt-1 text-[11px] text-ink-muted">No findings in this group.</p>
          ) : (
            <ul className="mt-1.5 space-y-1">
              {group.issues.map((issue) => (
                <li key={issue.id}>
                  <IssueButton
                    issue={issue}
                    names={names}
                    onClick={() => onFocusIssue(issue)}
                    active={focusedIssueId === issue.id}
                  />
                </li>
              ))}
            </ul>
          )}
        </section>
      ))}
    </div>
  );
}

function IssuesTab({
  analysis,
  names,
  focusedIssueId,
  onFocusIssue,
  onApplyAdjustment,
}: {
  analysis: StudioAnalysis;
  names: Readonly<Record<string, string>>;
  focusedIssueId: string | null;
  onFocusIssue: (issue: StudioValidationIssue) => void;
  onApplyAdjustment: (issue: StudioValidationIssue) => void;
}) {
  if (analysis.issues.length === 0) {
    return (
      <p className="rounded-md border border-dashed border-line px-3 py-3 text-[11px] leading-relaxed text-ink-muted">
        No checks have produced findings for this design yet. Add components to begin.
      </p>
    );
  }
  return (
    <ul className="space-y-1.5" aria-label="Engineering issues">
      {analysis.issues.map((issue) => {
        const active = focusedIssueId === issue.id;
        const adjustment = issue.proposedAdjustment ?? null;
        return (
          <li
            key={issue.id}
            data-testid="studio-issue"
            data-issue-id={issue.id}
            data-issue-status={issue.status}
            className={cn(
              "rounded-md border",
              active ? "border-accent/50 bg-accent/[0.06]" : "border-line bg-surface-subtle",
            )}
          >
            <button
              type="button"
              onClick={() => onFocusIssue(issue)}
              aria-expanded={active}
              aria-label={`${CHECK_LABEL[issue.status]}: ${issue.title}`}
              className="flex min-h-9 w-full items-start gap-2 rounded-md px-2 py-1.5 text-left text-[11px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45"
            >
              <StudioCheckBadge status={issue.status} />
              <span className="min-w-0 flex-1">
                <span className="block font-medium leading-snug text-ink">{issue.title}</span>
                <span className="mt-0.5 block truncate text-[10px] text-ink-faint">
                  {issue.category} · {affectedNames(issue.affectedInstanceIds, names)}
                </span>
              </span>
            </button>
            {active ? (
              <div className="space-y-1.5 border-t border-line px-2.5 py-2 text-[11px] leading-relaxed text-ink-muted">
                <p>{issue.explanation}</p>
                <p>
                  <span className="font-medium text-ink">Suggested action:</span>{" "}
                  {issue.suggestedAction}
                </p>
                {issue.approximateLocationCm ? (
                  <p className="font-mono text-[10px] text-ink-faint">
                    Approx. location: X {issue.approximateLocationCm.x.toFixed(1)} · Y{" "}
                    {issue.approximateLocationCm.y.toFixed(1)} · Z{" "}
                    {issue.approximateLocationCm.z.toFixed(1)} cm
                  </p>
                ) : null}
                <EvidenceList evidence={issue.evidence} />
                {adjustment ? (
                  <div className="mt-2 flex flex-wrap items-center gap-2 rounded border border-accent/30 bg-surface px-2 py-2">
                    <p className="min-w-0 flex-1 basis-[220px] text-[10px] leading-relaxed text-ink-muted">
                      {adjustment.description} Applying changes only this step. Undo is available.
                    </p>
                    <Button
                      size="sm"
                      variant="secondary"
                      className="min-h-9"
                      data-testid="studio-apply-adjustment"
                      aria-label={`Apply suggested adjustment: ${adjustment.label}`}
                      onClick={() => onApplyAdjustment(issue)}
                    >
                      <Lightbulb className="h-3.5 w-3.5" aria-hidden />
                      Apply suggested adjustment
                    </Button>
                  </div>
                ) : null}
              </div>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}

export interface StudioAnalysisPanelProps {
  analysis: StudioAnalysis | null;
  updating: boolean;
  quickSpatial: {
    overlaps: number;
    failures: number;
    warnings: number;
    unknown: number;
  } | null;
  error: string | null;
  activeTab: StudioAnalysisTab;
  focusedIssueId: string | null;
  componentNames: Readonly<Record<string, string>>;
  onTabChange: (tab: StudioAnalysisTab) => void;
  onClose: () => void;
  onRetry: () => void;
  onFocusIssue: (issue: StudioValidationIssue) => void;
  onApplyAdjustment: (issue: StudioValidationIssue) => void;
  onFocusConnection: (connectionId: string) => void;
}

export function StudioAnalysisPanel({
  analysis,
  updating,
  quickSpatial,
  error,
  activeTab,
  focusedIssueId,
  componentNames,
  onTabChange,
  onClose,
  onRetry,
  onFocusIssue,
  onApplyAdjustment,
  onFocusConnection,
}: StudioAnalysisPanelProps) {
  const tabs: Array<{ id: StudioAnalysisTab; label: string; count?: number }> = [
    { id: "overview", label: "Overview" },
    { id: "connections", label: "Connections", count: analysis?.connections.length },
    { id: "spatial", label: "Spatial", count: analysis?.spatialIssues.length },
    {
      id: "compatibility",
      label: "Compatibility",
      count: analysis?.compatibilityIssues.length,
    },
    { id: "issues", label: "Issues", count: analysis?.issues.length },
  ];

  return (
    <section
      aria-label="Engineering analysis"
      data-testid="studio-analysis-panel"
      className="flex max-h-[34dvh] min-h-[120px] min-w-0 shrink flex-col overflow-hidden border-t border-line bg-surface lg:max-h-[250px]"
    >
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-line bg-surface-raised/50 px-3 py-1.5">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-medium tracking-[0.06em] text-ink">
            <Activity className="h-3.5 w-3.5 text-accent" aria-hidden />
            ENGINEERING ANALYSIS
          </span>
          {analysis && !error ? (
            <Badge tone={analysisStatusTone(analysis.status)} dot data-testid="studio-analysis-status">
              {analysisStatusLabel(analysis.status)}
            </Badge>
          ) : null}
          {updating ? (
            <span className="inline-flex items-center gap-1 text-[10px] text-accent" role="status">
              <LoaderCircle className="h-3 w-3 animate-spin" aria-hidden />
              Updating analysis…
            </span>
          ) : analysis && !error ? (
            <span className="font-mono text-[10px] text-ink-faint">
              Updated {formatEvaluatedTime(analysis.evaluatedAt)}
            </span>
          ) : null}
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close engineering analysis"
          className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-line text-ink-muted hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45"
        >
          <X className="h-3.5 w-3.5" aria-hidden />
        </button>
      </div>

      {error ? (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-2 px-3 py-3">
          <p className="min-w-0 flex-1 basis-[260px] text-xs leading-relaxed text-ink">
            <span className="font-medium text-danger">Analysis failed.</span> {error} Your design is
            unchanged.
          </p>
          <Button size="sm" variant="secondary" className="min-h-9" onClick={onRetry}>
            Retry analysis
          </Button>
        </div>
      ) : updating ? (
        <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-1.5 px-4 py-4 text-center">
          <LoaderCircle className="h-4 w-4 animate-spin text-accent" aria-hidden />
          <p className="text-xs text-ink">Updating engineering analysis…</p>
          {quickSpatial ? (
            <p className="font-mono text-[10px] text-ink-faint" data-testid="studio-quick-spatial">
              Live spatial check: {quickSpatial.overlaps} overlap
              {quickSpatial.overlaps === 1 ? "" : "s"} · {quickSpatial.failures} failure
              {quickSpatial.failures === 1 ? "" : "s"} · {quickSpatial.warnings} warning
              {quickSpatial.warnings === 1 ? "" : "s"} · {quickSpatial.unknown} unknown
            </p>
          ) : null}
        </div>
      ) : analysis ? (
        <>
          <div
            role="tablist"
            aria-label="Engineering analysis sections"
            className="flex shrink-0 flex-wrap items-center gap-0.5 border-b border-line bg-surface-subtle/50 px-2 py-1"
          >
            {tabs.map((tab) => {
              const selected = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  id={`studio-analysis-tab-${tab.id}`}
                  aria-label={tab.label}
                  aria-selected={selected}
                  aria-controls={`studio-analysis-panel-${tab.id}`}
                  onClick={() => onTabChange(tab.id)}
                  className={cn(
                    "inline-flex min-h-8 items-center gap-1 rounded border px-2 font-mono text-[10px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45",
                    selected
                      ? "border-accent/50 bg-accent/15 text-ink"
                      : "border-transparent text-ink-muted hover:bg-surface-raised hover:text-ink",
                  )}
                >
                  {tab.label}
                  {tab.count != null ? (
                    <span aria-hidden className="text-[9px] text-ink-faint">
                      {tab.count}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>

          <div
            role="tabpanel"
            id={`studio-analysis-panel-${activeTab}`}
            aria-labelledby={`studio-analysis-tab-${activeTab}`}
            tabIndex={0}
            className="min-h-0 flex-1 overflow-y-auto p-3 focus-visible:outline-none scrollbar-subtle"
          >
            {activeTab === "overview" ? (
              <OverviewTab analysis={analysis} names={componentNames} />
            ) : null}
            {activeTab === "connections" ? (
              <ConnectionsTab
                analysis={analysis}
                names={componentNames}
                onFocusConnection={onFocusConnection}
              />
            ) : null}
            {activeTab === "spatial" ? (
              <SpatialTab
                analysis={analysis}
                names={componentNames}
                onFocusIssue={onFocusIssue}
                focusedIssueId={focusedIssueId}
              />
            ) : null}
            {activeTab === "compatibility" ? (
              <CompatibilityTab
                analysis={analysis}
                names={componentNames}
                onFocusIssue={onFocusIssue}
                focusedIssueId={focusedIssueId}
              />
            ) : null}
            {activeTab === "issues" ? (
              <IssuesTab
                analysis={analysis}
                names={componentNames}
                focusedIssueId={focusedIssueId}
                onFocusIssue={onFocusIssue}
                onApplyAdjustment={onApplyAdjustment}
              />
            ) : null}
          </div>
        </>
      ) : null}
    </section>
  );
}
