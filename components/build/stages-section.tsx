"use client";

import { ChevronRight, Hammer, ShieldExclamationPoint } from "lucide-react";
import type { EngineeringProject } from "@/types/project";
import type { ConstructionStage } from "@/types/build";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { TaskStatusBadge } from "@/components/blueprint/build-badges";
import { ResourceStatusBadge, SectionIntro } from "./shared-ui";

export interface StagesSectionProps {
  project: EngineeringProject;
  stages: ConstructionStage[];
  onOpenTask: (taskId: string) => void;
}

export function StagesSection({ project, stages, onOpenTask }: StagesSectionProps) {
  const tasks = project.buildBlueprint?.tasks ?? [];
  if (stages.length === 0) {
    return (
      <Card>
        <CardHeader>
          <div>
            <CardTitle>Construction stages</CardTitle>
            <CardDescription>
              Construction stages are derived from your actual engineering blueprint and subsystem architecture.
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-ink-muted">
            This project does not have a build blueprint yet. Open the Build Plan tab to generate the adaptive build
            plan first; then stages and tasks will appear here automatically.
          </p>
        </CardContent>
      </Card>
    );
  }
  return (
    <div className="space-y-4">
      <SectionIntro title="Construction stages">
        Stages come from the actual blueprint subsystems, components, and task prerequisites. A task cannot start until
        its prerequisite tasks are validly completed.
      </SectionIntro>
      {stages.map((stage, index) => {
        const stageTasks = stage.taskIds
          .map((taskId) => tasks.find((task) => task.id === taskId))
          .filter((task): task is NonNullable<typeof task> => task != null);
        return (
          <Card key={stage.id}>
            <CardHeader>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-[10px] text-ink-faint">Stage {index + 1}</span>
                  <TaskStatusBadge status={stage.status} />
                  {stage.supervisionRequired ? (
                    <Badge tone="warn">
                      <ShieldExclamationPoint className="h-3 w-3" aria-hidden /> Supervision advised
                    </Badge>
                  ) : null}
                </div>
                <CardTitle className="mt-1.5 text-base">{stage.title}</CardTitle>
                <CardDescription>{stage.objective}</CardDescription>
              </div>
              <div className="w-full max-w-[200px] space-y-1.5">
                <div className="flex items-center justify-between text-xs text-ink-muted">
                  <span>
                    {stage.completedTasks}/{stage.totalTasks} tasks
                  </span>
                  <span className="font-mono text-ink-faint">{stage.progressPercent}%</span>
                </div>
                <Progress value={stage.progressPercent} label={`${stage.title} progress`} />
              </div>
            </CardHeader>
            <CardContent className="space-y-3">
              {stage.subsystemNames.length > 0 ? (
                <div className="flex flex-wrap gap-1.5">
                  {stage.subsystemNames.map((name) => (
                    <Badge key={name} tone="outline">
                      Subsystem: {name}
                    </Badge>
                  ))}
                </div>
              ) : null}
              <div className="grid gap-3 text-sm sm:grid-cols-2">
                <div>
                  <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-ink-faint">Required components</p>
                  {stage.requiredComponents.length === 0 ? (
                    <p className="mt-1 text-xs text-ink-muted">No specific components listed.</p>
                  ) : (
                    <ul className="mt-1.5 space-y-1">
                      {stage.requiredComponents.map((component) => (
                        <li key={component.id} className="flex flex-wrap items-center gap-1.5 text-xs text-ink-muted">
                          <span>
                            {component.name} × {component.quantity}
                          </span>
                          <ResourceStatusBadge status={component.status} />
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
                <div className="space-y-2">
                  <div>
                    <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-ink-faint">Tools & materials</p>
                    <p className="mt-1 text-xs text-ink-muted">
                      {stage.requiredTools.length > 0 ? `Tools: ${stage.requiredTools.join(", ")}` : "No special tools listed."}
                    </p>
                    <p className="mt-0.5 text-xs text-ink-muted">
                      {stage.requiredMaterials.length > 0 ? `Materials: ${stage.requiredMaterials.join(", ")}` : "No materials listed."}
                    </p>
                  </div>
                  {stage.prerequisiteStageTitles.length > 0 ? (
                    <div>
                      <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-ink-faint">Prerequisite stages</p>
                      <p className="mt-1 text-xs text-ink-muted">{stage.prerequisiteStageTitles.join(", ")}</p>
                    </div>
                  ) : null}
                </div>
              </div>
              {stage.safetyConsiderations.length > 0 ? (
                <div className="rounded-md border border-warn/30 bg-warn-soft/40 px-3 py-2">
                  <p className="text-xs font-semibold text-warn">Safety considerations</p>
                  <ul className="mt-1 list-disc space-y-1 pl-4 text-xs leading-relaxed text-warn">
                    {stage.safetyConsiderations.slice(0, 5).map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                </div>
              ) : null}
              <div>
                <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-ink-faint">Construction tasks</p>
                <ul className="mt-2 space-y-2">
                  {stageTasks.length === 0 ? (
                    <li className="text-xs text-ink-muted">No tasks in this stage.</li>
                  ) : (
                    stageTasks.map((task) => (
                      <li key={task.id} className="rounded-md border border-line bg-surface-subtle px-3 py-2.5">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-sm font-medium text-ink">{task.title}</span>
                              <TaskStatusBadge status={task.status} />
                            </div>
                            <p className="mt-1 text-xs leading-relaxed text-ink-muted">{task.purpose}</p>
                            {task.blockedReason ? <p className="mt-1 text-xs text-warn">Blocked: {task.blockedReason}</p> : null}
                            {task.revisionReason ? <p className="mt-1 text-xs text-danger">Needs revision: {task.revisionReason}</p> : null}
                          </div>
                          <Button size="sm" variant="secondary" onClick={() => onOpenTask(task.id)}>
                            <Hammer className="h-3.5 w-3.5" aria-hidden />
                            Instructions
                            <ChevronRight className="h-3.5 w-3.5" aria-hidden />
                          </Button>
                        </div>
                      </li>
                    ))
                  )}
                </ul>
              </div>
              <details className="rounded-md border border-line bg-surface-subtle px-3 py-2">
                <summary className="cursor-pointer text-xs font-medium text-ink-muted">Expected outcome and completion criteria</summary>
                <p className="mt-2 text-xs leading-relaxed text-ink-muted">
                  <span className="font-medium text-ink">Expected outcome:</span> {stage.expectedOutcome || "Not specified."}
                </p>
                {stage.completionCriteria.length > 0 ? (
                  <ul className="mt-1.5 list-disc space-y-1 pl-4 text-xs leading-relaxed text-ink-muted">
                    {stage.completionCriteria.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                ) : null}
              </details>
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
}
