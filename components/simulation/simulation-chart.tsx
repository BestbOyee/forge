"use client";

import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { SimulationSeries, SimulationSeriesPoint } from "@/types/simulation";

const AXIS_COLOR = "#9aa6b6";
const GRID_COLOR = "#222a35";
const ACCENT = "#ff7a1a";

export const COMPARISON_COLORS = [
  "#ff7a1a",
  "#5bb8ff",
  "#57d68a",
  "#e3b341",
  "#c58cff",
  "#ff6b81",
];

function formatNumber(value: number, digits = 3): string {
  if (!Number.isFinite(value)) return "—";
  const magnitude = Math.abs(value);
  if (magnitude !== 0 && (magnitude < 0.001 || magnitude >= 1_000_000)) {
    return value.toExponential(2);
  }
  return String(Number(value.toFixed(digits)));
}

function safeDomain(values: number[]): [number, number] {
  if (values.length === 0) return [0, 1];
  const min = Math.min(...values);
  const max = Math.max(...values);
  if (min === max) {
    const pad = Math.abs(min) > 0 ? Math.abs(min) * 0.1 : 1;
    return [min - pad, max + pad];
  }
  const pad = (max - min) * 0.04;
  return [min - pad, max + pad];
}

function sampledPoints(points: SimulationSeriesPoint[], max = 10): SimulationSeriesPoint[] {
  if (points.length <= max) return points;
  const out: SimulationSeriesPoint[] = [];
  for (let i = 0; i < max; i += 1) {
    const index = i === max - 1 ? points.length - 1 : Math.round((i * (points.length - 1)) / (max - 1));
    out.push(points[index]);
  }
  return out;
}

function SeriesTable({ series }: { series: SimulationSeries }) {
  const rows = sampledPoints(series.points);
  return (
    <table className="sr-only">
      <caption>{series.label}</caption>
      <thead>
        <tr>
          <th>{series.xLabel} ({series.xUnit})</th>
          <th>{series.yLabel} ({series.yUnit})</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((point, index) => (
          <tr key={index}>
            <td>{formatNumber(point.x)}</td>
            <td>{formatNumber(point.y)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export interface SimulationChartProps {
  series: SimulationSeries;
  height?: number;
}

/** A clean line chart drawn only from actual calculated series points. */
export function SimulationChart({ series, height = 230 }: SimulationChartProps) {
  const points = series.points;
  if (points.length === 0) {
    return (
      <figure className="rounded-md border border-line bg-surface-subtle p-3">
        <figcaption className="text-xs text-ink-muted">
          {series.label}: no visualization data for this configuration.
        </figcaption>
      </figure>
    );
  }
  const data = points.map((point) => ({ x: point.x, y: point.y }));
  const xDomain = safeDomain(points.map((point) => point.x));
  const yValues = points.map((point) => point.y);
  const yDomain = safeDomain(yValues);

  return (
    <figure className="rounded-md border border-line bg-surface-subtle p-3">
      <figcaption className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
        <span className="text-xs font-medium text-ink">{series.label}</span>
        <span className="font-mono text-[10px] uppercase tracking-[0.1em] text-ink-faint">
          x: {series.xLabel} ({series.xUnit}) · y: {series.yLabel} ({series.yUnit})
        </span>
      </figcaption>
      <div style={{ height }} className="w-full" aria-hidden="true">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 6, right: 10, left: -6, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke={GRID_COLOR} />
            <XAxis
              type="number"
              dataKey="x"
              domain={xDomain}
              tick={{ fill: AXIS_COLOR, fontSize: 11 }}
              tickLine={false}
              axisLine={{ stroke: GRID_COLOR }}
              tickFormatter={(value: number) => formatNumber(value, 2)}
            />
            <YAxis
              domain={yDomain}
              tick={{ fill: AXIS_COLOR, fontSize: 11 }}
              tickLine={false}
              axisLine={false}
              width={56}
              tickFormatter={(value: number) => formatNumber(value, 2)}
            />
            <Tooltip
              contentStyle={{
                backgroundColor: "#11151b",
                border: "1px solid #222a35",
                borderRadius: 6,
                fontSize: 12,
                color: "#e9edf3",
              }}
              labelStyle={{ color: AXIS_COLOR }}
              labelFormatter={(value) => `${series.xLabel}: ${formatNumber(Number(value))} ${series.xUnit}`}
              formatter={(value) => [
                `${formatNumber(Number(Array.isArray(value) ? value[0] : value))} ${series.yUnit}`,
                series.yLabel,
              ]}
            />
            <Line
              type="monotone"
              dataKey="y"
              stroke={ACCENT}
              strokeWidth={2}
              dot={false}
              activeDot={{ r: 4, fill: ACCENT, stroke: "#11151b" }}
              isAnimationActive={false}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
      <SeriesTable series={series} />
    </figure>
  );
}

export interface OverlayChartLine {
  id: string;
  name: string;
  color: string;
  points: SimulationSeriesPoint[];
}

export interface OverlayChartProps {
  title: string;
  xLabel: string;
  xUnit: string;
  yLabel: string;
  yUnit: string;
  lines: OverlayChartLine[];
  height?: number;
}

function interpolate(points: SimulationSeriesPoint[], x: number): number {
  if (points.length === 0) return 0;
  if (x <= points[0].x) return points[0].y;
  const last = points[points.length - 1];
  if (x >= last.x) return last.y;
  let low = 0;
  let high = points.length - 1;
  while (high - low > 1) {
    const mid = Math.floor((low + high) / 2);
    if (points[mid].x <= x) low = mid;
    else high = mid;
  }
  const a = points[low];
  const b = points[high];
  if (b.x === a.x) return a.y;
  return a.y + ((b.y - a.y) * (x - a.x)) / (b.x - a.x);
}

/**
 * Overlay chart for comparing saved experiments. The merged x grid is
 * interpolated from the stored series points only; no simulation is rerun.
 */
export function OverlayChart({
  title,
  xLabel,
  xUnit,
  yLabel,
  yUnit,
  lines,
  height = 230,
}: OverlayChartProps) {
  const usable = lines.filter((line) => line.points.length > 0);
  if (usable.length === 0) return null;
  const xSet = new Set<number>();
  for (const line of usable) {
    for (const point of line.points) xSet.add(point.x);
  }
  const sortedX = [...xSet].sort((a, b) => a - b);
  const gridStep = Math.max(1, Math.ceil(sortedX.length / 300));
  const xGrid = sortedX.filter((_, index) => index % gridStep === 0 || index === sortedX.length - 1);
  const data = xGrid.map((x) => {
    const row: Record<string, number> = { x };
    for (const line of usable) row[line.id] = interpolate(line.points, x);
    return row;
  });
  const xDomain = safeDomain(xGrid);

  return (
    <figure className="rounded-md border border-line bg-surface-subtle p-3">
      <figcaption className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
        <span className="text-xs font-medium text-ink">{title}</span>
        <span className="font-mono text-[10px] uppercase tracking-[0.1em] text-ink-faint">
          x: {xLabel} ({xUnit}) · y: {yLabel} ({yUnit})
        </span>
      </figcaption>
      <div className="mb-2 flex flex-wrap gap-x-4 gap-y-1">
        {usable.map((line) => (
          <span key={line.id} className="flex items-center gap-1.5 text-xs text-ink-muted">
            <span
              className="inline-block h-1.5 w-4 rounded-sm"
              style={{ backgroundColor: line.color }}
              aria-hidden
            />
            {line.name}
          </span>
        ))}
      </div>
      <div style={{ height }} className="w-full" aria-hidden="true">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 6, right: 10, left: -6, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke={GRID_COLOR} />
            <XAxis
              type="number"
              dataKey="x"
              domain={xDomain}
              tick={{ fill: AXIS_COLOR, fontSize: 11 }}
              tickLine={false}
              axisLine={{ stroke: GRID_COLOR }}
              tickFormatter={(value: number) => formatNumber(value, 2)}
            />
            <YAxis
              tick={{ fill: AXIS_COLOR, fontSize: 11 }}
              tickLine={false}
              axisLine={false}
              width={56}
              tickFormatter={(value: number) => formatNumber(value, 2)}
            />
            <Tooltip
              contentStyle={{
                backgroundColor: "#11151b",
                border: "1px solid #222a35",
                borderRadius: 6,
                fontSize: 12,
                color: "#e9edf3",
              }}
              labelStyle={{ color: AXIS_COLOR }}
              labelFormatter={(value) => `${xLabel}: ${formatNumber(Number(value))} ${xUnit}`}
              formatter={(value, name) => {
                const line = usable.find((item) => item.id === String(name));
                return [
                  `${formatNumber(Number(Array.isArray(value) ? value[0] : value))} ${yUnit}`,
                  line?.name ?? String(name),
                ];
              }}
            />
            {usable.map((line) => (
              <Line
                key={line.id}
                type="monotone"
                dataKey={line.id}
                name={line.id}
                stroke={line.color}
                strokeWidth={2}
                dot={false}
                isAnimationActive={false}
              />
            ))}
          </LineChart>
        </ResponsiveContainer>
      </div>
      <table className="sr-only">
        <caption>{title}</caption>
        <thead>
          <tr>
            <th>{xLabel} ({xUnit})</th>
            {usable.map((line) => (
              <th key={line.id}>{line.name} — {yLabel} ({yUnit})</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {data.slice(0, 12).map((row, index) => (
            <tr key={index}>
              <td>{formatNumber(row.x)}</td>
              {usable.map((line) => (
                <td key={line.id}>{formatNumber(row[line.id])}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}
