"use client";

import { useMemo } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { ProjectComponent } from "@/types/engineering";
import { calculateLineTotal, roundCurrency } from "@/lib/engineering/calculations/money";
import { COMPONENT_CATEGORY_LABELS } from "@/lib/engineering/labels";
import { formatUsd } from "@/lib/utils/format";

interface CategoryDatum {
  name: string;
  fullName: string;
  cost: number;
}

/** Bar chart of known AI-estimated component costs grouped by category. */
export function FeasibilityChart({ components }: { components: ProjectComponent[] }) {
  const data = useMemo<CategoryDatum[]>(() => {
    const totals = new Map<string, number>();
    for (const component of components) {
      const lineTotal = calculateLineTotal(component);
      if (lineTotal == null || lineTotal <= 0) continue;
      const label = COMPONENT_CATEGORY_LABELS[component.category];
      totals.set(label, roundCurrency((totals.get(label) ?? 0) + lineTotal));
    }
    return Array.from(totals.entries())
      .map(([fullName, cost]) => ({
        name: fullName.length > 10 ? `${fullName.slice(0, 9)}…` : fullName,
        fullName,
        cost,
      }))
      .sort((a, b) => b.cost - a.cost);
  }, [components]);

  if (data.length === 0) return null;

  return (
    <figure className="rounded-md border border-line bg-surface-subtle p-3">
      <figcaption className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
        <span className="text-xs font-medium text-ink">Known estimated cost by category</span>
        <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-ink-faint">
          Estimated · catalog sources + AI estimates · USD
        </span>
      </figcaption>
      <div className="h-52 w-full" aria-hidden="true">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#222a35" vertical={false} />
            <XAxis
              dataKey="name"
              tick={{ fill: "#9aa6b6", fontSize: 11 }}
              tickLine={false}
              axisLine={{ stroke: "#222a35" }}
              interval={0}
            />
            <YAxis
              tick={{ fill: "#9aa6b6", fontSize: 11 }}
              tickLine={false}
              axisLine={false}
              width={56}
              tickFormatter={(value: number) => `$${value}`}
            />
            <Tooltip
              cursor={{ fill: "rgba(255,255,255,0.04)" }}
              contentStyle={{
                backgroundColor: "#11151b",
                border: "1px solid #222a35",
                borderRadius: 6,
                fontSize: 12,
                color: "#e9edf3",
              }}
              labelStyle={{ color: "#9aa6b6" }}
              formatter={(value) => [formatUsd(Number(Array.isArray(value) ? value[0] : value)), "Known estimate (Estimated)"]}
            />
            <Bar dataKey="cost" fill="#ff7a1a" radius={[3, 3, 0, 0]} maxBarSize={44} />
          </BarChart>
        </ResponsiveContainer>
      </div>
      <ul className="sr-only">
        {data.map((item) => (
          <li key={item.fullName}>
            {item.fullName}: {formatUsd(item.cost)}
          </li>
        ))}
      </ul>
    </figure>
  );
}
