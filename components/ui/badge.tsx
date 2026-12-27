import type { HTMLAttributes } from "react";
import { cn } from "@/lib/utils/format";

export type BadgeTone = "neutral" | "accent" | "ok" | "warn" | "danger" | "info" | "outline";

const TONE_CLASSES: Record<BadgeTone, string> = {
  neutral: "border-line bg-surface-raised text-ink-muted",
  accent: "border-accent/35 bg-accent/10 text-accent",
  ok: "border-ok/30 bg-ok-soft text-ok",
  warn: "border-warn/30 bg-warn-soft text-warn",
  danger: "border-danger/30 bg-danger-soft text-danger",
  info: "border-info/30 bg-info-soft text-info",
  outline: "border-line-strong bg-transparent text-ink-muted",
};

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  tone?: BadgeTone;
  dot?: boolean;
}

/** Compact technical label. Text is not forced to uppercase; pass it as written. */
export function Badge({ tone = "neutral", dot = false, className, children, ...props }: BadgeProps) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-sm border px-2 py-0.5 font-mono text-[10px] font-medium uppercase tracking-[0.08em]",
        TONE_CLASSES[tone],
        className,
      )}
      {...props}
    >
      {dot ? <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden /> : null}
      {children}
    </span>
  );
}
