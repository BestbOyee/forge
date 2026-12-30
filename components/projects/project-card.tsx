import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import type { EngineeringProject } from "@/types/project";
import { Progress } from "@/components/ui/progress";
import { buttonClasses } from "@/components/ui/button";
import {
  ComplexityBadge,
  DisciplineBadge,
  ProjectStatusBadge,
} from "@/components/engineering/badges";
import { buildProjectRoadmap } from "@/lib/workflow/roadmap";
import { formatDate } from "@/lib/utils/format";

export function ProjectRow({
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
    <li className="grid gap-3 px-4 py-4 transition-colors duration-150 hover:bg-surface-raised/25 sm:px-5 lg:grid-cols-[minmax(0,1fr)_180px_110px_auto] lg:items-center lg:gap-5">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-1.5">
          <ProjectStatusBadge status={project.status} />
          <DisciplineBadge discipline={project.discipline} />
          <ComplexityBadge complexity={project.complexity} />
        </div>
        <h3 className="mt-2 text-sm font-semibold leading-snug tracking-[-0.01em] text-ink">
          <Link
            href={`/projects/${project.id}`}
            className="rounded-sm transition-colors hover:text-accent-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45"
          >
            {project.title}
          </Link>
        </h3>
        <p className="mt-0.5 line-clamp-1 text-xs leading-relaxed text-ink-muted">
          {project.description || project.originalIdea}
        </p>
      </div>

      <div className="min-w-0">
        <div className="flex items-center justify-between gap-2 font-mono text-[10px] text-ink-faint">
          <span>
            {progress.hasBlueprint
              ? `${progress.completedStages}/${progress.totalStages} stages`
              : "Blueprint pending"}
          </span>
          <span className="text-ink-muted">{progress.percent}%</span>
        </div>
        <Progress
          value={progress.percent}
          label={`${project.title} stage progress`}
          className="mt-2"
        />
      </div>

      <div className="font-mono text-[11px] text-ink-faint lg:text-right">
        <span className="lg:hidden">Updated </span>
        {formatDate(project.updatedAt)}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 lg:justify-end">
        <Link
          href={`/projects/${project.id}`}
          className={buttonClasses({ variant: "secondary", size: "sm" })}
        >
          Open
          <ArrowRight className="h-3.5 w-3.5" aria-hidden />
        </Link>
        {actions}
      </div>
    </li>
  );
}
