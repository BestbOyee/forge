import type { ProjectSubsystem } from "@/types/engineering";
import { Badge } from "@/components/ui/badge";

export function SubsystemList({ subsystems }: { subsystems: ProjectSubsystem[] }) {
  if (subsystems.length === 0) {
    return <p className="text-sm text-ink-muted">No subsystems are listed.</p>;
  }

  const names = new Map(subsystems.map((subsystem) => [subsystem.id, subsystem.name]));

  return (
    <ol className="grid gap-3 sm:grid-cols-2">
      {subsystems.map((subsystem, index) => (
        <li key={subsystem.id} className="rounded-md border border-line bg-surface-subtle p-4">
          <div className="flex items-start gap-3">
            <span className="mt-0.5 font-mono text-xs text-accent" aria-hidden>
              {String(index + 1).padStart(2, "0")}
            </span>
            <div className="min-w-0 flex-1">
              <h3 className="text-sm font-semibold text-ink">{subsystem.name}</h3>
              <p className="mt-1 text-sm leading-relaxed text-ink-muted">{subsystem.function}</p>
              <p className="mt-1.5 text-xs leading-relaxed text-ink-faint">{subsystem.description}</p>
              {subsystem.dependencies.length > 0 ? (
                <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                  <span className="font-mono text-[10px] uppercase tracking-[0.1em] text-ink-faint">
                    Depends on
                  </span>
                  {subsystem.dependencies.map((dependencyId) => (
                    <Badge key={dependencyId} tone="neutral">
                      {names.get(dependencyId) ?? dependencyId}
                    </Badge>
                  ))}
                </div>
              ) : null}
            </div>
          </div>
        </li>
      ))}
    </ol>
  );
}
