"use client";

import { ArrowRight, CircleCheck, ListChecks, Target } from "lucide-react";
import type { BuildBlueprint } from "@/types/blueprint";
import { getBlueprintNextSteps } from "@/lib/blueprint/dependencies";
import { getBlueprintProgress } from "@/lib/blueprint/progress";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, SectionLabel } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";

export interface NextStepsCardProps {
  blueprint: BuildBlueprint;
  onOpenTask: (taskId: string) => void;
  onOpenBuildPlan: () => void;
}

/** Compact "Next Steps" card shown in the project workspace aside. */
export function NextStepsCard({
  blueprint,
  onOpenTask,
  onOpenBuildPlan,
}: NextStepsCardProps) {
  const nextSteps = getBlueprintNextSteps(blueprint.tasks, blueprint.stages);
  const progress = getBlueprintProgress(blueprint.tasks, blueprint.stages);

  return (
    <Card className="border-accent/30">
      <CardHeader className="pb-3 sm:pb-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Target className="h-4 w-4 text-accent" aria-hidden />
            <CardTitle>Next steps</CardTitle>
          </div>
          <Badge tone="outline">Revision {blueprint.revision}</Badge>
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs text-ink-muted">
            <span>
              {progress.completedTasks}/{progress.totalTasks} tasks completed
            </span>
            <span className="font-mono text-ink-faint">{progress.percent}%</span>
          </div>
          <Progress value={progress.percent} label="Build plan progress" />
          <div className="flex flex-wrap gap-1.5 text-[11px]">
            <Badge tone="info">{progress.readyTasks} ready</Badge>
            <Badge tone="warn">{progress.blockedTasks} blocked</Badge>
            <Badge tone="accent">{progress.inProgressTasks} in progress</Badge>
          </div>
        </div>

        {nextSteps.allComplete ? (
          <div className="rounded-md border border-ok/30 bg-ok-soft/40 px-3 py-2.5 text-xs leading-relaxed text-ink-muted">
            <p className="flex items-center gap-1.5 font-medium text-ink">
              <CircleCheck className="h-3.5 w-3.5 text-ok" aria-hidden />
              All build tasks are complete and valid
            </p>
            <p className="mt-1">Review final integration and testing in the build plan.</p>
          </div>
        ) : nextSteps.recommended ? (
          <div className="rounded-md border border-accent/35 bg-accent/[0.06] px-3 py-2.5">
            <SectionLabel className="text-accent">Recommended next action</SectionLabel>
            <p className="mt-1 text-xs font-semibold text-ink">
              {nextSteps.recommended.title}
            </p>
            <p className="mt-1 text-xs leading-relaxed text-ink-muted">
              {nextSteps.recommended.why}
            </p>
            <Button
              size="sm"
              className="mt-2"
              onClick={() => onOpenTask(nextSteps.recommended!.taskId)}
              aria-label={`Open recommended next step: ${nextSteps.recommended.title}`}
            >
              Open task
              <ArrowRight className="h-3.5 w-3.5" aria-hidden />
            </Button>
          </div>
        ) : (
          <div className="rounded-md border border-warn/30 bg-warn-soft/40 px-3 py-2.5 text-xs leading-relaxed text-ink-muted">
            No task is ready right now. Check the blockers in the build plan.
          </div>
        )}

        {nextSteps.missingPrerequisites.length > 0 ? (
          <div>
            <SectionLabel>What is blocking progress</SectionLabel>
            <ul className="mt-1 space-y-1">
              {nextSteps.missingPrerequisites.slice(0, 3).map((item, index) => (
                <li key={index} className="text-[11px] leading-relaxed text-ink-muted">
                  • {item}
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        <Button size="sm" variant="secondary" className="w-full" onClick={onOpenBuildPlan}>
          <ListChecks className="h-3.5 w-3.5" aria-hidden />
          Open build plan
        </Button>
      </CardContent>
    </Card>
  );
}
