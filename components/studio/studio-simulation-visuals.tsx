"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { StudioComponentInstance } from "@/types/studio";
import type {
  StudioElectricalConfig,
  StudioMechanicalConfig,
  StudioSimulationEvaluationInput,
  StudioSimulationRun,
} from "@/types/studio-simulation";
import { getStudioCatalogComponent } from "@/lib/studio/library";
import {
  findOutput,
  findOutputNumber,
  formatSimulationValue,
} from "@/lib/studio/simulation/format";
import {
  isControllerCategory,
  isSensorCategory,
} from "@/lib/studio/simulation/electrical";

function truncateLabel(value: string, max = 22): string {
  return value.length > max ? `${value.slice(0, max - 1)}…` : value;
}

/* -------------------------------------------------------------------------- */
/* Mechanical motion visualization                                            */
/* -------------------------------------------------------------------------- */

export function MechanicalVisualization({ run }: { run: StudioSimulationRun }) {
  const config = run.configuration as StudioMechanicalConfig;
  const [animate, setAnimate] = useState(true);
  const leftWheelRef = useRef<SVGGElement | null>(null);
  const rightWheelRef = useRef<SVGGElement | null>(null);
  const angularRadS = findOutputNumber(run, "wheelAngularVelocityRadS") ?? 0;
  const speedMps = findOutputNumber(run, "maxLinearSpeedMps") ?? 0;
  const availableForce = findOutputNumber(run, "availableTractiveForceN") ?? 0;
  const requiredForce = findOutputNumber(run, "requiredForceN") ?? 0;
  const insufficient = availableForce < requiredForce;
  const incline = config.inclineAngleDeg;

  useEffect(() => {
    if (!animate || !(angularRadS > 0)) return;
    const start = performance.now();
    let frame = 0;
    const tick = (time: number) => {
      const angleDeg = ((angularRadS * (time - start)) / 1000) * (180 / Math.PI);
      const angle = angleDeg % 360;
      leftWheelRef.current?.setAttribute(
        "transform",
        `rotate(${angle.toFixed(2)} 210 118)`,
      );
      rightWheelRef.current?.setAttribute(
        "transform",
        `rotate(${angle.toFixed(2)} 390 118)`,
      );
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [animate, angularRadS]);

  const forceLength = Math.min(
    115,
    Math.max(14, (availableForce / Math.max(availableForce, requiredForce, 1)) * 115),
  );
  const requiredLength = Math.min(
    115,
    Math.max(14, (requiredForce / Math.max(availableForce, requiredForce, 1)) * 115),
  );

  return (
    <div className="space-y-1.5" data-testid="simulation-visual-mechanical">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-ink-muted">
          Motion &amp; force preview
        </p>
        <label className="inline-flex items-center gap-1.5 text-[10px] text-ink-muted">
          <input
            type="checkbox"
            checked={animate}
            onChange={(event) => setAnimate(event.target.checked)}
            className="h-3 w-3 accent-[var(--color-accent,#3b82f6)]"
          />
          Rotate wheels at calculated ω
        </label>
      </div>
      <svg
        viewBox="0 0 620 176"
        role="img"
        aria-label={`Simplified wheeled assembly motion preview. Calculated wheel angular speed ${formatSimulationValue(
          angularRadS,
          "rad/s",
        )}, estimated linear speed ${formatSimulationValue(
          speedMps,
          "m/s",
        )}, incline ${incline} degrees.`}
        className="h-[150px] w-full rounded-md border border-line bg-[#0b0d10]"
      >
        <defs>
          <marker
            id="sim-mech-arrow"
            markerWidth="7"
            markerHeight="7"
            refX="6"
            refY="3.5"
            orient="auto"
          >
            <path d="M0,0 L7,3.5 L0,7 z" fill="currentColor" />
          </marker>
        </defs>
        <text x="14" y="20" fill="#9aa4b2" fontSize="10" fontFamily="monospace">
          CALCULATED MOTION PREVIEW · INCLINE {incline}°
        </text>
        <line
          x1="40"
          y1="144"
          x2="580"
          y2="144"
          stroke="#3a4250"
          strokeWidth="2"
          transform={`rotate(${-incline} 310 144)`}
        />
        <line
          x1="40"
          y1="144"
          x2="580"
          y2="144"
          stroke="#3a4250"
          strokeDasharray="4 4"
          opacity="0.55"
        />
        <g>
          <rect x="252" y="88" width="96" height="34" rx="5" fill="#1b2330" stroke="#4d596b" />
          <text x="300" y="109" textAnchor="middle" fill="#d6dbe3" fontSize="10">
            Assembly
          </text>
        </g>
        <g ref={leftWheelRef}>
          <circle cx="210" cy="118" r="26" fill="#131822" stroke="#7f8da1" strokeWidth="3" />
          <line x1="210" y1="94" x2="210" y2="142" stroke="#59677a" strokeWidth="3" />
          <line x1="186" y1="118" x2="234" y2="118" stroke="#59677a" strokeWidth="3" />
        </g>
        <g ref={rightWheelRef}>
          <circle cx="390" cy="118" r="26" fill="#131822" stroke="#7f8da1" strokeWidth="3" />
          <line x1="390" y1="94" x2="390" y2="142" stroke="#59677a" strokeWidth="3" />
          <line x1="366" y1="118" x2="414" y2="118" stroke="#59677a" strokeWidth="3" />
        </g>
        <g color={insufficient ? "#ef7b7b" : "#79c47c"}>
          <line
            x1="466"
            y1="62"
            x2={466 + forceLength}
            y2="62"
            stroke="currentColor"
            strokeWidth="3"
            markerEnd="url(#sim-mech-arrow)"
          />
          <text x="466" y="54" fill="currentColor" fontSize="10" fontFamily="monospace">
            F available {formatSimulationValue(availableForce, "N")}
          </text>
        </g>
        <g color="#e6b450">
          <line
            x1="466"
            y1="98"
            x2={466 + requiredLength}
            y2="98"
            stroke="currentColor"
            strokeWidth="3"
            markerEnd="url(#sim-mech-arrow)"
          />
          <text x="466" y="90" fill="currentColor" fontSize="10" fontFamily="monospace">
            F required {formatSimulationValue(requiredForce, "N")}
          </text>
        </g>
        <g color={speedMps > 0 ? "#8ab4f8" : "#6b7280"}>
          <line
            x1="300"
            y1="56"
            x2="380"
            y2="56"
            stroke="currentColor"
            strokeWidth="2.5"
            markerEnd="url(#sim-mech-arrow)"
          />
        </g>
        <text x="14" y="166" fill="#cfd5de" fontSize="10" fontFamily="monospace">
          v ≈ {formatSimulationValue(speedMps, "m/s")} (no-load) · ω ={" "}
          {formatSimulationValue(angularRadS, "rad/s")}
        </text>
        <text x="606" y="166" textAnchor="end" fill="#9aa4b2" fontSize="10" fontFamily="monospace">
          wheel rotation is tied to calculated ω
        </text>
      </svg>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Electrical system diagram                                                  */
/* -------------------------------------------------------------------------- */

interface ElectricalNode {
  id: string;
  name: string;
  category: string;
  column: 0 | 1 | 2;
  x: number;
  y: number;
  roleLabel: string;
  currentA: number | null;
  incompatible: boolean;
  missingConnection: boolean;
}

function isElectricalNodeCategory(category: string): boolean {
  return (
    category === "battery" ||
    category === "power-supply" ||
    category === "motor-driver" ||
    category === "voltage-regulator" ||
    category === "charging-module" ||
    category === "dc-motor" ||
    category === "servo-motor" ||
    isControllerCategory(category) ||
    isSensorCategory(category)
  );
}

export function ElectricalDiagram({
  design,
  run,
}: {
  design: StudioSimulationEvaluationInput["design"];
  run: StudioSimulationRun;
}) {
  const config = run.configuration as StudioElectricalConfig;
  const contributionsById = useMemo(
    () => new Map(run.contributions.map((item) => [item.instanceId, item])),
    [run.contributions],
  );
  const nodes = useMemo<ElectricalNode[]>(() => {
    const electricalConnections = design.connections.filter(
      (connection) =>
        connection.connectionType === "electrical-power" ||
        connection.connectionType === "electrical-signal",
    );
    const connectedIds = new Set<string>();
    for (const connection of electricalConnections) {
      connectedIds.add(connection.sourceInstanceId);
      connectedIds.add(connection.targetInstanceId);
    }
    const visible = design.components.filter((component) => {
      const catalog = getStudioCatalogComponent(component.catalogComponentId);
      const category = catalog?.category ?? "";
      return isElectricalNodeCategory(category) || connectedIds.has(component.id);
    });
    const columns: ElectricalNode[][] = [[], [], []];
    for (const component of visible) {
      const catalog = getStudioCatalogComponent(component.catalogComponentId);
      const category = catalog?.category ?? "unknown";
      const name = catalog?.name ?? component.catalogComponentId;
      let column: 0 | 1 | 2 = 2;
      let roleLabel = "Load";
      if (
        category === "battery" ||
        category === "power-supply" ||
        category === "charging-module"
      ) {
        column = 0;
        roleLabel = category === "battery" ? "Power source" : "Supply";
      } else if (
        category === "motor-driver" ||
        category === "voltage-regulator" ||
        isControllerCategory(category)
      ) {
        column = 1;
        roleLabel =
          category === "motor-driver"
            ? "Driver"
            : category === "voltage-regulator"
              ? "Regulator"
              : "Controller";
      } else if (category === "dc-motor" || category === "servo-motor") {
        column = 2;
        roleLabel = "Motor";
      } else if (isSensorCategory(category)) {
        column = 2;
        roleLabel = "Sensor";
      }
      const contribution = contributionsById.get(component.id);
      const hasAnyElectricalConnection = electricalConnections.some(
        (connection) =>
          connection.sourceInstanceId === component.id ||
          connection.targetInstanceId === component.id,
      );
      const incompatible = run.warnings.some(
        (warning) =>
          warning.includes(name) &&
          /voltage|supply|range|rated/i.test(warning) &&
          /outside|differs|exceeds|incompatible/i.test(warning),
      );
      columns[column].push({
        id: component.id,
        name,
        category,
        column,
        x: column === 0 ? 20 : column === 1 ? 224 : 428,
        y: 0,
        roleLabel,
        currentA: contribution?.currentA ?? null,
        incompatible,
        missingConnection: !hasAnyElectricalConnection,
      });
    }
    // Spread nodes vertically; the tallest column determines SVG height.
    for (const columnNodes of columns) {
      columnNodes.forEach((node, index) => {
        node.y = 34 + index * 58;
      });
    }
    return columns.flat();
  }, [contributionsById, design, run.warnings]);

  const maxRows = Math.max(
    1,
    ...([0, 1, 2] as const).map(
      (column) => nodes.filter((node) => node.column === column).length,
    ),
  );
  const height = Math.max(140, 52 + maxRows * 58);
  const nodeById = new Map(nodes.map((node) => [node.id, node]));
  const electricalConnections = design.connections.filter(
    (connection) =>
      connection.connectionType === "electrical-power" ||
      connection.connectionType === "electrical-signal",
  );
  const noElectricalConnections = electricalConnections.length === 0;
  const missingConnectionNames = nodes
    .filter((node) => node.missingConnection && node.category !== "charging-module")
    .map((node) => truncateLabel(node.name, 18));

  return (
    <div className="space-y-1.5" data-testid="simulation-visual-electrical">
      <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-ink-muted">
        Electrical system diagram (from saved connections)
      </p>
      <div className="overflow-x-auto rounded-md border border-line bg-[#0b0d10] p-1.5">
        <svg
          viewBox={`0 0 620 ${height}`}
          role="img"
          aria-label={`Simplified electrical system diagram. ${nodes.length} electrical components. ${electricalConnections.length} saved electrical connections.`}
          className="h-auto min-h-[140px] w-full min-w-[560px]"
        >
          <defs>
            <marker
              id="sim-elec-arrow-power"
              markerWidth="7"
              markerHeight="7"
              refX="6"
              refY="3.5"
              orient="auto"
            >
              <path d="M0,0 L7,3.5 L0,7 z" fill="#e6b450" />
            </marker>
            <marker
              id="sim-elec-arrow-signal"
              markerWidth="7"
              markerHeight="7"
              refX="6"
              refY="3.5"
              orient="auto"
            >
              <path d="M0,0 L7,3.5 L0,7 z" fill="#8ab4f8" />
            </marker>
          </defs>
          {electricalConnections.map((connection) => {
            const source = nodeById.get(connection.sourceInstanceId);
            const target = nodeById.get(connection.targetInstanceId);
            if (!source || !target) return null;
            const power = connection.connectionType === "electrical-power";
            return (
              <path
                key={connection.id}
                d={`M ${source.x + 168} ${source.y + 20} C ${source.x + 190} ${
                  source.y + 20
                }, ${target.x - 20} ${target.y + 20}, ${target.x} ${target.y + 20}`}
                fill="none"
                stroke={power ? "#e6b450" : "#8ab4f8"}
                strokeWidth="2"
                strokeDasharray={power ? undefined : "4 3"}
                markerEnd={`url(#sim-elec-arrow-${power ? "power" : "signal"})`}
                opacity="0.8"
              />
            );
          })}
          {nodes.map((node) => {
            const border = node.incompatible
              ? "#ef7b7b"
              : node.missingConnection
                ? "#e6b450"
                : node.category === "battery"
                  ? "#79c47c"
                  : "#556274";
            const fill =
              node.category === "battery"
                ? "#14261a"
                : node.incompatible
                  ? "#2a1717"
                  : "#151b24";
            return (
              <g key={node.id} data-testid={`electrical-node-${node.id}`}>
                <rect
                  x={node.x}
                  y={node.y}
                  width="172"
                  height="42"
                  rx="5"
                  fill={fill}
                  stroke={border}
                  strokeWidth={node.incompatible ? 2 : 1.2}
                  strokeDasharray={node.missingConnection ? "4 3" : undefined}
                />
                <text
                  x={node.x + 8}
                  y={node.y + 15}
                  fill="#e5e9ef"
                  fontSize="10"
                  fontWeight="600"
                >
                  {truncateLabel(node.name, 27)}
                </text>
                <text
                  x={node.x + 8}
                  y={node.y + 29}
                  fill="#9aa4b2"
                  fontSize="9"
                  fontFamily="monospace"
                >
                  {node.roleLabel}
                  {node.currentA != null
                    ? ` · ${formatSimulationValue(node.currentA, "A")}`
                    : ""}
                  {node.incompatible
                    ? " · voltage?"
                    : node.missingConnection
                      ? " · no saved connection"
                      : ""}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
      <div className="flex flex-wrap gap-x-3 gap-y-1 text-[10px] text-ink-faint">
        <span className="inline-flex items-center gap-1">
          <span className="inline-block h-2 w-2 rounded-sm border border-[#79c47c]" /> Power source
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="inline-block h-2 w-2 rounded-sm border border-[#ef7b7b]" /> Voltage warning
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="inline-block h-2 w-2 rounded-sm border border-dashed border-[#e6b450]" /> Missing saved connection
        </span>
        <span>Motor load assumption: {config.motorLoadPercent}% · projections use catalog limits</span>
      </div>
      {noElectricalConnections ? (
        <p className="rounded border border-warn/30 bg-warn-soft/25 px-2 py-1 text-[10px] leading-relaxed text-ink-muted">
          No electrical connections are saved in the assembly. Nodes are shown from placed
          components only; FORGE does not invent wiring relationships.
        </p>
      ) : missingConnectionNames.length > 0 ? (
        <p className="rounded border border-warn/30 bg-warn-soft/25 px-2 py-1 text-[10px] leading-relaxed text-ink-muted">
          No saved electrical connection for: {missingConnectionNames.slice(0, 5).join(", ")}
          {missingConnectionNames.length > 5 ? "…" : ""}.
        </p>
      ) : null}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Structural side-view diagram                                               */
/* -------------------------------------------------------------------------- */

export function StructuralDiagram({ run }: { run: StudioSimulationRun }) {
  const comX = findOutputNumber(run, "centerOfMassXM") ?? 0;
  const leftX = findOutputNumber(run, "supportLeftXM") ?? 0;
  const rightX = findOutputNumber(run, "supportRightXM") ?? 1;
  const loadX = findOutputNumber(run, "loadPositionXM") ?? comX;
  const leftReaction = findOutputNumber(run, "leftReactionN") ?? 0;
  const rightReaction = findOutputNumber(run, "rightReactionN") ?? 0;
  const weightN = findOutputNumber(run, "totalWeightN") ?? 0;
  const appliedDown = findOutputNumber(run, "appliedLoadDownN") ?? 0;
  const span = Math.max(1e-6, rightX - leftX);
  const domainMin = Math.min(leftX, rightX, comX, loadX) - span * 0.2;
  const domainMax = Math.max(leftX, rightX, comX, loadX) + span * 0.2;
  const domain = Math.max(1e-6, domainMax - domainMin);
  const mapX = (value: number) => 70 + ((value - domainMin) / domain) * 500;
  const stability = findOutput(run, "stabilityStatus")?.value;
  const unstable = stability === "unstable";
  const marginal = stability === "marginal";
  const maxReaction = Math.max(Math.abs(leftReaction), Math.abs(rightReaction), 1e-6);
  const arrowLen = (value: number) =>
    Math.max(8, Math.min(52, (Math.abs(value) / maxReaction) * 52));
  const supportY = 132;
  const comScreenX = mapX(comX);
  const loadScreenX = mapX(loadX);
  const leftScreenX = mapX(leftX);
  const rightScreenX = mapX(rightX);

  return (
    <div className="space-y-1.5" data-testid="simulation-visual-structural">
      <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-ink-muted">
        Structural side view (X axis) from calculated values
      </p>
      <svg
        viewBox="0 0 640 188"
        role="img"
        aria-label={`Structural side view. Center of mass at ${formatSimulationValue(
          comX,
          "m",
        )}, supports at ${formatSimulationValue(leftX, "m")} and ${formatSimulationValue(
          rightX,
          "m",
        )}, stability ${String(stability)}.`}
        className="h-[165px] w-full rounded-md border border-line bg-[#0b0d10]"
      >
        <defs>
          <marker id="sim-struct-arrow" markerWidth="7" markerHeight="7" refX="6" refY="3.5" orient="auto">
            <path d="M0,0 L7,3.5 L0,7 z" fill="currentColor" />
          </marker>
        </defs>
        <rect
          x="8"
          y="8"
          width="624"
          height="172"
          rx="6"
          fill={unstable ? "#29161a" : marginal ? "#282317" : "transparent"}
          opacity={unstable || marginal ? 0.4 : 1}
        />
        <text x="16" y="24" fill="#9aa4b2" fontSize="10" fontFamily="monospace">
          STABILITY: {String(stability ?? "unknown").toUpperCase()} · COM x ={" "}
          {formatSimulationValue(comX, "m")}
        </text>
        <line x1="36" y1={supportY} x2="604" y2={supportY} stroke="#3a4250" strokeWidth="2" />
        {/* Support span dimension */}
        <line
          x1={leftScreenX}
          y1={supportY + 22}
          x2={rightScreenX}
          y2={supportY + 22}
          stroke="#7c8a9d"
          strokeWidth="1"
          markerStart="url(#sim-struct-arrow)"
          markerEnd="url(#sim-struct-arrow)"
        />
        <text
          x={(leftScreenX + rightScreenX) / 2}
          y={supportY + 36}
          textAnchor="middle"
          fill="#b6c0cd"
          fontSize="10"
          fontFamily="monospace"
        >
          support span {formatSimulationValue(span, "m")}
        </text>
        {/* Supports */}
        {[
          { x: leftScreenX, reaction: leftReaction, label: "Left support" },
          { x: rightScreenX, reaction: rightReaction, label: "Right support" },
        ].map((support) => (
          <g key={support.label} color={support.reaction < 0 ? "#ef7b7b" : "#79c47c"}>
            <path
              d={`M ${support.x} ${supportY} L ${support.x - 9} ${supportY + 14} L ${support.x + 9} ${
                supportY + 14
              } Z`}
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
            />
            <line
              x1={support.x}
              y1={supportY}
              x2={support.x}
              y2={support.reaction >= 0 ? supportY - arrowLen(support.reaction) : supportY + 14 + arrowLen(support.reaction)}
              stroke="currentColor"
              strokeWidth="2.5"
              markerEnd="url(#sim-struct-arrow)"
              transform={
                support.reaction < 0
                  ? undefined
                  : `rotate(180 ${support.x} ${(supportY + supportY - arrowLen(support.reaction)) / 2})`
              }
            />
            <text
              x={support.x}
              y={supportY + 52}
              textAnchor="middle"
              fill="currentColor"
              fontSize="10"
              fontFamily="monospace"
            >
              R = {formatSimulationValue(support.reaction, "N")}
            </text>
            <text x={support.x} y={supportY + 64} textAnchor="middle" fill="#9aa4b2" fontSize="9">
              {support.label}
            </text>
          </g>
        ))}
        {/* Center-of-mass marker */}
        <g>
          <line
            x1={comScreenX}
            y1="44"
            x2={comScreenX}
            y2={supportY}
            stroke="#8ab4f8"
            strokeDasharray="3 3"
            opacity="0.65"
          />
          <circle cx={comScreenX} cy="72" r="8" fill="#0b0d10" stroke="#8ab4f8" strokeWidth="2" />
          <line x1={comScreenX - 6} y1="72" x2={comScreenX + 6} y2="72" stroke="#8ab4f8" strokeWidth="2" />
          <line x1={comScreenX} y1="66" x2={comScreenX} y2="78" stroke="#8ab4f8" strokeWidth="2" />
          <text
            x={comScreenX}
            y="56"
            textAnchor="middle"
            fill="#8ab4f8"
            fontSize="10"
            fontFamily="monospace"
          >
            COM x {formatSimulationValue(comX, "m")}
          </text>
        </g>
        {/* Weight arrow at COM */}
        <g color="#9aa4b2">
          <line
            x1={comScreenX}
            y1="84"
            x2={comScreenX}
            y2={Math.min(124, 84 + Math.max(10, Math.min(40, weightN)))}
            stroke="currentColor"
            strokeWidth="2"
            markerEnd="url(#sim-struct-arrow)"
          />
          <text x={comScreenX + 9} y="98" fill="currentColor" fontSize="9" fontFamily="monospace">
            W {formatSimulationValue(weightN, "N")}
          </text>
        </g>
        {/* External applied load arrow */}
        {appliedDown !== 0 ? (
          <g color={appliedDown > 0 ? "#e6b450" : "#b58df1"}>
            <line
              x1={loadScreenX}
              y1={appliedDown > 0 ? 44 : 112}
              x2={loadScreenX}
              y2={appliedDown > 0 ? 112 : 44}
              stroke="currentColor"
              strokeWidth="2.5"
              markerEnd="url(#sim-struct-arrow)"
            />
            <text
              x={loadScreenX + 8}
              y="42"
              fill="currentColor"
              fontSize="9"
              fontFamily="monospace"
            >
              Load {formatSimulationValue(Math.abs(appliedDown), "N")}{" "}
              {appliedDown > 0 ? "down" : "up"} at x {formatSimulationValue(loadX, "m")}
            </text>
          </g>
        ) : (
          <text x={loadScreenX + 8} y="42" fill="#7c8a9d" fontSize="9" fontFamily="monospace">
            No external load · x {formatSimulationValue(loadX, "m")}
          </text>
        )}
      </svg>
    </div>
  );
}

export function simulationComponentIds(design: StudioSimulationEvaluationInput["design"]): string[] {
  return design.components.map((component: Pick<StudioComponentInstance, "id">) => component.id);
}
