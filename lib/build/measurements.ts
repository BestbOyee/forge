import type { EngineeringProject } from "@/types/project";
import type { MeasurementInput, MeasurementRecord } from "@/types/build";
import { createId } from "@/lib/utils/id";
import { buildMeasurementRecord, validateMeasurementInput } from "./units";
import { appendBuildHistory, ensureBuildWorkspace, saveBuildWorkspace } from "./workspace";
import { makeBuildHistoryEvent } from "./shared";

export function addMeasurement(
  project: EngineeringProject,
  input: MeasurementInput,
  now?: string,
): { project: EngineeringProject; measurement: MeasurementRecord } {
  const timestamp = now ?? new Date().toISOString();
  const issues = validateMeasurementInput(input as unknown as Record<string, unknown>);
  if (issues.length > 0) throw new Error(issues[0].message);
  const subsystem = project.blueprint?.subsystems.find((item) => item.id === input.subsystemId) ?? null;
  const component = project.blueprint?.components.find((item) => item.id === input.componentId) ?? null;
  const measurement = buildMeasurementRecord(input, {
    id: createId("meas"),
    projectId: project.id,
    now: timestamp,
    subsystemName: subsystem?.name ?? null,
    componentName: component?.name ?? null,
  });
  let workspace = ensureBuildWorkspace(project, timestamp);
  workspace = appendBuildHistory(
    {
      ...workspace,
      measurements: [...workspace.measurements, measurement].slice(-500),
      updatedAt: timestamp,
    },
    [
      makeBuildHistoryEvent({
        at: timestamp,
        kind: "measurement-recorded",
        title: `Measurement recorded: ${measurement.name}`,
        detail: `${measurement.value} ${measurement.unit} (${measurement.valueKind}${measurement.mode !== "unspecified" ? `, ${measurement.mode}` : ""})`,
        subsystemId: measurement.subsystemId,
        componentId: measurement.componentId,
        referenceId: measurement.id,
      }),
    ],
  );
  return { project: saveBuildWorkspace(project, workspace, timestamp), measurement };
}

/** Update the descriptive details of a measurement while keeping its validated value/unit. */
export function updateMeasurement(
  project: EngineeringProject,
  measurementId: string,
  update: Pick<MeasurementInput, "name" | "conditions" | "notes" | "method" | "instrument" | "uncertainty" | "valueKind" | "mode">,
  now?: string,
): { project: EngineeringProject; measurement: MeasurementRecord } {
  const timestamp = now ?? new Date().toISOString();
  const workspace = ensureBuildWorkspace(project, timestamp);
  const existing = workspace.measurements.find((item) => item.id === measurementId);
  if (!existing) throw new Error("That measurement record was not found.");
  const issues = validateMeasurementInput({
    name: update.name,
    kind: existing.kind,
    value: existing.value,
    unit: existing.unit,
    timestamp: existing.timestamp,
    uncertainty: update.uncertainty ?? null,
    valueKind: update.valueKind ?? existing.valueKind,
    mode: update.mode ?? existing.mode,
  } as unknown as Record<string, unknown>);
  if (issues.length > 0) throw new Error(issues[0].message);
  const updated: MeasurementRecord = {
    ...existing,
    name: update.name.trim().slice(0, 120),
    conditions: (update.conditions ?? existing.conditions).trim().slice(0, 400),
    notes: (update.notes ?? existing.notes).trim().slice(0, 600),
    method: (update.method ?? existing.method).trim().slice(0, 240),
    instrument: (update.instrument ?? existing.instrument).trim().slice(0, 160),
    uncertainty: update.uncertainty?.trim() ? update.uncertainty.trim().slice(0, 80) : null,
    valueKind: update.valueKind ?? existing.valueKind,
    mode: update.mode ?? existing.mode,
    updatedAt: timestamp,
  };
  const nextWorkspace = {
    ...workspace,
    measurements: workspace.measurements.map((item) => (item.id === measurementId ? updated : item)),
    updatedAt: timestamp,
  };
  return { project: saveBuildWorkspace(project, nextWorkspace, timestamp), measurement: updated };
}

export function deleteMeasurement(
  project: EngineeringProject,
  measurementId: string,
  now?: string,
): EngineeringProject {
  const timestamp = now ?? new Date().toISOString();
  const workspace = ensureBuildWorkspace(project, timestamp);
  const target = workspace.measurements.find((item) => item.id === measurementId);
  if (!target) throw new Error("That measurement record was not found.");
  const nextWorkspace = {
    ...workspace,
    measurements: workspace.measurements.filter((item) => item.id !== measurementId),
    buildLog: workspace.buildLog.map((entry) => ({
      ...entry,
      measurementIds: entry.measurementIds.filter((id) => id !== measurementId),
    })),
    tests: workspace.tests.map((test) => ({
      ...test,
      measurementIds: test.measurementIds.filter((id) => id !== measurementId),
      result: test.result
        ? { ...test.result, measurementIds: test.result.measurementIds.filter((id) => id !== measurementId) }
        : null,
    })),
    issues: workspace.issues.map((issue) => ({
      ...issue,
      measurementIds: issue.measurementIds.filter((id) => id !== measurementId),
    })),
    updatedAt: timestamp,
  };
  return saveBuildWorkspace(project, nextWorkspace, timestamp);
}
