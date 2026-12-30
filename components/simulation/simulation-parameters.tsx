"use client";

import type {
  ParameterSourceInfo,
  RoverObstacle,
  SimulationDefinition,
  SimulationParameter,
  SimulationParameterValues,
} from "@/types/simulation";
import { Alert } from "@/components/ui/alert";
import { Badge, type BadgeTone } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, SectionLabel } from "@/components/ui/card";
import { ROVER_ARENA } from "@/lib/simulation/constants";
import { simulationParameterConfidence } from "@/lib/engineering/labels";
import { EvidenceLabelBadge } from "@/components/engineering/badges";
import { createId } from "@/lib/utils/id";

const SOURCE_TONES: Record<ParameterSourceInfo["source"], BadgeTone> = {
  "definition-default": "neutral",
  "illustrative": "warn",
  "project-data": "ok",
  "catalog-derived": "info",
  "student": "accent",
  "experiment": "accent",
};

export function SourceTag({ info }: { info: ParameterSourceInfo | undefined }) {
  if (!info) return null;
  const label =
    info.source === "catalog-derived"
      ? "Catalog-derived"
      : info.source === "project-data"
        ? "Project data"
        : info.source === "illustrative"
          ? "Illustrative"
          : info.source === "student"
            ? "Your value"
            : info.source === "experiment"
              ? "From experiment"
              : "Model default";
  return (
    <span
      className="inline-flex flex-wrap items-center justify-end gap-1"
      title={info.note ? `${info.label}. ${info.note}` : info.label}
    >
      <Badge tone={SOURCE_TONES[info.source]}>{label}</Badge>
      <EvidenceLabelBadge
        label={simulationParameterConfidence(info)}
        detail={info.note ?? info.label}
      />
    </span>
  );
}

function ParameterField({
  definitionId,
  parameter,
  value,
  source,
  draft,
  error,
  onNumberChange,
  onNumberBlur,
  onValueChange,
}: {
  definitionId: string;
  parameter: SimulationParameter;
  value: number | string;
  source: ParameterSourceInfo | undefined;
  draft: string | undefined;
  error: string | undefined;
  onNumberChange: (parameter: SimulationParameter, raw: string) => void;
  onNumberBlur: (parameter: SimulationParameter) => void;
  onValueChange: (parameterId: string, value: number | string) => void;
}) {
  const inputId = `${definitionId}-${parameter.id}`;
  const errorId = `${inputId}-error`;
  const numeric = typeof value === "number" ? value : Number(value);
  const isNumber = parameter.kind === "number";
  const hasRange =
    isNumber &&
    typeof parameter.min === "number" &&
    typeof parameter.max === "number" &&
    parameter.max > parameter.min;
  const sliderStep =
    parameter.step && parameter.step > 0 ? parameter.step : Math.max((parameter.max! - parameter.min!) / 100, 0.001);

  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label htmlFor={inputId} className="text-xs font-medium text-ink">
          {parameter.label}
          {parameter.unit ? (
            <span className="ml-1 font-mono text-[11px] text-ink-faint">({parameter.unit})</span>
          ) : null}
        </label>
        <SourceTag info={source} />
      </div>
      {isNumber ? (
        <div className="space-y-2">
          {hasRange ? (
            <input
              type="range"
              aria-label={`${parameter.label} slider`}
              min={parameter.min}
              max={parameter.max}
              step={sliderStep}
              value={Number.isFinite(numeric) ? Math.min(parameter.max!, Math.max(parameter.min!, numeric)) : parameter.min}
              onChange={(event) => onValueChange(parameter.id, Number(event.target.value))}
              className="w-full accent-[var(--color-accent)]"
            />
          ) : null}
          <div className="flex items-center gap-2">
            <input
              id={inputId}
              type="number"
              inputMode="decimal"
              min={parameter.min}
              max={parameter.max}
              step={parameter.step ?? "any"}
              value={draft ?? String(value)}
              onChange={(event) => onNumberChange(parameter, event.target.value)}
              onBlur={() => onNumberBlur(parameter)}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? errorId : undefined}
              className="h-8 w-full rounded-md border border-line bg-surface-subtle px-2.5 font-mono text-sm text-ink outline-none focus-visible:border-accent/60 focus-visible:ring-2 focus-visible:ring-accent/15"
            />
            {parameter.unit ? (
              <span className="shrink-0 font-mono text-[11px] text-ink-faint">{parameter.unit}</span>
            ) : null}
          </div>
          {hasRange ? (
            <p className="font-mono text-[11px] text-ink-faint">
              Valid range: {parameter.min} to {parameter.max} {parameter.unit}
              {parameter.step ? ` · step ${parameter.step}` : ""}
            </p>
          ) : null}
        </div>
      ) : (
        <select
          id={inputId}
          value={String(value)}
          onChange={(event) => onValueChange(parameter.id, event.target.value)}
          className="h-8 w-full rounded-md border border-line bg-surface-subtle px-2.5 text-sm text-ink outline-none focus-visible:border-accent/60 focus-visible:ring-2 focus-visible:ring-accent/15"
        >
          {(parameter.options ?? []).map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      )}
      <p className="text-[11px] leading-relaxed text-ink-faint">{parameter.description}</p>
      {source?.note ? (
        <p className="text-[11px] leading-relaxed text-ink-faint">
          <span className="font-medium text-ink-muted">Input note ({source.label}):</span> {source.note}
        </p>
      ) : null}
      {error ? (
        <p id={errorId} role="alert" className="rounded border border-danger/30 bg-danger-soft px-2 py-1.5 text-xs text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}

export interface SimulationParametersPanelProps {
  definition: SimulationDefinition;
  parameters: SimulationParameterValues;
  sources: Record<string, ParameterSourceInfo>;
  drafts: Record<string, string>;
  errors: Record<string, string>;
  onNumberChange: (parameter: SimulationParameter, raw: string) => void;
  onNumberBlur: (parameter: SimulationParameter) => void;
  onValueChange: (parameterId: string, value: number | string) => void;
  loadedNotes: string[];
  missingInformation: string[];
  hasProject: boolean;
  onLoadProject: () => void;
  obstacles: RoverObstacle[] | null;
  onObstaclesChange: (obstacles: RoverObstacle[]) => void;
}

export function SimulationParametersPanel({
  definition,
  parameters,
  sources,
  drafts,
  errors,
  onNumberChange,
  onNumberBlur,
  onValueChange,
  loadedNotes,
  missingInformation,
  hasProject,
  onLoadProject,
  obstacles,
  onObstaclesChange,
}: SimulationParametersPanelProps) {
  const basic = definition.parameters.filter((parameter) => !parameter.advanced);
  const advanced = definition.parameters.filter((parameter) => parameter.advanced);

  return (
    <Card>
      <CardHeader className="border-b border-line bg-shell/40 pb-3.5 sm:pb-4">
        <div>
          <SectionLabel className="text-accent">Configure</SectionLabel>
          <CardTitle as="h3" className="mt-1 text-base">
            Input parameters
          </CardTitle>
          <p className="mt-1 text-xs leading-relaxed text-ink-muted">
            Every value is validated against the model range. Invalid values are rejected, never
            adjusted silently.
          </p>
        </div>
        <Button variant="secondary" size="sm" onClick={onLoadProject} disabled={!hasProject}>
          Load project values
        </Button>
      </CardHeader>
      <CardContent className="space-y-4 pt-4 sm:pt-4">
        {!hasProject ? (
          <p className="rounded-md border border-line bg-surface-subtle px-3 py-2 text-xs text-ink-muted">
            No project selected. Values are illustrative examples for exploration and cannot be
            saved to a project.
          </p>
        ) : null}

        <div className="space-y-4">
          {basic.map((parameter) => (
            <ParameterField
              key={parameter.id}
              definitionId={definition.id}
              parameter={parameter}
              value={parameters[parameter.id]}
              source={sources[parameter.id]}
              draft={drafts[parameter.id]}
              error={errors[parameter.id]}
              onNumberChange={onNumberChange}
              onNumberBlur={onNumberBlur}
              onValueChange={onValueChange}
            />
          ))}
        </div>

        {advanced.length > 0 ? (
          <details className="rounded-md border border-line bg-surface-subtle px-3 py-2.5">
            <summary className="cursor-pointer text-xs font-medium text-ink-muted hover:text-ink">
              Advanced parameters ({advanced.length})
            </summary>
            <div className="mt-4 space-y-4">
              {advanced.map((parameter) => (
                <ParameterField
                  key={parameter.id}
                  definitionId={definition.id}
                  parameter={parameter}
                  value={parameters[parameter.id]}
                  source={sources[parameter.id]}
                  draft={drafts[parameter.id]}
                  error={errors[parameter.id]}
                  onNumberChange={onNumberChange}
                  onNumberBlur={onNumberBlur}
                  onValueChange={onValueChange}
                />
              ))}
            </div>
          </details>
        ) : null}

        {definition.id === "rover-movement" && obstacles ? (
          <div className="space-y-2.5 rounded-md border border-line bg-surface-subtle p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="text-xs font-semibold text-ink">
                Arena obstacles ({obstacles.length})
              </h4>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  const count = obstacles.length;
                  if (count >= 12) return;
                  const next: RoverObstacle = {
                    id: createId("obstacle"),
                    x: Math.min(ROVER_ARENA.widthM - 0.4, 1.3 + 0.35 * (count % 5)),
                    y: Math.min(ROVER_ARENA.heightM - 0.4, 0.9 + 0.35 * (count % 4)),
                    radius: 0.25,
                  };
                  onObstaclesChange([...obstacles, next]);
                }}
                disabled={obstacles.length >= 12}
              >
                Add obstacle
              </Button>
            </div>
            {obstacles.length === 0 ? (
              <p className="text-[11px] leading-relaxed text-ink-faint">
                No obstacles. The rover drives on its configured wheel speeds until it reaches the
                arena boundary; notice that the arena boundary is a hard stop.
              </p>
            ) : (
              <ul className="space-y-2.5">
                {obstacles.map((obstacle, index) => (
                  <li key={obstacle.id} className="rounded border border-line bg-canvas px-2.5 py-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[11px] tracking-[0.01em] text-ink-faint">
                        Obstacle {index + 1}: ({obstacle.x.toFixed(2)}, {obstacle.y.toFixed(2)}) m · r {obstacle.radius.toFixed(2)} m
                      </span>
                      <button
                        type="button"
                        aria-label={`Remove obstacle ${index + 1}`}
                        onClick={() => onObstaclesChange(obstacles.filter((item) => item.id !== obstacle.id))}
                        className="rounded px-1.5 py-0.5 text-[11px] text-ink-muted hover:bg-surface hover:text-danger"
                      >
                        Remove
                      </button>
                    </div>
                    <div className="mt-1.5 grid gap-2 sm:grid-cols-3">
                      <label className="block text-[11px] text-ink-faint">
                        X (m)
                        <input
                          type="range"
                          aria-label={`Obstacle ${index + 1} x`}
                          min={0}
                          max={ROVER_ARENA.widthM}
                          step={0.05}
                          value={Math.min(ROVER_ARENA.widthM, Math.max(0, obstacle.x))}
                          onChange={(event) =>
                            onObstaclesChange(
                              obstacles.map((item) =>
                                item.id === obstacle.id ? { ...item, x: Number(event.target.value) } : item,
                              ),
                            )
                          }
                          className="mt-1 w-full accent-[var(--color-accent)]"
                        />
                      </label>
                      <label className="block text-[11px] text-ink-faint">
                        Y (m)
                        <input
                          type="range"
                          aria-label={`Obstacle ${index + 1} y`}
                          min={0}
                          max={ROVER_ARENA.heightM}
                          step={0.05}
                          value={Math.min(ROVER_ARENA.heightM, Math.max(0, obstacle.y))}
                          onChange={(event) =>
                            onObstaclesChange(
                              obstacles.map((item) =>
                                item.id === obstacle.id ? { ...item, y: Number(event.target.value) } : item,
                              ),
                            )
                          }
                          className="mt-1 w-full accent-[var(--color-accent)]"
                        />
                      </label>
                      <label className="block text-[11px] text-ink-faint">
                        Radius (m)
                        <input
                          type="range"
                          aria-label={`Obstacle ${index + 1} radius`}
                          min={0.05}
                          max={0.8}
                          step={0.05}
                          value={Math.min(0.8, Math.max(0.05, obstacle.radius))}
                          onChange={(event) =>
                            onObstaclesChange(
                              obstacles.map((item) =>
                                item.id === obstacle.id ? { ...item, radius: Number(event.target.value) } : item,
                              ),
                            )
                          }
                          className="mt-1 w-full accent-[var(--color-accent)]"
                        />
                      </label>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ) : null}

        {loadedNotes.length > 0 ? (
          <Alert tone="info" title="Loaded from the project">
            <ul className="space-y-1">
              {loadedNotes.map((note) => (
                <li key={note}>• {note}</li>
              ))}
            </ul>
          </Alert>
        ) : null}

        {missingInformation.length > 0 ? (
          <Alert tone="warn" title="Illustrative or missing information">
            <ul className="space-y-1">
              {missingInformation.map((note) => (
                <li key={note}>• {note}</li>
              ))}
            </ul>
          </Alert>
        ) : null}
      </CardContent>
    </Card>
  );
}
