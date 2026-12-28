"use client";

import { BookOpen, CheckCircle2, ChevronRight, GraduationCap, Target } from "lucide-react";
import type { BuildBlueprint, LearningRequirement } from "@/types/blueprint";
import type { ExperienceLevel } from "@/types/engineering";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  SectionLabel,
} from "@/components/ui/card";

export interface LearningPathwayPanelProps {
  blueprint: BuildBlueprint;
  experienceLevel: ExperienceLevel;
  onOpenTask: (taskId: string) => void;
}

const LEVEL_LABELS: Record<ExperienceLevel, string> = {
  beginner: "Beginner",
  intermediate: "Intermediate",
  advanced: "Advanced",
};

function RequirementCard({
  requirement,
  index,
  blueprint,
  onOpenTask,
}: {
  requirement: LearningRequirement;
  index: number;
  blueprint: BuildBlueprint;
  onOpenTask: (taskId: string) => void;
}) {
  const relatedTasks = requirement.relatedTaskIds
    .map((id) => blueprint.tasks.find((task) => task.id === id))
    .filter((task): task is NonNullable<typeof task> => task != null);

  return (
    <article className="rounded-md border border-line bg-surface-subtle p-3.5 sm:p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex min-w-0 items-start gap-3">
          <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-line bg-surface font-mono text-xs font-semibold text-ink-muted">
            {index + 1}
          </span>
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-ink">{requirement.concept}</h3>
            <div className="mt-1 flex flex-wrap items-center gap-1.5">
              <Badge tone="outline">Difficulty: {LEVEL_LABELS[requirement.difficulty]}</Badge>
              {requirement.source === "challenge" ? (
                <Badge tone="info">From project requirements</Badge>
              ) : null}
            </div>
          </div>
        </div>
      </div>

      <p className="mt-3 text-sm leading-relaxed text-ink-muted">{requirement.explanation}</p>

      <div className="mt-3 rounded-md border border-accent/25 bg-accent/[0.04] px-3 py-2.5">
        <p className="flex items-start gap-2 text-xs leading-relaxed text-ink-muted">
          <Target className="mt-0.5 h-3.5 w-3.5 shrink-0 text-accent" aria-hidden />
          <span>
            <span className="font-medium text-ink">Why it matters for this project: </span>
            {requirement.whyItMatters}
          </span>
        </p>
      </div>

      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <div>
          <SectionLabel>Prerequisite concepts</SectionLabel>
          {requirement.prerequisiteConcepts.length === 0 ? (
            <p className="mt-1 text-xs text-ink-muted">None — you can start here.</p>
          ) : (
            <p className="mt-1 text-xs leading-relaxed text-ink-muted">
              {requirement.prerequisiteConcepts.join(" · ")}
            </p>
          )}
        </div>
        <div>
          <SectionLabel>Suggested learning activity</SectionLabel>
          <p className="mt-1 text-xs leading-relaxed text-ink-muted">
            {requirement.suggestedActivity}
          </p>
        </div>
      </div>

      {relatedTasks.length > 0 ? (
        <div className="mt-3 border-t border-line pt-3">
          <SectionLabel>Related build tasks</SectionLabel>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {relatedTasks.map((task) => (
              <Button
                key={task.id}
                size="sm"
                variant="secondary"
                onClick={() => onOpenTask(task.id)}
                aria-label={`Open task from learning: ${task.title}`}
              >
                {task.title}
                <ChevronRight className="h-3 w-3" aria-hidden />
              </Button>
            ))}
          </div>
        </div>
      ) : null}
    </article>
  );
}

export function LearningPathwayPanel({
  blueprint,
  experienceLevel,
  onOpenTask,
}: LearningPathwayPanelProps) {
  const concepts = [...blueprint.learningPathway].sort((a, b) => a.order - b.order);
  const relatedTaskCount = new Set(concepts.flatMap((concept) => concept.relatedTaskIds)).size;

  return (
    <div className="space-y-5">
      <Card>
        <CardHeader>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <GraduationCap className="h-4 w-4 text-accent" aria-hidden />
              <CardTitle>Learning pathway</CardTitle>
              <Badge tone="accent">{LEVEL_LABELS[experienceLevel]} level</Badge>
            </div>
            <CardDescription>
              Concepts selected from {blueprint.title}&apos;s actual build tasks, architecture, and
              challenges — not a generic course catalog. Explanations are adapted to your stated
              experience level and each concept links back to the tasks where you will use it.
            </CardDescription>
          </div>
          <div className="flex flex-wrap gap-2 text-xs text-ink-muted">
            <span className="rounded-md border border-line bg-surface-subtle px-2.5 py-1.5">
              <span className="font-semibold text-ink">{concepts.length}</span> concepts
            </span>
            <span className="rounded-md border border-line bg-surface-subtle px-2.5 py-1.5">
              Linked to <span className="font-semibold text-ink">{relatedTaskCount}</span> build tasks
            </span>
          </div>
        </CardHeader>
        <CardContent>
          {concepts.length === 0 ? (
            <div className="rounded-md border border-dashed border-line px-4 py-6 text-center text-sm text-ink-muted">
              <BookOpen className="mx-auto mb-2 h-5 w-5 text-ink-faint" aria-hidden />
              No learning concepts were derived for this blueprint yet. Add requirements or select
              components, then revise the build plan.
            </div>
          ) : (
            <ol className="space-y-3">
              {concepts.map((requirement, index) => (
                <li key={requirement.id}>
                  <RequirementCard
                    requirement={requirement}
                    index={index}
                    blueprint={blueprint}
                    onOpenTask={onOpenTask}
                  />
                </li>
              ))}
            </ol>
          )}
          <div className="mt-4 flex flex-wrap items-center gap-2 text-[11px] text-ink-faint">
            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden />
            Learning concepts are generated deterministically from the project and its tasks. The
            pathway does not track separate grades or mark concepts as completed.
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
