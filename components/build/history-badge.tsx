import type { BuildHistoryEventKind } from "@/types/build";
import { Badge, type BadgeTone } from "@/components/ui/badge";

const TONES: Record<BuildHistoryEventKind, BadgeTone> = {
  "task-completed": "ok",
  "task-reopened": "warn",
  "task-blocked": "warn",
  "task-needs-revision": "danger",
  "task-progress": "info",
  "task-unblocked": "info",
  "component-installed": "accent",
  "component-replaced": "accent",
  "resource-updated": "info",
  "design-modification": "warn",
  "measurement-recorded": "info",
  "experiment-conducted": "info",
  "problem-identified": "danger",
  "issue-resolved": "ok",
  "blueprint-updated": "warn",
  "test-created": "neutral",
  "test-completed": "ok",
  "simulation-compared": "accent",
  "proposal-created": "warn",
  "proposal-approved": "ok",
  "build-log": "neutral",
};

const LABELS: Record<BuildHistoryEventKind, string> = {
  "task-completed": "Task completed",
  "task-reopened": "Task reopened",
  "task-blocked": "Task blocked",
  "task-needs-revision": "Needs revision",
  "task-progress": "Task progress",
  "task-unblocked": "Task unblocked",
  "component-installed": "Component installed",
  "component-replaced": "Component changed",
  "resource-updated": "Resource updated",
  "design-modification": "Design modified",
  "measurement-recorded": "Measurement",
  "experiment-conducted": "Experiment",
  "problem-identified": "Problem identified",
  "issue-resolved": "Issue resolved",
  "blueprint-updated": "Blueprint updated",
  "test-created": "Test created",
  "test-completed": "Test completed",
  "simulation-compared": "Simulation compared",
  "proposal-created": "Proposal created",
  "proposal-approved": "Proposal approved",
  "build-log": "Build log",
};

export function badgeForHistoryKind(kind: BuildHistoryEventKind) {
  return <Badge tone={TONES[kind]}>{LABELS[kind]}</Badge>;
}
