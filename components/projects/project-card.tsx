import type { ReactNode } from "react";
import Link from "next/link";
import type { EngineeringProject } from "@/types/project";
import { Progress } from "@/components/ui/progress";
import { ProjectStatusBadge } from "@/components/engineering/badges";
import { DISCIPLINE_INFO } from "@/lib/engineering/disciplines";
import { buildProjectRoadmap } from "@/lib/workflow/roadmap";

export function ProjectRow({
  project,
  actions,
}: {
  project: EngineeringProject;
  actions?: ReactNode;
}) {
  const roadmap = project.blueprint ? buildProjectRoadmap(project) : null;
  const percent = roadmap?.overallProgressPercent ?? 0;

  return (
    <li className="grid gap-3 px-4 py-3.5 transition-colors duration-150 hover:bg-surface-raised/35 sm:px-5 lg:grid-cols-[minmax(0,1fr)_160px_120px_auto] lg:items-center lg:gap-5">
      <div className="min-w-0">
        <h3 className="truncate text-sm font-semibold leading-snug tracking-[-0.01em] text-ink">
          <Link
            href={`/projects/${project.id}`}
            className="rounded-sm transition-colors hover:text-accent-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45"
          >
            {project.title}
          </Link>
        </h3>
        <p className="mt-0.5 truncate text-xs text-ink-muted">
          {DISCIPLINE_INFO[project.discipline].label}
        </p>
      </div>

      <div className="flex items-center gap-2">
        <Progress
          value={percent}
          label={`${project.title} project progress`}
          className="h-1 flex-1"
        />
        <span className="w-9 shrink-0 text-right font-mono text-[11px] text-ink-muted">
          {roadmap ? `${percent}%` : "—"}
        </span>
      </div>

      <div className="lg:text-right">
        <ProjectStatusBadge status={project.status} />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 lg:justify-end">
        {actions}
      </div>
    </li>
  );
}
