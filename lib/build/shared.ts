import type { EngineeringProject } from "@/types/project";
import type { BuildHistoryEvent, BuildHistoryEventKind } from "@/types/build";
import { createId } from "@/lib/utils/id";

export function cloneProject(project: EngineeringProject): EngineeringProject {
  return JSON.parse(JSON.stringify(project)) as EngineeringProject;
}

export function sliceFromEnd<T>(items: T[], max: number): T[] {
  return items.length > max ? items.slice(items.length - max) : items;
}

export function cleanText(value: string | null | undefined, max: number): string {
  return (value ?? "").trim().slice(0, max);
}

export function splitLines(value: string | null | undefined, maxItems = 24, maxLength = 300): string[] {
  return (value ?? "")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(0, maxItems)
    .map((line) => line.slice(0, maxLength));
}

export function splitList(value: string | null | undefined, maxItems = 40, maxLength = 120): string[] {
  return (value ?? "")
    .split(/\r?\n|;|,(?![^(]*\))/)
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(0, maxItems)
    .map((line) => line.slice(0, maxLength));
}

export function uniqueStrings(items: ReadonlyArray<string>): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of items) {
    const trimmed = item.trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(trimmed);
  }
  return out;
}

export function sameName(a: string, b: string): boolean {
  return a.trim().toLowerCase() === b.trim().toLowerCase();
}

export function slugify(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60) || "item";
}

export function makeBuildHistoryEvent(input: {
  kind: BuildHistoryEventKind;
  title: string;
  detail: string;
  at: string;
  taskId?: string | null;
  subsystemId?: string | null;
  componentId?: string | null;
  referenceId?: string | null;
  source?: "derived" | "workspace";
}): BuildHistoryEvent {
  return {
    id: createId("bhe"),
    at: input.at,
    kind: input.kind,
    title: input.title.slice(0, 200),
    detail: input.detail.slice(0, 500),
    taskId: input.taskId ?? null,
    subsystemId: input.subsystemId ?? null,
    componentId: input.componentId ?? null,
    referenceId: input.referenceId ?? null,
    source: input.source ?? "workspace",
  };
}

export function normalizeIso(value: string | null | undefined, fallback: string): string {
  if (!value) return fallback;
  const parsed = Date.parse(value);
  if (Number.isNaN(parsed)) return fallback;
  return new Date(parsed).toISOString();
}
