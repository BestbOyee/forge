import { Check, CircleCheck, Clock, Layers, ListChecks, Play, RotateCcw } from "lucide-react";
import type { ProjectComponent, ProjectStage, StageStatus } from "@/types/engineering";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { StageStatusBadge } from "@/components/engineering/badges";
import { cn } from "@/lib/utils/format";

export function StageList({
  stages,
  components,
  onStatusChange,
  busyStageId,
}: {
  stages: ProjectStage[];
  components: ProjectComponent[];
  onStatusChange?: (stageId: string, status: StageStatus) => void;
  busyStageId?: string | null;
}) {
  const componentNames = new Map(components.map((component) => [component.id, component.name]));
  const editable = typeof onStatusChange === "function";

  return (
    <ol className="space-y-3">
      {stages.map((stage, index) => {
        const busy = busyStageId === stage.id;
        const isActive = stage.status === "in-progress" || (editable && index === stages.findIndex((s) => s.status !== "completed"));
        return (
          <li
            key={stage.id}
            id={`stage-${stage.id}`}
            className={cn(
              "scroll-mt-24 rounded-md border bg-surface-subtle p-4 transition-colors",
              stage.status === "in-progress"
                ? "border-accent/45"
                : "border-line",
            )}
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex min-w-0 items-start gap-3">
                <span
                  className={cn(
                    "flex h-7 w-7 shrink-0 items-center justify-center rounded-md border font-mono text-xs",
                    stage.status === "completed"
                      ? "border-ok/40 bg-ok-soft text-ok"
                      : stage.status === "in-progress"
                        ? "border-accent/50 bg-accent/10 text-accent"
                        : "border-line bg-surface text-ink-muted",
                  )}
                  aria-hidden
                >
                  {stage.status === "completed" ? <CircleCheck className="h-4 w-4" /> : index + 1}
                </span>
                <div className="min-w-0">
                  <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-ink-faint">
                    Stage {index + 1} of {stages.length}
                    {isActive && stage.status === "not-started" ? " · next up" : ""}
                  </p>
                  <h3
                    className={cn(
                      "mt-0.5 text-sm font-semibold text-ink sm:text-[15px]",
                      stage.status === "completed" && "text-ink-muted",
                    )}
                  >
                    {stage.title}
                  </h3>
                </div>
              </div>
              <StageStatusBadge status={stage.status} />
            </div>

            <p className="mt-3 text-sm leading-relaxed text-ink-muted">{stage.description}</p>

            <div className="mt-3 grid gap-2 text-xs text-ink-muted sm:grid-cols-2">
              <p className="flex items-start gap-1.5">
                <Clock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-ink-faint" aria-hidden />
                <span>
                  <span className="text-ink-faint">Estimated time: </span>
                  {stage.estimatedDuration}
                </span>
              </p>
              {stage.requiredComponents.length > 0 ? (
                <p className="flex items-start gap-1.5">
                  <Layers className="mt-0.5 h-3.5 w-3.5 shrink-0 text-ink-faint" aria-hidden />
                  <span>
                    <span className="text-ink-faint">Components: </span>
                    {stage.requiredComponents
                      .map((id) => componentNames.get(id) ?? id)
                      .join(", ")}
                  </span>
                </p>
              ) : null}
            </div>

            {stage.prerequisites.length > 0 ? (
              <div className="mt-3">
                <p className="mb-1 font-mono text-[10px] uppercase tracking-[0.12em] text-ink-faint">
                  Before you start
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {stage.prerequisites.map((prerequisite) => (
                    <Badge key={prerequisite} tone="neutral">
                      {prerequisite}
                    </Badge>
                  ))}
                </div>
              </div>
            ) : null}

            {stage.completionCriteria.length > 0 ? (
              <div className="mt-3 rounded-md border border-line bg-surface p-3">
                <p className="mb-1.5 flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.12em] text-ink-faint">
                  <ListChecks className="h-3.5 w-3.5" aria-hidden />
                  Completion criteria
                </p>
                <ul className="space-y-1.5">
                  {stage.completionCriteria.map((criterion) => (
                    <li key={criterion} className="flex gap-2 text-sm leading-relaxed text-ink-muted">
                      <Check
                        className={cn(
                          "mt-0.5 h-3.5 w-3.5 shrink-0",
                          stage.status === "completed" ? "text-ok" : "text-ink-faint",
                        )}
                        aria-hidden
                      />
                      <span>{criterion}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}

            <p className="mt-3 text-xs leading-relaxed text-ink-muted">
              <span className="font-mono text-[10px] uppercase tracking-[0.1em] text-ink-faint">
                Expected result:
              </span>{" "}
              {stage.expectedResult}
            </p>

            {editable ? (
              <div className="mt-4 flex flex-wrap items-center gap-2">
                {stage.status === "not-started" ? (
                  <Button
                    size="sm"
                    variant="secondary"
                    loading={busy}
                    onClick={() => onStatusChange?.(stage.id, "in-progress")}
                  >
                    <Play className="h-3.5 w-3.5" aria-hidden />
                    Start stage
                  </Button>
                ) : null}
                {stage.status === "in-progress" ? (
                  <>
                    <Button
                      size="sm"
                      variant="primary"
                      loading={busy}
                      onClick={() => onStatusChange?.(stage.id, "completed")}
                    >
                      <Check className="h-3.5 w-3.5" aria-hidden />
                      Mark complete
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={busy}
                      onClick={() => onStatusChange?.(stage.id, "not-started")}
                    >
                      <RotateCcw className="h-3.5 w-3.5" aria-hidden />
                      Reset
                    </Button>
                  </>
                ) : null}
                {stage.status === "completed" ? (
                  <Button
                    size="sm"
                    variant="secondary"
                    loading={busy}
                    onClick={() => onStatusChange?.(stage.id, "not-started")}
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden />
                    Reopen stage
                  </Button>
                ) : null}
              </div>
            ) : null}
          </li>
        );
      })}
    </ol>
  );
}
