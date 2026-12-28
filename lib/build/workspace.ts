import type { EngineeringProject } from "@/types/project";
import type { BuildWorkspace } from "@/types/build";
import type { BuildHistoryEvent } from "@/types/build";
import { createDefaultInventory, reconcileInventory } from "./resources";
import { sliceFromEnd } from "./shared";

export function createEmptyBuildWorkspace(project: EngineeringProject, now: string): BuildWorkspace {
  return {
    schemaVersion: 1,
    createdAt: now,
    updatedAt: now,
    inventory: createDefaultInventory(project, now),
    buildLog: [],
    measurements: [],
    tests: [],
    issues: [],
    proposals: [],
    comparisons: [],
    revisions: [],
    history: [],
  };
}

/**
 * Read the workspace records and always reconcile the inventory with the
 * current project so approved component/tool/material changes show up.
 */
export function ensureBuildWorkspace(project: EngineeringProject, now?: string): BuildWorkspace {
  const timestamp = now ?? project.updatedAt ?? new Date().toISOString();
  const base = project.buildWorkspace ?? createEmptyBuildWorkspace(project, timestamp);
  return {
    ...base,
    inventory: reconcileInventory(base.inventory, project, timestamp),
  };
}

export function saveBuildWorkspace(
  project: EngineeringProject,
  workspace: BuildWorkspace,
  now: string,
): EngineeringProject {
  // Keep current inventory reconciled with the current project blueprint.
  const reconciled = ensureBuildWorkspace({ ...project, buildWorkspace: workspace }, now);
  return {
    ...project,
    buildWorkspace: {
      ...reconciled,
      updatedAt: now,
    },
    updatedAt: now,
  };
}

export function appendBuildHistory(
  workspace: BuildWorkspace,
  events: BuildHistoryEvent[],
): BuildWorkspace {
  if (events.length === 0) return workspace;
  return {
    ...workspace,
    history: sliceFromEnd([...workspace.history, ...events], 400),
  };
}
