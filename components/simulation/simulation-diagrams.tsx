"use client";

import type { SimulationResult, SimulationSeriesPoint } from "@/types/simulation";
import { ROVER_ARENA, ROVER_SENSOR_ANGLES_RAD } from "@/lib/simulation/constants";
import { rayToCircleDistance } from "@/lib/simulation/models/rover";

function num(result: SimulationResult, id: string): number | null {
  const value = result.outputs.find((output) => output.id === id)?.value;
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function paramNum(result: SimulationResult, id: string): number | null {
  const value = result.parameters[id];
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function fmt(value: number | null, digits = 2): string {
  if (value == null) return "—";
  let text = value.toFixed(digits);
  if (text.includes(".")) {
    text = text.replace(/0+$/, "").replace(/\.$/, "");
  }
  return text === "-0" ? "0" : text;
}

/* -------------------------------------------------------------------------- */
/* DC motor diagram                                                           */
/* -------------------------------------------------------------------------- */

export function MotorDiagram({ result }: { result: SimulationResult }) {
  const voltage = paramNum(result, "supplyVoltage") ?? 0;
  const current = num(result, "steadyStateCurrentA");
  const rpm = num(result, "steadyStateRpm");
  const torque = num(result, "steadyStateTorqueNm");
  const loadTorque = paramNum(result, "loadTorque") ?? 0;
  const stalled = rpm != null && Math.abs(rpm) < 1e-6;
  const rotation = rpm ?? 0;

  return (
    <figure className="rounded-md border border-line bg-surface-subtle p-3">
      <figcaption className="mb-2 text-xs font-medium text-ink">
        Simplified DC motor model
      </figcaption>
      <svg
        viewBox="0 0 640 220"
        className="h-auto w-full font-mono"
        role="img"
        aria-label={`DC motor model: supply ${fmt(voltage)} V, current ${fmt(current, 3)} A, speed ${fmt(rpm, 1)} rpm, electromagnetic torque ${fmt(torque, 4)} N·m against load torque ${fmt(loadTorque, 4)} N·m.`}
      >
        <rect x="1" y="1" width="638" height="218" rx="6" fill="#0d0f11" stroke="#2b3036" />
        {/* Supply */}
        <rect x="24" y="70" width="120" height="80" rx="6" fill="#141619" stroke="#e87932" />
        <text x="84" y="96" textAnchor="middle" fill="#9299a2" fontSize="11">
          DC SUPPLY
        </text>
        <text x="84" y="121" textAnchor="middle" fill="#f0f1f2" fontSize="18" fontWeight="600">
          {fmt(voltage)} V
        </text>
        <text x="84" y="140" textAnchor="middle" fill="#9299a2" fontSize="11">
          V = IR + Ke·ω
        </text>
        {/* Wires */}
        <line x1="144" y1="90" x2="240" y2="90" stroke="#7d9fbd" strokeWidth="2" />
        <line x1="144" y1="130" x2="240" y2="130" stroke="#9299a2" strokeWidth="2" />
        <text x="192" y="82" textAnchor="middle" fill="#7d9fbd" fontSize="11">
          I = {fmt(current, 3)} A
        </text>
        {/* Armature */}
        <rect x="240" y="55" width="150" height="110" rx="6" fill="#141619" stroke="#3d444d" />
        <text x="315" y="77" textAnchor="middle" fill="#9299a2" fontSize="11">
          ARMATURE WINDING
        </text>
        <path
          d="M262 110 q12 -24 24 0 t24 0 t24 0 t24 0"
          fill="none"
          stroke="#7d9fbd"
          strokeWidth="2.5"
        />
        <text x="315" y="140" textAnchor="middle" fill="#9299a2" fontSize="11">
          R = {fmt(paramNum(result, "windingResistance"), 2)} Ω
        </text>
        <text x="315" y="155" textAnchor="middle" fill="#9299a2" fontSize="11">
          Ke = {fmt(paramNum(result, "backEmfConstant"), 3)}
        </text>
        {/* Shaft */}
        <line x1="390" y1="110" x2="485" y2="110" stroke="#9299a2" strokeWidth="5" strokeLinecap="round" />
        <circle cx="438" cy="110" r="6" fill="#141619" stroke="#3d444d" />
        <path
          d="M460 84 a34 34 0 0 1 22 22"
          fill="none"
          stroke={rotation >= 0 ? "#e87932" : "#da6b6b"}
          strokeWidth="3"
          strokeLinecap="round"
        />
        <polygon
          points="484,100 474,111 486,116"
          fill={rotation >= 0 ? "#e87932" : "#da6b6b"}
        />
        <text x="478" y="70" textAnchor="middle" fill="#9299a2" fontSize="11">
          ω: {fmt(rpm, 1)} rpm
        </text>
        {/* Load */}
        <rect x="485" y="70" width="130" height="80" rx="6" fill="#141619" stroke="#3d444d" />
        <text x="550" y="92" textAnchor="middle" fill="#9299a2" fontSize="11">
          LOAD + DAMPING
        </text>
        <text x="550" y="113" textAnchor="middle" fill="#f0f1f2" fontSize="13" fontWeight="600">
          τload = {fmt(loadTorque, 3)} N·m
        </text>
        <text x="550" y="133" textAnchor="middle" fill="#9299a2" fontSize="11">
          τem = {fmt(torque, 4)} N·m
        </text>
        <text x="320" y="196" textAnchor="middle" fill={stalled ? "#da6b6b" : "#9299a2"} fontSize="11">
          {stalled
            ? "Modeled as stalled: electromagnetic torque does not exceed load torque."
            : "J·dω/dt = Kt·I − τload − b·ω"}
        </text>
      </svg>
    </figure>
  );
}

/* -------------------------------------------------------------------------- */
/* DC circuit diagram                                                         */
/* -------------------------------------------------------------------------- */

export function CircuitDiagram({ result }: { result: SimulationResult }) {
  const voltage = paramNum(result, "supplyVoltage") ?? 0;
  const config = result.parameters.configuration === "parallel" ? "parallel" : "series";
  const countRaw = Number(result.parameters.resistorCount);
  const count = countRaw === 1 || countRaw === 3 ? countRaw : 2;
  const powerRating = paramNum(result, "resistorPowerRating") ?? 0;
  const resistors = Array.from({ length: count }, (_, index) => {
    const n = index + 1;
    return {
      label: `R${n}`,
      resistance: paramNum(result, `resistance${n}`) ?? 0,
      drop: num(result, `resistor${n}VoltageDropV`),
      current: num(result, `resistor${n}CurrentA`),
      power: num(result, `resistor${n}PowerW`),
      over: (num(result, `resistor${n}PowerW`) ?? 0) > powerRating + 1e-12,
    };
  });
  const equivalent = num(result, "equivalentResistanceOhm");
  const totalCurrent = num(result, "totalCurrentA");

  return (
    <figure className="rounded-md border border-line bg-surface-subtle p-3">
      <figcaption className="mb-2 text-xs font-medium text-ink">
        {config === "series" ? "Series" : "Parallel"} DC circuit — Req {fmt(equivalent, 1)} Ω, I {fmt(totalCurrent, 3)} A
      </figcaption>
      <svg
        viewBox="0 0 640 280"
        className="h-auto w-full font-mono"
        role="img"
        aria-label={`${config} circuit with supply ${fmt(voltage)} V and ${count} resistor${count === 1 ? "" : "s"}. Equivalent resistance ${fmt(equivalent, 1)} ohms, total current ${fmt(totalCurrent, 3)} amps.`}
      >
        <rect x="1" y="1" width="638" height="278" rx="6" fill="#0d0f11" stroke="#2b3036" />
        {/* Supply */}
        <circle cx="70" cy="140" r="22" fill="#141619" stroke="#e87932" strokeWidth="2" />
        <text x="70" y="145" textAnchor="middle" fill="#e87932" fontSize="14" fontWeight="700">
          V
        </text>
        <text x="70" y="180" textAnchor="middle" fill="#f0f1f2" fontSize="12">
          {fmt(voltage)} V
        </text>
        <text x="70" y="98" textAnchor="middle" fill="#9299a2" fontSize="11">
          + / −
        </text>
        {config === "series" ? (
          <>
            <path
              d={`M92 140 H130 V70 H560 V210 H130 V140`}
              fill="none"
              stroke="#3d444d"
              strokeWidth="2.5"
            />
            {resistors.map((resistor, index) => {
              const spacing = Math.min(170, 380 / count);
              const start = 170 + index * spacing + (380 - spacing * count) / 2;
              return (
                <g key={resistor.label}>
                  <rect
                    x={start}
                    y={42}
                    width="96"
                    height="56"
                    rx="6"
                    fill="#141619"
                    stroke={resistor.over ? "#da6b6b" : "#7d9fbd"}
                    strokeWidth="1.5"
                  />
                  <text x={start + 48} y={60} textAnchor="middle" fill="#f0f1f2" fontSize="12" fontWeight="600">
                    {resistor.label} = {fmt(resistor.resistance, 1)} Ω
                  </text>
                  <text x={start + 48} y={76} textAnchor="middle" fill="#9299a2" fontSize="10.5">
                    V = {fmt(resistor.drop, 2)} V
                  </text>
                  <text
                    x={start + 48}
                    y={90}
                    textAnchor="middle"
                    fill={resistor.over ? "#da6b6b" : "#9299a2"}
                    fontSize="10.5"
                  >
                    P = {fmt(resistor.power, 3)} W{resistor.over ? " · OVER" : ""}
                  </text>
                </g>
              );
            })}
            <circle cx="130" cy="140" r="3" fill="#7d9fbd" />
            <text x="330" y="232" textAnchor="middle" fill="#9299a2" fontSize="11">
              I = {fmt(totalCurrent, 3)} A through every resistor
            </text>
          </>
        ) : (
          <>
            <line x1="92" y1="80" x2="580" y2="80" stroke="#3d444d" strokeWidth="2.5" />
            <line x1="92" y1="200" x2="580" y2="200" stroke="#3d444d" strokeWidth="2.5" />
            <line x1="70" y1="118" x2="70" y2="80" stroke="#3d444d" strokeWidth="2.5" />
            <line x1="92" y1="80" x2="92" y2="80" stroke="#3d444d" strokeWidth="2.5" />
            <line x1="92" y1="162" x2="92" y2="200" stroke="#3d444d" strokeWidth="2.5" />
            <line x1="70" y1="80" x2="92" y2="80" stroke="#3d444d" strokeWidth="2.5" />
            <line x1="70" y1="200" x2="92" y2="200" stroke="#3d444d" strokeWidth="2.5" />
            {resistors.map((resistor, index) => {
              const x = 150 + index * 165;
              return (
                <g key={resistor.label}>
                  <line x1={x + 45} y1="80" x2={x + 45} y2="200" stroke="#3d444d" strokeWidth="2" />
                  <rect
                    x={x - 15}
                    y="112"
                    width="120"
                    height="58"
                    rx="6"
                    fill="#141619"
                    stroke={resistor.over ? "#da6b6b" : "#7d9fbd"}
                    strokeWidth="1.5"
                  />
                  <text x={x + 45} y="130" textAnchor="middle" fill="#f0f1f2" fontSize="12" fontWeight="600">
                    {resistor.label} = {fmt(resistor.resistance, 1)} Ω
                  </text>
                  <text x={x + 45} y="146" textAnchor="middle" fill="#9299a2" fontSize="10.5">
                    I = {fmt(resistor.current, 3)} A · V = {fmt(resistor.drop, 2)} V
                  </text>
                  <text
                    x={x + 45}
                    y="160"
                    textAnchor="middle"
                    fill={resistor.over ? "#da6b6b" : "#9299a2"}
                    fontSize="10.5"
                  >
                    P = {fmt(resistor.power, 3)} W{resistor.over ? " · OVER" : ""}
                  </text>
                </g>
              );
            })}
            <text x="330" y="228" textAnchor="middle" fill="#9299a2" fontSize="11">
              Each branch sees the full {fmt(voltage)} V supply; total current is the sum of branch currents ({fmt(totalCurrent, 3)} A).
            </text>
          </>
        )}
      </svg>
    </figure>
  );
}

/* -------------------------------------------------------------------------- */
/* Rover arena diagram                                                        */
/* -------------------------------------------------------------------------- */

export interface RoverArenaProps {
  result: SimulationResult;
  /** Index into the stored trail series to display (0 = start). */
  trailIndex?: number | null;
}

export function RoverArena({ result, trailIndex = null }: RoverArenaProps) {
  const trailSeries = result.series.find((series) => series.id === "trail");
  const trail: SimulationSeriesPoint[] = trailSeries?.points ?? [];
  const trailObstacles = result.scenario.obstacles ?? [];
  const arena = result.scenario.arena ?? { widthM: ROVER_ARENA.widthM, heightM: ROVER_ARENA.heightM };
  const sensorRange = Math.max(0.1, paramNum(result, "sensorRange") ?? 1);
  const avoidanceDistance = Math.max(0, paramNum(result, "avoidanceDistance") ?? 0);
  const roverRadius = Math.max(0.02, paramNum(result, "roverRadius") ?? 0.09);

  const width = 640;
  const height = 460;
  const offsetX = 32;
  const offsetY = 26;
  const scale = Math.min(
    (width - offsetX * 2) / arena.widthM,
    (height - offsetY * 2) / arena.heightM,
  );
  const plotWidth = arena.widthM * scale;
  const plotHeight = arena.heightM * scale;
  const toX = (x: number) => offsetX + x * scale;
  const toY = (y: number) => offsetY + (arena.heightM - y) * scale;

  if (trail.length === 0) {
    return (
      <figure className="rounded-md border border-line bg-surface-subtle p-3">
        <figcaption className="text-xs text-ink-muted">
          Rover arena: no trail data for this configuration.
        </figcaption>
      </figure>
    );
  }

  const clampedIndex = Math.max(
    0,
    Math.min(trail.length - 1, trailIndex == null ? trail.length - 1 : Math.round(trailIndex)),
  );
  const current = trail[clampedIndex];
  const heading = current.heading ?? 0;
  const currentX = current.x;
  const currentY = current.y;
  const trailPoints = trail.slice(0, clampedIndex + 1);

  const gridLines = [];
  for (let gx = 0.5; gx < arena.widthM; gx += 0.5) {
    gridLines.push(
      <line
        key={`gx-${gx}`}
        x1={toX(gx)}
        y1={toY(0)}
        x2={toX(gx)}
        y2={toY(arena.heightM)}
        stroke="#252a30"
        strokeWidth="1"
      />,
    );
  }
  for (let gy = 0.5; gy < arena.heightM; gy += 0.5) {
    gridLines.push(
      <line
        key={`gy-${gy}`}
        x1={toX(0)}
        y1={toY(gy)}
        x2={toX(arena.widthM)}
        y2={toY(gy)}
        stroke="#252a30"
        strokeWidth="1"
      />,
    );
  }

  const rayOffsets = [
    { key: "left", offset: ROVER_SENSOR_ANGLES_RAD.left, color: "#ca9a4c" },
    { key: "center", offset: ROVER_SENSOR_ANGLES_RAD.center, color: "#7d9fbd" },
    { key: "right", offset: ROVER_SENSOR_ANGLES_RAD.right, color: "#ca9a4c" },
  ];
  const rays = rayOffsets.map((ray) => {
    const angle = heading + ray.offset;
    const dx = Math.cos(angle);
    const dy = Math.sin(angle);
    // Distance to arena walls along the ray.
    let wallDistance = sensorRange;
    if (dx > 1e-9) wallDistance = Math.min(wallDistance, (arena.widthM - currentX) / dx);
    if (dx < -1e-9) wallDistance = Math.min(wallDistance, -currentX / dx);
    if (dy > 1e-9) wallDistance = Math.min(wallDistance, (arena.heightM - currentY) / dy);
    if (dy < -1e-9) wallDistance = Math.min(wallDistance, -currentY / dy);
    let hitDistance: number | null = null;
    for (const obstacle of trailObstacles) {
      const distance = rayToCircleDistance(
        { x: currentX, y: currentY },
        angle,
        obstacle,
      );
      if (distance != null && distance <= sensorRange && (hitDistance == null || distance < hitDistance)) {
        hitDistance = distance;
      }
    }
    const length = Math.max(0, Math.min(wallDistance, hitDistance ?? sensorRange, sensorRange));
    const endX = currentX + dx * length;
    const endY = currentY + dy * length;
    const near = hitDistance != null && hitDistance <= avoidanceDistance;
    return {
      key: ray.key,
      x1: toX(currentX),
      y1: toY(currentY),
      x2: toX(endX),
      y2: toY(endY),
      color: near ? "#da6b6b" : hitDistance != null ? ray.color : "#3d444d",
      hit: hitDistance != null,
    };
  });

  const rx = toX(currentX);
  const ry = toY(currentY);
  const bodyRadiusPx = roverRadius * scale;

  return (
    <figure className="rounded-md border border-line bg-surface-subtle p-3">
      <figcaption className="mb-2 flex flex-wrap items-baseline justify-between gap-2 text-xs">
        <span className="font-medium text-ink">Rover arena — top-down view</span>
        <span className="font-mono text-[11px] tracking-[0.01em] text-ink-faint">
          x {fmt(currentX, 2)} m · y {fmt(currentY, 2)} m · heading {fmt((heading * 180) / Math.PI, 0)}°
        </span>
      </figcaption>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="h-auto w-full font-mono"
        role="img"
        aria-label={`Top-down rover arena ${arena.widthM} by ${arena.heightM} meters. Rover at x ${fmt(currentX, 2)} meters, y ${fmt(currentY, 2)} meters, heading ${fmt((heading * 180) / Math.PI, 0)} degrees. ${trailObstacles.length} obstacle${trailObstacles.length === 1 ? "" : "s"}.`}
      >
        <rect x="0" y="0" width={width} height={height} rx="6" fill="#0d0f11" />
        <rect
          x={offsetX}
          y={offsetY}
          width={plotWidth}
          height={plotHeight}
          fill="#101113"
          stroke="#3d444d"
          strokeWidth="2"
        />
        {gridLines}
        {/* Axis labels */}
        <text x={offsetX} y={height - 6} fill="#757d87" fontSize="10">
          0
        </text>
        <text x={offsetX + plotWidth} y={height - 6} textAnchor="end" fill="#757d87" fontSize="10">
          x = {arena.widthM} m
        </text>
        <text x={6} y={offsetY + 10} fill="#757d87" fontSize="10">
          y = {arena.heightM} m
        </text>
        {/* Obstacles */}
        {trailObstacles.map((obstacle) => (
          <g key={obstacle.id}>
            <circle
              cx={toX(obstacle.x)}
              cy={toY(obstacle.y)}
              r={Math.max(1, obstacle.radius * scale)}
              fill="rgba(202,154,76,0.16)"
              stroke="#ca9a4c"
              strokeWidth="1.5"
            />
            <circle cx={toX(obstacle.x)} cy={toY(obstacle.y)} r="2" fill="#ca9a4c" />
          </g>
        ))}
        {/* Full trail (faint) and traveled trail (bright) */}
        <polyline
          points={trail.map((point) => `${toX(point.x)},${toY(point.y)}`).join(" ")}
          fill="none"
          stroke="#3d444d"
          strokeWidth="1.5"
          strokeDasharray="4 4"
        />
        <polyline
          points={trailPoints.map((point) => `${toX(point.x)},${toY(point.y)}`).join(" ")}
          fill="none"
          stroke="#e87932"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        {/* Start marker */}
        <circle cx={toX(trail[0].x)} cy={toY(trail[0].y)} r="3" fill="#4dab7f" />
        <text x={toX(trail[0].x) + 6} y={toY(trail[0].y) + 12} fill="#4dab7f" fontSize="10">
          Start
        </text>
        {/* Sensor rays */}
        {rays.map((ray) => (
          <g key={ray.key}>
            <line
              x1={ray.x1}
              y1={ray.y1}
              x2={ray.x2}
              y2={ray.y2}
              stroke={ray.color}
              strokeWidth={ray.hit ? 1.8 : 1.2}
              strokeDasharray={ray.hit ? undefined : "3 4"}
              opacity={0.85}
            />
            {ray.hit ? (
              <circle cx={ray.x2} cy={ray.y2} r="3" fill={ray.color} />
            ) : null}
          </g>
        ))}
        {/* Rover body and heading */}
        <g transform={`translate(${rx} ${ry}) rotate(${-(heading * 180) / Math.PI})`}>
          <circle
            r={Math.max(6, bodyRadiusPx)}
            fill="rgba(232,121,50,0.2)"
            stroke="#e87932"
            strokeWidth="2"
          />
          <polygon
            points={`${Math.max(6, bodyRadiusPx) + 6},0 ${-Math.max(6, bodyRadiusPx)},${-Math.max(6, bodyRadiusPx) * 0.65} ${-Math.max(6, bodyRadiusPx)},${Math.max(6, bodyRadiusPx) * 0.65}`}
            fill="#e87932"
          />
        </g>
      </svg>
      <p className="mt-2 text-[11px] leading-relaxed text-ink-faint">
        Three illustrative range rays (±30° and straight ahead). Rays turn red when a front/angled obstacle is within
        the avoidance distance. Dashed line shows the full computed trail; solid line shows playback progress.
      </p>
    </figure>
  );
}

/* -------------------------------------------------------------------------- */
/* Projectile trajectory diagram                                              */
/* -------------------------------------------------------------------------- */

export interface TrajectoryDiagramProps {
  result: SimulationResult;
  /** Playback fraction from 0 (launch) to 1 (impact). Null shows the full path. */
  progress?: number | null;
}

export function TrajectoryDiagram({ result, progress = null }: TrajectoryDiagramProps) {
  const series = result.series.find((item) => item.id === "trajectory");
  const points = series?.points ?? [];
  const width = 640;
  const height = 320;
  const padLeft = 46;
  const padRight = 22;
  const padTop = 26;
  const padBottom = 38;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  if (points.length === 0) {
    return (
      <figure className="rounded-md border border-line bg-surface-subtle p-3">
        <figcaption className="text-xs text-ink-muted">
          Trajectory: no path data for this configuration.
        </figcaption>
      </figure>
    );
  }

  const xs = points.map((point) => point.x);
  const ys = points.map((point) => point.y);
  const xMax = Math.max(...xs, 0.5);
  const yMax = Math.max(...ys, 0.5);
  const toX = (x: number) => padLeft + (x / xMax) * plotW;
  const toY = (y: number) => padTop + plotH - (y / yMax) * plotH;
  const clampedProgress = progress == null ? 1 : Math.min(1, Math.max(0, progress));
  const markerIndex = Math.min(
    points.length - 1,
    Math.max(0, Math.round(clampedProgress * (points.length - 1))),
  );
  const marker = points[markerIndex];
  const apex = points.reduce((best, point) => (point.y > best.y ? point : best), points[0]);
  const pathPoints = points.slice(0, markerIndex + 1);
  const range = num(result, "rangeM");
  const maxHeight = num(result, "maxHeightM");

  return (
    <figure className="rounded-md border border-line bg-surface-subtle p-3">
      <figcaption className="mb-2 flex flex-wrap items-baseline justify-between gap-2 text-xs">
        <span className="font-medium text-ink">Projectile trajectory</span>
        <span className="font-mono text-[11px] tracking-[0.01em] text-ink-faint">
          range {fmt(range, 2)} m · max height {fmt(maxHeight, 2)} m
        </span>
      </figcaption>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="h-auto w-full font-mono"
        role="img"
        aria-label={`Projectile trajectory from launch to impact. Horizontal range ${fmt(range, 2)} meters, maximum height ${fmt(maxHeight, 2)} meters.`}
      >
        <rect x="0" y="0" width={width} height={height} rx="6" fill="#0d0f11" />
        {/* Axes */}
        <line
          x1={padLeft}
          y1={padTop + plotH}
          x2={padLeft + plotW}
          y2={padTop + plotH}
          stroke="#3d444d"
          strokeWidth="1.5"
        />
        <line x1={padLeft} y1={padTop} x2={padLeft} y2={padTop + plotH} stroke="#3d444d" strokeWidth="1.5" />
        {[0.25, 0.5, 0.75, 1].map((fraction) => (
          <g key={fraction}>
            <line
              x1={padLeft}
              y1={toY(yMax * fraction)}
              x2={padLeft + plotW}
              y2={toY(yMax * fraction)}
              stroke="#252a30"
              strokeWidth="1"
            />
            <text x={padLeft - 6} y={toY(yMax * fraction) + 3} textAnchor="end" fill="#757d87" fontSize="10">
              {fmt(yMax * fraction, 1)}
            </text>
            <text
              x={toX(xMax * fraction)}
              y={padTop + plotH + 16}
              textAnchor="middle"
              fill="#757d87"
              fontSize="10"
            >
              {fmt(xMax * fraction, 1)}
            </text>
          </g>
        ))}
        <text x={padLeft + plotW / 2} y={height - 6} textAnchor="middle" fill="#757d87" fontSize="10">
          Horizontal distance (m)
        </text>
        <text
          x={12}
          y={padTop + plotH / 2}
          textAnchor="middle"
          fill="#757d87"
          fontSize="10"
          transform={`rotate(-90 12 ${padTop + plotH / 2})`}
        >
          Height (m)
        </text>
        {/* Full path faint */}
        <polyline
          points={points.map((point) => `${toX(point.x)},${toY(point.y)}`).join(" ")}
          fill="none"
          stroke="#3d444d"
          strokeWidth="1.5"
          strokeDasharray="4 4"
        />
        {/* Traveled path */}
        <polyline
          points={pathPoints.map((point) => `${toX(point.x)},${toY(point.y)}`).join(" ")}
          fill="none"
          stroke="#e87932"
          strokeWidth="2.5"
        />
        {/* Apex */}
        <circle cx={toX(apex.x)} cy={toY(apex.y)} r="3" fill="#7d9fbd" />
        <text x={toX(apex.x)} y={toY(apex.y) - 8} textAnchor="middle" fill="#7d9fbd" fontSize="10">
          apex {fmt(apex.y, 2)} m
        </text>
        {/* Launch */}
        <circle cx={toX(points[0].x)} cy={toY(points[0].y)} r="4" fill="#4dab7f" />
        <text x={toX(points[0].x) + 8} y={toY(points[0].y) + 14} fill="#4dab7f" fontSize="10">
          launch
        </text>
        {/* Impact */}
        <circle cx={toX(points[points.length - 1].x)} cy={toY(points[points.length - 1].y)} r="4" fill="#da6b6b" />
        <text
          x={toX(points[points.length - 1].x)}
          y={toY(points[points.length - 1].y) - 9}
          textAnchor="middle"
          fill="#da6b6b"
          fontSize="10"
        >
          impact {fmt(xs[xs.length - 1], 2)} m
        </text>
        {/* Current projectile marker */}
        <circle cx={toX(marker.x)} cy={toY(marker.y)} r="5" fill="#fff" stroke="#e87932" strokeWidth="2" />
      </svg>
      <p className="mt-2 text-[11px] leading-relaxed text-ink-faint">
        {result.modelLabel}. The marker follows playback progress along the stored trajectory points.
      </p>
    </figure>
  );
}
