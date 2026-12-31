"use client";

import { useEffect, useRef, useState } from "react";
import { animate, useReducedMotion } from "motion/react";
import { cn } from "@/lib/utils";

/**
 * Animated counter for engineering metrics (Magic UI-style number ticker).
 * Always renders the final value on the server and when motion is reduced.
 */
export function AnimatedNumber({
  value,
  format = (current) => Math.round(current).toLocaleString("en-US"),
  duration = 0.7,
  className,
  ariaLabel,
}: {
  value: number;
  format?: (value: number) => string;
  duration?: number;
  className?: string;
  ariaLabel?: string;
}) {
  const reduce = useReducedMotion();
  const ref = useRef<HTMLSpanElement>(null);
  const [tick, setTick] = useState<{ source: number; value: number } | null>(null);
  const started = useRef(false);

  useEffect(() => {
    if (
      reduce ||
      started.current ||
      typeof window === "undefined" ||
      !("IntersectionObserver" in window) ||
      !Number.isFinite(value)
    ) {
      return;
    }
    const node = ref.current;
    if (!node) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting) || started.current) return;
        started.current = true;
        observer.disconnect();
        animate(0, value, {
          duration,
          ease: [0.2, 0.7, 0.2, 1],
          onUpdate: (latest) => setTick({ source: value, value: latest }),
          onComplete: () => setTick(null),
        });
      },
      { threshold: 0.2 },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [duration, reduce, value]);

  const shown = tick && tick.source === value ? tick.value : value;

  return (
    <span
      ref={ref}
      className={cn("font-mono tabular-nums", className)}
      aria-label={ariaLabel}
      data-animated-number={value}
    >
      {format(shown)}
    </span>
  );
}
