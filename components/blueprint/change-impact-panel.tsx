"use client";

import {
  ArrowRight,
  BookOpen,
  Check,
  CircleAlert,
  GitCompareArrows,
  Layers,
  ShieldExclamationPoint,
  X,
} from "lucide-react";
import type { ProjectChangePreview } from "@/lib/blueprint/workflow";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, SectionLabel } from "@/components/ui/card";
import {
  EngineProvenanceBadge,
  OverallStatusBadge,
} from "@/components/engineering/badges";
import { CompletedValidityBadge } from "@/components/blueprint/build-badges";

export interface ChangeImpactPanelProps {
  preview: ProjectChangePreview;
  busy?: boolean;
  onApprove: () => void;
  onCancel: () => void;
}

const ACTION_LABELS = {
  update: "Update",
  add: "Add",
  remove: "Preserve as history",
} as const;

export function ChangeImpactPanel({
  preview,
  busy = false,
  onApprove,
  onCancel,
}: ChangeImpactPanelProps) {
  const { report } = preview;
  const taskTitleById = new Map<string, string>();
  for (const task of preview.nextBuildBlueprint?.tasks ?? []) {
    taskTitleById.set(task.id, task.title);
  }
  // Unaffected task titles come from the next blueprint first, then the current
  // project blueprint as fallback.
  const unaffectedTitles = report.unaffectedTaskIds.map(
    (id, index) =>
      taskTitleById.get(id) ??
      `Unaffected task ${index + 1} (${id})`,
  );

  return (
    <Card className="border-accent/50 shadow-[0_0_0_1px_rgba(242,179,90,0.08)]">
      <CardHeader className="border-b border-accent/20 pb-3 sm:pb-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <GitCompareArrows className="h-4 w-4 text-accent" aria-hidden />
            <CardTitle>Change impact report — approval required</CardTitle>
            <EngineProvenanceBadge />
            <Badge tone="accent">{preview.proposed.kind.replace(/-/g, " ")}</Badge>
          </div>
          <p className="mt-2 text-sm font-semibold text-ink">
            Proposed change: {preview.title}
          </p>
          <p className="mt-1 text-sm leading-relaxed text-ink-muted">{preview.summary}</p>
        </div>
      </CardHeader>
      <CardContent className="space-y-4 pt-4 sm:pt-4">
        <Alert tone="accent" title="Nothing has been changed yet">
          Review what this change affects below. The project, compatibility results, feasibility
          analysis, build plan, and your completed-task history stay untouched until you approve.
          Unaffected tasks are preserved as they are, and completed work is never erased.
        </Alert>

        <p className="text-sm leading-relaxed text-ink-muted">{report.summary}</p>

        {/* Affected tasks */}
        <section>
          <div className="flex items-center gap-2">
            <Layers className="h-4 w-4 text-warn" aria-hidden />
            <h4 className="text-sm font-semibold text-ink">
              Affected build tasks ({report.affected.tasks.length})
            </h4>
          </div>
          {report.affected.tasks.length === 0 ? (
            <p className="mt-1.5 text-xs text-ink-muted">
              No build tasks need revision from this change. Non-task project data may still update.
            </p>
          ) : (
            <ul className="mt-2 space-y-2">
              {report.affected.tasks.map((task) => (
                <li
                  key={`${task.taskId}-${task.action}`}
                  className="rounded-md border border-warn/25 bg-warn-soft/25 px-3 py-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-sm font-medium text-ink">{task.title}</span>
                    <Badge tone={task.action === "remove" ? "neutral" : "warn"}>
                      {ACTION_LABELS[task.action]}
                    </Badge>
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-ink-muted">{task.reason}</p>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Completed task integrity */}
        <section>
          <div className="flex items-center gap-2">
            <ShieldExclamationPoint className="h-4 w-4 text-warn" aria-hidden />
            <h4 className="text-sm font-semibold text-ink">
              Completed task integrity ({report.completedTaskImpact.length})
            </h4>
          </div>
          {report.completedTaskImpact.length === 0 ? (
            <p className="mt-1.5 text-xs text-ink-muted">
              No completed tasks are affected by this change. All completed work remains valid.
            </p>
          ) : (
            <>
              <p className="mt-1.5 text-xs text-ink-muted">
                Completed work is never deleted automatically. Each completed task is classified so
                you know what stays valid and what to revisit:
              </p>
              <ul className="mt-2 space-y-2">
                {report.completedTaskImpact.map((impact) => (
                  <li
                    key={impact.taskId}
                    className="rounded-md border border-line bg-surface-subtle px-3 py-2.5"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-medium text-ink">{impact.title}</span>
                      <CompletedValidityBadge validity={impact.validity} />
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-ink-muted">{impact.reason}</p>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>

        {/* Unaffected tasks */}
        <section>
          <div className="flex items-center gap-2">
            <Check className="h-4 w-4 text-ok" aria-hidden />
            <h4 className="text-sm font-semibold text-ink">
              Unaffected tasks preserved ({report.unaffectedTaskIds.length})
            </h4>
          </div>
          {report.unaffectedTaskIds.length === 0 ? (
            <p className="mt-1.5 text-xs text-ink-muted">
              No existing tasks are unaffected by this change.
            </p>
          ) : (
            <details className="mt-2 rounded-md border border-line bg-surface-subtle px-3 py-2.5">
              <summary className="cursor-pointer text-xs font-medium text-ink-muted hover:text-ink">
                Show unaffected tasks
              </summary>
              <ul className="mt-2 flex flex-wrap gap-1.5">
                {unaffectedTitles.map((title, index) => (
                  <li
                    key={`${report.unaffectedTaskIds[index]}-${index}`}
                    className="rounded border border-line bg-surface px-2 py-1 text-xs text-ink-muted"
                  >
                    {title}
                  </li>
                ))}
              </ul>
            </details>
          )}
          {report.unaffectedSummary.length > 0 ? (
            <ul className="mt-2 space-y-1">
              {report.unaffectedSummary.map((item, index) => (
                <li key={index} className="flex gap-2 text-xs leading-relaxed text-ink-muted">
                  <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-ink-faint" aria-hidden />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          ) : null}
        </section>

        {/* Compatibility and feasibility */}
        <div className="grid gap-3 md:grid-cols-2">
          <section className="rounded-md border border-line bg-surface-subtle px-3 py-3">
            <SectionLabel>Compatibility impact</SectionLabel>
            {report.compatibilityChange ? (
              <div className="mt-2 space-y-2 text-xs leading-relaxed text-ink-muted">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-[11px] text-ink-faint">Before</span>
                  <Badge tone="neutral">
                    {report.compatibilityChange.before.compatible} compatible ·{" "}
                    {report.compatibilityChange.before.conditional} conditional ·{" "}
                    {report.compatibilityChange.before.incompatible} incompatible ·{" "}
                    {report.compatibilityChange.before.unknown} unknown
                  </Badge>
                  <ArrowRight className="h-3.5 w-3.5 text-ink-faint" aria-hidden />
                  <span className="font-mono text-[11px] text-ink-faint">After</span>
                  <Badge tone="info">
                    {report.compatibilityChange.after.compatible} compatible ·{" "}
                    {report.compatibilityChange.after.conditional} conditional ·{" "}
                    {report.compatibilityChange.after.incompatible} incompatible ·{" "}
                    {report.compatibilityChange.after.unknown} unknown
                  </Badge>
                </div>
                <p>{report.compatibilityChange.summary}</p>
                {report.compatibilityChange.affectedResultIds.length > 0 ? (
                  <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-ink-faint">
                    {report.compatibilityChange.affectedResultIds.length} affected compatibility
                    result{report.compatibilityChange.affectedResultIds.length === 1 ? "" : "s"} will
                    be re-evaluated after approval.
                  </p>
                ) : null}
              </div>
            ) : (
              <p className="mt-1.5 text-xs text-ink-muted">
                No compatibility results are affected by this change.
              </p>
            )}
          </section>
          <section className="rounded-md border border-line bg-surface-subtle px-3 py-3">
            <SectionLabel>Feasibility impact</SectionLabel>
            {report.feasibilityChange ? (
              <div className="mt-2 space-y-2 text-xs leading-relaxed text-ink-muted">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-mono text-[11px] text-ink-faint">Before</span>
                  <OverallStatusBadge status={report.feasibilityChange.beforeStatus} />
                  <ArrowRight className="h-3.5 w-3.5 text-ink-faint" aria-hidden />
                  <span className="font-mono text-[11px] text-ink-faint">After</span>
                  <OverallStatusBadge status={report.feasibilityChange.afterStatus} />
                </div>
                <p>{report.feasibilityChange.summary}</p>
              </div>
            ) : (
              <p className="mt-1.5 text-xs text-ink-muted">
                Feasibility status is not changed by this revision.
              </p>
            )}
          </section>
        </div>

        {/* Resources and learning */}
        <div className="grid gap-3 md:grid-cols-2">
          <section>
            <SectionLabel>Resource requirement changes</SectionLabel>
            {report.resourceChanges.length === 0 ? (
              <p className="mt-1.5 text-xs text-ink-muted">
                No required resources change.
              </p>
            ) : (
              <ul className="mt-1.5 space-y-1">
                {report.resourceChanges.map((item, index) => (
                  <li key={index} className="flex gap-2 text-xs leading-relaxed text-ink-muted">
                    <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-ink-faint" aria-hidden />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
          <section>
            <div className="flex items-center gap-1.5">
              <BookOpen className="h-3.5 w-3.5 text-info" aria-hidden />
              <SectionLabel>Learning pathway changes ({report.affected.learning.length})</SectionLabel>
            </div>
            {report.affected.learning.length === 0 ? (
              <p className="mt-1.5 text-xs text-ink-muted">
                The learning pathway is unchanged.
              </p>
            ) : (
              <ul className="mt-1.5 space-y-1.5">
                {report.affected.learning.map((item) => (
                  <li key={`${item.id}-${item.action}`} className="flex gap-2 text-xs leading-relaxed text-ink-muted">
                    <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-ink-faint" aria-hidden />
                    <span>
                      <span className="font-medium text-ink">{item.concept}</span> — {item.reason}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 rounded-md border border-line bg-surface-subtle px-3 py-2.5">
          <CircleAlert className="h-4 w-4 shrink-0 text-warn" aria-hidden />
          <p className="text-xs leading-relaxed text-ink-muted">{report.approvalPrompt}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2 border-t border-line pt-4">
          <Button onClick={onApprove} loading={busy}>
            <Check className="h-4 w-4" aria-hidden />
            {busy ? "Applying change…" : "Approve and apply change"}
          </Button>
          <Button variant="secondary" onClick={onCancel} disabled={busy}>
            <X className="h-4 w-4" aria-hidden />
            Cancel
          </Button>
          <span className="text-xs text-ink-muted">
            A new blueprint revision and project history entry are recorded only after approval.
          </span>
        </div>
      </CardContent>
    </Card>
  );
}
