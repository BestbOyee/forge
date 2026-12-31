import { cn } from "@/lib/utils";

export function Progress({
  value,
  className,
  label = "Progress",
  tone = "accent",
}: {
  value: number;
  className?: string;
  label?: string;
  tone?: "accent" | "ok" | "info";
}) {
  const clamped = Math.max(0, Math.min(100, Math.round(Number.isFinite(value) ? value : 0)));
  const toneClass =
    tone === "ok"
      ? "bg-ok"
      : tone === "info"
        ? "bg-info"
        : "bg-gradient-to-r from-accent to-accent-strong";
  return (
    <div
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={clamped}
      aria-label={label}
      className={cn("h-1 w-full overflow-hidden rounded-full bg-surface-elevated", className)}
    >
      <div
        className={cn("h-full rounded-full transition-[width] duration-500 ease-out", toneClass)}
        style={{ width: `${clamped}%` }}
      />
    </div>
  );
}
