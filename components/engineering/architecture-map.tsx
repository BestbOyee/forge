"use client";

import { useId, useMemo, useState } from "react";
import type { KeyboardEvent } from "react";
import { ArrowRight, ChevronDown, ChevronRight, Info, Layers, Maximize2, Minimize2 } from "lucide-react";
import type {
  ProjectComponent,
  ProjectDependency,
  ProjectSubsystem,
} from "@/types/engineering";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils/format";

const NODE_W = 208;
const COLLAPSED_H = 46;
const EXPANDED_H = 96;
const GAP_X = 56;
const GAP_Y = 24;
const PAD = 20;
const TOP = 96;
const MIN_WIDTH = 620;
const FONT_MONO = "var(--font-mono), ui-monospace, monospace";

interface PositionedNode {
  subsystem: ProjectSubsystem;
  x: number;
  y: number;
  height: number;
  level: number;
}

interface Edge {
  id: string;
  subsystemId: string;
  dependsOnId: string;
  description: string;
  ifUnavailable: string;
}

function truncateText(value: string, max: number): string {
  const trimmed = value.trim();
  return trimmed.length > max ? `${trimmed.slice(0, max - 1).trimEnd()}…` : trimmed;
}

function wrapText(value: string, maxChars: number, maxLines: number): string[] {
  const words = value.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let current = "";
  let consumed = 0;

  for (const word of words) {
    if (consumed >= words.length) break;
    const candidate = current ? `${current} ${word}` : word;
    if (candidate.length <= maxChars) {
      current = candidate;
      consumed += 1;
    } else {
      if (current) lines.push(current);
      current = word;
      consumed += 1;
      if (lines.length === maxLines) {
        // The word that opened this extra line is not shown.
        consumed -= 1;
        current = "";
        break;
      }
    }
  }
  if (current && lines.length < maxLines) {
    lines.push(current);
  } else if (lines.length > maxLines) {
    return lines.slice(0, maxLines);
  }
  if (lines.length === maxLines && consumed < words.length) {
    lines[maxLines - 1] = `${truncateText(lines[maxLines - 1], maxChars - 1)}…`;
  }
  return lines;
}

/** Assign each subsystem to a dependency level (providers left, dependents right). */
function computeLevels(subsystems: ProjectSubsystem[]): string[][] {
  const ids = new Set(subsystems.map((subsystem) => subsystem.id));
  const level = new Map<string, number>(subsystems.map((subsystem) => [subsystem.id, 0]));
  const count = subsystems.length;

  for (let pass = 0; pass < count; pass += 1) {
    let changed = false;
    for (const subsystem of subsystems) {
      let next = 0;
      for (const dependency of subsystem.dependencies) {
        if (!ids.has(dependency) || dependency === subsystem.id) continue;
        next = Math.max(next, (level.get(dependency) ?? 0) + 1);
      }
      const capped = Math.min(next, Math.max(0, count - 1));
      if ((level.get(subsystem.id) ?? 0) !== capped) {
        level.set(subsystem.id, capped);
        changed = true;
      }
    }
    if (!changed) break;
  }

  const groups = new Map<number, string[]>();
  for (const subsystem of subsystems) {
    const key = level.get(subsystem.id) ?? 0;
    const group = groups.get(key) ?? [];
    group.push(subsystem.id);
    groups.set(key, group);
  }
  return Array.from(groups.entries())
    .sort(([a], [b]) => a - b)
    .map(([, idsInLevel]) => idsInLevel);
}

function matchesKey(event: KeyboardEvent, action: () => void): void {
  if (event.key === "Enter" || event.key === " ") {
    event.preventDefault();
    action();
  }
}

export interface ArchitectureMapProps {
  title: string;
  subsystems: ProjectSubsystem[];
  dependencies: ProjectDependency[];
  components: ProjectComponent[];
}

/**
 * Interactive system map. Subsystems are placed in dependency levels, drawn as
 * an SVG node diagram with real dependency links, and can be expanded,
 * collapsed, and selected to inspect their details and failure effects.
 */
export function ArchitectureMap({
  title,
  subsystems,
  dependencies,
  components,
}: ArchitectureMapProps) {
  const rawId = useId();
  const markerBase = `arch-${rawId.replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const accentMarker = `${markerBase}-accent`;
  const mutedMarker = `${markerBase}-muted`;

  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set());
  const [selectedId, setSelectedId] = useState<string | null>(subsystems[0]?.id ?? null);

  // Keep selection valid when the blueprint changes (for example after switching alternatives).
  // A derived value avoids a state update in an effect.
  const resolvedSelectedId =
    selectedId && subsystems.some((subsystem) => subsystem.id === selectedId)
      ? selectedId
      : (subsystems[0]?.id ?? null);

  const subsystemIds = useMemo(() => new Set(subsystems.map((s) => s.id)), [subsystems]);
  const subsystemName = useMemo(
    () => new Map(subsystems.map((subsystem) => [subsystem.id, subsystem.name])),
    [subsystems],
  );

  const edges = useMemo<Edge[]>(() => {
    if (dependencies.length > 0) {
      return dependencies
        .filter(
          (dependency) =>
            dependency.subsystemId !== dependency.dependsOnId &&
            subsystemIds.has(dependency.subsystemId) &&
            subsystemIds.has(dependency.dependsOnId),
        )
        .map((dependency) => ({
          id: dependency.id,
          subsystemId: dependency.subsystemId,
          dependsOnId: dependency.dependsOnId,
          description: dependency.description,
          ifUnavailable: dependency.ifUnavailable,
        }));
    }
    // Fallback for older blueprints without explained dependency details.
    return subsystems.flatMap((subsystem) =>
      subsystem.dependencies
        .filter((dep) => dep !== subsystem.id && subsystemIds.has(dep))
        .map((dep) => ({
          id: `${subsystem.id}->${dep}`,
          subsystemId: subsystem.id,
          dependsOnId: dep,
          description: `${subsystem.name} depends on ${subsystemName.get(dep) ?? dep}.`,
          ifUnavailable: `If ${subsystemName.get(dep) ?? dep} is unavailable or incompatible, ${subsystem.name} cannot work reliably.`,
        })),
    );
  }, [dependencies, subsystemIds, subsystemName, subsystems]);

  const layout = useMemo(() => {
    const levels = computeLevels(subsystems);
    const byId = new Map(subsystems.map((subsystem) => [subsystem.id, subsystem]));
    const levelHeights = levels.map((ids) => {
      const heights = ids.map((id) => (collapsed.has(id) ? COLLAPSED_H : EXPANDED_H));
      return heights.reduce((sum, height) => sum + height, 0) + Math.max(0, ids.length - 1) * GAP_Y;
    });
    const maxColumnHeight = Math.max(0, ...levelHeights);
    const positions = new Map<string, PositionedNode>();

    levels.forEach((ids, levelIndex) => {
      let y = TOP + (maxColumnHeight - levelHeights[levelIndex]) / 2;
      ids.forEach((id) => {
        const subsystem = byId.get(id);
        if (!subsystem) return;
        const height = collapsed.has(id) ? COLLAPSED_H : EXPANDED_H;
        positions.set(id, {
          subsystem,
          x: PAD + levelIndex * (NODE_W + GAP_X),
          y,
          height,
          level: levelIndex,
        });
        y += height + GAP_Y;
      });
    });

    const columnCount = Math.max(1, levels.length);
    const width = Math.max(
      MIN_WIDTH,
      PAD * 2 + columnCount * NODE_W + Math.max(0, columnCount - 1) * GAP_X,
    );
    const height = TOP + maxColumnHeight + 20;
    return { positions, width, height, levels };
  }, [collapsed, subsystems]);

  if (subsystems.length === 0) {
    return <p className="text-sm text-ink-muted">No subsystems are listed yet.</p>;
  }

  const selectedPosition = resolvedSelectedId
    ? layout.positions.get(resolvedSelectedId)
    : undefined;
  const selectedSubsystem = selectedPosition?.subsystem ?? null;

  const relatedIds = new Set<string>();
  if (resolvedSelectedId) {
    relatedIds.add(resolvedSelectedId);
    for (const edge of edges) {
      if (edge.subsystemId === resolvedSelectedId) relatedIds.add(edge.dependsOnId);
      if (edge.dependsOnId === resolvedSelectedId) relatedIds.add(edge.subsystemId);
    }
  }

  const allCollapsed = subsystems.every((subsystem) => collapsed.has(subsystem.id));

  function toggleCollapse(id: string) {
    setCollapsed((previous) => {
      const next = new Set(previous);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function expandAll() {
    setCollapsed(new Set());
  }

  function collapseAll() {
    setCollapsed(new Set(subsystems.map((subsystem) => subsystem.id)));
  }

  function selectSubsystem(id: string) {
    setSelectedId(id);
    // Selecting a collapsed subsystem expands it so its function is visible.
    setCollapsed((previous) => {
      if (!previous.has(id)) return previous;
      const next = new Set(previous);
      next.delete(id);
      return next;
    });
  }

  function componentCountFor(subsystem: ProjectSubsystem): number {
    const ids = new Set(subsystem.componentIds ?? []);
    for (const component of components) {
      if (component.subsystemId === subsystem.id) ids.add(component.id);
    }
    return ids.size;
  }

  const selectedDependencies = resolvedSelectedId
    ? edges.filter((edge) => edge.subsystemId === resolvedSelectedId)
    : [];
  const selectedComponents = selectedSubsystem
    ? components.filter(
        (component) =>
          component.subsystemId === selectedSubsystem.id ||
          (selectedSubsystem.componentIds ?? []).includes(component.id),
      )
    : [];

  const rootX = PAD;
  const rootY = 16;
  const rootW = 272;
  const rootH = 52;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5 text-xs text-ink-muted">
          <Badge tone="outline">{subsystems.length} subsystems</Badge>
          <Badge tone="outline">{edges.length} dependency links</Badge>
          <span className="hidden items-center gap-1.5 text-[11px] text-ink-faint sm:inline-flex">
            <ArrowRight className="h-3 w-3" aria-hidden />
            arrow points to the subsystem that depends on the other
          </span>
        </div>
        <div className="flex items-center gap-1.5">
          <Button size="sm" variant="ghost" onClick={expandAll} disabled={!collapsed.size}>
            <Maximize2 className="h-3.5 w-3.5" aria-hidden />
            Expand all
          </Button>
          <Button size="sm" variant="ghost" onClick={collapseAll} disabled={allCollapsed}>
            <Minimize2 className="h-3.5 w-3.5" aria-hidden />
            Collapse all
          </Button>
        </div>
      </div>

      <div className="overflow-x-auto rounded-md border border-line bg-surface-subtle">
        <div className="min-w-[620px]">
          <svg
            viewBox={`0 0 ${layout.width} ${layout.height}`}
            width="100%"
            role="img"
            aria-label={`System architecture diagram for ${title}`}
            className="block h-auto w-full"
          >
            <defs>
              <marker
                id={accentMarker}
                viewBox="0 0 10 10"
                refX="8"
                refY="5"
                markerWidth="6"
                markerHeight="6"
                orient="auto-start-reverse"
              >
                <path d="M 0 0 L 10 5 L 0 10 z" fill="#ff7a1a" />
              </marker>
              <marker
                id={mutedMarker}
                viewBox="0 0 10 10"
                refX="8"
                refY="5"
                markerWidth="6"
                markerHeight="6"
                orient="auto-start-reverse"
              >
                <path d="M 0 0 L 10 5 L 0 10 z" fill="#46556a" />
              </marker>
            </defs>

            {/* Project root node */}
            <g>
              <rect
                x={rootX}
                y={rootY}
                width={rootW}
                height={rootH}
                rx={8}
                fill="#11151b"
                stroke="#344152"
              />
              <rect x={rootX + 10} y={rootY + 12} width={3} height={rootH - 24} rx={1.5} fill="#ff7a1a" />
              <text
                x={rootX + 22}
                y={rootY + 21}
                fill="#9aa6b6"
                fontSize="8.5"
                fontFamily={FONT_MONO}
                letterSpacing="1.4"
              >
                PROJECT
              </text>
              <text x={rootX + 22} y={rootY + 38} fill="#e9edf3" fontSize="12.5" fontWeight="600">
                {truncateText(title, 31)}
              </text>
            </g>

            {/* Root connectors to each subsystem */}
            {Array.from(layout.positions.values()).map((node) => {
              const startX = rootX + rootW / 2;
              const startY = rootY + rootH;
              const endX = node.x + NODE_W / 2;
              const endY = node.y;
              const midY = (startY + endY) / 2;
              return (
                <path
                  key={`root-${node.subsystem.id}`}
                  d={`M ${startX} ${startY} C ${startX} ${midY}, ${endX} ${midY}, ${endX} ${endY}`}
                  fill="none"
                  stroke="#344152"
                  strokeWidth="1"
                  strokeDasharray="2 4"
                  opacity="0.55"
                />
              );
            })}

            {/* Dependency edges */}
            {edges.map((edge) => {
              const provider = layout.positions.get(edge.dependsOnId);
              const dependent = layout.positions.get(edge.subsystemId);
              if (!provider || !dependent) return null;
              const highlighted =
                resolvedSelectedId != null &&
                (edge.subsystemId === resolvedSelectedId ||
                  edge.dependsOnId === resolvedSelectedId);
              const sx = provider.x + NODE_W;
              const sy = provider.y + provider.height / 2;
              const tx = dependent.x;
              const ty = dependent.y + dependent.height / 2;
              const dx = Math.max(26, Math.abs(tx - sx) * 0.52);
              return (
                <path
                  key={edge.id}
                  d={`M ${sx} ${sy} C ${sx + dx} ${sy}, ${tx - dx} ${ty}, ${tx} ${ty}`}
                  fill="none"
                  stroke={highlighted ? "#ff7a1a" : "#46556a"}
                  strokeWidth={highlighted ? 2 : 1.3}
                  markerEnd={`url(#${highlighted ? accentMarker : mutedMarker})`}
                  opacity={resolvedSelectedId && !highlighted ? 0.4 : 1}
                >
                  <title>
                    {`${dependent.subsystem.name} depends on ${provider.subsystem.name}: ${edge.description}`}
                  </title>
                </path>
              );
            })}

            {/* Subsystem nodes */}
            {Array.from(layout.positions.values()).map((node) => {
              const { subsystem, x, y, height } = node;
              const isCollapsed = collapsed.has(subsystem.id);
              const isSelected = resolvedSelectedId === subsystem.id;
              const dimmed = resolvedSelectedId != null && !relatedIds.has(subsystem.id);
              const lines = isCollapsed ? [] : wrapText(subsystem.function || subsystem.purpose || "", 31, 2);
              const compCount = componentCountFor(subsystem);
              const depCount = edges.filter((edge) => edge.subsystemId === subsystem.id).length;

              return (
                <g
                  key={subsystem.id}
                  role="button"
                  tabIndex={0}
                  aria-label={`${subsystem.name} subsystem, ${isCollapsed ? "collapsed" : "expanded"}. Select to inspect details.`}
                  aria-pressed={isSelected}
                  aria-expanded={!isCollapsed}
                  transform={`translate(${x} ${y})`}
                  opacity={dimmed ? 0.55 : 1}
                  style={{ cursor: "pointer", outline: "none" }}
                  onClick={() => selectSubsystem(subsystem.id)}
                  onKeyDown={(event) => matchesKey(event, () => selectSubsystem(subsystem.id))}
                >
                  <title>
                    {`${subsystem.name}: ${subsystem.function}`}
                  </title>
                  <rect
                    width={NODE_W}
                    height={height}
                    rx={8}
                    fill={isSelected ? "rgba(255, 122, 26, 0.09)" : "#0d1116"}
                    stroke={isSelected ? "#ff7a1a" : "#222a35"}
                    strokeWidth={isSelected ? 1.6 : 1}
                  />
                  <rect
                    x={0}
                    y={10}
                    width={3}
                    height={height - 20}
                    rx={1.5}
                    fill={isSelected ? "#ff7a1a" : "#344152"}
                  />
                  <text
                    x={14}
                    y={isCollapsed ? 28 : 24}
                    fill="#e9edf3"
                    fontSize="12.5"
                    fontWeight="600"
                  >
                    {truncateText(subsystem.name, 23)}
                  </text>

                  {!isCollapsed ? (
                    <>
                      {lines.map((line, index) => (
                        <text
                          key={index}
                          x={14}
                          y={43 + index * 13}
                          fill="#9aa6b6"
                          fontSize="10"
                        >
                          {line}
                        </text>
                      ))}
                      <text
                        x={14}
                        y={height - 12}
                        fill="#6d798a"
                        fontSize="8.5"
                        fontFamily={FONT_MONO}
                        letterSpacing="0.6"
                      >
                        {`${compCount} COMP · ${depCount} DEP`}
                      </text>
                    </>
                  ) : null}

                  {/* Per-node collapse/expand control */}
                  <g
                    role="button"
                    tabIndex={0}
                    aria-label={`${isCollapsed ? "Expand" : "Collapse"} ${subsystem.name} subsystem`}
                    transform={`translate(${NODE_W - 30} ${isCollapsed ? 9 : 8})`}
                    onClick={(event) => {
                      event.stopPropagation();
                      toggleCollapse(subsystem.id);
                    }}
                    onKeyDown={(event) => {
                      event.stopPropagation();
                      matchesKey(event, () => toggleCollapse(subsystem.id));
                    }}
                    style={{ cursor: "pointer", outline: "none" }}
                  >
                    <rect width={22} height={22} rx={4} fill="rgba(255,255,255,0.03)" />
                    {isCollapsed ? (
                      <polyline
                        points="8,6 14,11 8,16"
                        fill="none"
                        stroke="#9aa6b6"
                        strokeWidth="1.6"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    ) : (
                      <polyline
                        points="6,9 11,14 16,9"
                        fill="none"
                        stroke="#9aa6b6"
                        strokeWidth="1.6"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    )}
                  </g>
                </g>
              );
            })}
          </svg>
        </div>
      </div>

      <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] leading-relaxed text-ink-faint">
        <span className="inline-flex items-center gap-1.5">
          <ChevronRight className="h-3 w-3" aria-hidden />
          Collapsed node
        </span>
        <span className="inline-flex items-center gap-1.5">
          <ChevronDown className="h-3 w-3" aria-hidden />
          Expanded node
        </span>
        <span>Select a subsystem to inspect its functions, components, and dependencies.</span>
      </p>

      {/* Selected subsystem detail panel */}
      {selectedSubsystem ? (
        <section
          aria-live="polite"
          aria-label={`${selectedSubsystem.name} subsystem details`}
          className="rounded-md border border-accent/30 bg-accent/[0.04] p-4"
        >
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-accent">
                Selected subsystem
              </p>
              <h3 className="mt-1 text-base font-semibold text-ink">{selectedSubsystem.name}</h3>
              <p className="mt-1 text-sm leading-relaxed text-ink-muted">
                {selectedSubsystem.purpose || selectedSubsystem.function}
              </p>
            </div>
            <div className="flex flex-wrap gap-1.5">
              <Badge tone="outline">
                <Layers className="h-3 w-3" aria-hidden />
                {selectedComponents.length} components
              </Badge>
              <Badge tone="outline">{selectedDependencies.length} dependencies</Badge>
            </div>
          </div>

          <div className="mt-3 grid gap-3 md:grid-cols-2">
            <div>
              <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-ink-faint">
                What it does
              </p>
              <p className="mt-1 text-sm leading-relaxed text-ink-muted">
                {selectedSubsystem.description}
              </p>
              {(selectedSubsystem.requiredFunctions ?? []).length > 0 ? (
                <ul className="mt-2 space-y-1">
                  {(selectedSubsystem.requiredFunctions ?? []).map((item) => (
                    <li key={item} className="flex gap-2 text-sm leading-relaxed text-ink">
                      <span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-accent" aria-hidden />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>

            <div className="space-y-3">
              <div>
                <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-ink-faint">
                  Components
                </p>
                {selectedComponents.length > 0 ? (
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {selectedComponents.map((component) => (
                      <Badge key={component.id} tone="neutral">
                        {component.name}
                      </Badge>
                    ))}
                  </div>
                ) : (
                  <p className="mt-1 text-xs text-ink-faint">No components linked yet.</p>
                )}
              </div>

              <div>
                <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-ink-faint">
                  Depends on
                </p>
                {selectedDependencies.length > 0 ? (
                  <ul className="mt-1.5 space-y-2">
                    {selectedDependencies.map((edge) => (
                      <li key={edge.id} className="rounded border border-line bg-surface p-2.5 text-xs">
                        <p className="font-medium text-ink">
                          {subsystemName.get(edge.dependsOnId) ?? edge.dependsOnId}
                        </p>
                        <p className="mt-0.5 leading-relaxed text-ink-muted">{edge.description}</p>
                        <p className="mt-1 leading-relaxed text-warn">
                          <span className="font-medium">If unavailable:</span> {edge.ifUnavailable}
                        </p>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-1 text-xs text-ink-faint">
                    This subsystem has no incoming dependencies.
                  </p>
                )}
              </div>
            </div>
          </div>

          {(selectedSubsystem.majorChallenges ?? []).length > 0 ||
          (selectedSubsystem.completionCriteria ?? []).length > 0 ? (
            <div className="mt-3 grid gap-3 border-t border-line pt-3 md:grid-cols-2">
              {(selectedSubsystem.majorChallenges ?? []).length > 0 ? (
                <div>
                  <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-ink-faint">
                    Major challenges
                  </p>
                  <ul className="mt-1 space-y-1">
                    {(selectedSubsystem.majorChallenges ?? []).map((item) => (
                      <li key={item} className="text-xs leading-relaxed text-ink-muted">
                        {item}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
              {(selectedSubsystem.completionCriteria ?? []).length > 0 ? (
                <div>
                  <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-ink-faint">
                    Completion criteria
                  </p>
                  <ul className="mt-1 space-y-1">
                    {(selectedSubsystem.completionCriteria ?? []).map((item) => (
                      <li key={item} className="text-xs leading-relaxed text-ink-muted">
                        {item}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </div>
          ) : null}
        </section>
      ) : null}

      {/* Dependency relationship list */}
      <section aria-labelledby="dependency-map-heading" className="space-y-2.5">
        <div>
          <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-ink-faint">
            Dependency map
          </p>
          <h3 id="dependency-map-heading" className="mt-0.5 text-sm font-semibold text-ink">
            What depends on what, and what breaks if it is missing
          </h3>
        </div>
        {edges.length === 0 ? (
          <p className="flex items-start gap-2 rounded-md border border-line bg-surface-subtle p-3 text-xs leading-relaxed text-ink-muted">
            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-ink-faint" aria-hidden />
            No subsystem dependencies are listed. This design is a set of independent subsystems.
          </p>
        ) : (
          <ul className="grid gap-2.5 md:grid-cols-2">
            {edges.map((edge) => (
              <li
                key={`list-${edge.id}`}
                className={cn(
                  "rounded-md border bg-surface-subtle p-3",
                  resolvedSelectedId &&
                  (edge.subsystemId === resolvedSelectedId ||
                    edge.dependsOnId === resolvedSelectedId)
                    ? "border-accent/40"
                    : "border-line",
                )}
              >
                <div className="flex flex-wrap items-center gap-1.5 text-xs font-medium text-ink">
                  <span>{subsystemName.get(edge.subsystemId) ?? edge.subsystemId}</span>
                  <span className="inline-flex items-center gap-1 font-mono text-[10px] uppercase tracking-[0.08em] text-ink-faint">
                    <ArrowRight className="h-3 w-3 rotate-180" aria-hidden />
                    depends on
                  </span>
                  <span>{subsystemName.get(edge.dependsOnId) ?? edge.dependsOnId}</span>
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-ink-muted">{edge.description}</p>
                <p className="mt-1 text-xs leading-relaxed text-warn">
                  <span className="font-medium">If unavailable or incompatible:</span>{" "}
                  {edge.ifUnavailable}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
