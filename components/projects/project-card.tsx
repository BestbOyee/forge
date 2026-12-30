import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowRight, Clock } from "lucide-react";
import type { EngineeringProject } from "@/types/project";
import { Card } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { buttonClasses } from "@/components/ui/button";
import {
  ComplexityBadge,
  DisciplineBadge,
  ProjectStatusBadge,
} from "@/components/engineering/badges";
import { buildProjectRoadmap } from "@/lib/workflow/roadmap";
import { formatDate } from "@/lib/utils/format";

export function ProjectCard({
  project,
  actions,
}: {
  project: EngineeringProject;
  actions?: ReactNode;
}) {
  const roadmap = buildProjectRoadmap(project);
  const progress = project.blueprint
    ? {
        hasBlueprint: true,
        completedStages: roadmap.completedStages,
        totalStages: roadmap.totalStages,
        percent: roadmap.overallProgressPercent,
      }
    : { hasBlueprint: false, completedStages: 0, totalStages: 0, percent: 0 };

  return (
    <Card className="flex h-full flex-col transition-colors duration-150 hover:border-line-strong">
      <div className="flex flex-1 flex-col gap-3 p-4 sm:p-5">
        <div className="flex flex-wrap items-center gap-1.5">
          <ProjectStatusBadge status={project.status} />
          <DisciplineBadge discipline={project.discipline} />
          <ComplexityBadge complexity={project.complexity} />
        </div>

        <div>
          <h3 className="text-[15px] font-semibold leading-snug tracking-[-0.01em] text-ink">
            <Link
              href={`/projects/${project.id}`}
              className="rounded-sm transition-colors hover:text-accent-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/55"
            >
              {project.title}
            </Link>
          </h3>
          <p className="mt-1 line-clamp-2 text-sm leading-relaxed text-ink-muted">
            {project.description || project.originalIdea}
          </p>
        </div>

        <div className="mt-auto space-y-2 pt-1">
          <div className="flex items-center justify-between gap-2 text-xs text-ink-muted">
            {progress.hasBlueprint ? (
              <span>
                {progress.completedStages} of {progress.totalStages} stages complete
              </span>
            ) : (
              <span>Blueprint not generated yet</span>
            )}
            <span className="font-mono text-[11px] text-ink-faint">{progress.percent}%</span>
          </div>
          <Progress value={progress.percent} label={`${project.title} stage progress`} />
          <p className="flex items-center gap-1.5 text-xs text-ink-faint">
            <Clock className="h-3.5 w-3.5" aria-hidden />
            Updated {formatDate(project.updatedAt)}
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line px-4 py-2.5 sm:px-5">
        <Link
          href={`/projects/${project.id}`}
          className={buttonClasses({ variant: "secondary", size: "sm" })}
        >
          Open workspace
          <ArrowRight className="h-3.5 w-3.5" aria-hidden />
        </Link>
        {actions}
      </div>
    </Card>
  );
}
