"use client";

import { useId, useMemo } from "react";
import type { ProjectComponent, ProjectSubsystem } from "@/types/engineering";
import type {
  ComponentConnection,
  CompatibilityStatus,
  ProjectCompatibilityReport,
} from "@/types/compatibility";
import { COMPATIBILITY_STATUS_LABELS, CompatibilityStatusBadge } from "@/components/catalog/catalog-badges";
import { SectionLabel } from "@/components/ui/card";
import { cn } from "@/lib/utils/format";

const NODE_W = 190;
const NODE_H = 46;
const GAP_Y = 14;
const GROUP_GAP = 64;
const PAD = 18;
const TOP = 52;

interface NodePosition {
  id: string;
  name: string;
  x: number;
  y: number;
  status: CompatibilityStatus | null;
  unlinked: boolean;
}

interface GroupBox {
  id: string;
  name: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

const STATUS_RANK: Record<CompatibilityStatus, number> = {
  incompatible: 0,
  "compatible-with-conditions": 1,
  unknown: 2,
  compatible: 3,
};

function worstStatus(statuses: CompatibilityStatus[]): CompatibilityStatus | null {
  if (statuses.length === 0) return null;
  return [...statuses].sort((a, b) => STATUS_RANK[a] - STATUS_RANK[b])[0];
}

function truncate(value: string, max: number): string {
  const trimmed = value.trim();
  return trimmed.length > max ? `${trimmed.slice(0, max - 1).trimEnd()}…` : trimmed;
}

function statusGlyph(status: CompatibilityStatus | null): string {
  if (status === "compatible") return "✓";
  if (status === "compatible-with-conditions") return "!";
  if (status === "incompatible") return "×";
  if (status === "unknown") return "?";
  return "–";
}

function statusColor(status: CompatibilityStatus | null): string {
  if (status === "compatible") return "var(--color-ok)";
  if (status === "compatible-with-conditions") return "var(--color-warn)";
  if (status === "incompatible") return "var(--color-danger)";
  if (status === "unknown") return "var(--color-info)";
  return "var(--color-line-strong)";
}

function connectionStatusLabel(status: CompatibilityStatus | null): string {
  return status ? COMPATIBILITY_STATUS_LABELS[status] : "Relationship only (not evaluated)";
}

/**
 * Deterministic component relationship visualization. Nodes are grouped by
 * subsystem; every connection comes from the compatibility engine report.
 * No connection is added only to make the diagram look complete.
 */
export function RelationshipMap({
  components,
  subsystems,
  report,
}: {
  components: ProjectComponent[];
  subsystems: ProjectSubsystem[];
  report: ProjectCompatibilityReport | null;
}) {
  const rawId = useId();
  const markerPrefix = `rel-${rawId.replace(/[^a-zA-Z0-9_-]/g, "")}`;

  const groupsMemo = useMemo(() => {
    const byId = new Map(components.map((component) => [component.id, component]));
    const ordered = subsystems.map((subsystem) => ({
      id: subsystem.id,
      name: subsystem.name,
      components: components.filter((component) => {
        if (component.subsystemId != null) return component.subsystemId === subsystem.id;
        return (subsystem.componentIds ?? []).includes(component.id);
      }),
    }));
    const assignedIds = new Set(ordered.flatMap((group) => group.components.map((component) => component.id)));
    const unassigned = components.filter((component) => !assignedIds.has(component.id));
    if (unassigned.length > 0) {
      ordered.push({ id: "unassigned", name: "Unassigned", components: unassigned });
    }
    // Keep only groups that contain at least one component, plus subsystems even if empty? Show only non-empty for a clean diagram.
    const nonEmpty = ordered.filter((group) => group.components.length > 0);
    return { nonEmpty, byId };
  }, [components, subsystems]);

  const layout = useMemo(() => {
    const positions = new Map<string, NodePosition>();
    const boxes: GroupBox[] = [];
    let x = PAD;
    let maxHeight = TOP;
    for (const group of groupsMemo.nonEmpty) {
      const groupHeight = 30 + group.components.length * NODE_H + Math.max(0, group.components.length - 1) * GAP_Y + 14;
      boxes.push({ id: group.id, name: group.name, x, y: 8, width: NODE_W + 24, height: groupHeight });
      group.components.forEach((component, index) => {
        const statuses = report
          ? report.results
              .filter((result) => result.components.some((ref) => ref.id === component.id))
              .map((result) => result.status)
          : [];
        positions.set(component.id, {
          id: component.id,
          name: component.name,
          x: x + 12,
          y: 30 + index * (NODE_H + GAP_Y),
          status: worstStatus(statuses),
          unlinked: !component.catalogComponentId,
        });
      });
      maxHeight = Math.max(maxHeight, 8 + groupHeight);
      x += NODE_W + 24 + GROUP_GAP;
    }
    const width = Math.max(640, x - GROUP_GAP + PAD);
    return { positions, boxes, width, height: Math.max(160, maxHeight + 16) };
  }, [groupsMemo, report]);

  const connections = useMemo(
    () =>
      (report?.connections ?? []).filter(
        (connection) =>
          layout.positions.has(connection.fromComponentId) && layout.positions.has(connection.toComponentId),
      ),
    [layout.positions, report],
  );

  const missingRelationships = report?.missingRelationships ?? [];
  const nameById = new Map(components.map((component) => [component.id, component.name]));

  function edgePath(connection: ComponentConnection): string {
    const from = layout.positions.get(connection.fromComponentId)!;
    const to = layout.positions.get(connection.toComponentId)!;
    const sy = from.y + NODE_H / 2;
    const ty = to.y + NODE_H / 2;
    const sx = from.x + NODE_W;
    const tx = to.x;
    if (from.x === to.x) {
      const bulge = 34;
      return `M ${sx} ${sy} C ${sx + bulge} ${sy}, ${sx + bulge} ${ty}, ${tx + NODE_W} ${ty}`;
    }
    const direction = tx > sx ? 1 : -1;
    const spread = Math.min(80, Math.max(36, Math.abs(tx - sx) * 0.35));
    return `M ${sx} ${sy} C ${sx + direction * spread} ${sy}, ${tx - direction * spread} ${ty}, ${tx} ${ty}`;
  }

  if (components.length === 0) {
    return <p className="text-sm text-ink-muted">No components are selected yet.</p>;
  }

  return (
    <div className="space-y-4">
      <div className="overflow-x-auto rounded-md border border-line bg-surface-subtle">
        <svg
          role="img"
          aria-label={`Component relationship map for ${components.length} components in ${groupsMemo.nonEmpty.length} groups`}
          viewBox={`0 0 ${layout.width} ${layout.height}`}
          width={layout.width}
          height={layout.height}
          className="block max-w-none"
        >
          <defs>
            {(["compatible", "compatible-with-conditions", "incompatible", "unknown", "none"] as const).map(
              (key) => {
                const color = statusColor(key === "none" ? null : key);
                return (
                  <marker
                    key={key}
                    id={`${markerPrefix}-${key}`}
                    viewBox="0 0 10 10"
                    refX="9"
                    refY="5"
                    markerWidth="6"
                    markerHeight="6"
                    orient="auto-start-reverse"
                  >
                    <path d="M 0 0 L 10 5 L 0 10 z" fill={color} />
                  </marker>
                );
              },
            )}
          </defs>

          {groupsMemo.nonEmpty.length === 0 ? (
            <text x={PAD} y={36} fill="var(--color-ink-muted)" fontSize="12">
              No subsystem grouping is available.
            </text>
          ) : null}

          {layout.boxes.map((box) => (
            <g key={box.id}>
              <rect
                x={box.x}
                y={box.y}
                width={box.width}
                height={box.height}
                rx="8"
                fill="transparent"
                stroke="var(--color-line)"
                strokeWidth="1"
              />
              <text
                x={box.x + 12}
                y={box.y + 20}
                fill="var(--color-ink-faint)"
                fontSize="10"
                fontFamily="var(--font-mono), monospace"
                letterSpacing="0.08em"
              >
                {truncate(box.name.toUpperCase(), 28)}
              </text>
            </g>
          ))}

          {connections.map((connection) => {
            const key = connection.status ?? "none";
            const target = layout.positions.get(connection.toComponentId)!;
            const from = layout.positions.get(connection.fromComponentId)!;
            return (
              <g key={connection.id}>
                <path
                  d={edgePath(connection)}
                  fill="none"
                  stroke={statusColor(connection.status)}
                  strokeWidth="1.6"
                  strokeDasharray={
                    connection.status === "unknown" || connection.status == null
                      ? "3 4"
                      : connection.status === "compatible-with-conditions"
                        ? "6 3"
                        : undefined
                  }
                  markerEnd={`url(#${markerPrefix}-${key})`}
                  opacity="0.9"
                >
                  <title>
                    {`${nameById.get(connection.fromComponentId) ?? from.name} → ${nameById.get(connection.toComponentId) ?? target.name}: ${connection.label} (${connectionStatusLabel(connection.status)})`}
                  </title>
                </path>
              </g>
            );
          })}

          {Array.from(layout.positions.values()).map((node) => {
            const stroke = node.unlinked ? "var(--color-line-strong)" : statusColor(node.status);
            return (
              <g key={node.id}>
                <rect
                  x={node.x}
                  y={node.y}
                  width={NODE_W}
                  height={NODE_H}
                  rx="6"
                  fill="var(--color-surface-raised)"
                  stroke={stroke}
                  strokeWidth={node.status === "incompatible" ? 1.8 : 1.2}
                  strokeDasharray={node.unlinked ? "4 3" : undefined}
                />
                <text
                  x={node.x + 10}
                  y={node.y + 19}
                  fill="var(--color-ink)"
                  fontSize="11.5"
                  fontWeight="600"
                >
                  {truncate(node.name, 25)}
                </text>
                <text
                  x={node.x + 10}
                  y={node.y + 35}
                  fill="var(--color-ink-faint)"
                  fontSize="9.5"
                >
                  {node.unlinked ? "Not linked to catalog" : node.status ? COMPATIBILITY_STATUS_LABELS[node.status] : "No check yet"}
                </text>
                <circle
                  cx={node.x + NODE_W - 16}
                  cy={node.y + 16}
                  r="9"
                  fill="var(--color-surface-subtle)"
                  stroke={stroke}
                  strokeWidth="1"
                />
                <text
                  x={node.x + NODE_W - 16}
                  y={node.y + 20}
                  textAnchor="middle"
                  fill={stroke}
                  fontSize="11"
                  fontWeight="700"
                >
                  {statusGlyph(node.status)}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-[11px] text-ink-muted">
        <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-ink-faint">Legend</span>
        {(["compatible", "compatible-with-conditions", "incompatible", "unknown"] as const).map((status) => (
          <span key={status} className="inline-flex items-center gap-1.5">
            <span
              aria-hidden
              className="inline-block h-0.5 w-5"
              style={{ backgroundColor: statusColor(status) }}
            />
            {COMPATIBILITY_STATUS_LABELS[status]}
          </span>
        ))}
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden className="inline-block h-2.5 w-2.5 rounded-sm border border-dashed border-line-strong" />
          Dashed node = not linked to catalog
        </span>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <div>
          <SectionLabel>Connections ({connections.length})</SectionLabel>
          {connections.length === 0 ? (
            <p className="mt-2 text-xs leading-relaxed text-ink-muted">
              No component relationships are established yet. Link selected parts to catalog records
              in the Components tab so FORGE can evaluate power, control, drive, and mounting links.
            </p>
          ) : (
            <ul className="mt-2 space-y-2">
              {connections.map((connection) => (
                <li
                  key={connection.id}
                  className="rounded-md border border-line bg-surface-subtle px-3 py-2.5 text-xs"
                >
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-medium text-ink">
                      {nameById.get(connection.fromComponentId) ?? connection.fromComponentId}
                    </span>
                    <span className="text-ink-faint" aria-hidden>
                      →
                    </span>
                    <span className="font-medium text-ink">
                      {nameById.get(connection.toComponentId) ?? connection.toComponentId}
                    </span>
                    <span className="text-ink-faint">· {connection.label}</span>
                    {connection.status ? (
                      <CompatibilityStatusBadge status={connection.status} />
                    ) : (
                      <span className="rounded-sm border border-line px-1.5 py-0.5 font-mono text-[10px] text-ink-faint">
                        Not evaluated
                      </span>
                    )}
                    {connection.crossSubsystem ? (
                      <span className="rounded-sm border border-info/30 bg-info-soft px-1.5 py-0.5 font-mono text-[10px] text-info">
                        Cross-subsystem
                      </span>
                    ) : null}
                  </div>
                  <p className="mt-1 leading-relaxed text-ink-muted">{connection.explanation}</p>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div>
          <SectionLabel>Missing relationships ({missingRelationships.length})</SectionLabel>
          {missingRelationships.length === 0 ? (
            <p className="mt-2 text-xs leading-relaxed text-ink-muted">
              No required companion role is missing for the selected parts.
            </p>
          ) : (
            <ul className="mt-2 space-y-2">
              {missingRelationships.map((missing) => (
                <li
                  key={missing.id}
                  className="rounded-md border border-dashed border-warn/40 bg-warn-soft/40 px-3 py-2.5 text-xs"
                >
                  <p className="font-medium text-ink">
                    {missing.componentName} needs a {missing.expectedRole}
                  </p>
                  <p className="mt-1 leading-relaxed text-ink-muted">{missing.description}</p>
                </li>
              ))}
            </ul>
          )}
          {report && report.missingSpecifications.length > 0 ? (
            <p className="mt-3 text-xs leading-relaxed text-ink-faint">
              {report.missingSpecifications.length} selected part(s) have missing specification data.
              Unknown data is never drawn as a confirmed connection. Open the Compatibility tab for
              the full list.
            </p>
          ) : null}
          {report && report.unmatchedComponents.length > 0 ? (
            <div className="mt-2 rounded-md border border-line bg-surface-subtle px-3 py-2.5 text-xs">
              <p className="font-medium text-ink">Not linked to the catalog</p>
              <p className="mt-1 leading-relaxed text-ink-muted">
                {report.unmatchedComponents.map((item) => item.componentName).join(", ")} — no
                engineering relationship can be checked for these parts yet.
              </p>
            </div>
          ) : null}
        </div>
      </div>

      {components.some((component) => component.catalogComponentId) ? (
        <p className={cn("text-[11px] leading-relaxed text-ink-faint")}>
          Every arrow comes from a rule result or a required relationship in FORGE&apos;s
          deterministic compatibility engine. Connections are not added for appearance.
        </p>
      ) : null}
    </div>
  );
}
