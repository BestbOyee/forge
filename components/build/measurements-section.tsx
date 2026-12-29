"use client";

import { useState } from "react";
import { Trash2 } from "lucide-react";
import type { EngineeringProject } from "@/types/project";
import {
  MEASUREMENT_KIND_LABELS,
  MEASUREMENT_KINDS,
  MEASUREMENT_MODE_LABELS,
  MEASUREMENT_MODES,
  MEASUREMENT_VALUE_KINDS,
  type MeasurementKind,
  type MeasurementMode,
  type MeasurementValueKind,
} from "@/types/build";
import { addMeasurement, deleteMeasurement } from "@/lib/build/measurements";
import { formatMeasurementValue, unitsForMeasurementKind, buildMeasurementTrends } from "@/lib/build/units";
import { ensureBuildWorkspace } from "@/lib/build/workspace";
import { nowIso } from "@/lib/utils/id";
import { commitProjectChange, type ProjectChangeHandler } from "@/lib/utils/project-change";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, Input, Select, Textarea } from "@/components/ui/form";
import { InlineError, InlineNotice, MiniLineChart, SectionIntro, formatDateTime } from "./shared-ui";

export interface MeasurementsSectionProps {
  project: EngineeringProject;
  onProjectChange: ProjectChangeHandler;
  onNotice?: (message: string) => void;
}

export function MeasurementsSection({ project, onProjectChange, onNotice }: MeasurementsSectionProps) {
  const workspace = ensureBuildWorkspace(project);
  const subsystems = project.blueprint?.subsystems ?? [];
  const components = project.blueprint?.components ?? [];
  const [name, setName] = useState("");
  const [kind, setKind] = useState<MeasurementKind>("voltage");
  const [unit, setUnit] = useState("V");
  const [customUnit, setCustomUnit] = useState("");
  const [value, setValue] = useState("");
  const [timestamp, setTimestamp] = useState("");
  const [subsystemId, setSubsystemId] = useState("");
  const [componentId, setComponentId] = useState("");
  const [method, setMethod] = useState("");
  const [instrument, setInstrument] = useState("");
  const [conditions, setConditions] = useState("");
  const [uncertainty, setUncertainty] = useState("");
  const [notes, setNotes] = useState("");
  const [valueKind, setValueKind] = useState<MeasurementValueKind>("measured");
  const [mode, setMode] = useState<MeasurementMode>("steady-state");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const unitOptions = unitsForMeasurementKind(kind);
  const effectiveUnit = kind === "other" ? customUnit : unit;

  function handleKindChange(next: MeasurementKind) {
    setKind(next);
    const options = unitsForMeasurementKind(next);
    setUnit(options[0] ?? "");
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setNotice(null);
    try {
      const result = addMeasurement(
        project,
        {
          name,
          kind,
          value,
          unit: effectiveUnit,
          timestamp: timestamp ? new Date(timestamp).toISOString() : undefined,
          subsystemId: subsystemId || null,
          componentId: componentId || null,
          method,
          instrument,
          conditions,
          notes,
          uncertainty: uncertainty.trim() || null,
          valueKind,
          mode,
        },
        nowIso(),
      );
      const saved = await commitProjectChange(onProjectChange, result.project);
      if (!saved) {
        setError("FORGE could not save this measurement in your browser. Your previous saved version is unchanged.");
        return;
      }
      const message = `Recorded ${result.measurement.name}: ${formatMeasurementValue(result.measurement.value, result.measurement.unit)}.`;
      setNotice(message);
      onNotice?.(message);
      setName("");
      setValue("");
      setTimestamp("");
      setNotes("");
      setUncertainty("");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "FORGE could not record the measurement.");
    }
  }

  async function handleDelete(id: string) {
    setError(null);
    setNotice(null);
    try {
      const saved = await commitProjectChange(onProjectChange, deleteMeasurement(project, id, nowIso()));
      if (!saved) {
        setError("FORGE could not save the deletion in your browser. The measurement is still saved.");
        return;
      }
      setNotice("Measurement deleted. Linked records no longer reference it.");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "FORGE could not delete the measurement.");
    }
  }

  const measurements = [...workspace.measurements].sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp));
  const trends = buildMeasurementTrends(workspace.measurements);

  return (
    <div className="space-y-4">
      <SectionIntro title="Measurements and observations">
        Record real-world quantities with units, instruments, and conditions. Validation rejects incompatible units (for
        example mass as force) and impossible values. Repeated measurements with the same name form a trend.
      </SectionIntro>
      <InlineError message={error} />
      <InlineNotice message={notice} />

      <Card>
        <CardHeader>
          <div>
            <CardTitle>Record a measurement</CardTitle>
            <CardDescription>Measured, calculated, and estimated values are labelled separately in the report.</CardDescription>
          </div>
        </CardHeader>
        <CardContent>
          <form onSubmit={(event) => void handleSubmit(event)} className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Measurement name" htmlFor="measure-name">
                <Input id="measure-name" value={name} onChange={(event) => setName(event.target.value)} placeholder="e.g. Motor shaft speed at 6 V" />
              </Field>
              <Field label="Measurement kind" htmlFor="measure-kind">
                <Select id="measure-kind" value={kind} onChange={(event) => handleKindChange(event.target.value as MeasurementKind)}>
                  {MEASUREMENT_KINDS.map((item) => (
                    <option key={item} value={item}>
                      {MEASUREMENT_KIND_LABELS[item]}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Value" htmlFor="measure-value">
                <Input id="measure-value" type="number" step="any" value={value} onChange={(event) => setValue(event.target.value)} placeholder="e.g. 4.82" />
              </Field>
              <Field label="Unit" htmlFor="measure-unit" hint={kind === "other" ? "Custom unit text for the Other kind." : `Compatible units for ${MEASUREMENT_KIND_LABELS[kind]}.`}>
                {kind === "other" ? (
                  <Input id="measure-unit" value={customUnit} onChange={(event) => setCustomUnit(event.target.value)} placeholder="e.g. counts/s" />
                ) : (
                  <Select id="measure-unit" value={unit} onChange={(event) => setUnit(event.target.value)}>
                    {unitOptions.map((item) => (
                      <option key={item} value={item}>
                        {item}
                      </option>
                    ))}
                  </Select>
                )}
              </Field>
              <Field label="Related subsystem" htmlFor="measure-subsystem" optional>
                <Select id="measure-subsystem" value={subsystemId} onChange={(event) => setSubsystemId(event.target.value)}>
                  <option value="">None</option>
                  {subsystems.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Related component" htmlFor="measure-component" optional>
                <Select id="measure-component" value={componentId} onChange={(event) => setComponentId(event.target.value)}>
                  <option value="">None</option>
                  {components.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Measurement method" htmlFor="measure-method" optional>
                <Input id="measure-method" value={method} onChange={(event) => setMethod(event.target.value)} placeholder="e.g. Tachometer at output shaft" />
              </Field>
              <Field label="Instrument used" htmlFor="measure-instrument" optional>
                <Input id="measure-instrument" value={instrument} onChange={(event) => setInstrument(event.target.value)} placeholder="e.g. Digital multimeter" />
              </Field>
              <Field label="Value type" htmlFor="measure-kind-value">
                <Select id="measure-kind-value" value={valueKind} onChange={(event) => setValueKind(event.target.value as MeasurementValueKind)}>
                  {MEASUREMENT_VALUE_KINDS.map((item) => (
                    <option key={item} value={item}>
                      {item}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Measurement mode" htmlFor="measure-mode" hint="Distinguish steady-state values from transient measurements before comparing with simulations.">
                <Select id="measure-mode" value={mode} onChange={(event) => setMode(event.target.value as MeasurementMode)}>
                  {MEASUREMENT_MODES.map((item) => (
                    <option key={item} value={item}>
                      {MEASUREMENT_MODE_LABELS[item]}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Date and time" htmlFor="measure-timestamp" optional>
                <Input id="measure-timestamp" type="datetime-local" value={timestamp} onChange={(event) => setTimestamp(event.target.value)} />
              </Field>
              <Field label="Uncertainty or tolerance" htmlFor="measure-uncertainty" optional>
                <Input id="measure-uncertainty" value={uncertainty} onChange={(event) => setUncertainty(event.target.value)} placeholder="e.g. ±0.05 V" />
              </Field>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Experimental conditions" htmlFor="measure-conditions" optional>
                <Input id="measure-conditions" value={conditions} onChange={(event) => setConditions(event.target.value)} placeholder="e.g. 6 V supply, no load, flat floor" />
              </Field>
              <Field label="Notes" htmlFor="measure-notes" optional>
                <Textarea id="measure-notes" value={notes} onChange={(event) => setNotes(event.target.value)} className="min-h-16" />
              </Field>
            </div>
            <Button type="submit">Save measurement</Button>
          </form>
        </CardContent>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Recorded measurements ({measurements.length})</CardTitle>
              <CardDescription>Values stay in the unit you entered. Trends use the canonical unit for each quantity.</CardDescription>
            </div>
          </CardHeader>
          <CardContent>
            {measurements.length === 0 ? (
              <p className="text-sm text-ink-muted">No measurements recorded yet.</p>
            ) : (
              <ul className="space-y-2">
                {measurements.map((item) => (
                  <li key={item.id} className="rounded-md border border-line bg-surface-subtle px-3 py-2.5">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-ink">
                          {item.name}: <span className="font-mono text-accent">{formatMeasurementValue(item.value, item.unit)}</span>
                        </p>
                        <p className="mt-1 text-xs text-ink-muted">
                          {MEASUREMENT_KIND_LABELS[item.kind]} · {item.valueKind} · {MEASUREMENT_MODE_LABELS[item.mode]} · {formatDateTime(item.timestamp)}
                        </p>
                        <p className="mt-1 text-xs text-ink-faint">
                          {item.subsystemName ? `Subsystem: ${item.subsystemName}. ` : ""}
                          {item.componentName ? `Component: ${item.componentName}. ` : ""}
                          {item.method ? `Method: ${item.method}. ` : ""}
                          {item.instrument ? `Instrument: ${item.instrument}. ` : ""}
                          {item.conditions ? `Conditions: ${item.conditions}. ` : ""}
                          {item.uncertainty ? `Uncertainty: ${item.uncertainty}. ` : ""}
                        </p>
                        {item.notes ? <p className="mt-1 text-xs text-ink-muted">{item.notes}</p> : null}
                      </div>
                      <div className="flex items-center gap-1.5">
                        <Badge tone={item.valueKind === "measured" ? "ok" : "warn"}>{item.valueKind}</Badge>
                        <Button size="sm" variant="ghost" aria-label={`Delete measurement ${item.name}`} onClick={() => void handleDelete(item.id)}>
                          <Trash2 className="h-3.5 w-3.5" aria-hidden />
                        </Button>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div>
              <CardTitle>Trends over time</CardTitle>
              <CardDescription>Repeated measurements with the same name and compatible kind are grouped into trends.</CardDescription>
            </div>
          </CardHeader>
          <CardContent>
            {trends.length === 0 ? (
              <p className="text-sm text-ink-muted">Record at least one measurement to see trends. Add repeated measurements to see how a value changes over time.</p>
            ) : (
              <div className="space-y-4">
                {trends.map((trend) => (
                  <div key={trend.key} className="rounded-md border border-line bg-surface-subtle p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-sm font-medium text-ink">{trend.name}</p>
                      <Badge tone="outline">
                        {trend.points.length} reading{trend.points.length === 1 ? "" : "s"} · {trend.unit}
                      </Badge>
                    </div>
                    <MiniLineChart
                      points={trend.points.map((point) => ({ timestamp: point.timestamp, value: point.canonicalValue }))}
                      unit={trend.canonicalUnit}
                      label={`${trend.name} trend over time`}
                    />
                    <ul className="mt-2 space-y-1 text-xs text-ink-muted">
                      {trend.points.map((point, index) => (
                        <li key={`${point.timestamp}-${index}`}>
                          {formatDateTime(point.timestamp)}: {formatMeasurementValue(point.canonicalValue, point.canonicalUnit)} ({point.valueKind})
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
