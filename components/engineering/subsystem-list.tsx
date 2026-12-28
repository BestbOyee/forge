import type {
  ProjectComponent,
  ProjectDependency,
  ProjectSubsystem,
} from "@/types/engineering";
import { Badge } from "@/components/ui/badge";

/**
 * Detailed subsystem cards. Optional Phase 2 fields are guarded so Phase 1
 * projects still render cleanly.
 */
export function SubsystemList({
  subsystems,
  components = [],
  dependencies = [],
}: {
  subsystems: ProjectSubsystem[];
  components?: ProjectComponent[];
  dependencies?: ProjectDependency[];
}) {
  if (subsystems.length === 0) {
    return <p className="text-sm text-ink-muted">No subsystems are listed.</p>;
  }

  const names = new Map(subsystems.map((subsystem) => [subsystem.id, subsystem.name]));
  const componentNames = new Map(components.map((component) => [component.id, component.name]));

  return (
    <ol className="space-y-3">
      {subsystems.map((subsystem, index) => {
        const componentIds = new Set(subsystem.componentIds ?? []);
        for (const component of components) {
          if (component.subsystemId === subsystem.id) componentIds.add(component.id);
        }
        const subsystemComponents = Array.from(componentIds)
          .map((id) => ({ id, name: componentNames.get(id) }))
          .filter((item): item is { id: string; name: string } => Boolean(item.name));
        const subsystemDependencies = dependencies.filter(
          (dependency) => dependency.subsystemId === subsystem.id,
        );

        return (
          <li
            key={subsystem.id}
            className="rounded-md border border-line bg-surface-subtle p-4"
            aria-label={`${subsystem.name} subsystem`}
          >
            <div className="flex items-start gap-3">
              <span
                className="mt-0.5 font-mono text-xs text-accent"
                aria-hidden
              >
                {String(index + 1).padStart(2, "0")}
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="text-sm font-semibold text-ink">{subsystem.name}</h3>
                    <p className="mt-1 text-sm leading-relaxed text-ink-muted">
                      {subsystem.purpose || subsystem.function}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <Badge tone="neutral">{subsystemComponents.length} components</Badge>
                    <Badge tone="neutral">{subsystem.dependencies.length} dependencies</Badge>
                  </div>
                </div>

                <div className="mt-2 grid gap-2 text-xs leading-relaxed text-ink-muted sm:grid-cols-2">
                  <div>
                    <p className="font-mono text-[10px] uppercase tracking-[0.1em] text-ink-faint">
                      Function
                    </p>
                    <p className="mt-0.5">{subsystem.function}</p>
                  </div>
                  <div>
                    <p className="font-mono text-[10px] uppercase tracking-[0.1em] text-ink-faint">
                      Description
                    </p>
                    <p className="mt-0.5">{subsystem.description}</p>
                  </div>
                </div>

                {(subsystem.requiredFunctions ?? []).length > 0 ? (
                  <div className="mt-3">
                    <p className="font-mono text-[10px] uppercase tracking-[0.1em] text-ink-faint">
                      Required functions
                    </p>
                    <ul className="mt-1 space-y-1">
                      {(subsystem.requiredFunctions ?? []).map((item) => (
                        <li key={item} className="flex gap-2 text-xs leading-relaxed text-ink">
                          <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-accent" aria-hidden />
                          <span>{item}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}

                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  <div>
                    <p className="font-mono text-[10px] uppercase tracking-[0.1em] text-ink-faint">
                      Associated components
                    </p>
                    {subsystemComponents.length > 0 ? (
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        {subsystemComponents.map((component) => (
                          <Badge key={component.id} tone="outline">
                            {component.name}
                          </Badge>
                        ))}
                      </div>
                    ) : (
                      <p className="mt-1 text-xs text-ink-faint">None linked yet.</p>
                    )}
                  </div>

                  <div>
                    <p className="font-mono text-[10px] uppercase tracking-[0.1em] text-ink-faint">
                      Depends on
                    </p>
                    {subsystemDependencies.length > 0 ? (
                      <ul className="mt-1.5 space-y-1.5">
                        {subsystemDependencies.map((dependency) => (
                          <li key={dependency.id} className="text-xs leading-relaxed">
                            <span className="font-medium text-ink">
                              {names.get(dependency.dependsOnId) ?? dependency.dependsOnId}
                            </span>
                            <span className="text-ink-muted"> — {dependency.description}</span>
                            <span className="mt-0.5 block text-warn">
                              If unavailable: {dependency.ifUnavailable}
                            </span>
                          </li>
                        ))}
                      </ul>
                    ) : subsystem.dependencies.length > 0 ? (
                      <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                        {subsystem.dependencies.map((dependencyId) => (
                          <Badge key={dependencyId} tone="neutral">
                            {names.get(dependencyId) ?? dependencyId}
                          </Badge>
                        ))}
                      </div>
                    ) : (
                      <p className="mt-1 text-xs text-ink-faint">
                        No dependencies; works on its own.
                      </p>
                    )}
                  </div>
                </div>

                {(subsystem.majorChallenges ?? []).length > 0 ||
                (subsystem.completionCriteria ?? []).length > 0 ? (
                  <div className="mt-3 grid gap-3 border-t border-line pt-3 sm:grid-cols-2">
                    {(subsystem.majorChallenges ?? []).length > 0 ? (
                      <div>
                        <p className="font-mono text-[10px] uppercase tracking-[0.1em] text-ink-faint">
                          Major challenges
                        </p>
                        <ul className="mt-1 space-y-1">
                          {(subsystem.majorChallenges ?? []).map((item) => (
                            <li key={item} className="text-xs leading-relaxed text-ink-muted">
                              {item}
                            </li>
                          ))}
                        </ul>
                      </div>
                    ) : null}
                    {(subsystem.completionCriteria ?? []).length > 0 ? (
                      <div>
                        <p className="font-mono text-[10px] uppercase tracking-[0.1em] text-ink-faint">
                          Completion criteria
                        </p>
                        <ul className="mt-1 space-y-1">
                          {(subsystem.completionCriteria ?? []).map((item) => (
                            <li key={item} className="text-xs leading-relaxed text-ink-muted">
                              {item}
                            </li>
                          ))}
                        </ul>
                      </div>
                    ) : null}
                  </div>
                ) : null}
              </div>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
