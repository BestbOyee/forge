import type { SimulationResult, SimulationSeries } from "@/types/simulation";

/**
 * Total playback duration in seconds for time-based visualizations, derived
 * from the result's time series. Returns 0 when the model has no time axis
 * (for example the static DC circuit).
 */
export function getResultPlaybackDurationSeconds(result: SimulationResult): number {
  let max = 0;
  for (const series of result.series) {
    if (series.xLabel !== "Time") continue;
    for (const point of series.points) {
      const seconds = series.xUnit === "h" ? point.x * 3600 : point.x;
      if (Number.isFinite(seconds) && seconds > max) max = seconds;
    }
  }
  return max;
}

export function hasTimeSeries(result: SimulationResult): boolean {
  return result.series.some((series) => series.xLabel === "Time" && series.points.length > 0);
}

/**
 * Filter a series for deterministic playback up to playbackTimeSeconds.
 * Non-time series are returned unchanged. The next sample after the current
 * time is included so a line remains visible while playing.
 */
export function filterSeriesForPlayback(series: SimulationSeries, playbackTimeSeconds: number): SimulationSeries {
  if (series.xLabel !== "Time") return series;
  const limit = series.xUnit === "h" ? playbackTimeSeconds / 3600 : playbackTimeSeconds;
  let lastIndex = -1;
  for (let index = 0; index < series.points.length; index += 1) {
    if (series.points[index].x <= limit + 1e-9) lastIndex = index;
    else break;
  }
  if (lastIndex < 0) lastIndex = 0;
  const end = Math.min(series.points.length, lastIndex + 2);
  return { ...series, points: series.points.slice(0, Math.max(1, end)) };
}

/** Index into the rover trail series for the current playback time. */
export function getRoverTrailIndex(result: SimulationResult, playbackTimeSeconds: number, totalSeconds: number): number {
  const trail = result.series.find((series) => series.id === "trail");
  if (!trail || trail.points.length === 0) return 0;
  if (totalSeconds <= 0) return trail.points.length - 1;
  const fraction = Math.min(1, Math.max(0, playbackTimeSeconds / totalSeconds));
  return Math.round(fraction * (trail.points.length - 1));
}

export function formatSimulationDuration(seconds: number): string {
  if (!Number.isFinite(seconds)) return "—";
  if (seconds < 120) return `${seconds.toFixed(1)} s`;
  if (seconds < 7200) return `${(seconds / 60).toFixed(2)} min`;
  return `${(seconds / 3600).toFixed(2)} h`;
}
