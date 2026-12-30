"use client";

import { Pause, Play, RotateCcw, SkipForward } from "lucide-react";
import type { SimulationDefinition, SimulationResult } from "@/types/simulation";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, SectionLabel } from "@/components/ui/card";
import { EngineProvenanceBadge, EvidenceLabelBadge } from "@/components/engineering/badges";
import {
  formatSimulationDuration,
  getRoverTrailIndex,
} from "@/lib/simulation/visualization";
import { SimulationChart } from "./simulation-chart";
import {
  CircuitDiagram,
  MotorDiagram,
  RoverArena,
  TrajectoryDiagram,
} from "./simulation-diagrams";

const MODEL_KIND_LABELS: Record<SimulationResult["modelKind"], string> = {
  analytical: "Analytical model",
  "simplified-physical": "Simplified physical model",
  "numerical-approximation": "Numerical approximation",
  "illustrative-demonstration": "Illustrative demonstration",
};

function formatOutputValue(value: number | null, unit: string): string {
  if (value == null) return "Not defined";
  if (!Number.isFinite(value)) return "Not finite";
  if (unit === "") {
    return Number.isInteger(value) ? String(value) : String(Number(value.toFixed(2)));
  }
  const magnitude = Math.abs(value);
  let digits: number;
  if (magnitude === 0) digits = 0;
  else if (magnitude >= 1000) digits = 1;
  else if (magnitude >= 10) digits = 2;
  else if (magnitude >= 1) digits = 3;
  else digits = 4;
  const rounded = Number(value.toFixed(digits));
  return `${rounded}${unit === "%" ? "%" : ` ${unit}`}`;
}

export interface PlaybackControls {
  totalSeconds: number;
  playbackSeconds: number;
  fraction: number;
  playing: boolean;
  speed: number;
  onReplay: () => void;
  onPause: () => void;
  onStep: () => void;
  onResetPlayback: () => void;
  onSpeedChange: (speed: number) => void;
  onSeek: (fraction: number) => void;
}

export interface SimulationResultsPanelProps {
  definition: SimulationDefinition;
  result: SimulationResult | null;
  runError: string | null;
  playback: PlaybackControls;
  onRerun: () => void;
  onResetSimulation: () => void;
}

function PlaybackBar({
  playback,
  definition,
}: {
  playback: PlaybackControls;
  definition: SimulationDefinition;
}) {
  if (playback.totalSeconds <= 0) return null;
  const atEnd = playback.fraction >= 0.9999;
  const showResume = playback.playing || (!atEnd && playback.fraction > 0);
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-md border border-line bg-surface-subtle px-3 py-2.5">
      <span className="mr-1 font-mono text-[11px] tracking-[0.01em] text-ink-faint">
        Interactive playback
      </span>
      {playback.playing ? (
        <Button variant="secondary" size="sm" onClick={playback.onPause} aria-label="Pause playback">
          <Pause className="h-3.5 w-3.5" aria-hidden />
          Pause
        </Button>
      ) : (
        <Button variant="secondary" size="sm" onClick={playback.onReplay} aria-label={atEnd ? "Replay simulation" : "Play simulation"}>
          <Play className="h-3.5 w-3.5" aria-hidden />
          {atEnd ? "Replay" : playback.fraction > 0 ? "Resume" : "Play"}
        </Button>
      )}
      <Button
        variant="secondary"
        size="sm"
        onClick={playback.onStep}
        disabled={playback.playing}
        aria-label="Step forward"
      >
        <SkipForward className="h-3.5 w-3.5" aria-hidden />
        Step
      </Button>
      <Button variant="ghost" size="sm" onClick={playback.onResetPlayback} aria-label="Reset playback">
        <RotateCcw className="h-3.5 w-3.5" aria-hidden />
        Reset playback
      </Button>
      <label className="ml-auto flex items-center gap-2 text-[11px] text-ink-muted">
        <span>Simulation speed</span>
        <select
          aria-label="Simulation speed"
          value={playback.speed}
          onChange={(event) => playback.onSpeedChange(Number(event.target.value))}
          className="h-7 rounded-md border border-line bg-surface-subtle px-1.5 text-xs text-ink"
        >
          <option value={0.5}>0.5×</option>
          <option value={1}>1×</option>
          <option value={2}>2×</option>
        </select>
      </label>
      <div className="flex w-full items-center gap-3">
        <input
          type="range"
          aria-label="Playback position"
          min={0}
          max={1}
          step={0.01}
          value={playback.fraction}
          onChange={(event) => playback.onSeek(Number(event.target.value))}
          className="w-full accent-[var(--color-accent)]"
        />
        <span className="shrink-0 font-mono text-[11px] text-ink-faint">
          {formatSimulationDuration(playback.playbackSeconds)} / {formatSimulationDuration(playback.totalSeconds)}
        </span>
      </div>
      <p className="w-full text-[11px] leading-relaxed text-ink-faint">
        {showResume ? "Playback is running from stored result points." : "Playback animates the stored result; it does not recompute physics."}
        {" "}Model: {definition.modelLabel.toLowerCase()}.
      </p>
    </div>
  );
}

export function SimulationResultsPanel({
  definition,
  result,
  runError,
  playback,
  onRerun,
  onResetSimulation,
}: SimulationResultsPanelProps) {
  if (!result) {
    return (
      <Card>
        <CardHeader className="pb-3 sm:pb-3">
          <div>
            <SectionLabel>Observe</SectionLabel>
            <CardTitle as="h3" className="mt-1 text-base">
              Simulation result
            </CardTitle>
          </div>
        </CardHeader>
        <CardContent className="space-y-3 pt-0 sm:pt-0">
          {runError ? (
            <Alert tone="danger" title="The simulation could not run">
              {runError}
            </Alert>
          ) : (
            <Alert tone="info" title="No result yet">
              Enter valid parameters and run the simulation.
            </Alert>
          )}
          <div className="flex flex-wrap gap-2">
            <Button onClick={onRerun}>Run simulation</Button>
            <Button variant="secondary" onClick={onResetSimulation}>
              Reset simulation
            </Button>
          </div>
        </CardContent>
      </Card>
    );
  }

  const playbackSeconds = playback.fraction * playback.totalSeconds;

  const filteredSeries = result.series
    .filter((series) => series.id !== "trail")
    .map((series) => {
      if (series.xLabel !== "Time" || playback.fraction >= 0.9999) return series;
      const limit = series.xUnit === "h" ? playbackSeconds / 3600 : playbackSeconds;
      let lastIndex = -1;
      for (let index = 0; index < series.points.length; index += 1) {
        if (series.points[index].x <= limit + 1e-9) lastIndex = index;
        else break;
      }
      if (lastIndex < 0) lastIndex = 0;
      return { ...series, points: series.points.slice(0, Math.min(series.points.length, lastIndex + 2)) };
    });

  const chartSeries = filteredSeries.filter((series) => {
    if (definition.id === "projectile" && series.id === "trajectory") return false;
    return true;
  });

  const trailIndex =
    definition.id === "rover-movement"
      ? getRoverTrailIndex(result, playbackSeconds, playback.totalSeconds)
      : null;

  return (
    <Card>
      <CardHeader className="border-b border-line bg-shell/40 pb-3.5 sm:pb-4">
        <div className="min-w-0">
          <SectionLabel className="text-accent">Observe</SectionLabel>
          <CardTitle as="h3" className="mt-1 text-base">
            {result.definitionName} result
          </CardTitle>
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            <EngineProvenanceBadge />
            <EvidenceLabelBadge
              label="estimated"
              detail="Calculated model prediction from the listed inputs and assumptions; not a physical measurement."
            />
            <Badge tone="info">{MODEL_KIND_LABELS[result.modelKind]}</Badge>
            <Badge tone="neutral">{result.modelVersion}</Badge>
          </div>
          <p className="mt-2 text-xs leading-relaxed text-ink-muted">
            {result.modelLabel}. Calculated by the deterministic engine — not generated by AI.
            Model predictions are Estimated, not physical measurements, and are not experimentally
            validated unless recorded physical tests support them.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" onClick={onRerun}>
            <Play className="h-3.5 w-3.5" aria-hidden />
            Run simulation
          </Button>
          <Button size="sm" variant="secondary" onClick={onResetSimulation}>
            <RotateCcw className="h-3.5 w-3.5" aria-hidden />
            Reset simulation
          </Button>
        </div>
      </CardHeader>
      <CardContent className="space-y-4 pt-4 sm:pt-4">
        {runError ? (
          <Alert tone="danger" title="The last run failed">
            {runError}
          </Alert>
        ) : null}

        <PlaybackBar playback={playback} definition={definition} />

        {result.warnings.length > 0 ? (
          <Alert tone="warn" title={`Model warnings (${result.warnings.length})`}>
            <ul className="space-y-1">
              {result.warnings.map((warning) => (
                <li key={warning}>• {warning}</li>
              ))}
            </ul>
          </Alert>
        ) : null}

        {/* Deterministic diagrams */}
        <div className="space-y-3">
          {definition.id === "dc-motor" ? <MotorDiagram result={result} /> : null}
          {definition.id === "dc-circuit" ? <CircuitDiagram result={result} /> : null}
          {definition.id === "rover-movement" ? (
            <RoverArena result={result} trailIndex={trailIndex} />
          ) : null}
          {definition.id === "projectile" ? (
            <TrajectoryDiagram result={result} progress={playback.fraction} />
          ) : null}
        </div>

        {/* Outputs */}
        <section aria-label="Calculated outputs">
          <div className="flex items-center justify-between gap-2">
            <SectionLabel>Calculated outputs</SectionLabel>
            <span className="font-mono text-[10px] text-ink-faint">
              {result.outputs.length} values
            </span>
          </div>
          <dl className="mt-2 grid gap-px overflow-hidden rounded-md border border-line bg-line sm:grid-cols-2 lg:grid-cols-3">
            {result.outputs.map((output) => (
              <div key={output.id} className="bg-surface-subtle px-3 py-3">
                <dt className="font-mono text-[10px] uppercase tracking-[0.06em] text-ink-faint">
                  {output.label}
                </dt>
                <dd className="mt-1 font-mono text-[17px] font-medium leading-tight text-ink">
                  {formatOutputValue(output.value, output.unit)}
                </dd>
                {output.note ? (
                  <p className="mt-1 text-[11px] leading-relaxed text-ink-muted">{output.note}</p>
                ) : null}
              </div>
            ))}
          </dl>
        </section>

        {/* Dynamic charts */}
        {chartSeries.length > 0 ? (
          <section aria-label="Simulation charts" className="grid gap-3 lg:grid-cols-2">
            {chartSeries.map((series) => (
              <SimulationChart key={series.id} series={series} />
            ))}
          </section>
        ) : null}

        {/* Events */}
        {result.events.length > 0 ? (
          <section aria-label="Simulation events">
            <h4 className="text-xs font-semibold text-ink">
              Events ({result.events.length})
            </h4>
            <ul className="mt-2 max-h-56 space-y-1.5 overflow-y-auto pr-1">
              {result.events.slice(0, 20).map((event) => (
                <li key={event.id} className="rounded border border-line bg-surface-subtle px-2.5 py-2 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-medium text-ink">{event.label}</span>
                    <span className="font-mono text-[11px] text-ink-faint">t = {event.time.toFixed(2)} s</span>
                  </div>
                  <p className="mt-0.5 leading-relaxed text-ink-muted">{event.detail}</p>
                </li>
              ))}
            </ul>
            {result.events.length > 20 ? (
              <p className="mt-1 text-[11px] text-ink-faint">
                Showing the first 20 of {result.events.length} events.
              </p>
            ) : null}
          </section>
        ) : null}

        {/* Model documentation */}
        <details className="rounded-md border border-line bg-surface-subtle px-3 py-2.5">
          <summary className="cursor-pointer text-xs font-medium text-ink-muted hover:text-ink">
            Equations, assumptions, and limitations — {definition.name} ({result.modelVersion})
          </summary>
          <div className="mt-3 space-y-4">
            <section>
              <h4 className="text-xs font-semibold text-ink">Mathematical model</h4>
              <ul className="mt-1.5 space-y-2">
                {definition.equations.map((equation) => (
                  <li key={equation.id} className="rounded border border-line bg-canvas px-2.5 py-2">
                    <p className="text-xs font-medium text-ink">{equation.title}</p>
                    <code className="mt-1 block whitespace-pre-wrap font-mono text-[11px] leading-relaxed text-accent">
                      {equation.expression}
                    </code>
                    <p className="mt-1 text-[11px] leading-relaxed text-ink-faint">
                      {equation.variables
                        .map((variable) => `${variable.symbol}: ${variable.meaning}${variable.unit ? ` (${variable.unit})` : ""}`)
                        .join(" · ")}
                    </p>
                  </li>
                ))}
              </ul>
            </section>
            <section>
              <h4 className="flex flex-wrap items-center gap-1.5 text-xs font-semibold text-ink">
                Assumptions <EvidenceLabelBadge label="assumed" />
              </h4>
              <ul className="mt-1.5 list-disc space-y-1 pl-4 text-[11px] leading-relaxed text-ink-muted">
                {result.assumptions.map((assumption) => (
                  <li key={assumption}>{assumption}</li>
                ))}
              </ul>
            </section>
            <section>
              <h4 className="text-xs font-semibold text-ink">Known limitations</h4>
              <ul className="mt-1.5 list-disc space-y-1 pl-4 text-[11px] leading-relaxed text-ink-muted">
                {result.limitations.map((limitation) => (
                  <li key={limitation}>{limitation}</li>
                ))}
              </ul>
            </section>
          </div>
        </details>
      </CardContent>
    </Card>
  );
}
